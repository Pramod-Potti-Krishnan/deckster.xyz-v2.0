// A02/A03. A stock-only release. No shell, downloads, ambient credentials or extract-all.
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync, mkdirSync, existsSync, lstatSync, renameSync, mkdtempSync, rmSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { strict as assert } from 'node:assert'
const here = dirname(fileURLToPath(import.meta.url))
const hash = b => createHash('sha256').update(b).digest('hex')
const SHA256 = /^[0-9a-f]{64}$/
const PART_BYTES = 24 * 1024 ** 2
const ARCHIVE_BYTES = 800 * 1024 ** 2
const ids = 'bob sage ember rook penny vera juno felix tao ollie clover ziggy maya arjun gabe kofi hana noor lucia dottie'.split(' ')
const checkIds = [
  'R1_PLAN_COMPLETE', 'R2_TECHNICAL_PASS', 'R3_REGISTRATION_PASS', 'R4_POSE_CLASS_PASS',
  'R5_FACE_PIECE_PASS', 'P1_MANIFEST_AND_FRAMES', 'P2_BUDGET_UNDER_LIMIT', 'P3_HEAD_ANCHORS_MATCHED',
  'P4_PORTRAITS_AND_ALLOWLIST', 'V1_REPORT_IDENTITY_BOUND', 'V2_HUMAN_VERDICT',
]

export function castEntries() {
  return ids.map((id, index) => ({
    id,
    displayName: id[0].toUpperCase() + id.slice(1),
    group: index < 7 ? 'birds' : index < 12 ? 'animals' : 'people',
    style: 'clay',
    rig: index < 12 ? 'frames' : 'layers',
    motion: 'motion/manifest.json',
    face: index < 12 ? 'motion/face/manifest.json' : 'face/manifest.json',
    portrait: 'portrait-256.webp',
    mask: index < 12 ? 'mouth-map.json' : null,
    clips: index >= 7 && index < 12 ? 62 : 61,
  }))
}

export function inspectInventory(data, revision) {
  assert(isDigest(revision) && hash(data) === revision, 'incorrect cast revision')
  const lines = data.toString('utf8').split('\n')
  assert.equal(lines.pop(), '')
  const files = new Map()
  let previous = '', total = 0
  for (const line of lines) {
    const [path, size, digest, ...extra] = line.split('\t')
    assert(!extra.length && /^[1-9]\d*$/.test(size) && Number(size) <= 2097152 && /^[a-f0-9]{64}$/.test(digest))
    assert(ids.includes(path.split('/')[0]) && path.length <= 200 && path > previous)
    assert(/^(?:[a-z0-9_-]+\/){1,6}[a-z0-9_-]+\.(?:webp|json|png)$/.test(path))
    assert(!/\/(?:pack-report|pack-inputs)\./.test(path))
    files.set(path,{size:Number(size),digest})
    previous = path
    total += Number(size)
  }
  assert(total < 1024**3 && files.size <= 20000)
  for (const entry of castEntries()) {
    for (const path of [entry.motion, entry.face, entry.portrait, 'portrait-512.webp', entry.mask].filter(Boolean)) {
      assert(files.has(entry.id + '/' + path), 'missing required cast file')
    }
  }
  return files
}
function validCheckReport(raw) {
  const checks = raw && Object.keys(raw).length === 1 ? raw.checks : null
  return checks && Object.keys(checks).length === checkIds.length && checkIds.every(id => {
    const check = checks[id]
    return check && Object.keys(check).length === 2 && check.status === 'pass' &&
      check.metrics && !Array.isArray(check.metrics) && typeof check.metrics === 'object' &&
      Object.values(check.metrics).every(Number.isFinite)
  })
}

function checkedRead(path, limit) {
  const stat = lstatSync(path)
  assert(stat.isFile() && stat.nlink === 1 && stat.size > 0 && stat.size <= limit)
  return readFileSync(path)
}

function isDigest(value) {
  return typeof value === 'string' && SHA256.test(value)
}

function hasKeys(value, keys) {
  return value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key))
}

function readLock(dir, activeRevision) {
  assert(lstatSync(dir).isDirectory(), 'invalid cast release directory')
  const encoded = checkedRead(join(dir, 'lock.json'), 32 * 1024).toString('utf8').trim()
  const lock = JSON.parse(encoded)
  assert(encoded === JSON.stringify(lock), 'noncanonical cast release lock')
  assert(hasKeys(lock, ['schema', 'current', 'previous']) && lock.schema === 1, 'invalid cast release lock')
  const keys = ['revision', 'catalogDigestFileSha256', 'checksSha256', 'partsSha256']
  for (const [role, pin] of Object.entries({ current: lock.current, previous: lock.previous })) {
    if (role === 'previous' && pin === null) continue
    assert(hasKeys(pin, role === 'previous' ? [...keys, 'retainedForCurrent'] : keys), 'invalid cast revision pin')
    assert(isDigest(pin.revision) && isDigest(pin.catalogDigestFileSha256), 'invalid cast revision digest')
    assert(hasKeys(pin.checksSha256, ids) && ids.every(id => isDigest(pin.checksSha256[id])), 'invalid cast check digests')
    assert(Array.isArray(pin.partsSha256) && pin.partsSha256.length > 0 && pin.partsSha256.length <= Math.ceil(ARCHIVE_BYTES / PART_BYTES) &&
      pin.partsSha256.every(isDigest), 'invalid cast archive part digests')
  }
  assert(lock.current.revision === activeRevision, 'active cast revision must match the lock')
  if (lock.previous) {
    assert(lock.previous.revision !== activeRevision && lock.previous.retainedForCurrent === activeRevision,
      'previous cast revision is not eligible for the active revision')
  }
  return lock
}

