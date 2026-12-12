import assert from "node:assert/strict";
import { test } from "node:test";
import { Page } from "@lumeland/core/file.ts";
import Site from "@lumeland/core/site.ts";
import siteShell from "../_plugins/site-shell.ts";

// Run Lume's file discovery and shell processor entirely in memory.
async function index(...names: string[]) {
  const site = new Site({ src: "tests" });
  site.use(siteShell());
  site.fs.init();
  for (const name of names) site.fs.addEntry({ path: "/shell/files/" + name, type: "file" });
  const [, files] = await site.source.build();
  site.files.push(...files);
  const home = Page.create({ url: "/" });
  home.text = '<main class="web-shell"><div class="shell-output"></div></main>';
  site.pages.push(home);
  await site.processors.run(site.pages);
  assert.equal(home.document.querySelector(".shell-output")!.childElementCount, 0);
  return JSON.parse(site.pages.find(page => page.outputPath === "/shell/posts.json")!.text);
}

test("home files are discovered independently of the opening transcript", async () => {
  assert.deepEqual(await index("now.txt", "about.txt"), { files: ["about.txt", "now.txt"], posts: [] });
});

test("home files cannot shadow the banner or posts directory", async () => {
  for (const name of ["banner.txt", "posts"]) await assert.rejects(index(name), /Reserved shell filename/);
});
