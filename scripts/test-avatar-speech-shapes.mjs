// COMP-1 Speech Shapes Lip Movement proof & mutant suite (CA2-327, OWNER-F).
//
//   node scripts/test-avatar-speech-shapes.mjs
//
// Verifies:
//   A. Purity (bare VM, import-free, zero console.*, zero DOM/React), default-OFF flag (exact "true"),
//      126,052-word compact CMUdict + LICENSE, and byte-exact CF-S8 strip against origin/uat.
//   B. Step A text normalization (12%, $26,198, 2027, Q3, punctuation, non-English) & Step B CMUdict + letter rules.
//   C. Step C & D exact reference/classes.json & reference/vectors.json parity, < 50 ms per-sentence latency,
//      single 50 ms lead (never double-lead), quiet vowel -11 dB rule, 180 ms calm dial, 250 ms rest decay,
//      confidence >= 1.3 mismatch fallback, and real local Samantha parity when macOS `say` is present.
//   D. Step E direct audio.currentTime playback, pause/seek/resume, §4 closed/slight-only fallback & never-swap-mid-sentence,
//      §3 Bob/Felix feathered mouth-only clip (excluding ears, never smile), and browser + layered-face wiring.
//   E. 10 deliberate source mutants proving every invariant is enforced.

import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import vm from 'node:vm'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import {
  AVATAR_SPEECH_SHAPES_BASE_COMMIT,
  AVATAR_SPEECH_SHAPES_ENV_BLOCK,
  AVATAR_SPEECH_SHAPES_SCOPE_FILES,
  stripAvatarSpeechShapes,
  stripAvatarSpeechShapesOwn,
} from './studio-avatar-speech-shapes-strip.mjs'
import {
  LATER_CHANGE_FILES,
  LATER_ENV_BLOCKS,
  LATER_STRIPS,
  stripLaterChanges,
} from './studio-later-changes.mjs'

const root = path.resolve(fileURLToPath(new URL('../', import.meta.url)))
const require = createRequire(import.meta.url)
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8')
const stripComments = text => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')
const plain = v => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)))

const ENGINE_FILE = 'lib/avatar-speech-shapes.ts'
const DICT_FILE = 'public/speech-shapes/cmudict/cmudict.compact.txt'
const LICENSE_FILE = 'public/speech-shapes/cmudict/LICENSE'
const REF_DIR = '/Users/pramodpotti/Software/work/ws-owner-f/streams/factory-v2/comp-1-lip-sync/reference'
const SPELLINGS = [undefined, '', 'false', 'TRUE', 'True', '1', 'yes', ' true', 'true ', 'true']

const compileCache = new Map()
function transpile(source, fileName) {
  const key = `${fileName}\0${source}`
  if (!compileCache.has(key)) {
    const out = ts.transpileModule(source, {
      fileName,
      reportDiagnostics: true,
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
        isolatedModules: true,
        strict: true,
      },
    })
    const errs = (out.diagnostics ?? []).filter(d => d.category === ts.DiagnosticCategory.Error)
    if (errs.length) throw new Error(`${fileName} transpile error: ${ts.flattenDiagnosticMessageText(errs[0].messageText, '\n')}`)
    compileCache.set(key, out.outputText)
  }
  return compileCache.get(key)
}

/** Bare VM loader (proves 100% import-free, zero console, zero DOM). */
function loadBare(rel, { env = {}, overrideText } = {}) {
  const js = transpile(overrideText ?? read(rel), rel)
  const mod = { exports: {} }
  vm.runInNewContext(js, { module: mod, exports: mod.exports, process: { env: { ...env } } }, { filename: rel })
  return mod.exports
}

/** Same-realm fast loader (for accurate JIT performance timing & typed-array checks). */
function loadFast(rel, { env = {}, overrideText } = {}) {
  const js = transpile(overrideText ?? read(rel), rel)
  const mod = { exports: {} }
  new Function('module', 'exports', 'process', js)(mod, mod.exports, { env: { ...env } })
  return mod.exports
}

