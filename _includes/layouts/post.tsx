import SiteShell from "../components/SiteShell.tsx";
import TerminalBanner from "../components/TerminalBanner.tsx";

export const layout = "layouts/base.tsx";

export default function Article({ type, title, date, description, children }: {
  type: "post" | "project";
  title: string;
  date: Date;
  description?: string;
  children: JSX.Children;
}) {
  const cwd = `/${type}s`;
  const prompt = `visitor@web:~${cwd}$`;
  const command = `cat ${type}.md`;
  return (
    <SiteShell cwd={cwd}>
      <div class="shell-entry">
        <p class="shell-echo" data-shell-command-line="cat /banner.txt"><span class="shell-prompt">{prompt}</span><span class="shell-command">cat /banner.txt</span></p>
        <TerminalBanner />
      </div>
      <div class="shell-entry">
        <p class="shell-echo" data-shell-article-command="" data-shell-command-line={command}><span class="shell-prompt">{prompt}</span><span class="shell-command">{command}</span></p>
        <article class="article">
          <header class="article-header">
            <time datetime={date.toISOString()}>{date.toISOString().slice(0, 10)}</time>
            <h1>{title}</h1>
            {description && <p>{description}</p>}
          </header>
          <div class="article-body">{children}</div>
        </article>
      </div>
    </SiteShell>
  );
}
