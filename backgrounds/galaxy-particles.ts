import { armAngle } from "./galaxy-space.ts";
import { armDust } from "./galaxy-arm.ts";

const TAU = Math.PI * 2;
export const bulge = -2;
const disk = -1;

// Each star has xyz, luminosity and an accent flag. A separate stream
// stores radius, angular scatter (or orbit rate) and arm or population ID.
export function galaxyParticles(count = 25000, seed = 42) {
  const rnd = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const normal = () => Math.sqrt(-2 * Math.log(Math.max(1e-8, rnd()))) * Math.cos(TAU * rnd());
  const stars = new Float32Array(count * 5),
    arms = new Float32Array(count * 3),
    stream = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const k = i * 5,
      kind = rnd();
    let x, y, z, r, light, accent;
    if (kind < 0.12) {
      const radius = 0.014 + 0.139 * rnd() ** 1.8;
      x = normal() * radius;
      y = normal() * radius;
      z = normal() * radius * 0.94;
      light = 0.26 + 0.66 * rnd() ** 2;
      accent = rnd() < 0.075;
    } else if (kind < 0.83) {
      r = 0.07 + 0.97 * rnd() ** 0.86;
      const arm = (rnd() < 0.5 ? 0 : 2) + (rnd() < 0.75 ? 1 : 0);
      const scatter =
        normal() * (0.045 + 0.085 * r) + (rnd() < 0.22 ? 0.22 + 0.09 * Math.sin(21 * r + arm) : 0);
      const a = armAngle(arm, r) + scatter;
      stream[i * 3] = r;
      stream[i * 3 + 1] = scatter;
      stream[i * 3 + 2] = arm;
      x = r * Math.cos(a);
      y = r * Math.sin(a);
      z = normal() * (0.008 + 0.013 * (1 - Math.min(1, r)));
      light = (0.12 + 0.62 * rnd() ** 2) * (0.55 + 0.65 * Math.exp(-1.8 * r)) * (arm % 2 ? 1 : 0.77);
      // Uneven knots of young stars travel together along each arm.
      const knot = Math.sin(46 * r + arm) + 0.65 * Math.cos(95 * r - arm + 6 * scatter);
      light *= 0.35 + 0.25 * (1.25 + knot) ** 2;
      accent = rnd() < (arm % 2 === 1 ? 0.67 : 0.36) * (r > 0.18 ? 1 : 0.25);
    } else {
      r = rnd() ** 0.68 * 1.12;
      const a = TAU * rnd();
      x = r * Math.cos(a);
      y = r * Math.sin(a);
      z = normal() * (0.025 + 0.024 * (1 - Math.min(1, r)));
      light = (0.04 + 0.31 * rnd() ** 3) * (0.65 + 0.5 * Math.exp(-2 * r));
      accent = rnd() < 0.13;
    }
    stars[k] = x;
    stars[k + 1] = y;
    stars[k + 2] = z;
    stars[k + 3] = light;
    stars[k + 4] = accent ? 1 : 0;
    // Free stars follow differential orbits. The inner bulge moves faster
    // than the diffuse outer disk without accumulating simulation state.
    const radius = Math.hypot(x, y),
      a = Math.atan2(y, x),
      phase = radius * 7.0 - 2 * a;
    if (!stream[i * 3]) {
      stream[i * 3 + 1] = 0.68 / (0.14 + radius);
      stream[i * 3 + 2] = kind < 0.12 ? bulge : disk;
    }
    const weight = kind < 0.12 ? 0 : (kind < 0.83 ? 1 : 0.18) * Math.max(0, Math.min(1, (radius - 0.1) / 0.75));
    arms[i * 3] = weight;
    arms[i * 3 + 1] = Math.sin(phase);
    arms[i * 3 + 2] = Math.cos(phase);
  }
  const field = Array.from({ length: 1000 }, (): [number, number, number, boolean] => [
    rnd(),
    rnd(),
    0.055 + 0.64 * rnd() ** 6,
    rnd() < 0.22,
  ]);
  return { stars, field, arms, stream, dust: armDust(Math.round(count * 0.8), rnd, normal) };
}
