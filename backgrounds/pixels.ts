import type { Layer } from "./presets.ts";
import type { WeatherLayer } from "./types.ts";
import { reflectSky, TideSurface } from "./tide.ts";
import { afterglow, exposure, track, type Track } from "./scene.ts";

const fract = (x: number) => x - Math.floor(x);
const random = (i: number) => fract(Math.sin(i * 497.143 + 78.12) * 45127.387);
function smooth(x: number) {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
}

// Rasterize once at output resolution so the sprite atlas doesn't soften edges.
function square(color: string, size: number) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = Math.ceil(size);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}

// Bake the halo into each row's sprite. The sharp center and the soft
// edge still travel together in a single draw on both rendering backends.
function tideDot(layer: Layer, z: number, dpr: number) {
  const size = layer.width * (1 + .6*z) * dpr;
  const blur = layer.haloBlur * dpr;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = Math.max(1, Math.round(size)) + 2*Math.ceil(1.5*blur);
  const ctx = canvas.getContext("2d")!;
  const alpha = Math.round(layer.halo*255).toString(16).padStart(2,"0");
  ctx.shadowColor = layer.glow + alpha;
  ctx.shadowBlur = blur;
  ctx.fillStyle = layer.color;
  const edge = (canvas.width-size)/2;
  ctx.fillRect(edge, edge, size, size);
  return canvas;
}

function tideGrid(layer: Layer, width: number, dpr: number) {
  const columns = Math.min(512, Math.ceil(width / dpr / 6.8));
  return Array.from({ length: layer.count }, (_, row) => {
    const d = row / layer.count;
    const z = d ** 1.48;
    const n = Math.max(1, Math.round(columns / (.82 + .8 * z)));
    const dot = tideDot(layer, z, dpr);
    const samples = Array.from({ length: n + 1 }, (_, i) => {
      const x = i * width / n;
      const u = (x - width * .47) / (dpr * (310 + z * 290));
      return {
        x: x - dot.width / 2, screenX: x / dpr, y: 0, alpha: 0, shine: 0,
        main: u * 6.54 + d * 11,
        cross: u * 5.4 - d * 8.2,
        ripple: d * 18 + u * 11,
        group: d * 4.6 + u * 2.65,
        light: .62 + .14 * random(i * 413 + row * 13),
      };
    });
    return { dot, samples, z, fade: smooth(d * 4.8) * (1 - .28 * z) };
  });
}

export function createTideLayer(initial: Layer): WeatherLayer {
  const tide = new TideSurface();
  let grid: ReturnType<typeof tideGrid> = [];
  let lastWidth = 0, lastDpr = 0;
  return {
    tide,
    draw(ctx, layer, time, metrics, scene) {
      const { width, height, dpr } = metrics;
      if (width !== lastWidth || dpr !== lastDpr) {
        grid = tideGrid(initial, width, dpr);
        lastWidth = width;
        lastDpr = dpr;
      }
      const t = time * layer.speed + layer.phase;
      tide.frame(grid, width/dpr, height/dpr, time);
      // Long sets of swells pass through a shorter cross sea. The wind
      // roughens the surface periodically without changing the dot grid.
      const level = layer.y/1000 + .0065*Math.sin(t*.093) + .0025*Math.sin(t*.197);
      const wind = .5+.5*Math.sin(t*.158+.62*Math.sin(t*.281));
      const travel = t*.38-.46*Math.cos(t*.13+1.3);
      tide.phase = 2*travel;
      for (const { dot, samples, z, fade } of grid) {
        const baseline = height * (level + z * .42);
        const amplitude = (15 + z * 28) * Math.min(dpr, height / 500) * layer.amplitude * (scene?.writer?.swell ?? 1);
        for (const p of samples) {
          const phase = p.main - travel;
          const set = .82+.24*wind+.22*Math.cos(p.group-.154*t);
          const wave = Math.sin(phase);
          const swell = set*(.65*wave + .32*Math.cos(p.cross+.32*t))
            + (.075+.15*wind)*Math.sin(p.ripple-.71*t) + .067*(1-2*wave*wave);
          const ripple = tide.displacement(p.screenX, z);
          p.y = (baseline + amplitude * swell) / dpr - ripple;
          const crest = Math.max(0, -swell);
          const light = p.light + .16*Math.cos(phase+.6) + .32*crest*crest;
          p.alpha = layer.opacity*fade*light + Math.abs(ripple)*.06;
          p.shine = 0;
        }
        if (scene) reflectSky(samples,z,level*1000,scene,layer.opacity*fade*2.5);
        for (const p of samples) {
          ctx.globalAlpha = Math.min(1, p.alpha+p.shine);
          // Stretch a glint across the facet, keeping its center on the
          // same sample and its cost at one sprite per surface dot.
          const spread = dot.width*Math.min(1.9,2.7*p.shine);
          ctx.drawImage(dot, p.x-spread/2, p.y*dpr-dot.height/2, dot.width+spread, dot.height);
        }
      }
      if (!scene?.writer) this.drip?.(ctx, time, metrics);
      ctx.globalAlpha = 1;
    },
  };
}

// Green edges (+) surround the hotter core (#). Bake the stepped glow into
// each sprite so a spark still costs one draw, even on high-refresh displays.
const cinders = [
  [" +", "+#", "+ "],
  ["  +", " ++", "+#+", " + "],
  ["   +", "  ++", " +#+", "+##+", " ++ ", " +  "],
];

