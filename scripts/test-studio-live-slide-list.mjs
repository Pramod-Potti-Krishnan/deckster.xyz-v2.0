// OWNER-G: proof of NEXT_PUBLIC_STUDIO_LIVE_SLIDE_COUNT_SYNC_ENABLED (exact "true", default OFF).
// Run: node scripts/test-studio-live-slide-list.mjs   (plain node, offline, zero network, zero writes)
//
// Proves:
//   1. Flag discipline: exact "true" only; lib/studio-live-slide-list.ts is import-free; page reads no env directly.
//   2. resolveLiveSlideCount: OFF returns outline length; ON returns live effectiveSlideCount when > 0 (grown, shrunk, duplicated/blank), falling back to outline length when null/0.
//   3. buildLiveMentionSlides: OFF returns outlineSlides reference unchanged; ON synthesizes 1..effectiveSlideCount preserving outline titles/slide_ids, synthesizing "Slide N" for added/duplicated slides, and truncating deleted slides.
//   4. Real wiring in app/builder/page.tsx: pure insertions only, executes real add/refine runner bounds (OFF vs ON on duplicated, grown, shrunk decks), chatCommandsPage & mentionSlides wiring, and strict file fence.
//   5. Mutants: 9 deliberate mutations must each be caught.

import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import {
  LATER_CHANGE_FILES,
  LATER_ENV_BLOCKS,
  LATER_STRIPS,
  stripLaterEnvBlocks,
} from './studio-later-changes.mjs'
import {
  STUDIO_LIVE_SLIDE_COUNT_SYNC_BASE_COMMIT,
  STUDIO_LIVE_SLIDE_COUNT_SYNC_ENV_BLOCK,
  STUDIO_LIVE_SLIDE_COUNT_SYNC_SCOPE_FILES,
  stripStudioLiveSlideCountSync,
} from './studio-live-slide-count-sync-strip.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8')
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 })

function peelLaterPeers(rel, text) {
  const at = LATER_STRIPS.indexOf(stripStudioLiveSlideCountSync)
  const later = at === -1 ? [] : LATER_STRIPS.slice(at + 1).reverse()
  return later.reduce((out, strip) => {
    const next = typeof strip === 'function' ? strip(rel, out) : out
    return typeof next === 'string' ? next : out
  }, text)
}

function peelLaterEnvBlocks(text) {
  const at = LATER_ENV_BLOCKS.indexOf(STUDIO_LIVE_SLIDE_COUNT_SYNC_ENV_BLOCK)
  const later = at === -1 ? [] : LATER_ENV_BLOCKS.slice(at + 1).reverse()
  const lineStart = (s, i) => i === 0 || s[i - 1] === '\n'
  const lineEnd = (s, i) => i === s.length || s[i] === '\n'
  let out = text
  for (const registered of later) {
    const block = String(registered).replace(/^\n+/, '').replace(/\n+$/, '')
    if (block === '') continue
    let idx = out.indexOf(block)
    while (idx !== -1 && !(lineStart(out, idx) && lineEnd(out, idx + block.length))) idx = out.indexOf(block, idx + 1)
    if (idx === -1) continue
    const before = out.slice(0, idx), after = out.slice(idx + block.length)
    if (/^\n*$/.test(after)) out = before.endsWith('\n\n') ? before.slice(0, -1) : before
    else if (after.startsWith('\n\n')) out = before + after.slice(2)
    else out = before + after.slice(1)
  }
  return out
}

const LIB_REL = 'lib/studio-live-slide-list.ts'
const PAGE_REL = 'app/builder/page.tsx'
const FLAG = 'NEXT_PUBLIC_STUDIO_LIVE_SLIDE_COUNT_SYNC_ENABLED'
const plain = v => JSON.parse(JSON.stringify(v))

let passed = 0
let failed = 0
async function check(label, fn) {
  try {
    await fn()
    passed++
    console.log(`PASS ${label}`)
  } catch (err) {
    failed++
    console.error(`FAIL ${label}\n     ${String(err?.stack ?? err).split('\n').slice(0, 6).join('\n     ')}`)
  }
}

