import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import vm from 'node:vm'
import { test } from 'node:test'
import { PL70_B2_SCOPE_FILES, stripPl70B2 } from './studio-pl70-stepb-b2-strip.mjs'
import { stripCloseDeck058Later } from './studio-058-delete-deck-strip.mjs' // LATER-CHANGES: registry read (PIECE-058)

const require = createRequire(import.meta.url)
const ts = require('typescript')
const env = {}
const modules = new Map()
let world
const prisma = new Proxy({}, { get: (_target, key) => world.db[key] })
const stubs = {
  'server-only': {},
  'next/server': { NextResponse: { json: (body, init) => Response.json(body, init) } },
  'next-auth': { getServerSession: async () => world.session },
  '@/lib/auth-options': { authOptions: {} },
  '@/lib/prisma': { prisma },
  '@/lib/api-hardening': {
    isApiHardeningEnabled: () => false, requireApprovedUser: async () => null, requireSessionOwner: async () => null,
  },
  '@/lib/studio-director-rest-sign': {
    directorRestSignHeaders: async () => ({}), resolveDirectorUserId: async id => id,
    dbVerifiedSessionUserId: async () => world.verifiedUserId,
    requireDirectorRestSignHeaders: async () => ({ ok: true, headers: {} }),
    directorRestSignRefusalBody: result => ({ error: result?.status === 401 ? 'Unauthorized' : 'Director signing unavailable' }),
  },
  '@/lib/studio-session-patch-guard': {},
}

function read(rel) {
  return stripCloseDeck058Later(rel, readFileSync(new URL('../' + rel, import.meta.url), 'utf8'))
}

function load(rel, override) {
  if (override === undefined && modules.has(rel)) return modules.get(rel)
  const source = override ?? read(rel)
  const module = { exports: {} }
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  vm.runInNewContext(outputText, {
    exports: module.exports,
    module,
    process: { env },
    URL,
    AbortSignal,
    fetch: (...args) => world.fetch(...args),
    console: { warn: (...args) => world.warns.push(args) },
    require: spec => stubs[spec] ?? (spec.startsWith('@/') ? load(spec.slice(2) + '.ts') : require(spec)),
  }, { filename: rel })
  if (override === undefined) modules.set(rel, module.exports)
  return module.exports
}

const {
  deriveViewerUrlsFromBindings,
  evaluateBackfillCandidate,
  isStudioDeckBindingsWriteEnabled,
  resolveDeckBindings,
  upsertDeckBinding,
} = load('lib/studio-deck-bindings.ts')

const flag = 'STUDIO_DECK_BINDINGS_WRITE_V1_ENABLED'
const sessionId = 'owned-session'
const userId = 'c' + 'x'.repeat(24)
const otherUserId = 'c' + 'y'.repeat(24)
const presentationId = '829959ba-a92b-46ef-bf96-abbe65c8e33f'
const otherPresentationId = '3aa1ca17-d417-46b3-b1d1-efee6cf8fee3'
const origin = 'https://layout.invalid'
const url = origin + '/p/' + presentationId
const binding = { sessionId, userId, slot: 'blank', presentationId, source: 'director_sync' }
const targetId = '1ba2b333-56e4-5cd3-af51-d2370aca1d99'

