import { ButtonLink, CommandButton } from "#ui";

export default function TerminalBanner() {
  return (
    <nav class="terminal-banner" data-shell-file="/banner.txt" aria-label="Website navigation">
      <ButtonLink href="/">home</ButtonLink>
      <CommandButton href="/#writing" command="posts">posts</CommandButton>
      <CommandButton href="/#projects" command="ls /projects">projects</CommandButton>
      <ButtonLink href="https://github.com/mateocabanal">github</ButtonLink>
      <CommandButton command="bg">backgrounds</CommandButton>
      <CommandButton command="help">help</CommandButton>
    </nav>
  );
}
