"""Create a silent, local contact board. Accept only pinned stock IDs and numeric fields."""
import json, sys, re
from pathlib import Path

root = Path(__file__).resolve().parents[4] / 'out'
reports, output = root / 'offline', root / 'compare'
groups = [('People', 'gabe maya arjun kofi hana noor lucia dottie'),
          ('Birds', 'bob sage ember rook penny vera juno'),
          ('Animals', 'tao felix ollie clover ziggy')]
cast = [name for _, names in groups for name in names.split()]
def load(file):
    rows = [json.loads(s) for s in (reports / (file+'.jsonl')).read_text().splitlines()]
    data = {r['id']:r for r in rows}
    assert len(data)==len(rows) and set(data)<=set(cast)
    return data
assert len(sys.argv) in (1,2)
latest = len(sys.argv)==2
if latest: output=root/'after'
board = load('board-final' if latest else 'board-all')
prepared = load('app-standard-final' if latest else 'app-10')
stream = load('app-stream-final' if latest else 'app-9')
if not latest:
    retry = load('app-9-felix')
    assert list(retry)==['felix'] and stream['felix']['stage']=='loading' and stream['felix']['state']['first']['pose']=='hold_calm'
    stream.update(retry)
assert set(board)==set(stream)==set(prepared)==set(cast)
build = json.loads((reports/'snapshot.json').read_text())['build']
assert re.fullmatch(r'[A-Za-z0-9_-]{8,50}',build)
assert build==(sys.argv[1] if latest else 'A5IyJj3u_mIdJ3EcVIudI')
if latest:
    for item in [*prepared.values(),*stream.values(),*board.values()]:
        assert item.get('snapshot')==build
origin='http://127.0.0.1:43180'
def results(item, mode):
    if not item.get('pass'): return '<p>Check needed</p>'
    assert item['state']['mode']==mode
    p = item['playback']
    times, states = p['transitions'], p['poses']
    rest = item['initial']
    assert all(type(n)==int and 0<=n<23000 for n in times)
    assert len(times)==len(states)==len(p['bodyPixels']) and times==sorted(times)
    assert rest==states[0]==states[-1] and p['final']=='closed'
    spans = []
    for i in range(1,len(states)):
        if states[i-1]==rest and states[i]!=rest: start=times[i]
        if states[i-1]!=rest and states[i]==rest: spans.append((start,times[i]))
    assert len(spans)==item['beats']==2
    bars = ''.join(f'<i style="left:{a/140:.3f}%;width:{(b-a)/140:.3f}%"></i>' for a,b in spans)
    text = ' · '.join(f'{a:,}–{b:,}' for a,b in spans)
    assert type(p['awayMs'])==int
    return f'<div class="track" aria-hidden="true">{bars}</div><small>{text} ms · {p["awayMs"]/1000:.2f} s active</small>'
html = ['''<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' file:; style-src 'unsafe-inline'">
<title>Deckster · Motion review</title><style>
body{margin:0;background:#f6f5ef;color:#183833;font:17px/1.48 system-ui}
main{width:min(1140px,94%);margin:auto}header,article{margin:1.8rem 0}
h1,h2,h3{letter-spacing:-.035em;line-height:1.12;margin:.5rem 0}h1{font-size:clamp(34px,6vw,60px)}
article{background:white;border-radius:20px;border:1px solid #ced8d0;padding:2%}
h2{font-size:36px;margin-top:52px}h3{font-size:26px}p{max-width:77ch}
a{color:#0e5a4c;text-underline-offset:4px;padding:4px 0}
nav,.bar{display:flex;align-items:center;flex-wrap:wrap;gap:10px 18px}.bar{justify-content:space-between}
img{display:block;width:100%;margin:16px 0;border-radius:12px}.cols{display:grid;grid-template-columns:1fr 1fr;gap:20px}
.track{position:relative;border-radius:8px;background:#e2eae5;height:12px;margin:10px 0 4px}
i{position:absolute;top:0;bottom:0;background:#197266;border-radius:8px}
.cols div+div i{background:#854422}small{color:#476057}.note{color:#7e3f1d;background:#fbedd9;padding:12px;border-radius:12px}
@media(max-width:680px){.cols{grid-template-columns:1fr}article{padding:4%}}
</style><main id="top"><header><strong>Deckster / Offline review</strong><h1>Movement across the cast</h1>
<p>Open a sheet to compare the legacy view with the new Motion framing. Each column shows the same point in one recording. The labels pair the requested mouth shape with the shape reported by the player. A matching label alone cannot verify the artwork or speech timing.</p>
<p>The bars show the two movements observed in a separate Studio call, from first movement to rest. Each row spans 14 seconds from the start of observation. The times come from browser frames. Realtime uses simulated packets.</p>
<p class="note">This page works without a server. Playback links need the local review running. The lip-sync test still fails and the stock packs remain unsealed.</p>''']
html.append(f'<nav><a href="{origin}/start">Open Studio review</a><a href="../offline/STATUS.md">Evidence</a></nav>')
for label, names in groups:
    html.append(f'<nav><b>{label}</b>'+''.join(f'<a href="#{n}">{n.title()}</a>' for n in names.split())+'</nav>')
html.append('</header>')
for label,names in groups:
    html.append(f'<h2>{label}</h2>')
    for name in names.split():
        path=output/(name+'.png')
        assert path.is_file() and not path.is_symlink() and path.read_bytes().startswith(b'\x89PNG')
        row=board[name]
        assert row['advanced'] and row['reload'] and row['lastClosed']
        links=''.join(f'<a href="{origin}/board?id={name}&amp;tier={t}">Play {t.title()}</a>' for t in ('motion','face'))
        html.append(f'<article id="{name}"><div class="bar"><h3>{name.title()}</h3><nav>{links}<a href="#top">Cast ↑</a></nav></div>')
        if name in ('ember','penny','juno','vera'):html.append('<p class="note">Distinct mouth artwork is missing in this pack.</p>')
        if not row['match']:html.append('<p class="note">A sampled mouth or frame timestamp differs. See the board receipt.</p>')
        html.append(f'<a href="{name}.png"><img loading="lazy" src="{name}.png" alt="{name.title()} at rest and three speech positions, before above and after below"></a>')
        html.append('<div class="cols"><div><b>Standard</b>'+results(prepared[name],'standard')+'</div><div><b>Simulated Realtime</b>'+results(stream[name],'stream')+'</div></div></article>')
html.append(f'<footer>Local QA build {build} · Stock only · No microphone</footer></main></html>')
(output/'index.html').write_text('\n'.join(html))
