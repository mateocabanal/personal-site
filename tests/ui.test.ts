import assert from "node:assert/strict";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { Page } from "@lumeland/core/file.ts";
import { buildWorkers, typeLibraries } from "../_plugins/writer-compiler.ts";
import { example } from "../shell/writer/example.ts";
import { compiler } from "../shell/writer/compiler/service.ts";
import { clientSource } from "../shell/writer/compiler/client-source.ts";
import type { Source } from "../shell/writer/compiler/model.ts";

const check = compiler(typeLibraries());
const worker = buildWorkers("shell/writer/compiler");
type Block = { html: string; client?: string; error?: string };

async function render(files: Source[], active = files[0].name) {
  const { result } = check({ active, files, id: 1 });
  assert.deepEqual(result!.problems, []);
  let output: Block[] = [];
  const self = {
    onmessage: undefined as unknown as (event: unknown) => Promise<void>,
    postMessage(blocks: Block[]) { output = blocks; },
  };
  runInNewContext((await worker).renderer, { self });
  await self.onmessage({ data: { active, ...result } });
  return output;
}

test("Writer completes the public controls and checks callback targets and props", () => {
  const active = "demo.mdx";
  const read = (text: string, pos?: number) => check({ active, files: [{ name: active, text }], id: 1, pos });
  const text = 'import { Bu } from "#ui"';
  const names = read(text, text.indexOf("Bu") + 2).items!.map(item => item.label);
  for (const component of ["Button", "ButtonLink", "CommandButton", "Panel", "ButtonGroup", "Output",
    "Checkbox", "Slider", "Select", "TextInput", "ref"]) assert.ok(names.includes(component));
  const start = 'import { Button } from "#ui"\n\n<Button ';
  assert.ok(read(start, start.length).items!.some(item => item.label === "onClick"));
  const bad = start + 'onClick="bad">step</Button>';
  const problem = read(bad).result!.problems[0];
  assert.match(problem.message, /not assignable/);
  assert.equal(bad.slice(problem.from, problem.to), "onClick");
  assert.match(read(start + "onClick={e => e.currentTarget.oops}>step</Button>").result!.problems[0].message, /oops/);
});

test("only interactive regions need browser code, and all fields start disabled", async () => {
  const text = `import { Panel, ButtonGroup, Slider, Select, Checkbox, TextInput, ButtonLink, CommandButton } from "#ui"

export function Controls() {
  "use client"
  return <Panel title="Fields">
    <Slider label="moves" min={1} max={8} value={4} />
    <Select label="mode" value="folded"><option>source</option><option>folded</option></Select>
    <Checkbox label="bytes" checked />
    <TextInput label="input" value="example" />
  </Panel>
}

<Controls />

<ButtonGroup>
  <ButtonLink href="/">home</ButtonLink>
  <CommandButton command="posts" href="/#writing">posts</CommandButton>
  <CommandButton command="help">help</CommandButton>
</ButtonGroup>`;
  const [demo, links] = await render([{ name: "form.mdx", text }]);
  assert.equal(demo.error, undefined);
  assert.match(demo.html, /data-ui-root="mdx:Controls"/);
  assert.match(demo.html, /\[====\|------\] 4/);
  assert.match(demo.html, /\[ folded v \]/);
  assert.match(demo.html, /\[x\]/);
  assert.equal(demo.html.match(/\bdisabled\b/g)?.length, 4);
  assert.doesNotMatch(demo.html, /onClick|<script|currentTarget/i);
  assert.ok(demo.client);
  assert.equal(links.error, undefined);
  assert.equal(links.client, undefined);
  assert.equal(links.html.match(/<a /g)?.length, 2);
  assert.match(links.html, /href="\/#writing" data-shell-command="posts"/);
  assert.match(links.html, /<button [^>]+data-shell-command="help"/);
});

