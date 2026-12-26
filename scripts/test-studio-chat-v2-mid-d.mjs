// PK-2012-L slice D (DECK-1, 21 Dec 2026): the Studio chat thread's welcome states (U2 first visit, U3 an open deck with no history) and calls that default to Maya (U16),
// behind PK-2012-K's switch NEXT_PUBLIC_STUDIO_CHAT_V2 (exact "true", default off, Studio shell only).
//
// Run: node scripts/test-studio-chat-v2-mid-d.mjs   (plain node: transpile + vm + react-dom/server, no network, no browser, no env)
//   STUDIO_CHAT_V2_MID_D_BASE=<commit> overrides the base commit the switch-off identity is checked against (default 59c71be9, the uat head with PK-2012-K this was built on).
//
// Proven on the REAL welcome, lib, voice-call lib and CSS:
//   1. the markers: every line this slice adds to an existing file carries CHAT-V2-MID-D, K's matcher and this one never match each other's lines, and taking the marked lines out gives the base byte for byte;
//   2. the words: the design page's, exactly (U2, U3), new words say Maya and none says Director, the eyebrow counts slides, the hint rules (busy on every welcome, idle only on the first visit);
//   3. the switch on, drawn: the first-run head (Maya's 44 px photo, the heading in a non-h2 element, one line of help, no greeting, no star), its starters, the one-block welcome, the open deck's welcome with its eyebrow
//      and change starters, busy (disabled, why), a starter puts the SAME draft in the box as before (compared with the base welcome's own click), a disabled starter does nothing, the old layout markers kept;
//   4. the switch off, drawn: the welcome's markup is the base's, hash for hash, across the switch's spellings and a grid of props and the older welcome flags;
//   5. U16: the default companion is Maya with the switch on (an explicit pack name still wins, Felix / Bob / the owner's own stay selectable and remembered), and the base's with it off, over a grid of inputs;
//   6. the CSS: every selector scoped to the switch's markers, the design's palette and sizes, a dark block, contrast of every text/background pair at least 4.5:1 in both themes, a focus ring, touch size, reduced motion;
//   7. the registry and the package script; 8. mutants: each load-bearing line, changed, is caught.
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import ts from 'typescript'
import { CHAT_V2_MARKER_RE, CHAT_V2_FILES, stripChatV2 } from './studio-chat-v2-strip.mjs'
import { CHAT_V2_MID_D_MARKER_RE, CHAT_V2_MID_D_FILES, CHAT_V2_MID_D_NEW_FILES, CHAT_V2_MID_D_K_STRIP, CHAT_V2_MID_D_SCOPE_FILES, stripChatV2MidD } from './studio-chat-v2-mid-d-strip.mjs'
import { stripChatV2L2 } from './studio-chat-v2-l2-strip.mjs' // PK-2012-L2: the few lines PK's rulings changed in K's test come back first
import { stripChatV2FixM } from './studio-chat-v2-fix-m-strip.mjs' // CHAT-V2-FIX-M (PK-2012-P slice M): the few lines slice M changed in K's test come back first
import { stripChatV2MidB } from './studio-chat-v2-mid-b-strip.mjs' // CHAT-V2-MID-B (PK-2012-L slice B): slice B adds one marked line to K's strip and two registry lines; they come out first
import { stripChatV2MidC } from './studio-chat-v2-mid-c-strip.mjs' // CHAT-V2-MID-C (PK-2012-L slice C): slice C adds two registry lines
import { stripChatV2FixK2 } from './studio-chat-v2-fix-k2-strip.mjs' // CHAT-V2-FIX-K2 (PK-2012-P slice K2): slice K2's lines come out of every file this proof reads
import { stripAppText } from './studio-app-text-strip.mjs' // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out of every file this proof reads, before any other change's
import { stripHighLightOnly } from './studio-high-light-only-strip.mjs' // HIGH-LIGHT-ONLY (DECK-1, Studio high levels light only): its lines come out of every file this proof reads

