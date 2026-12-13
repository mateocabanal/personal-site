import { EditorView, drawSelection, keymap, lineNumbers, highlightActiveLine, highlightActiveLineGutter, placeholder } from "@codemirror/view";
import { EditorSelection, EditorState, type SelectionRange } from "@codemirror/state";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { bracketMatching } from "@codemirror/language";
import { vim, getCM, Vim } from "@replit/codemirror-vim";
import { formatting, type Format } from "./format.ts";
import { liveMarkdown } from "./live.ts";
import { sourceLanguage } from "./language.ts";

interface Callbacks {
  change(text: string): void;
  position(line: number, column: number, lines: number): void;
  mode(value: string): void;
  command(name: string, arg: string): void;
}

// Ex definitions are global to the library. Keep the handlers tied to the
// current view so reopening writer never acts on an earlier buffer.
const handlers = new WeakMap<object, Callbacks>();
for (const [name, prefix] of Object.entries({
  write: "w", quit: "q", edit: "e", wq: "wq", xit: "x", new: "new", post: "post",
  help: "h", menu: "menu", outline: "out", format: "form",
})) {
  Vim.defineEx(name, prefix, (cm, params) => {
    const arg = params.argString?.trim() ?? "";
    // Let the Vim prompt return focus before showing another dialog.
    queueMicrotask(() => handlers.get(cm)?.command(name, arg));
  });
}

// Block widgets behave like folds to CodeMirror. Keep j/k and the arrow keys
// from skipping their source lines, while retaining wrapping and page motions.
class WriterView extends EditorView {
  override moveVertically(start: SelectionRange, forward: boolean, distance?: number) {
    const next = super.moveVertically(start, forward, distance);
    if (distance !== undefined) return next;
    const { doc } = this.state;
    const here = doc.lineAt(start.head);
    if (Math.abs(doc.lineAt(next.head).number - here.number) <= 1) return next;
    const target = doc.line(here.number + (forward ? 1 : -1));
    const column = Math.min(start.head - here.from, target.length);
    return EditorSelection.cursor(target.from + column, 0, undefined, next.goalColumn);
  }
}

export function createEditor(parent: HTMLElement, doc: string, callbacks: Callbacks) {
  const view = new WriterView({
    parent, doc,
    extensions: [
      vim(), lineNumbers(), drawSelection(), history(), sourceLanguage, liveMarkdown,
      // Leave two cells in the placeholder itself for Vim's block cursor.
      placeholder("\u00a0\u00a0" + (matchMedia("(pointer: coarse)").matches ? "Tap to write" : "Press i to start writing")),
      highlightActiveLine(), highlightActiveLineGutter(), bracketMatching(),
      EditorView.lineWrapping, EditorState.tabSize.of(4),
      EditorView.theme({}, { dark: true }),
      EditorView.contentAttributes.of({
        "aria-label": "Markdown source", autocorrect: "off", autocapitalize: "off", spellcheck: "false",
      }),
      keymap.of([indentWithTab, ...defaultKeymap, ...historyKeymap]),
      EditorView.updateListener.of(update => {
        if (update.docChanged) callbacks.change(update.state.doc.toString());
        if (update.docChanged || update.selectionSet) {
          const { doc, selection } = update.state;
          const line = doc.lineAt(selection.main.head);
          callbacks.position(line.number, selection.main.head - line.from + 1, doc.lines);
        }
      }),
    ],
  });
  const cm = getCM(view)!;
  handlers.set(cm, callbacks);
  cm.on("vim-mode-change", () => callbacks.mode(cm.state.vim?.mode || "normal"));
  callbacks.mode("normal");
  callbacks.position(1, 1, view.state.doc.lines);
  const key = (value: string) => Vim.handleKey(cm, value, "user");
  function insert() {
    if (cm.state.vim?.visualMode) key("<Esc>");
    if (!cm.state.vim?.insertMode) key("i");
    view.focus();
  }
  return {
    view, insert,
    escape() { key("<Esc>"); view.focus(); },
    format(type: Format, option?: string) {
      const { from, to } = view.state.selection.main;
      const edit = formatting(view.state.doc.toString(), from, to, type, option);
      insert();
      view.dispatch({ ...edit, scrollIntoView: true, userEvent: "input" });
    },
    destroy() {
      handlers.delete(cm);
      view.destroy();
      // A new document starts without the previous file's registers or searches.
      Vim.resetVimGlobalState_();
    },
  };
}
