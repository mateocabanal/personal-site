import assert from "node:assert/strict";
import { test } from "node:test";
import { EditorState } from "@codemirror/state";
import { sourceLanguage } from "../shell/writer/language.ts";
import { liveMarkdown } from "../shell/writer/live.ts";

function buffer(doc: string) {
  return EditorState.create({
    doc, selection: { anchor: doc.length }, extensions: [sourceLanguage, liveMarkdown],
  });
}

function presentation(state: EditorState) {
  const { wrappers, decorations } = state.field(liveMarkdown);
  const blocks: string[] = [], hidden: string[] = [], completing: string[] = [];
  decorations.between(0, state.doc.length, (from, to, decoration) => {
    const text = state.sliceDoc(from, to);
    if (decoration.spec.widget) blocks.push(text);
    else if (decoration.spec.class === "md-complete") completing.push(text);
    else if (!decoration.spec.class) hidden.push(text);
  });
  return { fences: wrappers.size, blocks, hidden, completing };
}

test("writer renders a code fence on the closing keystroke and unwraps it on backspace", () => {
  const draft = "```rust\nfn main() {}\n``";
  const start = buffer(draft);
  assert.equal(presentation(start).fences, 0);
  const end = draft.length + 1;
  const closed = start.update({
    changes: { from: draft.length, insert: "`" }, selection: { anchor: end },
  }).state;
  assert.deepEqual(presentation(closed), {
    fences: 1, blocks: [], hidden: ["```"], completing: ["```"],
  });
  const reopened = closed.update({ changes: { from: end - 1, to: end } }).state;
  assert.equal(presentation(reopened).fences, 0);
  assert.equal(reopened.sliceDoc(), draft);

  const inside = closed.update({ selection: { anchor: draft.indexOf("main") } }).state;
  assert.deepEqual(presentation(inside).hidden, ["```", "```"]);
  const back = inside.update({ selection: { anchor: end } }).state;
  assert.deepEqual(presentation(back).completing, []);
  assert.deepEqual(presentation(back).hidden, ["```"]);
  assert.equal(back.sliceDoc(), draft + "`");
});

test("writer respects fence type, length, trailing text and independent blocks", () => {
  const first = "~~~python\nprint(123)\n~~~~\n\n";
  const next = "````js\nconst count = 5;\n";
  for (const close of ["", "```", "~~~~", "```` trailing"]) {
    assert.equal(presentation(buffer(first + next + close)).fences, 1);
  }
  assert.equal(presentation(buffer(first + next + "````")).fences, 2);
});

test("writer reveals Markdown across the active selection without rewriting the document", () => {
  const doc = "# Title\n\n**bold** and [link](url)\n\n";
  const start = buffer(doc);
  assert.deepEqual(presentation(start).hidden, ["# ", "**", "**", "[", "](url)"]);
  const heading = start.update({ selection: { anchor: 2 } }).state;
  assert.deepEqual(presentation(heading).hidden, ["**", "**", "[", "](url)"]);
  const selection = heading.update({ selection: { anchor: 2, head: doc.indexOf("bold") } }).state;
  assert.deepEqual(presentation(selection).hidden, []);
  assert.equal(selection.sliceDoc(), doc);
});

test("writer switches blog metadata, tables and math between rendering and source by cursor line", () => {
  const header = "---\ntitle: Hello\ndraft: true\n---";
  const table = "| A | B |\n|---|---|\n| 1 | 2 |";
  const math = "```math\nx^2\n```";
  const blocks = [header, table, math, "$$a+b$$"];
  const doc = blocks.join("\n\n") + "\n\n";
  const start = buffer(doc);
  assert.deepEqual(presentation(start).blocks, blocks);
  for (const block of blocks) {
    const inside = start.update({ selection: { anchor: doc.indexOf(block) + 1 } }).state;
    assert.deepEqual(presentation(inside).blocks, blocks.filter(other => other !== block));
    assert.equal(inside.sliceDoc(), doc);
  }
  assert.deepEqual(presentation(buffer("---\ntitle: [\n---\n\n")).blocks, []);
});
