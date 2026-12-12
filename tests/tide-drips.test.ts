import assert from "node:assert/strict";
import { test } from "node:test";
import { TideSurface } from "../backgrounds/tide.ts";
import type { SpriteSurface } from "../backgrounds/types.ts";
import { createPromptDrip } from "../shell/effects/drip.ts";
import { splash, splashTime, typedDrop } from "../shell/effects/water.ts";

const swell = (y: number) => ({ fade: .9, z: .4, samples: [{ y },{ y }] });

test("spray keeps its launch slope and the foam stays on both outward and returning crests", () => {
  for (const reverse of [false,true]) {
    const surface = new TideSurface();
    const rows = [{...swell(300), samples:[{y:280},{y:320}]}];
    surface.frame(rows,400,600,0);
    const contact = surface.contact(200,100,reverse)!;
    const wave = contact.impact();
    assert.ok(Math.abs(wave.slope-.1) < 1e-9);
    rows[0].samples.reverse();
    surface.frame(rows,400,600,reverse ? .1 : .385);
    const dots: number[][] = [];
    splash(contact,.5,1,1,(x,y) => dots.push([x,y]));
    assert.ok(Math.abs(wave.slope-.1) < 1e-9);
    assert.equal(wave.radius,45.5);
    assert.equal(dots.length,2);
    for (const [x,y] of dots) {
      assert.equal(Math.abs(x),wave.radius);
      assert.equal(y,contact.height(x));
      assert.equal(surface.displacement(200+x,.4),4.5);
    }
    surface.frame(rows,400,600,0);
    assert.equal(surface.displacement(200,.4),0);
  }
});

test("typed letters drop independently on exactly the first eighth of the random interval", () => {
  const surface = new TideSurface();
  surface.frame([swell(330)], 390, 600, 0);
  const hits = Array.from({length: 256}, (_,i) => !!typedDrop(surface,120,100,i,() => i/256));
  assert.deepEqual(hits, Array.from({length: 256}, (_,i) => i < 32));
  assert.ok(typedDrop(surface,120,100,1,() => 1/8 - Number.EPSILON));
  assert.equal(typedDrop(surface,120,100,1,() => 1/8), undefined);
  assert.equal(typedDrop(surface,120,370,1,() => 0), undefined);
  // Deletion and history still have their original upward arc at the bottom.
  assert.ok(surface.contact(120,370,false)!.height() < 0);
});

test("a drip gets a real downward landing even in a short gap near the bottom", () => {
  const surface = new TideSurface();
  surface.frame([swell(480),swell(570),swell(581),swell(596)], 390, 600, 0);
  assert.equal(surface.fall(100,540)?.height(), 30);
  assert.equal(surface.fall(100,567), undefined);
  const low = typedDrop(surface,100,540,1,() => 0)!;
  const high = typedDrop(surface,100,120,1,() => 0)!;
  assert.ok(low.duration < high.duration);
  for (const drop of [low, high]) {
    assert.ok(Math.abs(drop.duration*(1-drop.landing)-splashTime) < .0001);
  }
});

function setup(t: import("node:test").TestContext, dpr = 1) {
  const active = { left: 24, top: 100, width: 8, height: 16, nodeValue: "visitor@web:~/posts$" };
  const previous = { ...active, top: 24 };
  const forced = { matches: false };
  let reads = 0, reading = false;
  const form = {
    isConnected: true,
    hasAttribute: () => reading,
    querySelector: () => ({ firstChild: active }),
    parentElement: { querySelectorAll: () => [{ firstChild: previous }] },
  } as unknown as HTMLFormElement;
  Object.assign(globalThis, {
    matchMedia: () => forced,
    document: {
      createElement: () => ({ getContext: () => ({fillRect() {}}) }),
      createRange() {
        let label = active, index = -1;
        return {
          setStart(node: typeof active, column: number) { label = node; index = column; },
          setEnd(node: typeof active, column: number) {
            assert.equal(node, label);
            assert.equal(column, index+1);
            assert.ok(column <= "visitor@web".length);
          },
          getBoundingClientRect() {
            reads++;
            return { ...label, left: label.left + index*label.width };
          },
        };
      },
    },
  });
  t.after(() => { Reflect.deleteProperty(globalThis,"document"); Reflect.deleteProperty(globalThis,"matchMedia"); });

  const surface = new TideSurface();
  const rows = [swell(250)];
  const drip = createPromptDrip(form, surface, () => 0);
  function draw(time: number, level = 250) {
    const dots: {x:number; y:number; w:number; h:number}[] = [];
    const ctx: SpriteSurface = {
      globalAlpha: 1, clearRect() {},
      drawImage(_sprite, x, y, w, h) {
        assert.ok(w && w>0 && h && h>0);
        assert.ok(this.globalAlpha >= 0 && this.globalAlpha <= 1);
        dots.push({x: (x+w/2)/dpr, y: (y+h/2)/dpr, w: w/dpr, h: h/dpr});
      },
    };
    rows[0].samples.forEach(p => p.y = level);
    surface.frame(rows,390,600,time);
    drip(ctx,time,{width:390*dpr,height:600*dpr,dpr});
    return dots;
  }
  return { active, forced, surface, draw, reads: () => reads, setReading(on: boolean) { reading = on; } };
}

for (const dpr of [1,2]) test("prompt water pinches free, meets a rising wave and leaves one ripple at "+dpr+"x", t => {
  const { draw, reads, surface, active } = setup(t,dpr);
  const x = active.left + 7.5*active.width; // @
  assert.deepEqual(draw(.9), []);
  assert.equal(reads(), 0);
  draw(1.1);
  const bead = draw(1.9);
  assert.equal(bead[0].x, x);
  assert.ok(bead[0].y > active.top && bead[0].y < active.top+active.height);
  const attached = reads();
  const midair = draw(2.4);
  assert.ok(midair.some(p => p.x === x && p.y > 170 && p.y < 210));
  assert.equal(reads(), attached);
  assert.equal(surface.displacement(x,.4), 0);
  const splash = draw(2.45,205);
  assert.equal(splash[0].y,205);
  const strength = surface.displacement(x,.4);
  assert.ok(strength > 4 && strength < 9);
  draw(2.45,205);
  assert.equal(surface.displacement(x,.4), strength);
  assert.equal(surface.displacement(x+140,.4), 0);
  draw(3.1);
  assert.deepEqual(draw(4),[]);
  assert.equal(surface.displacement(x,.4), 0);
  assert.equal(reads(), attached);
  assert.ok(draw(8).length);
});

test("a submerged prompt falls back to a visible echo and reflow cancels a hanging bead", t => {
  const { active, draw } = setup(t);
  active.top = 552;
  draw(1.1);
  const bead = draw(1.8);
  assert.ok(bead[0].y < 50);
  active.top = 100;
  draw(2.5);
  draw(3.5);
  draw(8.5);
  active.top += 40;
  assert.deepEqual(draw(8.9), []);
});

test("response fields, hidden prompts and forced colors never emit a drop", t => {
  const { draw, reads, active, setReading, forced } = setup(t);
  setReading(true);
  assert.deepEqual(draw(2),[]);
  setReading(false);
  forced.matches = true;
  assert.deepEqual(draw(4),[]);
  assert.equal(reads(), 0);
  forced.matches = false;
  active.width = 0;
  active.nodeValue = "response";
  assert.deepEqual(draw(6,35),[]);
});
