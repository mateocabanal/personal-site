import { undo, redo } from "@codemirror/commands";
import { createEditor } from "./editor.ts";
import { documentFile, download, filename, readFile } from "./files.ts";
import type { Format } from "./format.ts";
import { layout } from "./layout.ts";
import { article, render } from "./preview.ts";
import { sheets } from "./sheets.ts";

type Pane = "source" | "preview" | "split";

export async function write(name: string, signal: AbortSignal) {
  const root = layout();
  const find = <T extends HTMLElement = HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
  const parent = find(".buffer"), paper = find(".paper"), preview = find("article");
  const picker = find<HTMLInputElement>("input[type=file]");
  const sheet = find<HTMLDialogElement>(".sheet");
  const message = find(".command span");
  const mode = find('[data-do="mode"]');
  const controller = new AbortController();
  const lifetime = { signal: controller.signal };
  let resolve!: () => void;
  const promise = new Promise<void>(done => { resolve = done; });
  let editor!: ReturnType<typeof createEditor>;
  let current = documentFile(name), text = "", saved = "";
  let pane: Pane = matchMedia("(max-width: 800px)").matches ? "source" : "split";
  let previewTimer = 0, messageTimer = 0, request = 0;
  const panels = sheets(sheet, focus);

  function focus() {
    if (pane === "preview") paper.focus();
    else editor.view.focus();
  }

  function hint() {
    const value = mode.textContent ?? "";
    const small = root.clientWidth < 580;
    message.textContent = pane === "preview" ? "Esc  back to editor" :
      small ? (value === "NORMAL" ? "i insert   :w save   :q quit" : "Esc normal   Ctrl+S save") :
      value === "INSERT" ? "Esc  normal    Ctrl+S  download" :
      value.startsWith("VISUAL") ? "y  yank    d  cut    :format  style    Esc  normal" :
      "i  insert    v  select    /  search    :w  save    :q  quit";
  }

  function notify(value: string) {
    message.textContent = value;
    window.clearTimeout(messageTimer);
    messageTimer = window.setTimeout(hint, 5000);
  }

  function updateFile() {
    find('[data-do="rename"]').textContent = current.name;
    find(".modified").textContent = text === saved ? "" : "[+]";
  }

  function refresh() {
    window.clearTimeout(previewTimer);
    const data = article(text);
    const words = data.body.match(/\S+/g)?.length ?? 0;
    find(".counts").textContent = words + (words === 1 ? " word" : " words") +
      (words ? "  /  " + Math.ceil(words / 220) + " min" : "");
    if (pane === "source") return;
    find(".welcome").hidden = !!text;
    preview.hidden = !text;
    if (!text) preview.replaceChildren();
    else {
      try { render(preview, data); }
      catch { preview.textContent = "Preview unavailable. Your source is still editable."; }
    }
  }

  function changePane(next: Pane) {
    pane = next;
    root.dataset.pane = pane;
    for (const button of root.querySelectorAll<HTMLButtonElement>(".views button")) {
      button.setAttribute("aria-pressed", String(button.dataset.do === pane));
    }
    refresh();
    hint();
    editor.view.requestMeasure();
    focus();
  }

  function reveal() {
    if (pane === "preview") changePane("source");
  }

  function replace(file: ReturnType<typeof documentFile>, draft = false) {
    editor?.destroy();
    current = file;
    text = current.text;
    saved = draft ? "" : text;
    paper.scrollTop = 0;
    updateFile();
    editor = createEditor(parent, text, {
      command,
      mode(value) {
        mode.textContent = value.toUpperCase();
        root.dataset.mode = value;
        hint();
      },
      position(line, column, lines) {
        find(".position").textContent = `${line}:${column}  ${Math.round(100 * line / lines)}%`;
      },
      change(value) {
        text = value;
        updateFile();
        window.clearTimeout(previewTimer);
        previewTimer = window.setTimeout(refresh, 120);
      },
    });
    const scroll = editor.view.scrollDOM;
    scroll.onscroll = () => {
      if (pane !== "split") return;
      const fraction = scroll.scrollTop / Math.max(1, scroll.scrollHeight - scroll.clientHeight);
      paper.scrollTop = fraction * (paper.scrollHeight - paper.clientHeight);
    };
    changePane(pane === "preview" ? "source" : pane);
    if (draft) {
      editor.view.dispatch({ selection: { anchor: text.length }, scrollIntoView: true });
      editor.insert();
    }
  }

  function save(as?: string) {
    const name = as ? filename(as) : current.name;
    download(name, current.encode(text));
    current.name = name;
    saved = text;
    updateFile();
    notify("Download started · " + name);
  }

  function guard(next: () => void) {
    if (text !== saved) panels.confirm(next, save);
    else next();
  }

  async function upload(file: File) {
    const id = ++request;
    try {
      const next = await readFile(file);
      if (id === request && !controller.signal.aborted && !sheet.open) guard(() => replace(next));
    } catch (error) {
      if (!controller.signal.aborted) notify((error as Error).message);
    }
  }

  function format(kind: Format) {
    reveal();
    if (kind === "link" || kind === "image") return panels.destination(kind, url => editor.format(kind, url));
    if (kind === "block") return panels.language(language => editor.format(kind, language));
    editor.format(kind);
  }

  function command(action: string, arg = "") {
    const blank = () => replace(documentFile("untitled.md"));
    try {
      switch (action) {
        case "write": case "save": save(arg); focus(); break;
        case "wq": case "xit": save(arg); resolve(); break;
        case "quit":
          if (arg === "!") resolve();
          else guard(resolve);
          break;
        case "rename": panels.rename(current.name, name => { current.name = name; updateFile(); }); break;
        case "edit": case "open": focus(); picker.click(); break;
        case "new": guard(blank); break;
        case "create": case "post":
          guard(() => panels.post((name, body) => replace(documentFile(name, body), true),
            action === "create" ? blank : undefined));
          break;
        case "source": case "preview": case "split": changePane(action); break;
        case "help": panels.help(); break;
        case "format": panels.format(format); break;
        case "outline": panels.outline(text, line => {
          reveal();
          editor.view.dispatch({ selection: { anchor: editor.view.state.doc.line(line).from }, scrollIntoView: true });
        }); break;
        case "insert": reveal(); editor.insert(); break;
        case "mode":
          reveal();
          if (mode.textContent === "NORMAL") editor.insert();
          else editor.escape();
          break;
        case "undo": case "redo":
          (action === "undo" ? undo : redo)(editor.view);
          focus();
          break;
      }
    } catch (error) {
      notify((error as Error).message);
    }
  }

  root.onclick = event => {
    event.stopPropagation();
    const button = (event.target as Element).closest("button");
    if (!button || !root.contains(button) || sheet.contains(button)) return;
    if (button.dataset.format) format(button.dataset.format as Format);
    else if (button.dataset.do) command(button.dataset.do === "new" ? "create" : button.dataset.do);
  };
  // Tapping the text surface with no hardware keyboard should allow typing.
  parent.addEventListener("pointerup", event => {
    if (event.pointerType === "touch" && mode.textContent === "NORMAL") editor.insert();
  });
  // Keep visual selections intact while using the format bar.
  find(".tools").onmousedown = event => event.preventDefault();
  root.oncancel = event => { event.preventDefault(); focus(); };
  root.addEventListener("keydown", event => {
    if (sheet.open || event.isComposing) return;
    const modifier = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();
    if (modifier && ["s", "o"].includes(key)) {
      event.preventDefault();
      event.stopPropagation();
      command(key === "s" ? "write" : "open");
    } else if (key === "escape" && pane === "preview") {
      event.preventDefault();
      changePane("source");
    } else if (event.key === "F1") {
      event.preventDefault();
      panels.help();
    }
  }, true);
  picker.onchange = () => {
    const file = picker.files?.[0];
    picker.value = "";
    if (file) void upload(file);
  };
  for (const type of ["dragover", "drop"] as const) {
    root.addEventListener(type, event => {
      if (!event.dataTransfer?.types.includes("Files")) return;
      event.preventDefault();
      event.stopPropagation();
      if (type !== "drop" || sheet.open) return;
      const files = event.dataTransfer.files;
      if (files.length === 1) void upload(files[0]);
      else notify("Drop one text file at a time.");
    }, true);
  }
  window.addEventListener("beforeunload", event => {
    if (text !== saved) { event.preventDefault(); event.returnValue = true; }
  }, lifetime);
  // Mobile browsers can leave the layout viewport behind the soft keyboard.
  const viewport = window.visualViewport;
  if (viewport) {
    const resize = () => {
      if (viewport.scale === 1) {
        root.style.height = Math.round(viewport.height) + "px";
        root.style.top = Math.round(viewport.offsetTop) + "px";
      }
    };
    viewport.addEventListener("resize", resize, lifetime);
    viewport.addEventListener("scroll", resize, lifetime);
    resize();
  }
  signal.addEventListener("abort", () => resolve(), lifetime);
  const previous = document.activeElement;
  document.body.append(root);
  try {
    root.showModal();
    replace(current);
    await promise;
  } finally {
    controller.abort();
    window.clearTimeout(previewTimer);
    window.clearTimeout(messageTimer);
    editor?.destroy();
    root.close();
    root.remove();
    if (previous instanceof HTMLElement) previous.focus({ preventScroll: true });
  }
}
