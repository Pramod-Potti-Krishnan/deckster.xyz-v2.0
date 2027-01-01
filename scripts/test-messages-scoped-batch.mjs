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
  'replace atomic OR/lt with stale snapshot comparison': [
    `        const now = new Date();
        const advanced = await prisma.chatSession.updateMany({
          where: {
            id: sessionId,
            userId: user.id,
            OR: [
              { lastMessageAt: null },
              { lastMessageAt: { lt: latestTimestamp } }
            ]
          },
          data: {
            lastMessageAt: latestTimestamp,
            updatedAt: now
          }
        });

        if (advanced.count === 0) {
          await prisma.chatSession.updateMany({
            where: { id: sessionId, userId: user.id },
            data: { updatedAt: now }
          });
        }`,
    `        const existingLastMessageAt = chatSession.lastMessageAt
          ? new Date(chatSession.lastMessageAt)
          : null;
        const shouldAdvanceLastMessageAt =
          !existingLastMessageAt ||
          Number.isNaN(existingLastMessageAt.getTime()) ||
          latestTimestamp > existingLastMessageAt;

        await prisma.chatSession.updateMany({
          where: { id: sessionId, userId: user.id },
          data: {
            ...(shouldAdvanceLastMessageAt
              ? { lastMessageAt: latestTimestamp }
              : {}),
            updatedAt: new Date()
          }
        });`,
  ],
  'drop lastMessageAt null branch from conditional OR': [
    '              { lastMessageAt: null },\n              { lastMessageAt: { lt: latestTimestamp } }',
    '              { lastMessageAt: { lt: latestTimestamp } }',
  ],
  'use lte instead of lt in conditional updateMany': [
    '{ lastMessageAt: { lt: latestTimestamp } }',
    '{ lastMessageAt: { lte: latestTimestamp } }',
  ],
  'skip updatedAt fallback on zero-match updateMany': [
    'if (advanced.count === 0) {',
    'if (false && advanced.count === 0) {',
  ],
  'overwrite lastMessageAt in zero-match fallback': [
    'data: { updatedAt: now }',
    'data: { lastMessageAt: latestTimestamp, updatedAt: now }',
  ],
  'drop userId from conditional chatSession updateMany': [
    '            id: sessionId,\n            userId: user.id,\n            OR: [',
    '            id: sessionId,\n            OR: [',
  ],
  'drop userId from fallback chatSession updateMany': [
    'where: { id: sessionId, userId: user.id },',
    'where: { id: sessionId },',
  ],
  'touch updatedAt when zero rows succeed': [
    'if (successful > 0) {',
    'if (successful === 0) { await prisma.chatSession.updateMany({ where: { id: sessionId, userId: user.id }, data: { updatedAt: new Date() } }); }\n    if (successful > 0) {',
  ],
  'touch updatedAt when no valid timestamps': [
    'if (validTimestamps.length > 0) {',
    'if (validTimestamps.length === 0) { await prisma.chatSession.updateMany({ where: { id: sessionId, userId: user.id }, data: { updatedAt: new Date() } }); } else if (validTimestamps.length > 0) {',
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
  const createGates = new Map()
  let beforeSessionUpdateManyHook = null

  const maybeYield = async () => { if (yieldOps) await tick() }
  const toComparable = v => (v instanceof Date ? v.getTime() : v)
  const matchesFilter = (rowVal, filter) => {
    for (const [op, target] of Object.entries(filter)) {
      if (target === undefined) continue
      if (op === 'equals') {
        if (target === null) {
          if (rowVal !== null) return false
        } else if (rowVal == null || toComparable(rowVal) !== toComparable(target)) {
          return false
        }
      } else if (op === 'lt' || op === 'lte' || op === 'gt' || op === 'gte') {
        // SQL/Prisma semantics: NULL never satisfies <, <=, >, >=
        if (rowVal == null || target == null) return false
        const a = toComparable(rowVal)
        const b = toComparable(target)
        if (typeof a === 'number' && Number.isNaN(a)) return false
        if (typeof b === 'number' && Number.isNaN(b)) return false
        if (op === 'lt' && !(a < b)) return false
        if (op === 'lte' && !(a <= b)) return false
        if (op === 'gt' && !(a > b)) return false
        if (op === 'gte' && !(a >= b)) return false
      } else {
        throw new Error(`Unsupported Prisma filter operator: ${op}`)
      }
    }
    return true
  }
  const matchesWhere = (row, where) => {
    for (const [key, val] of Object.entries(where)) {
      if (val === undefined) continue // mirrors Prisma's undefined filter omission
      if (key === 'OR') {
        if (!Array.isArray(val) || !val.some(clause => matchesWhere(row, clause))) return false
        continue
      }
      if (key === 'AND') {
        const clauses = Array.isArray(val) ? val : [val]
        if (!clauses.every(clause => matchesWhere(row, clause))) return false
        continue
      }
      if (val !== null && typeof val === 'object' && !(val instanceof Date)) {
        if (!matchesFilter(row[key], val)) return false
        continue
      }
      if (val instanceof Date) {
        if (!(row[key] instanceof Date) || row[key].getTime() !== val.getTime()) return false
        continue
      }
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
        const s = sessions.get(where.id)
        const snapshot = s ? { ...s } : null
        calls.push({ op: 'chatSession.findUnique', where, result: snapshot })
        return snapshot
      },
      async update({ where, data }) {
        calls.push({ op: 'chatSession.update', where: structuredClone(where), data: { ...data } })
        const s = sessions.get(where.id)
        if (!s || !matchesWhere(s, where)) throw new Error('P2025')
        Object.assign(s, data)
        return { ...s }
      },
      async updateMany({ where, data }) {
        if (beforeSessionUpdateManyHook) {
          const hook = beforeSessionUpdateManyHook
          beforeSessionUpdateManyHook = null
          await hook({ where, data })
        }
        let count = 0
        for (const s of sessions.values()) {
          if (matchesWhere(s, where)) {
            Object.assign(s, data)
            count++
          }
        }
        calls.push({ op: 'chatSession.updateMany', where: structuredClone(where), data: { ...data }, count })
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
        if (createGates.has(data.id)) {
          const gate = createGates.get(data.id)
          createGates.delete(data.id)
          await gate.wait()
        }
        if (beforeCreateHook) {
          const hook = beforeCreateHook
          beforeCreateHook = null
          await hook(data)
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
    onNextSessionUpdateMany(fn) { beforeSessionUpdateManyHook = fn },
    gateCreate(msgId) {
      let arrivedResolve
      let releaseResolve
      const arrived = new Promise(r => { arrivedResolve = r })
      const release = new Promise(r => { releaseResolve = r })
      const gate = {
        arrived,
        release: () => releaseResolve(),
        wait: async () => { arrivedResolve(); await release },
      }
      createGates.set(msgId, gate)
      return gate
    },
  }
}

function makeClockDate(getNowMs) {
  return class ClockDate extends Date {
    constructor(...args) {
      if (args.length === 0) super(getNowMs())
      else super(...args)
    }
    static now() {
      return getNowMs()
    }
  }
}

function loadRoute(db, { getNowMs } = {}) {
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
  const RouteDate = getNowMs ? makeClockDate(getNowMs) : Date
  vm.runInNewContext(compiled.outputText, {
    module: mod,
    exports: mod.exports,
    Promise,
    Date: RouteDate,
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
  eq(sessionWrites.length, 1, 'messages_scoped_batch: one conditional session update when advancing lastMessageAt')
  eq(
    sessionWrites[0].where,
    {
      id: 'sess_alice_1',
      userId: ALICE.id,
      OR: [{ lastMessageAt: null }, { lastMessageAt: { lt: T3 } }],
    },
    'messages_scoped_batch: session write carries verified id, userId, and atomic OR/lt predicate'
  )
  eq(sessionWrites[0].count, 1, 'messages_scoped_batch: conditional session update matched row')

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

// ---------------------------------------------------------------- 7. atomic lastMessageAt ordering, null/equal/all-failed, and zero-match updatedAt
{
  const T_08 = '2026-12-31T08:00:00.000Z'
  const T_09 = '2026-12-31T09:00:00.000Z'
  const T_10 = '2026-12-31T10:00:00.000Z'
  const NOW_1 = '2026-12-31T10:00:01.000Z'
  const NOW_2 = '2026-12-31T10:00:05.000Z'
  const NOW_3 = '2026-12-31T10:00:10.000Z'
  const NOW_4 = '2026-12-31T10:00:20.000Z'
  const NOW_5 = '2026-12-31T10:00:30.000Z'

  // 7a. lastMessageAt: null initial case advances both lastMessageAt and updatedAt in one write
  {
    let clockMs = Date.parse(NOW_1)
    const db = makeDb()
    const route = loadRoute(db, { getNowMs: () => clockMs })
    route.as(ALICE.email)
    eq(db.sessions.get('sess_alice_1').lastMessageAt, null, 'messages_scoped_batch: initial session starts with lastMessageAt null')

    const res = await route.post('sess_alice_1', {
      messages: [{ id: 'm_null_init', messageType: 'user', timestamp: T_09, payload: { text: 'first' } }],
    })
    eq([res.status, res.body], [200, { saved: 1, failed: 0, total: 1 }], 'messages_scoped_batch: null initial save succeeds')
    eq(db.sessions.get('sess_alice_1').lastMessageAt.toISOString(), T_09, 'messages_scoped_batch: null lastMessageAt advances to T_09')
    eq(db.sessions.get('sess_alice_1').updatedAt.toISOString(), NOW_1, 'messages_scoped_batch: null initial save updates updatedAt together')
    const writes = db.calls.filter(c => c.op === 'chatSession.updateMany')
    eq(writes.length, 1, 'messages_scoped_batch: null initial save uses a single conditional updateMany')
    eq(
      writes[0],
      {
        op: 'chatSession.updateMany',
        where: { id: 'sess_alice_1', userId: ALICE.id, OR: [{ lastMessageAt: null }, { lastMessageAt: { lt: T_09 } }] },
        data: { lastMessageAt: T_09, updatedAt: NOW_1 },
        count: 1,
      },
      'messages_scoped_batch: null initial conditional updateMany matches expected predicate, data, and count'
    )
  }

  // 7b. Both completion orders against ONE stale initial read (08:00): 09:00->10:00 AND 10:00->09:00
  for (const order of ['09_then_10', '10_then_09']) {
    let clockMs = Date.parse(NOW_1)
    const db = makeDb()
    db.sessions.get('sess_alice_1').lastMessageAt = new Date(T_08)
    db.sessions.get('sess_alice_1').updatedAt = new Date(T_08)
    const route = loadRoute(db, { getNowMs: () => clockMs })
    route.as(ALICE.email)

    const g09 = db.gateCreate('m_09')
    const g10 = db.gateCreate('m_10')

    const p09 = route.post('sess_alice_1', {
      messages: [{ id: 'm_09', messageType: 'user', timestamp: T_09, payload: { text: '09:00 batch' } }],
    })
    const p10 = route.post('sess_alice_1', {
      messages: [{ id: 'm_10', messageType: 'user', timestamp: T_10, payload: { text: '10:00 batch' } }],
    })

    // Both concurrent requests finish chatSession.findUnique against the SAME stale 08:00 snapshot before either updates chatSession
    await Promise.all([g09.arrived, g10.arrived])
    const reads = db.calls.filter(c => c.op === 'chatSession.findUnique')
    eq(reads.length, 2, `messages_scoped_batch (${order}): both requests read chatSession before either finishes`)
    eq(
      reads.map(r => r.result.lastMessageAt.toISOString()),
      [T_08, T_08],
      `messages_scoped_batch (${order}): both requests observed the exact same stale 08:00 snapshot`
    )
    eq(
      db.calls.filter(c => c.op === 'chatSession.updateMany').length,
      0,
      `messages_scoped_batch (${order}): zero session writes before gates release`
    )

    if (order === '09_then_10') {
      clockMs = Date.parse(NOW_1)
      g09.release()
      const r09 = await p09
      eq([r09.status, r09.body], [200, { saved: 1, failed: 0, total: 1 }], 'messages_scoped_batch (09_then_10): 09:00 batch succeeds first')
      eq(db.sessions.get('sess_alice_1').lastMessageAt.toISOString(), T_09, 'messages_scoped_batch (09_then_10): lastMessageAt advances to 09:00')
      eq(db.sessions.get('sess_alice_1').updatedAt.toISOString(), NOW_1, 'messages_scoped_batch (09_then_10): updatedAt reflects first completion')

      clockMs = Date.parse(NOW_2)
      g10.release()
      const r10 = await p10
      eq([r10.status, r10.body], [200, { saved: 1, failed: 0, total: 1 }], 'messages_scoped_batch (09_then_10): 10:00 batch succeeds second')
      eq(db.sessions.get('sess_alice_1').lastMessageAt.toISOString(), T_10, 'messages_scoped_batch (09_then_10): maximum 10:00 survives')
      eq(db.sessions.get('sess_alice_1').updatedAt.toISOString(), NOW_2, 'messages_scoped_batch (09_then_10): updatedAt reflects second completion')
      const writes = db.calls.filter(c => c.op === 'chatSession.updateMany')
      eq(writes.map(w => w.count), [1, 1], 'messages_scoped_batch (09_then_10): both strictly newer saves match conditional updateMany once')
    } else {
      clockMs = Date.parse(NOW_1)
      g10.release()
      const r10 = await p10
      eq([r10.status, r10.body], [200, { saved: 1, failed: 0, total: 1 }], 'messages_scoped_batch (10_then_09): 10:00 batch succeeds first')
      eq(db.sessions.get('sess_alice_1').lastMessageAt.toISOString(), T_10, 'messages_scoped_batch (10_then_09): lastMessageAt advances to 10:00')
      eq(db.sessions.get('sess_alice_1').updatedAt.toISOString(), NOW_1, 'messages_scoped_batch (10_then_09): updatedAt set at first completion')

      const callsBeforeSecond = db.calls.length
      clockMs = Date.parse(NOW_2)
      g09.release()
      const r09 = await p09
      eq([r09.status, r09.body], [200, { saved: 1, failed: 0, total: 1 }], 'messages_scoped_batch (10_then_09): stale 09:00 batch still saves message')
      eq(db.sessions.get('sess_alice_1').lastMessageAt.toISOString(), T_10, 'messages_scoped_batch (10_then_09): maximum 10:00 survives when 09:00 finishes second')
      eq(db.sessions.get('sess_alice_1').updatedAt.toISOString(), NOW_2, 'messages_scoped_batch (10_then_09): updatedAt still updates on zero-match fallback')

      const secondWrites = db.calls.slice(callsBeforeSecond).filter(c => c.op === 'chatSession.updateMany')
      eq(secondWrites.length, 2, 'messages_scoped_batch (10_then_09): stale finisher runs conditional updateMany (0) then updatedAt-only fallback (1)')
      eq(
        secondWrites[0],
        {
          op: 'chatSession.updateMany',
          where: { id: 'sess_alice_1', userId: ALICE.id, OR: [{ lastMessageAt: null }, { lastMessageAt: { lt: T_09 } }] },
          data: { lastMessageAt: T_09, updatedAt: NOW_2 },
          count: 0,
        },
        'messages_scoped_batch (10_then_09): conditional updateMany matches 0 rows against 10:00'
      )
      eq(
        secondWrites[1],
        {
          op: 'chatSession.updateMany',
          where: { id: 'sess_alice_1', userId: ALICE.id },
          data: { updatedAt: NOW_2 },
          count: 1,
        },
        'messages_scoped_batch (10_then_09): fallback updateMany touches ONLY updatedAt under same id and userId'
      )
    }
    ok(db.messages.has('m_09') && db.messages.has('m_10'), `messages_scoped_batch (${order}): both messages persisted`)
  }

  // 7c. Reverse completion order starting from a single stale null snapshot (10:00 finishes before 09:00)
  {
    let clockMs = Date.parse(NOW_1)
    const db = makeDb()
    const route = loadRoute(db, { getNowMs: () => clockMs })
    route.as(ALICE.email)

    const g09 = db.gateCreate('m_null_09')
    const g10 = db.gateCreate('m_null_10')
    const p09 = route.post('sess_alice_1', {
      messages: [{ id: 'm_null_09', messageType: 'user', timestamp: T_09, payload: { text: '09' } }],
    })
    const p10 = route.post('sess_alice_1', {
      messages: [{ id: 'm_null_10', messageType: 'user', timestamp: T_10, payload: { text: '10' } }],
    })

    await Promise.all([g09.arrived, g10.arrived])
    eq(
      db.calls.filter(c => c.op === 'chatSession.findUnique').map(r => r.result.lastMessageAt),
      [null, null],
      'messages_scoped_batch (null race): both requests read stale lastMessageAt: null'
    )

    g10.release()
    await p10
    clockMs = Date.parse(NOW_2)
    g09.release()
    await p09
    eq(db.sessions.get('sess_alice_1').lastMessageAt.toISOString(), T_10, 'messages_scoped_batch (null race): 10:00 survives after stale-null 09:00 finishes second')
    eq(db.sessions.get('sess_alice_1').updatedAt.toISOString(), NOW_2, 'messages_scoped_batch (null race): updatedAt advances on zero-match fallback')
  }

  // 7d. Equal timestamp case (10:00 vs 10:00): conditional updateMany returns 0, fallback touches ONLY updatedAt
  {
    let clockMs = Date.parse(NOW_1)
    const db = makeDb()
    db.sessions.get('sess_alice_1').lastMessageAt = new Date(T_10)
    db.sessions.get('sess_alice_1').updatedAt = new Date(NOW_1)
    const route = loadRoute(db, { getNowMs: () => clockMs })
    route.as(ALICE.email)

    clockMs = Date.parse(NOW_3)
    const eqRes = await route.post('sess_alice_1', {
      messages: [{ id: 'm_eq_10', messageType: 'user', timestamp: T_10, payload: { text: 'same minute' } }],
    })
    eq([eqRes.status, eqRes.body], [200, { saved: 1, failed: 0, total: 1 }], 'messages_scoped_batch (equal): equal timestamp save succeeds')
    eq(db.sessions.get('sess_alice_1').lastMessageAt.toISOString(), T_10, 'messages_scoped_batch (equal): lastMessageAt stays 10:00')
    eq(db.sessions.get('sess_alice_1').updatedAt.toISOString(), NOW_3, 'messages_scoped_batch (equal): updatedAt advances via fallback')
    const eqWrites = db.calls.filter(c => c.op === 'chatSession.updateMany')
    eq(eqWrites.length, 2, 'messages_scoped_batch (equal): conditional updateMany (0) + updatedAt-only fallback (1)')
    eq(eqWrites[0].count, 0, 'messages_scoped_batch (equal): strict lt does not match equal timestamp')
    eq(
      eqWrites[1],
      {
        op: 'chatSession.updateMany',
        where: { id: 'sess_alice_1', userId: ALICE.id },
        data: { updatedAt: NOW_3 },
        count: 1,
      },
      'messages_scoped_batch (equal): fallback updates ONLY updatedAt under same id and userId'
    )
  }

  // 7e. All-failed rows and invalid-timestamp-only saved rows skip BOTH chatSession writes
  {
    let clockMs = Date.parse(NOW_1)
    const db = makeDb()
    const route = loadRoute(db, { getNowMs: () => clockMs })

    // Seed Bob's foreign message and Alice's baseline message at 10:00
    route.as(BOB.email)
    await route.post('sess_bob_1', {
      messages: [{ id: 'm_bob_only', messageType: 'user', timestamp: T_08, payload: { text: 'bob' } }],
    })
    route.as(ALICE.email)
    await route.post('sess_alice_1', {
      messages: [{ id: 'm_alice_base', messageType: 'user', timestamp: T_10, payload: { text: 'base' } }],
    })
    eq(db.sessions.get('sess_alice_1').lastMessageAt.toISOString(), T_10, 'messages_scoped_batch (all-failed): baseline lastMessageAt is 10:00')
    eq(db.sessions.get('sess_alice_1').updatedAt.toISOString(), NOW_1, 'messages_scoped_batch (all-failed): baseline updatedAt is NOW_1')

    // All-failed batch: foreign ID + missing ID
    db.calls.length = 0
    clockMs = Date.parse(NOW_4)
    const allFailed = await route.post('sess_alice_1', {
      messages: [
        { id: 'm_bob_only', messageType: 'user', timestamp: '2026-12-31T23:00:00.000Z', payload: { text: 'bad1' } },
        { messageType: 'user', timestamp: '2026-12-31T23:30:00.000Z', payload: { text: 'bad2' } },
      ],
    })
    eq([allFailed.status, allFailed.body], [200, { saved: 0, failed: 2, total: 2 }], 'messages_scoped_batch (all-failed): all rows fail')
    eq(db.calls.filter(c => c.op.startsWith('chatSession.update')).length, 0, 'messages_scoped_batch (all-failed): zero chatSession writes')
    eq(db.sessions.get('sess_alice_1').lastMessageAt.toISOString(), T_10, 'messages_scoped_batch (all-failed): lastMessageAt untouched')
    eq(db.sessions.get('sess_alice_1').updatedAt.toISOString(), NOW_1, 'messages_scoped_batch (all-failed): updatedAt untouched')

    // Saved row with invalid timestamp only (repeat save succeeds on chatMessage.updateMany, zero valid timestamps)
    db.calls.length = 0
    clockMs = Date.parse(NOW_5)
    const invalidTsOnly = await route.post('sess_alice_1', {
      messages: [{ id: 'm_alice_base', messageType: 'user', timestamp: 'not-a-valid-date', payload: { text: 'base-v2' } }],
    })
    eq([invalidTsOnly.status, invalidTsOnly.body], [200, { saved: 1, failed: 0, total: 1 }], 'messages_scoped_batch (invalid-ts): repeat save succeeds with no valid timestamps')
    eq(db.calls.filter(c => c.op.startsWith('chatSession.update')).length, 0, 'messages_scoped_batch (invalid-ts): zero chatSession writes when no saved row has a valid timestamp')
    eq(db.sessions.get('sess_alice_1').lastMessageAt.toISOString(), T_10, 'messages_scoped_batch (invalid-ts): lastMessageAt untouched')
    eq(db.sessions.get('sess_alice_1').updatedAt.toISOString(), NOW_1, 'messages_scoped_batch (invalid-ts): updatedAt untouched')
  }

  // 7f. Owner scope (userId) enforced on BOTH conditional and fallback chatSession.updateMany
  {
    let clockMs = Date.parse(NOW_2)
    const db = makeDb()
    db.sessions.get('sess_alice_1').lastMessageAt = new Date(T_08)
    db.sessions.get('sess_alice_1').updatedAt = new Date(T_08)
    const route = loadRoute(db, { getNowMs: () => clockMs })
    route.as(ALICE.email)

    // Simulate ownership change after findUnique before chatSession.updateMany runs
    db.onNextSessionUpdateMany(() => {
      db.sessions.get('sess_alice_1').userId = BOB.id
    })
    const res = await route.post('sess_alice_1', {
      messages: [{ id: 'm_owner_race', messageType: 'user', timestamp: T_10, payload: { text: 'race' } }],
    })
    eq([res.status, res.body], [200, { saved: 1, failed: 0, total: 1 }], 'messages_scoped_batch (owner race): handler completes without crashing')
    const ownerWrites = db.calls.filter(c => c.op === 'chatSession.updateMany')
    eq(ownerWrites.length, 2, 'messages_scoped_batch (owner race): both conditional and fallback writes checked owner')
    eq(ownerWrites.map(w => w.count), [0, 0], 'messages_scoped_batch (owner race): neither write matches when userId changed')
    eq(db.sessions.get('sess_alice_1').lastMessageAt.toISOString(), T_08, 'messages_scoped_batch (owner race): lastMessageAt untouched')
    eq(db.sessions.get('sess_alice_1').updatedAt.toISOString(), T_08, 'messages_scoped_batch (owner race): updatedAt untouched')
  }
}

console.log(`messages_scoped_batch: ${checks} checks passed${MUTANT ? ` (mutant ${MUTANT})` : ''}`)
