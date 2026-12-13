import type { Layer } from "./presets.ts";
import type { Point } from "./types.ts";
import { afterglow, type Glint, type WriterMotion } from "./scene.ts";

const seeds: [number, number, number][] = [];
type Particles = Pick<Layer, "x" | "y" | "rx" | "ry" | "count" | "rotation" | "speed" | "amplitude" | "twinkle" | "twinkleRate">;

export function particlePath(layer: Particles, seconds: number, stars?: Point[], glints?: Glint[], writer?: WriterMotion) {
  const time = seconds * layer.speed;
  const r = layer.rotation * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
  let path = "";
  for (let i = 0; i < layer.count; i++) {
    const [u, v, depth] = seeds[i] ??= [
      (((Math.sin(i * 127.1 + 1) * 43758.5453) % 1 + 1) % 1 - .5) * 2,
      (((Math.sin(i * 311.7 + 3) * 15347.351) % 1 + 1) % 1 - .5) * 2,
      (Math.sin(i * 73.5 + 7) * 31711.7 % 1 + 1) % 1,
    ];
    // A quiet distant field with a handful of faster, nearer points.
    const orbit = time * (.11 + .26*depth);
    const radius = layer.amplitude * (18 + 34*depth);
    const x = u * layer.rx + Math.sin(orbit + i) * radius;
    const y = v * layer.ry + Math.cos(orbit * (.91 + .27*u) + i) * radius;
    let px = layer.x + x*c - y*s, py = layer.y + x*s + y*c;
    if (writer?.focus) {
      const {x, y, strength} = writer.focus;
      const dx = x-px, dy = y-py;
      const pull = strength*.38*Math.max(0, 1-(dx*dx+dy*dy)/115600)**2;
      px += dx*pull;
      py += dy*pull;
    }
    if (stars) {
      const point = stars[i] ??= [0, 0];
      point[0] = px;
      point[1] = py;
    }
    // A few points slowly resolve into tiny four-point glints. Keep the
    // same SVG path for the static first frame, bloom and live star targets.
    const phase = time*layer.twinkleRate*(.73+.55*depth) + i*2.4;
    let light = layer.twinkle*depth*(.5+.5*Math.cos(phase))**12;
    if (writer) light += writer.starlight*depth*(.065+.35*light);
    if (glints) {
      const glint = glints[i] ??= {light:0, lit:-Infinity, time:seconds};
      if (seconds < glint.time) glint.lit = -Infinity;
      glint.time = seconds;
      light = glint.light = Math.max(light, .85*afterglow(seconds-glint.lit));
    }
    const ray = Math.round(light*38)/10;
    path += "M" + px.toFixed(1) + " " + py.toFixed(1);
    path += ray ? `l${ray} 0h-${2*ray}h${ray}v${ray}v-${2*ray}` : "l.1 .1";
  }
  return path;
}
