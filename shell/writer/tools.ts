import { autocompletion, acceptCompletion, type CompletionContext } from "@codemirror/autocomplete";
import { keymap, type EditorView } from "@codemirror/view";
import { Prec } from "@codemirror/state";
import { setDiagnostics } from "@codemirror/lint";
import { output, showOutput } from "./output.ts";
import { isCode, isProgram, relativePath } from "./paths.ts";
import type { Project } from "./project.ts";
import type { Reply, Request } from "./compiler/model.ts";
import { render } from "./sandbox.ts";

declare const __writerCompiler: string;

export function tools(project: Project, notify: (text: string) => void) {
  const worker = new Worker(__writerCompiler);
  const pending = new Map<number, (reply: Reply) => void>();
  let id = 0, timer = 0;
  let abort: AbortController | undefined;

  worker.onmessage = ({ data }: MessageEvent<Reply>) => {
    pending.get(data.id)?.(data);
    pending.delete(data.id);
  };
  worker.onerror = () => {
    for (const [id, done] of pending) done({ id, error: "Compiler unavailable. Reopen writer to retry." });
    pending.clear();
  };
  const request = (pos?: number) => new Promise<Reply>(resolve => {
    const { current, buffers } = project;
    const files = buffers.filter(b => isProgram(b.file.name)).map(b => ({ name: b.file.name, text: b.text }));
    const payload: Request = { id: ++id, active: current.file.name, files, pos };
    pending.set(id, resolve);
    worker.postMessage(payload);
  });

  async function complete(ctx: CompletionContext) {
    const client = ctx.matchBefore(/<Client\s+src=["'][^"'\n]*/);
    const path = ctx.matchBefore(/(?:from\s+|import\s+)["'][^"'\n]*/);
    const word = ctx.matchBefore(/[\w$]*/)!;
    const { current, buffers } = project;
    const active = current.file.name;
    if (client) {
      const from = client.from + Math.max(client.text.indexOf('"'), client.text.indexOf("'")) + 1;
      return { from, options: buffers.filter(b => isCode(b.file.name))
        .map(b => ({ label: b.file.name, type: "module" })) };
    }
    if (path) {
      const from = path.from + Math.max(path.text.indexOf('"'), path.text.indexOf("'")) + 1;
      const options = buffers.filter(b => isCode(b.file.name) && b !== current)
        .map(b => ({ label: relativePath(active, b.file.name), type: "module" }));
      for (const label of ["#ascii", "#hooks", "#ui"]) options.push({ label, type: "module" });
      return { from, options };
    }
    const tag = ctx.matchBefore(/<\/?[\w$]*$/);
    if (!ctx.explicit && !tag && !word.text && !ctx.matchBefore(/\.$/)) return null;
    if (!ctx.explicit && !tag && !isCode(active) && !ctx.matchBefore(/(?:<|\{|import |export )[^>\n]*$/)) return null;
    const labels = new Set<string>();
    if (tag || ctx.explicit) {
      for (const [, name] of current.text.matchAll(/(?:import|function|const)\s+([A-Z]\w*)/g)) labels.add(name);
      for (const name of ["div", "span", "strong", "code", "button", "section", "details", "summary", "svg"]) labels.add(name);
    }
    const { items = [] } = await request(ctx.pos);
    if (ctx.aborted || project.current !== current) return null;
    const options = [...labels].map(label => ({ label, type: "class" }));
    for (const item of items) if (!labels.has(item.label)) options.push(item);
    return { from: word.from, options, validFor: /^[\w$]*$/ };
  }

  function clear() {
    abort?.abort();
    clearTimeout(timer);
  }

  function schedule(view: EditorView, delay = 250) {
    clear();
    abort = new AbortController();
    const { signal } = abort;
    const active = project.current.file.name;
    timer = window.setTimeout(async () => {
      const { result, error } = await request();
      if (signal.aborted) return;
      if (!result) return notify(error ?? "Compiler unavailable.");
      const { spans, problems } = result;
      const blocks: { from: number; to: number; html: string; client?: string }[] = [];
      function show() {
        if (signal.aborted) return;
        view.dispatch(setDiagnostics(view.state, problems.map(p => ({ ...p, severity: "error" }))),
          { effects: showOutput.of({ spans, problems, blocks }) });
      }
      if (!result.blocks.length) return show();
      try {
        const rendered = await render(active, result, signal);
        if (signal.aborted) return;
        for (const [i, part] of rendered.entries()) {
          const { from, to } = result.blocks[i];
          if (typeof part.html === "string") blocks.push({ from, to, html: part.html, client: part.client });
          else problems.push({ from, to, message: String(part.error) });
        }
      } catch (e) {
        if (signal.aborted) return;
        problems.push({ from: 0, to: 0, message: (e as Error).message });
      }
      show();
    }, delay);
  }
  return {
    schedule, clear,
    extensions: [output, autocompletion({ override: [complete], activateOnTypingDelay: 130 }),
      Prec.highest(keymap.of([{ key: "Tab", run: acceptCompletion }]))],
    destroy() { clear(); pending.clear(); worker.terminate(); },
  };
}
