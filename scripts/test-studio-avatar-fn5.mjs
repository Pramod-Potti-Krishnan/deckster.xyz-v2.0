// OWNER-F Builder 4 (CA2-228; F-N5 / AV-G5): Stock + own companions list with ONE persistent primary companion.
// Comprehensive unit, invariant (AV-G5.1..AV-G5.6), hygiene, and mutant proof for lib/avatar-primary-companion.ts.
//
//   node scripts/test-studio-avatar-fn5.mjs
//
// Plain Node only: transpiles and loads the REAL lib/avatar-primary-companion.ts inside a bare vm
// (proving it is pure, import-free, zero-console, zero-DOM/React).

import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const ROOT = path.resolve(fileURLToPath(new URL('../', import.meta.url)))
const LIB_REL = 'lib/avatar-primary-companion.ts'
const LIB_PATH = path.join(ROOT, LIB_REL)
const RAW_SOURCE = fs.readFileSync(LIB_PATH, 'utf8')

const SHELL_FLAG = 'NEXT_PUBLIC_STUDIO_V4_SHELL'
const FN5_FLAG = 'NEXT_PUBLIC_STUDIO_AVATAR_PRIMARY_COMPANION_ENABLED'
const FORBIDDEN_COMPANIONS_FLAG = ['NEXT', 'PUBLIC', 'STUDIO', 'MY', 'COMPANIONS'].join('_')

const PACK_A = 'u-aaaaaaaaaaaaaaaaaaaaaaaaaa'
const PACK_B = 'u-bbbbbbbbbbbbbbbbbbbbbbbbbb'
const PACK_C = 'u-cccccccccccccccccccccccccc'
const PACK_FOREIGN = 'u-ffffffffffffffffffffffffff'
const PACK_ERASED = 'u-eeeeeeeeeeeeeeeeeeeeeeeeee'

function makePrivate(id, displayName, extra = {}) {
  return {
    id,
    displayName,
    packBaseUrl: `/api/avatar/pack/${id}`,
    ...extra,
  }
}

/** Normalizes cross-realm vm objects/arrays for node:assert/strict deepEqual comparisons. */
function plain(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value))
}

// ---- test & mutant runner -------------------------------------------------------------------

let checksPassed = 0
const checksFailed = []

function check(label, fn) {
  try {
    fn()
    checksPassed++
    console.log(`PASS ${label}`)
  } catch (error) {
    checksFailed.push(label)
    console.error(`FAIL ${label}: ${error?.stack?.split('\n').slice(0, 5).join(' | ') ?? error}`)
  }
}

class SwapError extends Error {}

function swapOnce(source, target, replacement) {
  const parts = source.split(target)
  if (parts.length !== 2) {
    throw new SwapError(
      `expected exactly 1 occurrence of ${JSON.stringify(target.slice(0, 80))}, found ${parts.length - 1}`,
    )
  }
  return parts[0] + replacement + parts[1]
}

let mutantsCaught = 0
const mutantsMissed = []

function mutant(label, run) {
  try {
    run()
    mutantsMissed.push(label)
    console.error(`MISSED mutant ${label}`)
  } catch (error) {
    if (error instanceof SwapError || error?.code !== 'ERR_ASSERTION') {
      mutantsMissed.push(label)
      console.error(
        `MISSED mutant ${label}: did not fail an assertion (${String(error?.message ?? error).slice(0, 160)})`,
      )
    } else {
      mutantsCaught++
      console.log(
        `CAUGHT mutant ${label}  [${String(error.message).replace(/\s+/g, ' ').slice(0, 110)}]`,
      )
    }
  }
}

// ---- transpile & bare-vm loader -------------------------------------------------------------

const transpileCache = new Map()

function loadPrimaryCompanion(sourceText = RAW_SOURCE, env = {}, { noProcess = false } = {}) {
  let code = transpileCache.get(sourceText)
  if (!code) {
    const out = ts.transpileModule(sourceText, {
      fileName: LIB_REL,
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        strict: true,
        esModuleInterop: true,
      },
      reportDiagnostics: true,
    })
    if (out.diagnostics?.length) {
      const msg = out.diagnostics
        .map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n'))
        .join('; ')
      throw new Error(`TypeScript transpile diagnostics: ${msg}`)
    }
    code = out.outputText
    transpileCache.set(sourceText, code)
  }
  const mod = { exports: {} }
  const sandbox = {
    module: mod,
    exports: mod.exports,
    require(spec) {
      throw new Error(`Unexpected import "${spec}" in pure import-free ${LIB_REL}`)
    },
  }
  if (!noProcess) {
    sandbox.process = { env: { ...env } }
  }
  vm.runInNewContext(code, sandbox, { filename: LIB_REL })
  return mod.exports
}

// ---- reusable invariant assertions (used by both live checks and mutants) -------------------

