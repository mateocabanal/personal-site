import { animationFrames } from "../../backgrounds/frames.ts";
import { scenes } from "../../backgrounds/scene.ts";
import { DEFAULT_LINE_LIMIT } from "../input.ts";
import { emberPixels, painterFor, type Glyph } from "./glyphs.ts";
import { mountPet } from "./pet.ts";
import { contactFor, glyphSeed } from "./contact.ts";
import { tonesFor } from "./tones.ts";
import { typedDrop } from "./water.ts";

type Action = "delete" | "recall" | "type";
interface Flight extends Glyph {
  action: Action | "drop";
  x: number;
  y: number;
  column: number;
  scroll: number;
  start: number;
  duration: number;
}
interface Edit {
  value: string;
  scroll: number;
}

export function isCommand(input: HTMLInputElement) {
  return input.type === "text" && !input.hidden && !input.readOnly &&
    !input.form?.hasAttribute("data-shell-reading") && input.value.length <= DEFAULT_LINE_LIMIT;
}

// Use the post-edit caret to disambiguate repeated letters, word deletion,
// forward delete and selected ranges. Ignore replacements and cancelled edits.
export function deletion(old: string, current: string, at: number) {
  const end = at + old.length - current.length;
  if (end <= at || old.slice(0, at) + old.slice(end) !== current) return "";
  return old.slice(at, end);
}

const segmenter = typeof Intl.Segmenter === "function" ? new Intl.Segmenter() : undefined;
const segments = (s: string) => segmenter?.segment(s) ?? Array.from(s, segment => ({ segment }));

export function commonPrefix(a: string, b: string) {
  let at = 0;
  const next = segments(b)[Symbol.iterator]();
  for (const { segment } of segments(a)) {
    if (segment !== next.next().value?.segment) break;
    at += segment.length;
  }
  return at;
}

