// OWNER-ROUTER (28 Dec 2026): proof of NARRATION_EXTRA_FACTS_ENABLED and NARRATION_NOTES_ONCE_ENABLED (exact "true", default off).
//   A. Off, unset or any other value: the order to the script writer is the base commit's order byte for byte, on both model paths, whatever the slide holds.
//   B. Facts on: the writer gets them under PK's line, word for word, in their order; a slide without facts gives the base's order; the figure check counts them as source and nothing else.
//   C. Notes once on: the notes and the delivery hints stand in the order exactly once, each in its own place; notes that stand only in an older slide's content are still found; an element's own field named notes stays.
//   D. The writer's rules (system prompt), model, temperature and answer form are the base's in every case. The closing line's order never changes.
//   E. Without this change's lines each changed file is the base's file byte for byte.
//   F. Mutants: each caught.
//   node scripts/test-studio-narration-extra.mjs        Offline: every model call and every save is a fake.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import ts from 'typescript'
import { NARRATION_EXTRA_BASE_COMMIT, NARRATION_EXTRA_ENV_BLOCK, NARRATION_EXTRA_FLAGS, NARRATION_EXTRA_REWRITES, stripNarrationExtra } from './studio-narration-extra-strip.mjs'
import { stripLaterChanges } from './studio-later-changes.mjs'
import { strip020OwnerChain } from './studio-020-owner-chain-strip.mjs' // PIECE-020: peel Piece 020 narration owner hunks before historical base comparison

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), nodeRequire = createRequire(import.meta.url)
const now = rel => fs.readFileSync(path.join(root, rel), 'utf8')
const base = rel => execFileSync('git', ['show', `${NARRATION_EXTRA_BASE_COMMIT}:${rel}`], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26 })
const DRAFT = 'lib/narration/draft.ts', ROUTE = 'app/api/narration/script/route.ts', [FACTS_ON, NOTES_ON] = NARRATION_EXTRA_FLAGS
const LINE = 'More about this slide that is not shown on it, best first. Use what helps; leave the rest.'
let checks = 0
const ok = (c, m) => { checks++; assert.ok(c, m) }, eq = (a, b, m) => { checks++; assert.deepEqual(a, b, m) }

const compiled = new Map()
const compile = text => compiled.get(text) ?? compiled.set(text, ts.transpileModule(text, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText).get(text)
const PATHS = { direct: { OPENROUTER_API_KEY: 'test-key' }, 'router only': { NARRATION_ROUTER_ONLY_ENABLED: 'true' } }

/** Runs the real script route over a deck with the real writer; returns the body of every model call, the saved scripts and the route's answer. */
async function run(read, env, slides, answer = { full: 'Spoken words.', compressed: 'Words.' }) {
  const bodies = [], saved = [], cache = new Map()
  const model = body => { bodies.push(body); return { response: new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(answer) } }] }), { status: 200 }) } }
  const fakes = {
    'next/server': { NextResponse: { json: (value, init) => ({ value, status: init?.status ?? 200 }) } },
    'next-auth': { getServerSession: async () => ({ user: { email: 'a@example.invalid' } }) },
    '@/lib/auth-options': { authOptions: {} }, '@/lib/service-url': { ServiceUrlConfigError: class extends Error {} },
    '@/lib/api-hardening': { requireApprovedUser: async () => null },
    '@/lib/studio-deck-bindings': { resolveAuthoritativeSlotPresentationId: async () => 'deck-1' },
    '@/lib/prisma': { prisma: { user: { findUnique: async () => ({ id: 'user_1' }) }, publishedDeck: { update: async () => ({}), findUnique: async () => ({ userId: 'user_1', sessionId: 's', narrationBudgetMinutes: 10, qaReserveMinutes: 0, narrationClosingScript: null, session: {} }) } } },
    '@/lib/layout-service-client': { getLayoutServiceUrl: () => '', getPresentation: async () => ({ updated_at: 't', slides: structuredClone(slides) }), updateSlideNarration: async (_deck, id, fields) => { saved.push([id, fields.script]); return { success: true, updatedAt: 't' } } },
    '@/lib/narration/model-router': { narrationCallContext: () => undefined },
    './model-router': { routerSettings: () => null, ROUTER_DRAFT_TIMEOUT_MS: 1, callModel: async call => model(call.body) },
    './provider-adapter': { getNarrationProviderAdapter: () => ({ isConfigured: () => true, draftScript: async body => model(body) }) },
  }
  const load = rel => {
    if (cache.has(rel)) return cache.get(rel).exports
    const module = { exports: {} }
    cache.set(rel, module)
    const need = id => fakes[id] ?? (id.startsWith('@/') ? load(`${id.slice(2)}.ts`) : id.startsWith('.') ? load(`${path.posix.normalize(`${path.posix.dirname(rel)}/${id}`)}.ts`) : nodeRequire(id))
    vm.runInNewContext(compile(read(rel)), { module, exports: module.exports, require: need, process: { env }, console: { log() {}, info() {}, warn() {}, error() {} }, Response, AbortSignal, setTimeout, clearTimeout })
    return module.exports
  }
  const reply = await load(ROUTE).POST({ json: async () => ({ slug: 'x' }) })
  assert.equal(reply.status, 200, JSON.stringify(reply.value))
  return JSON.parse(JSON.stringify({ bodies, saved, reply: reply.value }))
}
const order = body => JSON.parse(body).messages[1].content
const baseRead = rel => base(rel)

