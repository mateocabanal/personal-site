// Run against the final, minified Pages artifact, before uploading it.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { gzipSync } from "node:zlib";
import { Page } from "@lumeland/core/file.ts";
import { parseAst } from "rollup/parseAst";

const root = "_site";
const read = (name: string) => readFileSync(join(root, name), "utf8");
const html = read("index.html");
assert.match(html, /href=["']?\/fonts\/verite\.woff2\b/);
const index = JSON.parse(read("shell/posts.json"));
assert.ok(Array.isArray(index.files) && Array.isArray(index.posts) && Array.isArray(index.projects));
const indexVersion = createHash("sha256").update(read("shell/posts.json")).digest("hex").slice(0, 12);

const files = new Set(readdirSync(root, { recursive: true, encoding: "utf8" }));
// Help and completion must work without downloading or starting PeerJS.
assert.match(read("site-shell.js"), /import\(["']\.\/shell\/commands\/p2p\.js\?v=[a-f0-9]{12}["']\)/);
const p2p = read("shell/commands/p2p.js");
assert.match(p2p, /import\(["']\.\/p2p\/peer\.js\?v=[a-f0-9]{12}["']\)/);
assert.doesNotMatch(read("startup.js") + read("site-shell.js") + p2p, /0\.peerjs\.com/);
assert.match(read("shell/commands/p2p/peer.js"), /0\.peerjs\.com/);
assert.doesNotMatch(read("shell/commands/p2p/peer.js"), /process\.env\.P2P_TURN_ENDPOINT/);

// A syntactically valid Vim command can still fail at module initialization.
// Smoke-test the emitted entry and require a lazy edge from the registry.
assert.match(read("site-shell.js"), /import\(["']\.\/shell\/commands\/writer\.js\?v=[a-f0-9]{12}["']\)/);
assert.doesNotMatch(read("startup.js"), /commands\/writer|cm-vimMode|writer-effects|writer-glint/);
const writer = await import(new URL("../_site/shell/commands/writer.js", import.meta.url).href);
assert.equal(typeof writer.default.execute, "function");
const command = read("shell/commands/writer.js");
for (const name of ["tools", "archive"]) {
  const lazy = command.match(new RegExp('import\\(["\']\\./(writer-' + name + '-[\\w-]+\\.js)\\?v='));
  assert.ok(lazy, "Missing on-demand writer module " + name);
  if (name === "tools") {
    const worker = read("shell/commands/" + lazy[1]).match(/new Worker\(["']\/(shell\/commands\/writer-worker-[\w-]+\.js)["']/);
    assert.ok(worker && files.has(worker[1]), "Missing hashed TypeScript worker");
  }
}
assert.doesNotMatch(command, /writer-worker-|createLanguageService/);

for (const asset of ["fonts/verite.woff2", "startup.js", "site-shell.js",
  "shell/commands/mcrypt/worker.js", ...index.files.map((name: string) => "shell/files/" + name)]) {
  assert.ok(files.has(asset), `Missing ${asset}`);
}

// Modules are evaluated once per URL. A lazy import of a second startup URL
// registers the shell twice, even if the scripts have identical contents.
const versions = new Map<string, string>();
function checkModule(source: string, importer: string) {
  const [path, version] = source.split("?v=");
  const file = path.startsWith("/") ? path.slice(1) : join(dirname(importer), path);
  assert.ok(files.has(file), `Missing ${source} imported by ${importer}`);
  assert.match(version ?? "", /^[a-f0-9]{12}$/, `Unversioned ${source} in ${importer}`);
  if (versions.has(file)) assert.equal(versions.get(file), version, `Conflicting URLs for ${file} in ${importer}`);
  versions.set(file, version);
}

for (const file of files) {
  if (file.endsWith(".html")) {
    const page = Page.create({ url: "/" + file, content: read(file) });
    const doc = page.document;
    assert.equal(doc.querySelector("template[data-client]"), null, "Unresolved <Client> on " + file);
    for (const script of doc.querySelectorAll('script[src^="/assets/client-"]')) {
      const src = script.getAttribute("src")!;
      assert.equal(script.getAttribute("type"), "module");
      assert.ok(files.has(src.slice(1)), "Missing client script " + src);
    }
    const shell = doc.querySelector(".web-shell");
    if (file === "index.html" || shell) {
      assert.ok(shell, `Missing terminal on ${file}`);
      const script = doc.querySelector('script[src^="/startup.js?"]');
      assert.equal(script?.getAttribute("fetchpriority"), "low", file);
      const startup = script?.getAttribute("src");
      assert.ok(startup, `Missing versioned startup script on ${file}`);
      checkModule(startup, file);
      checkModule("/site-shell.js?v=" + shell.getAttribute("data-shell-version"), file);
      assert.equal(shell.getAttribute("data-index-version"), indexVersion, file);
      const banner = shell.querySelector(".terminal-banner")!;
      assert.equal(banner.querySelector('a[href="/#projects"]')?.getAttribute("data-shell-command"), "ls /projects", file);
      assert.doesNotMatch(banner.textContent, /\[ (about|fonts) \]/);
    }
  }
  if (!file.endsWith(".js")) continue;
  // A minifier can report a warning and still exit successfully.
  const code = read(file);
  const program = parseAst(code);
  for (const node of program.body) {
    if (node.type !== "ImportDeclaration") continue;
    assert.notEqual(file, "startup.js", "Initial module must load without an import waterfall");
    const source = String(node.source.value);
    assert.notEqual(source, "#hooks", "Unresolved #hooks in " + file);
    assert.notEqual(source, "#ascii", "Unresolved #ascii in " + file);
    assert.notEqual(source, "#ui", "Unresolved #ui in " + file);
    if (source.startsWith(".")) checkModule(source, file);
  }
  for (const [, source] of code.matchAll(/\bimport\(["'](\.[^"']+)["']\)/g)) checkModule(source, file);
}

// The default scene must work in one request, including GPU acceleration.
assert.doesNotMatch(read("startup.js"), /import\(["'][^"']*(?:webgpu|ascii-gpu|ascii-canvas|radiance)\.js/);
assert.match(read("startup.js"), /requestAdapter/);
const bytes = gzipSync(read("startup.js")).length;
console.log(`Startup JavaScript including WebGPU: ${bytes} bytes gzipped`);
assert.ok(bytes <= 18 * 1024, "Startup JavaScript exceeded 18 KiB gzipped. Check for eager imports.");
