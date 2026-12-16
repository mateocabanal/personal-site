import { createRequire } from "node:module";
import lume from "@lumeland/lume";
import jsx from "@lumeland/plugin-jsx";
import mdx from "@lumeland/plugin-mdx";
import katex from "@lumeland/plugin-katex";
import prism from "@lumeland/plugin-prism";
import purgecss from "@lumeland/plugin-purgecss";
import sass from "@lumeland/plugin-sass";
import unocss from "@lumeland/plugin-unocss";
import { presetWind3 } from "@unocss/preset-wind3";
import svgo from "@lumeland/plugin-svgo";
import googleFonts from "@lumeland/plugin-google-fonts";
import icons from "@lumeland/plugin-icons";
import minifyHtml from "@lumeland/plugin-minify-html";
import favicon from "@lumeland/plugin-favicon";
import terser from "@lumeland/plugin-terser";
import markdownFootnotes from "@lumeland/plugin-markdown-footnotes";
import pagefind from "@lumeland/plugin-pagefind";
import toc from "@lumeland/plugin-toc";
import nav from "@lumeland/plugin-nav";
import robots from "@lumeland/plugin-robots";
import metas from "@lumeland/plugin-metas";
import jsonLd from "@lumeland/plugin-json-ld";
import validateHtml from "@lumeland/plugin-validate-html";
import wellKnown from "@lumeland/plugin-well-known";
import { codeAndMathAssets, inlineSmallStyles, searchAssets } from "./_plugins/on-demand.ts";

import siteShell from "./_plugins/site-shell.ts";
import shellCommands from "./_plugins/shell-commands.ts";
import browserBundles from "./_plugins/browser-bundles.ts";
import browserTypescript from "./_plugins/browser-typescript.ts";
import clients, { mdxHooks } from "./_plugins/clients.ts";
import { inlineHooks } from "./shell/writer/compiler/inline-hooks.ts";
import ui from "./_plugins/ui.ts";
import writer from "./_plugins/writer.ts";

const site = lume({ location: new URL("https://mateocabanal.ca/") });
site.ignore("/bun.lock", "/README.md", "/tests");
site.add("/style.css");
site.add("/transitions.css");
site.add("/favicon.svg");
site.add("/fonts");
site.add("/startup.ts", "/startup.js");
site.add("/hooks.ts", "/hooks.js");
site.add("/font-preference.ts", "/font-preference.js");
// Only browser modules belong in the asset graph.
for (const name of ["main", "frames", "viewport", "particles", "scene", "engine", "vectors", "patterns", "weather", "fronts", "rain", "rain-glyphs", "snow", "galaxy", "perspective", "galaxy-light", "galaxy-particles", "galaxy-layout", "galaxy-space", "galaxy-arm", "pixels", "tide", "ascii", "ascii-canvas", "ascii-gpu", "radiance", "presets", "library"]) {
  site.add(`/backgrounds/${name}.ts`, `/backgrounds/${name}.js`);
}
site.add("/shell-loader.ts", "/shell-loader.js");
site.add("/site-shell.ts", "/site-shell.js");
site.add("/shell/base.ts", "/shell/base.js");
site.add("/shell/filesystem.ts", "/shell/filesystem.js");
site.add("/shell/local-drive.ts", "/shell/local-drive.js");
site.add("/shell/registry.ts", "/shell/registry.js");
site.add("/shell/arguments.ts", "/shell/arguments.js");
site.add("/shell/input.ts", "/shell/input.js");
site.add("/shell/syntax.ts", "/shell/syntax.js");
site.add("/shell/effects", path => path.endsWith(".ts") ? path.slice(0, -3) + ".js" : path);
site.add("/shell/commands", path => path.endsWith(".ts") ? path.slice(0, -3) + ".js" : path);
site.ignore("/shell/commands.generated.d.ts", "/shell/types.ts", "/backgrounds/types.ts", "/backgrounds/surface.ts");
site.data("metas", { site: "Mateo", lang: "en", title: "=title", description: "=description" });

// Prism runs exclusively at build time. Register grammars for technical posts.
const loadLanguages = createRequire(import.meta.resolve("@lumeland/plugin-prism"))("prismjs/components/");
loadLanguages(["armasm", "rust", "c", "cpp", "typescript", "tsx", "jsx", "bash", "python", "json", "yaml", "toml", "sql", "diff", "docker", "go", "markdown"]);

site.use(ui);
site.use(jsx());
site.use(mdx({ remarkPlugins: [inlineHooks, mdxHooks] }));
site.use(markdownFootnotes());
site.use(katex({ cssFile: false }));
site.use(prism());
site.use(toc());
site.use(nav());
site.use(icons());
site.use(sass());

const fonts = process.env.LUME_GOOGLE_FONTS?.trim();
if (fonts) site.use(googleFonts({ fonts }));

site.use(unocss({ options: { presets: [presetWind3({ preflight: "on-demand" })] } }));
site.use(svgo());
site.use(favicon());
site.use(robots());
site.use(metas());
site.use(jsonLd());
site.use(wellKnown({}));

// Purge after Sass, UnoCSS, and HTML-generating plugins.
// Safelist dynamically constructed classes here as the site gains interactivity.
site.use(purgecss());
// Generate the command manifest before minification strips metadata comments.
site.use(shellCommands());
// Only a public endpoint belongs in the browser bundle, never a TURN API key.
const turnEndpoint = process.env.P2P_TURN_ENDPOINT?.trim() ?? "";
if (turnEndpoint) {
  const url = URL.parse(turnEndpoint);
  if (url?.protocol !== "https:" || url.username || url.password || url.search || url.hash) {
    throw new Error("P2P_TURN_ENDPOINT must be a public HTTPS URL without credentials, query or fragment.");
  }
}
site.use(browserTypescript({
  "/shell/commands/p2p/peer.js": { "process.env.P2P_TURN_ENDPOINT": JSON.stringify(turnEndpoint) },
}));
const writerBundles = writer();
site.use(writerBundles.editor);
if (process.env.LUME_LIVE_RELOAD !== "true") site.use(browserBundles());
site.use(terser());
site.use(writerBundles.compiler);
site.use(clients());

// Vendor CSS is deliberately generated after PurgeCSS: search DOM is dynamic,
// and Prism/KaTeX are loaded only on the pages that actually need them.
site.use(codeAndMathAssets());
site.use(siteShell());
site.use(pagefind({ componentUI: false }));
site.use(searchAssets());

if (process.env.LUME_LIVE_RELOAD !== "true") site.use(inlineSmallStyles());
// The DOM serializer writes boolean attributes as disabled="" before minification.
site.use(validateHtml({ rules: { "attribute-boolean-style": ["error", { style: "empty" }] } }));
site.use(minifyHtml({ options: { minify_css: true } }));

export default site;
