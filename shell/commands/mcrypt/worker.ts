import { executeRequest } from "./operations.ts";
import type { McryptRequest, McryptResponse } from "./worker-protocol.ts";

// All cryptographic computation runs here. Each worker handles one
// request and is terminated by the client, including on cancellation.
const scope = globalThis as unknown as {
  onmessage: ((event: MessageEvent<McryptRequest>) => void) | null;
  postMessage(message: McryptResponse): void;
};
scope.onmessage = async ({ data }) => {
  scope.onmessage = null;
  try {
    const result = await executeRequest(data);
    scope.postMessage({ ok: true, result });
  } catch (error) {
    scope.postMessage({ ok: false, error: error instanceof Error ? error.message : "mcrypt failed" });
  }
};
