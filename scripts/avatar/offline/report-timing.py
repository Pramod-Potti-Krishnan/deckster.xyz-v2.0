"""Read only numeric T2 playback evidence. Refuse partial, stale or mixed runs."""
from collections import Counter, defaultdict
from pathlib import Path
from hashlib import sha256
import itertools, json, math, sys
from statistics import median

ids='bob sage ember rook penny vera juno felix tao ollie clover ziggy maya arjun gabe kofi hana noor lucia dottie'.split()
cases=set(itertools.product(ids,['motion','face'],['ava','andrew','alloy'],range(12)))
rows={}
pins={}
builds=set()
versions=set()
shards=set()
expected_inventory='65dbeebf5bf3c5e95b0f03378b399b0748c7263f3214bce8c67365821d2313c4'
for arg in sys.argv[1:]:
    path=Path(arg)
    with path.open() as f:
        header=json.loads(next(f))
        assert header['kind']=='shard' and header['schema']==2 and header['total']==1440
        assert header['revision']==expected_inventory and header['source'] in ('prepared','stream')
        assert header['mutant']=='none' and header['controls'] is False
        shard=header['index']
        assert shard not in shards and 0<=shard<header['count']
        shards.add(shard)
        builds.add((header['buildDigest'],header['driverSha256'],header['browserVersion'],header['source'],header['count']))
        assert len(builds)==1
        assert sha256(json.dumps(header['buildAssets'],separators=(',',':')).encode()).hexdigest()==header['buildDigest']
        indices=set(range(shard,1440,header['count']))
        starts=set()
        failures=0
        summary=None
        for line in f:
            assert not summary
            row=json.loads(line)
            if row['kind']=='summary':
                summary=row
                continue
            if row['kind']=='checkpoint':continue
            index=row['index']
            assert index in indices and row['source']==header['source']
            if row['kind']=='start':
                assert header.get('journal') and index not in starts
                starts.add(index)
                continue
            assert row['kind']=='case'
            if header.get('journal'):starts.remove(index)
            indices.remove(index)
            c=row['case']
            key=(c['id'],c['tier'],c['voice'],c['lineIndex'])
            assert key in cases and key not in rows
            if row.get('error'):
                row['reasons']=[row['error']]
            else:
                assert row['revision']==expected_inventory and len(row['audioSha256'])==64
                assert pins.setdefault(key[2:],row['audioSha256'])==row['audioSha256']
                assert row['mutant']=='none' and row['controls'] is False
                assert len(row.pop('trace'))==row['paintedFrames']
            if row['reasons']:failures+=1
            rows[key]=row
        assert not indices and not starts and summary and summary['index']==shard
        assert summary['completed']==len(range(shard,1440,header['count']))
        assert summary['blockedExternal']==0 and summary['failures']==failures
assert set(rows)==cases and len(pins)==36
build,driver,browser,mode,n=builds.pop()
assert len(shards)==n

def stats(values):
    seq=sorted(x for x in values if x!=None and math.isfinite(x))
    return dict(n=len(seq),min=seq[0],p50=median(seq),p95=seq[math.ceil(.95*len(seq))-1],worst=seq[-1]) if seq else None
def analyze(group):
    all_rows=list(group)
    ok=[r for r in all_rows if not r.get('error')]
    return dict(total=len(all_rows),painted=len(ok),failed=sum(bool(r['reasons']) for r in all_rows),
      reasons=dict(Counter(reason for row in all_rows for reason in row['reasons'])),
      warmWorkerMs=stats(r['workerMs'] for r in ok if r['workerWarm']),
      absoluteLagMs=stats(abs(r['frozen']['lagMs']) for r in ok if r['frozen']['lagMs']!=None),
      quietClosed=stats(r['frozen']['quietClosedRatio'] for r in ok),
      planned=sum(r['plannedContacts'] for r in ok),missedPlanned=sum(r['missedPlannedContacts'] for r in ok),
      shortHolds=sum(r['shortHolds100'] for r in ok),reversals=sum(r['reversals120ms'] for r in ok),
      maxRolling=max((r['peakChangesPerSecond'] for r in ok),default=None))
total=analyze(rows.values())
result=dict(scope='Diagnostics, never a listener or pack approval',status='FAIL' if total['failed'] else 'HELD',
    source=mode,driver=driver,build=build,browser=browser,stock=expected_inventory,total=total,
    byPresenter={id:{tier:analyze(r for k,r in rows.items() if k[:2]==(id,tier)) for tier in ['motion','face']} for id in ids},
    byClip=[dict(voice=voice,index=index,hash=pin,**analyze(r for k,r in rows.items() if k[2:]==(voice,index)))
            for (voice,index),pin in sorted(pins.items())])
print(json.dumps(result,indent=2,allow_nan=False))
sys.exit(1 if total['failed'] else 0)
