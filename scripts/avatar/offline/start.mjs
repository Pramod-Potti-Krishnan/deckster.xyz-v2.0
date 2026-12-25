// A stock-only entry page. All links are relative to the loopback server.
export function startPage(entries,root,build){
 const cast=group=>entries.filter(entry=>entry.group===group).map(({id,displayName})=>
   '<article><img width="64" height="64" alt="" src="'+root+id+'/portrait-256.webp"><div><strong>'+displayName+
   '</strong><div class="views"><a href="/board?id='+id+'&amp;tier=motion">Motion</a><a href="/board?id='+id+'&amp;tier=face">Face</a></div></div></article>').join('')
 return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Deckster · Presenter review</title>
<style>
*{box-sizing:border-box}body{margin:0;color:#183833;background:#f6f5ef;font:16px/1.55 system-ui,sans-serif}
main{width:min(1120px,92%);margin:auto}header,nav,.actions,.views,.heading{display:flex;align-items:center;flex-wrap:wrap;gap:14px}
header,.heading{justify-content:space-between}header{padding:22px 0 26px}header strong{letter-spacing:-.04em;font-size:21px}
a{color:#155043;text-underline-offset:4px;text-decoration-thickness:1px}a:focus-visible{outline:3px solid #d37640;outline-offset:4px}
section{padding:32px 0;border-top:1px solid #c6d1c8}h1,h2,h3,p{margin:0}h1,h2,h3{letter-spacing:-.04em;line-height:1.08}
h1{font-size:clamp(35px,4.7vw,59px);max-width:580px}h2{font-size:32px}h3{font-size:19px;margin:24px 0 12px}
.hero{background:#153d36;color:#fff;border-radius:26px;display:grid;grid-template-columns:1.45fr 1fr;align-items:center;overflow:hidden;gap:20px;padding:36px 4%}
.hero p{color:#d9ece2;margin:18px 0;max-width:530px}.hero .actions a{display:inline-block;color:white;font-weight:600;padding:10px 0}
.hero .actions .main{padding:12px 20px;background:#f2ca8d;color:#173730;border-radius:40px;text-decoration:none}
.actors{display:flex;align-items:flex-end;justify-content:center}.actors img{border-radius:48% 48% 22% 22%;background:#e0e9e1;width:32%;border:4px solid #153d36}
.actors img:nth-child(2){width:42%;margin:0 -5%;z-index:1;background:#f6e5c8}
.paths{display:grid;grid-template-columns:repeat(3,1fr);gap:22px}.paths h3{margin-top:0}.paths p{color:#526a63;margin:8px 0;font-size:15px}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(235px,100%),1fr));gap:10px}
article{display:flex;gap:14px;align-items:center;padding:12px;border:1px solid #d5dbd3;border-radius:16px;background:white}
article img{border-radius:12px;background:#ebe9de;object-fit:contain}article strong{font-size:18px}.views{font-size:14px}
small,footer{font-size:13px;color:#557168}footer{padding-bottom:32px;overflow-wrap:anywhere}
.note{padding:16px;border-radius:14px;background:#efe6d8;font-size:14px}
@media(max-width:740px){.hero,.paths{grid-template-columns:1fr}.hero{padding:24px}.actors{max-width:230px;justify-self:center}.paths{gap:28px}header{padding:16px 0}nav{gap:12px}}
</style></head><body><main><header><strong>Deckster / Presenter review</strong><nav><a href="#cast">All 20 presenters</a><a href="/deck">Deck</a><small>Offline · $0</small></nav></header>
<div class="hero"><div><h1>Start a call with Gabe</h1><p>In Settings, choose Gabe and make him primary. Open Studio from the green bar, enter the Studio, then select the video camera. Hold to talk for one second and release. Watch his hands return to the desk.</p>
<div class="actions">${build?'<a class="main" href="/settings/profile?tour=0#companions">Open Settings</a><a href="/builder">Go to Studio</a>':'<a class="main" href="/">Open local replay</a>'}</div></div>
<div class="actors">${['bob','gabe','tao'].map(id=>'<img alt="'+id+'" src="'+root+id+'/portrait-256.webp">').join('')}</div></div>
<section class="paths"><div><h3>Compare four turns</h3><p>Choose a mode, open Studio and start a video call. Hold to talk for one second each time. Stop the first answer as the hands rise. Pause, ask the follow-up and hear two slide answers. Repeat in the other mode.</p>
<div class="views"><a href="${build?'/settings/profile?replay=standard&amp;tour=1#companions':'/?mode=standard'}">Standard</a><a href="${build?'/settings/profile?replay=stream&amp;tour=1#companions':'/?mode=stream'}">Simulated Realtime</a></div></div>
<div><h3>Interrupt a gesture</h3><p>Stop the first answer as the hand rises, then continue with the next three turns. The hands-free button simulates speech onset.</p>
<div class="views"><a href="/?mode=stream&amp;capture=hold">Hold to talk</a><a href="/?mode=stream&amp;capture=hands_free">Hands-free</a></div></div>
<div><h3>Ask about a slide</h3><p>In the replay, start a new chat, then open the deck. Pause playback, ask about revenue, and return to your slide.</p>
<div class="views"><a href="/">Start replay</a><a href="/deck">Open deck</a></div></div></section>
<p class="note"><b>Review copy</b> · The microphone, Director and account are simulated. Some lines use simplified mouth movements. Four birds still need mouth artwork. Creation and live voice are off.</p>
<section id="cast"><div class="heading"><h2>Compare the cast</h2><small>Choose a view, change the background or step through a gesture.</small></div>
${[['people','People'],['birds','Birds'],['animals','Animals']].map(([key,title])=>'<h3>'+title+'</h3><div class="grid">'+cast(key)+'</div>').join('')}</section>
<footer>Local QA · ${build?'Studio build '+build+' with recorded I/O':'Component replay only'} · unsealed stock · no provider connection</footer>
</main></body></html>`
}
