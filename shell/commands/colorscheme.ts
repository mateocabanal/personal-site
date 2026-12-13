// @command {"usage":"colorscheme [name|reset]","description":"preview or select syntax colors for code blocks and Writer","completion":"custom"}
import { chooseScheme, currentScheme, names, sample } from "../syntax.ts";
import type { Command } from "../types.ts";

export default {
  execute(args, ctx) {
    if (args.length > 1) throw new Error("usage: colorscheme [name|reset]");
    if (args.length) {
      ctx.print("Syntax colors · " + chooseScheme(args[0]));
      return;
    }
    const selected = currentScheme();
    for (const name of names) {
      const row = document.createElement("div");
      row.className = "shell-row";
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.shellCommand = "colorscheme " + name;
      button.textContent = (name === selected ? "● " : "○ ") + name;
      button.style.minWidth = "9ch";
      row.append(button, sample(name));
      ctx.append(row);
    }
  },
  complete({ args }) { return args.length ? [] : [...names, "reset"]; },
} satisfies Command;
