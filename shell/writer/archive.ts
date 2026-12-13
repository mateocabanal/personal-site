import { unzipSync, zipSync } from "fflate";
import { documentFile } from "./files.ts";
import { extensions, projectPath } from "./paths.ts";
import { maxBytes, maxFiles, type Buffer } from "./project.ts";

export function unpack(data: Uint8Array) {
  const paths = new Set<string>();
  let total = 0;
  const files = unzipSync(data, { filter(entry) {
    if (entry.name.endsWith("/") || entry.name.startsWith("__MACOSX/")) return false;
    if (!extensions.split(",").some(ext => entry.name.toLowerCase().endsWith(ext))) {
      throw new Error("Unsupported project file · " + entry.name);
    }
    const path = projectPath(entry.name);
    if (path !== entry.name || paths.has(path)) throw new Error("Invalid or duplicate path · " + path);
    paths.add(path);
    total += entry.originalSize;
    if (paths.size > maxFiles || total > maxBytes || entry.originalSize > 2 * 1024 * 1024) {
      throw new Error("ZIP limit · 64 files, 2 MiB each, 8 MiB total.");
    }
    return true;
  } });
  if (!paths.size) throw new Error("Empty project ZIP.");
  const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
  return [...paths].map(path => {
    const text = decoder.decode(files[path]);
    if (text.includes("\0")) throw new Error("Expected UTF-8 text · " + path);
    return documentFile(path, text);
  });
}

export function pack(buffers: Buffer[]) {
  const encoder = new TextEncoder();
  const files: Record<string, Uint8Array> = Object.create(null);
  let total = 0;
  for (const { file, text } of buffers) {
    const bytes = encoder.encode(file.encode(text));
    total += bytes.length;
    if (total > maxBytes || bytes.length > 2 * 1024 * 1024) {
      throw new Error("ZIP limit · 2 MiB per file, 8 MiB total.");
    }
    files[file.name] = bytes;
  }
  return zipSync(files, { level: 1 });
}
