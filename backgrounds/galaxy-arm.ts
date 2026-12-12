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
type Paint = (glyph: string, color: string, x: number, y: number, size: number, alpha: number) => void;

export function drawArmDust(dust: Float32Array, time: number, project: Project, paint: Paint,
  w: number, h: number, dpr: number, colors: string[][], detail: number, close = detail) {
  const haloStart = 5 * Math.ceil(dust.length * thinFraction / 5);
  for (let i = close ? 0 : haloStart; i < dust.length; i += 5) {
    const thin = i < haloStart;
    const { start, span } = thin ? midplane : halo;
    const r = streamRadius(dust[i], time, start, span);
    const lane = dust[i + 3], light = dust[i + 4];
    const wave = lane * 2.4 + 102 * (r - .68) + .13 * time;
    const offset = thin ? lane * .004 + .002 * Math.cos(wave) : lane * .010 + .004 * Math.cos(wave);
    const angle = armAngle(rideArm, r) + dust[i + 1] + offset;
    const z = dust[i + 2] + (thin ? .00052 * Math.sin(wave) : lane * .0018 + .0014 * Math.sin(wave));
    const p = project(r * Math.cos(angle), r * Math.sin(angle), z);
    if (!p || p.x < -36 || p.x > w + 36 || p.y < -36 || p.y > h + 36) continue;
    const fade = Math.min(1, (p.range - nearPlane) / .004, (r - start) / .008, (start + span - r) / .008);
    const size = Math.max(.58, Math.min(7, (thin ? .012 + light * .021 : .026 + light * .037) / p.range));
    const color = colors[lane & 1][light > .77 ? 2 : 1];
    const fog = 1 / (1 + (p.range / (thin ? .027 : .13 + .55 * (1 - close))) ** 2);
    const glyph = light > .96 && !thin ? "glint" : light > .95 ? "+" : "dust";
    const glow = (thin ? close : detail) * fade * fog * (.22 + .68 * light);
    if (glow < 1 / 255) continue;
    const { x, y, range } = p;
    paint(glyph, color, x * dpr, y * dpr, size, glow);
    // Trace a short exposure along each nearby particle's orbit. The
    // perspective projection naturally shortens these trails in the distance.
    if (thin && range < .025 && light > .28) {
      const prev = streamRadius(dust[i], time - .035, start, span);
      if (prev < r) continue;
      const a = armAngle(rideArm, prev) + dust[i + 1] + offset;
      const tail = project(prev * Math.cos(a), prev * Math.sin(a), z);
      if (!tail) continue;
      const dx = tail.x - x, dy = tail.y - y;
      const strength = glow * Math.min(1, (.025 - range) * 100, (dx * dx + dy * dy) / 36);
      for (let j = 1; j <= 3; j++) {
        const t = j / 3;
        paint("dust", color, (x + t * dx) * dpr, (y + t * dy) * dpr, size * (1 - t * .4),
          strength * (1 - t * .8));
      }
    }
  }
}
