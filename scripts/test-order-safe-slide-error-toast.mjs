#!/usr/bin/env node
/**
 * Step 4 — Two Pop-ups (CA2-2595 §E) offline proof suite.
 * Switch: NEXT_PUBLIC_STUDIO_SAFE_SLIDE_ERROR_TOAST_ENABLED === "true" (OFF default).
 *
 * Proves:
 *   1. Strict === "true" OFF default (11 non-literal values OFF, exact "true" ON).
 *   2. Exact existing safe sentences (ZERO new PK copy):
 *      - "Slide failed"  -> COMPOSE_JOB_GENERIC_MESSAGE ("This slide couldn't be built. Retry to try again.")
 *      - "Refine failed" -> "Slide refinement failed."
 *   3. Raw service error text (e.g. refused factual chart / internal trace / stage name) NEVER appears
 *      in either toast description when ON (in BOTH live WS onSlideComposeError AND durable recovery paths),
 *      and IS sent to console.error ONLY.
 *   4. CA2-2427 OFF parity: when OFF, exact existing descriptions (errors[0] / Failed during <stage> /
 *      existing fallback) are shown with ZERO extra console.error calls.
 *   5. Real app/builder/page.tsx wiring on ALL 4 Slide/Refine failed toast sites (2 durable recovery + 2 live WS)
 *      + exact strip recovery to base 95626feb byte-for-byte + drift/duplication RED.
 *
 * Pure offline Node test: zero Chrome/Playwright/DB/network/paid calls.
 */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import ts from 'typescript'

const repoRoot = path.resolve(new URL('..', import.meta.url).pathname)
const FLAG = 'NEXT_PUBLIC_STUDIO_SAFE_SLIDE_ERROR_TOAST_ENABLED'
const BASE_COMMIT = '95626feba56a5980d5f42712fac6dc0c63d5e3b2'
const NONLITERAL = [undefined, '', 'false', '0', '1', 'TRUE', 'True', ' true', 'true ', 'yes', 'on']
const cleanGitEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')))

let passed = 0
let failed = 0
async function check(name, fn) {
  try {
    await fn()
    passed += 1
    console.log(`  ok   ${name}`)
  } catch (err) {
    failed += 1
    console.error(`  FAIL ${name}`)
    console.error(`       ${err?.stack || err}`)
  }
}

function readRepo(rel) {
  return fs.readFileSync(path.join(repoRoot, rel), 'utf8')
}

