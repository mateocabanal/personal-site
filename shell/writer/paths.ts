export const extensions = ".md,.markdown,.mdx,.txt,.ts,.tsx";
export const isCode = (path: string) => /\.tsx?$/i.test(path);
export const isProgram = (path: string) => /\.(tsx?|mdx)$/i.test(path);

export function filename(value: string) {
  const name = value.trim();
  if (!name || name.startsWith(".") || /[/\\:\x00-\x1f\x7f]/.test(name) || name.length > 180) {
    throw new Error("Use a short filename without a directory.");
  }
  if (!name.includes(".")) return name + ".md";
  if (!extensions.split(",").some(ext => name.toLowerCase().endsWith(ext))) {
    throw new Error("Choose a .md, .markdown, .mdx, .ts, .tsx or .txt file.");
  }
  return name;
}

// Names are always relative to the root of the downloaded project.
export function projectPath(value: string) {
  const parts = value.trim().split("/");
  const base = filename(parts.pop()!);
  if (value.length > 360 || parts.some(p => !p || p.startsWith(".") || p.trim() !== p ||
      /[\\:\x00-\x1f\x7f]/.test(p))) throw new Error("Use a relative path such as blog/post.mdx.");
  return [...parts, base].join("/");
}

export function relativePath(from: string, to: string) {
  const dirs = from.split("/").slice(0, -1);
  const parts = to.split("/");
  while (dirs.length && dirs[0] === parts[0]) { dirs.shift(); parts.shift(); }
  return (dirs.length ? "../".repeat(dirs.length) : "./") + parts.join("/");
}

export function resolvePath(from: string, specifier: string, files: ReadonlySet<string>) {
  if (!/^\.\.?\//.test(specifier)) return;
  const dirs = from.split("/").slice(0, -1);
  for (const part of specifier.split("/")) {
    if (part === "..") {
      if (!dirs.length) return;
      dirs.pop();
    } else if (part && part !== ".") dirs.push(part);
  }
  const path = dirs.join("/").replace(/\.jsx?$/, "");
  return [path, path + ".ts", path + ".tsx", path + "/index.ts", path + "/index.tsx"].find(p => files.has(p));
}