function partName(index) {
  return 'cast.' + String(index).padStart(3, '0')
}

function unpackRelease(dir, temp, revision, pin) {
  assert(lstatSync(dir).isDirectory() && lstatSync(join(dir, 'checks')).isDirectory(), 'invalid cast release directory')
  const inventory = checkedRead(join(dir,'inventory.tsv'), 4*1024**2)
  const expected = inspectInventory(inventory, revision)
  const catalogDigest = checkedRead(join(dir,'catalog.sha256'),128)
  assert(SHA256.test(catalogDigest.toString('utf8').trim()))
  if (pin) {
    assert.equal(hash(catalogDigest), pin.catalogDigestFileSha256, 'catalog checksum file does not match the lock')
    assert.deepEqual(readdirSync(join(dir, 'checks')).sort(), ids.map(id => id + '.json').sort(), 'unexpected cast check files')
  }
  for (const id of ids) {
    const report = checkedRead(join(dir, 'checks', id + '.json'), 128 * 1024)
    if (pin) assert.equal(hash(report), pin.checksSha256[id], 'check report does not match the lock')
    assert(validCheckReport(JSON.parse(report)), 'invalid release check report')
  }
  const archive = join(dir,'cast-'+revision+'.tar')
  const names = readdirSync(dir).sort()
  const parts = names.filter(name => /^cast\.\d{3}$/.test(name))
  assert(parts.length <= 64 && parts.every((name, index) => name === partName(index)))
  if (pin) {
    assert.equal(parts.length, pin.partsSha256.length, 'archive parts do not match the lock')
    assert.deepEqual(names, [...parts, 'catalog.sha256', 'checks', 'inventory.tsv'].sort(), 'unexpected cast release files')
  } else assert(!(parts.length && existsSync(archive)))
  const source = parts.length ? parts.map(name => join(dir, name)) : [archive]
  // Read one chunk at a time, including header and payload split across two chunks.
  let buf = Buffer.alloc(0), index = 0, archiveBytes = 0
  function readPart() {
    const partIndex = index++
    const block = checkedRead(source[partIndex], parts.length ? PART_BYTES : ARCHIVE_BYTES)
    archiveBytes += block.length
    assert(archiveBytes <= ARCHIVE_BYTES, 'cast archive exceeds shared limit')
    if (pin) {
      if (partIndex < parts.length - 1) assert.equal(block.length, PART_BYTES, 'short non-final archive part')
      assert.equal(hash(block), pin.partsSha256[partIndex], 'archive part does not match the lock')
    }
    return block
  }
  function consume(n) {
    while (buf.length < n && index < source.length) {
      const block = readPart()
      buf = buf.length ? Buffer.concat([buf,block]) : block
    }
    assert(buf.length >= n, 'truncated release')
    const slice = buf.subarray(0,n)
    buf = buf.subarray(n)
    return slice
  }
  const seen = new Set()
  for (;;) {
    const header = consume(512)
    if (header.every(x=>x===0)) {
      assert(consume(512).every(x=>x===0) && buf.every(x=>x===0))
      while (index < source.length) assert(readPart().every(x => x === 0), 'invalid archive trailer')
      break
    }
    assert([0,48].includes(header[156]) && header.subarray(157,257).every(x=>x===0))
    const field = (start,len) => header.toString('utf8',start,start+len).split('\0')[0]
    const prefix = field(345,155)
    const path = (prefix ? prefix+'/' : '')+field(0,100)
    const sum = header.reduce((n,b,i)=>n+(i>=148 && i<156?32:b),0)
    assert.equal(parseInt(field(148,8),8),sum)
    const size = parseInt(field(124,12),8)
    assert(size>0 && size<=2097152 && !seen.has(path))
    const content = consume(Math.ceil(size/512)*512).subarray(0,size)
    if (path === 'catalog.json') {
      const cat = JSON.parse(content.toString('utf8'))
      assert.deepEqual(cat, { schema: 1, revision, entries: castEntries() })
      assert.equal(hash(content),catalogDigest.toString('utf8').trim())
    } else {
      const meta = expected.get(path)
      assert(meta && meta.size===size && meta.digest===hash(content), 'unlisted or damaged cast object')
    }
    seen.add(path)
    mkdirSync(dirname(join(temp,path)),{recursive:true})
    writeFileSync(join(temp,path),content,{flag:'wx'})
  }
  assert(seen.has('catalog.json'))
  assert.equal(seen.size,expected.size+1)
  return { inventory, catalogDigest, count: seen.size }
}

