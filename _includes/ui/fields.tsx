import { jsx } from "@lumeland/ssx/jsx-runtime";
import { bind, type Field } from "./bindings.ts";

function track(value: number, min: number, max: number) {
  const n = Math.max(0, Math.min(10, Math.round(10 * (value - min) / (max - min))));
  return "[" + "=".repeat(n) + "|" + "-".repeat(10 - n) + "] " + value;
}

export function Slider(props: Field<HTMLInputElement> & { min: number; max: number; value: number; step?: number }) {
  const { label, min, max, value, step } = props;
  if (!(max > min && min <= value && value <= max)) throw new Error("Slider needs min <= value <= max and min < max.");
  const attrs = bind(props, "Slider", element => {
    element.previousElementSibling!.textContent = track(Number((element as HTMLInputElement).value), min, max);
  });
  return (
    <label class="ui-field">{label} <span class="ui-choice">
      <span aria-hidden="true">{track(value, min, max)}</span>
      <input type="range" min={min} max={max} step={step} value={value} disabled data-ui-enable="" {...attrs} />
    </span></label>
  );
}

export function Checkbox(props: Field<HTMLInputElement> & { checked?: boolean }) {
  const attrs = bind(props, "Checkbox", element => {
    element.previousElementSibling!.textContent = (element as HTMLInputElement).checked ? "[x]" : "[ ]";
  });
  return (
    <label class="ui-field"><span class="ui-choice">
      <span aria-hidden="true">{props.checked ? "[x]" : "[ ]"}</span>
      <input type="checkbox" checked={props.checked} disabled data-ui-enable="" {...attrs} />
    </span> {props.label}</label>
  );
}

export function TextInput(props: Field<HTMLInputElement> & { value?: string; placeholder?: string; maxLength?: number }) {
  return (
    <label class="ui-field">{props.label} <span class="ui-text">
      <span aria-hidden="true">[ </span>
      <input type="text" value={props.value} placeholder={props.placeholder} maxlength={props.maxLength}
        disabled data-ui-enable="" {...bind(props, "TextInput")} />
      <span aria-hidden="true"> ]</span>
    </span></label>
  );
}

export function Select(props: Field<HTMLSelectElement> & { children: JSX.Children; value?: string }) {
  const options = ([props.children] as unknown[]).flat(Infinity).filter(option => option && typeof option === "object" &&
    "type" in option && option.type === "option") as JSX.Component[];
  const initial = options.find(option => props.value === undefined ? option.props.selected :
    String(option.props.value ?? option.props.children) === props.value) ?? options[0];
  if (!initial) throw new Error("Select needs at least one <option>.");
  const caption = (text: string) => "[ " + text + " v ]";
  const attrs = bind(props, "Select", element => {
    element.previousElementSibling!.textContent = caption((element as HTMLSelectElement).selectedOptions[0]?.text ?? "");
  });
  return (
    <label class="ui-field">{props.label} <span class="ui-choice">
      <span aria-hidden="true">{caption(String(initial.props.children))}</span>
      <select disabled data-ui-enable="" {...attrs}>
        {options.map(option => jsx("option", { ...option.props, selected: option === initial }))}
      </select>
    </span></label>
  );
}