test("TSX transform wraps only directed exports, including default and arrow components", () => {
  const source = `export function Plain() { return "use client" }
    export const Action = () => { "use client"; return <div/> }
    export default function Foo() { "use client"; return <div/> }`;
  const code = clientSource(source, "cards/Test.tsx");
  assert.match(code, /export function Plain/);
  assert.match(code, /__siteUI\("cards\/Test.tsx:Action"/);
  assert.match(code, /__siteUI\("cards\/Test.tsx:default"/);
  assert.equal(clientSource(source, "Test.ts"), source);
});

test("inline and imported demos keep local refs and handlers, including after removal", async () => {
  const component = `import { Button, Output, ref } from "#ui"

export function Demo({ start = 0 }) {
  "use client"
  const pointer = ref()
  let i = start
  function step() { pointer.current.value = String(++i) }
  return <div><Button onClick={step}>step</Button><Output ref={pointer}>{start}</Output><Button disabled onClick={step}>off</Button></div>
}`;
  const files = [
    { name: "post.mdx", text: 'import { Demo as Copy } from "./index.tsx"\n' + component +
      '\n\n<section><Copy start={5}/><Demo/><Demo/></section>' },
    { name: "index.tsx", text: component.replace("{ start = 0 }", "{ start = 0 }: {start?: number}") },
  ];
  const [block] = await render(files);
  assert.equal(block.error, undefined);
  assert.equal((await render(files, "index.tsx"))[0].html, block.html);
  assert.ok(block.client);
  const document = Page.create({ url: "/", content: "<html><body>" + block.html + "</body></html>" }).document;
  const buttons = document.querySelectorAll("button");
  assert.ok([...buttons].every(b => b.hasAttribute("disabled")));
  const callbacks: (() => void)[] = [];
  class MutationObserver {
    constructor(fn: (records: unknown[]) => void) { callbacks.push(() => fn([])); }
    observe() {}
    disconnect() {}
  }
  const window = new EventTarget();
  runInNewContext(block.client, { window, document, MutationObserver, Element: buttons[0].constructor });
  const outputs = document.querySelectorAll("output");
  const click = (index: number) => buttons[index].dispatchEvent(new Event("click"));
  assert.ok(buttons[1].hasAttribute("disabled"));
  assert.ok(!buttons[0].hasAttribute("disabled"));
  click(0);
  click(2);
  click(2);
  assert.equal(outputs[0].value, "6");
  assert.equal(outputs[1].value, "2");
  assert.equal(outputs[2].textContent, "0");
  buttons[2].parentElement!.remove();
  for (const notify of callbacks) notify();
  click(2);
  assert.equal(outputs[1].value, "2");
  assert.ok(buttons[2].hasAttribute("disabled"));
  window.dispatchEvent(new Event("pagehide"));
  assert.ok(buttons[0].hasAttribute("disabled"));
});

test("a missing client boundary is reported instead of emitting a dead callback", async () => {
  const [bad] = await render([{ name: "demo.mdx", text:
    'import { Button } from "#ui"\n\n<Button onClick={() => {}}>step</Button>' }]);
  assert.match(bad.error!, /use client/);
});

test("Writer supports #ascii completions and checks frame and mark types", () => {
  const active = "scene.mdx";
  const read = (text: string, pos?: number) => check({ active, files: [{ name: active, text }], id: 1, pos });
  const prefix = 'import { ASCII } from "#ascii"\n\nexport const Scene = () => <ASCII ';
  const text = prefix + 'draw={({surface}) => surface.mark({x: 0})} />';
  const props = read(text, prefix.length).items!.map(item => item.label);
  for (const prop of ["draw", "animate", "height", "ascii", "label"]) assert.ok(props.includes(prop), prop);
  const methods = read(text, text.indexOf(".mark") + 1).items!.map(item => item.label);
  for (const method of ["mark", "path", "drawImage", "mesh"]) assert.ok(methods.includes(method), method);
  assert.match(read(text).result!.problems[0].message, /missing.*width/);
});

test("ASCII runs only in the browser, with independent MDX and TSX bindings", async () => {
  const [demo] = await render(example("ascii"));
  assert.equal(demo.error, undefined);
  assert.match(demo.html, /data-ui-root="mdx:Demo"/);
  assert.match(demo.html, /data-ui-bind="0-ASCII"/);
  assert.doesNotMatch(demo.html, /draw|#92e9ac|data-ui-props/);
  assert.ok(demo.client);

  const component = `import { ASCII as Stage } from "#ascii"
export const Scene = () => <Stage label="clock" draw={() => { throw Error("server draw") }} />`;
  const [block] = await render([
    { name: "post.mdx", text: 'import { Scene as Copy } from "./scene.tsx"\n' + component +
      '\n\n<div><Copy/><Scene/><Scene/></div>' },
    { name: "scene.tsx", text: component },
  ]);
  assert.equal(block.error, undefined);
  assert.equal(block.html.match(/data-ui-root="mdx:Scene"/g)?.length, 2);
  assert.match(block.html, /data-ui-root="scene.tsx:Scene"/);
  assert.equal(block.html.match(/aria-label="clock"/g)?.length, 3);
  assert.ok(block.client);
  const [standalone] = await render([{ name: "alone.tsx", text: component.replace("export const Scene =", "export default") }]);
  assert.equal(standalone.error, undefined);
  assert.match(standalone.html, /data-ui-root="alone.tsx:default"/);
  assert.ok(standalone.client);
});

test("ASCII shares its client boundary with UI controls and leaves unrelated exports static", async () => {
  const text = `import { ASCII } from "#ascii"
import { Button } from "#ui"

export function Diagram() {
  "use client"
  let redraw = () => {}
  return <div><Button onClick={() => redraw()}>update</Button><ASCII draw={frame => { redraw = frame.redraw }}/></div>
}

export const Text = () => <div>ASCII</div>

<Diagram />

<Text />`;
  const [demo, plain] = await render([{ name: "demo.mdx", text }]);
  assert.equal(demo.error, undefined);
  assert.match(demo.html, /data-ui-bind="1-ASCII"/);
  assert.equal(demo.html.match(/data-ui-root=/g)?.length, 1);
  assert.ok(demo.client);
  assert.equal(plain.client, undefined);
  assert.equal(plain.html, "<div>ASCII</div>");
  const [bad] = await render([{ name: "bad.mdx", text: 'import { ASCII } from "#ascii"\n\n<ASCII draw={() => {}} />' }]);
  assert.match(bad.error!, /exported MDX or TSX component/);
});

test("the Writer 3D example uses the typed ASCII mesh API and waits for Run", async () => {
  const [demo] = await render(example("3d"));
  assert.equal(demo.error, undefined);
  assert.match(demo.html, /data-ui-root="mdx:Cube"/);
  assert.match(demo.html, /aria-label="Rotating cube"/);
  assert.ok(demo.client);
  const active = "frame.tsx";
  const text = `import { perspective } from "#ascii"
    const project = perspective({width: 200, height: 200}, {yaw: 1})
    export const point = project(1,2,3)?.range`;
  assert.deepEqual(check({ active, files: [{ name: active, text }], id: 2 }).result!.problems, []);
});
