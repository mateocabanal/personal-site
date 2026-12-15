# Article UI design

A small TSX library for MDX posts and projects on Mateo's website. The examples use the local implementation. See the [authoring guide](../README.md#article-controls) for the supported forms.

## Authoring example

A reader steps through `>>>>` and watches the tape pointer move from 0 to 4. The post explains why BJIT can fold those four moves into one ARM64 instruction. Both copies of the demo below must work independently.

```mdx
import { Button, ButtonGroup, Output, Panel, ref } from "#ui"

export function TapeDemo() {
  "use client"
  const pointer = ref()
  let i = 0
  function step() {
    if (i < 4) pointer.current.value = String(++i)
  }
  function reset() {
    i = 0
    pointer.current.value = "0"
  }
  return (
    <Panel title="Tape pointer">
      <div>Pointer: <Output ref={pointer}>0</Output></div>
      <ButtonGroup>
        <Button onClick={step}>step</Button>
        <Button onClick={reset}>reset</Button>
      </ButtonGroup>
    </Panel>
  )
}

Four moves advance the pointer by four cells.

<TapeDemo />

Start a second copy at zero to compare their positions.

<TapeDemo />
```

To reuse the demo, move the import and exported function into `_includes/components/TapeDemo.tsx`. The post then needs only the following import and invocation.

```mdx
import { TapeDemo } from "../_includes/components/TapeDemo.tsx"

<TapeDemo />
```

## Interview decisions

- Import named exports from `#ui` in both MDX and TSX. An inline exported function and a separate TSX file support the same controls.
- Put `"use client"` first **inside the function body**. It opts that component into browser execution. The surrounding article stays static.
- The author owns the state. `<Button onClick={step}>step</Button>` binds a local callback. The handler updates the native element through `pointer.current.value`. There is no automatic redraw.
- Render `Pointer: 0` and disabled demo controls into the page. Attach refs and listeners before enabling those controls. Without JavaScript, the initial output remains readable.
- Limit framework event props and refs to `#ui` components in v1. Use the existing `#hooks` API for custom DOM work, including canvas or SVG.
- Match the bracketed controls from `banner.txt` exactly. Use plain ASCII for other controls. The site's chosen font, phosphor colors and focus treatment carry through.
- Writer includes completions, type checking, matching static previews and live demos after **Run**. Shell commands stay inert in both preview modes.

### First release

The ten component names and the `ref` helper are in scope. The table shows the props and native elements.

| Example | Behavior |
| --- | --- |
| `<Button onClick={step}>step</Button>` | Native button of type `button` for a local action |
| `<ButtonLink href="/projects/bjit/">project</ButtonLink>` | Real link that works without JavaScript |
| `<CommandButton command="help">help</CommandButton>` | Native button that uses the existing website shell |
| `<Output ref={pointer}>0</Output>` | Native output with an initial value readable before mount |
| `<Panel title="Tape pointer">…</Panel>` | A titled region with a thin border and space for the demo |
| `<ButtonGroup>…</ButtonGroup>` | A wrapping row with the banner's gaps and normal tab order |
| `<Slider label="length" min={5} max={12} value={8} onInput={resize} />` | Native range with an ASCII track, thumb and value |
| `<Checkbox label="show addresses" checked onChange={toggle} />` | Native checkbox with `[x]` and `[ ]` states |
| `<Select label="mode" onChange={changeMode}>…</Select>` | Native select with ordinary option children and an ASCII dropdown marker |
| `<TextInput label="moves" value=">>>>" onInput={edit} />` | Native text input with a visible label and bracketed field |

Form values initialize the native controls. The browser handles editing, selection and keyboard input. Each control updates its own ASCII presentation. The author explicitly updates dependent outputs in an event handler. Give handlers a typed native `event.currentTarget`.

## Implementation and verification

### 1. Prove the client boundary with Button and Output

