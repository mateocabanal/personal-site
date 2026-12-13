import type { Layer } from "./presets.ts";
import { exposure, track, type Track } from "./scene.ts";
import type { SpriteSurface, WeatherLayer } from "./types.ts";
import { ease, frontAt, intensityAt } from "./fronts.ts";

const { sin, cos, min, max, round, floor, PI } = Math;
const fract = (n: number) => n-floor(n);
const random = (n: number) => fract(sin(n*127.1+17.7)*43758.5453);
const clamp = (n: number) => max(0, min(1, n));

// Bitmap punctuation at a distance. Close up, the asterisks branch out.
// The same whole-pixel stamps are used at every angle and on both backends.
const powder = [
  ["#"],
  [" #", "+#"],
  [" # ", "#+#", " # "],
  ["#   #", " # # ", "  +  ", " # # ", "#   #"],
  ["   #   ", "+  #  +", " # # # ", "  #+#  ", " # # # ", "+  #  +", "   #   "],
];
const steps = 12;

function dendrite(radius: number, frame: number) {
  const edge = 2*radius+1;
  const rows = Array.from({length: edge}, () => Array<string>(edge).fill(" "));
  // One sixth of a turn loops seamlessly because all six arms are identical.
  for (let arm = 0; arm < 3; arm++) {
    const a = (arm+frame/steps)*PI/3;
    const c = cos(a), s = sin(a);
    function pair(d: number, offset: number, ink: string) {
      const x = round(c*d-s*offset), y = round(s*d+c*offset);
      rows[radius+y][radius+x] = rows[radius-y][radius-x] = ink;
    }
    for (let i = 0; i <= radius; i++) pair(i, 0, "#");
    const fork = radius === 6 ? 1 : 2;
    for (let i = 1; i <= fork; i++) {
      pair(radius-fork+i-1, i, "+");
      pair(radius-fork+i-1, -i, "+");
    }
  }
  return rows.map(row => row.join(""));
}

function crystal(layer: Layer, rows: string[], unit: number) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = (rows.length+4)*unit;
  const ctx = canvas.getContext("2d")!;
  for (const pad of [2, 1, 0]) {
    const side = (1+2*pad)*unit;
    rows.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        if (row[x] === " ") continue;
        ctx.fillStyle = pad || row[x] === "+" ? layer.glow : layer.color;
        ctx.globalAlpha = pad === 2 ? layer.bloom*.018 : pad ? layer.halo*.073 : 1;
        ctx.fillRect((x+2-pad)*unit, (y+2-pad)*unit, side, side);
      }
    });
  }
  return canvas;
}

function sprites(layer: Layer, unit: number) {
  const atlas = powder.map(rows => [crystal(layer, rows, unit)]);
  for (const radius of [6, 8]) {
    atlas.push(Array.from({length: steps}, (_,i) => crystal(layer, dendrite(radius, i), unit)));
  }
  return atlas;
}

function seed(i: number) {
  const k = 11*i;
  return {
    x: random(k), age: random(k+1), z: random(k+2)**1.6,
    mass: .74+.51*random(k+3), spin: PI*2*random(k+4),
    rate: .72+.89*random(k+5), light: .62+.38*random(k+6), threshold: random(k+7),
    driftX: 0, driftY: 0, fromX: 0, fromY: 0, pushX: 0, pushY: 0, stirred: -Infinity,
    rest: undefined as { trip: number; at: number; x: number; y: number } | undefined,
  };
}

// A near crystal touching the banner settles into a few grains. Keep it
// spent until the next fall, even if the banner disappears underneath.
function settle(ctx: SpriteSurface, dot: HTMLCanvasElement, f: ReturnType<typeof seed>, p: Track,
  ledge: WeatherLayer["ledge"], trip: number, x: number, y: number, time: number, dpr: number, alpha: number) {
  if (f.rest?.trip !== trip) f.rest = undefined;
  if (!f.rest && ledge && p.sprite && time-p.time < .25 && Math.abs(p.x-x) < 40) {
    const stop = ledge.y-p.size/2;
    if (p.y < stop && y >= stop && x > ledge.left+4 && x < ledge.right-4) {
      const u = (stop-p.y)/(y-p.y);
      f.rest = { trip, at:p.time+(time-p.time)*u, x:p.x+(x-p.x)*u, y:ledge.y };
    }
  }
  const rest = f.rest;
  if (!rest) return false;
  if (!ledge || rest.y !== ledge.y || rest.x < ledge.left || rest.x > ledge.right) rest.at = -Infinity;
  const age = time-rest.at;
  if (age < 6) {
    const radius = Math.min(3, Math.ceil(p.size/4));
    const unit = dot.width/5;
    ctx.globalAlpha = alpha*(1-ease((age-2)/4));
    const left = round(rest.x*dpr-2.5*unit), top = round(rest.y*dpr-2.5*unit);
    for (let j = -radius; j <= radius; j++) ctx.drawImage(dot, left+j*unit, top);
    if (radius > 1) ctx.drawImage(dot, left, top-unit);
  }
  p.sprite = undefined;
  p.lit = -Infinity;
  return true;
}

