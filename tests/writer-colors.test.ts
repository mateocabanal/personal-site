import assert from "node:assert/strict";
import { test } from "node:test";
import { EditorState } from "@codemirror/state";
import { syntaxTree } from "@codemirror/language";
import { highlightTree } from "@lezer/highlight";
import { tsxLanguage } from "@codemirror/lang-javascript";
import { defaultScheme, names, paletteCSS, schemes } from "../shell/syntax.ts";
import { highlighters, sourceLanguage } from "../shell/writer/language.ts";

function luminance(hex: string) {
  const [r, g, b] = hex.slice(1).match(/../g)!.map(channel => {
    const value = parseInt(channel, 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

test("each syntax palette has a distinct, legible color for every role", () => {
  const css = paletteCSS();
  const roles = Object.keys(schemes[defaultScheme]);
  for (const name of names) {
    const palette = schemes[name];
    assert.deepEqual(Object.keys(palette).sort(), [...roles].sort());
    assert.equal(new Set(Object.values(palette)).size, roles.length);
    for (const [role, color] of Object.entries(palette)) {
      assert.ok(css.includes("--syntax-" + role + ":" + color));
      const contrast = (luminance(color) + 0.05) / (luminance("#152414") + 0.05);
      assert.ok(contrast >= 4.5, name + " " + role);
    }
  }
});

function tokens(code: string, language?: string) {
  const doc = language ? "```" + language + "\n" + code + "\n```" : code;
  const tree = language ? syntaxTree(EditorState.create({ doc, extensions: sourceLanguage }))
    : tsxLanguage.parser.parse(doc);
  const parts = new Map<string, string>();
  highlightTree(tree, highlighters, (from, to, classes) => parts.set(doc.slice(from, to), classes));
  return parts;
}

test("TSX and its Markdown fences distinguish calls, JSX attributes, types and literals", () => {
  const source = 'function Tag(n: number) { return <span title="L1">{Math.ceil(n / 64)}</span> }';
  for (const lang of [undefined, "tsx"]) {
    const spans = tokens(source, lang);
    for (const [literal, role] of Object.entries({
      Tag: "function", ceil: "function", span: "tagName", title: "attributeName",
      number: "typeName", "64": "number", '"L1"': "string", return: "keyword", "/": "operator",
    })) assert.ok(spans.get(literal)?.includes("tok-" + role), literal + " in " + (lang ?? "TSX"));
  }
});

test("additional technical fences have token colors in Writer", () => {
  for (const [lang, source, token, role] of [
    ["sh", 'echo "hit"', '"hit"', "string"], ["go", "func main() {}", "func", "keyword"],
    ["sql", "SELECT 42", "42", "number"], ["toml", "bits = 64", "bits", "propertyName"],
    ["docker", "FROM alpine", "FROM", "keyword"], ["diff", "+ hello", "+ hello", "inserted"],
    ["rust", "fn cycles() {}", "cycles", "function"],
  ]) assert.ok(tokens(source, lang).get(token)?.includes("tok-" + role), lang);
});
