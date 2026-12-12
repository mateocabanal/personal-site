import type { InputOptions } from "./types.ts";

export const DEFAULT_LINE_LIMIT = 500;

// DOM maxlength clips input before we can validate it. Inspect the complete
// response instead, keeping errors editable and out of terminal history.
export function inputError(value: string, { maxLength, maxBytes }: InputOptions): string | undefined {
  if (maxBytes !== undefined) {
    // UTF-8 takes between one and three bytes per UTF-16 code unit.
    let length = value.length;
    if (length <= maxBytes && length * 3 > maxBytes) {
      const bytes = new TextEncoder().encode(value);
      length = bytes.length;
      bytes.fill(0);
    }
    if (length > maxBytes) return `Input exceeds ${maxBytes} UTF-8 bytes.`;
  } else {
    maxLength ??= DEFAULT_LINE_LIMIT;
  }
  if (maxLength !== undefined && value.length > maxLength) {
    return `Input exceeds ${maxLength} characters.`;
  }
}

export function promptField(input: HTMLInputElement, options: InputOptions) {
  if (!options.multiline) {
    if (options.secret) input.type = "password";
    return input;
  }
  // A native password input would flatten line breaks before submission.
  const editor = document.createElement("textarea");
  editor.id = "shell-multiline";
  editor.rows = 3;
  editor.autocomplete = "off";
  editor.autocapitalize = "none";
  editor.setAttribute("autocorrect", "off");
  editor.spellcheck = false;
  if (options.secret) editor.dataset.secret = "";
  input.hidden = true;
  input.after(editor);
  return editor;
}
