import assert from "node:assert/strict";
import { test } from "node:test";
import { Page } from "@lumeland/core/file.ts";
import Site from "@lumeland/core/site.ts";
import siteShell from "../_plugins/site-shell.ts";
import { createFileSystem } from "../shell/filesystem.ts";
import type { ShellIndex } from "../shell/types.ts";

// Run Lume's file discovery and shell processor entirely in memory.
async function index(names: string[], pages: Page[] = []): Promise<ShellIndex> {
  const site = new Site({ src: "tests" });
  site.use(siteShell());
  site.fs.init();
  for (const name of names) site.fs.addEntry({ path: "/shell/files/" + name, type: "file" });
  const [, files] = await site.source.build();
  site.files.push(...files);
  const home = Page.create({ url: "/" });
  home.text = '<main class="web-shell"><div class="shell-output"></div></main>';
  site.pages.push(home, ...pages);
  await site.processors.run(site.pages);
  assert.equal(home.document.querySelector(".shell-output")!.childElementCount, 0);
  return JSON.parse(site.pages.find(page => page.outputPath === "/shell/posts.json")!.text);
}

test("home files are discovered independently of the opening transcript", async () => {
  assert.deepEqual(await index(["now.txt", "about.txt"]), { files: ["about.txt", "now.txt"], posts: [], projects: [] });
});

test("home files cannot shadow the banner or generated directories", async () => {
  for (const name of ["banner.txt", "posts", "projects", "local"]) await assert.rejects(index([name]), /Reserved shell filename/);
});

function article(type: string, url: string, date: string) {
  const page = Page.create({ type, url, date: new Date(date), title: type });
  page.text = '<p data-shell-article-command><span class="shell-command"></span></p>';
  return page;
}

test("projects use their own slug namespace, newest first, including custom URLs", async () => {
  const post = article("post", "/blog/demo/", "2026-12-03");
  const older = article("project", "/projects/demo/", "2026-12-01");
  const newer = article("project", "/tools/demo/", "2026-12-02");
  const hidden = article("project", "/projects/hidden/", "2026-12-03");
  hidden.data.private = true;
  const data = await index([], [post, older, newer, hidden]);
  assert.deepEqual(data.posts.map(entry => entry.file), ["demo.md"]);
  assert.deepEqual(data.projects.map(entry => [entry.file, entry.url]), [
    ["demo.md", "/tools/demo/"], ["demo-2.md", "/projects/demo/"],
  ]);
  const command = older.document.querySelector("[data-shell-article-command]")!;
  assert.equal(command.textContent, "cat demo-2.md");
  assert.equal(command.getAttribute("data-shell-command-line"), "cat demo-2.md");
});

test("the shell resolves and completes each directory independently", async () => {
  const data = await index([], [
    article("post", "/blog/demo/", "2026-12-01"),
    article("project", "/projects/demo/", "2026-12-01"),
    article("project", "/tools/other/", "2026-12-02"),
  ]);
  const fs = createFileSystem(data, ["/banner.txt"], new URL("https://example.org/"));
  assert.deepEqual(fs.completions(""), ["posts/", "projects/", "banner.txt"]);
  assert.deepEqual(fs.completions("projects/"), ["projects/other.md", "projects/demo.md"]);
  assert.equal(fs.existing("demo"), "/posts/demo.md");
  assert.equal(fs.existing("projects/demo"), "/projects/demo.md");
  assert.equal(fs.existing("other"), "/projects/other.md");
  fs.changeDirectory("projects");
  assert.equal(fs.cwd, "/projects");
  assert.equal(fs.existing("projects"), "/projects");
  assert.equal(fs.existing("demo"), "/projects/demo.md");
  assert.equal(fs.existing("../posts/demo"), "/posts/demo.md");
  assert.equal(fs.articles.get(fs.existing("~/projects/other.md"))?.url, "/tools/other/");
  assert.throws(() => fs.existing("/posts/other"), /no such page/);
  fs.changeDirectory("/posts");
  assert.equal(fs.existing("projects"), "/projects");
  assert.equal(fs.existing("projects/other"), "/projects/other.md");
  assert.deepEqual(fs.completions("projects/"), ["projects/other.md", "projects/demo.md"]);
  assert.equal(fs.cwd, "/posts");
});

test("an empty projects directory can be listed and entered", async () => {
  const fs = createFileSystem(await index([]), [], new URL("https://example.org/"), "/projects");
  assert.equal(fs.cwd, "/projects");
  assert.equal(fs.directories.get(fs.existing("."))?.empty, "no projects yet.");
  assert.deepEqual(fs.completions(""), []);
});