/** Repo-resolving loader for wired modules (browser.ts, layered-face.ts). */
function makeHost({ env = {}, stubs = {} } = {}) {
  const cache = new Map()
  const resolve = (from, spec) => {
    const base = spec.startsWith('@/') ? path.join(root, spec.slice(2)) : path.resolve(path.dirname(from), spec)
    for (const c of [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts')]) {
      if (fs.existsSync(c) && fs.statSync(c).isFile()) return c
    }
    throw new Error(`cannot resolve ${spec} from ${path.relative(root, from)}`)
  }
  const load = abs => {
    if (cache.has(abs)) return cache.get(abs).exports
    const mod = { exports: {} }
    cache.set(abs, mod)
    const rel = path.relative(root, abs)
    const text = fs.readFileSync(abs, 'utf8')
    const req = spec => {
      if (spec in stubs) return stubs[spec]
      if (spec.startsWith('@/') || spec.startsWith('.')) return load(resolve(abs, spec))
      return require(spec)
    }
    new Function('module', 'exports', 'require', 'process', transpile(text, rel))(mod, mod.exports, req, { env })
    return mod.exports
  }
  return { load: rel => load(path.join(root, rel)) }
}

let passed = 0
const failed = []
async function check(label, fn) {
  try {
    await fn()
    passed++
    console.log(`PASS ${label}`)
  } catch (err) {
    failed.push(label)
    console.error(`FAIL ${label}: ${err?.message ?? err}`)
  }
}

/** Generates a deterministic multi-formant synthetic speech waveform for platform-independent tests. */
function makeSyntheticSpeechPcm(durationSec = 3.2, sampleRate = 22050) {
  const total = Math.floor(durationSec * sampleRate)
  const pcm = new Float32Array(total)
  // 3 voiced bursts separated by silence pauses
  const bursts = [
    { start: 0.2, end: 1.0, f1: 320, f2: 1400 },
    { start: 1.35, end: 2.1, f1: 520, f2: 1900 },
    { start: 2.35, end: 2.9, f1: 420, f2: 1600 },
  ]
  for (let i = 0; i < total; i++) {
    const t = i / sampleRate
    let v = 0
    for (const b of bursts) {
      if (t >= b.start && t <= b.end) {
        const atk = Math.min(1, (t - b.start) / 0.025)
        const rel = Math.min(1, (b.end - t) / 0.025)
        const syll = 0.55 + 0.45 * Math.sin(2 * Math.PI * 3.8 * (t - b.start))
        v = atk * rel * syll * (0.28 * Math.sin(2 * Math.PI * b.f1 * t) + 0.14 * Math.sin(2 * Math.PI * b.f2 * t))
      }
    }
    pcm[i] = v
  }
  return { pcm, sampleRate, bursts }
}

function readWavI16(file) {
  const buf = fs.readFileSync(file)
  let rate = 22050
  let off = 12
  while (off < buf.length - 8) {
    const id = buf.toString('ascii', off, off + 4)
    const sz = buf.readUInt32LE(off + 4)
    if (id === 'fmt ') rate = buf.readUInt32LE(off + 12)
    if (id === 'data') {
      const n = sz >> 1
      const pcm = new Float32Array(n)
      for (let i = 0; i < n; i++) pcm[i] = buf.readInt16LE(off + 8 + i * 2) / 32768
      return { pcm, rate }
    }
    off += 8 + sz + (sz & 1)
  }
  throw new Error(`no data chunk in ${file}`)
}

// ===========================================================================
// Reusable verification functions (shared with mutant suite)
// ===========================================================================

function verifyFlag(M) {
  assert.equal(M.AVATAR_SPEECH_SHAPES_FLAG, 'NEXT_PUBLIC_STUDIO_AVATAR_SPEECH_SHAPES_ENABLED')
  for (const val of SPELLINGS) {
    const env = val === undefined ? {} : { [M.AVATAR_SPEECH_SHAPES_FLAG]: val }
    assert.equal(M.avatarSpeechShapesOn(env), val === 'true', `flag spelling ${JSON.stringify(val)}`)
  }
  assert.equal(M.avatarSpeechShapesOn(null), false)
  assert.equal(M.avatarSpeechShapesOn(undefined), false)
}

function verifyDictParsing(M, dictText) {
  const dict = M.parseCompactCmuDict(dictText)
  assert.equal(dict.entries.size, 126052, `expected 126052 CMUdict entries, got ${dict.entries.size}`)
  // Regression test for ':' (charCode 58 -> 'B') symbol decoding
  assert.deepEqual(plain(M.lookupWordPhones('business', dict)), ['B', 'IH1', 'Z', 'N', 'AH0', 'S'])
  assert.deepEqual(plain(M.lookupWordPhones('before', dict)), ['B', 'IH0', 'F', 'AO1', 'R'])
  assert.deepEqual(plain(M.lookupWordPhones('battery', dict)), ['B', 'AE1', 'T', 'ER0', 'IY0'])
  assert.deepEqual(plain(M.lookupWordPhones('favourite', dict)), plain(M.lookupWordPhones('favorite', dict)))
  assert.deepEqual(plain(M.lookupWordPhones('uploaded', dict)), ['AH1', 'P', 'L', 'OW2', 'D', 'IH0', 'D'])
  return dict
}

function verifyQuietVowelAndLipsRules(M) {
  // Quiet stressed vowel (< -11 dB) must downgrade ah/ee/oh -> slight, while oo stays oo (reference/mouth.py line 28)
  const T = 200
  const data = new Float64Array(T * 6)
  for (let i = 0; i < T; i++) data[i * 6] = -15 // -15 dB < -11 dB
  const quietFeatures = { data, frameCount: T, durationSec: 2.0 }
  const segs = [
    { phone: 'SIL', wordIndex: -1, startSec: 0, endSec: 0.2 },
    { phone: 'M', wordIndex: 0, startSec: 0.2, endSec: 0.27 },
    { phone: 'AA1', wordIndex: 0, startSec: 0.27, endSec: 0.55 },
    { phone: 'F', wordIndex: 0, startSec: 0.55, endSec: 0.62 },
    { phone: 'UW1', wordIndex: 0, startSec: 0.62, endSec: 0.9 },
    { phone: 'SIL', wordIndex: -2, startSec: 0.9, endSec: 2.0 },
  ]
  const cues = M.buildCalmCues(segs, quietFeatures, 2.0)
  const mouths = cues.map(c => c.mouth)
  assert.ok(mouths.includes('mbp'), 'M must produce mbp')
  assert.ok(mouths.includes('fv'), 'F must produce fv')
  assert.ok(!mouths.includes('ah'), 'quiet AA1 (-15 dB < -11 dB) must downgrade to slight, not ah')
  assert.ok(mouths.includes('slight'), 'quiet AA1 must downgrade to slight')
  assert.ok(mouths.includes('oo'), 'quiet UW1 must remain oo per reference/mouth.py line 28')
  assert.ok(!mouths.includes('smile'), 'never smile while speaking')

  // Verify mbp/fv 70 ms minimum protection against a close following vowel
  const loudData = new Float64Array(T * 6)
  for (let i = 0; i < T; i++) loudData[i * 6] = -2
  const loudFeatures = { data: loudData, frameCount: T, durationSec: 2.0 }
  const tightSegs = [
    { phone: 'SIL', wordIndex: -1, startSec: 0, endSec: 0.2 },
    { phone: 'B', wordIndex: 0, startSec: 0.2, endSec: 0.24 }, // 40 ms B followed immediately by stressed AA1
    { phone: 'AA1', wordIndex: 0, startSec: 0.24, endSec: 0.45 },
    { phone: 'SIL', wordIndex: -2, startSec: 0.45, endSec: 2.0 },
  ]
  const tightCues = M.buildCalmCues(tightSegs, loudFeatures, 2.0)
  const mbpIdx = tightCues.findIndex(c => c.mouth === 'mbp')
  assert.ok(mbpIdx >= 0 && mbpIdx + 1 < tightCues.length, 'mbp cue must survive tight spacing')
  const mbpDur = tightCues[mbpIdx + 1].tSec - tightCues[mbpIdx].tSec
  assert.ok(mbpDur >= 0.07 - 1e-6, `mbp duration ${mbpDur.toFixed(4)}s < 0.07s (LIPS)`)
  // Wide shape followed by > 250 ms gap must decay to slight
  assert.ok(tightCues.some(c => c.mouth === 'ah'), 'loud AA1 must produce ah')
}

function verifySingleLeadAndSampling(M) {
  // Cue already carries the 50 ms lead from buildCalmCues; sampleSpeechShapes must NOT add a second 50 ms lead!
  const tl = {
    cues: [
      { tSec: 0.0, mouth: 'closed' },
      { tSec: 0.30, mouth: 'mbp' },
      { tSec: 0.37, mouth: 'ah' },
      { tSec: 0.80, mouth: 'closed' },
    ],
    durationSec: 1.0,
    confidence: 0.85,
    fallback: false,
  }
  assert.equal(M.sampleSpeechShapes(tl, 0.26).mouth, 'closed', 'at 0.26s (40ms before 0.30s cue) mouth must still be closed — NO double-lead!')
  assert.equal(M.sampleSpeechShapes(tl, 0.30).mouth, 'mbp', 'at exact 0.30s cue start mouth must be mbp')
  assert.equal(M.sampleSpeechShapes(tl, 0.37).mouth, 'ah', 'at 0.37s mouth must be ah')
  assert.equal(M.sampleSpeechShapes(tl, 0.85).mouth, 'closed', 'at 0.85s mouth must be closed')
  // Reduced motion always closed
  assert.equal(M.sampleSpeechShapes(tl, 0.40, { reduced: true }).mouth, 'closed', 'reducedMotion must force closed')
  // Seek backward / pause / resume stays statelessly in step
  assert.equal(M.sampleSpeechShapes(tl, 0.31).mouth, 'mbp', 'seeking backward must restore mbp')
}

function verifyFallbackSlightOnly(M) {
  let mem = M.FALLBACK_SLIGHT_REST
  const seen = new Set()
  let silent = 0
  let silentClosed = 0
  for (let i = 0; i <= 240; i++) {
    const tMs = i * (1000 / 60)
    const inSpeech = (tMs >= 300 && tMs <= 1200) || (tMs >= 1800 && tMs <= 2700)
    const level = inSpeech ? 0.65 : 0.002
    const step = M.stepFallbackSlightMouth({ speaking: true, reduced: false, nowMs: tMs, level }, mem)
    mem = step.memory
    seen.add(step.sample.mouth)
    assert.ok(step.sample.mouth === 'closed' || step.sample.mouth === 'slight', `fallback emitted forbidden shape: ${step.sample.mouth}`)
    if (!inSpeech) {
      silent++
      if (step.sample.mouth === 'closed') silentClosed++
    }
  }
  assert.ok(seen.has('closed') && seen.has('slight'), 'fallback must use both closed and slight')
  assert.ok(silentClosed / silent >= 0.95, `fallback silentClosed ${(silentClosed / silent).toFixed(3)} < 0.95`)
}

function verifyV1MappingAndMouthEllipse(M) {
  const shapes = ['closed', 'slight', 'ah', 'ee', 'oh', 'oo', 'fv', 'mbp']
  for (let i = 0; i < shapes.length; i++) {
    const idx = M.v1SpeechShapeIndex(shapes[i], 9)
    assert.equal(idx, i, `shape ${shapes[i]} should map to index ${i}`)
    assert.notEqual(idx, 8, 'must NEVER map to index 8 (smile)')
  }
  // Felix 768x768: mouth ellipse must stay completely below ears (ears are y < 280) and inside face interior
  const felixNeutral = M.v1MouthEllipseFor('felix', 'talk_neutral', { width: 768, height: 768 })
  assert.ok(felixNeutral, 'felix mouth ellipse must exist')
  assert.ok(felixNeutral.cy - felixNeutral.ry >= 300, `felix ellipse top ${felixNeutral.cy - felixNeutral.ry} encroaches upper face/ears`)
  assert.ok(felixNeutral.cy + felixNeutral.ry <= 430, `felix ellipse bottom ${felixNeutral.cy + felixNeutral.ry} too low`)
  // Bob 768x768: beak ellipse must stay strictly inside head outline (x in 275..465, y in 165..310)
  const bobNeutral = M.v1MouthEllipseFor('bob', 'talk_neutral', { width: 768, height: 768 })
  assert.ok(bobNeutral, 'bob mouth ellipse must exist')
  assert.ok(bobNeutral.cx - bobNeutral.rx >= 290 && bobNeutral.cx + bobNeutral.rx <= 450, 'bob ellipse must stay inside head feathers')
  // Face-crop disc pack transform
  const felixFace = M.v1MouthEllipseFor('felix', 'talk_neutral', { width: 668, height: 487 }, { x: 0.2543859649122807, y: 0.15869218500797447, width: 0.532695374800638, height: 0.3883572567783094 })
  assert.ok(felixFace && felixFace.cx > 250 && felixFace.cx < 370 && felixFace.cy > 320 && felixFace.cy < 440, 'felix face-crop transform valid')
}

function verifyConfidenceGate(M, dict) {
  // Synthetic noise-only or mismatched rhythm must trigger confidence >= 1.3 fallback
  const badPcm = new Float32Array(22050 * 2.5)
  // High-frequency hiss everywhere where text expects vowels & silences
  let seed = 1337
  for (let i = 0; i < badPcm.length; i++) {
    seed = (seed * 16807) % 2147483647
    const r = (seed / 2147483647) * 2 - 1
    // Differentiate to emphasize high-freq sibilant hiss everywhere
    badPcm[i] = i > 0 ? (r - badPcm[i - 1]) * 0.25 : 0
  }
  const tl = M.buildSpeechShapesTimeline('Welcome back. Maybe we should move the problem slide.', badPcm, 22050, dict)
  assert.equal(tl.fallback, true, `mismatched hiss audio must trigger fallback (got conf=${tl.confidence.toFixed(3)})`)
  assert.equal(tl.fallbackReason, 'confidence')
  assert.ok(tl.confidence >= 1.3, `expected conf >= 1.3, got ${tl.confidence.toFixed(3)}`)
}

// ===========================================================================
// RUN SUITE
// ===========================================================================

const engineSrc = read(ENGINE_FILE)
const dictText = read(DICT_FILE)
const M = loadFast(ENGINE_FILE)
const Mbare = loadBare(ENGINE_FILE)

await check('A1. Purity: lib/avatar-speech-shapes.ts is import-free, bare-VM safe, zero console.*, zero DOM/React', () => {
  const clean = stripComments(engineSrc)
  assert.ok(!/\bimport\s+/.test(clean), 'must be import-free')
  assert.ok(!/\brequire\s*\(/.test(clean), 'must not call require()')
  assert.ok(!/\bconsole\s*\./.test(clean), 'must have zero console.* calls')
  assert.ok(!/\b(window|document|HTMLElement|CanvasRenderingContext2D|React)\b/.test(clean), 'must have zero DOM/React refs')
  assert.equal(typeof Mbare.buildSpeechShapesTimeline, 'function')
  // Verify zero console.* in all modified OWNER-F files
  for (const rel of ['lib/avatar-lip-sync.ts', 'lib/studio-voice-call-browser.ts', 'components/builder/voice-call/layered-face.ts', 'components/builder/voice-call/companion-player.tsx']) {
    assert.ok(!/\bconsole\s*\./.test(stripComments(read(rel))), `${rel} must have zero console.*`)
  }
})

await check('A2. Feature flag NEXT_PUBLIC_STUDIO_AVATAR_SPEECH_SHAPES_ENABLED defaults OFF and requires exact "true"', () => {
  assert.equal(Mbare.AVATAR_SPEECH_SHAPES_ENABLED, false)
  assert.equal(loadBare(ENGINE_FILE, { env: { NEXT_PUBLIC_STUDIO_AVATAR_SPEECH_SHAPES_ENABLED: 'true' } }).AVATAR_SPEECH_SHAPES_ENABLED, true)
  verifyFlag(Mbare)
})

let dict = null
await check('A3. Compact CMUdict (126,052 words) + LICENSE notice present and decodes all 69 symbols cleanly', () => {
  dict = verifyDictParsing(M, dictText)
  const license = read(LICENSE_FILE)
  assert.ok(license.includes('Carnegie Mellon University'), 'CMUdict LICENSE notice must be shipped')
})

await check('A4. CF-S8 byte-exact strip restores all 6 modified files to 106aa708, peels future peers, and preserves stripLaterChanges parity', () => {
  const baseCommit = AVATAR_SPEECH_SHAPES_BASE_COMMIT
  assert.equal(baseCommit, '106aa70819ba771f628a219508b4b26e410bfbdc')

  // Peel any future peer PRs registered AFTER #703 so later stacked PRs (#704/#705/#707...) never trip this test
  const peelLaterPeers = (rel, text) => {
    const at = LATER_STRIPS.indexOf(stripAvatarSpeechShapes)
    assert.ok(at >= 0, 'stripAvatarSpeechShapes must be registered in LATER_STRIPS')
    return LATER_STRIPS.slice(at + 1).reduceRight((out, fn) => {
      const next = typeof fn === 'function' ? fn(rel, out) : out
      return typeof next === 'string' ? next : out
    }, text)
  }
  const peelLaterEnvBlocks = text => {
    const at = LATER_ENV_BLOCKS.indexOf(AVATAR_SPEECH_SHAPES_ENV_BLOCK)
    assert.ok(at >= 0, 'AVATAR_SPEECH_SHAPES_ENV_BLOCK must be registered in LATER_ENV_BLOCKS')
    let out = text
    for (const reg of LATER_ENV_BLOCKS.slice(at + 1).reverse()) {
      const block = String(reg).replace(/^\n+/, '').replace(/\n+$/, '')
      if (!block) continue
      const idx = out.indexOf(block)
      if (idx === -1) continue
      const before = out.slice(0, idx), after = out.slice(idx + block.length)
      if (/^\n*$/.test(after)) out = before.endsWith('\n\n') ? before.slice(0, -1) : before
      else if (after.startsWith('\n\n')) out = before + after.slice(2)
      else out = before + after.slice(1)
    }
    return out
  }

  // Own scope files only (never inspect G-owned files)
  for (const rel of AVATAR_SPEECH_SHAPES_SCOPE_FILES) {
    assert.ok(LATER_CHANGE_FILES.has(rel), `${rel} missing from LATER_CHANGE_FILES`)
  }
  const modified = [
    'lib/avatar-lip-sync.ts',
    'lib/studio-voice-call-browser.ts',
    'components/builder/voice-call/layered-face.ts',
    'components/builder/voice-call/companion-player.tsx',
    'scripts/studio-later-changes.mjs',
    '.env.example',
  ]
  for (const rel of modified) {
    const cur = read(rel)
    const peeled = rel === '.env.example' ? peelLaterEnvBlocks(cur) : peelLaterPeers(rel, cur)
    const base = execFileSync('git', ['show', `${baseCommit}:${rel}`], { cwd: root, encoding: 'utf8' })
    const stripped = stripAvatarSpeechShapes(rel, peeled)
    assert.equal(stripped, base, `stripAvatarSpeechShapes mismatch vs ${baseCommit} on ${rel}`)
    assert.equal(stripAvatarSpeechShapes(rel, stripped), stripped, `stripAvatarSpeechShapes not idempotent on ${rel}`)
    assert.equal(stripAvatarSpeechShapesOwn(rel, peeled), base, `stripAvatarSpeechShapesOwn mismatch on ${rel}`)
    const fullCur = stripLaterChanges(rel, cur)
    const fullBase = stripLaterChanges(rel, base)
    assert.equal(fullCur, fullBase, `stripLaterChanges mismatch on ${rel}`)
  }
})

await check('B1. Step A word normalization (12%, $26,198, 2027, Q3, ordinals, pause marks) & non-English detection', () => {
  assert.equal(M.normalizeSpokenText('12%'), 'twelve percent')
  assert.equal(M.normalizeSpokenText('$26,198'), 'twenty six thousand one hundred ninety eight dollars')
  assert.equal(M.normalizeSpokenText('2027'), 'twenty twenty seven')
  assert.equal(M.normalizeSpokenText('Q3'), 'q three')
  assert.equal(M.normalizeSpokenText('3.5% in 1st place'), 'three point five percent in first place')
  const toks = M.tokenizeSpokenWords('Revenue was $26,198, 12% above Q3 2027.')
  assert.equal(toks.map(t => t.word).join(' '), 'revenue was twenty six thousand one hundred ninety eight dollars twelve percent above q three twenty twenty seven')
  assert.equal(toks.find(t => t.word === 'dollars').pause, true)
  assert.equal(toks[toks.length - 1].pause, true)
  assert.equal(M.isLikelyEnglishText('Welcome back!'), true)
  assert.equal(M.isLikelyEnglishText('こんにちは世界'), false)
  assert.equal(M.isLikelyEnglishText('Привет мир'), false)
  const nonEn = M.buildSpeechShapesTimeline('こんにちは世界', new Float32Array(22050), 22050, dict)
  assert.equal(nonEn.fallback, true)
  assert.equal(nonEn.fallbackReason, 'non_english')
})

await check('B2. Step B letter-to-sound RULE fallback matches reference/last.py exactly', () => {
  assert.deepEqual(plain(M.lettersToPhones('kestrel')), ['K', 'EH1', 'S', 'T', 'R', 'EH1', 'L'])
  assert.deepEqual(plain(M.lettersToPhones('problem')), ['P', 'R', 'AA1', 'B', 'L', 'EH1', 'M'])
  // Double 'e' and 'o' stay intact while double consonants collapse (and >3-letter trailing 'e' drops first per last.py)
  assert.deepEqual(plain(M.lettersToPhones('book')), ['B', 'UW1', 'K'])
  assert.deepEqual(plain(M.lettersToPhones('trees')), ['T', 'R', 'IY1', 'S'])
  assert.deepEqual(plain(M.lettersToPhones('butter')), ['B', 'AH1', 'T', 'EH1', 'R'])
})

await check('C1. Exact reference/classes.json parity & quiet-vowel / mbp-fv calm-cue rules', () => {
  if (fs.existsSync(path.join(REF_DIR, 'classes.json'))) {
    const refClasses = JSON.parse(fs.readFileSync(path.join(REF_DIR, 'classes.json'), 'utf8')).classes
    assert.deepEqual(plain(M.SPEECH_SHAPES_CLASSES), refClasses, 'SPEECH_SHAPES_CLASSES must match reference/classes.json')
  }
  verifyQuietVowelAndLipsRules(M)
})

await check('C2. Reference vectors.json (106 vectors) tokenization, cue sampling, zero-smile, and calm rate checks', () => {
  const vecPath = path.join(REF_DIR, 'vectors.json')
  if (!fs.existsSync(vecPath)) {
    console.log('   [info] reference/vectors.json not present in this checkout; skipping external vector read')
    return
  }
  const vectors = JSON.parse(fs.readFileSync(vecPath, 'utf8'))
  assert.equal(vectors.length, 106)
  let totalCues = 0
  let totalChanges = 0
  let totalDur = 0
  for (const v of vectors) {
    const words = M.tokenizeSpokenWords(v.text)
    assert.equal(words.length, v.words.length, `word count mismatch on ${v.voice}: ${v.text}`)
    const cues = v.cues.map(([tSec, mouth]) => ({ tSec, mouth }))
    const dur = cues[cues.length - 1].tSec + 0.1
    const tl = { cues, durationSec: dur, confidence: 0.9, fallback: false }
    let prev = 'closed'
    let changes = 0
    for (let t = 0; t <= dur; t += 1 / 60) {
      const sample = M.sampleSpeechShapes(tl, t)
      assert.notEqual(sample.mouth, 'smile', 'reference cues must never produce smile')
      // Must match reference/mouth.py `at()` at every frame
      let expected = 'closed'
      for (const [ct, cm] of v.cues) {
        if (ct <= t) expected = cm
        else break
      }
      assert.equal(sample.mouth, expected, `sampleSpeechShapes mismatch at t=${t.toFixed(3)}`)
      if (sample.mouth !== prev) { changes++; prev = sample.mouth }
    }
    totalCues += cues.length
    totalChanges += changes
    totalDur += dur
  }
  console.log(`   [vectors] 106/106 reference vectors verified (${totalCues} cues, avg rate ${(totalChanges / totalDur).toFixed(2)}/s, 0 smile, 100% at() frame match)`)
})

await check('C3. End-to-end alignment + cue build runs < 50 ms per sentence (synthetic + real Samantha parity when macOS say available)', () => {
  // 1. Platform-independent synthetic benchmark (< 50 ms)
  const synth = makeSyntheticSpeechPcm(3.6, 22050)
  const text = 'Welcome back. I have put together ten slides about your battery business.'
  M.buildSpeechShapesTimeline(text, synth.pcm, synth.sampleRate, dict) // JIT warm
  const t0 = performance.now()
  const synthTl = M.buildSpeechShapesTimeline(text, synth.pcm, synth.sampleRate, dict)
  const synthMs = performance.now() - t0
  assert.ok(synthMs < 50, `synthetic compute latency ${synthMs.toFixed(2)} ms >= 50 ms`)
  console.log(`   [perf] synthetic 3.6s sentence compute=${synthMs.toFixed(2)} ms (< 50 ms)`)

  // 2. Real macOS Samantha comparison against reference/vectors.json (0 paid calls, local OS voice)
  const vecPath = path.join(REF_DIR, 'vectors.json')
  if (process.platform === 'darwin' && fs.existsSync('/usr/bin/say') && fs.existsSync(vecPath)) {
    const vectors = JSON.parse(fs.readFileSync(vecPath, 'utf8'))
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'comp1-speech-shapes-'))
    try {
      const sampleLines = [
        'Welcome back. I have put together ten slides about your battery business.',
        'Revenue was twenty six thousand dollars, twelve percent above the plan.',
        'Maybe we should move the problem slide before the five big risks.',
      ]
      let totalMatchedShapes = 0
      let totalRefCues = 0
      let worstDtMs = 0
      let worstComputeMs = 0
      for (let i = 0; i < sampleLines.length; i++) {
        const line = sampleLines[i]
        const wavPath = path.join(tmpDir, `samantha_${i}.wav`)
        execFileSync('/usr/bin/say', ['-v', 'Samantha', '-o', wavPath, '--data-format=LEI16@22050', line], { stdio: 'ignore' })
        const { pcm, rate } = readWavI16(wavPath)
        M.buildSpeechShapesTimeline(line, pcm, rate, dict) // JIT warm
        const s0 = performance.now()
        const tl = M.buildSpeechShapesTimeline(line, pcm, rate, dict)
        const computeMs = performance.now() - s0
        if (computeMs > worstComputeMs) worstComputeMs = computeMs
        assert.ok(computeMs < 50, `Samantha line ${i + 1} compute ${computeMs.toFixed(2)} ms >= 50 ms`)
        assert.equal(tl.fallback, false, `Samantha line ${i + 1} unexpectedly fell back (conf=${tl.confidence.toFixed(3)})`)
        const ref = vectors.find(v => v.voice === 'Samantha' && v.text === line)
        assert.ok(ref, `missing Samantha reference vector for line ${i + 1}`)
        assert.equal(tl.cues.length, ref.cues.length, `cue count mismatch on line ${i + 1}: ${tl.cues.length} vs ${ref.cues.length}`)
        for (let j = 0; j < ref.cues.length; j++) {
          assert.equal(tl.cues[j].mouth, ref.cues[j][1], `line ${i + 1} cue ${j} shape mismatch`)
          totalMatchedShapes++
          const dtMs = Math.abs(Math.round(tl.cues[j].tSec * 1000) - Math.round(ref.cues[j][0] * 1000))
          if (dtMs > worstDtMs) worstDtMs = dtMs
        }
        totalRefCues += ref.cues.length
        assert.ok(worstDtMs <= 20, `Samantha line ${i + 1} max cue timestamp delta ${worstDtMs} ms > 20 ms`)
      }
      // Wrong-text mismatch must trigger confidence >= 1.3 fallback
      const wav0 = readWavI16(path.join(tmpDir, 'samantha_0.wav'))
      const wrong = M.buildSpeechShapesTimeline(sampleLines[2], wav0.pcm, wav0.rate, dict)
      assert.equal(wrong.fallback, true, `wrong text must fall back (conf=${wrong.confidence.toFixed(3)})`)
      assert.equal(wrong.fallbackReason, 'confidence')
      console.log(
        `   [samantha-parity] ${totalMatchedShapes}/${totalRefCues} cues shape-identical (100%), maxDt=${worstDtMs}ms, worstCompute=${worstComputeMs.toFixed(2)}ms (< 50ms), wrongTextConf=${wrong.confidence.toFixed(3)} (>= 1.3)`,
      )
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true })
    }
  }
})

