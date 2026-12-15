import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { particlePath } from "../backgrounds/particles.ts";
import { BUILTINS } from "../backgrounds/presets.ts";
import { frontAt, iceHop } from "../backgrounds/fronts.ts";
import type { Scene } from "../backgrounds/scene.ts";
import type { Point, SceneSurface } from "../backgrounds/types.ts";
import { createWeatherLayer } from "../backgrounds/weather.ts";
import { contactFor } from "../shell/effects/contact.ts";

// Exercise the actual renderer projections on the common WebGPU/2D surface.
before(() => {
  const ctx = {
    fillRect() {}, fillText() {}, scale() {}, drawImage() {},
    measureText() { return { actualBoundingBoxAscent: 4, actualBoundingBoxDescent: 2 }; },
  };
  Object.assign(globalThis, { document: { createElement: () => ({ getContext: () => ctx }) } });
});
after(() => { Reflect.deleteProperty(globalThis, "document"); });

const view = { width: 800, height: 600, x: 350, y: 300 };
function weather(name: "rain" | "matrix" | "galaxy" | "embers", dpr: number, viewport: Pick<typeof view,"width"|"height"> = view) {
  const { layers } = BUILTINS[name];
  const scene: Scene = { weather: layers.map(createWeatherLayer) };
  const metrics = { width: viewport.width*dpr, height: viewport.height*dpr, dpr };
  function render(t: number) {
    const marks: { x: number; y: number; alpha: number; width: number; height: number }[] = [];
    const surface: SceneSurface = {
      globalAlpha: 1, clearRect() {},
      mark({x, y, width, height, light}) {
        assert.ok(light >= 0 && light <= 1);
        marks.push({ x:x/dpr, y:y/dpr, alpha:light, width:width/dpr, height:height/dpr });
      },
      drawImage(sprite, sx, sy, sw = sprite.width, sh = sprite.height,
        x: number = sx, y: number = sy, w: number = sw, h: number = sh) {
        assert.ok(this.globalAlpha >= 0 && this.globalAlpha <= 1);
        marks.push({ x: (x+w/2)/dpr, y: (y+h/2)/dpr, alpha: this.globalAlpha, width:w/dpr, height:h/dpr });
      },
    };
    scene.weather.forEach((layer, i) => layer.draw(surface, layers[i], t, metrics));
    return marks;
  }
  return { scene, render };
}

function flurry(dpr: number) {
  const {scene, render} = weather("rain", dpr);
  const layer = scene.weather.find(l => l.stir)!;
  return {scene, layer, render: (time: number) => render(60+time)};
}

test("Tide recalls follow moving stars on a non-16:10 screen", () => {
  const stars: Point[] = [];
  const scene = { stars, weather: [] };
  const [sky] = BUILTINS.tide.layers;
  particlePath(sky, 0, stars);
  const contact = contactFor("tide", scene, view, 42, new Set(), true)!;
  const [x, y] = contact.position();
  const path = particlePath(sky, .55, stars);
  const [u, v] = contact.position();
  assert.ok(x !== u && y !== v);
  assert.ok(path.includes("M"+((view.x+u)*2).toFixed(1)+" "+((view.y+v)/.6).toFixed(1)+"l"));
});

test("history briefly lights just its source star and the same glint used by the water", () => {
  const sky = BUILTINS.tide.layers[0];
  const scene: Scene = {stars:[],glints:[],weather:[]};
  const draw = (t: number) => particlePath(sky,t,scene.stars,scene.glints);
  const dark = draw(1);
  const recall = contactFor("tide",scene,view,42,new Set(),true)!;
  const [dx,dy] = recall.position();
  recall.impact!();
  assert.notEqual(draw(1),dark);
  const glints = scene.glints!;
  assert.equal(glints.filter(g => g.lit === 1).length,1);
  const i = glints.findIndex(g => g.light === .85);
  assert.ok(i>=0);
  assert.ok(Math.abs(scene.stars![i][0]*view.width/1600-view.x-dx) < 1e-9);
  assert.ok(Math.abs(scene.stars![i][1]*view.height/1000-view.y-dy) < 1e-9);
  assert.equal(draw(1.6),particlePath(sky,1.6));
  recall.impact!();
  assert.equal(glints[i].lit,1);
  assert.equal(draw(.9),particlePath(sky,.9));
});

