import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { currentName, getPreset, names } from "../backgrounds/presets.ts";
import { rainGlyph } from "../backgrounds/rain-glyphs.ts";
import { createWeatherLayer, WEATHER_TYPES } from "../backgrounds/weather.ts";
import type { Scene } from "../backgrounds/scene.ts";
import type { SceneSurface } from "../backgrounds/types.ts";

// Record the geometry and mask colors feeding both presenters.
const colors = new WeakMap<HTMLCanvasElement, Set<string>>();
before(() => {
  Object.assign(globalThis, {
    document: {
      createElement(tag: string) {
        assert.equal(tag, "canvas");
        const palette = new Set<string>();
        const ctx = { fillStyle: "", fillRect() { palette.add(ctx.fillStyle); } };
        const canvas = { getContext: () => ctx } as unknown as HTMLCanvasElement;
        colors.set(canvas, palette);
        return canvas;
      },
    },
  });
});
after(() => { Reflect.deleteProperty(globalThis, "document"); });

function renderer(name: string, index?: number, scene?: Scene) {
  assert.ok(names().includes(name));
  const { layers } = getPreset(name);
  const layer = index === undefined ? layers.find(l => l.type === name) : layers[index];
  assert.ok(layer);
  assert.ok(WEATHER_TYPES.includes(layer.type));
  const effect = createWeatherLayer(layer);
  const draw = (time: number, dpr = 1) => {
    const marks: { x: number; y: number; width: number; height: number; palette: Set<string>; alpha: number }[] = [];
    const surface: SceneSurface = {
      globalAlpha: 1,
      clearRect() {},
      mark({x, y, width, height, color, light}) {
        assert.ok(light >= 0 && light <= 1);
        assert.ok(Number.isFinite(x+y) && width > 0 && height > 0);
        marks.push({ x:x-width/2, y:y-height/2, width, height, palette:new Set([color]), alpha:light });
      },
      drawImage(sprite, x, y, width=sprite.width, height=sprite.height) {
        assert.ok(this.globalAlpha >= 0 && this.globalAlpha <= 1);
        assert.ok(Number.isFinite(x) && Number.isFinite(y));
        marks.push({ x, y, width, height, palette: colors.get(sprite)!, alpha: this.globalAlpha });
      },
    };
    effect.draw(surface, layer, time, { width: 390 * dpr, height: 844 * dpr, dpr }, scene);
    assert.equal(surface.globalAlpha, 1);
    return marks;
  };
  return Object.assign(draw, { tide: effect.tide });
}

test("every Rain symbol has a compact and full bitmap with a transparent border", () => {
  const color = getPreset("rain").layers[0].color;
  for (const ch of ["|","!","1","/","\\",":",";",",","'","`","o"] as const) {
    for (const [size, width, height] of [[6,3,5], [9,5,7], [19,10,14]]) {
      const sprite = rainGlyph(ch, size, color);
      assert.equal(sprite.width, width+2);
      assert.equal(sprite.height, height+2);
      assert.deepEqual(colors.get(sprite), new Set([color]));
    }
  }
});

test("retired selections resolve to their combined scenes without hiding saved user presets", () => {
  const prior = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: (k: string) => store.get(k) ?? null } });
  try {
    for (const [old, combined, type] of [["snow", "rain", "snow"], ["starfield", "tide", "particles"]]) {
      store.clear();
      assert.ok(!names().includes(old));
      assert.throws(() => getPreset(old), /Unknown preset/);
      store.set("mateo.background.v1", JSON.stringify(old));
      assert.equal(currentName(), combined);
      store.set("mateo.animations.v1", JSON.stringify({ [old]: { layers: [{type}] } }));
      assert.equal(currentName(), old);
      assert.equal(getPreset(old).layers[0].type, type);
    }
  } finally {
    if (prior) Object.defineProperty(globalThis, "localStorage", prior);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
});

test("Rain's flurry phase keeps the same crystals and density across pixel ratios", () => {
  const preset = getPreset("rain");
  assert.equal(preset.background, "#000000");
  const draw = renderer("rain", preset.layers.findIndex(l => l.rainStyle === "flurry"));
  assert.deepEqual(draw(0), []);
  const first = draw(60), retina = draw(60, 2);
  assert.ok(first.length > 50);
  assert.equal(retina.length, first.length);
  assert.ok(first.every((p,i) => p.width === p.height && p.width <= 24
    && retina[i].width === p.width*2 && retina[i].x === 2*p.x && retina[i].y === 2*p.y));
  assert.ok(new Set(first.map(p => p.width)).size >= 5);
  const next = draw(60.25);
  assert.ok(first.every(p => !next.some(q => p.x === q.x && p.y === q.y)));
  assert.deepEqual(draw(60), first);
  assert.deepEqual(draw(75), []);
});