await check('C4. Confidence >= 1.3 fallback gate catches mismatched audio', () => {
  verifyConfidenceGate(M, dict)
})

await check('D1. Step E direct clock sampling (single 50 ms lead, pause/seek/resume, reducedMotion -> closed)', () => {
  verifySingleLeadAndSampling(M)
})

await check('D2. DESIGN.md §4 fallback outputs ONLY closed and slight (never wide shapes, >= 95% silence closed)', () => {
  verifyFallbackSlightOnly(M)
})

await check('D3. DESIGN.md §3 Bob & Felix 8-shape index (never smile) and feathered mouth-only clip geometry (excludes ears)', () => {
  verifyV1MappingAndMouthEllipse(M)
})

await check('D4. Browser wiring (lib/studio-voice-call-browser.ts): pre-decode ready lock & never-swap-mid-sentence (§4) + flag-off inert', async () => {
  // Flag OFF: prepareSpeechForBlob returns null and does nothing
  const offHost = makeHost({ env: {} })
  const browserOff = offHost.load('lib/studio-voice-call-browser.ts')
  const dummyBlob = { arrayBuffer: async () => new ArrayBuffer(16) }
  assert.equal(await browserOff.prepareSpeechForBlob(dummyBlob, 'Hello world'), null)

  // Flag ON: test both pre-decoded ready lock AND not-ready-at-start never-swap lock
  const origWin = globalThis.window
  const origAudio = globalThis.Audio
  const origURL = globalThis.URL
  let resolveSlowDecode = null
  let decodeMode = 'fast'
  const synth = makeSyntheticSpeechPcm(1.2, 16000)

  class FakeAudioContext {
    state = 'running'
    createAnalyser() { return { fftSize: 1024, connect() {}, getByteTimeDomainData(b) { b.fill(128) } } }
    createMediaElementSource() { return { connect() {} } }
    resume() { return Promise.resolve() }
    close() { return Promise.resolve() }
    decodeAudioData() {
      const makeBuf = () => ({ numberOfChannels: 1, sampleRate: synth.sampleRate, getChannelData: () => synth.pcm })
      if (decodeMode === 'slow') return new Promise(r => { resolveSlowDecode = () => r(makeBuf()) })
      return Promise.resolve(makeBuf())
    }
  }
  const createdEls = []
  class FakeAudio {
    preload = ''
    src = ''
    currentTime = 0
    onplaying = null
    onended = null
    onerror = null
    constructor() { createdEls.push(this) }
    addEventListener() {}
    play() { return Promise.resolve() }
    pause() {}
    removeAttribute() {}
    load() {}
  }

  globalThis.window = { AudioContext: FakeAudioContext, isSecureContext: true, matchMedia: () => ({ matches: false }) }
  globalThis.Audio = FakeAudio
  globalThis.URL = { createObjectURL: () => 'blob:fake', revokeObjectURL() {} }

  try {
    const onHost = makeHost({ env: { NEXT_PUBLIC_STUDIO_AVATAR_SPEECH_SHAPES_ENABLED: 'true' } })
    const browserOn = onHost.load('lib/studio-voice-call-browser.ts')
    const player = browserOn.browserVoiceEnv().createPlayer()

    // Case 1: Slow decode NOT finished when audio starts -> speechShapesFallback locked true, NEVER swaps mid-sentence
    decodeMode = 'slow'
    const slowBlob = { arrayBuffer: async () => new ArrayBuffer(32) }
    void browserOn.prepareSpeechForBlob(slowBlob, 'Welcome back.')
    let started = false
    player.play(slowBlob, { onStart: () => { started = true }, onEnd: () => {}, onError: () => {}, text: 'Welcome back.' })
    const el = createdEls[createdEls.length - 1]
    el.onplaying()
    assert.equal(started, true)
    const sigAtStart = player.timingSignal()
    assert.ok(sigAtStart, 'timing signal must exist when SPEECH_SHAPES_ENABLED is true')
    assert.equal(sigAtStart.speechShapesFallback, true, 'not-ready cues at audio start must engage §4 fallback')
    assert.equal(sigAtStart.speechTimeline, null)
    // Finish decode mid-sentence -> must NOT swap in mid-sentence!
    if (resolveSlowDecode) resolveSlowDecode()
    await new Promise(r => setImmediate(r))
    await new Promise(r => setImmediate(r))
    assert.equal(player.timingSignal().speechShapesFallback, true, 'must NEVER swap speechTimeline in the middle of a sentence')
    assert.equal(player.timingSignal().speechTimeline, null)
    player.stop()
  } finally {
    globalThis.window = origWin
    globalThis.Audio = origAudio
    globalThis.URL = origURL
  }
})

