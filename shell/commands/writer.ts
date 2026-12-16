// @command {"usage":"writer [filename]","description":"edit text. /local paths autosave; other files download on :w","completion":"path"}
import type { Command } from "../types.ts";
import { localPath, localRoot } from "../local-drive.ts";
import { projectPath } from "../writer/paths.ts";
import { write } from "../writer/workspace.ts";

export default {
  async execute(args, ctx) {
    if (args.length > 1) throw new Error("usage: writer [filename]");
    const input = args[0] ?? "untitled.md";
    const path = ctx.path(input);
    if (path === localRoot || path.startsWith(localRoot + "/")) {
      if (!localPath(path) || ctx.isDirectory(path)) throw new Error("Choose a file inside /local.");
      const relative = path.slice(localRoot.length + 1);
      const name = projectPath(relative);
      if (ctx.local.kind(path) !== undefined && name !== relative) throw new Error("Writer needs a supported text file extension.");
      const parent = path.slice(0, path.lastIndexOf("/"));
      if (!ctx.isDirectory(parent)) throw new Error("Create the parent folder first with mkdir.");
      await write(name, ctx.signal, ctx.local);
      return;
    }
    await write(projectPath(input), ctx.signal);
  },
} satisfies Command;
