#!/usr/bin/env node
// Piece 080 (E17-4): Surface failures without collecting chat or slide content.
// Proof: failureReportPrivacy (stub receivers, auth 401, strict allowlist render_failure/job_timeout,
// 1/min/session rate limit, 204, 1s AbortController timeout on A7 relay, 0 secret/user/URL/exception/free-text
// in logs or relay body, CA2-2427 OFF parity & strip recovery).
// Zero Chrome / zero Playwright / zero next build / zero live or DB calls.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import ts from 'typescript'
import { Root } from './studio-chat-harness/mini-react.mjs'

const require = createRequire(import.meta.url)
const React = require('react')

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SERVER_FLAG = 'STUDIO_FAILURE_REPORTS_ENABLED'
const CLIENT_FLAG = 'NEXT_PUBLIC_STUDIO_FAILURE_REPORTS_ENABLED'
const BASE_COMMIT = 'ae56e5d96a35c14581eddd453f5f924618639b6e'

const FILES = {
  errorHandler: 'lib/error-handler.ts',
  failureRoute: 'app/api/internal/failure/route.ts',
  errorPage: 'app/error.tsx',
  globalErrorPage: 'app/global-error.tsx',
  builderPage: 'app/builder/page.tsx',
}

function readRel(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8')
}

function fileExists(rel) {
  return fs.existsSync(path.join(ROOT, rel))
}

function gitShow(rev, rel) {
  const cleanEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')))
  return execFileSync('git', ['show', `${rev}:${rel}`], { cwd: ROOT, encoding: 'utf8', env: cleanEnv, maxBuffer: 20 * 1024 * 1024 })
}

function transpileCjs(code, filename) {
  return ts.transpileModule(code, {
    fileName: filename,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.React,
      esModuleInterop: true,
    },
  }).outputText
}

function loadTs(rel, { source, env = {}, deps = {}, globals = {}, bareVm = false } = {}) {
  const src = source ?? readRel(rel)
  const js = transpileCjs(src, rel)
  const mod = { exports: {} }
  const localRequire = (spec) => {
    if (Object.prototype.hasOwnProperty.call(deps, spec)) return deps[spec]
    if (spec === 'react') {
      return { __esModule: true, default: React, ...React }
    }
    throw new Error(`Unexpected import ${spec} from ${rel}`)
  }
  const sandbox = {
    module: mod,
    exports: mod.exports,
    require: localRequire,
    React,
    console: { log: () => {}, info: () => {}, warn: () => {}, error: () => {} },
    setTimeout,
    clearTimeout,
    AbortController,
    URL,
    Promise,
    Date,
    Math,
    JSON,
    Object,
    Array,
    Map,
    Set,
    Error,
    TypeError,
    RegExp,
    String,
    Number,
    Boolean,
    TextEncoder,
    Buffer,
    ...globals,
  }
  if (!bareVm) {
    sandbox.process = { env: { ...env } }
  }
  vm.runInNewContext(js, sandbox, { filename: rel })
  return mod.exports
}

function makeNextServerStub() {
  class FakeResponse {
    constructor(body, init = {}) {
      this._body = body
      this.status = init.status ?? 200
      const hdrs = new Map()
      for (const [k, v] of Object.entries(init.headers ?? {})) hdrs.set(k.toLowerCase(), String(v))
      this.headers = {
        get: (k) => hdrs.get(String(k).toLowerCase()) ?? null,
        entries: () => hdrs.entries(),
      }
    }
    async text() {
      return this._body == null ? '' : String(this._body)
    }
    async json() {
      return JSON.parse(await this.text())
    }
    static json(data, init = {}) {
      return new FakeResponse(JSON.stringify(data), {
        ...init,
        headers: { 'content-type': 'application/json', ...(init.headers ?? {}) },
      })
    }
  }
  return { NextResponse: FakeResponse }
}

function makeRequest(rawBody, { contentLength } = {}) {
  const buf = Buffer.from(typeof rawBody === 'string' ? rawBody : JSON.stringify(rawBody), 'utf8')
  const hdrs = new Map([['content-type', 'application/json']])
  if (contentLength !== undefined) hdrs.set('content-length', String(contentLength))
  return {
    headers: { get: (k) => hdrs.get(String(k).toLowerCase()) ?? null },
    async text() { return buf.toString('utf8') },
    async arrayBuffer() { return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) },
  }
}

