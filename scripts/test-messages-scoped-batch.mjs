#!/usr/bin/env node
/**
 * messages_scoped_batch (Block A Piece 003 / E16-13): offline proof for app/api/sessions/[id]/messages/route.ts.
 * No database, no network, no secrets. Transpiles and executes the real route in a vm against an in-memory Prisma.
 *
 *   node scripts/test-messages-scoped-batch.mjs                  the proof
 *   node scripts/test-messages-scoped-batch.mjs --mutation-check every mutant below must fail it
 */
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const ts = createRequire(process.env.DECKSTER_TEST_DEPENDENCY_PACKAGE || path.join(ROOT, 'package.json'))('typescript')
const ROUTE = 'app/api/sessions/[id]/messages/route.ts'

let checks = 0
const norm = v => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)))
const eq = (a, b, m) => { assert.deepEqual(norm(a), norm(b), m); checks++ }
const ok = (v, m) => { assert.ok(v, m); checks++ }

const MUTANTS = {
  'drop sessionId from first updateMany': [
    'where: { id: msg.id, sessionId },',
    'where: { id: msg.id },',
  ],
  'drop sessionId from retry updateMany': [
    'const retried = await prisma.chatMessage.updateMany({\n              where: { id: msg.id, sessionId },',
    'const retried = await prisma.chatMessage.updateMany({\n              where: { id: msg.id },',
  ],
  'skip unique-collision retry': [
    'if (isUniqueConstraintError(error)) {',
    'if (false && isUniqueConstraintError(error)) {',
  ],
  'overwrite userText with null on repeat save': [
    '...(msg.userText ? { userText: msg.userText } : {})',
    'userText: msg.userText || null',
  ],
  'advance lastMessageAt from all rows instead of successful only': [
    'const validTimestamps = fulfilledTimestamps.filter(',
    'const validTimestamps = messages.map((m: any) => new Date(m.timestamp)).filter(',
  ],
  'regress lastMessageAt on older repeat save': [
    '...(shouldAdvanceLastMessageAt\n              ? { lastMessageAt: latestTimestamp }\n              : {}),',
    'lastMessageAt: latestTimestamp,',
  ],
  'drop userId predicate from chatSession write': [
    'where: { id: sessionId, userId: user.id },',
    'where: { id: sessionId },',
  ],
  'restore userText preview log': [
    'console.log(`[API] Saving ${messages.length} messages to session ${sessionId}`);',
    'console.log(`[API] Saving ${messages.length} messages to session ${sessionId}`); messages.forEach((m: any, i: number) => { if (m?.userText) console.log(`[API] Message ${i} (${m.id}): userText = "${String(m.userText).substring(0, 30)}..."`); });',
  ],
}

const MUTANT = process.env.MESSAGES_SCOPED_BATCH_MUTANT
function readRouteSource() {
  let text = fs.readFileSync(path.join(ROOT, ROUTE), 'utf8')
  if (!MUTANT) return text
  const pair = MUTANTS[MUTANT]
  if (!pair) { console.error(`Unknown mutant ${MUTANT}`); process.exit(3) }
  const [from, to] = pair
  if (!text.includes(from)) { console.error(`Mutant "${MUTANT}" is a no-op in ${ROUTE}`); process.exit(3) }
  return text.replace(from, () => to)
}

if (process.argv.includes('--mutation-check')) {
  const run = mutant => spawnSync(process.execPath, [fileURLToPath(import.meta.url)], {
    cwd: ROOT,
    encoding: 'utf8',
    env: { ...process.env, ...(mutant ? { MESSAGES_SCOPED_BATCH_MUTANT: mutant } : {}) },
  })
  const clean = run()
  assert.equal(clean.status, 0, `unmutated proof must pass first:\n${clean.stderr || clean.stdout}`)
  let escaped = 0
  for (const mutant of Object.keys(MUTANTS)) {
    const r = run(mutant)
    const caught = r.status === 1
    console.log(`${caught ? 'caught ' : 'ESCAPED'}  ${mutant}${caught ? `  <- ${(r.stderr.match(/AssertionError[^\n]*\n?[^\n]*/) || [''])[0].replace(/\s+/g, ' ').slice(0, 140)}` : ` (exit ${r.status})`}`)
    if (!caught) escaped++
  }
  console.log(`Mutation check: ${Object.keys(MUTANTS).length - escaped}/${Object.keys(MUTANTS).length} mutants caught; the unmutated proof passes.`)
  process.exit(escaped ? 1 : 0)
}

