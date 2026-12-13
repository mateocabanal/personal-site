import type { EditorView, Rect } from "@codemirror/view";
import type { Ledge } from "../../../backgrounds/scene.ts";
import type { Edit } from "./rhythm.ts";

export interface Point { x: number; y: number }
export interface Layout {
  cursor?: Point;
  selection?: Point;
  origin?: Point;
  ledges: Ledge[];
  reading: number;
  column: { left: number; width: number };
  paragraph?: { top: number; bottom: number };
  width: number;
  height: number;
  left: number;
  top: number;
  font: string;
}

// All DOM reads run in CodeMirror's measure phase, including wrapped lines
// and the real text width of rendered headings. Store viewport coordinates.
export function measure(view: EditorView, box: HTMLElement, edit?: Edit): Layout {
  const { doc, selection } = view.state;
  const { head, anchor } = selection.main;
  const frame = box.getBoundingClientRect();
  const scroll = view.scrollDOM.getBoundingClientRect();
  const style = getComputedStyle(view.contentDOM);
  const line = doc.lineAt(head);
  const lineHeight = view.defaultLineHeight;
  const value: Layout = {
    left: frame.left, top: frame.top, width: frame.width, height: scroll.bottom-frame.top,
    column: { left: scroll.left, width: scroll.width },
    font: style.fontSize + " " + style.fontFamily,
    reading: view.lineBlockAtHeight(scroll.top - view.documentTop + scroll.height*.28).from,
    ledges: [],
  };
  function point(rect?: Rect | null): Point | undefined {
    if (!rect || rect.bottom <= scroll.top || rect.top >= scroll.bottom ||
      rect.left < scroll.left || rect.left > scroll.right) return;
    return { x: (rect.left+rect.right)/2, y: (rect.top+rect.bottom)/2 };
  }
  const caret = view.coordsAtPos(head);
  const block = box.dataset.mode === "normal" && head < line.to;
  value.cursor = point(block ? view.coordsForChar(head) ?? caret : caret);
  if (edit && edit.pos <= doc.length) {
    const glyph = edit.kind === "period" ? view.coordsForChar(edit.pos) : null;
    value.origin = point(glyph ?? view.coordsAtPos(edit.pos));
    if (value.origin && edit.kind === "period") value.origin.y += lineHeight*.21;
  }
  if (head !== anchor) {
    const a = point(view.coordsAtPos(anchor)), b = value.cursor;
    value.selection = a && b ? { x: (a.x+b.x)/2, y: (a.y+b.y)/2 } : a ?? b;
  }
  if (value.cursor && caret) {
    let first = line, last = line;
    for (let i = 0; i < 5 && first.number > 1 && first.text.trim(); i++) {
      const prev = doc.line(first.number-1);
      if (!prev.text.trim()) break;
      first = prev;
    }
    for (let i = 0; i < 5 && last.number < doc.lines && last.text.trim(); i++) {
      const next = doc.line(last.number+1);
      if (!next.text.trim()) break;
      last = next;
    }
    const top = view.documentTop;
    value.paragraph = {
      top: Math.max(caret.top-5*lineHeight, top+view.lineBlockAt(first.from).top),
      bottom: Math.min(caret.bottom+5*lineHeight, top+view.lineBlockAt(last.to).bottom),
    };
  }

  const range = document.createRange();
  for (const el of view.contentDOM.querySelectorAll(".md-heading, .md-block :is(h1,h2,h3,h4,h5,h6,hr)")) {
    range.selectNodeContents(el);
    const rect = el.tagName === "HR" ? el.getBoundingClientRect() : range.getBoundingClientRect();
    if (!rect || rect.width < 8 || rect.top < scroll.top+6 || rect.top > scroll.bottom-8) continue;
    value.ledges.push({ left: rect.left, right: rect.right, y: Math.round(rect.top)-1 });
    if (value.ledges.length === 12) break;
  }
  return value;
}
