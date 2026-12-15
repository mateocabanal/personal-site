import assert from "node:assert/strict";
import { test } from "node:test";
import { ensureSyntaxTree } from "@codemirror/language";
import { EditorState, type ChangeSpec } from "@codemirror/state";
import type { ViewUpdate } from "@codemirror/view";
import { BUILTINS } from "../backgrounds/presets.ts";
import { createRainLayer } from "../backgrounds/rain.ts";
import type { Scene, WriterMotion } from "../backgrounds/scene.ts";
import { TideSurface } from "../backgrounds/tide.ts";
import { Ink, RainBeads } from "../shell/writer/effects/ink.ts";
import { Rhythm, writingEdit } from "../shell/writer/effects/rhythm.ts";
import { constellation, drawSky } from "../shell/writer/effects/sky.ts";
import { sourceLanguage } from "../shell/writer/language.ts";

test("Writer observes committed edits and keeps multi-cursor, paste, redo and composition quiet", () => {
  const startState = EditorState.create({ doc: "A👩🏽‍💻" });
  const to = startState.doc.length;
  function edit(changes: ChangeSpec, userEvent: string, composing = false) {
    const tr = startState.update({ changes, userEvent });
    return writingEdit({
      startState, state: tr.state, changes: tr.changes, transactions: [tr], view: { composing },
    } as unknown as ViewUpdate);
  }
  const period = { from: to, insert: "." };
  assert.deepEqual(edit(period, "input.type"), { kind: "period", char: ".", pos: to });
  assert.equal(edit({ from: to, insert: "A" }, "input.type"), "type");
  assert.deepEqual(edit({ from: 1, to }, "delete.backward"), { kind: "delete", char: "👩🏽‍💻", pos: 1 });
  assert.deepEqual(edit({ from: 1, to }, "undo"), { kind: "undo", char: "", pos: 0 });
  for (const event of ["input.paste", "input.drop", "input.type.compose", "redo"]) {
    assert.equal(edit(period, event), undefined);
  }
  assert.equal(edit(period, "input.type", true), undefined);
  assert.equal(edit([{ from: 0, insert: "." }, period], "input.type"), undefined);
});

test("typing, rest and Vim commands ease in real time across display rates", () => {
  for (const hz of [30, 60, 120]) {
    const r = new Rhythm();
    for (let i = 0; i < 4*hz; i++) {
      if (i % (hz/10) === 0) r.touch(true);
      r.tick(1/hz, "insert");
    }
    assert.ok(r.pace > 1.1 && r.pace <= 1.13 && r.swell > 1.13 && r.swell <= 1.17);
    assert.equal(r.starlight, 0);
    assert.ok(r.shade > .99);
    for (let i = 0; i < 10*hz; i++) r.tick(1/hz, "normal");
    assert.ok(r.swell < .88 && r.starlight > .97 && r.shade < .01);
    r.touch();
    for (let i = 0; i < 2*hz; i++) r.tick(1/hz, "command");
    assert.ok(r.pace < .5 && r.starlight < .02);
  }
});

test("the sky tracks the Markdown hierarchy and reading position without shifting as text changes", () => {
  // In a browser the view publishes a new state when the parser finishes.
  // Under load the initial 20ms slice may only cover the front matter.
  function outline(state: EditorState) {
    assert.ok(ensureSyntaxTree(state, state.doc.length, 1000));
    return constellation(state.update({}).state);
  }
  const doc = "---\n# Ignore\ntitle: Test\n---\n# First\n\n## Sub\n\n```md\n# Example\n```\n\nLast\n====";
  const state = EditorState.create({ doc, extensions: sourceLanguage });
  const stars = outline(state);
  assert.deepEqual(stars.map(s => s.depth), [1, 2, 1]);
  assert.equal(stars[1].parent, stars[0]);
  assert.equal(stars[2].parent, undefined);
  const after = state.update({ changes: { from: doc.indexOf("First"), insert: "My " } }).state;
  assert.deepEqual(outline(after).map(s => [s.x,s.y]), stars.map(s => [s.x,s.y]));
  const g = { beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, fillRect() {} } as unknown as CanvasRenderingContext2D;
  drawSky(g,stars,stars[1].from,800,600,1,2,0,"green");
  assert.ok(stars[1].light > stars[0].light && stars[0].light > stars[2].light);
  drawSky(g,stars,doc.length,800,600,3,2,0,"green");
  assert.ok(stars[2].light > stars[1].light);
});

