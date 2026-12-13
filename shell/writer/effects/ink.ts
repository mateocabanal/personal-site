import type { Scene, Ledge } from "../../../backgrounds/scene.ts";
import type { TideContact, TideSurface } from "../../../backgrounds/tide.ts";
import { contactFor, glyphSeed } from "../../effects/contact.ts";
import { emberPixels, painterFor, type Glyph } from "../../effects/glyphs.ts";
import { gravity, splash, splashTime } from "../../effects/water.ts";
import type { Layout, Point } from "./geometry.ts";
import type { Edit } from "./rhythm.ts";

type Context = CanvasRenderingContext2D;
interface Flight extends Glyph, Point { start: number; duration: number; reverse: boolean }
interface Drop extends Point { start: number; idle: boolean; water: TideContact; hit?: number }
interface Bead { ledge: Ledge; x: number; edge: number; start: number; mass: number }
const mint = "#b1ffdf";
const idleGather = 1.25;

function dot(g: Context, x: number, y: number, alpha: number, size: number, color: string) {
  g.globalAlpha = alpha;
  g.fillStyle = color;
  g.fillRect(Math.round(x-size/2), Math.round(y-size/2), size, size);
}

// The renderer supplies real impacts, including the wind slant at the ledge.
// Neighboring drops feed a common bead before it rolls off the nearer end.
export class RainBeads {
  private beads: Bead[] = [];
  catch(ledge: Ledge, x: number, time: number) {
    const near = this.beads.find(b => b.ledge.y === ledge.y && Math.abs(b.x-x)<42 && time-b.start<1.1);
    if (near) near.mass = Math.min(3, near.mass+.6);
    else if (this.beads.length < 5) this.beads.push({
      ledge, x, edge: x*2 < ledge.left+ledge.right ? ledge.left : ledge.right, start: time, mass: 1,
    });
  }
  draw(g: Context, time: number, ledges: Ledge[]) {
    this.beads = this.beads.filter(b => {
      if (!ledges.some(l => l.y === b.ledge.y && l.left === b.ledge.left && l.right === b.ledge.right)) return false;
      const age = time-b.start;
      const duration = .55+Math.abs(b.edge-b.x)/130;
      const slide = Math.min(1, Math.max(0, (age-.7)/duration));
      const flight = Math.max(0, age-.7-duration);
      if (flight > .55) return false;
      const x = b.x+(b.edge-b.x)*slide*slide;
      const y = b.ledge.y+gravity*flight*flight/2;
      const size = 1+Math.min(1,age*2)*Math.sqrt(b.mass);
      const alpha = .62*(1-flight/.55);
      dot(g,x,y,alpha,size,"#b8d7e2");
      dot(g,x-1,y-1,alpha,1,"#edffff");
      if (flight) dot(g,x,y-4,alpha*.44,1,"#b8d7e2");
      return true;
    });
  }
}

// One falling bead and one disappearing glyph are enough even during held
// Backspace. Detached copies never replace any characters in CodeMirror.
export class Ink {
  private drop?: Drop;
  private lastDrop?: Point & { time: number };
  private flight?: Flight;
  private nextDrop = 0;
  private nextLetter = 0;
  private pulse?: { start: number; point: Point; reverse: boolean };

  drip(water: TideSurface, source: Point, time: number, idle: boolean) {
    if (time < this.nextDrop || this.drop) return;
    const contact = water.fall(source.x, source.y);
    if (!contact) return;
    this.drop = { ...source, start: time, idle, water: contact };
    if (!idle) this.lastDrop = { ...source, time };
    this.nextDrop = time + (idle ? 8 : 4) + Math.random()*4;
  }

  interruptIdle(time: number) {
    if (this.drop?.idle && time-this.drop.start < idleGather) {
      this.drop = undefined;
      this.nextDrop = time;
    }
  }

