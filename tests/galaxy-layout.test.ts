import assert from "node:assert/strict";
import { test } from "node:test";
import { createGalaxyLayer, galaxyParticles } from "../backgrounds/galaxy.ts";
import { drawArmDust } from "../backgrounds/galaxy-arm.ts";
import { galaxyCamera, readingDepth } from "../backgrounds/galaxy-layout.ts";
import { armAngle, galaxyProjector, galaxyView, rideArm, streamRadius } from "../backgrounds/galaxy-space.ts";
import { getPreset } from "../backgrounds/presets.ts";

const layer = getPreset("galaxy").layers[0];
const screens = [[1280, 800], [390, 844], [2400, 640]];
const column = { left: 296, width: 688 };
const home = [
  { top: 40, bottom: 115, right: 984 },
  { top: 155, bottom: 312, right: 575 },
];
const more = [...home, { top: 335, bottom: 530, right: 520 }];
const full = [{ top: 0, bottom: 800, right: 984 }];

test("the camera travels farther along the spiral as visible lines accumulate", () => {
  assert.equal(layer.opacity, 1);
  const depth = (boxes: typeof home) => readingDepth(column, 800, boxes);
  assert.equal(depth([]), 0);
  assert.ok(depth(home) < depth(more) && depth(more) < depth(full));
  assert.equal(depth(full), 1);
  assert.equal(depth(home), depth([...home, ...home, { top: -30, bottom: 0, right: 984 },
    { top: 800, bottom: 820, right: 984 }]));
});

test("short left-aligned lines leave more room than a dense column", () => {
  const narrow = [{ top: 0, bottom: 500, right: 490 }];
  const mixed = [...narrow, { top: 370, bottom: 395, right: 984 }];
  const before = readingDepth(column, 800, narrow);
  const after = readingDepth(column, 800, mixed);
  assert.ok(after > before && after - before < .05 && after < 1);
  assert.equal(readingDepth(column, 800, [{ top: 0, bottom: 800, right: 490 }]), 1);
  assert.equal(readingDepth({ left: 16, width: 358 }, 844, [{ top: 0, bottom: 844, right: 374 }]), 1);
});

test("camera travel follows a curve and uses one focal length at every aspect ratio", () => {
  for (const [width, height] of screens) {
    const [a, b, c] = [0, .5, 1].map(t => galaxyView(layer, width, height, 0, t));
    assert.ok(a.distance > b.distance && b.distance > c.distance);
    assert.equal(a.scale, b.scale);
    assert.equal(b.scale, c.scale);
    assert.equal(c.pitch, Math.PI / 2);
    // Equal steps in the image plane must project to equal pixel lengths.
    const project = galaxyProjector(c);
    const center = { ...project(0, 0, 0)! };
    const right = { ...project(.01 * Math.cos(c.spin), -.01 * Math.sin(c.spin), 0)! };
    const up = project(0, 0, .01)!;
    assert.ok(Math.abs((right.x - center.x) - (center.y - up.y)) < 1e-6);
    const bend = (b.eyeX - a.eyeX) * (c.eyeY - a.eyeY) - (b.eyeY - a.eyeY) * (c.eyeX - a.eyeX);
    assert.ok(Math.abs(bend) > .01);
  }
});

test("the dense core orbits in the wide shot and moves smoothly through the dive", t => {
  const ink = { fillText() {}, fillRect() {} };
  Object.assign(globalThis, { document: { createElement: () => ({ getContext: () => ink }) } });
  t.after(() => { Reflect.deleteProperty(globalThis, "document"); });
  const scene = createGalaxyLayer(layer);
  const disk = scene.disk!;
  function sample(travel: number, time: number) {
    disk.frame = () => ({ travel });
    let moving = 0;
    scene.draw({
      globalAlpha: 1, clearRect() {},
      drawImage(sprite, x, y, w = sprite.width, h = sprite.height) {
        if (!Number.isInteger(2*x+w) && !Number.isInteger(2*y+h)) moving++;
      },
    }, layer, time, { width: 1280, height: 800, dpr: 1 });
    assert.ok(moving > 500);
    return { positions: disk.positions.slice(), light: disk.light.slice() };
  }

  // Subtract camera drift to measure the motion of the stars themselves.
  const center = (time: number) => galaxyProjector(galaxyView(layer, 1280, 800, time, 0))(0, 0, 0)!;
  const start = sample(0, 0), later = sample(0, 1);
  const from = center(0), to = center(1);
  let bright = 0, orbiting = 0;
  for (let i = 0; i < start.light.length; i++) {
    if (start.light[i] < .4 || !later.light[i]) continue;
    const x = start.positions[2*i] - from.x, y = start.positions[2*i+1] - from.y;
    if (Math.hypot(x, y) > 65) continue;
    bright++;
    const dx = later.positions[2*i] - to.x - x, dy = later.positions[2*i+1] - to.y - y;
    if (Math.hypot(dx, dy) > .5) orbiting++;
  }
  assert.ok(bright > 100 && orbiting > .95 * bright);

  // A tiny camera step must move visible stars by less than one pixel.
  for (const travel of [.03, .1, .22, .35]) {
    const a = sample(travel, 3);
    const b = sample(travel + .0000055, 3.0001);
    for (let i = 0; i < a.light.length; i++) {
      if (!a.light[i] || !b.light[i]) continue;
      const dx = a.positions[2*i] - b.positions[2*i];
      const dy = a.positions[2*i+1] - b.positions[2*i+1];
      assert.ok(Math.hypot(dx, dy) < 1);
    }
  }
});

