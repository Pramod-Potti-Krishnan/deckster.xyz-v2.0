import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import vm from 'node:vm'
import { CA78_MR_SCOPE_FILES, stripCa78MrHeaderUid } from './studio-ca78-mr-header-uid-strip.mjs'

const require = createRequire(import.meta.url)
const ts = require('typescript')
const root = new URL('..', import.meta.url)
const base = 'db03081007e3a6cf402b1d51051ea81423e1aed7'
const router = 'https://router.invalid'
const userId = 'account:fixture'
const flag = 'STUDIO_ROUTER_HEADER_USER_ID_ROUTES_ENABLED'
const idHeader = 'X-MR-User-ID'
const credential = Buffer.alloc(16, 75).toString()
const usage = 'app/api/usage/credits/route.ts'
const billing = 'lib/billing/router-entitlements.ts'
const prefs = 'lib/studio-model-choice-server.ts'
const helper = 'lib/router-header-user-id-routes.ts'
const built = { ok: true, userId, body: { plan: 'free', status: 'active', version: 1 } }
const request = { ifMatch: '"one"', body: async () => ({ preferences: { planning_strategy: { preset: 'best' } } }) }

const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' })
const file = (rel, revision) => revision ? git('show', revision + ':' + rel) : readFileSync(new URL(rel, root), 'utf8')

function world({ enabled = 'true', injected = enabled, user = userId, revision, mutate, responseStatus = 200, reread = false, owner = user } = {}) {
  const env = {
    [flag]: enabled,
    MODEL_ROUTER_URL: router,
    MODEL_ROUTER_USAGE_READ_KEY: credential,
    MODEL_ROUTER_FRONTEND_KEY: credential,
    MODEL_ROUTER_BILLING_KEY: credential,
    STUDIO_ROUTER_ENTITLEMENTS_PUSH: 'true',
    NEXT_PUBLIC_STUDIO_MODEL_CHOICE: 'true',
  }
  const modules = new Map()
  const calls = []
  const fetch = async (url, { signal, ...init }) => {
    calls.push(JSON.parse(JSON.stringify({ url, ...init, timeout: signal instanceof AbortSignal })))
    let payload = { preferences: {}, catalogue_version: 'fixture' }
    if (url.includes('/credits')) payload = { user_id: user }
    if (init.method === 'PUT' && url.includes('/entitlements')) payload = { stored_version: 1, applied: true }
    return Response.json(payload, { status: responseStatus, headers: reread && init.method === 'PUT' ? {} : { ETag: '"one"' } })
  }
  const stubs = {
    'next/server': { NextResponse: { json: (body, init) => Response.json(body, init) } },
    'next-auth': { getServerSession: async () => ({ user: { id: user } }) },
    '@/lib/auth-options': {},
    '@/lib/prisma': {},
    '@/lib/studio-usage-credits': {
      STUDIO_USAGE_CREDITS_ENABLED: true,
      parseUsageCredits: (body, expectedOwner) => ({ ok: body.user_id === expectedOwner, view: {} }),
    },
    '@/lib/studio-model-choice': { MODEL_CHOICE_CHOOSABLE_GROUPS: ['planning_strategy'], MODEL_CHOICE_PRESET_IDS: ['best'] },
  }
  function load(rel) {
    if (modules.has(rel)) return modules.get(rel)
    const original = file(rel, revision)
    const source = mutate?.(rel, original) ?? original
    const module = { exports: {} }
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    })
    vm.runInNewContext(outputText, {
      module, exports: module.exports, process: { env }, URL, AbortSignal, fetch,
      require: spec => stubs[spec] ?? (spec.startsWith('@/') ? load(spec.slice(2) + '.ts') : require(spec)),
    }, { filename: rel })
    modules.set(rel, module.exports)
    return module.exports
  }
  return {
    calls, load,
    getCredits: async () => {
      const result = await load(usage).GET()
      return [result.status, await result.text()]
    },
    pushEntitlement: () => load(billing).pushEntitlement({ ...built, userId: user }),
    preferences: (method, deckKey = null) => load(prefs).handlePrefs(method, deckKey, request, {
      env: { ...env, [flag]: injected }, fetch, getSessionUser: async () => ({ id: user }),
      findOwnedSession: async () => ({ userId: owner, status: 'active' }),
    }),
  }
}

const callers = [
  ['credits', w => w.getCredits(), [['GET', '/v1/usage/credits']]],
  ['entitlements', w => w.pushEntitlement(), [['PUT', '/v1/entitlements']]],
  ['user read', w => w.preferences('GET'), [['GET', '/v1/prefs']]],
  ['user write', w => w.preferences('PATCH'), [['GET', '/v1/prefs'], ['PATCH', '/v1/prefs']]],
  ['deck read', w => w.preferences('GET', 'deck_1'), [['GET', '/v1/prefs/sessions/deck_1']]],
  ['deck write', w => w.preferences('PATCH', 'deck_1'), [['GET', '/v1/prefs/sessions/deck_1'], ['PUT', '/v1/prefs/sessions/deck_1']]],
]

