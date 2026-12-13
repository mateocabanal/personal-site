import { StateEffect, StateField, type EditorState, type Range } from "@codemirror/state";
import { Decoration, EditorView, WidgetType } from "@codemirror/view";
import { highlightTree } from "@lezer/highlight";
import { highlighters } from "./language.ts";
import { tsxLanguage } from "@codemirror/lang-javascript";
import type { Problem, Span } from "./compiler/model.ts";
import { componentFrame } from "./sandbox.ts";

interface Output {
  spans: Span[];
  blocks: (Span & { html: string; client?: string })[];
  problems: Problem[];
}
export const showOutput = StateEffect.define<Output>();

class Preview extends WidgetType {
  html: string;
  close?: () => void;
  client?: string;
  constructor(html: string, client?: string) { super(); this.html = html; this.client = client; }
  eq(other: Preview) { return this.html === other.html && this.client === other.client; }

  toDOM(view: EditorView) {
    const box = document.createElement("div");
    box.className = "md-component";
    const edit = () => {
      const anchor = view.posAtDOM(box);
      view.dispatch({ selection: { anchor }, scrollIntoView: true });
      view.focus();
    };
    this.close = componentFrame(box, this.html, view, edit, this.client);
    return box;
  }
  destroy() { this.close?.(); }
}

class Message extends WidgetType {
  message: string;
  constructor(message: string) { super(); this.message = message; }
  eq(other: Message) { return this.message === other.message; }
  toDOM() {
    const node = document.createElement("div");
    node.className = "writer-problem";
    node.textContent = this.message;
    return node;
  }
}

// A selected MDX paragraph shows its source with the result below. The rest
// of the document reads as prose. A standalone TSX buffer always shows code.
function present(state: EditorState, data: Output) {
  const { doc, selection } = state;
  const marks: Range<Decoration>[] = [];
  for (const { from, to } of data.spans) {
    const tree = tsxLanguage.parser.parse(doc.sliceString(from, to));
    highlightTree(tree, highlighters, (start, end, name) => {
      marks.push(Decoration.mark({ class: name }).range(from + start, from + end));
    });
  }
  function below(pos: number, widget: WidgetType) {
    marks.push(Decoration.widget({ widget, block: true, side: 1 }).range(doc.lineAt(pos).to));
  }
  for (const { from, to, html, client } of data.blocks) {
    const widget = new Preview(html, client);
    const start = doc.lineAt(from).from, end = doc.lineAt(to).to;
    const overlaps = (range: Span) => start <= range.to && end >= range.from;
    if (from === to || selection.ranges.some(overlaps) || data.problems.some(overlaps)) {
      below(to, widget);
    } else {
      marks.push(Decoration.replace({ widget, block: true }).range(start, end));
    }
  }
  const lines = new Set<number>();
  for (const error of data.problems) {
    const line = doc.lineAt(error.from);
    if (lines.has(line.number)) continue;
    lines.add(line.number);
    below(error.from, new Message(error.message));
  }
  return { data, marks: Decoration.set(marks, true) };
}

const empty = { spans: [], blocks: [], problems: [] };
export const output = StateField.define({
  create: state => present(state, empty),
  update(value, tr) {
    const update = tr.effects.find(e => e.is(showOutput));
    if (update) return present(tr.state, update.value);
    if (tr.docChanged) {
      // Retain unaffected previews while the compiler runs in the background.
      function map<T extends Span>(items: T[]) {
        return items.filter(s => !tr.changes.touchesRange(s.from, s.to))
          .map(s => ({ ...s, from: tr.changes.mapPos(s.from), to: tr.changes.mapPos(s.to) }));
      }
      return present(tr.state, { spans: map(value.data.spans), blocks: map(value.data.blocks), problems: [] });
    }
    if (!tr.selection || !value.data.blocks.length) return value;
    const current = tr.state.selection.main, before = tr.startState.selection.main;
    if (current.empty && before.empty && tr.state.doc.lineAt(current.head).number ===
        tr.state.doc.lineAt(before.head).number) return value;
    return present(tr.state, value.data);
  },
  provide: field => EditorView.decorations.from(field, value => value.marks),
});
