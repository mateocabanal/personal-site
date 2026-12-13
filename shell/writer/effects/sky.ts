import { syntaxTree } from "@codemirror/language";
import type { EditorState } from "@codemirror/state";
import type { Scene } from "../../../backgrounds/scene.ts";
import type { Point } from "./geometry.ts";
import { easeTo } from "./rhythm.ts";

interface Star extends Point {
  from: number;
  depth: number;
  parent?: Star;
  light: number;
}
const tau = Math.PI*2;
const fraction = (v: number) => v-Math.floor(v);

// Use Markdown's syntax tree so front matter, code examples and literal '#'
// in the prose never become stars. Use outline order for stable positions
// while the author types or renames a heading.
export function constellation(state: EditorState) {
  const stars: Star[] = [], stack: Star[] = [];
  const tree = syntaxTree(state);
  if (tree.topNode.name !== "Document") return stars;
  tree.iterate({
    enter({ name, from }) {
      if (name === "FencedCode" || name === "Frontmatter") return false;
      if (!/^(ATX|Setext)Heading[1-6]$/.test(name)) return;
      const depth = Number(name.at(-1));
      while (stack.length && stack.at(-1)!.depth >= depth) stack.pop();
      const parent = stack.at(-1);
      const i = stars.length;
      const angle = tau*(i*.618 + depth*.287);
      const radius = .05 + .045*fraction(i*.53);
      const x = parent ? parent.x+radius*Math.cos(angle) : .1+.8*fraction(.76+i*.382);
      const y = parent ? parent.y+radius*Math.sin(angle)*1.5 : .08+.32*fraction(.41+i*.293);
      const star = { from, depth, parent, light: 0,
        x: Math.min(.97, Math.max(.03, x)), y: Math.min(.53, Math.max(.045, y)) };
      stack.push(star);
      stars.push(star);
      return false;
    },
  });
  return stars;
}

export function drawSky(g: CanvasRenderingContext2D, stars: Star[], position: number,
  width: number, height: number, time: number, dt: number, idle: number, color: string) {
  if (!stars.length) return;
  let active = 0, limit = stars.length;
  while (active+1 < limit) {
    const mid = (active+limit) >> 1;
    if (stars[mid].from <= position) active = mid;
    else limit = mid;
  }
  const selected = stars[active];
  // Bound the amount of light in a book-length outline.
  const start = Math.max(0, Math.min(stars.length-52, active-26));
  const end = Math.min(stars.length, start+52);
  g.strokeStyle = g.fillStyle = color;
  g.lineWidth = .7;
  for (let i = start; i < end; i++) {
    const star = stars[i];
    const level = star === selected ? 1 : star.parent === selected || star === selected.parent ? .45 : 0;
    star.light = easeTo(star.light, level, dt, .7);
    const x = Math.round(star.x*width), y = Math.round(star.y*height);
    if (star.parent) {
      g.globalAlpha = .076 + .09*star.light + .04*idle;
      g.beginPath();
      g.moveTo(star.parent.x*width, star.parent.y*height);
      g.lineTo(x,y);
      g.stroke();
    }
    const pulse = .5+.5*Math.sin(.85*time+i*7);
    const size = Math.max(1, 2.35-.35*star.depth);
    g.globalAlpha = .22+.14*idle+.062*pulse+.37*star.light;
    g.fillRect(x,y,size,size);
    const ray = (1.8+2*pulse)*star.light;
    if (ray > .35) {
      g.globalAlpha *= .55;
      g.fillRect(x-ray,y,2*ray+1,1);
      g.fillRect(x,y-ray,1,2*ray+1);
    }
    g.globalAlpha = .035+.042*star.light;
    g.fillRect(x-2,y-2,5,5);
  }
}

// Illuminate actual glyphs without decorating the document or changing
// selection, undo history or line metrics. The halo works without Highlight.
export function lightText(content: HTMLElement, scene: Scene, width: number, height: number) {
  if (!document.caretPositionFromPoint || !CSS.highlights || typeof Highlight === "undefined") return;
  const ranges = new Highlight();
  let attempts = 0;
  function illuminate(x: number, y: number, span: number) {
    if (ranges.size >= 6 || x < 0 || y < 0 || x > width || y > height || ++attempts > 12) return;
    const hit = document.caretPositionFromPoint(x,y);
    if (!hit || !(hit.offsetNode instanceof Text) || !content.contains(hit.offsetNode)) return;
    const text = hit.offsetNode;
    const range = document.createRange();
    range.setStart(text, Math.max(0, hit.offset-span));
    range.setEnd(text, Math.min(text.length, hit.offset+span));
    const rect = range.getBoundingClientRect();
    if (rect.width && x >= rect.left && x <= rect.right && y >= rect.top-3 && y <= rect.bottom+3) ranges.add(range);
  }
  const { stars, glints } = scene;
  if (stars && glints) {
    for (let i=0; i<stars.length; i++) {
      if (glints[i].light > .31) illuminate(stars[i][0]*width/1600, stars[i][1]*height/1000, 1);
    }
  }
  scene.weather[0]?.tide?.reflections(illuminate);
  if (ranges.size) CSS.highlights.set("writer-glint", ranges);
  else CSS.highlights.delete("writer-glint");
}
