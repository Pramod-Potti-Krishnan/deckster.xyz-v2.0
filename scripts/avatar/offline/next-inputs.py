"""List a stock-only Studio test build. Never include a local environment, user data or recordings."""
from pathlib import Path
import hashlib, re, subprocess
root = Path(__file__).resolve().parents[3]
files = subprocess.check_output(['git','ls-files','-z','--cached','--others','--exclude-standard'], cwd=root).decode().split('\0')
top = {'package.json','tsconfig.json','pnpm-lock.yaml','next.config.mjs','middleware.ts','postcss.config.mjs','tailwind.config.ts'}
extra = {'app/apple-icon.png','app/icon.png','app/icon.svg','scripts/avatar/F3/stage.mjs',
         'public/avatar-stream/pcm.js','public/speech-shapes/cmudict/cmudict.compact.txt','public/speech-shapes/cmudict/LICENSE',
         'scripts/avatar/offline/tsconfig.json','scripts/avatar/offline/build-next.py','scripts/avatar/offline/fixture-index.mjs',
         'components/studio-personal/model-catalog-snapshot.json','components/studio-personal/model-catalog-snapshot-2026-10.json'}
paths = []
for rel in sorted(set(files)-{''}):
    p = root/rel
    if (rel in top|extra or
        (rel.split('/')[0] in {'app','components','lib','styles','hooks','content','types','prisma'} and
         p.suffix in {'.js','.jsx','.mjs','.ts','.tsx','.css','.prisma','.woff2','.woff','.ttf'}) or
        (rel.startswith('scripts/') and p.suffix in {'.ts','.tsx'}) or
        re.fullmatch(r'pilot-assets/(avatar|maya-call|human-call)/(index\.json|(packs|arjun|gabe|kofi|hana|noor|lucia|dottie)\.bin)',rel)):
        assert p.resolve() == p and p.is_file() and '\n' not in rel
        if p.suffix not in {'.bin','.woff2','.woff','.png'}:
            assert not re.search(rb'BEGIN (RSA |EC )?PRIVATE KEY|sk-[a-zA-Z0-9]{32}|ghp_[a-zA-Z0-9]{30}',p.read_bytes()), 'not eligible for staging'
        paths.append(rel)
assert not (top|extra)-set(paths), (top|extra)-set(paths)
for rel in paths: print(rel)
