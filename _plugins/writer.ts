import { build } from "esbuild";
import { basename } from "node:path";
import type Site from "@lumeland/core/site.ts";

// Resolve the editor's npm imports for both dev and production. Hand the
// resulting ESM to the same versioned Rollup graph as every other command.
export default function writer() {
  return (site: Site) => site.process([".js"], async pages => {
    const entry = pages.find(page => page.outputPath === "/shell/commands/writer.js");
    if (!entry) return;
    const { outputFiles, metafile } = await build({
      entryPoints: [site.src("shell/commands/writer.ts")],
      bundle: true,
      format: "esm",
      target: "es2022",
      splitting: true,
      chunkNames: "writer-[name]-[hash]",
      loader: { ".css": "text" },
      metafile: true,
      outdir: "shell/commands",
      write: false,
    });
    site.options.watcher.dependencies["/shell/commands/writer.ts"] = Object.keys(metafile.inputs)
      .filter(path => path.startsWith("shell/writer/")).map(path => "/" + path);
    for (const file of outputFiles) {
      const name = basename(file.path);
      const page = name === "writer.js" ? entry : await site.getOrCreatePage("/shell/commands/" + name);
      page.text = file.text;
    }
  });
}
