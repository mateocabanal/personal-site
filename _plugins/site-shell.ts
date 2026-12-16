import { createHash } from "node:crypto";
import type { Page } from "@lumeland/core/file.ts";
import type Site from "@lumeland/core/site.ts";
import { collections } from "../shell/base.ts";
import type { Article, ShellIndex } from "../shell/types.ts";

const fileRoot = "/shell/files";

function articles(pages: Page[], type: string): Article[] {
  // Filenames only need to be unique within their own directory.
  const used = new Set<string>();
  return pages.filter(page => page.data.type === type && !page.data.private)
    .sort((a, b) => new Date(b.data.date).getTime() - new Date(a.data.date).getTime())
    .map(page => {
      const url = String(page.data.url);
      const parts = url.split(/[?#]/)[0].split("/").filter(Boolean);
      let name = parts.at(-1) ?? type;
      try { name = decodeURIComponent(name); } catch { /* Keep encoded slug. */ }
      name = name.replace(/\.(?:html?|mdx?)$/, "").replace(/[^\p{L}\p{N}._-]+/gu, "-") || type;
      let file = `${name}.md`;
      for (let suffix = 2; used.has(file); suffix++) file = `${name}-${suffix}.md`;
      used.add(file);
      return {
        file,
        title: String(page.data.title ?? name),
        description: String(page.data.description ?? ""),
        date: new Date(page.data.date).toISOString().slice(0, 10),
        url,
      };
    });
}

// The shell only needs names for ls and completion. Bodies load on demand.
export default function siteShell() {
  return (site: Site) => site.copy(fileRoot).process([".html"], async pages => {
    if (!pages.some(page => page.document.querySelector(".web-shell"))) return;
    const prefix = fileRoot + "/";
    const files = site.files.filter(file => file.outputPath.startsWith(prefix))
      .map(file => file.outputPath.slice(prefix.length)).sort((a, b) => a.localeCompare(b));
    for (const name of files) {
      if (name === "banner.txt" || name === "local" || collections.some(dir => dir.name === name)) throw new Error(`Reserved shell filename: ${name}`);
      // File rows run an unquoted cat command and Tab completes one token.
      if (!/^[\p{L}\p{N}][\p{L}\p{N}._-]*$/u.test(name)) {
        throw new Error(`Invalid shell filename: ${name}. Use a single name with letters, numbers, dots, underscores or hyphens.`);
      }
    }
    const index: ShellIndex = { files, posts: [], projects: [] };
    const filenames = new Map<string, string>();
    for (const { name, type } of collections) {
      index[name] = articles(pages, type);
      for (const article of index[name]) filenames.set(article.url, article.file);
    }
    // A new project can change the index without changing any JavaScript.
    const json = JSON.stringify(index);
    const version = createHash("sha256").update(json).digest("hex").slice(0, 12);
    (await site.getOrCreatePage("/shell/posts.json")).text = json;
    // Share exact virtual filenames with the static transcript, including collisions.
    for (const page of pages) {
      page.document.querySelector(".web-shell")?.setAttribute("data-index-version", version);
      const file = filenames.get(page.data.url);
      const command = page.document.querySelector("[data-shell-article-command]");
      if (file && command) {
        const text = command.querySelector(".shell-command");
        if (text) text.textContent = `cat ${file}`;
        command.setAttribute("data-shell-command-line", `cat ${file}`);
      }
      for (const link of page.document.querySelectorAll("[data-shell-article-link]")) {
        const target = filenames.get(link.getAttribute("href") ?? "");
        if (target) link.textContent = target;
      }
    }
  });
}
