import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import { relative } from "node:path";
import { transformSync } from "esbuild";
import type Site from "@lumeland/core/site.ts";
import { clientSource } from "../shell/writer/compiler/client-source.ts";

export const actionCSS = readFileSync(new URL("../_includes/styles/actions.css", import.meta.url), "utf8");
export const formCSS = readFileSync(new URL("../_includes/styles/ui.css", import.meta.url), "utf8");

export default function ui(site: Site) {
  // Lume imports TSX through Node. Only intercept local modules containing
  // client exports. Everything else stays with Lume's normal tsx loader.
  registerHooks({
    load(url, context, next) {
      if (!url.startsWith("file:") || !url.split("?")[0].endsWith(".tsx")) return next(url, context);
      const path = relative(site.src(), fileURLToPath(url));
      if (path.startsWith("..") || path.includes("node_modules/")) return next(url, context);
      const original = readFileSync(fileURLToPath(url), "utf8");
      const source = clientSource(original, path);
      if (original === source) return next(url, context);
      const { code } = transformSync(source, { loader: "tsx", format: "esm", jsx: "automatic",
        jsxImportSource: "@lumeland/ssx", sourcefile: path, sourcemap: "inline" });
      return { format: "module", shortCircuit: true, source: code };
    },
  });
  site.process([".css"], pages => {
    const sheet = pages.find(page => page.outputPath === "/style.css");
    if (sheet) sheet.text += "\n" + actionCSS;
  });
  site.process([".html"], pages => {
    for (const page of pages) {
      const doc = page.document;
      if (!doc.querySelector(".ui-panel,.ui-group,.ui-field,.ui-output")) continue;
      const style = doc.createElement("style");
      style.textContent = formCSS;
      doc.head.appendChild(style);
    }
  });
}
