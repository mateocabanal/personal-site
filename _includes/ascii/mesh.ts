import { perspective } from "../../backgrounds/perspective.ts";
import type { RadianceSurface } from "../../backgrounds/surface.ts";
import type { Mesh } from "./index.ts";

type Vertex = { x: number; y: number; range: number };

// Clip in camera space before dividing by depth. A convex polygon can
// gain a vertex when its leading edge passes behind the eye.
function clip(face: Vertex[], near: number) {
  const result: Vertex[] = [];
  let a = face.at(-1)!;
  for (const b of face) {
    if (a.range < near !== b.range < near) {
      const t = (near - a.range) / (b.range - a.range);
      result.push({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y), range: near });
    }
    if (b.range >= near) result.push(b);
    a = b;
  }
  return result;
}

// Two-sided flat shading with a fixed upper-left key in camera space.
function lighting(a: Vertex, b: Vertex, c: Vertex) {
  const u = b.x - a.x,
    v = b.y - a.y,
    w = b.range - a.range;
  const i = c.x - a.x,
    j = c.y - a.y,
    k = c.range - a.range;
  const x = v * k - w * j,
    y = w * i - u * k,
    z = u * j - v * i;
  const sign = x * a.x + y * a.y + z * a.range > 0 ? 1 : -1;
  const diffuse = (sign * (0.42 * x + 0.78 * y + 0.46 * z)) / (Math.hypot(x, y, z) || 1);
  return 0.13 + 0.77 * Math.max(0, diffuse);
}

type Pixel = { x: number; y: number; inverse: number };

function triangle(
  image: ImageData,
  depth: Float64Array,
  a: Pixel,
  b: Pixel,
  c: Pixel,
  rgb: number,
  light: number,
) {
  const { width, height, data } = image;
  const left = Math.max(0, Math.ceil(Math.min(a.x, b.x, c.x)));
  const top = Math.max(0, Math.ceil(Math.min(a.y, b.y, c.y)));
  const right = Math.min(width - 1, Math.max(a.x, b.x, c.x));
  const bottom = Math.min(height - 1, Math.max(a.y, b.y, c.y));
  const u = b.x - a.x,
    v = b.y - a.y,
    i = c.x - a.x,
    j = c.y - a.y;
  const area = u * j - v * i;
  if (Math.abs(area) < 1e-8) return;
  for (let y = top; y <= bottom; y++) {
    for (let x = left; x <= right; x++) {
      const s = ((x - a.x) * j - (y - a.y) * i) / area;
      const t = ((y - a.y) * u - (x - a.x) * v) / area;
      if (s < -1e-8 || t < -1e-8 || s + t > 1.00000001) continue;
      const p = y * width + x;
      // Reciprocal depth is affine in screen space.
      const inverse = a.inverse + s * (b.inverse - a.inverse) + t * (c.inverse - a.inverse);
      if (inverse <= depth[p]) continue;
      depth[p] = inverse;
      data[p * 4] = rgb >> 16;
      data[p * 4 + 1] = (rgb >> 8) & 255;
      data[p * 4 + 2] = rgb & 255;
      data[p * 4 + 3] = light * 255;
    }
  }
}

export function meshRenderer(target: RadianceSurface, size: { width: number; height: number }, dpr: number) {
  let depth = new Float64Array(0);
  return ({ vertices, faces, color = "#92e9ac", ...camera }: Mesh) => {
    if (!/^#[a-f0-9]{6}$/i.test(color)) throw Error("Mesh color must use #rrggbb.");
    const rgb = parseInt(color.slice(1), 16);
    const project = perspective(size, camera);
    const { near, centerX, centerY, focal } = project.lens;
    const points = vertices.map(([x, y, z]) => project.camera(x, y, z));
    target.samples((image, sx, sy) => {
      const n = image.width * image.height;
      if (depth.length !== n) depth = new Float64Array(n);
      else depth.fill(0);
      function pixel(p: Vertex) {
        const inverse = 1 / p.range;
        return {
          x: (centerX + focal * inverse * p.x) * sx * dpr - 0.5,
          y: (centerY + focal * inverse * p.y) * sy * dpr - 0.5,
          inverse,
        };
      }
      for (const indices of faces) {
        if (indices.length < 3) continue;
        const face = indices.map((index) => points[index]);
        if (face.some((p) => !p)) throw Error("Mesh face references a missing vertex.");
        const light = lighting(face[0], face[1], face[2]);
        const polygon = clip(face, near).map(pixel);
        for (let i = 2; i < polygon.length; i++) {
          triangle(image, depth, polygon[0], polygon[i - 1], polygon[i], rgb, light);
        }
      }
    });
  };
}
