// Offline proof + mutation suite for OWNER-G voice call top-row 420px End call overflow fix.
// Plain node, zero network, zero disk mutations.

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import React from 'react'
import * as jsxRuntime from 'react/jsx-runtime'
import { renderToStaticMarkup } from 'react-dom/server'
import ts from 'typescript'

import {
  STUDIO_VOICE_BAR_END_CALL_FIT_BASE_COMMIT,
  STUDIO_VOICE_BAR_END_CALL_FIT_REGISTRY_LINES,
  STUDIO_VOICE_BAR_END_CALL_FIT_SCOPE_FILES,
  stripStudioVoiceBarEndCallFit,
} from './studio-voice-bar-end-call-fit-strip.mjs'
import {
  LATER_CHANGE_FILES,
  LATER_STRIPS,
  stripLaterChanges,
} from './studio-later-changes.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8')
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 })

const CSS_REL = 'components/builder/voice-call/voice-call.css'
const STAGE_REL = 'components/builder/voice-call/voice-call-stage.tsx'
const GUARD_SEL = '[data-studio-voice-call="stage"] .studio-voice-top:has([data-studio-voice-profile-select="true"])'

function extractFixBlock(css) {
  const marker = '/* VOICE-BAR-END-CALL-FIT:'
  const idx = css.indexOf(marker)
  assert.ok(idx >= 0, 'voice-call.css must contain VOICE-BAR-END-CALL-FIT block')
  return css.slice(idx)
}

