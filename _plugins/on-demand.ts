import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, basename, join } from "node:path";
import type Site from "@lumeland/core/site.ts";
import type { Page } from "@lumeland/core/file.ts";
import { paletteCSS, storageKey } from "../shell/syntax.ts";

function dependency(plugin: string, asset: string) {
  return createRequire(import.meta.resolve(plugin)).resolve(asset);
}

function stylesheet(site: Site, page: Page, path: string) {
  const url = site.url(path);
  const doc = page.document;
  if (Array.from(doc.querySelectorAll("link[rel=stylesheet]")).some(el => el.getAttribute("href") === url)) return;
  const link = doc.createElement("link");
  link.setAttribute("rel", "stylesheet");
  link.setAttribute("href", url);
  doc.head.appendChild(link);
}

function script(site: Site, page: Page, path: string) {
  const url = site.url(path);
  const doc = page.document;
  if (Array.from(doc.querySelectorAll("script[src]")).some(el => el.getAttribute("src") === url)) return;
  const element = doc.createElement("script");
  element.setAttribute("type", "module");
  element.setAttribute("src", url);
  doc.head.appendChild(element);
}

export function codeAndMathAssets() {
  return (site: Site) => site.process([".html"], async (pages) => {
    const code = pages.filter(page => page.document.querySelector("pre code .token"));
    const math = pages.filter(page => page.document.querySelector(".katex"));
    if (code.length) {
      const url = "/assets/prism.css";
      const css = await readFile(new URL("../_includes/styles/prism-phosphor.css", import.meta.url), "utf8");
      (await site.getOrCreatePage(url)).text = paletteCSS() + "\n" + css;
      for (const page of code) {
        // Prism groups primitive types with control keywords in these grammars.
        for (const token of page.document.querySelectorAll("pre:is(.language-rust,.language-c,.language-cpp,.language-go) .token.keyword")) {
          if (/^(?:[iu](?:8|16|32|64|128|size)|f32|f64|bool|char|str|void|int|float|double|short|long|unsigned|signed)$/.test(token.textContent ?? "")) {
            token.classList.add("type");
          }
        }
        // Restore the reader's colors before first paint, only on code pages.
        const init = page.document.createElement("script");
        init.textContent = `try{document.documentElement.dataset.syntax=localStorage.getItem("${storageKey}")||""}catch{}`;
        page.document.head.appendChild(init);
        stylesheet(site, page, url);
      }
    }
    if (math.length) {
      const url = "/assets/katex.css";
      const source = dependency("@lumeland/plugin-katex", "katex/dist/katex.min.css");
      const css = await readFile(source, "utf8");
      // WOFF2 is supported by modern browsers; drop redundant WOFF/TTF fallbacks.
      const modern = css.replace(/,\s*url\(["']?fonts\/[^)"']+\.(?:woff|ttf)["']?\)\s*format\(["'][^"']+["']\)/g, "");
      const files = new Set(Array.from(modern.matchAll(/url\(["']?(fonts\/[^)"']+)["']?\)/g), match => match[1]));
      for (const file of files) {
        const page = await site.getOrCreatePage("/assets/fonts/" + basename(file));
        page.bytes = await readFile(join(dirname(source), file));
      }
      (await site.getOrCreatePage(url)).text = modern;
      for (const page of math) stylesheet(site, page, url);
    }
  });
}

export function searchAssets() {
  return (site: Site) => site.process(async (_pages, allPages) => {
    const html = allPages.filter(page => page.outputPath.endsWith(".html"));
    const ui = html.filter(page => Array.from(page.document.querySelectorAll("*")).some(el => el.tagName.toLowerCase().startsWith("pagefind-")));
    const reference = /(?:pagefind\/|@pagefind\/)/;
    const manual = html.some(page => {
      const doc = page.document;
      return doc.querySelector("[data-pagefind-search]") ||
        Array.from(doc.querySelectorAll("script,link[href]")).some(el => reference.test(el.getAttribute("src") ?? el.getAttribute("href") ?? el.textContent ?? ""));
    }) || allPages.some(page => !page.outputPath.startsWith("/pagefind/") &&
      /\.[cm]?js$/.test(page.outputPath) && reference.test(page.text));
    if (!ui.length && !manual) {
      // Only remove generated assets owned by Pagefind; never sweep arbitrary media.
      for (let i = allPages.length - 1; i >= 0; i--) {
        if (allPages[i].outputPath.startsWith("/pagefind/") && !allPages[i].src.entry) allPages.splice(i, 1);
      }
      return;
    }
    if (ui.length) {
      const css = "/pagefind/pagefind-component-ui.css";
      const js = "/pagefind/pagefind-component-ui.js";
      (await site.getOrCreatePage(css)).text = await readFile(dependency("@lumeland/plugin-pagefind", "@pagefind/component-ui/css"), "utf8");
      for (const page of ui) {
        stylesheet(site, page, css);
        script(site, page, js);
      }
    }
  });
}

// Keep the first paint independent of a stylesheet round trip. Only the
// site's own small styles with root-relative URLs are safe to move inline.
export function inlineSmallStyles() {
  return (site: Site) => site.process([".html"], (pages, allPages) => {
    const styles = new Map<string, string>();
    for (const path of ["/style.css", "/transitions.css", "/assets/prism.css"]) {
      const asset = allPages.find(page => page.outputPath === path);
      if (asset && asset.bytes.length <= 16 * 1024) styles.set(site.url(path), asset.text);
    }
    for (const page of pages) {
      const doc = page.document;
      for (const link of doc.querySelectorAll("link[rel=stylesheet]")) {
        const css = styles.get(link.getAttribute("href") ?? "");
        if (!css) continue;
        const style = doc.createElement("style");
        style.textContent = css;
        link.replaceWith(style);
      }
    }
  });
}
