import SiteShell from "./_includes/components/SiteShell.tsx";
import TerminalBanner from "./_includes/components/TerminalBanner.tsx";
import type Searcher from "@lumeland/core/searcher.ts";

export const layout = "layouts/base.tsx";
export const title = "mateo.term";
export const description = "Notes on software, systems, and learning.";
export const url = "/";

interface Post {
  title: string;
  description?: string;
  date: Date;
  url: string;
}

export default function Home({ search }: { search: Searcher }) {
  const posts = search.pages<Post>("type=post", "date=desc");
  return (
    <SiteShell focusPage={true}>
      <div class="shell-entry">
        <p class="shell-echo" data-shell-command-line="cat banner.txt"><span class="shell-prompt">visitor@web:~$</span><span class="shell-command">cat banner.txt</span></p>
        <TerminalBanner />
      </div>
      <div class="shell-entry">
        <p class="shell-echo" data-shell-command-line="cat about.txt"><span class="shell-prompt">visitor@web:~$</span><span class="shell-command">cat about.txt</span></p>
        <div class="intro" data-shell-file="/about.txt">
          <h1 id="intro-heading">hi, i'm mateo.</h1>
          <p>computer science student. interested in software, systems, and understanding how things work.</p>
          <p>this is a collection of notes on things i'm learning, building, and debugging.</p>
        </div>
      </div>
      <div class="shell-entry" id="writing">
        <p class="shell-echo" data-shell-command-line="ls posts"><span class="shell-prompt">visitor@web:~$</span><span class="shell-command">ls posts</span></p>
        <div class="shell-listing">
          <p class="shell-count">total {posts.length}</p>
          {posts.length ? (
            <ul class="shell-list">
              {posts.map(post => (
                <li class="shell-row">
                  <a href={post.url} data-shell-post-link="">{post.title}</a>
                  <span>{post.date.toISOString().slice(0, 10)}  {post.title}</span>
                </li>
              ))}
            </ul>
          ) : <p class="shell-count">no entries published.</p>}
        </div>
      </div>
    </SiteShell>
  );
}
