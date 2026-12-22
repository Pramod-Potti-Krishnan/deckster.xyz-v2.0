// PK-2012-P slice K2 (DECK-1, 21 Dec 2026): a follow-up to slice K (F10). PK saw "Felix PRIMARY" in Settings > Profile > Companions and "with Maya" in the new chat, for an account that never chose: the companions
// GET answers Felix both for "chose Felix" and for "chose nothing". PK's ruling: the companion is chosen only in Settings, default Maya, locked per chat. Behind PK-2012-K's switch NEXT_PUBLIC_STUDIO_CHAT_V2
// (exact "true", default off, Studio shell only): Settings' Companions section asks the same question the chat asks (GET /api/avatar/companion-choice, slice K's reader) and draws Maya as the PRIMARY card
// until the account has chosen one; "Make primary" (the existing PATCH, unchanged) makes the pressed card the primary; /studio/companions (the owner's own companions, a list) marks no primary.
//
// Run: node scripts/test-studio-chat-v2-fix-k2.mjs   (plain node: transpile + vm + react-dom/server, no network, no browser, no env)
//   STUDIO_CHAT_V2_FIX_K2_BASE=<commit> overrides the base commit the switch-off identity is checked against (default 70ec4876, the uat head this was built on: slice K merged).
//
// Proven on the REAL lib (lib/studio-companion.ts) and the REAL Settings section (components/settings/profile-companions-section.tsx), driven through a model of the server (the companions GET answers Felix for
// "chose Felix" and for "chose nothing" alike; the choice route tells them apart; the PATCH stores a choice):
//   1. the markers: every line this change adds to an existing file carries CHAT-V2-FIX-K2 (a whole token, no other slice's), the rewritten lines are listed with their old text, taking the marked lines out
//      gives the base byte for byte; the registry and package.json lines; the older strips and proofs this change teaches; the files it must not touch are the base's;
//   2. the shared reader of the choice route, the Settings rule and the wrapper: switch off, nothing is asked and the same promise comes back; on, nothing chosen is Maya, a choice is that companion, an
//      unanswered choice leaves the server's answer, a failed companions read asks nothing;
//   3. the account store (slice K's) now asks through the shared reader: the same two requests, the same results;
//   4. the Settings section, switch on: nothing chosen -> Maya PRIMARY (first card, PRIMARY badge, no "Make primary" on her; Felix, Bob and the owner's own companion have it); chosen Bob / the owner's own -> that card;
//      a real "Make primary" press on Felix sends the unchanged PATCH and Felix is PRIMARY, and after a reload (a new mount, the model server now holding Felix) he still is;
//   5. the switch off (seven off-envs): Felix PRIMARY as before, the choice route is never asked, and the rendered markup is the base's byte for byte (and the same in all seven);
//   6. /studio/companions marks no primary and is untouched; 7. mutants.
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import ts from 'typescript'
import {
  CHAT_V2_FIX_K2_FILES, CHAT_V2_FIX_K2_MARKER_RE, CHAT_V2_FIX_K2_PIN_FILES, CHAT_V2_FIX_K2_PIN_LINE_RE, CHAT_V2_FIX_K2_NEW_FILES, CHAT_V2_FIX_K2_REWRITES, CHAT_V2_FIX_K2_SCOPE_FILES, stripChatV2FixK2,
} from './studio-chat-v2-fix-k2-strip.mjs'
import { stripChatV2FixS } from './studio-chat-v2-fix-s-strip.mjs' // CHAT-V2-FIX-S (PK-2012-P slice S): slice S's lines come out of the files this proof reads (its registry and package.json lines, its thread lines, its lines in the older proofs it teaches)
import { CHAT_V2_FIX_K_MARKER_RE, stripChatV2FixK } from './studio-chat-v2-fix-k-strip.mjs'
import { CHAT_V2_MARKER_RE, stripChatV2 } from './studio-chat-v2-strip.mjs'
import { CHAT_V2_MID_A_MARKER_RE } from './studio-chat-v2-mid-a-strip.mjs'
import { CHAT_V2_MID_B_MARKER_RE } from './studio-chat-v2-mid-b-strip.mjs'
import { CHAT_V2_MID_C_MARKER_RE, stripChatV2MidC } from './studio-chat-v2-mid-c-strip.mjs'
import { CHAT_V2_MID_D_MARKER_RE } from './studio-chat-v2-mid-d-strip.mjs'
import { LATER_CHANGE_FILES, LATER_STRIPS } from './studio-later-changes.mjs'
import { Root, toElements } from './studio-chat-harness/mini-react.mjs'
import { stripChatV2FixW } from './studio-chat-v2-fix-w-strip.mjs' // CHAT-V2-FIX-W (PK-2012-P slice W): slice W's lines (registry, package.json, the message box) come out of every file this proof reads
import { stripChatV2FixF } from './studio-chat-v2-fix-f-strip.mjs' // CHAT-V2-FIX-F (PK-2012-P slice F): slice F's lines come out of every file this proof reads