export function mountEffects(form: HTMLFormElement, input: HTMLInputElement, cursor: HTMLElement, idle: boolean) {
  const host = document.querySelector<HTMLElement>(".crt-aura");
  if (!host) return;
  const quiet = matchMedia("(prefers-reduced-motion: reduce), (prefers-contrast: more), (forced-colors: active)");
  const allowed = () => !document.hidden && !quiet.matches && !!host.dataset.preset &&
    host.dataset.preset !== "still" && !form.hasAttribute("data-shell-reading") && !input.hidden && input.type === "text";
  const tones = () => tonesFor(host.dataset.preset!);
  const pet = mountPet(input, cursor, allowed, idle, tones);
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  canvas.className = "shell-effects";
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const g = ctx;
  const margin = 166;
  let before: Edit | undefined;
  let previous: Edit | undefined;
  let flights: Flight[] = [];
  let staged: number | undefined;
  let time = 0, room = 0, left = 0, top = 0, pageY = 0, pageX = 0;
  let sweep: Animation | undefined;
  const frames = animationFrames(() => flights.length > 0, elapsed => {
    time += elapsed;
    g.clearRect(0, 0, canvas.width, canvas.height);
    const paint = painterFor(host.dataset.preset!);
    const precipitation = scenes.get(host)?.weather[0]?.precipitation;
    for (const f of flights) {
      // A delayed history edit can outlive the shower it came from.
      if (f.contact?.precipitation && f.contact.precipitation !== precipitation) continue;
      const progress = (time-f.start)/f.duration;
      if (progress < 0 || progress >= 1) continue;
      g.save();
      g.translate(f.x-left, f.y-top);
      if (f.action === "type") {
        g.globalAlpha = .8*(1-progress)**2;
        g.shadowBlur = 7;
        g.shadowColor = tones().glow;
        g.fillStyle = tones().peak;
        g.fillText(f.char, 0, 0);
      } else {
        paint?.(g, f, f.action === "recall" ? 1-progress : progress, room);
      }
      g.restore();
    }
    flights = flights.filter(f => time < f.start + f.duration);
    if (!flights.length) canvas.remove();
  });

  function clearFlights(keepDrops = false) {
    before = undefined;
    previous = undefined;
    if (staged !== undefined) cancelAnimationFrame(staged);
    staged = undefined;
    flights = keepDrops ? flights.filter(f => f.action === "drop") : [];
    if (flights.length) return;
    canvas.remove();
    if (frames.active) frames.sync();
  }

  function clear() {
    clearFlights();
    sweep?.cancel();
  }

  function emit(action: Action, value: string, start: number, text: string, scroll: number) {
    const name = host!.dataset.preset!;
    if (!text.trim() || (action !== "type" && !painterFor(name))) return;
    const box = input.getBoundingClientRect();
    const center = box.top + box.height/2;
    if (!box.width || center < 0 || center > innerHeight) return;
    const bottom = innerHeight - center - 12;
    pageY = window.scrollY;
    pageX = window.scrollX;
    const scene = scenes.get(host!);
    const surface = name === "tide" ? scene?.weather[0]?.tide : undefined;
    const style = getComputedStyle(input);
    const font = style.fontSize + " " + style.fontFamily;
    g.font = font;
    g.fontKerning = "none";
    // Keep the source in viewport coordinates, just like the water. The
    // prompt may move on to another line before a detached letter lands.
    let x = box.left + g.measureText(value.slice(0, start)).width - scroll;
    const visible: { char: string; x: number; y: number; column: number }[] = [];
    let column = start;
    for (const { segment } of segments(text)) {
      const advance = g.measureText(segment).width;
      if (x >= box.right) break;
      if (x >= box.left - .5 && segment.trim()) visible.push({ char: segment, x: x + advance/2, y: center, column });
      column += segment.length;
      x += advance;
    }
    // Sample across long lines. Keep both the draw cost and brightness bounded.
    const n = Math.min(12, visible.length);
    const used = new Set<object | number>();
    const view = { x: 0, y: center, width: document.documentElement.clientWidth, height: innerHeight };
    for (let i = 0; i < n; i++) {
      const glyph = visible[Math.round(i*(visible.length-1)/Math.max(1, n-1))];
      const pixels = name === "embers" && action !== "type" ? emberPixels(glyph.char, g.font) : undefined;
      const seed = glyphSeed(glyph.char, glyph.column);
      view.x = glyph.x;
      if (action === "type" && i === n-1) scene?.weather.forEach(layer => layer.stir?.(view.x, center));
      const delay = (action === "delete" ? n-1-i : i)*.013;
      // Deleted letters fall into the waves. Recall them from a nearby
      // star when one is in reach, otherwise lift them out of the water.
      const contact = action !== "type" && scene && (!surface || action === "recall") ?
        contactFor(name, scene, view, seed, used, action === "recall", delay) : undefined;
      const duration = action === "type" ? .22 : action === "recall" ? .39 : surface ? 1.13 : contact?.duration ?? .78;
      const tide = action === "type" || contact ? undefined :
        surface?.contact(view.x, center, action === "recall", 15*Math.sin(seed*17));
      if (i === n-1) pet.watch(tide?.height() ?? contact?.position()[1] ?? 0, action === "recall");
      flights.push({ ...glyph, seed, pixels, tide, contact, action, duration, scroll, start: time + delay });
      if (surface && action === "type") {
        const drop = typedDrop(surface, view.x, center, seed);
        if (drop) {
          // Leave the native input and its normal key glow intact. Only
          // the translucent copy is free to move away from this cell.
          flights.push({ ...glyph, ...drop, seed, action: "drop", scroll, start: time+.05 });
          pet.watch(drop.tide.height(), false);
        }
      }
    }
    if (!n) return;
    if (flights.length > 32) flights.splice(0, flights.length-32);
    // Ordinary typing only needs a narrow strip, even on a retina display.
    // A falling letter may need to reach a wave well below the prompt.
    const typing = flights.every(f => f.action === "type");
    left = box.left-margin;
    const padding = Math.ceil(box.height/2 + 10);
    top = typing ? center-padding : Math.max(0, center-margin);
    for (const f of flights) if (f.action === "drop") top = Math.min(top, f.y-padding);
    room = Math.max(10, surface || scene?.terrain ? bottom : Math.min(bottom, 164));
    const width = Math.ceil(box.width + 2*margin), height = typing ? padding*2 : Math.ceil(center-top + room + 36);
    const scale = Math.min(3, window.devicePixelRatio || 1);
    const w = Math.round(width*scale), h = Math.round(height*scale);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      g.font = font;
      g.fontKerning = "none";
      g.textAlign = "center";
      g.textBaseline = "middle";
    }
    Object.assign(canvas.style, {
      left: left+"px", top: top+"px", width: width+"px", height: height+"px",
    });
    g.setTransform(w/width, 0, 0, h/height, 0, 0);
    canvas.style.opacity = String(Math.min(1, Math.sqrt(4/flights.length)));
    if (!canvas.isConnected) document.body.append(canvas);
    if (!frames.active) frames.sync();
  }

  input.addEventListener("beforeinput", event => {
    before = undefined;
    if (!allowed() || !isCommand(input) || event.isComposing || !event.inputType.startsWith("delete")) return;
    before = { value: input.value, scroll: input.scrollLeft };
  });
  input.addEventListener("input", event => {
    const prior = before;
    before = undefined;
    if (!(event instanceof InputEvent) || event.isComposing || !allowed() || !isCommand(input)) return clear();
    if (staged !== undefined) cancelAnimationFrame(staged);
    staged = undefined;
    const at = input.selectionStart ?? 0;
    // An adjacent keystroke shouldn't extinguish the previous cell. Drop
    // afterimages as soon as an edit or horizontal scroll moves that cell.
    const changed = event.inputType === "insertText" && event.data ? at-event.data.length : at;
    flights = flights.filter(f => f.action === "drop" || f.action === "delete" || (f.scroll === input.scrollLeft &&
      f.column < changed && input.value.startsWith(f.char, f.column)));
    if (!flights.length) canvas.remove();
    if (prior && event.inputType.startsWith("delete")) {
      emit("delete", prior.value, at, deletion(prior.value, input.value, at), prior.scroll);
    } else if (event.inputType === "insertText" && event.data && event.data.length <= 4) {
      emit("type", input.value, at-event.data.length, event.data, input.scrollLeft);
    }
  });
  input.addEventListener("mateo:before-recall", () => {
    previous = allowed() && isCommand(input) ? { value: input.value, scroll: input.scrollLeft } : undefined;
  });
  input.addEventListener("mateo:recall", () => {
    const old = previous;
    clear();
    if (!allowed() || !isCommand(input)) return;
    // Let the native field and the shell's caret finish scrolling first.
    staged = requestAnimationFrame(() => {
      staged = undefined;
      if (!allowed() || !isCommand(input)) return;
      const at = old && old.scroll === input.scrollLeft ? commonPrefix(old.value, input.value) : 0;
      if (old && at === input.value.length) emit("delete", old.value, at, old.value.slice(at), old.scroll);
      else emit("recall", input.value, at, input.value.slice(at), input.scrollLeft);
    });
  });
  input.addEventListener("mateo:clear", () => {
    clear();
    if (!allowed()) return;
    const cell = cursor.offsetWidth ? cursor : input;
    const box = cell.getBoundingClientRect();
    const x = box.left + cursor.offsetWidth/2;
    const origin = x - form.getBoundingClientRect().left;
    scenes.get(host!)?.weather.forEach(layer => layer.stir?.(x, box.top + box.height/2, true));
    form.style.setProperty("--sweep", tones().glow);
    sweep = form.animate([
      { backgroundSize: "100% 1px", backgroundPosition: "0px 50%" },
      { backgroundSize: "24px 2px", backgroundPosition: (origin-12)+"px 50%", offset: .72 },
      { backgroundSize: "0px 1px", backgroundPosition: origin+"px 50%" },
    ], { duration: 290, easing: "cubic-bezier(.2,.55,.4,1)" });
  });
  // Let a detached letter finish its splash when Enter echoes the line.
  form.addEventListener("submit", () => { clearFlights(true); sweep?.cancel(); });
  form.addEventListener("compositionstart", clear);
  // A scroll event queued before the edit can arrive after we measured
  // the new prompt. Only discard flights if the origin actually moved.
  window.addEventListener("scroll", () => {
    if (flights.length && (pageY !== window.scrollY || pageX !== window.scrollX)) clearFlights(true);
  }, { passive: true });
  window.addEventListener("resize", clear);
  window.addEventListener("mateo:font", () => {
    clear();
    // Switch metrics immediately so the caret stays on the pixel grid.
    // Let only the freshly typeset scrollback brighten into place.
    if (allowed()) form.parentElement?.querySelector(".shell-output")?.animate(
      [{ opacity: .76 }, { opacity: 1 }], { duration: 160, easing: "ease-out" },
    );
  });
  function reset() { clear(); pet.reset(); }
  document.addEventListener("visibilitychange", reset);
  quiet.addEventListener("change", reset);
  const observer = new MutationObserver(reset);
  observer.observe(host, { attributes: true, attributeFilter: ["data-preset"] });
  observer.observe(form, { attributes: true, attributeFilter: ["data-shell-reading"] });
}
