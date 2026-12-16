import { undo, redo } from "@codemirror/commands";
import { createEditor } from "./editor.ts";
import { writerEffects } from "./effects/index.ts";
import { documentFile, download, readFile } from "./files.ts";
import { isCode, isProgram, projectPath } from "./paths.ts";
import { dirty, markSaved, maxBytes, maxFiles, Project, type Buffer } from "./project.ts";
import { example } from "./example.ts";
import type { Format } from "./format.ts";
import { layout } from "./layout.ts";
import { article } from "./preview.ts";
import { sheets } from "./sheets.ts";
import { localRoot, type LocalDrive } from "../local-drive.ts";
import { chooseScheme } from "../syntax.ts";

export async function write(name: string, signal: AbortSignal, drive?: LocalDrive) {
  const root = layout();
  const find = <T extends HTMLElement = HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
  const parent = find(".buffer");
  const picker = find<HTMLInputElement>("input[type=file]");
  const sheet = find<HTMLDialogElement>(".sheet");
  const message = find(".notice");
  const mode = find('[data-do="mode"]');
  const controller = new AbortController();
  const lifetime = { signal: controller.signal };
  let resolve!: () => void;
  const promise = new Promise<void>(done => { resolve = done; });
  let editor!: ReturnType<typeof createEditor>;
  const project = new Project(name);
  const local = new Map<Buffer, { expected: string | undefined }>();
  const pathFor = (name: string) => localRoot + "/" + name;
  if (drive) {
    const original = drive.read(pathFor(name));
    project.current.file = documentFile(name, original);
    project.current.text = project.current.file.text;
    markSaved(project.current);
    local.set(project.current, { expected: original });
  }
  let autosaveTimer = 0;
  const effects = writerEffects(root);
  let countTimer = 0, messageTimer = 0, request = 0;
  let coding: ReturnType<typeof import("./tools.ts").tools> | undefined;
  const panels = sheets(sheet, focus);

  function focus() {
    editor.view.focus();
  }

  function notify(value: string) {
    message.textContent = value;
    window.clearTimeout(messageTimer);
    messageTimer = window.setTimeout(() => { message.textContent = ""; }, 5000);
  }
  function report(error: unknown) { notify((error as Error).message); }

  function updateFile() {
    const { current, buffers } = project;
    const label = find('[data-do="rename"]');
    label.title = "Rename · " + (local.has(current) ? pathFor(current.file.name) : current.file.name);
    const persisted = local.get(current);
    label.textContent = persisted ? pathFor(current.file.name) : current.file.name;
    find(".modified").textContent = dirty(current) ? "[+]" : project.modified ? "[·]" : "";
    const switcher = find('[data-do="buffers"]');
    switcher.hidden = buffers.length === 1;
    switcher.textContent = (buffers.indexOf(current) + 1) + "/" + buffers.length;
  }

  function countWords() {
    window.clearTimeout(countTimer);
    const { file, text } = project.current;
    const counts = find(".counts");
    if (isCode(file.name)) {
      counts.textContent = file.name.split(".").pop()!.toUpperCase();
      return;
    }
    const words = article(text).body.match(/\S+/g)?.length ?? 0;
    counts.textContent = words + (words === 1 ? " word" : " words") +
      (words ? "  /  " + Math.ceil(words / 220) + " min" : "");
  }

  async function configure() {
    coding?.clear();
    countWords();
    const active = editor;
    if (!isProgram(project.current.file.name)) {
      editor.configure([]);
      return;
    }
    const module = await import("./tools.ts");
    if (controller.signal.aborted || editor !== active || !isProgram(project.current.file.name)) return;
    coding ??= module.tools(project, notify);
    active.configure(coding.extensions);
    coding.schedule(active.view, 0);
  }

  function activate(next: Buffer, draft = false) {
    if (editor && next === project.current) return focus();
    if (editor) flushLocal();
    editor?.destroy(true);
    project.current = next;
    message.textContent = "";
    updateFile();
    editor = createEditor(parent, next, {
      command,
      update: effects.update,
      mode(value) {
        mode.textContent = value.toUpperCase();
        root.dataset.mode = value;
      },
      position(line, column, lines) {
        find(".position").textContent = `${line}:${column}  ${Math.round(100 * line / lines)}%`;
      },
      change(value) {
        project.current.text = value;
        if (local.has(project.current)) {
          window.clearTimeout(autosaveTimer);
          autosaveTimer = window.setTimeout(flushLocal, 220);
        }
        updateFile();
        window.clearTimeout(countTimer);
        countTimer = window.setTimeout(countWords, 120);
        if (isProgram(project.current.file.name)) coding?.schedule(editor.view);
      },
    });
    effects.attach(editor.view);
    void configure().catch(report);
    focus();
    if (draft) {
      editor.view.dispatch({ selection: { anchor: next.text.length }, scrollIntoView: true });
      editor.insert();
    }
  }

  function saveLocal(b: Buffer, force = false) {
    const state = local.get(b);
    if (!drive || !state || !force && !dirty(b)) return false;
    const value = b.file.encode(b.text);
    drive.write(pathFor(b.file.name), value, state);
    state.expected = value;
    markSaved(b);
    return true;
  }

  function flushLocal() {
    window.clearTimeout(autosaveTimer);
    try {
      for (const b of project.buffers) if (saveLocal(b)) updateFile();
    } catch (error) { report(error); }
  }

  function rename(name: string) {
    const { current } = project;
    const next = project.unique(name.startsWith(localRoot + "/") && local.has(current) ? name.slice(localRoot.length + 1) : name);
    const state = local.get(current);
    if (drive && state && next !== current.file.name) {
      const from = pathFor(current.file.name), to = pathFor(next);
      if (drive.kind(to)) throw new Error("Destination already exists.");
      if (drive.read(from) !== state.expected) throw new Error("This draft changed in another editor.");
      if (state.expected !== undefined) drive.move(from, to);
    }
    current.file.name = next;
    updateFile();
    void configure().catch(report);
  }

  function save(as?: string) {
    if (as) rename(as);
    const { current } = project;
    if (saveLocal(current, true)) {
      effects.save();
      updateFile();
      notify("Saved · " + pathFor(current.file.name));
      return;
    }
    download(current.file.name, current.file.encode(current.text));
    markSaved(current);
    effects.save();
    updateFile();
    notify("Download started · " + current.file.name.split("/").pop());
  }

  async function exportProject() {
    const { pack } = await import("./archive.ts");
    if (controller.signal.aborted) return;
    const bytes = pack(project.buffers);
    download("writer.zip", new Blob([new Uint8Array(bytes)], { type: "application/zip" }));
    for (const b of project.buffers) if (!local.has(b)) markSaved(b);
    effects.save();
    updateFile();
    notify("Downloaded writer.zip");
  }

  function quit(saveFirst = false) {
    flushLocal();
    const multi = project.buffers.length > 1;
    const saveAndQuit = () => {
      if (multi) void exportProject().then(() => {
        if (project.modified) notify("Backup downloaded. A local draft is still unsaved.");
        else resolve();
      }, report);
      else { save(); resolve(); }
    };
    if (saveFirst) saveAndQuit();
    else if (project.modified) panels.confirm(resolve, () => {
      if (!drive) return saveAndQuit();
      if (multi) void exportProject().then(resolve, report);
      else {
        const b = project.current;
        download(b.file.name, b.file.encode(b.text));
        resolve();
      }
    }, multi);
    else resolve();
  }

  async function upload(files: File[]) {
    const id = ++request;
    if (files.length > maxFiles) throw new Error("Open up to 64 files at once.");
    const batch = [];
    for (const file of files) {
      if (/\.zip$/i.test(file.name)) {
        if (files.length !== 1 || file.size > maxBytes + 65536) throw new Error("Open one project ZIP up to 8 MiB.");
        const { unpack } = await import("./archive.ts");
        batch.push(...unpack(new Uint8Array(await file.arrayBuffer())));
      } else batch.push(await readFile(file));
    }
    if (id === request && !controller.signal.aborted && !sheet.open) activate(project.add(batch));
  }

  function open(path: string) {
    const name = projectPath(drive && path.startsWith(localRoot + "/") ? path.slice(localRoot.length + 1) : path);
    const existing = project.find(name);
    if (existing) return activate(existing);
    const original = drive?.read(pathFor(name));
    const next = project.add([documentFile(name, original)]);
    if (drive) local.set(next, { expected: original });
    activate(next);

  }

  function removeBuffer(force: boolean) {
    if (!force) flushLocal();
    const current = project.current;
    const remove = () => {
      const next = project.removeCurrent();
      local.delete(current);
      activate(next);
    };
    if (!force && dirty(project.current)) panels.confirm(remove, () => {
      if (local.has(current)) download(current.file.name, current.file.encode(current.text));
      else save();
      remove();
    }, false);
    else remove();
  }

  function format(kind: Format) {
    if (kind === "link" || kind === "image") return panels.destination(kind, url => editor.format(kind, url));
    if (kind === "block") return panels.language(language => editor.format(kind, language));
    editor.format(kind);
  }

  function command(action: string, arg = "") {
    const { current, buffers } = project;
    try {
      switch (action) {
        case "write": case "save": save(arg); focus(); break;
        case "wq": case "xit": if (arg) rename(arg); quit(true); break;
        case "quit": if (arg === "!") resolve(); else quit(); break;
        case "rename": panels.rename(current.file.name, rename); break;
        case "edit": case "open":
          if (arg) open(arg);
          else { focus(); picker.click(); }
          break;
        case "new":
          if (arg) open(arg);
          else panels.create(open);
          break;
        case "buffers": panels.buffers(project, activate); break;
        case "buffer": {
          const target = /^\d+$/.test(arg) ? buffers[Number(arg) - 1] : project.find(arg);
          if (!target) throw new Error("No such buffer · " + arg);
          activate(target);
          break;
        }
        case "bnext": activate(project.step(1)); break;
        case "bprevious": activate(project.step(-1)); break;
        case "bdelete": removeBuffer(arg === "!"); break;
        case "example":
          activate(project.add(example(arg), true));
          editor.view.dispatch({ selection: { anchor: project.current.text.search(/^<[A-Z]/m) }, scrollIntoView: true });
          break;
        case "export": void exportProject().catch(report); break;
        case "post":
          panels.post((name, body) => activate(project.add([documentFile(name, body)], true), true));
          break;
        case "menu": panels.menu(command); break;
        case "colorscheme":
          if (!arg) panels.colorscheme(name => command("colorscheme", name));
          else { notify("Syntax colors · " + chooseScheme(arg)); focus(); }
          break;
        case "help": panels.help(); break;
        case "format": panels.format(format); break;
        case "outline": panels.outline(current.text, line => {
          editor.view.dispatch({ selection: { anchor: editor.view.state.doc.line(line).from }, scrollIntoView: true });
        }); break;
        case "mode":
          if (mode.textContent === "NORMAL") editor.insert();
          else editor.escape();
          break;
        case "undo": case "redo":
          (action === "undo" ? undo : redo)(editor.view);
          focus();
          break;
      }
    } catch (error) { report(error); }
  }

  root.onclick = event => {
    event.stopPropagation();
    const button = (event.target as Element).closest("button");
    if (!button || !root.contains(button) || sheet.contains(button)) return;
    if (button.dataset.do) command(button.dataset.do);
  };
  // Tapping the text surface with no hardware keyboard should allow typing.
  parent.addEventListener("pointerup", event => {
    if (event.pointerType === "touch" && mode.textContent === "NORMAL") editor.insert();
  });
  // Opening a menu should preserve the current Vim visual selection.
  find(".status").onmousedown = event => event.preventDefault();
  root.oncancel = event => { event.preventDefault(); focus(); };
  root.addEventListener("keydown", event => {
    if (sheet.open || event.isComposing) return;
    const modifier = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();
    if (modifier && ["s", "o"].includes(key)) {
      event.preventDefault();
      event.stopPropagation();
      command(key === "s" ? "write" : "open");
    } else if (event.key === "F1") {
      event.preventDefault();
      panels.menu(command);
    }
  }, true);
  picker.onchange = () => {
    const files = Array.from(picker.files ?? []);
    picker.value = "";
    if (files.length) void upload(files).catch(report);
  };
  for (const type of ["dragover", "drop"] as const) {
    root.addEventListener(type, event => {
      if (!event.dataTransfer?.types.includes("Files")) return;
      event.preventDefault();
      event.stopPropagation();
      if (type !== "drop" || sheet.open) return;
      const files = event.dataTransfer.files;
      if (files.length) void upload(Array.from(files)).catch(report);
    }, true);
  }
  window.addEventListener("pagehide", flushLocal, lifetime);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushLocal();
  }, lifetime);
  window.addEventListener("beforeunload", event => {
    flushLocal();
    if (project.modified) { event.preventDefault(); event.returnValue = true; }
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
  signal.addEventListener("abort", () => { flushLocal(); resolve(); }, lifetime);
  const previous = document.activeElement;
  document.body.append(root);
  try {
    root.showModal();
    activate(project.current);
    await promise;
  } finally {
    controller.abort();
    window.clearTimeout(autosaveTimer);
    window.clearTimeout(countTimer);
    window.clearTimeout(messageTimer);
    coding?.destroy();
    effects.destroy();
    editor?.destroy();
    root.close();
    root.remove();
    if (previous instanceof HTMLElement) previous.focus({ preventScroll: true });
  }
}
