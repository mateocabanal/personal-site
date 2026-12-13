export const extensions = ".md,.markdown,.mdx,.txt";
const limit = 2 * 1024 * 1024;

export function filename(value: string) {
  const name = value.trim();
  if (!name || name.startsWith(".") || /[/\\:\x00-\x1f\x7f]/.test(name) || name.length > 180) {
    throw new Error("Use a short filename without a directory.");
  }
  if (!name.includes(".")) return name + ".md";
  if (!extensions.split(",").some(ext => name.toLowerCase().endsWith(ext))) {
    throw new Error("Choose a .md, .markdown, .mdx or .txt file.");
  }
  return name;
}

export function slug(title: string) {
  return title.toLowerCase().trim().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "untitled";
}

export function newPost(title: string, date: string, description: string) {
  return [
    "---", "title: " + JSON.stringify(title), "date: " + date,
    "description: " + JSON.stringify(description), "draft: true", "---", "", "",
  ].join("\n");
}

// CodeMirror works in logical lines. Preserve encoding details outside the
// editable buffer, including mixed line endings on an unchanged download.
export function documentFile(name: string, original = "") {
  const bom = original.startsWith("\uFEFF") ? "\uFEFF" : "";
  const text = original.slice(bom.length).replace(/\r\n?/g, "\n");
  const eol = original.match(/\r\n?|\n/)?.[0] ?? "\n";
  return {
    name: filename(name), text,
    encode: (body: string) => body === text ? original : bom + body.replaceAll("\n", eol),
  };
}

export async function readFile(file: File) {
  const name = filename(file.name);
  if (file.size > limit) throw new Error("Choose a text file up to 2 MiB.");
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(await file.arrayBuffer());
  } catch {
    throw new Error("Could not read this file as UTF-8.");
  }
  if (text.includes("\0")) throw new Error("Choose a UTF-8 text file.");
  return documentFile(name, text);
}

export function download(name: string, source: string) {
  const link = document.createElement("a");
  link.download = name;
  link.href = URL.createObjectURL(new Blob([source], { type: "text/plain;charset=utf-8" }));
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 30_000);
}