  edit(event: Edit, point: Point, scene: Scene, name: string, time: number, layout: Layout) {
    const surface = scene.weather[0]?.tide;
    if (event.kind === "period") {
      if (surface) this.drip(surface, point, time, false);
      return;
    }
    if (event.kind === "undo") {
      const source = this.lastDrop && time-this.lastDrop.time < 4 ? this.lastDrop : point;
      this.drop = this.lastDrop = undefined;
      surface?.contact(source.x, source.y, true)?.impact(.68);
      this.pulse = { start: time, point, reverse: true };
      if (this.flight) {
        const progress = Math.min(1, (time-this.flight.start)/this.flight.duration);
        this.flight.reverse = true;
        this.flight.start = time-(1-progress)*this.flight.duration;
      }
      return;
    }
    if (time < this.nextLetter || !painterFor(name)) return;
    this.nextLetter = time + 1.7 + Math.random()*2.6;
    const seed = glyphSeed(event.char, event.pos);
    const tide = surface?.contact(point.x, point.y, false, Math.sin(seed)*10);
    if (name === "tide" && !tide) return;
    const contact = tide ? undefined : contactFor(name, scene,
      { ...point, width: innerWidth, height: innerHeight }, seed, new Set());
    const pixels = name === "embers" ? emberPixels(event.char, layout.font) : undefined;
    this.flight = { ...point, seed, char: event.char, tide, contact, pixels,
      start: time, duration: tide ? 1.12 : contact?.duration ?? .78, reverse: false };
  }

  save(time: number, point: Point, scene: Scene) {
    this.pulse = { start: time, point, reverse: false };
    scene.weather.forEach(l => l.stir?.(point.x,point.y,true));
    scene.weather[0]?.tide?.contact(point.x,point.y,false)?.impact(.57);
  }

  draw(g: Context, now: number, scene: Scene, name: string, color: string, layout: Layout) {
    const f = this.flight;
    if (f) {
      const u = (now-f.start)/f.duration;
      if (u >= 1 || (f.contact?.precipitation && f.contact.precipitation !== scene.weather[0]?.precipitation)) {
        this.flight = undefined;
      } else {
        g.save();
        g.translate(f.x,f.y);
        g.font = layout.font;
        g.textAlign = "center";
        g.textBaseline = "middle";
        painterFor(name)?.(g,f,f.reverse ? 1-u : u,innerHeight-f.y);
        g.restore();
      }
    }
    const drop = this.drop;
    if (drop) {
      const { x, y, water } = drop;
      const age = now-drop.start;
      const gather = drop.idle ? idleGather : .23;
      const u = Math.min(1, age/gather);
      const fall = Math.max(0, age-gather);
      const dy = 6*u**4 + 18*fall + gravity*fall*fall/2;
      if (dy >= water.height()) drop.hit ??= now;
      if (drop.hit === undefined) {
        const size = 1+2*u;
        dot(g,x,y+dy,.73*u,size,mint);
        dot(g,x-1,y+dy-1,.92*u,1,"#effff6");
        if (!fall) dot(g,x,y+dy*.5,.5*u,1,mint);
        else dot(g,x,y+dy-3,.32*Math.exp(-fall*8),2,mint);
      } else if (now-drop.hit < splashTime) {
        splash(water,(now-drop.hit)/splashTime,x,.5,(dx,d,a,size) => dot(g,x+dx,y+d,a,size,mint));
      } else this.drop = undefined;
    }
    const pulse = this.pulse;
    if (!pulse) return;
    const p = (now-pulse.start)/(pulse.reverse ? .48 : 1.25);
    if (p >= 1) { this.pulse = undefined; return; }
    const { x, y } = pulse.point;
    const r = pulse.reverse ? 65*(1-p)**2 : Math.hypot(innerWidth,innerHeight)*p;
    g.strokeStyle = color;
    g.beginPath();
    g.arc(x,y,r,0,2*Math.PI);
    for (const width of [22, 6, 1]) {
      g.lineWidth = width;
      g.globalAlpha = Math.sin(Math.PI*p)*.25/Math.sqrt(width);
      g.stroke();
    }
  }
}
