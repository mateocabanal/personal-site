// @command {"usage":"font [list|next|prev|current|reset|1x|2x|name]","description":"preview pixel-grid fonts (lazy-loaded)","completion":"custom"}
import { currentFont, currentFontSize, defaultFont, fontDescription, fontNames, selectFont } from "../../font-preference.ts";
import type { Command } from "../types.ts";

export default {
  async execute(args, ctx) {
    if (args.length > 1) throw new Error("usage: font [list|next|prev|current|reset|1x|2x|name]");
    const choice = args[0] ?? "list";
    const current = currentFont();
    if (choice === "list") {
      ctx.print("font: " + fontDescription(current) + " (display " + currentFontSize() + "px) — font next / font 1x / font 2x");
      for (const name of fontNames) ctx.row(name, fontDescription(name) + (name === current ? " (active)" : ""), null, "font " + name);
      return;
    }
    if (choice === "current") { ctx.print(fontDescription(current) + " (display " + currentFontSize() + "px)"); return; }
    const i = fontNames.indexOf(current);
    const size = choice === "1x" ? 1 : choice === "2x" ? 2 : undefined;
    const name = size ? current
      : choice === "next" ? fontNames[(i + 1) % fontNames.length]
      : choice === "prev" ? fontNames[(i + fontNames.length - 1) % fontNames.length]
      : choice === "reset" ? defaultFont : choice;
    const result = await selectFont(name, size);
    ctx.print("font: " + fontDescription(result.name) + " (display " + result.size + "px)" + (result.stored ? "" : " (current page only)"));
  },
  complete({args}) {
    return args.length ? [] : ["list", "next", "prev", "current", "reset", "1x", "2x", ...fontNames];
  },
} satisfies Command;
