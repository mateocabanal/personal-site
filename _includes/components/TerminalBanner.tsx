const banner = " __  __    _  _____ _____ ___\n|  \\/  |  / \\|_   _| ____/ _ \\\n| |\\/| | / _ \\ | | |  _|| | | |\n| |  | |/ ___ \\| | | |__| |_| |\n|_|  |_/_/   \\_\\_| |_____\\___/";

export default function TerminalBanner() {
  return (
    <div class="terminal-banner" data-shell-file="/banner.txt">
      <div class="terminal-caption">
        <strong class="wordmark">[ MATEO.TERM ]</strong>
        <span class="terminal-mode">WEB TERMINAL</span>
      </div>
      <pre class="ascii-logo" aria-hidden="true">{banner}</pre>
      <nav aria-label="Website commands">
        <a href="/#intro-heading" data-shell-command="cat /about.txt">[ about ]</a>
        <a href="/#writing" data-shell-command="posts">[ posts ]</a>
        <a href="https://github.com/mateocabanal">[ github ]</a>
        <a href="/animations/">[ animations ]</a>
      </nav>
      <p class="shell-hint">type <button type="button" data-shell-command="help">help</button> to explore. tab completes names.</p>
    </div>
  );
}
