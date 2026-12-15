import { armAngle, galaxyProjector, nearPlane, rideArm, streamRadius } from "./galaxy-space.ts";

// The thin midplane resolves into filaments underneath the eye. A looser
// population above and below it gives the arm its volume and distant bend.
const midplane = { start: .635, span: .08, lanes: 6 };
const halo = { start: .38, span: .50, lanes: 3 };
const thinFraction = .65;

export function armDust(count: number, random: () => number, normal: () => number) {
  const dust = new Float32Array(count * 5);
  for (let i = 0; i < dust.length; i += 5) {
    const thin = i < dust.length * thinFraction;
    const { start, span, lanes } = thin ? midplane : halo;
    const spread = random() ** 2;
    dust[i] = start + random() * span;
    dust[i + 1] = normal() * (thin ? .00018 + .002 * spread : .001 + .022 * spread);
    dust[i + 2] = normal() * (thin ? .00003 + .00032 * spread : .00023 + .004 * spread);
    dust[i + 3] = Math.floor(random() * (2 * lanes + 1)) - lanes;
    dust[i + 4] = .13 + random() ** 3 * .87;
  }
  return dust;
}

type Project = ReturnType<typeof galaxyProjector>;
type Paint = (dust: boolean, color: string, x: number, y: number, size: number, alpha: number, range: number) => void;

function dustPoint(project: Project, dust: Float32Array, i: number, r: number, time: number, thin: boolean, arch: boolean) {
  const lane = dust[i + 3];
  const wave = lane * 2.4 + 102 * (r - .68) + .13 * time;
  let angle = armAngle(rideArm, r) + dust[i + 1], z = dust[i + 2];
  if (arch) {
    // Three filaments twist around each other above the eye.
    const curl = 183 * (r - .68) + time * .24 + lane * 2.1;
    angle += -.004 + .006 * Math.cos(curl);
    z = z * 5 + .0048 + .0016 * Math.sin(curl) + .0014 * Math.sin(wave);
  } else if (thin) {
    angle += lane * .004 + .002 * Math.cos(wave);
    z += .00052 * Math.sin(wave);
  } else {
    angle += lane * .010 + .004 * Math.cos(wave);
    z += lane * .0018 + .0014 * Math.sin(wave);
  }
  return project(r * Math.cos(angle), r * Math.sin(angle), z);
}

export function drawArmDust(dust: Float32Array, time: number, project: Project, paint: Paint,
  w: number, h: number, dpr: number, colors: string[][], detail: number, close = detail) {
  const haloStart = 5 * Math.ceil(dust.length * thinFraction / 5);
  for (let i = close ? 0 : haloStart; i < dust.length; i += 5) {
    const thin = i < haloStart;
    const { start, span } = thin ? midplane : halo;
    const r = streamRadius(dust[i], time, start, span);
    const lane = dust[i + 3], light = dust[i + 4];
    const arch = thin && lane <= -4;
    const p = dustPoint(project, dust, i, r, time, thin, arch);
    if (!p || p.x < -36 || p.x > w + 36 || p.y < -36 || p.y > h + 36) continue;
    const fade = Math.min(1, (p.range - nearPlane) / .004, (r - start) / .008, (start + span - r) / .008);
    const diameter = arch ? .009 + light * .026 : thin ? .012 + light * .021 : .026 + light * .037;
    const size = Math.max(.58, Math.min(7, diameter / p.range));
    const color = colors[lane & 1][light > .77 ? 2 : 1];
    const reach = arch ? .052 : thin ? .027 : .13 + .55 * (1 - close);
    const fog = 1 / (1 + (p.range / reach) ** 2);
    const glow = (thin ? close : detail) * fade * fog * (.22 + .68 * light);
    if (glow < 1 / 255) continue;
    const { x, y, range } = p;
    paint(light <= .95, color, x * dpr, y * dpr, size, glow, range);
    // Trace a short exposure along each nearby particle's orbit. The
    // perspective projection naturally shortens these trails in the distance.
    if (thin && range < .025 && light > .28) {
      const prev = streamRadius(dust[i], time - .035, start, span);
      if (prev < r) continue;
      const tail = dustPoint(project, dust, i, prev, time - .035, thin, arch);
      if (!tail) continue;
      const dx = tail.x - x, dy = tail.y - y;
      const strength = glow * Math.min(1, (.025 - range) * 100, (dx * dx + dy * dy) / 36);
      for (let j = 1; j <= 3; j++) {
        const t = j / 3;
        paint(true, color, (x + t * dx) * dpr, (y + t * dy) * dpr, size * (1 - t * .4),
          strength * (1 - t * .8), range + t * (tail.range - range));
      }
    }
  }
}
