"""Start a verified local build with retained stock assets. No install or network dependency."""
import hashlib, json, os, re, sys
from pathlib import Path

root = Path(__file__).resolve().parents[3]
run = root.parent
out = run/'out/offline'
pins = out/'snapshot.json'

def check(ok):
    if not ok: raise SystemExit("Offline snapshot unavailable or changed. See scripts/avatar/offline/README.md.")
def sha(path):
    check(path.is_file() and not path.is_symlink())
    return hashlib.sha256(path.read_bytes()).hexdigest()
def inputs(build):
    check(re.fullmatch(r'[a-zA-Z0-9_-]{8,50}',build))
    files = [out/'offline-shell'/build/'files.json',run/'stage/retained-preseal-20261221/candidate-inventory.tsv']
    files += [root/'scripts/avatar/offline'/p for p in ['server.mjs','app-fixture.js','start.mjs']]
    files += [root/'pilot-assets'/p/'index.json' for p in ['maya-call','human-call']]
    files += [root/'public'/p for p in ['avatar-stream/pcm.js','speech-shapes/cmudict/cmudict.compact.txt']]
    files += [out/'frontend'/p for p in ['timing.js','review.js','review.css','studio-human-articulation.worker.ts',
                                        'compiler.worker.ts','avatar-stream/compiler.worker.ts']]
    rows = {str(p.relative_to(run)):sha(p) for p in files}
    # Bind the original licensed bank as a whole. Never persist its path, words or sound.
    library = Path(os.environ.get('AVATAR_LOCAL_RECORDINGS',Path.home()/'Downloads/ca2-345-3voices-36lines.json'))
    check(library.name=='ca2-345-3voices-36lines.json')
    rows['local:licensed-bank'] = sha(library)
    return rows

if len(sys.argv)==3 and sys.argv[1]=='--pin':
    build = sys.argv[2]
    check(json.loads((out/'offline-shell'/build/'files.json').read_text())['build']==build)
    pins.write_text(json.dumps(dict(build=build,files=inputs(build)),indent=2)+'\n')
    print('Pinned local build',build,flush=True)
    sys.exit()
check(len(sys.argv)==1 and pins.is_file())
snapshot=json.loads(pins.read_text())
build=snapshot['build']
check(inputs(build)==snapshot['files'])
port=int(os.environ.get('AVATAR_REVIEW_PORT','43180'))
check(1024<=port<=65535)
node=run/'tools/node_modules/.bin/node'
check(node.is_file())
env=dict(HOME=str(Path.home()),PATH='/usr/bin:/bin',AVATAR_SHELL_BUILD=build,
         AVATAR_PREBUILT='1',AVATAR_REVIEW_PORT=str(port))
if os.environ.get('AVATAR_LOCAL_RECORDINGS'):
    env['AVATAR_LOCAL_RECORDINGS']=os.environ['AVATAR_LOCAL_RECORDINGS']
print('Opening local build',build,'on http://127.0.0.1:'+str(port)+'/start',flush=True)
os.chdir(root)
os.execve(node,[str(node),'scripts/avatar/offline/server.mjs'],env)
