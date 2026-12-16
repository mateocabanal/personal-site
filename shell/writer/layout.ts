import { formats, type Format } from "./format.ts";
import { extensions } from "./files.ts";
import styles from "./writer.css";
import { currentScheme, paletteCSS } from "../syntax.ts";

export function formatKeys(types: Format[]) {
  return types.map(type => `<button data-format="${type}">${formats[type][0]}</button>`).join("");
}

export function layout() {
  document.documentElement.dataset.syntax = currentScheme();
  const root = document.createElement("dialog");
  root.className = "writer";
  root.setAttribute("aria-label", "Writer · Vim Markdown editor");
  root.innerHTML = `
    <div class="buffer"></div>
    <div class="status">
      <button data-do="mode" title="Toggle insert and normal mode"></button>
      <button data-do="buffers" title="Switch buffer (:buffers)" hidden></button>
      <button data-do="rename" title="Rename this file"></button>
      <span class="modified"></span>
      <span class="notice" role="status"></span>
      <span class="counts"></span>
      <span class="position"></span>
      <button data-do="open" title="Open a local file (:e)">[ open ]</button>
      <button data-do="save" title="Save file (:w)">[ save ]</button>
      <button data-do="menu" title="Writer menu (F1)">[ menu ]</button>
    </div>
    <input type="file" accept="${extensions},.zip" multiple hidden>
    <dialog class="sheet" aria-labelledby="writer-title"></dialog>`;
  const css = document.createElement("style");
  css.textContent = paletteCSS() + styles;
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
    <dt>:e</dt><dd>Upload files or a project ZIP, or drop them here</dd>
    <dt>:e path</dt><dd>Open or create a file, e.g. blog/cache.mdx</dd>
    <dt>:buffers</dt><dd>Choose a buffer · :bn / :bp cycle · :b 2 jumps to buffer 2</dd>
    <dt>:bd / :bd!</dt><dd>Close this buffer / discard it</dd>
    <dt>:example</dt><dd>Try an interactive MDX post with TSX and #hooks</dd>
    <dt>:example ascii</dt><dd>Draw an animated square in MDX with #ascii</dd>
    <dt>:example 3d</dt><dd>Render a rotating ASCII cube with shaded faces</dd>
    <dt>Ctrl+Space</dt><dd>Complete code or a relative import in Insert mode</dd>
    <dt>:export</dt><dd>Download all buffers as writer.zip</dd>
    <dt>:w [name.md]</dt><dd>Save locally or download · Ctrl or Cmd + S also saves</dd>
    <dt>:wq</dt><dd>Save and quit · export projects as ZIP</dd>
    <dt>:q / :q!</dt><dd>Quit / discard unsaved edits and quit</dd>
    <dt>:format</dt><dd>Formatting, tables, equations and code blocks</dd>
    <dt>:outline</dt><dd>Jump to a heading</dd>
    <dt>:colorscheme</dt><dd>Compare syntax colors · :colo ember selects Ember</dd>
    <dt>F1</dt><dd>Open the writer menu</dd>
  </dl>
  <p>Files opened under /local autosave in this browser. Other files stay in memory until downloaded. Saving never publishes a post.</p>
  <p>Import useMount from "#hooks" inside an MDX file and call it in an exported component that returns one HTML element. For separate TSX modules, see :example. Run enables client code and inline scripts for that output. Only run code you trust.</p>`;