const NOTE = 'Pause here and thank the plant team.', FACT_1 = 'Orders rose 1,240 units in May.', FACT_2 = 'Two plants were closed for a week.', HINT = 'Say the first figure slowly.'
const SLIDES = {
  plain: { slide_id: 'a', title: 'Orders', content: { slide_title: 'Orders grew', body: '<p>Growth of <b>12%</b></p>' }, narration_pacing_hints: ['Slowly'] },
  'notes in both places': { slide_id: 'b', title: 'Orders', speaker_notes: NOTE, content: { slide_title: 'Orders grew', speaker_notes: NOTE, notes: NOTE } },
  'old notes in the content': { slide_id: 'c', title: 'Orders', content: { slide_title: 'Orders grew', notes: NOTE } },
  'empty notes beside the slide': { slide_id: 'd', title: 'Orders', speaker_notes: ' ', content: { slide_title: 'Orders grew', speaker_notes: NOTE } },
  'an element with a field named notes': { slide_id: 'e', title: 'Orders', content: { slide_title: 'Orders grew', panel: { notes: 'Shown in the panel' } } },
  'facts beside the slide': { slide_id: 'f', title: 'Orders', speaker_notes: NOTE, narration_extra_facts: [FACT_1, ' ', 7, FACT_2], content: { slide_title: 'Orders grew', speaker_notes: NOTE } },
  'facts still in the content': { slide_id: 'g', title: 'Orders', content: { slide_title: 'Orders grew', narration_extra_facts: [FACT_1] } },
  'hints in both places': { slide_id: 'i', title: 'Orders', narration_pacing_hints: [HINT], content: { slide_title: 'Orders grew', narration_pacing_hints: [HINT] } },
  'old hints in the content': { slide_id: 'j', title: 'Orders', content: { slide_title: 'Orders grew', narration_pacing_hints: [HINT, 3] } },
  'no content at all': { slide_id: 'h', title: 'Orders', narration_extra_facts: 'not a list' },
}
const count = (text, part) => text.split(part).length - 1

