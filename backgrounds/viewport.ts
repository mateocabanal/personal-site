import type { Metrics } from "./types.ts";

// Keep both the longest texture edge and total backing store bounded.
export function canvasMetrics(width: number, height: number): Metrics {
  const dpr = Math.min(window.devicePixelRatio || 1, 8192 / width, 8192 / height, Math.sqrt(8388608 / (width * height)));
  return { width: Math.max(1, Math.round(width * dpr)), height: Math.max(1, Math.round(height * dpr)), dpr };
}

export function watchViewport(host: HTMLElement, update: () => void) {
  const resize = new ResizeObserver(update);
  const resolutionQuery = () => matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
  let resolution = resolutionQuery();
  function changed() {
    resolution.removeEventListener("change", changed);
    resolution = resolutionQuery();
    resolution.addEventListener("change", changed);
    update();
  }
  resolution.addEventListener("change", changed);
  resize.observe(host);
  return () => {
    resize.disconnect();
    resolution.removeEventListener("change", changed);
  };
}