function fakePrisma() {
  const rows = new Map()
  const calls = []
  const sessions = new Map([[sessionId, { id: sessionId, userId, status: 'active', blankPresentationId: presentationId }]])
  const owns = (id, uid) => {
    const session = sessions.get(id)
    return session?.userId === uid && session.status !== 'deleted'
  }
  const db = {
    rows,
    calls,
    sessions,
    race: false,
    failReads: false,
    async $transaction(fn) {
      calls.push(['transaction'])
      const beforeRows = new Map(rows)
      const beforeSessions = new Map(sessions)
      try { return await fn(db) } catch (error) {
        rows.clear()
        sessions.clear()
        for (const [k, v] of beforeRows) rows.set(k, v)
        for (const [k, v] of beforeSessions) sessions.set(k, v)
        throw error
      }
    },
    user: {
      async findUnique() { calls.push(['user.findUnique']); return { id: world.verifiedUserId } },
    },
    chatSession: {
      async findUnique({ where }) { calls.push(['session.findUnique']); return sessions.get(where.id) },
      async findFirst({ where }) {
        calls.push(['session.findFirst'])
        const row = sessions.get(where.id)
        return owns(where.id, where.userId) && (!where.blankPresentationId || row.blankPresentationId === where.blankPresentationId) ? row : null
      },
      async upsert({ where, create }) {
        calls.push(['session.upsert'])
        if (!sessions.has(where.id)) sessions.set(where.id, create)
        if (!owns(where.id, where.userId)) throw new Error('unowned Studio session')
      },
    },
    deckBinding: {
      async findFirst({ where }) {
        calls.push(['findFirst'])
        return [...rows.values()].find(row => row.presentationId === where.presentationId && row.userId !== where.userId.not)
      },
      async findUnique({ where }) {
        calls.push(['findUnique'])
        const { sessionId, slot } = where.sessionId_slot
        return rows.get(sessionId + ':' + slot)
      },
      async upsert({ where, create, update }) {
        calls.push(['upsert', where])
        const { sessionId, slot } = where.sessionId_slot
        const key = sessionId + ':' + slot
        const existing = rows.get(key)
        if (existing && existing.userId !== where.userId) throw new Error('foreign binding')
        const { session: { connect }, ...row } = create
        if (!owns(connect.id, connect.userId)) throw new Error('unowned Studio session')
        if (existing && !owns(sessionId, where.session.userId)) throw new Error('unowned Studio session')
        rows.set(key, existing ? { ...existing, ...update } : { ...row, sessionId })
        if (db.race) throw Object.assign(new Error('duplicate row'), { code: 'P2002' })
      },
      async update({ where, data }) {
        calls.push(['update', where])
        const { sessionId, slot } = where.sessionId_slot
        const key = sessionId + ':' + slot
        const existing = rows.get(key)
        if (existing?.userId !== where.userId || !owns(sessionId, where.session.userId)) throw new Error('foreign binding')
        rows.set(key, { ...existing, ...data })
      },
      async findMany({ where }) {
        calls.push(['findMany', where])
        if (db.failReads) throw new Error('fixture DB failure')
        return [...rows.values()].filter(row => row.sessionId === where.sessionId && row.userId === where.userId
          && owns(row.sessionId, where.session.userId))
      },
    },
  }
  return db
}

test('only the literal true enables B2; dark helpers make no binding queries', async () => {
  const db = fakePrisma()
  for (const value of [undefined, '', 'false', 'TRUE', ' true', '1']) {
    env[flag] = value
    assert.equal(isStudioDeckBindingsWriteEnabled(), false)
    await upsertDeckBinding(db, binding)
    assert.equal(Object.keys(await resolveDeckBindings(db, sessionId, userId)).length, 0)
  }
  assert.equal(db.calls.length, 0)
})

test('slot writes are idempotent and reads are scoped to the owner and session', async () => {
  env[flag] = 'true'
  const db = fakePrisma()
  await upsertDeckBinding(db, binding)
  await upsertDeckBinding(db, binding)
  await upsertDeckBinding(db, { ...binding, slot: 'final', presentationId: otherPresentationId })
  assert.equal(db.rows.size, 2)
  await assert.rejects(upsertDeckBinding(db, { ...binding, userId: otherUserId }), /foreign binding/)
  assert.equal(Object.keys(await resolveDeckBindings(db, sessionId, otherUserId)).length, 0)
  assert.equal(Object.keys(await resolveDeckBindings(db, 'another-session', userId)).length, 0)
  const resolved = await resolveDeckBindings(db, sessionId, userId)
  assert.equal(resolved.blank, presentationId)
  assert.equal(resolved.final, otherPresentationId)
})

test('a concurrent insert can be retried only for the live Studio owner', async () => {
  env[flag] = 'true'
  const db = fakePrisma()
  db.race = true
  await upsertDeckBinding(db, binding)
  assert.deepEqual(db.calls.map(([method]) => method), ['upsert', 'update'])
  db.sessions.get(sessionId).status = 'deleted'
  await assert.rejects(upsertDeckBinding(db, { ...binding, slot: 'final' }), /unowned Studio session/)
  await assert.rejects(upsertDeckBinding(db, binding), /unowned Studio session/)
  assert.equal(Object.keys(await resolveDeckBindings(db, sessionId, userId)).length, 0)
})

test('viewer URLs come from canonical bindings and the configured Layout origin', () => {
  const urls = deriveViewerUrlsFromBindings({ blank: presentationId, final: '../bad' }, origin + '/')
  assert.equal(urls.blankPresentationUrl, url)
  assert.equal(urls.strawmanPreviewUrl, null)
  assert.equal(urls.finalPresentationUrl, null)
  assert.equal(deriveViewerUrlsFromBindings({ blank: presentationId }, 'https://x@y.invalid').blankPresentationUrl, null)
})

