// Project the pinned stock review into an immutable, same-origin call pack.
// The selected stock WebP bytes are copied verbatim. All source reads are pinned.
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { lstatSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs'
import { createRequire, registerHooks } from 'node:module'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const ids = ['arjun', 'gabe', 'kofi', 'hana', 'noor', 'lucia', 'dottie']
const tiers = ['motion', 'face']
const range = (count, get) => Array.from({ length: count }, (_, i) => get(i + 1))
const pad = n => String(n).padStart(2, '0')
const maxAsset = 2 ** 21
const maxTier = 2 ** 23
const project = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
const output = join(project, 'pilot-assets/human-call')
const compare = (first, second) => Buffer.compare(Buffer.from(first), Buffer.from(second))
const sorted = entries => [...entries].sort(([first], [second]) => compare(first, second))
const encoded = value => Buffer.from(JSON.stringify(value) + '\n')
const parse = bytes => JSON.parse(bytes.toString('utf8'))
const mode = process.argv[2]

function checkedFile(file) {
  const stat = lstatSync(file)
  assert(stat.isFile() && stat.nlink === 1 && realpathSync(file) === file, 'Expected a regular release input')
  return readFileSync(file)
}

function pinned(file, digest) {
  const bytes = checkedFile(file)
  assert.equal(sha(bytes), digest, 'Stock proof changed: ' + file.split('/').at(-1))
  return bytes
}

function parseInventory(bytes) {
  const records = new Map()
  for (const row of bytes.toString('utf8').trimEnd().split('\n')) {
    const [path, size, digest, ...extra] = row.split('\t')
    assert(/^([a-z0-9_-]+\/)*[a-z0-9_-]+\.(json|webp)$/.test(path) && !records.has(path) && !extra.length)
    assert(Number.isSafeInteger(Number(size)) && Number(size) > 0 && Number(size) <= maxAsset)
    assert(/^[a-f0-9]{64}$/.test(digest))
    records.set(path, { bytes: Number(size), sha256: digest })
  }
  return records
}

if (mode === '--check-routes') {
  assert.equal(process.argv.length, 3)
  process.chdir(project)
  const localRequire = createRequire(import.meta.url)
  const { NextRequest } = localRequire('next/server')
  const auth = localRequire('next-auth/jwt')
  registerHooks({ resolve(id, context, next) {
    if (id === 'next-auth/jwt') {
      return { url: 'data:text/javascript,export const getToken = options => globalThis.humanCallTestToken(options)', shortCircuit: true }
    }
    if (id.startsWith('@/')) return next(pathToFileURL(join(project, id.slice(2) + '.ts')).href, context)
    if (id.startsWith('.') && !/\.\w+$/.test(id)) return next(id + '.ts', context)
    return next(id, context)
  } })
  globalThis.fetch = () => { throw new Error('unexpected network') }
  const { GET, HEAD } = await import('../../../app/api/avatar/pilot/human-call/[...path]/route.ts')
  const { PILOT_HOST } = await import('../../../lib/avatar-pilot.ts')
  const index = parse(checkedFile(join(output, 'index.json')))
  const secret = randomBytes(32).toString('base64url')
  globalThis.humanCallTestToken = options => auth.getToken({ ...options, secret })
  const approved = await auth.encode({ token: { approved: true }, secret, maxAge: 60 })
  const unapproved = await auth.encode({ token: { approved: false }, secret, maxAge: 60 })
  const rest = ['arjun', 'motion', 'behavior', 'rest.webp']
  process.env.VERCEL_PROJECT_PRODUCTION_URL = PILOT_HOST
  process.env.STUDIO_AVATAR_UAT_PILOT_ENABLED = 'true'
  delete process.env.NEXT_PUBLIC_STUDIO_AVATAR_CAST_ENABLED
  const run = (path, { head = false, token = approved, host = PILOT_HOST } = {}) =>
    (head ? HEAD : GET)(new NextRequest('https://' + host + '/api/avatar/pilot/human-call/' + path.join('/'), {
      method: head ? 'HEAD' : 'GET', headers: { host, ...(token ? { cookie: '__Secure-next-auth.session-token=' + token } : {}) },
    }), { params: Promise.resolve({ path }) })
  const missing = async response => {
    assert.equal(response.status, 404)
    assert.equal(response.headers.get('cache-control'), 'private, no-store')
    assert.equal(response.headers.get('x-studio-human-call'), null)
    assert.equal(await response.text(), '')
  }
  for (const flag of ['TRUE', 'false']) {
    process.env.STUDIO_AVATAR_UAT_HUMAN_CALL_ENABLED = flag
    await missing(await run(['catalog.json']))
    const probe = await run(rest, { head: true })
    assert.equal(probe.status, 204)
    assert.equal(probe.headers.get('x-studio-human-call'), 'disabled')
  }
  process.env.STUDIO_AVATAR_UAT_HUMAN_CALL_ENABLED = 'true'
  for (const options of [{ token: '' }, { token: unapproved }, { host: 'deckster.xyz' }]) {
    await missing(await run(['catalog.json'], options))
    await missing(await run(rest, { ...options, head: true }))
    await missing(await run(rest, options))
  }
  process.env.VERCEL_PROJECT_PRODUCTION_URL = 'deckster.xyz'
  await missing(await run(rest))
  process.env.VERCEL_PROJECT_PRODUCTION_URL = PILOT_HOST
  process.env.NEXT_PUBLIC_STUDIO_AVATAR_CAST_ENABLED = 'true'
  await missing(await run(rest))
  delete process.env.NEXT_PUBLIC_STUDIO_AVATAR_CAST_ENABLED
  for (const path of [['maya', ...rest.slice(1)], ['arjun', 'motion', '..', 'rest.webp'], ['arjun', 'face', 'motion.webp'], ['catalog.json', 'extra']]) {
    await missing(await run(path))
    await missing(await run(path, { head: true }))
  }
  const catalog = await run(['catalog.json'])
  assert.equal(catalog.status, 200)
  assert.deepEqual(await catalog.json(), { schema: 1, ids })
  const { parseBirdMotionManifest } = await import('../../../lib/studio/voice/bird-motion.ts')
  for (const id of ids) {
    const response = await run([id, ...rest.slice(1)], { head: true })
    assert.equal(response.status, 204)
    assert.equal(response.headers.get('x-studio-human-call'), 'enabled')
    for (const tier of tiers) {
      const manifestPath = id + '/' + tier + '/manifest.json'
      const manifest = parseBirdMotionManifest(await (await run(manifestPath.split('/'))).json())
      assert.equal(manifest.bird, id)
      assert.deepEqual(manifest.face.angles, ['front'])
      assert.equal(Object.keys(manifest.frames).length, 1)
      for (const kind of ['mouth', 'eyes', 'brows']) {
        for (const layer of Object.values(manifest.face.pieces[kind].front)) {
          assert(index.files[id + '/' + tier + '/' + layer])
        }
      }
      const behavior = await (await run([id, tier, 'behavior', 'manifest.json'])).json()
      assert.equal(behavior.id, id)
      assert.equal(behavior.tier, tier)
      if (tier === 'motion') assert(behavior.deskContactY > 0 && behavior.deskContactY < manifest.size.height)
      else assert.equal(behavior.deskContactY, undefined)
    }
  }
  const domain = new Set(ids)
  for (const [path, row] of Object.entries(index.files)) {
    assert(domain.has(path.split('/')[0]))
    const response = await run(path.split('/'))
    assert.equal(response.status, 200, path)
    assert.equal(response.headers.get('content-type'), path.endsWith('.webp') ? 'image/webp' : 'application/json')
    const body = Buffer.from(await response.arrayBuffer())
    assert.equal(body.length, row.bytes)
    assert.equal(sha(body), row.sha256)
  }
  console.log(JSON.stringify({ status: 'PASS', ids, tiers: ids.length * tiers.length, assets: Object.keys(index.files).length, networkCalls: 0 }))
  process.exit(0)
}

const run = process.argv[3]
assert(['--build', '--check'].includes(mode) && process.argv.length === 4 &&
  isAbsolute(run) && resolve(run) === run && realpathSync(run) === run, 'Use --build or --check with the canonical Avatar run root')
const stock = join(run, 'stage/retained-preseal-20261221')
const overlay = join(run, 'stage/gpt-human-release')
const reviewed = join(run, 'out/C2/gpt-hand-cast')
const stockInventory = parseInventory(pinned(join(stock, 'candidate-inventory.tsv'), '65dbeebf5bf3c5e95b0f03378b399b0748c7263f3214bce8c67365821d2313c4'))
const overlayInventory = parseInventory(pinned(join(overlay, 'inventory.tsv'), 'cace2c2e69f53b6ba62d27225f96d8e23af3a703324c810dba5311ffc8ad5ddc'))
const approval = parse(pinned(join(reviewed, 'owner-approval.json'), '550cdffb61c0e7c47238330ce79ada74b0f9343f675363e3da191ab2b1e979c8'))
const toolRequire = createRequire(join(run, 'tools/package.json'))
const sharp = toolRequire('sharp')
assert.equal(approval.reviewer, 'PK')
assert.equal(approval.verdict, 'approved')
assert.deepEqual(Object.keys(approval.people), ids)

function read(root, inventory, relative) {
  const row = inventory.get(relative)
  assert(row, 'Missing pinned asset: ' + relative)
  const bytes = pinned(join(root, 'packs', relative), row.sha256)
  assert.equal(bytes.length, row.bytes)
  return bytes
}

const phases = (prefix, count) => range(count, i => prefix + '-' + pad(i) + '.webp')
const files = {}
const bundles = {}
const logical = []
const transfers = {}
const outputs = new Map()
function neutralCatalog(base, neutral, frontPieces, assetBytes) {
  const clips = Object.fromEntries(Object.entries(base.clips).map(([key, clip]) => [key, {
    frames: clip.frames.map(() => neutral), fps: clip.fps,
    ...(clip.loop ? { loop: clip.loop } : {}), ...(clip.hold !== undefined ? { hold: clip.hold } : {}),
  }]))
  return {
    ...base,
    totalBytes: assetBytes,
    uniqueFrames: 1,
    frames: { [neutral]: { ...base.frames[neutral], src: 'behavior/rest.webp' } },
    clips,
    face: {
      angles: ['front'],
      pieces: Object.fromEntries(Object.entries(frontPieces).map(([part, paths]) => [part, { front: paths }])),
      patch: { front: base.face.patch.front },
      heads: { [neutral]: base.face.heads[neutral] },
      recipes: base.face.recipes,
    },
  }
}

for (const id of ids) {
  const items = new Map()
  const add = (path, bytes) => {
    assert(!items.has(path) && bytes.length > 0 && bytes.length <= maxAsset)
    items.set(path, bytes)
  }
  add(id + '/portrait-256.webp', read(stock, stockInventory, id + '/portrait-256.webp'))
  for (const tier of tiers) {
    const path = id + '/' + tier + '/'
    const body = path + 'behavior/'
    const base = parse(read(stock, stockInventory, path + 'manifest.json'))
    const original = parse(read(overlay, overlayInventory, body + 'manifest.json'))
    const neutral = base.neutral
    assert.equal(base.bird, id)
    assert.equal(base.variant, tier === 'motion' ? undefined : 'face')
    assert.equal(base.face.heads[neutral].angle, 'front')
    assert.deepEqual([original.schema, original.id, original.tier, original.anchor, original.rest],
      [1, id, tier, neutral, 'rest.webp'])
    assert.equal(original.reviewArtSHA256, approval.people[id][tier].reviewArtSHA256)
    const expectedHeads = {
      greeting: phases('head-greeting', 10), ...(id === 'noor' ? {} : { yes: phases('head-yes', 10) }),
    }
    const expectedHands = tier === 'face' ? {} : { present: phases('hand-present', id === 'arjun' ? 3 : 5) }
    assert.deepEqual(original.head, expectedHeads)
    assert.deepEqual(original.hands, expectedHands)
    const bodyFiles = [original.rest, ...Object.values(expectedHands).flat(), ...Object.values(expectedHeads).flat()]
    const approvedMap = []
    for (const name of bodyFiles) {
      const bytes = read(overlay, overlayInventory, body + name)
      const image = await sharp(bytes, { failOn: 'error' }).metadata()
      assert.deepEqual([image.format, image.width, image.height], ['webp', base.size.width, base.size.height])
      add(body + name, bytes)
      const originalKey = name === 'rest.webp' ? 'neutral' :
        name.replace(/^head-/, '').replace(/\.webp$/, '').replace(/^(greeting|yes)-0/, '$1-')
      approvedMap.push([originalKey, sha(bytes)])
    }
    // Verify body directly against the PK-approved review digest, independently of the overlay TSV.
    assert.equal(sha(Buffer.from(JSON.stringify(sorted(approvedMap)))), original.reviewArtSHA256)
    const patches = Object.fromEntries(Object.entries(base.face.pieces).map(([kind, angles]) => [kind, angles.front]))
    const overrides = Object.entries(original.mouthOverrides)
    assert.equal(overrides.length, id === 'arjun' ? 18 : 0)
    for (const [source, name] of overrides) {
      assert(Object.values(patches.mouth).includes(source) && /^mouth-[a-z_]+\.webp$/.test(name))
      add(body + name, read(overlay, overlayInventory, body + name))
    }
    for (const layer of Object.values(patches).flatMap(Object.values)) {
      assert(/^layers\/[a-z_]+\.webp$/.test(layer))
      const reviewedOverride = original.mouthOverrides[layer]
      const bytes = reviewedOverride ? items.get(body + reviewedOverride) : read(stock, stockInventory, path + layer)
      add(path + layer, bytes)
    }
    const deskContactY = (421 - 12) / Math.min(586 / base.size.width, 426 / base.size.height)
    add(body + 'manifest.json', encoded({ ...original, ...(tier === 'motion' ? { deskContactY } : {}) }))
    const artBytes = [...items].filter(([name]) => name.startsWith(path)).reduce((sum, [, bytes]) => sum + bytes.length, 0)
    add(path + 'manifest.json', encoded(neutralCatalog(base, neutral, patches, artBytes)))
    const transferBytes = artBytes + items.get(path + 'manifest.json').length
    assert(transferBytes <= maxTier, 'Call tier exceeds 8 MiB: ' + path)
    transfers[id + '/' + tier] = transferBytes
  }
  let offset = 0
  const blocks = []
  const known = new Map()
  for (const [path, bytes] of sorted(items)) {
    const digest = sha(bytes)
    // Identical patches at both approved override names and native layer URLs occupy one range.
    let row = known.get(digest)
    if (!row) {
      row = { offset, bytes: bytes.length, sha256: digest }
      known.set(digest, row)
      blocks.push(bytes)
      offset += bytes.length
    }
    files[path] = row
    logical.push([path, row])
  }
  bundles[id] = offset
  outputs.set(id + '.bin', Buffer.concat(blocks, offset))
}
const revision = sha(Buffer.from(sorted(logical).map(([path,{ bytes, sha256 }]) => path + '\t' + bytes + '\t' + sha256 + '\n').join('')))
const index = encoded({ schema: 1, revision, bundles, files: Object.fromEntries(sorted(Object.entries(files))) })
outputs.set('index.json', index)
assert(new Set(readdirSync(output)).size <= outputs.size)
for (const [name, content] of outputs) {
  const target = join(output, name)
  if (mode === '--check') {
    assert(checkedFile(target).equals(content), 'Shipped pack differs: ' + name)
  } else {
    try { checkedFile(target) } catch (error) { if (error.code !== 'ENOENT') throw error }
    writeFileSync(target, content)
  }
}
assert.deepEqual(readdirSync(output).sort(compare), [...outputs.keys()].sort(compare))
console.log(JSON.stringify({
  status: 'PASS', revision, indexSHA256: sha(index), ids, tiers: Object.keys(transfers).length,
  files: Object.keys(files).length, bundles, transfers, maxTierBytes: Math.max(...Object.values(transfers)),
}))
