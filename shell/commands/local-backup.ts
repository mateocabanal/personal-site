// @command {"usage":"local-backup <export|import>","description":"download a /local backup or merge a backup without overwriting"}
import { maxLocalBytes } from "../local-drive.ts";
import type { Command } from "../types.ts";

export default {
  async execute(args, ctx) {
    if (args.length !== 1) throw new Error("usage: local-backup <export|import>");
    if (args[0] === "export") {
      const url = URL.createObjectURL(new Blob([ctx.local.export()], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = "mateoterm-local.json";
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
      ctx.print("Downloaded /local backup.");
      return;
    }
    if (args[0] !== "import") throw new Error("usage: local-backup <export|import>");
    const label = document.createElement("label");
    label.textContent = "Choose a /local JSON backup (Ctrl+C to cancel): ";
    const picker = document.createElement("input");
    picker.type = "file";
    picker.accept = ".json,application/json";
    label.append(picker);
    ctx.append(label);
    const file = await new Promise<File | undefined>(resolve => {
      const finish = () => {
        ctx.signal.removeEventListener("abort", finish);
        resolve(picker.files?.[0]);
        label.remove();
      };
      ctx.signal.addEventListener("abort", finish, { once: true });
      picker.onchange = picker.oncancel = finish;
      if (ctx.signal.aborted) finish();
      else picker.focus();
    });
    ctx.signal.throwIfAborted();
    if (!file) return;
    if (file.size > maxLocalBytes) throw new Error("Backup exceeds the /local size limit.");
    const source = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
    ctx.signal.throwIfAborted();
    ctx.local.import(source);
    ctx.print("Merged /local backup. Existing files were not overwritten.");
  },
} satisfies Command;
