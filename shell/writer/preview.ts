import MarkdownIt from "markdown-it";
import footnotes from "markdown-it-footnote";
import { isMap, parseDocument } from "yaml";
import { paintCode } from "./language.ts";

// Uploaded Markdown is data. Disable HTML/MDX, keep links inert and never
// issue a request for an author's image URL, even in a detached document.
const md = new MarkdownIt({ html: false }).use(footnotes);
md.renderer.rules.image = (tokens, i) => {
  const image = tokens[i];
  const alt = md.utils.escapeHtml(image.content || "image");
  const src = String(image.attrGet("src") ?? "");
  if (/^data:image\/(?:png|jpeg|gif|webp);base64,[a-z0-9+/=]+$/i.test(src)) {
    return '<img alt="' + alt + '" src="' + src + '">';
  }
  return '<span class="image-alt">[ image · ' + alt + ' ]</span>';
};
md.renderer.rules.link_open = () => '<span class="link">';
md.renderer.rules.link_close = () => '</span>';

export function article(text: string) {
  if (!text.startsWith("---")) return { body: text, offset: 0 };
  const header = /^---[ \t]*\n([\s\S]*?)^---[ \t]*(?:\n|$)/m.exec(text);
  if (!header || header.index !== 0) return { body: text, offset: 0 };
  const data = parseDocument(header[1], { schema: "failsafe", logLevel: "silent" });
  if (data.errors.length || !isMap(data.contents)) return { body: text, offset: 0, error: "Check YAML front matter" };
  const field = (key: string) => {
    const value = data.get(key);
    return typeof value === "string" ? value : "";
  };
  return {
    body: text.slice(header[0].length), offset: header[0].split("\n").length - 1,
    title: field("title"), date: field("date"), description: field("description"), draft: field("draft") === "true",
  };
}

export function outline(text: string) {
  const { body, offset } = article(text);
  const tokens = md.parse(body, {});
  return tokens.flatMap((token, index) => token.type === "heading_open" && token.map
    ? [{ level: Number(token.tag.slice(1)), line: token.map[0] + offset + 1, label: tokens[index + 1].content }]
    : []);
}

export function render(target: HTMLElement, data: ReturnType<typeof article>) {
  const { title, date, draft, description, body, error } = data;
  const header = document.createElement("header");
  for (const [tag, value] of [
    ["small", error || [date, draft && "DRAFT"].filter(Boolean).join("  /  ")],
    ["h1", title], ["p", description],
  ] as const) {
    if (!value) continue;
    const el = document.createElement(tag);
    el.textContent = value;
    header.append(el);
  }
  const content = document.createElement("div");
  content.className = "prose";
  content.innerHTML = md.render(body);
  for (const code of content.querySelectorAll<HTMLElement>("pre > code")) {
    paintCode(code, code.className.replace(/^language-/, ""));
  }
  target.replaceChildren(header, content);
  if (body.includes("$$") || content.querySelector(".language-math") || content.textContent?.includes("\\(")) {
    void import("./math.ts").then(({ typeset }) => {
      if (content.isConnected) typeset(content);
    }).catch(() => { /* Keep readable equation source when the optional chunk is offline. */ });
  }
}