function runCssInvariants(cssSrc = read(CSS_REL)) {
  const block = extractFixBlock(cssSrc)
  // 1. No object-fit cover/fill or global selectors anywhere in voice-call.css
  assert.equal(/object-fit:\s*(fill|cover)/.test(cssSrc), false, 'voice-call.css must never use object-fit cover/fill')
  assert.equal(/(^|\n)(html|body|button|\*)\b/.test(cssSrc), false, 'voice-call.css must never define global selectors')

  // 2. Every rule line in the fix block is strictly keyed to [data-studio-voice-call="stage"] .studio-voice-top:has([data-studio-voice-profile-select="true"])
  const ruleLines = block
    .split('\n')
    .map(l => l.trim())
    .filter(l => l.length > 0 && !l.startsWith('/*') && !l.startsWith('@media') && l !== '}')
  assert.ok(ruleLines.length >= 9, `expected >= 9 scoped rules in fix block, got ${ruleLines.length}`)
  for (const line of ruleLines) {
    const braceAt = line.indexOf('{')
    assert.ok(braceAt > 0, `single-line CSS rule expected: ${line}`)
    const sel = line.slice(0, braceAt).trim()
    for (const part of sel.split(',')) {
      assert.ok(
        part.includes(GUARD_SEL),
        `every rule must be strictly guarded by ${GUARD_SEL} so voice-picker-OFF stays 100% unchanged: ${part}`,
      )
    }
  }

  // 3. Exact flex-wrap + shrinking + touch-target + overflow rules
  const topRule = ruleLines.find(l => l.startsWith(`${GUARD_SEL} {`))
  assert.ok(topRule, 'must style .studio-voice-top container directly')
  assert.ok(/flex-wrap:\s*wrap/.test(topRule), '.studio-voice-top must allow flex-wrap: wrap')
  assert.ok(/max-width:\s*100%/.test(topRule), '.studio-voice-top must cap max-width: 100%')
  assert.ok(/box-sizing:\s*border-box/.test(topRule), '.studio-voice-top must use border-box')
  const padMatch = topRule.match(/padding:\s*(\d+)px\s+(\d+)px/)
  assert.ok(padMatch && Number(padMatch[2]) <= 10, '.studio-voice-top horizontal padding tightened to <= 10px')

  const toolsRule = ruleLines.find(l => l.startsWith(`${GUARD_SEL} .studio-voice-tools {`))
  assert.ok(toolsRule, 'must style .studio-voice-tools')
  assert.ok(/flex:\s*1 1 auto/.test(toolsRule), '.studio-voice-tools must allow flexible wrapping (flex: 1 1 auto)')
  assert.ok(/min-width:\s*0/.test(toolsRule), '.studio-voice-tools must set min-width: 0')
  assert.ok(/max-width:\s*100%/.test(toolsRule), '.studio-voice-tools must set max-width: 100%')
  assert.ok(/flex-wrap:\s*wrap/.test(toolsRule), '.studio-voice-tools must set flex-wrap: wrap')
  assert.ok(/justify-content:\s*flex-end/.test(toolsRule), '.studio-voice-tools keeps right alignment')
  const toolsGapMatch = toolsRule.match(/gap:\s*(\d+)px/)
  assert.ok(toolsGapMatch && Number(toolsGapMatch[1]) <= 4, '.studio-voice-tools gap tightened to <= 4px')

  const iconRule = ruleLines.find(l => l.startsWith(`${GUARD_SEL} .studio-voice-icon {`) && l.includes('flex:'))
  assert.ok(iconRule, 'must style .studio-voice-icon (including End call)')
  const iconW = Number(iconRule.match(/width:\s*(\d+)px/)?.[1] ?? 0)
  const iconH = Number(iconRule.match(/height:\s*(\d+)px/)?.[1] ?? 0)
  assert.ok(iconW >= 32 && iconW <= 34, `desktop icon touch target width must be 32..34px, got ${iconW}`)
  assert.ok(iconH >= 32 && iconH <= 34, `desktop icon touch target height must be 32..34px, got ${iconH}`)
  assert.ok(/flex:\s*0 0 auto/.test(iconRule), 'icon buttons (Stop, Mute, End call) must never shrink (flex: 0 0 auto)')

  const charRule = ruleLines.find(l => l.startsWith(`${GUARD_SEL} [data-studio-voice-character] {`))
  assert.ok(charRule, 'must cap companion character pill width')
  const charMax = Number(charRule.match(/max-width:\s*(\d+)px/)?.[1] ?? 999)
  assert.ok(charMax <= 128 && charMax >= 84, `character pill max-width must be 84..128px, got ${charMax}`)
  assert.ok(/overflow:\s*hidden/.test(charRule) && /text-overflow:\s*ellipsis/.test(charRule), 'character pill truncates long custom names cleanly')

  const selectRule = ruleLines.find(l => l.startsWith(`${GUARD_SEL} [data-studio-voice-profile-select="true"] {`))
  assert.ok(selectRule, 'must cap voice picker select width')
  const selMax = Number(selectRule.match(/max-width:\s*(\d+)px/)?.[1] ?? 999)
  assert.ok(selMax <= 100 && selMax >= 72, `voice select max-width must be 72..100px, got ${selMax}`)

  // 4. Phone (@media (max-width: 767px)) keeps >= 36px touch targets while preserving flex-wrap
  const phoneBlockMatch = block.match(/@media\s*\(max-width:\s*767px\)\s*\{([\s\S]*?)\}/)
  assert.ok(phoneBlockMatch, 'must include @media (max-width: 767px) touch-target rule')
  const phoneIconW = Number(phoneBlockMatch[1].match(/\.studio-voice-icon\s*\{\s*width:\s*(\d+)px/)?.[1] ?? 0)
  assert.ok(phoneIconW >= 36, `phone icon touch target must be >= 36px, got ${phoneIconW}`)

  // 5. Exact 420px single-row arithmetic budget check for standard stock companion ("Your turn" + "Felix" + "Andrew" + 3 icons)
  const padX = Number(padMatch[2])
  const toolGap = Number(toolsGapMatch[1])
  const colGap = Number(topRule.match(/column-gap:\s*(\d+)px/)?.[1] ?? 8)
  const estimatedRowWidth =
    2 * padX +
    84 + // "Your turn" chip with tightened padding
    colGap +
    90 + // "Felix" + Repeat icon + 3 dots
    80 + // "Andrew" select
    3 * iconW + // Stop + Mute + End call
    4 * toolGap
  assert.ok(
    estimatedRowWidth <= 420,
    `420px single-row budget exceeded: ${estimatedRowWidth}px > 420px`,
  )

  // 6. Existing fullbleed light/dark contrast rules remain untouched
  assert.ok(cssSrc.includes('.dark [data-studio-voice-call="stage"][data-studio-voice-fullbleed="true"] .studio-voice-end'), 'preserves dark-mode End call contrast rule')
}

function compileTs(source, fileName) {
  const out = ts.transpileModule(source, {
    fileName,
    reportDiagnostics: true,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
      isolatedModules: true,
    },
  })
  const errors = (out.diagnostics ?? []).filter(d => d.category === ts.DiagnosticCategory.Error)
  assert.equal(errors.length, 0, `${fileName} transpile errors: ${errors.map(e => e.messageText).join('; ')}`)
  return out.outputText
}

