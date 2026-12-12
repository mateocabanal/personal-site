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
      <html lang="en" data-font="verite">
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          <meta name="color-scheme" content="dark" />
          <title>{url === "/" ? "mateo.term" : `${title ?? "Notebook"} — mateo.term`}</title>
          <link rel="preload" href="/fonts/verite.woff" as="font" type="font/woff" crossorigin="anonymous" />
          <link rel="modulepreload" href="/backgrounds/frames.js" />
          <link rel="modulepreload" href="/backgrounds/particles.js" />
          <link rel="modulepreload" href="/backgrounds/scene.js" />
          <link rel="stylesheet" href="/style.css" />
          <link rel="stylesheet" href="/transitions.css" />
          <script type="module" src="/backgrounds/main.js"></script>
          <script type="module" src="/font-preference.js"></script>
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