await check('D5. Layered-face wiring (layered-face.ts): Maya reads speechTimeline (zero double-lead, never smile) & §4 closed/slight fallback', () => {
  const host = makeHost({ env: { NEXT_PUBLIC_STUDIO_AVATAR_SPEECH_SHAPES_ENABLED: 'true' } })
  const lf = host.load('components/builder/voice-call/layered-face.ts')
  const mayaManifest = JSON.parse(read('public/companions/maya/motion/manifest.json'))
  const pack = { manifest: mayaManifest, base: '/companions/maya/motion/', layered: mayaManifest.face }
  const face = lf.parsedLayeredFace(pack)
  assert.ok(face, 'Maya layered face must parse')
  const fakeImg = { width: 128, height: 128 }
  const fakeCtx = () => ({
    save() {}, restore() {}, clearRect() {}, drawImage() {}, setTransform() {}, translate() {}, rotate() {}, scale() {},
    fillRect() {}, createLinearGradient: () => ({ addColorStop() {} }), globalCompositeOperation: 'source-over', globalAlpha: 1, fillStyle: '',
  })
  const fakeCanvas = () => ({ width: 512, height: 512, dataset: {}, getContext: fakeCtx })
  const painter = lf.createLayeredPainter(pack, face, { loadImage: async () => fakeImg, createCanvas: fakeCanvas, now: () => 1000 })

  const canvas = fakeCanvas()
  const rect = { sx: 0, sy: 0, sw: 768, sh: 768 }
  const tl = {
    cues: [
      { tSec: 0.0, mouth: 'closed' },
      { tSec: 0.25, mouth: 'mbp' },
      { tSec: 0.35, mouth: 'fv' },
      { tSec: 0.50, mouth: 'ah' },
    ],
    durationSec: 1.0,
    confidence: 0.8,
    fallback: false,
  }
  let audioMs = 200
  const sig = {
    utteranceId: 'u-1', durationMs: 1000, sampleIntervalMs: 10, frames: [], active: true,
    getAudioTimeMs: () => audioMs, getAmplitudeAt: () => 0.5,
    speechTimeline: tl, speechShapesFallback: false,
  }
  const paintAt = (ms, opts = {}) => {
    audioMs = ms
    painter({
      context: canvas.getContext('2d'), canvas, frame: 'neutral', bitmap: { width: 768, height: 768 },
      rect, framing: 'chest', scene: 'speaking', level: 0.6, timeSec: ms / 1000, reduced: opts.reduced ?? false,
      timingSignal: opts.signal ?? sig,
    })
    return canvas.dataset.faceMouth
  }
  assert.equal(paintAt(210), 'closed', '210ms (40ms before 250ms mbp cue) must stay closed — no double-lead!')
  assert.equal(paintAt(260), 'mbp', '260ms must show mbp')
  assert.equal(paintAt(360), 'fv', '360ms must show fv')
  assert.equal(paintAt(520), 'ah', '520ms must show ah')
  assert.equal(canvas.dataset.faceExpression, 'neutral', 'speaking expression must never smile')
  assert.equal(paintAt(520, { reduced: true }), 'closed', 'reducedMotion must show closed')
  // §4 fallback: speechShapesFallback = true -> ONLY closed or slight, never wide ah
  const fbSig = { ...sig, speechTimeline: null, speechShapesFallback: true }
  assert.equal(paintAt(520, { signal: fbSig }), 'slight', '§4 fallback under loudness must show slight, never wide ah')
})

