// @command {"usage":"pet [on|off]","description":"call the pixel cat or toggle idle visits","completion":"custom"}
import { callPet } from "../effects/pet.ts";
import type { Command } from "../types.ts";

export default {
  execute(args, ctx) {
    const [mode = "on"] = args;
    if (args.length > 1 || (mode !== "on" && mode !== "off")) throw new Error("usage: pet [on|off]");
    callPet(mode === "on");
    if (mode === "off") ctx.print("idle cat off");
    else if (document.querySelector<HTMLElement>(".crt-aura")?.dataset.preset === "still" ||
      matchMedia("(prefers-reduced-motion: reduce), (prefers-contrast: more), (forced-colors: active)").matches) {
      ctx.print("idle cat on · asleep while effects are off");
    }
  },
  complete({ args }) { return args.length ? [] : ["on", "off"]; },
} satisfies Command;