test("a star on the arm crosses the bottom of the screen from near left to far right", () => {
  for (const [width, height] of screens) {
    const path = [0, .1, .3, .5, 1, 2, 4, 6, 12, 24, 44].map(time => {
      const project = galaxyProjector(galaxyView(layer, width, height, time, 1));
      const radius = streamRadius(.6815, time);
      const angle = armAngle(rideArm, radius);
      return project(radius * Math.cos(angle), radius * Math.sin(angle), 0)!;
    });
    assert.ok(path[0].x < 0 && path.at(-1)!.x > width);
    assert.ok(path.at(-1)!.range > 40 * path[0].range);
    // The angular speed drops sharply as this star recedes around the bend.
    assert.ok(path[2].x - path[1].x > path[7].x - path[6].x);
    for (const [i, point] of path.entries()) {
      assert.ok(point.y > height * 2 / 3 && point.y < height);
      if (i === 0) continue;
      const prev = path[i - 1];
      assert.ok(point.x > prev.x && point.range > prev.range);
    }
  }
});

test("the eye skims the midplane with the arm extending above and below it", () => {
  for (const [width, height] of screens) {
    const view = galaxyView(layer, width, height, 0, 1);
    const project = galaxyProjector(view);
    const r = .68, angle = armAngle(rideArm, r);
    const x = r * Math.cos(angle), y = r * Math.sin(angle);
    const mid = { ...project(x, y, 0)! };
    assert.ok(mid.range < .01 && mid.y > .8 * height);
    assert.ok(project(x, y, .003)!.y < view.y);
    assert.ok(project(x, y, -.003)!.y > mid.y);
  }
});

test("the camera keeps following the arm after the dive and clips points behind it", () => {
  const view = (time: number) => galaxyView(layer, 1280, 800, time, 1);
  const a = view(0), b = view(12);
  assert.notEqual(b.spin, a.spin);
  assert.notEqual(b.eyeX, a.eyeX);
  assert.notEqual(b.roll, a.roll);
  const project = galaxyProjector(a);
  assert.equal(project(-Math.sin(a.spin), -Math.cos(a.spin), 0), undefined);
});

test("the strands stay low and show a near-to-far size difference as the camera banks", () => {
  const { dust } = galaxyParticles();
  const colors = [Array(3).fill("green"), Array(3).fill("lavender")];
  for (const [width, height] of screens) {
    for (const time of [0, 18, 42, 68]) {
      const project = galaxyProjector(galaxyView(layer, width, height, time, 1));
      let near = 0, far = 0, left = 0, right = 0, low = 0, visible = 0;
      drawArmDust(dust, time, project, (_glyph, _color, x, y, size, alpha) => {
        assert.ok(alpha >= 0 && alpha <= 1);
        if (x < .3 * width) { near += size; left++; }
        if (x > .7 * width) { far += size; right++; }
        if (y > .55 * height) low++;
        visible++;
      }, width, height, 1, colors, 1);
      assert.ok(left > 0 && right > 0);
      assert.ok(near / left > 1.8 * far / right);
      assert.ok(low > .75 * visible);
    }
  }
});

test("filling the terminal changes the camera path without dimming the preset", () => {
  function sample(hz: number, seconds: number) {
    const camera = galaxyCamera();
    let view = camera(0, 0);
    for (let i = 0; i < hz * seconds; i++) {
      view = camera(1, 1 / hz);
      assert.equal("opacity" in view, false);
    }
    return view;
  }
  const one = sample(60, 2), two = sample(144, 2);
  assert.ok(one.travel > 0 && one.travel < .12);
  assert.ok(Math.abs(one.travel - two.travel) < 1e-8);
  assert.ok(sample(60, 30).travel > .999);
});

test("large changes and clear follow the same slow path in both directions", () => {
  const camera = galaxyCamera();
  let last = camera(0, 0);
  for (const target of [1, 0]) {
    for (let i = 0; i < 30 * 60; i++) {
      const view = camera(target, 1 / 60);
      assert.ok(Math.abs(view.travel - last.travel) * 60 <= .055 + 1e-9);
      assert.ok(Math.abs(target - view.travel) <= Math.abs(target - last.travel) + 1e-7);
      last = view;
    }
    assert.ok(Math.abs(last.travel - target) < .001);
  }
});

test("retargeting preserves momentum and reduced motion settles immediately", () => {
  const camera = galaxyCamera();
  camera(0, 0);
  for (let i = 0; i < 20; i++) camera(1, 1 / 60);
  const before = camera(1, 1 / 60).travel;
  assert.ok(camera(0, 1 / 60).travel > before);
  assert.deepEqual(camera(1, 0, true), { travel: 1 });
  assert.deepEqual(camera(0, 0, true), { travel: 0 });
});
