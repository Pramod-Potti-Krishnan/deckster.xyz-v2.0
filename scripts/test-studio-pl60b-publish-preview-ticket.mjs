// PL-60b STUDIO-PL60B-PUBLISH-PREVIEW-TICKET (ARCH-PLATFORM card, Wave 2 Card 1): the Publish preview's view-only frame (AUDIT P-29: NEXT_PUBLIC_STUDIO_INVENTORY_FALLBACK, default off) was the one Layout frame PL-60 left on its exclusion
// list: a bare <iframe>, and a direct, unauthenticated presentation GET that Layout refuses (401) once its auth is on. Behind the flag PL-60 already added, NEXT_PUBLIC_STUDIO_LAYOUT_TICKET_ENABLED (exact "true", default off; no new env var),
// the frame is a ViewTicketedIframe (a VIEW ticket, never edit), the hook makes no direct read, and the person never sees an empty box: a placeholder until the ticketed frame has loaded, the preview's own "unavailable" state on a refusal.
//   node scripts/test-studio-pl60b-publish-preview-ticket.mjs      (plain node, offline: the REAL hook, frame and ViewTicketedIframe transpiled and run; fetch, timers, document and the toast are fakes; React is real for the markup checks and a
//   small hook runner drives the state checks. The Publish preview component itself is not loaded here: its PreviewFallback is a stub, and the click-through harness renders the real one.) Mutants change the sources in memory only.
// Proves: FLAG OFF the frame is byte for byte the bare iframe it was (same markup, same attribute order, no handlers, no placeholder) and the hook still reads the presentation once and returns exactly { src }; FLAG ON the hook makes no Layout
// request, returns the approved view-only URL (plus the key), the frame asks scope=view (never edit), shows the loading placeholder until the frame has loaded THIS src, a refused ticket or an unapproved origin shows "unavailable" (no empty
// box, no toast, one safe-origin warning, no retry), a transient failure retries and keeps loading, and a changed src starts again; plus the strip module, the registry, the file fence and 16 mutants.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'
import { stripStudioRow5BrowserTicket } from './studio-row5-browser-ticket-strip.mjs' // LATER-CHANGES: registry read (ROW5-BROWSER-TICKET)

const repoRoot = path.resolve(new URL('..', import.meta.url).pathname)
const nodeRequire = createRequire(path.join(repoRoot, 'package.json'))
const ts = nodeRequire('typescript')
const React = nodeRequire('react')
const { renderToStaticMarkup } = nodeRequire('react-dom/server')
const FRAME = 'components/studio-publish-preview-frame.tsx', HOST = 'components/studio-publish-preview.tsx', FRAME_HOOK = 'hooks/use-studio-publish-preview-frame.ts'
const WRAP = 'components/layout-viewer-ticketed-iframe.tsx', CENSUS = 'scripts/test-studio-pl60-view-tickets.mjs', AUDIT = 'scripts/test-studio-audit-previews.mjs'
const STRIP_FILE = 'scripts/studio-pl60b-publish-preview-ticket-strip.mjs', THIS_FILE = 'scripts/test-studio-pl60b-publish-preview-ticket.mjs', REGISTRY_FILE = 'scripts/studio-later-changes.mjs'
const real = rel => fs.readFileSync(path.join(repoRoot, rel), 'utf8')
let checks = 0
const check = (name, fn) => { checks++; const r = fn(); return r && typeof r.then === 'function' ? r.then(() => console.log(`PASS ${name}`)) : (console.log(`PASS ${name}`), r) }

