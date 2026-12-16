# Personal website

Lume 4 + TypeScript + MDX + SSX (TSX). Run `bun install` and `bun run serve` with Node.js 24+ available on PATH.

`bun run build` generates the static site in `_site/`. Deploy only that directory.

- Prism highlights fenced code at build time. The custom phosphor/lavender/amber theme in `_includes/styles/prism-phosphor.css` is emitted as `/assets/prism.css` and attached only to pages containing highlighted tokens.
- KaTeX renders at build time; its CSS and WOFF2 fonts are emitted only if rendered math exists, and only math pages link its stylesheet.
- Pagefind indexes the site at build time. Use `<pagefind-searchbox></pagefind-searchbox>` or the Pagefind modal components to enable automatic UI loading. For a custom search UI, use `data-pagefind-search` on an HTML element or explicitly reference a `/pagefind/` asset from a script or stylesheet link. Otherwise generated search assets are omitted from clean production builds.
- Set `LUME_GOOGLE_FONTS` to a valid Google Fonts stylesheet URL to self-host Google fonts.
- Lume generates the tab and Apple touch icons from `favicon.svg`.
- Lume CMS is available in local serve mode only.
- PurgeCSS runs after Sass and UnoCSS; add safelist entries for runtime-generated class names as needed. Vendor CSS is preserved separately.

The production build inlines and minifies the site, transition and Prism stylesheets
on pages that use them when each file is at most 16 KiB. Local serve mode keeps separate
stylesheets for live reload. The layout preloads the default Vérité WOFF2 font and
matches the fallback's column width to its 8×16 grid.

## GitHub Pages

