// OWNER-F (CA2-258): Studio Step B UXV-2 / AV-G9 / G-PAY-1 proof + mutant suite.
// Offline, zero network, zero disk writes to repo:
//   A. Flag-off parity & spelling matrix (NEXT_PUBLIC_STUDIO_AVATAR_SPAWN_UXV2_ENABLED + NEXT_PUBLIC_STUDIO_V4_SHELL)
//   B. AV-G9.2 generic 3-stage progress mapping & 0 intermediate images
//   C. AV-G9.3 single-credit cost & G-PAY-1 payment/shortfall/payment-first/single-refund state machine
//   D. AV-G9.1 forbidden copy scanner & rendered UI copy audit (Uxv2CostConfirmCard, Uxv2GenericProgressCard, Uxv2ReviewCard, Uxv2Flow)
//   E. Hygiene & privacy (import-free pure lib, zero console.*, zero network, zero NEXT_PUBLIC_STUDIO_MY_COMPANIONS, zero secrets)
//   F. CF-S8 byte-exact strip + idempotence against 403c5a32 & d417a867
//   G. In-memory mutant suite (>= 16 mutants, all must be killed)

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import ts from 'typescript'
import {
  AVATAR_STEPB_UXV2_ENV_BLOCK,
  AVATAR_STEPB_UXV2_REGISTRY_LINES,
  AVATAR_STEPB_UXV2_SCOPE_FILES,
  stripAvatarStepbUxv2,
} from './studio-avatar-stepb-uxv2-strip.mjs'
import { stripAvatarSpawnLive } from './studio-avatar-spawn-live-strip.mjs'
import { stripAvatarFn1Fn4 } from './studio-avatar-fn1-fn4-strip.mjs'
import { stripMyCompanionsSessionForBase } from './studio-my-companions-session-strip.mjs'
import { LATER_CHANGE_FILES, LATER_ENV_BLOCKS, LATER_STRIPS, stripLaterChanges } from './studio-later-changes.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8')
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 })
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'avatar-uxv2-'))

const req = createRequire(import.meta.url)
const REACT_JSX_URL = pathToFileURL(req.resolve('react/jsx-runtime')).href
const REACT_URL = pathToFileURL(req.resolve('react')).href

const LIB_REL = 'lib/avatar-spawn-uxv2.ts'
const FLOW_REL = 'components/studio-avatar-spawn/uxv2-flow.tsx'
const STRIP_REL = 'scripts/studio-avatar-stepb-uxv2-strip.mjs'
const REGISTRY_REL = 'scripts/studio-later-changes.mjs'
const ENV_REL = '.env.example'

const SRC = {
  lib: read(LIB_REL),
  flow: read(FLOW_REL),
  strip: read(STRIP_REL),
}

globalThis.fetch = () => {
  throw new Error('network is not allowed in this proof')
}

let modSeq = 0
async function loadTs(source, { jsx = false, replacements = {} } = {}) {
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
      jsx: jsx ? ts.JsxEmit.ReactJSX : ts.JsxEmit.None,
      esModuleInterop: true,
    },
  })
  let code = outputText
  for (const [spec, targetUrl] of Object.entries(replacements)) {
    code = code.replaceAll(`'${spec}'`, `'${targetUrl}'`).replaceAll(`"${spec}"`, `"${targetUrl}"`)
  }
  const file = path.join(tmp, `mod-${modSeq++}.mjs`)
  fs.writeFileSync(file, code, 'utf8')
  const url = pathToFileURL(file).href
  return { m: await import(url), url }
}

function stripComments(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')
}

function stripTags(html) {
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
}

let checks = 0
const ok = (cond, msg) => {
  checks++
  assert.ok(cond, msg)
}
const eq = (a, b, msg) => {
  checks++
  assert.deepEqual(a, b, msg)
}