async function behaviour(read) {
  const all = Object.values(SLIDES), names = Object.keys(SLIDES)
  for (const [way, keys] of Object.entries(PATHS)) {
    const before = await run(baseRead, keys, all)
    eq(before.bodies.length, all.length + 1, `${way}: one order per slide and the closing`)
    // A
    for (const value of [undefined, 'false', 'TRUE', '1', ' true']) {
      const env = value === undefined ? keys : { ...keys, [FACTS_ON]: value, [NOTES_ON]: value }
      eq(await run(read, env, all), before, `${way}, switches ${value}: every order, saved script and answer is the base's`)
    }
    const orders = async env => Object.fromEntries((await run(read, { ...keys, ...env }, all)).bodies.map((body, i) => [names[i] ?? 'closing', body]))
    const was = Object.fromEntries(before.bodies.map((body, i) => [names[i] ?? 'closing', body]))
    // B
    const facts = await orders({ [FACTS_ON]: 'true' })
    for (const name of ['plain', 'notes in both places', 'old notes in the content', 'empty notes beside the slide', 'an element with a field named notes', 'hints in both places', 'old hints in the content', 'no content at all', 'closing']) eq(facts[name], was[name], `${way}, facts on, ${name}: the base's order`)
    const told = order(facts['facts beside the slide'])
    ok(told.includes(`\n\nThe presenter's own notes for this slide:\n${NOTE}\n\n${LINE}\n- ${FACT_1}\n- ${FACT_2}\n\nLENGTH:`), `${way}: PK's line, then the facts in their order, after the notes`)
    eq(told.replace(`\n\n${LINE}\n- ${FACT_1}\n- ${FACT_2}`, ''), order(was['facts beside the slide']), `${way}: nothing else in the order changes`)
    ok(count(order(was['facts still in the content']), FACT_1) === 1 && count(order(facts['facts still in the content']), FACT_1) === 0, `${way}: facts left in the content are not taken for text on the slide`)
    // C
    const once = await orders({ [NOTES_ON]: 'true' })
    for (const name of ['plain', 'an element with a field named notes', 'no content at all', 'closing']) eq(once[name], was[name], `${way}, notes once, ${name}: the base's order`)
    eq(count(order(was['notes in both places']), NOTE), 2, `${way}: the premise, today the notes stand twice`)
    for (const name of ['notes in both places', 'old notes in the content', 'empty notes beside the slide', 'facts beside the slide']) {
      eq(count(order(once[name]), NOTE), 1, `${way}, notes once, ${name}: once`)
      ok(order(once[name]).includes(`The presenter's own notes for this slide:\n${NOTE}`), `${way}, notes once, ${name}: as notes`)
      ok(!order(once[name]).includes(LINE), `${way}: no facts line without its own switch`)
    }
    eq(count(order(was['hints in both places']), HINT), 2, `${way}: the premise, today the hints stand twice`)
    for (const name of ['hints in both places', 'old hints in the content']) {
      eq(count(order(once[name]), HINT), 1, `${way}, notes once, ${name}: once`)
      ok(order(once[name]).includes(`\n\nDelivery notes:\n${HINT}\n\nLENGTH:`), `${way}, notes once, ${name}: as delivery notes`)
    }
    // D
    for (const set of [facts, once, await orders({ [FACTS_ON]: 'true', [NOTES_ON]: 'true' })]) for (const [name, body] of Object.entries(set)) {
      const rest = text => { const b = JSON.parse(text); b.messages[1].content = ''; return b }
      eq(rest(body), rest(was[name]), `${way}, ${name}: rules, model, temperature and answer form are the base's`)
    }
    // B, the figure check
    const slide = [SLIDES['facts beside the slide']], says = full => ({ full, compressed: 'Words.' })
    const verdict = async (env, full) => (await run(read, { ...keys, ...env }, slide, says(full))).saved.length
    eq([await verdict({}, 'We sold 1240 more units.'), await verdict({ [FACTS_ON]: 'true' }, 'We sold 1240 more units.'), await verdict({ [FACTS_ON]: 'true' }, 'We sold 1999 more units.')], [0, 1, 0],
      `${way}: a figure from the facts passes only with the switch on, an invented one never`)
    // C, the figure check: notes once never makes it stricter than today
    const paced = hints => [{ slide_id: 'k', title: 'Orders', narration_pacing_hints: hints, content: { slide_title: 'Orders grew', narration_pacing_hints: hints } }]
    const heard = async (env, full, slides) => (await run(read, { ...keys, ...env }, slides, says(full))).saved.length, hinted = paced(['Stay on the 4,310 orders.'])
    const old = [{ ...hinted[0], narration_pacing_hints: undefined }]
    eq([await heard({}, 'That is 4310 orders.', hinted), await heard({ [NOTES_ON]: 'true' }, 'That is 4310 orders.', hinted), await heard({ [NOTES_ON]: 'true' }, 'That is 4310 orders.', old), await heard({ [NOTES_ON]: 'true' }, 'That is 9999 orders.', hinted)], [1, 1, 1, 0],
      `${way}: a figure that stands only in the delivery hints is spoken with the switch on as it is today, one that stands nowhere is refused`)
    const beside = [{ ...hinted[0], content: { slide_title: 'Orders grew' } }]
    eq([(await run(baseRead, keys, beside, says('That is 4310 orders.'))).saved.length, await heard({}, 'That is 4310 orders.', beside)], [0, 0], `${way}, switch off: the check is exactly today's`)
  }
}

