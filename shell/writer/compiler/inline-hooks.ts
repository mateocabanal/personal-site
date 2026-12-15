import type { Expression, Identifier, ImportDeclaration } from "estree";
import { EXIT, visit } from "estree-util-visit";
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
    const ascii = new Set<string>();
    for (const node of statements) {
      if (node.type !== "ImportDeclaration") continue;
      const module = node.source.value;
      if (module === "#ui") ui = node;
      for (const spec of node.specifiers) {
        if (spec.type !== "ImportSpecifier" || spec.imported.type !== "Identifier") continue;
        if (module === "#ascii" && spec.imported.name === "ASCII") ascii.add(spec.local.name);
        if (module === "#hooks" && spec.imported.name === "useMount") {
          source = node;
          mounts.add(spec.local.name);
        }
      }
    }
    if (!source && !ui && !ascii.size) return;

    const helper = "__mdxHookComponent";
    let used = false, client = false;
    function wrap(name: string, fn: Expression): Expression | undefined {
      if (!/^[A-Z]/.test(name) || (fn.type !== "FunctionExpression" && fn.type !== "ArrowFunctionExpression")) return;
      const body = fn.body.type === "BlockStatement" ? fn.body.body : [];
      const first = body[0];
      let draws = false;
      if (ascii.size) visit(fn.body, node => {
        if (node.type === "JSXOpeningElement" && node.name.type === "JSXIdentifier" && ascii.has(node.name.name)) {
          draws = true;
          return EXIT;
        }
      });
      if (draws || (ui && first?.type === "ExpressionStatement" && first.expression.type === "Literal" &&
          first.expression.value === "use client")) {
        client = true;
        return { type: "CallExpression", callee: id("__siteUI"), optional: false,
          arguments: [{ type: "Literal", value: "mdx:" + name }, fn] };
      }
      if (!body.some(statement => {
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
    if (client) {
      // An ASCII-only module still needs the same per-instance UI boundary.
      if (!ui || ui.specifiers.some(spec => spec.type === "ImportNamespaceSpecifier")) {
        ui = { type: "ImportDeclaration", source: { type: "Literal", value: "#ui" }, specifiers: [], attributes: [] };
        const esm = root.children.find(node => node.type === "mdxjsEsm")!;
        esm.data!.estree!.body.unshift(ui);
      }
      ui.specifiers.push({ type: "ImportSpecifier", imported: id("uiComponent"), local: id("__siteUI") });
    }
    if (used) source!.specifiers.push({ type: "ImportSpecifier", imported: id("mdxComponent"), local: id(helper) });
  };
}
