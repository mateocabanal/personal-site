import { useEventListener } from "#hooks";

interface FontSpec {
  label: string;
  size: number;
  scale?: 1 | 2;
  regular?: string;
  bold?: string;
}
const fonts = {
  verite: {label: "Rendition Vérité 8×16 (default)", size: 16},
  "ibm-vga9": {label: "IBM VGA 9×16", size: 16, regular: "ibm-vga9.woff2"},
  "ati-vga": {label: "ATI 8×16", size: 16, regular: "ati-vga.woff2"},
} satisfies Record<string, FontSpec>;
export type FontName = keyof typeof fonts;
export const fontNames = Object.keys(fonts) as FontName[];
export const defaultFont: FontName = "verite";
const storageKey = "mateo.font.v3";
const root = document.documentElement;
const loaded = new Map<FontName, Promise<void>>();
let revision = 0;
let scale: 1 | 2 = 1;
function valid(value: unknown): value is FontName {
  return typeof value === "string" && Object.hasOwn(fonts, value);
}
function spec(name: FontName): FontSpec { return fonts[name]; }
function initialScale(name: FontName) { return spec(name).scale ?? 1; }
export function fontDescription(name: FontName) {
  const f = spec(name);
  return f.label + " — " + f.size + "px native" + (f.scale === 2 ? " (16px at 2×)" : "");
}
export function currentFont(): FontName {
  const value = root.dataset.font;
  return valid(value) ? value : defaultFont;
}
export function currentFontSize() { return spec(currentFont()).size * scale; }
function family(name: FontName) { return "mateo-preview-" + name; }
function loadFont(name: FontName): Promise<void> {
  if (name === defaultFont) return Promise.resolve();
  const existing = loaded.get(name);
  if (existing) return existing;
  const f = spec(name);
  const faces = [[f.regular, "400"], [f.bold, "700"]]
    .filter((entry): entry is [string, string] => !!entry[0])
    .map(([file, weight]) => new FontFace(family(name), 'url("/fonts/' + file + '")', {weight, style: "normal"}));
  const pending = Promise.all(faces.map(face => face.load())).then(result => {
    for (const face of result) document.fonts.add(face);
  }).catch(error => {
    loaded.delete(name);
    throw error;
  });
  loaded.set(name, pending);
  return pending;
}
function apply(name: FontName, multiplier: 1 | 2) {
  const size = spec(name).size * multiplier;
  root.dataset.font = name;
  root.style.setProperty("--content-font", name === defaultFont ? "var(--mono)" : '"' + family(name) + '", var(--mono)');
  root.style.setProperty("--content-size", size + "px");
  root.style.setProperty("--content-leading", Math.round(size * 1.65) + "px");
  scale = multiplier;
  window.dispatchEvent(new Event("mateo:font"));
}
function store(name: FontName, multiplier: 1 | 2) {
  try { localStorage.setItem(storageKey, JSON.stringify({name, scale: multiplier})); return true; }
  catch { return false; }
}
export async function selectFont(name: string, multiplier?: 1 | 2) {
  if (!valid(name)) throw new Error("unknown font: " + name + ". type font list.");
  const chosenScale = multiplier ?? initialScale(name);
  const token = ++revision;
  await loadFont(name);
  if (token !== revision) return {name, stored: false, size: spec(name).size * chosenScale};
  if (currentFont() !== name || scale !== chosenScale) apply(name, chosenScale);
  return {name, stored: store(name, chosenScale), size: spec(name).size * chosenScale};
}
async function restore() {
  let name = defaultFont, multiplier: 1 | 2 = 1;
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? "null");
    if (valid(saved?.name)) {
      name = saved.name;
      multiplier = saved.scale === 2 ? 2 : 1;
    }
  } catch { /* unavailable or malformed */ }
  const token = ++revision;
  // The static layout already has the default metrics on a fresh visit.
  if (currentFont() === name && scale === multiplier) return;
  try {
    await loadFont(name);
    if (token === revision) apply(name, multiplier);
  } catch {
    if (token === revision) apply(defaultFont, 1);
  }
}
void restore();
useEventListener(window, "storage", e => {
  if (e.key === storageKey || e.key === null) void restore();
});
