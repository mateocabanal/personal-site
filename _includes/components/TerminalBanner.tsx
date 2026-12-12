export default function TerminalBanner() {
  return (
    <nav class="terminal-banner" data-shell-file="/banner.txt" aria-label="Website navigation">
      <a href="/">[ home ]</a>
      <a href="/#writing" data-shell-command="posts">[ posts ]</a>
      <a href="/#projects" data-shell-command="ls /projects">[ projects ]</a>
      <a href="https://github.com/mateocabanal">[ github ]</a>
      <button type="button" data-shell-command="bg">[ backgrounds ]</button>
      <button type="button" data-shell-command="help">[ help ]</button>
    </nav>
  );
}