function assertCatalogInvariants(result, expectedPrimaryId, expectedPrivateIds, label) {
  assert.equal(typeof result.primaryCompanionId, 'string', `${label}: primaryCompanionId must be string`)
  assert.equal(result.primaryCompanionId, expectedPrimaryId, `${label}: primaryCompanionId mismatch`)
  assert.ok(Array.isArray(result.companions), `${label}: companions must be array`)

  const expectedCount = 3 + expectedPrivateIds.length
  assert.equal(result.companions.length, expectedCount, `${label}: companion count`)

  // AV-G5: EXACTLY ONE primary at all times (never 0, never 2+)
  const primaries = result.companions.filter((c) => c.isPrimary === true)
  assert.equal(primaries.length, 1, `${label}: expected exactly 1 primary, got ${primaries.length}`)
  assert.equal(primaries[0].id, expectedPrimaryId, `${label}: primary entry id mismatch`)

  // AV-G5.2: primary companion is strictly FIRST (index 0)
  assert.equal(result.companions[0].id, expectedPrimaryId, `${label}: index 0 must be primary`)
  assert.equal(result.companions[0].isPrimary, true, `${label}: index 0 must have isPrimary=true`)
  for (let i = 1; i < result.companions.length; i++) {
    assert.equal(result.companions[i].isPrimary, false, `${label}: index ${i} must have isPrimary=false`)
  }

  // Unique ids
  const ids = result.companions.map((c) => c.id)
  assert.equal(new Set(ids).size, ids.length, `${label}: duplicate companion ids`)

  // Stable group ordering after index 0: remaining private first, then remaining stock
  const rest = result.companions.slice(1)
  const remainingPrivate = expectedPrivateIds.filter((id) => id !== expectedPrimaryId)
  const remainingStock = ['felix', 'bob', 'maya'].filter((id) => id !== expectedPrimaryId)
  assert.deepEqual(
    plain(rest.map((c) => c.id)),
    [...remainingPrivate, ...remainingStock],
    `${label}: ordering after primary must be remaining owned private then remaining stock`,
  )

  // Every companion has complete, valid metadata
  for (const c of result.companions) {
    assert.equal(typeof c.displayName, 'string', `${label}: ${c.id} displayName`)
    assert.ok(c.displayName.length >= 1 && c.displayName.length <= 40, `${label}: ${c.id} displayName length`)
    assert.ok(c.kind === 'stock' || c.kind === 'private', `${label}: ${c.id} kind`)
    assert.equal(typeof c.voiceLabel, 'string', `${label}: ${c.id} voiceLabel`)
    assert.ok(c.voiceLabel.length > 0, `${label}: ${c.id} non-empty voiceLabel`)
    assert.equal(typeof c.canAnswerAloud, 'boolean', `${label}: ${c.id} canAnswerAloud`)
    if (c.kind === 'stock') {
      assert.equal(c.packBaseUrl, `/companions/${c.id}`, `${label}: stock baseUrl`)
    } else {
      assert.equal(c.packBaseUrl, `/api/avatar/pack/${c.id}`, `${label}: private baseUrl`)
    }
  }
}

function assertFlagSuite(sourceText) {
  const M = loadPrimaryCompanion(sourceText, {})
  assert.equal(M.AVATAR_PRIMARY_COMPANION_FLAG, FN5_FLAG)
  assert.equal(M.AVATAR_PRIMARY_COMPANION_ENABLED, false, 'build-time flag must default OFF')
  assert.equal(M.avatarPrimaryCompanionOn({}), false, 'empty env must be OFF')
  assert.equal(M.avatarPrimaryCompanionOn(null), false, 'null env must be OFF')

  const truthyOnlyValues = [
    [undefined, false],
    ['', false],
    ['false', false],
    ['0', false],
    ['1', false],
    ['TRUE', false],
    ['True', false],
    [' true', false],
    ['true ', false],
    ['yes', false],
    ['on', false],
    ['true', true],
  ]

  for (const [val, expected] of truthyOnlyValues) {
    const fn5Env = val === undefined ? {} : { [FN5_FLAG]: val }
    assert.equal(
      M.avatarPrimaryCompanionOn({ [SHELL_FLAG]: 'true', ...fn5Env }),
      expected,
      `fn5 flag value ${JSON.stringify(val)}`,
    )
    const buildMod = loadPrimaryCompanion(sourceText, { [SHELL_FLAG]: 'true', ...fn5Env })
    assert.equal(
      buildMod.AVATAR_PRIMARY_COMPANION_ENABLED,
      expected,
      `build-time fn5 flag value ${JSON.stringify(val)}`,
    )

    const shellEnv = val === undefined ? {} : { [SHELL_FLAG]: val }
    assert.equal(
      M.avatarPrimaryCompanionOn({ ...shellEnv, [FN5_FLAG]: 'true' }),
      expected,
      `shell flag value ${JSON.stringify(val)}`,
    )
    const buildShellMod = loadPrimaryCompanion(sourceText, { ...shellEnv, [FN5_FLAG]: 'true' })
    assert.equal(
      buildShellMod.AVATAR_PRIMARY_COMPANION_ENABLED,
      expected,
      `build-time shell flag value ${JSON.stringify(val)}`,
    )
  }

  // Missing process global (browser runtime without process polyfill) must default OFF safely
  const noProcMod = loadPrimaryCompanion(sourceText, {}, { noProcess: true })
  assert.equal(noProcMod.AVATAR_PRIMARY_COMPANION_ENABLED, false)
  assert.equal(noProcMod.avatarPrimaryCompanionOn(), false)
}