const tick = () => new Promise(resolve => setImmediate(resolve))
const P2002 = () => Object.assign(new Error('Unique constraint failed on the fields: (`id`)'), { code: 'P2002' })
const NextResponse = { json: (body, init = {}) => ({ status: init.status ?? 200, body }) }

const ALICE = { id: 'user_alice', email: 'alice@example.test' }
const BOB = { id: 'user_bob', email: 'bob@example.test' }

function makeDb({ yieldOps = false } = {}) {
  const users = new Map([
    [ALICE.email, { ...ALICE }],
    [BOB.email, { ...BOB }],
  ])
  const sessions = new Map([
    ['sess_alice_1', { id: 'sess_alice_1', userId: ALICE.id, lastMessageAt: null, updatedAt: new Date('2026-01-01T00:00:00.000Z') }],
    ['sess_alice_2', { id: 'sess_alice_2', userId: ALICE.id, lastMessageAt: null, updatedAt: new Date('2026-01-01T00:00:00.000Z') }],
    ['sess_bob_1', { id: 'sess_bob_1', userId: BOB.id, lastMessageAt: null, updatedAt: new Date('2026-01-01T00:00:00.000Z') }],
  ])
  const messages = new Map()
  const calls = []
  let beforeCreateHook = null

  const maybeYield = async () => { if (yieldOps) await tick() }
  const matchesWhere = (row, where) => {
    for (const [key, val] of Object.entries(where)) {
      if (val === undefined) continue // mirrors Prisma's undefined filter omission
      if (row[key] !== val) return false
    }
    return true
  }

  const prisma = {
    user: {
      async findUnique({ where }) {
        calls.push({ op: 'user.findUnique', where })
        return users.get(where.email) ? { ...users.get(where.email) } : null
      },
    },
    chatSession: {
      async findUnique({ where }) {
        calls.push({ op: 'chatSession.findUnique', where })
        const s = sessions.get(where.id)
        return s ? { ...s } : null
      },
      async update({ where, data }) {
        calls.push({ op: 'chatSession.update', where, data })
        const s = sessions.get(where.id)
        if (!s || !matchesWhere(s, where)) throw new Error('P2025')
        Object.assign(s, data)
        return { ...s }
      },
      async updateMany({ where, data }) {
        calls.push({ op: 'chatSession.updateMany', where, data })
        let count = 0
        for (const s of sessions.values()) {
          if (matchesWhere(s, where)) {
            Object.assign(s, data)
            count++
          }
        }
        return { count }
      },
    },
    chatMessage: {
      async upsert() {
        throw new Error('chatMessage.upsert must not be used')
      },
      async updateMany({ where, data }) {
        calls.push({ op: 'chatMessage.updateMany', where: { ...where }, data: { ...data } })
        await maybeYield()
        let count = 0
        for (const row of messages.values()) {
          if (matchesWhere(row, where)) {
            Object.assign(row, data)
            count++
          }
        }
        return { count }
      },
      async create({ data }) {
        calls.push({ op: 'chatMessage.create', data: { ...data } })
        await maybeYield()
        if (beforeCreateHook) {
          const hook = beforeCreateHook
          beforeCreateHook = null
          hook(data)
        }
        if (messages.has(data.id)) throw P2002()
        const row = {
          id: data.id,
          sessionId: data.sessionId,
          messageType: data.messageType,
          timestamp: data.timestamp,
          payload: data.payload,
          userText: data.userText ?? null,
        }
        messages.set(row.id, row)
        return { ...row }
      },
      async findMany({ where, orderBy, take, skip }) {
        calls.push({ op: 'chatMessage.findMany', where })
        const list = [...messages.values()]
          .filter(row => matchesWhere(row, where))
          .sort((a, b) => (orderBy?.timestamp === 'desc' ? b.timestamp - a.timestamp : a.timestamp - b.timestamp))
        return list.slice(skip ?? 0, (skip ?? 0) + (take ?? 100)).map(row => ({ ...row }))
      },
      async count({ where }) {
        calls.push({ op: 'chatMessage.count', where })
        return [...messages.values()].filter(row => matchesWhere(row, where)).length
      },
    },
  }

  return {
    users,
    sessions,
    messages,
    calls,
    prisma,
    onNextCreate(fn) { beforeCreateHook = fn },
  }
}

