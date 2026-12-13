import type { EditorView } from "@codemirror/view";
import type { Result } from "./compiler/model.ts";

declare const __writerUiCSS: string;
declare const __writerRenderer: string;
type Rendered = { html?: string; error?: string; client?: string };

// The opaque frame owns the disposable worker. Only compiled project code and
// SSX cross this channel. No parent DOM, origin storage or external imports.
function frame(bootstrap: string, policy: string) {
  const iframe = document.createElement("iframe");
  iframe.setAttribute("sandbox", "allow-scripts");
  iframe.referrerPolicy = "no-referrer";
  const nonce = crypto.randomUUID().replaceAll("-", "");
  const csp = "default-src 'none'; base-uri 'none'; form-action 'none'; script-src 'nonce-" + nonce + "' " + policy;
  iframe.srcdoc = '<!doctype html><meta http-equiv="Content-Security-Policy" content="' + csp +
    '"><body><script nonce="' + nonce + '">' + bootstrap + "</script>";
  return iframe;
}

const compute = `
  addEventListener("message", ({data, ports: [port]}) => {
    const url = URL.createObjectURL(new Blob([data.script], {type: "text/javascript"}));
    const worker = new Worker(url);
    worker.onmessage = event => { worker.terminate(); port.postMessage(event.data); };
    worker.onerror = () => { worker.terminate(); port.postMessage(null); };
    worker.postMessage(data.project);
  }, {once: true});
`;

export function render(active: string, result: Result, signal: AbortSignal): Promise<Rendered[]> {
  return new Promise((resolve, reject) => {
    const iframe = frame(compute, "'unsafe-eval'; worker-src blob:");
    const { port1, port2 } = new MessageChannel();
    iframe.hidden = true;
    const stop = () => finish("Rendering cancelled.");
    function finish(error?: string, output?: Rendered[]) {
      clearTimeout(timer);
      signal.removeEventListener("abort", stop);
      port1.close();
      iframe.remove();
      if (error) reject(new Error(error));
      else resolve(output!);
    }
    const timer = setTimeout(() => finish("Component render timed out."), 3500);
    signal.addEventListener("abort", stop, { once: true });
    port1.onmessage = ({ data }) => {
      if (!Array.isArray(data) || data.length !== result.blocks.length || data.some(item =>
        (typeof item?.html !== "string" && typeof item?.error !== "string") ||
        (item.client !== undefined && typeof item.client !== "string"))) finish("Component render failed.");
      else finish(undefined, data);
    };
    iframe.onload = () => {
      iframe.onload = null;
      iframe.contentWindow!.postMessage({ script: __writerRenderer, project: { active, ...result } }, "*", [port2]);
    };
    document.body.append(iframe);
  });
}

// HTML from user components is never inserted into the site's document.
// Inline scripts and event attributes require a separate, explicit Run click.
const display = `
  addEventListener("message", ({ data, ports: [port] }) => {
    const style = document.createElement("style");
    style.textContent = data.css;
    document.head.append(style);
    const template = document.createElement("template");
    template.innerHTML = data.html;
    template.content.querySelectorAll("base,meta,link,iframe,object,embed").forEach(n => n.remove());
    for (const el of template.content.querySelectorAll("[data-shell-command]")) {
      el.removeAttribute("href");
      el.setAttribute("aria-disabled", "true");
      el.disabled = true;
    }
    document.body.append(template.content);
    if (data.run) {
      for (const old of document.body.querySelectorAll("script:not([src])")) {
        if (old === document.scripts[0]) continue;
        const script = document.createElement("script");
        script.textContent = old.textContent;
        old.replaceWith(script);
      }
      if (data.client) {
        const script = document.createElement("script");
        script.textContent = data.client;
        document.body.append(script);
      }
    }
    document.addEventListener("click", e => {
      if (e.target.closest("a")) e.preventDefault();
      if (!e.target.closest(".ui-action") && e.target.closest("summary,button")) port.postMessage("focus");
      if (!data.run && !e.target.closest("input,button,summary,select,textarea")) port.postMessage("edit");
    });
    document.addEventListener("keydown", e => {
      if (e.key === "Escape") port.postMessage("focus");
    });
    new ResizeObserver(() => port.postMessage(document.body.offsetHeight)).observe(document.body);
  }, {once:true});
`;

const fonts = new Map<string, Promise<string>>();
function previewFont() {
  const name = document.documentElement.dataset.font;
  const file = name === "ati-vga" || name === "ibm-vga9" ? name : "verite";
  const cached = fonts.get(file);
  if (cached) return cached;
  const pending = fetch("/fonts/" + file + ".woff2").then(r => r.blob()).then(blob =>
    new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    })).catch(() => "");
  fonts.set(file, pending);
  return pending;
}

export function componentFrame(host: HTMLElement, html: string, view: EditorView, edit: () => void, client?: string) {
  let channel: MessageChannel;
  function mount(run: boolean) {
    channel?.port1.close();
    channel = new MessageChannel();
    const policy = "; style-src 'unsafe-inline'; img-src data:; font-src data:";
    const iframe = frame(display, policy);
    if (run) iframe.srcdoc = iframe.srcdoc.replace(/'nonce-[a-f0-9]+'/, "'unsafe-inline'");
    iframe.title = "Component output";
    const { port1, port2 } = channel;
    port1.onmessage = event => {
      if (event.data === "focus") return view.focus();
      if (event.data === "edit") return edit();
      if (!Number.isFinite(event.data)) return;
      iframe.style.height = Math.min(600, Math.max(26, Math.ceil(event.data))) + "px";
      view.requestMeasure();
    };
    iframe.onload = async () => {
      iframe.onload = null;
      const font = await previewFont();
      if (!iframe.isConnected) return;
      const theme = getComputedStyle(document.querySelector(".site-shell") ?? document.documentElement);
      const tokens = ["screen", "phosphor", "bright", "muted", "border", "content-leading", "content-size"]
        .map(name => "--" + name + ":" + theme.getPropertyValue("--" + name)).join(";");
      const css = `@font-face{font-family:writer;src:url("${font}")}
        html{color-scheme:dark;background:#070f08}
        body{margin:0;display:flow-root;color:#a4ee91;font:16px/26px writer,monospace;overflow-wrap:anywhere}
        body>:first-child{margin-top:0}body>:last-child{margin-bottom:0}
        code,pre,button,input,select{font:inherit;color:#dfc17a}strong,b,h1,h2,h3{color:#d1ffc1}
        button,input,select{background:#070d07;border:1px solid #446e40}a{color:inherit}img,svg{max-width:100%}
        :root{${tokens}}
        body:has([data-ui-root],.ui-action,.ui-panel,.ui-field,.ui-output,.ui-group){
          font-size:var(--content-size);line-height:var(--content-leading);
          background:var(--screen);color:var(--phosphor);text-shadow:${theme.textShadow}
        }
        ${__writerUiCSS}`;
      iframe.contentWindow!.postMessage({ html, css, run, client: run ? client : undefined }, "*", [port2]);
    };
    host.querySelector("iframe")?.remove();
    host.prepend(iframe);
  }
  mount(false);
  if (client || /<script\b|\son\w+\s*=/i.test(html)) {
    const run = document.createElement("button");
    run.textContent = "[ run ]";
    run.title = "Run this component’s client code in its isolated frame";
    run.onclick = () => { mount(true); run.remove(); };
    host.append(run);
  }
  return () => channel.port1.close();
}
