// @command {"usage":"writer [filename]","description":"open the full-screen Vim Markdown editor. :e uploads, :w downloads, :q quits"}
import type { Command } from "../types.ts";
import { filename } from "../writer/files.ts";
import { write } from "../writer/workspace.ts";

export default {
  async execute(args, ctx) {
    if (args.length > 1) throw new Error("usage: writer [filename]");
    await write(filename(args[0] ?? "untitled.md"), ctx.signal);
  },
} satisfies Command;
