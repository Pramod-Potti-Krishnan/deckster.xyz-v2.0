// OWNER-G: Offline proof & mutation suite for CA2-064 Doc D T2 Template-Upload Custody Sender Seam.
// Flag: NEXT_PUBLIC_STUDIO_TEMPLATE_UPLOAD_INTENT_ENABLED (exact "true", default OFF).
// Plain node: transpile + vm, 0 network, 0 DB, 0 installs.
// Run: node scripts/test-studio-template-upload-intent.mjs
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import {
  STUDIO_TEMPLATE_UPLOAD_INTENT_BASE_COMMIT,
  STUDIO_TEMPLATE_UPLOAD_INTENT_ENV_BLOCK,
  STUDIO_TEMPLATE_UPLOAD_INTENT_FLAGS,
  STUDIO_TEMPLATE_UPLOAD_INTENT_REGISTRY_LINES,
  STUDIO_TEMPLATE_UPLOAD_INTENT_SCOPE_FILES,
  stripStudioTemplateUploadIntent,
} from './studio-template-upload-intent-strip.mjs'
import { LATER_CHANGE_FILES, LATER_STRIPS, stripLaterChanges, stripLaterEnvBlocks } from './studio-later-changes.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8')
const plain = (v) => JSON.parse(JSON.stringify(v))
const git = (...args) =>
  execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] })

const INTENT_LIB = 'lib/studio-template-upload-intent.ts'
const UPLOAD_LIB = 'lib/researcher-upload.ts'
const PROXY_ROUTE = 'app/api/researcher/upload/[step]/route.ts'
const DIALOG_FILE = 'components/template-ingest-dialog.tsx'
const RESEARCHER_ORIGIN = 'https://researcher.example.invalid'
const STORAGE_PUT_URL = 'https://storage.example.invalid/bucket/signed-put?sig=1'

function compileTs(src, rel) {
  const res = ts.transpileModule(src, {
    fileName: rel,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
    reportDiagnostics: true,
  })
  const errors = (res.diagnostics || []).filter((d) => d.category === ts.DiagnosticCategory.Error)
  assert.equal(errors.length, 0, `TS diagnostics in ${rel}: ${errors[0]?.messageText ?? ''}`)
  return res.outputText
}

function loadModule(rel, { env = {}, deps = {}, globals = {}, sourceOverrides = {}, moduleCache = new Map() } = {}) {
  const src = sourceOverrides[rel] ?? read(rel)
  const mod = { exports: {} }
  const reqFn = (id) => {
    if (id in deps) return deps[id]
    if (id === 'node:crypto' || id === 'crypto') return { ...crypto, default: crypto }
    const map = {
      '@/lib/studio-template-upload-intent': INTENT_LIB,
      '@/lib/researcher-upload': UPLOAD_LIB,
      '@/lib/researcher-upload-proxy': 'lib/researcher-upload-proxy.ts',
      '@/lib/researcher-ingest-status-auth': 'lib/researcher-ingest-status-auth.ts',
      '@/lib/upload-session-token': 'lib/upload-session-token.ts',
      '@/lib/researcher-session-token': 'lib/researcher-session-token.ts',
    }
    if (id in map) {
      const target = map[id]
      if (!moduleCache.has(target)) {
        moduleCache.set(target, loadModule(target, { env, deps, globals, sourceOverrides, moduleCache }))
      }
      return moduleCache.get(target)
    }
    throw new Error(`Unexpected import ${id} in ${rel}`)
  }
  const sandbox = {
    module: mod,
    exports: mod.exports,
    require: reqFn,
    process: { env },
    console: { log() {}, warn() {}, error() {}, info() {} },
    URL,
    URLSearchParams,
    Buffer,
    TextEncoder,
    TextDecoder,
    AbortSignal,
    Response,
    Headers,
    setTimeout,
    clearTimeout,
    ...globals,
  }
  vm.runInNewContext(compileTs(src, rel), sandbox, { filename: rel })
  return mod.exports
}

function jsonResp(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ 'content-type': 'application/json' }),
    text: async () => JSON.stringify(body),
    json: async () => body,
  }
}

function makeFakeFile(name = 'corp-template.pptx', type = 'application/vnd.openxmlformats-officedocument.presentationml.presentation') {
  return { name, type, size: 1024 }
}