function loadRoute(db) {
  const src = readRouteSource()
  const logs = []
  const capture = (...args) => logs.push(args.map(a => (typeof a === 'string' ? a : JSON.stringify(a))).join(' '))
  let activeEmail = ALICE.email
  const compiled = ts.transpileModule(src, {
    fileName: ROUTE,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  })
  const mod = { exports: {} }
  const imports = {
    'next/server': { NextResponse },
    'next-auth': { getServerSession: async () => (activeEmail ? { user: { email: activeEmail } } : null) },
    '@/lib/auth-options': { authOptions: {} },
    '@/lib/prisma': { prisma: db.prisma },
  }
  vm.runInNewContext(compiled.outputText, {
    module: mod,
    exports: mod.exports,
    Promise,
    Date,
    Error,
    URL,
    console: { log: capture, warn: capture, error: capture, info: capture, debug: capture },
    require: name => {
      if (!(name in imports)) throw new Error(`Unexpected import ${name} from ${ROUTE}`)
      return imports[name]
    },
  }, { filename: ROUTE })

  return {
    logs,
    as(email) { activeEmail = email },
    post(sessionId, body) {
      return mod.exports.POST(
        { json: async () => body },
        { params: Promise.resolve({ id: sessionId }) }
      )
    },
    get(sessionId, query = '') {
      return mod.exports.GET(
        { url: `http://localhost/api/sessions/${sessionId}/messages${query}` },
        { params: Promise.resolve({ id: sessionId }) }
      )
    },
  }
}

// ---------------------------------------------------------------- 0. source pins
if (!MUTANT) {
  const src = fs.readFileSync(path.join(ROOT, ROUTE), 'utf8')
  ok(!src.includes('.upsert('), 'messages_scoped_batch: route does not use chatMessage.upsert')
  ok(!src.includes('userText.substring'), 'messages_scoped_batch: route does not log userText previews')
}

// ---------------------------------------------------------------- 1. two chats initial save + cross-session isolation + reopen
{
  const db = makeDb()
  const route = loadRoute(db)
  const T1 = '2026-12-31T10:00:00.000Z'
  const T2 = '2026-12-31T10:05:00.000Z'
  const T_FUTURE = '2026-12-31T23:59:00.000Z'

  route.as(ALICE.email)
  const aSave = await route.post('sess_alice_1', {
    messages: [{ id: 'msg_alice_1', messageType: 'user', timestamp: T1, payload: { text: 'Alice original topic' }, userText: 'Alice original topic' }],
  })
  eq([aSave.status, aSave.body], [200, { saved: 1, failed: 0, total: 1 }], 'messages_scoped_batch: Alice initial message saved')

  route.as(BOB.email)
  const bSave = await route.post('sess_bob_1', {
    messages: [{ id: 'msg_bob_1', messageType: 'user', timestamp: T2, payload: { text: 'Bob confidential brief' }, userText: 'Bob confidential brief' }],
  })
  eq([bSave.status, bSave.body], [200, { saved: 1, failed: 0, total: 1 }], 'messages_scoped_batch: Bob initial message saved')

  // Alice attempts to overwrite Bob's message ID via Alice's owned session
  db.calls.length = 0
  route.as(ALICE.email)
  const attack = await route.post('sess_alice_1', {
    messages: [{ id: 'msg_bob_1', messageType: 'user', timestamp: T_FUTURE, payload: { text: 'TAMPERED' }, userText: 'TAMPERED' }],
  })
  eq([attack.status, attack.body], [200, { saved: 0, failed: 1, total: 1 }], 'messages_scoped_batch: foreign message ID counts as generic failure')
  eq(db.messages.get('msg_bob_1').sessionId, 'sess_bob_1', 'messages_scoped_batch: victim message stays in victim session')
  eq(db.messages.get('msg_bob_1').payload, { text: 'Bob confidential brief' }, 'messages_scoped_batch: victim payload untouched')
  eq(db.messages.get('msg_bob_1').userText, 'Bob confidential brief', 'messages_scoped_batch: victim userText untouched')
  eq(db.sessions.get('sess_alice_1').lastMessageAt.toISOString(), T1, 'messages_scoped_batch: failed-only batch does not advance lastMessageAt')
  const msgUpdates = db.calls.filter(c => c.op === 'chatMessage.updateMany')
  eq(msgUpdates.length, 2, 'messages_scoped_batch: initial scoped updateMany + single scoped retry after P2002')
  for (const call of msgUpdates) {
    eq(call.where, { id: 'msg_bob_1', sessionId: 'sess_alice_1' }, 'messages_scoped_batch: every updateMany includes id and verified sessionId')
  }
  eq(db.calls.filter(c => c.op.startsWith('chatSession.update')).length, 0, 'messages_scoped_batch: zero session writes when zero rows succeed')

  // Alice also cannot overwrite a message belonging to her OWN first session via her second session
  const ownCross = await route.post('sess_alice_2', {
    messages: [{ id: 'msg_alice_1', messageType: 'user', timestamp: T_FUTURE, payload: { text: 'CROSS_SESSION' }, userText: 'CROSS_SESSION' }],
  })
  eq([ownCross.status, ownCross.body], [200, { saved: 0, failed: 1, total: 1 }], 'messages_scoped_batch: same-user cross-session message ID rejected')
  eq(db.messages.get('msg_alice_1').payload, { text: 'Alice original topic' }, 'messages_scoped_batch: original session message untouched')
  eq(db.sessions.get('sess_alice_2').lastMessageAt, null, 'messages_scoped_batch: second session lastMessageAt untouched')

  // Reopen both chats: each sees its original message
  route.as(ALICE.email)
  const reopenA = await route.get('sess_alice_1')
  eq(reopenA.status, 200, 'messages_scoped_batch: reopen Alice chat')
  eq(reopenA.body.messages.map(m => [m.id, m.userText, m.payload]), [['msg_alice_1', 'Alice original topic', { text: 'Alice original topic' }]], 'messages_scoped_batch: Alice sees her original message')

  route.as(BOB.email)
  const reopenB = await route.get('sess_bob_1')
  eq(reopenB.status, 200, 'messages_scoped_batch: reopen Bob chat')
  eq(reopenB.body.messages.map(m => [m.id, m.userText, m.payload]), [['msg_bob_1', 'Bob confidential brief', { text: 'Bob confidential brief' }]], 'messages_scoped_batch: Bob sees his original message')
}

