import SiteShell from "./_includes/components/SiteShell.tsx";
import TerminalBanner from "./_includes/components/TerminalBanner.tsx";
import { collections } from "./shell/base.ts";
import type Searcher from "@lumeland/core/searcher.ts";

export const layout = "layouts/base.tsx";
export const title = "mateo.term";
export const description = "Notes on software, systems, and learning.";
export const url = "/";

export default function Home({ search }: { search: Searcher }) {
  return (
    <SiteShell focusPage={true}>
      <div class="shell-entry">
        <p class="shell-echo" data-shell-command-line="cat banner.txt"><span class="shell-prompt">visitor@web:~$</span><span class="shell-command">cat banner.txt</span></p>
        <TerminalBanner />
      </div>
      {collections.map(({ name, type, empty }) => {
        const entries = search.pages<{ title: string; private?: boolean }>(`type=${type}`, "date=desc")
          .filter(page => !page.private);
        const command = `ls ${name}`;
        return (
          <div class="shell-entry" id={name === "posts" ? "writing" : name}>
            <p class="shell-echo" data-shell-command-line={command}><span class="shell-prompt">visitor@web:~$</span><span class="shell-command">{command}</span></p>
            <div class="shell-listing">
              <p class="shell-count">{entries.length ? `total ${entries.length}` : empty}</p>
              {entries.length > 0 && (
                <ul class="shell-list">
                  {entries.map(entry => (
                    <li class="shell-row">
                      <a href={entry.url} data-shell-article-link="">{entry.title}</a>
                      <span>{entry.date.toISOString().slice(0, 10)}  {entry.title}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        );
      })}
    </SiteShell>
  );
}