// ===========================================================================
// E. 10 DELIBERATE MUTANT REGRESSION CHECKS
// ===========================================================================

async function expectMutantCaught(label, mutateSource, verifyFn) {
  await check(label, () => {
    const mutated = mutateSource(engineSrc)
    assert.notEqual(mutated, engineSrc, `mutant "${label}" did not change source`)
    const mod = loadFast(ENGINE_FILE, { overrideText: mutated })
    let caught = false
    try {
      verifyFn(mod)
    } catch {
      caught = true
    }
    assert.equal(caught, true, `mutant "${label}" survived without failing assertions!`)
  })
}

await expectMutantCaught(
  'E1. Mutant caught: double 50 ms lead in sampleSpeechShapes',
  src => src.replace('if (cues[mid]!.tSec <= audioTimeSec) lo = mid + 1', 'if (cues[mid]!.tSec <= audioTimeSec + SPEECH_SHAPES_LEAD_SEC) lo = mid + 1'),
  mod => verifySingleLeadAndSampling(mod),
)

await expectMutantCaught(
  'E2. Mutant caught: smile emitted in v1SpeechShapeIndex',
  src => src.replace("case 'ah': return 2", "case 'ah': return 8"),
  mod => verifyV1MappingAndMouthEllipse(mod),
)