// ---------------------------------------------------------------- 2. repeat saves preserve payload and optional userText semantics
{
  const db = makeDb()
  const route = loadRoute(db)
  const T1 = '2026-12-31T10:00:00.000Z'
  const T2 = '2026-12-31T10:10:00.000Z'

  route.as(ALICE.email)
  await route.post('sess_alice_1', {
    messages: [
      { id: 'm_user', messageType: 'user', timestamp: T1, payload: { text: 'v1' }, userText: 'Keep this text' },
      { id: 'm_bot', messageType: 'chat_message', timestamp: T1, payload: { reply: 'hello' } },
    ],
  })
  eq(db.messages.get('m_bot').userText, null, 'messages_scoped_batch: create without userText stores null')

  db.calls.length = 0
  // Repeat save without userText (and with empty string): payload updates, existing userText preserved, no create call
  const r1 = await route.post('sess_alice_1', {
    messages: [{ id: 'm_user', messageType: 'user', timestamp: T1, payload: { text: 'v2' } }],
  })
  eq([r1.status, r1.body], [200, { saved: 1, failed: 0, total: 1 }], 'messages_scoped_batch: repeat save succeeds')
  eq(db.calls.filter(c => c.op === 'chatMessage.create').length, 0, 'messages_scoped_batch: repeat save uses updateMany without create')
  eq(db.messages.get('m_user').payload, { text: 'v2' }, 'messages_scoped_batch: repeat save updates payload')
  eq(db.messages.get('m_user').userText, 'Keep this text', 'messages_scoped_batch: repeat save without userText preserves existing userText')

  await route.post('sess_alice_1', {
    messages: [{ id: 'm_user', messageType: 'user', timestamp: T1, payload: { text: 'v3' }, userText: '' }],
  })
  eq(db.messages.get('m_user').userText, 'Keep this text', 'messages_scoped_batch: repeat save with empty userText preserves existing userText')

  // Repeat save with new userText updates both payload and userText
  await route.post('sess_alice_1', {
    messages: [{ id: 'm_user', messageType: 'user', timestamp: T2, payload: { text: 'v4' }, userText: 'Updated text' }],
  })
  eq(db.messages.get('m_user').payload, { text: 'v4' }, 'messages_scoped_batch: repeat save with userText updates payload')
  eq(db.messages.get('m_user').userText, 'Updated text', 'messages_scoped_batch: repeat save with userText updates userText')
}

