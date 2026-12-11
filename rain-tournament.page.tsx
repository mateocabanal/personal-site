export const title = "Rain Tournament";
export const description = "Compare six procedural ASCII rain animations in a live round-robin tournament.";
export const url = "/animations/rain/";
function Preview({side}:{side:string}){
  return <section class="rain-contender" id={"card-"+side} aria-label={"Contender "+side}>
    <div class="rain-card-head"><strong>CONTENDER {side}</strong><button id={"solo-"+side} type="button">Inspect {side}</button></div>
    <div class="rain-viewport"><div class="rain-scene" id={"scene-"+side} aria-hidden="true"></div>
      <div class="rain-terminal" aria-hidden="true"><p>visitor@web:~$ cat about.txt</p><div class="rain-banner"><strong>[ MATEO.TERM ]</strong><p>hi, i'm mateo.</p><p>computer science student.</p></div><p>visitor@web:~$ ls posts</p><p>total 0</p><p>visitor@web:~$ ▉</p></div>
      <div class="rain-scanlines" aria-hidden="true"></div>
    </div>
    <button type="button" class="rain-vote primary" id={"vote-"+side}>Prefer {side}</button>
  </section>;
}
export default function RainTournament(){
  return <>{{ __html:"<!DOCTYPE html>" }}<html lang="en"><head>
    <meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><meta name="color-scheme" content="dark" />
    <title>Rain tournament — mateo.term</title><link rel="stylesheet" href="/animation-studio.css" /><link rel="stylesheet" href="/rain-tournament.css" /><script type="module" src="/rain-tournament.js"></script>
    </head><body>
    <header class="studio-header"><div><a href="/animations/">← animation studio</a><h1>Rain tournament<span> / CRT</span></h1></div><div class="studio-actions"><a href="/">[ terminal ]</a><button id="reset-votes" type="button">Restart tournament</button></div></header>
    <main class="rain-main">
      <section class="rain-intro" aria-label="Tournament progress"><div><p class="rain-kicker">SIX CONTENDERS / FIFTEEN MATCHES</p><h2 id="match-label">Round-robin comparison</h2><p id="match-caption" class="muted">Judge the animations by appearance and feel. Names are hidden until the tournament ends.</p></div><div class="rain-progress"><label for="match-progress" id="progress-label">0 / 15 votes</label><progress id="match-progress" value="0" max="15"></progress></div></section>
      <section id="match-area" aria-label="Current match">
        <div class="rain-controls"><div class="rain-mode"><button id="compare" type="button" aria-pressed="true">Compare</button><button id="view-A" type="button" aria-pressed="false">Only A</button><button id="view-B" type="button" aria-pressed="false">Only B</button></div><div class="button-row rain-preview-tools"><button id="overlay-toggle" type="button" aria-pressed="true">Terminal on</button><button id="pause" type="button">Pause</button><button id="replay" type="button">Replay</button></div></div>
        <div class="rain-pair" id="pair"><Preview side="A"/><Preview side="B"/></div>
        <div class="rain-ballot"><button id="undo-vote" type="button">Undo last vote</button><button id="draw-vote" type="button">Tie / equal preference</button><p class="muted">One win = 1 point; a tie = ½ each. Every pair meets once.</p></div>
      </section>
      <section id="results-area" class="studio-panel rain-results" aria-label="Final standings" style="display:none"><h2>Final standings</h2><p id="winner" class="rain-winner"></p><div class="rain-table-wrap"><table><thead><tr><th scope="col">Rank / animation</th><th scope="col">W</th><th scope="col">D</th><th scope="col">L</th><th scope="col">Pts</th><th scope="col">Use on site</th></tr></thead><tbody id="results-body"></tbody></table></div><div class="button-row"><button id="export-results" type="button">Export results</button><button id="undo-final" type="button">Undo last vote</button></div><p class="muted">Applying a contender saves a local preset; it does not change the published site default. Export it from Animation Studio to publish later.</p></section>
      <p id="rain-status" role="status" aria-live="polite" class="muted">Votes are saved in this browser.</p>
    </main>
    </body></html></>;
}
