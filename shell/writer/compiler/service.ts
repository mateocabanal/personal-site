import ts from "typescript";
import { clientSource } from "./client-source.ts";
import { isCode, resolvePath } from "../paths.ts";
import { mdxError, parseMdx } from "./mdx.ts";
import type { Problem, Request, Result, Source } from "./model.ts";

const options: ts.CompilerOptions = {
  target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  paths: { "#ascii": ["/ascii/index.ts"], "#hooks": ["/hooks.ts"], "#ui": ["/ui/index.ts"] },
  jsx: ts.JsxEmit.ReactJSX, jsxImportSource: "@lumeland/ssx",
  allowImportingTsExtensions: true, noEmit: true, strict: true, skipLibCheck: true,
  types: [], allowNonTsExtensions: true,
};
function transpile(source: string, fileName: string) {
  return ts.transpileModule(clientSource(source, fileName), {
    fileName, compilerOptions: {
      target: options.target, jsx: options.jsx, jsxImportSource: options.jsxImportSource,
      module: ts.ModuleKind.CommonJS, esModuleInterop: true,
    },
  }).outputText;
}

// Show the component with the author's actual props when a post uses it.
function usage(active: string, files: Source[]) {
  const paths = new Set([active]);
  for (const file of files) {
    if (!/\.mdx$/i.test(file.name)) continue;
    for (const [, names, spec] of file.text.matchAll(/^import\s+([\w\s{},]+)\s+from\s+["']([^"']+)["']/gm)) {
      const tags = names.replace(/[{}]/g, "").split(",").map(name => name.trim().split(/\s+as\s+/).at(-1));
      if (resolvePath(file.name, spec, paths) !== active) continue;
      try {
        const page = parseMdx(file.text);
        const region = page.regions.find(r => tags.some(tag => file.text.slice(r.from, r.to).includes("<" + tag)));
        if (region) return { entry: file.name, code: transpile(page.compile(region), "content.tsx") };
      } catch { /* An unfinished post need not interrupt standalone TSX editing. */ }
    }
  }
}

export function compiler(libs: Record<string, string>) {
  let revision = 0;
  const files = new Map<string, { source: string; version: string; snapshot: ts.IScriptSnapshot }>();
  function put(path: string, source: string) {
    if (files.get(path)?.source === source) return;
    files.set(path, { source, version: String(++revision), snapshot: ts.ScriptSnapshot.fromString(source) });
  }
  for (const [path, source] of Object.entries(libs)) put(path, source);
  const project = new Set<string>();
  const service = ts.createLanguageService({
    getCompilationSettings: () => options,
    getScriptFileNames: () => [...project],
    getCurrentDirectory: () => "/",
    getDefaultLibFileName: () => "/lib.es2022.full.d.ts",
    getScriptVersion: path => files.get(path)?.version ?? "",
    getScriptSnapshot: path => files.get(path)?.snapshot,
    fileExists: path => files.has(path),
    readFile: path => files.get(path)?.source,
    readDirectory: () => [],
  });

  return function check({ active, files: input, pos }: Request) {
    const result: Result = { problems: [], spans: [], blocks: [], modules: {}, dependencies: {} };
    const source = input.find(file => file.name === active)!.text;
    const mdx = /\.mdx$/i.test(active);
    const path = "/src/" + active + (mdx ? ".tsx" : "");
    let page: ReturnType<typeof parseMdx> | undefined;
    if (mdx) {
      try {
        // Ask TypeScript about the open tag as the author types props.
        // Keep this synthetic close out of the document and the preview.
        const partial = pos !== undefined && /<[A-Za-z][^<>]*$/.test(source.slice(0, pos));
        page = parseMdx(partial ? source.slice(0, pos) + " />" : source);
      }
      catch (error) {
        result.problems.push(mdxError(source, error));
        return { result };
      }
      result.spans = page.spans;
    }
    const next = new Map(input.filter(f => isCode(f.name)).map(f => ["/src/" + f.name, f.text]));
    if (page) next.set(path, page.virtual);
    for (const name of project) if (!next.has(name)) files.delete(name);
    project.clear();
    for (const [name, text] of next) {
      project.add(name);
      put(name, text);
    }
    function map(offset: number) {
      if (!page) return offset;
      const span = page.spans.find(s => offset >= s.start && offset <= s.start + s.to - s.from);
      return span ? span.from + offset - span.start : undefined;
    }
    if (pos !== undefined) {
      const span = page?.spans.find(s => pos >= s.from && pos <= s.to);
      if (page && !span) return { items: [] };
      const at = span ? pos - span.from + span.start : pos;
      const list = service.getCompletionsAtPosition(path, at, { includeCompletionsForModuleExports: false });
      return { items: (list?.entries ?? []).map(({ name, kind }) => ({ label: name, type: kind })) };
    }
    const problems: Problem[] = result.problems;
    const syntax = service.getSyntacticDiagnostics(path);
    for (const diag of syntax.length ? syntax : service.getSemanticDiagnostics(path)) {
      // MDX exports are JavaScript. They do not take TypeScript annotations.
      if (mdx && [7006, 7031, 7019].includes(diag.code)) continue;
      const from = map(diag.start ?? 0);
      if (from === undefined) continue;
      const message = ts.flattenDiagnosticMessageText(diag.messageText, "\n");
      problems.push({ from, to: Math.min(source.length, from + (diag.length ?? 1)), message });
    }
    if (syntax.length || (!page && !/\.tsx$/i.test(active))) return { result };
    if (page) {
      for (const region of page.regions) {
        try {
          result.blocks.push({ ...region, code: transpile(page.compile(region), "content.tsx") });
        } catch (error) {
          problems.push({ ...region, message: (error as Error).message });
        }
      }
    } else {
      const preview = usage(active, input) ?? (/\bexport\s+default\b/.test(source) ? { code: transpile(source, active) } : undefined);
      if (preview) result.blocks.push({ from: source.length, to: source.length, ...preview });
    }
    if (result.blocks.length) {
      const paths = new Set(input.filter(f => isCode(f.name)).map(f => f.name));
      function addModule(name: string, code: string) {
        result.modules[name] = code;
        // Trace the emitted requires, after TypeScript has erased type-only imports.
        result.dependencies[name] = ts.preProcessFile(code, true, true).importedFiles
          .map(ref => resolvePath(name, ref.fileName, paths)).filter(path => path !== undefined);
      }
      for (const file of input) {
        if (paths.has(file.name)) addModule(file.name, transpile(file.text, file.name));
      }
      // All regions share the same module declarations. The default MDX
      // export stays uncalled in the browser, leaving the preview DOM intact.
      for (const block of result.blocks) {
        const entry = block.entry ?? active;
        if (/\.mdx$/i.test(entry) && ["#hooks", "#ui", "#ascii"].some(spec => block.code.includes(spec))) {
          addModule(entry, block.code);
          break;
        }
      }
    }
    return { result };
  };
}
