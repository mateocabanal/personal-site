import { jsx } from "@lumeland/ssx/jsx-runtime";
import { useMount, useUnmount } from "#hooks";
import { scope, type Binding } from "./bindings.ts";

type Props = Record<string, unknown>;
type Demo = (props: Props) => JSX.Component;

// Resolve only the synchronous subtree owned by this demo. Leave escaping,
// attributes, and HTML generation to SSX. Never rebuild the DOM on a click.
function resolve(node: unknown, bindings: Binding[]): unknown {
  if (Array.isArray(node)) return node.map(child => resolve(child, bindings));
  if (!node || typeof node !== "object") return node;
  if ("then" in node) throw new Error("Client components must render synchronously.");
  if (!("type" in node && "props" in node)) return node;
  const { type, props } = node as JSX.Component;
  if (typeof type === "function") {
    const child = type({ ...props, [scope]: bindings });
    return resolve(child, bindings);
  }
  return jsx(type, { ...props, children: resolve(props.children, bindings) });
}

function render(component: Demo, props: Props) {
  const bindings: Binding[] = [];
  const tree = resolve(component(props), bindings);
  const root = tree && typeof tree === "object" && "type" in tree
    ? tree as JSX.Component : jsx("div", { children: tree });
  return { root, bindings };
}

function serialize(props: Props) {
  return encodeURIComponent(JSON.stringify(props, (_, value) => {
    if (["function", "undefined", "symbol", "bigint"].includes(typeof value) ||
        (typeof value === "number" && !Number.isFinite(value)) ||
        (value && typeof value === "object" && !Array.isArray(value) &&
          Object.getPrototypeOf(value) !== Object.prototype)) {
      throw new Error("Client component props must be JSON data. Define handlers inside the component.");
    }
    return value;
  }));
}

// The compiler supplies a source-qualified key for each exported function.
export function uiComponent(key: string, component: Demo) {
  if (typeof document !== "undefined") {
    useMount('[data-ui-root="' + key + '"]', root => {
      const encoded = root.getAttribute("data-ui-props");
      const { bindings } = render(component, encoded ? JSON.parse(decodeURIComponent(encoded)) : {});
      const elements = [root, ...root.querySelectorAll<HTMLElement>("[data-ui-bind]")]
        .filter(el => el.hasAttribute("data-ui-bind") && el.closest("[data-ui-root]") === root);
      if (elements.length !== bindings.length ||
          elements.some((el, i) => el.getAttribute("data-ui-bind") !== bindings[i].key)) {
        throw new Error(key + " rendered different controls in the browser.");
      }
      elements.forEach((el, i) => bindings[i].connect(el));
      elements.forEach((el, i) => {
        if (bindings[i].disabled || !el.hasAttribute("data-ui-enable")) return;
        el.removeAttribute("disabled");
        useUnmount(() => el.setAttribute("disabled", ""));
      });
    });
    return component;
  }
  return (props: Props) => {
    if (scope in props) throw new Error("Use a single client boundary for each nested demo.");
    const { root } = render(component, props);
    root.props["data-ui-root"] = key;
    if (Object.keys(props).length) root.props["data-ui-props"] = serialize(props);
    return root;
  };
}
