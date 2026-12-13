import { build } from "esbuild";
import { basename } from "node:path";
import type Site from "@lumeland/core/site.ts";
import { actionCSS, formCSS } from "./ui.ts";
import { buildWorkers } from "./writer-compiler.ts";

// Resolve the editor's npm imports for both dev and production. Hand the
// resulting ESM to the same versioned Rollup graph as every other command.
export default function writer() {
  let worker: { url: string; text: string } | undefined;
  const editor = (site: Site) => site.process([".js"], async pages => {
    const entry = pages.find(page => page.outputPath === "/shell/commands/writer.js");
    if (!entry) return;
    const { compiler, renderer } = await buildWorkers(site.src("shell/writer/compiler"));
    worker = { url: "/shell/commands/" + basename(compiler.path), text: compiler.text };
    const { outputFiles, metafile } = await build({
      entryPoints: [site.src("shell/commands/writer.ts")],
      bundle: true,
      format: "esm",
      target: "es2022",
      splitting: true,
      chunkNames: "writer-[name]-[hash]",
      loader: { ".css": "text" },
      define: { __writerCompiler: JSON.stringify(worker.url), __writerRenderer: JSON.stringify(renderer),
        __writerUiCSS: JSON.stringify(actionCSS + formCSS) },
      metafile: true,
      outdir: "shell/commands",
      write: false,
    });
    site.options.watcher.dependencies["/shell/commands/writer.ts"] = Object.keys(metafile.inputs)
      .filter(path => /^(shell\/(writer|effects)|backgrounds)\//.test(path)).map(path => "/" + path)
      .concat("/shell/writer/compiler/worker.ts", "/shell/writer/compiler/render.ts",
        "/shell/writer/compiler/service.ts", "/shell/writer/compiler/mdx.ts",
        "/shell/writer/compiler/modules.ts", "/shell/writer/compiler/inline-hooks.ts", "/hooks.ts",
        "/shell/writer/compiler/client-source.ts", "/_includes/styles/actions.css", "/_includes/styles/ui.css",
        ...["index.ts", "client.ts", "controls.tsx", "fields.tsx", "bindings.ts"].map(name => "/_includes/ui/" + name));
    for (const file of outputFiles) {
      const name = basename(file.path);
      const page = name === "writer.js" ? entry : await site.getOrCreatePage("/shell/commands/" + name);
      page.text = file.text;
    }
  });
  // The compiler is already bundled and minified, with its own content hash.
  // Keep it out of both the site's Rollup graph and the second minification.
  const compiler = (site: Site) => site.process([".html"], async () => {
    if (worker) (await site.getOrCreatePage(worker.url)).text = worker.text;
  });
  return { editor, compiler };
}