// ---------------------------------------------------------------- 3. unique collision retry once on concurrent same-session create
{
  // Deterministic race: updateMany returns 0, then concurrent insert lands in the SAME session before create runs
  const db = makeDb()
  const route = loadRoute(db)
  const T1 = '2026-12-31T11:00:00.000Z'
  db.onNextCreate(data => {
    db.messages.set(data.id, {
      id: data.id,
      sessionId: 'sess_alice_1',
      messageType: 'user',
      timestamp: new Date(T1),
      payload: { text: 'winner' },
      userText: 'Winner text',
    })
  })
  route.as(ALICE.email)
  const raced = await route.post('sess_alice_1', {
    messages: [{ id: 'm_race', messageType: 'user', timestamp: T1, payload: { text: 'retried-payload' } }],
  })
  eq([raced.status, raced.body], [200, { saved: 1, failed: 0, total: 1 }], 'messages_scoped_batch: unique collision in same session recovers via single scoped retry')
  eq(db.messages.get('m_race').payload, { text: 'retried-payload' }, 'messages_scoped_batch: retried updateMany updates payload')
  eq(db.messages.get('m_race').userText, 'Winner text', 'messages_scoped_batch: retried updateMany preserves optional userText')
  eq(db.calls.filter(c => c.op === 'chatMessage.updateMany').length, 2, 'messages_scoped_batch: exactly two scoped updateMany calls on collision recovery')

  // True concurrent saves of the same new message ID in the same owned session
  const db2 = makeDb({ yieldOps: true })
  const route2 = loadRoute(db2)
  route2.as(ALICE.email)
  const [c1, c2] = await Promise.all([
    route2.post('sess_alice_1', { messages: [{ id: 'm_conc', messageType: 'user', timestamp: T1, payload: { n: 1 }, userText: 'Hi' }] }),
    route2.post('sess_alice_1', { messages: [{ id: 'm_conc', messageType: 'user', timestamp: T1, payload: { n: 2 }, userText: 'Hi' }] }),
  ])
  eq([c1.status, c1.body, c2.status, c2.body], [200, { saved: 1, failed: 0, total: 1 }, 200, { saved: 1, failed: 0, total: 1 }], 'messages_scoped_batch: concurrent same-session creates both succeed without duplicate failure')
  eq(db2.messages.size, 1, 'messages_scoped_batch: exactly one row stored for concurrent same-session create')
}

// ---------------------------------------------------------------- 4. mixed batch advances lastMessageAt using successful rows only (and never regresses)
{
  const db = makeDb()
  const route = loadRoute(db)
  const T0 = '2026-12-31T09:00:00.000Z'
  const T1 = '2026-12-31T10:00:00.000Z'
  const T2 = '2026-12-31T11:00:00.000Z'
  const T3 = '2026-12-31T12:00:00.000Z'
  const T_BAD = '2026-12-31T23:00:00.000Z'

  // Seed Bob's foreign message and Alice's baseline message
  route.as(BOB.email)
  await route.post('sess_bob_1', {
    messages: [{ id: 'msg_bob_locked', messageType: 'user', timestamp: T0, payload: { text: 'Bob' }, userText: 'Bob' }],
  })
  route.as(ALICE.email)
  await route.post('sess_alice_1', {
    messages: [{ id: 'msg_a0', messageType: 'user', timestamp: T1, payload: { text: 'A0' }, userText: 'A0' }],
  })
  eq(db.sessions.get('sess_alice_1').lastMessageAt.toISOString(), T1, 'messages_scoped_batch: baseline lastMessageAt is T1')

  // Mixed batch: two valid Alice rows (T2, T3) + one foreign Bob row with a later timestamp (T_BAD)
  db.calls.length = 0
  const mixed = await route.post('sess_alice_1', {
    messages: [
      { id: 'msg_a1', messageType: 'user', timestamp: T2, payload: { text: 'A1' } },
      { id: 'msg_bob_locked', messageType: 'user', timestamp: T_BAD, payload: { text: 'HACK' } },
      { id: 'msg_a2', messageType: 'chat_message', timestamp: T3, payload: { text: 'A2' } },
    ],
  })
  eq([mixed.status, mixed.body], [200, { saved: 2, failed: 1, total: 3 }], 'messages_scoped_batch: mixed batch reports 2 saved, 1 failed, 3 total')
  eq(db.sessions.get('sess_alice_1').lastMessageAt.toISOString(), T3, 'messages_scoped_batch: lastMessageAt uses latest successful row (T3), never failed row (T_BAD)')
  eq(db.messages.get('msg_bob_locked').payload, { text: 'Bob' }, 'messages_scoped_batch: mixed batch leaves foreign row untouched')
  const sessionWrites = db.calls.filter(c => c.op.startsWith('chatSession.update'))
  eq(sessionWrites.length, 1, 'messages_scoped_batch: one scoped session update for mixed batch')
  eq(sessionWrites[0].where, { id: 'sess_alice_1', userId: ALICE.id }, 'messages_scoped_batch: session write carries verified id and userId predicate')

  // Repeat-saving an older message must not regress lastMessageAt backwards
  const older = await route.post('sess_alice_1', {
    messages: [{ id: 'msg_a0', messageType: 'user', timestamp: T0, payload: { text: 'A0-updated' } }],
  })
  eq([older.status, older.body], [200, { saved: 1, failed: 0, total: 1 }], 'messages_scoped_batch: older repeat save succeeds')
  eq(db.sessions.get('sess_alice_1').lastMessageAt.toISOString(), T3, 'messages_scoped_batch: older repeat save does not move lastMessageAt backwards')
}