const evidence = { sessionId, userId, presentationId, viewerUrl: url }
const candidate = {
  ...evidence,
  slot: 'blank',
  authUserId: userId,
  layoutOwnerUserId: null,
  directorSession: evidence,
  studioPointers: [{ ...evidence, status: 'active' }],
  adoptions: [{ ...evidence, kind: 'composer_adoption', status: 'verified' }],
}

test('backfill requires a verified adoption on a matching Director row and canonical account', () => {
  for (const kind of ['composer_adoption', 'stage_template_use', 'duplicate_adoption']) {
    assert.equal(evaluateBackfillCandidate({
      ...candidate, adoptions: [{ ...evidence, kind, status: 'verified' }],
    }, [origin]).eligible, true)
  }
  const cases = [
    [{ directorSession: null, adoptions: [] }, 'director_evidence_missing'],
    [{ adoptions: [] }, 'adoption_missing'],
    [{ authUserId: 'email@example.invalid' }, 'account_mismatch'],
    [{ userId: otherUserId }, 'account_mismatch'],
    [{ layoutOwnerUserId: otherUserId }, 'owner_conflict'],
    [{ directorSession: { ...evidence, userId: otherUserId } }, 'director_evidence_conflict'],
    [{ directorSession: { ...evidence, viewerUrl: origin + '/p/' + otherPresentationId } }, 'director_evidence_conflict'],
    [{ adoptions: [{ ...evidence, kind: 'composer_adoption', status: 'invalid' }] }, 'adoption_conflict'],
    [{ studioPointers: [{ ...evidence, status: 'deleted' }] }, 'studio_evidence_conflict'],
  ]
  for (const [patch, reason] of cases) {
    const decision = evaluateBackfillCandidate({ ...candidate, ...patch }, [origin])
    assert.equal(decision.eligible, false)
    assert.equal(decision.reason, reason)
    assert.deepEqual(Object.keys(decision).sort(), ['eligible', 'reason'])
  }
  for (const viewerUrl of [url + '?x=1', url + '#x', url + '/', url.replace('layout.', 'other.'), url.replace('/p/', '/x/../p/')]) {
    assert.equal(evaluateBackfillCandidate({ ...candidate, directorSession: { ...evidence, viewerUrl } }, [origin]).eligible, false)
  }
})

const HANDOFF = 'app/api/director/sessions/[sourceSessionId]/handoff/route.ts'
const SESSION = 'app/api/sessions/[id]/route.ts'
const BINDINGS = 'lib/studio-deck-bindings.ts'
const SYNC = 'lib/studio-deck-bindings-sync.ts'
const ready = { status: 'ready', new_session_id: targetId, source_session_id: sessionId, continued_from_session_id: sessionId }

function routeWorld({ directorStatus = 200, directorReply = ready, layoutStatus = 200, layoutReply = { scope: 'edit', ticket: 'fixture' } } = {}) {
  env.DIRECTOR_API_URL = 'https://director.invalid'
  env.NEXT_PUBLIC_LAYOUT_SERVICE_URL = origin
  env.LAYOUT_SERVICE_TOKEN = 'fixture'
  world = {
    db: fakePrisma(),
    session: { user: { id: userId, email: 'user@example.invalid' } },
    verifiedUserId: userId,
    fetches: [],
    warns: [],
    fetch(address, init) {
      const destination = new URL(address)
      this.fetches.push({ destination, init })
      if (destination.origin === env.DIRECTOR_API_URL) return Response.json(directorReply, { status: directorStatus })
      assert.equal(destination.origin, origin, 'only the configured fixture service may be called')
      return Response.json(layoutReply, { status: layoutStatus })
    },
  }
  return world
}

const postHandoff = (post = load(HANDOFF).POST) => post(
  { json: async () => ({ pending_request: 'A new deck brief', idempotency_key: 'retryable', presentation_id: otherPresentationId }) },
  { params: Promise.resolve({ sourceSessionId: sessionId }) },
)
const getSession = () => load(SESSION).GET({}, { params: Promise.resolve({ id: sessionId }) })

test('W1/W2 accepts only the verified server snapshot for the owned session', async () => {
  env[flag] = 'true'
  const db = fakePrisma()
  const owner = { sessionId, userId }
  const snapshot = { ...owner, slots: { blank: presentationId, final: otherPresentationId }, verifiedBy: 'director_service' }
  const { syncVerifiedDirectorSessionBindings: sync } = load(SYNC)
  for (const invalid of [
    { ...snapshot, verifiedBy: 'browser' },
    { ...snapshot, userId: otherUserId },
    { ...snapshot, sessionId: targetId },
    { ...snapshot, slots: { blank: presentationId, unknown: otherPresentationId } },
    { ...snapshot, slots: { blank: presentationId, final: '../bad' } },
  ]) await assert.rejects(sync(db, owner, invalid), /deck_binding_snapshot_/)
  assert.equal(db.calls.length, 0)
  env[flag] = 'false'
  await sync(db, owner, snapshot)
  assert.equal(db.calls.length, 0)
  env[flag] = 'true'
  await sync(db, owner, { ...snapshot, slots: { blank: presentationId } })
  await sync(db, owner, snapshot)
  assert.equal(db.rows.size, 2)
  assert.equal(db.rows.get(sessionId + ':blank').source, 'director_sync')
  assert.equal(db.rows.get(sessionId + ':final').presentationId, otherPresentationId)
})

