import type { TideContact, TideSurface } from "../../backgrounds/tide.ts";

export const gravity = 980; // CSS pixels per second squared
export const splashTime = .59;

// One independent draw per visible, non-space grapheme, even during a burst.
export function typedDrop(water: TideSurface, x: number, y: number, seed: number, random = Math.random) {
  if (random() >= 1/8) return;
  const tide = water.fall(x, y, 9*Math.sin(seed*17));
  if (!tide) return;
  const fall = Math.sqrt(2*tide.height()/gravity);
  const duration = fall+splashTime;
  return { tide, duration, landing: fall/duration };
}

// Shared by falling letters and the smaller beads from the prompt. Spray
// follows the local surface normal and the two foam tips ride the ripple.
export function splash(
  water: TideContact, progress: number, seed: number, strength: number,
  paint: (x: number, y: number, alpha: number, size: number, bright: boolean) => void,
) {
  const { slope, radius } = water.impact(strength);
  for (const side of [-1, 1]) {
    const x = side*radius;
    paint(x, water.height(x), .8*(1-progress)*strength, 2, false);
  }
  const u = Math.min(1, progress*2.1);
  if (u === 1) return;
  const count = Math.max(2, Math.round(7*strength));
  for (let i = 0; i < count; i++) {
    const arc = strength*(11.5+5.5*Math.sin(17*i+seed))*4*u*(1-u);
    const scatter = (i/(count-1)-.5)*36 + 3*Math.sin(i*31+seed);
    const x = scatter*u*strength + slope*arc;
    paint(x, water.height(x)-arc, .86*(1-u), 1+i%2, true);
  }
}