function assertResolveAndCatalogSuite(sourceText) {
  const M = loadPrimaryCompanion(sourceText, {})

  assert.equal(M.DEFAULT_PRIMARY_COMPANION_ID, 'felix')

  // Fresh account: Felix is primary
  assert.equal(M.resolvePrimaryCompanionId(['felix', 'bob', 'maya'], undefined), 'felix')
  assert.equal(M.resolvePrimaryCompanionId(['felix', 'bob', 'maya'], null), 'felix')
  assert.equal(M.resolvePrimaryCompanionId(['felix', 'bob', 'maya'], ''), 'felix')

  // Explicit valid change
  assert.equal(M.resolvePrimaryCompanionId(['felix', 'bob', 'maya'], 'maya'), 'maya')
  assert.equal(M.resolvePrimaryCompanionId(['felix', 'bob', 'maya', PACK_A], PACK_A), PACK_A)

  // Unavailable / erased / foreign primary -> falls back to Felix
  assert.equal(M.resolvePrimaryCompanionId(['felix', 'bob', 'maya'], PACK_ERASED), 'felix')
  assert.equal(M.resolvePrimaryCompanionId(['felix', 'bob', 'maya', PACK_A], PACK_FOREIGN), 'felix')
  assert.equal(M.resolvePrimaryCompanionId(['felix', 'bob', 'maya'], 42), 'felix')
  assert.equal(M.resolvePrimaryCompanionId(['felix', 'bob', 'maya'], ['maya']), 'felix')

  // Fallback when Felix is absent
  assert.equal(M.resolvePrimaryCompanionId(['bob', 'maya'], 'unknown'), 'bob')
  assert.equal(M.resolvePrimaryCompanionId(['bob', 'maya'], 'maya'), 'maya')
  assert.equal(M.resolvePrimaryCompanionId([], 'maya'), 'felix')

  // Catalog: fresh account (non-owner)
  const fresh = M.buildCompanionCatalog({ ownedPrivate: [] })
  assertCatalogInvariants(fresh, 'felix', [], 'fresh account')

  // Catalog: non-owner with forged foreign primaryId -> falls back to Felix, 0 private references
  const nonOwnerForeign = M.buildCompanionCatalog({
    ownedPrivate: [],
    primaryId: PACK_FOREIGN,
  })
  assertCatalogInvariants(nonOwnerForeign, 'felix', [], 'non-owner foreign primary')
  assert.equal(
    nonOwnerForeign.companions.filter((c) => c.kind === 'private').length,
    0,
    'non-owner must have 0 private companions',
  )
  const serializedNonOwner = JSON.stringify(nonOwnerForeign)
  assert.equal(serializedNonOwner.includes('/api/avatar/pack/'), false, 'non-owner must have 0 private pack URLs')
  assert.equal(serializedNonOwner.includes('u-'), false, 'non-owner must have 0 user pack ids')

  // Catalog: non-owner selects Maya as primary
  const nonOwnerMaya = M.buildCompanionCatalog({ ownedPrivate: [], primaryId: 'maya' })
  assertCatalogInvariants(nonOwnerMaya, 'maya', [], 'non-owner maya primary')

  // Catalog: owner with 2 private companions, default primary (Felix)
  const ownerDefault = M.buildCompanionCatalog({
    ownedPrivate: [
      makePrivate(PACK_A, 'Coach Aria', { presenter_profile: { voice_id: 'ava', label: 'woman' } }),
      makePrivate(PACK_B, 'Coach Ben', { presenter_profile: { voice_id: 'andrew', label: 'man' } }),
    ],
    primaryId: null,
  })
  assertCatalogInvariants(ownerDefault, 'felix', [PACK_A, PACK_B], 'owner default felix')

  // Catalog: owner selects 2nd private companion as primary -> strictly index 0, remaining private then stock
  const ownerPrivatePrimary = M.buildCompanionCatalog({
    ownedPrivate: [
      makePrivate(PACK_A, 'Coach Aria', { presenter_profile: { voice_id: 'ava', label: 'woman' } }),
      makePrivate(PACK_B, 'Coach Ben', { presenter_profile: { voice_id: 'andrew', label: 'man' } }),
      makePrivate(PACK_C, 'Coach Cam'),
    ],
    primaryId: PACK_B,
  })
  assertCatalogInvariants(ownerPrivatePrimary, PACK_B, [PACK_A, PACK_B, PACK_C], 'owner private primary')

  // Catalog: owner whose primary private companion was erased -> falls back to Felix
  const ownerErasedPrimary = M.buildCompanionCatalog({
    ownedPrivate: [makePrivate(PACK_A, 'Coach Aria')],
    primaryId: PACK_ERASED,
  })
  assertCatalogInvariants(ownerErasedPrimary, 'felix', [PACK_A], 'owner erased primary')

  // Catalog: strict validation drops invalid/foreign/duplicate entries
  const dirtyCatalog = M.buildCompanionCatalog({
    ownedPrivate: [
      makePrivate(PACK_A, 'Valid First', { userId: 'secret-uid', r2Key: 'private/key' }),
      makePrivate(PACK_A, 'Duplicate Should Drop'),
      { id: PACK_B, displayName: 'Wrong Base', packBaseUrl: `/api/avatar/pack/${PACK_C}` },
      { id: PACK_C, displayName: 'External URL', packBaseUrl: `https://evil.example/api/avatar/pack/${PACK_C}` },
      { id: 'felix', displayName: 'Spoofed Stock', packBaseUrl: '/api/avatar/pack/felix' },
      { id: 'u-short', displayName: 'Short ID', packBaseUrl: '/api/avatar/pack/u-short' },
      { id: PACK_B, displayName: '   \u0000\n  ', packBaseUrl: `/api/avatar/pack/${PACK_B}` },
    ],
    primaryId: PACK_A,
  })
  assertCatalogInvariants(dirtyCatalog, PACK_A, [PACK_A], 'dirty private filtering')
  assert.equal(dirtyCatalog.companions[0].displayName, 'Valid First')
  assert.equal('userId' in dirtyCatalog.companions[0], false, 'must not leak extra userId field')
  assert.equal('r2Key' in dirtyCatalog.companions[0], false, 'must not leak extra r2Key field')

  // Duplicate non-primary private companion must also be deduplicated
  const dupNonPrimary = M.buildCompanionCatalog({
    ownedPrivate: [
      makePrivate(PACK_A, 'First A'),
      makePrivate(PACK_A, 'Duplicate A'),
      makePrivate(PACK_B, 'Only B'),
    ],
    primaryId: 'felix',
  })
  assertCatalogInvariants(dupNonPrimary, 'felix', [PACK_A, PACK_B], 'duplicate non-primary private')
  assert.equal(dupNonPrimary.companions[1].displayName, 'First A')
}

