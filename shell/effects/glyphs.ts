import type { BUILTINS } from "../../backgrounds/presets.ts";
import { phosphorChars } from "../../backgrounds/scene.ts";
import { iceHop } from "../../backgrounds/fronts.ts";
import type { TideContact } from "../../backgrounds/tide.ts";
import type { Contact } from "./contact.ts";
import { splash } from "./water.ts";

type Theme = Exclude<keyof typeof BUILTINS, "still">;
type Context = CanvasRenderingContext2D;
type Pixel = { x: number; y: number };
export interface Glyph {
  char: string;
  seed: number;
  pixels?: Pixel[];
  tide?: TideContact;
  landing?: number;
  contact?: Contact;
}
const { sin, cos, round, min, max, PI } = Math;
const green = "#86ef96", hot = "#d6ffb0", water = "#80dfa8", ice = "#d7eeff";
const clamp = (n: number) => min(1, max(0, n));
const random = (i: number) => {
  const r = sin(i * 497.143 + 78.12) * 45127.387;
  return r - Math.floor(r);
};

// Only sample the painted pixels of a disappearing or returning ember.
// The scratch surface is shared, with no cache of typed characters.
let raster: Context | undefined;
export function emberPixels(char: string, font: string): Pixel[] {
  if (!raster) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 48;
    raster = canvas.getContext("2d", { willReadFrequently: true })!;
  }
  raster.font = font;
  raster.textBaseline = "middle";
  raster.textAlign = "center";
  raster.fillText(char, 24, 24);
  const image = raster.getImageData(0, 0, 48, 48);
  raster.clearRect(0, 0, 48, 48);
  const pixels: Pixel[] = [];
  for (let i = 0; i < image.data.length; i += 4) {
    if (image.data[i + 3] > 90) pixels.push({ x: i/4 % 48 - 24, y: Math.floor(i/192) - 24 });
  }
  if (pixels.length <= 24) return pixels;
  return Array.from({ length: 24 }, (_, i) => pixels[Math.floor(i * pixels.length / 24)]);
}

function dot(g: Context, x: number, y: number, a: number, color: string, size = 1) {
  g.globalAlpha = clamp(a);
  g.fillStyle = color;
  g.fillRect(round(x), round(y), size, size);
}
function line(g: Context, x: number, y: number, endX: number, endY: number, a: number, color: string) {
  g.globalAlpha = clamp(a);
  g.strokeStyle = color;
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(endX, endY);
  g.stroke();
}
function text(g: Context, char: string, x: number, y: number, a: number, color = hot) {
  g.globalAlpha = clamp(a);
  g.fillStyle = color;
  g.fillText(char, round(x), round(y));
}

// u is distance through the effect, from a legible glyph (0) to dispersed (1).
// Playing the same paths backwards draws history into the live prompt.
type Painter = (g: Context, glyph: Glyph, u: number, room: number) => void;

const flurry: Painter = (g, { char, seed, contact }, u, room) => {
  const p = contact?.particle;
  const [dx, dy] = contact?.position() ?? [sin(seed)*20, min(room,75)];
  const t = min(1,u/.8), drift = sin(PI*t);
  const x = dx*t+drift*(sin(seed+u*4)*6+(p?.slope ?? 0)*12), y = dy*t-5*drift;
  text(g, char, x, y, 1-u*2.7, ice);
  // Fold the letter into the target's own crystal, then let the
  // background carry the glint after the prompt canvas disappears.
  if (u >= .8) contact?.impact?.();
  if (p?.sprite) {
    const side = p.sprite.width/p.dpr;
    g.globalAlpha = sin(PI*u)*.92;
    g.imageSmoothingEnabled = false;
    g.drawImage(p.sprite, round(x-side/2), round(y-side/2), side, side);
  }
  dot(g, x, y, (1-u)*.8, ice, 2);
};

