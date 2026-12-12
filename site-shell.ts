import type { InputOptions, Post, ShellContext } from "./shell/types.ts";
import { EMPTY_POSTS_MESSAGE } from "./shell/base.ts";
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
  const response = await fetch(new URL("./shell/posts.json", import.meta.url));
  if (!response.ok) throw new Error("Post index unavailable");
  const data = await response.json() as { posts: Post[]; files: string[] };
  if (!Array.isArray(data.posts) || !Array.isArray(data.files)) throw new Error("Invalid shell index");
  const posts = data.posts.map(post => {
    const url = new URL(post.url, location.href);
    if (url.origin !== location.origin || !/^https?:$/.test(url.protocol)) throw new Error("Invalid post URL");
    return { ...post, url: url.pathname + url.search + url.hash };
  });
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
  let cwd = root.dataset.shellCwd === "/posts" ? "/posts" : "/", historyIndex = history.length, draft = "";
  let pending: AbortController|undefined;
  let waitingForInput: { submit(): void } | undefined;

  // Capture trusted, statically rendered file output before `clear` can remove it.
  const displays = new Map(Array.from(output.querySelectorAll<HTMLElement>("[data-shell-file]"), element => {
    const copy = element.cloneNode(true) as HTMLElement;
    copy.removeAttribute("id");
    copy.querySelectorAll("[id]").forEach(element => element.removeAttribute("id"));
    return [element.dataset.shellFile!, copy];
  }));
  const files = new Set([...displays.keys(), ...data.files.map(name => "/" + name)]);
  const postFiles = new Map(posts.map(post => [`/posts/${post.file}`, post]));

  function path(value = ".") {
    if (value === "~") value = "/";
    else if (value.startsWith("~/")) value = value.slice(1);
    const parts = (value.startsWith("/") ? value : `${cwd}/${value}`).split("/");
    const resolved = [];
    for (const part of parts) {
      if (part === "..") resolved.pop();
      else if (part && part !== ".") resolved.push(part);
    }
    return "/" + resolved.join("/");
  }
  const isDirectory = (value: string) => value === "/" || value === "/posts";
  function existing(value: string) {
    const resolved = path(value);
    if (isDirectory(resolved) || files.has(resolved) || postFiles.has(resolved)) return resolved;
    if (postFiles.has(resolved + ".md")) return resolved + ".md";
    // `open my-post` is convenient from either directory.
    if (!value.includes("/") && postFiles.has(`/posts/${value.replace(/\.md$/, "")}.md`)) return `/posts/${value.replace(/\.md$/, "")}.md`;
    throw new Error(`${value}: no such page or directory`);
  }
  function updatePrompt() { prompt.textContent = `visitor@web:${cwd === "/" ? "~" : "~" + cwd}$`; }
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
  function row(name: string, detail: string, post?: Post|null, command?: string) {
    const element = document.createElement("div");
    element.className = "shell-row";
    const link = document.createElement(post ? "a" : "button");
    link.textContent = name;
    if (post) (link as HTMLAnchorElement).href = post.url;
    else { (link as HTMLButtonElement).type = "button"; link.dataset.shellCommand = command ?? ""; }
    element.append(link);
    if (detail) {
      const label = document.createElement("span");
      label.textContent = detail;
      element.append(label);
    }
    append(element);
  }
  function list(value = ".") {
    const resolved = existing(value);
    if (resolved === "/") {
      row("posts/", `${posts.length} ${posts.length === 1 ? "entry" : "entries"}`, null, "cd /posts");
      for (const name of files) row(name.slice(1), "", null, `cat ${name}`);
    } else if (resolved === "/posts") {
      if (!posts.length) return print(EMPTY_POSTS_MESSAGE, "shell-count");
      for (const post of posts) row(post.file, `${post.date}  ${post.title}`, post);
    } else if (postFiles.has(resolved)) {
      const post = postFiles.get(resolved)!;
      row(post.file, `${post.date}  ${post.title}`, post);
    } else row(resolved.split("/").at(-1)!, "", null, `cat ${resolved}`);
  }
  async function read(value: string) {
    const resolved = existing(value);
    if (isDirectory(resolved)) throw new Error(`${value}: is a directory. try ls ${value}`);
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
    const post = postFiles.get(resolved)!;
    if (!cache.has(resolved)) {
      status.textContent = "reading post…";
      const page = await fetch(post.url, { signal: pending?.signal });
      if (!page.ok) throw new Error("could not load this post. try again.");
      const doc = new DOMParser().parseFromString(await page.text(), "text/html");
      const body = doc.querySelector(".article-body");
      if (!body) throw new Error("this page is best read with open.");
      body.querySelectorAll("script, style").forEach(element => element.remove());
      body.querySelectorAll("br").forEach(element => element.replaceWith("\n"));
      body.querySelectorAll("p, h1, h2, h3, h4, h5, h6, pre, li, tr, blockquote").forEach(element => element.append("\n\n"));
      cache.set(resolved, `${post.title}\n${post.date}\n\n${(body.textContent??"").trim().replace(/\n{3,}/g, "\n\n")}`);
    }
    print(cache.get(resolved)!);
    row("[ open full post ]", "", post);
  }
  function changeDirectory(value: string) {
    const target = existing(value);
    if (!isDirectory(target)) throw new Error(value + ": is a file");
    cwd = target;
    updatePrompt();
    list(cwd);
  }
  async function open(value: string) {
    const target = existing(value);
    if (postFiles.has(target)) location.assign(postFiles.get(target)!.url);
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
      parseArgs, print, progress, append, clear, read, list, path, existing, isDirectory, row,
      changeDirectory, open, help: helpText, signal,
      get cwd() { return cwd; },
      get history() { return [...history]; },
      get files() { return [...files, ...postFiles.keys()]; },
      get posts() { return posts.map(post => ({ ...post })); },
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
        .then(handler => handler.complete!({ prefix, token, args }, {cwd, files:[...files,...postFiles.keys()],posts:posts.map(post=>({...post}))}))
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
    const slash = token.lastIndexOf("/");
    const base = slash >= 0 ? token.slice(0, slash + 1) : "";
    const directory = path(base || ".");
    const names = directory === "/" ? ["posts/", ...Array.from(files, file => file.slice(1))] :
      directory === "/posts" ? posts.map(post => post.file) : [];
    return applyCandidates(names.map(name => base + name));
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