function assertPayloadAndAuthSuite(sourceText) {
  const M = loadPrimaryCompanion(sourceText, {})

  // Valid payloads
  assert.deepEqual(plain(M.parseSetPrimaryPayload({ primary_companion_id: 'felix' })), { primary_companion_id: 'felix' })
  assert.deepEqual(plain(M.parseSetPrimaryPayload({ primary_companion_id: 'bob' })), { primary_companion_id: 'bob' })
  assert.deepEqual(plain(M.parseSetPrimaryPayload({ primary_companion_id: 'maya' })), { primary_companion_id: 'maya' })
  assert.deepEqual(plain(M.parseSetPrimaryPayload({ primary_companion_id: PACK_A, extra: 'ignored' })), {
    primary_companion_id: PACK_A,
  })

  // Invalid payloads
  const badPayloads = [
    null,
    undefined,
    'felix',
    123,
    [],
    {},
    { primary_companion_id: '' },
    { primary_companion_id: 'Felix' },
    { primary_companion_id: ' felix' },
    { primary_companion_id: 'felix ' },
    { primary_companion_id: 'alice' },
    { primary_companion_id: 'u-AAAAAAAAAAAAAAAAAAAAAAAAAA' },
    { primary_companion_id: 'u-aaaaaaaaaaaaaaaaaaaaaaaaa' }, // 25 chars
    { primary_companion_id: 'u-aaaaaaaaaaaaaaaaaaaaaaaaaaa' }, // 27 chars
    { primary_companion_id: 'u-aaaaaaaaaaaaaaaaaaaaaaa_aa' }, // invalid char
    { primary_companion_id: '../felix' },
    { primary_companion_id: 123 },
    Object.create({ primary_companion_id: 'felix' }),
  ]
  for (const raw of badPayloads) {
    assert.equal(M.parseSetPrimaryPayload(raw), null, `bad payload should return null: ${String(raw)}`)
  }

  // Authorization predicate
  assert.equal(M.canSetPrimaryCompanion('felix', []), true)
  assert.equal(M.canSetPrimaryCompanion('bob', []), true)
  assert.equal(M.canSetPrimaryCompanion('maya', []), true)
  assert.equal(M.canSetPrimaryCompanion(PACK_A, [PACK_A, PACK_B]), true)
  assert.equal(M.canSetPrimaryCompanion(PACK_B, [PACK_A, PACK_B]), true)
  assert.equal(M.canSetPrimaryCompanion(PACK_FOREIGN, []), false, 'non-owner cannot select foreign private companion')
  assert.equal(
    M.canSetPrimaryCompanion(PACK_FOREIGN, [PACK_A, PACK_B]),
    false,
    'owner cannot select another account private companion',
  )
  assert.equal(M.canSetPrimaryCompanion('alice', ['alice']), false, 'unknown non-pack id rejected even if listed')
  assert.equal(M.canSetPrimaryCompanion('../etc/passwd', ['../etc/passwd']), false, 'path traversal rejected')
  assert.equal(M.canSetPrimaryCompanion('', ['']), false)
}

