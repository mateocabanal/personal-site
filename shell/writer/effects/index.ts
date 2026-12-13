import { syntaxTree } from "@codemirror/language";
import type { EditorView, ViewUpdate } from "@codemirror/view";
import type { Scene, WriterMotion } from "../../../backgrounds/scene.ts";
import { tonesFor } from "../../effects/tones.ts";
import { measure, type Layout, type Point } from "./geometry.ts";
import { Ink, RainBeads } from "./ink.ts";
import { Rhythm, writingEdit, easeTo, type Edit } from "./rhythm.ts";
import { constellation, drawSky, lightText } from "./sky.ts";

export function writerEffects(root: HTMLDialogElement) {
  const host = document.querySelector<HTMLElement>(".crt-aura");
  const quiet = matchMedia("(prefers-reduced-motion: reduce), (prefers-contrast: more), (forced-colors: active)");
  const canvas = document.createElement("canvas");
  canvas.className = "writer-effects";
  canvas.setAttribute("aria-hidden", "true");
  const g = canvas.getContext("2d");
  const life = new AbortController();
  const events = { signal: life.signal };
  let enabled = false, scene: Scene | undefined, view: EditorView | undefined, layout: Layout | undefined;
  let ink = new Ink(), rain = new RainBeads(), rhythm = new Rhythm();
  let pending: Edit | undefined, saved = false, reading = false;
  let stars: ReturnType<typeof constellation> = [];
  let clock = 0, nextLight = 0, nextMap = 0, lastDraw = 0, nextIdle = 0;
  let mapDirty = true;
  const motion: WriterMotion = {
    pace: 1, swell: 1, starlight: 0, ledges: [],
    catchDrop: (ledge,x) => rain.catch(ledge,x,clock),
    frame,
  };

  function clear() {
    ink = new Ink();
    rain = new RainBeads();
    motion.ledges = [];
    motion.focus = undefined;
    CSS.highlights?.delete("writer-glint");
    if (g) g.clearRect(0,0,canvas.width,canvas.height);
  }

  function sync() {
    enabled = !!(view && host && g && !document.hidden && !quiet.matches &&
      host.dataset.preset && host.dataset.preset !== "still");
    clear();
    pending = undefined;
    saved = false;
    layout = undefined;
    mapDirty = true;
    scene = undefined;
    rhythm = new Rhythm();
    motion.pace = motion.swell = 1;
    motion.starlight = 0;
    root.style.removeProperty("--writer-breath");
    host?.dispatchEvent(new CustomEvent("mateo:writer", { detail: enabled ? motion : null }));
    if (enabled) {
      if (!canvas.isConnected) root.prepend(canvas);
      nextIdle = clock+7;
      requestLayout();
    } else canvas.remove();
  }

  function requestLayout() {
    if (!enabled || !view) return;
    view.requestMeasure({
      key: motion,
      read: editor => measure(editor,root,pending),
      write: (value,editor) => {
        if (!enabled || editor !== view) return;
        const dpr = Math.min(devicePixelRatio || 1, 1.5, Math.sqrt(2400000/Math.max(1,value.width*value.height)));
        const w = Math.round(value.width*dpr), h = Math.round(value.height*dpr);
        if (canvas.width !== w || canvas.height !== h) {
          clear();
          canvas.width = w;
          canvas.height = h;
        }
        canvas.style.height = value.height+"px";
        g!.setTransform(dpr,0,0,dpr,-value.left*dpr,-value.top*dpr);
        layout = value;
        motion.ledges = value.ledges;
        if (pending && scene && value.origin) ink.edit(pending,value.origin,scene,host!.dataset.preset!,clock,value);
        pending = undefined;
      },
    });
  }

  function scroll() {
    if (!enabled) return;
    reading = true;
    rhythm.touch();
    clear();
    requestLayout();
  }
  function attach(editor: EditorView) {
    view?.scrollDOM.removeEventListener("scroll", scroll);
    view = editor;
    view.scrollDOM.addEventListener("scroll",scroll,{ passive:true, ...events });
    stars = [];
    nextMap = clock;
    reading = false;
    sync();
  }

  function update(change: ViewUpdate) {
    if (!enabled || change.view !== view) return;
    if (change.docChanged || change.selectionSet) {
      ink.interruptIdle(clock);
      const edit = change.docChanged && writingEdit(change);
      rhythm.touch(!!edit && (edit === "type" || edit.kind === "period"));
      reading = false;
      if (edit && edit !== "type") pending = edit;
    }
    const parsed = syntaxTree(change.startState) !== syntaxTree(change.state);
    if (change.docChanged || parsed) mapDirty = true;
    if (change.docChanged || parsed || change.selectionSet || change.geometryChanged || change.viewportChanged) requestLayout();
  }

  function frame(current: Scene, elapsed: number, time: number) {
    if (!view || !enabled || !layout || !g || !host) return;
    if (scene && scene !== current) { sync(); return; }
    scene = current;
    clock += elapsed;
    const dt = clock-lastDraw;
    if (dt < 1/32) return;
    lastDraw = clock;
    const { cursor, selection, paragraph, column, left, top, width, height } = layout;
    const mode = document.activeElement?.closest(".cm-vim-panel") ? "command" : root.dataset.mode ?? "normal";
    const name = host.dataset.preset!;
    const { glow, peak } = tonesFor(name);
    const water = scene.weather[0]?.tide;
    rhythm.tick(dt,mode);
    motion.swell = rhythm.swell;
    motion.starlight = rhythm.starlight;
    motion.pace = rhythm.pace;
    const visual = mode.startsWith("visual") && selection;
    if (visual) {
      const focus = motion.focus ??= { x: visual.x*1600/innerWidth, y: visual.y*1000/innerHeight, strength: 0 };
      focus.x = easeTo(focus.x,visual.x*1600/innerWidth,dt,.22);
      focus.y = easeTo(focus.y,visual.y*1000/innerHeight,dt,.22);
      focus.strength = easeTo(focus.strength,1,dt,.63);
    } else if (motion.focus) {
      motion.focus.strength *= Math.exp(-dt/.38);
      if (motion.focus.strength < .01) motion.focus = undefined;
    }
    if (saved) {
      ink.save(clock, { x: left+width*.5, y: top+height }, scene);
      saved = false;
    }
    if (mapDirty && clock >= nextMap) {
      const updated = constellation(view.state);
      updated.forEach((star,i) => star.light = stars[i]?.light ?? 0);
      stars = updated;
      mapDirty = false;
      nextMap = clock+.55;
    }
    if (clock >= nextLight) {
      nextLight = clock+.15;
      if (scene.stars || water) lightText(view.contentDOM,scene,innerWidth,innerHeight);
      const breath = rhythm.starlight*(.5+.5*Math.sin(water?.phase ?? time*.76));
      root.style.setProperty("--writer-breath", (breath*6).toFixed(1)+"px");
    }
    g.clearRect(left,top,width,height);
    g.save();
    drawSky(g,stars,reading ? layout.reading : view.state.selection.main.head,
      innerWidth,innerHeight,time,dt,rhythm.starlight,glow);
    if (paragraph && rhythm.shade>.01) {
      const { top, bottom } = paragraph;
      const fade = g.createLinearGradient(0,top-32,0,bottom+32);
      const edge = 32/(bottom-top+64);
      fade.addColorStop(0,"transparent");
      fade.addColorStop(edge,"#010602");
      fade.addColorStop(1-edge,"#010602");
      fade.addColorStop(1,"transparent");
      g.globalAlpha = rhythm.shade*.32;
      g.fillStyle = fade;
      g.fillRect(column.left,top-32,column.width,bottom-top+64);
    }
    if (motion.focus && !scene.stars) attract(g,motion.focus,time,glow);
    if (cursor && mode !== "command" && view.hasFocus && rhythm.still > 6 && clock >= nextIdle) {
      if (water) ink.drip(water,{ x: cursor.x, y: cursor.y+6 },clock,true);
      nextIdle = clock+13+Math.random()*8;
    }
    if (scene.weather[0]?.precipitation === "rain") rain.draw(g,clock,motion.ledges);
    ink.draw(g,clock,scene,name,peak,layout);
    g.restore();
  }

  quiet.addEventListener("change",sync,events);
  document.addEventListener("visibilitychange",sync,events);
  window.addEventListener("resize",scroll,events);
  const observer = new MutationObserver(sync);
  if (host) observer.observe(host,{ attributes:true, attributeFilter:["data-preset"] });
  return {
    attach, update,
    save() { saved = enabled; },
    destroy() {
      observer.disconnect();
      life.abort();
      view = undefined;
      sync();
    },
  };
}

// Other presets lack a star field. Sparse motes converge in the local
// color of the scene, leaving the selection and its hit testing untouched.
function attract(g: CanvasRenderingContext2D, focus: Point & { strength: number }, time: number, color: string) {
  g.fillStyle = color;
  for (let i=0; i<12; i++) {
    const t = (time*.16+i*.618)%1;
    const r = 13+85*(1-t);
    const angle = i*17+t*.45;
    g.globalAlpha = .44*focus.strength*Math.sin(t*Math.PI);
    g.fillRect(focus.x*innerWidth/1600+r*Math.cos(angle), focus.y*innerHeight/1000+r*Math.sin(angle),1.6,1.6);
  }
}