test("a period follows the live surface, undo recalls the ripple and an interrupted idle bead never falls", () => {
  const tide = new TideSurface();
  const samples = [{ y: 450 },{ y: 450 }];
  const rows = [{ fade: 1, z: .4, samples }];
  const scene: Scene = { weather: [{ tide, draw() {} }] };
  const ink = new Ink();
  const point = { x: 110, y: 100 };
  const layout = { left: 0, top: 0, width: 400, height: 600, column: { left: 0, width: 400 },
    font: "16px monospace", reading: 0, ledges: [] };
  const g = { fillRect() {} } as unknown as CanvasRenderingContext2D;
  tide.frame(rows,400,600,0);
  ink.drip(tide,point,0,true);
  ink.interruptIdle(.7);
  ink.draw(g,2.2,scene,"tide","green",layout);
  assert.equal(tide.displacement(110,.4),0);
  ink.edit({ kind: "period", char: ".", pos: 2 },point,scene,"tide",3,layout);
  ink.draw(g,3.7,scene,"tide","green",layout);
  assert.equal(tide.displacement(110,.4),0);
  for (const p of samples) p.y = 230;
  tide.frame(rows,400,600,3.75);
  ink.draw(g,3.75,scene,"tide","green",layout);
  assert.ok(tide.displacement(110,.4) > 0);
  tide.frame(rows,400,600,5);
  ink.edit({ kind: "undo", char: "", pos: 0 },{x:300,y:10},scene,"tide",5,layout);
  tide.frame(rows,400,600,5.1);
  assert.ok(tide.displacement(110+45.5,.4) > 0);
  assert.equal(tide.displacement(300,.4),0);
});

test("reflections use the brightest displayed sample in a wave band", () => {
  const tide = new TideSurface();
  const samples = [{ y: 200, shine: .1, screenX: 10 }, { y: 193, shine: .5, screenX: 18 }];
  tide.frame([{ fade: .8, z: .3, samples }],400,600,0);
  const lights: number[][] = [];
  tide.reflections((...point) => lights.push(point));
  assert.deepEqual(lights, [[18,193,3]]);
});

test("the foreground rain catches real drops once on the nearest Writer ledge", t => {
  Object.assign(globalThis, { document: { createElement: () => ({ getContext: () => ({ fillRect() {} }) }) } });
  t.after(() => { Reflect.deleteProperty(globalThis, "document"); });
  const layer = BUILTINS.rain.layers.at(-1)!;
  const rain = createRainLayer(layer);
  const hits = new Set<string>();
  const writer: WriterMotion = {
    pace: 1, swell: 1, starlight: 0, frame() {},
    // Include the 20px of overscan on each side so wind cannot carry a
    // drop around the upper ledge on its way to the lower one.
    ledges: [{ left: -24, right: 824, y: 340 }, { left: -24, right: 824, y: 105 }],
    catchDrop(ledge,x) {
      assert.ok(x >= -20 && x <= 820);
      assert.equal(ledge.y,105);
      assert.ok(!hits.has(x+"@"+ledge.y));
      hits.add(x+"@"+ledge.y);
    },
  };
  const ctx = { globalAlpha: 1, clearRect() {}, drawImage() {}, mark() {} };
  const scene = { weather: [rain], writer };
  for (let i=0; i<120; i++) rain.draw(ctx,layer,i/60,{width:800,height:600,dpr:1},scene);
  assert.ok(hits.size > 0);
});

test("beads roll off the near end of a rule and disappear when the rule scrolls away", () => {
  const ledge = { left: 80, right: 320, y: 140 };
  const rain = new RainBeads();
  const dots: number[][] = [];
  const g = { fillRect(x: number, y: number) { dots.push([x,y]); } } as unknown as CanvasRenderingContext2D;
  rain.catch(ledge,106,0);
  rain.catch(ledge,111,.2);
  rain.draw(g,1.65,[ledge]);
  assert.equal(dots.length,3);
  assert.ok(Math.abs(dots[0][0]-ledge.left) < 2 && dots[0][1] > ledge.y);
  rain.draw(g,1.7,[]);
  assert.equal(dots.length,3);
});