Production builds target [https://mateocabanal.ca/](https://mateocabanal.ca/)
at the domain root. Lume uses the local server URL for `bun run serve`.

[Deploy to GitHub Pages](.github/workflows/pages.yml) runs on pushes to
`main` and can be run manually from Actions on `main`. It installs from
`bun.lock`, runs the tests and type-checked build, checks the generated files,
and publishes only `_site/`. Run the same build locally with these commands.

```sh
bun install --frozen-lockfile
bun run test
bun run build
```

In [Settings → Pages](https://github.com/mateocabanal/personal-site/settings/pages),
use **GitHub Actions** as the source and `mateocabanal.ca` as the custom domain.
This workflow doesn't need a `CNAME` file.

After the first successful deployment, replace the existing Cloudflare apex
(`@`) A record with four DNS-only A records, one for each of
[GitHub's Pages addresses](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site#configuring-an-apex-domain)
(`185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`).
Once the DNS check passes and GitHub issues the certificate, turn on
**Enforce HTTPS** in Settings → Pages.


## Writing posts and projects

Create one `.md` or `.mdx` file per post in `blog/` or per project in `projects/`.
For example, save the following as `projects/emulator.md`.

```md
---
title: CPU emulator
date: 2026-12-10
description: A small emulator for experimenting with instruction sets.
---

The emulator runs one instruction at a time.
```

The homepage lists each collection newest first. Both use the same article
layout and support `draft: true` to exclude an entry from production.
The example builds to `/projects/emulator/` and appears in `ls projects` as
`emulator.md`. The terminal uses the `.md` extension for both source formats.
Use `cat projects/emulator.md` to read it inline or `open projects/emulator`
to visit its page.


## Website terminal

The entire page is one terminal transcript with a small, browser-side command prompt. It supports
`help`, `ls`, `cd`, `pwd`, `cat`, `open`, `posts`, `projects`, `about`, `clear`, and `history` as base commands. Optional utilities such as `bg` and `echo` are loaded on demand.
Press Enter to run a command. The input has no visible submit button or underline.
Use Tab to complete names and the arrow keys to recall commands.

The homepage starts with `cat banner.txt`, `ls posts` and `ls projects`.
These commands also seed the history. The Projects button runs `ls /projects`.
You can type `ls projects` or `projects` from any page. Run `about` to read the
introduction or `font` to browse fonts. `clear` (or Ctrl+L) clears everything above
the prompt. Use `cat /banner.txt` to restore the navigation bar.

### Local draft drive

The terminal mounts a writable browser drive at the virtual path
`/local`. It is not a URL or a folder on the web server.

```text
mkdir /local/drafts
writer /local/drafts/hello.md
ls /local/drafts
cat /local/drafts/hello.md
mv /local/drafts/hello.md /local/drafts/hello-again.md
```

Writer autosaves linked drafts and reopens the most recent saved text.
`:w` forces a save and `:export` downloads the open buffers. Regular Writer
paths still use the original download workflow. `rm` removes one file or an
empty folder. Published content is always read-only.

Use `local-backup export` to download the drive as JSON, and
`local-backup import` to merge a backup without replacing different files.
This text-only drive is capped at 2 MiB and stays in the same browser profile
and site origin. It is not encrypted or synced; clearing site data can erase it.

### Peer-to-peer file transfer

To send a draft directly, run `p2p send /local/drafts/hello.md`.
On the other browser, run `p2p receive /local/incoming.md`, enter the one-time
code, and accept. Existing files aren't overwritten; if storing the received
file fails (for example it is binary or exceeds the drive limit), you can
still download it. Without paths, the normal file picker and download flow
is unchanged.

Open the terminal in two browsers on HTTPS or localhost. Keep both tabs open.

1. Run `p2p send` and choose one file. Copy the one-time code and share it
   privately with the intended recipient. Anyone with the code can receive the file.
2. On the other device, run `p2p receive` and enter the code at the hidden
   prompt within five minutes. Check the name and size, then type `y` to accept.
   Pressing Enter alone declines.
3. Click **download** when the file arrives. The sender gets a receipt when the
   receiving browser has the complete file, before it is saved to disk.

The receiver buffers the file in memory, so transfers are limited to 128 MiB.
Use Ctrl+C or **cancel** to stop. Start again with a new code after an interruption.

[PeerJS Cloud](https://peerjs.com/server/cloud) handles signaling. Google and
Cloudflare STUN help WebRTC find a direct path. Peers and connection services
may see your IP address. The browsers use the code to derive separate routing IDs
and authenticate the WebRTC certificate fingerprints with HMAC-SHA-256. The
filename and bytes travel over the encrypted data channel after verification.

On networks that require a relay, use `p2p send --turn` or `p2p receive --turn`.
Paste temporary WebRTC credentials from your TURN provider at the hidden prompt.
It accepts an `RTCIceServer` object with `urls`, `username` and `credential`, an
array of servers, or a JSON response containing `iceServers`. Use short-lived
credentials, never a provider API key. Each browser uses its own settings for
that transfer only. [PeerJS retired its public TURN service](https://github.com/orgs/peers/discussions/1172),
so the default configuration uses STUN only.

For automatic relay fallback, set the `P2P_TURN_ENDPOINT` build environment
variable (or the GitHub Actions repository variable of the same name) to a public
HTTPS URL. The browser makes a GET request on each transfer and expects the same
JSON as the prompt. Allow the site origin through CORS and issue short-lived
credentials with rate limits. The URL is public in the built JavaScript. Keep
provider keys on the server. If the endpoint fails, the transfer still tries a
direct connection. An explicit `--turn` overrides the endpoint.

### Writer

Run `writer` at the website prompt to start a blank Markdown buffer or
`writer notes.md` to choose its download name. The editor loads on demand.
Press `i` to type and Escape to return to Vim Normal mode. On a touch screen,
tap the editor to type and the mode label to return to Normal mode.

Write and read in the same buffer. Headings, emphasis and links reveal their
Markdown on the active line. A matching closing fence immediately frames the
code block and shows its language. You can edit the highlighted code directly.
Move onto either fence to edit it. Tables, equations and blog headers render
when you move out of them. Click a rendered block to edit its source.

With Tide, typing quickens the waves. Pause for a few seconds and the stars
brighten as the cursor glows with the swell. An occasional period or idle
cursor drops a bead into the water. Starlight and reflections briefly light
the text they cross. Rain collects on headings and horizontal rules.

Markdown headings form a constellation that follows your place as you scroll.
Insert mode dims the background behind the paragraph. Visual mode draws
particles toward the selection. The scene slows while you enter a command.
Try Backspace, `u` and `:w` to see a letter dissolve, a ripple reverse and
a soft pulse on save. These effects leave the buffer and downloads untouched.
Run `bg still` before opening Writer to turn them off. Writer also respects
reduced motion, increased contrast and forced colors.

Run `colorscheme` at the website prompt or `:colorscheme` inside Writer to
compare syntax colors. Aurora is the default, Ember favors warm tones, Tide
uses blues and teals, and Arcade has vivid pink and lime accents. Choose a
palette with `:colo tide` or **Menu → Syntax colors**. The choice stays in
this browser and applies to Writer and published code blocks. Use
`colorscheme reset` to restore Aurora. The palette values live in
`shell/syntax.ts` and leave the terminal text and background unchanged.

| Normal mode | Action |
| --- | --- |
| `:post` | Create a blog post with title, description, date and `draft: true` |
| `:e` | Upload UTF-8 files or a project ZIP. Drag and drop works too. |
| `:e blog/cache.mdx` | Create or select a buffer by its project path |
| `:example` | Open a working MDX draft with a TSX component and TypeScript helper |
| `:buffers` / `:b 2` | Choose a buffer or jump to number 2 |
| `:bn` / `:bp` | Next or previous buffer, keeping undo and cursor position |
| `:bd` / `:bd!` | Close the current buffer or discard it without saving |
| `:export` | Download all buffers and their relative paths as `writer.zip` |
| `:w` or Ctrl/Cmd+S | Download the buffer under its current filename |
| `:w notes.md` | Download under a new name |
| `:wq` | Download and quit. Multiple buffers download as a ZIP. |
| `:q` / `:q!` | Return to the shell / discard changes and quit |
| `v` / `V` | Select characters or lines for editing and formatting |
| `:format` | Insert or format headings, lists, links, code, tables, equations and more |
| `:outline` | Jump to a Markdown heading |
| `:menu` or F1 | Open the writer menu |
| `:help` | Show key bindings |

Buffers stay in memory. Download a copy before closing the tab. Writer accepts
`.md`, `.markdown`, `.mdx`, `.txt`, `.ts` and `.tsx` files. Project ZIPs support
64 files, 2 MiB per file and 8 MiB total. Opening a file adds it to the
project. An existing buffer with the same path stays intact. Saving downloads
a copy to your device. It never updates Git or publishes a post.

#### Writing MDX

Start with `writer`, then run `:example` or choose **Menu → MDX example**.
Select **Run** to enable the **+64 bytes** button. Change `bytes={128}`
to `bytes={256}` and watch the static result update. Use `:bn`
to edit the TSX component and again to edit its TypeScript helper. Press
Ctrl+Space in Insert mode for completions and Tab to accept one.

For your own project, use `:e _includes/components/Cycles.tsx` to create a
typed component. This site uses SSX for JSX rendering.

```tsx
export default function Cycles({ count }: { count: number }) {
  return <strong>{count} cycles</strong>;
}
```

Run `:e blog/latency.mdx` to use it. MDX accepts JSX and JavaScript exports
directly. Keep TypeScript annotations in separate `.ts` or `.tsx` buffers.

```mdx
---
title: Latency
date: 2026-12-12
draft: true
---

import Cycles from "../_includes/components/Cycles.tsx"

An L1 hit takes <Cycles count={4} />.
```

The current paragraph shows both source and output. Move off the paragraph
to read it, or return with the cursor to edit it. A default TSX component uses
props from the first matching MDX import when available, otherwise it renders
with empty props. Inline messages report syntax, type and rendering errors.
The preview resolves `#ascii`, `#ui`, `#hooks` and relative TypeScript imports within the open project.
The full Lume build supplies site data, plugins and any external packages.

The compiler loads in a worker when you open MDX, TypeScript or TSX.
Component code runs in a separate worker inside a sandboxed frame. Output
is isolated from the page. Native controls work immediately. Select **Run**
only for trusted client modules, inline scripts or event handlers. Press Escape to return
to the editor. Plain Markdown keeps HTML disabled, shows remote images as
labels and loads KaTeX on demand for equations.

Use `:export` to preserve imports. Review the source before extracting the
ZIP into your local site, then run `bun run serve` to check the draft.
Remove `draft: true` when ready to publish.

### ASCII in MDX

Open `writer`, choose **Menu → ASCII example** or type `:example ascii`, then
select **Run**. To use the same renderer in a post, put this in a `.mdx` file.

```mdx
import { ASCII } from "#ascii"

export function Demo() {
  function draw({ surface, width, height, time }) {
    surface.mark({
      x: width / 2, y: height / 2,
      width: 100, height: 100,
      angle: time, color: "#92e9ac", light: 1
    })
  }

  return <ASCII height={300} animate label="Rotating green square" draw={draw} />
}

<Demo />
```

The compiler mounts the enclosing exported component. It can also live in a
`.tsx` file. Each instance has its own canvas and clock. Omit `animate` for
a static illustration. See the [drawing API](_docs/ascii-renderer.md#article-demos)
for paths, canvas images, style options and manual redraws.

For 3D, open **Menu → 3D example** or type `:example 3d` in Writer. Select
**Run** to see a shaded cube. Use [`surface.mesh` for solid faces or
`perspective` for points](_docs/ascii-renderer.md#3d-in-mdx).

### Article controls

Use a `.mdx` file for interactive articles. In the terminal, `writer example.mdx`
opens a blank buffer. Press `i`, paste the following example and choose **Run**
beneath the rendered counter.

```mdx
import { Button, ButtonGroup, Output, Panel, ref } from "#ui"

export function Counter({ start = 0 }) {
  "use client"
  const output = ref()
  let count = start
  function step() { output.current.value = String(++count) }
  return (
    <Panel title="Counter">
      <ButtonGroup>
        <Button onClick={step}>step</Button>
        <Output ref={output}>{start}</Output>
      </ButtonGroup>
    </Panel>
  )
}

<Counter start={4} />

<Counter />
```

Each copy keeps its own count. The build renders the initial output and
disabled controls. The browser runs the function once per instance to bind
the refs and events, then enables the controls. Handlers change the DOM
explicitly. Read `ref.current` after mount. An ordinary `ref()` points to
an output. TSX can name another native element with `ref<HTMLInputElement>()`.

Move the import and function to `_includes/components/Counter.tsx` to reuse it.
Keep `"use client"` as the first statement inside the exported function and
import it with `import { Counter } from "../_includes/components/Counter.tsx"`.
No `<Client>` marker is required. Pass JSON data across a client boundary.
Use one synchronous client function per demo. Compose plain components
inside it and initialize local state deterministically on both passes.

| Component | Usage |
| --- | --- |
| Button | `<Button onClick={step}>step</Button>` calls a local handler |
| ButtonLink | `<ButtonLink href="/projects/bjit/">project</ButtonLink>` is a normal link |
| CommandButton | `<CommandButton command="posts" href="/#writing">posts</CommandButton>` uses the shell with an optional fallback URL |
| Panel | `<Panel title="Tape">…</Panel>` groups content in a fieldset |
| ButtonGroup | `<ButtonGroup>…</ButtonGroup>` wraps controls to fit |
| Output | `<Output ref={output}>0</Output>` displays a value |
| Slider | `<Slider label="length" min={1} max={8} value={4} onInput={resize} />` |
| Checkbox | `<Checkbox label="show bytes" checked onChange={toggle} />` |
| Select | `<Select label="mode" onChange={choose}><option>source</option><option>folded</option></Select>` |
| TextInput | `<TextInput label="moves" value=">>>>" onInput={edit} />` |

The fields use native input and change events. Read `event.currentTarget.value`,
`.valueAsNumber` or `.checked`. Use `disabled` to keep a particular control
disabled after mounting. Use `#hooks` for custom DOM work. Links and shell
commands stay inert in Writer, including after **Run**. Plain links and
command buttons in a post need no client directive.

### Browser hooks

Import from `#hooks` in site code or Writer. An existing browser module such as
`startup.ts` can call `useMount(() => { ... })` directly. It runs once when
the DOM is ready, or immediately if the page has already loaded.

In an MDX buffer such as `untitled.mdx`, you can call `useMount` directly
inside an exported component. Select **Run** under the preview and open
the browser console to see the messages.

```mdx
import { useMount, useInterval } from "#hooks"

export function Test() {
  useMount(() => {
    console.log("Mounted!")
    useInterval(() => console.log("Tick"), 1000)
    return () => console.log("Unmounted!")
  })
  return <p>Mateo</p>
}

<Test />
```

Use a named import and call `useMount` as a statement at the top level of
the component body. Return one HTML element and pass JSON-compatible props.
The component runs once for static markup and again in the browser to set
up its hooks. Keep side effects in the mount callback. Each rendered element
gets its own cleanup. This inline form needs no `<Client>` tag.

For a separate TSX component, save this as `_includes/components/Counter.tsx`.

```tsx
import { Client, useEventListener, useMount } from "#hooks";

useMount("[data-counter]", button => {
  let count = Number(button.dataset.counter);
  useEventListener(button, "click", () => {
    button.textContent = String(++count);
  });
});

export default function Counter({ start = 0 }: { start?: number }) {
  return (
    <>
      <button type="button" data-counter={start}>{start}</button>
      <Client src="_includes/components/Counter.tsx" />
    </>
  );
}
```

Import `Counter` in a page and render `<Counter start={3} />`. Lume runs the
component function to produce HTML. `<Client>` tells Lume to bundle that file
for the browser on pages that use it. Put `useMount` **at module scope** so it
runs when the browser imports the file. It does nothing during static rendering.
Each matching button gets its own count. Pass per-instance values through
`data-*` attributes. Keep browser globals inside the callback.

`src` is a project-root path with a `.ts` or `.tsx` extension, without a leading
slash. If a component imports build-only code, put its hooks in a separate
`.ts` file and point `<Client>` at that file. You can also import `Client` from
`"#hooks"` directly in MDX. Keep it and its target in the same JSX block
because Writer gives each block its own frame. Press **Run** to test the
browser code there. The exported files use the site's built-in `#hooks`.

| Hook | Behavior |
| --- | --- |
| `useMount(setup)` | Run once for this document |
| `useMount(selectorOrElement, setup)` | Run for each matching element on insertion, clean up on removal |
| `useUnmount(cleanup)` | Register extra cleanup during setup, or return a cleanup function from setup |
| `useEventListener(target, type, handler, options?)` | Subscribe with typed DOM events |
| `useInterval(fn, ms)` / `useTimeout(fn, ms)` | Schedule a timer, or pass `null` to skip it |
| `useMediaQuery(query, fn)` | Receive the current match and subsequent changes |
| `useWindowSize(fn)` | Receive `{ width, height }` immediately and on resize |

Each hook returns a stop function. Hooks called synchronously inside setup
are stopped automatically in reverse order when the element is removed,
the mount is stopped, or the page is discarded. For work started later
inside an event or after an `await`, keep the stop function yourself.
Update the DOM directly when state changes. SSX does no client-side re-rendering.

### Adding virtual files

Put a UTF-8 text file directly in `shell/files/`, for example `shell/files/now.txt`.
Rebuild with `bun run build` or refresh after the development server rebuilds.
The shell lists it in `ls ~`, completes its name with Tab and reads it with
`cat ~/now.txt` or `open ~/now.txt`. The opening transcript lives in
`index.page.tsx` and stays the same when you add files.

Use a filename starting with a letter or number, followed by letters, numbers,
dots, underscores or hyphens. The shell reserves `banner.txt` for the navigation
bar and `posts` and `projects` for the generated directories. Files in `shell/files/` are public
at the corresponding URL, even when they don't appear in the transcript.

The virtual home contains `banner.txt`, `about.txt`, `README.txt`, `posts/` and
`projects/`. If a post and a project share a filename, use the directory
name to select one, for example `open /projects/emulator`. A bare filename
checks the current directory first, then posts, then projects.

A small loader is included on each page. The command handler and generated
`/shell/posts.json` index load only when the prompt is focused or used. Production
pages use content hashes in the module and index URLs so returning visitors
get updated commands and listings. The shell caches text on the first read. Article bodies
load on demand. The index uses generated page URLs, including custom
permalinks, and excludes drafts from production. Article pages show the formatted article
as `cat` output and start the prompt in `/posts` or `/projects`. Terminal history lasts for the current page.

This is a site navigation UI, with no server shell, OS image, WebAssembly runtime, or
terminal library. Typed commands and fetched files render as plain text. The
banner replays its static markup. Utilities such as `writer` and `p2p` can read
local files you explicitly select in the browser's file picker.



## TypeScript development

All authored executable code uses TypeScript (or TSX for page templates). Run `bun run check` for strict whole-project type checking; `bun run build` also runs this check before generating the site. Lume transpiles browser modules to ES2022. Production builds use Rollup before Terser to combine startup code and preserve lazy imports. Local serve mode keeps individual modules for live reload. The browser never receives TypeScript, compiler libraries, or type declarations. Use explicit `.ts` extensions in source imports and `import type` for types.

## Adding shell utilities

Create a TypeScript module directly under `shell/commands/`. For example,
`shell/commands/greet.ts`:

```ts
// @command {"usage":"greet [name]","description":"greet a visitor"}
import type { Command } from "../types.ts";

export default {
  execute(args, ctx) {
    ctx.print("Hello, " + (args.join(" ") || "visitor") + "!");
  },
} satisfies Command;
```

The lowercase filename (without `.ts`) is the command name. The first line
is inert JSON metadata; it supplies the usage and description. Lume generates
`_site/shell/commands.generated.js`, a registry of metadata and lazy import
functions. The build never imports the utility implementation into Node.
No manual registry entry, help text, autocomplete list, or asset registration
is needed. Rebuild or save in serve mode, then refresh the browser and type
`greet Mateo`. Use `help greet` for command-specific help.

Base commands live in `shell/base.ts` and load together when the shell mounts.
Utilities are separate browser modules, requested only on execution (or explicit
custom argument completion). Browser module caching avoids downloading a
utility again on subsequent invocations. Names are resolved from the registry,
not from arbitrary user-entered module paths.

`execute(args, ctx)` may be synchronous or asynchronous. The context exposes:

| Helper | Purpose |
| --- | --- |
| `ctx.print(text)` | Append plain text |
| `await ctx.input(prompt)` | Read one raw line from the console |
| `ctx.append(element)` | Append a DOM element |
| `ctx.clear()` | Clear scrollback |
| `ctx.read(path)` | Read a virtual file asynchronously |
| `ctx.list(path)` | List a virtual directory |
| `ctx.path(value)` / `ctx.existing(value)` | Resolve / validate a path |
| `ctx.isDirectory(path)` | Test a resolved path |
| `ctx.changeDirectory(path)` / `ctx.open(path)` | Navigate the virtual filesystem |
| `ctx.row(name, detail, article, command)` | Render a clickable row (pass null for article to execute a command) |
| `ctx.cwd`, `ctx.history`, `ctx.files`, `ctx.posts`, `ctx.projects` | Current directory and snapshots of shell data |
| `ctx.signal` | AbortSignal for the execution; pass to fetch or check throwIfAborted() to support Ctrl+C |

Throw an Error to display a command error. Keep typed input as text rather
than assigning it to innerHTML. These modules run entirely in the browser.
They can ask the visitor to choose files and cannot run OS commands.

For argument completion, add `"completion":"path"` or
`"completion":"command"` to the metadata for the built-in completers.
For custom completion, add `"completion":"custom"` and implement
`complete({ args, token, prefix }, ctx)` in the default export, returning an
array of strings or a promise of one. `args` contains the completed arguments,
`token` is the current partial argument, and `prefix` is the preceding
input. The shell filters and applies matches, discarding results if the user
continues editing. Completion can load that utility but must not execute it.
See `shell/commands/bg.ts` for an example. Modules and any helper files
under `shell/commands/` are public browser assets; place non-command
TypeScript helpers in a subdirectory and never put secrets there.

## Interactive console input

A command can pause and read a line from the existing terminal input:

```ts
import type { Command } from "../types.ts";

export default {
  async execute(_args, ctx) {
    const name = await ctx.input("Your name:");
    const language = await ctx.input("Favorite language:");
    ctx.print(`${name} likes ${language}.`);
  },
} satisfies Command;
```

Press Enter to submit a response. The shell preserves spaces and empty
strings. Responses stay out of command history. The default prompt echoes
the response in scrollback. Pass `{ secret: true }` to mask the input and
echo only `[hidden]`. Pass `{ multiline: true }` for a text area that accepts
multiline pastes and Shift+Enter. Ctrl+C aborts `ctx.signal` and rejects
the pending prompt with `AbortError`. Await each question in turn.

Commands and ordinary responses default to 500 UTF-16 code units. Set
`maxCommandLength` in a utility's metadata for longer command lines.
Use `maxLength` for a response limit in UTF-16 code units or `maxBytes` for
a UTF-8 byte limit. The shell checks the complete response on submission
and leaves oversized input in the editor for correction.

## Local cryptography with mcrypt

Run `mcrypt --help` in the site's terminal. Use `mcrypt --list` for the
algorithm names and `mcrypt hash --help` for command-specific options.
Tab completes commands, flags, algorithms and formats. Each operation runs
in a dedicated browser worker on HTTPS or localhost. Ctrl+C cancels it.

| Example | Result |
| --- | --- |
| `mcrypt hash abc` | SHA-256 digest in lowercase hex |
| `mcrypt hash -a sha3-512 'hello world' -f base64` | SHA3-512 digest in Base64 |
| `mcrypt hash -a blake2b -l 32 -i hex 00010203` | 32-byte BLAKE2b digest of four bytes |
| `mcrypt hash -a cshake128 -c example -l 16` | 16-byte customized digest of prompted input |
| `mcrypt mac 'hello world'` | HMAC-SHA-256 tag using a prompted key |
| `mcrypt mac -a kmac256 --key-format hex` | KMAC256 tag using a prompted message and hex key |
| `mcrypt random -l 24 -f base64url` | 24 random bytes in unpadded Base64URL |
| `mcrypt derive --label example` | Random salt and a password-derived key |

Omit the message for a hidden prompt. Inline arguments stay in history.
Use `--` before literal text starting with a dash, or `''` for an empty
message. Passwords and MAC keys always use a hidden single-line prompt.
Results, including generated keys and decrypted text, appear in scrollback.

### Hashes and message authentication

Choose a hash with `-a` / `--algorithm`. Options include SHA-2 (256, 384,
512), SHA-3 (224, 256, 384, 512), BLAKE2b, SHAKE and cSHAKE. The `mac`
command supports HMAC with SHA-2, KMAC and KMACXOF. The SHAKE and KMAC
families offer 128 and 256 variants. Use `-c` / `--custom` to supply a
UTF-8 customization string for cSHAKE, KMAC or KMACXOF.

Messages accept up to 1 MiB and MAC keys accept 1–4096 bytes after
decoding. Choose the message encoding with `-i` / `--input` and the MAC
key encoding with `--key-format`. Both default to `utf8` and also accept
`hex`, padded `base64` and unpadded `base64url`. Use `-f` / `--format`
for output in any of the three binary encodings (default `hex`). Use
the prompt when a hex message exceeds the 1,400,000-character command limit.

Pass `--check` with the full digest or tag in the chosen output format.
Use the same algorithm, length and customization as the original.
For example, this prints `Verified` when the SHA-256 digest matches.

```sh
mcrypt hash abc --check ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad
```

### Variable output and key derivation

`-l` / `--length` counts bytes before encoding. Random bytes, derived
keys, SHAKE, cSHAKE, KMAC and KMACXOF default to 32 bytes and accept
1–65536 bytes. BLAKE2b defaults to 64 and accepts 1–64. SHA-2, SHA-3
and HMAC always use the full digest length.

`derive` prints a 16-byte salt in hex and the key in the requested
format. To reproduce the key, pass the printed salt with `--salt`
and reuse the password, purpose label and output length. It uses the
Argon2id profile below, then expands the master key with KMAC256 using
the salt as context and `mcrypt:derive:v1:` followed by the required
`--label` as customization. This keeps derived keys separate from the
message encryption key. The project's JavaScript implementations are
educational and do not guarantee constant-time execution or secure erasure.

### Encryption and decryption

Run `mcrypt encrypt`. Type or paste up to 1 MiB of UTF-8 plaintext,
press Enter, then enter a single-line password of 1–4096
UTF-8 bytes. The editor uses LF for line breaks. Copy the entire output
string. Run `mcrypt decrypt`, paste that string and enter the same password.

Use `mcrypt encrypt --help` or `mcrypt decrypt --help` for the available
options. Both commands accept `-i` / `--input` and `-f` / `--format`.

| Command | Input | Output |
| --- | --- | --- |
| `encrypt` | Plaintext bytes, default `utf8` | Packet, default `base64url` |
| `decrypt` | Packet, default `base64url` | Plaintext bytes, default `utf8` |

Both sides also accept `hex`, padded `base64` and unpadded `base64url`.
Only the plaintext side accepts `utf8`. Use a binary output format for
arbitrary bytes. For example, these commands encrypt three bytes and
recover them as `00ff80`. Paste the packet at the second command's prompt.

```sh
mcrypt encrypt --confirm -i hex -f base64 --aad notes 00ff80
mcrypt decrypt -i base64 -f hex --aad notes
```

- `encrypt --confirm` asks for the password twice and stops on a mismatch.
- `--aad TEXT` binds public, nonempty UTF-8 context to the message. The
  packet omits this text. Supply it exactly on decryption or verification.
- `decrypt --verify-only` checks the tag without decrypting the message.
  It prints `Verified` on success. Omit `--format` in this mode.

Compact packets carry no tool name, algorithm identifier or version
field. The decoded length reveals the plaintext size plus 44 bytes.

| Offset | Length in bytes | Field |
| --- | --- | --- |
| 0 | 16 | Random salt |
| 16 | 12 | Random nonce |
| 28 | N | Ciphertext |
| 28 + N | 16 | Poly1305 tag |

Argon2id v1.3 derives a 32-byte master key from the password and salt
using 64 MiB, three passes and four lanes. KMAC256 expands it to a 32-byte
key with the salt as context and `mcrypt:kdf:v1:chacha20-poly1305` as the
customization string. ChaCha20-Poly1305 authenticates `0x01 || salt || nonce`
followed by the optional `--aad` bytes as additional data. The worker
supplies the implicit v1 byte locally and verifies the tag before
recovering the plaintext.

Decryption also accepts legacy `mcrypt1.` strings whose Base64URL payload
starts with the explicit version byte. Older clients require an update
to read compact messages. The independent vectors in `tests/mcrypt.test.ts`
cover both encodings.

## Shared command argument parsing

The registry exposes `ctx.parseArgs(args, schema)` to every command.
Use it only when you need structured arguments; raw `args: string[]`
still works unchanged. The shell handles quoting before passing argv.

```ts
const subcommands = ["encrypt", "decrypt"] as const;

const { subcommand, values, positionals } = ctx.parseArgs(args, {
  subcommands,
  options: {
    key: { type: "string", short: "k", required: true },
    count: { type: "number", short: "n", default: 1 },
    verbose: { type: "boolean", short: "v" },
  },
  minPositionals: 1,
});
```

With `subcommands`, the first positional is a required verb and is
returned separately. The positional bounds apply to the remaining
arguments. TypeScript infers the literal subcommand union, each option's
type, and whether an option may be undefined. Boolean flags default to
false, other optional values to undefined; specify `default` to override.
A required option must be supplied or have a default.

Supported forms include `--key=value`, `--key value`, `-k value`,
`-kvalue`, combined short flags such as `-vn3`, and negative numeric
values. Options may appear anywhere before `--`, which ends flag parsing.
Use `--` before positional text beginning with a hyphen. Repeated
value-taking options use the last value. Unknown options, missing
required values, unknown subcommands and invalid numbers throw an
`ArgumentError`; the dispatcher prints the message and the command's
registered usage. The existing `help <command>` and custom completion
interface are unchanged. See `shell/commands/mcrypt/cli.ts` for a command
that shares its options and algorithm lists with its completer.

The parser is a standalone pure function in `shell/arguments.ts`, also
exported by the registry. Run `bun run test` for its unit tests.

## Background animations

All animation source lives in `backgrounds/`. The terminal's `bg` utility
loads lazily from `shell/commands/bg.ts`.
The build draws Tide's sky as one SVG path shared by three glow layers.
The browser animates the stars and waves on the same clock. Other weather
effects and the galaxy load on demand.

| Source | Purpose |
| --- | --- |
| `backgrounds/main.ts` | Mount the background and react to preset changes |
| `backgrounds/frames.ts` | Display timing, visibility and motion preferences |
| `backgrounds/particles.ts` | Star positions, drift and glints |
| `backgrounds/scene.ts` | Live positions and lighting shared with the prompt |
| `backgrounds/presets.ts` | Built-in scenes, layer schema and validation |
| `backgrounds/library.ts` | Published custom presets and default |
| `backgrounds/engine.ts` | Scene lifetime, keyframes and layer order |
| `backgrounds/radiance.ts` | Shared geometry and light buffer |
| `backgrounds/ascii.ts` | Font atlas, brightness and edge classification |
| `backgrounds/ascii-canvas.ts` | Canvas2D atlas masks, tint and glow |
| `backgrounds/ascii-gpu.ts` | WebGPU glyph rendering and Gaussian glow |
| `backgrounds/vectors.ts` and `backgrounds/patterns.ts` | On-demand procedural path geometry |
| `backgrounds/weather.ts` | Matrix columns, saved ASCII streams and glass effects |
| `backgrounds/fronts.ts` | Weather cycle, intensity and ice rebounds |
| `backgrounds/rain.ts` | Falling drops, banner impacts and puddle ripples |
| `backgrounds/rain-glyphs.ts` | Prompt sprites for rain, hail and sleet |
| `backgrounds/snow.ts` | Drifting crystals and powder on the banner during snowfall |
| `backgrounds/galaxy.ts` | 3D ASCII Milky Way |
| `backgrounds/galaxy-layout.ts` | Visible terminal output and camera easing |
| `backgrounds/galaxy-space.ts` | Spiral path and camera orientation |
| `backgrounds/perspective.ts` | Shared perspective camera for Galaxy and MDX |
| `backgrounds/galaxy-particles.ts` | Seeded bulge, spiral arms, disk and field stars |
| `backgrounds/galaxy-light.ts` | Spiral dust absorption and depth-sorted star light |
| `_includes/ascii/mesh.ts` | Clipped, depth-tested solid faces for MDX |
| `backgrounds/galaxy-arm.ts` | Fine strands of stars inside the spiral arm |
| `backgrounds/pixels.ts` | Tide facets and Ember masks |
| `backgrounds/tide.ts` | Wave heights, reflected starlight and ripples from the command line |
| `shell/effects/` | Typing, deletion, history recall and the idle cat |
| `backgrounds/types.ts` | Shared renderer interfaces |

Use `bg` or `bg list` to list presets, `bg <preset>` to switch,
`bg current` to check the current selection, `bg off` to disable animation,
and `bg reset` to restore the site default. Preset names tab-complete.
The navbar's backgrounds button runs `bg`.

Backspace and Delete release edited letters into the active scene. In Tide,
letters splash into the waves and send ripples through the surrounding dots.
History brings them back from nearby stars or, when none are in reach,
from the water. Terrain traces nearby mesh edges and Galaxy sends letters
along the disk's tilt to a moving star. Rain follows the wind and Matrix
uses the live columns. Prompt animations can borrow a rain or ember sprite
from the particle they touch.

Up and Down keep a shared command prefix in place and draw the changed
letters back into the prompt. The text is immediately editable. Freshly
typed letters and the line that sweeps toward the cursor on `clear` pick
up the scene's colors. Long edits share a limited number of animated letters.

A pixel cat visits an empty prompt after 30 seconds. It looks toward the
moving letters and steps aside as you type. Run `pet` to call it
immediately, `pet off` to disable visits, or `pet on` to restore them.
The preference is saved in this browser. These effects stay off for
`bg off`, reduced motion, increased contrast and interactive response fields.

The built-ins are tide (default), matrix (Phosphor storm), rain (Wind against
the pane), galaxy (3D ASCII Milky Way), terrain, embers and still.
`bg terrain` carries each bright contour with its ridge as new rows appear
at the horizon.
`bg rain` cycles through showers, hail, another shower, sleet and snow.
The wind continues across phases. Each kind of precipitation clears before
the next begins. Showers vary from fine punctuation to heavy slashes, with
small splashes on the banner and ripples on the ground. Hail bounces twice
and sleet makes one low skip. A saved Snow selection opens Rain.
During snowfall, small pixel flakes and spinning six-armed crystals
settle on the banner. Typing gently parts nearby flakes. Deleting or
recalling a letter lights the flake it touches, and `clear` sends a gust
out from the cursor.
`bg matrix` leaves the characters in place as the light passes between rows.
Rain and Matrix both use fewer particles in portrait layouts.
`bg galaxy` keeps the terminal steady as the camera orbits the galaxy.
Move the mouse to shift the viewpoint slightly. Nearby stars pass faster
than the distant spiral. Dust lanes cross the warm central bulge, and
individual stars occasionally brighten and fade. As lines fill the screen,
the camera dives into an arm and tightens the view between twisting
filaments. Trails sweep underneath and recede around the bend on the
right. Run `clear` to pull back to the whole galaxy. Reduced motion skips
the flight and mouse movement.
`bg tide` places drifting stars above softly glowing waves across the bottom
third of the screen. Larger swells arrive in sets. Stars glint on the water
below them, and ripples bend the reflected light. Recalling a command briefly
brightens its source stars and their reflections. Water occasionally
beads on a `visitor@web` prompt and falls into the waves.
Each visible non-space character you type has an independent 1 in 8 chance
of dropping a copy when there is water below it. The original stays editable.
Its reflection tilts with the water just before impact.
`bg embers` sends flickering green cinders upward with faint, pixelated smoke trails.
When a letter hits a cinder, the tip brightens first, followed by the smoke.
All animated presets draw on each browser animation frame, using elapsed
time to keep motion consistent across refresh rates. The renderer ignores
frame caps in older saved presets.
Change the default in `backgrounds/library.ts`, or edit the scene definitions
in `backgrounds/presets.ts`. Presets are normalized to version 1, at most
12 layers, with bounded numeric fields and validated colors. Previously
saved browser presets remain selectable.

Every live background uses the [ASCII renderer](_docs/ascii-renderer.md).
Each layer contributes marks, paths or masks to one scene. A 3×3 sample
grid per cell captures the combined light and color. The classifier uses
stroke direction for coherent edges and measured font coverage for shading.
Canvas2D and WebGPU share one pixel-aligned glyph atlas. Glow is applied
separately to preserve the edges of the letters.

Rain keeps the wind direction each drop encountered at the start of its fall.
The galaxy has 25,000 seeded stars and rotating, reactive spiral arms in
green and lavender around a warm core. Reduced motion pauses animation, increased contrast
hides the background, and hidden tabs suspend animation. The terminal keeps
its usual phosphor color for reading.

The production `startup.js` bundles Tide, the ASCII renderer, the font
preference and the prompt loader in one request. The preloaded font has
priority. Empty scenes such as `bg off` require no rendering surfaces.
A visible scene starts on Canvas2D and switches to WebGPU when available.
Additional procedural paths, other weather effects, the terminal session
and utilities load on demand. The build parses the minified JavaScript and
checks an 18 KiB gzip budget for startup including WebGPU.

## Display styling

`transitions.css` eases link highlights and fades in new command results.
The command echo and caret stay on the text grid. Short scrolls stop as soon
as typing resumes. Browsers with cross-document View Transitions crossfade
between pages. During a preset change both scenes keep moving for 280 ms,
and prompt effects follow the new scene immediately. Reduced motion,
increased contrast and forced colors skip these transitions.

`style.css` uses a sharp, unfiltered text layer, with a faint fluorescent
phosphor halo instead of scanlines, a pixel mask, or backdrop blur. Regular
text has a short, low-opacity halo; headings and bold text emit a slightly
stronger glow. The inherited `--phosphor-strength` varies gently over 10.8
seconds and the terminal has occasional sub-1% opacity dips. Code tokens
retain their syntax colors and use a smaller, matching-color halo.
The background animations are not affected by these fluctuations.
Reduced-motion disables both display animations; increased contrast also
disables the halos. The CRT comparison page was temporary and has been
removed after judging.
