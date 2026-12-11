import { defaultName, BUILTINS } from "../../animation-presets.js";

// Static first paint, matching the starfield's initial procedural frame.
// Custom published defaults are drawn by the shared renderer.
export default function LiquidAura() {
  if (defaultName !== "starfield") return { __html: "" };
  const l = BUILTINS.starfield.layers[0];
  let d = "";
  for (let i = 0; i < l.count; i++) {
    const x = (((Math.sin(i * 127.1 + 1) * 43758.5453) % 1 + 1) % 1 - .5) * 2 * l.rx;
    const y = (((Math.sin(i * 311.7 + 3) * 15347.351) % 1 + 1) % 1 - .5) * 2 * l.ry;
    d += "M" + (l.x + x + Math.sin(i) * l.amplitude * 45).toFixed(1) + " " +
      (l.y + y + Math.cos(i) * l.amplitude * 45).toFixed(1) + "l.1 .1";
  }
  const pass = (color: string, width: number, opacity: number, blur: number) =>
    `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" opacity="${opacity}" style="filter:blur(${blur}px)" stroke-linecap="round" vector-effect="non-scaling-stroke"/>`;
  return { __html:
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 1000" preserveAspectRatio="none" aria-hidden="true" focusable="false">' +
    pass(l.glow,l.width*5.6,l.bloom*l.opacity/.7,l.blur) +
    pass(l.glow,l.width*2.4,l.halo*l.opacity/.7,l.haloBlur) +
    pass(l.color,l.width,l.opacity,.35) + '</svg>'
  };
}
