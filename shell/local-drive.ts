export const localRoot = "/local";
const key = "mateoterm.local-drive.v1";
export const maxLocalBytes = 2 * 1024 * 1024;
type Store = Pick<Storage, "getItem" | "setItem">;
type Entries = Map<string, string | null>;
const parent = (path: string) => path.slice(0, path.lastIndexOf("/"));

export function localPath(path: string) {
  return path === localRoot || path.startsWith(localRoot + "/") && path.length <= 360 &&
    path.slice(localRoot.length + 1).split("/").every(part =>
      part && part.length <= 180 && part !== "." && part !== ".." &&
      part.trim() === part && !/[\\:\x00-\x1f\x7f]/.test(part));
}

function check(path: string, root = false) {
  if (!localPath(path) || (!root && path === localRoot)) throw new Error("Use a file or folder path inside /local.");
}

function parse(source: string): Entries {
  try {
    if (new TextEncoder().encode(source).length > maxLocalBytes) throw new Error();
    const data = JSON.parse(source);
    if (data?.version !== 1 || !Array.isArray(data.entries)) throw new Error();
    const entries: Entries = new Map();
    for (const entry of data.entries) {
      if (!Array.isArray(entry) || entry.length !== 2) throw new Error();
      const [path, value] = entry;
      if (typeof path !== "string" || !localPath(path) || path === localRoot || entries.has(path) ||
        (value !== null && (typeof value !== "string" || value.includes("\0")))) throw new Error();
      entries.set(path, value);
    }
    for (const path of entries.keys()) if (parent(path) !== localRoot && entries.get(parent(path)) !== null) throw new Error();
    return entries;
  } catch {
    throw new Error("Invalid or oversized /local drive or backup. Existing files were not changed.");
  }
}

function serialize(entries: Entries) {
  const source = JSON.stringify({ version: 1, entries: [...entries] });
  if (new TextEncoder().encode(source).length > maxLocalBytes) throw new Error("/local drive limit reached. Your changes were not saved.");
  return source;
}

export function createLocalDrive(storage: () => Store = () => window.localStorage) {
  let previous: string | null = null;
  let cached: Entries = new Map();
  function load() {
    let source: string | null;
    try { source = storage().getItem(key); }
    catch { throw new Error("Browser storage is unavailable for /local."); }
    if (source !== previous) {
      const next = source === null ? new Map() : parse(source);
      previous = source;
      cached = next;
    }
    return cached;
  }
  function save(entries: Entries) {
    const data = serialize(entries);
    try { storage().setItem(key, data); }
    catch { throw new Error("Not saved: browser storage is full or unavailable. Export your draft before closing."); }
    cached = entries;
    previous = data;
  }
  function requireParent(entries: Entries, path: string) {
    if (parent(path) !== localRoot && entries.get(parent(path)) !== null) throw new Error("Create the parent folder first with mkdir.");
  }
  return {
    kind(path: string): "directory" | "file" | undefined {
      check(path, true);
      if (path === localRoot) return "directory";
      const v = load().get(path);
      return v === null ? "directory" : v === undefined ? undefined : "file";
    },
    list(path: string) {
      check(path, true);
      const entries = load();
      if (path !== localRoot && entries.get(path) !== null) throw new Error("Not a /local folder.");
      return [...entries].filter(([p]) => parent(p) === path)
        .map(([p, v]) => p.slice(path.length + 1) + (v === null ? "/" : "")).sort();
    },
    read(path: string) {
      check(path);
      const value = load().get(path);
      if (value === null) throw new Error("That path is a folder.");
      return value;
    },
    mkdir(path: string) {
      check(path);
      const entries = new Map(load());
      requireParent(entries, path);
      if (entries.has(path)) throw new Error("That path already exists.");
      entries.set(path, null);
      save(entries);
    },
    write(path: string, text: string, guard?: { expected: string | undefined }) {
      check(path);
      if (text.includes("\0")) throw new Error("/local stores text files only.");
      const entries = new Map(load());
      requireParent(entries, path);
      if (entries.get(path) === null) throw new Error("That path is a folder.");
      if (guard && entries.get(path) !== guard.expected) throw new Error("This draft changed in another editor. Export your current text before reopening it.");
      if (entries.get(path) === text) return;
      entries.set(path, text);
      save(entries);
    },
    move(from: string, to: string) {
      check(from);
      check(to);
      const entries = new Map(load());
      if (!entries.has(from)) throw new Error("Source does not exist.");
      if (from === to) return;
      if (to.startsWith(from + "/")) throw new Error("Cannot move a folder inside itself.");
      if (entries.has(to)) throw new Error("Destination already exists.");
      requireParent(entries, to);
      for (const [path, value] of [...entries]) {
        if (path !== from && !path.startsWith(from + "/")) continue;
        const target = to + path.slice(from.length);
        check(target);
        entries.delete(path);
        entries.set(target, value);
      }
      save(entries);
    },
    remove(path: string) {
      check(path);
      const entries = new Map(load());
      if (!entries.has(path)) throw new Error("Path does not exist.");
      if ([...entries.keys()].some(p => p.startsWith(path + "/"))) throw new Error("Folder is not empty.");
      entries.delete(path);
      save(entries);
    },
    export() { return serialize(load()); },
    import(source: string) {
      const incoming = parse(source), entries = new Map(load());
      for (const [path, value] of incoming) {
        if (entries.has(path) && entries.get(path) !== value) throw new Error("Backup conflict at " + path + ". Nothing was imported.");
        entries.set(path, value);
      }
      save(entries);
    },
  };
}
export type LocalDrive = ReturnType<typeof createLocalDrive>;
