import type { JSX } from "@lumeland/ssx/jsx-runtime";
import SiteShell from "../components/SiteShell.tsx";
import TerminalBanner from "../components/TerminalBanner.tsx";

export const layout = "layouts/base.tsx";

export default function Post({ title, date, description, children }: {
  title: string;
  date: Date;
  description?: string;
  children: JSX.Children;
}) {
  return (
    <SiteShell cwd="/posts">
      <div class="shell-entry">
        <p class="shell-echo" data-shell-command-line="cat /banner.txt"><span class="shell-prompt">visitor@web:~/posts$</span><span class="shell-command">cat /banner.txt</span></p>
        <TerminalBanner />
      </div>
      <div class="shell-entry">
        <p class="shell-echo" data-shell-post-command="" data-shell-command-line="cat post.md"><span class="shell-prompt">visitor@web:~/posts$</span><span class="shell-command">cat post.md</span></p>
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
