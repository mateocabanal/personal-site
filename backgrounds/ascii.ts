import type { AsciiStyle } from "./surface.ts";
export type { AsciiStyle } from "./surface.ts";
// Scene-independent ASCII compositor. The simulation emits radiance, never
// characters; the same sampled field and classifier drive both presenters.
export const SAMPLES = 3;
export const RAMP = " .,:;i1r!+x=oaes*023568AHMN#%@";
export const EDGES = "-\\|/";
export const GLYPHS = RAMP + EDGES;
export const DEFAULT_ASCII: Readonly<AsciiStyle> = Object.freeze({
  cellWidth: 7,
  cellHeight: 11,
  exposure: 1.7,
  edgeStrength: 0.48,
  glow: 0.65,
  glowRadius: 2.4,
});
export interface Grid {
  width: number;
  height: number;
  cellWidth: number;
  cellHeight: number;
  columns: number;
  rows: number;
  dpr: number;
}
export function asciiGrid(width: number, height: number, dpr: number, style: AsciiStyle): Grid {
  const scale = Math.max(
    1,
    Math.sqrt((width * height) / (dpr * dpr * style.cellWidth * style.cellHeight * 45000)),
  );
  const cellWidth = Math.max(2, Math.round(style.cellWidth * dpr * scale));
  const cellHeight = Math.max(3, Math.round(style.cellHeight * dpr * scale));
  return {
    width,
    height,
    dpr,
    cellWidth,
    cellHeight,
    columns: Math.ceil(width / cellWidth),
    rows: Math.ceil(height / cellHeight),
  };
}
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));

// Cell-space gradient tensor. The dominant gradient is NORMAL to a line;
// rotating by 90 degrees gives the stroke direction in screen coordinates.
// Screen y increases downward, so +45 degrees is a backslash.
export function edgeGlyph(xx: number, yy: number, xy: number, threshold = 0.48, aspect = 1): number {
  const energy = xx + yy;
  // Measure coherence on the sample lattice first. Scaling dx beforehand
  // would give even a circular dot a preferred axis in a tall cell.
  const contrast = (xx - yy) ** 2 + 4 * xy * xy;
  if (energy < 0.0008 || !contrast || contrast < (threshold * energy) ** 2) return 0;
  // Correct the direction for rectangular cells. The tensor encodes twice
  // the gradient angle, so 45 degrees here is the 22.5 degree glyph boundary.
  const axis = aspect * aspect * xx - yy;
  const diagonal = 2 * aspect * xy;
  const direction = Math.abs(axis) > Math.abs(diagonal) ? (axis > 0 ? 2 : 0) : diagonal > 0 ? 3 : 1;
  return RAMP.length + direction;
}

// Measure the actual font's ink coverage, rather than assuming a character
// such as "@" is always darker than "#" across different fonts/platforms.
export function densityOrder(coverage: readonly number[]) {
  return Array.from({ length: RAMP.length - 1 }, (_, i) => i + 1).sort(
    (a, b) => coverage[a] - coverage[b] || a - b,
  );
}
export function densityGlyph(light: number, order: readonly number[]): number {
  if (light < 0.022) return 0;
  return order[Math.min(order.length - 1, Math.floor(clamp(light) * order.length))];
}

