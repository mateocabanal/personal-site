import type { TideSurface } from "../../backgrounds/tide.ts";
import type { WeatherLayer } from "../../backgrounds/types.ts";
import { gravity, splash, splashTime } from "./water.ts";

const prefix = "visitor@web";

// Use the actual glyph box. Both the terminal font and the prompt path
// can change while the page is open, and the two needn't have fixed widths.
function source(form: HTMLFormElement, water: TideSurface, column: number, width: number) {
  function measure(label: Element | null) {
    const text = label?.firstChild;
    if (!text?.nodeValue?.startsWith(prefix)) return;
    const range = document.createRange();
    range.setStart(text, column);
    range.setEnd(text, column+1);
    const rect = range.getBoundingClientRect();
    const x = rect.left + rect.width*(prefix[column] === "r" ? .3 : .5);
    const y = rect.top + rect.height*.78;
    if (!rect.width || rect.top < 0 || x < 4 || x > width-4) return;
    const contact = water.fall(x, y);
    if (contact) return { x, y, contact, range, rect };
  }
  const active = measure(form.querySelector(".shell-prompt"));
  if (active) return active;
  // A prompt at the bottom may have no water beneath it. Work backward
  // through visible command labels, never through interactive responses.
  const lines = form.parentElement?.querySelectorAll(".shell-echo:not([data-shell-response]) > .shell-prompt");
  if (!lines) return;
  for (let i = lines.length-1; i >= 0; i--) {
    const point = measure(lines[i]);
    if (point) return point;
  }
}

function ink(color: string) {
  const tile = document.createElement("canvas");
  tile.width = tile.height = 6;
  const brush = tile.getContext("2d")!;
  brush.fillStyle = color;
  brush.fillRect(0, 0, 6, 6);
  return tile;
}

// Lives on the tide's own frame clock. No timers, independent animation
// loops or layout reads between drops. A detached bead falls under gravity.
export function createPromptDrip(form: HTMLFormElement, water: TideSurface, random = Math.random): NonNullable<WeatherLayer["drip"]> {
  const mint = ink("#80dfa8"), glint = ink("#d8ffef");
  const forced = matchMedia("(forced-colors: active)");
  let next = 1.1 + random()*1.3;
  let drop: ReturnType<typeof source>;
  let start = 0, gather = 0, size = 0, hit = 0, seed = 0;
  let lastWidth = 0, lastHeight = 0, lastDpr = 0;
  return (ctx, time, { width, height, dpr }) => {
    if (!drop && time < next) return;
    if (forced.matches || !form.isConnected || form.hasAttribute("data-shell-reading") ||
      (drop && (width !== lastWidth || height !== lastHeight || dpr !== lastDpr))) {
      drop = undefined;
      next = time+1.5;
      return;
    }
    if (!drop) {
      const column = random() < .23 ? prefix.indexOf("@") : Math.floor(random()*prefix.length);
      drop = source(form, water, column, width/dpr);
      if (!drop) { next = time+2; return; }
      lastWidth = width; lastHeight = height; lastDpr = dpr;
      start = time;
      gather = .95 + .65*random();
      size = 3.9 + random()*1.4;
      seed = random()*100;
      hit = 0;
    }

    const { x, y, contact, range, rect } = drop;
    const age = time-start;
    const level = contact.height();
    const flight = Math.max(0, age-gather);
    const distance = 12 + 22*flight + .5*gravity*flight*flight;
    if (!hit && distance >= level) hit = time;

    function mark(cx: number, cy: number, w: number, h: number, alpha: number, bright = false) {
      ctx.globalAlpha = alpha;
      ctx.drawImage(bright ? glint : mint, (cx-w/2)*dpr, (cy-h/2)*dpr, w*dpr, h*dpr);
    }
    if (hit) {
      const u = (time-hit)/splashTime;
      if (u >= 1) {
        drop = undefined;
        next = time + 4.6 + random()*5.5;
        return;
      }
      splash(contact, u, seed, size*.15, (dx,dy,alpha,w,bright) => mark(x+dx,y+dy,w,w,alpha,bright));
      return;
    }

    const u = Math.min(1, age/gather);
    if (u < 1) {
      // Cancel an attached bead on reflow instead of leaving it suspended.
      const now = range.getBoundingClientRect();
      if (!now.width || Math.abs(now.top-rect.top) > 1 || Math.abs(now.left-rect.left) > 1) {
        drop = undefined;
        next = time+1;
        return;
      }
    }
    const pinch = u**7;
    const diameter = 1+(size-1)*Math.sqrt(u);
    const stretch = Math.exp(-flight*17)*pinch;
    const w = diameter*(1-.19*stretch), h = diameter*(1+.34*stretch);
    const bottom = y + (flight ? distance : 1+5*u+6*pinch);
    const cy = bottom-h/2;
    // Surface tension draws a thin neck up to the letter before release.
    if (!flight) mark(x, (y+cy)/2, 1.8-.95*pinch, cy-y, .64*u);
    if (flight && flight < .16) mark(x, y+1, 1.5, 2, .6*(1-flight/.16));
    mark(x, cy, w+3, h+2, .065*u);
    mark(x, cy, w, h*.68, .79*u);
    mark(x, cy, w*.59, h, .8*u);
    mark(x-w*.18, cy-h*.15, w*.31, h*.34, .96*u, true);
    // A short reflection closes the gap to the moving crest.
    const gap = y+level-bottom;
    if (flight && gap < 72) mark(x, y+level+gap*.15, w*.9, 1.5, .38*(1-gap/72));
  };
}
