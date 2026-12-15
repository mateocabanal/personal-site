import assert from "node:assert/strict";
import { test } from "node:test";
import { createVectorLayer } from "../backgrounds/vectors.ts";
import { createRenderer } from "../backgrounds/engine.ts";
import { particlePath } from "../backgrounds/particles.ts";
import { BUILTINS, defaultName, getPreset, normalize } from "../backgrounds/presets.ts";
import { scenes } from "../backgrounds/scene.ts";
import type { Point } from "../backgrounds/types.ts";
import { createWeatherLayer } from "../backgrounds/weather.ts";
import { contactFor } from "../shell/effects/contact.ts";

test("Tide is the default and its stars drift and glint above the waves", () => {
  assert.equal(defaultName, "tide");
  const { layers } = getPreset(defaultName);
  assert.deepEqual(layers.map(l => l.type), ["particles", "tide"]);
  const [sky, water] = layers;
  const points: Point[] = [];
  const initial = particlePath(sky, 0);
  assert.equal(initial.match(/M/g)?.length, sky.count);
  assert.match(initial, /v-/);
  for (const t of [1 / 120, 1, 42, 120]) {
    assert.notEqual(particlePath(sky, t, points), initial);
    assert.ok(points.every(([, y]) => y < water.y));
  }
});

