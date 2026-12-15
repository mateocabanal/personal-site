import type { AsciiPresenter, GlyphAtlas, Grid } from "./ascii.ts";

export function canvasNode() {
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  canvas.dataset.animationWeather = "";
  canvas.style.cssText = "position:absolute;inset:0;display:block;width:100%;height:100%;pointer-events:none";
  return canvas;
}

// Blit the exact same masks the shader samples. A nearest-neighbor color
// texture tints all glyphs at once and cannot leak ink into adjacent cells.
export function createAsciiCanvas(host: HTMLElement): AsciiPresenter {
  const halo = canvasNode(),
    core = canvasNode();
  core.dataset.renderer = "canvas2d";
  halo.dataset.asciiGlow = "";
  const ctx = core.getContext("2d")!,
    glow = halo.getContext("2d")!;
  const tint = document.createElement("canvas");
  const colors = tint.getContext("2d")!;
  host.replaceChildren(halo, core);
  let grid: Grid, atlas: GlyphAtlas, image: ImageData;
  return {
    resize(next, nextAtlas) {
      grid = next;
      atlas = nextAtlas;
      core.width = grid.width;
      core.height = grid.height;
      ctx.imageSmoothingEnabled = false;
      halo.width = Math.ceil(grid.width / 2);
      halo.height = Math.ceil(grid.height / 2);
      tint.width = grid.columns;
      tint.height = grid.rows;
      image = colors.createImageData(grid.columns, grid.rows);
    },
    present(cells, style) {
      const { width, height, columns, rows, cellWidth: w, cellHeight: h } = grid;
      ctx.clearRect(0, 0, width, height);
      const rgba = image.data;
      for (let y = 0, i = 0; y < rows; y++)
        for (let x = 0; x < columns; x++, i += 4) {
          const glyph = cells[i + 3];
          if (!glyph) continue;
          ctx.drawImage(atlas.canvas, glyph * w, 0, w, h, x * w, y * h, w, h);
          // ImageData takes straight alpha. The classifier stores premultiplied light.
          const r = cells[i],
            g = cells[i + 1],
            b = cells[i + 2];
          const a = Math.max(r, g, b);
          rgba[i] = (r * 255) / a;
          rgba[i + 1] = (g * 255) / a;
          rgba[i + 2] = (b * 255) / a;
          rgba[i + 3] = a;
        }
      colors.putImageData(image, 0, 0);
      ctx.globalCompositeOperation = "source-in";
      // The final cells may be partly offscreen. Keep their full pitch.
      ctx.drawImage(tint, 0, 0, columns * w, rows * h);
      ctx.globalCompositeOperation = "source-over";

      halo.style.filter = `blur(${style.glowRadius}px)`;
      halo.style.opacity = String(style.glow);
      glow.clearRect(0, 0, halo.width, halo.height);
      if (style.glow > 0) glow.drawImage(core, 0, 0, halo.width, halo.height);
    },
    dispose() {
      halo.remove();
      core.remove();
    },
  };
}
