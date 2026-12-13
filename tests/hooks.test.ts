import assert from "node:assert/strict";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { Page } from "@lumeland/core/file.ts";
import { Client, useEventListener, useInterval, useMediaQuery, useMount, useTimeout, useUnmount, useWindowSize } from "#hooks";
import { buildWorkers, typeLibraries } from "../_plugins/writer-compiler.ts";
import { compiler } from "../shell/writer/compiler/service.ts";
import { example } from "../shell/writer/example.ts";

test("templates only declare client entries, without running DOM code", () => {
  useMount(() => assert.fail("Ran during rendering"));
  useMount(".item", () => assert.fail("Ran during rendering"));
  assert.equal(Client({ src: "_includes/Counter.tsx" }).__html, '<template data-client="_includes/Counter.tsx"></template>');
  for (const src of ["../x.ts", "/x.ts", 'x" onload="x.ts', "index.d.ts", "foo.js", "https://other/x.ts"]) {
    assert.throws(() => Client({ src }), /project path/);
  }
});

test("mount handles ready state, cancellation, cleanup order and the back/forward cache", t => {
  const document = Object.assign(new EventTarget(), { readyState: "loading" });
  const media = Object.assign(new EventTarget(), { matches: false });
  const window = Object.assign(new EventTarget(), { innerWidth: 100, innerHeight: 200, matchMedia: () => media });
  Object.assign(globalThis, { document, window });
  t.after(() => { Reflect.deleteProperty(globalThis, "document"); Reflect.deleteProperty(globalThis, "window"); });
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval"] });
  const calls: string[] = [];
  const click = () => window.dispatchEvent(new Event("click"));
  useMount(() => assert.fail("Ran after cancellation"))();
  const stop = useMount(() => {
    useUnmount(() => calls.push("unmount"));
    useTimeout(() => calls.push("cancelled"), 2)();
    useInterval(() => calls.push("paused"), null);
    useInterval(() => calls.push("tick"), 5);
    useTimeout(() => calls.push("timeout"), 6);
    useTimeout(() => calls.push("late"), 20);
    useEventListener(window, "click", () => calls.push("click"));
    useWindowSize(({ width }) => calls.push(String(width)));
    useMediaQuery("(min-width: 120px)", matches => calls.push(String(matches)));
    return () => calls.push("returned");
  });
  click();
  assert.deepEqual(calls, []);
  document.readyState = "interactive";
  document.dispatchEvent(new Event("DOMContentLoaded"));
  document.dispatchEvent(new Event("DOMContentLoaded"));
  window.dispatchEvent(Object.assign(new Event("pagehide"), { persisted: true }));
  click();
  window.innerWidth = 140;
  window.dispatchEvent(new Event("resize"));
  media.dispatchEvent(Object.assign(new Event("change"), { matches: true }));
  t.mock.timers.tick(6);
  window.dispatchEvent(Object.assign(new Event("pagehide"), { persisted: false }));
  stop();
  click();
  window.dispatchEvent(new Event("resize"));
  media.dispatchEvent(Object.assign(new Event("change"), { matches: false }));
  t.mock.timers.tick(20);
  assert.deepEqual(calls, ["100", "false", "click", "140", "true", "tick", "timeout", "returned", "unmount"]);
  assert.throws(() => useUnmount(() => {}), /during useMount/);
  assert.throws(() => useMount(() => {
    useEventListener(window, "click", () => assert.fail("Leaked listener"));
    throw new Error("failed setup");
  }), /failed setup/);
  click();
});

test("Writer completes #hooks exports and checks the actual argument and event types", () => {
  const check = compiler(typeLibraries());
  const active = "demo.ts";
  function read(text: string, pos?: number) {
    return check({ active, files: [{ name: active, text }], pos, id: 1 });
  }
  const source = 'import { use } from "#hooks"';
  const names = read(source, source.indexOf("use") + 3).items!.map(item => item.label);
  for (const name of ["useMount", "useInterval", "useTimeout", "useWindowSize", "useMediaQuery", "useUnmount", "useEventListener"]) {
    assert.ok(names.includes(name), name);
  }
  const code = `import { useMount, useInterval, useEventListener } from "#hooks";
    useMount("button", button => {
      button.disabled = false;
      useEventListener(button, "click", event => console.log(event.clientX));
      useInterval(() => {}, 100);
    });`;
  assert.deepEqual(read(code).result!.problems, []);
  assert.match(read(code.replace("100", '"slow"')).result!.problems[0].message, /not assignable/);
  assert.match(read(code.replace("clientX", "missing")).result!.problems[0].message, /does not exist/);
});

