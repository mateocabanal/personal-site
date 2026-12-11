# Personal website

Lume 4 + MDX + SSX (TSX). Run `bun install` and `bun run serve` with Node.js 24+ available on PATH.

`bun run build` generates the static site in `_site/`. Deploy only that directory.

- Prism highlights fenced code at build time. the dark Prism Tomorrow stylesheet is attached only to pages containing highlighted tokens.
- KaTeX renders at build time; its CSS and WOFF2 fonts are emitted only if rendered math exists, and only math pages link its stylesheet.
- Pagefind indexes the site at build time. Use `<pagefind-searchbox></pagefind-searchbox>` or the Pagefind modal components to enable automatic UI loading. For a custom search UI, use `data-pagefind-search` on an HTML element or explicitly reference a `/pagefind/` asset from a script or stylesheet link. Otherwise generated search assets are omitted from clean production builds.
- Set `LUME_GOOGLE_FONTS` to a valid Google Fonts stylesheet URL to self-host Google fonts.
- Add `favicon.svg` at the root to enable favicon generation.
- Lume CMS is available in local serve mode only.
- PurgeCSS runs after Sass and UnoCSS; add safelist entries for runtime-generated class names as needed. Vendor CSS is preserved separately.

Before deployment, configure the real site URL (for example with Lume's `--location` option), add a document layout and run the HTML validator.


## Writing

Create a Markdown or MDX file under `blog/` with frontmatter:

```yaml
---
title: My first entry
date: 2026-12-10
description: A short summary.
---
```

The homepage automatically lists published entries in reverse chronological order. The shared TSX layout handles the article heading, navigation and styles. Set `draft: true` to exclude a post from production. The site uses native CSS and system fonts, with a phosphor-green CRT theme.


## Website terminal

The entire page is one terminal transcript with a small, browser-side command prompt. It supports
`help`, `ls`, `cd`, `pwd`, `cat`, `open`, `posts`, `about`, `clear`, and `history`.
Press Enter to run a command. The input has no visible submit button or underline.
Use Tab to complete names and the arrow keys to recall commands.

The homepage starts with the static output of `cat banner.txt`, `cat about.txt`, and
`ls posts`. The border, ASCII wordmark, navigation, introduction, and listings all belong
to that scrollback. `clear` (or Ctrl+L) clears everything above the prompt. Use
`cat banner.txt about.txt` to print the banner and introduction again. The initial
commands also appear in command history. Scrolling uses the whole page.

The virtual home contains `banner.txt`, `about.txt`, `README.txt`, and `posts/`. Published posts
appear as virtual Markdown filenames. `cat` reads a post inside the terminal;
`open` and the clickable listing entries visit its normal page. No posts are fabricated
when the blog is empty.

A small loader is included on each page. The command handler and generated
`/shell/posts.json` index load only when the prompt is focused or used. Article bodies
load only when read with `cat`. The index uses generated page URLs, including custom
permalinks, and excludes drafts from production. Article pages show the formatted MDX article
as `cat` output and start the prompt in `/posts`. Terminal history lasts for the current page.

This is a site navigation UI, with no server shell, OS image, WebAssembly runtime, or
terminal library. Typed commands and fetched article content are rendered as text; the
banner and introduction replay their existing static markup. Commands cannot access the
host filesystem or execute code. No additional dependencies are required.



## Animation Studio

Open `/animations/` or type `bg edit` in the website terminal. The editor uses the
same renderer as the site (SVG for geometric effects; batched, cached Canvas2D ASCII sprites for rain and snow). The default is starfield, with discrete drifting particles. The curated presets
are starfield, matrix (Phosphor storm), rain (Wind against the pane), snow (ASCII flakes), galaxy (3D ASCII Milky Way), terrain and still.
The older waveform/contour primitives remain available in the editor.

- Start from a preset and mix up to 12 layers: contour, wave, Lissajous, rings,
  grid, particles, scanline, spiral, rain (matrix glyphs), rain3d, snow, galaxy, radar, terrain, circuit, life and fractal. Layers can be enabled, duplicated,
  reordered and removed.
- Adjust position, scale/radii, speed, phase, frequency, amplitude, colors,
  stroke width, opacity, halo, bloom and the contour's spring parameters. Rain and
  snow have independent depth, depth variation, wind, turbulence and focus blur;
  rain additionally has glyph size and trail length/intensity, snow has flake glyph size.
- Play, pause, scrub and restart the preview; keyframe selected numeric
  properties with a loop duration. Each procedural shape continues its own
  animation; the keyframes loop rather than resetting procedural phase.
- Save named presets in local browser storage, import/export JSON, or choose
  Use on site to apply a saved preset. Undo and redo are session-local.
- To publish your own defaults and presets to everyone, choose a preset,
  click Export site library, replace the repository's `animation-library.js`
  with the exported data module, then rebuild. Nothing is written to the
  server by a visitor. The source default is `starfield`.

Shell commands: `bg` or `bg list`, `bg <preset>`, `bg current`, `bg off`,
`bg reset` (site default), `bg edit`. Preset names tab-complete. The choice is
remembered on this browser across navigation. The editor's code and stylesheet
are only requested on the studio page. No external dependencies or arbitrary
code execution. Reduced motion stops animation; increased contrast hides the
background on the blog. Animation pauses in hidden tabs.

Rain and snow use a cached glyph atlas and aim for 60 FPS. Rain falls down a discrete character grid with straight paths, sharp unblurred heads and five progressively defocused/fading tail bands. Snowflakes retain a fixed 13-cell asterisk silhouette; every occupied cell independently cycles through ASCII characters. Rain cells likewise cycle through characters without changing their straight paths or trail blur. Both expose glyph morph strength and rate. Rain wind and slant variation only change straight path slope, not the curve.

Weather presets bypass the full-screen CRT backdrop filter and apply the same subtle blur to the terminal text only. This preserves sharp rain heads and avoids recompositing a blurred full viewport each frame. The static scanline texture remains; full-screen flicker is disabled while weather is active.

The promoted rain preset uses the original Wind against the pane contender with slowly changing gusts. Every new streak samples the shared wind field at its spawn time; the angle stays constant until that streak respawns, preserving straight ASCII paths and deterministic scrubbing. The promoted preset uses nearly zero mean wind and a primary gust cycle of about 13 seconds, with coherent direction reversals across the three depth planes. Gust strength, primary/secondary angular rates and per-spawn variation are adjustable in the Animation Studio. The matrix preset is the original green Phosphor storm contender. The glass/condensation and original digital glyph rain layer types remain available in the editor.

## Rain tournament

Type `bg tournament` or open `/animations/rain/` to compare six distinct rain scenes. The original cold window rain (fog reduced by 80%), drizzle, downpour, crosswind, condensation and phosphor storm compete in 15 round-robin matches. The two live renderers share the production animation engine. Votes (win = 1 point, draw = 0.5) are local; undo, pause, replay, solo inspection and terminal-overlay toggle are supported. Contender names are revealed with the final standings. Apply any contender as a new local preset or export the voting results as JSON. The tournament retains the original contender recipes for reproducibility. The published default remains starfield.

Weather layers prefer WebGPU on supported secure origins: the existing cached glyph sprites are packed into GPU texture atlases and rendered as instanced quads, with premultiplied alpha blending. Canvas2D draws immediately while WebGPU initializes, and remains the fallback if the adapter/device is unavailable, lost or exceeds the bounded atlas budget. The WebGPU module loads only for weather layers; existing vector effects continue to use SVG. The promoted rain preset uses a pure black background; the historical crosswind tournament entry is unchanged.

The `galaxy` preset (`bg galaxy`) renders 25,000 seeded stars plus a starfield as a tilted 3D spiral disk. It rotates around its X axis every 120 seconds, with a stable core and traveling spiral-arm twist, breathing and vertical ripples coupled to the rotation. The green and pink/lavender glyphs use reduced opacity (.58) for text readability; color controls select the primary and accent hues. The Animation Studio exposes tilt, period, arm twist, arm breathing, arm vertical ripple, density (250 stars per count), glyph size and morphing. It uses the same shared sprite atlas, WebGPU upgrade and Canvas2D fallback as the weather effects.