const repoRoot = path.resolve(new URL('..', import.meta.url).pathname)
const nodeRequire = createRequire(path.join(repoRoot, 'package.json'))
const React = nodeRequire('react')
const jsxRuntime = nodeRequire('react/jsx-runtime')
const { renderToStaticMarkup } = nodeRequire('react-dom/server')
const BASE_COMMIT = process.env.STUDIO_CHAT_V2_MID_D_BASE || '59c71be9'
const read = rel => stripChatV2FixK2(rel, stripAppText(rel, stripHighLightOnly(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8')))) // CHAT-V2-FIX-K2 (PK-2012-P slice K2): files are read without slice K2's lines (its registry and package.json lines, and its marked lines in the strips it widened) // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above // HIGH-LIGHT-ONLY (DECK-1, Studio high levels light only): its lines come out of every file this proof reads, before any other change's
const git = args => execFileSync('git', args, { cwd: repoRoot, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] })
function baseSource(rel) {
  try { git(['cat-file', '-e', `${BASE_COMMIT}^{commit}`]); return git(['show', `${BASE_COMMIT}:${rel}`]) } catch { return null }
}
const haveBase = baseSource('lib/studio-chat-v2.ts') !== null

let checks = 0, counting = true
const count = fn => (...args) => { if (counting) checks++; return fn(...args) }
const eq = count(assert.equal), ok = count(assert.ok), match = count(assert.match), nomatch = count(assert.doesNotMatch), deepEq = count(assert.deepEqual)

const WELCOME = 'components/builder/chat/studio-welcome.tsx'
const VOICE = 'lib/studio-voice-call-ui.ts'
const LIB = 'lib/studio-chat-v2-mid-d.ts'
const VIEW = 'components/builder/chat-v2/studio-chat-v2-welcome.tsx'
const CSS = 'components/builder/chat-v2/studio-chat-v2-welcome.css'
const KTEST = 'scripts/test-studio-chat-v2.mjs'
const REGISTRY = 'scripts/studio-later-changes.mjs'
const PAGE = 'app/builder/page.tsx'

// ---------------------------------------------------------------- loader (TS/TSX, @/ and relative imports, a stub for lucide, css ignored)
const compile = (source, fileName) => ts.transpileModule(source, { fileName, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText
const resolveRel = rel => ['.ts', '.tsx', ''].map(ext => rel + ext).find(candidate => fs.existsSync(path.join(repoRoot, candidate))) ?? rel
const digest = text => crypto.createHash('sha1').update(text).digest('hex')
const icons = {}
const lucideStub = new Proxy({}, { get: (_, name) => {
  if (name === '__esModule') return true
  if (typeof name !== 'string') return undefined
  return icons[name] ??= Object.assign(function Icon(props) { return jsxRuntime.jsx('svg', { 'data-icon': name, width: props.size, 'data-stroke': props.strokeWidth, 'aria-hidden': props['aria-hidden'] }) }, { displayName: name })
} })
const STUBS = { 'lucide-react': lucideStub }
function makeLoader(reactImpl) {
  const cache = new Map()
  return function load(rel, env, overrides = {}) {
    const key = rel + '\0' + JSON.stringify(env) + '\0' + Object.entries(overrides).map(([k, v]) => k + ':' + digest(v)).join(',')
    if (cache.has(key)) return cache.get(key).exports
    const module = { exports: {} }
    cache.set(key, module)
    const require = id => {
      if (id === 'react') return reactImpl
      if (id === 'react/jsx-runtime') return jsxRuntime
      if (id in STUBS) return STUBS[id]
      if (id.endsWith('.css')) return {}
      const target = id.startsWith('@/') ? id.slice(2) : id.startsWith('.') ? path.posix.normalize(path.posix.join(path.posix.dirname(rel), id)) : null
      if (target === null) throw new Error(`unexpected import ${id} from ${rel}`)
      return load(resolveRel(target), env, overrides)
    }
    const text = rel in overrides ? overrides[rel] : read(rel)
    new Function('module', 'exports', 'require', 'process', compile(text, rel))(module, module.exports, require, { env })
    return module.exports
  }
}
const load = makeLoader(React)

// a hook-free expander: calls function components and returns the flat list of host nodes, so a button can be clicked (the welcome's V2 path and the base welcome's path use no hook unless a greeting is passed)
function expand(node, out = []) {
  if (Array.isArray(node)) { node.forEach(child => expand(child, out)); return out }
  if (node === null || node === undefined || typeof node === 'boolean' || typeof node !== 'object') return out
  if (typeof node.type === 'function') return expand(node.type(node.props), out)
  if (typeof node.type === 'symbol') return expand(node.props.children, out)
  out.push(node); expand(node.props.children, out); return out
}
const nodesOf = element => expand(element)

// ---------------------------------------------------------------- shared inputs
const SHELL = { NEXT_PUBLIC_STUDIO_V4_SHELL: 'true' }
const ON = { ...SHELL, NEXT_PUBLIC_STUDIO_CHAT_V2: 'true' }
const noop = () => {}
const CTX = { title: 'Q3 board update', slideCount: 10 }
const html = (Component, props) => renderToStaticMarkup(React.createElement(Component, props))
const strip = text => text.replace(/<!--.*?-->/g, '').replace(/<link rel="preload"[^>]*\/>/g, '') // React 19 hoists a preload link for an <img>; it is not part of the welcome
const DESIGN = {
  heading: 'What are we making?',
  help: "Tell me the topic, who it's for and what they should take away.",
  idle: 'A starter puts an editable draft in the box. Nothing is sent until you press Send.',
  busy: 'Maya is working. Starters will be available when this step finishes.',
  starters: [['pitch', 'Pitch an idea', 'Make the case for something new'], ['update', 'Share a project update', 'Progress, lessons and what comes next'], ['explain', 'Explain a topic', 'Turn a complex idea into a clear story']],
  continuingHeading: 'What would you like to change?',
  continuingHelp: 'Name the slide or section, and the message you want to improve.',
  changeStarters: [['refine-message', 'Refine a slide', 'Describe the change you want'], ['review-story', 'Review the story', 'Focus on the audience and takeaway'], ['update-content', 'Update the content', 'Add the details that have changed']],
}
const startersOf = markup => [...markup.matchAll(/<button[^>]*data-studio-chat-v2-starter="([^"]+)"[^>]*>(?:<svg[^>]*><\/svg>|<span[^>]*><\/span>)<strong>([^<]*)<\/strong><small>([^<]*)<\/small><\/button>/g)].map(m => [m[1], m[2], m[3]])

// ================================================================ 1. the markers
function markerSuite(o = {}) {
  for (const rel of CHAT_V2_MID_D_FILES) {
    const text = rel in o ? o[rel] : read(rel)
    const marked = text.split('\n').filter(line => CHAT_V2_MID_D_MARKER_RE.test(line))
    ok(marked.length > 0, `${rel} carries marked lines`)
    for (const line of marked) nomatch(line, CHAT_V2_MARKER_RE, `${rel}: a line of this slice is not one of K's (K's matcher never takes it out): ${line.slice(0, 70)}`)
    eq(stripChatV2(rel, text), text, `${rel}: K's strip leaves it as it is`)
    const base = baseSource(rel)
    if (base === null) { console.log(`(base ${BASE_COMMIT} not in this clone: identity of ${rel} not checked)`); continue }
    nomatch(base, CHAT_V2_MID_D_MARKER_RE, `the base ${rel} has no CHAT-V2-MID-D marker`)
    eq(stripChatV2MidD(rel, text), base, `switch off: ${rel} is the base byte for byte once the marked lines come out (pure insertions)`)
  }
  const welcome = (WELCOME in o ? o[WELCOME] : read(WELCOME)).split('\n').filter(line => CHAT_V2_MID_D_MARKER_RE.test(line))
  eq(welcome.length, 4, 'the welcome gains four lines: two imports and one early return in each of its two components')
  ok(welcome.every(line => /studioChatV2On|studio-chat-v2-welcome|lib\/studio-chat-v2"/.test(line)), 'and each only reaches the switch or the new components')
  eq(welcome.filter(line => /if \(studioChatV2On\(\)\) return </.test(line)).length, 2, 'the two early returns are guarded by the switch')
  const voice = (VOICE in o ? o[VOICE] : read(VOICE)).split('\n').filter(line => CHAT_V2_MID_D_MARKER_RE.test(line))
  eq(voice.length, 3, 'the voice lib gains three lines: the comment, the default and the one return')
  const voiceSrc = VOICE in o ? o[VOICE] : read(VOICE)
  nomatch(voiceSrc, /^import /m, 'the voice lib stays import-free by design (its older proof loads it into a bare function scope)')
  nomatch(voiceSrc, /\bstudioChatV2On\(\)|from ['"]@\/lib\/studio-chat-v2/, '... so it reads the switch itself, with literal env reads')
  for (const rel of [PAGE, 'components/builder/chat-input.tsx']) eq(stripChatV2MidD(rel, read(rel)), read(rel), `this strip leaves ${rel} (K's file) as it is`)
  deepEq(CHAT_V2_FILES, [PAGE, 'components/builder/chat-input.tsx'], "K's list of files with marked lines is unchanged")
  // K's strip: ONE line changed (it also takes out the PK-2012-L slices' registry lines); that is what keeps the call tile's proof (it composes K's strip with others') and K's own registry check passing
  const kStrip = CHAT_V2_MID_D_K_STRIP in o ? o[CHAT_V2_MID_D_K_STRIP] : stripChatV2MidB(CHAT_V2_MID_D_K_STRIP, read(CHAT_V2_MID_D_K_STRIP)), kBase = baseSource(CHAT_V2_MID_D_K_STRIP) // CHAT-V2-MID-B (PK-2012-L slice B): K's strip read past slice B's one marked line
  if (kBase !== null) {
    const now = stripChatV2FixM(CHAT_V2_MID_D_K_STRIP, kStrip).split('\n'), was = kBase.split('\n') // CHAT-V2-FIX-M (PK-2012-P slice M): K's strip read past slice M's one marked line too
    eq(now.length, was.length, "K's strip has the same number of lines")
    deepEq(now.map((line, i) => (line === was[i] ? null : i)).filter(i => i !== null).length, 1, "K's strip differs from its base in exactly one line")
    match(now.find((line, i) => line !== was[i]) || '', /^ {2}if \(rel === 'scripts\/studio-later-changes\.mjs'\) return text\.replace\(.*PK-2012-K.*\)\.replace\(\/\^\.\*import.*studio-chat-v2-mid-\[a-d\]-strip.*PK-2012-L slice \[A-D\].*\/\/ PK-2012-L: /, 'and it is the registry line')
  }
  const registryText = read(REGISTRY)
  nomatch(stripChatV2(REGISTRY, registryText), /PK-2012-L slice/, "K's strip takes this slice's registry lines out")
  eq(stripChatV2(REGISTRY, stripChatV2MidD(REGISTRY, registryText)), stripChatV2(REGISTRY, registryText), "the two strips agree on the registry")
  for (const rel of ['app/builder/page.tsx', 'components/builder/chat-input.tsx', WELCOME, VOICE]) ok(typeof stripChatV2(rel, 'x') === 'string', `K's strip leaves ${rel} text alone`)
  eq(stripChatV2L2(KTEST, stripChatV2FixM(KTEST, read(KTEST))), baseSource(KTEST) ?? read(KTEST), "K's test is untouched (PK-2012-L2's and slice M's lines put back first)") // CHAT-V2-FIX-M (PK-2012-P slice M)
}

// ================================================================ 2. the words
function libSuite(o = {}) {
  const src = LIB in o ? o[LIB] : read(LIB)
  const L = load(LIB, ON, o)
  const W = L.MID_D_WORDS
  eq(W.heading, DESIGN.heading, 'U2 heading, the page\'s (PK confirmed)')
  eq(W.help, DESIGN.help, 'U2 one line of help')
  eq(W.idleHint, DESIGN.idle, 'U2 the line under the starters')
  eq(W.busyHint, DESIGN.busy, 'U2 the busy hint says Maya')
  eq(W.continuingHeading, DESIGN.continuingHeading, 'U3 heading')
  eq(W.continuingHelp, DESIGN.continuingHelp, 'U3 one line of help')
  nomatch(JSON.stringify(W), /Director/, 'new words say Maya, never Director (PK default 4)')
  nomatch(JSON.stringify(W), /What story are we telling today/, 'the first-run heading is the page\'s, not the old one')
  eq(L.midDEyebrow(10), 'Your current presentation · 10 slides', 'U3 eyebrow with the slide count')
  eq(L.midDEyebrow(1), 'Your current presentation · 1 slide', 'one slide')
  for (const bad of [0, -3, 2.5, null, undefined, NaN, '7']) eq(L.midDEyebrow(bad), 'Your current presentation', `no usable count (${String(bad)}): no number is invented`)
  eq(L.midDWelcomeKind({ firstRun: true, continuing: true }), 'continuing', 'an open deck wins over the first-run flag')
  eq(L.midDWelcomeKind({ firstRun: true }), 'first-run', 'first run')
  eq(L.midDWelcomeKind({}), 'new', 'one-block welcome')
  eq(L.midDHint({ busy: true, kind: 'first-run' }), DESIGN.busy, 'busy: the status line on a first visit')
  eq(L.midDHint({ busy: true, kind: 'continuing' }), DESIGN.busy, '... and on an open deck')
  eq(L.midDHint({ busy: true, kind: 'new' }), DESIGN.busy, '... and on the one-block welcome')
  eq(L.midDHint({ busy: false, kind: 'first-run' }), DESIGN.idle, 'idle: what a starter does, on a first visit')
  eq(L.midDHint({ busy: false, kind: 'new' }), DESIGN.idle, '... and on the one-block welcome')
  eq(L.midDHint({ busy: false, kind: 'continuing' }), null, 'an open deck\'s welcome has no line under its starters')
  deepEq(Object.keys(L.MID_D_STARTER_ICONS).sort(), [...DESIGN.starters, ...DESIGN.changeStarters].map(([id]) => id).sort(), 'one line icon for each of the six starters')
  deepEq(L.MID_D_STARTER_ICONS, { pitch: 'Lightbulb', update: 'ListChecks', explain: 'AlignLeft', 'refine-message': 'PenLine', 'review-story': 'AlignLeft', 'update-content': 'RotateCw' }, "the design's icons: bulb, list, story; pen, story, refresh")
  eq(L.MID_D_CALL_DEFAULT, 'maya', 'calls default to Maya')
  nomatch(src, /\bfetch\(|new WebSocket|XMLHttpRequest|localStorage|sessionStorage/, 'the lib sends and stores nothing')
}

// ================================================================ 3. the switch on, drawn
function viewSuite(o = {}) {
  const W = env => load(WELCOME, env, o)
  const first = (props = {}, env = ON) => html(W(env).StudioWelcome, { onDraftPrompt: noop, firstRun: true, ...props })
  const starters = (props = {}, env = ON) => html(W(env).StudioFirstRunStarters, { onDraftPrompt: noop, ...props })
  const whole = (props = {}, env = ON) => html(W(env).StudioWelcome, { onDraftPrompt: noop, ...props })

  // U2, first run: the head
  const head = strip(first({ greeting: { name: 'Alex' } }))
  match(head, /^<section data-studio-director-welcome="true" data-studio-first-run="true" data-studio-chat-v2-welcome="first-run" aria-label="Getting started with your presentation">/, 'the first-run head keeps the welcome\'s own layout markers (the page\'s layout rules and its scroll-to-top read them)')
  match(head, /<span data-studio-chat-v2-welcome-photo="true" aria-hidden="true"><img src="\/companions\/maya\/icon-96\.webp" alt="" width="44" height="44" decoding="async"\/><\/span>/, 'Maya\'s photo, 44 px, decorative')
  match(head, /<div role="heading" aria-level="2" data-studio-chat-v2-welcome-heading="true">What are we making\?<\/div>/, 'the heading (a non-h2 element with the heading role, so the older h2 rules do not fight the design\'s size)')
  nomatch(head, /<h2/, 'no h2 element')
  match(head, /<p data-studio-chat-v2-welcome-help="true">Tell me the topic, who it&#x27;s for and what they should take away\.<\/p>/, 'one line of help')
  nomatch(head, /Good (morning|afternoon|evening)|Alex|Your presentation brief|What story are we telling today|Bring an idea|Director|data-icon/, 'no greeting, no old eyebrow, no old heading, no star, no Director')
  for (const part of ['welcome-photo', 'role="heading"', 'welcome-help']) ok(head.includes(part), `head: ${part} is drawn`)
  ok(head.indexOf('data-studio-chat-v2-welcome-photo') < head.indexOf('role="heading"') && head.indexOf('role="heading"') < head.indexOf('welcome-help'), 'photo, then heading, then the line')
  match(strip(first({}, { ...ON, NEXT_PUBLIC_STUDIO_WELCOME_WIDTH_560: 'true' })), /data-studio-first-run="true" data-studio-chat-v2-welcome="first-run" data-studio-first-run-width="560"/, 'the 560 px column marker is kept when its flag is on')
  nomatch(first({}), /data-studio-first-run-width/, '... and absent when it is off')
  eq((first({ onDraftPrompt: undefined }).match(/<button/g) || []).length, 0, 'the head holds no starter')

  // U2, first run: the starters (placed after the head, here with the stage's quiet actions as children)
  const row = React.createElement('div', { 'data-studio-first-run-actions': 'true' }, 'Replay intro')
  const idle = strip(starters({ children: row }))
  match(idle, /^<section data-studio-first-run-starters="true" data-studio-chat-v2-welcome="starters" aria-label="Starting points">/, 'the starters keep the welcome\'s layout marker')
  deepEq(startersOf(idle), DESIGN.starters, 'the three starters: label and the line under it, the page\'s words')
  eq((idle.match(/data-studio-chat-v2-starter=/g) || []).length, 3, 'three, no more')
  eq((idle.match(/<button type="button"[^>]*aria-label="Draft a starter: [^"]+"/g) || []).length, 3, 'each keeps its accessible name')
  for (const [name] of ['Lightbulb', 'ListChecks', 'AlignLeft'].entries()) ok(idle.includes(['Lightbulb', 'ListChecks', 'AlignLeft'][name]), 'line icons: ' + ['Lightbulb', 'ListChecks', 'AlignLeft'][name])
  nomatch(idle, /ArrowUpRight|data-studio-director-starter|data-studio-director-welcome-part/, 'no arrow, none of the old starter or part markers')
  ok(!/disabled/.test(idle), 'idle: nothing disabled')
  match(idle, /<p data-studio-chat-v2-welcome-hint="true" aria-live="polite">A starter puts an editable draft in the box\. Nothing is sent until you press Send\.<\/p>/, 'the line under the starters')
  for (const part of ['welcome-starters', 'welcome-hint', 'Replay intro']) ok(idle.includes(part), `starters: ${part} is drawn`)
  ok(idle.indexOf('welcome-starters') < idle.indexOf('welcome-hint') && idle.indexOf('welcome-hint') < idle.indexOf('Replay intro'), 'cards, the line, then the stage\'s actions')
  const busy = strip(starters({ busy: true, children: row }))
  eq((busy.match(/ disabled=""/g) || []).length, 3, 'busy: the three starters wait (disabled)')
  match(busy, /Maya is working\. Starters will be available when this step finishes\./, 'busy: and say why, naming Maya')
  nomatch(busy, /A starter puts an editable draft|Director is working/, 'busy: the idle line gives way')
  match(busy, /Replay intro/, 'busy: the stage\'s actions stay')
  eq((starters({ onDraftPrompt: undefined }).match(/<button/g) || []).length, 0, 'no handler: no starters drawn')
  nomatch(starters({ onDraftPrompt: undefined }), /welcome-hint/, '... and no line about them')

  // U2, no first-run flag: the one-block welcome
  const one = strip(whole())
  match(one, /^<section data-studio-director-welcome="true" data-studio-chat-v2-welcome="new" aria-label="Getting started with your presentation">/, 'one block: the welcome\'s own marker, no first-run marker')
  for (const part of ['welcome-photo', 'role="heading"', 'welcome-help', 'welcome-starters', 'welcome-hint']) ok(one.includes(part), `one block: ${part} is drawn`)
  ok(one.indexOf('welcome-photo') < one.indexOf('role="heading"') && one.indexOf('welcome-help') < one.indexOf('welcome-starters') && one.indexOf('welcome-starters') < one.indexOf('welcome-hint'), 'photo, heading, line, starters, line')
  deepEq(startersOf(one), DESIGN.starters, 'the same three starters')
  nomatch(one, /Topic|Audience|Outcome|Your presentation brief|Need a starting point|<h2/, 'none of the old brief scaffold, caption or eyebrow')
  match(strip(whole({ connectionState: 'connected' })), /<p data-studio-chat-v2-welcome-connection="true" data-connection-state="connected" role="status">Director connected<\/p>/, 'a connection state, when the page passes one, is still said (its own words)')

  for (const props of [{}, { presentationContext: CTX }]) { const bare = strip(whole({ ...props, onDraftPrompt: undefined })); eq((bare.match(/<button/g) || []).length, 0, 'no handler: no starters drawn'); nomatch(bare, /welcome-hint/, '... and no line about them') }

  // U3, an open deck with no history
  const open = strip(whole({ presentationContext: CTX }))
  match(open, /^<section data-studio-director-welcome="true" data-studio-chat-v2-welcome="continuing" aria-label="Continue with your presentation">/, 'an open deck: its own label')
  match(open, /<div data-studio-chat-v2-welcome-eyebrow="true"><svg data-icon="Layers" width="13" data-stroke="1\.8" aria-hidden="true"><\/svg><span>Your current presentation · 10 slides<\/span><\/div>/, 'eyebrow: a layers icon, "Your current presentation · 10 slides"')
  match(open, /What would you like to change\?<\/div>/, 'heading')
  match(open, /Name the slide or section, and the message you want to improve\./, 'one line of help')
  deepEq(startersOf(open), DESIGN.changeStarters, 'the three change starters')
  nomatch(open, /welcome-photo|welcome-hint|Q3 board update|<strong>Q3|A starter puts|Start your next change|Slide<\/b>|Which part needs attention/, 'no photo, no line under the starters, no title box, no old caption or brief')
  match(strip(whole({ presentationContext: { slideCount: 1 } })), /Your current presentation · 1 slide</, 'one slide, singular')
  nomatch(strip(whole({ presentationContext: { title: 'X' } })), /·/, 'no count known: no number')
  const openBusy = strip(whole({ presentationContext: CTX, busy: true }))
  eq((openBusy.match(/ disabled=""/g) || []).length, 3, 'open deck, busy: the starters wait')
  match(openBusy, /Maya is working\. Starters will be available when this step finishes\./, '... and say why')
  eq(strip(first({ presentationContext: CTX })), open, 'an open deck is drawn the same whether or not the first-run flag is on')

  // a starter puts the SAME editable draft in the box as before (the base welcome's own click is the reference); a waiting starter does nothing
  const drafts = (Component, props) => nodesOf(React.createElement(Component, { onDraftPrompt: text => got.push(text), ...props })).filter(n => n.type === 'button')
  const got = []
  const click = node => { node.props.onClick?.({ preventDefault() {}, stopPropagation() {} }) }
  const viaV2 = [], viaOld = []
  for (const props of [{}, { presentationContext: CTX }]) {
    got.length = 0; drafts(W(ON).StudioWelcome, props).forEach(click); viaV2.push(...got)
    if (haveBase) { got.length = 0; drafts(load(WELCOME, {}, { [WELCOME]: baseSource(WELCOME) }).StudioWelcome, props).forEach(click); viaOld.push(...got) }
  }
  eq(viaV2.length, 6, 'six starters in all (three and three), each click gives one draft')
  ok(viaV2.every(text => /\[[^\]]+\]/.test(text)), 'every draft has [brackets] to fill in')
  if (haveBase) deepEq(viaV2, viaOld, 'each starter\'s draft is the base welcome\'s own (nothing is sent: the handler is the page\'s editable-draft one)')
  got.length = 0; drafts(W(ON).StudioFirstRunStarters, {}).forEach(click)
  eq(got.length, 3, 'the first-run starters give their drafts too'); deepEq(got, viaV2.slice(0, 3), '... the same three')
  got.length = 0; drafts(W(ON).StudioFirstRunStarters, { busy: true }).forEach(click)
  eq(got.length, 0, 'a starter that is waiting does nothing when clicked')
  got.length = 0; drafts(W(ON).StudioWelcome, { presentationContext: CTX, busy: true }).forEach(click)
  eq(got.length, 0, '... on an open deck too')
  const src = VIEW in o ? o[VIEW] : read(VIEW)
  nomatch(src, /\bfetch\(|new WebSocket|XMLHttpRequest|localStorage|sessionStorage|sendMessage|\bsend\(/, 'the new components send and store nothing')
  nomatch(src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/data-studio-director-[a-z-]+/g, ''), /\bDirector\b/, 'the new components say Maya, never Director in what they draw (the connection words are passed in; comments and the old layout markers aside)')
}

// ================================================================ 4. the switch off, drawn: the base's markup, hash for hash
function offSuite(o = {}) {
  if (!haveBase) { console.log(`(base ${BASE_COMMIT} not in this clone: the switch-off render identity is not checked)`); return }
  const baseWelcome = baseSource(WELCOME)
  const envs = [['unset', {}], ['shell only', SHELL], ['switch, no shell', { NEXT_PUBLIC_STUDIO_CHAT_V2: 'true' }], ['"false"', { ...SHELL, NEXT_PUBLIC_STUDIO_CHAT_V2: 'false' }], ['"TRUE"', { ...SHELL, NEXT_PUBLIC_STUDIO_CHAT_V2: 'TRUE' }], ['"1"', { ...SHELL, NEXT_PUBLIC_STUDIO_CHAT_V2: '1' }], ['empty', { ...SHELL, NEXT_PUBLIC_STUDIO_CHAT_V2: '' }]]
  const older = [{}, { NEXT_PUBLIC_STUDIO_WELCOME_TRIM: 'true' }, { NEXT_PUBLIC_STUDIO_WELCOME_TRIM: 'true', NEXT_PUBLIC_STUDIO_DIRECTOR_MARK_TRIM: 'true', NEXT_PUBLIC_STUDIO_WELCOME_WIDTH_560: 'true' }, { NEXT_PUBLIC_STUDIO_DIRECTOR_MARK_TRIM: 'true' }]
  const row = React.createElement('div', { 'data-studio-first-run-actions': 'true' }, 'Replay intro')
  let compared = 0
  for (const [label, base] of envs) for (const extra of older) {
    const env = { ...base, ...extra }
    const head = load(WELCOME, env, o), old = load(WELCOME, env, { [WELCOME]: baseWelcome })
    for (const firstRun of [false, true]) for (const presentationContext of [undefined, CTX, { slideCount: 1 }]) for (const busy of [false, true]) for (const connectionState of [undefined, 'connected', 'error']) for (const handler of [noop, undefined]) {
      const props = { onDraftPrompt: handler, firstRun, presentationContext, busy, connectionState }
      eq(digest(html(head.StudioWelcome, props)), digest(html(old.StudioWelcome, props)), `off (${label}): StudioWelcome ${JSON.stringify({ firstRun, ctx: presentationContext ? 'y' : 'n', busy, connectionState, handler: !!handler })}`)
      compared++
    }
    for (const props of [{ onDraftPrompt: noop }, { onDraftPrompt: noop, busy: true }, { onDraftPrompt: undefined }, { onDraftPrompt: noop, children: row }, { onDraftPrompt: noop, busy: true, children: row }]) {
      eq(digest(html(head.StudioFirstRunStarters, props)), digest(html(old.StudioFirstRunStarters, props)), `off (${label}): StudioFirstRunStarters ${JSON.stringify({ busy: props.busy, handler: !!props.onDraftPrompt, children: !!props.children })}`)
      compared++
    }
  }
  ok(compared > 1500, `compared ${compared} renders`)
  // and with the switch on the same props are NOT the base's markup (the comparison above is a real one)
  const on = load(WELCOME, ON, o), old = load(WELCOME, ON, { [WELCOME]: baseWelcome })
  ok(digest(html(on.StudioWelcome, { onDraftPrompt: noop, firstRun: true })) !== digest(html(old.StudioWelcome, { onDraftPrompt: noop, firstRun: true })), 'on: the first-run head differs from the base\'s')
  ok(digest(html(on.StudioFirstRunStarters, { onDraftPrompt: noop })) !== digest(html(old.StudioFirstRunStarters, { onDraftPrompt: noop })), 'on: the starters differ from the base\'s')
}

// ================================================================ 5. U16: calls default to Maya
const VOICE_STUBS_NONE = {}
function voiceSuite(o = {}) {
  const ui = (env, over = o) => load(VOICE, env, over)
  const OFF_ENVS = [['unset', {}], ['shell only', SHELL], ['switch, no shell', { NEXT_PUBLIC_STUDIO_CHAT_V2: 'true' }], ['"false"', { ...SHELL, NEXT_PUBLIC_STUDIO_CHAT_V2: 'false' }], ['"TRUE"', { ...SHELL, NEXT_PUBLIC_STUDIO_CHAT_V2: 'TRUE' }], ['empty', { ...SHELL, NEXT_PUBLIC_STUDIO_CHAT_V2: '' }]]
  // on
  const on = ui(ON)
  eq(on.STUDIO_VOICE_COMPANION, 'maya', 'on, nothing set: the build\'s companion is Maya')
  eq(on.companionNameFrom(undefined), 'maya', 'on: companionNameFrom(undefined) is Maya')
  eq(on.DEFAULT_COMPANION, 'felix', 'the old default constant is untouched')
  deepEq(on.COMPANION_CHOICES, ['felix', 'bob', 'maya'], 'the cast is untouched')
  for (const bad of ['', 'BAD NAME', '../x', 'a'.repeat(40), '-x', 5, null]) eq(on.companionNameFrom(bad), 'maya', `on: an unusable name (${String(bad).slice(0, 12)}) is the default, Maya`)
  for (const named of ['felix', 'bob', 'maya', 'toy-1']) eq(on.companionNameFrom(named), named, `on: an explicit pack name (${named}) still wins`)
  eq(ui({ ...ON, NEXT_PUBLIC_STUDIO_VOICE_COMPANION: 'bob' }).STUDIO_VOICE_COMPANION, 'bob', 'on: NEXT_PUBLIC_STUDIO_VOICE_COMPANION=bob is read as before')
  eq(ui({ ...ON, NEXT_PUBLIC_STUDIO_VOICE_COMPANION: 'felix' }).STUDIO_VOICE_COMPANION, 'felix', 'on: an explicit felix is the build\'s own choice and stays')
  deepEq(on.companionChoices('maya'), ['maya', 'felix', 'bob'], 'on: the call lists Maya first and still offers Felix and Bob')
  deepEq(new Set(on.companionChoices('maya')), new Set(['felix', 'bob', 'maya']), 'all three selectable')
  deepEq(on.companionChoicesWithMine('maya', ['u-' + 'a'.repeat(26)]), ['maya', 'felix', 'bob', 'u-' + 'a'.repeat(26)], 'the owner\'s own companions follow the cast')
  const order = on.companionChoices('maya'); let cur = 'maya'; const walk = []
  for (let i = 0; i < 4; i++) { cur = on.nextCompanion(cur, order); walk.push(cur) }
  deepEq(walk, ['felix', 'bob', 'maya', 'felix'], 'the call\'s character switch cycles through all three')
  const mem = (seed = {}) => { const map = new Map(Object.entries(seed)); return { getItem: k => (map.has(k) ? map.get(k) : null), setItem: (k, v) => { map.set(k, String(v)) }, map } }
  eq(on.readCompanionChoice(mem(), 'maya'), 'maya', 'nothing remembered: Maya')
  eq(on.readCompanionChoice(mem({ [on.COMPANION_STORAGE_KEY]: 'felix' }), 'maya'), 'felix', 'a remembered Felix stays Felix (the person chose it)')
  eq(on.readCompanionChoice(mem({ [on.COMPANION_STORAGE_KEY]: 'bob' }), 'maya'), 'bob', 'a remembered Bob stays Bob')
  eq(on.readCompanionChoice(mem({ [on.COMPANION_STORAGE_KEY]: 'nobody' }), 'maya'), 'maya', 'a name that is not on offer is not believed')
  eq(on.readCompanionChoice(mem({ [on.COMPANION_STORAGE_KEY]: 'u-' + 'b'.repeat(26) }), 'maya', ['u-' + 'b'.repeat(26)]), 'u-' + 'b'.repeat(26), 'the owner\'s own companion, remembered, is kept')
  for (const pick of ['felix', 'bob', 'maya']) { const storage = mem(); eq(on.writeCompanionChoice(storage, pick, 'maya'), true, `${pick} can be chosen and remembered`); eq(storage.getItem(on.COMPANION_STORAGE_KEY), pick, `... and is stored (${pick})`) }
  eq(on.companionName('maya'), 'Maya', 'her name in the call')
  // off: the base's, over a grid
  const baseSrc = baseSource(VOICE)
  for (const [label, env] of OFF_ENVS) {
    const head = ui(env), old = baseSrc === null ? null : load(VOICE, env, { [VOICE]: baseSrc })
    eq(head.STUDIO_VOICE_COMPANION, 'felix', `off (${label}): the default companion is Felix`)
    eq(head.companionNameFrom(undefined), 'felix', `off (${label}): companionNameFrom(undefined) is Felix`)
    eq(head.DEFAULT_COMPANION, 'felix', `off (${label}): DEFAULT_COMPANION`)
    deepEq(head.companionChoices(head.STUDIO_VOICE_COMPANION), ['felix', 'bob', 'maya'], `off (${label}): the list is Felix, Bob, Maya`)
    if (!old) continue
    for (const value of [undefined, '', 'felix', 'bob', 'maya', 'toy-1', 'BAD NAME', '../x', 'a'.repeat(40), '-x', 5, null, 'u-' + 'a'.repeat(26)]) eq(head.companionNameFrom(value), old.companionNameFrom(value), `off (${label}): companionNameFrom(${String(value).slice(0, 12)}) is the base's`)
    for (const stored of [null, 'felix', 'bob', 'maya', 'x']) for (const fallback of ['felix', 'bob', 'maya']) {
      const seed = stored === null ? {} : { [head.COMPANION_STORAGE_KEY]: stored }
      eq(head.readCompanionChoice(mem(seed), fallback), old.readCompanionChoice(mem(seed), fallback), `off (${label}): readCompanionChoice(${stored}, ${fallback}) is the base's`)
    }
    deepEq(Object.keys(head).sort(), Object.keys(old).sort(), `off (${label}): the same exports as the base`)
  }
  for (const env of [{ NEXT_PUBLIC_STUDIO_VOICE_COMPANION: 'bob' }, { ...SHELL, NEXT_PUBLIC_STUDIO_VOICE_COMPANION: 'bob' }]) eq(ui(env).STUDIO_VOICE_COMPANION, 'bob', 'off: an explicit name is read as before')
  // the lines
  const src = VOICE in o ? o[VOICE] : read(VOICE)
  match(src, /export const DEFAULT_COMPANION = 'felix'\n/, 'DEFAULT_COMPANION stays the line it was')
  match(src, /const chatV2CompanionDefault = \(\): string => \(process\.env\.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' && process\.env\.NEXT_PUBLIC_STUDIO_CHAT_V2 === 'true' \? 'maya' : DEFAULT_COMPANION\) \/\/ CHAT-V2-MID-D/, 'the switch is read as K reads it (the shell and the exact "true"), as literal env reads Next can inline')
  eq(/\? '([a-z]+)' : DEFAULT_COMPANION/.exec(src)?.[1], load(LIB, ON).MID_D_CALL_DEFAULT, 'the lib\'s documented default is the one the voice lib uses')
  match(src, /export function companionNameFrom\(value: string \| undefined\): string \{\n {2}if \(!\(typeof value === 'string' && \/\^\[a-z0-9\]\[a-z0-9-\]\{0,31\}\$\/\.test\(value\)\)\) return chatV2CompanionDefault\(\) \/\/ CHAT-V2-MID-D/, 'one added line at the head of companionNameFrom')
}

// ================================================================ 6. the CSS
function parseCss(src, media = null, out = []) {
  let i = 0
  while (i < src.length) {
    const open = src.indexOf('{', i); if (open < 0) break
    const sel = src.slice(i, open).trim()
    let depth = 1, j = open + 1
    while (j < src.length && depth) { if (src[j] === '{') depth++; else if (src[j] === '}') depth--; j++ }
    const body = src.slice(open + 1, j - 1)
    if (sel.startsWith('@media')) parseCss(body, sel, out)
    else if (!sel.startsWith('@keyframes')) out.push({ sel, body, media })
    i = j
  }
  return out
}
const splitSelectors = sel => { const out = []; let depth = 0, cur = ''; for (const ch of sel) { if (ch === '(') depth++; if (ch === ')') depth--; if (ch === ',' && depth === 0) { out.push(cur.trim()); cur = '' } else cur += ch } if (cur.trim()) out.push(cur.trim()); return out }
const decl = (rule, prop) => { const m = new RegExp(`(?:^|[;{\\s])${prop.replace(/-/g, '\\-')}\\s*:\\s*([^;]+)`).exec(rule.body); return m ? m[1].trim() : null }
const lin = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }
const lum = hex => { const n = parseInt(hex.slice(1), 16); return 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255) }
const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }
function cssSuite(text) {
  const css = text.replace(/\/\*[\s\S]*?\*\//g, '')
  const rules = parseCss(css)
  const rule = (sel, media = null) => rules.find(r => r.sel === sel && r.media === media)
  ok(rules.length > 20, 'the stylesheet parsed')
  for (const r of rules) for (const s of splitSelectors(r.sel)) ok(/data-studio-chat-v2-/.test(s) || s === '@font-face', `scoped to the switch's markers: ${s}`) // CHAT-V2-FIX-M (PK-2012-P slice M, F11): the one @font-face of the heading's face names no element
  nomatch(css, /\b(gray|grey|black)\b|#000\b|#000000|#808080|slate-|purple|violet/i, 'no grey or black, no old purple')
  const light = rule('[data-studio-chat-v2-welcome]'), dark = rule('.dark [data-studio-chat-v2-welcome]')
  ok(light && dark, 'a light block and a dark block of tokens')
  for (const [v, value] of [['--cv2-ink', '#1d3236'], ['--cv2-mute', '#56676a'], ['--cv2-teal', '#2f6f72'], ['--cv2-teal2', '#418587'], ['--cv2-sage', '#e8f0ed'], ['--cv2-mint', '#eaf2f0'], ['--cv2-line', '#dbe4e1'], ['--cv2-card', '#ffffff'], ['--cv2-soft', '#f6f8f7']]) eq(decl(light, v), value, `the Deckster palette (K's values, the page's muted): ${v}`)
  for (const [v, value] of [['--cv2-ink', '#e6eeec'], ['--cv2-mute', '#a3b3b0'], ['--cv2-teal', '#7cc3c5'], ['--cv2-line', '#2e3a38'], ['--cv2-card', '#222d30'], ['--cv2-soft', '#1b2221'], ['--cv2-ring', '#1b2426']]) eq(decl(dark, v), value, `dark: ${v}`)
  // the head
  const head = rule('[data-studio-v4-shell="true"] section[data-studio-director-welcome][data-studio-chat-v2-welcome]')
  eq(decl(head, 'display'), 'flex', 'the head is a centred column'); eq(decl(head, 'align-items'), 'center', 'centred'); eq(decl(head, 'text-align'), 'center', 'text centred'); eq(decl(head, 'gap'), '10px', 'gap 10 px')
  eq(decl(head, 'padding'), '10px 0 2px', 'padding as the design')
  const box = rule('[data-studio-chat-v2-welcome-photo]'); eq(decl(box, 'width'), '44px', 'the photo\'s box is 44 px'); eq(decl(box, 'height'), '44px', '44 px high')
  const photo = rule('[data-studio-chat-v2-welcome-photo] > img')
  eq(decl(photo, 'width'), '44px', 'Maya\'s photo 44 px'); eq(decl(photo, 'height'), '44px', '44 px'); eq(decl(photo, 'border-radius'), '999px', 'round')
  eq(decl(photo, 'box-shadow'), '0 0 0 2px var(--cv2-ring), 0 0 0 3px var(--cv2-teal2)', 'a ring of the panel colour, then a teal ring')
  const heading = rule('[data-studio-chat-v2-welcome-heading]')
  match(decl(heading, 'font'), /^400 clamp\(28px, 6\.4vw, 34px\)\/1\.12 "Instrument Serif", Georgia/, 'the heading: Instrument Serif 400, 28 to 34 px (PK-2012-P F11, which replaces PK-2012-L2\'s 28 px)') // CHAT-V2-FIX-M (PK-2012-P slice M)
  eq(decl(rule('[data-studio-chat-v2-welcome-help]'), 'font-size'), '13.5px', 'the line of help 13.5 px')
  eq(decl(rule('[data-studio-chat-v2-welcome-eyebrow]'), 'font-size'), '12px', 'the eyebrow 12 px')
  // the starters
  const card = rule('[data-studio-chat-v2-starter]')
  eq(decl(card, 'border'), '1px solid var(--cv2-line)', 'a fine outline'); eq(decl(card, 'border-radius'), '12px', 'radius 12'); eq(decl(card, 'padding'), '9px 12px', 'padding 9/12'); eq(decl(card, 'font-size'), '13.5px', '13.5 px')
  eq(decl(card, 'grid-template-columns'), '20px minmax(0, 1fr)', 'a 20 px icon column'); eq(decl(card, 'background'), 'var(--cv2-card)', 'card colour')
  ok(parseInt(decl(card, 'min-height'), 10) >= 44, 'a touch target of at least 44 px')
  eq(decl(rule('[data-studio-chat-v2-starter] > small'), 'font-size'), '12px', 'the line under the label 12 px')
  eq(decl(rule('[data-studio-chat-v2-starter] > small'), 'color'), 'var(--cv2-mute)', 'muted')
  eq(decl(rule('[data-studio-chat-v2-starter]:focus-visible'), 'outline'), '2px solid var(--cv2-teal2)', 'a visible focus ring')
  const hover = rule('[data-studio-chat-v2-starter]:hover:not(:disabled)')
  ok(hover && decl(hover, 'border-color') === 'var(--cv2-teal2)' && decl(card, 'border') !== null, 'hover only adds a teal outline to a card that already has one: nothing is hover-only')
  eq(decl(rule('[data-studio-chat-v2-starter]:disabled'), 'cursor'), 'default', 'waiting starters look waiting')
  eq(decl(rule('[data-studio-chat-v2-welcome-hint]'), 'font-size'), '12px', 'the hint 12 px')
  const reduced = rules.find(r => r.media && /prefers-reduced-motion: reduce/.test(r.media) && r.sel === '[data-studio-chat-v2-starter]')
  ok(reduced && decl(reduced, 'transition') === 'none', 'reduced motion: no transition')
  nomatch(css, /animation|@keyframes/, 'nothing animated')
  // contrast: every text/background pair in both themes (the tokens as written above)
  const tok = (block, v) => decl(block, v)
  for (const [theme, block, pageBg] of [['light', light, '#ffffff'], ['dark', dark, tok(dark, '--cv2-ring')]]) {
    const ink = tok(block, '--cv2-ink'), mute = tok(block, '--cv2-mute'), card = tok(block, '--cv2-card'), soft = tok(block, '--cv2-soft'), mint = tok(block, '--cv2-mint')
    for (const [what, fg, bg] of [['label on a card', ink, card], ['line on a card', mute, card], ['waiting starter', mute, soft], ['label on a hovered card', ink, mint], ['line on a hovered card', mute, mint], ['heading on the thread', ink, pageBg], ['help on the thread', mute, pageBg], ['hint on the thread', mute, pageBg]])
      ok(contrast(fg, bg) >= 4.5, `${theme}: ${what} is at least 4.5:1 (${contrast(fg, bg).toFixed(2)})`)
  }
}

// ================================================================ run
markerSuite()
libSuite()
viewSuite()
offSuite()
voiceSuite()
cssSuite(read(CSS))
// the registry and the package script
{
  const registry = await import('./studio-later-changes.mjs')
  ok(registry.LATER_STRIPS.includes(stripChatV2MidD), 'the strip is registered for the older pins')
  for (const rel of CHAT_V2_MID_D_SCOPE_FILES) ok(registry.LATER_CHANGE_FILES.has(rel), `the registry names ${rel}`)
  ok(CHAT_V2_MID_D_NEW_FILES.every(rel => fs.existsSync(path.join(repoRoot, rel))), 'every new file exists')
  const text = stripChatV2MidC(REGISTRY, read(REGISTRY)) // CHAT-V2-MID-C (PK-2012-L slice C): slice C's two registry lines come out first
  eq(text.split('\n').filter(line => /studio-chat-v2-mid-d-strip\.mjs/.test(line) && /LATER-CHANGE: DECK-1, PK-2012-L slice D/.test(line)).length, 2, 'one line in each of the two lists, tagged')
  if (haveBase) eq(stripChatV2MidD(REGISTRY, stripChatV2MidB(REGISTRY, text)), baseSource(REGISTRY), 'the registry is the base (uat with PK-2012-K) once this slice\'s two lines come out') // CHAT-V2-MID-B (PK-2012-L slice B): slice B's two registry lines come out first
  match(read('package.json'), /"test:studio-chat-v2-mid-d": "node scripts\/test-studio-chat-v2-mid-d\.mjs"/, 'the package script')
  nomatch(text, /\(NEXT_PUBLIC_STUDIO_CHAT_V2_MID/, 'no flag of its own: the switch is K\'s')
  for (const rel of [LIB, VIEW]) nomatch(read(rel), /process\.env/, `${rel} reads no env itself: the switch is studioChatV2On()`)
  match(read('lib/studio-chat-v2.ts'), /export const studioChatV2On = \(\): boolean => process\.env\.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' && STUDIO_CHAT_V2/, 'the switch the welcome calls is K\'s, exact "true" inside the shell')
}

// ================================================================ 8. mutants
let killed = 0
const killedBy = (suite, overrides) => { counting = false; try { suite(overrides); return false } catch { return true } finally { counting = true } }
const mutants = [
  // the words and rules
  [LIB, "heading: 'What are we making?'", "heading: 'What story are we telling today?'", 'the old first-run heading', libSuite],
  [LIB, "help: \"Tell me the topic, who it's for and what they should take away.\"", "help: 'Bring an idea, who it is for, and what you want them to take away.'", 'the old line of help', libSuite],
  [LIB, "idleHint: 'A starter puts an editable draft in the box. Nothing is sent until you press Send.'", "idleHint: 'Choose a starter to add an editable draft below.'", 'the old idle hint', libSuite],
  [LIB, "busyHint: 'Maya is working.", "busyHint: 'Director is working.", 'the busy hint says Director', libSuite],
  [LIB, "continuingHelp: 'Name the slide or section, and the message you want to improve.'", "continuingHelp: 'Describe your next change in chat.'", 'the old open-deck line', libSuite],
  [LIB, "${count === 1 ? 'slide' : 'slides'}", "${'slides'}", 'one slides', libSuite],
  [LIB, "if (input.busy) return MID_D_WORDS.busyHint", "if (false) return MID_D_WORDS.busyHint", 'busy ignored', libSuite],
  [LIB, "return input.kind === 'continuing' ? null : MID_D_WORDS.idleHint", "return MID_D_WORDS.idleHint", 'an idle line on an open deck', libSuite],
  [LIB, "if (input.continuing) return 'continuing'", "if (input.firstRun) return 'first-run'", 'first run wins over an open deck', libSuite],
  [LIB, "pitch: 'Lightbulb'", "pitch: 'AlignLeft'", 'the wrong icon', libSuite],
  [LIB, "MID_D_CALL_DEFAULT = 'maya'", "MID_D_CALL_DEFAULT = 'felix'", 'the documented call default is Felix', libSuite],
  [LIB, 'count === null ? MID_D_WORDS.presentation :', 'false ? MID_D_WORDS.presentation :', 'a count invented', libSuite],
  // the drawn welcome
  [VIEW, 'if (kind === "first-run") return <FirstRunHead widthProps={widthProps} />', 'if (false) return <FirstRunHead widthProps={widthProps} />', 'the first-run head draws the whole welcome', viewSuite],
  [VIEW, 'disabled={busy}', 'disabled={false}', 'starters not disabled while busy', viewSuite],
  [VIEW, 'onClick={() => { if (!busy) onDraftPrompt(prompt) }}', 'onClick={() => { onDraftPrompt(prompt) }}', 'a waiting starter fires', viewSuite],
  [VIEW, '<div role="heading" aria-level={2} data-studio-chat-v2-welcome-heading="true">', '<h2 data-studio-chat-v2-welcome-heading="true">', 'an h2 again', viewSuite],
  [VIEW, 'width={44} height={44} decoding="async"', 'width={38} height={38} decoding="async"', 'a 38 px photo', viewSuite],
  [VIEW, 'alt="" width={44}', 'alt="Maya" width={44}', 'a photo that is read out twice', viewSuite],
  [VIEW, '<section data-studio-director-welcome="true" data-studio-first-run="true" data-studio-chat-v2-welcome="first-run"', '<section data-studio-director-welcome="true" data-studio-chat-v2-welcome="first-run"', 'the first-run layout marker lost', viewSuite],
  [VIEW, '<section data-studio-first-run-starters="true" data-studio-chat-v2-welcome="starters"', '<section data-studio-chat-v2-welcome="starters"', 'the starters\' layout marker lost', viewSuite],
  [VIEW, '          <Hint text={midDHint({ busy, kind: "first-run" })} />\n        </>\n      )}\n      {children}', '          <Hint text={midDHint({ busy, kind: "first-run" })} />\n        </>\n      )}', 'the stage actions dropped', viewSuite],
  [VIEW, '{onDraftPrompt && (\n        <>\n          <Starters starters={continuing ?', '{true && (\n        <>\n          <Starters starters={continuing ?', 'starters drawn without a handler', viewSuite],
  [VIEW, '<Layers size={13} strokeWidth={1.8} aria-hidden="true" />', '<AlignLeft size={13} strokeWidth={1.8} aria-hidden="true" />', 'the wrong eyebrow icon', viewSuite],
  [VIEW, "{connectionState && <p data-studio-chat-v2-welcome-connection", "{false && <p data-studio-chat-v2-welcome-connection", 'the connection state lost', viewSuite],
  [VIEW, '{continuing ? MID_D_WORDS.continuingHeading : MID_D_WORDS.heading}', '{MID_D_WORDS.heading}', 'an open deck with the first-visit heading', viewSuite],
  [VIEW, 'starters={continuing ? continuationStarters : starters}', 'starters={starters}', 'an open deck with the first-visit starters', viewSuite],
  [VIEW, ') : <Photo />}', ') : null}', 'no photo on a first visit', viewSuite],
  // the old file: wired only through the switch
  [WELCOME, 'if (studioChatV2On()) return <StudioChatV2Welcome', 'if (true) return <StudioChatV2Welcome', 'the welcome ignores the switch', offSuite],
  [WELCOME, 'if (studioChatV2On()) return <StudioChatV2FirstRunStarters', 'if (true) return <StudioChatV2FirstRunStarters', 'the starters ignore the switch', offSuite],
  [WELCOME, 'starters={STARTERS} continuationStarters={CONTINUATION_STARTERS}', 'starters={CONTINUATION_STARTERS} continuationStarters={STARTERS}', 'the two starter sets crossed', viewSuite],
  [WELCOME, 'widthProps={studioWelcomeWidthProps(WELCOME_WIDTH_560)}', 'widthProps={{}}', 'the width marker not passed', viewSuite],
  [WELCOME, 'connectionLabels={CONNECTION_LABELS}', 'connectionLabels={{}}', 'the connection words not passed', viewSuite],
  [WELCOME, 'import { studioChatV2On } from "@/lib/studio-chat-v2" // CHAT-V2-MID-D\n', 'import { studioChatV2On } from "@/lib/studio-chat-v2"\n', 'an unmarked import', markerSuite],
  [WELCOME, 'if (studioChatV2On()) return <StudioChatV2FirstRunStarters onDraftPrompt={onDraftPrompt} busy={busy} starters={STARTERS}>{children}</StudioChatV2FirstRunStarters> // CHAT-V2-MID-D', 'if (studioChatV2On()) return <StudioChatV2FirstRunStarters onDraftPrompt={onDraftPrompt} busy={busy} starters={STARTERS}>{children}</StudioChatV2FirstRunStarters>', 'an unmarked early return', markerSuite],
  [WELCOME, '<h2>{continuing ? "What would you like to change?" : "What are we making?"}</h2>', '<h2>{continuing ? "What would you like to change?" : "What are we making today?"}</h2>', 'a base line edited', markerSuite],
  [CHAT_V2_MID_D_K_STRIP, String.raw`.replace(/^.*import\('\.\/studio-chat-v2-mid-[a-d]-strip\.mjs'\).*\/\/ LATER-CHANGE: DECK-1, PK-2012-L slice [A-D]\b.*\n/gm, '')`, '', "K's strip no longer takes the later slices' registry lines out", markerSuite],
  [CHAT_V2_MID_D_K_STRIP, String.raw`PK-2012-L slice [A-D]\b.*\n/gm`, String.raw`PK-2012-L slice [A-C]\b.*\n/gm`, "K's strip forgets slice D", markerSuite],
  // U16
  [VOICE, "? 'maya' : DEFAULT_COMPANION) // CHAT-V2-MID-D", "? 'felix' : DEFAULT_COMPANION) // CHAT-V2-MID-D", 'the switch\'s default is Felix', voiceSuite],
  [VOICE, "process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' && process.env.NEXT_PUBLIC_STUDIO_CHAT_V2 === 'true' ? 'maya'", "process.env.NEXT_PUBLIC_STUDIO_CHAT_V2 === 'true' ? 'maya'", 'Maya outside the Studio shell', voiceSuite],
  [VOICE, "process.env.NEXT_PUBLIC_STUDIO_CHAT_V2 === 'true' ? 'maya'", "process.env.NEXT_PUBLIC_STUDIO_CHAT_V2 !== 'false' ? 'maya'", 'the switch read loosely', voiceSuite],
  [VOICE, "  if (!(typeof value === 'string' && /^[a-z0-9][a-z0-9-]{0,31}$/.test(value))) return chatV2CompanionDefault() // CHAT-V2-MID-D", "  return chatV2CompanionDefault() // CHAT-V2-MID-D", 'an explicit pack name ignored with the switch on', voiceSuite],
  [VOICE, "export const DEFAULT_COMPANION = 'felix'\n", "export const DEFAULT_COMPANION = 'maya'\n", 'the old default changed for everyone', voiceSuite],
  [VOICE, "export const COMPANION_CHOICES: readonly string[] = ['felix', 'bob', 'maya']", "export const COMPANION_CHOICES: readonly string[] = ['maya']", 'Felix and Bob no longer selectable', voiceSuite],
  [VOICE, "const chatV2CompanionDefault = (): string => (process.env", "const chatV2CompanionDefault = (): string => (process.env.NEXT_PUBLIC_STUDIO_V4_SHELL && process.env", 'the shell read loosely', voiceSuite],
]
for (const [file, from, to, name, suite] of mutants) {
  if (/base line edited/.test(name) && !haveBase) { console.log(`(no base commit in this clone: the mutant "${name}" is skipped)`); continue }
  if (suite === offSuite && !haveBase) { console.log(`(no base commit in this clone: the mutant "${name}" is skipped)`); continue }
  const source = read(file)
  ok(source.includes(from), `mutant "${name}": the text it replaces exists in ${file}`)
  ok(killedBy(suite, { [file]: source.replace(from, () => to) }), `mutant "${name}" is caught`); killed++
}
const cssMutants = [
  ['--cv2-mute: #56676a;', '--cv2-mute: #8a9a97;', 'muted text too pale (below 4.5:1)'],
  ['--cv2-teal: #2f6f72;', '--cv2-teal: #3b82f6;', 'off-palette teal'],
  ['{ display: block; flex: none; width: 44px; height: 44px; }', '{ display: block; flex: none; width: 40px; height: 40px; }', 'a smaller photo box'],
  ['display: block; width: 44px; height: 44px; border-radius: 999px;', 'display: block; width: 36px; height: 36px; border-radius: 999px;', 'a 36 px photo'],
  ['font: 400 clamp(28px, 6.4vw, 34px)/1.12 "Instrument Serif"', 'font: 400 16px/1.12 "Instrument Serif"', 'a small heading'], // CHAT-V2-FIX-M (PK-2012-P slice M)
  ['min-height: 48px;', 'min-height: 30px;', 'starters below the touch size'],
  ['[data-studio-chat-v2-starter]:focus-visible { outline: 2px solid var(--cv2-teal2); outline-offset: 2px; }', '[data-studio-chat-v2-starter]:focus-visible { outline: none; }', 'no focus ring'],
  ['[data-studio-chat-v2-starter] > small { grid-column: 2; grid-row: 2; min-width: 0; font-size: 12px;', '[data-studio-chat-v2-starter] > small { grid-column: 2; grid-row: 2; min-width: 0; font-size: 10px;', 'a 10 px line under the label'],
  ['border: 1px solid var(--cv2-line); border-radius: 12px; background: var(--cv2-card);', 'border: 1px solid var(--cv2-line); border-radius: 4px; background: var(--cv2-card);', 'card radius 4'],
  ['--cv2-soft: #1b2221;', '--cv2-soft: #c8d6d3;', 'a pale waiting card in dark mode'],
  ['[data-studio-chat-v2-welcome-photo] > img {', 'img {', 'an unscoped selector'],
  ['  [data-studio-chat-v2-starter] { transition: none; }', '  [data-studio-chat-v2-starter] { transition: all 2s; }', 'motion kept under reduced motion'],
  ['color: var(--cv2-mute); }\n[data-studio-chat-v2-welcome-connection]', 'color: purple; }\n[data-studio-chat-v2-welcome-connection]', 'a purple hint'],
]
const css = read(CSS)
for (const [from, to, name] of cssMutants) {
  ok(css.includes(from), `css mutant "${name}": the text it replaces exists`)
  ok(killedBy(cssSuite, css.replace(from, () => to)), `css mutant "${name}" is caught`); killed++
}

console.log(`studio chat v2 mid d: ok (${checks} checks, ${killed} mutants caught)`)