test('dark requests and outcomes match the pinned version across all six operations', async () => {
  for (const enabled of ['false', 'TRUE', '1', ' true']) {
    for (const [name, invoke] of callers) {
      const current = world({ enabled })
      const original = world({ enabled, revision: base })
      assert.ok(JSON.stringify(await invoke(current)) === JSON.stringify(await invoke(original)), name + ' outcome parity')
      assert.ok(JSON.stringify(current.calls) === JSON.stringify(original.calls), name + ' request parity')
    }
  }
})

test('enabled requests use the paired header routes and preserve methods, credentials and ETags', async () => {
  for (const [name, invoke, expected] of callers) {
    const current = world()
    await invoke(current)
    assert.deepEqual(current.calls.map(({ method, url }) => [method, url.slice(router.length)]), expected, name)
    for (const call of current.calls) {
      assert.equal(call.headers[idHeader], userId)
      assert.ok(call.headers.Authorization === 'Bearer ' + credential)
      assert.equal(call.redirect, 'error')
      assert.equal(call.cache, 'no-store')
    }
    if (name.endsWith('write')) assert.equal(current.calls[1].headers['If-Match'], '"one"')
  }
  const retry = world({ reread: true })
  await retry.preferences('PATCH', 'deck_1')
  assert.deepEqual(retry.calls.map(c => c.method), ['GET', 'PUT', 'GET'])
  assert.ok(retry.calls.every(c => c.headers[idHeader] === userId))
})

test('invalid owner, foreign deck, and unavailable receiver fail closed without a legacy retry', async () => {
  for (const user of ['fixture@example.invalid', 'one/two', 'one\n', 'x'.repeat(256)]) {
    for (const [name, invoke] of callers) {
      const current = world({ user })
      const answer = await invoke(current)
      assert.equal(current.calls.length, 0, name)
      assert.ok(Array.isArray(answer) ? answer[0] >= 400 : answer.status >= 400 || answer.skipped === true)
    }
  }
  const foreign = world({ owner: 'another-owner' })
  assert.equal((await foreign.preferences('GET', 'deck_1')).status, 403)
  assert.equal(foreign.calls.length, 0)
  const unavailable = world({ responseStatus: 404 })
  await unavailable.preferences('PATCH')
  assert.deepEqual(unavailable.calls.map(c => c.url), [router + '/v1/prefs'])
})

test('preferences uses injected env and its exported legacy path remains stable', async () => {
  const current = world({ enabled: 'false', injected: 'true' })
  await current.preferences('GET', 'deck_1')
  assert.equal(current.calls[0].url, router + '/v1/prefs/sessions/deck_1')
  assert.equal(current.load(prefs).routerPrefsPath(userId, 'deck_1'), '/v1/prefs/account%3Afixture/sessions/deck_1')
})

test('mutants are caught for truthy flags, an invalid owner, and retaining UID in the path', async () => {
  const replace = (from, to) => (rel, source) => rel === helper ? source.replace(from, to) : source
  const truthy = world({ enabled: 'false', mutate: replace("=== 'true'", '!== undefined') })
  assert.throws(() => assert.equal(truthy.load(helper).isRouterHeaderUserIdRoutesEnabled(), false), assert.AssertionError)
  const invalid = world({ user: 'bad/id', mutate: replace('if (!isValidRouterHeaderUserId(userId)) return null', '') })
  await invalid.preferences('GET')
  assert.throws(() => assert.equal(invalid.calls.length, 0), assert.AssertionError)
  const legacy = world({ mutate: replace('path: headerPath', 'path: legacyPath()') })
  await legacy.getCredits()
  assert.throws(() => assert.equal(legacy.calls[0].url, router + '/v1/usage/credits'), assert.AssertionError)
})

test('CA-29 reverses the tracked changes byte for byte and checks the commit file fence', () => {
  const head = git('log', '-1', '--format=%H', '--grep=^CA-78 Model Router Stage B:').trim()
  for (const rel of [
    usage, billing, prefs, '.env.example', 'scripts/studio-later-changes.mjs',
    'scripts/test-studio-usage-credits.mjs',
    'scripts/test-studio-model-choice.mjs',
    'scripts/test-studio-model-choice-deck-save.mjs',
    'scripts/test-studio-model-choice-prefs-version.mjs',
    'scripts/test-studio-billing-l5.mjs',
    'scripts/test-studio-model-picker.mjs',
  ]) {
    const prev = file(rel, head ? head + '^' : base)
    const current = file(rel, head || undefined)
    assert.ok(current !== prev, rel + ' contains its change')
    const restored = stripCa78MrHeaderUid(rel, current)
    assert.ok(restored === prev, rel + ' byte parity')
    assert.ok(stripCa78MrHeaderUid(rel, restored) === prev, rel + ' idempotence')
  }
  if (head) assert.deepEqual(git('diff', '--name-only', head + '^', head).trim().split('\n').sort(), [...CA78_MR_SCOPE_FILES].sort())
})