await behaviour(now)
// E
for (const rel of [...Object.keys(NARRATION_EXTRA_REWRITES), '.env.example', 'package.json', 'scripts/studio-later-changes.mjs']) {
  const peeled = strip020OwnerChain(rel, now(rel))
  ok(stripNarrationExtra(rel, peeled) === base(rel) || stripNarrationExtra(rel, stripLaterChanges(rel, peeled)) === stripLaterChanges(rel, base(rel)), `${rel}: without this change's lines it is the base's file`)
}
ok(now('.env.example').includes(NARRATION_EXTRA_ENV_BLOCK) && NARRATION_EXTRA_FLAGS.every(flag => NARRATION_EXTRA_ENV_BLOCK.includes(`${flag}="false"\n`)), 'both switches are in .env.example, off')
eq(count(now(DRAFT), LINE), 1, "PK's line stands word for word, once")
// F
const MUTANTS = [
  [DRAFT, 'Use what helps; leave the rest.', 'Use all of it.', "PK's line changed"],
  [DRAFT, '...(slide.extraFacts ?? [])', '', 'the figure check forgets the facts'],
  [DRAFT, '...(slide.hintsAreSource ? slide.pacingHints ?? [] : [])', '', 'the figure check forgets the hints'],
  [DRAFT, 'slide.hintsAreSource ? slide.pacingHints ?? [] : []', 'slide.pacingHints ?? []', 'the check changes with the switch off'],
  [DRAFT, 'if (slide.extraFacts?.length) ', '', 'the line without facts'],
  [ROUTE, "NARRATION_EXTRA_FACTS_ENABLED === 'true'", 'NARRATION_EXTRA_FACTS_ENABLED', 'a loose facts switch'],
  [ROUTE, "NARRATION_NOTES_ONCE_ENABLED === 'true'", 'NARRATION_NOTES_ONCE_ENABLED', 'a loose notes switch'],
  [ROUTE, 'depth === 0 && ', '', "an element's own notes are lost"],
  [ROUTE, 'slide.content?.speaker_notes, slide.content?.notes', '', 'old notes are lost'],
  [ROUTE, "notesOnce ? ['speaker_notes', 'notes', ", "notesOnce ? ['notes', ", 'notes still twice'],
  [ROUTE, "'notes', 'narration_pacing_hints']", "'notes']", 'hints still twice'],
  [ROUTE, 'oldHints.length ? oldHints : ', '', 'old hints are lost'],
]
for (const [rel, from, to, name] of MUTANTS) {
  const text = now(rel)
  ok(text.includes(from), `mutant applies: ${name}`)
  const held = checks
  await assert.rejects(behaviour(file => (file === rel ? text.split(from).join(to) : now(file))), undefined, `mutant caught: ${name}`)
  checks = held + 1
}
console.log(`narration extra facts and notes once: ${checks} checks passed`)
