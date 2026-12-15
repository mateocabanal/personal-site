import { build } from "esbuild";
import { dirname, join } from "node:path";
import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";

const resolve = createRequire(import.meta.url).resolve;

// Mirror the site's ES2022 + DOM and SSX types in the browser language service.
// Ship only referenced libraries, without the large API documentation comments.
export function typeLibraries() {
  const libs: Record<string, string> = {};
  const ts = dirname(resolve("typescript"));
  const ssx = dirname(resolve("@lumeland/ssx/jsx-runtime"));
  const read = (path: string) => readFileSync(path, "utf8").replace(/\/\*\*[\s\S]*?\*\//g, "");
  function include(name: string) {
    const file = "lib." + name + ".d.ts";
    if (libs["/" + file]) return;
    const source = libs["/" + file] = read(join(ts, file));
    for (const [, ref] of source.matchAll(/<reference lib="([^"]+)"/g)) include(ref);
  }
  include("es2022.full");
  libs["/hooks.ts"] = read(resolve("#hooks"));
  libs["/ascii/index.ts"] = read(resolve("#ascii"));
  for (const file of ["surface.ts", "perspective.ts"]) {
    libs["/backgrounds/" + file] = read(join(dirname(resolve("#hooks")), "backgrounds", file));
  }
  const ui = dirname(resolve("#ui"));
  for (const file of readdirSync(ui).filter(name => /\.tsx?$/.test(name))) {
    libs["/ui/" + file] = read(join(ui, file));
  }
  for (const file of ["jsx-runtime.d.ts", "html.ts", "css.ts"]) {
    libs["/node_modules/@lumeland/ssx/" + file] = read(join(ssx, file));
  }
  return libs;
}

export async function buildWorkers(root: string) {
  const options = {
    bundle: true, minify: true, write: false as const, target: "es2022", conditions: ["worker"],
    entryNames: "writer-[name]-[hash]", outdir: "shell/commands",
  };
  const [compiler, client] = await Promise.all([
    build({ ...options, entryPoints: [join(root, "worker.ts")],
      define: { __writerLibs: JSON.stringify(typeLibraries()) } }),
    build({ ...options, entryPoints: [join(root, "modules.ts")], metafile: true, globalName: "writerClient" }),
  ]);
  const renderer = await build({ ...options, entryPoints: [join(root, "render.ts")],
    define: { __writerClient: JSON.stringify(client.outputFiles[0].text) } });
  const dependencies = Object.keys(client.metafile.inputs).filter(path => !path.startsWith("node_modules/"));
  dependencies.push("backgrounds/surface.ts");
  return { compiler: compiler.outputFiles[0], renderer: renderer.outputFiles[0].text, dependencies };
}
