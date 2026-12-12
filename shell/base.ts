import type { BaseCommand } from "./types.ts";

export const EMPTY_POSTS_MESSAGE = "no posts yet. still writing.";

// Eager commands needed to navigate the site's virtual filesystem.
// All command state belongs to the shell context, not to these modules.
export const baseCommands: BaseCommand[] = [
  {
    name: "ls", usage: "ls [path]", description: "list pages and directories", completion: "path",
    execute(args, ctx) {
      const paths = args.filter(arg => !/^-([al]+)$/.test(arg));
      if (paths.length > 1) throw new Error("usage: ls [path]");
      ctx.list(paths[0]);
    },
  },
  {
    name: "cd", usage: "cd [path]", description: "change virtual directory", completion: "path",
    execute(args, ctx) {
      if (args.length > 1) throw new Error("usage: cd [path]");
      ctx.changeDirectory(args[0] ?? "/");
    },
  },
  {
    name: "pwd", usage: "pwd", description: "show the current directory",
    execute(_args, ctx) { ctx.print(ctx.cwd); },
  },
  {
    name: "cat", usage: "cat <file...>", description: "print virtual files or posts", completion: "path",
    async execute(args, ctx) {
      if (!args.length) throw new Error("usage: cat <file...>");
      for (const file of args) {
        ctx.signal.throwIfAborted();
        await ctx.read(file);
      }
    },
  },
  {
    name: "open", usage: "open <post>", description: "open a post's page (the .md is optional)", completion: "path",
    async execute(args, ctx) {
      if (args.length !== 1) throw new Error("usage: open <file>");
      await ctx.open(args[0]);
    },
  },
  {
    name: "posts", usage: "posts", description: "list all published posts",
    execute(_args, ctx) { ctx.list("/posts"); },
  },
  {
    name: "about", usage: "about", description: "read about.txt",
    execute(_args, ctx) { return ctx.read("/about.txt"); },
  },
  {
    name: "clear", usage: "clear", description: "clear this terminal",
    execute(_args, ctx) { ctx.clear(); },
  },
  {
    name: "history", usage: "history", description: "show previous commands",
    execute(_args, ctx) { ctx.print(ctx.history.map((line, index) => (index + 1) + "  " + line).join("\n")); },
  },
  {
    name: "help", usage: "help [command]", description: "show commands or help for one command", completion: "command",
    execute(args, ctx) {
      if (args.length > 1) throw new Error("usage: help [command]");
      ctx.print(ctx.help(args[0]));
    },
  },
];