test("each windblown raindrop is one moving mark with fractional frame positions", () => {
  for (const dpr of [1, 2]) {
    const { scene, render } = weather("rain", dpr);
    render(2);
    const drops = scene.weather.filter(layer => !layer.stir).map(layer => layer.tracks!.find(p =>
      p.sprite && p.x > 80 && p.x < 720 && p.y > 120 && p.y < 440)!);
    assert.equal(drops.length, 3);
    let t = 2;
    for (const hz of [60, 120, 144, 240]) {
      const before = drops.map(({x,y}) => ({x,y}));
      const marks = render(t += 1/hz);
      drops.forEach((p, i) => {
        assert.ok(p.sprite && p.dpr === dpr);
        const distance = p.speed/hz;
        assert.ok(Math.abs(p.y-before[i].y-distance) < 1e-6);
        assert.ok(Math.abs(p.x-before[i].x-distance*p.slope) < 1e-6);
        assert.ok(marks.some(m => Math.hypot(m.x-p.x, m.y-p.y) < 1e-6));
        assert.ok(!marks.some(m => Math.hypot(m.x-p.x+p.pitch*p.slope, m.y-p.y+p.pitch) < 1e-6));
      });
    }
  }
});

test("Rain cycles one weather type at a time, including impacts and delayed command recalls", () => {
  const {scene, render} = weather("rain", 1);
  const kinds = new Set<string>();
  const alphabet = { rain:"|!1/\\:;,", hail:"o", sleet:"'`", snow:"" };
  function frame(time: number) {
    const marks = render(time);
    const {kind} = frontAt(time);
    for (const l of scene.weather) {
      assert.equal(l.precipitation, kind);
      for (const p of l.tracks!) {
        if (!p.sprite) continue;
        assert.ok(kind === "snow" ? !p.char : !!p.char && alphabet[kind].includes(p.char));
        kinds.add(kind);
      }
    }
    // Neither puddle dashes nor spray can survive a change in precipitation.
    if (kind !== "rain") assert.ok(marks.every(m => m.height > 1));
    for (const recall of [true,false]) {
      assert.equal(contactFor("rain",scene,view,7,new Set(),recall,.08)?.precipitation, kind);
    }
    return marks;
  }
  for (let t = 0; t < 150;) {
    const phase = frontAt(t);
    frame((t+phase.end)/2);
    for (let i=-60; i<=60; i++) {
      const marks = frame(phase.end+i/120);
      if (i===0) assert.equal(marks.length,0);
    }
    t = phase.end;
  }
  assert.deepEqual(kinds, new Set(["rain","sleet","snow","hail"]));
  assert.deepEqual(frame(14), weather("rain",1).render(14));
});

test("a passing shower varies the number of real drops and the activity on the ground", () => {
  const {scene, render} = weather("rain", 2);
  const samples = (start: number) => {
    let drops = 0, rings = 0, size = 0, speed = 0;
    for (let frame=0; frame<24; frame++) {
      const marks = render(start+frame/12);
      for (const p of scene.weather.flatMap(layer => layer.tracks!)) {
        if (!p.sprite) continue;
        drops++;
        size += p.size;
        speed += p.speed;
      }
      for (const m of marks) if (m.height === 1 && m.width > 4) {
        assert.ok(m.y > view.height*.75);
        rings++;
      }
    }
    return {drops, rings, size:size/drops, speed:speed/drops};
  };
  const light = samples(5), heavy = samples(13);
  assert.ok(light.drops > 0 && heavy.drops > light.drops*2.5);
  assert.ok(heavy.size > light.size && heavy.speed > light.speed);
  assert.ok(heavy.rings > light.rings*2);
});

