import assert from 'node:assert/strict';
import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { byteSort, EXPECTED, FILE_COUNT, hash, inventoryLine, output, REVISION, safeFile, TOTAL_BYTES } from './pack.mjs';

try {
  assert.equal(process.argv.length, 2, 'usage: check-pack.mjs');
  const paths = ['index.json', 'packs.bin'].map(name => join(output, name));
  for (const path of paths) {
    const stat = lstatSync(path);
    assert.ok(stat.isFile() && stat.nlink === 1 && realpathSync(path) === path, 'unsafe output');
  }
  const raw = readFileSync(paths[0]);
  const index = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw));
  assert.equal(raw.toString('utf8'), JSON.stringify(index) + '\n', 'noncanonical index');
  assert.deepEqual(Object.keys(index), ['schema', 'revision', 'bytes', 'files']);
  assert.equal(index.schema, 1);
  assert.equal(index.revision, REVISION);
  assert.equal(index.bytes, TOTAL_BYTES);
  assert.ok(index.files && typeof index.files === 'object' && !Array.isArray(index.files));
  const names = Object.keys(index.files);
  assert.equal(names.length, FILE_COUNT);
  assert.deepEqual(names, [...names].sort(byteSort));
  const bytes = readFileSync(paths[1]);
  assert.equal(bytes.length, TOTAL_BYTES);
  let offset = 0;
  const lines = [];
  const subtrees = Object.fromEntries(Object.keys(EXPECTED).map(id => [id, []]));
  const seen = new Set();
  for (const path of names) {
    assert.ok(safeFile(path) && !seen.has(path.toLowerCase()));
    seen.add(path.toLowerCase());
    const [id, ...parts] = path.split('/');
    assert.ok(Object.hasOwn(EXPECTED, id) && parts.length > 0);
    const file = index.files[path];
    assert.deepEqual(Object.keys(file), ['offset', 'bytes', 'sha256']);
    assert.equal(file.offset, offset);
    assert.ok(Number.isSafeInteger(file.bytes) && file.bytes > 0 && offset + file.bytes <= bytes.length);
    assert.match(file.sha256, /^[a-f0-9]{64}$/);
    assert.equal(hash(bytes.subarray(offset, offset + file.bytes)), file.sha256);
    lines.push(inventoryLine(path, file.bytes, file.sha256));
    subtrees[id].push(inventoryLine(parts.join('/'), file.bytes, file.sha256));
    offset += file.bytes;
  }
  assert.equal(offset, bytes.length);
  assert.equal(hash(lines.join('')), REVISION);
  for (const id of Object.keys(EXPECTED)) {
    assert.equal(hash(subtrees[id].join('')), EXPECTED[id]);
    for (const path of ['motion/manifest.json', id === 'maya' ? 'face/manifest.json' : 'motion/face/manifest.json', 'portrait-256.webp', 'portrait-512.webp']) {
      assert.ok(Object.hasOwn(index.files, `${id}/${path}`));
    }
  }
  console.log(JSON.stringify({ files: names.length, bytes: offset, revision: REVISION, packSHA256: hash(bytes), indexSHA256: hash(raw) }));
} catch (error) { console.error(`Pilot pack check failed: ${error.message}`); process.exitCode = 1; }