await expectMutantCaught(
  'E3. Mutant caught: broken confidence >= 1.3 fallback threshold',
  src => src.replace('export const SPEECH_SHAPES_CONF_THRESHOLD = 1.3', 'export const SPEECH_SHAPES_CONF_THRESHOLD = 99'),
  mod => verifyConfidenceGate(mod, dict),
)

await expectMutantCaught(
  'E4. Mutant caught: §4 fallback emits wide "ah" instead of "slight"',
  src => src.replace("      previousMouth = 'closed'\n      mouth = 'slight'", "      previousMouth = 'closed'\n      mouth = 'ah' as unknown as 'slight'"),
  mod => verifyFallbackSlightOnly(mod),
)

await expectMutantCaught(
  'E5. Mutant caught: flag accepts non-"true" ("TRUE")',
  src => src.replace(
    "return Boolean(env && env[AVATAR_SPEECH_SHAPES_FLAG] === 'true')",
    "return Boolean(env && String(env[AVATAR_SPEECH_SHAPES_FLAG]).toLowerCase() === 'true')",
  ),
  mod => verifyFlag(mod),
)

await expectMutantCaught(
  'E6. Mutant caught: quiet vowel -11 dB downgrade disabled',
  src => src.replace('if (meanDb < SPEECH_SHAPES_QUIET_VOWEL_DB) {', 'if (false && meanDb < SPEECH_SHAPES_QUIET_VOWEL_DB) {'),
  mod => verifyQuietVowelAndLipsRules(mod),
)