test("the front plane splashes at the banner and a clear cannot resurrect a spent drop", () => {
  const {scene, render} = weather("rain",1);
  const near = scene.weather.at(-1)!;
  near.ledge = {left:0,right:800,y:100};
  for (let i=0; i<30; i++) {
    const t = 12+i/10;
    render(t);
    const p = near.tracks!.find(p => p.sprite && p.landingY === 100 && p.y > 0 && p.y < 90 && p.x > 60 && p.x < 740);
    if (!p) continue;
    const x = p.x+(100-p.y)*p.slope;
    const landing = t+(100-p.y)/p.speed;
    const marks = render(landing+.08);
    // One-pixel spray is centered on physical pixel centers.
    assert.ok(marks.some(m => Math.abs(m.x-x)<=.5 && Math.abs(m.y-100)<=.5 && m.height===1 && m.width>=3));
    assert.equal(p.sprite, undefined);
    near.ledge = undefined;
    render(landing+.14);
    assert.equal(p.sprite, undefined);
    return;
  }
  assert.fail("no approaching banner hit");
});

test("hail loses height after the first rebound while sleet stops after a single skip", () => {
  const hop = (t:number) => iceHop(true,t/1.52,1,.2,.3);
  assert.ok(hop(.5).y < -10);
  assert.ok(hop(1).y === 0);
  assert.ok(hop(1.26).y < 0 && -hop(1.26).y < -hop(.5).y*.3);
  assert.ok(hop(1.26).x > hop(1).x);
  assert.equal(hop(1.52).alpha,0);
  assert.ok(iceHop(false,.5,1,.2,.3).y > -5);
  assert.equal(iceHop(false,1,1,.2,.3).alpha,0);
});

test("Matrix emits light with multiple intensities and sizes without pre-rendering letters", () => {
  const layer = BUILTINS.matrix.layers[1];
  const sizes = new Set<number>(), lights = new Set<number>();
  createWeatherLayer(layer).draw({
    globalAlpha: 1, clearRect() {},
    drawImage() { assert.fail("unexpected sprite"); },
    mark({x, y, color, width, height, light}) {
      assert.equal(color, layer.color);
      assert.ok(Number.isFinite(x+y) && width > 0 && width < height);
      assert.ok(light > 0 && light <= 1);
      sizes.add(width);
      lights.add(light);
    },
  }, layer, 0, { width: 1320, height: 840, dpr: 1 });
  assert.ok(sizes.size > 2);
  assert.ok(lights.size > 50);
});

test("Matrix lights the next fixed row gradually, even with glyph cycling disabled", () => {
  const layer = { ...BUILTINS.matrix.layers[1], count: 1, twinkle: 0, rx: 100 };
  const stream = createWeatherLayer(layer);
  function frame(t: number) {
    const ink = new Map<number, number>();
    stream.draw({
      globalAlpha: 1, clearRect() {},
      drawImage() { assert.fail("unexpected sprite"); },
      mark({y, light}) {
        ink.set(Math.round(y), light);
      },
    }, layer, t, {width:1600, height:1000, dpr:1});
    return ink;
  }
  frame(0);
  const p = stream.tracks![0];
  const t = (400-p.y)/p.speed;
  // Start between arbitrary rows and sample two complete cell intervals.
  const frames = Array.from({length: 17}, (_,i) => frame(t+i*p.pitch/(8*p.speed)));
  const current = Math.max(...frames[0].keys()), upcoming = Math.max(...frames[8].keys());
  assert.ok(Math.abs(upcoming-current-p.pitch) < 1);
  assert.ok(!frames[0].has(upcoming));
  const transfer = frames.filter((frame,i) => i > 0 &&
    frame.get(upcoming)! > (frames[i-1].get(upcoming) ?? 0) &&
    frame.get(current)! < frames[i-1].get(current)!);
  assert.ok(transfer.length >= 6);
});

