import { yamlLanguage, yamlFrontmatter } from "@codemirror/lang-yaml";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { javascriptLanguage, typescriptLanguage, tsxLanguage, jsxLanguage } from "@codemirror/lang-javascript";
import { rustLanguage } from "@codemirror/lang-rust";
import { cppLanguage } from "@codemirror/lang-cpp";
import { pythonLanguage } from "@codemirror/lang-python";
import { syntaxHighlighting, type Language } from "@codemirror/language";
import { classHighlighter, highlightCode } from "@lezer/highlight";

const languages = new Map<string, Language>([
  ["js", javascriptLanguage], ["javascript", javascriptLanguage], ["jsx", jsxLanguage],
  ["ts", typescriptLanguage], ["typescript", typescriptLanguage], ["tsx", tsxLanguage],
  ["rust", rustLanguage], ["rs", rustLanguage], ["c", cppLanguage], ["cpp", cppLanguage],
  ["c++", cppLanguage], ["python", pythonLanguage], ["py", pythonLanguage],
  ["yaml", yamlLanguage], ["yml", yamlLanguage], ["json", javascriptLanguage],
]);

function language(info: string) {
  return languages.get(info.split(/\s/, 1)[0].toLowerCase()) ?? null;
}

export const sourceLanguage = [
  yamlFrontmatter({ content: markdown({ base: markdownLanguage, codeLanguages: language }) }),
  syntaxHighlighting(classHighlighter),
];

// The source and preview share parsers, token classes and the site palette.
export function paintCode(element: HTMLElement, info: string) {
  const parser = language(info)?.parser;
  const code = element.textContent ?? "";
  if (!parser || code.length > 50_000) return;
  const fragment = document.createDocumentFragment();
  highlightCode(code, parser.parse(code), classHighlighter, (value, classes) => {
    if (!classes) return fragment.append(value);
    const span = document.createElement("span");
    span.className = classes;
    span.textContent = value;
    fragment.append(span);
  }, () => fragment.append("\n"));
  element.replaceChildren(fragment);
}
