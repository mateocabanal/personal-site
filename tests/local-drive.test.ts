import assert from "node:assert/strict";
import { test } from "node:test";
import { createFileSystem } from "../shell/filesystem.ts";
import { createLocalDrive, localPath } from "../shell/local-drive.ts";

function storage() {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); } };
}

test("local files and empty directories persist and move as a subtree", () => {
  const disk = storage(), drive = createLocalDrive(() => disk);
  drive.mkdir("/local/notes");
  drive.mkdir("/local/empty");
  drive.write("/local/notes/first.md", "# test");
  drive.move("/local/notes", "/local/drafts");
  const reopened = createLocalDrive(() => disk);
  assert.deepEqual(reopened.list("/local"), ["drafts/", "empty/"]);
  assert.equal(reopened.read("/local/drafts/first.md"), "# test");
  assert.equal(reopened.read("/local/notes/first.md"), undefined);
  assert.throws(() => reopened.move("/local/drafts", "/local/drafts/inside"), /itself/);
});

test("mount is separate, validated, and included in path completion", () => {
  const disk = storage(), drive = createLocalDrive(() => disk);
  const fs = createFileSystem({ files: ["about.txt"], posts: [], projects: [] }, [], new URL("https://example.org"), "/", drive);
  assert.ok(fs.completions("").includes("local/"));
  fs.changeDirectory("/local");
  drive.write(fs.path("notes.txt"), "<hello>");
  assert.equal(fs.existing("notes.txt"), "/local/notes.txt");
  assert.deepEqual(fs.completions(""), ["notes.txt"]);
  for (const path of ["/about.txt", "/locality/a", "/local/../about.txt", "/local/a//b", "/local/a\\b"]) {
    assert.equal(localPath(path), false);
    assert.throws(() => drive.write(path, "bad"), /local/);
  }
  assert.throws(() => drive.mkdir("/local/notes.txt"), /exists/);
  assert.throws(() => drive.write("/local/missing/a", "bad"), /parent/);
  assert.throws(() => drive.write("/local/binary", "\0"), /text/);
});

test("backup merges safely and stale editor writes cannot replace newer data", () => {
  const disk = storage(), drive = createLocalDrive(() => disk), other = createLocalDrive(() => disk);
  drive.write("/local/a", "a", { expected: undefined });
  other.write("/local/a", "updated");
  assert.throws(() => drive.write("/local/a", "stale", { expected: "a" }), /another/);
  const backup = drive.export();
  const restored = createLocalDrive(storage);
  const target = storage(), copy = createLocalDrive(() => target);
  copy.write("/local/own", "own");
  copy.import(backup);
  assert.equal(copy.read("/local/a"), "updated");
  assert.equal(copy.read("/local/own"), "own");
  copy.write("/local/a", "mine");
  const before = copy.export();
  assert.throws(() => copy.import(backup), /conflict/);
  assert.equal(copy.export(), before);
  assert.throws(() => copy.import('{"version":1,"entries":[["/local/../x","bad"]]}'), /backup/);
  assert.throws(() => copy.import('{"version":1,"entries":[["/local/x","a"],["/local/x","b"]]}'), /backup/);
  assert.deepEqual(restored.list("/local"), []);
});

test("storage errors do not become silent saves", () => {
  const disk = storage(), drive = createLocalDrive(() => disk);
  drive.write("/local/a", "original");
  const full = createLocalDrive(() => ({ ...disk, setItem() { throw new Error("quota"); } }));
  assert.throws(() => full.write("/local/a", "new"), /not saved/i);
  assert.equal(drive.read("/local/a"), "original");
  assert.throws(() => drive.write("/local/huge", "x".repeat(2 * 1024 * 1024)), /limit/);
});

test("removing local paths is explicit and cannot clear a nonempty directory", () => {
  const disk = storage(), drive = createLocalDrive(() => disk);
  drive.mkdir("/local/notes");
  drive.write("/local/notes/file.txt", "keep");
  assert.throws(() => drive.remove("/local/notes"), /not empty/);
  assert.throws(() => drive.remove("/local"), /local/);
  assert.equal(drive.read("/local/notes/file.txt"), "keep");
  drive.remove("/local/notes/file.txt");
  drive.remove("/local/notes");
  assert.deepEqual(drive.list("/local"), []);
});
