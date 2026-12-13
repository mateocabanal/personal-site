import { compileSync, createProcessor } from "@mdx-js/mdx";
import remarkGfm from "remark-gfm";
import { inlineHooks } from "./inline-hooks.ts";
import type { Span } from "./model.ts";

const options = { remarkPlugins: [remarkGfm, inlineHooks], jsxImportSource: "@lumeland/ssx" };
const parser = createProcessor(options);
interface Node {
  type: string;
  position?: { start: { offset?: number }; end: { offset?: number } };
  children?: Node[];
}

// Keep Markdown out of the TypeScript service. Map each ESM or JSX island back
// to the original source offsets for completions, highlighting and diagnostics.
export function parseMdx(text: string) {
  const offset = /^---[ \t]*\n[\s\S]*?\n---[ \t]*(?:\n|$)/.exec(text)?.[0].length ?? 0;
  const body = text.slice(offset);
  const root = parser.parse(body);
  const spans: (Span & { start: number })[] = [];
  const regions: Span[] = [];
  const imports: string[] = [];
  let virtual = "";
  function range(node: Node) {
    return { from: node.position!.start.offset! + offset, to: node.position!.end.offset! + offset };
  }
  function visit(node: Node) {
    if (node.type.startsWith("mdx")) {
      const part = range(node);
      const source = text.slice(part.from, part.to);
      const esm = node.type === "mdxjsEsm";
      if (esm) imports.push(source);
      else virtual += "<>";
      spans.push({ ...part, start: virtual.length });
      virtual += source + (esm ? "\n;\n" : "</>;\n");
    } else node.children?.forEach(visit);
  }
  for (const node of root.children) {
    const before = spans.length;
    visit(node);
    if (before !== spans.length && node.type !== "mdxjsEsm") regions.push(range(node));
  }
  return {
    spans, virtual, regions,
    // The browser needs the component declarations without the article body.
    client() {
      return String(compileSync(imports.join("\n\n"), options));
    },
    compile(region: Span) {
      const source = [...imports, text.slice(region.from, region.to)].join("\n\n");
      return String(compileSync(source, options));
    },
  };
}

export function mdxError(text: string, error: unknown) {
  const e = error as { line?: number; column?: number; reason?: string; message?: string };
  const header = /^---[ \t]*\n[\s\S]*?\n---[ \t]*(?:\n|$)/.exec(text)?.[0].length ?? 0;
  let from = header;
  for (let i = 1; i < (e.line ?? 1); i++) {
    const next = text.indexOf("\n", from);
    if (next < 0) break;
    from = next + 1;
  }
  from = Math.min(text.length, from + (e.column ?? 1) - 1);
  return { from, to: Math.min(from + 1, text.length), message: e.reason ?? e.message ?? String(e) };
}