test("Writer renders static TSX and MDX first, then runs just the referenced modules", async () => {
  const check = compiler(typeLibraries());
  const files = example().map(({ name, text }) => ({ name, text }));
  files.push({ name: "unfinished.ts", text: "export const unfinished =" });
  const { renderer } = await buildWorkers("shell/writer/compiler");
  type Block = { html: string; client?: string; error?: string };
  let output: Block[] = [];
  const self = {
    onmessage: undefined as unknown as (event: unknown) => Promise<void>,
    postMessage(value: Block[]) { output = value; },
  };
  runInNewContext(renderer, { self });
  async function render(active: string) {
    const { result } = check({ active, files, id: 1 });
    assert.deepEqual(result!.problems, []);
    await self.onmessage({ data: { active, ...result } });
    return output[0];
  }
  for (const file of files.slice(0, 2)) {
    const block = await render(file.name);
    assert.equal(block.error, undefined);
    assert.match(block.html, /2 cache lines/);
    assert.doesNotMatch(block.html, /script|button|data-client/);
    assert.ok(block.client);
    assert.doesNotMatch(block.client, /unfinished/);
    const document = Page.create({ url: "/", content: "<html><body>" + block.html + "</body></html>" }).document;
    const root = document.querySelector("[data-cache]")!;
    let mutation!: (changes: unknown[]) => void;
    class MutationObserver {
      constructor(fn: typeof mutation) { mutation = fn; }
      observe() {}
      disconnect() {}
    }
    const window = new EventTarget();
    runInNewContext(block.client, { window, document, MutationObserver, Element: root.constructor });
    const button = root.querySelector("button")!;
    button.dispatchEvent(new Event("click"));
    assert.equal(root.querySelector("output")!.textContent, "3 cache lines");
    root.remove();
    mutation([]);
    assert.equal(root.querySelector("button"), null);
    button.dispatchEvent(new Event("click"));
    assert.equal(root.querySelector("output")!.textContent, "3 cache lines");
    document.body.append(root);
    mutation([{ addedNodes: [root] }, { addedNodes: [root] }]);
    assert.equal(root.querySelectorAll("button").length, 1);
    window.dispatchEvent(new Event("pagehide"));
    assert.equal(root.querySelector("button"), null);
  }
  files[0].text = 'import { Client } from "#hooks"\n\n<Client src="missing.ts" />';
  assert.match((await render(files[0].name)).error!, /missing.ts/);
});

test("untitled.mdx resolves #hooks and mounts its inline component only on Run", async t => {
  const active = "untitled.mdx";
  const text = `import { useMount, useInterval } from "#hooks"

export function Test() {
useMount(() => {
  console.log("Mounted!");

  useInterval(() => {
    console.log("Tick");
  }, 1000);

  return () => console.log("Unmounted!");
});
  return <p> Mateo </p>;
}


<Test />`;
  const check = compiler(typeLibraries());
  const { result } = check({ active, files: [{ name: active, text }], id: 1 });
  assert.deepEqual(result!.problems, []);
  const { renderer } = await buildWorkers("shell/writer/compiler");
  type Output = { error?: string; html: string; client: string };
  let block!: Output;
  const messages: string[] = [];
  const console = { log: (message: string) => messages.push(message) };
  const self = {
    onmessage: undefined as unknown as (event: unknown) => Promise<void>,
    postMessage([first]: Output[]) { block = first; },
  };
  runInNewContext(renderer, { self, console });
  await self.onmessage({ data: { active, ...result } });
  assert.equal(block.error, undefined);
  assert.match(block.html, /<p data-mdx-mount="Test"> Mateo <\/p>/);
  assert.deepEqual(messages, []);
  assert.ok(block.client);

  t.mock.timers.enable({ apis: ["setInterval"] });
  const document = Page.create({ url: "/", content: "<html><body>" + block.html + "</body></html>" }).document;
  let mutation!: (changes: unknown[]) => void;
  class MutationObserver {
    constructor(fn: typeof mutation) { mutation = fn; }
    observe() {}
    disconnect() {}
  }
  const window = new EventTarget();
  runInNewContext(block.client, { window, document, MutationObserver, console, setInterval, clearInterval });
  assert.deepEqual(messages, ["Mounted!"]);
  t.mock.timers.tick(1000);
  assert.deepEqual(messages, ["Mounted!", "Tick"]);
  document.querySelector("p")!.remove();
  mutation([]);
  t.mock.timers.tick(2000);
  window.dispatchEvent(new Event("pagehide"));
  assert.deepEqual(messages, ["Mounted!", "Tick", "Unmounted!"]);
});