function assertVoiceCatalogSuite(sourceText) {
  const M = loadPrimaryCompanion(sourceText, {})

  for (const liveId of ['andrew', 'ava', 'alloy']) {
    const entry = M.VOICE_CATALOG_LABELS[liveId]
    assert.ok(entry, `VOICE_CATALOG_LABELS must include ${liveId}`)
    assert.equal(entry.canAnswerAloud, true, `${liveId} must have canAnswerAloud=true`)
    assert.ok(entry.firstAudioSeconds <= 2.0, `${liveId} must be <= 2.0s first audio`)
    assert.ok(typeof entry.voiceLabel === 'string' && entry.voiceLabel.length > 0)
    assert.equal(M.canVoiceAnswerAloud(liveId), true)
  }

  for (const narrationOnlyId of ['heart', 'zephyr', 'puck', 'charon', 'kore', 'aoede']) {
    const entry = M.VOICE_CATALOG_LABELS[narrationOnlyId]
    assert.ok(entry, `VOICE_CATALOG_LABELS must include narration-only ${narrationOnlyId}`)
    assert.equal(entry.canAnswerAloud, false, `${narrationOnlyId} must have canAnswerAloud=false`)
    assert.ok(entry.firstAudioSeconds > 2.0, `${narrationOnlyId} must be > 2.0s first audio`)
    assert.equal(M.canVoiceAnswerAloud(narrationOnlyId), false)
  }

  // Unknown and prototype keys must never report canAnswerAloud: true
  for (const unknown of ['nonexistent', '', null, undefined, '__proto__', 'constructor', 'toString']) {
    assert.equal(M.canVoiceAnswerAloud(unknown), false, `unknown voice ${String(unknown)} must be false`)
    assert.equal(M.getVoiceMetadata(unknown).canAnswerAloud, false)
  }

  // Catalog reflection of narration-only voice vs live voice on private companion
  const cat = M.buildCompanionCatalog({
    ownedPrivate: [
      makePrivate(PACK_A, 'Live Companion', { presenter_profile: { voice_id: 'ava', label: 'woman' } }),
      makePrivate(PACK_B, 'Narrator Only', { presenter_profile: { voice_id: 'heart', label: 'woman' } }),
    ],
    primaryId: 'felix',
  })
  const liveComp = cat.companions.find((c) => c.id === PACK_A)
  const narrComp = cat.companions.find((c) => c.id === PACK_B)
  assert.equal(liveComp.canAnswerAloud, true)
  assert.equal(liveComp.voiceLabel, M.VOICE_CATALOG_LABELS.ava.voiceLabel)
  assert.equal(narrComp.canAnswerAloud, false)
  assert.equal(narrComp.voiceLabel, M.VOICE_CATALOG_LABELS.heart.voiceLabel)
}

// =============================================================================================
// SECTION 1: Hygiene & Purity
// =============================================================================================

