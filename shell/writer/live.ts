import { syntaxTree } from "@codemirror/language";
import { StateField, type EditorState, type Range } from "@codemirror/state";
import { BlockWrapper, Decoration, EditorView, WidgetType } from "@codemirror/view";
import { article, render } from "./preview.ts";

// Only content that needs a different layout (such as a table) replaces
// whole lines. Text, including the code in fences, remains editable in place.
class MarkdownBlock extends WidgetType {
  readonly source: string;
  constructor(source: string) {
    super();
    this.source = source;
  }

  eq(other: MarkdownBlock) { return this.source === other.source; }

  toDOM(view: EditorView) {
    const element = document.createElement("div");
    element.className = "md-block";
    try {
      render(element, article(this.source), () => view.requestMeasure());
    } catch {
      element.textContent = this.source;
    }
    element.onclick = event => {
      event.preventDefault();
      const anchor = view.posAtDOM(element);
      view.dispatch({ selection: { anchor }, scrollIntoView: true });
      view.focus();
    };
    return element;
  }
}

const fence = BlockWrapper.create({ tagName: "div", attributes: { class: "md-fence" } });
const hidden = Decoration.replace({});

function activeLines(state: EditorState) {
  return state.selection.ranges.map(({ from, to }) => ({
    from: state.doc.lineAt(from).from, to: state.doc.lineAt(to).to,
  }));
}

function decorate(state: EditorState, justEdited = false) {
  const { doc } = state;
  const active = activeLines(state);
  const editing = (from: number, to: number) => active.some(range => from <= range.to && to >= range.from);
  const decorations: Range<Decoration>[] = [];
  const wrappers: Range<BlockWrapper>[] = [];
  let completedAt: number | undefined;
  const line = (pos: number, name: string) =>
    decorations.push(Decoration.line({ class: name }).range(doc.lineAt(pos).from));
  const mark = (from: number, to: number, name: string) =>
    decorations.push(Decoration.mark({ class: name }).range(from, to));
  function hide(from: number, to: number) {
    if (to > from && !editing(from, to)) decorations.push(hidden.range(from, to));
  }
  function block(from: number, to: number) {
    const widget = new MarkdownBlock(doc.sliceString(from, to));
    decorations.push(Decoration.replace({ block: true, widget }).range(from, to));
  }

  syntaxTree(state).iterate({
    enter(ref) {
      const { from, to, name } = ref;
      if (from === to) return false;
      if (name === "FencedCode") {
        // Lezer emits a FencedCode node even for an unfinished block.
        // Two CodeMarks mean the closing character and length really match.
        const [open, close] = ref.node.getChildren("CodeMark");
        if (!close) return false;
        const info = ref.node.getChild("CodeInfo");
        if (info && doc.sliceString(info.from, info.to) === "math" && !editing(from, to)) {
          block(from, to);
          return false;
        }
        wrappers.push(fence.range(doc.lineAt(from).from, to));
        line(open.from, "md-code-start");
        line(close.from, "md-code-end");
        hide(open.from, open.to);
        // The last keystroke completes the block instantly. Returning to
        // the closing delimiter with Vim exposes all of it for editing.
        if (justEdited && state.selection.main.empty && state.selection.main.head === close.to) {
          completedAt = close.to;
          mark(close.from, close.to, "md-complete");
        } else hide(close.from, close.to);
        return false;
      }
      if (name === "Frontmatter") {
        const end = doc.lineAt(to - 1).to;
        if (!editing(from, end) && ref.node.getChildren("DashLine").length === 2 &&
            article(doc.sliceString(from, end)).title) block(from, end);
        return false;
      }
      if (name === "Table" || name === "HorizontalRule" || name.startsWith("SetextHeading")) {
        if (!editing(from, to)) block(from, to);
        return false;
      }
      if (name === "Paragraph" && !editing(from, to)) {
        const value = doc.sliceString(from, to);
        if (ref.node.getChild("Image") || /\$\$[\s\S]+?\$\$|\^\[[^\]]+\]|\\\\\(/.test(value)) {
          block(from, to);
          return false;
        }
      }
      if (name.startsWith("ATXHeading")) {
        line(from, "md-heading md-h" + name.at(-1));
        const [start, end] = ref.node.getChildren("HeaderMark");
        hide(start.from, Math.min(start.to + 1, to));
        if (end) hide(end.from, end.to);
      } else if (name === "Link" && ref.node.getChild("URL")) {
        const [start, end] = ref.node.getChildren("LinkMark");
        if (end && !editing(from, to)) {
          hide(start.from, start.to);
          hide(end.from, to);
        }
      } else if (name === "EmphasisMark" || name === "StrikethroughMark" || name === "CodeMark") {
        if (ref.node.parent && !editing(ref.node.parent.from, ref.node.parent.to)) hide(from, to);
      } else if (name === "Strikethrough") {
        mark(from, to, "md-strike");
      } else if (name === "InlineCode") {
        mark(from, to, "md-inline-code");
      } else if (name === "QuoteMark") {
        line(from, "md-quote");
        hide(from, to);
      } else if (name === "CodeBlock" || name === "HTMLBlock" || name === "HTMLTag") {
        return false;
      }
    },
  });
  return {
    active, completedAt, decorations: Decoration.set(decorations, true), wrappers: BlockWrapper.set(wrappers, true),
  };
}

// Decorations never modify the Markdown or create entries in Vim's undo log.
export const liveMarkdown = StateField.define({
  create: decorate,
  update(previous, tr) {
    const cursor = tr.state.selection.main;
    const stillComplete = cursor.empty && previous.completedAt === cursor.head;
    if (syntaxTree(tr.startState) === syntaxTree(tr.state) && !tr.docChanged) {
      if (!tr.selection) return previous;
      const current = activeLines(tr.state);
      if ((previous.completedAt === undefined || stillComplete) &&
          current.length === previous.active.length && current.every(({ from, to }, i) =>
            from === previous.active[i].from && to === previous.active[i].to)) return previous;
    }
    return decorate(tr.state, tr.docChanged || stillComplete);
  },
  provide: field => [
    EditorView.decorations.from(field, value => value.decorations),
    EditorView.blockWrappers.from(field, value => value.wrappers),
  ],
});
