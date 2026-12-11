import type { JSX } from "@lumeland/ssx/jsx-runtime";
import LiquidAura from "../components/LiquidAura.tsx";

interface Props {
  title?: string;
  url?: string;
  children: JSX.Children;
}

export default function Base({ title, url, children }: Props) {
  return (
    <>
      {{ __html: "<!DOCTYPE html>" }}
      <html lang="en">
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          <meta name="color-scheme" content="dark" />
          <title>{url === "/" ? "mateo.term" : `${title ?? "Notebook"} — mateo.term`}</title>
          <link rel="stylesheet" href="/style.css" />
          <script type="module" src="/crt-aura.js"></script>
          <script type="module" src="/shell-loader.js"></script>
        </head>
        <body>
          <div class="crt-aura" aria-hidden="true"><LiquidAura /></div>
          <div class="site-shell terminal-screen">
            <main id="main">{children}</main>
          </div>
        </body>
      </html>
    </>
  );
}