function makeFakeClock(startMs = Date.UTC(2027, 0, 2, 12, 0, 0)) {
  let nowMs = startMs
  const timers = []
  let nextId = 1
  class FakeDate extends Date {
    constructor(...args) {
      if (args.length === 0) super(nowMs)
      else super(...args)
    }
    static now() { return nowMs }
  }
  const fakeSetTimeout = (fn, ms = 0) => {
    const id = nextId++
    timers.push({ id, fn, due: nowMs + Math.max(0, Number(ms) || 0), cancelled: false, ran: false })
    return id
  }
  const fakeClearTimeout = (id) => {
    const t = timers.find((x) => x.id === id)
    if (t) t.cancelled = true
  }
  const advance = (ms) => {
    nowMs += ms
    for (const t of timers) {
      if (!t.cancelled && !t.ran && t.due <= nowMs) {
        t.ran = true
        t.fn()
      }
    }
  }
  return { FakeDate, fakeSetTimeout, fakeClearTimeout, advance, timers, get now() { return nowMs } }
}

function loadRoute({ env = {}, session = null, fetchImpl, clock, logs = [] } = {}) {
  let authCalls = 0
  const logSink = {
    log: (...a) => logs.push({ level: 'log', args: a }),
    info: (...a) => logs.push({ level: 'info', args: a }),
    warn: (...a) => logs.push({ level: 'warn', args: a }),
    error: (...a) => logs.push({ level: 'error', args: a }),
  }
  const mod = loadTs(FILES.failureRoute, {
    env,
    globals: {
      console: logSink,
      fetch: fetchImpl ?? (async () => { throw new Error('unexpected outbound fetch') }),
      ...(clock ? { Date: clock.FakeDate, setTimeout: clock.fakeSetTimeout, clearTimeout: clock.fakeClearTimeout } : {}),
    },
    deps: {
      'next/server': makeNextServerStub(),
      'next-auth': {
        getServerSession: async () => {
          authCalls += 1
          return typeof session === 'function' ? session() : session
        },
      },
      '@/lib/auth-options': { authOptions: { providers: [] } },
    },
  })
  return { mod, getAuthCalls: () => authCalls }
}

/** Extract the Piece 080 onJobUpdate wrapper expression from app/builder/page.tsx and evaluate it. */
function evalBuilderJobUpdateOptions({ env, studioJobLedger, reportStudioFailure }) {
  const src = readRel(FILES.builderPage)
  const handlerMod = loadTs(FILES.errorHandler, { env })
  const m = src.match(/\.\.\.\(\s*STUDIO_JOB_LEDGER_ENABLED\s*&&\s*isStudioFailureReportsClientOn\(\)\s*\?\s*\{([\s\S]*?)\}\s*:\s*\{\}\s*\)/)
  if (!m) return null
  const snippet = `module.exports = (STUDIO_JOB_LEDGER_ENABLED && isStudioFailureReportsClientOn() ? {${m[1]}} : {})`
  const js = transpileCjs(snippet, 'builder-job-update-080.ts')
  const mod = { exports: {} }
  vm.runInNewContext(js, {
    module: mod,
    exports: mod.exports,
    STUDIO_JOB_LEDGER_ENABLED: true,
    isStudioFailureReportsClientOn: handlerMod.isStudioFailureReportsClientOn,
    studioJobLedger,
    reportStudioFailure,
  })
  return mod.exports
}

const SECRET_SENTINELS = [
  'sk-live-secret-9999',
  'mr-report-secret-key-xyz987654321',
  'alice-private@example.invalid',
  'user_cuid_secret_001',
  'https://private.internal.example/deck/42?token=secret',
  'TOP_SECRET_SLIDE_CONTENT_DO_NOT_LOG',
  'TypeError: secret stack frame',
]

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
    console.error(err)
  }
}