test('W3 derives bound URL and id pairs and preserves existing unbound slots', async () => {
  env[flag] = 'false'
  const { db } = routeWorld()
  const row = db.sessions.get(sessionId)
  row.blankPresentationId = otherPresentationId
  row.blankPresentationUrl = origin + '/p/' + otherPresentationId
  row.strawmanPreviewUrl = 'existing-unbound-preview'
  row.stateCache = { activeVersion: 'blank' }
  const legacy = JSON.stringify({ session: row })
  assert.equal(await (await getSession()).text(), legacy)
  assert.deepEqual(db.calls.map(([method]) => method), ['user.findUnique', 'session.findUnique'])

  env[flag] = 'true'
  assert.equal(await (await getSession()).text(), legacy, 'no binding is a legacy read')
  await upsertDeckBinding(db, binding)
  const response = await (await getSession()).json()
  assert.equal(response.session.blankPresentationUrl, url)
  assert.equal(response.session.blankPresentationId, presentationId)
  assert.equal(response.session.strawmanPreviewUrl, row.strawmanPreviewUrl)
  assert.deepEqual(response.session.stateCache, row.stateCache)
  assert.equal(row.blankPresentationId, otherPresentationId, 'GET does not change the session')

  db.failReads = true
  assert.equal(await (await getSession()).text(), legacy, 'binding lookup fallback preserves the response')
  assert.deepEqual(world.warns, [['studio_deck_binding_read_failed']])
  db.failReads = false
  world.verifiedUserId = otherUserId
  db.calls.length = 0
  assert.equal((await getSession()).status, 403)
  assert.equal(db.calls.some(([method]) => method === 'findMany'), false)
})

test('W6 is byte-identical with the flag off and uses only positive Layout ownership when enabled', async () => {
  env[flag] = 'false'
  const { db } = routeWorld()
  const expected = JSON.stringify(ready)
  assert.equal(await (await postHandoff()).text(), expected)
  assert.equal(db.calls.length, 0)
  assert.equal(world.fetches.length, 1)
  assert.equal(db.sessions.has(targetId), false)

  env[flag] = 'true'
  assert.equal(await (await postHandoff()).text(), expected)
  const layoutCall = world.fetches.at(-1)
  assert.equal(layoutCall.destination.pathname, '/api/presentations/' + presentationId + '/viewer-ticket')
  assert.equal(layoutCall.destination.search, '?scope=edit')
  assert.equal(layoutCall.init.redirect, 'error')
  assert.equal(layoutCall.init.headers['X-Deckster-User-Id'], userId)
  assert.deepEqual({ ...db.sessions.get(targetId) }, {
    id: targetId, userId, title: 'A new deck brief', currentStage: 1, status: 'active',
  })
  const saved = db.rows.get(targetId + ':blank')
  assert.equal(saved.source, 'handoff')
  assert.equal(saved.presentationId, presentationId)
  assert.equal(db.rows.has(sessionId + ':blank'), false)
  assert.equal(await (await postHandoff()).text(), expected)
  assert.equal(db.rows.get(targetId + ':blank'), saved, 'the original binding survives a replay')
  assert.deepEqual(world.warns, [])
})

