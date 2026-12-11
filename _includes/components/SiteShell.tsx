import type { JSX } from "@lumeland/ssx/jsx-runtime";

export default function SiteShell({ children, cwd = "/", focusPage = false }: { children: JSX.Children; cwd?: string; focusPage?: boolean }) {
  return (
    <section class="web-shell" id="shell" data-shell-cwd={cwd} data-shell-focus-page={focusPage ? "true" : "false"} aria-label="Website terminal">
      <div class="shell-output" role="log" aria-live="polite" aria-label="Terminal scrollback" aria-relevant="additions">{children}</div>
      <form class="shell-form">
        <label class="shell-prompt" for="shell-input">visitor@web:{cwd === "/" ? "~" : `~${cwd}`}$</label>
        <div class="shell-input-cell">
          <input id="shell-input" name="command" type="text" aria-label="Website command" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="go" maxlength={500} />
          <span class="shell-caret-measure" aria-hidden="true"></span>
          <span class="shell-cursor" aria-hidden="true"></span>
        </div>
        <button class="shell-submit" type="submit" tabindex={-1}>Run command</button>
      </form>
      <p class="shell-status" role="status"></p>
      <noscript>Commands need JavaScript. The content and page links above still work.</noscript>
    </section>
  );
}
