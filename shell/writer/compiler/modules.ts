import * as ssx from "@lumeland/ssx/jsx-runtime";
import * as ascii from "#ascii";
import * as ui from "#ui";
import * as hooks from "#hooks";
import { resolvePath } from "../paths.ts";

type Module = { exports: Record<string, unknown> };
export type Factory = (exports: Module["exports"], module: Module, require: (spec: string) => unknown) => void;

// Both preview realms resolve exactly the same imports. Each has its own
// module cache, so no renderer state leaks into a running example.
export function loader(paths: Set<string>, factory: (path: string) => Factory) {
  const cache = new Map<string, Module>();
  function load(path: string): Module["exports"] {
    const cached = cache.get(path);
    if (cached) return cached.exports;
    const module = { exports: {} };
    cache.set(path, module);
    return evaluate(path, factory(path), module);
  }
  function evaluate(name: string, run: Factory, module: Module = { exports: {} }) {
    run(module.exports, module, spec => {
      if (spec === "@lumeland/ssx/jsx-runtime") return ssx;
      if (spec === "#ascii") return ascii;
      if (spec === "#ui") return ui;
      if (spec === "#hooks") return hooks;
      const path = resolvePath(name, spec, paths);
      if (!path) throw new Error("Cannot resolve " + spec + " from " + name);
      return load(path);
    });
    return module.exports;
  }
  return { load, evaluate };
}

// This entry is bundled for the Run frame. Factories are ordinary functions
// in an inline script, so the display frame never needs eval permission.
export function run(entries: string[], modules: Record<string, Factory>) {
  const { load } = loader(new Set(Object.keys(modules)), path => modules[path]);
  for (const entry of entries) load(entry);
}