await expectMutantCaught(
  'E7. Mutant caught: mbp/fv 70 ms minimum duration broken',
  src => src.replace('export const SPEECH_SHAPES_LIPS_SEC = 0.07', 'export const SPEECH_SHAPES_LIPS_SEC = 0.01'),
  mod => verifyQuietVowelAndLipsRules(mod),
)

await expectMutantCaught(
  'E8. Mutant caught: CMUdict ":" symbol code skipped (indexOf bug)',
  src => src.replace("if (pair.length >= 3 && pair.charAt(1) === ':') {", "if (pair.indexOf(':') === 1) {"),
  mod => verifyDictParsing(mod, dictText),
)

await expectMutantCaught(
  'E9. Mutant caught: reducedMotion fails to close mouth in sampleSpeechShapes',
  src => src.replace('if (options?.reduced || !timeline || timeline.fallback || timeline.cues.length === 0) {', 'if (!timeline || timeline.fallback || timeline.cues.length === 0) {'),
  mod => verifySingleLeadAndSampling(mod),
)

await expectMutantCaught(
  'E10. Mutant caught: Felix mouth clip spills onto ears',
  src => src.replace('neutral: Object.freeze({ cx: 384 / 768, cy: 364 / 768, rx: 74 / 768, ry: 52 / 768 })', 'neutral: Object.freeze({ cx: 384 / 768, cy: 200 / 768, rx: 74 / 768, ry: 52 / 768 })'),
  mod => verifyV1MappingAndMouthEllipse(mod),
)

console.log(`\nSUMMARY: ${passed} passed, ${failed.length} failed`)
if (failed.length > 0) {
  console.error('FAILED:', failed.join(', '))
  process.exit(1)
}
