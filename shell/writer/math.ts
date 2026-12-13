import { render } from "katex";
import autoRender from "katex/contrib/auto-render";

// Native MathML keeps the preview independent of production KaTeX font assets.
export function typeset(body: HTMLElement) {
  const options = { output: "mathml", throwOnError: false, trust: false, maxSize: 20, maxExpand: 500 } as const;
  for (const code of body.querySelectorAll("pre > code.language-math")) {
    const block = document.createElement("div");
    render(code.textContent ?? "", block, { ...options, displayMode: true });
    code.parentElement?.replaceWith(block);
  }
  autoRender(body, { ...options, ignoredClasses: ["katex"] });
}
