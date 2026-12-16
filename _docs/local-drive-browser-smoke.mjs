import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { spawn } from "node:child_process";

const root = new URL("../_site/", import.meta.url);
const scratch = await mkdtemp(join(tmpdir(), "mateoterm-local-"));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const types = { ".js": "text/javascript", ".html": "text/html", ".json": "application/json", ".css": "text/css" };
const server = createServer(async (req, res) => {
  const path = new URL(req.url, "http://localhost").pathname;
  try {
    const file = new URL("." + (path.endsWith("/") ? path + "index.html" : path), root);
    res.setHeader("Content-Type", types[path.endsWith("/") ? ".html" : extname(path)] ??
      (path.endsWith("/") ? "text/html" : "application/octet-stream"));
    res.end(await readFile(file));
  } catch { res.writeHead(404).end(); }
});
await new Promise(r => server.listen(0, "127.0.0.1", r));
let chrome, ws, senderSocket, receiverSocket;
try {
  chrome = spawn(process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    ["--headless", "--disable-gpu", "--no-first-run", "--no-default-browser-check",
      "--remote-debugging-port=0", "--user-data-dir=" + scratch, "about:blank"], { stdio: "ignore" });
  let port;
  for (let i = 0; i < 70 && !port; i++) {
    try { port = (await readFile(join(scratch, "DevToolsActivePort"), "utf8")).split("\n")[0]; }
    catch { await sleep(100); }
  }
  assert.ok(port, "Chrome started");
  const targets = await (await fetch("http://127.0.0.1:" + port + "/json/list")).json();
  ws = new WebSocket(targets.find(t => t.type === "page").webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  const pending = new Map();
  let id = 0;
  const onMessage = ({ data }) => {
    const packet = JSON.parse(data);
    pending.get(packet.id)?.(packet);
    pending.delete(packet.id);
  };
  ws.onmessage = onMessage;
  function call(method, params = {}) {
    return new Promise((resolve, reject) => {
      pending.set(++id, p => p.error ? reject(Error(p.error.message)) : resolve(p.result));
      ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async function evaluate(expression) {
    const result = await call("Runtime.evaluate", { expression, returnByValue: true });
    if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
    return result.result.value;
  }
  async function until(expression) {
    for (let i = 0; i < 100; i++) {
      try { if (await evaluate("Boolean(" + expression + ")")) return; }
      catch (error) {
        if (!/Inspected target navigated|Cannot find context|Execution context was destroyed/.test(error.message)) throw error;
      }
      await sleep(75);
    }
    throw Error("Timed out: " + expression + "\n" + await evaluate("document.body?.innerText.slice(-1400)"));
  }
  const url = process.env.TEST_SITE_URL || "http://127.0.0.1:" + server.address().port + "/";
  const shell = JSON.stringify(".shell-form input");
  async function run(command) {
    await until("document.querySelector(" + shell + ") && !document.querySelector(" + shell + ").disabled && !document.querySelector(" + shell + ").readOnly");
    await evaluate("(() => { const input = document.querySelector(" + shell +
      "); input.value = " + JSON.stringify(command) + "; input.form.requestSubmit(); })()");
  }
  await call("Page.navigate", { url });
  await until("document.querySelector('.shell-output') && document.readyState === 'complete'");
  // Lume loads the shell lazily after the first interaction.
  const box = await evaluate("(() => {const r=document.querySelector(" + shell + ").getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()");
  if (box) {
    await call("Input.dispatchMouseEvent", { type: "mousePressed", x: box[0], y: box[1], button: "left", clickCount: 1 });
    await call("Input.dispatchMouseEvent", { type: "mouseReleased", x: box[0], y: box[1], button: "left", clickCount: 1 });
  }
  for(let i=0;i<12;i++) {
    await run("ls /");
    if(await evaluate("document.querySelector('.shell-output')?.textContent.includes('browser files')")) break;
    await sleep(120);
  }
  await until("document.querySelector('.shell-output')?.textContent.includes('browser files')");
  await run("mkdir /local/drafts");
  await run("writer /local/drafts/hello.md");
  await until("document.querySelector('.writer .cm-content')");
  await evaluate("document.querySelector('.writer [data-do=mode]').click()");
  await call("Input.insertText", { text: "draft saved across reload <not-html>" });
  await until("localStorage.getItem('mateoterm.local-drive.v1')?.includes('draft saved across reload')");
  await call("Page.reload");
  await until("document.readyState === 'complete' && document.querySelector(" + shell + ")");
  for (let i=0;i<12;i++) {
    await run("cat /local/drafts/hello.md");
    if(await evaluate("document.querySelector('.shell-output')?.textContent.includes('draft saved across reload <not-html>')")) break;
    await sleep(120);
  }
  await until("document.querySelector('.shell-output')?.textContent.includes('draft saved across reload <not-html>')");
  assert.equal(await evaluate("document.querySelector('not-html') === null"), true);
  await run("mv /local/drafts/hello.md /local/drafts/resumed.md");
  await run("writer /local/drafts/resumed.md");
  await until("document.querySelector('.writer .cm-content')?.textContent.includes('draft saved across reload')");
  await call("Page.reload");
  await until("document.readyState === 'complete' && document.querySelector(" + shell + ")");
  await evaluate("(() => { const original = URL.createObjectURL; URL.createObjectURL = blob => { if (blob.type === 'application/json') blob.text().then(text => window.backup = text); return original.call(URL, blob); }; })()");
  await run("local-backup export");
  await until("window.backup?.includes('resumed.md')");
  await run("local-backup import");
  await until("document.querySelector('.shell-output input[type=file]')");
  await evaluate(`(() => {
    const input = document.querySelector('.shell-output input[type=file]');
    const files = new DataTransfer();
    files.items.add(new File([JSON.stringify({version: 1, entries: [["/local/restored.txt", "from backup"]]})], "local.json"));
    input.files = files.files;
    input.dispatchEvent(new Event("change"));
  })()`);
  await until("document.querySelector('.shell-output')?.textContent.includes('Merged /local backup')");
  await run("cat /local/restored.txt");
  await until("document.querySelector('.shell-output')?.textContent.includes('from backup')");
  console.log("PASS: mkdir, Writer autosave, reload, cat as text, move, reopen, export and import /local");
  if (process.argv.includes("--p2p")) {
    senderSocket = ws;
    await run("p2p send /local/drafts/resumed.md");
    const codeSelector = "Array.from(document.querySelectorAll('.shell-row > span')).find(x => /^[A-Z2-9]{4}(?:-[A-Z2-9]{4}){4}$/.test(x.textContent))?.textContent";
    await until(codeSelector);
    const code = await evaluate(codeSelector);
    // Separate Chrome context, same origin, no shared localStorage.
    const version = await (await fetch("http://127.0.0.1:" + port + "/json/version")).json();
    const control = new WebSocket(version.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { control.onopen = resolve; control.onerror = reject; });
    control.onmessage = onMessage;
    ws = control;
    const context = await call("Target.createBrowserContext");
    const { targetId } = await call("Target.createTarget", { url, browserContextId: context.browserContextId });
    const pages = await (await fetch("http://127.0.0.1:" + port + "/json/list")).json();
    const endpoint = pages.find(p => p.id === targetId).webSocketDebuggerUrl;
    control.close();
    receiverSocket = ws = new WebSocket(endpoint);
    await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
    ws.onmessage = onMessage;
    await until("document.readyState === 'complete' && document.querySelector(" + shell + ")");
    assert.equal(await evaluate("localStorage.getItem('mateoterm.local-drive.v1')"), null);
    await run("p2p receive /local/received.md");
    await until("document.querySelector('.shell-form input[type=password]')");
    await run(code);
    await until("document.querySelector('.shell-form .shell-prompt')?.textContent.includes('Accept to /local/received.md')");
    await run("y");
    await until("document.querySelector('.shell-output')?.textContent.includes('Saved · /local/received.md')");
    await run("writer /local/received.md");
    await until("document.querySelector('.writer .cm-content')?.textContent.includes('draft saved across reload')");
    console.log("PASS: real P2P transfer between isolated browser contexts, then open in Writer");
  }
} finally {
  ws?.close();
  senderSocket?.close();
  receiverSocket?.close();
  chrome?.kill();
  server.close();
  await sleep(250);
  await rm(scratch, { recursive: true, force: true }).catch(() => {});
}
