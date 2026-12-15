import { animationFrames } from "../../backgrounds/frames.ts";
import { createRadianceRenderer } from "../../backgrounds/radiance.ts";
import type { RadianceSurface } from "../../backgrounds/surface.ts";
import { canvasMetrics, watchViewport } from "../../backgrounds/viewport.ts";
import { meshRenderer } from "./mesh.ts";
import type { ASCIIFrame, ASCIIProps } from "./index.ts";

// Author coordinates are CSS pixels. Preserve source crop coordinates and
// the renderer's normalized SVG viewBox when scaling to the backing store.
function drawingSurface(target: RadianceSurface, dpr: number, width: number, height: number): ASCIIFrame["surface"] {
  return {
    get globalAlpha() { return target.globalAlpha; },
    set globalAlpha(value) { target.globalAlpha = value; },
    mark({ x, y, width, height, color, light, angle }) {
      target.mark({ x: x * dpr, y: y * dpr, width: width * dpr, height: height * dpr, color, light, angle });
    },
    path: target.path,
    mesh: meshRenderer(target, { width, height }, dpr),
    drawImage(image, x, y, w = image.width, h = image.height, dx?: number, dy?: number, dw?: number, dh?: number) {
      if (dx === undefined) target.drawImage(image, x * dpr, y * dpr, w * dpr, h * dpr);
      else target.drawImage(image, x, y, w, h, dx * dpr, dy! * dpr, dw! * dpr, dh! * dpr);
    },
  };
}

export function mountASCII(host: HTMLElement, { animate, ascii, draw }: ASCIIProps) {
  const renderer = createRadianceRenderer(host, ascii);
  let width = 0, height = 0, dpr = 0, time = 0;
  let surface: ASCIIFrame["surface"];
  let disposed = false, drawing = false, visible = false;
  const frames = animate ? animationFrames(
    () => visible && width > 0 && height > 0,
    (elapsed, dt) => {
      time += elapsed;
      paint(dt);
    },
  ) : undefined;
  const visibility = frames && new IntersectionObserver(entries => {
    visible = entries.at(-1)!.isIntersecting;
    frames.sync();
  });
  const stopWatching = watchViewport(host, resize);
  function dispose() {
    if (disposed) return;
    disposed = true;
    visibility?.disconnect();
    stopWatching();
    frames?.destroy();
    renderer.dispose();
  }
  function redraw() { paint(0); }
  function paint(dt: number) {
    if (disposed || drawing || !width || !height) return;
    drawing = true;
    try {
      renderer.surface.clearRect(0, 0, width * dpr, height * dpr);
      draw({ surface, width, height, dpr, time, dt, redraw });
      renderer.present();
    } catch (error) {
      dispose();
      throw error;
    } finally {
      drawing = false;
    }
  }
  function resize() {
    if (disposed) return;
    const w = host.clientWidth, h = host.clientHeight;
    const metrics = canvasMetrics(w, h);
    if (w === width && h === height && metrics.dpr === dpr) return;
    width = w;
    height = h;
    dpr = metrics.dpr;
    if (w && h) {
      renderer.resize(metrics);
      surface = drawingSurface(renderer.surface, dpr, width, height);
      redraw();
    }
    frames?.sync();
  }
  visibility?.observe(host);
  resize();
  return dispose;
}
