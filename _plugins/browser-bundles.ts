import { posix } from "node:path";
import type Site from "@lumeland/core/site.ts";
import { rollup } from "rollup";

// Bundle Lume's transpiled modules, including the generated command registry.
// Keep the entry paths used by import.meta.url and the worker stable.
export default function browserBundles() {
  return (site: Site) => site.process([".js"], async (pages, allPages) => {
    const modules = new Map(pages.map(page => [page.outputPath, page.text]));
    const sources = new Set<string>();
    const bundle = await rollup({
      // TypeScript uses top-level this in its dynamic-import helper. In
      // native modules that binding is always undefined.
      context: "(void 0)",
      input: ["/startup.js", "/site-shell.js", "/shell/commands/mcrypt/worker.js"],
      preserveEntrySignatures: "allow-extension",
      plugins: [{
        name: "lume-modules",
        resolveId(source, importer = "/") {
          const id = posix.resolve(posix.dirname(importer), source);
          if (!modules.has(id)) throw new Error(`Missing browser module ${source} from ${importer}`);
          sources.add(id);
          return id;
        },
        load: id => modules.get(id),
      }],
    });
    try {
      const { output } = await bundle.generate({
        format: "es",
        entryFileNames: chunk => chunk.facadeModuleId!.slice(1),
        chunkFileNames: chunk => chunk.facadeModuleId?.slice(1) ?? "[name].js",
        minifyInternalExports: false,
        hoistTransitiveImports: false,
        // Group shared code first so focusing the prompt or waking the pet
        // doesn't pull in a weather renderer or a terminal session.
        manualChunks: {
          startup: ["/startup.js", "/shell/effects/drip.js"],
          shared: ["/shell/input.js", "/backgrounds/fronts.js"],
          effects: ["/shell/effects/index.js"],
          weather: ["/backgrounds/weather.js"],
        },
      });
      for (let i = allPages.length - 1; i >= 0; i--) {
        if (sources.has(allPages[i].outputPath)) allPages.splice(i, 1);
      }
      for (const chunk of output) {
        if (chunk.type === "chunk") (await site.getOrCreatePage("/" + chunk.fileName)).text = chunk.code;
      }
    } finally {
      await bundle.close();
    }
  });
}