function spark(layer: Layer, shape: string[], unit: number, flip: boolean) {
  const canvas = document.createElement("canvas");
  const width = shape[0].length;
  canvas.width = (width + 4) * unit;
  canvas.height = (shape.length + 4) * unit;
  const ctx = canvas.getContext("2d")!;
  function paint(mark: string, color: string, padding: number, alpha: number) {
    ctx.fillStyle = color;
    ctx.globalAlpha = alpha;
    const size = (1 + padding * 2) * unit;
    shape.forEach((row, y) => {
      for (let i = 0; i < width; i++) {
        if (row[i] !== mark) continue;
        const x = flip ? width - 1 - i : i;
        ctx.fillRect((x + 2 - padding) * unit, (y + 2 - padding) * unit, size, size);
      }
    });
  }
  paint("+", layer.glow, 2, .025);
  paint("+", layer.glow, 1, .09);
  paint("+", layer.glow, 0, .9);
  paint("#", layer.color, 0, 1);
  return canvas;
}

function ember(i: number) {
  const key = 17 + i * 5;
  const depth = random(key + 2), drift = random(key + 3), lift = random(key + 4);
  return {
    x: random(key), age: random(key + 1), depth, drift, lift,
    speed: .014 + .025 * depth + .012 * drift,
    distance: .48 + .64 * lift,
  };
}

function offset(t: number, y: number, p: ReturnType<typeof ember>) {
  return 4 * Math.sin(t * 1.4 + p.lift * 24)
    + 13 * Math.sin(t * .26 + y * .019 + p.drift * 6)
    + 21 * Math.sin(t * .135 + p.lift * 4 + y * .008);
}

// Fresh cinders rise quickly, then slow as they cool.
const ascent = (age: number) => age * (1.4 - .4 * age);

export function createEmbersLayer(initial: Layer): WeatherLayer {
  // Density is per CSS area. A stable prefix keeps existing sparks on resize.
  const motes = Array.from({ length: initial.count * 4 }, (_, i) => ember(i));
  const tracks: Track[] = [];
  let unit = 0;
  let sparks: HTMLCanvasElement[][], smoke: HTMLCanvasElement[];
  return {
    tracks,
    draw(ctx, layer, time, { width, height, dpr }) {
      const pixel = Math.max(1, Math.round(layer.width * dpr));
      if (pixel !== unit) {
        unit = pixel;
        sparks = cinders.map(shape => [spark(initial, shape, unit, false), spark(initial, shape, unit, true)]);
        smoke = [1, 2, 3, 4].map(n => square(initial.glow, n * unit));
      }
      const w = width / dpr, h = height / dpr;
      const count = Math.min(motes.length, Math.ceil(layer.count * w * h / 500_000));
      tracks.length = count;
      const t = time * layer.speed + layer.phase;
      for (let i = 0; i < count; i++) {
        const p = motes[i];
        const age = fract(p.age + t * p.speed);
        const rise = h * p.distance;
        const y = h * 1.03 - ascent(age) * rise;
        const point = tracks[i] ??= track();
        if (y > h || y < -layer.trailLength) {
          point.sprite = undefined;
          point.lit = -Infinity;
          continue;
        }
        const x = p.x * w;
        const heat = smooth(age * 12) * smooth((1 - age) * 2.4);
        const flicker = .78 + .15 * Math.sin(t * (2.3 + p.depth * 3) + p.lift * 39)
          + .07 * Math.sin(t * (8 + p.drift * 4) + i);
        const sx = x + offset(t, y, p);
        const light = exposure(point, sx, y, time);
        const alpha = layer.opacity * heat * (.25 + .75 * p.depth);
        const size = p.depth < .42 ? 0 : p.depth < .8 ? 1 : 2;
        let leanLeft = p.drift < .5;

        // Sample earlier positions on this rise. The smoke curls and disperses
        // in discrete cells, with no frame history to carry over on a loop.
        const trailAge = Math.min(age, layer.trailLength * (.55 + .45 * p.depth) / rise);
        const trailSeconds = layer.speed ? trailAge/(p.speed*Math.abs(layer.speed)) : 0;
        for (let j = 1; j <= 6 && layer.trailOpacity > 0; j++) {
          const u = j / 7, lag = u * trailAge;
          const past = t - lag / p.speed;
          const sy = h * 1.03 - ascent(age - lag) * rise;
          const curl = u * 4 * Math.sin(past * 1.6 + p.drift * 21 + u * 4);
          const trailX = x + offset(past, sy, p);
          if (j === 2) leanLeft = sx < trailX;
          const puff = smoke[j <= 2 ? size : size + 1];
          // A letter rekindles the tip first. Only the smoke emitted
          // after contact carries that extra light up the same path.
          const glow = .5 * afterglow(time - point.lit - u*trailSeconds);
          ctx.globalAlpha = Math.min(1,alpha+glow) * layer.trailOpacity * (1 - u) ** 1.3;
          ctx.drawImage(puff, Math.round((trailX+curl) * dpr - puff.width / 2), Math.round(sy * dpr - puff.height / 2));
        }
        const head = sparks[size][leanLeft ? 1 : 0];
        point.sprite = head;
        point.dpr = dpr;
        ctx.globalAlpha = Math.min(1,alpha+.5*light) * flicker;
        ctx.drawImage(head, Math.round(sx * dpr - head.width / 2), Math.round(y * dpr - head.height / 2));
      }
      ctx.globalAlpha = 1;
    },
  };
}
