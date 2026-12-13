// Shared by the site's browser modules, SSX templates and Writer's previews.
export type Cleanup = () => void;
type Setup<T> = (element: T) => void | Cleanup;
const noop = () => {};
let scope: Cleanup[] | undefined;

// The mount scope only exists during synchronous setup. Every hook can also
// be stopped explicitly, including hooks used outside a mount.
function track(cleanup: Cleanup): Cleanup {
  let active = true;
  function stop() {
    if (!active) return;
    active = false;
    cleanup();
  }
  scope?.push(stop);
  return stop;
}

export function useUnmount(cleanup: Cleanup) {
  if (!scope) throw new Error("Call useUnmount during useMount setup.");
  return track(cleanup);
}

function setup<T>(fn: Setup<T>, element: T) {
  const outer = scope;
  const cleanups: Cleanup[] = [];
  scope = cleanups;
  function dispose() {
    while (cleanups.length) {
      try { cleanups.pop()!(); } catch (error) { reportError(error); }
    }
  }
  try {
    const stop = fn(element);
    if (typeof stop === "function") cleanups.push(stop);
  } catch (error) {
    dispose();
    throw error;
  } finally {
    scope = outer;
  }
  return dispose;
}

/** Run once when the DOM is ready, or once per matching element while connected. */
export function useMount(fn: () => void | Cleanup): Cleanup;
export function useMount<K extends keyof HTMLElementTagNameMap>(tag: K, fn: Setup<HTMLElementTagNameMap[K]>): Cleanup;
export function useMount<T extends Element = HTMLElement>(selector: string, fn: Setup<T>): Cleanup;
export function useMount<T extends Element>(element: T, fn: Setup<T>): Cleanup;
export function useMount<T extends Element>(target: string | T | (() => void | Cleanup), fn?: Setup<T>) {
  if (typeof document === "undefined") return noop;
  const mounted = new Map<T, Cleanup>();
  let observer: MutationObserver | undefined;
  let dispose: Cleanup = noop;
  function mount() {
    if (typeof target === "function") {
      dispose = setup(target, undefined);
      return;
    }
    function connect(element: T) {
      if (!mounted.has(element) && document.contains(element)) mounted.set(element, setup(fn!, element));
    }
    const visit = typeof target === "string" ? (node: Element) => {
      if (node.matches(target)) connect(node as T);
      node.querySelectorAll<T>(target).forEach(connect);
    } : (node: Element) => { if (node.contains(target)) connect(target); };
    observer = new MutationObserver(records => {
      for (const [element, stop] of mounted) {
        if (document.contains(element)) continue;
        mounted.delete(element);
        stop();
      }
      for (const record of records) {
        for (const node of record.addedNodes) if (node instanceof Element) visit(node);
      }
    });
    observer.observe(document, { childList: true, subtree: true });
    visit(document.documentElement);
  }
  function start() {
    try { mount(); } catch (error) { stop(); throw error; }
  }
  function leave(event: PageTransitionEvent) {
    // A back/forward cache restore resumes the same document and listeners.
    if (!event.persisted) stop();
  }
  const stop = track(() => {
    document.removeEventListener("DOMContentLoaded", start);
    window.removeEventListener("pagehide", leave);
    observer?.disconnect();
    for (const cleanup of mounted.values()) cleanup();
    mounted.clear();
    dispose();
  });
  window.addEventListener("pagehide", leave);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
  else start();
  return stop;
}

type Events<T> = T extends Window ? WindowEventMap : T extends Document ? DocumentEventMap :
  T extends HTMLElement ? HTMLElementEventMap : T extends MediaQueryList ? MediaQueryListEventMap :
  T extends Element ? ElementEventMap : Record<string, Event>;

export function useEventListener<T extends EventTarget, K extends keyof Events<T> & string>(
  target: T, type: K, handler: (event: Events<T>[K]) => void, options?: AddEventListenerOptions | boolean,
) {
  const listener = handler as EventListener;
  target.addEventListener(type, listener, options);
  return track(() => target.removeEventListener(type, listener, options));
}

export function useInterval(callback: () => void, ms: number | null) {
  if (ms === null) return noop;
  const id = setInterval(callback, ms);
  return track(() => clearInterval(id));
}

export function useTimeout(callback: () => void, ms: number | null) {
  if (ms === null) return noop;
  const id = setTimeout(callback, ms);
  return track(() => clearTimeout(id));
}

/** Report the current value immediately, then subscribe to changes. */
export function useMediaQuery(query: string, update: (matches: boolean) => void) {
  const media = window.matchMedia(query);
  update(media.matches);
  return useEventListener(media, "change", event => update(event.matches));
}

export function useWindowSize(update: (size: { width: number; height: number }) => void) {
  const read = () => update({ width: window.innerWidth, height: window.innerHeight });
  read();
  return useEventListener(window, "resize", read);
}

export function clientPath(src: string) {
  if (!/^(?:[\w-]+\/)*[\w-][\w.-]*\.tsx?$/.test(src) || src.endsWith(".d.ts")) {
    throw new Error("Expected a project path such as _includes/components/Counter.tsx");
  }
  return src;
}

/** Include a project-relative browser entry in an SSX component or MDX block. */
export function Client({ src }: { src: string }) {
  return { __html: '<template data-client="' + clientPath(src) + '"></template>' };
}

// Internal MDX compiler helper. The browser invokes the original function
// once per rendered root to register its effects. SSX owns the static markup.
export function mdxComponent(name: string, component: (props: Record<string, unknown>) => JSX.Component) {
  if (typeof document !== "undefined") {
    useMount('[data-mdx-mount="' + name + '"]', root => {
      const props = root.getAttribute("data-mdx-props");
      component(props ? JSON.parse(decodeURIComponent(props)) : {});
    });
    return component;
  }
  return (props: Record<string, unknown>) => {
    const root = component(props);
    if (typeof root?.type !== "string") throw new Error(name + " needs a single HTML root for useMount.");
    root.props["data-mdx-mount"] = name;
    if (Object.keys(props).length) root.props["data-mdx-props"] = encodeURIComponent(JSON.stringify(props));
    return root;
  };
}
