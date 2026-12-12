import type { McryptRequest, McryptResponse } from "./worker-protocol.ts";
import { requestSecret } from "./worker-protocol.ts";

// No crypto module is imported into the window. Transfer the secret
// buffer rather than duplicating it. A fresh worker per job isolates
// allocations and permits immediate cancellation of synchronous KDFs.
export function runMcrypt(request: McryptRequest, signal: AbortSignal): Promise<string> {
  return new Promise((resolve, reject) => {
    const secret = requestSecret(request);
    let worker: Worker | undefined;
    let finished = false;
    function cleanup() {
      signal.removeEventListener("abort", abort);
      worker?.terminate();
      // If postMessage failed before transferring ownership, wipe locally.
      if (secret?.byteLength) secret.fill(0);
    }
    function finish(error: unknown, result?: string) {
      if (finished) return;
      finished = true;
      cleanup();
      if (error !== undefined) reject(error);
      else resolve(result!);
    }
    function abort() {
      finish(signal.reason ?? new DOMException("Aborted", "AbortError"));
    }
    if (signal.aborted) { abort(); return; }
    try {
      if (typeof Worker !== "function") {
        finish(new Error("mcrypt requires Web Worker support. Other commands remain available."));
        return;
      }
      worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module", name: "mcrypt" });
      worker.onmessage = (event: MessageEvent<McryptResponse>) => {
        const response = event.data;
        if (response?.ok === true && typeof response.result === "string") finish(undefined, response.result);
        else if (response?.ok === false && typeof response.error === "string") finish(new Error(response.error));
        else finish(new Error("Invalid mcrypt worker response"));
      };
      worker.onerror = event => {
        event.preventDefault();
        finish(new Error("Could not run mcrypt worker"));
      };
      worker.onmessageerror = () => finish(new Error("Could not read mcrypt worker response"));
      signal.addEventListener("abort", abort, { once: true });
      worker.postMessage(request, secret ? [secret.buffer] : []);
    } catch (error) {
      finish(error);
    }
  });
}
