import SiteShell from "./_includes/components/SiteShell.tsx";
import TerminalBanner from "./_includes/components/TerminalBanner.tsx";
import { EMPTY_POSTS_MESSAGE } from "./shell/base.ts";
import type Searcher from "@lumeland/core/searcher.ts";

export const layout = "layouts/base.tsx";
export const title = "mateo.term";
export const description = "Notes on software, systems, and learning.";
export const url = "/";

interface Post {
  title: string;
  description?: string;
  private?: boolean;
  date: Date;
  url: string;
}

export default function Home({ search }: { search: Searcher }) {
  const posts = search
    .pages<Post>("type=post", "date=desc")
    .filter((page) => !(page.private ?? false));

  return (
    <SiteShell focusPage={true}>
      <div class="shell-entry">
        <p class="shell-echo" data-shell-command-line="cat banner.txt"><span class="shell-prompt">visitor@web:~$</span><span class="shell-command">cat banner.txt</span></p>
        <TerminalBanner />
      </div>
      <div class="shell-entry" id="writing">
        <p class="shell-echo" data-shell-command-line="ls posts"><span class="shell-prompt">visitor@web:~$</span><span class="shell-command">ls posts</span></p>
        <div class="shell-listing">
          <p class="shell-count">{posts.length ? `total ${posts.length}` : EMPTY_POSTS_MESSAGE}</p>
          {posts.length > 0 && (
            <ul class="shell-list">
              {posts.map(post => (
                <li class="shell-row">
                  <a href={post.url} data-shell-post-link="">{post.title}</a>
                  <span>{post.date.toISOString().slice(0, 10)}  {post.title}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </SiteShell>
  );
}
