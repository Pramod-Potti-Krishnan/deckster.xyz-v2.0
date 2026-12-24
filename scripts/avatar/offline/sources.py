"""Select the exact source closure for the stock-only isolated player runner."""
from pathlib import Path
import re
root = Path(__file__).resolve().parents[3]
files=set()
def add(p):
    p=p.resolve().relative_to(root)
    if p in files: return
    assert p.suffix in ['.tsx','.ts','.js','.mjs','.css','.json']
    files.add(p)
    if p.suffix in ('.css','.json'):return
    for name in re.findall(r'''(?:from\s+|import\s*(?:\(\s*)?)['"]([.@][^'"]+)['"]''',(root/p).read_text()):
        if name=='@/hooks/use-auth':continue
        if name.startswith('@/'): stem=root/name[2:]
        elif name.startswith('.'):stem=root/p.parent/name
        else: continue
        for ext in ('','.tsx','.ts','/index.ts','/index.tsx','.js'):
            f=Path(str(stem)+ext)
            if f.is_file():add(f);break
for name in ('tsconfig.json','scripts/avatar/offline/compile.mjs','scripts/avatar/offline/review.tsx','scripts/avatar/offline/instrumented.tsx','lib/avatar-stream/compiler.worker.ts','lib/studio-human-articulation.worker.ts','scripts/avatar/scene/check.mjs'):
    add(root/name)
for path in sorted(files):print('studio-offline/'+str(path))
