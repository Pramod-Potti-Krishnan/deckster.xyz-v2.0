import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHmac } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import vm from 'node:vm'
import { CA78_RESEARCHER_SCOPE_FILES, stripCa78ResearcherHeaderUid } from './studio-ca78-researcher-header-uid-strip.mjs'

const require = createRequire(import.meta.url)
const ts = require('typescript')
const base = 'db03081007e3a6cf402b1d51051ea81423e1aed7'
const flag = 'STUDIO_RESEARCHER_HEADER_UID_ROUTES_ENABLED'
const tokenHeader = 'X-Deckster-Session-Token'
const userId = 'c' + 'r'.repeat(24)
const secretName = ['RESEARCHER_SESSION', 'TOKEN_SECRET'].join('_')
const fixtureCredential = Buffer.alloc(40, 78).toString()
const backend = 'https://researcher.invalid'
const helper = 'lib/researcher-header-uid-routes.ts'
const drive = 'lib/connectors-gdrive-server.ts'
const nodeId = 'node /\u00e9?'
const limit = '20 + 2'
const fixtureTime = Math.floor(Date.now() / 1000)
class FixtureDate extends Date { static now() { return fixtureTime * 1000 } }

function git(...args) {
  return execFileSync('git', args, { cwd: new URL('..', import.meta.url), encoding: 'utf8' })
}

function world({ enabled = 'true', secretValue = fixtureCredential, id = userId, revision, mutate, upstreamStatus = 200 } = {}) {
  const calls = []
  const logs = []
  const modules = new Map()
  const env = { [flag]: enabled, [secretName]: secretValue, NEXT_PUBLIC_STUDIO_CONNECTORS_GDRIVE_ENABLED: 'true', KNOWLEDGE_SERVICE_URL: backend }
  const stubs = {
    'next/server': { NextResponse: { json: (body, init) => Response.json(body, init) } },
    'next-auth': { getServerSession: async () => id ? { user: { id } } : null },
    '@/lib/auth-options': {},
    '@/lib/api-hardening': { requireApprovedUser: async () => null },
    '@/lib/kg-proxy': {
      getKgBaseUrl: () => backend,
      kgHeaders: extra => ({ ...extra, 'X-API-Key': 'fixture' }),
      requireKgEntitled: async () => id ? { userId: id } : { error: Response.json({ error: 'Unauthorized' }, { status: 401 }) },
    },
  }
  function load(rel) {
    if (modules.has(rel)) return modules.get(rel)
    const original = revision ? git('show', revision + ':' + rel) : readFileSync(new URL('../' + rel, import.meta.url), 'utf8')
    const source = mutate?.(rel, original) ?? original
    const module = { exports: {} }
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    })
    vm.runInNewContext(outputText, {
      exports: module.exports, module, process: { env }, URL, URLSearchParams, Buffer, AbortSignal, Date: FixtureDate,
      console: { error: (...args) => logs.push(args), warn: (...args) => logs.push(args) },
      require: spec => stubs[spec] ?? (spec.startsWith('@/') ? load(spec.slice(2) + '.ts') : require(spec)),
      fetch: async (url, { signal, ...init } = {}) => {
        calls.push(JSON.parse(JSON.stringify({ url, ...init, ...(signal ? { timed: true } : {}) })))
        if (url.endsWith('/capabilities')) return Response.json({ available: true })
        if (upstreamStatus !== 200) return Response.json({ detail: 'fixture upstream error' }, { status: upstreamStatus })
        return Response.json({ items: [], connected: true, purged: true })
      },
    }, { filename: rel })
    modules.set(rel, module.exports)
    return module.exports
  }
  return { calls, logs, load, env }
}

const request = {
  nextUrl: new URL('https://studio.invalid/?limit=' + encodeURIComponent(limit)),
  json: async () => ({ query: '  fixture query  ', max_nodes: 100, user_id: 'untrusted' }),
}
const kgRoute = route => 'app/api/knowledge-graph/' + route + '/route.ts'
const cases = [
  ['settings', w => w.load(kgRoute('settings')).GET(), '/api/v1/kg/me/settings', 'GET'],
  ['purge', w => w.load(kgRoute('purge')).DELETE(), '/api/v1/kg/me', 'DELETE'],
  ['stats', w => w.load(kgRoute('stats')).GET(), '/api/v1/kg/me/stats', 'GET'],
  ['graph', w => w.load(kgRoute('graph')).GET(request), '/api/v1/kg/me/graph?limit=' + encodeURIComponent(limit), 'GET'],
  ['node', w => w.load(kgRoute('nodes/[nodeId]')).GET(request, { params: Promise.resolve({ nodeId }) }), '/api/v1/kg/me/nodes/' + encodeURIComponent(nodeId), 'GET'],
  ['search', w => w.load(kgRoute('search')).POST(request), '/api/v1/kg/me/search', 'POST'],
  ['drive', w => w.load(drive).handleItemsGet(), '/api/v1/connectors/gdrive/items', 'GET'],
]

function verifyOwner(value, scope) {
  assert.ok(typeof value === 'string', 'signed header present')
  const [version, rawSid, rawUid, expiry, mac] = value.split('.')
  const decode = item => Buffer.from(item, 'base64url').toString('utf8')
  assert.equal(version, 'v1')
  assert.equal(decode(rawSid), scope + ':' + userId)
  assert.equal(decode(rawUid), userId)
  assert.equal(Number(expiry) - fixtureTime, 300, 'bounded expiry')
  const expected = createHmac('sha256', fixtureCredential)
    .update([decode(rawSid), decode(rawUid), expiry].join('|')).digest('base64url')
  assert.ok(mac === expected, 'existing K-06 verifier contract')
}

