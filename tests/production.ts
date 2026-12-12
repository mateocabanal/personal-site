// Run against the final, minified Pages artifact, before uploading it.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { gzipSync } from "node:zlib";
import { parseAst } from "rollup/parseAst";

const root = "_site";
const read = (name: string) => readFileSync(join(root, name), "utf8");
const html = read("index.html");
assert.match(html, /<script\b[^>]*\bsrc=["']?\/startup\.js\b/);
assert.match(html, /href=["']?\/fonts\/verite\.woff2\b/);
const index = JSON.parse(read("shell/posts.json"));
assert.ok(Array.isArray(index.files) && Array.isArray(index.posts) && Array.isArray(index.projects));
const banner = html.match(/<nav\b[^>]*terminal-banner[^>]*>.*?<\/nav>/s)?.[0] ?? "";
assert.match(banner, /data-shell-command=["']?projects\b/);
assert.doesNotMatch(banner, /\[ (about|fonts) \]/);

const files = new Set(readdirSync(root, { recursive: true, encoding: "utf8" }));
for (const asset of ["fonts/verite.woff2", "startup.js", "site-shell.js", "backgrounds/webgpu.js",
  "shell/commands/mcrypt/worker.js", ...index.files.map((name: string) => "shell/files/" + name)]) {
  assert.ok(files.has(asset), `Missing ${asset}`);
}

for (const file of files) {
  if (!file.endsWith(".js")) continue;
  // A minifier can report a warning and still exit successfully.
  const program = parseAst(read(file));
  for (const node of program.body) {
    if (node.type !== "ImportDeclaration") continue;
    assert.notEqual(file, "startup.js", "Initial module must load without an import waterfall");
    const source = String(node.source.value);
    if (source.startsWith(".")) {
      assert.ok(files.has(join(dirname(file), source)), `Missing ${source} imported by ${file}`);
    }
  }
}

// Count both requests for the default scene, even on browsers without WebGPU.
const bytes = gzipSync(read("startup.js")).length + gzipSync(read("backgrounds/webgpu.js")).length;
console.log(`Startup JavaScript including WebGPU: ${bytes} bytes gzipped`);
assert.ok(bytes <= 18 * 1024, "Startup JavaScript exceeded 18 KiB gzipped. Check for eager imports.");