export class CellClassifier {
  private luminance = new Float32Array(0);
  private cells = new Uint8Array(0);
  // Packed RGBA8: premultiplied light RGB and glyph index (NOT opacity).
  // Input is straight-alpha ImageData at SAMPLES^2 samples per character.
  classify(
    data: Uint8ClampedArray,
    grid: Grid,
    order: readonly number[],
    style: AsciiStyle,
  ): Uint8Array<ArrayBuffer> {
    const { columns, rows, cellWidth, cellHeight } = grid;
    const width = columns * SAMPLES,
      height = rows * SAMPLES,
      n = width * height;
    if (data.length !== n * 4) throw Error("ASCII scene dimensions do not match grid");
    if (this.luminance.length !== n) this.luminance = new Float32Array(n);
    if (this.cells.length !== columns * rows * 4) this.cells = new Uint8Array(columns * rows * 4);
    const lum = this.luminance,
      cells = this.cells;
    cells.fill(0);
    // Luma is an artistic display-space signal, not physical linear radiance.
    for (let i = 0, j = 0; i < n; i++, j += 4) {
      lum[i] = ((data[j] * 0.2126 + data[j + 1] * 0.7152 + data[j + 2] * 0.0722) * data[j + 3]) / 65025;
    }
    for (let row = 0; row < rows; row++)
      for (let col = 0; col < columns; col++) {
        const ox = col * SAMPLES,
          oy = row * SAMPLES,
          out = (row * columns + col) * 4;
        let r = 0,
          g = 0,
          b = 0,
          sum = 0,
          peak = 0,
          xx = 0,
          yy = 0,
          xy = 0;
        for (let y = oy; y < oy + SAMPLES; y++)
          for (let x = ox; x < ox + SAMPLES; x++) {
            const i = y * width + x,
              j = i * 4,
              a = data[j + 3] / 255,
              l = lum[i];
            r += data[j] * a;
            g += data[j + 1] * a;
            b += data[j + 2] * a;
            sum += l;
            peak = Math.max(peak, l);
          }
        // Peak weighting preserves fine stars and thin silhouettes without
        // making every faint occupied cell a solid block.
        const light = clamp(((0.67 * sum) / (SAMPLES * SAMPLES) + 0.33 * peak) * style.exposure);
        if (light < 0.022) continue;
        // Neither a single hot sample nor a flat interior defines a stroke.
        // Decide from spatial support before exposure can saturate a line.
        if (sum > 1.5 * peak && sum < 0.9 * SAMPLES * SAMPLES * peak) {
          for (let y = oy; y < oy + SAMPLES; y++)
            for (let x = ox; x < ox + SAMPLES; x++) {
              const i = y * width + x;
              const dx = lum[x + 1 < width ? i + 1 : i] - lum[x ? i - 1 : i];
              const dy = lum[y + 1 < height ? i + width : i] - lum[y ? i - width : i];
              xx += dx * dx;
              yy += dy * dy;
              xy += dx * dy;
            }
        }
        const edge = edgeGlyph(xx, yy, xy, style.edgeStrength, cellHeight / cellWidth);
        const glyph = edge || densityGlyph(light, order);
        // Normalize the chromaticity, then modulate its intensity independently
        // of glyph coverage. Otherwise dark glyphs would be attenuated twice.
        const max = Math.max(r, g, b, 1);
        const value = clamp(0.22 + Math.sqrt(light) * 0.78) * 255;
        cells[out] = Math.round((r / max) * value);
        cells[out + 1] = Math.round((g / max) * value);
        cells[out + 2] = Math.round((b / max) * value);
        cells[out + 3] = glyph;
      }
    return cells;
  }
}

export interface GlyphAtlas {
  canvas: HTMLCanvasElement;
  order: number[];
}
export interface AsciiPresenter {
  resize(grid: Grid, atlas: GlyphAtlas): void;
  present(cells: Uint8Array<ArrayBuffer>, style: AsciiStyle): void;
  dispose(): void;
}

export function createGlyphAtlas(grid: Grid): GlyphAtlas {
  const { cellWidth: w, cellHeight: h } = grid;
  const canvas = document.createElement("canvas");
  canvas.width = GLYPHS.length * w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const font = `${Math.max(3, Math.floor(Math.min(h * 0.95, w * 1.6)))}px monospace`;
  ctx.font = font;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#fff";
  const metrics = ctx.measureText("Mg");
  const baseline = Math.round((h + metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2);
  for (let i = 1; i < GLYPHS.length; i++) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(i * w, 0, w, h);
    ctx.clip();
    ctx.fillText(GLYPHS[i], i * w + w / 2, baseline);
    ctx.restore();
  }
  const pixels = ctx.getImageData(0, 0, canvas.width, h).data;
  const coverage = Array.from({ length: GLYPHS.length }, (_, i) => {
    let ink = 0;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) ink += pixels[(y * canvas.width + i * w + x) * 4 + 3];
    return ink / (w * h * 255);
  });
  return { canvas, order: densityOrder(coverage) };
}
