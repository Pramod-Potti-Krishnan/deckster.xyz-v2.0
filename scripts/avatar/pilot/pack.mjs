import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REVISION = 'eaae9651770bda38ce86d661fde993c3447c2f1f9b2531953e42632a38fd7ea2';
export const EXPECTED = {
  bob: '2c06d603d7f9c589444ab8547a3e764d2975292a47d5b7aee64b95b0b1bfc3bb',
  maya: 'a2bf881db585ff23505808637b75dfcafc5c88abb7f886a78b245c88cbfe7b6c',
  tao: 'c17f53a5d756598be6ea689d7b573a2301e6cc30829b668e82795871bedd78ca',
};
export const FILE_COUNT = 950;
export const TOTAL_BYTES = 30739248;
export const hash = bytes => createHash('sha256').update(bytes).digest('hex');
export const byteSort = (a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b));
export const safeFile = name => /^(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.(?:json|webp)$/.test(name);
export const inventoryLine = (name, size, digest) => `${name}\t${size}\t${digest}\n`;
export const output = resolve(dirname(fileURLToPath(import.meta.url)), '../../../pilot-assets/avatar');

function canonicalDirectory(path) {
  assert.ok(isAbsolute(path) && resolve(path) === path && realpathSync(path) === path, 'directory must be absolute and canonical');
  assert.ok(lstatSync(path).isDirectory());
}

function build(root) {
  canonicalDirectory(root);
  canonicalDirectory(output);
  const rootNames = readdirSync(root).sort(byteSort);
  assert.deepEqual(rootNames, ['bob', 'bob.audit.json', 'maya', 'maya.audit.json', 'tao', 'tao.audit.json']);
  for (const id of Object.keys(EXPECTED)) {
    const audit = join(root, `${id}.audit.json`);
    const st = lstatSync(audit);
    assert.ok(st.isFile() && st.nlink === 1 && realpathSync(audit) === audit, 'unsafe audit metadata');
  }
  const entries = [];
  const seen = new Set();
  function walk(dir) {
    const st = lstatSync(dir);
    assert.ok(st.isDirectory() && realpathSync(dir) === dir, 'unsafe directory');
    for (const name of readdirSync(dir).sort(byteSort)) {
      const full = join(dir, name);
      const rel = relative(root, full).split('/').join('/');
      assert.match(rel, /^(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+(?:\.[a-z]+)?$/);
      assert.ok(!seen.has(rel.toLowerCase()), 'aliased path');
      seen.add(rel.toLowerCase());
      const stat = lstatSync(full);
      assert.equal(realpathSync(full), full, 'symlink rejected');
      if (stat.isDirectory()) walk(full);
      else {
        assert.ok(stat.isFile() && stat.nlink === 1 && safeFile(rel), 'unsafe file');
        const data = readFileSync(full);
        assert.ok(data.length > 0 && data.length === stat.size);
        entries.push({ path: rel, data, sha256: hash(data) });
      }
    }
  }
  for (const id of Object.keys(EXPECTED)) walk(join(root, id));
  entries.sort((a, b) => byteSort(a.path, b.path));
  assert.equal(entries.length, FILE_COUNT);
  let bytes = 0;
  const files = {};
  const lines = [];
  const subtrees = Object.fromEntries(Object.keys(EXPECTED).map(id => [id, []]));
  for (const entry of entries) {
    const [id, ...parts] = entry.path.split('/');
    assert.ok(Object.hasOwn(EXPECTED, id));
    files[entry.path] = { offset: bytes, bytes: entry.data.length, sha256: entry.sha256 };
    bytes += entry.data.length;
    lines.push(inventoryLine(entry.path, entry.data.length, entry.sha256));
    subtrees[id].push(inventoryLine(parts.join('/'), entry.data.length, entry.sha256));
  }
  assert.equal(bytes, TOTAL_BYTES);
  assert.equal(hash(lines.join('')), REVISION);
  for (const id of Object.keys(EXPECTED)) assert.equal(hash(subtrees[id].join('')), EXPECTED[id], `source mismatch for ${id}`);
  for (const id of Object.keys(EXPECTED)) for (const path of ['motion/manifest.json', id === 'maya' ? 'face/manifest.json' : 'motion/face/manifest.json', 'portrait-256.webp', 'portrait-512.webp']) {
    assert.ok(Object.hasOwn(files, `${id}/${path}`), 'missing primary asset');
  }
  for (const name of ['packs.bin', 'index.json']) {
    const path = join(output, name);
    try {
      const stat = lstatSync(path);
      assert.ok(stat.isFile() && stat.nlink === 1 && realpathSync(path) === path);
    } catch (e) { if (e.code !== 'ENOENT') throw e; }
  }
  const bundle = Buffer.concat(entries.map(e => e.data), bytes);
  const index = { schema: 1, revision: REVISION, bytes, files };
  writeFileSync(join(output, 'packs.bin'), bundle);
  writeFileSync(join(output, 'index.json'), JSON.stringify(index) + '\n');
  console.log(JSON.stringify({ files: entries.length, bytes, revision: REVISION, packSHA256: hash(bundle) }));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    assert.equal(process.argv.length, 3, 'usage: pack.mjs <approved-packs-root>');
    build(process.argv[2]);
  } catch (error) { console.error(`Pilot pack rejected: ${error.message}`); process.exitCode = 1; }
}