test("the renderer follows every display frame and excludes time spent suspended", t => {
  const pending = new Map<number, FrameRequestCallback>();
  let id = 0, canvases = 0;
  let notifyResize: () => void;
  const document = Object.assign(new EventTarget(), {
    hidden: false,
    createElement: () => ({
      id: ++canvases, style: {}, dataset: {}, setAttribute() {}, remove() {},
      getContext: () => ({
        clearRect() {}, fillRect() {}, drawImage() {}, setTransform() {}, save() {}, restore() {},
        beginPath() {}, rect() {}, clip() {}, fillText() {}, stroke() {}, fill() {},
        measureText() { return {actualBoundingBoxAscent: 7, actualBoundingBoxDescent: 2}; },
        putImageData() {},
        createImageData(width: number, height: number) { return { data: new Uint8ClampedArray(width*height*4) }; },
        getImageData(_x: number, _y: number, width: number, height: number) {
          return { data: new Uint8ClampedArray(width*height*4) };
        },
      }),
    }),
  });
  const reduced = Object.assign(new EventTarget(), { matches: false });
  const browser = {
    document,
    window: { devicePixelRatio: 1 },
    Path2D: class { addPath() {} },
    DOMMatrix: class {},
    matchMedia: (query: string) => query.includes("reduced-motion") ? reduced : new EventTarget(),
    ResizeObserver: class {
      constructor(callback: () => void) { notifyResize = callback; }
      observe() {}
      disconnect() {}
    },
    requestAnimationFrame(callback: FrameRequestCallback) {
      pending.set(++id, callback);
      return id;
    },
    cancelAnimationFrame: (key: number) => pending.delete(key),
  };
  Object.assign(globalThis, browser);
  t.after(() => { for (const name of Object.keys(browser)) Reflect.deleteProperty(globalThis, name); });
  const host = {
    clientWidth: 800, clientHeight: 600, style: {},
    classList: { toggle() {}, remove() {} }, replaceChildren() {}, append() {},
  } as unknown as HTMLElement;
  // Even a disabled weather or vector layer must not trigger setup.
  const off = createRenderer(host, BUILTINS.still, {
    createWeatherLayer() { throw Error("disabled layer was initialized"); },
  });
  off.set(normalize({ layers:[{type:"terrain",enabled:false}, {type:"rain3d",enabled:false}] }));
  assert.equal(canvases, 0);
  assert.equal(pending.size, 0);
  off.destroy();

  let frames = 0;
  const legacy = normalize({ ...BUILTINS.tide, fps: 24 });
  Object.assign(host, {clientHeight: 0});
  const renderer = createRenderer(host, legacy, { createWeatherLayer, createVectorLayer, onFrame: () => frames++ });
  // A pane can mount before layout. Stretching a 1x1 Tide frame paints the
  // whole viewport green, so the first draw must wait for a real size.
  assert.equal(frames, 0);
  assert.equal(canvases, 0);
  Object.assign(host, { clientHeight: 600 });
  notifyResize!();
  frame(0);
  const scene = scenes.get(host)!;
  const stars = scene.stars!;
  assert.equal(stars.length, legacy.layers[0].count);
  const initial = stars[0].slice();
  const wave = scene.weather[0].tide!.contact(350, 300, false)!;
  const level = wave.height();
  function frame(ms: number) {
    assert.equal(pending.size, 1);
    const [key, callback] = pending.entries().next().value!;
    pending.delete(key);
    const before = frames;
    callback(ms);
    assert.equal(frames, before + 1);
  }

  let elapsed = 0;
  for (const hz of [60, 90, 120, 144, 240]) {
    for (let i = 1; i <= hz; i++) frame((elapsed + i / hz) * 1000);
    elapsed++;
    assert.ok(Math.abs(renderer.time - elapsed) < 1e-9);
  }
  let wallTime = elapsed * 1000;
  for (const [target, key, event] of [
    [document, "hidden", "visibilitychange"],
    [reduced, "matches", "change"],
  ] as const) {
    Object.assign(target, { [key]: true });
    target.dispatchEvent(new Event(event));
    assert.equal(pending.size, 0);
    Object.assign(target, { [key]: false });
    target.dispatchEvent(new Event(event));
    wallTime += 10000;
    frame(wallTime);
    assert.ok(Math.abs(renderer.time - elapsed) < 1e-9);
  }
  assert.notDeepEqual(stars[0], initial);
  assert.notEqual(wave.height(), level);
  renderer.set(BUILTINS.terrain);
  const terrain = scenes.get(host)!;
  assert.equal(terrain.stars, undefined);
  const wrap = 1 / (BUILTINS.terrain.layers[0].speed * .6);
  renderer.seek(wrap-.001);
  const vertex = contactFor("terrain", terrain, { width: 800, height: 600, x: 360, y: 330 }, 42, new Set())!;
  const [x,y] = vertex.position();
  assert.ok(vertex.edges!().length >= 3);
  renderer.seek(wrap+.001);
  const [afterX,afterY] = vertex.position();
  assert.equal(terrain.terrain!.first, 1);
  assert.ok(Math.hypot(afterX-x,afterY-y) < 1);
  renderer.set(BUILTINS.still);
  assert.equal(pending.size, 0);
  renderer.set(BUILTINS.tide);
  assert.ok(scenes.get(host)!.weather[0].tide);
  assert.ok(scenes.get(host)!.stars?.length);
  assert.equal(pending.size, 1);
  renderer.destroy();
  assert.equal(scenes.has(host), false);
  assert.equal(pending.size, 0);
  document.dispatchEvent(new Event("visibilitychange"));
  assert.equal(pending.size, 0);

  // Blending skips the redundant synchronous draw, but a paused scene
  // still needs its static frame even when no RAF will arrive.
  const previous = frames;
  const incoming = createRenderer(host, BUILTINS.tide, { createWeatherLayer, createVectorLayer, deferDraw: true, onFrame: () => frames++ });
  assert.equal(frames, previous);
  frame(wallTime + 100);
  assert.ok(scenes.get(host)!.stars?.length);
  incoming.play(false);
  incoming.set(BUILTINS.terrain);
  assert.equal(frames, previous + 2);
  assert.equal(pending.size, 0);
  incoming.destroy();

  // An animated layer reuses its frame state without mutating the preset.
  // Seeking in either direction always interpolates from the original keys.
  const preset = normalize({ ...BUILTINS.tide, duration: 10 });
  const sky = preset.layers[0];
  sky.keys.x = [{t: 0, v: 500}, {t: 1, v: 900}];
  const keyed = createRenderer(host, preset, { createWeatherLayer });
  for (const [time, x] of [[0, 500], [5, 700], [7.5, 837.5], [2.5, 562.5], [10, 500]]) {
    keyed.seek(time);
    const expected: Point[] = [];
    particlePath({ ...sky, x }, time, expected);
    assert.deepEqual(scenes.get(host)!.stars, expected);
  }
  assert.equal(sky.x, 800);
  keyed.destroy();
  assert.equal(pending.size, 0);
});
