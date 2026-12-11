export const title = "Animation Studio";
export const description = "Design and preview procedural CRT backgrounds.";
export const url = "/animations/";
export default function Studio() {
  return (<>
    {{ __html: "<!DOCTYPE html>" }}
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="color-scheme" content="dark" />
        <title>Animation Studio — mateo.term</title>
        <link rel="stylesheet" href="/animation-studio.css" />
        <script type="module" src="/animation-studio.js"></script>
      </head>
      <body>
        <header class="studio-header"><div><a href="/">← mateo.term</a><h1>Animation studio<span> / CRT</span></h1></div><div class="studio-actions"><a href="/animations/rain/">[ rain tournament ]</a><button id="undo" type="button">Undo</button><button id="redo" type="button">Redo</button><button id="apply" class="primary" type="button">Use on site</button></div></header>
        <main class="studio-layout">
          <aside class="studio-panel library" aria-label="Preset library and layers">
            <h2>Preset library</h2>
            <label for="preset">Load preset</label><select id="preset"></select>
            <label for="name">Custom preset name</label><input id="name" type="text" maxlength={32} placeholder="my-animation" />
            <div class="button-row"><button id="save" type="button">Save</button><button id="remove" type="button">Delete saved</button></div>
            <div class="button-row"><button id="export" type="button">Export JSON</button><button id="import" type="button">Import JSON</button></div>
            <input id="file" aria-label="Import preset file" type="file" accept=".json,application/json" style="display:none" />
            <button id="publish" type="button">Export site library</button>
            <p class="muted">Saved presets live in this browser. Export the site library to publish presets and the default in your repository.</p>
            <section class="layer-section"><h2>Layers <span id="layer-count"></span></h2><div id="layers" role="group" aria-label="Animation layers"></div>
              <label for="layer-type">Add layer</label><div class="button-row"><select id="layer-type"></select><button id="add" type="button">+</button></div>
              <div class="button-row"><button id="duplicate" type="button">Duplicate</button><button id="delete" type="button">Remove</button></div>
              <div class="button-row"><button id="up" type="button">Move up</button><button id="down" type="button">Move down</button></div>
            </section>
            <h2>Scene</h2><div id="scene-fields"></div>
          </aside>
          <section class="studio-workspace" aria-label="Preview and timeline">
            <div class="viewport-header"><span>LIVE PREVIEW</span><button id="overlay" type="button" aria-pressed="true">Terminal overlay: on</button></div>
            <div class="studio-viewport"><div id="preview" aria-hidden="true"></div><div id="terminal-preview" aria-hidden="true"><p>visitor@web:~$ cat about.txt</p><h3>hi, i'm mateo.</h3><p>computer science student. interested in software, systems, and understanding how things work.</p><p>visitor@web:~$ ls posts</p><p>total 0</p><p>visitor@web:~$ ▉</p></div></div>
            <div class="transport"><button id="play" type="button">Pause</button><button id="rewind" type="button">Restart</button><label for="time">Playhead</label><input id="time" type="range" min="0" max="30" step=".01" value="0" /><output id="timecode" for="time">0.00 s</output></div>
            <section class="studio-panel timeline"><div class="section-head"><h2>Keyframes</h2><span class="muted">Looped parameter automation</span></div><div class="button-row"><label for="key-property">Property</label><select id="key-property"></select><button id="add-key" type="button">+ Key at playhead</button></div><div id="keyframes"></div><p class="muted">Adjust a property, scrub to a time, then add a keyframe. Keyframes interpolate smoothly and repeat over the scene duration. Procedural motion continues independently.</p></section>
            <p id="status" role="status" aria-live="polite">Ready.</p>
          </section>
          <aside class="studio-panel inspector" aria-label="Layer inspector"><h2>Layer inspector</h2><div id="inspector"></div><p class="muted">Coordinates use a 1600 × 1000 virtual canvas. Layers are composited in order; later layers render above earlier ones.</p></aside>
        </main>
      </body>
    </html>
  </>);
}
