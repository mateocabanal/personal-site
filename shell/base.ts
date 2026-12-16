import type { BaseCommand } from "./types.ts";

export const collections = [
  { name: "posts", type: "post", empty: "no posts yet. still writing." },
  { name: "projects", type: "project", empty: "no projects yet." },
] as const;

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
    name: "cat", usage: "cat <file...>", description: "print files, posts or projects", completion: "path",
    async execute(args, ctx) {
      if (!args.length) throw new Error("usage: cat <file...>");
      for (const file of args) {
        ctx.signal.throwIfAborted();
        await ctx.read(file);
      }
    },
  },
  {
    name: "open", usage: "open <file>", description: "open a post or project (.md is optional)", completion: "path",
    async execute(args, ctx) {
      if (args.length !== 1) throw new Error("usage: open <file>");
      await ctx.open(args[0]);
    },
  },
  {
    name: "mkdir", usage: "mkdir <path>", description: "create a folder on /local", completion: "path",
    execute(args, ctx) {
      if (args.length !== 1) throw new Error("usage: mkdir <path>");
      ctx.local.mkdir(ctx.path(args[0]));
    },
  },
  {
    name: "mv", usage: "mv <source> <destination>", description: "rename or move a local file or folder", completion: "path",
    execute(args, ctx) {
      if (args.length !== 2) throw new Error("usage: mv <source> <destination>");
      const from = ctx.path(args[0]), target = ctx.path(args[1]);
      const to = ctx.isDirectory(target) ? target + "/" + from.split("/").at(-1) : target;
      if (ctx.cwd === from || ctx.cwd.startsWith(from + "/")) throw new Error("Leave that folder before moving it.");
      ctx.local.move(from, to.replace(/^\/\//, "/"));
    },
  },
  {
    name: "rm", usage: "rm <path>", description: "remove one local file or empty folder", completion: "path",
    execute(args, ctx) {
      if (args.length !== 1) throw new Error("usage: rm <path>");
      const path = ctx.path(args[0]);
      if (ctx.cwd === path) throw new Error("Leave that folder before removing it.");
      ctx.local.remove(path);
    },
  },
  ...collections.map<BaseCommand>(({ name }) => ({
    name, usage: name, description: `list all published ${name}`,
    execute(_args, ctx) { ctx.list("/" + name); },
  })),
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
