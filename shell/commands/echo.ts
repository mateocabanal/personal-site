// @command {"usage":"echo [text...]","description":"print text to the terminal"}
import type { Command } from "../types.ts";

export default {
  execute(args, ctx) {
    ctx.print(args.join(" "));
  },
} satisfies Command;
