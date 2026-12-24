"""Rehearse in a fresh, credential-free, isolated QA Mini directory with local dependencies."""
from pathlib import Path
import os, signal, re, subprocess as sp, shutil, hashlib, sys, time, json
base=Path.cwd().resolve()
assert str(base).startswith('/private/tmp/av-offline-check.') and base.name=='next-run' and not (base/'.git').exists()
assert not list(base.glob('.env*')) and not (base/'node_modules').is_symlink()
assert (base/'bin/node').is_file() and (base/'node_modules').is_dir()
for d in ('.isolated-test-root','tmp','home'): (base/d).mkdir(exist_ok=True)
env={'HOME':str(base/'home'),'TMPDIR':str(base/'tmp'),'PATH':str(base/'bin')+':/usr/bin:/bin',
     'NEXT_PUBLIC_WS_URL':'ws://127.0.0.1:43819/ws',
     'NEXT_PUBLIC_AVATAR_LOCAL_FIXTURES':'true','CI':'1','NEXT_TELEMETRY_DISABLED':'1','NEXT_DISABLE_SWC_WASM':'1','CIRCLE_NODE_TOTAL':'2',
     'NEXT_PUBLIC_STUDIO_AVATAR_CAST_REVISION':'65dbeebf5bf3c5e95b0f03378b399b0748c7263f3214bce8c67365821d2313c4',
     'STUDIO_VOICE_READY_PLAYBACK_ENABLED':'true','NODE_OPTIONS':'--max-old-space-size=2700',
     'PRISMA_HIDE_UPDATE_MESSAGE':'1','CHECKPOINT_DISABLE':'1','TZ':'UTC'}
for flag in 'V4_SHELL CHAT_V2 VOICE_CALL VOICE_CALL_CC_ENABLED PROFILE_COMPANIONS_ENABLED AVATAR_CAST_ENABLED AVATAR_CLAY_SETTING_ENABLED VOICE_PRESENTER_PROFILE_ENABLED VOICE_TIMING_SIGNAL_ENABLED'.split():
    env['NEXT_PUBLIC_STUDIO_'+flag]='true'
source=hashlib.sha256()
for name in sorted((base/'sources.txt').read_text().splitlines()):
    path=base/name
    assert path.resolve()==path and base in path.parents
    source.update(name.encode()+b'\0'+hashlib.sha256(path.read_bytes()).digest())
env['NEXT_PUBLIC_DECKSTER_BUILD_SHA']=source.hexdigest()
profile='(version 1)\n(allow default)\n(deny network*)\n(deny file-write*)\n(allow file-write* (subpath '+json.dumps(str(base))+'))\n(allow file-write* (literal "/dev/null"))'
def enough():
    free=sp.check_output(['/usr/bin/memory_pressure','-Q'],text=True)
    return int(re.search(r'free percentage: (\d+)%',free)[1])>=25 and shutil.disk_usage('.').free>=8*1024**3
print('Local QA. Preseal stock. No services. Build inputs',source.hexdigest(),flush=True)
commands={'stage':['scripts/avatar/offline/fixture-index.mjs'],
          'types':['node_modules/typescript/bin/tsc','-p','scripts/avatar/offline/tsconfig.json','--pretty','false'],
          'prisma':['node_modules/prisma/build/index.js','generate'],
          'build':['node_modules/next/dist/bin/next','build']}
for key in sys.argv[1:] or ('stage','prisma','build'):
    assert enough(), 'Mini floor'
    print('Start',key,flush=True)
    proc=sp.Popen(['/usr/bin/sandbox-exec','-p',profile,'bin/node',*commands[key]],env=env,start_new_session=True)
    while proc.poll() is None:
        if not enough():
            os.killpg(proc.pid,signal.SIGTERM);proc.wait();raise RuntimeError('Mini floor')
        time.sleep(.8)
    print(key,'exit',proc.returncode,flush=True)
    if proc.returncode:sys.exit(1)
if (base/'.next/BUILD_ID').exists():print('Build ID',(base/'.next/BUILD_ID').read_text())