test('W6 skips failed, unowned or inconsistent evidence and leaves upstream responses intact', async () => {
  env[flag] = 'true'
  for (const [options, setUp] of [
    [{ directorStatus: 502 }, () => {}],
    [{ directorReply: { ...ready, source_session_id: 'another-session' } }, () => {}],
    [{ directorReply: { ...ready, new_session_id: 'invalid' } }, () => {}],
    [{ layoutStatus: 403 }, () => {}],
    [{ layoutReply: { scope: 'view', ticket: 'fixture' } }, () => {}],
    [{}, () => { world.verifiedUserId = otherUserId }],
    [{}, db => { db.sessions.get(sessionId).status = 'deleted' }],
    [{}, db => { db.sessions.get(sessionId).blankPresentationId = 'malformed' }],
    [{}, db => { db.rows.set('foreign:blank', { ...binding, sessionId: 'foreign', userId: otherUserId }) }],
    [{}, db => { db.sessions.set(targetId, { id: targetId, userId: otherUserId, status: 'active' }) }],
    [{}, db => { db.deckBinding.upsert = async () => { throw new Error('fixture DB failure') } }],
  ]) {
    const { db } = routeWorld(options)
    setUp(db)
    const response = await postHandoff()
    assert.equal(response.status, options.directorStatus ?? 200)
    assert.deepEqual(await response.json(), options.directorReply ?? ready)
    assert.equal(db.rows.has(targetId + ':blank'), false)
    if (db.sessions.has(targetId)) assert.equal(db.sessions.get(targetId).userId, otherUserId)
    for (const log of world.warns) assert.deepEqual(log, ['studio_deck_binding_handoff_failed'])
  }
})

test('mutants fail dark-flag, Director provenance, and owned-Layout expectations', async () => {
  env[flag] = 'false'
  const originalBindings = read(BINDINGS)
  const weakFlag = originalBindings.replace("=== 'true'", "!== undefined")
  assert.notEqual(weakFlag, originalBindings)
  assert.throws(() => assert.equal(load(BINDINGS, weakFlag).isStudioDeckBindingsWriteEnabled(), false), assert.AssertionError)

  env[flag] = 'true'
  const originalSync = read(SYNC)
  const weakSync = originalSync.replace("snapshot?.verifiedBy !== 'director_service' || ", '')
  assert.notEqual(weakSync, originalSync)
  const db = fakePrisma()
  const browser = { sessionId, userId, slots: { blank: presentationId }, verifiedBy: 'browser' }
  await assert.rejects(assert.rejects(load(SYNC, weakSync).syncVerifiedDirectorSessionBindings(db, { sessionId, userId }, browser)), assert.AssertionError)

  const { db: handoffDb } = routeWorld({ layoutStatus: 403 })
  const originalHandoff = read(HANDOFF)
  const weakHandoff = originalHandoff.replace('if (!ownership.ok) return', '')
  assert.notEqual(weakHandoff, originalHandoff)
  await postHandoff(load(HANDOFF, weakHandoff).POST)
  assert.throws(() => assert.equal(handoffDb.rows.has(targetId + ':blank'), false), assert.AssertionError)
})

test('CA-29 B2 strips exactly its additions from every previously tracked file', () => {
  function git(...args) {
    return execFileSync('git', args, { cwd: new URL('..', import.meta.url), encoding: 'utf8' })
  }
  const commit = git('log', '-1', '--format=%H', '--grep=^PL-70 B2:').trim()
  const initialCommit = git('log', '-1', '--format=%H', '--grep=^PL-70 B2: persist verified Studio deck bindings$').trim()
  const base = initialCommit ? initialCommit + '^' : '672260c8885973d5401ff413c698a146a08437c4'
  for (const rel of [
    '.env.example', 'prisma/schema.prisma', HANDOFF, SESSION, 'scripts/studio-later-changes.mjs',
    'scripts/test-studio-deck-sync-truth.mjs', 'scripts/test-studio-brand-kit.mjs',
    'scripts/test-studio-pl70-b1-server-duplicate.mjs',
  ]) {
    const text = commit ? git('show', commit + ':' + rel) : read(rel)
    const original = git('show', base + ':' + rel)
    assert.ok(PL70_B2_SCOPE_FILES.has(rel))
    assert.notEqual(text, original)
    const stripped = stripPl70B2(rel, text)
    assert.equal(stripped, original, `${rel} restores byte-for-byte`)
    assert.equal(stripPl70B2(rel, stripped), stripped, `${rel} strip is idempotent`)
  }
  if (commit) {
    const files = git('diff', '--name-only', base, commit).trim().split('\n')
    assert.deepEqual(files.sort(), [...PL70_B2_SCOPE_FILES].sort())
  }
})

test('CA-29 commit classification checks both the subject and the entire path set', () => {
  const subject = 'PL-70 B2: persist verified Studio deck bindings'
  const classify = (title, files) => stripPl70B2.ownsCommit(method => method === 'log' ? title : files.join('\n'), 'fixture')
  assert.equal(classify(subject, ['prisma/schema.prisma', 'scripts/test-studio-brand-kit.mjs']), true)
  assert.equal(classify('Different change', ['prisma/schema.prisma']), false)
  assert.equal(classify(subject, ['prisma/schema.prisma', 'lib/unrelated.ts']), false)
  assert.equal(classify(subject, []), false)
})