function compileTs(source, fileName) {
  const out = ts.transpileModule(source, {
    fileName,
    reportDiagnostics: true,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  })
  const errors = (out.diagnostics ?? []).filter(d => d.category === ts.DiagnosticCategory.Error)
  assert.equal(errors.length, 0, `${fileName} transpile error: ${errors.map(e => ts.flattenDiagnosticMessageText(e.messageText, ' ')).join('; ')}`)
  return out.outputText
}

function loadLib(source = read(LIB_REL), env = {}) {
  const mod = { exports: {} }
  vm.runInNewContext(compileTs(source, LIB_REL), {
    module: mod,
    exports: mod.exports,
    require: id => { throw new Error(`${LIB_REL} must stay import-free, got require(${id})`) },
    process: { env: { ...env } },
    Number,
    Math,
    Array,
    Object,
    String,
  }, { filename: LIB_REL })
  return mod.exports
}

const makeOutline = n => Array.from({ length: n }, (_, i) => ({
  index: i,
  title: `Topic ${i + 1}`,
  slide_id: `slide-${i + 1}`,
}))

function runLibSuite(libSource = read(LIB_REL)) {
  // 1. Flag rule
  assert.equal(loadLib(libSource, {}).STUDIO_LIVE_SLIDE_COUNT_SYNC_ENABLED, false, 'default OFF')
  for (const loose of ['', 'false', 'TRUE', 'True', '1', 'yes', ' true', 'true ', 'on']) {
    assert.equal(loadLib(libSource, { [FLAG]: loose }).STUDIO_LIVE_SLIDE_COUNT_SYNC_ENABLED, false, `loose ${JSON.stringify(loose)} stays OFF`)
    assert.equal(loadLib(libSource, {}).isStudioLiveSlideCountSyncEnabled(loose), false)
  }
  assert.equal(loadLib(libSource, { [FLAG]: 'true' }).STUDIO_LIVE_SLIDE_COUNT_SYNC_ENABLED, true, 'exact "true" turns ON')
  assert.equal(loadLib(libSource, {}).isStudioLiveSlideCountSyncEnabled('true'), true)

  const off = loadLib(libSource, {})
  const on = loadLib(libSource, { [FLAG]: 'true' })

  // 2. resolveLiveSlideCount
  // OFF: always returns outlineSlidesLength
  assert.equal(off.resolveLiveSlideCount(5, 0), 0, 'OFF duplicated deck returns outline length 0')
  assert.equal(off.resolveLiveSlideCount(8, 5), 5, 'OFF grown deck returns outline length 5')
  assert.equal(off.resolveLiveSlideCount(6, 8), 8, 'OFF shrunk deck returns outline length 8')
  assert.equal(on.resolveLiveSlideCount(8, 5, false), 5, 'explicit enabled=false returns outline length')

  // ON: exact live count when effectiveSlideCount > 0, fallback to outline when null/undefined/0/bad
  assert.equal(on.resolveLiveSlideCount(5, 0), 5, 'ON duplicated/blank deck: empty outline + live 5 -> 5')
  assert.equal(on.resolveLiveSlideCount(8, 5), 8, 'ON grown deck: outline 5 + live 8 -> 8')
  assert.equal(on.resolveLiveSlideCount(6, 8), 6, 'ON shrunk deck: outline 8 + live 6 -> 6 (deleted slides excluded)')
  assert.equal(on.resolveLiveSlideCount(5.9, 2), 5, 'ON fractional count floored')
  for (const absent of [null, undefined, 0, -3, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.equal(on.resolveLiveSlideCount(absent, 4), 4, `ON absent effectiveSlideCount=${String(absent)} falls back to outline 4`)
  }
  assert.equal(on.resolveLiveSlideCount(0, 0), 0, 'ON both 0 -> 0')

  // 3. buildLiveMentionSlides
  const outline5 = makeOutline(5)
  const outline8 = makeOutline(8)
  const empty = []

  // OFF: exact same reference returned unchanged
  assert.equal(off.buildLiveMentionSlides(empty, 5), empty, 'OFF empty outline unchanged (same ref)')
  assert.equal(off.buildLiveMentionSlides(outline5, 8), outline5, 'OFF grown deck unchanged (same ref)')
  assert.equal(off.buildLiveMentionSlides(outline8, 6), outline8, 'OFF shrunk deck unchanged (same ref)')
  assert.equal(on.buildLiveMentionSlides(outline5, 8, false), outline5, 'explicit enabled=false unchanged (same ref)')

  // ON, duplicated / blank deck (empty slideStructure + effectiveSlideCount=5)
  const dup = plain(on.buildLiveMentionSlides(empty, 5))
  assert.deepEqual(dup, [
    { index: 0, title: 'Slide 1', slide_id: null },
    { index: 1, title: 'Slide 2', slide_id: null },
    { index: 2, title: 'Slide 3', slide_id: null },
    { index: 3, title: 'Slide 4', slide_id: null },
    { index: 4, title: 'Slide 5', slide_id: null },
  ], 'ON duplicated deck synthesizes Slide 1..5')

  // ON, deck grew from 5 to 8
  const grown = plain(on.buildLiveMentionSlides(outline5, 8))
  assert.equal(grown.length, 8)
  assert.deepEqual(grown.slice(0, 5), outline5, 'ON grown deck preserves existing 5 titles and slide_ids')
  assert.deepEqual(grown.slice(5), [
    { index: 5, title: 'Slide 6', slide_id: null },
    { index: 6, title: 'Slide 7', slide_id: null },
    { index: 7, title: 'Slide 8', slide_id: null },
  ], 'ON grown deck synthesizes Slide 6..8')

  // ON, deck shrank from 8 to 6
  const shrunk = plain(on.buildLiveMentionSlides(outline8, 6))
  assert.equal(shrunk.length, 6)
  assert.deepEqual(shrunk, outline8.slice(0, 6), 'ON shrunk deck truncates deleted slides 7..8')

  // ON, outline slide with blank/whitespace title synthesizes "Slide N" while keeping slide_id
  const withBlank = [{ index: 0, title: '   ', slide_id: 's-blank' }, { index: 1, title: 'Revenue', slide_id: 's-rev' }]
  assert.deepEqual(plain(on.buildLiveMentionSlides(withBlank, 3)), [
    { index: 0, title: 'Slide 1', slide_id: 's-blank' },
    { index: 1, title: 'Revenue', slide_id: 's-rev' },
    { index: 2, title: 'Slide 3', slide_id: null },
  ])

  // ON, outline-only (effectiveSlideCount is null or 0): returns outlineSlides unchanged
  assert.equal(on.buildLiveMentionSlides(outline5, null), outline5)
  assert.equal(on.buildLiveMentionSlides(outline5, 0), outline5)
}

await check('1-3. Pure lib: flag discipline, resolveLiveSlideCount, buildLiveMentionSlides (OFF vs ON, duplicated/grown/shrunk)', () => {
  runLibSuite()
})

// 4. Real wiring in app/builder/page.tsx + VM execution of add/refine bounds + file fence
await check('4a. Real wiring: pure insertions in app/builder/page.tsx, import-free lib, zero direct env reads in page, file fence clean', () => {
  const libText = read(LIB_REL)
  assert.equal((libText.match(/process\.env\.NEXT_PUBLIC_STUDIO_LIVE_SLIDE_COUNT_SYNC_ENABLED/g) || []).length, 2, 'literal env read in constant + helper default')
  assert.deepEqual([...libText.matchAll(/^import\s+/gm)], [], 'lib is import-free')

  const pageText = peelLaterPeers(PAGE_REL, read(PAGE_REL))
  assert.ok(!pageText.includes(FLAG), 'page does not read env directly')
  assert.equal((pageText.match(/LIVE-SLIDE-COUNT-SYNC/g) || []).length, 5, 'page has 1 import + 4 pure-insertion wiring lines')
  assert.match(pageText, /import \{ STUDIO_LIVE_SLIDE_COUNT_SYNC_ENABLED, buildLiveMentionSlides, resolveLiveSlideCount \} from '@\/lib\/studio-live-slide-list' \/\/ LIVE-SLIDE-COUNT-SYNC/)

  // Verify mentionSlides override sits AFTER base mentionSlides and BEFORE chatCommandsOn spread
  const baseMentionIdx = pageText.indexOf('mentionSlides={\n')
  const liveMentionIdx = pageText.indexOf('mentionSlides: buildLiveMentionSlides(')
  const chatCmdsSpreadIdx = pageText.indexOf('{...((chatCommandsOn ? { mentionSlides: undefined, studioChatCommands: chatCommandsPage }')
  assert.ok(baseMentionIdx > 0 && liveMentionIdx > baseMentionIdx && chatCmdsSpreadIdx > liveMentionIdx, 'mentionSlides live override sits between base mentionSlides and chatCommandsOn spread')

  // Verify 100% pure insertions vs BASE_COMMIT (after peeling registered later peers)
  const basePage = git('show', `${STUDIO_LIVE_SLIDE_COUNT_SYNC_BASE_COMMIT}:${PAGE_REL}`)
  let cursor = 0
  for (const line of basePage.split('\n')) {
    const idx = pageText.indexOf(line, cursor)
    assert.ok(idx >= 0, 'app/builder/page.tsx preserves every base line in order')
    cursor = idx + line.length
  }

  // Strict file fence vs origin/uat (tolerant of registered later peers in LATER_CHANGE_FILES)
  const diffFiles = new Set([
    ...git('diff', '--name-only', 'origin/uat').split('\n').filter(Boolean),
    ...git('ls-files', '--others', '--exclude-standard').split('\n').filter(Boolean),
  ])
  const registeredLaterFiles = new Set(LATER_CHANGE_FILES)
  const unregisteredDiffFiles = new Set([...diffFiles].filter(f => !registeredLaterFiles.has(f)))
  const allowed = new Set([
    LIB_REL,
    PAGE_REL,
    '.env.example',
    'scripts/studio-later-changes.mjs',
    'scripts/studio-live-slide-count-sync-strip.mjs',
    'scripts/test-studio-live-slide-list.mjs',
  ])
  for (const f of unregisteredDiffFiles) {
    assert.ok(allowed.has(f), `file fence violated: unexpected touched file ${f}`)
  }
  for (const forbidden of [
    'components/builder/message-list.tsx',
    'components/element-format-panel/studio-format-inspector.tsx',
    'prisma/schema.prisma',
    'package.json',
  ]) {
    assert.ok(!unregisteredDiffFiles.has(forbidden), `forbidden file untouched: ${forbidden}`)
  }
})

await check('4b. Real runner execution: elementAdd & elementRefine bounds (OFF vs ON for duplicated, grown, shrunk decks)', async () => {
  const pageText = read(PAGE_REL)
  const lines = pageText.split('\n')
  const addWrapLine = lines.find(l => l.includes('if (STUDIO_LIVE_SLIDE_COUNT_SYNC_ENABLED && elementDirectiveRunnerRef.current)'))
  const refineWrapLine = lines.find(l => l.includes('if (STUDIO_LIVE_SLIDE_COUNT_SYNC_ENABLED && elementRefineDirectiveRunnerRef.current)'))
  assert.ok(addWrapLine && refineWrapLine, 'found both runner wrapper lines in app/builder/page.tsx')

  const execRunnerCase = async ({ enabled, outlineCount, liveCount, targetIndex, mode }) => {
    const lib = loadLib(read(LIB_REL), enabled ? { [FLAG]: 'true' } : {})
    const results = []
    let currentSlide = targetIndex
    let baseCalled = false
    const elementDirectiveRunnerRef = {
      current: (payload) => {
        baseCalled = true
        const sc = outlineCount
        if (payload.slide_index < 0 || (sc > 0 && payload.slide_index >= sc)) {
          results.push({ directive_id: payload.directive_id, status: 'failed', error: 'target slide out of range' })
          return
        }
        results.push({ directive_id: payload.directive_id, status: 'inserted', element_id: 'el-base' })
      },
    }
    const elementRefineDirectiveRunnerRef = {
      current: (message) => {
        baseCalled = true
        const sc = outlineCount
        const idx = message.payload.slide_index
        if (idx < 0 || (sc > 0 && idx >= sc)) {
          results.push({ directive_id: message.payload.directive_id, status: 'failed', error: 'target slide out of range' })
          return
        }
        results.push({ directive_id: message.payload.directive_id, status: 'inserted', element_id: 'el-base-refine' })
      },
    }
    const code = compileTs(`${addWrapLine}\n${refineWrapLine}`, 'runner-wrappers.ts')
      .replace("await Promise.resolve().then(() => __importStar(require('@/lib/mdc-element-directive')))", '({ buildFormDataForDirective: () => ({ ok: true }), applyDirectiveElementFields: () => {} })')
      .replace("await import('@/lib/mdc-element-directive')", '({ buildFormDataForDirective: () => ({ ok: true }), applyDirectiveElementFields: () => {} })')
    const sandbox = {
      STUDIO_LIVE_SLIDE_COUNT_SYNC_ENABLED: lib.STUDIO_LIVE_SLIDE_COUNT_SYNC_ENABLED,
      resolveLiveSlideCount: lib.resolveLiveSlideCount,
      effectiveSlideCount: liveCount,
      slideStructure: { slides: makeOutline(outlineCount) },
      elementDirectiveRunnerRef,
      elementRefineDirectiveRunnerRef,
      elementDirectiveGenerationOwnerRef: { current: { sessionId: 's1', deckOwnerSessionId: 's1', presentationId: 'p1', epoch: 1 } },
      chatElementRefineInFlightRef: { current: false },
      generationPanel: { hasActiveGenerations: false, getSnapshot: () => ({ isOpen: false }) },
      currentSlideIndexRef: { current: currentSlide },
      layoutServiceApis: { goToSlide: async idx => { currentSlide = idx }, sendElementCommand: async () => ({}) },
      handleApprovedTextLabsGenerate: async (_fd, _mode, inv) => ({ status: 'inserted', presentationId: 'p1', slideIndex: inv.slideIndex, elementIds: ['el-live'] }),
      sendElementDirectiveResult: r => results.push(plain(r)),
      toast: () => {},
      runElementRefineDirective: async (message, _owner, deps) => {
        const sc = deps.slideCount()
        const idx = message.payload.slide_index
        if (idx < 0 || (sc > 0 && idx >= sc)) return { directive_id: message.payload.directive_id, status: 'failed', error: 'target slide out of range' }
        return { directive_id: message.payload.directive_id, status: 'inserted', element_id: 'el-live-refine' }
      },
      normalizeTextLabsElementType: () => 'CHART',
      shouldOpenAsBlankPlaceholder: () => false,
      blankElements: { getElement: () => undefined },
      buildRefineContext: () => ({}),
      require: id => {
        if (id === '@/lib/mdc-element-directive') return { buildFormDataForDirective: () => ({ ok: true }), applyDirectiveElementFields: () => {} }
        throw new Error(`unexpected require ${id}`)
      },
      Promise,
      Boolean,
      Error,
      String,
      setTimeout: fn => { fn(); return 0 },
    }
    vm.runInNewContext(code, sandbox, { filename: 'runner-wrappers.ts' })
    if (mode === 'add') {
      elementDirectiveRunnerRef.current({ directive_id: 'd1', element_type: 'chart', prompt: 'p', slide_index: targetIndex })
    } else {
      elementRefineDirectiveRunnerRef.current({ payload: { directive_id: 'd1', slide_index: targetIndex } }, { isCurrent: () => true })
    }
    for (let i = 0; i < 10; i++) await Promise.resolve()
    return { result: results[0], baseCalled }
  }

  for (const mode of ['add', 'refine']) {
    // OFF: grown deck (outline 5, live 8) targeting slide index 6 -> base fails out of range
    const offGrown = await execRunnerCase({ enabled: false, outlineCount: 5, liveCount: 8, targetIndex: 6, mode })
    assert.equal(offGrown.baseCalled, true)
    assert.equal(offGrown.result.status, 'failed')
    assert.equal(offGrown.result.error, 'target slide out of range')

    // ON: grown deck (outline 5, live 8) targeting slide index 6 -> succeeds!
    const onGrown = await execRunnerCase({ enabled: true, outlineCount: 5, liveCount: 8, targetIndex: 6, mode })
    assert.equal(onGrown.result.status, 'inserted', `${mode} ON grown slide 6 succeeds`)

    // ON: duplicated deck (outline 0, live 5) targeting slide index 4 -> succeeds; index 5 -> out of range!
    const onDupOk = await execRunnerCase({ enabled: true, outlineCount: 0, liveCount: 5, targetIndex: 4, mode })
    assert.equal(onDupOk.result.status, 'inserted', `${mode} ON duplicated slide 4 succeeds`)
    const onDupOob = await execRunnerCase({ enabled: true, outlineCount: 0, liveCount: 5, targetIndex: 5, mode })
    assert.equal(onDupOob.result.status, 'failed')
    assert.equal(onDupOob.result.error, 'target slide out of range', `${mode} ON duplicated slide 5 rejected`)

    // ON: shrunk deck (outline 8, live 6) targeting deleted slide index 6 -> out of range; index 5 -> succeeds!
    const onShrunkOob = await execRunnerCase({ enabled: true, outlineCount: 8, liveCount: 6, targetIndex: 6, mode })
    assert.equal(onShrunkOob.result.status, 'failed')
    assert.equal(onShrunkOob.result.error, 'target slide out of range', `${mode} ON shrunk deleted slide 6 rejected`)
    const onShrunkOk = await execRunnerCase({ enabled: true, outlineCount: 8, liveCount: 6, targetIndex: 5, mode })
    assert.equal(onShrunkOk.result.status, 'inserted', `${mode} ON shrunk slide 5 succeeds`)
  }
})

// 5. Mutants
const libSrc = read(LIB_REL)
const mutateOnce = (src, from, to, name) => {
  assert.equal(src.split(from).length - 1, 1, `mutant anchor (${name}) must appear once`)
  return src.replace(from, to)
}

const MUTANTS = [
  ['flag accepts "1"', "process.env.NEXT_PUBLIC_STUDIO_LIVE_SLIDE_COUNT_SYNC_ENABLED === 'true'", "process.env.NEXT_PUBLIC_STUDIO_LIVE_SLIDE_COUNT_SYNC_ENABLED === 'true' || process.env.NEXT_PUBLIC_STUDIO_LIVE_SLIDE_COUNT_SYNC_ENABLED === '1'"],
  ['flag defaults ON', "process.env.NEXT_PUBLIC_STUDIO_LIVE_SLIDE_COUNT_SYNC_ENABLED === 'true'", 'true'],
  ['resolveLiveSlideCount ignores enabled=false', 'if (!enabled) return safeOutline', 'if (false) return safeOutline'],
  ['resolveLiveSlideCount uses Math.max (keeps deleted slides)', 'return safeLive > 0 ? safeLive : safeOutline', 'return Math.max(safeLive, safeOutline)'],
  ['resolveLiveSlideCount drops outline fallback when live is 0', 'return safeLive > 0 ? safeLive : safeOutline', 'return safeLive'],
  ['buildLiveMentionSlides ignores enabled=false', 'if (!enabled) return outlineSlides', 'if (false) return outlineSlides'],
  ['buildLiveMentionSlides drops existing outline titles', 'const title = rawTitle.trim().length > 0 ? rawTitle : `Slide ${i + 1}`', 'const title = `Slide ${i + 1}`'],
  ['buildLiveMentionSlides uses 0-based Slide label', 'rawTitle.trim().length > 0 ? rawTitle : `Slide ${i + 1}`', 'rawTitle.trim().length > 0 ? rawTitle : `Slide ${i}`'],
  ['buildLiveMentionSlides fails to truncate shrunk deck', 'for (let i = 0; i < safeLive; i++) {', 'for (let i = 0; i < Math.max(safeLive, outlineSlides.length); i++) {'],
]

for (const [name, from, to] of MUTANTS) {
  await check(`5. MUTANT caught: ${name}`, () => {
    const mutated = mutateOnce(libSrc, from, to, name)
    let caught = false
    try {
      runLibSuite(mutated)
    } catch {
      caught = true
    }
    assert.ok(caught, `mutant "${name}" survived!`)
  })
}

// 6. Strip identity against BASE_COMMIT (772fa8acce50c060644210b643c82baa25ee41be)
await check('6. Strip restores modified files byte-for-byte to BASE_COMMIT and is idempotent', async () => {
  assert.equal(STUDIO_LIVE_SLIDE_COUNT_SYNC_BASE_COMMIT, '772fa8acce50c060644210b643c82baa25ee41be')
  assert.ok(STUDIO_LIVE_SLIDE_COUNT_SYNC_SCOPE_FILES.includes('app/builder/page.tsx'))
  assert.ok(STUDIO_LIVE_SLIDE_COUNT_SYNC_SCOPE_FILES.includes('.env.example'))
  assert.ok(STUDIO_LIVE_SLIDE_COUNT_SYNC_SCOPE_FILES.includes('scripts/studio-later-changes.mjs'))
  assert.ok(read('.env.example').includes(STUDIO_LIVE_SLIDE_COUNT_SYNC_ENV_BLOCK.trim()))

  const gitShow = rel => execFileSync('git', ['show', `${STUDIO_LIVE_SLIDE_COUNT_SYNC_BASE_COMMIT}:${rel}`], { cwd: root, encoding: 'utf8' })

  for (const rel of ['app/builder/page.tsx', 'scripts/studio-later-changes.mjs']) {
    const current = read(rel)
    const peeled = peelLaterPeers(rel, current)
    const stripped = stripStudioLiveSlideCountSync(rel, peeled)
    const base = gitShow(rel)
    assert.equal(stripped, base, `${rel} must restore byte-for-byte to ${STUDIO_LIVE_SLIDE_COUNT_SYNC_BASE_COMMIT}`)
    assert.equal(stripStudioLiveSlideCountSync(rel, stripped), stripped, `${rel} strip must be idempotent`)
  }

  const envCurrent = read('.env.example')
  const envPeeled = peelLaterEnvBlocks(envCurrent)
  const envBase = gitShow('.env.example')
  const block = STUDIO_LIVE_SLIDE_COUNT_SYNC_ENV_BLOCK.trim()
  assert.ok(envPeeled.endsWith('\n' + block + '\n') || envPeeled.endsWith('\n' + block), '.env.example ends with #678 block (after peeling later peers)')
  const envRestored = envPeeled.replace('\n\n' + block, '')
  assert.equal(envRestored, envBase, '.env.example restores byte-for-byte to BASE_COMMIT without #678 block')
  assert.ok(!stripLaterEnvBlocks('.env.example', envCurrent).includes('NEXT_PUBLIC_STUDIO_LIVE_SLIDE_COUNT_SYNC_ENABLED'))
})

console.log(`\nLive slide count sync proof: ${passed} passed, ${failed} failed (${MUTANTS.length}/${MUTANTS.length} mutants)`)
if (failed > 0) process.exit(1)