check('1.1 pure, import-free, zero console.*, zero DOM/React', () => {
  assert.equal(/^\s*import\b/m.test(RAW_SOURCE), false, 'must have zero import statements')
  assert.equal(/\brequire\s*\(/.test(RAW_SOURCE), false, 'must have zero require() calls')
  assert.equal(/\bconsole\s*\./.test(RAW_SOURCE), false, 'must have zero console.* calls')
  assert.equal(/\b(window|document|localStorage|sessionStorage|React)\b/.test(RAW_SOURCE), false, 'must have zero DOM/React references')
  assert.equal(/\bfetch\s*\(/.test(RAW_SOURCE), false, 'must have zero fetch() calls')
  // Loads cleanly in bare vm where require() throws
  const M = loadPrimaryCompanion(RAW_SOURCE, {})
  assert.equal(typeof M.buildCompanionCatalog, 'function')
})

check('1.2 zero references to forbidden companions flag literal anywhere in module', () => {
  assert.equal(
    RAW_SOURCE.includes(FORBIDDEN_COMPANIONS_FLAG),
    false,
    `must NEVER reference ${FORBIDDEN_COMPANIONS_FLAG} in ${LIB_REL}`,
  )
})

// =============================================================================================
// SECTION 2: Default-OFF Flag Gate
// =============================================================================================

check('2.1 strict "true" flag gate (build-time literal & runtime helper)', () => {
  assertFlagSuite(RAW_SOURCE)
})

// =============================================================================================
// SECTION 3: Frozen Stock Catalog & Voice Catalog Metadata
// =============================================================================================

check('3.1 STOCK_COMPANIONS exact entries and deep freeze', () => {
  const M = loadPrimaryCompanion(RAW_SOURCE, {})
  assert.ok(Object.isFrozen(M.STOCK_COMPANIONS), 'STOCK_COMPANIONS must be frozen')
  assert.equal(M.STOCK_COMPANIONS.length, 3)

  assert.deepEqual(plain(M.STOCK_COMPANIONS[0]), {
    id: 'felix',
    displayName: 'Felix',
    kind: 'stock',
    packBaseUrl: '/companions/felix',
    presenter_profile: { voice_id: 'andrew', label: 'man' },
    voiceLabel: 'Male · clear · mid pace',
    canAnswerAloud: true,
  })
  assert.deepEqual(plain(M.STOCK_COMPANIONS[1]), {
    id: 'bob',
    displayName: 'Bob',
    kind: 'stock',
    packBaseUrl: '/companions/bob',
    presenter_profile: { voice_id: 'andrew', label: 'man' },
    voiceLabel: 'Male · warm · mid pace',
    canAnswerAloud: true,
  })
  assert.deepEqual(plain(M.STOCK_COMPANIONS[2]), {
    id: 'maya',
    displayName: 'Maya',
    kind: 'stock',
    packBaseUrl: '/companions/maya',
    presenter_profile: { voice_id: 'ava', label: 'woman' },
    voiceLabel: 'Female · bright · mid pace',
    canAnswerAloud: true,
  })

  for (const stock of M.STOCK_COMPANIONS) {
    assert.ok(Object.isFrozen(stock), `stock entry ${stock.id} must be frozen`)
    assert.ok(Object.isFrozen(stock.presenter_profile), `stock profile ${stock.id} must be frozen`)
  }
})

check('3.2 VOICE_CATALOG_LABELS and canAnswerAloud (AV-G1.7 / AV-G5)', () => {
  const M = loadPrimaryCompanion(RAW_SOURCE, {})
  assert.ok(Object.isFrozen(M.VOICE_CATALOG_LABELS), 'VOICE_CATALOG_LABELS must be frozen')
  for (const entry of Object.values(M.VOICE_CATALOG_LABELS)) {
    assert.ok(Object.isFrozen(entry), `voice entry ${entry.voiceId} must be frozen`)
  }
  assertVoiceCatalogSuite(RAW_SOURCE)
})

// =============================================================================================
// SECTION 4: AV-G5.1..AV-G5.6 Primary Resolution, Ordering, Privacy, Profile Fallback
// =============================================================================================

check('4.1 resolvePrimaryCompanionId + buildCompanionCatalog core invariants (AV-G5.1..AV-G5.6)', () => {
  assertResolveAndCatalogSuite(RAW_SOURCE)
})

check('4.2 exhaustive state matrix: exact 1 primary at index 0 across all combinations', () => {
  const M = loadPrimaryCompanion(RAW_SOURCE, {})
  const ownedSets = [
    [],
    [makePrivate(PACK_A, 'One')],
    [makePrivate(PACK_A, 'One'), makePrivate(PACK_B, 'Two')],
    [makePrivate(PACK_A, 'One'), makePrivate(PACK_B, 'Two'), makePrivate(PACK_C, 'Three')],
  ]
  const requestedPrimaries = [undefined, null, '', 'felix', 'bob', 'maya', PACK_A, PACK_B, PACK_C, PACK_ERASED, PACK_FOREIGN, 'unknown']

  for (const owned of ownedSets) {
    const ownedIds = owned.map((o) => o.id)
    const validAvailable = new Set(['felix', 'bob', 'maya', ...ownedIds])
    for (const req of requestedPrimaries) {
      const expectedPrimary = typeof req === 'string' && validAvailable.has(req) ? req : 'felix'
      const res = M.buildCompanionCatalog({ ownedPrivate: owned, primaryId: req })
      assertCatalogInvariants(res, expectedPrimary, ownedIds, `owned=${ownedIds.length} req=${String(req)}`)
    }
  }
})

check('4.3 private companion cap (20), displayName cleaning, prototype defense, and profile fallback chain', () => {
  const M = loadPrimaryCompanion(RAW_SOURCE, {})

  // Cap at MAX_PRIVATE_COMPANIONS = 20
  const twentyFive = Array.from({ length: 25 }, (_, i) => {
    const suffix = String(i).padStart(26, '0')
    return makePrivate(`u-${suffix}`, `Companion ${i}`)
  })
  const capped = M.buildCompanionCatalog({ ownedPrivate: twentyFive })
  assert.equal(capped.companions.length, 3 + 20)
  assert.equal(capped.companions.filter((c) => c.kind === 'private').length, 20)
  assert.equal(capped.companions[0].id, 'felix')

  // DisplayName cleaning and boundary lengths (1..40 ok, 41 dropped)
  const name40 = 'A'.repeat(40)
  const name41 = 'B'.repeat(41)
  const cleaned = M.buildCompanionCatalog({
    ownedPrivate: [
      makePrivate(PACK_A, '  Dr.\t\u0007  Ada   Lovelace  '),
      makePrivate(PACK_B, name40),
      makePrivate(PACK_C, name41),
    ],
  })
  const byId = Object.fromEntries(cleaned.companions.map((c) => [c.id, c]))
  assert.equal(byId[PACK_A].displayName, 'Dr. Ada Lovelace')
  assert.equal(byId[PACK_B].displayName, name40)
  assert.equal(byId[PACK_C], undefined, '41-char displayName must be rejected')

  // Prototype-inherited properties on ownedPrivate entry must be rejected
  const protoEntry = Object.create(makePrivate(PACK_A, 'Inherited'))
  const protoCat = M.buildCompanionCatalog({ ownedPrivate: [protoEntry] })
  assert.equal(protoCat.companions.length, 3, 'prototype-inherited private entry must be dropped')

  // Profile fallback chain: item profile -> defaultProfile -> alloy/neutral
  const profCat = M.buildCompanionCatalog({
    ownedPrivate: [
      makePrivate(PACK_A, 'Has Own', { presenter_profile: { voice_id: 'ava', label: 'girl' } }),
      makePrivate(PACK_B, 'Uses Default'),
      makePrivate(PACK_C, 'Bad Own Uses Default', { presenter_profile: { voice_id: 'bogus', label: 'man' } }),
    ],
    defaultProfile: { voice_id: 'andrew', label: 'man' },
  })
  const pById = Object.fromEntries(profCat.companions.map((c) => [c.id, c]))
  assert.deepEqual(plain(pById[PACK_A].presenter_profile), { voice_id: 'ava', label: 'girl' })
  assert.deepEqual(plain(pById[PACK_B].presenter_profile), { voice_id: 'andrew', label: 'man' })
  assert.deepEqual(plain(pById[PACK_C].presenter_profile), { voice_id: 'andrew', label: 'man' })

  const fallbackCat = M.buildCompanionCatalog({
    ownedPrivate: [makePrivate(PACK_A, 'No Default')],
    defaultProfile: { voice_id: 'invalid', label: 'invalid' },
  })
  const fbEntry = fallbackCat.companions.find((c) => c.id === PACK_A)
  assert.deepEqual(plain(fbEntry.presenter_profile), { voice_id: 'alloy', label: 'neutral' })
  assert.equal(fbEntry.voiceLabel, M.VOICE_CATALOG_LABELS.alloy.voiceLabel)
  assert.equal(fbEntry.canAnswerAloud, true)

  // Immutability: mutating catalog output must not mutate STOCK_COMPANIONS
  const catA = M.buildCompanionCatalog({ ownedPrivate: [] })
  catA.companions[0].displayName = 'MUTATED'
  catA.companions[0].presenter_profile.voice_id = 'MUTATED'
  assert.equal(M.STOCK_COMPANIONS[0].displayName, 'Felix')
  assert.equal(M.STOCK_COMPANIONS[0].presenter_profile.voice_id, 'andrew')
})

// =============================================================================================
// SECTION 5: Set-Primary Payload Parsing & Owner Authorization
// =============================================================================================

check('5.1 parseSetPrimaryPayload + canSetPrimaryCompanion (AV-G5.5 / AV-G5.6)', () => {
  assertPayloadAndAuthSuite(RAW_SOURCE)
})

// =============================================================================================
// SECTION 6: Mutant Suite (>= 8 mutants; 14 targeted contract/security mutants)
// =============================================================================================

mutant('M01_flag_shell_gate_bypass', () => {
  const m = swapOnce(
    RAW_SOURCE,
    "target.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' &&\n    target[AVATAR_PRIMARY_COMPANION_FLAG] === 'true'",
    "true &&\n    target[AVATAR_PRIMARY_COMPANION_FLAG] === 'true'",
  )
  assertFlagSuite(m)
})

mutant('M02_flag_loose_truthiness', () => {
  const m = swapOnce(
    RAW_SOURCE,
    "target[AVATAR_PRIMARY_COMPANION_FLAG] === 'true'",
    "target[AVATAR_PRIMARY_COMPANION_FLAG] !== 'false'",
  )
  assertFlagSuite(m)
})

mutant('M03_build_time_flag_bypass', () => {
  const m = swapOnce(
    RAW_SOURCE,
    "process.env.NEXT_PUBLIC_STUDIO_AVATAR_PRIMARY_COMPANION_ENABLED === 'true'",
    "process.env.NEXT_PUBLIC_STUDIO_AVATAR_PRIMARY_COMPANION_ENABLED !== 'false'",
  )
  assertFlagSuite(m)
})

mutant('M04_default_primary_not_felix', () => {
  const m = swapOnce(
    RAW_SOURCE,
    "export const DEFAULT_PRIMARY_COMPANION_ID: StockCompanionId = 'felix'",
    "export const DEFAULT_PRIMARY_COMPANION_ID: StockCompanionId = 'bob'",
  )
  assertResolveAndCatalogSuite(m)
})

mutant('M05_resolve_accepts_unavailable_primary', () => {
  const m = swapOnce(
    RAW_SOURCE,
    'requestedPrimaryId.length > 0 &&\n    validIds.includes(requestedPrimaryId)',
    'requestedPrimaryId.length > 0',
  )
  assertResolveAndCatalogSuite(m)
})

mutant('M06_primary_not_index_zero', () => {
  const m = swapOnce(
    RAW_SOURCE,
    '  const companions: CatalogCompanion[] = [\n    { ...primaryEntry, isPrimary: true },\n    ...remainingPrivate.map((c) => ({ ...c, isPrimary: false })),\n    ...remainingStock.map((c) => ({ ...c, isPrimary: false })),\n  ]',
    '  const companions: CatalogCompanion[] = [\n    ...remainingPrivate.map((c) => ({ ...c, isPrimary: false })),\n    { ...primaryEntry, isPrimary: true },\n    ...remainingStock.map((c) => ({ ...c, isPrimary: false })),\n  ]',
  )
  assertResolveAndCatalogSuite(m)
})

mutant('M07_two_primaries_marked', () => {
  const m = swapOnce(
    RAW_SOURCE,
    '...remainingStock.map((c) => ({ ...c, isPrimary: false })),',
    '...remainingStock.map((c) => ({ ...c, isPrimary: true })),',
  )
  assertResolveAndCatalogSuite(m)
})

mutant('M08_zero_primaries_marked', () => {
  const m = swapOnce(
    RAW_SOURCE,
    '{ ...primaryEntry, isPrimary: true },',
    '{ ...primaryEntry, isPrimary: false },',
  )
  assertResolveAndCatalogSuite(m)
})

mutant('M09_private_base_url_validation_removed', () => {
  const m = swapOnce(
    RAW_SOURCE,
    'if (item.packBaseUrl !== expectedBaseUrl) continue',
    'if (false && item.packBaseUrl !== expectedBaseUrl) continue',
  )
  assertResolveAndCatalogSuite(m)
})

mutant('M10_private_dedup_removed', () => {
  const m = swapOnce(
    RAW_SOURCE,
    'if (!isUserPackId(id) || seenPrivateIds.has(id)) continue',
    'if (!isUserPackId(id)) continue',
  )
  assertResolveAndCatalogSuite(m)
})

mutant('M11_parse_payload_accepts_arbitrary_string', () => {
  const m = swapOnce(
    RAW_SOURCE,
    'if (!isValidCompanionId(id)) return null',
    "if (typeof id !== 'string') return null",
  )
  assertPayloadAndAuthSuite(m)
})

mutant('M12_can_set_primary_allows_foreign_private_pack', () => {
  const m = swapOnce(
    RAW_SOURCE,
    'return ownedPrivateIds.includes(candidateId)',
    'return true',
  )
  assertPayloadAndAuthSuite(m)
})

mutant('M13_narration_only_voice_marked_can_answer_aloud', () => {
  const m = swapOnce(
    RAW_SOURCE,
    "    heart: Object.freeze({\n      voiceId: 'heart',\n      voiceLabel: 'Female · calm · narration only',\n      canAnswerAloud: false,\n      firstAudioSeconds: 4.66,\n    }),",
    "    heart: Object.freeze({\n      voiceId: 'heart',\n      voiceLabel: 'Female · calm · narration only',\n      canAnswerAloud: true,\n      firstAudioSeconds: 4.66,\n    }),",
  )
  assertVoiceCatalogSuite(m)
})

mutant('M14_stock_ordered_before_private_after_primary', () => {
  const m = swapOnce(
    RAW_SOURCE,
    '  const companions: CatalogCompanion[] = [\n    { ...primaryEntry, isPrimary: true },\n    ...remainingPrivate.map((c) => ({ ...c, isPrimary: false })),\n    ...remainingStock.map((c) => ({ ...c, isPrimary: false })),\n  ]',
    '  const companions: CatalogCompanion[] = [\n    { ...primaryEntry, isPrimary: true },\n    ...remainingStock.map((c) => ({ ...c, isPrimary: false })),\n    ...remainingPrivate.map((c) => ({ ...c, isPrimary: false })),\n  ]',
  )
  assertResolveAndCatalogSuite(m)
})

// ---- summary --------------------------------------------------------------------------------

console.log(
  `\nF-N5 SUMMARY: ${checksPassed} checks passed, ${checksFailed.length} failed | ${mutantsCaught} mutants caught, ${mutantsMissed.length} missed`,
)
if (checksFailed.length > 0 || mutantsMissed.length > 0) {
  process.exit(1)
}
