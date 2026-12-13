import type { Scene } from "./scene.ts";

// Each live renderer owns its own water. Coordinates here are CSS pixels,
// including when the backing canvas is scaled or running on WebGPU.
type Row = { fade: number; z: number; samples: { y: number; shine?: number; screenX?: number }[] };
type Ripple = {
  x: number; z: number; start: number; reverse: boolean; strength: number;
  slope: number; radius: number; lift: number;
};

// Advance once per ripple. The foam tips, the spray and every displaced
// dot must agree on the same crest, including during a reverse splash.
function advance(p: Ripple, time: number) {
  const age = (time-p.start)/(p.reverse ? .2 : .77);
  const u = Math.max(0, Math.min(1, p.reverse ? 1-age : age));
  p.radius = 91*u;
  p.lift = p.strength*9*(1-u)*(p.reverse ? Math.min(1,u*5) : 1);
  return age < 1;
}

export class TideSurface {
  phase = 0;
  private rows: Row[] = [];
  private width = 0;
  private height = 0;
  private time = 0;
  private waves: Ripple[] = [];

  frame(rows: Row[], width: number, height: number, time: number) {
    if (this.rows !== rows || this.height !== height || time < this.time) this.waves.length = 0;
    this.rows = rows;
    this.width = width;
    this.height = height;
    this.time = time;
    if (this.waves.length) {
      this.waves = this.waves.filter(p => advance(p,time));
    }
  }

  // Interpolate the actual displayed dots, including deformation from any
  // earlier impacts. Adjacent depth rows have different horizontal spacing.
  heightAt(x: number, row: number) {
    const samples = this.rows[row].samples;
    const column = Math.min(1, Math.max(0, x / this.width)) * (samples.length-1);
    const left = Math.floor(column);
    const a = samples[left].y, b = samples[Math.ceil(column)].y;
    return a + (column-left)*(b-a);
  }

  // Pick the brightest reflected star in a few depth bands, after wave
  // displacement. Writer samples this at a lower rate than the water.
  reflections(light: (x: number, y: number, span: number) => void) {
    for (let i = 0; i < this.rows.length; i += Math.ceil(this.rows.length/5)) {
      let best: Row["samples"][number] | undefined;
      for (const point of this.rows[i].samples) {
        if ((point.shine ?? 0) > (best?.shine ?? .055)) best = point;
      }
      if (best?.screenX !== undefined) light(best.screenX, best.y, 3);
    }
  }

  // Drips need a crest below the source. Keep the fall visible even
  // when there is only a little room at the bottom of the terminal.
  fall(x: number, from: number, drift = 0) {
    const clearance = Math.max(22, Math.min(42, (this.height-from-14)*.65));
    return this.contact(x, from, false, drift, clearance);
  }

  contact(x: number, from: number, reverse: boolean, drift = 0, clearance?: number): TideContact | undefined {
    x += drift;
    // Find the first visible swell below the cursor. When the prompt is at
    // the bottom, toss the letter up to the nearest unobscured row instead.
    let row = -1, nearest = Infinity;
    for (let i = 0; i < this.rows.length; i++) {
      if (this.rows[i].fade < .55) continue;
      const y = this.heightAt(x, i);
      if (y > this.height - 14) continue;
      if (clearance !== undefined && y < from + clearance) continue;
      const score = y >= from + (clearance ?? 28) ? y - from : this.height + Math.abs(y - (from - 32));
      if (score < nearest) { nearest = score; row = i; }
    }
    if (row < 0) return;
    let hit: Ripple | undefined;
    const height = (dx = 0) => this.heightAt(x + dx, row) - from;
    return {
      drift, height,
      impact: (strength = 1) => {
        if (hit) return hit;
        // Capture the launch normal before this impact bends the surface.
        const slope = (height(8)-height(-8))/16;
        hit = { x, z:this.rows[row].z, start:this.time, reverse, strength, slope, radius:0, lift:0 };
        advance(hit,this.time);
        // A recalled word or held Backspace can excite many neighboring dots.
        if (this.waves.length >= 8) this.waves.shift();
        this.waves.push(hit);
        return hit;
      },
    };
  }

  // A traveling crest with a trailing trough. Propagate in the surface's
  // depth coordinates so the ring bends over, and actually moves, the waves.
  displacement(x: number, z: number) {
    let sum = 0;
    for (const p of this.waves) {
      const dx = x-p.x, dz = (z-p.z)*this.height*1.04;
      if (Math.abs(dx) > 112 || Math.abs(dz) > 112) continue;
      const d = (Math.sqrt(dx*dx + dz*dz) - p.radius)/9;
      if (Math.abs(d) > 3) continue;
      sum += p.lift*(1-d*d)*Math.exp(-.5*d*d);
    }
    return Math.max(-10, Math.min(12, sum));
  }
}

export interface TideContact {
  drift: number;
  height(dx?: number): number;
  impact(strength?: number): Readonly<Pick<Ripple, "slope" | "radius">>;
}

// Higher stars reflect nearer the viewer. Project only the glints that
// reach this row, then bend them around the actual, ripple-displaced dots.
export function reflectSky(samples: {screenX:number; y:number; shine:number}[], z: number,
  horizon: number, scene: Scene, brightness: number) {
  const { stars, glints } = scene;
  if (!stars || !glints || samples.length < 3) return;
  const last = samples.length-1, step = samples[1].screenX;
  const radius = 10+11*z, bend = 23+24*z;
  for (let i=0; i<stars.length; i++) {
    const light = glints[i].light-.012;
    if (!(light > 0)) continue;
    const [x,y] = stars[i];
    if (x < 0 || x > 1600 || y < 0 || y >= horizon) continue;
    const depth = .075+.75*(1-y/horizon);
    const dz = (z-depth)/(.12+.16*depth);
    if (Math.abs(dz) >= 1) continue;
    const center = x/1600*samples[last].screenX;
    const first = Math.max(1, Math.ceil((center-radius-bend)/step));
    const end = Math.min(last-1, Math.floor((center+radius+bend)/step));
    const intensity = light*brightness*(1-dz*dz)**2;
    for (let j=first; j<=end; j++) {
      const slope = (samples[j+1].y-samples[j-1].y)/(2*step);
      const dx = (samples[j].screenX-center+bend*slope)/radius;
      if (Math.abs(dx) < 1) samples[j].shine += intensity*(1-dx*dx)**2;
    }
  }
}