function checkExistingTree(source, dest, limit) {
  assert(lstatSync(dest).isDirectory())
  const diskEntries = readdirSync(dest, { recursive: true, withFileTypes: true })
  assert(diskEntries.every(entry => entry.isDirectory() || entry.isFile()), 'unsafe staged cast file')
  const paths = readdirSync(source, { recursive: true }).sort()
  assert.deepEqual(readdirSync(dest, { recursive: true }).sort(), paths, 'staged cast tree changed')
  for (const path of paths) {
    const expected = join(source, path)
    if (lstatSync(expected).isFile()) assert(checkedRead(join(dest, path), limit).equals(readFileSync(expected)), 'staged cast file changed')
  }
}

function checkLockedOutput(target, allowedNames, marker = false) {
  assert(lstatSync(target).isDirectory(), 'invalid cast output directory')
  for (const entry of readdirSync(target, { withFileTypes: true })) {
    assert((entry.isDirectory() && allowedNames.includes(entry.name)) ||
      (marker && entry.isFile() && entry.name === 'revisions.json'), 'unexpected cast output; use a clean build tree')
  }
}

function stageBatch(releases, target, indexTarget, marker) {
  mkdirSync(target, { recursive: true })
  if (indexTarget) mkdirSync(indexTarget, { recursive: true })
  if (marker) {
    const names = releases.map(release => release.revision)
    checkLockedOutput(target, names)
    checkLockedOutput(indexTarget, names, true)
  }
  const temp = mkdtempSync(join(dirname(indexTarget ?? target), '.f3-verify-'))
  const prepared = [], published = []
  try {
    const counts = releases.map(({ dir, revision, pin }) => {
      const assets = join(temp, 'public', revision)
      const { inventory, catalogDigest, count } = unpackRelease(dir, assets, revision, pin)
      prepared.push({ source: assets, dest: join(target, revision), limit: 2097152 })
      if (indexTarget) {
        const index = join(temp, 'indexes', revision)
        mkdirSync(index, { recursive: true })
        writeFileSync(join(index, 'inventory.tsv'), inventory, { flag: 'wx' })
        writeFileSync(join(index, 'catalog.sha256'), catalogDigest, { flag: 'wx' })
        prepared.push({ source: index, dest: join(indexTarget, revision), limit: 4 * 1024 ** 2 })
      }
      return { revision, count }
    })
    const pending = prepared.filter(({ source, dest, limit }) => {
      if (!existsSync(dest)) return true
      checkExistingTree(source, dest, limit)
      return false
    })
    const markerFile = join(temp, 'revisions.json')
    if (marker) writeFileSync(markerFile, JSON.stringify(marker) + '\n', { flag: 'wx' })
    for (const { source, dest } of pending) {
      renameSync(source, dest)
      published.push(dest)
    }
    if (marker) renameSync(markerFile, join(indexTarget, 'revisions.json'))
    return counts
  } catch (error) {
    for (const dest of published.reverse()) rmSync(dest, { recursive: true })
    throw error
  } finally {
    rmSync(temp, { recursive: true })
  }
}

export function stageRelease(dir, target, revision, indexTarget) {
  assert(isDigest(revision), 'incorrect cast revision')
  return stageBatch([{ dir, revision }], target, indexTarget)[0].count
}

export function stageLockedReleases(dir, target, activeRevision, indexTarget) {
  const lock = readLock(dir, activeRevision)
  const releases = [lock.current, lock.previous].filter(Boolean).map(pin => ({
    dir: join(dir, pin.revision), revision: pin.revision, pin,
  }))
  const marker = { schema: 1, current: lock.current.revision, previous: lock.previous?.revision ?? null }
  return stageBatch(releases, target, indexTarget, marker)
}

if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const { env } = process
  if (env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' && env.NEXT_PUBLIC_STUDIO_VOICE_CALL === 'true' && env.NEXT_PUBLIC_STUDIO_AVATAR_CAST_ENABLED === 'true') {
    const revision = env.NEXT_PUBLIC_STUDIO_AVATAR_CAST_REVISION
    const target = resolve(here, '../../../public/companions/cast')
    const indexTarget = join(here, 'installed')
    if (env.AV_OUTPUT_ROOT) {
      const count = stageRelease(join(env.AV_OUTPUT_ROOT, 'C5/release'), target, revision, indexTarget)
      console.log('Staged verified cast', revision, count)
    } else {
      for (const release of stageLockedReleases(join(here, 'release'), target, revision, indexTarget)) {
        console.log('Staged verified cast', release.revision, release.count)
      }
    }
  }
}