test("portrait weather reduces stream density and keeps near raindrops small", () => {
  for (const theme of ["rain", "matrix"] as const) {
    const desktop = weather(theme, 1, {width:1440, height:900});
    const phone = weather(theme, 2, {width:390, height:844});
    desktop.render(0);
    phone.render(0);
    for (const [i,layer] of phone.scene.weather.entries()) {
      const drops = layer.tracks!, full = desktop.scene.weather[i].tracks!;
      if (layer.stir) {
        assert.equal(full.length+drops.length, 0);
        continue;
      }
      assert.ok(drops.length > 0 && drops.length <= full.length/2);
      if (theme === "rain") {
        assert.ok(Math.max(...full.map(p => p.size)) <= 22);
        assert.ok(Math.max(...drops.map(p => p.size)) <= 18);
      }
    }
  }
});

test("rain and matrix intercept real stream cells and only light their own stream", () => {
  for (const name of ["rain","matrix"] as const) {
    const { scene, render } = weather(name, 2);
    const signs = new Set<number>();
    let hits = 0;
    for (const t of [0,2,4,6,8,10,12,14]) {
      render(t);
      const target = contactFor(name, scene, view, 7, new Set())!;
      const p = target.particle!;
      const [x,y] = target.position();
      signs.add(Math.sign(p.slope));
      const j = (p.y-view.y-y)/p.pitch;
      assert.ok(Math.abs(j-Math.round(j)) < 1e-6);
      assert.ok(Math.abs(x-(p.x-view.x)-(p.cellX!(Math.round(j))-p.cellX!(0))*p.scaleX) < .001);
      const arrival = t+.68*target.duration!;
      const plain = render(arrival);
      if (name === "rain") assert.ok(Math.hypot(p.x-view.x-x,p.y-view.y-y) < 1e-6);
      target.impact!();
      if (p.lit !== arrival) continue;
      const bright = render(arrival);
      assert.ok(bright.some((m,i) => m.alpha > plain[i].alpha));
      assert.equal(scene.weather.flatMap(l => l.tracks!).filter(q => q.lit === arrival).length, 1);
      render(arrival+.1);
      target.impact!();
      assert.equal(p.lit, arrival);
      hits++;
    }
    assert.ok(hits >= 4, name+" hits: "+hits);
    assert.deepEqual(signs, new Set(name === "rain" ? [-1,1] : [0]));
  }
});

test("a galaxy handoff lights a moving star and decays back to the original scene", () => {
  const { scene, render } = weather("galaxy", 2);
  const marks = render(1);
  const target = contactFor("galaxy", scene, view, 23, new Set())!;
  const [dx, dy] = target.position();
  assert.ok(marks.some(m => m.x === view.x+dx && m.y === view.y+dy));
  target.impact!();
  target.impact!();
  assert.equal(target.disk!.pulses.length, 1);
  const excited = render(1);
  assert.ok(excited.some((m,i) => m.alpha > marks[i].alpha));
  const moved = render(1.2);
  const [u, v] = target.position();
  assert.ok(u !== dx || v !== dy);
  assert.ok(moved.some(m => Math.hypot(m.x-view.x-u, m.y-view.y-v) < 1e-6));
  render(1.6);
  assert.equal(target.disk!.pulses.length, 0);
  assert.deepEqual(render(1), marks);
});

test("snow tracks match rotating sprites and glints expire after a prompt edit", () => {
  const { scene, render } = flurry(2);
  render(2);
  const target = contactFor("rain", scene, view, 42, new Set())!;
  assert.equal(target.precipitation, "snow");
  assert.ok(target.particle?.sprite);
  const [x,y] = target.position();
  const plain = render(2.25);
  const [dx,dy] = target.position();
  assert.ok(dy > y && dx !== x);
  assert.ok(plain.some(m => Math.abs(m.x-view.x-dx) <= .25 && Math.abs(m.y-view.y-dy) <= .25));
  target.impact!();
  assert.equal(target.particle.lit, 62.25);
  assert.ok(render(2.25).length > plain.length);
  const control = flurry(2);
  assert.deepEqual(render(2.8), control.render(2.8));
});