const repoRoot = path.resolve(new URL('..', import.meta.url).pathname)
const nodeRequire = createRequire(path.join(repoRoot, 'package.json'))
const React = nodeRequire('react')
const { renderToStaticMarkup } = nodeRequire('react-dom/server')
const BASE_COMMIT = process.env.STUDIO_CHAT_V2_FIX_K2_BASE || '70ec4876'
const read = rel => stripChatV2FixS(rel, stripChatV2FixW(rel, stripChatV2FixF(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8')))) // CHAT-V2-FIX-W (PK-2012-P slice W): files are read without slice W's lines // CHAT-V2-FIX-S (PK-2012-P slice S): and without slice S's lines (registry, package.json, thread, and its lines in the older proofs it teaches) // CHAT-V2-FIX-F (PK-2012-P slice F): and slice F's before those
const git = args => execFileSync('git', args, { cwd: repoRoot, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] })
function baseSource(rel) {
  try { git(['cat-file', '-e', `${BASE_COMMIT}^{commit}`]); return git(['show', `${BASE_COMMIT}:${rel}`]) } catch { return null }
}
const haveBase = baseSource('lib/studio-companion.ts') !== null

let checks = 0, counting = true
const count = fn => (...args) => { if (counting) checks++; return fn(...args) }
const eq = count(assert.equal), ok = count(assert.ok), match = count(assert.match), nomatch = count(assert.doesNotMatch), deepEq = count(assert.deepStrictEqual)
const plain = value => JSON.parse(JSON.stringify(value))
const macro = () => new Promise(resolve => setImmediate(resolve))

const LIB = 'lib/studio-companion.ts', SECTION = 'components/settings/profile-companions-section.tsx', PROFILE_LIB = 'lib/studio-profile-companions.ts'
const KSTRIP = 'scripts/studio-chat-v2-strip.mjs', CSTRIP = 'scripts/studio-chat-v2-mid-c-strip.mjs'
const REGISTRY = 'scripts/studio-later-changes.mjs', PACKAGE = 'package.json'
const MYPAGE = 'components/studio-avatar-spawn/my-companions-page.tsx', MYLIB = 'lib/studio-my-companions.ts'
const UNTOUCHED = ['lib/studio-profile-companions.ts', MYLIB, MYPAGE, 'lib/avatar-primary-companion.ts', 'hooks/use-studio-companion.ts', 'hooks/use-deckster-websocket-v2.ts', 'app/api/avatar/companions/route.ts',
  'app/api/avatar/companion-choice/route.ts', 'app/(app)/settings/profile/page.tsx', 'components/settings/studio-p2-profile-page.tsx', 'app/(app)/studio/companions/page.tsx', 'app/builder/page.tsx',
  'components/builder/chat-v2/studio-chat-v2-header.tsx', 'lib/studio-chat-v2-fix-v.ts', 'lib/server/avatar-pack-access.ts']

const SHELL = { NEXT_PUBLIC_STUDIO_V4_SHELL: 'true' }
const FLAG = { NEXT_PUBLIC_STUDIO_PROFILE_COMPANIONS_ENABLED: 'true' }
const ON = { ...FLAG, ...SHELL, NEXT_PUBLIC_STUDIO_CHAT_V2: 'true' }
const OFF_ENVS = [FLAG, { ...FLAG, ...SHELL }, { ...FLAG, ...SHELL, NEXT_PUBLIC_STUDIO_CHAT_V2: 'false' }, { ...FLAG, ...SHELL, NEXT_PUBLIC_STUDIO_CHAT_V2: 'TRUE' }, { ...FLAG, ...SHELL, NEXT_PUBLIC_STUDIO_CHAT_V2: '1' },
  { ...FLAG, NEXT_PUBLIC_STUDIO_CHAT_V2: 'true' }, { ...FLAG, NEXT_PUBLIC_STUDIO_V4_SHELL: 'True', NEXT_PUBLIC_STUDIO_CHAT_V2: 'true' }]
const OWNED = 'u-abcdefghijklmnopqrstuvwxyz'
const OWNED_NAME = 'PK'
const CHOICE = '/api/avatar/companion-choice', COMPANIONS = '/api/avatar/companions'

// ---------------------------------------------------------------- loaders
const compile = (source, fileName) => ts.transpileModule(source, { fileName, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText
/** The lib in a bare vm context (it is import-free): `extra` becomes part of its global (a `fetch`, say); without one it has no fetch at all. */
function loadLib(env, o = {}, extra = {}) {
  const module = { exports: {} }
  vm.runInNewContext(compile(LIB in o ? o[LIB] : read(LIB), LIB), { module, exports: module.exports, process: { env: { ...env } }, ...extra }, { filename: LIB })
  return module.exports
}
const LUCIDE = new Proxy({}, { get: (_, name) => (typeof name === 'string' && name !== '__esModule' ? props => React.createElement('svg', { 'data-icon': name, ...props }) : undefined) })
/** The section (and the libs it imports) in the DOM-free React host the Profile companions proof uses. `texts` replaces files by path. */
function makeHost({ env = {}, texts = {} } = {}) {
  const cache = new Map()
  const resolve = (from, spec) => {
    const base = spec.startsWith('@/') ? path.join(repoRoot, spec.slice(2)) : path.resolve(path.dirname(from), spec)
    for (const candidate of [base, `${base}.ts`, `${base}.tsx`]) if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate
    throw new Error(`cannot resolve ${spec} from ${path.relative(repoRoot, from)}`)
  }
  const load = abs => {
    if (cache.has(abs)) return cache.get(abs).exports
    const module = { exports: {} }
    cache.set(abs, module)
    const rel = path.relative(repoRoot, abs)
    const text = rel in texts ? texts[rel] : fs.readFileSync(abs, 'utf8')
    const req = spec => {
      if (spec === 'lucide-react') return LUCIDE
      if (spec === '@/hooks/use-auth') return { useAuth: () => ({ user: { id: 'owner-1' }, isLoading: false, isAuthenticated: true }) }
      if (spec.endsWith('.css')) return {}
      if (spec.startsWith('@/') || spec.startsWith('.')) return load(resolve(abs, spec))
      return nodeRequire(spec)
    }
    new Function('module', 'exports', 'require', 'process', compile(text, rel))(module, module.exports, req, { env })
    return module.exports
  }
  return { load: rel => load(path.join(repoRoot, rel)) }
}
function findHost(tree, pred, out = []) {
  if (!tree) return out
  if (tree.t === 'host') { if (pred(tree)) out.push(tree); for (const child of tree.children ?? []) findHost(child, pred, out) } else if (tree.t === 'comp') findHost(tree.child, pred, out)
  return out
}

// ---------------------------------------------------------------- a model of the server: the companions GET answers Felix for "chose Felix" and for "chose nothing" (its fallback); the choice route
// tells them apart; the PATCH stores the choice. `choice` / `companions` can be set to misbehave.
function makeServer({ chosen = null, owned = [{ id: OWNED, displayName: OWNED_NAME }], companionsStatus = 200 } = {}) {
  const server = { chosen, owned, companionsStatus, choiceMode: 'normal', calls: [] }
  server.fetch = async (url, init) => {
    const method = init?.method || 'GET'
    server.calls.push(`${method} ${url}`)
    if (method === 'PATCH') {
      const body = JSON.parse(init.body)
      server.patched = body
      server.chosen = body.primary_companion_id
      return { ok: true, status: 200, json: async () => ({ primary_companion_id: server.chosen }) }
    }
    if (url === CHOICE) {
      if (server.choiceMode === 'throw') throw new Error('offline')
      if (server.choiceMode === '404') return { ok: false, status: 404, json: async () => ({ error: 'Not found' }) }
      if (server.choiceMode === '500') return { ok: false, status: 500, json: async () => ({ error: 'oops' }) }
      if (server.choiceMode === 'junk') return { ok: true, status: 200, json: async () => ({ chosen: 'yes', primary_companion_id: 'felix' }) }
      return { ok: true, status: 200, json: async () => ({ chosen: server.chosen !== null, primary_companion_id: server.chosen }) }
    }
    if (url === COMPANIONS) {
      if (server.companionsStatus !== 200) return { ok: false, status: server.companionsStatus, json: async () => ({ error: 'no' }) }
      return { ok: true, status: 200, json: async () => ({ companions: server.owned.map(c => ({ ...c, packBaseUrl: `/api/avatar/pack/${c.id}` })), primary_companion_id: server.chosen ?? 'felix' }) }
    }
    throw new Error(`unexpected request ${method} ${url}`)
  }
  return server
}

/** Mounts the REAL section against a model server and lets its requests settle. */
async function mount({ env = ON, server = makeServer(), texts = {} } = {}) {
  const mod = makeHost({ env, texts }).load(SECTION)
  const node = new Root()
  node.setElement(React.createElement(mod.ProfileCompanionsSection, { fetchImpl: server.fetch }))
  node.flush()
  const settle = async () => { for (let i = 0; i < 12; i++) { await macro(); node.flush() } }
  await settle()
  const cards = () => findHost(node.tree, n => n.type === 'article' && n.props['data-companion-card']).map(n => n.props['data-companion-card'])
  const primary = () => findHost(node.tree, n => n.type === 'article' && n.props['data-companion-primary'] === 'true').map(n => n.props['data-companion-card'])
  const badges = () => findHost(node.tree, n => n.props['data-companion-primary-badge'] === 'true').length
  const makeButtons = () => findHost(node.tree, n => n.type === 'button' && n.props['data-companion-make-primary']).map(n => n.props['data-companion-make-primary'])
  const press = async id => { findHost(node.tree, n => n.type === 'button' && n.props['data-companion-make-primary'] === id)[0].props.onClick(); node.flush(); await settle() }
  const html = () => renderToStaticMarkup(toElements(node.tree))
  return { node, server, cards, primary, badges, makeButtons, press, html }
}

// ================================================================ 1. the markers
const dyn = async source => import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`) // the older strips are import-free: a changed text is run as it is
async function markerSuite(o = {}) {
  const text = rel => (rel in o ? o[rel] : read(rel))
  const kl = KSTRIP in o ? await dyn(o[KSTRIP]) : { stripChatV2 }, mc = CSTRIP in o ? await dyn(o[CSTRIP]) : { stripChatV2MidC }
  nomatch('// CHAT-V2-FIX-K2X', CHAT_V2_FIX_K2_MARKER_RE, 'the marker is a whole token'); nomatch('// CHAT-V2-FIX-K', CHAT_V2_FIX_K2_MARKER_RE, "slice K's marker is not this one"); nomatch('// CHAT-V2-FIX-M', CHAT_V2_FIX_K2_MARKER_RE, "another slice's marker is not this one")
  match('x // CHAT-V2-FIX-K2: y', CHAT_V2_FIX_K2_MARKER_RE); nomatch('x // CHAT-V2-FIX-K2: y', CHAT_V2_FIX_K_MARKER_RE, "slice K's matcher does not take this change's lines")
  for (const other of [CHAT_V2_MARKER_RE, CHAT_V2_MID_A_MARKER_RE, CHAT_V2_MID_B_MARKER_RE, CHAT_V2_MID_C_MARKER_RE, CHAT_V2_MID_D_MARKER_RE]) nomatch('// CHAT-V2-FIX-K2', other, "no older slice's matcher takes this change's lines")
  deepEq(CHAT_V2_FIX_K2_FILES, [LIB, SECTION], 'two existing app files with marked lines')
  deepEq(CHAT_V2_FIX_K2_PIN_FILES.slice(0, 2), [KSTRIP, CSTRIP], "two older strips widened by marked lines (slice K's and slice C's)")
  eq(CHAT_V2_FIX_K2_PIN_FILES.length, 9, "... and seven older proofs taught (each reads its files through this strip: one import, one rewritten line; slice R's has a second)")
  for (const rel of CHAT_V2_FIX_K2_PIN_FILES.slice(2)) match(rel, /^scripts\/test-studio-chat-v2(?:-mid-[bcd]|-fix-[mvkr])\.mjs$/, `${rel} is one of the L- and P-slice proofs`)
  deepEq(Object.keys(CHAT_V2_FIX_K2_REWRITES).sort(), [LIB, SECTION, ...CHAT_V2_FIX_K2_PIN_FILES.slice(2)].sort(), 'rewritten lines: the app files and the taught proofs')
  for (const rel of [...CHAT_V2_FIX_K2_FILES, ...CHAT_V2_FIX_K2_PIN_FILES, REGISTRY, PACKAGE]) {
    const now = text(rel), base = baseSource(rel)
    for (const [has, was] of CHAT_V2_FIX_K2_REWRITES[rel] || []) {
      ok(now.includes(has), `${rel}: the rewritten line is there`); match(has, CHAT_V2_FIX_K2_MARKER_RE, `${rel}: and marked`); nomatch(was, CHAT_V2_FIX_K2_PIN_FILES.includes(rel) ? CHAT_V2_FIX_K2_PIN_LINE_RE : CHAT_V2_FIX_K2_MARKER_RE, `${rel}: its old text is unmarked`)
    }
    if (base === null) { console.log(`(base ${BASE_COMMIT} not in this clone: identity of ${rel} not checked)`); continue }
    nomatch(base, CHAT_V2_FIX_K2_PIN_FILES.includes(rel) ? CHAT_V2_FIX_K2_PIN_LINE_RE : CHAT_V2_FIX_K2_MARKER_RE, `the base ${rel} has no CHAT-V2-FIX-K2 marker${CHAT_V2_FIX_K2_PIN_FILES.includes(rel) ? ' comment' : ''}`)
    eq(stripChatV2FixK2(rel, now), base, `switch off: ${rel} is the base byte for byte once this change's lines come out`)
    eq(stripChatV2FixK2(rel, stripChatV2FixK2(rel, now)), base, `${rel}: the strip is idempotent`)
    let unwrapped = now
    for (const [has, was] of CHAT_V2_FIX_K2_REWRITES[rel] || []) unwrapped = unwrapped.replace(has, () => was)
    const baseLines = base.split('\n'), nowLines = unwrapped.split('\n')
    let at = 0
    const added = []
    for (const line of nowLines) { if (at < baseLines.length && line === baseLines[at]) at++; else added.push(line) }
    eq(at, baseLines.length, `${rel}: every base line is kept, in order`)
    ok(now !== base, `${rel} is changed`)
    for (const line of added) {
      ok(CHAT_V2_FIX_K2_MARKER_RE.test(line) || /LATER-CHANGE: DECK-1, PK-2012-P slice K2\b|"test:studio-chat-v2-fix-k2": "node scripts\/test-studio-chat-v2-fix-k2\.mjs",/.test(line), `${rel}: an added line is marked: ${line.slice(0, 90)}`)
      for (const other of [CHAT_V2_MID_A_MARKER_RE, CHAT_V2_MID_B_MARKER_RE, CHAT_V2_MID_C_MARKER_RE, CHAT_V2_MID_D_MARKER_RE, CHAT_V2_MARKER_RE]) nomatch(line, other, `${rel}: an added line is not another slice's`)
    }
  }
  for (const rel of CHAT_V2_FIX_K2_NEW_FILES) { ok(fs.existsSync(path.join(repoRoot, rel)), `${rel} exists`); if (haveBase) eq(baseSource(rel), null, `${rel} is new`) }
  for (const rel of [...CHAT_V2_FIX_K2_FILES, ...CHAT_V2_FIX_K2_PIN_FILES, ...CHAT_V2_FIX_K2_NEW_FILES, REGISTRY, PACKAGE]) { ok(CHAT_V2_FIX_K2_SCOPE_FILES.has(rel), `scope: ${rel}`); ok(LATER_CHANGE_FILES.has(rel), `registered scope: ${rel}`) }
  if (haveBase) for (const rel of UNTOUCHED) eq(text(rel), baseSource(rel), `${rel} is not touched`)
  // the registry and the package script
  const registry = text(REGISTRY)
  eq((registry.match(/^ {2}\.\.\.\(await import\('\.\/studio-chat-v2-fix-k2-strip\.mjs'\)\)\.CHAT_V2_FIX_K2_SCOPE_FILES, \/\/ LATER-CHANGE: DECK-1, PK-2012-P slice K2 [^\n]*\(NEXT_PUBLIC_STUDIO_CHAT_V2\)$/gm) || []).length, 1, 'registered: the scope')
  eq((registry.match(/^ {2}\(await import\('\.\/studio-chat-v2-fix-k2-strip\.mjs'\)\)\.stripChatV2FixK2, \/\/ LATER-CHANGE: DECK-1, PK-2012-P slice K2 [^\n]*\(NEXT_PUBLIC_STUDIO_CHAT_V2\)$/gm) || []).length, 1, 'registered: the strip')
  eq((text(PACKAGE).match(/^ {4}"test:studio-chat-v2-fix-k2": "node scripts\/test-studio-chat-v2-fix-k2\.mjs",$/gm) || []).length, 1, 'the package script')
  eq(JSON.parse(text(PACKAGE)).scripts['test:studio-chat-v2-fix-k2'], 'node scripts/test-studio-chat-v2-fix-k2.mjs', 'package.json runs this test')
  ok(LATER_STRIPS.some(fn => fn?.name === 'stripChatV2FixK2'), 'the strip is in the registry list')
  // the older strips take this change's registry and package.json lines out, and only those; this change's strip takes only its own
  const noK2 = stripChatV2FixK2(REGISTRY, registry)
  eq(kl.stripChatV2(REGISTRY, registry), kl.stripChatV2(REGISTRY, noK2), "slice K's (PK-2012-K) strip takes this change's registry lines out")
  eq(mc.stripChatV2MidC(REGISTRY, registry), mc.stripChatV2MidC(REGISTRY, noK2), "slice C's strip takes this change's registry lines out")
  eq(mc.stripChatV2MidC(PACKAGE, text(PACKAGE)), mc.stripChatV2MidC(PACKAGE, stripChatV2FixK2(PACKAGE, text(PACKAGE))), "slice C's strip takes this change's package.json line out")
  ok(!/fix-k2-strip/.test(kl.stripChatV2(REGISTRY, registry)) && !/fix-k2-strip/.test(mc.stripChatV2MidC(REGISTRY, registry)), 'nothing of this change is left in the registry once either has run')
  ok(!/fix-k2/.test(mc.stripChatV2MidC(PACKAGE, text(PACKAGE))), '... nor in package.json (slice C\'s strip)')
  ok(/fix-k-strip/.test(noK2) && /fix-m-strip/.test(noK2) && /fix-v-strip/.test(noK2) && /fix-r-strip/.test(noK2), "this change's strip leaves every other slice's registry lines")
  ok(/fix-k2-strip/.test(stripChatV2FixK(REGISTRY, registry)), "slice K's own strip (PK-2012-P slice K) does not take this change's lines")
  eq(stripChatV2FixK2('lib/other.ts', 'x // CHAT-V2-FIX-K2'), 'x // CHAT-V2-FIX-K2', 'another file is left alone'); eq(stripChatV2FixK2(LIB, null), null, 'a missing text is returned as it is')
  // the new files' own rules
  const lib = text(LIB)
  nomatch(lib, /^import /m, 'the lib is still import-free (the socket hook imports it; the proofs run it in a bare context)')
  nomatch(lib, /console\./, 'nothing logs')
  match(lib, /^export async function fetchCompanionChoice\(/m, 'the shared reader is exported'); match(lib, /^export function withCompanionChoice</m, '... and the wrapper')
  eq((lib.match(/COMPANION_CHOICE_ROUTE/g) || []).length, 2, 'the choice route is named in ONE asking place (its definition and the shared reader: the store no longer has its own request)')
  const section = text(SECTION)
  eq(section.split('\n').filter(line => CHAT_V2_FIX_K2_MARKER_RE.test(line)).length, 2, 'the section: two marked lines (the import and the wrapped read)')
  ok(section.includes('void withCompanionChoice(fetchProfileCompanions(fetchImpl), fetchImpl).then((result) => {'), 'the section wraps the SAME read (fetchProfileCompanions, unchanged)')
  nomatch(section, /companion-choice|COMPANION_CHOICE_ROUTE|fetch\(/, 'the section asks nothing itself (the shared reader does)')
}

// ================================================================ 2. the reader, the rule, the wrapper
const json = (status, body) => ({ status, json: async () => body })
async function readerSuite(o = {}) {
  for (const env of [ON, ...OFF_ENVS]) {
    // the reader asks with the page's own request (GET, same origin, no store) and reads strictly, whatever the switch: it is only called when on
    const lib = loadLib(env, o)
    const calls = []
    const ask = async (res, mode = 'value') => {
      const f = async (url, init) => { calls.push([url, plain(init)]); if (mode === 'throw') throw new Error('x'); return res }
      return plain(await lib.fetchCompanionChoice(f))
    }
    deepEq(await ask(json(404, null)), { answered: true, id: null }, '404: an answer, nothing chosen')
    deepEq(await ask(json(200, { chosen: false, primary_companion_id: null })), { answered: true, id: null }, 'chosen false: nothing chosen')
    deepEq(await ask(json(200, { chosen: true, primary_companion_id: 'bob' })), { answered: true, id: 'bob' }, 'chosen true, Bob: Bob')
    deepEq(await ask(json(200, { chosen: true, primary_companion_id: OWNED })), { answered: true, id: OWNED }, "chosen true, the owner's own: that one")
    deepEq(await ask(json(200, { chosen: true, primary_companion_id: 'someone-else' })), { answered: true, id: null }, 'chosen true with an id nobody has: nothing')
    deepEq(await ask(json(200, { chosen: 'yes', primary_companion_id: 'felix' })), { answered: true, id: null }, 'chosen is exactly true or it is nothing')
    deepEq(await ask(json(500, { chosen: true, primary_companion_id: 'felix' })), { answered: false, id: null }, '500: not an answer')
    deepEq(await ask(json(200, 'junk')), { answered: false, id: null }, 'a body that is not an object: not an answer')
    deepEq(await ask(null, 'throw'), { answered: false, id: null }, 'a request that throws: not an answer, and nothing thrown')
    deepEq(await ask(undefined), { answered: false, id: null }, 'a missing response: not an answer')
    deepEq(await ask({ status: 200, json: async () => { throw new Error('bad json') } }), { answered: false, id: null }, 'a body that cannot be read: not an answer')
    ok(calls.length > 0 && calls.every(([url, init]) => url === CHOICE && init.method === 'GET' && init.credentials === 'same-origin' && init.cache === 'no-store'), 'every request: GET /api/avatar/companion-choice, same origin, no store')
    deepEq(plain(await lib.fetchCompanionChoice(null)), { answered: false, id: null }, 'no fetch at all (and none in the global): not an answer')
    const seen = []
    deepEq(plain(await loadLib(env, o, { fetch: async url => { seen.push(url); return json(200, { chosen: true, primary_companion_id: 'felix' }) } }).fetchCompanionChoice()), { answered: true, id: 'felix' }, "no fetch handed in: the page's own (global) fetch")
    deepEq(seen, [CHOICE], '... asked once')
  }
  // the rule
  for (const [env, on] of [[ON, true], ...OFF_ENVS.map(env => [env, false])]) {
    const rule = loadLib(env, o).settingsPrimaryCompanionId
    const want = (server, choice, whenOn) => (on ? whenOn : server)
    eq(rule('felix', { answered: true, id: null }), want('felix', null, 'maya'), `${JSON.stringify(env)}: nothing chosen, the server said Felix -> ${on ? 'Maya' : 'Felix (as before)'}`)
    eq(rule('felix', { answered: true, id: 'felix' }), 'felix', `${JSON.stringify(env)}: Felix chosen -> Felix`)
    eq(rule('felix', { answered: true, id: 'bob' }), want('felix', 'bob', 'bob'), `${JSON.stringify(env)}: Bob chosen`)
    eq(rule('bob', { answered: true, id: OWNED }), want('bob', OWNED, OWNED), `${JSON.stringify(env)}: the owner's own chosen`)
    eq(rule('felix', { answered: false, id: null }), 'felix', `${JSON.stringify(env)}: no answer -> the server's own`)
    eq(rule('felix', null), 'felix', `${JSON.stringify(env)}: no read -> the server's own`); eq(rule('felix', undefined), 'felix', `${JSON.stringify(env)}: no read (undefined)`)
  }
  // the wrapper
  for (const env of OFF_ENVS) {
    const lib = loadLib(env, o), pending = Promise.resolve({ ok: true, primaryCompanionId: 'felix' }), asked = []
    ok(lib.withCompanionChoice(pending, async url => { asked.push(url); return json(200, { chosen: false }) }) === pending, `${JSON.stringify(env)}: switch off: the very same promise back`)
    await macro(); deepEq(asked, [], '... and nothing asked')
  }
  const lib = loadLib(ON, o)
  const run = async (result, res, mode) => { const asked = []; const out = plain(await lib.withCompanionChoice(Promise.resolve(result), async url => { asked.push(url); if (mode === 'throw') throw new Error('x'); return res })); return [out, asked] }
  deepEq(await run({ ok: true, primaryCompanionId: 'felix', ownedCompanions: [] }, json(200, { chosen: false, primary_companion_id: null })), [{ ok: true, primaryCompanionId: 'maya', ownedCompanions: [] }, [CHOICE]], 'nothing chosen: Maya, everything else of the read kept, one request')
  deepEq(await run({ ok: true, primaryCompanionId: 'felix' }, json(404, null)), [{ ok: true, primaryCompanionId: 'maya' }, [CHOICE]], 'the choice route 404 (flags off for it): nothing chosen: Maya')
  deepEq(await run({ ok: true, primaryCompanionId: 'felix' }, json(200, { chosen: true, primary_companion_id: 'felix' })), [{ ok: true, primaryCompanionId: 'felix' }, [CHOICE]], 'Felix chosen: Felix')
  deepEq(await run({ ok: true, primaryCompanionId: 'bob' }, json(200, { chosen: true, primary_companion_id: 'bob' })), [{ ok: true, primaryCompanionId: 'bob' }, [CHOICE]], 'Bob chosen: Bob')
  deepEq(await run({ ok: true, primaryCompanionId: 'felix' }, json(500, null)), [{ ok: true, primaryCompanionId: 'felix' }, [CHOICE]], "a failed choice read: the server's own answer stays")
  deepEq(await run({ ok: true, primaryCompanionId: 'felix' }, null, 'throw'), [{ ok: true, primaryCompanionId: 'felix' }, [CHOICE]], "a choice read that throws: the server's own answer stays, nothing thrown")
  deepEq(await run({ ok: false, primaryCompanionId: 'maya' }, json(200, { chosen: true, primary_companion_id: 'felix' })), [{ ok: false, primaryCompanionId: 'maya' }, []], 'a failed companions read: kept as it is, the choice route is not asked')
  let rejected = null; try { await lib.withCompanionChoice(Promise.reject(new Error('boom')), async () => json(200, {})) } catch (error) { rejected = error }
  eq(rejected?.message, 'boom', 'a rejection of the read passes through (the section never sees one: fetchProfileCompanions does not reject)')
}

// ================================================================ 3. slice K's account store asks through the same reader
async function storeSuite(o = {}) {
  const lib = loadLib(ON, o), S = lib.studioCompanionStore
  const mem = new Map(); const storage = { getItem: key => (mem.has(key) ? mem.get(key) : null), setItem: (key, value) => { mem.set(key, value) } }
  const read = async (companionsBody, choice) => {
    S.reset(); mem.clear(); S.useStorage(() => storage)
    const calls = []
    await S.readAccount(async url => { calls.push(url); if (url === CHOICE) { if (choice === 'throw') throw new Error('x'); return choice } return json(200, companionsBody) }, true)
    S.setSession('s-k2')
    return [S.get().id, calls]
  }
  deepEq(await read({ companions: [], primary_companion_id: 'felix' }, json(200, { chosen: false, primary_companion_id: null })), ['maya', [COMPANIONS, CHOICE]], 'nothing chosen (the companions GET says Felix): Maya, two requests')
  deepEq(await read({ companions: [], primary_companion_id: 'felix' }, json(200, { chosen: true, primary_companion_id: 'felix' })), ['felix', [COMPANIONS, CHOICE]], 'Felix chosen: Felix')
  deepEq(await read({ companions: [], primary_companion_id: 'bob' }, json(404, null)), ['maya', [COMPANIONS, CHOICE]], 'the choice route 404: nothing chosen: Maya')
  deepEq(await read({ companions: [], primary_companion_id: 'bob' }, json(500, null)), ['maya', [COMPANIONS, CHOICE]], 'a failed choice read: not an answer, nothing locked (Maya is only what is drawn)')
  eq(mem.size, 0, '... and nothing is locked from it')
  deepEq(await read({ companions: [], primary_companion_id: 'bob' }, 'throw'), ['maya', [COMPANIONS, CHOICE]], 'a choice read that throws: not an answer, nothing thrown'); eq(mem.size, 0, '... and nothing is locked')
  deepEq(await read({ companions: [] }, json(200, { chosen: true, primary_companion_id: 'bob' })), ['maya', [COMPANIONS]], 'the companions answer names no primary: the choice route is not asked')
  S.reset()
}

// ================================================================ 4. the Settings section, switch on
async function settingsSuite(o = {}) {
  const texts = { ...(SECTION in o ? { [SECTION]: o[SECTION] } : {}), ...(LIB in o ? { [LIB]: o[LIB] } : {}) }
  // nothing chosen: the server says Felix, the choice route says nothing was chosen
  let m = await mount({ texts })
  deepEq(m.server.calls, [`GET ${COMPANIONS}`, `GET ${CHOICE}`], 'nothing chosen: the companions read, then the choice read, nothing else')
  deepEq(m.primary(), ['maya'], 'nothing chosen: Maya is the one PRIMARY card'); eq(m.badges(), 1, '... one PRIMARY badge')
  eq(m.cards()[0], 'maya', '... first in the grid'); deepEq([...m.cards()].sort(), ['bob', 'felix', 'maya', OWNED].sort(), "... Felix, Bob, Maya and the owner's own companion are all listed")
  deepEq([...m.makeButtons()].sort(), ['bob', 'felix', OWNED].sort(), '... "Make primary" on Felix, Bob and the own companion, not on Maya')
  ok(m.html().includes('PRIMARY') && m.html().includes('data-companion-primary-badge'), '... the badge says PRIMARY')
  // a real press on Felix: the unchanged PATCH, Felix PRIMARY, then a reload (a new mount of the same account) keeps it
  await m.press('felix')
  deepEq(m.server.patched, { primary_companion_id: 'felix' }, '"Make primary" on Felix: the PATCH is { primary_companion_id: "felix" } (unchanged)')
  deepEq(m.primary(), ['felix'], '... Felix is PRIMARY now'); eq(m.cards()[0], 'felix', '... first'); deepEq([...m.makeButtons()].sort(), ['bob', 'maya', OWNED].sort(), '... Maya has "Make primary" now')
  ok(m.html().includes('Felix is now your primary companion.'), '... and the section says so')
  const afterPress = m.server.calls.filter(call => call.startsWith('PATCH')).length
  eq(afterPress, 1, '... one PATCH')
  const reload = await mount({ server: m.server, texts })
  deepEq(reload.primary(), ['felix'], 'after a reload (the account now holds Felix): still Felix, chosen, not the fallback')
  // chosen Bob; chosen the owner's own; a press on Maya when Felix is the choice
  m = await mount({ server: makeServer({ chosen: 'bob' }), texts }); deepEq(m.primary(), ['bob'], 'Bob chosen: Bob PRIMARY'); eq(m.cards()[0], 'bob', '... first')
  m = await mount({ server: makeServer({ chosen: OWNED }), texts }); deepEq(m.primary(), [OWNED], "the owner's own chosen: it is PRIMARY"); ok(m.html().includes(`>${OWNED_NAME}<`), '... named PK')
  m = await mount({ server: makeServer({ chosen: 'felix' }), texts }); deepEq(m.primary(), ['felix'], 'Felix chosen: Felix PRIMARY (a chosen Felix is still Felix)')
  await m.press('maya'); deepEq(m.server.patched, { primary_companion_id: 'maya' }, 'Maya pressed: PATCH maya'); deepEq(m.primary(), ['maya'], '... Maya PRIMARY')
  // an own companion listed, nothing chosen: Maya; chosen own but gone from the list: Maya
  m = await mount({ server: makeServer({ owned: [] }), texts }); deepEq(m.primary(), ['maya'], 'no own companion, nothing chosen: Maya'); deepEq([...m.cards()].sort(), ['bob', 'felix', 'maya'], '... the three of the cast')
  m = await mount({ server: makeServer({ chosen: OWNED, owned: [] }), texts }); deepEq(m.primary(), ['maya'], 'a chosen own companion the account no longer has: Maya (as the chat draws it)')
  // the choice route misbehaving
  for (const [mode, want, why] of [['404', ['maya'], 'the choice route 404 (its flags off): nothing chosen, Maya'], ['500', ['felix'], "a failed choice read: the server's own answer stays (not a guess)"], ['throw', ['felix'], "a choice read that throws: the server's own answer stays"], ['junk', ['maya'], 'a choice answer that is not "chosen: true": nothing chosen, Maya']]) {
    const server = makeServer(); server.choiceMode = mode
    m = await mount({ server, texts }); deepEq(m.primary(), want, why); eq(m.badges(), 1, '... exactly one PRIMARY')
  }
  // the companions read failing: its own default (Maya with the switch on), the choice route is not asked
  const dead = makeServer({ companionsStatus: 500 })
  m = await mount({ server: dead, texts }); deepEq(m.primary(), ['maya'], 'the companions read failed: the default, Maya'); deepEq(dead.calls, [`GET ${COMPANIONS}`], '... and the choice route is not asked')
  // the chat's answer and Settings' answer are one: the store reads the same server and lands on the same companion
  const lib = loadLib(ON, o), S = lib.studioCompanionStore
  for (const chosen of [null, 'felix', 'bob', OWNED]) {
    const server = makeServer({ chosen }); S.reset(); const mem = new Map(); S.useStorage(() => ({ getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => { mem.set(k, v) } }))
    await S.readAccount(server.fetch, true); S.setSession('s-same')
    const section = await mount({ server: makeServer({ chosen }), texts })
    deepEq([section.primary()[0]], [S.get().id], `the chat and Settings agree (${chosen === null ? 'nothing chosen' : chosen}): ${S.get().id}`)
  }
  S.reset()
}

// ================================================================ 5. switch off: as before, byte for byte
async function offSuite(o = {}) {
  const texts = { ...(SECTION in o ? { [SECTION]: o[SECTION] } : {}), ...(LIB in o ? { [LIB]: o[LIB] } : {}) }
  const baseTexts = haveBase ? { [SECTION]: baseSource(SECTION), [LIB]: baseSource(LIB) } : null
  const htmls = new Map()
  for (const env of OFF_ENVS) {
    for (const chosen of [null, 'bob']) {
      const m = await mount({ env, server: makeServer({ chosen }), texts })
      deepEq(m.server.calls, [`GET ${COMPANIONS}`], `${JSON.stringify(env)}: only the companions read is made, the choice route is never asked`)
      deepEq(m.primary(), [chosen ?? 'felix'], `${JSON.stringify(env)}: as before: ${chosen ?? 'Felix (the server\'s fallback)'} is PRIMARY`)
      const html = m.html(); htmls.set(`${chosen}`, [...(htmls.get(`${chosen}`) || []), html])
      if (baseTexts) { const b = await mount({ env, server: makeServer({ chosen }), texts: baseTexts }); eq(html, b.html(), `${JSON.stringify(env)} / ${chosen}: the markup is the base's byte for byte`); deepEq(b.server.calls, m.server.calls, '... and so are the requests') }
    }
  }
  for (const [key, list] of htmls) eq(new Set(list).size, 1, `the seven off-envs draw the same markup (${key})`)
  eq(crypto.createHash('sha1').update([...htmls.values()].flat().join('\n')).digest('hex').length, 40, 'hashed')
  // switch on, an account that chose: the markup is the base's too (only "nothing chosen" changes)
  if (baseTexts) for (const chosen of ['felix', 'bob', OWNED]) {
    const a = await mount({ env: ON, server: makeServer({ chosen }), texts }), b = await mount({ env: ON, server: makeServer({ chosen }), texts: baseTexts })
    eq(a.html(), b.html(), `switch on, ${chosen} chosen: the markup is the base's byte for byte`)
    eq(b.primary()[0], chosen, '... (the base drew it right too)')
  }
  if (baseTexts) { const a = await mount({ env: ON, texts }), b = await mount({ env: ON, texts: baseTexts }); deepEq([a.primary(), b.primary()], [['maya'], ['felix']], 'switch on, nothing chosen: the one change, Felix -> Maya, as PK asked') }
}

// ================================================================ 6. /studio/companions marks no primary
function companionsPageSuite(o = {}) {
  const page = MYPAGE in o ? o[MYPAGE] : read(MYPAGE), lib = MYLIB in o ? o[MYLIB] : read(MYLIB)
  nomatch(page, /isPrimary|primaryCompanion|primary_companion|data-companion-primary|PRIMARY/, '/studio/companions draws no primary (a list of the owner\'s own companions: portrait and name)')
  match(page, /Create my avatar/, '... it is the list with its create link')
  if (haveBase) { eq(page, baseSource(MYPAGE), '... untouched'); eq(lib, baseSource(MYLIB), '... and so is its lib') }
  // nothing else in the app shows a primary companion: the only component that reads or saves one is the Settings section
  const users = git(['grep', '-l', '-E', 'savePrimaryCompanion|primary_companion_id|primaryCompanionId|isPrimary', '--', 'app', 'components', 'hooks']).split('\n').filter(Boolean).filter(f => !f.startsWith('app/api/')).sort()
  deepEq(users, ['components/settings/profile-companions-section.tsx'], 'the Settings section is the only component that marks or saves a primary companion')
}

await markerSuite()
await readerSuite()
await storeSuite()
await settingsSuite()
await offSuite()
companionsPageSuite()

// ================================================================ 7. mutants: each load-bearing line, changed, is caught
const killedBy = async (suite, overrides) => { counting = false; try { await suite(overrides); return false } catch { return true } finally { counting = true } }
let killed = 0
const mutants = [
  [LIB, "return choice.id ?? DEFAULT_COMPANION_ID // CHAT-V2-FIX-K2", 'return serverPrimaryId // CHAT-V2-FIX-K2', "nothing chosen is still the server's Felix", readerSuite],
  [LIB, "return choice.id ?? DEFAULT_COMPANION_ID // CHAT-V2-FIX-K2", 'return DEFAULT_COMPANION_ID // CHAT-V2-FIX-K2', 'a choice is ignored (always Maya)', readerSuite],
  [LIB, "return choice.id ?? DEFAULT_COMPANION_ID // CHAT-V2-FIX-K2", "return choice.id ?? 'felix' // CHAT-V2-FIX-K2", 'nothing chosen is Felix', readerSuite],
  [LIB, "if (!studioCompanionOn() || !choice || !choice.answered) return serverPrimaryId", 'if (!choice || !choice.answered) return serverPrimaryId', 'the rule applies with the switch off', readerSuite],
  [LIB, "if (!studioCompanionOn() || !choice || !choice.answered) return serverPrimaryId", 'if (!studioCompanionOn() || !choice) return serverPrimaryId', 'an unanswered choice read as "nothing chosen"', readerSuite],
  [LIB, "if (!studioCompanionOn()) return pending // CHAT-V2-FIX-K2", '', 'the wrapper asks with the switch off', readerSuite],
  [LIB, "return pending.then(async result => (result && result.ok ?", 'return pending.then(async result => (result ?', 'the choice route asked after a failed companions read', readerSuite],
  [LIB, '  } catch { return { answered: false, id: null } } // CHAT-V2-FIX-K2', '  } catch { return { answered: true, id: null } } // CHAT-V2-FIX-K2', 'a request that throws counts as "nothing chosen"', readerSuite],
  [LIB, "if (typeof get !== 'function') return { answered: false, id: null } // CHAT-V2-FIX-K2", "if (typeof get !== 'function') return { answered: true, id: null } // CHAT-V2-FIX-K2", 'no fetch counts as "nothing chosen"', readerSuite],
  [LIB, "{ method: 'GET', credentials: 'same-origin', cache: 'no-store' }) // CHAT-V2-FIX-K2", "{ method: 'GET' }) // CHAT-V2-FIX-K2", 'a cached choice read', readerSuite],
  [LIB, "const get = fetchFn ?? (typeof globalThis", 'const get = (typeof globalThis', "the page's fetch ignored for the one handed in", readerSuite],
  [LIB, "return readCompanionChoice(askedStatus, askedStatus === 200 ? await asked.json() : null) // CHAT-V2-FIX-K2", "return readCompanionChoice(200, await asked.json()) // CHAT-V2-FIX-K2", 'any status read as a 200', readerSuite],
  [LIB, 'choice = await fetchCompanionChoice(fetchFn) // CHAT-V2-FIX-K2', 'choice = undefined // CHAT-V2-FIX-K2', "the account store never asks the choice route", storeSuite],
  [LIB, 'choice = await fetchCompanionChoice(fetchFn) // CHAT-V2-FIX-K2', 'choice = { answered: true, id: null } // CHAT-V2-FIX-K2', 'the account store takes every choice read as "nothing chosen"', storeSuite],
  [SECTION, 'void withCompanionChoice(fetchProfileCompanions(fetchImpl), fetchImpl).then', 'void fetchProfileCompanions(fetchImpl).then', "Settings draws the server's Felix again (the reported gap)", settingsSuite],
  [SECTION, 'void withCompanionChoice(fetchProfileCompanions(fetchImpl), fetchImpl).then', 'void withCompanionChoice(fetchProfileCompanions(fetchImpl)).then', "Settings asks the choice route with the global fetch, not its own", settingsSuite],
  [SECTION, 'void withCompanionChoice(fetchProfileCompanions(fetchImpl), fetchImpl).then', 'void fetchProfileCompanions(fetchImpl).then', 'the section never wraps (switch-off proof of the wrapper missing)', offSuite],
  [SECTION, '{!card.isPrimary && (', '{true && (', 'Make primary on the PRIMARY card', settingsSuite],
  [LIB, "export function withCompanionChoice<T extends { ok: boolean; primaryCompanionId: string }>(pending: Promise<T>, fetchFn?: CompanionFetch | null): Promise<T> { // CHAT-V2-FIX-K2\n  if (!studioCompanionOn()) return pending // CHAT-V2-FIX-K2",
    "export function withCompanionChoice<T extends { ok: boolean; primaryCompanionId: string }>(pending: Promise<T>, fetchFn?: CompanionFetch | null): Promise<T> { // CHAT-V2-FIX-K2\n  if (!studioCompanionOn()) return pending.then(result => result) // CHAT-V2-FIX-K2", 'the off path is a copy of the promise, not the promise', readerSuite],
  [CSTRIP, "  if (rel === 'package.json') text = text.replace(/^ {4}\"test:studio-chat-v2-fix-k2\"", "  if (rel === 'package.json') text = text.replace(/^ {4}\"test:studio-chat-v2-fix-kk\"", "slice C's strip leaves this change's package.json line in", markerSuite],
  [KSTRIP, "slice K2\\b.*\\n/gm, '') // CHAT-V2-FIX-K2", "slice K3\\b.*\\n/gm, '') // CHAT-V2-FIX-K2", "slice K's strip leaves this change's registry lines in", markerSuite],
  [SECTION, 'import { withCompanionChoice } from "@/lib/studio-companion" // CHAT-V2-FIX-K2', 'import { withCompanionChoice } from "@/lib/studio-companion"', 'an unmarked line', markerSuite],
  [REGISTRY, "  (await import('./studio-chat-v2-fix-k2-strip.mjs')).stripChatV2FixK2,", "  // (await import('./studio-chat-v2-fix-k2-strip.mjs')).stripChatV2FixK2,", 'the strip not registered', markerSuite],
  [MYPAGE, "<h1 className=\"text-2xl font-semibold\">My companions</h1>", "<h1 className=\"text-2xl font-semibold\">My companions<span>PRIMARY</span></h1>", '/studio/companions marks a primary', companionsPageSuite],
]
for (const [file, from, to, name, suite] of mutants) {
  const source = read(file)
  ok(source.includes(from), `mutant "${name}": the text it replaces exists in ${file}`)
  ok(await killedBy(suite, { [file]: source.replace(from, () => to) }), `mutant "${name}" is caught`); killed++
}

console.log(`studio chat v2 fix K2: ok (${checks} checks, ${killed} mutants caught)`)
