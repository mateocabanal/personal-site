import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import lume from "@lumeland/lume";
import jsx from "@lumeland/plugin-jsx";
import mdx from "@lumeland/plugin-mdx";
import katex from "@lumeland/plugin-katex";
import prism from "@lumeland/plugin-prism";
import purgecss from "@lumeland/plugin-purgecss";
import sass from "@lumeland/plugin-sass";
import unocss from "@lumeland/plugin-unocss";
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
import ogImages from "@lumeland/plugin-og-images";
import metas from "@lumeland/plugin-metas";
import jsonLd from "@lumeland/plugin-json-ld";
import validateHtml from "@lumeland/plugin-validate-html";
import wellKnown from "@lumeland/plugin-well-known";
import { codeAndMathAssets, searchAssets } from "./_plugins/on-demand.ts";

import siteShell from "./_plugins/site-shell.ts";

const site = lume();
site.ignore("/bun.lock", "/README.md");
site.add("/style.css");
site.add("/crt-aura.js");
site.add("/animation-engine.js");
site.add("/animation-patterns.js");
site.add("/animation-weather.js");
site.add("/animation-galaxy.js");
site.add("/animation-webgpu.js");
site.add("/animation-presets.js");
site.add("/animation-library.js");
site.add("/animation-studio.js");
site.add("/animation-studio.css");
site.add("/rain-tournament-data.js");
site.add("/rain-tournament.js");
site.add("/rain-tournament.css");
site.add("/shell-loader.js");
site.add("/site-shell.js");
site.data("metas", { site: "Mateo", lang: "en", title: "=title", description: "=description" });

// Prism runs exclusively at build time. Register grammars for technical posts.
const loadLanguages = createRequire(import.meta.resolve("@lumeland/plugin-prism"))("prismjs/components/");
loadLanguages(["rust", "c", "cpp", "typescript", "tsx", "jsx", "bash", "python", "json", "yaml", "toml", "sql", "diff", "docker", "go", "markdown"]);

site.use(jsx());
site.use(mdx());
site.use(markdownFootnotes());
site.use(katex({ cssFile: false }));
site.use(prism());
site.use(toc());
site.use(nav());
site.use(icons());
site.use(sass());

const fonts = process.env.LUME_GOOGLE_FONTS?.trim();
if (fonts) site.use(googleFonts({ fonts }));

site.use(unocss());
site.use(svgo());
if (existsSync(site.src("/favicon.svg"))) site.use(favicon());
site.use(robots());
site.use(ogImages());
site.use(metas());
site.use(jsonLd());
site.use(wellKnown({}));

// Purge after Sass, UnoCSS, and HTML-generating plugins.
// Safelist dynamically constructed classes here as the site gains interactivity.
site.use(purgecss());
site.use(terser());

// Vendor CSS is deliberately generated after PurgeCSS: search DOM is dynamic,
// and Prism/KaTeX are loaded only on the pages that actually need them.
site.use(codeAndMathAssets());
site.use(siteShell());
site.use(pagefind({ componentUI: false }));
site.use(searchAssets());

if (process.env.LUME_LIVE_RELOAD === "true") {
  const { default: lumeCms } = await import("@lumeland/plugin-cms");
  const { default: cms } = await import("./_cms.ts");
  site.use(lumeCms({ cms }));
}

site.use(validateHtml());
site.use(minifyHtml());

export default site;
