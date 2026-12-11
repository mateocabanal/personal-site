import type Site from "@lumeland/core/site.ts";

// Only publish the small index. Article bodies load when someone runs `cat`.
export default function siteShell() {
  return (site: Site) => site.process([".html"], async pages => {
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
    const home = pages.find(page => page.data.url === "/");
    const about = Array.from(home?.document.querySelectorAll(".intro h1, .intro > p:not(.prompt)") ?? [])
      .map(element => element.textContent?.trim()).filter(Boolean).join("\n\n");
    (await site.getOrCreatePage("/shell/posts.json")).text = JSON.stringify({ about, posts });
  });
}