function starlight(g: Context, char: string, contact: Contact, u: number) {
  contact.impact?.();
  const [dx, dy] = contact.position();
  const t = 1-(1-min(1, u/.78))**2;
  const x = dx*t, y = dy*t;
  text(g, char, x, y, 1-u*3);
  for (let i = 0; i < 7; i++) {
    const v = max(0, t-i*.036);
    dot(g, dx*v, dy*v, (1-i/7)*(1-u), green, i ? 1 : 2);
  }
  const flash = sin(PI*clamp((u-.36)/.64))**3;
  line(g, x-4*flash, y, x+4*flash, y, flash*.86, hot);
  line(g, x, y-5*flash, x, y+5*flash, flash*.86, hot);
}

const painters: Record<Theme, Painter> = {
  galaxy(g, { char, seed, contact }, u) {
    const roll = contact?.disk?.roll ?? -.56, pitch = contact?.disk?.pitch ?? 1.13;
    const [dx, dy] = contact?.position() ?? [66*cos(seed), 49*sin(seed)];
    const accent = contact?.accent ? "#f7b8ed" : "#85ffa3";
    if (u > .78) contact?.impact?.();
    // A corkscrew in the disk's own plane. It flattens as the galaxy
    // turns edge-on, and meets the chosen star at the end.
    for (let i = 0; i < 11; i++) {
      const t = clamp((u-i*.019)/.86), a = seed+t*PI*2;
      const r = sin(PI*t)*32;
      const vx = cos(a)*r, vy = sin(a)*r*cos(pitch);
      const x = dx*t + vx*cos(roll)-vy*sin(roll);
      const y = dy*t + vx*sin(roll)+vy*cos(roll);
      if (!i) text(g, char, x, y, 1-u*2, accent);
      dot(g, x, y, (1-u*u)*(1-i/12), i%3 ? accent : "#d191ef", i%3 ? 1 : 2);
    }
  },
  matrix(g, { char, seed, contact }, u, room) {
    const p = contact?.particle, pitch = max(5,p?.pitch ?? 13);
    const [dx, dy] = contact?.position() ?? [0, min(room, 132)];
    const y = dy*min(1, u/.85), x = dx*(1-(1-min(1,u/.38))**2);
    text(g, char, x, y, 1-u**3);
    if (u >= .68) contact?.impact?.();
    if (p) g.font = min(19,p.size)+"px monospace";
    for (let j = 1; j <= 5 && j*pitch < y; j++) {
      const k = Math.floor(y/pitch)-j;
      const n = Math.floor(random(seed+k)*phosphorChars.length);
      text(g, j === 1 && p?.char ? p.char : phosphorChars[n], x, k*pitch, (.77-j*.125)*(1-u), p?.color ?? green);
    }
  },
  rain(g, glyph, u, room) {
    const { char, seed, contact } = glyph;
    const kind = contact?.precipitation;
    if (kind === "snow") return flurry(g, glyph, u, room);
    const [dx,dy] = contact?.position() ?? [0,min(room, 101)];
    const p = contact?.particle, wind = p?.slope ?? 0;
    const f = min(1,u/.68), y = dy*f*f;
    const x = wind*y + (dx-wind*dy)*f;
    const color = p?.color ?? ice;
    text(g, char, x, y, 1-u*4, ice);
    if (p?.sprite) {
      const w = p.sprite.width/p.dpr, h = p.sprite.height/p.dpr;
      g.globalAlpha = min(1, u*5)*(1-f**6);
      g.imageSmoothingEnabled = false;
      g.drawImage(p.sprite, x-w/2, y-h/2, w, h);
    } else dot(g, x, y, 1-f**6, ice);
    if (u < .68) return;
    contact?.impact?.();
    const v = (u-.68)/.32;
    if (kind === "hail" || kind === "sleet") {
      const hail = kind === "hail";
      const hop = iceHop(hail, v, .5, wind, sin(seed));
      dot(g, x+hop.x, y+hop.y, hop.alpha, ice, hail ? 3 : 2);
      return;
    }
    for (let j = -2; j <= 2; j++) {
      dot(g, x+(j*7+wind*9)*v, y-(6+random(j+seed)*9)*4*v*(1-v), .87*(1-v), color, j%2 ? 1 : 2);
    }
  },
  terrain(g, { char, seed, contact }, u, room) {
    const [dx,dy] = contact?.position() ?? [25*sin(seed),min(room,56)];
    const f = min(1,u/.58), lift = sin(PI*f)*17;
    const x = dx*f, y = dy*f*f-lift;
    text(g, char, x, y, 1-.65*f-2*max(0,u-.58));
    const fold = 13*sin(PI*f);
    for (const side of [-1,1]) line(g, x+side*fold, y+fold*.6, x, y, .62*sin(PI*f), green);
    if (u < .58) return;
    const v = (u-.58)/.42;
    // Trace the adjacent edges while the underlying mesh keeps advancing.
    const edges = contact?.edges?.() ?? [[dx-40,dy+14],[dx+40,dy+14]];
    for (const [ex,ey] of edges) {
      const end = min(1, v*2.2, 90/max(1,Math.hypot(ex-x,ey-y)));
      const start = max(0,v*1.75-.75)*end;
      line(g, x+(ex-x)*start, y+(ey-y)*start, x+(ex-x)*end, y+(ey-y)*end, .88*(1-v*v), green);
    }
    dot(g, x, y, 1-v, hot, 2);
  },
  tide(g, { char, seed, tide, landing, contact }, u) {
    if (contact) return starlight(g, char, contact, u);
    if (!tide) return;
    // Typed copies accelerate over their actual drop distance. Keep the
    // established timing for backspace and its reverse on history recall.
    const copy = landing !== undefined, impact = landing ?? .48;
    const fall = min(1, u/impact), x = tide.drift*fall;
    const sample = x-tide.drift;
    const surface = tide.height(sample);
    if (u < impact) {
      const arc = surface < 20 ? 4*fall*(1-fall)*26 : 0;
      const y = surface*fall*fall - arc;
      text(g, char, x, y, copy ? .77*min(1,fall*5) : .9, copy ? water : hot);
      // Reflect the final few cells of travel in the local tangent plane.
      // Passing ripples tilt the reflection along with the water beneath it.
      const gap = surface-y;
      if (gap > 0 && gap < 64) {
        const slope = (tide.height(sample+5)-tide.height(sample-5))/10;
        g.save();
        g.transform(1, slope, 0, -.42, x, surface+3+gap*.16);
        text(g, char, 0, 0, (1-gap/64)*fall*(copy ? .28 : .37), water);
        g.restore();
      }
      return;
    }
    splash(tide, (u-impact)/(1-impact), seed, copy ? .73 : 1, (dx,y,alpha,size,bright) =>
      dot(g, x+dx, y, alpha, bright ? hot : water, size));
  },
  embers(g, { char, pixels, seed, contact }, u) {
    const [dx,dy] = contact?.position() ?? [sin(seed)*20,-65];
    const t = min(1,u/.86), curl = sin(PI*t);
    const x = dx*t+8*curl*sin(t*6+seed), y = dy*t*(1.4-.4*t);
    text(g, char, 0, 0, 1-u*6);
    pixels?.forEach((p, i) => {
      const k = i+seed;
      const px = x + p.x*(1-t) + ((random(k)-.5)*20+4*sin(7*u+k))*curl;
      const py = y + p.y*(1-t) + 22*random(k*31)*curl;
      const a = (1-t*t)*(.83+.16*sin(19*u+k));
      if (!(i%5)) dot(g, px, py+6, a*curl*.21, "#4cde5b", 3);
      dot(g, px, py, a, i%3 ? "#65ee67" : hot, i%4 ? 1 : 2);
    });
    // Let the last few pixels take on the actual cinder's shape and flip.
    const p = contact?.particle;
    if (p?.sprite) {
      const w = p.sprite.width/p.dpr, h = p.sprite.height/p.dpr;
      g.globalAlpha = sin(PI*u*u)*.92;
      g.imageSmoothingEnabled = false;
      g.drawImage(p.sprite, round(x-w/2), round(y-h/2), w, h);
    }
    if (u > .77) contact?.impact?.();
  },
};

export function painterFor(name: string): Painter | undefined {
  return Object.hasOwn(painters, name) ? painters[name as Theme] : undefined;
}
