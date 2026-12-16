import { localPath, localRoot, maxLocalBytes, type LocalDrive } from "../../local-drive.ts";

export function localOffer(drive: LocalDrive, path: string) {
  if (!localPath(path) || path === localRoot) throw new Error("Choose a file in /local, or omit the path to use the file picker.");
  const text = drive.read(path);
  if (text === undefined) throw new Error("Local file not found: " + path);
  return new File([text], path.split("/").at(-1)!, { type: "text/plain;charset=utf-8" });
}

export function checkLocalDestination(drive: LocalDrive, path: string) {
  if (!localPath(path) || path === localRoot) throw new Error("Choose a new file path in /local.");
  if (drive.kind(path)) throw new Error("Destination already exists: " + path);
  if (drive.kind(path.slice(0, path.lastIndexOf("/"))) !== "directory") {
    throw new Error("Create the destination folder first with mkdir.");
  }
}

export async function saveLocalTransfer(drive: LocalDrive, path: string, file: File, signal?: AbortSignal) {
  checkLocalDestination(drive, path);
  if (file.size > maxLocalBytes) throw new Error("This file is too large for /local.");
  let text: string;
  try { text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(await file.arrayBuffer()); }
  catch { throw new Error("/local accepts UTF-8 text only."); }
  signal?.throwIfAborted();
  drive.write(path, text, { expected: undefined });
}