- Add a small `#ui` entry point with separate modules for controls, refs and browser bindings. Resolve it through package imports and the MDX import transform, alongside `#hooks`. Reuse Lume, SSX and the existing page-specific bundle pipeline.
- Start with the example above using a native `div` until the layout components land. Make the inline and imported forms pass the same two-instance test before adding more controls.
- Recognize a leading function directive in the parsed source before lowering JSX. Use one rule for MDX exports and TSX exports. Generate an identity from the source path and export, plus a distinct root for each rendered instance. Test same-named exports in different modules. Discover the client entry without requiring authors to add a `Client` tag.
- During static rendering, produce the initial HTML and stable, instance-local binding markers. Keep the props that cross the boundary JSON-compatible. Keep closures in their source module. SSX discards function-valued HTML attributes, so consume event props and refs before rendering native elements. Report a source-located error for an unbound callback or ref.
- On a page with a rendered client component, load its client entry. Invoke the function once per root to recreate its local state, collect bindings and attach them to the existing elements. Check markers before enabling controls. Respect explicit `disabled` props. Reuse the mount and teardown lifecycle from `hooks.ts`. Clear refs and listeners on removal.
- Keep the initial render deterministic. Read `ref.current` in handlers after mount. In TSX, support `ref<HTMLOutputElement>()`. Default to an output ref in MDX and TSX. Test the exact snippet above in both environments.
- Keep static pages free of extra demo JavaScript. If mounting fails, leave the initial output readable and the affected controls disabled.

### 2. Share the banner controls

- Extract common styling from `style.css`. Use one style and one bracket treatment for all three controls. Preserve the literal spaces, font, glow, bright foreground, hover inversion, no wrapping within a label and visible keyboard focus. Keep the nav's border, gaps and padding on the container.
- Migrate `_includes/components/TerminalBanner.tsx` to `ButtonLink` and `CommandButton`. Keep `data-shell-file="/banner.txt"` on the nav. Give only command controls `data-shell-command`. Preserve `posts` and `ls /projects` with an optional fallback `href`, e.g. `<CommandButton command="posts" href="/#writing">posts</CommandButton>`. A demo click must never run a command or move focus to the prompt.
- Render the brackets as decoration so the accessible name is the label. Preserve the visible spelling chosen by the author. Check the plain-text output of `cat` as well as the full article.

### 3. Add layout and form controls

- Implement `Panel` and `ButtonGroup`. Keep the article column fluid. Let groups wrap before controls collide or clip.
- Build the four form controls around real, labeled inputs. Use ASCII such as `[==|----]`, `[x]`, `[ decimal v ]` and `[ >>>> ]`. Hide decorative duplicates from assistive technology. Keep focus visible, support touch and use native controls in forced colors where needed.
- Check the selected site font, small screens and the final PurgeCSS output. Scope the styles to the components so existing Markdown and shell controls remain unchanged.

### 4. Bring the same API to Writer

- Make `#ui` built in to the type libraries, module loader and preview runner. Use the same declarations, directive detection and control styles as the site. Include the UI library in Writer's lazy assets. Keep exported projects free of copied framework code.
- Render the initial HTML in the existing preview frame. **Run** activates local callbacks for that block only. Preserve the frame's navigation restrictions. Keep command controls inert even after **Run**. Editing or switching blocks must dispose old listeners.
- Test completions, invalid props and event types, inline MDX, imported TSX, two copies, saving and reopening, and a preview followed by a Lume build.

### 5. Verify before release

- Use a draft fixture with all ten components. With JavaScript off, check the initial output, disabled demo controls and usable links. With JavaScript on, step one instance four times, reset it and confirm the other stays at zero. Check keyboard, pointer and touch behavior.
- Compare the original banner and new controls in the browser at rest, hover and focus. Check wrapped groups on mobile, a second font, command fallback links, and `cat banner.txt` after clearing the terminal.
- Run `bun run check`, `bun run test` and `bun run build`. Verify draft exclusion, the existing startup budget, no unresolved `#ui` imports, and client bundles only on pages that need them. Document the authoring example and its Writer workflow.

## Scope limits

The first release stays local to this site. Keep ordinary Markdown, existing TSX components and `#hooks` working. Defer generic JSX event handling, automatic rerendering, and a public package. A deterministic render assigns controls a position and kind. Mounting checks those markers within each root before attaching handlers.