function loadBare(source, fileName, { env = {}, stubs = {} } = {}) {
  const mod = { exports: {} }
  const sandbox = {
    module: mod,
    exports: mod.exports,
    require: spec => {
      if (spec in stubs) return stubs[spec]
      throw new Error(`Unexpected import ${spec} in ${fileName}`)
    },
    process: { env: { ...env } },
    Math,
    Number,
    String,
    Object,
    Array,
    Set,
    Map,
    Date,
    RegExp,
    Error,
    JSON,
    Promise,
    encodeURIComponent,
    decodeURIComponent,
  }
  sandbox.globalThis = sandbox
  vm.runInNewContext(compileTs(source, fileName), sandbox, { filename: fileName })
  return mod.exports
}

function runStageDomStructureCheck() {
  const icons = new Proxy({}, { get: (_t, key) => () => React.createElement('span', { 'data-icon': String(key) }) })
  const renderStage = env => {
    const profileMod = loadBare(read('lib/studio-voice-presenter-profile.ts'), 'lib/studio-voice-presenter-profile.ts', { env })
    if (env.NEXT_PUBLIC_STUDIO_VOICE_PRESENTER_PROFILE_ENABLED === 'true') {
      profileMod.setVoiceStageProfileBinding({
        voiceId: 'andrew',
        voiceChoices: [
          { id: 'andrew', label: 'Andrew' },
          { id: 'ava', label: 'Ava' },
          { id: 'alloy', label: 'Alloy' },
        ],
        onSelectVoice: () => {},
      })
    }
    const timingMod = loadBare(read('lib/studio-voice-timing.ts'), 'lib/studio-voice-timing.ts', { env })
    const uiMod = loadBare(read('lib/studio-voice-call-ui.ts'), 'lib/studio-voice-call-ui.ts', { env })
    const myMod = loadBare(read('lib/studio-my-companions.ts'), 'lib/studio-my-companions.ts', { env })
    const stageMod = loadBare(read(STAGE_REL), STAGE_REL, {
      env,
      stubs: {
        react: React,
        'react/jsx-runtime': jsxRuntime,
        'react-dom': { createPortal: child => child },
        'lucide-react': icons,
        './voice-call.css': {},
        './companion-player': { CompanionPlayer: () => React.createElement('div', { 'data-player': 'stub' }) },
        '@/lib/studio-voice-call-ui': uiMod,
        '@/lib/studio-voice-presenter-profile': profileMod,
        '@/lib/studio-voice-timing': timingMod,
        '@/lib/studio-my-companions': myMod,
      },
    })
    return renderToStaticMarkup(
      React.createElement(stageMod.VoiceCallStage, {
        snapshot: {
          active: true,
          starting: false,
          mode: 'video',
          scene: 'idle',
          chip: 'Your turn',
          dance: false,
          muted: false,
          holding: false,
          latched: false,
          reducedMotion: false,
          progress: null,
          caption: null,
          notice: null,
          transcript: [],
          controls: { stop: true, mute: true, end: true, talk: true },
        },
        pack: 'felix',
        choices: ['felix', 'bob', 'maya'],
        onChooseCompanion: () => {},
        getLevel: () => 0,
        onTalkPress: () => {},
        onTalkRelease: () => {},
        onStop: () => {},
        onMute: () => {},
        onEnd: () => {},
        onRetry: () => {},
        onDismissNotice: () => {},
      }),
    )
  }

  const onHtml = renderStage({
    NEXT_PUBLIC_STUDIO_VOICE_PRESENTER_PROFILE_ENABLED: 'true',
    NEXT_PUBLIC_STUDIO_AVATAR_CLAY_SETTING_ENABLED: 'true',
  })
  assert.ok(onHtml.includes('data-studio-voice-call="stage"'), 'ON: stage root attribute present')
  assert.ok(onHtml.includes('class="studio-voice-top"'), 'ON: top bar present')
  assert.ok(onHtml.includes('class="studio-voice-tools"'), 'ON: tools group present')
  assert.ok(onHtml.includes('data-studio-voice-profile-select="true"'), 'ON: voice picker select present (activates :has guard)')
  assert.ok(onHtml.includes('data-studio-voice-character="felix"'), 'ON: companion picker present')
  assert.ok(onHtml.includes('studio-voice-icon studio-voice-end') && onHtml.includes('aria-label="End call"'), 'ON: End call button present')

  const offHtml = renderStage({})
  assert.equal(offHtml.includes('data-studio-voice-profile-select="true"'), false, 'OFF: voice picker absent (:has guard does not fire)')
  assert.ok(offHtml.includes('studio-voice-icon studio-voice-end'), 'OFF: End call button present')
}

