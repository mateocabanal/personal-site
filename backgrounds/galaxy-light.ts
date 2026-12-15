import type { SceneSurface } from "./types.ts";
import { armAngle } from "./galaxy-space.ts";

type Point = { x: number; y: number; z: number };

// A thin absorbing sheet cuts through the bulge and the back of the arms.
// Sample the spiral where the sight line crosses it, not at the star.
// A foreground star stays visible even when it overlaps a dark lane.
export function transmission(eye: Point, x: number, y: number, z: number) {
  if (eye.z * z >= 0) return 1;
  const t = z / (z - eye.z);
  const u = x + (eye.x - x) * t,
    v = y + (eye.y - y) * t;
  const radius = Math.sqrt(u * u + v * v);
  if (radius >= 1.04) return 1;
  const phase = Math.atan2(v, u) - armAngle(0, radius) + 0.22 + 0.042 * Math.sin(36 * radius);
  const lane = Math.sin(2 * phase);
  const opacity = 0.18 + 1.55 / (1 + 30 * lane * lane);
  const edge = Math.min(1, (1.04 - radius) * 5, radius * 18, Math.abs(z) * 150, Math.abs(eye.z) * 120);
  const slant = Math.min(2.5, Math.sqrt(1 + ((eye.x - x) ** 2 + (eye.y - y) ** 2) / (z - eye.z) ** 2));
  return Math.exp(-opacity * edge * slant);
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

  add(range: number, x: number, y: number, diameter: number, light: number, color: string) {
    if (light < 0.014) return;
    const i = this.size++;
    if (i === this.next.length) {
      const count = Math.max(2048, i * 2);
      const next = new Int32Array(count),
        data = new Float64Array(count * 4);
      next.set(this.next);
      data.set(this.data);
      this.next = next;
      this.data = data;
    }
    const bin = Math.floor(((this.heads.length - 1) * range) / (range + this.focus));
    this.next[i] = this.heads[bin];
    this.heads[bin] = i;
    this.data[4 * i] = x;
    this.data[4 * i + 1] = y;
    this.data[4 * i + 2] = diameter;
    this.data[4 * i + 3] = light;
    this.colors[i] = color;
  }

  paint(surface: SceneSurface, dpr: number) {
    if (surface.samples) {
      surface.samples((image, sx, sy) => this.emit(dpr, stellarSamples(image, sx, sy)));
    } else {
      this.emit(dpr, (x, y, width, light, color) => surface.mark({ x, y, width, height: width, light, color }));
    }
  }

  private emit(
    dpr: number,
    point: (x: number, y: number, width: number, light: number, color: string) => void,
  ) {
    for (let bin = this.heads.length - 1; bin >= 0; bin--) {
      for (let i = this.heads[bin]; i !== -1; i = this.next[i]) {
        const x = this.data[4 * i],
          y = this.data[4 * i + 1];
        const diameter = this.data[4 * i + 2],
          light = this.data[4 * i + 3],
          color = this.colors[i];
        const width = Math.min(5 * dpr, diameter);
        // Resolve close stars as a glint around a small bright core.
        if (diameter > 5 * dpr) {
          const extent = Math.min(3, (diameter / dpr - 5) * 0.24);
          for (let j = 1; j <= Math.ceil(extent); j++) {
            const offset = j * width;
            const energy = (light * 0.53 * Math.min(1, extent - j + 1)) / j;
            point(x + offset, y, width, energy, color);
            point(x - offset, y, width, energy, color);
            point(x, y + offset, width, energy, color);
            point(x, y - offset, width, energy, color);
          }
        }
        point(x, y, width, light, color);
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
