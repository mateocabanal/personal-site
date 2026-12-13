import type { ViewUpdate } from "@codemirror/view";

export type Edit = { kind: "period" | "delete" | "undo"; char: string; pos: number };
const segmenter = typeof Intl.Segmenter === "function" ? new Intl.Segmenter() : undefined;

// Observe the actual document transaction. Key presses alone include Vim
// motions, shortcuts and intermediate states of a composing input method.
export function writingEdit(update: ViewUpdate): Edit | "type" | undefined {
  if (update.transactions.some(t => t.isUserEvent("undo"))) {
    return { kind: "undo", char: "", pos: update.state.selection.main.head };
  }
  if (update.view.composing || update.transactions.some(t =>
    ["input.paste", "input.drop", "input.type.compose", "redo"].some(event => t.isUserEvent(event)))) return;
  let count = 0;
  let edit: Edit | "type" | undefined;
  update.changes.iterChanges((from, to, pos, end, inserted) => {
    count++;
    if (inserted.length && inserted.length <= 4) {
      edit = inserted.toString() === "." ? { kind: "period", char: ".", pos } : "type";
    } else if (pos === end && to > from && to-from <= 128) {
      const text = update.startState.sliceDoc(from, to).trim();
      const char = segmenter?.segment(text)[Symbol.iterator]().next().value?.segment ?? Array.from(text)[0];
      if (char) edit = { kind: "delete", char, pos };
    }
  });
  return count === 1 ? edit : undefined;
}

export const easeTo = (value: number, goal: number, dt: number, seconds: number) =>
  goal + (value-goal)*Math.exp(-dt/seconds);

// An exponentially decaying keystroke count with a second, slower envelope
// for the water. A single keystroke never jumps the phase of the renderer.
export class Rhythm {
  pace = 1;
  swell = 1;
  starlight = 0;
  still = 0;
  shade = 0;
  private rate = 0;

  touch(typed = false) {
    this.still = 0;
    if (typed) this.rate = Math.min(9, this.rate + 1/1.6);
  }

  tick(dt: number, mode: string) {
    this.rate *= Math.exp(-dt/1.6);
    this.still += dt;
    const energy = Math.min(1, this.rate/6);
    const resting = Math.min(1, Math.max(0, (this.still-3)/3));
    const command = mode === "command";
    const writing = mode === "insert" || mode === "replace";
    const pace = writing ? .88 + .25*energy : 1;
    this.pace = easeTo(this.pace, command ? .48 : pace, dt, command ? .35 : 1.1);
    this.swell = easeTo(this.swell, .94 + .23*energy - .09*resting, dt, 1.7);
    this.starlight = easeTo(this.starlight, resting, dt, resting ? 1.1 : .48);
    this.shade = easeTo(this.shade, writing ? 1 : 0, dt, .25);
  }
}
