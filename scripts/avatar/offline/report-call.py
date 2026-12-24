"""Aggregate stock-only Studio call observations. Reject mixed snapshots or incomplete groups."""
from pathlib import Path
from collections import Counter
from statistics import median
import json,math
out=Path(__file__).resolve().parents[4]/'out/offline'
cast=set('gabe bob tao maya arjun kofi hana noor lucia dottie sage ember rook penny vera juno felix ollie clover ziggy'.split())
build=json.loads((out/'snapshot.json').read_text())['build']
def stats(data):
    seq=sorted(data)
    return dict(n=len(seq),minimum=min(seq),p50=median(seq),p95=seq[math.ceil(.95*len(seq))-1],maximum=max(seq)) if seq else None
report={'build':build,'scope':'Loopback Next snapshot, synthetic I/O. Relative event times in ms. No hardware or end-to-end latency claim.'}
for mode in ('standard','stream'):
    rows=[json.loads(line) for line in (out/('app-'+mode+'-final.jsonl')).read_text().splitlines()]
    assert {r['id'] for r in rows}==cast and len(rows)==20
    assert all(r['snapshot']==build for r in rows)
    success=[r for r in rows if r['pass']]
    delays=[]; starts=[]; audible=[]; lips=[]; tails=[]; durations=[]; parts=Counter()
    for row in success:
        state=row['state']
        assert state['mode']==mode and state['actor']['id']==row['id'] and state['first']['id']==row['id']
        assert state['first']['mouth']=='closed' and row['beats']==2
        play=row['playback']
        assert play['poses'][0]==play['poses'][-1]==row['initial'] and play['final']=='closed'
        assert play['bodyPixels'][0]==play['bodyPixels'][-1] and len(set(play['bodyPixels']))>1
        if row['initial']=='rest': durations.append(play['awayMs'])
        events=state['timeline']
        def event(kind):return [t for name,_,t,_ in events if name==kind]
        parts.update(e[0] for e in events)
        assert len(event('audio_ready'))==len(event('playing'))==len(event('ended'))==3
        base=event('first_pcm' if mode=='stream' else 'audio_ready')
        assert len(base)==3
        delays.extend(b-a for b,a in zip(event('playing'),base))
        starts.append(event('playing')[0]-base[0])
        lips.append(state['firstMotion']-base[0])
        if mode=='stream':
            assert len(event('first_audible'))==3
            audible.extend(b-a for b,a in zip(event('first_audible'),base))
            tails.extend(n for eventName,_,_,n in events if eventName=='degraded_ms' and n is not None)
    report[mode]=dict(movement_pass=len(success),failures=[r['id'] for r in rows if not r['pass']],events=parts,
        baseline='first_pcm' if mode=='stream' else 'audio_ready',firstPartToPlaying=stats(starts),
        allPartsToPlaying=stats(delays),allPartsToSignalThreshold=stats(audible),firstPartToFirstNonClosedPaint=stats(lips),
        degradedMsPerPart=stats(tails),deskTimeAway=stats(durations),beats=sum(r['beats'] for r in success))
print(json.dumps(report,indent=2))
raise SystemExit(int(any(report[m]['failures'] for m in ('standard','stream'))))
