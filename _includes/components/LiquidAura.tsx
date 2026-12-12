import { particlePath } from "../../backgrounds/particles.ts";
import { defaultName, BUILTINS, published } from "../../backgrounds/presets.ts";

// Show Tide's sky while the browser prepares the live waves and stars.
export default function LiquidAura() {
  if (defaultName !== "tide" || published.tide !== BUILTINS.tide) return { __html: "" };
  const l = BUILTINS.tide.layers[0];
  const pass = (color: string, width: number, opacity: number, blur: number) =>
    `<use href="#tide-stars" stroke="${color}" stroke-width="${width}" opacity="${opacity}" style="filter:blur(${blur}px)"/>`;
  return { __html:
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 1000" preserveAspectRatio="none" aria-hidden="true" focusable="false">' +
    `<defs><path id="tide-stars" d="${particlePath(l, 0)}" vector-effect="non-scaling-stroke"/></defs>` +
    '<g fill="none" stroke-linecap="round">' +
    pass(l.glow,l.width*5.6,l.bloom*l.opacity/.7,l.blur) +
    pass(l.glow,l.width*2.4,l.halo*l.opacity/.7,l.haloBlur) +
    pass(l.color,l.width,l.opacity,.35) + '</g></svg>'
  };
}
