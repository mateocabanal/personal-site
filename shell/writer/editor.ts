import { EditorView, drawSelection, keymap, lineNumbers, highlightActiveLine, highlightActiveLineGutter, placeholder, type ViewUpdate } from "@codemirror/view";
import { Compartment, EditorSelection, EditorState, type Extension, type SelectionRange } from "@codemirror/state";
import { javascript } from "@codemirror/lang-javascript";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { bracketMatching } from "@codemirror/language";
import { vim, getCM, Vim } from "@replit/codemirror-vim";
import { formatting, type Format } from "./format.ts";
import { liveMarkdown } from "./live.ts";
import { highlighting, sourceLanguage } from "./language.ts";
import { isCode } from "./paths.ts";
import type { Buffer } from "./project.ts";

interface Callbacks {
  update(change: ViewUpdate): void;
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
  colorscheme: "colo",
  example: "example", buffers: "buffers", bnext: "bn", bprevious: "bp", bdelete: "bd", buffer: "b", export: "export",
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

const language = new Compartment();
const features = new Compartment();
function syntax(name: string) {
  return isCode(name) ? javascript({ typescript: true, jsx: /\.tsx$/i.test(name) }) : [sourceLanguage, liveMarkdown];
}

export function createEditor(parent: HTMLElement, buffer: Buffer, callbacks: Callbacks) {
  const state = buffer.state ?? EditorState.create({
    doc: buffer.text,
    extensions: [
      vim(), lineNumbers(), drawSelection(), history(), highlighting, language.of(syntax(buffer.file.name)), features.of([]),
      // Leave two cells in the placeholder itself for Vim's block cursor.
      placeholder("\u00a0\u00a0" + (matchMedia("(pointer: coarse)").matches ? "Tap to write" : "Press i to start writing")),
      highlightActiveLine(), highlightActiveLineGutter(), bracketMatching(),
      EditorView.lineWrapping, EditorState.tabSize.of(4),
      EditorView.theme({}, { dark: true }),
      EditorView.contentAttributes.of({
        "aria-label": "Writer source", autocorrect: "off", autocapitalize: "off", spellcheck: "false",
      }),
      keymap.of([indentWithTab, ...defaultKeymap, ...historyKeymap]),
      EditorView.updateListener.of(update => {
        callbacks.update(update);
        if (update.docChanged) callbacks.change(update.state.doc.toString());
        if (update.docChanged || update.selectionSet) {
          const { doc, selection } = update.state;
          const line = doc.lineAt(selection.main.head);
          callbacks.position(line.number, selection.main.head - line.from + 1, doc.lines);
        }
      }),
    ],
  });
  const view = new WriterView({ parent, state });
  view.scrollDOM.scrollTop = buffer.scroll;
  const cm = getCM(view)!;
  handlers.set(cm, callbacks);
  cm.on("vim-mode-change", () => callbacks.mode(cm.state.vim?.mode || "normal"));
  callbacks.mode("normal");
  const head = state.selection.main.head;
  const line = state.doc.lineAt(head);
  callbacks.position(line.number, head - line.from + 1, state.doc.lines);
  const key = (value: string) => Vim.handleKey(cm, value, "user");
  function insert() {
    if (cm.state.vim?.visualMode) key("<Esc>");
    if (!cm.state.vim?.insertMode) key("i");
    view.focus();
  }
  return {
    view, insert,
    configure(extensions: Extension) {
      view.dispatch({ effects: [language.reconfigure(syntax(buffer.file.name)), features.reconfigure(extensions)] });
    },
    escape() { key("<Esc>"); view.focus(); },
    format(type: Format, option?: string) {
      const { from, to } = view.state.selection.main;
      const edit = formatting(view.state.doc.toString(), from, to, type, option);
      insert();
      view.dispatch({ ...edit, scrollIntoView: true, userEvent: "input" });
    },
    destroy(keep = false) {
      if (keep) {
        if (cm.state.vim?.insertMode || cm.state.vim?.visualMode) key("<Esc>");
        buffer.scroll = view.scrollDOM.scrollTop;
        buffer.state = view.state.update({ effects: features.reconfigure([]) }).state;
      }
      handlers.delete(cm);
      view.destroy();
      // A new document starts without the previous file's registers or searches.
      Vim.resetVimGlobalState_();
    },
  };
}