test('flag-off calls and responses match the pinned Studio routes byte for byte', async () => {
  for (const enabled of ['', 'false', 'TRUE', '1', ' true']) {
    for (const [name, call] of cases) {
      const actual = world({ enabled })
      const original = world({ enabled, revision: base })
      const response = await call(actual)
      const reference = await call(original)
      assert.equal(response.status, reference.status, name)
      assert.equal(await response.text(), await reference.text(), name)
      assert.ok(JSON.stringify(actual.calls) === JSON.stringify(original.calls), name + ' outbound call parity')
    }
  }
})

test('flag on targets the paired header-identity routes and sends the signed-in user only in K-06', async () => {
  for (const [name, call, path, method] of cases) {
    const w = world()
    const result = await call(w)
    assert.equal(result.status, 200, name)
    assert.equal(w.calls.length, name === 'settings' ? 2 : 1, name)
    const sent = w.calls.at(-1)
    assert.equal(sent.url, backend + path, name)
    assert.equal(sent.url.includes(userId), false)
    assert.equal(sent.method ?? 'GET', method)
    assert.equal(sent.headers['X-API-Key'], 'fixture')
    assert.equal(sent.redirect, 'manual')
    verifyOwner(sent.headers[tokenHeader], name === 'drive' ? 'lib' : 'kg')
    if (name === 'settings') assert.deepEqual(w.calls[0].headers, { Accept: 'application/json' })
    if (name === 'search') assert.deepEqual(JSON.parse(sent.body), { query: 'fixture query', max_nodes: 50 })
  }
  const builder = world().load(helper).buildKgResearcherRequest
  assert.equal(builder(backend + '/', 'stats', userId).url, backend + '/api/v1/kg/me/stats')
})

test('invalid or missing signing configuration fails closed before any Researcher call', async () => {
  for (const config of [
    { secretValue: '' }, { secretValue: 'short' }, { id: 'invalid|claim' },
    { id: 'legacy@example.invalid' }, { id: 'Anonymous' }, { id: userId + '\n' },
  ]) {
    for (const [name, call] of cases) {
      const w = world(config)
      const result = await call(w)
      assert.equal(result.status, 503, name)
      assert.equal(result.headers.get('Cache-Control'), 'no-store', name)
      const data = await result.json()
      if (name !== 'drive') assert.equal(data.error, 'Knowledge Graph authentication is not configured', name)
      assert.equal(w.calls.length, 0, name)
      assert.equal(w.logs.length, 0, name)
    }
  }
})

test('a disabled receiver or redirect gets no legacy retry or successful purge receipt', async () => {
  for (const status of [404, 307]) {
    for (const [name, call, path] of cases) {
      const w = world({ upstreamStatus: status })
      const response = await call(w)
      assert.ok(!response.ok, name)
      assert.equal(w.calls.length, name === 'settings' ? 2 : 1, name)
      assert.equal(w.calls.at(-1).url, backend + path)
      if (name === 'purge') {
        const data = await response.json()
        assert.equal(data.purged, undefined)
        assert.ok(JSON.stringify(w.logs).includes('fixture upstream error') === false)
      }
    }
  }
})

test('mutants fail the exact flag, signed route, and fail-closed checks', async () => {
  const swap = (file, from, to) => (rel, source) => {
    if (rel !== file) return source
    assert.ok(source.includes(from), 'mutant changes its target code')
    return source.replace(from, to)
  }

  const truthy = world({ enabled: 'false', mutate: swap(helper, "=== 'true'", '!== undefined') })
  assert.throws(() => assert.equal(truthy.load(helper).isResearcherHeaderUidRoutesEnabled(), false), assert.AssertionError)

  const legacy = world({ mutate: swap(helper, "route === 'purge' ? '/me' : '/me/' + segment", "'/' + userId + '/' + segment") })
  await cases[2][1](legacy)
  assert.throws(() => assert.ok(!legacy.calls[0].url.includes(userId)), assert.AssertionError)

  const noGuard = world({ secretValue: '', mutate: swap(helper, 'const credential = researcherSessionTokenSecret()', "const credential = 'fixture'") })
  const response = await cases[0][1](noGuard)
  assert.throws(() => assert.equal(response.status, 503), assert.AssertionError)
  assert.throws(() => assert.equal(noGuard.calls.length, 0), assert.AssertionError)
})

test('CA-29 strips all edited files byte for byte and keeps the exact file scope', () => {
  const head = git('log', '-1', '--format=%H', '--grep=^CA-78 Stage B:').trim()
  const before = head ? head + '^' : base
  const existing = cases.slice(0, 6).map(([name]) => kgRoute(name === 'node' ? 'nodes/[nodeId]' : name))
  existing.push(drive, '.env.example', 'scripts/studio-later-changes.mjs', 'scripts/test-studio-researcher-token-mint-sites.mjs')
  for (const rel of existing) {
    const text = head ? git('show', head + ':' + rel) : readFileSync(new URL('../' + rel, import.meta.url), 'utf8')
    const prior = git('show', before + ':' + rel)
    assert.ok(text !== prior, rel + ' contains the new change')
    assert.ok(stripCa78ResearcherHeaderUid(rel, text) === prior, rel + ' strip byte parity')
  }
  if (head) assert.deepEqual(git('diff', '--name-only', before, head).trim().split('\n').sort(), [...CA78_RESEARCHER_SCOPE_FILES].sort())
})
