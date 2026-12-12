// @command {"usage":"bg [preset]","description":"switch terminal backgrounds","completion":"custom"}
import { names as backgroundNames, currentName, selectPreset, defaultName } from "../../backgrounds/presets.ts";

import type { Command } from "../types.ts";

export default {
  execute(args, ctx) {
    if (args.length > 1) throw new Error("usage: bg [list|preset|current|off|reset]");
    const choice = args[0] ?? "list";
    if (choice === "list") {
      ctx.print("background: " + currentName() + " (default: " + defaultName + ")");
      for (const preset of backgroundNames()) ctx.row(preset, preset === currentName() ? "active" : "", null, "bg " + preset);
    } else if (choice === "current") ctx.print(currentName());
    else {
      const result = selectPreset(choice);
      ctx.print("background: " + result.name + (result.stored ? "" : " (current page only)"));
    }
  },

  // Argument completion is itself lazy. Completing the command name
  // "bg" needs only the registry metadata, not this module.
  complete({ args }) {
    return args.length ? [] : [...backgroundNames(), "list", "off", "reset", "current"];
  },
} satisfies Command;
