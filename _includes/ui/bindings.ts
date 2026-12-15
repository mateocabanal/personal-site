import { useEventListener, useUnmount } from "#hooks";

export interface Ref<T extends HTMLElement> {
  readonly current: T;
}

const targets = new WeakMap<object, HTMLElement>();

export function ref<T extends HTMLElement = HTMLOutputElement>(): Ref<T> {
  return {
    get current() {
      const target = targets.get(this);
      if (!target) throw new Error("Read ref.current in a handler after the demo mounts.");
      return target as T;
    },
  };
}

type Handler<T, E extends Event> = (event: E & { currentTarget: T }) => void;
export type Field<T extends HTMLInputElement | HTMLSelectElement> = {
  label: string;
  disabled?: boolean;
  ref?: Ref<T>;
  onInput?: Handler<T, Event>;
  onChange?: Handler<T, Event>;
};
export type Click = Handler<HTMLButtonElement, MouseEvent>;

export interface Binding {
  key: string;
  disabled?: boolean;
  connect(target: HTMLElement): void;
}

// The scope travels with the current SSX tree, even when Lume renders several
// articles concurrently. Symbols never turn into attributes in SSX.
export const scope = Symbol("ui bindings");
type Bindable = {
  ref?: Ref<HTMLElement>;
  onClick?: Click;
  onInput?: Field<HTMLInputElement>["onInput"] | Field<HTMLSelectElement>["onInput"];
  onChange?: Field<HTMLInputElement>["onChange"] | Field<HTMLSelectElement>["onChange"];
  disabled?: boolean;
  [scope]?: Binding[];
};

export function bindMount(bindings: Binding[], kind: string, connect: Binding["connect"], disabled?: boolean) {
  const key = bindings.length + "-" + kind;
  bindings.push({ key, connect, disabled });
  return { "data-ui-bind": key };
}

export function bind(props: Bindable, kind: string, paint?: (target: HTMLElement) => void) {
  const bindings = props[scope];
  if (!bindings) {
    if (props.ref || props.onClick || props.onChange || props.onInput || paint) {
      throw new Error(kind + ' needs "use client" at the start of its enclosing component.');
    }
    return {};
  }
  return bindMount(bindings, kind, element => {
    if (props.ref) {
      const handle = props.ref;
      if (targets.has(handle)) throw new Error("Each UI ref needs its own element.");
      targets.set(handle, element);
      useUnmount(() => { targets.delete(handle); });
    }
    if (paint) {
      const refresh = () => paint(element);
      refresh();
      useEventListener(element, "input", refresh);
      useEventListener(element, "change", refresh);
    }
    if (props.onClick) useEventListener(element, "click", props.onClick as EventListener);
    if (props.onInput) useEventListener(element, "input", props.onInput as EventListener);
    if (props.onChange) useEventListener(element, "change", props.onChange as EventListener);
  }, props.disabled);
}
