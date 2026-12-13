// This bundle runs only in a disposable worker inside the opaque preview frame.
import * as ssx from "@lumeland/ssx/jsx-runtime";
import { resolvePath } from "../paths.ts";
import type { Result } from "./model.ts";

self.onmessage = async ({ data }: MessageEvent<Result & { active: string }>) => {
  const paths = new Set(Object.keys(data.modules));
  const cache = new Map<string, { exports: Record<string, unknown> }>();
  function evaluate(name: string, code: string) {
    const module = { exports: {} as Record<string, unknown> };
    if (name !== data.active) cache.set(name, module);
    const load = (spec: string) => {
      if (spec === "@lumeland/ssx/jsx-runtime") return ssx;
      const path = resolvePath(name, spec, paths);
      if (!path) throw new Error("Cannot resolve " + spec + " from " + name);
      return cache.get(path)?.exports ?? evaluate(path, data.modules[path]);
    };
    const run = new Function("exports", "module", "require", code);
    run(module.exports, module, load);
    return module.exports;
  }
  const output = [];
  for (const block of data.blocks) {
    try {
      const component = evaluate(block.entry ?? data.active, block.code).default;
      if (typeof component !== "function") throw new Error("Expected a default component.");
      const html = await ssx.renderComponent(await component({}));
      output.push({ html });
    } catch (e) {
      output.push({ error: String(e) });
    }
  }
  self.postMessage(output);
};
