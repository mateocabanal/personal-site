import assert from "node:assert/strict";
import { test } from "node:test";
import { BUILTINS } from "../backgrounds/presets.ts";
import { commonPrefix, deletion, isCommand } from "../shell/effects/index.ts";
import { glyphSeed } from "../shell/effects/contact.ts";
import { painterFor } from "../shell/effects/glyphs.ts";

test("deletion uses the edited location, including selections and graphemes", () => {
  assert.equal(deletion("book", "bok", 1), "o");
  assert.equal(deletion("book", "bok", 2), "o");
  assert.equal(deletion("echo one two", "echo two", 5), "one ");
  assert.equal(deletion("hello 🍎", "hello ", 6), "🍎");
  assert.equal(deletion("cat", "cat", 2), "");
  assert.equal(deletion("hello", "help", 3), "");
});

test("history leaves stable cells in place without splitting a grapheme", () => {
  assert.equal(commonPrefix("bg tide", "bg terrain"), 4);
  assert.equal(commonPrefix("bg tide", "bg ti"), 5);
  assert.equal(commonPrefix("bg tide", ""), 0);
  assert.equal(commonPrefix("e\u0301", "e"), 0);
  assert.equal(commonPrefix("ls 🍎red", "ls 🍎new"), 5);
  assert.equal(glyphSeed("o", 2), glyphSeed("book"[2], 2));
  assert.notEqual(glyphSeed("o", 1), glyphSeed("o", 2));
});

test("only the regular command line can supply glyphs", () => {
  const field = { type: "text", hidden: false, readOnly: false, form: { hasAttribute: () => false } };
  assert.ok(isCommand({ ...field, value: "pwd" } as unknown as HTMLInputElement));
  assert.ok(!isCommand({ ...field, value: "x".repeat(501) } as unknown as HTMLInputElement));
  for (const mode of [{ type: "password" }, { hidden: true }, { readOnly: true }, { form: { hasAttribute: () => true } }]) {
    const response = { ...field, ...mode, get value() { throw new Error("read a protected field"); } };
    assert.equal(isCommand(response as unknown as HTMLInputElement), false);
  }
});

test("every animated preset draws a distinct, reversible path with bounded opacity", () => {
  const paths = new Set<string>();
  function sample(name: string, u: number) {
    const marks: unknown[] = [];
    function mark(...args: (number | string)[]) {
      assert.ok(g.globalAlpha >= 0 && g.globalAlpha <= 1);
      assert.ok(args.every(a => typeof a === "string" || Number.isFinite(a)));
      marks.push([g.globalAlpha, ...args]);
    }
    const g = {
      globalAlpha: 1, fillRect: mark, fillText: mark, moveTo: mark, lineTo: mark,
      beginPath() {}, ellipse: mark, stroke() {},
    };
    const paint = painterFor(name);
    assert.ok(paint, name);
    const tide = { drift: 7, height: () => 90, impact: () => ({slope:0, radius:60}) };
    paint(g as unknown as CanvasRenderingContext2D, { char: "x", seed: 42, pixels: [{ x: 1, y: 1 }], tide }, u, 90);
    assert.ok(marks.length, name);
    return JSON.stringify(marks);
  }
  for (const [name, preset] of Object.entries(BUILTINS)) {
    if (!preset.layers.length) {
      assert.equal(painterFor(name), undefined);
      continue;
    }
    const times = [0, .23, .5, .82, 1];
    const forward = times.map(u => sample(name, u));
    const backward = times.reverse().map(u => sample(name, u));
    assert.deepEqual(backward.reverse(), forward);
    assert.notEqual(forward[0], forward[2]);
    assert.ok(!paths.has(forward[2]), name);
    paths.add(forward[2]);
  }
  assert.equal(painterFor("constructor"), undefined);
});

test("a falling letter reflects upside down in the local tangent only as it approaches Tide", () => {
  const transforms: number[][] = [];
  const g = {
    fillText() {}, save() {}, restore() {},
    transform(...values: number[]) { transforms.push(values); },
  } as unknown as CanvasRenderingContext2D;
  let slope = .25;
  const tide = {drift:9, height:(x=0) => 120+slope*x, impact:() => ({slope,radius:0})};
  const paint = painterFor("tide")!;
  const glyph = {char:"s", seed:12, tide, landing:.5};
  paint(g,glyph,.15,180);
  assert.equal(transforms.length,0);
  for (slope of [.25,-.2]) {
    paint(g,glyph,.44,180);
    const [, tilt, , vertical, x, y] = transforms.at(-1)!;
    assert.ok(Math.abs(tilt-slope)<1e-9 && vertical<0);
    assert.ok(y>tide.height(x-tide.drift));
  }
  assert.equal(transforms.length,2);
});
