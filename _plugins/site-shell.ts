import type Site from "@lumeland/core/site.ts";

const fileRoot = "/shell/files";

// The shell only needs names for ls and completion. Bodies load on demand.
export default function siteShell() {
  return (site: Site) => site.copy(fileRoot).process([".html"], async pages => {
    if (!pages.some(page => page.document.querySelector(".web-shell"))) return;
    const used = new Set<string>();
    const posts = pages.filter(page => page.data.type === "post")
      .sort((a, b) => new Date(b.data.date).getTime() - new Date(a.data.date).getTime())
      .map(page => {
        const url = String(page.data.url);
        const parts = url.split(/[?#]/)[0].split("/").filter(Boolean);
        let name = parts.at(-1) ?? "post";
        try { name = decodeURIComponent(name); } catch { /* Keep encoded slug. */ }
        name = name.replace(/\.(?:html?|mdx?)$/, "").replace(/[^\p{L}\p{N}._-]+/gu, "-") || "post";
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
    // Share exact virtual filenames with the static transcript, including collisions.
    for (const page of pages) {
      const post = posts.find(post => post.url === String(page.data.url));
      const command = page.document.querySelector("[data-shell-post-command]");
      if (post && command) {
        const text = command.querySelector(".shell-command");
        if (text) text.textContent = `cat ${post.file}`;
        else command.textContent = `visitor@web:~/posts$ cat ${post.file}`;
        command.setAttribute("data-shell-command-line", `cat ${post.file}`);
      }
      for (const link of page.document.querySelectorAll("[data-shell-post-link]")) {
        const target = posts.find(post => post.url === link.getAttribute("href"));
        if (target) link.textContent = target.file;
      }
    }
    const prefix = fileRoot + "/";
    const files = site.files.filter(file => file.outputPath.startsWith(prefix))
      .map(file => file.outputPath.slice(prefix.length)).sort((a, b) => a.localeCompare(b));
    for (const name of files) {
      if (name === "banner.txt" || name === "posts") throw new Error(`Reserved shell filename: ${name}`);
      // File rows run an unquoted cat command and Tab completes one token.
      if (!/^[\p{L}\p{N}][\p{L}\p{N}._-]*$/u.test(name)) {
        throw new Error(`Invalid shell filename: ${name}. Use a single name with letters, numbers, dots, underscores or hyphens.`);
      }
    }
    (await site.getOrCreatePage("/shell/posts.json")).text = JSON.stringify({ files, posts });
  });
}
