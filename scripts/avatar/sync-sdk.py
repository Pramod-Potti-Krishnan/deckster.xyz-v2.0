"""Refresh or verify a source snapshot. No links to another checkout at runtime."""
import argparse
import hashlib
import json
from pathlib import Path

root = Path(__file__).resolve().parents[2]
target = root / 'lib/avatar-sdk'
parser = argparse.ArgumentParser()
parser.add_argument('--from-sdk', type=Path, help='Path to the independent SDK package root')
parser.add_argument('--write', action='store_true', help='Update the checked-in source snapshot')
args = parser.parse_args()
receipt = target / 'source.json'
worklet = root / 'public/avatar-stream/duplex.js'

def collect(source):
    if not source.is_dir() or source.is_symlink():
        raise SystemExit('Expected a source directory')
    result = {}
    for path in sorted(source.rglob('*')):
        if path.is_symlink():
            raise SystemExit('Unexpected link')
        if path.is_dir() or path == receipt:
            continue
        if path.suffix != '.ts':
            raise SystemExit('Unexpected SDK file')
        result[path.relative_to(source).as_posix()] = path.read_bytes()
    if 'index.ts' not in result:
        raise SystemExit('Missing entry')
    return result

def digests(files):
    return {name: hashlib.sha256(data).hexdigest() for name, data in files.items()}

if args.from_sdk:
    source = collect(args.from_sdk / 'src')
    meta = json.loads((args.from_sdk / 'package.json').read_text())
    if meta['name'] != '@avatar/presenter':
        raise SystemExit('Wrong package')
    worker_source = args.from_sdk / 'worklet/duplex.js'
    if worker_source.is_symlink() or worklet.is_symlink() or worklet.parent.is_symlink():
        raise SystemExit('Refusing linked worklet')
    worker = worker_source.read_bytes()
    expected = dict(name=meta['name'], version=meta['version'], sources=digests(source),
                    worklet=hashlib.sha256(worker).hexdigest())
if args.write:
    if not args.from_sdk:
        raise SystemExit('--write requires --from-sdk')
    if target.exists() and any(p.is_symlink() for p in [target, *target.rglob('*')]):
        raise SystemExit('Refusing linked destination')
    if target.exists() and set(collect(target)) - source.keys():
        raise SystemExit('Stale files require explicit review before refresh')
    target.mkdir(exist_ok=True)
    for name, data in source.items():
        dest = target / name
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(data)
    worklet.write_bytes(worker)
    receipt.write_text(json.dumps(expected, indent=2) + '\n')
files = collect(target)
record = json.loads(receipt.read_text())
if worklet.is_symlink() or hashlib.sha256(worklet.read_bytes()).hexdigest() != record['worklet']:
    raise SystemExit('Audio worklet drift')
if record['sources'] != digests(files) or (args.from_sdk and record != expected):
    raise SystemExit('Avatar SDK drift')
print(record['name'], record['version'], len(files), 'sources verified')
