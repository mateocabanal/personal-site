import { posix } from "node:path";
import type Site from "@lumeland/core/site.ts";
import { rollup } from "rollup";

// Bundle Lume's transpiled modules, including the generated command registry.
// Rollup puts each chunk's hash in every import, including lazy imports back
// into startup.js. Two different URLs would run the startup handlers twice.
const versionQuery = "?v=[hash:12]";

export default function browserBundles() {
  return (site: Site) => site.process([".js"], async (pages, allPages) => {
    const modules = new Map(pages.map(page => [page.outputPath, page.text]));
    const sources = new Set<string>();
    const bundle = await rollup({
      // TypeScript uses top-level this in its dynamic-import helper. In
      // native modules that binding is always undefined.
      context: "(void 0)",
      // Keep the lazy writer entry at its command path when its optional
      // language tools and ZIP module share parts of the editor.
      input: ["/startup.js", "/site-shell.js", "/shell/commands/mcrypt/worker.js", "/shell/commands/writer.js"],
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
        hashCharacters: "hex",
        entryFileNames: chunk => chunk.facadeModuleId!.slice(1) + versionQuery,
        chunkFileNames: chunk => (chunk.facadeModuleId?.slice(1) ?? "[name].js") + versionQuery,
        minifyInternalExports: false,
        hoistTransitiveImports: false,
        // Group shared code first so focusing the prompt or waking the pet
        // doesn't pull in a weather renderer or a terminal session.
        manualChunks: {
          // Tide immediately uses the GPU helper on capable browsers.
          // Keep device initialization lazy without a second network trip.
          startup: ["/startup.js", "/shell/effects/drip.js", "/backgrounds/ascii-gpu.js"],
          shared: ["/shell/input.js", "/backgrounds/fronts.js"],
          effects: ["/shell/effects/index.js"],
          weather: ["/backgrounds/weather.js"],
        },
      });
      for (let i = allPages.length - 1; i >= 0; i--) {
        if (sources.has(allPages[i].outputPath)) allPages.splice(i, 1);
      }
      // The query belongs to the browser URL only. Keep the actual Pages
      // filenames stable for relative URLs and previously cached HTML.
      const versions = new Map<string, string>();
      for (const chunk of output) {
        if (chunk.type !== "chunk") continue;
        const [file, hash] = chunk.fileName.split("?v=");
        versions.set(file, hash);
        (await site.getOrCreatePage("/" + file)).text = chunk.code;
      }
      // These two entry points are loaded outside Rollup's import graph.
      const startup = versions.get("startup.js");
      const shell = versions.get("site-shell.js");
      if (!startup || !shell) throw new Error("Missing terminal bundle version");
      for (const page of allPages) {
        if (!page.isHTML) continue;
        const doc = page.document;
        const script = doc.querySelector('script[src="/startup.js"]');
        script?.setAttribute("src", "/startup.js?v=" + startup);
        // Text and sky are already in the HTML. Give the preloaded font
        // priority while the deferred module downloads in parallel.
        script?.setAttribute("fetchpriority", "low");
        doc.querySelector(".web-shell")?.setAttribute("data-shell-version", shell);
      }
    } finally {
      await bundle.close();
    }
  });
}
