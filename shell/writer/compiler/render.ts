// This bundle runs only in a disposable worker inside the opaque preview frame.
import { renderComponent } from "@lumeland/ssx/jsx-runtime";
import { loader, type Factory } from "./modules.ts";
import type { Result } from "./model.ts";

declare const __writerClient: string;

function factory(code: string) {
  return new Function("exports", "module", "require", code) as Factory;
}

// An unfinished, unrelated buffer must not break a working preview.
function clientScript(entries: Set<string>, { modules, dependencies }: Result) {
  const files = new Set(entries);
  for (const path of files) {
    for (const dependency of dependencies[path]) files.add(dependency);
  }
  const factories = [...files].map(path =>
    JSON.stringify(path) + ":function(exports,module,require){\n" + modules[path] + "\n}").join(",\n");
  return __writerClient + "\nwriterClient.run(" + JSON.stringify([...entries]) + ",{" + factories + "});";
}

self.onmessage = async ({ data }: MessageEvent<Result & { active: string }>) => {
  const paths = new Set(Object.keys(data.modules));
  const { evaluate } = loader(paths, path => factory(data.modules[path]));
  const output = [];
  for (const block of data.blocks) {
    try {
      const entry = block.entry ?? data.active;
      const component = evaluate(entry, factory(block.code)).default;
      if (typeof component !== "function") throw new Error("Expected a default component.");
      const html = await renderComponent(await component({}));
      const entries = new Set<string>();
      if (/\.mdx$/i.test(entry) && paths.has(entry) && html.includes(" data-mdx-mount=")) entries.add(entry);
      for (const [, src] of html.matchAll(/ data-ui-root="([^":]+):/g)) {
        const name = src === "mdx" ? entry : src;
        if (!paths.has(name)) throw new Error("Cannot find UI entry " + name);
        entries.add(name);
      }
      const markup = html.replace(/<template data-client="([^"]+)"><\/template>/g, (_, path: string) => {
        if (!paths.has(path)) throw new Error("Cannot find client entry " + path);
        entries.add(path);
        return "";
      });
      output.push({ html: markup, client: entries.size ? clientScript(entries, data) : undefined });
    } catch (e) {
      output.push({ error: String(e) });
    }
  }
  self.postMessage(output);
};