test("a flake crossing the real banner leaves powder there until the banner clears", () => {
  const {layer,render} = flurry(1);
  render(0);
  const flake = layer.tracks!.find(p => p.sprite && p.size>=5 && p.x>40 && p.x<760 && p.y>30 && p.y<240)!;
  assert.ok(flake);
  const y = flake.y+flake.size/2+.5;
  const x = flake.x;
  layer.ledge = {left:x-30,right:x+30,y};
  const nearby = (t: number) => render(t).filter(m =>
    Math.abs(m.x-x)<10 && Math.abs(m.y-y)<=.501 && m.width===5);
  assert.ok(nearby(.05).length>=3);
  assert.equal(flake.sprite,undefined);
  layer.ledge = undefined;
  assert.equal(nearby(.06).length,0);
  assert.equal(flake.sprite,undefined);
});

test("typing only stirs local snow, clear reaches farther, and neither changes the next fall", () => {
  const { layer:snow, render } = flurry(1);
  const control = flurry(1);
  assert.deepEqual(render(0), control.render(0));
  snow.stir!(view.x, view.y);
  render(.3);
  control.render(.3);
  function changed() {
    return snow.tracks!.filter((p,i) => p.sprite && p.y !== control.layer.tracks![i].y);
  }
  assert.ok(changed().length > 0);
  assert.ok(changed().every(p => Math.hypot(p.x-view.x,p.y-view.y) < 160));
  assert.deepEqual(render(1), control.render(1));
  snow.stir!(view.x, view.y, true);
  render(1.3);
  control.render(1.3);
  assert.ok(changed().some(p => Math.hypot(p.x-view.x,p.y-view.y) > 240));
  assert.deepEqual(render(2), control.render(2));
});

test("rapid typing eases flakes aside without a jump, flash or extra particles", () => {
  const snow = flurry(2), control = flurry(2);
  const {layer} = snow;
  let peak = 0;
  for (let i = 0; i <= 120; i++) {
    const time = i/120;
    const frame = snow.render(time), plain = control.render(time);
    assert.deepEqual(frame.map(m => m.alpha), plain.map(m => m.alpha));
    if (i%6 === 0) {
      layer.stir!(view.x+i, view.y);
      assert.deepEqual(snow.render(time), frame);
    }
    layer.tracks!.forEach((p, j) => {
      const q = control.layer.tracks![j];
      if (p.sprite && q.sprite) peak = Math.max(peak, Math.hypot(p.x-q.x, p.y-q.y));
    });
  }
  assert.ok(peak > .5 && peak < 10, "peak deflection: "+peak);
  assert.deepEqual(snow.render(2), control.render(2));
});

test("embers share the real cinder sprite and follow it through the handoff", () => {
  const { scene, render } = weather("embers", 2);
  render(2);
  const target = contactFor("embers", scene, view, 4, new Set())!;
  assert.ok(target.particle?.sprite);
  const start = target.position();
  const marks = render(2.2);
  const [dx,dy] = target.position();
  assert.ok(dy < start[1]);
  assert.ok(marks.some(m => Math.abs(m.x-view.x-dx) <= .25 && Math.abs(m.y-view.y-dy) <= .25));
  target.impact!();
  const lit = render(2.2);
  assert.equal(lit.filter((m,i) => m.alpha > marks[i].alpha).length, 1);
  const control = weather("embers", 2);
  const trail = control.render(2.55);
  assert.ok(render(2.55).filter((m,i) => m.alpha > trail[i].alpha).length > 1);
});
