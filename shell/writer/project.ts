import type { EditorState } from "@codemirror/state";
import { documentFile } from "./files.ts";
import { projectPath } from "./paths.ts";

export type SourceFile = ReturnType<typeof documentFile>;
export const maxFiles = 64;
export const maxBytes = 8 * 1024 * 1024;

export function buffer(file: SourceFile, draft = false) {
  return { file, text: file.text, saved: draft ? "" : file.text, savedName: file.name,
    state: undefined as EditorState | undefined, scroll: 0 };
}
export type Buffer = ReturnType<typeof buffer>;
export const dirty = (b: Buffer) => b.text !== b.saved || b.file.name !== b.savedName;
export function markSaved(b: Buffer) {
  b.saved = b.text;
  b.savedName = b.file.name;
}

export class Project {
  buffers: Buffer[];
  current: Buffer;

  constructor(name: string) {
    this.current = buffer(documentFile(name));
    this.buffers = [this.current];
  }

  get modified() { return this.buffers.some(dirty); }

  removeCurrent() {
    const next = this.buffers.length === 1 ? buffer(documentFile("untitled.md")) : this.step(1);
    this.buffers = this.buffers.length === 1 ? [next] : this.buffers.filter(b => b !== this.current);
    return next;
  }

  find(name: string) {
    return this.buffers.find(b => b.file.name === name);
  }

  step(delta: number) {
    const count = this.buffers.length;
    return this.buffers[(this.buffers.indexOf(this.current) + delta + count) % count];
  }

  unique(name: string) {
    const path = projectPath(name);
    const other = this.find(path);
    if (other && other !== this.current) throw new Error("Already open · " + path);
    return path;
  }

  // Validate the entire batch before changing any open buffer.
  add(files: SourceFile[], draft = false) {
    const empty = this.buffers.length === 1 && !this.current.text && !dirty(this.current) &&
      (this.current.file.name === "untitled.md" || files.some(f => f.name === this.current.file.name));
    const existing = empty ? [] : this.buffers;
    const names = new Set(existing.map(b => b.file.name));
    if (!files.length) throw new Error("No supported project files found.");
    if (existing.length + files.length > maxFiles) throw new Error("Up to 64 buffers per project.");
    for (const file of files) {
      if (names.has(file.name)) throw new Error("Already open · " + file.name);
      names.add(file.name);
    }
    const added = files.map(file => buffer(file, draft));
    this.buffers = existing.concat(added);
    return added.find(b => /\.mdx$/i.test(b.file.name)) ?? added[0];
  }
}
