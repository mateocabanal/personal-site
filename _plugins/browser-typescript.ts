import ts from "typescript";
import type Site from "@lumeland/core/site.ts";

// Compile explicitly published browser modules before Terser, preserving
// native ESM and per-utility dynamic imports.
export default function browserTypescript() {
  return (site: Site) => site.process([".ts"], pages => {
    for (const page of pages) {
      if (!page.outputPath.endsWith(".js")) continue;
      const result = ts.transpileModule(page.text, {
        fileName: page.sourcePath,
        reportDiagnostics: true,
        // Native modules in serve mode and Rollup both consume site URLs.
        transformers: page.text.includes("#hooks") ? { after: [context => {
          const visit: ts.Visitor = node => {
            if (ts.isStringLiteral(node) && node.text === "#hooks" &&
                (ts.isImportDeclaration(node.parent) || ts.isExportDeclaration(node.parent) ||
                  (ts.isCallExpression(node.parent) && node.parent.expression.kind === ts.SyntaxKind.ImportKeyword))) {
              return context.factory.createStringLiteral("/hooks.js");
            }
            return ts.visitEachChild(node, visit, context);
          };
          return source => ts.visitEachChild(source, visit, context);
        }] } : undefined,
        compilerOptions: {
          target: ts.ScriptTarget.ES2022,
          module: ts.ModuleKind.ESNext,
          rewriteRelativeImportExtensions: true,
          verbatimModuleSyntax: true,
          isolatedModules: true,
        },
      });
      const errors = result.diagnostics?.filter(d => d.category === ts.DiagnosticCategory.Error) ?? [];
      if (errors.length) throw new Error(ts.formatDiagnosticsWithColorAndContext(errors, {
        getCanonicalFileName: name => name,
        getCurrentDirectory: () => process.cwd(),
        getNewLine: () => "\n",
      }));
      page.text = result.outputText;
    }
  });
}
