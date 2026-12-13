import type { Expression, Identifier, ImportDeclaration } from "estree";
import type { Root } from "mdast";

// The same remark transform runs for Lume, Writer's static preview and the
// browser module. Keep closures in their original module, including imports.
const id = (name: string): Identifier => ({ type: "Identifier", name });

export function inlineHooks() {
  return (root: Root) => {
    const statements = root.children.flatMap(node =>
      node.type === "mdxjsEsm" ? node.data?.estree?.body ?? [] : []);
    let source: ImportDeclaration | undefined;
    let ui: ImportDeclaration | undefined;
    const mounts = new Set<string>();
    for (const node of statements) {
      if (node.type === "ImportDeclaration" && node.source.value === "#ui") ui = node;
      if (node.type !== "ImportDeclaration" || node.source.value !== "#hooks") continue;
      for (const spec of node.specifiers) {
        if (spec.type === "ImportSpecifier" && spec.imported.type === "Identifier" && spec.imported.name === "useMount") {
          source = node;
          mounts.add(spec.local.name);
        }
      }
    }
    if (!source && !ui) return;

    const helper = "__mdxHookComponent";
    let used = false, client = false;
    function wrap(name: string, fn: Expression): Expression | undefined {
      if (!/^[A-Z]/.test(name) || (fn.type !== "FunctionExpression" && fn.type !== "ArrowFunctionExpression")) return;
      if (fn.body.type !== "BlockStatement") return;
      const first = fn.body.body[0];
      if (ui && first?.type === "ExpressionStatement" && first.expression.type === "Literal" &&
          first.expression.value === "use client") {
        client = true;
        return { type: "CallExpression", callee: id("__siteUI"), optional: false,
          arguments: [{ type: "Literal", value: "mdx:" + name }, fn] };
      }
      if (!fn.body.body.some(statement => {
        const call = statement.type === "ExpressionStatement" && statement.expression;
        return call && call.type === "CallExpression" && call.callee.type === "Identifier" && mounts.has(call.callee.name);
      })) return;
      used = true;
      return { type: "CallExpression", callee: id(helper), optional: false,
        arguments: [{ type: "Literal", value: name }, fn] };
    }
    for (const node of statements) {
      if (node.type !== "ExportNamedDeclaration") continue;
      const decl = node.declaration;
      if (decl?.type === "FunctionDeclaration" && decl.id) {
        const init = wrap(decl.id.name, { ...decl, type: "FunctionExpression" });
        if (init) node.declaration = { type: "VariableDeclaration", kind: "const",
          declarations: [{ type: "VariableDeclarator", id: decl.id, init }] };
      } else if (decl?.type === "VariableDeclaration") {
        for (const variable of decl.declarations) {
          if (variable.id.type !== "Identifier" || !variable.init) continue;
          variable.init = wrap(variable.id.name, variable.init) ?? variable.init;
        }
      }
    }
    if (client) ui!.specifiers.push({ type: "ImportSpecifier", imported: id("uiComponent"), local: id("__siteUI") });
    if (used) source!.specifiers.push({ type: "ImportSpecifier", imported: id("mdxComponent"), local: id(helper) });
  };
}
