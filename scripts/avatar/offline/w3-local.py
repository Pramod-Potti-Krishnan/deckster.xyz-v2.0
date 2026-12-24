"""Run unchanged workspace C2 on the retained tree. Never issue or import new decisions."""
from pathlib import Path
import os,hashlib,shutil,json,subprocess as sp,time,re,sys,signal
studio=Path(__file__).resolve().parents[3]
run=studio.parent
workspace=Path.home()/'Software/ws-avatar-build'
c2=workspace/'streams/avatar-build/C2'
stock=run/'stage/retained-preseal-20261221'
packs=stock/'packs'
digest='65dbeebf5bf3c5e95b0f03378b399b0748c7263f3214bce8c67365821d2313c4'
ids='gabe bob tao maya arjun kofi hana noor lucia dottie sage ember rook penny vera juno felix ollie clover ziggy'.split()
env=dict(HOME=str(Path.home()),PATH=str(run/'tools/node_modules/.bin')+':'+str(Path(sys.executable).parent)+':/usr/bin:/bin',
    AV_OUTPUT_ROOT=str(run/'out'),AV_STUDIO_ROOT=str(studio),AV_WORKSPACE_ROOT=str(workspace),
    PYTHONDONTWRITEBYTECODE='1',GIT_NO_LAZY_FETCH='1',GIT_ALLOW_PROTOCOL='',GIT_TERMINAL_PROMPT='0',
    GIT_OPTIONAL_LOCKS='0',VIPS_CONCURRENCY='1',TZ='UTC',LANG='en_US.UTF-8')
sha=lambda path:hashlib.sha256(path.read_bytes()).hexdigest()
assert sha(stock/'candidate-inventory.tsv')==digest
assert sorted(p.name for p in packs.iterdir())==sorted(ids)
assert len(sys.argv)==2 and sys.argv[1] in ['technical','pixel']
pixel=sys.argv[1]=='pixel'
out=run/'out'/'w3-local'/sys.argv[1]
out.mkdir(parents=True,exist_ok=True)
pins={name:sha(c2/name) for name in ['verify.mjs','gate.mjs','studio-parser.mjs','pixel-proof.mjs','review.mjs','stock-behavior.mjs','OWNER-REVIEWS.json']}
for name in ['lib/studio-voice-call-ui.ts','lib/studio/voice/bird-motion.ts','components/builder/voice-call/avatar-mouth-mask.ts','components/builder/voice-call/layered-face.ts']:
    pins[name]=sha(studio/name)
pins['inventory']=digest
binding=out/'pins.json'
if binding.exists(): assert json.loads(binding.read_text())==pins
else: binding.write_text(json.dumps(pins,indent=2)+'\n')
def guard(minimum):
    usage=sp.check_output(['/usr/sbin/sysctl','-n','vm.swapusage'],text=True)
    return float(re.search(r'free\s*=\s*([\d.]+)M',usage)[1])>=minimum and shutil.disk_usage('.').free>=8*1024**3
def collect(path,identifier):
    receipt=json.loads(path.read_text())
    assert receipt['id']==identifier and receipt['releaseDigest']==digest and not receipt['candidateOnly']
    checks=json.loads(path.with_name(path.name+'.report.json').read_text())['checks']
    assert len(checks)==11 and all(x['status'] in ('pass','fail') for x in checks.values())
    return dict(id=identifier,source=receipt['sourcePin'],tree=receipt['subtreeSha256'],pixel=receipt['pixelEvidence'],
        passed=sum(v['status']=='pass' for v in checks.values()),failed=[k for k,v in checks.items() if v['status']=='fail'])
rows=[]
for identifier in ids:
    final=out/(identifier+'.json')
    if final.is_file():
        rows.append(collect(final,identifier))
        continue
    if not guard(1330 if pixel else 1160):
        print('HELD before',identifier,flush=True);sys.exit(75)
    folder=out/('run-'+str(time.time_ns()))
    folder.mkdir()
    receipt=folder/final.name
    args=[str(run/'tools/node_modules/.bin/node'),str(c2/'verify.mjs'),'--id',identifier,'--pack',str(packs/identifier),
          '--receipt',str(receipt),'--revision',digest,'--release-root',str(packs),'--pixel-proof',str(pixel).lower()]
    job=sp.Popen(args,cwd=studio,start_new_session=True,env=env,stdout=sp.DEVNULL,stderr=sp.DEVNULL)
    deadline=time.monotonic()+150
    try:
        while job.poll() is None:
            if not guard(1024) or time.monotonic()>deadline:
                print('STOP during',identifier,flush=True);sys.exit(75)
            time.sleep(.3)
    finally:
        if job.poll() is None:
            os.killpg(job.pid,signal.SIGTERM)
            try: job.wait(timeout=5)
            except sp.TimeoutExpired: os.killpg(job.pid,signal.SIGKILL);job.wait()
    assert job.returncode in (0,1) and receipt.is_file()
    row=collect(receipt,identifier)
    assert bool(row['failed'])==bool(job.returncode)
    for ext in ['.report.json','']:
        shutil.copyfile(str(receipt)+ext,str(final)+ext)
    rows.append(row)
    print(identifier,row['passed'],row['pixel'],flush=True)
result=dict(pixelRequested=pixel,passed=sum(row['passed'] for row in rows),total=len(rows)*11,rows=rows)
(out/'summary.json').write_text(json.dumps(result,indent=2)+'\n')
print(result['passed'],result['total'])
sys.exit(int(result['passed']!=result['total']))
