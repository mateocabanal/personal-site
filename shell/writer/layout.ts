import { formats, type Format } from "./format.ts";
import { extensions } from "./files.ts";
import styles from "./writer.css";

const welcome = `
  <div class="welcome">
    <pre aria-label="writer" role="img">█   █ ████  ███ █████ █████ ████
█   █ █   █  █    █   █     █   █
█ █ █ ████   █    █   ████  ████
█ █ █ █  █   █    █   █     █  █
 █ █  █   █ ███   █   █████ █   █</pre>
    <p>Markdown <span>/</span> Vim <span>/</span> mateo.term</p>
    <div class="quick">
      <button data-do="insert"><kbd>i</kbd> Start writing</button>
      <button data-do="post"><kbd>:post</kbd> New blog post</button>
      <button data-do="open"><kbd>:e</kbd> Open local file</button>
      <button data-do="save"><kbd>:w</kbd> Download file</button>
      <button data-do="help"><kbd>:help</kbd> Key reference</button>
    </div>
    <p>Files stay in this tab. Drop a file to open it.</p>
  </div>`;

export function formatKeys(types: Format[]) {
  return types.map(type => `<button data-format="${type}">${formats[type][0]}</button>`).join("");
}

export function layout() {
  const root = document.createElement("dialog");
  root.className = "writer";
  root.setAttribute("aria-label", "Writer · Vim Markdown editor");
  root.innerHTML = `
    <div class="bar">
      <div class="brand"><span>visitor@web:~$ </span>writer<span class="pixel"></span></div>
      <div class="views" role="group" aria-label="Layout">
        <button data-do="source">edit</button><button data-do="split">split</button><button data-do="preview">preview</button>
      </div>
      <div class="files">
        <button data-do="new" title="New file or blog post">new</button>
        <button data-do="open" title="Upload a local file (:e)">open</button>
        <button data-do="save" title="Download file (:w)">save</button>
        <button data-do="help" title="Key reference (:help)">help</button>
        <button data-do="quit" title="Return to terminal (:q)">quit</button>
      </div>
    </div>
    <div class="panes">
      <section class="source" aria-label="Editor">
        <div class="tools" role="group" aria-label="Markdown formatting">
          <button data-do="undo" title="Undo (u)">undo</button><button data-do="redo" title="Redo (Ctrl+R)">redo</button>
          <i></i>
          ${formatKeys(["heading", "bold", "italic", "code", "link", "quote", "list"])}
          <button data-do="format">+ more</button>
        </div>
        <div class="buffer"></div>
      </section>
      <section class="reader" aria-label="Live preview">
        <div class="preview-head"><span>● live preview</span><button data-do="outline">[ outline ]</button></div>
        <div class="paper" tabindex="0">${welcome}<article hidden></article></div>
      </section>
    </div>
    <div class="status">
      <button data-do="mode" title="Toggle insert and normal mode"></button>
      <button data-do="rename" title="Rename this download"></button>
      <span class="modified"></span>
      <span class="counts"></span>
      <span class="position"></span>
    </div>
    <div class="command"><span role="status"></span><button data-do="outline">[ outline ]</button></div>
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
    <dt>v / V</dt><dd>Select text / lines, then use the format bar</dd>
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
    <dt>:split</dt><dd>Live preview · :source and :preview expand a pane</dd>
  </dl>
  <p>Files stay in memory. Save downloads a copy. It never overwrites the original or publishes a post.</p>
  <p>HTML and MDX stay text. Remote images are shown as labels. Preview is an approximation of the published article.</p>`;
