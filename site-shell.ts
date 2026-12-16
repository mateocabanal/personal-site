import type { Article, InputOptions, ShellContext } from "./shell/types.ts";
import { createLocalDrive, localPath, localRoot } from "./shell/local-drive.ts";
import { createFileSystem } from "./shell/filesystem.ts";
import { commandNames, getCommand, loadCommand, helpText, parseArgs, ArgumentError } from "./shell/registry.ts";
import { DEFAULT_LINE_LIMIT, inputError, promptField } from "./shell/input.ts";

function words(text: string) {
  const result: string[] = [];
  let word = "", quote = "", escape = false, started = false;
  for (const char of text) {
    if (escape) { word += char; escape = false; started = true; }
    else if (char === "\\" && quote !== "'") { escape = true; started = true; }
    else if (quote) { if (char === quote) quote = ""; else word += char; }
    else if (char === "'" || char === '"') { quote = char; started = true; }
    else if (/\s/.test(char)) { if (started) result.push(word); word = ""; started = false; }
    else { word += char; started = true; }
  }
  if (quote) throw new Error("close the quote and try again.");
  if (escape) word += "\\";
  if (started) result.push(word);
  return result;
}

export async function mountShell(root: HTMLElement) {
  const index = new URL("./shell/posts.json", import.meta.url);
  if (root.dataset.indexVersion) index.searchParams.set("v", root.dataset.indexVersion);
  const response = await fetch(index);
  if (!response.ok) throw new Error("Shell index unavailable");
  const form = root.querySelector<HTMLFormElement>(":scope > .shell-form")!;
  const input = form.querySelector<HTMLInputElement>("input")!;
  const output = root.querySelector<HTMLElement>(":scope > .shell-output")!;
  const prompt = form.querySelector<HTMLLabelElement>(".shell-prompt")!;
  const status = root.querySelector<HTMLElement>(":scope > .shell-status")!;
  const submitButton = form.querySelector<HTMLButtonElement>(".shell-submit")!;
  const commandLabel = input.getAttribute("aria-label") ?? "Website command";
  const commandInputType = input.type;
  const commandEnterKeyHint = input.enterKeyHint;
  const commandSubmitLabel = submitButton.textContent;

  const history = Array.from(output.querySelectorAll<HTMLElement>("[data-shell-command-line]"), element => element.dataset.shellCommandLine!);
  const cache = new Map<string,string>();
  let historyIndex = history.length, draft = "";
  let pending: AbortController|undefined;
  let waitingForInput: { submit(): void } | undefined;

  // Capture trusted, statically rendered file output before `clear` can remove it.
  const displays = new Map(Array.from(output.querySelectorAll<HTMLElement>("[data-shell-file]"), element => {
    const copy = element.cloneNode(true) as HTMLElement;
    copy.removeAttribute("id");
    copy.querySelectorAll("[id]").forEach(element => element.removeAttribute("id"));
    return [element.dataset.shellFile!, copy];
  }));
  const local = createLocalDrive();
  const quoted = (value: string) => '"' + value.replaceAll('"', '\\"') + '"';
  const fs = createFileSystem(await response.json(), displays.keys(), new URL(location.href), root.dataset.shellCwd, local);
  const { files, articles, directories, path, existing, isDirectory } = fs;

  function updatePrompt() { prompt.textContent = `visitor@web:${fs.cwd === "/" ? "~" : "~" + fs.cwd}$`; }
  function append(element: HTMLElement) {
    output.append(element);
    while (output.children.length > 150) output.firstElementChild!.remove();
  }
  let followFrame = 0, following = false;
  function finishFollow() {
    if (!following) return;
    following = false;
    form.scrollIntoView({ block: "nearest", behavior: "instant" });
  }
  // A keypress or mobile edit can arrive before a short scroll has settled.
  form.addEventListener("keydown", finishFollow);
  form.addEventListener("beforeinput", finishFollow);
  document.addEventListener("scrollend", () => { following = false; });

  function followPrompt() {
    if (followFrame) return;
    followFrame = requestAnimationFrame(() => {
      followFrame = 0;
      const target = status.textContent ? status : form;
      // Only ease short advances. A long listing, a question, or typing
      // ahead needs to put the live prompt on screen immediately.
      const distance = target.getBoundingClientRect().bottom - window.innerHeight;
      following = target === form && !waitingForInput && !input.value && distance > 0 && distance <= 140;
      target.scrollIntoView({ block: "nearest", behavior: following ? "auto" : "instant" });
    });
  }
  function progress(message: string) {
    status.textContent = message;
    followPrompt();
  }
  function clear() {
    following = false;
    output.replaceChildren();
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    input.dispatchEvent(new Event("mateo:clear"));
  }
  function print(text: string, className = "shell-text") {
    const element = document.createElement("pre");
    element.className = className;
    element.textContent = text;
    append(element);
  }
  function echo(command: string, response = false) {
    const element = document.createElement("p");
    element.className = "shell-echo";
    if (response) element.dataset.shellResponse = "";
    const label = document.createElement("span");
    label.className = "shell-prompt";
    label.textContent = prompt.textContent;
    const text = document.createElement("span");
    text.className = "shell-command";
    text.textContent = command;
    element.append(label, text);
    append(element);
  }
  function row(name: string, detail: string, article?: Article|null, command?: string) {
    const element = document.createElement("div");
    element.className = "shell-row";
    const link = document.createElement(article ? "a" : "button");
    link.textContent = name;
    if (article) (link as HTMLAnchorElement).href = article.url;
    else { (link as HTMLButtonElement).type = "button"; link.dataset.shellCommand = command ?? ""; }
    element.append(link);
    if (detail) {
      const label = document.createElement("span");
      label.textContent = detail;
      element.append(label);
    }
    append(element);
  }
  function articleRow(article: Article) {
    row(article.file, `${article.date}  ${article.title}`, article);
  }
  function list(value = ".") {
    const resolved = existing(value);
    if (resolved === "/") {
      for (const [dir, { entries }] of directories) {
        row(dir.slice(1) + "/", `${entries.length} ${entries.length === 1 ? "entry" : "entries"}`, null, `cd ${dir}`);
      }
      row("local/", "browser files", null, "cd /local");
      for (const name of files) row(name.slice(1), "", null, `cat ${name}`);
      return;
    }
    if (localPath(resolved)) {
      if (!isDirectory(resolved)) return row(resolved.split("/").at(-1)!, "", null, "cat " + quoted(resolved));
      const names = local.list(resolved);
      if (!names.length) return print("This local folder is empty.", "shell-count");
      for (const name of names) row(name, "", null,
        (name.endsWith("/") ? "cd " : "cat ") + quoted(resolved + "/" + name.replace(/\/$/, "")));
      return;
    }
    const directory = directories.get(resolved);
    if (directory) {
      if (!directory.entries.length) return print(directory.empty, "shell-count");
      return directory.entries.forEach(articleRow);
    }
    const article = articles.get(resolved);
    if (article) articleRow(article);
    else row(resolved.split("/").at(-1)!, "", null, `cat ${resolved}`);
  }
  async function read(value: string) {
    const resolved = existing(value);
    if (isDirectory(resolved)) throw new Error(`${value}: is a directory. try ls ${value}`);
    if (localPath(resolved) && resolved !== localRoot) return print(local.read(resolved) ?? "");
    const display = displays.get(resolved);
    if (display) return append(display.cloneNode(true) as HTMLElement);
    if (files.has(resolved)) {
      if (!cache.has(resolved)) {
        status.textContent = "reading file…";
        const url = new URL("./shell/files/" + encodeURIComponent(resolved.slice(1)), import.meta.url);
        const file = await fetch(url, { signal: pending?.signal });
        if (!file.ok) throw new Error(`could not load ${value}. try again.`);
        cache.set(resolved, await file.text());
      }
      return print(cache.get(resolved)!);
    }
    const article = articles.get(resolved)!;
    if (!cache.has(resolved)) {
      status.textContent = `reading ${article.type}…`;
      const page = await fetch(article.url, { signal: pending?.signal });
      if (!page.ok) throw new Error(`could not load this ${article.type}. try again.`);
      const doc = new DOMParser().parseFromString(await page.text(), "text/html");
      const body = doc.querySelector(".article-body");
      if (!body) throw new Error("this page is best read with open.");
      body.querySelectorAll("script, style").forEach(element => element.remove());
      body.querySelectorAll("br").forEach(element => element.replaceWith("\n"));
      body.querySelectorAll("p, h1, h2, h3, h4, h5, h6, pre, li, tr, blockquote").forEach(element => element.append("\n\n"));
      cache.set(resolved, `${article.title}\n${article.date}\n\n${(body.textContent??"").trim().replace(/\n{3,}/g, "\n\n")}`);
    }
    print(cache.get(resolved)!);
    row(`[ open full ${article.type} ]`, "", article);
  }
  function changeDirectory(value: string) {
    fs.changeDirectory(value);
    updatePrompt();
    list();
  }
  async function open(value: string) {
    const target = existing(value);
    const article = articles.get(target);
    if (article) location.assign(article.url);
    else if (isDirectory(target)) changeDirectory(target);
    else await read(target);
  }
  function readInput(message: string, signal: AbortSignal, options: InputOptions = {}): Promise<string> {
    if (signal.aborted) return Promise.reject(signal.reason);
    if (pending?.signal !== signal) return Promise.reject(new Error("console input requires an active command"));
    if (waitingForInput) return Promise.reject(new Error("already waiting for console input; await the first response"));

    const field = promptField(input, options);
    const result = new Promise<string>((resolve, reject) => {
      function restore() {
        signal.removeEventListener("abort", cancel);
        waitingForInput = undefined;
        field.value = "";
        if (field !== input) field.remove();
        input.hidden = false;
        input.type = commandInputType;
        input.readOnly = true;
        prompt.htmlFor = input.id;
        status.textContent = "";
        form.removeAttribute("data-shell-reading");
        input.setAttribute("aria-label", commandLabel);
        input.enterKeyHint = commandEnterKeyHint;
        submitButton.textContent = commandSubmitLabel;
        updatePrompt();
        if (field !== input) input.focus({ preventScroll: true });
        input.dispatchEvent(new Event("input", { bubbles: true }));
      }
      function cancel() {
        restore();
        reject(signal.reason);
      }
      waitingForInput = {
        submit() {
          const value = field.value;
          const error = inputError(value, options);
          if (error) {
            status.textContent = error + " Shorten it or press Ctrl+C to cancel.";
            followPrompt();
            return;
          }
          echo(options.secret ? "[hidden]" : value, true);
          restore();
          resolve(value);
        },
      };
      signal.addEventListener("abort", cancel, { once: true });
      form.dataset.shellReading = "";
      prompt.textContent = message;
      prompt.htmlFor = field.id;
      field.setAttribute("aria-label", message.trim() || "Console response");
      field.enterKeyHint = "enter";
      submitButton.textContent = "Submit response";
      status.textContent = options.multiline ? "Enter to submit · Shift+Enter for a new line" : "";
      field.value = "";
      field.readOnly = false;
      field.focus({ preventScroll: true });
      input.dispatchEvent(new Event("input", { bubbles: true }));
      followPrompt();
    });
    // Cleanup can reject an abandoned (unawaited) prompt. Its original
    // promise still rejects for callers, without an unhandled rejection.
    void result.catch(() => {});
    return result;
  }

  function submitInput(): boolean {
    if (!waitingForInput) return false;
    waitingForInput.submit();
    return true;
  }

  function context(signal: AbortSignal): ShellContext {
    return Object.freeze({
      input: (message: string, options?: InputOptions) => readInput(message, signal, options),
      parseArgs, local, print, progress, append, clear, read, list, path, existing, isDirectory, row,
      changeDirectory, open, help: helpText, signal,
      get cwd() { return fs.cwd; },
      get history() { return [...history]; },
      get files() { return [...files, ...articles.keys()]; },
      get posts() { return fs.entries("/posts"); },
      get projects() { return fs.entries("/projects"); },
    });
  }
  async function run(command: string) {
    // Check the complete line before echoing, retaining or tokenizing it.
    const name = command.trimStart().split(/\s/, 1)[0];
    const limit = getCommand(name)?.maxCommandLength ?? DEFAULT_LINE_LIMIT;
    if (command.length > limit) {
      print(`Command exceeds ${limit} characters. Shorten it or use an interactive prompt.`, "shell-error");
      followPrompt();
      return;
    }
    history.push(command);
    if (history.length > 100) history.shift();
    historyIndex = history.length;
    draft = "";
    echo(command);
    const controller = new AbortController();
    pending = controller;
    const { signal } = controller;
    let usage: string | undefined;
    try {
      const [name, ...args] = words(command.trim());
      const entry = getCommand(name);
      if (!entry) throw new Error(`${name}: command not found. type help.`);
      usage = entry.usage;
      if ("load" in entry) progress("loading " + name + "…");
      const handler = await loadCommand(entry);
      signal.throwIfAborted();
      status.textContent = "";
      await handler.execute(args, context(signal));
    } catch (error) {
      const message = error instanceof Error && error.name === "AbortError" ? "^C" : error instanceof Error ? error.message : String(error);
      print(error instanceof ArgumentError && usage ? message + "\nusage: " + usage : message, "shell-error");
    } finally {
      // Do not leave an orphaned prompt if a command forgets to await it.
      if (waitingForInput) controller.abort();
      pending = undefined;
      status.textContent = "";
      followPrompt();
    }
  }

  function complete() {
    if (input.selectionStart !== input.selectionEnd || input.selectionEnd !== input.value.length) return false;
    const value = input.value;
    if (!value.trim()) return false;
    const match = value.match(/^(.*?)([^\s]*)$/);
    const [, prefix, token] = match!;
    function applyCandidates(names: string[]) {
      if (!Array.isArray(names)) return false;
      if (pending || input.readOnly || input.value !== value || document.activeElement !== input ||
          input.selectionStart !== input.selectionEnd || input.selectionEnd !== value.length) return false;
      const candidates = [...new Set(names.filter(name => typeof name === "string" && name.startsWith(token)))];
      if (!candidates.length) return false;
      let common = candidates[0];
      for (const candidate of candidates) while (!candidate.startsWith(common)) common = common.slice(0, -1);
      input.value = prefix + common + (candidates.length === 1 && !common.endsWith("/") ? " " : "");
      input.dispatchEvent(new Event("input", { bubbles: true }));
      if (candidates.length > 1) { print(candidates.join("   ")); followPrompt(); }
      return true;
    }
    if (!prefix) return applyCandidates(commandNames());
    let name: string, args: string[];
    try { [name, ...args] = words(prefix.trim()); }
    catch { return false; }
    const entry = getCommand(name);
    if (entry?.completion === "command" && !args.length) return applyCandidates(commandNames());
    if (entry?.completion === "custom") {
      // The user explicitly requested argument completion. Load only this
      // command; do not apply stale results if they continue editing.
      loadCommand(entry)
        .then(handler => handler.complete!({ prefix, token, args }, {
          cwd: fs.cwd, files: [...files, ...articles.keys()], posts: fs.entries("/posts"), projects: fs.entries("/projects"),
        }))
        .then(applyCandidates)
        .catch(error => {
          if (!pending && !input.readOnly && input.value === value && document.activeElement === input) {
            print(error.message, "shell-error");
            followPrompt();
          }
        });
      return true;
    }
    if (entry?.completion !== "path") return false;
    return applyCandidates(fs.completions(token));
  }
  form.addEventListener("keydown", event => {
    if (event.isComposing) return;
    if (event.target instanceof HTMLTextAreaElement && event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      form.requestSubmit();
    } else if (event.ctrlKey && event.key.toLowerCase() === "c") {
      const field = event.target instanceof HTMLTextAreaElement ? event.target : input;
      if (field.selectionStart !== field.selectionEnd || window.getSelection()?.toString()) return;
      event.preventDefault();
      if (pending) pending.abort();
      else { echo(input.value + "^C"); input.value = ""; followPrompt(); }
    } else if (event.ctrlKey && event.key.toLowerCase() === "l") {
      event.preventDefault(); clear();
    } else if (!pending && !input.readOnly && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
      event.preventDefault();
      if (historyIndex === history.length) draft = input.value;
      historyIndex = Math.max(0, Math.min(history.length, historyIndex + (event.key === "ArrowUp" ? -1 : 1)));
      const recalled = historyIndex === history.length ? draft : history[historyIndex];
      const changed = input.value !== recalled;
      if (changed) input.dispatchEvent(new Event("mateo:before-recall"));
      input.value = recalled;
      input.setSelectionRange(input.value.length, input.value.length);
      // A native input event would reset the history index and lose the draft.
      if (changed) input.dispatchEvent(new Event("mateo:recall"));
    } else if (!pending && !input.readOnly && event.key === "Tab" && !event.shiftKey && complete()) event.preventDefault();
  });
  input.addEventListener("input", () => { historyIndex = history.length; });
  updatePrompt();
  return { run, submitInput };
}
