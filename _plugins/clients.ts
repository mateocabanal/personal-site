import { build } from "esbuild";
import { readFile } from "node:fs/promises";
import { basename, relative } from "node:path";
import type Site from "@lumeland/core/site.ts";
import type { Root } from "mdast";
import { clientPath } from "#hooks";
import { clientSource } from "../shell/writer/compiler/client-source.ts";
import { parseMdx } from "../shell/writer/compiler/mdx.ts";

// MDX evaluates bare imports relative to @mdx-js/mdx's run.js. Resolve
// our package import here, before MDX converts it to a dynamic import.
export function mdxHooks() {
  return (root: Root) => {
    for (const node of root.children) {
      if (node.type !== "mdxjsEsm") continue;
      for (const statement of node.data?.estree?.body ?? []) {
        if (statement.type === "ImportDeclaration" && typeof statement.source.value === "string" &&
            ["#ascii", "#hooks", "#ui"].includes(statement.source.value)) {
          statement.source.value = import.meta.resolve(statement.source.value);
          delete statement.source.raw;
        }
      }
    }
  };
}

// Only bundle entries actually rendered on a page. Importing the TSX module
// runs its browser setup once, regardless of how many instances were rendered.
export default function clients() {
  return (site: Site) => site.process([".html"], async pages => {
    const bundles = new Map<string, { url: string; inputs: string[] }>();
    for (const page of pages) {
      const doc = page.document;
      const entries = new Set<string>();
      if (page.sourcePath.endsWith(".mdx") && doc.querySelector("[data-mdx-mount]")) {
        entries.add(page.sourcePath.slice(1));
      }
      for (const root of doc.querySelectorAll("[data-ui-root]")) {
        const src = root.getAttribute("data-ui-root")!.split(":")[0];
        entries.add(src === "mdx" ? page.sourcePath.slice(1) : clientPath(src));
      }
      for (const marker of doc.querySelectorAll("template[data-client]")) {
        entries.add(clientPath(marker.getAttribute("data-client")!));
        marker.remove();
      }
      if (!entries.size) continue;
      const contents = [...entries].map(src => "import " + JSON.stringify("./" + src) + ";").join("\n");
      let bundle = bundles.get(contents);
      if (!bundle) {
        const { outputFiles, metafile } = await build({
          stdin: { contents, resolveDir: site.src() },
          plugins: [{ name: "inline-mdx-hooks", setup(builder) {
            builder.onLoad({ filter: /\.tsx$/ }, async ({ path }) => ({
              contents: clientSource(await readFile(path, "utf8"), relative(site.src(), path)), loader: "tsx",
            }));
            builder.onLoad({ filter: /\.mdx$/ }, async ({ path }) => ({
              contents: parseMdx(await readFile(path, "utf8")).client(), loader: "js",
            }));
          } }],
          bundle: true, format: "esm", target: "es2022", minify: true,
          outdir: "assets", entryNames: "client-[hash]", write: false, metafile: true,
        });
        const url = "/assets/" + basename(outputFiles[0].path);
        (await site.getOrCreatePage(url)).text = outputFiles[0].text;
        bundle = { url, inputs: Object.keys(metafile.inputs).filter(p => p !== "<stdin>").map(p => "/" + p) };
        bundles.set(contents, bundle);
      }
      const deps = site.options.watcher.dependencies;
      deps[page.sourcePath] = [...new Set([...(deps[page.sourcePath] ?? []), ...bundle.inputs])];
      const script = doc.createElement("script");
      script.setAttribute("type", "module");
      script.setAttribute("src", bundle.url);
      doc.head.appendChild(script);
    }
  });
}
