// Package current local reviewed art, without transforming it. This proves current
// custody; historic phase WebPs were not individually hashed by the review proof.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { createRequire, registerHooks } from 'node:module';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { randomBytes } from 'node:crypto';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const project = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const output = join(project, 'pilot-assets/maya-call');
if (process.argv[2] === '--check-routes') {
  assert.equal(process.argv.length, 3);
  process.chdir(project);
  const localRequire = createRequire(import.meta.url);
  const auth = localRequire('next-auth/jwt');
  const { NextRequest } = localRequire('next/server');
  const stub = 'data:text/javascript,export const getToken = request => globalThis.mayaCallTestToken(request)';
  registerHooks({ resolve(specifier, context, nextResolve) {
    if (specifier === 'next-auth/jwt') return { url: stub, shortCircuit: true };
    if (specifier.startsWith('@/')) return nextResolve(pathToFileURL(join(project, specifier.slice(2) + '.ts')).href, context);
    return nextResolve(specifier, context);
  }});
  globalThis.fetch = () => { throw new Error('unexpected network'); };
  let authCalls = 0;
  let claim = null;
  globalThis.mayaCallTestToken = async options => {
    authCalls++;
    assert.equal(options.secureCookie, true);
    if (claim instanceof Error) throw claim;
    return claim;
  };
  const { GET, HEAD } = await import('../../../app/api/avatar/pilot/maya-call/[...path]/route.ts');
  const { PILOT_HOST } = await import('../../../lib/avatar-pilot.ts');
  const index = JSON.parse(readFileSync(join(output, 'index.json'), 'utf8'));
  assert.equal(sha(readFileSync(join(output, 'index.json'))), '1078adac36339b1a68a8931678599f8ff243b04fa50075b435524c8488314861');
  process.env.VERCEL_PROJECT_PRODUCTION_URL = PILOT_HOST;
  process.env.STUDIO_AVATAR_UAT_PILOT_ENABLED = 'true';
  delete process.env.NEXT_PUBLIC_STUDIO_AVATAR_CAST_ENABLED;
  const req = (parts, host = PILOT_HOST, cookie = '') => GET(new NextRequest(`https://${host}/api/avatar/pilot/maya-call/${parts.join('/')}`, {
    headers: { host, ...(cookie ? { cookie } : {}) },
  }), { params: Promise.resolve({ path: parts }) });
  const missing = async response => {
    assert.equal(response.status, 404);
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(await response.text(), '');
  };
  const sample = ['motion', 'rest.webp'];
  delete process.env.STUDIO_AVATAR_UAT_MAYA_CALL_ENABLED;
  await missing(await req(sample));
  process.env.STUDIO_AVATAR_UAT_MAYA_CALL_ENABLED = 'TRUE';
  await missing(await req(sample));
  assert.equal(authCalls, 0);
  process.env.STUDIO_AVATAR_UAT_MAYA_CALL_ENABLED = 'true';
  await missing(await req(sample, 'deckster.xyz'));
  assert.equal(authCalls, 0);
  for (const value of [null, { approved: false }, { approved: 'true' }, new Error('synthetic')]) {
    claim = value; await missing(await req(sample));
  }
  claim = { approved: true };
  for (const path of [['face', 'welcome-1.webp'], ['face', 'missing.webp'], ['motion', '../rest.webp'], ['motion'], ['other', 'rest.webp']]) await missing(await req(path));
  let checked = 0;
  for (const [path, row] of Object.entries(index.files)) {
    const response = await req(path.split('/'));
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), 'image/webp');
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    const body = Buffer.from(await response.arrayBuffer());
    assert.equal(body.length, row.bytes); assert.equal(sha(body), row.sha256); checked++;
  }
  assert.equal(checked, 76);
  const secret = randomBytes(32).toString('base64url');
  globalThis.mayaCallTestToken = options => auth.getToken({ ...options, secret });
  const good = await auth.encode({ token: { approved: true }, secret, maxAge: 60 });
  const bad = await auth.encode({ token: { approved: false }, secret, maxAge: 60 });
  await missing(await req(sample));
  await missing(await req(sample, PILOT_HOST, '__Secure-next-auth.session-token=' + bad));
  const allowed = await req(sample, PILOT_HOST, '__Secure-next-auth.session-token=' + good);
  assert.equal(allowed.status, 200);
  assert.equal(sha(Buffer.from(await allowed.arrayBuffer())), index.files['motion/rest.webp'].sha256);
  const probe = (parts, host, token) => HEAD(new NextRequest(`https://${host}/api/avatar/pilot/maya-call/${parts.join('/')}`, {
    method: 'HEAD', headers: { host, ...(token ? { cookie: '__Secure-next-auth.session-token=' + token } : {}) },
  }), { params: Promise.resolve({ path: parts }) });
  for (const [value, expected] of [['true', 'enabled'], ['false', 'disabled'], ['TRUE', 'disabled']]) {
    process.env.STUDIO_AVATAR_UAT_MAYA_CALL_ENABLED = value;
    const capability = await probe(sample, PILOT_HOST, good);
    assert.equal(capability.status, 204);
    assert.equal(capability.headers.get('x-studio-maya-call'), expected);
    assert.equal(capability.headers.get('cache-control'), 'private, no-store');
    assert.equal(await capability.text(), '');
  }
  for (const [parts, host, token] of [[sample, PILOT_HOST, ''], [sample, PILOT_HOST, bad],
    [sample, 'deckster.xyz', good], [['face', 'rest.webp'], PILOT_HOST, good]]) {
    const denied = await probe(parts, host, token);
    await missing(denied);
    assert.equal(denied.headers.get('x-studio-maya-call'), null);
  }
  process.env.STUDIO_AVATAR_UAT_MAYA_CALL_ENABLED = 'true';
  process.env.STUDIO_AVATAR_UAT_PILOT_ENABLED = 'false';
  assert.equal((await probe(sample, PILOT_HOST, good)).headers.get('x-studio-maya-call'), 'disabled');
  process.env.STUDIO_AVATAR_UAT_PILOT_ENABLED = 'true';
  process.env.STUDIO_AVATAR_UAT_MAYA_CALL_ENABLED = 'false';
  await missing(await req(sample, PILOT_HOST, '__Secure-next-auth.session-token=' + good));
  console.log(JSON.stringify({ status: 'PASS', assets: checked, capabilityHeader: true, cookieCodec: true, networkCalls: 0 }));
  process.exit(0);
}
const run = process.argv[2];
assert.ok(process.argv.length === 3 && isAbsolute(run) && resolve(run) === run && realpathSync(run) === run, 'absolute canonical run root required');
const require = createRequire(join(run, 'tools/package.json'));
const sharp = require('sharp');
function read(path) {
  const full = join(run, path);
  const st = lstatSync(full);
  assert.ok(st.isFile() && st.nlink === 1 && realpathSync(full) === full);
  const bytes = readFileSync(full);
  assert.ok(bytes.length > 0 && bytes.length <= 2097152);
  return bytes;
}
function proof(path, expected) {
  const bytes = read(path);
  assert.equal(sha(bytes), expected);
  return JSON.parse(bytes.toString('utf8'));
}
const desk = proof('out/C2/maya-desk-review/art-proof.json', 'f7db24173830ade988c9581fc674e71acb686cda53a76883d9abcc5ceba37cd0');
const listening = proof('out/C2/maya-listening-review/art/manifest.json', '07557af5da651db2b4c035c26b9653d7e3ed0fe772d410502b96e15727a19049');
const mouth = proof('out/C2/maya-pilot/patch-proof.json', 'f73223c3989bc7453b75efdec28123cf6e4ac220068ff58b8da882270447926b');
const calibration = proof('out/C2/maya-tone-review/calibration.json', 'a40ffdf82cc5ceb52b9a978e9627c1d98684b777344ac41ab4d0c697225b5390');
assert.equal(desk.restSha256, 'a9e4dce76d482b293d7287f167109f553699e4316ec0d5f2e36465baf40ada54');
assert.equal(mouth.trialSHA256, '6cf652ba81a165ae8d49b4cef8f1ab3bdb706ad4f740631784521cc218ba1984');
assert.equal(mouth.width, 220); assert.equal(mouth.height, 128);
assert.equal(listening.schema, 1); assert.equal(calibration.schema, 1);
for (const tier of ['motion', 'face']) {
  for (const [cue, frame, fraction] of [['greeting', 'look_up_mid', 0.64], ['interest', 'look_left_mid', 0.24], ['yes', 'nod_mid', 0.88]]) {
    const record = listening.headArtwork[tier][cue];
    assert.equal(record.frame, frame); assert.equal(record.fraction, fraction); assert.equal(record.phaseCount, 10);
    assert.equal(sha(read(`out/C1/packs/maya/${tier}/${frame}.webp`)), record.sourceSHA256);
  }
  for (const state of ['half', 'closed']) assert.ok(calibration.tiers[tier].eyePadding[state].protectedPixels > 0);
}
const files = [];
async function add(key, path, dimensions, expected) {
  const bytes = read(path);
  const digest = sha(bytes);
  if (expected) assert.equal(digest, expected);
  const image = await sharp(bytes, { failOn: 'error' }).metadata();
  assert.equal(image.format, 'webp');
  assert.ok(image.width > 0 && image.height > 0 && image.width <= 768 && image.height <= 768);
  if (dimensions) assert.deepEqual([image.width, image.height], dimensions);
  files.push({ key, bytes, digest, width: image.width, height: image.height });
}
await add('motion/rest.webp', 'out/C2/maya-desk-review/desk-rest.webp', [768, 768], desk.restSha256);
await add('face/rest.webp', 'out/C1/packs/maya/face/neutral.webp', [604, 594], 'c546b2831f54ea486416e014864f8949e5ba9e502f1b337e9a45836cde984bf1');
for (const tier of ['motion', 'face']) {
  const dimensions = tier === 'motion' ? [768, 768] : [604, 594];
  for (const cue of ['greeting', 'interest', 'yes']) for (let i = 1; i <= 10; i++) {
    await add(`${tier}/${cue}-${i}.webp`, `out/C2/maya-listening-review/art/${tier}/${cue}-${i}.webp`, dimensions);
  }
  for (const state of ['half', 'closed']) await add(`${tier}/eyes-front-${state}.webp`, `out/C2/maya-tone-review/layers/${tier}/eyes_front_${state}.webp`, [312, 114]);
  await add(`${tier}/mouth-front-fv.webp`, 'out/C2/maya-pilot/maya-front-fv-trial.webp', [220, 128], mouth.trialSHA256);
}
for (const cue of ['welcome', 'present']) for (let i = 1; i <= 4; i++) {
  await add(`motion/${cue}-${i}.webp`, `out/C2/maya-listening-review/art/motion/${cue}_${i}.webp`, [768, 768]);
}
files.sort((a, b) => Buffer.compare(Buffer.from(a.key), Buffer.from(b.key)));
assert.equal(files.length, 76);
const rows = {}; let offset = 0;
for (const file of files) { rows[file.key] = { offset, bytes: file.bytes.length, sha256: file.digest }; offset += file.bytes.length; }
const bundle = Buffer.concat(files.map(file => file.bytes), offset);
const inventory = files.map(file => `${file.key}\t${file.bytes.length}\t${file.digest}\n`).join('');
const revision = sha(inventory);
const index = Buffer.from(JSON.stringify({ schema: 1, revision, bytes: offset, files: rows }) + '\n');
for (const name of ['index.json', 'packs.bin']) {
  const path = join(output, name);
  try { const st = lstatSync(path); assert.ok(st.isFile() && st.nlink === 1 && realpathSync(path) === path); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
}
writeFileSync(join(output, 'packs.bin'), bundle);
writeFileSync(join(output, 'index.json'), index);
console.log(JSON.stringify({ files: files.length, bytes: offset, revision, indexSHA256: sha(index), packSHA256: sha(bundle), eyes: files.filter(x => x.key.includes('eyes-')).map(x => ({ key: x.key, width: x.width, height: x.height })) }));
