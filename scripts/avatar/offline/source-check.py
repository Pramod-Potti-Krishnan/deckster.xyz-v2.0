"""Single-process checks with bounded temporary memory and a hard MacBook stop."""
import os, json, subprocess as sp, sys, re, shutil, time, signal, hashlib
from pathlib import Path
studio = Path(__file__).resolve().parents[3]
os.chdir(studio)
out = studio.parent/'out/offline'
out.mkdir(parents=True, exist_ok=True)
node = '../tools/node_modules/.bin/node'
def guard():
    if shutil.disk_usage('.').free < 8*1024**3: return False
    if sys.platform != 'darwin': return True
    text = sp.check_output(['/usr/sbin/sysctl','-n','vm.swapusage'],text=True)
    return float(re.search(r'free\s*=\s*([0-9.]+)M',text)[1]) >= 1024
cases = {f'F{i}':[node,f'scripts/avatar/F{i}/check.mjs'] for i in [1,3,4,5,6]}
cases.update({'types':[node,'--max-old-space-size=1152','node_modules/typescript/bin/tsc','-p','scripts/avatar/offline/tsconfig.json','--pretty','false'],
    'voice':[node,'--max-old-space-size=160','scripts/avatar/voice/check.mjs'],
    'scene':[node,'scripts/avatar/scene/check.mjs','../stage/retained-preseal-20261221']})
for name in ('voice-call','profile-companions','my-companions','avatar-pack-route','avatar-comp34','avatar-fn5','avatar-spawn-live'):
    cases[name]=[node,'scripts/test-studio-'+name+'.mjs']
for key in sys.argv[1:] or cases:
    if not guard(): print('HELD',key,'before start');sys.exit(75)
    argv=cases[key]
    with (out/(key+'.log')).open('w') as log:
        proc=sp.Popen(argv,stdout=log,stderr=sp.STDOUT,start_new_session=True,env={'HOME':str(Path.home()),'PATH':os.path.abspath('../tools/node_modules/.bin')+':/usr/bin:/bin','TZ':'UTC','CI':'1','GIT_NO_LAZY_FETCH':'1','AV_OUTPUT_ROOT':str(out.parent if key=='F1' else out)})
        while proc.poll() is None:
            if not guard():
                os.killpg(proc.pid,signal.SIGTERM);proc.wait()
                print('HELD',key,'resource stop');sys.exit(75)
            time.sleep(.35)
    print(key,proc.returncode,flush=True)
    with (out/'runs.jsonl').open('a') as journal:
        print(json.dumps(dict(name=key,command=argv,exit=proc.returncode,at=int(time.time()),sha=hashlib.sha256((out/(key+'.log')).read_bytes()).hexdigest())),file=journal)
