import { yamlLanguage, yamlFrontmatter } from "@codemirror/lang-yaml";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { javascriptLanguage, typescriptLanguage, tsxLanguage, jsxLanguage } from "@codemirror/lang-javascript";
import { rustLanguage } from "@codemirror/lang-rust";
import { cppLanguage } from "@codemirror/lang-cpp";
import { pythonLanguage } from "@codemirror/lang-python";
import { StreamLanguage, syntaxHighlighting, type Language } from "@codemirror/language";
import { gasArm } from "@codemirror/legacy-modes/mode/gas";
import { shell } from "@codemirror/legacy-modes/mode/shell";
import { go } from "@codemirror/legacy-modes/mode/go";
import { standardSQL } from "@codemirror/legacy-modes/mode/sql";
import { toml } from "@codemirror/legacy-modes/mode/toml";
import { diff } from "@codemirror/legacy-modes/mode/diff";
import { dockerFile } from "@codemirror/legacy-modes/mode/dockerfile";
import { classHighlighter, tagHighlighter, tags } from "@lezer/highlight";

const bash = StreamLanguage.define(shell);
const docker = StreamLanguage.define(dockerFile);
const languages = new Map<string, Language>([
  ["js", javascriptLanguage], ["javascript", javascriptLanguage], ["jsx", jsxLanguage],
  ["ts", typescriptLanguage], ["typescript", typescriptLanguage], ["tsx", tsxLanguage],
  ["armasm", StreamLanguage.define(gasArm)],
  ["rust", rustLanguage], ["rs", rustLanguage], ["c", cppLanguage], ["cpp", cppLanguage],
  ["c++", cppLanguage], ["python", pythonLanguage], ["py", pythonLanguage],
  ["yaml", yamlLanguage], ["yml", yamlLanguage], ["json", javascriptLanguage],
  ["bash", bash], ["shell", bash], ["sh", bash], ["docker", docker], ["dockerfile", docker],
  ["go", StreamLanguage.define(go)], ["sql", StreamLanguage.define(standardSQL)],
  ["toml", StreamLanguage.define(toml)], ["diff", StreamLanguage.define(diff)],
  ["markdown", markdownLanguage], ["md", markdownLanguage],
]);

function language(info: string) {
  return languages.get(info.split(/\s/, 1)[0].toLowerCase()) ?? null;
}

// The stock class highlighter merges calls with variables and JSX tags
// with type names. Keep these semantic distinctions in all three parsers.
const codeRoles = tagHighlighter([
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName)], class: "tok-function" },
  { tag: tags.tagName, class: "tok-tagName" },
  { tag: tags.attributeName, class: "tok-attributeName" },
  { tag: [tags.constant(tags.variableName), tags.constant(tags.propertyName)], class: "tok-constant" },
]);
export const highlighters = [classHighlighter, codeRoles];
export const highlighting = highlighters.map(style => syntaxHighlighting(style));
export const sourceLanguage = yamlFrontmatter({ content: markdown({ base: markdownLanguage, codeLanguages: language }) });
