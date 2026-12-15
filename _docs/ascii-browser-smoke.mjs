// Local browser smoke test for the scene-first renderer. Requires Chrome.
import { build } from "esbuild";
import { createServer } from "node:http";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";

const module = await build({
  entryPoints: ["tests/ascii-browser.ts"],
  bundle: true,
  write: false,
  format: "esm",
  platform: "browser",
  target: "es2022",
});
const dir = await mkdtemp(join(tmpdir(), "ascii-smoke-"));
const cpu = process.argv.includes("--cpu");
const server = createServer((req, res) => {
  if (req.url === "/main.js") {
    res.setHeader("Content-Type", "text/javascript");
    res.end(module.outputFiles[0].text);
  } else {
    res.setHeader("Content-Type", "text/html");
    res.end(
      '<style>body{margin:0;background:#000}#scene{position:relative;width:800px;height:600px;overflow:hidden}</style><div id="scene"></div>' +
        (cpu ? '<script>Object.defineProperty(navigator,"gpu",{value:undefined})</script>' : "") +
        '<script type="module" src="/main.js"></script>',
    );
  }
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const port = server.address().port;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const chrome = process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
let processChrome, ws;
try {
  const mode = cpu ? "--disable-webgpu" : "--enable-unsafe-webgpu";
  processChrome = spawn(
    chrome,
    [
      "--headless",
      "--no-first-run",
      "--no-default-browser-check",
      "--remote-debugging-port=0",
      mode,
      "--user-data-dir=" + dir,
      "--window-size=850,650",
      "about:blank",
    ],
    { stdio: "ignore" },
  );
  let devtools;
  for (let i = 0; i < 100; i++) {
    try {
      devtools = (await readFile(join(dir, "DevToolsActivePort"), "utf8")).split("\n")[0];
      break;
    } catch {
      await sleep(100);
    }
  }
  if (!devtools) throw Error("Chrome did not launch");
  const targets = await (await fetch("http://127.0.0.1:" + devtools + "/json/list")).json();
  ws = new WebSocket(targets.find((t) => t.type === "page").webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });
  let seq = 0;
  const pending = new Map(),
    errors = [];
  ws.onmessage = (event) => {
    const packet = JSON.parse(event.data);
    if (packet.id) {
      const callback = pending.get(packet.id);
      pending.delete(packet.id);
      callback?.(packet);
    }
    if (packet.method === "Runtime.exceptionThrown")
      errors.push(packet.params.exceptionDetails.exception?.description ?? packet.params.exceptionDetails.text);
    if (packet.method === "Runtime.consoleAPICalled" && ["error", "warning"].includes(packet.params.type))
      errors.push(packet.params.args.map((a) => a.value ?? a.description).join(" "));
  };
  const call = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++seq;
      pending.set(id, (p) => (p.error ? reject(Error(p.error.message)) : resolve(p.result)));
      ws.send(JSON.stringify({ id, method, params }));
    });
  await call("Runtime.enable");
  await call("Page.enable");
  await call("Page.navigate", { url: "http://127.0.0.1:" + port });
  for (let i = 0; i < 100; i++) {
    if ((await call("Runtime.evaluate", { expression: "typeof window.run" })).result.value === "function")
      break;
    await sleep(100);
  }
  const result = await call("Runtime.evaluate", {
    expression: `window.run(${cpu})`,
    awaitPromise: true,
    returnByValue: true,
    timeout: 30000,
  });
  if (result.exceptionDetails)
    throw Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
  console.log(result.result.value);
  console.log("browser errors:", JSON.stringify(errors));
  if (errors.length) process.exitCode = 1;
} finally {
  ws?.close();
  processChrome?.kill();
  server.close();
  await sleep(250);
  await rm(dir, { recursive: true, force: true }).catch(() => {});
}
