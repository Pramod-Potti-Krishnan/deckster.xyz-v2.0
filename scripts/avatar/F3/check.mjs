import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import { inspectInventory, castEntries, stageRelease, stageLockedReleases } from './stage.mjs'

const output = process.env.AV_OUTPUT_ROOT
assert.ok(output && isAbsolute(output), 'The required AV_OUTPUT_ROOT must be absolute.')
const base = join(output, 'F3')
mkdirSync(base, { recursive: true })
const scratch = mkdtempSync(join(base, 'check-'))
const fixture = join(scratch, 'source')
const staged = join(scratch, 'target')
const index = join(scratch, 'installed')
mkdirSync(join(fixture, 'checks'), { recursive: true })
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const assets = castEntries().flatMap(entry =>
  [entry.motion, entry.face, entry.portrait, 'portrait-512.webp', entry.mask].filter(Boolean)
    .map(path => [entry.id + '/' + path, Buffer.from('fixture ' + path)]),
).sort(([a], [b]) => Buffer.compare(Buffer.from(a), Buffer.from(b)))
const inventory = Buffer.from(assets.map(([path, bytes]) => path + '\t' + bytes.length + '\t' + sha(bytes) + '\n').join(''))
const revision = sha(inventory)
const catalog = Buffer.from(JSON.stringify({ schema: 1, revision, entries: castEntries() }))
const rows = [
  'R1_PLAN_COMPLETE', 'R2_TECHNICAL_PASS', 'R3_REGISTRATION_PASS', 'R4_POSE_CLASS_PASS',
  'R5_FACE_PIECE_PASS', 'P1_MANIFEST_AND_FRAMES', 'P2_BUDGET_UNDER_LIMIT', 'P3_HEAD_ANCHORS_MATCHED',
  'P4_PORTRAITS_AND_ALLOWLIST', 'V1_REPORT_IDENTITY_BOUND', 'V2_HUMAN_VERDICT',
]
const report = JSON.stringify({ checks: Object.fromEntries(rows.map(id => [id, { status: 'pass', metrics: { fixture: 1 } }])) })
const archivePath = join(fixture, 'cast-' + revision + '.tar')
const tarFile = (path, bytes, type = '0') => {
  const header = Buffer.alloc(512)
  header.write(path)
  header.write('0000644\0', 100)
  header.write('0000000\0', 108)
  header.write('0000000\0', 116)
  header.write(bytes.length.toString(8).padStart(11, '0') + '\0', 124)
  header.write('00000000000\0', 136)
  header.write('        ', 148)
  header.write(type, 156)
  header.write('ustar\0', 257)
  header.write('00', 263)
  header.write(header.reduce((sum, value) => sum + value, 0).toString(8).padStart(6, '0') + '\0 ', 148)
  return Buffer.concat([header, bytes, Buffer.alloc((512 - bytes.length % 512) % 512)])
}
const archive = (entries, extra = []) => Buffer.concat([
  ...entries.map(([path, value]) => tarFile(path, value)),
  ...extra,
  Buffer.alloc(1024),
])
try {
  for (const { id } of castEntries()) writeFileSync(join(fixture, 'checks', id + '.json'), report)
  writeFileSync(join(fixture, 'inventory.tsv'), inventory)
  writeFileSync(join(fixture, 'catalog.sha256'), sha(catalog) + '\n')
  const complete = [...assets, ['catalog.json', catalog]]
  const original = archive(complete)
  writeFileSync(archivePath, original)
  assert.equal(inspectInventory(inventory, revision).size, assets.length)
  assert.equal(stageRelease(fixture, staged, revision, index), complete.length)
  assert.equal(stageRelease(fixture, staged, revision, index), complete.length)
  assert.deepEqual(readFileSync(join(index, revision, 'inventory.tsv')), inventory)
  assert.deepEqual(readFileSync(join(staged, revision, 'catalog.json')), catalog)
  assert.throws(() => inspectInventory(inventory, '0'.repeat(64)))
  const negative = join(scratch, 'rejected')
  for (const damaged of [
    archive(complete.slice(1)),
    archive(complete, [tarFile('../outside.webp', Buffer.from('bad'))]),
    archive(complete, [tarFile('bob/other.webp', Buffer.from('bad'), '2')]),
    archive(complete, [tarFile(assets[0][0], assets[0][1])]),
    archive([[assets[0][0], Buffer.from('changed')], ...complete.slice(1)]),
  ]) {
    writeFileSync(archivePath, damaged)
    assert.throws(() => stageRelease(fixture, negative, revision))
    assert.equal(existsSync(join(negative, revision)), false)
  }
  writeFileSync(archivePath, original)
  writeFileSync(join(fixture, 'checks/bob.json'), JSON.stringify({ checks: {} }))
  assert.throws(() => stageRelease(fixture, negative, revision))
  assert.equal(existsSync(join(negative, revision)), false)

  const releaseDir = join(scratch, 'release')
  const publicDir = join(scratch, 'public-cast')
  const indexes = join(scratch, 'locked-indexes')
  const lockPath = join(releaseDir, 'lock.json')
  function lockedFixture(label) {
    const files = assets.map(([path, bytes]) => [path, Buffer.concat([bytes, Buffer.from(' ' + label)])])
    const list = Buffer.from(files.map(([path, bytes]) => `${path}\t${bytes.length}\t${sha(bytes)}\n`).join(''))
    const revision = sha(list)
    const bundle = join(releaseDir, revision)
    const catalog = Buffer.from(JSON.stringify({ schema: 1, revision, entries: castEntries() }))
    const digestFile = sha(catalog) + '\n'
    const part = archive([...files, ['catalog.json', catalog]])
    mkdirSync(join(bundle, 'checks'), { recursive: true })
    for (const { id } of castEntries()) writeFileSync(join(bundle, 'checks', id + '.json'), report)
    writeFileSync(join(bundle, 'inventory.tsv'), list)
    writeFileSync(join(bundle, 'catalog.sha256'), digestFile)
    const partPath = join(bundle, 'cast.000')
    writeFileSync(partPath, part)
    return {
      partPath, part,
      pin: {
        revision, catalogDigestFileSha256: sha(digestFile),
        checksSha256: Object.fromEntries(castEntries().map(({ id }) => [id, sha(report)])),
        partsSha256: [sha(part)],
      },
    }
  }
  const current = lockedFixture('current')
  const previous = lockedFixture('previous')
  const active = current.pin.revision
  const old = previous.pin.revision
  const lock = { schema: 1, current: current.pin, previous: { ...previous.pin, retainedForCurrent: active } }
  const writeLock = value => writeFileSync(lockPath, JSON.stringify(value))
  const publish = () => stageLockedReleases(releaseDir, publicDir, active, indexes)
  const marker = join(indexes, 'revisions.json')
  const readMarker = () => JSON.parse(readFileSync(marker))
  writeLock(lock)
  assert.throws(() => stageLockedReleases(releaseDir, publicDir, old, indexes), /match the lock/)
  writeLock({ ...lock, previous: { ...lock.previous, retainedForCurrent: old } })
  assert.throws(publish, /not eligible/)
  writeLock({ ...lock, previous: { ...lock.current, retainedForCurrent: active } })
  assert.throws(publish, /not eligible/)
  writeLock({ ...lock, unexpected: true })
  assert.throws(publish, /release lock/)
  writeFileSync(lockPath, JSON.stringify(lock).replace('{"schema":1,', '{"schema":1,"schema":1,'))
  assert.throws(publish, /noncanonical cast release lock/)
  writeLock(lock)

  const oldCheck = join(releaseDir, old, 'checks', 'bob.json')
  writeFileSync(oldCheck, report + '\n')
  assert.throws(publish, /report does not match the lock/)
  writeFileSync(oldCheck, report)
  const oldDigest = join(releaseDir, old, 'catalog.sha256')
  const originalDigest = readFileSync(oldDigest)
  writeFileSync(oldDigest, Buffer.concat([originalDigest, Buffer.from('\n')]))
  assert.throws(publish, /checksum file does not match the lock/)
  writeFileSync(oldDigest, originalDigest)
  writeFileSync(previous.partPath, current.part)
  assert.throws(publish, /part does not match the lock/)
  writeFileSync(previous.partPath, previous.part)
  assert.deepEqual(readdirSync(publicDir), [])
  assert.deepEqual(readdirSync(indexes), [])

  const oldPartTwo = join(releaseDir, old, 'cast.001')
  writeFileSync(oldPartTwo, Buffer.alloc(512))
  assert.throws(publish, /parts do not match the lock/)
  writeLock({ ...lock, previous: { ...lock.previous, partsSha256: [sha(previous.part), sha(Buffer.alloc(512))] } })
  assert.throws(publish, /short non-final archive part/)
  rmSync(oldPartTwo)

  writeLock({ ...lock, previous: null })
  assert.deepEqual(publish(), [{ revision: active, count: complete.length }])
  assert.deepEqual(readMarker(), { schema: 1, current: active, previous: null })
  assert.deepEqual(readdirSync(publicDir), [active])
  writeLock(lock)
  const expected = [active, old].map(revision => ({ revision, count: complete.length }))
  assert.deepEqual(publish(), expected)
  assert.deepEqual(publish(), expected)
  assert.deepEqual(readMarker(), { schema: 1, current: active, previous: old })
  assert.deepEqual(readdirSync(publicDir).sort(), [active, old].sort())
  assert.deepEqual(readdirSync(indexes).sort(), [active, old, 'revisions.json'].sort())
  for (const revision of [active, old]) {
    assert.deepEqual(readdirSync(join(indexes, revision)).sort(), ['catalog.sha256', 'inventory.tsv'])
  }
  writeFileSync(previous.partPath, current.part)
  assert.throws(publish, /part does not match the lock/)
  assert.deepEqual(readMarker(), { schema: 1, current: active, previous: old })
  assert.deepEqual(readdirSync(publicDir).sort(), [active, old].sort())
  console.log('F3: offline staging, reviewed revision pair, immutable repeat staging and rejected inputs passed.')
} finally {
  rmSync(scratch, { recursive: true })
}
