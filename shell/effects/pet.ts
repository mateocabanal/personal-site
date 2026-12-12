import { animationFrames } from "../../backgrounds/frames.ts";
import type { tonesFor } from "./tones.ts";

const preference = "mateo.pet.v1";
const idleDelay = 30_000;
let enabled = true;
try { enabled = localStorage.getItem(preference) !== "off"; } catch { /* Session only. */ }

// The utility and lazy shell can finish loading in either order.
let summoned = false;
let refresh: (() => void) | undefined;
export function callPet(on: boolean) {
  enabled = summoned = on;
  try { localStorage.setItem(preference, on ? "on" : "off"); } catch { /* Session only. */ }
  refresh?.();
}

const asleep = [".2......2.", ".32222223.", "2333333332", "23..33..32", ".23344332.", "..222222.."];
const alert = [".2........2.", ".32......23.", ".3322222233.", ".2333333332.", "233333333332", "233..33..332", ".2333443332.", "..22222222.."];
const body = ["....11111....", "..122222221..", ".12233332221.", "1223322232221", "1222222222221", "122222222221.", ".1111222111.."];
function drawCat(ctx: CanvasRenderingContext2D, time: number, awake: number, ink: string[], gaze: number) {
  const lift = awake < .6 ? Math.round(5 * Math.sin(Math.PI * awake / .6)) : 0;
  const breath = Math.round(.62 * Math.sin(time * 2.3));
  function sprite(rows: string[], x: number, y: number) {
    rows.forEach((row, j) => {
      for (let i = 0; i < row.length; i++) {
        if (row[i] === ".") continue;
        ctx.fillStyle = ink[Number(row[i])];
        ctx.fillRect(x + 2*i, y + 2*j, 2, 2);
      }
    });
  }
  ctx.clearRect(0, 0, 64, 40);
  for (let i = 0; i <= 14; i++) {
    const f = i / 14;
    const wave = 4 * f * Math.sin(time * (awake < 2 ? 5 : 1.5) + f * 4);
    ctx.fillStyle = ink[i > 10 ? 3 : 2];
    ctx.fillRect(44 + i, 25 - Math.round((awake < 2 ? 15 : 4) * f*f + wave), 4, 4);
  }
  sprite(body, 22, 18 + breath - lift);
  if (awake < 2) {
    const top = 8 + lift + gaze;
    sprite(alert, 12, top);
    ctx.fillStyle = ink[4];
    // Reflected light catches the ears and eyes when the cat looks up.
    ctx.fillRect(14, top, 2, 2);
    ctx.fillRect(32, top, 2, 2);
    for (const x of [18,26]) ctx.fillRect(x, top+10+(gaze > 0 ? 1 : 0), 1, 1);
    ctx.fillStyle = ink[3];
    ctx.fillRect(12 - lift, 29, 8 + lift, 3);
    ctx.fillRect(25, 29, 8, 3);
  } else {
    sprite(asleep, 12, 20 + breath);
    ctx.fillStyle = ink[3];
    ctx.fillRect(16, 30, 16, 2);
    const z = (time * .4) % 1;
    ctx.globalAlpha = .7 * Math.sin(z * Math.PI);
    sprite(["222", "..2", ".2.", "2..", "222"], 12 + Math.round(6*z), 9 - Math.round(9*z));
    ctx.globalAlpha = 1;
  }
}

export function mountPet(input: HTMLInputElement, cursor: HTMLElement, allowed: () => boolean, idle: boolean,
  tones: () => ReturnType<typeof tonesFor>) {
  const pet = document.createElement("canvas");
  pet.setAttribute("aria-hidden", "true");
  pet.className = "shell-pet";
  pet.width = 64;
  pet.height = 40;
  const ctx = pet.getContext("2d")!;
  let timer: number | undefined;
  let visible = false, showing = false, leaving = false, time = 0, awake = Infinity;
  let look = 0, returning = false;
  const ink = ["", "#406e47", "#69ad6b", "#adeb99", "#e4ffbb"];
  const frames = animationFrames(() => showing && visible, elapsed => {
    time += elapsed;
    awake += elapsed;
    if (leaving) {
      if (awake >= .85 || !allowed() || input.selectionStart !== input.value.length) return hide();
      // Follow the real caret for the stretch, then step out of the way.
      const left = cursor.offsetLeft + cursor.offsetWidth + Math.round(awake*16);
      if (left + pet.width > input.clientWidth) return hide();
      pet.style.left = left + "px";
    }
    ctx.globalAlpha = leaving ? Math.min(1, (.85-awake)*3) : 1;
    const follow = Math.min(1, awake / .5);
    drawCat(ctx, time, awake, ink, Math.round(look * (returning ? 1-follow : follow)));
  });
  function hide() {
    window.clearTimeout(timer);
    showing = false;
    frames.sync();
    pet.remove();
  }
  function show() {
    if (!enabled || !allowed() || input.readOnly || input.value) return;
    awake = summoned ? 0 : Infinity;
    look = 0;
    ink[4] = tones().peak;
    summoned = false;
    leaving = false;
    showing = true;
    pet.style.left = cursor.style.width || "1ch";
    cursor.after(pet);
    frames.sync();
  }
  function reset() {
    hide();
    if (!enabled || !allowed()) return;
    // The prompt becomes editable again after the command finishes.
    timer = window.setTimeout(show, summoned ? 0 : idleDelay);
  }
  function activity() {
    if (showing && !leaving && allowed()) { awake = 0; look = 0; }
    else if (!showing) reset();
  }
  refresh = reset;
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    frames.sync();
  }).observe(input);
  input.addEventListener("keydown", activity);
  input.addEventListener("pointerdown", activity);
  function edited(event: Event) {
    if (!showing || !allowed() || (event instanceof InputEvent && event.isComposing)) return reset();
    if (!leaving) awake = 0;
    leaving = !!input.value;
    if (!leaving) pet.style.left = "1ch";
  }
  input.addEventListener("input", edited);
  input.addEventListener("compositionstart", hide);
  input.addEventListener("mateo:recall", edited);
  input.form?.addEventListener("submit", reset);
  if (idle && !summoned) show();
  else reset();
  return {
    reset,
    watch(height: number, recall: boolean) {
      if (!showing) return;
      look = Math.sign(height)*2;
      returning = recall;
    },
  };
}