// ---------------------------------------------------------------- 5. no text previews in logs
{
  const db = makeDb()
  const route = loadRoute(db)
  const SECRET_TEXT = 'CONFIDENTIAL_PREVIEW_MARKER_12345'
  const SECRET_PAYLOAD = 'CONFIDENTIAL_PAYLOAD_MARKER_67890'
  route.as(ALICE.email)
  await route.post('sess_alice_1', {
    messages: [{ id: 'm_log', messageType: 'user', timestamp: '2026-12-31T10:00:00.000Z', payload: { text: SECRET_PAYLOAD }, userText: SECRET_TEXT }],
  })
  const allLogs = route.logs.join('\n')
  ok(!allLogs.includes(SECRET_TEXT.slice(0, 20)), 'messages_scoped_batch: logs contain no userText preview')
  ok(!allLogs.includes(SECRET_PAYLOAD.slice(0, 20)), 'messages_scoped_batch: logs contain no payload preview')
  ok(!allLogs.includes('userText ='), 'messages_scoped_batch: debug userText log line removed')
}

// ---------------------------------------------------------------- 6. auth, ownership, validation, and missing msg.id guard
{
  const db = makeDb()
  const route = loadRoute(db)
  route.as(ALICE.email)
  await route.post('sess_alice_1', {
    messages: [{ id: 'm_keep', messageType: 'user', timestamp: '2026-12-31T10:00:00.000Z', payload: { text: 'intact' }, userText: 'intact' }],
  })

  // Missing/empty msg.id must fail cleanly without calling updateMany with id: undefined (which would match every row in the session)
  const badId = await route.post('sess_alice_1', {
    messages: [{ messageType: 'user', timestamp: '2026-12-31T10:05:00.000Z', payload: { text: 'CLOBBER' } }],
  })
  eq([badId.status, badId.body], [200, { saved: 0, failed: 1, total: 1 }], 'messages_scoped_batch: missing msg.id fails safely')
  eq(db.messages.get('m_keep').payload, { text: 'intact' }, 'messages_scoped_batch: missing msg.id never clobbers existing session rows')

  // Standard 401 / 404 / 403 / 400 gates unchanged
  route.as(null)
  eq((await route.post('sess_alice_1', { messages: [{ id: 'x' }] })).status, 401, 'messages_scoped_batch: unauthenticated returns 401')
  route.as('nobody@example.test')
  eq((await route.post('sess_alice_1', { messages: [{ id: 'x' }] })).status, 404, 'messages_scoped_batch: unknown user returns 404')
  route.as(ALICE.email)
  eq((await route.post('sess_missing', { messages: [{ id: 'x' }] })).status, 404, 'messages_scoped_batch: missing session returns 404')
  eq((await route.post('sess_bob_1', { messages: [{ id: 'x' }] })).status, 403, 'messages_scoped_batch: foreign session returns 403')
  eq((await route.post('sess_alice_1', { messages: [] })).status, 400, 'messages_scoped_batch: empty messages array returns 400')
}

console.log(`messages_scoped_batch: ${checks} checks passed${MUTANT ? ` (mutant ${MUTANT})` : ''}`)
