"""Use the declared test-only preload under boot-next.py's network denial.
One previous revision changes insignificant JSON whitespace in a single stock file.
No archive approval or actual service claim is made by this fixture."""
from pathlib import Path
import hashlib,json,os,shutil,sys,subprocess as sp
base=Path.cwd().resolve()
assert str(base).startswith('/private/tmp/av-offline-check.') and base.name=='next-run' and (base/'.isolated-test-root').is_dir()
def sha(data):return hashlib.sha256(data).hexdigest()
revision='65dbeebf5bf3c5e95b0f03378b399b0748c7263f3214bce8c67365821d2313c4'
installed=base/'scripts/avatar/F3/installed'
stock=base/'public/companions/cast'/revision
marker=installed/'revisions.json'
original=marker.read_bytes()
assert json.loads(original)==dict(schema=1,current=revision,previous=None)
index=(installed/revision/'inventory.tsv').read_bytes()
assert sha(index)==revision
name='bob/motion/manifest.json'
old=(stock/name).read_bytes()
different=old+b'\n'
line=lambda b: (name+'\t'+str(len(b))+'\t'+sha(b)+'\n').encode()
assert index.count(line(old))==1
before=index.replace(line(old),line(different))
prior=sha(before)
catalog=(stock/'catalog.json').read_bytes().replace(revision.encode(),prior.encode())
previous=installed/prior
previous.mkdir()
try:
    (previous/'inventory.tsv').write_bytes(before)
    (previous/'catalog.sha256').write_text(sha(catalog)+'\n')
    marker.write_text(json.dumps(dict(schema=1,current=revision,previous=prior)))
    (base/'qa-fault.txt').write_text('ok')
    (base/'qa-proxy-calls.txt').write_text('')
    ns={'fixture_previous':prior}
    exec(compile(Path('scripts/avatar/offline/boot-next.py').read_text(),'boot-next.py','exec'),ns)
finally:
    marker.write_bytes(original)
    # This scratch directory was created exclusively above in this invocation.
    shutil.rmtree(previous)
    assert marker.read_bytes()==original