async function runSuite(src, { includeStripAndGit = true } = {}) {
  const { m: L, url: libUrl } = await loadTs(src.lib)
  const { m: F } = await loadTs(src.flow, {
    jsx: true,
    replacements: {
      '@/lib/avatar-spawn-uxv2': libUrl,
      'react/jsx-runtime': REACT_JSX_URL,
      react: REACT_URL,
    },
  })

  // =========================================================================
  // A. Flag-off parity & spelling matrix
  // =========================================================================
  eq(L.AVATAR_SPAWN_UXV2_FLAG, 'NEXT_PUBLIC_STUDIO_AVATAR_SPAWN_UXV2_ENABLED', 'A flag constant name')
  eq(L.AVATAR_SPAWN_UXV2_ENABLED, false, 'A default build-time flag is OFF')
  const flagCases = [
    [{}, false],
    [{ NEXT_PUBLIC_STUDIO_V4_SHELL: 'true' }, false],
    [{ NEXT_PUBLIC_STUDIO_AVATAR_SPAWN_UXV2_ENABLED: 'true' }, false],
    [{ NEXT_PUBLIC_STUDIO_V4_SHELL: 'true', NEXT_PUBLIC_STUDIO_AVATAR_SPAWN_UXV2_ENABLED: 'false' }, false],
    [{ NEXT_PUBLIC_STUDIO_V4_SHELL: 'true', NEXT_PUBLIC_STUDIO_AVATAR_SPAWN_UXV2_ENABLED: 'TRUE' }, false],
    [{ NEXT_PUBLIC_STUDIO_V4_SHELL: 'true', NEXT_PUBLIC_STUDIO_AVATAR_SPAWN_UXV2_ENABLED: '1' }, false],
    [{ NEXT_PUBLIC_STUDIO_V4_SHELL: 'true', NEXT_PUBLIC_STUDIO_AVATAR_SPAWN_UXV2_ENABLED: ' true' }, false],
    [{ NEXT_PUBLIC_STUDIO_V4_SHELL: 'TRUE', NEXT_PUBLIC_STUDIO_AVATAR_SPAWN_UXV2_ENABLED: 'true' }, false],
    [{ NEXT_PUBLIC_STUDIO_V4_SHELL: '1', NEXT_PUBLIC_STUDIO_AVATAR_SPAWN_UXV2_ENABLED: 'true' }, false],
    [{ NEXT_PUBLIC_STUDIO_V4_SHELL: 'true', NEXT_PUBLIC_STUDIO_AVATAR_SPAWN_UXV2_ENABLED: 'true' }, true],
  ]
  for (const [env, expected] of flagCases) {
    eq(L.avatarSpawnUxv2On(env), expected, `A flag matrix ${JSON.stringify(env)}`)
  }
  for (const step of ['cost', 'progress', 'review']) {
    eq(renderToStaticMarkup(React.createElement(F.Uxv2Flow, { step })), '', `A Uxv2Flow(${step}) renders empty when flag default OFF`)
    eq(renderToStaticMarkup(React.createElement(F.Uxv2Flow, { enabled: false, step })), '', `A Uxv2Flow(${step}) renders empty when enabled=false`)
  }

  // =========================================================================
  // B. AV-G9.2 generic progress mapping & zero intermediate images
  // =========================================================================
  eq([...L.UXV2_GENERIC_STAGES], ['Preparing', 'Drawing your companion', 'Finishing touches'], 'B exact 3 generic stages')
  eq(L.UXV2_SHOW_INTERMEDIATE_IMAGES, false, 'B intermediate images constant is false')
  const stageMapCases = [
    ['intake', 'Preparing'],
    ['consent', 'Preparing'],
    ['upload', 'Preparing'],
    ['queued', 'Preparing'],
    ['preparing', 'Preparing'],
    ['masters', 'Drawing your companion'],
    ['pick', 'Drawing your companion'],
    ['building', 'Drawing your companion'],
    ['finalizing', 'Finishing touches'],
    ['ready', 'Finishing touches'],
    ['unknown_internal_stage', 'Preparing'],
    ['', 'Preparing'],
  ]
  for (const [internal, expected] of stageMapCases) {
    eq(L.mapSpawnStageToGenericStage(internal), expected, `B mapSpawnStageToGenericStage(${internal})`)
  }
  eq(L.uxv2StageIndex('Preparing'), 0, 'B stage index Preparing')
  eq(L.uxv2StageIndex('Drawing your companion'), 1, 'B stage index Drawing your companion')
  eq(L.uxv2StageIndex('Finishing touches'), 2, 'B stage index Finishing touches')
  eq(L.clampUxv2Progress(-10), 0, 'B clamp negative progress')
  eq(L.clampUxv2Progress(42.6), 43, 'B clamp decimal progress')
  eq(L.clampUxv2Progress(150), 100, 'B clamp >100 progress')
  eq(L.clampUxv2Progress(Number.NaN), 0, 'B clamp NaN progress')

  // Render Uxv2GenericProgressCard across every internal stage: 0 <img> tags, 1 progressbar, no raw internal names
  for (const [internal, expectedStage, pct] of [
    ['intake', 'Preparing', 15],
    ['masters', 'Drawing your companion', 45],
    ['pick', 'Drawing your companion', 55],
    ['building', 'Drawing your companion', 75],
    ['finalizing', 'Finishing touches', 95],
  ]) {
    const html = renderToStaticMarkup(
      React.createElement(F.Uxv2GenericProgressCard, { stage: internal, progress: pct, onCancel: () => {} }),
    )
    ok(!/<img\b/i.test(html), `B progress(${internal}) renders ZERO <img> tags`)
    eq((html.match(/role="progressbar"/g) || []).length, 1, `B progress(${internal}) renders exactly one progressbar`)
    ok(html.includes(`aria-valuenow="${pct}"`), `B progress(${internal}) carries aria-valuenow=${pct}`)
    ok(html.includes(`data-sas-uxv2-stage="${expectedStage}"`), `B progress(${internal}) maps to ${expectedStage}`)
    ok(html.includes('data-sas-uxv2-intermediate-images="false"'), `B progress(${internal}) marks intermediate-images=false`)
    const text = stripTags(html)
    ok(text.includes(expectedStage), `B progress(${internal}) visible text includes ${expectedStage}`)
    for (const leaked of ['intake', 'masters', 'pick', 'building', 'finalizing']) {
      ok(!new RegExp(`\\b${leaked}\\b`, 'i').test(text), `B progress(${internal}) does not leak internal stage "${leaked}"`)
    }
    eq(L.scanUxv2ForbiddenCopy(text), [], `B progress(${internal}) has 0 forbidden copy hits`)
  }

  // =========================================================================
  // C. AV-G9.3 single-credit cost & G-PAY-1 payment/shortfall state machine
  // =========================================================================
  eq(L.UXV2_DEFAULT_BUILD_CREDITS, 1000, 'C default build credits = 1000')
  eq(L.UXV2_REDRAW_CREDITS, 500, 'C redraw credits = 500')
  eq(L.UXV2_COST_SUMMARY_COPY, 'your own clay companion, ready to present', 'C exact cost summary copy')

  // computeUxv2PaymentPlan matrix
  eq(
    L.computeUxv2PaymentPlan({ balanceCredits: 1000, costCredits: 1000 }),
    { mode: 'credits_only', costCredits: 1000, balanceCredits: 1000, debitCredits: 1000, shortfallCredits: 0 },
    'C plan exact balance',
  )
  eq(
    L.computeUxv2PaymentPlan({ balanceCredits: 2400, costCredits: 1000 }),
    { mode: 'credits_only', costCredits: 1000, balanceCredits: 2400, debitCredits: 1000, shortfallCredits: 0 },
    'C plan surplus balance',
  )
  eq(
    L.computeUxv2PaymentPlan({ balanceCredits: 350, costCredits: 1000 }),
    { mode: 'credits_plus_shortfall', costCredits: 1000, balanceCredits: 350, debitCredits: 350, shortfallCredits: 650 },
    'C plan partial balance shortfall',
  )
  eq(
    L.computeUxv2PaymentPlan({ balanceCredits: 0, costCredits: 1000 }),
    { mode: 'credits_plus_shortfall', costCredits: 1000, balanceCredits: 0, debitCredits: 0, shortfallCredits: 1000 },
    'C plan zero balance shortfall',
  )
  eq(
    L.computeUxv2PaymentPlan({ balanceCredits: -200, costCredits: 500 }),
    { mode: 'credits_plus_shortfall', costCredits: 500, balanceCredits: 0, debitCredits: 0, shortfallCredits: 500 },
    'C plan negative balance clamped to 0',
  )
  eq(
    L.computeUxv2PaymentPlan({ balanceCredits: 500, costCredits: 500 }),
    { mode: 'credits_only', costCredits: 500, balanceCredits: 500, debitCredits: 500, shortfallCredits: 0 },
    'C plan redraw exact balance',
  )

  // State machine: generation CANNOT start before debit_or_payment_succeeded
  const planFull = L.computeUxv2PaymentPlan({ balanceCredits: 1200, costCredits: 1000 })
  let s = L.createInitialUxv2PaymentGateState(planFull)
  eq([s.phase, s.canStartGeneration, s.chargedCredits, s.refundNeeded, s.refundIssued, s.refundCount], ['idle', false, 0, false, false, 0], 'C initial state')
  s = L.reduceUxv2PaymentGate(s, { type: 'start_generation' })
  eq([s.phase, s.canStartGeneration, s.chargedCredits], ['idle', false, 0], 'C start_generation blocked in idle')
  s = L.reduceUxv2PaymentGate(s, { type: 'confirm_cost' })
  eq([s.phase, s.canStartGeneration, s.chargedCredits], ['awaiting_payment', false, 0], 'C confirm_cost -> awaiting_payment')
  s = L.reduceUxv2PaymentGate(s, { type: 'start_generation' })
  eq([s.phase, s.canStartGeneration, s.chargedCredits], ['awaiting_payment', false, 0], 'C start_generation blocked while awaiting_payment')

  // Payment failure returns safely to idle with 0 charges & 0 refunds
  const afterPayFail = L.reduceUxv2PaymentGate(s, { type: 'debit_or_payment_failed' })
  eq([afterPayFail.phase, afterPayFail.canStartGeneration, afterPayFail.chargedCredits, afterPayFail.refundNeeded], ['idle', false, 0, false], 'C payment failed -> idle, 0 charges')

  // Cancellation BEFORE start triggers 0 charges and 0 refunds
  const cancelledIdle = L.reduceUxv2PaymentGate(L.createInitialUxv2PaymentGateState(planFull), { type: 'cancel' })
  eq([cancelledIdle.phase, cancelledIdle.chargedCredits, cancelledIdle.refundNeeded, cancelledIdle.canStartGeneration], ['cancelled', 0, false, false], 'C cancel in idle -> 0 charges')
  const cancelledAwaiting = L.reduceUxv2PaymentGate(s, { type: 'cancel' })
  eq([cancelledAwaiting.phase, cancelledAwaiting.chargedCredits, cancelledAwaiting.refundNeeded, cancelledAwaiting.canStartGeneration], ['cancelled', 0, false, false], 'C cancel in awaiting_payment -> 0 charges')

  // Happy path: payment succeeds -> generation starts -> succeeds (0 refunds)
  const paid = L.reduceUxv2PaymentGate(s, { type: 'debit_or_payment_succeeded', transactionId: 'tx-fake-001' })
  eq([paid.phase, paid.canStartGeneration, paid.chargedCredits, paid.transactionId, paid.refundNeeded], ['paid_ready', true, 1000, 'tx-fake-001', false], 'C payment succeeded unlocks generation')
  const gen = L.reduceUxv2PaymentGate(paid, { type: 'start_generation' })
  eq([gen.phase, gen.canStartGeneration], ['generating', true], 'C start_generation succeeds after payment')
  const done = L.reduceUxv2PaymentGate(gen, { type: 'generation_succeeded' })
  eq([done.phase, done.canStartGeneration, done.refundNeeded, done.refundCount], ['succeeded', false, false, 0], 'C generation_succeeded -> 0 refunds')
  const postDoneRefund = L.reduceUxv2PaymentGate(done, { type: 'refund_issued' })
  eq(postDoneRefund.refundCount, 0, 'C refund_issued ignored after success')

  // Failure path: paid generation fails -> refundNeeded ONCE -> idempotent single refund (0 duplicate refunds!)
  const failed = L.reduceUxv2PaymentGate(gen, { type: 'generation_failed' })
  eq([failed.phase, failed.canStartGeneration, failed.refundNeeded, failed.refundIssued, failed.refundCount], ['failed', false, true, false, 0], 'C generation_failed marks refundNeeded=true')
  const refundedOnce = L.reduceUxv2PaymentGate(failed, { type: 'refund_issued' })
  eq([refundedOnce.refundNeeded, refundedOnce.refundIssued, refundedOnce.refundCount], [false, true, 1], 'C first refund_issued -> refundCount=1')
  const refundedTwice = L.reduceUxv2PaymentGate(refundedOnce, { type: 'refund_issued' })
  eq([refundedTwice.refundNeeded, refundedTwice.refundIssued, refundedTwice.refundCount], [false, true, 1], 'C duplicate refund_issued is no-op -> 0 duplicate refunds')
  const failedAgain = L.reduceUxv2PaymentGate(refundedOnce, { type: 'generation_failed' })
  eq([failedAgain.refundNeeded, failedAgain.refundIssued, failedAgain.refundCount], [false, true, 1], 'C repeated generation_failed never re-triggers refund')

  // =========================================================================
  // D. AV-G9.1 forbidden copy scanner & rendered UI checks
  // =========================================================================
  eq(L.UXV2_REVIEW_ACTIONS, { accept: 'Accept', redraw: 'Redraw' }, 'D review actions exact')
  const allStaticStrings = L.uxv2UserFacingStrings()
  ok(allStaticStrings.length >= 10, 'D static strings list populated')
  for (const str of allStaticStrings) {
    eq(L.scanUxv2ForbiddenCopy(str), [], `D static string clean: "${str}"`)
  }
  const forbiddenSamples = [
    ['pose word', 'Generating pose now'],
    ['poses plural', 'Building your poses'],
    ['thumbnail', 'Loading thumbnail preview'],
    ['pose identifier', 'Rendering neutral_still next'],
    ['pose identifier 2', 'Drawing talk_wide expression'],
    ['picture count', 'Creating 12 pictures for you'],
    ['pose count', '8 poses included'],
    ['openai', 'Powered by OpenAI'],
    ['gemini', 'Generated with Gemini'],
    ['gpt', 'Using GPT-4o'],
    ['dall-e', 'Built with DALL-E 3'],
    ['imagen', 'Rendered by Imagen'],
    ['per-picture price', 'Only 50 credits per picture'],
    ['per-pose price', '$0.10 / pose'],
  ]
  for (const [label, sample] of forbiddenSamples) {
    ok(L.scanUxv2ForbiddenCopy(sample).length > 0, `D scanner catches ${label}: "${sample}"`)
  }

  // Cost confirm card SSR: credits_only + credits_plus_shortfall + redraw
  const costOnlyHtml = renderToStaticMarkup(
    React.createElement(F.Uxv2Flow, {
      enabled: true,
      step: 'cost',
      plan: planFull,
      onConfirm: () => {},
      onCancel: () => {},
    }),
  )
  ok(costOnlyHtml.includes('1,000 credits'), 'D cost card renders exact 1,000 credits')
  ok(costOnlyHtml.includes(L.UXV2_COST_SUMMARY_COPY), 'D cost card renders exact cost summary copy')
  ok(costOnlyHtml.includes('data-sas-uxv2-payment-mode="credits_only"'), 'D cost card credits_only mode')
  ok(!/<img\b/i.test(costOnlyHtml), 'D cost card has 0 <img> tags')
  eq(L.scanUxv2ForbiddenCopy(stripTags(costOnlyHtml)), [], 'D cost card credits_only 0 forbidden hits')

  const planShortfall = L.computeUxv2PaymentPlan({ balanceCredits: 300, costCredits: 1000 })
  const costShortfallHtml = renderToStaticMarkup(
    React.createElement(F.Uxv2Flow, {
      enabled: true,
      step: 'cost',
      plan: planShortfall,
      onConfirm: () => {},
      onCancel: () => {},
      onShortfallCheckout: () => {},
    }),
  )
  ok(costShortfallHtml.includes('data-sas-uxv2-payment-mode="credits_plus_shortfall"'), 'D shortfall mode attribute')
  ok(costShortfallHtml.includes('300 credits'), 'D shortfall debit credits displayed')
  ok(costShortfallHtml.includes('700 credits'), 'D shortfall additional credits displayed')
  ok(costShortfallHtml.includes('data-sas-uxv2-action="shortfall-pay"'), 'D shortfall primary action hook')
  eq(L.scanUxv2ForbiddenCopy(stripTags(costShortfallHtml)), [], 'D cost card shortfall 0 forbidden hits')

  // Review card SSR: finished companion preview ONLY + Accept & Redraw
  const reviewHtml = renderToStaticMarkup(
    React.createElement(F.Uxv2Flow, {
      enabled: true,
      step: 'review',
      previewUrl: '/api/avatar/pack/u-aaaaaaaaaaaaaaaaaaaaaaaaaa/portrait.webp',
      onAccept: () => {},
      onRedraw: () => {},
    }),
  )
  eq((reviewHtml.match(/<img\b/gi) || []).length, 1, 'D review card renders exactly ONE finished <img>')
  ok(reviewHtml.includes('data-sas-uxv2-preview="finished"'), 'D review preview marked finished')
  ok(reviewHtml.includes('>Accept<'), 'D review card renders Accept button')
  ok(reviewHtml.includes('>Redraw<'), 'D review card renders Redraw button')
  ok(reviewHtml.includes('500 credits'), 'D review card shows single redraw credit total')
  eq(L.scanUxv2ForbiddenCopy(stripTags(reviewHtml)), [], 'D review card 0 forbidden hits')

  const reviewNoImgHtml = renderToStaticMarkup(
    React.createElement(F.Uxv2ReviewCard, { previewUrl: null, onAccept: () => {}, onRedraw: () => {} }),
  )
  eq((reviewNoImgHtml.match(/<img\b/gi) || []).length, 0, 'D review card renders 0 <img> when previewUrl is null')

  // =========================================================================
  // E. Hygiene & privacy
  // =========================================================================
  const cleanLib = stripComments(src.lib)
  const cleanFlow = stripComments(src.flow)
  ok(!/^\s*import\b/m.test(cleanLib) && !/\brequire\s*\(/.test(cleanLib), 'E pure lib is import-free')
  ok(!/\b(?:window|document|React|JSX)\b/.test(cleanLib), 'E pure lib has zero DOM/React references')
  ok(!/\bconsole\b/.test(cleanLib), 'E pure lib has zero console.*')
  ok(!/\bconsole\b/.test(cleanFlow), 'E flow component has zero console.*')
  ok(!/\b(?:fetch|XMLHttpRequest|WebSocket|localStorage|sessionStorage|indexedDB)\b/.test(cleanFlow), 'E flow component has zero network or storage')
  ok(!src.lib.includes('NEXT_PUBLIC_STUDIO_MY_COMPANIONS'), 'E pure lib never mentions NEXT_PUBLIC_STUDIO_MY_COMPANIONS')
  ok(!src.flow.includes('NEXT_PUBLIC_STUDIO_MY_COMPANIONS'), 'E flow component never mentions NEXT_PUBLIC_STUDIO_MY_COMPANIONS')
  const SECRET = /AKIA[0-9A-Z]{16}|sk-[A-Za-z0-9]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\./
  ok(!SECRET.test(src.lib) && !SECRET.test(src.flow) && !SECRET.test(src.strip), 'E zero secrets in new files')

  // =========================================================================
  // F. CF-S8 byte-exact strip + idempotence
  // =========================================================================
  if (includeStripAndGit) {
    const { m: stripMod } = await loadTs(src.strip)
    const stripFn = stripMod.stripAvatarStepbUxv2

    const { stripAvatarComp2 } = await import(
      pathToFileURL(path.join(root, 'scripts/studio-avatar-comp2-strip.mjs')).href
    )
    const peelLaterPeers = (rel, text) => {
      const at = LATER_STRIPS.indexOf(stripAvatarStepbUxv2)
      const later = at === -1 ? [] : LATER_STRIPS.slice(at + 1).reverse()
      return later.reduce((out, fn) => {
        const next = typeof fn === 'function' ? fn(rel, out) : out
        return typeof next === 'string' ? next : out
      }, text)
    }
    const peelLaterEnvBlocks = (text) => {
      const at = LATER_ENV_BLOCKS.indexOf(AVATAR_STEPB_UXV2_ENV_BLOCK)
      const later = at === -1 ? [] : LATER_ENV_BLOCKS.slice(at + 1).reverse()
      let out = text
      for (const reg of later) {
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

    const envNow = read(ENV_REL)
    const envPeeled = peelLaterEnvBlocks(envNow)
    ok(envNow.endsWith('\n'), 'F .env.example ends with trailing newline')
    ok(envNow.includes('NEXT_PUBLIC_STUDIO_AVATAR_SPAWN_UXV2_ENABLED="false"\n'), 'F .env.example default OFF')
    const envUat = git('show', '403c5a32:.env.example')
    const envStripped = stripFn(ENV_REL, envPeeled)
    eq(envStripped, envUat, 'F stripAvatarStepbUxv2 restores .env.example to exact 403c5a32')
    eq(stripFn(ENV_REL, envStripped), envStripped, 'F stripAvatarStepbUxv2 is idempotent on .env.example')
    eq(stripLaterChanges(ENV_REL, envNow), stripLaterChanges(ENV_REL, envUat), 'F stripLaterChanges(.env.example) matches 403c5a32')

    const regNow = peelLaterPeers(REGISTRY_REL, read(REGISTRY_REL))
    const regUat = git('show', '403c5a32:scripts/studio-later-changes.mjs')
    const regStepStripped = stripFn(REGISTRY_REL, regNow)
    eq(stripFn(REGISTRY_REL, regStepStripped), regStepStripped, 'F stripAvatarStepbUxv2 is idempotent on registry')
    const regBackToUat = stripMyCompanionsSessionForBase(REGISTRY_REL, regStepStripped, regUat)
    eq(regBackToUat, regUat, 'F registry peels cleanly back to 403c5a32')

    for (const testRel of ['scripts/test-studio-avatar-fn1.mjs', 'scripts/test-studio-avatar-fn5.mjs']) {
      const tNow = peelLaterPeers(testRel, read(testRel))
      const tUat = git('show', `403c5a32:${testRel}`)
      eq(stripFn(testRel, tNow), tUat, `F ${testRel} peels cleanly to 403c5a32`)
      eq(stripFn(testRel, tUat), tUat, `F ${testRel} strip is idempotent`)
    }

    for (const rel of ['app/api/avatar/companions/route.ts', 'lib/server/avatar-pack-access.ts']) {
      const cur = read(rel)
      const peeled = peelLaterPeers(rel, cur)
      const uat = git('show', `403c5a32:${rel}`)
      const base = git('show', `d417a867:${rel}`)
      const toUat = stripAvatarSpawnLive(rel, peeled)
      eq(toUat, uat, `F ${rel} peels to exact 403c5a32`)
      eq(stripAvatarSpawnLive(rel, toUat), toUat, `F ${rel} stripAvatarSpawnLive idempotent`)
      eq(stripFn(rel, peeled), uat, `F ${rel} stripAvatarStepbUxv2 peels to exact 403c5a32`)
      eq(stripAvatarComp2(rel, toUat), base, `F ${rel} chains cleanly to exact d417a867`)
      eq(stripLaterChanges(rel, cur), stripLaterChanges(rel, uat), `F stripLaterChanges(${rel}) matches 403c5a32`)
      eq(stripLaterChanges(rel, cur), stripLaterChanges(rel, base), `F stripLaterChanges(${rel}) matches d417a867`)
    }

    // Registry registration assertions
    for (const f of AVATAR_STEPB_UXV2_SCOPE_FILES) {
      ok(LATER_CHANGE_FILES.has(f), `F LATER_CHANGE_FILES includes ${f}`)
    }
    ok(LATER_ENV_BLOCKS.includes(AVATAR_STEPB_UXV2_ENV_BLOCK), 'F LATER_ENV_BLOCKS includes UXV2 block')
    ok(LATER_STRIPS.includes(stripAvatarStepbUxv2), 'F LATER_STRIPS includes stripAvatarStepbUxv2')
    eq(AVATAR_STEPB_UXV2_REGISTRY_LINES.length, 3, 'F 3 registry lines defined')
    eq(stripFn('lib/unrelated.ts', 'abc'), 'abc', 'F unrelated file untouched')
    eq(stripFn(ENV_REL, null), null, 'F non-string untouched')
  }
}

try {
  await runSuite(SRC, { includeStripAndGit: true })
  const baseChecks = checks

  // =========================================================================
  // G. In-memory mutant suite (20 mutants — all MUST be killed)
  // =========================================================================
  const MUTANTS = [
    ['lib', '1. flag accepts non-true string', "env[AVATAR_SPAWN_UXV2_FLAG] === 'true'", "env[AVATAR_SPAWN_UXV2_FLAG] !== 'false'"],
    ['lib', '2. flag ignores shell gate', "env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' &&", 'true &&'],
    ['lib', '3. generic stage leaks internal name', "return 'Drawing your companion'", "return 'masters'"],
    ['lib', '4. intake maps to wrong generic stage', "case 'preparing':\n      return 'Preparing'", "case 'preparing':\n      return 'Finishing touches'"],
    ['lib', '5. finalizing maps to wrong generic stage', "case 'ready':\n      return 'Finishing touches'", "case 'ready':\n      return 'Preparing'"],
    ['lib', '6. intermediate images allowed', 'export const UXV2_SHOW_INTERMEDIATE_IMAGES = false as const', 'export const UXV2_SHOW_INTERMEDIATE_IMAGES = true as const'],
    ['lib', '7. build credits changed', 'export const UXV2_DEFAULT_BUILD_CREDITS = 1000', 'export const UXV2_DEFAULT_BUILD_CREDITS = 999'],
    ['lib', '8. redraw credits changed', 'export const UXV2_REDRAW_CREDITS = 500', 'export const UXV2_REDRAW_CREDITS = 250'],
    ['lib', '9. cost summary copy altered', "export const UXV2_COST_SUMMARY_COPY = 'your own clay companion, ready to present'", "export const UXV2_COST_SUMMARY_COPY = '12 poses per picture'"],
    ['lib', '10. shortfall computed with negative balance', 'Math.max(0, Math.floor(input.balanceCredits))', 'Math.floor(input.balanceCredits)'],
    ['lib', '11. exact balance treated as shortfall', 'if (safeBalance >= costCredits) {', 'if (safeBalance > costCredits) {'],
    ['lib', '12. start_generation allowed before payment', "if (state.phase !== 'paid_ready' || !state.canStartGeneration) return state", 'if (false) return state'],
    ['lib', '13. cancel before payment charges credits', 'chargedCredits: 0,\n          canStartGeneration: false,\n          refundNeeded: false,', 'chargedCredits: state.plan.costCredits,\n          canStartGeneration: false,\n          refundNeeded: false,'],
    ['lib', '14. generation failure skips refund', 'const needsRefund = state.chargedCredits > 0 && !state.refundIssued', 'const needsRefund = false'],
    ['lib', '15. duplicate refund allowed', 'if (!state.refundNeeded || state.refundIssued) return state', 'if (false) return state'],
    ['lib', '16. scanner misses provider names', "id: 'model_or_provider',\n    pattern: /\\b(?:openai|gemini|gpt(?:-[\\w.-]+)?|dall-?e(?:\\s*\\d)?|imagen(?:\\s*\\d)?|midjourney|anthropic|claude)\\b/i,", "id: 'model_or_provider',\n    pattern: /\\bnever_matches_anything_xyz\\b/,"],
    ['lib', '17. scanner misses pose word', "id: 'pose_word',\n    pattern: /\\bposes?\\b/i,", "id: 'pose_word',\n    pattern: /\\bnever_matches_pose_xyz\\b/,"],
    ['flow', '18. Uxv2Flow renders when flag OFF', 'if (!active) return null', 'if (false) return null'],
    ['flow', '19. progress card paints an intermediate <img>', '<h2 id="sas-uxv2-progress-title">{genericStage}</h2>', '<h2 id="sas-uxv2-progress-title">{genericStage}</h2><img src="/tmp.webp" alt="" />'],
    ['flow', '20. review card omits Accept label', '{UXV2_REVIEW_ACTIONS.accept}', 'Confirm'],
    ['strip', '21. strip skips .env.example block', "if (rel === '.env.example') {", "if (rel === '.env.example.nope') {"],
    ['strip', '22. strip skips registry lines', "if (rel === 'scripts/studio-later-changes.mjs') {", "if (rel === 'scripts/studio-later-changes.nope.mjs') {"],
  ]

  let caught = 0
  for (const [target, label, from, to] of MUTANTS) {
    assert.ok(SRC[target].includes(from), `mutant anchor missing (${label}) in ${target}`)
    let died = false
    try {
      await runSuite(
        { ...SRC, [target]: SRC[target].replace(from, () => to) },
        { includeStripAndGit: target === 'strip' },
      )
    } catch (err) {
      if (err?.name === 'SyntaxError') {
        throw new Error(`mutant syntax error (${label}): ${err.message}`)
      }
      died = true
    }
    if (!died) throw new Error(`MUTANT SURVIVED: ${label}`)
    caught++
  }

  console.log(`${baseChecks} checks passed, 0 failed; mutants ${caught} caught, ${MUTANTS.length - caught} missed`)
  console.log('OK studio avatar spawn uxv2')
} finally {
  fs.rmSync(tmp, { recursive: true, force: true })
}
