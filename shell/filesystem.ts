import { localPath, type LocalDrive } from "./local-drive.ts";
import { collections } from "./base.ts";
import type { Article, ShellIndex } from "./types.ts";

export function createFileSystem(index: ShellIndex, displays: Iterable<string>, base: URL, initialCwd = "/", local?: LocalDrive) {
  if (!Array.isArray(index.files)) throw new Error("Invalid shell index");
  const files = new Set([...displays, ...index.files.map(name => "/" + name)]);
  const directories = new Map<string, { entries: Article[]; empty: string }>();
  const articles = new Map<string, Article & { type: string }>();
  for (const { name, type, empty } of collections) {
    if (!Array.isArray(index[name])) throw new Error("Invalid shell index");
    const entries = index[name].map(article => {
      const url = new URL(article.url, base);
      if (url.origin !== base.origin || !/^https?:$/.test(url.protocol)) throw new Error(`Invalid ${type} URL`);
      const entry = { ...article, url: url.pathname + url.search + url.hash, type };
      articles.set(`/${name}/${entry.file}`, entry);
      return entry;
    });
    directories.set("/" + name, { entries, empty });
  }

  let cwd = directories.has(initialCwd) ? initialCwd : "/";
  const isDirectory = (value: string) => value === "/" || directories.has(value) || Boolean(local && localPath(value) && local.kind(value) === "directory");

  function path(value = ".") {
    if (value === "~") value = "/";
    else if (value.startsWith("~/")) value = value.slice(1);
    // Let "ls projects" and "open projects/bjit" work from article pages too.
    else if ((directories.has("/" + value.split("/", 1)[0]) || local && value.split("/", 1)[0] === "local")) value = "/" + value;
    const parts = (value.startsWith("/") ? value : `${cwd}/${value}`).split("/");
    const resolved = [];
    for (const part of parts) {
      if (part === "..") resolved.pop();
      else if (part && part !== ".") resolved.push(part);
    }
    return "/" + resolved.join("/");
  }

  function existing(value: string) {
    const resolved = path(value);
    if (isDirectory(resolved) || files.has(resolved) || articles.has(resolved) || local && localPath(resolved) && local.kind(resolved) === "file") return resolved;
    if (articles.has(resolved + ".md")) return resolved + ".md";
    // Prefer the current directory, then keep the original post shorthand at home.
    if (!value.includes("/")) {
      const file = value.endsWith(".md") ? value : value + ".md";
      for (const directory of directories.keys()) {
        const candidate = `${directory}/${file}`;
        if (articles.has(candidate)) return candidate;
      }
    }
    throw new Error(`${value}: no such page or directory`);
  }

  function changeDirectory(value: string) {
    const target = existing(value);
    if (!isDirectory(target)) throw new Error(value + ": is a file");
    cwd = target;
  }

  function completions(token: string) {
    const prefix = token.slice(0, token.lastIndexOf("/") + 1);
    const directory = path(prefix || ".");
    const names = directory === "/"
      ? [...collections.map(dir => dir.name + "/"), ...(local ? ["local/"] : []), ...Array.from(files, file => file.slice(1))]
      : local && localPath(directory) ? local.kind(directory) === "directory" ? local.list(directory) : []
        : directories.get(directory)?.entries.map(entry => entry.file) ?? [];
    return names.map(name => prefix + name);
  }

  return {
    files, articles, directories, path, existing, isDirectory, changeDirectory, completions,
    get cwd() { return cwd; },
    entries(directory: string) {
      return directories.get(directory)!.entries.map(entry => ({ ...entry }));
    },
  };
}
