import { bind, type Click, type Ref } from "./bindings.ts";

type Children = { children: JSX.Children };
type Action = { children: string };

function label(children: string) {
  return <><span aria-hidden="true">[ </span>{children}<span aria-hidden="true"> ]</span></>;
}

export function Button(props: Action & { onClick: Click; disabled?: boolean; ref?: Ref<HTMLButtonElement> }) {
  return <button class="ui-action" type="button" disabled data-ui-enable="" {...bind(props, "Button")}>{label(props.children)}</button>;
}

export function ButtonLink(props: Action & { href: string; ref?: Ref<HTMLAnchorElement> }) {
  return <a class="ui-action" href={props.href} {...bind(props, "ButtonLink")}>{label(props.children)}</a>;
}

export function CommandButton(props: Action & { command: string; href?: string; ref?: Ref<HTMLButtonElement | HTMLAnchorElement> }) {
  const { command, children, href } = props;
  const attrs = bind(props, "CommandButton");
  return href
    ? <a class="ui-action" href={href} data-shell-command={command} {...attrs}>{label(children)}</a>
    : <button class="ui-action" type="button" data-shell-command={command} {...attrs}>{label(children)}</button>;
}

export function Panel(props: Children & { title: string; ref?: Ref<HTMLFieldSetElement> }) {
  return <fieldset class="ui-panel" {...bind(props, "Panel")}><legend>{props.title}</legend>{props.children}</fieldset>;
}

export function ButtonGroup(props: Children & { ref?: Ref<HTMLDivElement> }) {
  return <div class="ui-group" {...bind(props, "ButtonGroup")}>{props.children}</div>;
}

export function Output(props: Children & { ref?: Ref<HTMLOutputElement> }) {
  return <output class="ui-output" {...bind(props, "Output")}>{props.children}</output>;
}
