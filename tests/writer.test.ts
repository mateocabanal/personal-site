import assert from "node:assert/strict";
import { test } from "node:test";
import { documentFile, filename, newPost, readFile, slug } from "../shell/writer/files.ts";
import { formatting, type Format } from "../shell/writer/format.ts";
import { article, outline } from "../shell/writer/preview.ts";

test("writer preserves UTF-8, BOM, CRLF, trailing whitespace, MDX, and unchanged mixed endings", async () => {
  const source = "\uFEFF---\r\ntitle: Vérité\r\n---\r\n<Graph data={rows} />  \r\n";
  const file = await readFile(new File([source], "draft.mdx"));
  assert.equal(file.name, "draft.mdx");
  assert.equal(file.text, "---\ntitle: Vérité\n---\n<Graph data={rows} />  \n");
  assert.equal(file.encode(file.text), source);
  assert.equal(file.encode(file.text + "😀\n"), source + "😀\r\n");
  const mixed = documentFile("demo.md", "one\rtwo\nthree\r\n");
  assert.equal(mixed.encode(mixed.text), "one\rtwo\nthree\r\n");
});

test("writer validates uploads and download names without guessing encodings", async () => {
  assert.equal(filename("new article"), "new article.md");
  assert.equal(filename("My File.MARKDOWN"), "My File.MARKDOWN");
  for (const name of ["", "../note.md", "a\\b.md", "image.svg", ".hidden", "post.md\0.txt"]) {
    assert.throws(() => filename(name));
  }
  await assert.rejects(readFile(new File([new Uint8Array([255])], "bad.md")), /UTF-8/);
  await assert.rejects(readFile(new File(["\0"], "binary.txt")), /UTF-8/);
  await assert.rejects(readFile(new File([new Uint8Array(2 ** 21 + 1)], "huge.md")), /2 MiB/);
});

test("writer creates Lume drafts and computes real heading positions outside front matter and code", () => {
  const title = 'JIT: "fast" #1';
  const text = newPost(title, "2026-12-12", "C++: step one") + "## First\n\n```md\n# Example\n```\n\n### Second";
  assert.equal(slug(title), "jit-fast-1");
  assert.equal(article(text).title, title);
  assert.equal(article(text).draft, true);
  assert.equal(article(text).description, "C++: step one");
  assert.deepEqual(outline(text), [
    { label: "First", line: 8, level: 2 }, { label: "Second", line: 14, level: 3 },
  ]);
  const body = "first\n---\ntext\n---\n";
  assert.equal(article(body).body, body);
  assert.ok(article("---\nkey: [\n---\n").error);
});

function format(text: string, from: number, to: number, type: Format) {
  const { changes, selection } = formatting(text, from, to, type);
  const result = text.slice(0, changes.from) + changes.insert + text.slice(changes.to);
  return { result, selected: result.slice(selection.anchor, selection.head ?? selection.anchor) };
}

test("formatting wraps visual selections and preserves line breaks", () => {
  assert.equal(format("abc def", 0, 3, "bold").result, "**abc** def");
  assert.equal(format("one\ntwo\n", 0, 8, "list").result, "- one\n- two\n");
  assert.equal(format("## title", 4, 4, "sub").result, "### title");
  assert.equal(format("\nabc", 0, 0, "heading").result, "## Heading\nabc");
  assert.equal(format("first\nsecond", 0, 12, "numbered").result, "1. first\n2. second");
  assert.equal(format("", 0, 0, "link").selected, "label");
});

test("inserting a block in normal mode keeps the last character on its line", () => {
  const table = format("Blog text", 8, 8, "table");
  assert.match(table.result, /^Blog text\n\n\| Column/);
  assert.equal(table.selected, "Column");
  assert.equal(format("x\n\ny", 3, 3, "math").result, "x\n\ny\n\n```math\nE = mc^2\n```\n");
});