function gitShow(rev, rel) {
  return execFileSync('git', ['show', `${rev}:${rel}`], {
    cwd: repoRoot,
    env: cleanGitEnv,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
}

function loadTs(rel, env = {}) {
  const src = readRepo(rel)
  const out = ts.transpileModule(src, {
    fileName: rel,
    reportDiagnostics: true,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  })
  const errs = (out.diagnostics ?? []).filter((d) => d.category === ts.DiagnosticCategory.Error)
  assert.equal(errs.length, 0, `${rel} transpile error: ${errs.map((e) => e.messageText).join('; ')}`)
  const mod = { exports: {} }
  const sandbox = {
    module: mod,
    exports: mod.exports,
    process: { ...process, env: { ...env } },
    console,
  }
  vm.runInNewContext(out.outputText, sandbox, { filename: rel })
  return mod.exports
}

console.log('Two Pop-ups (CA2-2595 §E) offline proof suite (NEXT_PUBLIC_STUDIO_SAFE_SLIDE_ERROR_TOAST_ENABLED)')

await check('1. Switch strictness (exact "true", default OFF) and exact existing safe copy matching COMPOSE_JOB_GENERIC_MESSAGE', async () => {
  const failsafeSrc = readRepo('lib/studio-compose-job-failsafe.ts')
  assert.ok(failsafeSrc.includes(`COMPOSE_JOB_GENERIC_MESSAGE = "This slide couldn't be built. Retry to try again."`))

  for (const val of NONLITERAL) {
    const mod = loadTs('lib/studio-safe-slide-error-toast.ts', val === undefined ? {} : { [FLAG]: val })
    assert.equal(mod.isStudioSafeSlideErrorToastEnabled(), false, `nonliteral ${String(val)} must be OFF`)
  }
  const onMod = loadTs('lib/studio-safe-slide-error-toast.ts', { [FLAG]: 'true' })
  assert.equal(onMod.isStudioSafeSlideErrorToastEnabled(), true, 'exact "true" must be ON')
  assert.equal(onMod.SAFE_SLIDE_FAILED_DESCRIPTION, "This slide couldn't be built. Retry to try again.")
  assert.equal(onMod.SAFE_REFINE_FAILED_DESCRIPTION, 'Slide refinement failed.')
})

await check('2. ON: Slide failed & Refine failed show ONLY existing safe sentences and log raw internal error to console.error ONLY (WS + recovery)', async () => {
  const mod = loadTs('lib/studio-safe-slide-error-toast.ts', { [FLAG]: 'true' })
  const rawInternalErrors = [
    'CHART_REFUSED_NO_FIGURES: planner refused factual chart without source numbers (stage=chart_validator)',
    'Upstream HTTP 502 from internal-slide-builder.railway.internal:8535: RuntimeError traceback line 412',
    'ValueError: schema validation failed for slot_id=hero_chart_2',
  ]

  for (const raw of rawInternalErrors) {
    for (const source of ['ws', 'recovery']) {
      // Slide failed
      const slideLogs = []
      const slideToast = mod.resolveSlideComposeErrorToast({
        kind: 'slide',
        rawError: raw,
        stage: 'chart_validator',
        source,
        jobId: 'job-slide-1',
        logError: (...args) => slideLogs.push(args),
      })
      assert.equal(slideToast.title, 'Slide failed')
      assert.equal(slideToast.description, "This slide couldn't be built. Retry to try again.")
      assert.equal(slideToast.description.includes(raw), false, 'raw error must NEVER appear in Slide failed toast')
      assert.equal(slideToast.description.includes('chart_validator'), false, 'internal stage must NEVER appear in Slide failed toast')
      assert.equal(slideLogs.length, 1, 'raw error must be logged once to console.error')
      assert.ok(JSON.stringify(slideLogs[0]).includes(raw), 'console.error must receive raw error text')

      // Refine failed
      const refineLogs = []
      const refineToast = mod.resolveSlideComposeErrorToast({
        kind: 'refine',
        rawError: raw,
        stage: 'refine_validator',
        source,
        jobId: 'job-refine-1',
        logError: (...args) => refineLogs.push(args),
      })
      assert.equal(refineToast.title, 'Refine failed')
      assert.equal(refineToast.description, 'Slide refinement failed.')
      assert.equal(refineToast.description.includes(raw), false, 'raw error must NEVER appear in Refine failed toast')
      assert.equal(refineToast.description.includes('refine_validator'), false, 'internal stage must NEVER appear in Refine failed toast')
      assert.equal(refineLogs.length, 1, 'raw refine error must be logged once to console.error')
      assert.ok(JSON.stringify(refineLogs[0]).includes(raw), 'console.error must receive raw refine error text')
    }
  }
})

await check('3. OFF parity (CA2-2427): preserves exact existing toast descriptions and logs 0 extra console.error calls', async () => {
  const mod = loadTs('lib/studio-safe-slide-error-toast.ts', { [FLAG]: 'false' })
  const logs = []
  const logError = (...args) => logs.push(args)

  // WS with errors[0]
  assert.deepEqual(
    JSON.parse(JSON.stringify(mod.resolveSlideComposeErrorToast({ kind: 'refine', rawError: 'Raw refine err', stage: 'render', source: 'ws', logError }))),
    { title: 'Refine failed', description: 'Raw refine err' },
  )
  assert.deepEqual(
    JSON.parse(JSON.stringify(mod.resolveSlideComposeErrorToast({ kind: 'slide', rawError: 'Raw slide err', stage: 'render', source: 'ws', logError }))),
    { title: 'Slide failed', description: 'Raw slide err' },
  )
  // WS without errors[0], with stage
  assert.deepEqual(
    JSON.parse(JSON.stringify(mod.resolveSlideComposeErrorToast({ kind: 'refine', rawError: undefined, stage: 'render', source: 'ws', logError }))),
    { title: 'Refine failed', description: 'Failed during render.' },
  )
  assert.deepEqual(
    JSON.parse(JSON.stringify(mod.resolveSlideComposeErrorToast({ kind: 'slide', rawError: undefined, stage: 'render', source: 'ws', logError }))),
    { title: 'Slide failed', description: 'Failed during render.' },
  )
  // WS without errors[0] or stage
  assert.deepEqual(
    JSON.parse(JSON.stringify(mod.resolveSlideComposeErrorToast({ kind: 'refine', rawError: undefined, stage: undefined, source: 'ws', logError }))),
    { title: 'Refine failed', description: 'Slide refinement failed.' },
  )
  assert.deepEqual(
    JSON.parse(JSON.stringify(mod.resolveSlideComposeErrorToast({ kind: 'slide', rawError: undefined, stage: undefined, source: 'ws', logError }))),
    { title: 'Slide failed', description: 'Slide Composer failed.' },
  )
  // Recovery
  assert.deepEqual(
    JSON.parse(JSON.stringify(mod.resolveSlideComposeErrorToast({ kind: 'refine', rawError: 'Recovered err', source: 'recovery', logError }))),
    { title: 'Refine failed', description: 'Recovered err' },
  )
  assert.deepEqual(
    JSON.parse(JSON.stringify(mod.resolveSlideComposeErrorToast({ kind: 'slide', rawError: 'Recovered slide err', source: 'recovery', logError }))),
    { title: 'Slide failed', description: 'Recovered slide err' },
  )
  assert.equal(logs.length, 0, 'OFF mode must make 0 extra console.error calls')
})

await check('4. Real app/builder/page.tsx routes ALL 4 Slide/Refine failed toast sites through resolveSlideComposeErrorToast with zero leaked errors[0]', async () => {
  const pageSrc = readRepo('app/builder/page.tsx')
  assert.ok(pageSrc.includes("from '@/lib/studio-safe-slide-error-toast'") || pageSrc.includes('from "@/lib/studio-safe-slide-error-toast"'), 'page.tsx must import resolveSlideComposeErrorToast')
  const callCount = (pageSrc.match(/resolveSlideComposeErrorToast\(/g) ?? []).length
  assert.equal(callCount, 4, 'page.tsx must route all 4 Slide/Refine failed toast sites (2 recovery + 2 live WS) through resolveSlideComposeErrorToast')
  assert.equal(pageSrc.includes("title: 'Refine failed'"), false, 'No unguarded hardcoded Refine failed toast may remain in page.tsx')
  assert.equal(pageSrc.includes("title: 'Slide failed'"), false, 'No unguarded hardcoded Slide failed toast may remain in page.tsx')
})

await check('5. studio-popups-safe-slide-error-toast-strip.mjs recovers base byte-for-byte, is idempotent, and catches drift/duplication RED', async () => {
  const stripPopups = await import('./studio-popups-safe-slide-error-toast-strip.mjs')
  const { stripTemplateGuard090Later, TEMPLATE_GUARD_090_BASE_COMMIT } = await import('./studio-090-template-guard-strip.mjs')
  assert.equal(typeof stripPopups.stripSafeSlideErrorToastLater, 'function')
  assert.equal(stripPopups.stripSafeSlideErrorToastLater.stripFirst, true)
  for (const rel of Object.keys(stripPopups.SAFE_SLIDE_ERROR_TOAST_PAIRS)) {
    const baseText = gitShow(TEMPLATE_GUARD_090_BASE_COMMIT, rel)
    const cur = readRepo(rel)
    const peeled = stripPopups.stripSafeSlideErrorToastLater(rel, cur)
    assert.equal(stripTemplateGuard090Later(rel, peeled), baseText, `stripSafeSlideErrorToastLater(${rel}) + 090 strip must recover ${TEMPLATE_GUARD_090_BASE_COMMIT.slice(0, 8)} byte-for-byte`)
    assert.equal(stripPopups.stripSafeSlideErrorToastLater(rel, peeled), peeled, `idempotent on peeled base for ${rel}`)
    const sentinel = '\n// unrelated-popups-sentinel\n'
    assert.equal(stripPopups.stripSafeSlideErrorToastLater(rel, cur + sentinel), peeled + sentinel, `preserves unrelated edit on ${rel}`)
    const [firstAfter] = stripPopups.SAFE_SLIDE_ERROR_TOAST_PAIRS[rel][0]
    const mid = Math.max(1, Math.floor(firstAfter.length / 2))
    const drifted = cur.replace(firstAfter, () => `${firstAfter.slice(0, mid)}/*DRIFT_POPUPS*/${firstAfter.slice(mid)}`)
    assert.throws(() => stripPopups.stripSafeSlideErrorToastLater(rel, drifted), { code: 'ERR_ASSERTION' }, `drift on ${rel} must throw`)
    assert.throws(() => stripPopups.stripSafeSlideErrorToastLater(rel, `${cur}\n${firstAfter}`), { code: 'ERR_ASSERTION' }, `duplicate on ${rel} must throw`)
  }
})

console.log(`\n${failed ? 'FAILED' : 'PASS'}: ${passed} passed, ${failed} failed`)
process.exitCode = failed ? 1 : 0
