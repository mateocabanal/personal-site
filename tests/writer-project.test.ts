import { test } from "node:test";
import assert from "node:assert/strict";
import { zipSync } from "fflate";
import { typeLibraries } from "../_plugins/writer-compiler.ts";
import { pack, unpack } from "../shell/writer/archive.ts";
import { compiler } from "../shell/writer/compiler/service.ts";
import { parseMdx } from "../shell/writer/compiler/mdx.ts";
import { example } from "../shell/writer/example.ts";
import { documentFile } from "../shell/writer/files.ts";
import { projectPath, relativePath, resolvePath } from "../shell/writer/paths.ts";
import { buffer, Project } from "../shell/writer/project.ts";

test("project paths and imports are relative to the current document", () => {
  const name = "_includes/components/L1.tsx";
  const paths = new Set([name]);
  assert.equal(relativePath("blog/cache.mdx", name), "../" + name);
  assert.equal(resolvePath("blog/cache.mdx", "../" + name, paths), name);
  assert.equal(resolvePath("_includes/components/index.ts", "./L1", paths), name);
  assert.equal(resolvePath("cache.mdx", "../" + name, paths), undefined);
  for (const path of ["../file.ts", "/absolute.ts", "sub//x.ts", "sub/../x.ts", "a\\\\b.tsx"]) {
    assert.throws(() => projectPath(path));
  }
});

test("switching buffers preserves dirty edits and duplicate uploads fail atomically", () => {
  const project = new Project("untitled.md");
  project.current = project.add(example());
  assert.equal(project.buffers.length, 3);
  assert.equal(project.current.file.name, "blog/cache.mdx");
  project.current.text += "new";
  project.current = project.step(-1);
  assert.equal(project.current.file.name, "_includes/components/cache.ts");
  assert.equal(project.modified, true);
  assert.ok(project.step(1).text.endsWith("new"));
  assert.throws(() => project.add([documentFile("new.ts"), documentFile("blog/cache.mdx")]));
  assert.equal(project.buffers.length, 3);
  assert.equal(project.find("new.ts"), undefined);
  assert.throws(() => project.unique("blog/cache.mdx"));
  project.current = project.removeCurrent();
  assert.equal(project.current.file.name, "blog/cache.mdx");
  assert.equal(project.buffers.length, 2);
});

test("ZIP export preserves nested paths, Unicode, line endings, BOM and unsaved contents", () => {
  const buffers = [...example(), documentFile("lib/π.ts", "\uFEFF// π\r\n")].map(file => buffer(file));
  buffers[0].text += "More";
  const uploaded = unpack(pack(buffers));
  assert.deepEqual(uploaded.map(file => [file.name, file.encode(file.text)]),
    buffers.map(({ file, text }) => [file.name, file.encode(text)]));
  assert.throws(() => unpack(zipSync({ "../file.ts": new Uint8Array() })));
  assert.throws(() => unpack(zipSync({ "huge.ts": new Uint8Array(2 ** 21 + 1) })), /ZIP limit/);
  assert.throws(() => unpack(zipSync({ "raw.txt": new Uint8Array([0]) })), /UTF-8/);
});

test("MDX ranges exclude front matter and fenced examples, preserving inline paragraph boundaries", () => {
  const source = "---\ntitle: Demo\n---\n\n```tsx\n<Demo />\n```\n\nResult <Demo />.\n";
  const page = parseMdx(source);
  assert.equal(page.spans.length, 1);
  assert.equal(page.regions.length, 1);
  assert.equal(source.slice(page.regions[0].from, page.regions[0].to), "Result <Demo />.");
});

test("compiler checks real prop types, resolves TS helpers and previews actual MDX usage in TSX", () => {
  const check = compiler(typeLibraries());
  const files = example().map(({ name, text }) => ({ name, text }));
  const read = (index: number) => check({ active: files[index].name, files, id: 1 }).result!;
  const page = read(0);
  assert.deepEqual(page.problems, []);
  assert.equal(page.blocks.length, 1);
  assert.match(page.blocks[0].code, /jsx-runtime/);
  assert.ok(page.modules[files[2].name].includes("Math.ceil"));
  const component = read(1);
  assert.deepEqual(component.problems, []);
  assert.equal(component.blocks[0].entry, files[0].name);
  assert.deepEqual(read(2).problems, []);
  files[0].text = files[0].text.replace("{128}", '"wrong"');
  const problem = read(0).problems[0];
  assert.match(problem.message, /not assignable/);
  assert.equal(files[0].text.slice(problem.from, problem.to), "bytes");
  files[0].text = 'import CacheLine from "../_includes/components/CacheLine.tsx"\n\n<CacheLine by';
  const props = check({ active: files[0].name, files, id: 3, pos: files[0].text.length }).items!;
  assert.ok(props.some(item => item.label === "bytes"));
  files[0].text = "<Unclosed>";
  assert.match(read(0).problems[0].message, /closing tag/);
  files[0].text = "export function Count({ n }) { return <strong>{n}</strong> }\n\n<Count n={4} />";
  assert.deepEqual(read(0).problems, []);
  files[2].text += "\nconst n: number = 'oops';";
  assert.match(read(2).problems[0].message, /not assignable/);
  files[2].text += "\nlineC";
  const items = check({ active: files[2].name, files, id: 2, pos: files[2].text.length }).items!;
  assert.ok(items.some(item => item.label === "lineCount"));
});