test("Tide keeps a fixed horizontal grid and moves only near the bottom", () => {
  const draw = renderer("tide");
  const first = draw(0), next = draw(4);
  assert.ok(first.some(p => p.alpha > 0 && p.y < 844));
  assert.ok(next.every((p, i) => p.y > 844 * .6 && p.x === first[i].x));
  assert.ok(next.some((p, i) => Math.abs(p.y - first[i].y) > 1));
  assert.deepEqual(draw(0), first);
});

test("Tide emits one centered mark per facet with the same positions and light at 2x", () => {
  const glint = { light: 0, lit: -Infinity, time: 0 };
  const sky: Scene = { weather: [], stars: [[800,325]], glints: [glint] };
  const draw = renderer("tide", undefined, sky);
  const layer = getPreset("tide").layers.find(l => l.type === "tide")!;
  for (const light of [0,.75]) {
    glint.light = light;
    const a = draw(3, 1), b = draw(3, 2);
    assert.equal(a.length, b.length);
    assert.ok(a.length > 1000);
    for (const [i, point] of a.entries()) {
      assert.deepEqual(point.palette, new Set([layer.color]));
      assert.equal(b[i].alpha, point.alpha);
      for (const k of ["x", "y", "width", "height"] as const) {
        assert.ok(Math.abs(b[i][k] - 2*point[k]) < 1e-8);
      }
    }
    assert.equal(a.some(mark => mark.width > mark.height), light > 0);
  }
});

test("Tide reflects a moving star only on nearby water without adding or shifting dots", () => {
  const glint = {light:0, lit:-Infinity, time:0};
  const sky: Scene = {weather:[], stars:[[800,325]], glints:[glint]};
  const draw = renderer("tide",undefined,sky);
  for (const dpr of [1,2]) {
    glint.light = 0;
    const dark = draw(3,dpr);
    glint.light = .75;
    for (const x of [800,350,1250]) {
      sky.stars![0][0] = x;
      const lit = draw(3,dpr);
      assert.equal(lit.length,dark.length);
      let highlights = 0;
      lit.forEach((p,i) => {
        const q = dark[i];
        assert.equal(p.y,q.y);
        const center = p.x+p.width/2;
        assert.ok(Math.abs(center-q.x-q.width/2)<1e-6);
        if (p.alpha > q.alpha+.05) {
          assert.ok(p.width>q.width);
          assert.ok(Math.abs(center/dpr-x*390/1600) < 60);
          highlights++;
        }
      });
      assert.ok(highlights > 3 && highlights < lit.length*.08);
    }
  }
});

test("Tide contacts track the displayed wave and send a local ripple through its dots", () => {
  const draw = renderer("tide"), control = renderer("tide");
  const first = draw(0);
  const crest = draw.tide!.contact(0, 300, false)!;
  const landing = crest.height();
  assert.ok(first.some(p => Math.abs(p.x+p.width/2) < .001 && Math.abs(p.y+p.height/2-300-landing) < .001));
  assert.notEqual(crest.height(42), landing);
  draw(3);
  assert.notEqual(crest.height(), landing);
  crest.impact();
  const disturbed = draw(3.2), normal = control(3.2);
  assert.ok(disturbed.some((p, i) => Math.abs(p.y-normal[i].y) > 2 && p.alpha > normal[i].alpha));
  assert.ok(disturbed.every((p, i) => p.x < 125 || p.y === normal[i].y));
  assert.deepEqual(draw(4), control(4));
  const low = draw.tide!.contact(200, 830, true)!;
  assert.ok(low.height() < 0);
  low.impact();
  assert.notDeepEqual(draw(4.1), control(4.1));
  assert.deepEqual(draw(4.25), control(4.25));
  const x = 137;
  const level = draw.tide!.contact(x, 300, false)!.height();
  draw(4.25, 2);
  assert.ok(Math.abs(draw.tide!.contact(x, 300, false)!.height()-level) < .01);
});

test("Embers rise with fainter smoke and stay on the pixel grid after a DPR change", () => {
  const draw = renderer("embers");
  const first = draw(0), retina = draw(0, 2);
  assert.equal(retina.length, first.length);
  // Positions snap to physical pixels, allowing half-CSS-pixel steps on Retina.
  assert.ok(retina.every((p, i) => Number.isInteger(p.x) && Number.isInteger(p.y)
    && Math.abs(p.x - 2 * first[i].x) <= 1 && Math.abs(p.y - 2 * first[i].y) <= 1
    && p.width === 2 * first[i].width && p.height === 2 * first[i].height));
  const { color, glow } = getPreset("embers").layers[0];
  const head = first.findIndex(p => p.palette.has(color) && p.alpha > .3);
  assert.ok(head > 0);
  assert.ok(first[head].palette.has(glow) && first[head].height > first[head].width);
  const trail = first[head - 1];
  assert.deepEqual(trail.palette, new Set([glow]));
  assert.ok(trail.y > first[head].y && trail.alpha > 0 && trail.alpha < first[head].alpha);
  assert.ok(draw(.25)[head].y < first[head].y);
  assert.deepEqual(draw(0), first);
});