async function main() {
  console.log('Piece 080 (Surface failures without collecting chat or slide content):')

  await check('1. Strict switch discipline (STUDIO_FAILURE_REPORTS_ENABLED & NEXT_PUBLIC_STUDIO_FAILURE_REPORTS_ENABLED) + zero outside SDKs', async () => {
    const bare = loadTs(FILES.errorHandler, { bareVm: true })
    assert.equal(bare.STUDIO_FAILURE_REPORTS_CLIENT_FLAG, CLIENT_FLAG)
    assert.equal(bare.isStudioFailureReportsClientOn(), false, 'bare VM client switch defaults OFF')
    for (const val of [undefined, '', 'false', '0', '1', 'TRUE', 'yes']) {
      const env = val === undefined ? {} : { [CLIENT_FLAG]: val }
      const m = loadTs(FILES.errorHandler, { env })
      assert.equal(m.isStudioFailureReportsClientOn(), false, `client switch ${String(val)} must stay OFF`)
    }
    assert.equal(loadTs(FILES.errorHandler, { env: { [CLIENT_FLAG]: 'true' } }).isStudioFailureReportsClientOn(), true)

    assert.equal(fileExists(FILES.failureRoute), true, 'app/api/internal/failure/route.ts must exist')
    for (const val of [undefined, '', 'false', '0', '1', 'TRUE', 'yes']) {
      const env = val === undefined ? {} : { [SERVER_FLAG]: val }
      const logs = []
      const { mod, getAuthCalls } = loadRoute({ env, session: { user: { id: 'u1' } }, logs })
      const res = await mod.POST(makeRequest({ code: 'render_failure' }))
      assert.equal(res.status, 404, `server switch ${String(val)} returns 404`)
      assert.equal(getAuthCalls(), 0, `server switch ${String(val)} does not touch auth`)
      assert.equal(logs.length, 0, `server switch ${String(val)} logs nothing`)
    }

    // Zero outside SDK imports across all 5 files
    for (const rel of Object.values(FILES)) {
      const src = readRel(rel)
      assert.doesNotMatch(src, /@sentry|sentry-browser|datadog|bugsnag|posthog|rollbar|logrocket|mixpanel|amplitude/i, `${rel}: zero outside telemetry SDKs`)
    }
  })

  await check('2. Client boundaries & Builder onJobUpdate send ONLY fixed codes to same-origin POST /api/internal/failure (0 PII/URL/stack)', async () => {
    // 2a. OFF: zero fetch calls from error.tsx, global-error.tsx, reportStudioFailure, and Builder onJobUpdate
    const offFetches = []
    const offHandler = loadTs(FILES.errorHandler, {
      env: {},
      globals: { fetch: async (u, i) => { offFetches.push({ u, i }); return { status: 204 } } },
    })
    offHandler.reportStudioFailure('render_failure')
    offHandler.reportStudioFailure('job_timeout')
    assert.equal(offFetches.length, 0, 'OFF: reportStudioFailure makes 0 fetches')

    for (const rel of [FILES.errorPage, FILES.globalErrorPage]) {
      const pageMod = loadTs(rel, { env: {}, deps: { '@/lib/error-handler': offHandler } })
      const root = new Root()
      root.setElement(React.createElement(pageMod.default, { error: new Error('TOP_SECRET_SLIDE_CONTENT_DO_NOT_LOG') }))
      root.flush()
      root.unmount()
    }
    assert.equal(offFetches.length, 0, 'OFF: error boundaries make 0 fetches')

    // 2b. ON: error.tsx & global-error.tsx send ONLY {"code":"render_failure"} to /api/internal/failure
    const onFetches = []
    const onHandler = loadTs(FILES.errorHandler, {
      env: { [CLIENT_FLAG]: 'true' },
      globals: {
        fetch: async (url, init) => {
          onFetches.push({ url: String(url), method: init?.method, body: String(init?.body ?? ''), headers: init?.headers })
          return { status: 204 }
        },
      },
    })
    for (const rel of [FILES.errorPage, FILES.globalErrorPage]) {
      const pageMod = loadTs(rel, { env: { [CLIENT_FLAG]: 'true' }, deps: { '@/lib/error-handler': onHandler } })
      const noisyErr = new Error('TOP_SECRET_SLIDE_CONTENT_DO_NOT_LOG sk-live-secret-9999 alice-private@example.invalid')
      noisyErr.stack = 'TypeError: secret stack frame\n  at https://private.internal.example/deck/42?token=secret'
      noisyErr.digest = 'digest-secret'
      const root = new Root()
      root.setElement(React.createElement(pageMod.default, { error: noisyErr }))
      root.flush()
      root.unmount()
    }
    assert.equal(onFetches.length, 2, 'ON: both error.tsx and global-error.tsx send 1 render_failure report each')
    for (const f of onFetches) {
      assert.equal(f.url, '/api/internal/failure', 'same-origin relative path only')
      assert.equal(f.method, 'POST')
      assert.deepEqual(JSON.parse(f.body), { code: 'render_failure' }, 'body contains ONLY fixed code render_failure')
      for (const s of SECRET_SENTINELS) assert.equal(f.body.includes(s), false, `client body never leaks ${s}`)
    }

    // 2c. ON: invalid code ignored; rejected fetch swallowed (no unhandled rejection under --unhandled-rejections=strict)
    onFetches.length = 0
    onHandler.reportStudioFailure('A5_bypass')
    onHandler.reportStudioFailure('')
    assert.equal(onFetches.length, 0, 'invalid code never sent')

    const rejectHandler = loadTs(FILES.errorHandler, {
      env: { [CLIENT_FLAG]: 'true' },
      globals: { fetch: async () => { throw new Error('network down') } },
    })
    rejectHandler.reportStudioFailure('job_timeout')
    await new Promise((r) => setTimeout(r, 10))

    // 2d. ON: Builder onJobUpdate sends job_timeout ONLY for current socket + timed_out state (zero row fields leaked)
    const reported = []
    const ledgerCalls = []
    const optsOff = evalBuilderJobUpdateOptions({
      env: {},
      studioJobLedger: { onJobUpdate: (r, o) => ledgerCalls.push({ r, o }) },
      reportStudioFailure: (c) => reported.push(c),
    })
    assert.ok(optsOff !== null, 'app/builder/page.tsx wires Piece 080 onJobUpdate wrapper')
    assert.deepEqual(Object.keys(optsOff), [], 'OFF: Builder onJobUpdate wrapper yields empty object')

    const optsOn = evalBuilderJobUpdateOptions({
      env: { [CLIENT_FLAG]: 'true' },
      studioJobLedger: { onJobUpdate: (r, o) => ledgerCalls.push({ r, o }) },
      reportStudioFailure: (c) => reported.push(c),
    })
    assert.equal(typeof optsOn.onJobUpdate, 'function', 'ON: Builder overrides onJobUpdate')
    const baseRow = {
      job_id: 'secret-job-id-123',
      kind: 'deck_build',
      seq: 2,
      presentation_id: 'secret-pres-999',
      failure: { code: 'deadline_exceeded', retryable: true },
    }
    optsOn.onJobUpdate({ ...baseRow, state: 'running' }, { sessionId: 'secret-sess', isCurrent: () => true })
    optsOn.onJobUpdate({ ...baseRow, state: 'failed' }, { sessionId: 'secret-sess', isCurrent: () => true })
    optsOn.onJobUpdate({ ...baseRow, state: 'done' }, { sessionId: 'secret-sess', isCurrent: () => true })
    optsOn.onJobUpdate({ ...baseRow, state: 'timed_out' }, { sessionId: 'secret-sess', isCurrent: () => false })
    assert.deepEqual(reported, [], 'non-timed_out or stale socket rows send 0 reports')
    optsOn.onJobUpdate({ ...baseRow, state: 'timed_out' }, { sessionId: 'secret-sess', isCurrent: () => true })
    assert.deepEqual(reported, ['job_timeout'], 'current socket timed_out sends exact fixed code job_timeout')
    assert.equal(ledgerCalls.length, 5, 'underlying studioJobLedger.onJobUpdate still receives all rows')
  })

  await check('3. POST /api/internal/failure auth (401), strict allowlist (400), 3-field operational log, and A7 relay privacy', async () => {
    const baseEnv = {
      [SERVER_FLAG]: 'true',
      VERCEL_ENV: 'uat',
      VERCEL_GIT_COMMIT_SHA: '060f3389045f8f639e0568130fd40148c7f7749c',
      MODEL_ROUTER_URL: 'https://router.example.test',
      MODEL_ROUTER_ALERTS_REPORT_KEY: 'mr-report-secret-key-xyz987654321',
    }

    // 3a. Signed out -> 401, 0 logs, 0 relays
    {
      const logs = []
      const relays = []
      const { mod } = loadRoute({
        env: baseEnv,
        session: null,
        logs,
        fetchImpl: async (u, i) => { relays.push({ u, i }); return { ok: true, status: 202 } },
      })
      const res = await mod.POST(makeRequest({ code: 'render_failure' }))
      assert.equal(res.status, 401, 'signed-out request rejected with 401')
      assert.equal(logs.length, 0, '401 emits 0 logs')
      assert.equal(relays.length, 0, '401 triggers 0 relays')
    }

    // 3b. Invalid / non-allowlisted / extra-field / malformed payloads -> 400 without echoing input
    {
      const logs = []
      const relays = []
      const { mod } = loadRoute({
        env: baseEnv,
        session: { user: { id: 'user_cuid_secret_001', email: 'alice-private@example.invalid' } },
        logs,
        fetchImpl: async (u, i) => { relays.push({ u, i }); return { ok: true, status: 202 } },
      })
      for (const bad of [
        '{not json',
        '[]',
        '{}',
        { code: 'A5' },
        { code: 'bypass' },
        { code: 'TOP_SECRET_SLIDE_CONTENT_DO_NOT_LOG' },
        { code: 'render_failure', extra: 'TOP_SECRET_SLIDE_CONTENT_DO_NOT_LOG' },
        { code: 'job_timeout', url: 'https://private.internal.example/deck/42?token=secret' },
      ]) {
        const res = await mod.POST(makeRequest(bad))
        assert.equal(res.status, 400, `bad payload ${JSON.stringify(bad)} returns 400`)
        const bodyTxt = await res.text()
        assert.equal(bodyTxt.includes('TOP_SECRET_SLIDE_CONTENT_DO_NOT_LOG'), false, '400 never echoes submitted text')
        assert.equal(bodyTxt.includes('private.internal.example'), false, '400 never echoes URLs')
      }
      assert.equal(logs.length, 0, 'bad payloads emit 0 logs')
      assert.equal(relays.length, 0, 'bad payloads trigger 0 relays')
    }

    // 3c. render_failure -> 204, logs ONLY {code, environment, releaseVersion}, 0 Router relay (never A5 bypass!)
    {
      const logs = []
      const relays = []
      const { mod } = loadRoute({
        env: baseEnv,
        session: { user: { id: 'user_cuid_secret_001', email: 'alice-private@example.invalid' } },
        logs,
        fetchImpl: async (u, i) => { relays.push({ u, i }); return { ok: true, status: 202 } },
      })
      const res = await mod.POST(makeRequest({ code: 'render_failure' }))
      assert.equal(res.status, 204, 'render_failure returns 204')
      assert.equal(res.headers.get('cache-control'), 'no-store')
      assert.equal(relays.length, 0, 'render_failure NEVER relays to Router (never labels ordinary exception as A5 bypass)')
      assert.equal(logs.length, 1, 'render_failure emits exactly 1 operational log line')
      const logStr = logs[0].args.map(String).join(' ')
      const parsed = JSON.parse(logStr)
      assert.deepEqual(Object.keys(parsed).sort(), ['code', 'environment', 'releaseVersion'], 'log contains ONLY code, environment, releaseVersion')
      assert.equal(parsed.code, 'render_failure')
      assert.equal(parsed.environment, 'uat')
      assert.equal(parsed.releaseVersion, '060f3389045f8f639e0568130fd40148c7f7749c')
      for (const s of SECRET_SENTINELS) assert.equal(logStr.includes(s), false, `log never leaks ${s}`)
    }

    // 3d. job_timeout -> 204, logs ONLY 3 fields, relays fixed A7 report under report scope to Router
    {
      const logs = []
      const relays = []
      const { mod } = loadRoute({
        env: baseEnv,
        session: { user: { id: 'user_cuid_secret_001', email: 'alice-private@example.invalid' } },
        logs,
        fetchImpl: async (u, i) => {
          relays.push({ url: String(u), method: i?.method, headers: i?.headers, body: String(i?.body ?? ''), hasSignal: Boolean(i?.signal) })
          return { ok: true, status: 202 }
        },
      })
      const res = await mod.POST(makeRequest({ code: 'job_timeout' }))
      assert.equal(res.status, 204, 'job_timeout returns 204')
      assert.equal(logs.length, 1, 'job_timeout emits 1 operational log line')
      const logStr = logs[0].args.map(String).join(' ')
      assert.deepEqual(JSON.parse(logStr), {
        code: 'job_timeout',
        environment: 'uat',
        releaseVersion: '060f3389045f8f639e0568130fd40148c7f7749c',
      })
      assert.equal(relays.length, 1, 'job_timeout relays 1 A7 report')
      assert.equal(relays[0].url, 'https://router.example.test/v1/alerts/report')
      assert.equal(relays[0].method, 'POST')
      assert.equal(relays[0].headers.Authorization, 'Bearer mr-report-secret-key-xyz987654321')
      assert.equal(relays[0].hasSignal, true, 'A7 relay passes AbortController signal')
      const relayPayload = JSON.parse(relays[0].body)
      assert.deepEqual(Object.keys(relayPayload).sort(), ['level', 'service', 'signal', 'summary'], 'exact Router /v1/alerts/report field set')
      assert.equal(relayPayload.signal, 'A7', 'relays fixed A7 signal (never A5)')
      assert.equal(relayPayload.service, 'studio')
      assert.equal(relayPayload.level, 'P2')
      assert.ok(relayPayload.summary.length >= 1 && relayPayload.summary.length <= 200 && /^[\x20-\x7e]+$/.test(relayPayload.summary), 'Router summary one-line printable ASCII <=200')
      for (const s of SECRET_SENTINELS) {
        assert.equal(logStr.includes(s), false, `log never leaks ${s}`)
        assert.equal(relays[0].body.includes(s), false, `relay body never leaks ${s}`)
      }
    }

    // 3e. Without destination (MODEL_ROUTER_URL or MODEL_ROUTER_ALERTS_REPORT_KEY absent) -> clean no-op, 204
    for (const missingEnv of [
      { [SERVER_FLAG]: 'true', VERCEL_ENV: 'uat', MODEL_ROUTER_URL: '', MODEL_ROUTER_ALERTS_REPORT_KEY: 'mr-report-secret-key-xyz987654321' },
      { [SERVER_FLAG]: 'true', VERCEL_ENV: 'uat', MODEL_ROUTER_URL: 'https://router.example.test', MODEL_ROUTER_ALERTS_REPORT_KEY: '' },
    ]) {
      const logs = []
      const relays = []
      const { mod } = loadRoute({
        env: missingEnv,
        session: { user: { id: 'user_no_dest' } },
        logs,
        fetchImpl: async (u, i) => { relays.push({ u, i }); return { ok: true, status: 202 } },
      })
      const res = await mod.POST(makeRequest({ code: 'job_timeout' }))
      assert.equal(res.status, 204, 'missing destination still returns 204 cleanly')
      assert.equal(logs.length, 1, 'still emits 3-field operational log')
      assert.equal(relays.length, 0, '0 outbound calls when destination unconfigured')
    }
  })

  await check('4. Rate limit once per session per minute (isolated across sessions; resets after 60s)', async () => {
    const clock = makeFakeClock()
    const logs = []
    const relays = []
    let activeUser = 'session-user-A'
    const { mod } = loadRoute({
      env: {
        [SERVER_FLAG]: 'true',
        VERCEL_ENV: 'production',
        VERCEL_GIT_COMMIT_SHA: 'abcdef1',
        MODEL_ROUTER_URL: 'https://router.example.test',
        MODEL_ROUTER_ALERTS_REPORT_KEY: 'mr-report-secret-key-xyz987654321',
      },
      session: () => ({ user: { id: activeUser } }),
      clock,
      logs,
      fetchImpl: async (u, i) => { relays.push({ u, i }); return { ok: true, status: 202 } },
    })

    // First report for A -> 204 (1 log, 1 relay)
    const r1 = await mod.POST(makeRequest({ code: 'job_timeout' }))
    assert.equal(r1.status, 204)
    assert.equal(logs.length, 1)
    assert.equal(relays.length, 1)

    // Repeat for A at +10s -> rate-limited 429, 0 extra logs, 0 extra relays
    clock.advance(10_000)
    const r2 = await mod.POST(makeRequest({ code: 'render_failure' }))
    assert.equal(r2.status, 429, 'second report from same session within 60s is rate-limited (429)')
    assert.equal(logs.length, 1, 'rate-limited request emits 0 logs')
    assert.equal(relays.length, 1, 'rate-limited request triggers 0 relays')

    // Different session B at +10s -> allowed 204
    activeUser = 'session-user-B'
    const r3 = await mod.POST(makeRequest({ code: 'job_timeout' }))
    assert.equal(r3.status, 204, 'different session is not blocked by session A limit')
    assert.equal(logs.length, 2)
    assert.equal(relays.length, 2)

    // Back to A at +60_001ms since r1 -> allowed again 204
    activeUser = 'session-user-A'
    clock.advance(50_001)
    const r4 = await mod.POST(makeRequest({ code: 'job_timeout' }))
    assert.equal(r4.status, 204, 'same session allowed again after 60s window')
    assert.equal(logs.length, 3)
    assert.equal(relays.length, 3)
  })

  await check('5. Server-side A7 relay enforces 1s AbortController timeout and still returns 204 with 0 secret/URL leakage', async () => {
    const clock = makeFakeClock()
    const logs = []
    let capturedSignal = null
    let markFetchStarted
    const fetchStarted = new Promise((resolve) => { markFetchStarted = resolve })
    const { mod } = loadRoute({
      env: {
        [SERVER_FLAG]: 'true',
        VERCEL_ENV: 'production',
        VERCEL_GIT_COMMIT_SHA: 'abcdef1',
        MODEL_ROUTER_URL: 'https://router.example.test',
        MODEL_ROUTER_ALERTS_REPORT_KEY: 'mr-report-secret-key-xyz987654321',
      },
      session: { user: { id: 'timeout-user' } },
      clock,
      logs,
      fetchImpl: (_url, init) => new Promise((_resolve, reject) => {
        capturedSignal = init?.signal
        markFetchStarted()
        init?.signal?.addEventListener('abort', () => reject(new Error('Aborted at 1000ms')))
      }),
    })

    const pendingRes = mod.POST(makeRequest({ code: 'job_timeout' }))
    await fetchStarted
    assert.ok(capturedSignal, 'relay passes AbortSignal to fetch')
    assert.equal(capturedSignal.aborted, false, 'not yet aborted before 1000ms')
    clock.advance(999)
    assert.equal(capturedSignal.aborted, false, 'still open at 999ms')
    clock.advance(1)
    assert.equal(capturedSignal.aborted, true, 'aborted at exactly 1000ms')

    const res = await pendingRes
    assert.equal(res.status, 204, 'aborted A7 relay still returns 204 cleanly')
    assert.equal(logs.length, 1, 'no error stack/secret/URL logged on abort')
    const allLogs = logs.map((l) => l.args.map(String).join(' ')).join('\n')
    assert.equal(allLogs.includes('mr-report-secret-key'), false, 'never logs report key')
    assert.equal(allLogs.includes('router.example.test'), false, 'never logs router URL')
  })

  await check('6. CA2-2427 / CA2-2565 OFF parity & exact byte-for-byte strip recovery to 060f3389', async () => {
    const stripMod = await import('./studio-080-cost-alerts-strip.mjs')
    assert.equal(stripMod.COST_ALERTS_080_BASE_COMMIT, BASE_COMMIT)
    assert.equal(stripMod.stripCostAlerts080Later.stripFirst, true, 'stripCostAlerts080Later sets stripFirst=true')
    for (const rel of stripMod.COST_ALERTS_080_MODIFIED_FILES) {
      const head = readRel(rel)
      const base = gitShow(BASE_COMMIT, rel)
      const stripped = stripMod.stripCostAlerts080(rel, head)
      assert.equal(stripped, base, `${rel}: stripCostAlerts080 recovers ${BASE_COMMIT.slice(0, 8)} byte-for-byte`)
      assert.equal(stripMod.stripCostAlerts080Later(rel, base), base, `${rel}: idempotent on base`)
      assert.throws(() => stripMod.stripCostAlerts080(rel, base), /expected exact 1 match/, `${rel}: strict strip fails closed on missing hunk`)
    }
    const registry = await import('./studio-later-changes.mjs')
    assert.ok(registry.LATER_STRIPS.includes(stripMod.stripCostAlerts080Later), 'registered in studio-later-changes.mjs')
    for (const scopeFile of stripMod.COST_ALERTS_080_SCOPE_FILES) {
      assert.ok(registry.LATER_CHANGE_FILES.has(scopeFile), `${scopeFile} registered in LATER_CHANGE_FILES`)
    }
    const strippedReg = stripMod.stripCostAlerts080Later('scripts/studio-later-changes.mjs', readRel('scripts/studio-later-changes.mjs'))
    assert.equal(strippedReg.includes('studio-080-cost-alerts-strip.mjs'), false, 'stripCostAlerts080Later strips both LATER_CHANGE_FILES and LATER_STRIPS lines')
  })

  console.log(`Piece 080 summary: ${passed} passed, ${failed} failed`)
  if (failed > 0) process.exitCode = 1
}

main().catch((err) => {
  console.error(err)
  process.exitCode = 1
})
