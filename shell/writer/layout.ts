import { formats, type Format } from "./format.ts";
import { extensions } from "./files.ts";
import styles from "./writer.css";

export function formatKeys(types: Format[]) {
  return types.map(type => `<button data-format="${type}">${formats[type][0]}</button>`).join("");
}

export function layout() {
  const root = document.createElement("dialog");
  root.className = "writer";
  root.setAttribute("aria-label", "Writer · Vim Markdown editor");
  root.innerHTML = `
    <div class="buffer"></div>
    <div class="status">
      <button data-do="mode" title="Toggle insert and normal mode"></button>
      <button data-do="rename" title="Rename this download"></button>
      <span class="modified"></span>
      <span class="notice" role="status"></span>
      <span class="counts"></span>
      <span class="position"></span>
      <button data-do="open" title="Open a local file (:e)">[ open ]</button>
      <button data-do="save" title="Download file (:w)">[ save ]</button>
      <button data-do="menu" title="Writer menu (F1)">[ menu ]</button>
    </div>
    <input type="file" accept="${extensions}" hidden>
    <dialog class="sheet" aria-labelledby="writer-title"></dialog>`;
  const css = document.createElement("style");
  css.textContent = styles;
  root.append(css);
  return root;
}

export const help = `
  <dl>
    <dt>i / a / o</dt><dd>Insert before, append, open a line below</dd>
    <dt>Esc</dt><dd>Normal mode · tap the mode label on touch</dd>
    <dt>h j k l</dt><dd>Left, down, up, right · w / b move by word</dd>
    <dt>gg / G</dt><dd>First / last line · :42 jumps to line 42</dd>
    <dt>v / V</dt><dd>Select text / lines, then choose Menu → Format</dd>
    <dt>y / d / p</dt><dd>Yank, delete, paste · dd deletes a line</dd>
    <dt>u / Ctrl+R</dt><dd>Undo / redo</dd>
    <dt>/text</dt><dd>Search · n / N next / previous</dd>
    <dt>:%s/a/b/g</dt><dd>Replace all a with b</dd>
    <dt>:new / :post</dt><dd>Blank buffer / Lume blog draft</dd>
    <dt>:e</dt><dd>Open a UTF-8 file up to 2 MiB or drop it here</dd>
    <dt>:w [name.md]</dt><dd>Download · Ctrl or Cmd + S also saves</dd>
    <dt>:wq</dt><dd>Download and return to the terminal</dd>
    <dt>:q / :q!</dt><dd>Quit / discard unsaved edits and quit</dd>
    <dt>:format</dt><dd>Formatting, tables, equations and code blocks</dd>
    <dt>:outline</dt><dd>Jump to a heading</dd>
    <dt>F1</dt><dd>Open the writer menu</dd>
  </dl>
  <p>Files stay in memory. Save downloads a copy. It never overwrites the original or publishes a post.</p>
  <p>Move onto a formatted line to edit its Markdown. Close a code fence to render the block. HTML and MDX stay text and remote images appear as labels.</p>`;
