import {
  asciiGrid,
  CellClassifier,
  createGlyphAtlas,
  DEFAULT_ASCII,
  SAMPLES,
  type AsciiPresenter,
  type AsciiStyle,
  type GlyphAtlas,
  type Grid,
} from "./ascii.ts";
import { canvasNode, createAsciiCanvas } from "./ascii-canvas.ts";
import { acquireAsciiGPU, createAsciiGPU } from "./ascii-gpu.ts";
import type { Metrics, SceneMark } from "./types.ts";
import type { RadianceSurface } from "./surface.ts";
export type Mark = SceneMark;
export type { PathStyle, RadianceSurface } from "./surface.ts";

export function createRadianceRenderer(host: HTMLElement, options: Partial<AsciiStyle> = {}) {
  const style = { ...DEFAULT_ASCII };
  for (const key of Object.keys(style) as (keyof AsciiStyle)[]) {
    const value = options[key];
    if (typeof value === "number" && Number.isFinite(value)) style[key] = value;
  }
  // Guard the allocation and shader parameters if a caller supplies a look.
  style.cellWidth = Math.max(4, Math.min(24, style.cellWidth));
  style.cellHeight = Math.max(6, Math.min(40, style.cellHeight));
  style.exposure = Math.max(0.1, Math.min(6, style.exposure));
  style.edgeStrength = Math.max(0, Math.min(1, style.edgeStrength));
  style.glow = Math.max(0, Math.min(1, style.glow));
  style.glowRadius = Math.max(0, Math.min(12, style.glowRadius));
  const source = document.createElement("canvas");
  const ctx = source.getContext("2d", { willReadFrequently: true })!;
  const classifier = new CellClassifier();
  let presenter = createAsciiCanvas(host),
    bloom: CanvasRenderingContext2D | undefined,
    grid: Grid | undefined,
    atlas: GlyphAtlas | undefined;
  let last: Uint8Array<ArrayBuffer> | undefined,
    disposed = false,
    gpu = false;
  let scaleX = 1,
    scaleY = 1;
  function fallback() {
    if (disposed || !gpu) return;
    presenter.dispose();
    gpu = false;
    presenter = createAsciiCanvas(host);
    if (bloom) host.prepend(bloom.canvas);
    if (grid && atlas) {
      presenter.resize(grid, atlas);
      if (last) presenter.present(last, style);
    }
  }
  // No simulation restart, no GPU readback. The software presenter remains
  // live until the device and render pipelines have been validated.
  void acquireAsciiGPU().then((state) => {
    if (!state || state.lost || disposed) return;
    const node = canvasNode();
    node.dataset.renderer = "webgpu";
    let next: AsciiPresenter | undefined;
    try {
      next = createAsciiGPU(node, state, fallback);
      if (grid && atlas) {
        next.resize(grid, atlas);
        if (last) next.present(last, style);
      }
      presenter.dispose();
      presenter = next;
      gpu = true;
      host.replaceChildren(node);
      if (bloom) host.prepend(bloom.canvas);
    } catch (error) {
      next?.dispose();
      console.warn("ASCII GPU presentation unavailable", error);
    }
  });
  function resize(metrics: Metrics) {
    if (grid && grid.width === metrics.width && grid.height === metrics.height && grid.dpr === metrics.dpr)
      return;
    const previous = grid;
    grid = asciiGrid(metrics.width, metrics.height, metrics.dpr, style);
    if (bloom) {
      bloom.canvas.remove();
      bloom = undefined;
    }
    source.width = grid.columns * SAMPLES;
    source.height = grid.rows * SAMPLES;
    scaleX = SAMPLES / grid.cellWidth;
    scaleY = SAMPLES / grid.cellHeight;
    ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
    surface.globalAlpha = 1;
    if (!atlas || previous?.cellWidth !== grid.cellWidth || previous.cellHeight !== grid.cellHeight)
      atlas = createGlyphAtlas(grid);
    last = undefined;
    try {
      presenter.resize(grid, atlas);
    } catch (error) {
      if (!gpu) throw error;
      fallback();
    }
  }
  const surface: RadianceSurface = {
    globalAlpha: 1,
    clearRect() {
      if (bloom && grid) bloom.clearRect(0, 0, grid.width, grid.height);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, source.width, source.height);
      ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
      surface.globalAlpha = 1;
    },
    bloom(x, y, radius, color, light) {
      if (!grid || !style.glow || radius <= 0 || light <= 0) return;
      // Large, soft halos need very little resolution. Allocate only for
      // scenes that use them and keep the glyph atlas and its blur sharp.
      if (!bloom) {
        const canvas = canvasNode();
        canvas.width = Math.ceil(grid.width / (4 * grid.dpr));
        canvas.height = Math.ceil(grid.height / (4 * grid.dpr));
        bloom = canvas.getContext("2d")!;
        bloom.scale(canvas.width / grid.width, canvas.height / grid.height);
        bloom.globalCompositeOperation = "lighter";
        host.prepend(canvas);
      }
      const gradient = bloom.createRadialGradient(x, y, 0, x, y, radius);
      gradient.addColorStop(0, color);
      gradient.addColorStop(1, "transparent");
      bloom.globalAlpha = Math.min(1, light * style.glow);
      bloom.fillStyle = gradient;
      bloom.fillRect(x - radius, y - radius, 2 * radius, 2 * radius);
    },
    samples(paint) {
      const image = ctx.getImageData(0, 0, source.width, source.height);
      paint(image, scaleX, scaleY);
      ctx.putImageData(image, 0, 0);
    },
    mark({ x, y, width, height, color, light, angle = 0 }) {
      if (
        !Number.isFinite(x + y + width + height + light + angle) ||
        light <= 0 ||
        width <= 0 ||
        height <= 0 ||
        !grid
      )
        return;
      // Antialiased sub-cell splats: make very fine distant emitters visible
      // without treating them as literal pre-rendered text.
      const w = Math.max(width, 0.65 / scaleX),
        h = Math.max(height, 0.65 / scaleY);
      // Let Canvas clip rotated marks; their long axis can cross either edge.
      if (!angle && (x + w / 2 < 0 || y + h / 2 < 0 || x - w / 2 > grid.width || y - h / 2 > grid.height))
        return;
      ctx.globalAlpha = Math.min(1, light);
      ctx.fillStyle = color;
      if (angle) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(angle);
        ctx.fillRect(-w / 2, -h / 2, w, h);
        ctx.restore();
      } else ctx.fillRect(x - w / 2, y - h / 2, w, h);
    },
    path(data, { color, light, width, fill }) {
      if (!data || !grid || light <= 0) return;
      const p = new Path2D();
      p.addPath(new Path2D(data), new DOMMatrix([grid.width / 1600, 0, 0, grid.height / 1000, 0, 0]));
      ctx.globalAlpha = Math.min(1, light);
      if (fill) {
        ctx.fillStyle = color;
        ctx.fill(p);
      } else {
        ctx.strokeStyle = color;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.lineWidth = Math.max(width * grid.dpr, 0.65 / Math.max(scaleX, scaleY));
        ctx.stroke(p);
      }
    },
    drawImage(
      sprite: HTMLCanvasElement,
      x: number,
      y: number,
      w = sprite.width,
      h = sprite.height,
      dx?: number,
      dy?: number,
      dw?: number,
      dh?: number,
    ) {
      if (surface.globalAlpha <= 0 || w <= 0 || h <= 0) return;
      ctx.globalAlpha = Math.min(1, surface.globalAlpha);
      if (dx !== undefined) ctx.drawImage(sprite, x, y, w, h, dx, dy!, dw!, dh!);
      else ctx.drawImage(sprite, x, y, w, h);
    },
  };
  function present() {
    if (!grid || !atlas || disposed) return;
    const image = ctx.getImageData(0, 0, source.width, source.height);
    last = classifier.classify(image.data, grid, atlas.order, style);
    try {
      presenter.present(last, style);
    } catch (error) {
      if (!gpu) throw error;
      fallback();
    }
  }
  return {
    surface,
    resize,
    present,
    dispose() {
      disposed = true;
      presenter.dispose();
      bloom?.canvas.remove();
      source.width = source.height = 1;
    },
    style,
  };
}