export function createSnowLayer(initial: Layer): WeatherLayer {
  // Keep a stable prefix when resizing. Bound the work on very wide displays.
  const flakes = Array.from({length: initial.count*6}, (_,i) => seed(i+floor(initial.phase*1000)));
  const tracks: Track[] = [];
  let atlas: HTMLCanvasElement[][] = [], unit = 0;
  let clock = 0;
  let sweep: { x: number; y: number; start: number } | undefined;
  return {
    tracks,
    stir(x, y, clear = false) {
      if (!tracks.length) return;
      if (clear) {
        sweep = { x, y, start: clock };
        return;
      }
      // A keystroke parts the snow, mostly sideways. Renew the breeze
      // from the current displacement so a burst never stacks impulses.
      for (let i = 0; i < tracks.length; i++) {
        const p = tracks[i], f = flakes[i];
        if (!p.sprite) continue;
        const dx = (p.x-x)/112, dy = (p.y-y)/84;
        const reach = 1-dx*dx-dy*dy;
        if (reach <= 0) continue;
        const push = reach*reach*(.72+.46*f.rate);
        f.fromX = f.driftX;
        f.fromY = f.driftY;
        f.pushX = push*(22*dx+4*p.slope+2*sin(f.spin));
        f.pushY = -push*(2.2+f.mass);
        f.stirred = clock;
      }
    },
    draw(ctx, layer, time, metrics, scene) {
      const front = layer.rainStyle === "flurry" ? frontAt(time) : undefined;
      this.precipitation = front?.kind ?? "snow";
      if (front && front.kind !== "snow") {
        if (tracks.length) {
          tracks.length = 0;
          sweep = undefined;
          for (const f of flakes) { f.stirred = -Infinity; f.rest = undefined; }
        }
        return;
      }
      const envelope = front ? min(1, (time-front.start)/3.5, (front.end-time)/3.5) : 1;
      const {width, height, dpr} = metrics;
      const w = width/dpr, h = height/dpr;
      const pixel = max(1, min(4, round(dpr)));
      if (unit !== pixel) {
        atlas = sprites(layer, pixel);
        unit = pixel;
      }
      if (time < clock) {
        sweep = undefined;
        for (const f of flakes) { f.stirred = -Infinity; f.rest = undefined; }
      }
      clock = time;
      if (sweep && time-sweep.start >= 1) sweep = undefined;
      const t = time*layer.speed, windTime = front ? time : t;
      const phase = windTime*layer.gustRate;
      const cross = windTime*layer.gustSecondaryRate+1.15;
      const diagonal = Math.hypot(w,h), scale = min(4, layer.flakeSize);
      const count = min(flakes.length, Math.ceil(layer.count*w*h/360_000));
      tracks.length = count;
      const sx = w/1600, sy = h/1000, angle = layer.rotation*PI/180;
      const c = cos(angle), s = sin(angle);
      const spanX = 2*layer.rx*sx+48, spanY = 2*layer.ry*sy+48;
      for (let i = 0; i < count; i++) {
        const f = flakes[i], p = tracks[i] ??= track();
        const depth = clamp(layer.depth+(2*f.z-1)*layer.depthSpread);
        const speed = (14+66*depth**1.5)*f.mass;
        // Evaluate the entire fall from the scene clock. A gust travels
        // across the field in bands, with smaller eddies around each flake.
        const fall = f.age+t*speed/spanY;
        const lane = fract(f.x + floor(fall)*.618);
        const v = fract(fall), band = 1.8*lane + v*1.4;
        // Spread the leading and trailing edges across individual flakes
        // so a flurry picks up and settles without fading the whole frame.
        const coverage = front ? envelope*(.6+.4*intensityAt(time-v*3,lane,depth)) : 1;
        const visibility = ease((coverage-.7*f.threshold)/.3);
        if (!visibility) {
          p.sprite = undefined;
          p.lit = f.stirred = -Infinity;
          continue;
        }
        const sway = t*f.rate+f.spin+layer.phase;
        const drift = -120*layer.gustStrength*cos(phase-band)
          - 55*layer.gustSecondary*cos(cross-band*.7)
          + layer.turbulence*(15*sin(sway)+5*sin(sway*1.73));
        const across = lane + (t*speed*layer.wind+drift*(.35+depth))/spanX;
        const x = (fract(across)-.5)*spanX;
        const y = (v-.5)*spanY + 5*depth*layer.turbulence*cos(1.6*sway);
        let px = layer.x*sx + x*c - y*s*sx/sy;
        let py = layer.y*sy + y*c + x*s*sy/sx;
        const u = min(1, (time-f.stirred)/.9);
        if (u < 1) {
          const decay = (1-u)**2;
          f.driftX = decay*(f.fromX + 2*u*f.pushX);
          f.driftY = decay*(f.fromY + 2*u*f.pushY);
          px += f.driftX;
          py += f.driftY;
        } else {
          f.driftX = f.driftY = 0;
        }
        if (sweep) {
          const dx = px-sweep.x, dy = py-sweep.y, age = time-sweep.start;
          const distance = Math.hypot(dx,dy);
          const wave = (distance-age*diagonal)/170;
          const force = max(0,1-wave*wave)**2 * (1-age)**2 * min(1,age*12);
          px += force*(dx*.075+dy*.04);
          py -= force*(10+depth*9);
        }
        if (px < -20 || px > w+20 || py < -20 || py > h+20) {
          p.sprite = undefined;
          p.lit = -Infinity;
          f.stirred = -Infinity;
          continue;
        }
        const ledge = scene?.writer ? scene.writer.ledges[0] : this.ledge;
        if (front && depth>.52 && settle(ctx,atlas[0][0],f,p,ledge,floor(fall),
          px,py,time,dpr,layer.opacity*visibility*f.light)) continue;
        const hit = exposure(p, px, py, time);
        const size = depth*f.mass;
        const shape = size < .28 ? 0 : size < .47 ? 1 : size < .64 ? 2 : size < .76 ? 3
          : size < .89 ? 4 : size < 1.03 ? 5 : 6;
        const frames = atlas[shape];
        const spin = f.spin + t*(f.rate-1.13)*.21 + .095*sin(sway);
        const sprite = frames[floor(fract(spin)*frames.length)];
        const side = round(sprite.width*scale);
        p.sprite = sprite;
        p.size = (sprite.width-4*unit)*scale/dpr;
        p.dpr = dpr*sprite.width/side;
        p.color = layer.color;
        p.speed = speed*layer.speed;
        p.slope = layer.wind + layer.gustStrength*sin(phase-band) + layer.gustSecondary*sin(cross-band*.7);
        const shimmer = (.5+.5*sin(t*layer.twinkleRate*f.rate*2+f.spin))**5;
        const twinkle = layer.twinkle*shimmer;
        // Let the larger crystals recede behind the terminal's 86 columns.
        const gutter = clamp((Math.abs(px-w/2)-290)/140);
        const light = (.37+.51*depth+twinkle*.32)*f.light*(1-.49*depth*(1-gutter));
        ctx.globalAlpha = visibility*clamp(layer.opacity*(light+hit));
        ctx.drawImage(sprite, px*dpr-side/2, py*dpr-side/2, side, side);
        if (hit > .05) {
          ctx.globalAlpha = visibility*clamp(layer.opacity*hit);
          for (let j = 0; j < 6; j++) {
            const a = j*PI/3+f.spin, r = 4+(1-hit)*9;
            ctx.drawImage(atlas[0][0], round((px+r*cos(a))*dpr-2.5*unit), round((py+r*sin(a))*dpr-2.5*unit));
          }
        }
      }
      ctx.globalAlpha = 1;
    },
  };
}
