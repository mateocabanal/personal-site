import type { SceneSurface } from "./types.ts";
import { armAngle } from "./galaxy-space.ts";

type Point = { x: number; y: number; z: number };
const stride = 5; // x, y, diameter, light, glow

// Stagger both phase and period. Use scene time so pausing, seeking and
// reversing the orbit keep each glow attached to the same star.
export function starGlow(seed: number, time: number) {
  const period = 15 + (seed >>> 24) / 16;
  const phase = time / period + ((seed >>> 12) & 4095) / 4096;
  const age = (phase - Math.floor(phase)) * period;
  if (age >= 2.6) return 0;
  const t = age < 0.9 ? age / 0.9 : (2.6 - age) / 1.7;
  return t * t * (3 - 2 * t);
}

// Look through the dusty layer toward each star. Stars embedded in the
// layer see a fraction of its thickness, foreground stars none at all.
export function transmission(eye: Point, x: number, y: number, z: number) {
  const height = 0.018;
  const side = eye.z < 0 ? -1 : 1;
  const start = Math.min(height, side * eye.z);
  const end = Math.max(-height, side * z);
  if (start <= end) return 1;
  const t = (z - (side * (start + end)) / 2) / (z - eye.z);
  const u = x + (eye.x - x) * t,
    v = y + (eye.y - y) * t;
  const radius = Math.sqrt(u * u + v * v);
  if (radius >= 1.04) return 1;
  const phase = Math.atan2(v, u) - armAngle(0, radius) + 0.13 + 0.042 * Math.sin(36 * radius);
  const lane = Math.sin(2 * phase);
  // The denser inner lanes silhouette the stars on the back of the bulge
  // most strongly when the sight line runs almost parallel to the disk.
  const inner = (radius - 0.24 + 0.04 * lane) / 0.065;
  const opacity = 0.09 + 0.85 / (1 + inner * inner) + 2.3 / (1 + 45 * lane * lane);
  const edge = Math.min(1, (1.04 - radius) * 5, radius * 16, Math.abs(eye.z) * 120);
  const slant = Math.min(5, Math.sqrt(1 + ((eye.x - x) ** 2 + (eye.y - y) ** 2) / (z - eye.z) ** 2));
  return Math.exp((-opacity * edge * slant * (start - end)) / (2 * height));
}

// Back-to-front rendering without sorting or allocating per-star objects.
// All populations share the same depth bins, including the close flyby.
export class StarLight {
  private heads = new Int32Array(512);
  private next = new Int32Array(0);
  private data = new Float64Array(0);
  private colors: string[] = [];
  private size = 0;
  private focus = 1;

  begin(distance: number) {
    this.size = 0;
    this.heads.fill(-1);
    this.focus = Math.max(0.02, distance);
  }

  add(range: number, x: number, y: number, diameter: number, light: number, color: string, glow = 0) {
    if (light < 0.014) return;
    const i = this.size++;
    if (i === this.next.length) {
      const count = Math.max(2048, i * 2);
      const next = new Int32Array(count),
        data = new Float64Array(count * stride);
      next.set(this.next);
      data.set(this.data);
      this.next = next;
      this.data = data;
    }
    const bin = Math.floor(((this.heads.length - 1) * range) / (range + this.focus));
    this.next[i] = this.heads[bin];
    this.heads[bin] = i;
    const at = stride * i;
    this.data[at] = x;
    this.data[at + 1] = y;
    this.data[at + 2] = diameter;
    this.data[at + 3] = light;
    this.data[at + 4] = glow;
    this.colors[i] = color;
  }

  paint(surface: SceneSurface, dpr: number) {
    if (surface.samples) {
      surface.samples((image, sx, sy) => this.emit(surface, dpr, stellarSamples(image, sx, sy)));
    } else {
      this.emit(surface, dpr, (x, y, width, light, color) =>
        surface.mark({ x, y, width, height: width, light, color }),
      );
    }
  }

  private emit(
    surface: SceneSurface,
    dpr: number,
    point: (x: number, y: number, width: number, light: number, color: string) => void,
  ) {
    for (let bin = this.heads.length - 1; bin >= 0; bin--) {
      for (let i = this.heads[bin]; i !== -1; i = this.next[i]) {
        const at = stride * i;
        const x = this.data[at],
          y = this.data[at + 1];
        const diameter = this.data[at + 2],
          light = this.data[at + 3],
          glow = this.data[at + 4],
          color = this.colors[i];
        const width = Math.min(5 * dpr, diameter);
        // The inner haze stays in the glyphs. Let the light spill softly
        // beyond them without turning the outer halo into a disc of ink.
        if (glow > 0.01) {
          surface.bloom?.(x, y, (26 + 48 * glow) * dpr, color, light * glow * 0.13);
          surface.bloom?.(x, y, (10 + 16 * glow) * dpr, color, light * glow * 0.34);
          point(x, y, 10 * dpr, light * 0.6 * glow, color);
        }
        // Resolve close stars as a glint around a small bright core.
        if (diameter > 5 * dpr) {
          const extent = Math.min(3, (diameter / dpr - 5) * 0.24) + glow * 2;
          for (let j = 1; j <= Math.ceil(extent); j++) {
            const offset = j * width;
            const energy = (light * (0.53 + 0.42 * glow) * Math.min(1, extent - j + 1)) / j;
            point(x + offset, y, width, energy, color);
            point(x - offset, y, width, energy, color);
            point(x, y + offset, width, energy, color);
            point(x, y - offset, width, energy, color);
          }
        }
        point(x, y, width, light, color);
        if (glow > 0.01) point(x, y, 7 * dpr, light * glow * glow, "#fffceb");
      }
    }
  }
}

// A compact radial kernel gives sub-pixel stars continuous coverage when
// crossing cell boundaries. Blend straight RGBA over any earlier layers.
function stellarSamples(image: ImageData, sx: number, sy: number) {
  const { data, width, height } = image;
  const colors = new Map<string, number>();
  return (x: number, y: number, diameter: number, light: number, color: string) => {
    let rgb = colors.get(color);
    if (rgb === undefined) {
      rgb = parseInt(color.slice(1), 16);
      colors.set(color, rgb);
    }
    const px = x * sx - 0.5,
      py = y * sy - 0.5;
    const rx = 0.77 + 0.62 * diameter * sx,
      ry = 0.77 + 0.62 * diameter * sy;
    const left = Math.max(0, Math.ceil(px - rx)),
      right = Math.min(width - 1, px + rx);
    const top = Math.max(0, Math.ceil(py - ry)),
      bottom = Math.min(height - 1, py + ry);
    const intensity = light * Math.min(1, (diameter * sx + 0.22) * (diameter * sy + 0.22) * 0.76);
    for (let v = top; v <= bottom; v++) {
      const vy = 1 - ((v - py) / ry) ** 2;
      for (let u = left; u <= right; u++) {
        const weight = vy - ((u - px) / rx) ** 2;
        if (weight <= 0) continue;
        const i = (v * width + u) * 4;
        const coverage = intensity * weight * weight;
        if (coverage < 0.002) continue;
        const alpha = coverage + (data[i + 3] / 255) * (1 - coverage);
        const mix = coverage / alpha;
        data[i] += ((rgb >> 16) - data[i]) * mix;
        data[i + 1] += (((rgb >> 8) & 255) - data[i + 1]) * mix;
        data[i + 2] += ((rgb & 255) - data[i + 2]) * mix;
        data[i + 3] = alpha * 255;
      }
    }
  };
}