async function runBehaviorChecks(sourceOverrides = {}) {
  // 1. Unit tests on lib/studio-template-upload-intent.ts
  {
    for (const val of [undefined, '', 'false', '1', 'TRUE', ' true', 'true ']) {
      const env = {}
      if (val !== undefined) env.NEXT_PUBLIC_STUDIO_TEMPLATE_UPLOAD_INTENT_ENABLED = val
      const mod = loadModule(INTENT_LIB, { env, sourceOverrides })
      assert.equal(mod.STUDIO_TEMPLATE_UPLOAD_INTENT_ENABLED, false, `flag=${JSON.stringify(val)} must be OFF`)
      assert.equal(mod.isStudioTemplateUploadIntentEnabled(env), false)
      const base = { session_id: 's1', filename: 'a.pptx', content_type: 'application/octet-stream' }
      const body = plain(mod.buildStorageUploadUrlBody(base, 'template_ingest'))
      assert.deepEqual(body, base, 'OFF must not add intent')
      assert.equal('intent' in body, false)
    }

    const onMod = loadModule(INTENT_LIB, {
      env: { NEXT_PUBLIC_STUDIO_TEMPLATE_UPLOAD_INTENT_ENABLED: 'true' },
      sourceOverrides,
    })
    assert.equal(onMod.STUDIO_TEMPLATE_UPLOAD_INTENT_ENABLED, true)
    assert.equal(onMod.TEMPLATE_UPLOAD_INTENT, 'template_ingest')
    assert.equal(onMod.isTemplateIngestIntent('template_ingest'), true)
    for (const other of [undefined, null, '', 'composer_template', 'deck', 'TEMPLATE_INGEST']) {
      assert.equal(onMod.isTemplateIngestIntent(other), false, `non-template intent ${JSON.stringify(other)} must return false`)
      const base = { session_id: 's1', filename: 'a.pdf', content_type: 'application/pdf' }
      const body = plain(onMod.buildStorageUploadUrlBody(base, other))
      assert.deepEqual(body, base, `ordinary upload (${JSON.stringify(other)}) must omit intent`)
      assert.equal('intent' in body, false)
    }

    const withIntent = plain(
      onMod.buildStorageUploadUrlBody(
        { session_id: 's1', filename: 'deck.pptx', content_type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' },
        'template_ingest'
      )
    )
    assert.equal(withIntent.intent, 'template_ingest')

    // assertTemplateUploadSessionToken fail-closed checks
    assert.deepEqual(
      plain(onMod.assertTemplateUploadSessionToken({ header: 'X-Deckster-Session-Token', token: '  v1.tok.abc  ' })),
      { 'X-Deckster-Session-Token': 'v1.tok.abc' }
    )
    for (const bad of [
      null,
      undefined,
      { header: 'X-Deckster-Session-Token', token: '' },
      { header: 'X-Deckster-Session-Token', token: '   ' },
      { header: 'X-Wrong-Header', token: 'v1.tok.abc' },
    ]) {
      assert.throws(() => onMod.assertTemplateUploadSessionToken(bad), /X-Deckster-Session-Token/)
    }
  }

  // Helper to run real lib/researcher-upload.ts
  async function runUpload({ env = {}, intent, userId = 'cm1234567890abcdefghijklm', sessionId = 'sess-tpl-1', tokenResponder, storageOnly = false }) {
    const calls = []
    let mintCounter = 0
    const fetchStub = async (url, init = {}) => {
      const u = String(url)
      calls.push({ url: u, method: init.method || 'GET', headers: init.headers ? plain(init.headers) : {}, body: init.body })
      if (u.startsWith('/api/researcher/session-token')) {
        mintCounter += 1
        if (tokenResponder) return tokenResponder(mintCounter, u)
        return jsonResp(200, {
          header: 'X-Deckster-Session-Token',
          token: `v1.fresh-tok-${mintCounter}`,
          ttl_seconds: 900,
          expires_at: Math.floor(Date.now() / 1000) + 900,
        })
      }
      if (u.includes('sessions/create') || u.includes('create-session')) {
        return jsonResp(200, { session_id: sessionId })
      }
      if (u.includes('storage-upload-url')) {
        return jsonResp(200, { signed_url: STORAGE_PUT_URL, storage_path: `uploads/${sessionId}/corp-template.pptx` })
      }
      if (u === STORAGE_PUT_URL) {
        return jsonResp(200, {})
      }
      if (u.includes('process-uploaded')) {
        return jsonResp(202, { storage_path: `uploads/${sessionId}/corp-template.pptx`, job_id: 'job-1', file_name: 'corp-template.pptx' })
      }
      throw new Error(`Unexpected fetch URL: ${u}`)
    }
    const mod = loadModule(UPLOAD_LIB, {
      env,
      deps: {
        '@/lib/config': { getKnowledgeServiceUrl: () => RESEARCHER_ORIGIN },
        '@/lib/service-url': { requireServiceUrl: (_label, vals) => vals[0].value },
      },
      globals: { fetch: fetchStub },
      sourceOverrides,
    })
    const result = await mod.uploadFileToResearcher({
      sessionId,
      userId,
      file: makeFakeFile(),
      intent,
      storageOnly,
    })
    return { result, calls, mintCounter }
  }

  // 2. Flag OFF + template_ingest -> 100% unchanged (no intent on storage-upload-url, no token mint)
  {
    const { calls } = await runUpload({
      env: { NEXT_PUBLIC_STUDIO_TEMPLATE_UPLOAD_INTENT_ENABLED: 'false' },
      intent: 'template_ingest',
    })
    assert.equal(calls.filter((c) => c.url.startsWith('/api/researcher/session-token')).length, 0, 'OFF must not mint token')
    const prep = calls.find((c) => c.url.endsWith('/api/v1/files/storage-upload-url'))
    assert.ok(prep)
    const prepBody = JSON.parse(prep.body)
    assert.deepEqual(prepBody, {
      session_id: 'sess-tpl-1',
      filename: 'corp-template.pptx',
      content_type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    })
    assert.equal('intent' in prepBody, false, 'OFF must not send intent on storage-upload-url')
    assert.equal('X-Deckster-Session-Token' in prep.headers, false, 'OFF must not add token header')
  }

  // 3. Flag ON + ordinary / non-template upload -> 100% unchanged (no intent, no extra mint)
  for (const ordinaryIntent of [undefined, 'composer_template']) {
    const { calls } = await runUpload({
      env: { NEXT_PUBLIC_STUDIO_TEMPLATE_UPLOAD_INTENT_ENABLED: 'true' },
      intent: ordinaryIntent,
      storageOnly: ordinaryIntent === 'composer_template',
    })
    assert.equal(calls.filter((c) => c.url.startsWith('/api/researcher/session-token')).length, 0, 'ordinary upload must not mint template token')
    const prep = calls.find((c) => c.url.endsWith('/api/v1/files/storage-upload-url'))
    assert.ok(prep)
    const prepBody = JSON.parse(prep.body)
    assert.equal('intent' in prepBody, false, `ordinary upload (${String(ordinaryIntent)}) must omit intent`)
    assert.equal('X-Deckster-Session-Token' in prep.headers, false)
  }

  // 4. Flag ON + template_ingest (Direct mode) -> freshly mints X-Deckster-Session-Token & sends intent: "template_ingest"
  {
    // Share module cache across two uploads to verify forceRefresh mints a fresh token on each upload
    const sharedCache = new Map()
    let mintSeq = 0
    const recordedPreps = []
    const fetchStub = async (url, init = {}) => {
      const u = String(url)
      if (u.startsWith('/api/researcher/session-token')) {
        mintSeq += 1
        return jsonResp(200, {
          header: 'X-Deckster-Session-Token',
          token: `v1.fresh-tok-${mintSeq}`,
          ttl_seconds: 900,
          expires_at: Math.floor(Date.now() / 1000) + 900,
        })
      }
      if (u.includes('sessions/create')) return jsonResp(200, { session_id: 'sess-tpl-fresh' })
      if (u.includes('storage-upload-url')) {
        recordedPreps.push({ headers: plain(init.headers), body: JSON.parse(init.body) })
        return jsonResp(200, { signed_url: STORAGE_PUT_URL, storage_path: 'uploads/sess-tpl-fresh/corp-template.pptx' })
      }
      if (u === STORAGE_PUT_URL) return jsonResp(200, {})
      if (u.includes('process-uploaded')) return jsonResp(202, { storage_path: 'uploads/sess-tpl-fresh/corp-template.pptx', job_id: 'j1', file_name: 'corp-template.pptx' })
      throw new Error(`Unexpected URL ${u}`)
    }
    const mod = loadModule(UPLOAD_LIB, {
      env: { NEXT_PUBLIC_STUDIO_TEMPLATE_UPLOAD_INTENT_ENABLED: 'true' },
      deps: {
        '@/lib/config': { getKnowledgeServiceUrl: () => RESEARCHER_ORIGIN },
        '@/lib/service-url': { requireServiceUrl: (_label, vals) => vals[0].value },
      },
      globals: { fetch: fetchStub },
      sourceOverrides,
      moduleCache: sharedCache,
    })
    await mod.uploadFileToResearcher({ sessionId: 'sess-tpl-fresh', userId: 'cm1234567890abcdefghijklm', file: makeFakeFile(), intent: 'template_ingest' })
    await mod.uploadFileToResearcher({ sessionId: 'sess-tpl-fresh', userId: 'cm1234567890abcdefghijklm', file: makeFakeFile(), intent: 'template_ingest' })
    assert.equal(mintSeq, 2, 'must freshly mint (forceRefresh) before each template_ingest storage-upload-url call')
    assert.equal(recordedPreps.length, 2)
    assert.equal(recordedPreps[0].headers['X-Deckster-Session-Token'], 'v1.fresh-tok-1')
    assert.equal(recordedPreps[1].headers['X-Deckster-Session-Token'], 'v1.fresh-tok-2')
    assert.equal(recordedPreps[0].body.intent, 'template_ingest')
    assert.equal(recordedPreps[1].body.intent, 'template_ingest')
  }

  // 5. Flag ON + template_ingest -> FAIL CLOSED BEFORE any storage-upload-url fetch when token missing/disabled/refused/anonymous
  const failCases = [
    { name: 'token_enabled: false', tokenResponder: () => jsonResp(200, { token_enabled: false }) },
    { name: '404 route dark', tokenResponder: () => jsonResp(404, { error: 'Not found' }) },
    { name: '503 mint error', tokenResponder: () => jsonResp(503, { error: 'unavailable' }) },
    { name: 'empty token', tokenResponder: () => jsonResp(200, { header: 'X-Deckster-Session-Token', token: '   ', ttl_seconds: 900, expires_at: 9999999999 }) },
    { name: '403 session_not_owned', tokenResponder: () => jsonResp(403, { error: 'session_not_owned' }) },
    { name: 'network throw', tokenResponder: () => { throw new Error('network down') } },
    {
      name: 'anonymous userId',
      userId: 'anonymous',
      tokenResponder: () => jsonResp(200, { header: 'X-Deckster-Session-Token', token: 'v1.should-never-mint', ttl_seconds: 900, expires_at: 9999999999 }),
    },
  ]
  for (const fc of failCases) {
    const seenUrls = []
    const fetchStub = async (url) => {
      const u = String(url)
      seenUrls.push(u)
      if (u.startsWith('/api/researcher/session-token')) return fc.tokenResponder()
      if (u.includes('sessions/create')) return jsonResp(200, { session_id: 'sess-fail-1' })
      throw new Error(`storage-upload-url MUST NOT be called on fail-closed case: ${fc.name} (saw ${u})`)
    }
    const mod = loadModule(UPLOAD_LIB, {
      env: { NEXT_PUBLIC_STUDIO_TEMPLATE_UPLOAD_INTENT_ENABLED: 'true' },
      deps: {
        '@/lib/config': { getKnowledgeServiceUrl: () => RESEARCHER_ORIGIN },
        '@/lib/service-url': { requireServiceUrl: (_label, vals) => vals[0].value },
      },
      globals: { fetch: fetchStub },
      sourceOverrides,
    })
    let threw = false
    try {
      await mod.uploadFileToResearcher({
        sessionId: 'sess-fail-1',
        userId: fc.userId ?? 'cm1234567890abcdefghijklm',
        file: makeFakeFile(),
        intent: 'template_ingest',
      })
    } catch (err) {
      threw = true
      assert.ok(
        err && typeof err.message === 'string' && err.message.length > 0 &&
        (err.name === 'TemplateUploadAuthError' || err.name === 'UploadSessionRefusedError'),
        `unexpected error shape: ${String(err?.name)} ${String(err?.message)}`
      )
    }
    assert.equal(threw, true, `fail-closed case "${fc.name}" must throw`)
    assert.equal(
      seenUrls.some((u) => u.includes('storage-upload-url')),
      false,
      `fail-closed case "${fc.name}" must NEVER call storage-upload-url`
    )
  }

  // 6. Proxy mode: uploadFileToResearcher -> /api/researcher/upload/storage-upload-url -> real route forwards intent + server-minted X-Deckster-Session-Token
  {
    const { calls } = await runUpload({
      env: {
        NEXT_PUBLIC_STUDIO_TEMPLATE_UPLOAD_INTENT_ENABLED: 'true',
        NEXT_PUBLIC_STUDIO_RESEARCHER_PROXY_ENABLED: 'true',
      },
      intent: 'template_ingest',
    })
    const proxyPrep = calls.find((c) => c.url.startsWith('/api/researcher/upload/storage-upload-url'))
    assert.ok(proxyPrep, 'proxy mode must call same-origin /api/researcher/upload/storage-upload-url')
    assert.equal(JSON.parse(proxyPrep.body).intent, 'template_ingest')

    // Verify real app/api/researcher/upload/[step]/route.ts forwards intent + mints X-Deckster-Session-Token
    const upstreamCalls = []
    class FakeNextResponse {
      constructor(body, init = {}) { this.body = body; this.status = init.status ?? 200; this.headers = init.headers ?? {} }
      static json(body, init = {}) { return new FakeNextResponse(body, init) }
    }
    const route = loadModule(PROXY_ROUTE, {
      env: {
        STUDIO_RESEARCHER_PROXY_ENABLED: 'true',
        KNOWLEDGE_API_KEY: 'test-knowledge-key',
        RESEARCHER_SESSION_TOKEN_SECRET: 'test-researcher-session-secret-min-32-bytes',
      },
      deps: {
        'next/server': { NextResponse: FakeNextResponse, NextRequest: class {} },
        'next-auth': { getServerSession: async () => ({ user: { id: 'cm1234567890abcdefghijklm', email: 'u@example.invalid' } }) },
        '@/lib/auth-options': { authOptions: {} },
        '@/lib/config': { getKnowledgeServiceUrl: () => RESEARCHER_ORIGIN },
        '@/lib/prisma': { prisma: { chatSession: { findUnique: async () => ({ userId: 'cm1234567890abcdefghijklm', status: 'active' }) } } },
        '@/lib/service-url': { ServiceUrlConfigError: class extends Error {} },
      },
      globals: {
        fetch: async (url, init) => {
          upstreamCalls.push({ url: String(url), headers: plain(init.headers), body: JSON.parse(init.body) })
          return jsonResp(200, { signed_url: STORAGE_PUT_URL, storage_path: 'uploads/s/f.pptx' })
        },
      },
      sourceOverrides,
    })
    const resp = await route.POST(
      {
        nextUrl: { searchParams: new URLSearchParams({ session_id: 'sess-tpl-1', owner: 'id' }) },
        json: async () => JSON.parse(proxyPrep.body),
      },
      { params: Promise.resolve({ step: 'storage-upload-url' }) }
    )
    assert.equal(resp.status, 200)
    assert.equal(upstreamCalls.length, 1)
    assert.equal(upstreamCalls[0].url, `${RESEARCHER_ORIGIN}/api/v1/files/storage-upload-url`)
    assert.equal(upstreamCalls[0].body.intent, 'template_ingest')
    assert.ok(typeof upstreamCalls[0].headers['X-Deckster-Session-Token'] === 'string' && upstreamCalls[0].headers['X-Deckster-Session-Token'].startsWith('v1.'))
    assert.equal(upstreamCalls[0].headers['X-API-Key'], 'test-knowledge-key')
  }
}

let passed = 0
async function check(name, fn) {
  await fn()
  passed += 1
  console.log(`PASS [${passed}]: ${name}`)
}

const stripPeers = (rel, text) => {
  const idx = LATER_STRIPS.indexOf(stripStudioTemplateUploadIntent)
  return idx === -1
    ? text
    : LATER_STRIPS.slice(idx + 1).reduceRight((out, s) => s(rel, out) ?? out, text)
}

await check('1. All behavioral checks (flag OFF parity, ordinary upload unchanged, template_ingest intent + fresh token, fail-closed before fetch, proxy forwarding)', async () => {
  await runBehaviorChecks()
})

await check('2. TemplateIngestDialog pre-creates DB session row before upload when flag ON (so session-token mint succeeds)', () => {
  const dlg = read(DIALOG_FILE)
  const idxFlag = dlg.indexOf("process.env.NEXT_PUBLIC_STUDIO_TEMPLATE_UPLOAD_INTENT_ENABLED === 'true'")
  const idxUpload = dlg.indexOf('uploadFileToResearcher({')
  assert.ok(idxFlag > 0 && idxUpload > idxFlag, 'session pre-creation behind NEXT_PUBLIC_STUDIO_TEMPLATE_UPLOAD_INTENT_ENABLED must precede uploadFileToResearcher')
})

await check('3. Strip restores every modified file byte-for-byte to origin/uat base (stack-tolerant) and is idempotent', () => {
  const base = STUDIO_TEMPLATE_UPLOAD_INTENT_BASE_COMMIT
  const newFiles = new Set([
    'lib/studio-template-upload-intent.ts',
    'scripts/studio-template-upload-intent-strip.mjs',
    'scripts/test-studio-template-upload-intent.mjs',
  ])
  for (const rel of STUDIO_TEMPLATE_UPLOAD_INTENT_SCOPE_FILES) {
    assert.ok(LATER_CHANGE_FILES.has(rel), `${rel} missing from LATER_CHANGE_FILES`)
    if (newFiles.has(rel)) continue
    const cur = stripPeers(rel, read(rel))
    const orig = stripPeers(rel, git('show', `${base}:${rel}`))
    const stripped = stripStudioTemplateUploadIntent(rel, cur)
    assert.equal(stripped, orig, `${rel} strip mismatch`)
    assert.equal(stripStudioTemplateUploadIntent(rel, stripped), orig, `${rel} strip not idempotent`)
  }
  assert.equal(STUDIO_TEMPLATE_UPLOAD_INTENT_REGISTRY_LINES.length, 3)
  assert.ok(LATER_STRIPS.includes(stripStudioTemplateUploadIntent))
})

await check('4. stripLaterChanges / stripLaterEnvBlocks parity; .env.example flag default OFF; protected files untouched & key-scan clean', () => {
  const base = STUDIO_TEMPLATE_UPLOAD_INTENT_BASE_COMMIT
  for (const rel of ['.env.example', UPLOAD_LIB, DIALOG_FILE]) {
    assert.equal(
      stripLaterChanges(rel, read(rel)),
      stripLaterChanges(rel, git('show', `${base}:${rel}`)),
      `stripLaterChanges parity mismatch on ${rel}`
    )
  }
  const envCur = read('.env.example')
  const envBase = git('show', `${base}:.env.example`)
  assert.equal(stripLaterEnvBlocks('.env.example', envCur), stripLaterEnvBlocks('.env.example', envBase))
  for (const flag of STUDIO_TEMPLATE_UPLOAD_INTENT_FLAGS) {
    assert.match(envCur, new RegExp(`^${flag}="false"$`, 'm'))
    assert.ok(STUDIO_TEMPLATE_UPLOAD_INTENT_ENV_BLOCK.includes(`${flag}="false"`))
  }
  for (const untouched of ['prisma/schema.prisma', 'package.json', 'pnpm-lock.yaml', 'hooks/use-file-upload.ts']) {
    assert.equal(
      stripPeers(untouched, read(untouched)),
      stripPeers(untouched, git('show', `${base}:${untouched}`)),
      `${untouched} MUST NOT be touched`
    )
  }
  const secretRe = /\b(sk_live_|sk_test_|eyJhbGciOi[A-Za-z0-9_-]{20,}|AKIA[0-9A-Z]{16}|ghp_[A-Za-z0-9]{20,}|sb_secret_)\b/
  const scanned = [
    read(INTENT_LIB),
    read('scripts/studio-template-upload-intent-strip.mjs'),
    git('diff', base, '--', UPLOAD_LIB, DIALOG_FILE, '.env.example'),
  ].join('\n')
  assert.equal(secretRe.test(scanned), false, 'hardcoded secret detected')
})

const MUTANTS = [
  {
    name: 'M1: flag defaults ON (!== false)',
    file: INTENT_LIB,
    from: "env.NEXT_PUBLIC_STUDIO_TEMPLATE_UPLOAD_INTENT_ENABLED === 'true'",
    to: "env.NEXT_PUBLIC_STUDIO_TEMPLATE_UPLOAD_INTENT_ENABLED !== 'false'",
  },
  {
    name: 'M2: isTemplateIngestIntent matches any truthy intent',
    file: INTENT_LIB,
    from: 'return intent === TEMPLATE_UPLOAD_INTENT',
    to: 'return Boolean(intent)',
  },
  {
    name: 'M3: buildStorageUploadUrlBody omits intent',
    file: INTENT_LIB,
    from: '    intent: TEMPLATE_UPLOAD_INTENT,',
    to: '    // dropped',
  },
  {
    name: 'M4: buildStorageUploadUrlBody ignores enabled flag',
    file: INTENT_LIB,
    from: 'if (!enabled || !isTemplateIngestIntent(intent)) return base',
    to: 'if (!isTemplateIngestIntent(intent)) return base',
  },
  {
    name: 'M5: assertTemplateUploadSessionToken fails open on empty token',
    file: INTENT_LIB,
    from: 'if (!token || header.toLowerCase() !== TEMPLATE_UPLOAD_SESSION_TOKEN_HEADER.toLowerCase()) {',
    to: 'if (false) {',
  },
  {
    name: 'M6: resolveTemplateUploadPrepareHeaders falls back to {} on mint error',
    file: INTENT_LIB,
    from: "throw new TemplateUploadAuthError(\n      'Template upload failed to mint a required X-Deckster-Session-Token.',\n    )",
    to: 'return {}',
  },
  {
    name: 'M7: resolveTemplateUploadPrepareHeaders skips forceRefresh',
    file: INTENT_LIB,
    from: '{ forceRefresh: true }',
    to: '{ forceRefresh: false }',
  },
  {
    name: 'M8: resolveTemplateUploadPrepareHeaders allows anonymous userId',
    file: INTENT_LIB,
    from: "if (!sessionId || !userId || userId === 'anonymous') {",
    to: 'if (!sessionId || !userId) {',
  },
  {
    name: 'M9: researcher-upload.ts drops _templatePrepareHeaders from storage-upload-url',
    file: UPLOAD_LIB,
    from: "headers: { 'Content-Type': 'application/json', ..._templatePrepareHeaders }, // CA2-064-TEMPLATE-UPLOAD-INTENT",
    to: "headers: { 'Content-Type': 'application/json' },",
  },
  {
    name: 'M10: researcher-upload.ts drops buildStorageUploadUrlBody',
    file: UPLOAD_LIB,
    from: 'body: JSON.stringify(_prepareBody), // CA2-064-TEMPLATE-UPLOAD-INTENT',
    to: 'body: JSON.stringify({ session_id: researcherSessionId, filename: file.name, content_type: contentType }),',
  },
]

for (const mutant of MUTANTS) {
  await check(`Mutant caught — ${mutant.name}`, async () => {
    const orig = read(mutant.file)
    assert.ok(orig.includes(mutant.from), `mutant target not found in ${mutant.file}`)
    const mutated = orig.replace(mutant.from, mutant.to)
    assert.notEqual(mutated, orig)
    let caught = false
    try {
      await runBehaviorChecks({ [mutant.file]: mutated })
    } catch {
      caught = true
    }
    assert.equal(caught, true, `Mutant survived: ${mutant.name}`)
  })
}

console.log(`\nALL ${passed} CHECKS PASSED (including ${MUTANTS.length}/${MUTANTS.length} mutants caught).`)
