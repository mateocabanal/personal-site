import { names as backgroundNames, currentName, selectPreset, defaultName } from "./animation-presets.js";
const COMMANDS = ["help", "ls", "cd", "pwd", "cat", "open", "posts", "about", "clear", "history", "bg"];
const HELP = `ls [path]       list pages and directories
cd [path]       move into posts/ or back with cd ..
pwd             show the current directory
cat <file...>   print banner.txt, about.txt, or a post
open <post>     open a post's page (the .md is optional)
posts           list all published posts
about           read about.txt
clear           clear this terminal
history         show previous commands
bg [preset]     switch backgrounds (bg edit / bg tournament)
help            show these commands

Tab completes names. ↑ / ↓ recall commands. Ctrl+L clears.
This is a way to browse the website; commands do not run on your computer.`;

function words(text) {
  const result = [];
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

export async function mountShell(root) {
  const response = await fetch(new URL("./shell/posts.json", import.meta.url));
  if (!response.ok) throw new Error("Post index unavailable");
  const data = await response.json();
  if (!Array.isArray(data.posts)) throw new Error("Invalid post index");
  const posts = data.posts.map(post => {
    const url = new URL(post.url, location.href);
    if (url.origin !== location.origin || !/^https?:$/.test(url.protocol)) throw new Error("Invalid post URL");
    return { ...post, url: url.pathname + url.search + url.hash };
  });
  const form = root.querySelector(":scope > .shell-form");
  const input = form.querySelector("input");
  const output = root.querySelector(":scope > .shell-output");
  const prompt = form.querySelector(".shell-prompt");
  const status = root.querySelector(":scope > .shell-status");
  const history = Array.from(output.querySelectorAll("[data-shell-command-line]"), element => element.dataset.shellCommandLine);
  const cache = new Map();
  let cwd = root.dataset.shellCwd === "/posts" ? "/posts" : "/", historyIndex = history.length, draft = "", pending;
  // Capture trusted, statically rendered file output before `clear` can remove it.
  const displays = new Map(Array.from(output.querySelectorAll("[data-shell-file]"), element => {
    const copy = element.cloneNode(true);
    copy.removeAttribute("id");
    copy.querySelectorAll("[id]").forEach(element => element.removeAttribute("id"));
    return [element.dataset.shellFile, copy];
  }));
  const files = new Map([
    ["/banner.txt", displays.get("/banner.txt")?.textContent.trim() ?? "MATEO.TERM"],
    ["/about.txt", String(data.about ?? "")],
    ["/README.txt", "Welcome to mateo.term.\n\nEverything on screen is terminal output.\nBrowse posts/ with ls, read with cat, or use open to visit a post.\nUse clear for an empty screen, then cat /banner.txt /about.txt to print the introduction again.\nType help for all commands."],
  ]);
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
  const isDirectory = value => value === "/" || value === "/posts";
  function existing(value) {
    const resolved = path(value);
    if (isDirectory(resolved) || files.has(resolved) || postFiles.has(resolved)) return resolved;
    if (postFiles.has(resolved + ".md")) return resolved + ".md";
    // `open my-post` is convenient from either directory.
    if (!value.includes("/") && postFiles.has(`/posts/${value.replace(/\.md$/, "")}.md`)) return `/posts/${value.replace(/\.md$/, "")}.md`;
    throw new Error(`${value}: no such page or directory`);
  }
  function updatePrompt() { prompt.textContent = `visitor@web:${cwd === "/" ? "~" : "~" + cwd}$`; }
  function append(element) {
    output.append(element);
    while (output.children.length > 150) output.firstElementChild.remove();
  }
  function followPrompt() {
    requestAnimationFrame(() => form.scrollIntoView({ block: "nearest" }));
  }
  function clear() {
    output.replaceChildren();
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }
  function print(text, className = "shell-text") {
    const element = document.createElement("pre");
    element.className = className;
    element.textContent = text;
    append(element);
  }
  function echo(command) {
    const element = document.createElement("p");
    element.className = "shell-echo";
    const label = document.createElement("span");
    label.className = "shell-prompt";
    label.textContent = prompt.textContent;
    const text = document.createElement("span");
    text.className = "shell-command";
    text.textContent = command;
    element.append(label, text);
    append(element);
  }
  function row(name, detail, post, command) {
    const element = document.createElement("div");
    element.className = "shell-row";
    const link = document.createElement(post ? "a" : "button");
    link.textContent = name;
    if (post) link.href = post.url;
    else { link.type = "button"; link.dataset.shellCommand = command; }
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
      for (const name of files.keys()) row(name.slice(1), "", null, `cat ${name}`);
    } else if (resolved === "/posts") {
      if (!posts.length) print("total 0\nno entries published yet.");
      for (const post of posts) row(post.file, `${post.date}  ${post.title}`, post);
    } else if (postFiles.has(resolved)) {
      const post = postFiles.get(resolved);
      row(post.file, `${post.date}  ${post.title}`, post);
    } else row(resolved.split("/").at(-1), "", null, `cat ${resolved}`);
  }
  async function read(value) {
    const resolved = existing(value);
    if (isDirectory(resolved)) throw new Error(`${value}: is a directory. try ls ${value}`);
    if (files.has(resolved)) {
      if (displays.has(resolved)) return append(displays.get(resolved).cloneNode(true));
      return print(files.get(resolved));
    }
    const post = postFiles.get(resolved);
    if (!cache.has(resolved)) {
      status.textContent = "reading post…";
      const page = await fetch(post.url, { signal: pending.signal });
      if (!page.ok) throw new Error("could not load this post. try again.");
      const doc = new DOMParser().parseFromString(await page.text(), "text/html");
      const body = doc.querySelector(".article-body");
      if (!body) throw new Error("this page is best read with open.");
      body.querySelectorAll("script, style").forEach(element => element.remove());
      body.querySelectorAll("br").forEach(element => element.replaceWith("\n"));
      body.querySelectorAll("p, h1, h2, h3, h4, h5, h6, pre, li, tr, blockquote").forEach(element => element.append("\n\n"));
      cache.set(resolved, `${post.title}\n${post.date}\n\n${body.textContent.trim().replace(/\n{3,}/g, "\n\n")}`);
    }
    print(cache.get(resolved));
    row("[ open full post ]", "", post);
  }
  async function run(command) {
    history.push(command);
    if (history.length > 100) history.shift();
    historyIndex = history.length;
    draft = "";
    echo(command);
    pending = new AbortController();
    try {
      const [name, ...args] = words(command.trim());
      if (name === "help") print(HELP);
      else if (name === "clear") clear();
      else if (name === "pwd") print(cwd);
      else if (name === "history") print(history.map((line, index) => `${index + 1}  ${line}`).join("\n"));
      else if (name === "about") await read("/about.txt");
      else if (name === "posts") list("/posts");
      else if (name === "bg") {
        if (args.length > 1) throw new Error("usage: bg [list|preset|edit|tournament|off|reset]");
        const choice = args[0] ?? "list";
        if (choice === "list") {
          print("background: " + currentName() + " (default: " + defaultName + ")");
          for (const preset of backgroundNames()) row(preset, preset === currentName() ? "active" : "", null, "bg " + preset);
          row("[ animation studio ]", "design custom backgrounds", null, "bg edit");
          row("[ rain tournament ]", "compare six rain animations", null, "bg tournament");
        } else if (choice === "edit") location.assign(new URL("./animations/", import.meta.url));
        else if (choice === "tournament") location.assign(new URL("./animations/rain/", import.meta.url));
        else if (choice === "current") print(currentName());
        else {
          const result = selectPreset(choice);
          print("background: " + result.name + (result.stored ? "" : " (current page only)"));
        }
      }
      else if (name === "ls") {
        const paths = args.filter(arg => !/^-([al]+)$/.test(arg));
        if (paths.length > 1) throw new Error("usage: ls [path]");
        list(paths[0]);
      } else if (name === "cd") {
        if (args.length > 1) throw new Error("usage: cd [path]");
        const target = existing(args[0] ?? "/");
        if (!isDirectory(target)) throw new Error(`${args[0]}: is a file`);
        cwd = target;
        updatePrompt();
        list(cwd);
      } else if (name === "cat" || name === "open") {
        if (!args.length || (name === "open" && args.length !== 1)) throw new Error(`usage: ${name} <file${name === "cat" ? "..." : ""}>`);
        if (name === "cat") { for (const file of args) await read(file); }
        else {
          const target = existing(args[0]);
          if (postFiles.has(target)) location.assign(postFiles.get(target).url);
          else if (isDirectory(target)) { cwd = target; updatePrompt(); list(cwd); }
          else await read(target);
        }
      } else throw new Error(`${name}: command not found. type help.`);
    } catch (error) {
      print(error.name === "AbortError" ? "^C" : error.message, "shell-error");
    } finally {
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
    const [, prefix, token] = match;
    let candidates;
    if (!prefix) candidates = COMMANDS.filter(name => name.startsWith(token));
    else if (/^bg\s+$/.test(prefix)) candidates = [...backgroundNames(), "list", "edit", "tournament", "off", "reset", "current"].filter(name => name.startsWith(token));
    else {
      const slash = token.lastIndexOf("/");
      const base = slash >= 0 ? token.slice(0, slash + 1) : "";
      const partial = token.slice(slash + 1);
      const directory = path(base || ".");
      const names = directory === "/" ? ["posts/", "banner.txt", "about.txt", "README.txt"] : directory === "/posts" ? posts.map(post => post.file) : [];
      candidates = names.filter(name => name.startsWith(partial)).map(name => base + name);
    }
    if (!candidates.length) return false;
    let common = candidates[0];
    for (const candidate of candidates) while (!candidate.startsWith(common)) common = common.slice(0, -1);
    input.value = prefix + common + (candidates.length === 1 && !common.endsWith("/") ? " " : "");
    if (candidates.length > 1) { print(candidates.join("   ")); followPrompt(); }
    return true;
  }
  input.addEventListener("keydown", event => {
    if (event.isComposing) return;
    if (event.ctrlKey && event.key.toLowerCase() === "c") {
      if (input.selectionStart !== input.selectionEnd || window.getSelection()?.toString()) return;
      event.preventDefault();
      if (pending) pending.abort();
      else { echo(input.value + "^C"); input.value = ""; followPrompt(); }
    } else if (event.ctrlKey && event.key.toLowerCase() === "l") {
      event.preventDefault(); clear();
    } else if (!input.readOnly && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
      event.preventDefault();
      if (historyIndex === history.length) draft = input.value;
      historyIndex = Math.max(0, Math.min(history.length, historyIndex + (event.key === "ArrowUp" ? -1 : 1)));
      input.value = historyIndex === history.length ? draft : history[historyIndex];
      input.setSelectionRange(input.value.length, input.value.length);
    } else if (!input.readOnly && event.key === "Tab" && !event.shiftKey && complete()) event.preventDefault();
  });
  input.addEventListener("input", () => { historyIndex = history.length; });
  updatePrompt();
  return { run };
}