// ---------------------------------------------------------------------------------------------------------- the world (as PL-60's test): stubs, loader, fake clock, a tiny hook runner
const env = {}
const state = { fetches: [], reply: { status: 200, body: '{}' }, replies: [], toasts: [], warns: [], posted: [], frameSrc: null }
class FakeRes { constructor({ status, body }) { this.status = status; this.ok = status >= 200 && status < 300; this._body = body } async json() { return JSON.parse(this._body) } }
const fakeFetch = async (url, init) => { state.fetches.push({ url: String(url), init }); const r = state.replies.length ? state.replies.shift() : state.reply; if (r instanceof Error) throw r; return new FakeRes(r) }
let curRunner = null
const policyModule = (() => { const m = { exports: {} }; new Function('module', 'exports', ts.transpileModule(real('lib/layout-viewer-url-policy.ts'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText)(m, m.exports); return m.exports })()
const LAYOUT_POLICY = policyModule.createLayoutViewerUrlPolicy('https://layout.test')
const NO_ORIGIN_POLICY = policyModule.createLayoutViewerUrlPolicy('')
/** The host's PreviewFallback, as a stub with an identity the checks can compare, drawing a marker the markup checks can see. */
function PreviewFallback(props) { return React.createElement('div', { className: 'studio-publish-preview-fallback', 'data-loading': String(props.loading) }) }
const stubsFor = policy => ({ '@/hooks/use-toast': { toast: t => state.toasts.push(t) }, '@/lib/layout-service-client': { LAYOUT_VIEWER_URL_POLICY: policy, getLayoutServiceUrl: () => 'https://layout.test' }, '@/components/studio-publish-preview': { PreviewFallback } })
const sourceOf = (rel, overrides) => (rel in overrides ? overrides[rel] : real(rel))
function load(rel, overrides = {}, { realReact = false, policy = LAYOUT_POLICY } = {}) {
  const cache = new Map()
  const stubs = { ...stubsFor(policy), ...(realReact ? {} : { react: { useState: i => curRunner.useState(i), useEffect: (f, d) => curRunner.useEffect(f, d), useRef: i => curRunner.useRef(i), forwardRef: fn => ({ render: fn }) } }) }
  const get = r => {
    if (cache.has(r)) return cache.get(r).exports
    const module = { exports: {} }; cache.set(r, module)
    const code = ts.transpileModule(sourceOf(r, overrides), { fileName: r, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText
    const req = spec => spec in stubs ? stubs[spec] : spec.startsWith('@/') ? get(`${spec.slice(2)}${fs.existsSync(path.join(repoRoot, `${spec.slice(2)}.tsx`)) ? '.tsx' : '.ts'}`) : nodeRequire(spec)
    new Function('module', 'exports', 'require', 'process', code)(module, module.exports, req, { env })
    return module.exports
  }
  return get(rel)
}
const settle = async () => { for (let i = 0; i < 12; i++) await new Promise(r => setImmediate(r)) }
function fakeClock() {
  let now = 0, seq = 0; const timers = new Map()
  return { setTimeout: (fn, ms) => { const id = ++seq; timers.set(id, { at: now + ms, fn }); return id }, clearTimeout: id => { timers.delete(id) }, pending: () => [...timers.values()].map(t => t.at - now).sort((a, b) => a - b),
    async tick(ms) { const end = now + ms; for (;;) { const next = [...timers.entries()].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0]; if (!next) break; now = next[1].at; timers.delete(next[0]); next[1].fn(); await settle() } now = end } }
}
function createRunner(callFn) {
  const slots = []; let idx = 0, dirty = false, effects = [], value
  const runner = {
    useState(init) { const i = idx++; if (!(i in slots)) slots[i] = { v: typeof init === 'function' ? init() : init }; const slot = slots[i]; return [slot.v, nv => { const next = typeof nv === 'function' ? nv(slot.v) : nv; if (!Object.is(next, slot.v)) { slot.v = next; dirty = true } }] },
    useRef(init) { const i = idx++; if (!(i in slots)) slots[i] = { v: { current: init } }; return slots[i].v },
    useEffect(fn, deps) { const i = idx++; const prev = slots[i]; const changed = !prev || !deps || deps.length !== prev.deps.length || deps.some((d, k) => !Object.is(d, prev.deps[k])); if (!changed) return; const holder = { deps, cleanup: prev ? prev.cleanup : undefined }; slots[i] = holder; effects.push(() => { if (holder.cleanup) holder.cleanup(); holder.cleanup = fn() }) },
  }
  const render = () => { const outer = curRunner; for (let n = 0; n < 20; n++) { curRunner = runner; idx = 0; dirty = false; effects = []; value = callFn(); for (const e of effects) e(); curRunner = outer; if (!dirty) break } return value }
  return { render, get: () => { if (dirty) render(); return value }, unmount: () => { for (const s of slots) if (s && typeof s.cleanup === 'function') s.cleanup() } }
}
const clone = x => JSON.parse(JSON.stringify(x))
const resetState = () => { state.fetches = []; state.reply = { status: 200, body: '{}' }; state.replies = []; state.toasts = []; state.warns = []; state.posted = []; state.frameSrc = null }
const ticketReply = (ticket, expires_in = 600) => ({ status: 200, body: JSON.stringify({ ticket, expires_in, url: `/p/deck-1?t=${ticket}` }) })
async function withFakes(fn) {
  resetState()
  const clock = fakeClock(), saved = { fetch: globalThis.fetch, setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout, document: globalThis.document }, savedWarn = console.warn
  console.warn = (...a) => { state.warns.push(a.join(' ')) }
  globalThis.fetch = fakeFetch; globalThis.setTimeout = clock.setTimeout; globalThis.clearTimeout = clock.clearTimeout
  globalThis.document = { querySelectorAll: sel => (sel === 'iframe' ? [{ getAttribute: n => (n === 'src' ? state.frameSrc : null), contentWindow: { postMessage: (m, o) => state.posted.push([clone(m), o]) } }] : []) }
  const rejections = [], onRejection = e => rejections.push(e); process.on('unhandledRejection', onRejection)
  try { const out = await fn({ clock }); await settle(); if (rejections.length) throw rejections[0]; return out }
  finally { process.off('unhandledRejection', onRejection); console.warn = savedWarn; Object.assign(globalThis, saved); if (saved.document === undefined) delete globalThis.document }
}
const setFlags = ({ ticket, inventory }) => { env.NEXT_PUBLIC_STUDIO_LAYOUT_TICKET_ENABLED = ticket ? 'true' : undefined; env.NEXT_PUBLIC_STUDIO_INVENTORY_FALLBACK = inventory ? 'true' : undefined }

// ---------------------------------------------------------------------------------------------------------- the pieces the suites share
const SRC_A = 'https://layout.test/p/deck-1?viewOnly=true#/0', SRC_A_TICKETED = 'https://layout.test/p/deck-1?viewOnly=true&t=tk1#/0', SRC_B = 'https://layout.test/p/deck-2?viewOnly=true#/0'
const FRAME_KEYS = ['src', 'title', 'aria-hidden', 'tabIndex', 'loading', 'style'] // the bare iframe's props, in its order
const SOURCE = { sessionId: 's1', ownerSessionId: 's1', finalPresentationId: 'deck-1' }
const UNAVAILABLE = { status: 'unavailable' }
const scopeOf = url => new URL(url, 'https://studio.test').searchParams.getAll('scope')
const ticketFetches = () => state.fetches.filter(f => /\/api\/presentations\/[^/]+\/viewer-ticket\?scope=/.test(f.url))
const layoutFetches = () => state.fetches.filter(f => f.url.startsWith('https://layout.test/')) // any browser call straight to Layout
/** The element of the frame's tree that is the (stubbed) ViewTicketedIframe, or null: the tree is the div, or the fallback when the frame gave up. */
const wrapperEl = tree => (tree && tree.type === 'div' ? tree.props.children[0] : null)
const placeholderOf = tree => (tree && tree.type === 'div' ? tree.props.children[1] : null)
const isFallback = (node, loading) => !!node && node.type === PreviewFallback && node.props.loading === loading
/**
 * The REAL frame with the REAL ViewTicketedIframe (and ticket hook), composed by two runners: the frame's tree, and the wrapper rendered from the element the frame returned (a fresh wrapper each time the frame draws it,
 * as React mounts it again after the frame had given up). `pump` renders both until they settle.
 */
function mountFrame(overrides, { src = SRC_A, policy = LAYOUT_POLICY } = {}) {
  const mod = load(FRAME, overrides, { policy }), handle = { src }
  const frameRunner = createRunner(() => mod.PublishPreviewFrame({ src: handle.src }))
  let wrapRunner = null
  const makeWrapRunner = () => createRunner(() => { const el = wrapperEl(frameRunner.get()); return el ? el.type.render(el.props, null) : null })
  const step = () => { // one synchronous render of both runners (no waiting: what is drawn at this very moment)
    const tree = frameRunner.get(), el = wrapperEl(tree)
    if (!el && wrapRunner) { wrapRunner.unmount(); wrapRunner = null }
    if (el && !wrapRunner) wrapRunner = makeWrapRunner()
    if (wrapRunner) wrapRunner.render()
  }
  const handleApi = {
    handle,
    step,
    async pump() { for (let i = 0; i < 5; i++) { step(); await settle() } },
    tree: () => frameRunner.get(),
    iframe: () => (wrapRunner ? wrapRunner.get() : null),
    wrapperProps: () => wrapperEl(frameRunner.get())?.props,
    setSrc(next) { handle.src = next; frameRunner.render() },
    unmount() { frameRunner.unmount(); if (wrapRunner) wrapRunner.unmount() },
  }
  frameRunner.render()
  return handleApi
}
const renderHook = (overrides, preview = UNAVAILABLE, { policy = LAYOUT_POLICY, source = SOURCE } = {}) => { const mod = load(FRAME_HOOK, overrides, { policy }); return createRunner(() => mod.useStudioPublishPreviewFrame('s1', source, preview)) }

// ---------------------------------------------------------------------------------------------------------- the suites, as functions of in-memory overrides (so the mutants reuse them)
const SUITE = {
  /** FLAG OFF: the frame is byte for byte the bare iframe it was, at the Publish preview's own props, in the same attribute order; no handler, no placeholder. */
  async flagOffIdentity(overrides) {
    setFlags({ ticket: false, inventory: true })
    const Frame = load(FRAME, overrides, { realReact: true }).PublishPreviewFrame
    const bare = src => React.createElement('div', { className: 'studio-publish-preview-image', 'data-preview-status': 'frame' }, React.createElement('iframe', { src, title: 'First slide of the current Final deck (view only)', 'aria-hidden': 'true', tabIndex: -1, loading: 'lazy', style: { width: '100%', height: '100%', border: 0, pointerEvents: 'none' } }))
    for (const src of [SRC_A, SRC_B, 'https://layout.test/p/deck-1']) assert.equal(renderToStaticMarkup(React.createElement(Frame, { src })), renderToStaticMarkup(bare(src)), `flag off: the markup is the bare iframe's (${src})`)
    const m = mountFrame(overrides); await m.pump()
    const el = m.iframe(); assert.ok(el && el.type === 'iframe', 'flag off: the frame is drawn at once, with no ticket to wait for')
    assert.deepEqual(Object.keys(el.props).filter(k => k !== 'ref'), FRAME_KEYS, 'flag off: exactly the bare iframe\'s props, in its order (no onLoad, no onRefused; React 19 lists ref among the props, it is no DOM attribute)')
    assert.equal(el.props.src, SRC_A); assert.equal(placeholderOf(m.tree()), false, 'flag off: no placeholder'); assert.deepEqual(Object.keys(m.wrapperProps()).filter(k => k === 'onLoad' || k === 'onRefused'), [], 'flag off: no handler is handed to the wrapper')
    await settle(); assert.deepEqual(state.fetches, [], 'flag off: no ticket is asked for'); m.unmount()
  },
  /** FLAG OFF, the hook: the base's behaviour (one presentation GET, then exactly { src }); with the inventory flag off nothing at all. */
  async flagOffHook(overrides) {
    setFlags({ ticket: false, inventory: true }); state.reply = { status: 200, body: '{}' }
    const r = renderHook(overrides); r.render(); assert.equal(r.get(), null, 'flag off: nothing until the read answers'); await settle()
    assert.deepEqual(r.get(), { src: SRC_A }, 'flag off: exactly { src }, no key'); assert.deepEqual(state.fetches.map(f => f.url), ['https://layout.test/api/presentations/deck-1'], 'flag off: the one presentation read, as before'); assert.deepEqual(ticketFetches(), []); r.unmount()
    resetState(); state.reply = { status: 404, body: '{}' }; const gone = renderHook(overrides); gone.render(); await settle(); assert.equal(gone.get(), null, 'flag off: a deck this Layout does not have draws no frame'); gone.unmount()
    resetState(); setFlags({ ticket: false, inventory: false }); const off = renderHook(overrides); off.render(); await settle(); assert.equal(off.get(), null); assert.deepEqual(state.fetches, [], 'both flags off: nothing is asked'); off.unmount()
  },
  /** FLAG ON, the hook: no request of its own, the allow-listed view-only URL at once (plus the key), and nothing for an image, a loading preview, another session, or no configured origin. */
  async flagOnHook(overrides, { clock }) {
    setFlags({ ticket: true, inventory: true })
    const r = renderHook(overrides); r.render()
    assert.deepEqual(r.get(), { src: SRC_A, key: JSON.stringify(['s1', 'deck-1']) }, 'flag on: the view-only URL at once, without waiting for a read')
    await settle(); await clock.tick(120_000); assert.deepEqual(state.fetches, [], 'flag on: the hook makes no request at all (no direct Layout GET, no ticket: the frame asks the Studio route)'); assert.deepEqual(layoutFetches(), []); r.unmount()
    for (const preview of [{ status: 'loading' }, { status: 'ready', ownerKey: 'k', thumbnailUrl: 'https://x.test/a.png' }]) { const q = renderHook(overrides, preview); q.render(); assert.equal(q.get(), null, `flag on: no frame for a ${preview.status} preview`); q.unmount() }
    const other = renderHook(overrides, UNAVAILABLE, { source: { ...SOURCE, ownerSessionId: 'someone-else' } }); other.render(); assert.equal(other.get(), null, 'flag on: not for a deck held by another session'); other.unmount()
    const none = renderHook(overrides, UNAVAILABLE, { policy: NO_ORIGIN_POLICY }); none.render(); assert.equal(none.get(), null, 'flag on: no configured Layout origin, no frame'); none.unmount()
    setFlags({ ticket: true, inventory: false }); const inv = renderHook(overrides); inv.render(); assert.equal(inv.get(), null, 'flag on, inventory fallback off: still nothing (its own flag decides whether there is a frame)'); inv.unmount()
    assert.deepEqual(state.fetches, [])
  },
  /** FLAG ON, the happy path: a placeholder while the ticket is minted and the frame loads, scope view, the frame with ?t=<ticket>, the placeholder gone only when the frame has loaded THIS src, renewal in place. */
  async flagOnFlow(overrides, { clock }) {
    setFlags({ ticket: true, inventory: true }); state.replies = [ticketReply('tk1'), ticketReply('tk2')]
    const html = renderToStaticMarkup(React.createElement(load(FRAME, overrides, { realReact: true }).PublishPreviewFrame, { src: SRC_A }))
    assert.equal(html, '<div class="studio-publish-preview-image" data-preview-status="frame"><div class="studio-publish-preview-fallback" data-loading="true"></div></div>', 'flag on, first paint: the box holds only the loading placeholder, no empty frame')
    const m = mountFrame(overrides); m.step()
    assert.ok(isFallback(placeholderOf(m.tree()), true), 'flag on: the loading placeholder is there at the first paint'); assert.equal(m.iframe(), null, 'flag on: no frame element before the ticket (so no empty about:blank load)'); assert.equal(ticketFetches().length, 1, 'the ticket is asked for at once')
    await m.pump()
    const asked = ticketFetches(); assert.equal(asked.length, 1); assert.deepEqual(scopeOf(asked[0].url), ['view'], 'the Publish preview asks VIEW, never edit'); assert.match(asked[0].url, /\/api\/presentations\/deck-1\/viewer-ticket\?scope=view$/)
    assert.deepEqual(layoutFetches(), [], 'no unauthenticated call straight to Layout')
    const el = m.iframe(); assert.ok(el && el.type === 'iframe', 'the ticket arrived: the frame is drawn'); assert.equal(el.props.src, SRC_A_TICKETED, 'with ?t=<ticket>, the viewOnly query and the #/0 slide kept'); state.frameSrc = el.props.src
    for (const k of FRAME_KEYS) assert.ok(k in el.props, `the iframe keeps ${k}`); assert.equal(el.props.title, 'First slide of the current Final deck (view only)'); assert.equal(el.props['aria-hidden'], 'true'); assert.equal(el.props.tabIndex, -1); assert.equal(el.props.style.pointerEvents, 'none')
    assert.equal(el.props.style.display, 'block', 'flag on: a block iframe, so the box keeps its 16:9 size when the frame replaces the placeholder (an inline iframe adds a 4px baseline gap: a layout jump)')
    assert.ok(!('onRefused' in el.props), 'onRefused is the wrapper\'s own: it never reaches the DOM iframe')
    assert.ok(isFallback(placeholderOf(m.tree()), true), 'flag on: the placeholder stays until the frame has loaded'); assert.equal(typeof m.wrapperProps().onLoad, 'function', 'flag on: the frame is handed an onLoad')
    m.wrapperProps().onLoad(); await m.pump(); assert.equal(placeholderOf(m.tree()), false, 'flag on: the placeholder is gone once the frame has loaded'); assert.ok(m.iframe(), 'the frame stays')
    assert.deepEqual(clock.pending(), [450_000]); await clock.tick(449_999); assert.equal(ticketFetches().length, 1); await clock.tick(1); await m.pump()
    assert.equal(ticketFetches().length, 2); assert.deepEqual(scopeOf(ticketFetches()[1].url), ['view'], 'the renewal asks view too'); assert.deepEqual(state.posted, [[{ type: 'deckster:viewer-ticket', ticket: 'tk2' }, 'https://layout.test']], 'renewed by message')
    assert.equal(m.iframe().props.src, SRC_A_TICKETED, 'not reloaded'); assert.equal(placeholderOf(m.tree()), false, 'a renewal does not bring the placeholder back'); m.unmount()
  },
  /** A REFUSED ticket (403, 404) shows the preview's own "unavailable" state: no empty box, no toast, one warning with no URL, no retry, never edit. */
  async flagOnRefused(overrides, { clock }) {
    setFlags({ ticket: true, inventory: true })
    for (const status of [403, 404]) {
      resetState(); state.reply = { status, body: '{}' }
      const m = mountFrame(overrides); await m.pump()
      assert.ok(isFallback(m.tree(), false), `a ${status} ticket: the frame is replaced by PreviewFallback "unavailable" (not an empty bordered box, not a spinner)`); assert.equal(m.iframe(), null)
      assert.deepEqual(state.toasts, [], 'a background frame is not toasted'); assert.equal(state.warns.length, 1, 'one console line'); assert.match(state.warns[0], new RegExp(`view ticket was refused \\(${status}\\)`)); assert.ok(!/deck-1|layout\.test|viewOnly|tk1/.test(state.warns[0]), 'the line carries no URL, id or ticket')
      assert.deepEqual(clock.pending(), []); await clock.tick(5_000_000); await m.pump(); assert.equal(ticketFetches().length, 1, 'no retry loop'); assert.deepEqual(ticketFetches().map(f => scopeOf(f.url)), [['view']], 'never asks edit'); assert.deepEqual(layoutFetches(), []); m.unmount()
    }
  },
  /** A transient failure (503) is not a refusal: the placeholder stays, the retry comes at 15 s, and then the frame. */
  async flagOnTransient(overrides, { clock }) {
    setFlags({ ticket: true, inventory: true }); state.replies = [{ status: 503, body: '{}' }, ticketReply('tk1')]
    const m = mountFrame(overrides); await m.pump()
    assert.ok(isFallback(placeholderOf(m.tree()), true), 'a 503 keeps the loading placeholder'); assert.equal(m.iframe(), null); assert.equal(state.warns.length, 0)
    await clock.tick(15_000); await m.pump(); assert.equal(ticketFetches().length, 2); assert.equal(m.iframe().props.src, SRC_A_TICKETED, 'the retry mints the ticket and the frame is drawn'); m.unmount()
  },
  /** An unapproved origin FAILS CLOSED: no request, no timer, "unavailable", one warning with the origin only. */
  async flagOnUnapproved(overrides, { clock }) {
    setFlags({ ticket: true, inventory: true })
    const m = mountFrame(overrides, { src: 'https://evil.test/p/deck-1?viewOnly=true#/0' }); await m.pump()
    assert.ok(isFallback(m.tree(), false), 'an unapproved origin shows "unavailable"'); assert.deepEqual(state.fetches, [], 'no ticket is asked for an unapproved origin'); assert.deepEqual(clock.pending(), [])
    assert.equal(state.warns.length, 1); assert.match(state.warns[0], /https:\/\/evil\.test/); assert.ok(!/\/p\/|deck-1|viewOnly/.test(state.warns[0]), 'the line names the origin only'); m.unmount()
  },
  /** A changed src starts again: refused is per src (the next deck gets its own ticket), and loaded is per src (the placeholder returns for a new deck). */
  async flagOnSrcChange(overrides) {
    setFlags({ ticket: true, inventory: true }); state.replies = [{ status: 403, body: '{}' }, ticketReply('tk2'), ticketReply('tk3')]
    const m = mountFrame(overrides); await m.pump()
    assert.ok(isFallback(m.tree(), false), 'deck 1 is refused'); m.setSrc(SRC_B); await m.pump()
    assert.ok(isFallback(placeholderOf(m.tree()), true), 'a new src: not stuck on the refusal; loading again'); assert.equal(ticketFetches().length, 2); assert.match(ticketFetches()[1].url, /\/deck-2\/viewer-ticket\?scope=view$/, 'deck 2 asks its own VIEW ticket')
    assert.equal(m.iframe().props.src, 'https://layout.test/p/deck-2?viewOnly=true&t=tk2#/0'); m.wrapperProps().onLoad(); await m.pump(); assert.equal(placeholderOf(m.tree()), false, 'deck 2 has loaded')
    m.setSrc('https://layout.test/p/deck-3?viewOnly=true#/0'); await m.pump(); assert.ok(isFallback(placeholderOf(m.tree()), true), 'a third src: the placeholder is back (loaded is per src, not once)'); m.unmount()
  },
  /** onRefused (the wrapper's optional prop): called once per refusal (status) and once per unapproved URL (null), never for a good ticket, never with the flag off, and never handed to the DOM iframe. */
  async wrapperOnRefused(overrides) {
    const Wrap = load(WRAP, overrides).ViewTicketedIframe, calls = []
    const run = async (flagOn, src, reply) => {
      resetState(); setFlags({ ticket: flagOn, inventory: true }); state.reply = reply; calls.length = 0
      const r = createRunner(() => Wrap.render({ src, title: 'x', onRefused: s => calls.push(s) }, null)); r.render(); await settle(); for (let i = 0; i < 3; i++) { r.render(); await settle() }
      const out = { el: r.get(), calls: [...calls] }; r.unmount(); return out
    }
    const refused = await run(true, SRC_A, { status: 403, body: '{}' }); assert.deepEqual(refused.calls, [403], 'a refused ticket: called once with the status, not once per render'); assert.equal(refused.el, null)
    const unapproved = await run(true, 'https://evil.test/p/deck-1?viewOnly=true#/0', { status: 200, body: '{}' }); assert.deepEqual(unapproved.calls, [null], 'an unapproved origin: called once with null'); assert.equal(unapproved.el, null)
    const good = await run(true, SRC_A, ticketReply('tk1')); assert.deepEqual(good.calls, [], 'a good ticket: never called'); assert.ok(good.el && !('onRefused' in good.el.props), 'onRefused never reaches the DOM iframe')
    const off = await run(false, SRC_A, { status: 403, body: '{}' }); assert.deepEqual(off.calls, [], 'flag off: never called'); assert.equal(off.el.props.src, SRC_A); assert.ok(!('onRefused' in off.el.props))
    setFlags({ ticket: false, inventory: true }); const Real = load(WRAP, overrides, { realReact: true }).ViewTicketedIframe
    assert.equal(renderToStaticMarkup(React.createElement(Real, { src: SRC_A, title: 't', onRefused: () => {} })), renderToStaticMarkup(React.createElement('iframe', { src: SRC_A, title: 't' })), 'flag off: with an onRefused prop the markup is still the bare iframe\'s')
  },
  /** What the source files say: no raw iframe in the frame, no env read in the changed files, the host exports its fallback, the census lists the frame as ticketed. */
  staticChecks(overrides) {
    const text = rel => sourceOf(rel, overrides)
    assert.ok(!/<iframe\b/.test(text(FRAME)), 'no raw <iframe> in the frame'); assert.ok(/<ViewTicketedIframe\b/.test(text(FRAME)) && text(FRAME).includes("from '@/components/layout-viewer-ticketed-iframe'"), 'the frame uses the wrapper')
    for (const rel of [FRAME, FRAME_HOOK, HOST, WRAP]) assert.ok(!/process\.env\./.test(text(rel)), `${rel} reads no env itself (the libs do): zero new env vars`)
    assert.ok(/export function PreviewFallback\(/.test(text(HOST)), 'the Publish preview exports its fallback for the frame'); assert.ok(text(FRAME).includes("from '@/components/studio-publish-preview'"))
    assert.equal((text(HOST).match(/AUDIT-PREVIEWS/g) || []).length, 5, 'the AUDIT-PREVIEWS marked lines of the host are untouched')
    const census = real(CENSUS); assert.ok(/const TICKETED = \[[^\]]*'components\/studio-publish-preview-frame\.tsx'/.test(census), 'the PL-60 census lists the frame as ticketed'); assert.ok(!/EXCLUDED = \{[^}]*studio-publish-preview-frame/.test(census), 'and not on the exclusion list')
    assert.ok(/'the Publish preview frame': \{/.test(census), 'and in its flag-off byte-identity table')
  },
}
const ALL_RUNTIME = ['flagOffIdentity', 'flagOffHook', 'flagOnHook', 'flagOnFlow', 'flagOnRefused', 'flagOnTransient', 'flagOnUnapproved', 'flagOnSrcChange', 'wrapperOnRefused']

// ---------------------------------------------------------------------------------------------------------- the real code
await check('FLAG OFF the frame is BYTE FOR BYTE the bare iframe (markup, attribute order, no handler, no placeholder, no ticket asked)', () => withFakes(() => SUITE.flagOffIdentity({})))
await check('FLAG OFF the hook reads the presentation once and returns exactly { src }; a missing deck draws nothing; both flags off asks nothing', () => withFakes(() => SUITE.flagOffHook({})))
await check('FLAG ON the hook makes NO Layout request, returns the allow-listed view-only URL at once (with the key), and nothing for an image, a loading preview, another session, no origin, or the inventory flag off', () => withFakes(c => SUITE.flagOnHook({}, c)))
await check('FLAG ON placeholder while the ticket is minted, scope=view (never edit), ?t=<ticket> with the query and #/0 kept, the placeholder gone only after the frame loaded, renewal by message at 75% with no reload and no placeholder', () => withFakes(c => SUITE.flagOnFlow({}, c)))
await check('REFUSED a 403 or 404 view ticket shows PreviewFallback "unavailable" (no empty box, no toast), one warning with no URL, no retry, never edit', () => withFakes(c => SUITE.flagOnRefused({}, c)))
await check('TRANSIENT a 503 is not a refusal: the placeholder stays, the retry comes at 15 s, then the frame', () => withFakes(c => SUITE.flagOnTransient({}, c)))
await check('UNAPPROVED an origin outside the approved Layout origins fails closed: no request, no timer, "unavailable", one warning with the origin only', () => withFakes(c => SUITE.flagOnUnapproved({}, c)))
await check('SRC CHANGE refused and loaded are per src: the next deck asks its own view ticket and shows the placeholder again', () => withFakes(() => SUITE.flagOnSrcChange({})))
await check('ONREFUSED called once per refusal (status) and once per unapproved URL (null), never for a good ticket or with the flag off, never handed to the DOM iframe; flag-off markup unchanged', () => withFakes(() => SUITE.wrapperOnRefused({})))
await check('SOURCE no raw iframe in the frame; zero env reads in the changed files; the host exports its fallback and keeps its five AUDIT-PREVIEWS lines; the PL-60 census lists the frame as ticketed', () => SUITE.staticChecks({}))

// ---------------------------------------------------------------------------------------------------------- the strip, the registry and the file fence
const STRIP = await import(`./${path.basename(STRIP_FILE)}`)
const REGISTRY = await import(`./${path.basename(REGISTRY_FILE)}`)
const git = (...args) => execFileSync('git', args, { cwd: repoRoot, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
const FENCE = ['components/layout-viewer-ticketed-iframe.tsx', 'components/studio-publish-preview-frame.tsx', 'components/studio-publish-preview.tsx', 'hooks/use-studio-publish-preview-frame.ts', 'scripts/test-studio-pl60-view-tickets.mjs',
  'scripts/test-studio-audit-previews.mjs', STRIP_FILE, REGISTRY_FILE, THIS_FILE].sort() // the card's eight files plus the one test line ARCH-PLATFORM approved in writing (CA-29 amendment, 02:28Z)
await check('STRIP each edited file goes back to its UAT base byte for byte, twice over changes nothing, and a file it does not own comes back as it is', () => {
  const files = Object.keys(STRIP.PL60B_REVERSE_HUNKS); assert.deepEqual(files.sort(), FENCE.filter(f => f !== STRIP_FILE && f !== THIS_FILE).sort(), 'the strip owns exactly the seven existing files this change edits (the registry included: the older pins strip every registered change out of it)')
  for (const rel of files) {
    const now = rel === REGISTRY_FILE ? real(rel) : stripStudioRow5BrowserTicket(rel, real(rel)), out = STRIP.stripPl60bPublishPreviewTicket(rel, now) // LATER-CHANGES: registry read (ROW5-BROWSER-TICKET)
    assert.equal(STRIP.stripPl60bPublishPreviewTicket(rel, out), out, `${rel}: stripping twice changes nothing more`); assert.notEqual(now, out, `${rel}: the change is there to strip`)
    for (const [has] of STRIP.PL60B_REVERSE_HUNKS[rel]) assert.equal(now.split(has).length - 1, 1, `${rel}: each hunk occurs once`)
    if (rel === REGISTRY_FILE) { // the registry grows with every later change, so it is not compared with a base it will outgrow: this change's two lines come out, and nothing else does
      const nowLines = now.split('\n'), mine = nowLines.filter(l => l.includes('studio-pl60b-publish-preview-ticket-strip.mjs'))
      assert.equal(mine.length, 2, 'the registry carries exactly this change\'s two registration lines'); assert.deepEqual(out.split('\n'), nowLines.filter(l => !mine.includes(l)), `${rel}: only this change's two lines are taken out`)
      continue
    }
    assert.equal(out, git('show', `${STRIP.PL60B_BASE_COMMIT}:${rel}`), `${rel}: without this change's edits the file is the base's, byte for byte`)
  }
  for (const rel of ['app/builder/page.tsx', '.env.example', 'components/rail-live-preview.tsx']) assert.equal(STRIP.stripPl60bPublishPreviewTicket(rel, 'x\nPL-60b\n'), 'x\nPL-60b\n', `${rel}: not owned, comes back as it is`)
  assert.equal(STRIP.stripPl60bPublishPreviewTicket(FRAME, undefined), undefined)
})
await check('REGISTRY the change is registered in the scope list and the strip list (two lines: no .env.example block, zero new env var), names no env block, and its scope is exactly the card\'s fence plus the one approved test line', () => {
  assert.ok(REGISTRY.LATER_STRIPS.includes(STRIP.stripPl60bPublishPreviewTicket), 'the strip is registered'); for (const rel of STRIP.PL60B_SCOPE_FILES) assert.ok(REGISTRY.LATER_CHANGE_FILES.has(rel), `${rel} is in the registry's scope`)
  assert.equal(STRIP.PL60B_ENV_BLOCK, undefined, 'no .env.example block'); assert.deepEqual([...STRIP.PL60B_SCOPE_FILES].sort(), FENCE, 'the scope is exactly the fence'); for (const rel of STRIP.PL60B_SCOPE_FILES) assert.ok(fs.existsSync(path.join(repoRoot, rel)), `${rel} exists`)
  const registryText = real(REGISTRY_FILE); assert.equal((registryText.match(/studio-pl60b-publish-preview-ticket-strip\.mjs/g) || []).length, 2, 'exactly two registration lines'); assert.ok(STRIP.PL60B_COMMIT_SUBJECT.test('PL-60b: x') && !STRIP.PL60B_COMMIT_SUBJECT.test('PL-60: x'))
  assert.equal(REGISTRY.stripLaterChanges(FRAME, real(FRAME)), git('show', `${STRIP.PL60B_BASE_COMMIT}:${FRAME}`), 'read through the registry, the frame is the base\'s (the older pins reach the strip this way)')
})
check('TEXT every line this change adds to an existing code file is marked PL-60b (the hunks name the rewritten lines whole)', () => {
  for (const rel of [WRAP, FRAME_HOOK, HOST]) { const base = git('show', `${STRIP.PL60B_BASE_COMMIT}:${rel}`).split('\n'), count = new Map(); for (const l of base) count.set(l, (count.get(l) || 0) + 1)
    const added = stripStudioRow5BrowserTicket(rel, real(rel)).split('\n').filter(l => { const n = count.get(l) || 0; if (n > 0) { count.set(l, n - 1); return false } return true }); assert.ok(added.length > 0 && added.every(l => STRIP.PL60B_MARKER_RE.test(l)), `${rel}: unmarked added lines: ${added.filter(l => !STRIP.PL60B_MARKER_RE.test(l)).join(' | ')}`) } // LATER-CHANGES: registry read (ROW5-BROWSER-TICKET)
})

// ---------------------------------------------------------------------------------------------------------- mutants (the sources change in memory only)
const f = real(FRAME), h = real(FRAME_HOOK), w = real(WRAP), host = real(HOST)
const PLACEHOLDER_LINE = '      {ticketed && loadedSrc !== src && <PreviewFallback loading />}\n'
const REFUSED_LINE = '  if (ticketed && refusedSrc === src) return <PreviewFallback loading={false} /> // PL-60b\n'
const HANDLERS = '{...(ticketed ? { onLoad: () => setLoadedSrc(src), onRefused: () => setRefusedSrc(src) } : {})}'
const REFUSED_EFFECT = /  useEffect\(\(\) => \{ if \(refusedStatus !== null\)[^\n]*\n/
const MUTANTS = [
  ['the frame goes back to a raw iframe', { [FRAME]: f.replace('<ViewTicketedIframe', '<iframe') }, ['flagOnFlow', 'staticChecks']],
  ['the hook still reads the presentation straight from Layout with view tickets on', { [FRAME_HOOK]: h.replace('    if (ticketed) return // PL-60b: no direct read (see above); the ticketed frame asks the Studio\'s own route\n', '') }, ['flagOnHook']],
  ['the wrapper asks the edit scope', { [WRAP]: w.replace("useLayoutViewerTicket(src, presentationId, 'view')", "useLayoutViewerTicket(src, presentationId, 'edit')") }, ['flagOnFlow']],
  ['a refusal does not replace the frame with the fallback', { [FRAME]: f.replace(REFUSED_LINE, '') }, ['flagOnRefused', 'flagOnUnapproved']],
  ['the wrapper never tells the host about a refusal', { [WRAP]: w.replace(REFUSED_EFFECT, '') }, ['flagOnRefused', 'wrapperOnRefused']],
  ['the wrapper calls onRefused for a good ticket too', { [WRAP]: w.replace('if (refusedStatus !== null) onRefusedRef.current?.(refusedStatus)', 'onRefusedRef.current?.(refusedStatus)') }, ['flagOnFlow', 'wrapperOnRefused']],
  ['an unapproved origin leaks the whole URL into the log', { [WRAP]: w.replace('${safeOrigin(src)}', '${src}') }, ['flagOnUnapproved']],
  ['the flag-off frame draws the placeholder', { [FRAME]: f.replace('{ticketed && loadedSrc !== src && <PreviewFallback loading />}', '{loadedSrc !== src && <PreviewFallback loading />}') }, ['flagOffIdentity']],
  ['the flag-off frame carries an onLoad', { [FRAME]: f.replace(HANDLERS, '{...{ onLoad: () => setLoadedSrc(src), onRefused: () => setRefusedSrc(src) }}') }, ['flagOffIdentity']],
  ['the wrapper hands onRefused to the DOM iframe', { [WRAP]: w.replace('{...rest} />', '{...rest} onRefused={onRefused} />') }, ['flagOnFlow', 'wrapperOnRefused']],
  ['loaded is a one-way flag (not per src)', { [FRAME]: f.replace('loadedSrc !== src && <PreviewFallback loading />', 'loadedSrc === null && <PreviewFallback loading />') }, ['flagOnSrcChange']],
  ['refused is sticky across a src change', { [FRAME]: f.replace('refusedSrc === src) return', 'refusedSrc !== null) return') }, ['flagOnSrcChange']],
  ['no placeholder while the ticket is minted', { [FRAME]: f.replace(PLACEHOLDER_LINE, '') }, ['flagOnFlow', 'flagOnTransient']],
  ['the placeholder never goes away after the frame loaded', { [FRAME]: f.replace('{ticketed && loadedSrc !== src && <PreviewFallback loading />}', '{ticketed && <PreviewFallback loading />}') }, ['flagOnFlow']],
  ['the flag-off hook returns a key', { [FRAME_HOOK]: h.replace('(ticketed ? { src, key: request.key } : { src })', '{ src, key: request.key }') }, ['flagOffHook']],
  ['the flag-on frame leaves the inline baseline gap (the box jumps 4px at load)', { [FRAME]: f.replace(", ...(ticketed ? { display: 'block' } : {})", '') }, ['flagOnFlow']],
  ['the flag-off frame is display:block too', { [FRAME]: f.replace(", ...(ticketed ? { display: 'block' } : {})", ", display: 'block'") }, ['flagOffIdentity']],
  ['the host stops exporting its fallback',{ [HOST]: host.replace('export function PreviewFallback(', 'function PreviewFallback(') }, ['staticChecks']],
]
for (const [name, overrides, suites] of MUTANTS) await check(`MUTANT is caught: ${name}`, async () => {
  for (const [rel, text] of Object.entries(overrides)) assert.notEqual(text, real(rel), `the mutation changed ${rel}`)
  for (const suite of suites) {
    let failed = false
    try { if (suite === 'staticChecks') SUITE.staticChecks(overrides); else await withFakes(c => SUITE[suite](overrides, c)) } catch (error) { failed = true; if (process.env.PL60B_DEBUG) console.log(`     ${suite} caught: ${String(error?.message).split('\n')[0].slice(0, 150)}`) }
    assert.ok(failed, `${suite} did not fail`)
  }
})
assert.ok(MUTANTS.length >= 6, 'at least six mutants'); assert.deepEqual(ALL_RUNTIME.filter(s => !(s in SUITE)), [], 'every named runtime suite exists')
console.log(`\nPL-60b: the Publish preview frame is ticketed (view) behind NEXT_PUBLIC_STUDIO_LAYOUT_TICKET_ENABLED (default off, no new env var); flag off it is byte for byte the bare iframe.`)
console.log(`PASS: ${checks} checks passed, 0 failed (${MUTANTS.length} mutants caught)`)
