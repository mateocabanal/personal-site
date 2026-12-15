import { test } from "node:test";
import assert from "node:assert/strict";
import { meshRenderer } from "../_includes/ascii/mesh.ts";
import { perspective } from "../backgrounds/perspective.ts";
import { StarLight, transmission } from "../backgrounds/galaxy-light.ts";
import { galaxyProjector, galaxyView } from "../backgrounds/galaxy-space.ts";
import { getPreset } from "../backgrounds/presets.ts";
import type { RadianceSurface } from "../backgrounds/surface.ts";

test("perspective preserves aspect ratio and parallax, including with a rotated, translated eye", () => {
  const view = { width: 480, height: 160 };
  const camera = perspective(view, { eyeX: 1, distance: 3, near: 0.1 });
  assert.equal(camera(1, 0, -2.95), undefined);
  assert.equal(camera(1, 0, -4), undefined);
  const near = camera(0, 1, -1)!,
    far = camera(0, 1, 1)!;
  assert.equal(near.x, 160);
  assert.equal(near.y, 160);
  assert.equal(far.x, 200);
  assert.equal(far.scale * 2, near.scale);
  const rotated = perspective(view, { yaw: 0.9, pitch: -0.6, roll: 0.1, spin: 2, eyeX: 1, eyeY: -2 });
  const { x, y, z } = rotated.eye;
  const origin = rotated.camera(x, y, z);
  assert.ok(Math.hypot(origin.x, origin.y, origin.range) < 1e-10);
});

test("the overview keeps the galaxy center below the prompt and in frame across aspect ratios", () => {
  const layer = getPreset("galaxy").layers[0];
  for (const [width, height] of [
    [1280, 800],
    [390, 844],
    [2400, 640],
  ]) {
    for (const time of [0, 12, 29, 60, 92]) {
      for (const travel of [0, 0.03, 0.09]) {
        const view = galaxyView(layer, width, height, time, travel);
        const center = galaxyProjector(view)(0, 0, 0)!;
        assert.ok(center.x > width * 0.33 && center.x < width * 0.72);
        assert.ok(center.y > height * 0.55 && center.y < height * 0.85);
      }
    }
  }
});

test("spiral dust absorbs light behind the midplane from either side", () => {
  for (const side of [-1, 1]) {
    const eye = { x: 0, y: 0, z: side };
    assert.equal(transmission(eye, 0.3, 0.2, side * 0.08), 1);
    const embedded = transmission(eye, 0.3, 0.2, 0);
    assert.ok(embedded > transmission(eye, 0.3, 0.2, -side * 0.08) && embedded < 1);
    assert.ok(transmission(eye, 0.3, 0.2, -side * 0.08) < 0.9);
    assert.equal(transmission(eye, 2, 0.2, -side * 0.08), 1);
  }
});

test("dust between the eye and the bulge casts a deeper shadow at grazing angles", () => {
  const high = transmission({ x: 0, y: 0, z: 1 }, 0, 0, -.05);
  const low = transmission({ x: 1.2, y: 0, z: .2 }, 0, 0, -.05);
  assert.ok(high > .9 && low < .1);
  assert.equal(transmission({ x: 1.2, y: 0, z: .2 }, 0, 0, .05), 1);
});

function buffer(width = 64) {
  const image = { width, height: width, data: new Uint8ClampedArray(width * width * 4) } as ImageData;
  const target: RadianceSurface = {
    globalAlpha: 1,
    clearRect() {},
    drawImage() {},
    path() {},
    mark() {
      assert.fail("Expected sub-cell rasterization");
    },
    samples(paint) {
      paint(image, 1, 1);
    },
  };
  return { target, data: image.data };
}

test("a nearer star covers a distant star regardless of emission order and reuses a clean batch", () => {
  const stars = new StarLight();
  const { target, data } = buffer(5);
  for (const ranges of [
    [1, 4],
    [4, 1],
  ]) {
    data.fill(0);
    stars.begin(2);
    for (const range of ranges) stars.add(range, 2.5, 2.5, 2, 1, range === 1 ? "#ff0000" : "#0000ff");
    stars.paint(target, 1);
    assert.deepEqual([...data.slice(48, 52)], [255, 0, 0, 255]);
    stars.begin(2);
    data.fill(0);
    stars.paint(target, 1);
    assert.ok(data.every((value) => value === 0));
  }
});

test("opaque faces intersect using per-sample depth and clip at the near plane", () => {
  const { target, data } = buffer();
  const draw = meshRenderer(target, { width: 64, height: 64 }, 1);
  // Two crossing triangles, with opposite depth slopes and different shading.
  const vertices = [
    [-1, -1, -0.6],
    [1, -1, 0.6],
    [0, 1, 0],
    [-1, -1, 0.6],
    [1, -1, -0.6],
    [0, 1, 0],
  ];
  const faces = [
    [0, 1, 2],
    [3, 4, 5],
  ];
  const render = (order: number[][]) => {
    data.fill(0);
    draw({ vertices, faces: order, distance: 3 });
    return data.slice();
  };
  const first = render(faces);
  const left = (26 * 64 + 26) * 4 + 3,
    right = left + 12 * 4;
  assert.ok(first[left] && first[right]);
  assert.notEqual(first[left], first[right]);
  assert.deepEqual(first, render(faces.slice().reverse()));
  assert.equal(render([faces[0]])[left], first[left]);
  assert.equal(render([faces[1]])[right], first[right]);
  data.fill(0);
  draw({ vertices, faces, distance: -1 });
  assert.ok(data.every((value) => value === 0));
  draw({ vertices, faces, distance: 0.5, near: 0.25 });
  assert.ok(data.some((value) => value !== 0));
});
