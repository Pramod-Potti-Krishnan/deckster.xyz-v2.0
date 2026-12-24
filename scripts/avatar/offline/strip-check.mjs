// Run from Studio root. Historical objects must be available locally.
// Evaluate both the forward registry and the exact reverse peer order used
// in COMP-2 and Step B. The shipping tests remain the authoritative checks.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { LATER_STRIPS, LATER_CHANGE_FILES, stripLaterChanges } from '../../studio-later-changes.mjs'
import { stripAvatarComp2 } from '../../studio-avatar-comp2-strip.mjs'
import { stripAvatarStepbUxv2 } from '../../studio-avatar-stepb-uxv2-strip.mjs'
import { stripAvatarSpawnLive } from '../../studio-avatar-spawn-live-strip.mjs'
import { stripMyCompanionsSession, stripMyCompanionsSessionForBase } from '../../studio-my-companions-session-strip.mjs'
import { AVATAR_CANDIDATE_ROWS, AVATAR_CANDIDATE_SCOPE_FILES, stripAvatarCandidate } from './strip-candidate.mjs'

const route = 'app/api/avatar/companions/route.ts'
const access = 'lib/server/avatar-pack-access.ts'
const mine = 'lib/studio-my-companions.ts'
const registry = 'scripts/studio-later-changes.mjs'
const proofFiles = ['scripts/test-studio-avatar-fn1.mjs', 'scripts/test-studio-avatar-fn5.mjs']
const read = file => readFileSync(file, 'utf8')
const pin = (revision, file) => execFileSync('git', ['-c','protocol.allow=never','show',revision + ':' + file], { encoding:'utf8' })

const registryTrial = read(registry)
assert.equal(LATER_STRIPS.filter(fn => fn === stripAvatarCandidate).length, 1)
for (const name of AVATAR_CANDIDATE_SCOPE_FILES) assert.ok(LATER_CHANGE_FILES.has(name), name)
for (const line of AVATAR_CANDIDATE_ROWS) assert.ok(registryTrial.includes(line), line)
assert.equal(stripAvatarCandidate(registry, registryTrial), pin('9b1380b5', registry))

for (const rel of [route, access, mine, proofFiles[1], 'scripts/test-studio-avatar-pack-route.mjs']) {
  const revision = rel === access || rel === route ? 'ac9c7ea0' : '9b1380b5'
  const raw = read(rel)
  const peeled = stripAvatarCandidate(rel, raw)
  assert.equal(peeled, pin(revision, rel), rel + ' exact patch reversal')
  assert.equal(stripAvatarCandidate(rel, peeled), peeled, rel + ' stable after reversal')
  const mutation = raw + '// unrelated edit\n'
  assert.equal(stripAvatarCandidate(rel, mutation), peeled + '// unrelated edit\n', rel + ' unrelated edit preserved')
}

function peel(strip, rel, text, baseRegistry) {
  const index = LATER_STRIPS.indexOf(strip)
  assert.ok(index >= 0)
  return LATER_STRIPS.slice(index + 1).reverse().reduce((value, peer) => {
    if (strip === stripAvatarComp2 && peer === stripMyCompanionsSession) {
      return stripMyCompanionsSessionForBase(rel, value, baseRegistry)
    }
    return peer(rel, value)
  }, text)
}

const failedOnHead = []
for (const rel of [route, access, mine]) {
  const base = pin('d417a867', rel)
  const before = pin('9b1380b5', rel)
  const old = LATER_STRIPS.filter(fn => fn !== stripAvatarCandidate).reduce((v, fn) => fn(rel, v), before)
  if (old !== base) failedOnHead.push(rel)
  for (const text of [before, read(rel)]) {
    const once = stripLaterChanges(rel, text)
    assert.equal(once, base, rel + ' forward')
    assert.equal(stripLaterChanges(rel, once), once, rel + ' idempotence')
    assert.equal(stripAvatarComp2(rel, peel(stripAvatarComp2, rel, text)), base, rel + ' COMP-2')
    const edited = text + '// Unrelated local edit\n'
    assert.equal(stripLaterChanges(rel, edited), base + '// Unrelated local edit\n', rel + ' preserves edits')
    if (rel === mine) continue
    const peeled = peel(stripAvatarStepbUxv2, rel, text)
    const uat = pin('403c5a32', rel)
    assert.equal(stripAvatarStepbUxv2(rel, peeled), uat, rel + ' Step B')
    assert.equal(stripAvatarSpawnLive(rel, peeled), uat, rel + ' spawn live')
    assert.equal(stripAvatarComp2(rel, uat), base, rel + ' Step B to COMP-2')
  }
}
assert.deepEqual(failedOnHead, [route, access])
for (const rel of proofFiles) {
  const peeled = peel(stripAvatarStepbUxv2, rel, read(rel))
  assert.equal(stripAvatarStepbUxv2(rel, peeled), pin('403c5a32', rel), rel)
}
const compBase = pin('5b354f9d', registry)
const stepBase = pin('403c5a32', registry)
assert.equal(stripAvatarComp2(registry, peel(stripAvatarComp2, registry, registryTrial, compBase)), compBase)
const ux = stripAvatarStepbUxv2(registry, peel(stripAvatarStepbUxv2, registry, registryTrial))
assert.equal(stripMyCompanionsSessionForBase(registry, ux, stepBase), stepBase)
assert.equal(stripAvatarCandidate('other.ts', 'unchanged'), 'unchanged')
assert.equal(stripAvatarCandidate(route, null), null)
console.log(JSON.stringify({registered:true, failedOnHead, revisions:['d417a867', '403c5a32', '5b354f9d'], exact:true}))
