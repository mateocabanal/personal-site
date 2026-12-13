// Shared by the static Prism stylesheet, the lazy Writer bundle and the
// shell's palette samples. No editor or parser dependencies belong here.
export const schemes = {
  aurora: {
    base: "#9be88d", keyword: "#d6a2ff", type: "#62e4d4", function: "#84c8ff",
    property: "#d1ed9b", string: "#ffdb82", number: "#ff996d", constant: "#ff8dbb",
    operator: "#eeb1e1", meta: "#b4acff", punctuation: "#90b3a4", comment: "#83a48b",
  },
  ember: {
    base: "#f0d6b7", keyword: "#ff8968", type: "#ffca7b", function: "#fff19a",
    property: "#f5afa2", string: "#bde494", number: "#ffa3c3", constant: "#daacff",
    operator: "#ffb87d", meta: "#88d9cc", punctuation: "#c6ac95", comment: "#ad9588",
  },
  tide: {
    base: "#b5e3ed", keyword: "#83acff", type: "#a9a5ff", function: "#5af3db",
    property: "#7fd5ff", string: "#b6f3b0", number: "#ffe29a", constant: "#faafff",
    operator: "#91c4f4", meta: "#ffaf9e", punctuation: "#92acbd", comment: "#7e9fae",
  },
  arcade: {
    base: "#e7d6ff", keyword: "#ff80cf", type: "#6de9ff", function: "#c3ff64",
    property: "#c8a3ff", string: "#ffec66", number: "#ff926d", constant: "#72ffbc",
    operator: "#ff9be9", meta: "#8bbcff", punctuation: "#aba1dc", comment: "#9a95b8",
  },
} as const;
export type Scheme = keyof typeof schemes;
export const names = Object.keys(schemes) as Scheme[];
export const defaultScheme = "aurora";
export const storageKey = "mateo.syntax.v1";

export function paletteCSS() {
  return names.map(name => {
    const selector = name === defaultScheme ? ":root" : `:root[data-syntax="${name}"]`;
    const vars = Object.entries(schemes[name]).map(([role, color]) => `--syntax-${role}:${color}`);
    return `${selector}{${vars.join(";")}}`;
  }).join("\n");
}

export function currentScheme(): Scheme {
  let name = document.documentElement.dataset.syntax;
  if (!name) {
    try { name = localStorage.getItem(storageKey) ?? undefined; } catch { /* Local storage is optional. */ }
  }
  return name && Object.hasOwn(schemes, name) ? name as Scheme : defaultScheme;
}

export function chooseScheme(choice: string) {
  const name = choice === "reset" ? defaultScheme : choice;
  if (!Object.hasOwn(schemes, name)) throw new Error("Choose " + names.join(", ") + ".");
  document.documentElement.dataset.syntax = name;
  try { localStorage.setItem(storageKey, name); }
  catch { return name + " (current page only)"; }
  return name;
}

// Use the same small Rust expression in both pickers. Only fixed tokens
// from this module supply the sample text and its colors.
export function sample(name: Scheme) {
  const code = document.createElement("span");
  code.className = "syntax-sample";
  const parts: [keyof typeof schemes[Scheme], string][] = [
    ["keyword", "let "], ["base", "hit"], ["punctuation", ": "], ["type", "bool"],
    ["operator", " = "], ["function", "probe"], ["punctuation", "("], ["string", '"L1"'],
    ["punctuation", ", "], ["number", "64"], ["punctuation", ");"],
  ];
  for (const [role, text] of parts) {
    const span = document.createElement("span");
    span.style.color = schemes[name][role];
    span.textContent = text;
    code.append(span);
  }
  return code;
}
