import ts from "typescript";

// Transform before JSX lowering in the site loader, client bundle and Writer.
// Keep the original function body and lexical imports, including type syntax.
export function clientSource(source: string, path: string) {
  if (!path.endsWith(".tsx") || !(source.includes("use client") || source.includes("#ascii"))) return source;
  const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, false, ts.ScriptKind.TSX);
  const edits: { start: number; end: number; text: string }[] = [];
  const ascii = new Set<string>();
  for (const node of file.statements) {
    if (!ts.isImportDeclaration(node) || !ts.isStringLiteral(node.moduleSpecifier) ||
        node.moduleSpecifier.text !== "#ascii" || node.importClause?.isTypeOnly) continue;
    const names = node.importClause?.namedBindings;
    if (!names || !ts.isNamedImports(names)) continue;
    for (const spec of names.elements) {
      if (!spec.isTypeOnly && (spec.propertyName ?? spec.name).text === "ASCII") ascii.add(spec.name.text);
    }
  }
  function draws(node: ts.Node): boolean {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      if (ts.isIdentifier(node.tagName) && ascii.has(node.tagName.text)) return true;
    }
    return !!ts.forEachChild(node, draws);
  }
  function client(body: ts.ConciseBody | undefined) {
    if (body && ascii.size && draws(body)) return true;
    const first = body && ts.isBlock(body) && body.statements[0];
    return first && ts.isExpressionStatement(first) && ts.isStringLiteral(first.expression) &&
      first.expression.text === "use client";
  }
  const wrap = (name: string, expression: string) =>
    '__siteUI(' + JSON.stringify(path + ":" + name) + ', ' + expression + ')';
  for (const node of file.statements) {
    if (ts.isExportAssignment(node) && (ts.isArrowFunction(node.expression) || ts.isFunctionExpression(node.expression)) &&
        client(node.expression.body)) {
      edits.push({ start: node.expression.getStart(file), end: node.expression.end,
        text: wrap("default", node.expression.getText(file)) });
      continue;
    }
    if (!ts.canHaveModifiers(node)) continue;
    const mods = ts.getModifiers(node);
    if (!mods?.some(m => m.kind === ts.SyntaxKind.ExportKeyword)) continue;
    if (ts.isFunctionDeclaration(node) && client(node.body)) {
      const isDefault = mods.some(m => m.kind === ts.SyntaxKind.DefaultKeyword);
      const name = isDefault ? "default" : node.name!.text;
      const prefix = isDefault ? "export default " : "export const " + name + " = ";
      edits.push({ start: node.getStart(file), end: node.end, text: prefix +
        wrap(name, source.slice(mods.at(-1)!.end, node.end).trimStart()) + ";" });
    } else if (ts.isVariableStatement(node)) {
      for (const decl of node.declarationList.declarations) {
        const fn = decl.initializer;
        if (!fn || !ts.isIdentifier(decl.name) || !(ts.isFunctionExpression(fn) || ts.isArrowFunction(fn)) || !client(fn.body)) continue;
        edits.push({ start: fn.getStart(file), end: fn.end, text: wrap(decl.name.text, fn.getText(file)) });
      }
    }
  }
  if (!edits.length) return source;
  for (const { start, end, text } of edits.reverse()) source = source.slice(0, start) + text + source.slice(end);
  return 'import { uiComponent as __siteUI } from "#ui";\n' + source;
}