const baseLaterChangesSrc = git('show', `${STUDIO_VOICE_BAR_END_CALL_FIT_BASE_COMMIT}:scripts/studio-later-changes.mjs`)
const baseStripsStart = baseLaterChangesSrc.indexOf('export const LATER_STRIPS = [')
const baseStripsEnd = baseLaterChangesSrc.indexOf('// one line per later change, above this comment', baseStripsStart)
const BASE_STRIP_COUNT = (baseLaterChangesSrc.slice(baseStripsStart, baseStripsEnd).match(/await import\(/g) ?? []).length

function stripPeersAfter(rel, text) {
  const idx = LATER_STRIPS.indexOf(stripStudioVoiceBarEndCallFit)
  return idx === -1 ? text : LATER_STRIPS.slice(idx + 1).reduceRight((out, s) => s(rel, out) ?? out, text)
}

function stripPeersBetweenBaseAndSelf(rel, text) {
  const idx = LATER_STRIPS.indexOf(stripStudioVoiceBarEndCallFit)
  if (idx <= BASE_STRIP_COUNT) return text
  return LATER_STRIPS.slice(BASE_STRIP_COUNT, idx).reduceRight((out, s) => s(rel, out) ?? out, text)
}

function stripAllPeersSinceBase(rel, text) {
  const idx = LATER_STRIPS.indexOf(stripStudioVoiceBarEndCallFit)
  const peers = LATER_STRIPS.slice(BASE_STRIP_COUNT).filter((_s, offset) => BASE_STRIP_COUNT + offset !== idx)
  return peers.reduceRight((out, s) => s(rel, out) ?? out, text)
}

function runStripAndFenceSuite(stripFn = stripStudioVoiceBarEndCallFit) {
  const base = STUDIO_VOICE_BAR_END_CALL_FIT_BASE_COMMIT
  assert.equal(base, '6e0cd082eb45a2881ae63321c85976a2c7c5c1e2')
  assert.equal(STUDIO_VOICE_BAR_END_CALL_FIT_REGISTRY_LINES.length, 2)
  assert.ok(LATER_STRIPS.includes(stripStudioVoiceBarEndCallFit))

  const newFiles = new Set([
    'scripts/studio-voice-bar-end-call-fit-strip.mjs',
    'scripts/test-studio-voice-bar-end-call-fit.mjs',
  ])
  for (const rel of STUDIO_VOICE_BAR_END_CALL_FIT_SCOPE_FILES) {
    assert.ok(LATER_CHANGE_FILES.has(rel), `${rel} registered in LATER_CHANGE_FILES`)
    assert.ok(!rel.startsWith('app/api/avatar/'), `must not touch F-owned ${rel}`)
    assert.ok(!rel.startsWith('lib/avatar-'), `must not touch F-owned ${rel}`)
    assert.ok(rel !== 'components/builder/voice-call/companion-player.tsx', `must not touch F-owned ${rel}`)
    assert.ok(rel !== 'components/builder/voice-call/layered-face.ts', `must not touch F-owned ${rel}`)
    if (newFiles.has(rel)) continue
    const cur = stripPeersAfter(rel, read(rel))
    const stripped = stripFn(rel, cur)
    assert.equal(stripFn(rel, stripped), stripped, `${rel} strip is idempotent`)
    const restored = stripPeersBetweenBaseAndSelf(rel, stripped)
    const orig = stripPeersBetweenBaseAndSelf(rel, git('show', `${base}:${rel}`))
    assert.equal(restored, orig, `${rel} strip restores base byte-for-byte`)
    assert.equal(stripLaterChanges(rel, read(rel)), stripLaterChanges(rel, git('show', `${base}:${rel}`)), `${rel} stripLaterChanges parity`)
  }
  for (const untouched of [
    'components/builder/voice-call/voice-call-stage.tsx',
    'components/builder/voice-call/companion-player.tsx',
    'components/builder/voice-call/layered-face.ts',
    'lib/studio-my-companions.ts',
    'lib/server/avatar-pack-access.ts',
    '.env.example',
    'prisma/schema.prisma',
    'package.json',
  ]) {
    assert.equal(stripAllPeersSinceBase(untouched, read(untouched)), stripAllPeersSinceBase(untouched, git('show', `${base}:${untouched}`)), `${untouched} untouched`)
  }
}

let passed = 0
async function check(label, fn) {
  await fn()
  passed++
  console.log(`PASS [${passed}]: ${label}`)
}

await check('1. CSS scoping, 420px single-row budget, graceful wrap, >=32px desktop / >=36px phone touch targets, fullbleed contrast preserved', () => runCssInvariants())
await check('2. VoiceCallStage DOM structure matches :has([data-studio-voice-profile-select="true"]) guard when ON and omits it when OFF', () => runStageDomStructureCheck())
await check('3. Stack-safe strip identity, registry registration, and strict CSS-only ownership fence (0 F-owned / 0 TSX files touched)', () => runStripAndFenceSuite())

const cssSrc = read(CSS_REL)
const mutateOnce = (src, from, to, name) => {
  assert.equal(src.split(from).length - 1, 1, `mutant anchor (${name}) must appear once`)
  return src.replace(from, to)
}

const MUTANTS = [
  ['M1: drops flex-wrap: wrap on .studio-voice-top', () => runCssInvariants(mutateOnce(cssSrc, 'flex-wrap: wrap; row-gap: 6px; column-gap: 6px; padding: 10px 10px;', 'row-gap: 6px; column-gap: 6px; padding: 10px 10px;', 'M1'))],
  ['M2: drops flex-wrap: wrap on .studio-voice-tools', () => runCssInvariants(mutateOnce(cssSrc, 'flex: 1 1 auto; min-width: 0; max-width: 100%; flex-wrap: wrap; justify-content: flex-end; gap: 4px;', 'flex: 1 1 auto; min-width: 0; max-width: 100%; justify-content: flex-end; gap: 4px;', 'M2'))],
  ['M3: keeps flex: none on .studio-voice-tools', () => runCssInvariants(mutateOnce(cssSrc, 'flex: 1 1 auto; min-width: 0; max-width: 100%; flex-wrap: wrap; justify-content: flex-end; gap: 4px;', 'flex: none; max-width: 100%; flex-wrap: wrap; justify-content: flex-end; gap: 4px;', 'M3'))],
  ['M4: drops flex: 0 0 auto on .studio-voice-icon (End call could shrink)', () => runCssInvariants(mutateOnce(cssSrc, 'width: 32px; height: 32px; flex: 0 0 auto;', 'width: 32px; height: 32px;', 'M4'))],
  ['M5: shrinks .studio-voice-icon below 32px touch target', () => runCssInvariants(mutateOnce(cssSrc, 'width: 32px; height: 32px; flex: 0 0 auto;', 'width: 24px; height: 24px; flex: 0 0 auto;', 'M5'))],
  ['M6: drops :has([data-studio-voice-profile-select="true"]) guard on .studio-voice-top', () => runCssInvariants(mutateOnce(cssSrc, `${GUARD_SEL} { flex-wrap: wrap;`, '[data-studio-voice-call="stage"] .studio-voice-top { flex-wrap: wrap;', 'M6'))],
  ['M7: drops max-width cap on [data-studio-voice-character]', () => runCssInvariants(mutateOnce(cssSrc, 'max-width: 124px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;', 'overflow: hidden; text-overflow: ellipsis; white-space: nowrap;', 'M7'))],
  ['M8: drops max-width cap on [data-studio-voice-profile-select="true"]', () => runCssInvariants(mutateOnce(cssSrc, 'max-width: 96px; padding: 0 6px;', 'padding: 0 6px;', 'M8'))],
  ['M9: drops phone <=767px 36px touch-target override', () => runCssInvariants(mutateOnce(cssSrc, '.studio-voice-icon { width: 36px; height: 36px; }', '.studio-voice-icon { width: 28px; height: 28px; }', 'M9'))],
  ['M10: broken strip leaves VOICE-BAR-END-CALL-FIT block in voice-call.css', () => runStripAndFenceSuite((_rel, text) => text)],
]

for (const [name, fn] of MUTANTS) {
  await check(`Mutant caught — ${name}`, async () => {
    let caught = false
    try {
      await fn()
    } catch {
      caught = true
    }
    assert.equal(caught, true, `MUTANT SURVIVED: ${name}`)
  })
}

console.log(`\nALL ${passed} CHECKS PASSED (including ${MUTANTS.length}/${MUTANTS.length} mutants caught).`)
