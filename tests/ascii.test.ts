import assert from "node:assert/strict";
import { test } from "node:test";
import {
  asciiGrid,
  CellClassifier,
  DEFAULT_ASCII,
  densityGlyph,
  densityOrder,
  edgeGlyph,
  EDGES,
  GLYPHS,
  RAMP,
  SAMPLES,
} from "../backgrounds/ascii.ts";

test("glyph density is based on measured ink, not alphabet order", () => {
  const coverage = Array.from({ length: GLYPHS.length }, (_, i) => (i === 0 ? 0 : 1 / i));
  const order = densityOrder(coverage);
  assert.equal(order[0], RAMP.length - 1);
  assert.equal(order.at(-1), 1);
  assert.equal(densityGlyph(0, order), 0);
  assert.equal(densityGlyph(1, order), 1);
  assert.equal(new Set(order).size, RAMP.length - 1);
});
test("gradient tensors select the tangent, not the normal", () => {
  assert.equal(GLYPHS[edgeGlyph(0, 1, 0)], "-");
  assert.equal(GLYPHS[edgeGlyph(1, 0, 0)], "|");
  assert.equal(GLYPHS[edgeGlyph(1, 1, -1)], "\\");
  assert.equal(GLYPHS[edgeGlyph(1, 1, 1)], "/");
  assert.equal(edgeGlyph(1, 1, 0), 0);
  assert.equal(edgeGlyph(1, 1, 0, 0), 0);
  assert.equal(edgeGlyph(0, 0, 0), 0);
  assert.equal(EDGES.length, 4);
});
test("grid is device-pixel aligned, DPR stable and bounded", () => {
  const a = asciiGrid(390, 844, 1, DEFAULT_ASCII),
    b = asciiGrid(780, 1688, 2, DEFAULT_ASCII);
  assert.equal(a.columns, b.columns);
  assert.equal(a.rows, b.rows);
  assert.equal(b.cellWidth, 2 * a.cellWidth);
  assert.equal(b.cellHeight, 2 * a.cellHeight);
  const large = asciiGrid(8192, 4096, 1, DEFAULT_ASCII);
  assert.ok(large.columns * large.rows < 48000);
});
test("classification preserves darkness, color, brightness and thin edges", () => {
  const grid = asciiGrid(21, 33, 1, DEFAULT_ASCII),
    w = grid.columns * SAMPLES,
    h = grid.rows * SAMPLES;
  const image = new Uint8ClampedArray(w * h * 4);
  const order = densityOrder(Array.from({ length: GLYPHS.length }, (_, i) => i / GLYPHS.length));
  const classifier = new CellClassifier();
  const cell = (data: Uint8Array, x: number, y: number) =>
    Array.from(data.subarray((y * grid.columns + x) * 4, (y * grid.columns + x) * 4 + 4));
  const paint = (x: number, y: number, r: number, g: number, b: number, a: number) =>
    image.set([r, g, b, a], 4 * (y * w + x));
  assert.ok(classifier.classify(image, grid, order, DEFAULT_ASCII).every((v) => v === 0));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) paint(x, y, 70, 220, 110, 40);
  const dim = cell(classifier.classify(image, grid, order, DEFAULT_ASCII), 1, 1);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) paint(x, y, 70, 220, 110, 240);
  const bright = cell(classifier.classify(image, grid, order, DEFAULT_ASCII), 1, 1);
  assert.ok(dim[3] > 0 && bright[3] > dim[3]);
  assert.ok(bright[1] > bright[2] && bright[2] > bright[0]);
  assert.ok(bright[1] > dim[1]);
  image.fill(0);
  for (let y = 0; y < h; y++) paint(4, y, 255, 255, 255, 90);
  const edge = cell(classifier.classify(image, grid, order, DEFAULT_ASCII), 1, 1);
  assert.equal(GLYPHS[edge[3]], "|");
  image.fill(0);
  for (let x = 0; x < w; x++) paint(x, 4, 255, 255, 255, 90);
  const horizontal = cell(classifier.classify(image, grid, order, DEFAULT_ASCII), 1, 1);
  assert.equal(GLYPHS[horizontal[3]], "-");
});

test("a bright line retains its direction and a solid fill uses the density ramp", () => {
  const grid = asciiGrid(21, 33, 1, DEFAULT_ASCII);
  const size = grid.columns * SAMPLES;
  const classifier = new CellClassifier();
  const order = densityOrder(Array.from(GLYPHS, (_, i) => i));
  const image = new Uint8ClampedArray(size * size * 4);
  function draw(on: (x: number, y: number) => boolean, alpha: number) {
    image.fill(0);
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        if (on(x, y)) image.set([255, 255, 255, alpha], (y * size + x) * 4);
      }
    return classifier.classify(image, grid, order, DEFAULT_ASCII).slice(16, 20);
  }
  for (const [glyph, line] of [
    ["|", (x: number) => x === 4],
    ["-", (_x: number, y: number) => y === 4],
    ["\\", (x: number, y: number) => x === y],
    ["/", (x: number, y: number) => x + y === 8],
  ] as const) {
    const dim = draw(line, 100);
    const bright = draw(line, 255);
    assert.equal(GLYPHS[dim[3]], glyph);
    assert.equal(GLYPHS[bright[3]], glyph);
    assert.ok(bright[1] > dim[1]);
  }
  assert.equal(draw(() => true, 255)[3], order.at(-1));
  for (let y = 3; y < 6; y++)
    for (let x = 3; x < 6; x++) {
      const point = draw((u, v) => u === x && v === y, 80);
      assert.ok(point[3] > 0 && point[3] < RAMP.length, "isolated light at " + x + "," + y);
    }
});
