#!/usr/bin/env node
// Studio Templates, live (WP-T3, NEXT_PUBLIC_STUDIO_TEMPLATES_LIVE, default off): pictures, boxed places, the stay / leave choice, "Draw the previews", the typical time, the record's title, Save's choice.
// Run: node scripts/test-studio-templates-live.mjs        Offline: every back end is a mock (a fake fetch, stubbed server modules); no service, no network, no key.
// Sections: 1 the switch, 2 the pure rules (live.ts), 3 the calls, 4 the five relays, 5 the screens with the switch off are the base's screens byte for byte (hashed against origin/uat 607ccd2d),
//           6 the screens with it on, 7 source-level guards on the container.
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const require = createRequire(import.meta.url)
const React = require('react')
const { renderToStaticMarkup } = require('react-dom/server')
const BASE = '607ccd2d'
let passed = 0, failed = 0
const check = (name, fn) => {
  try { const r = fn(); if (r && typeof r.then === 'function') throw new Error('use acheck for async'); passed++; console.log(`ok   ${name}`) } catch (e) { failed++; console.log(`FAIL ${name}: ${String(e.message || e).split('\n')[0].slice(0, 300)}`) }
}
const acheck = async (name, fn) => {
  try { await fn(); passed++; console.log(`ok   ${name}`) } catch (e) { failed++; console.log(`FAIL ${name}: ${String(e.message || e).split('\n')[0].slice(0, 300)}`) }
}
const plain = x => (x === undefined ? 'undefined' : JSON.parse(JSON.stringify(x)))
const deq = (a, b, m) => assert.deepStrictEqual(plain(a), plain(b), m)
const sha = text => crypto.createHash('sha256').update(text).digest('hex')

// ---- a tiny module loader: TypeScript source -> vm, the repo's own `@/` and relative imports resolved from `read(relativePath)` ------------------------------------------------
const clock = { now: Date.UTC(2026, 11, 20, 12, 0, 0) }
const FakeDate = Object.assign(function (...args) { return args.length ? new Date(...args) : new Date(clock.now) }, { now: () => clock.now, parse: Date.parse, UTC: Date.UTC })
FakeDate.prototype = Date.prototype
const fromDisk = rel => { try { return fs.readFileSync(path.join(root, rel), 'utf8') } catch { return null } }
const fromBase = rel => { try { return execFileSync('git', ['-C', root, 'show', `${BASE}:${rel}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 26 }) } catch { return null } }
function loader(read, env, overrides = {}) {
  const cache = new Map()
  const pathOf = (from, spec) => {
    const base = spec.startsWith('@/') ? spec.slice(2) : path.posix.join(path.posix.dirname(from), spec)
    for (const ext of ['', '.ts', '.tsx', '/index.ts', '/index.tsx']) if (read(base + ext) !== null && /\.[a-z]+$/.test(base + ext) && !(base + ext).endsWith('/')) return base + ext
    return null
  }
  function load(rel) {
    if (cache.has(rel)) return cache.get(rel).exports
    const source = read(rel)
    if (source === null) throw new Error(`no source for ${rel}`)
    const module = { exports: {} }
    cache.set(rel, module)
    const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 } }).outputText
    const req = spec => {
      if (spec in overrides) return overrides[spec]
      if (spec.endsWith('.css')) return {}
      if (spec.startsWith('@/') || spec.startsWith('.')) { const target = pathOf(rel, spec); if (!target) throw new Error(`cannot resolve ${spec} from ${rel}`); return load(target) }
      return require(spec)
    }
    vm.runInNewContext(output, { module, exports: module.exports, require: req, process: { env }, Date: FakeDate, URL, atob, btoa, Buffer, AbortSignal, AbortController, Promise, console, setTimeout, clearTimeout, Math, JSON, Object, Array, Map, Set, Number, String, Boolean, Error, RegExp, Infinity, NaN, parseInt, parseFloat, isNaN, encodeURIComponent, decodeURIComponent, Response, Headers, fetch: overrides.fetch }, { filename: rel })
    return module.exports
  }
  return load
}
const T = 'components/studio-sections-v2/templates'
const LIVE_ENV = { NEXT_PUBLIC_STUDIO_V4_SHELL: 'true', NEXT_PUBLIC_STUDIO_TEMPLATES_LIVE: 'true' }
const head = (env = {}, overrides) => loader(fromDisk, env, overrides)
const base = (env = {}) => loader(fromBase, env)

// ---- 1. the switch --------------------------------------------------------------------------------------------------------------------------------------------------------------
{
  const on = env => head(env)('lib/studio-templates-live.ts').studioTemplatesLiveOn()
  check('1. default off', () => assert.equal(on({}), false))
  for (const v of ['1', 'True', 'TRUE', 'yes', 'on', ' true', 'true ', '']) check(`1. only the exact "true" counts (${JSON.stringify(v)} is off)`, () => assert.equal(on({ NEXT_PUBLIC_STUDIO_V4_SHELL: 'true', NEXT_PUBLIC_STUDIO_TEMPLATES_LIVE: v }), false))
  check('1. needs the Studio v4 shell', () => assert.equal(on({ NEXT_PUBLIC_STUDIO_TEMPLATES_LIVE: 'true' }), false))
  check('1. on with the shell and "true"', () => assert.equal(on(LIVE_ENV), true))
  check('1. independent of the section switch (does not read it)', () => assert.ok(!/SV2_TEMPLATES/.test(fromDisk('lib/studio-templates-live.ts').split('\n').filter(l => !l.trim().startsWith('//')).join('\n'))))
}

// ---- 2. the pure rules ----------------------------------------------------------------------------------------------------------------------------------------------------------
const L = head(LIVE_ENV)(`${T}/live.ts`)
const M = head(LIVE_ENV)(`${T}/model.ts`)
const HOUR = 3600 * 1000
const t0 = clock.now
const jwt = exp => `h.${Buffer.from(JSON.stringify({ exp })).toString('base64url')}.s`
const sig = (name, extra = '') => `https://files.example.test/sign/${name}.jpg?token=${extra || 'opaque'}`
const prevAnswer = (status = 'ready', n = 2, orig = false) => ({ status, slides: Array.from({ length: n }, (_, i) => ({ n: i + 1, design: { t: sig(`d${i + 1}t`), l: sig(`d${i + 1}l`) }, ...(orig ? { original: { t: sig(`o${i + 1}t`), l: sig(`o${i + 1}l`) } } : {}) })) })

check('2. parsePreviews reads the contract', () => {
  const p = L.parsePreviews(prevAnswer('ready', 3, true), t0)
  assert.equal(p.status, 'ready'); deq(p.slides.map(s => s.n), [1, 2, 3]); assert.equal(p.expiresAt, t0 + HOUR); assert.ok(L.keepsOriginal(p))
})
check('2. parsePreviews: not the contract is null', () => { for (const bad of [null, 5, 'x', {}, { status: 'ready' }, { status: 'weird', slides: [] }, { status: 'ready', slides: 'no' }, []]) assert.equal(L.parsePreviews(bad, t0), null) })
check('2. parsePreviews drops a slide without both sizes, a bad number, a duplicate, and any address that is not https (or local http)', () => {
  const raw = { status: 'ready', slides: [
    { n: 1, design: { t: sig('a'), l: sig('b') } }, { n: 1, design: { t: sig('c'), l: sig('d') } }, { n: 0, design: { t: sig('e'), l: sig('f') } },
    { n: 2, design: { t: sig('g') } }, { n: 3, design: { t: 'javascript:alert(1)', l: sig('h') } }, { n: 4, design: { t: 'data:image/png;base64,AAAA', l: sig('i') } },
    { n: 5, design: { t: 'http://files.example.test/x.jpg', l: sig('j') } }, { n: 6, design: { t: '/relative.jpg', l: sig('k') } }, { n: 7, design: { t: 'http://127.0.0.1:9/ok.jpg', l: 'http://localhost/ok.jpg' } }, 'junk', null,
  ] }
  deq(L.parsePreviews(raw, t0).slides.map(s => s.n), [1, 7])
})
check('2. an original pair that is broken is left out, the design stays', () => {
  const raw = prevAnswer('ready', 1); raw.slides[0].original = { t: sig('o') }
  const p = L.parsePreviews(raw, t0); assert.equal(p.slides[0].original, undefined); assert.ok(!L.keepsOriginal(p))
})
check('2. urlExpiry: an hour; the token\'s own sooner expiry wins; a later or past one does not', () => {
  assert.equal(L.urlExpiry(sig('a'), t0), t0 + HOUR)
  assert.equal(L.urlExpiry(sig('a', jwt((t0 + 600000) / 1000)), t0), t0 + 600000)
  assert.equal(L.urlExpiry(sig('a', jwt((t0 + 2 * HOUR) / 1000)), t0), t0 + HOUR)
  assert.equal(L.urlExpiry(sig('a', jwt((t0 - 5000) / 1000)), t0), t0 + HOUR)
  assert.equal(L.urlExpiry('not a url', t0), t0 + HOUR)
})
check('2. parsePreviews: the response expires when its soonest address does', () => {
  const raw = prevAnswer('ready', 2); raw.slides[1].design.l = sig('x', jwt((t0 + 300000) / 1000))
  assert.equal(L.parsePreviews(raw, t0).expiresAt, t0 + 300000)
})
check('2. pictureOf: nothing shown past the expiry, whatever the size', () => {
  const p = L.parsePreviews(prevAnswer('ready', 2), t0)
  assert.equal(L.pictureOf(p, 1, 't', t0 + HOUR - 1).url, sig('d1t'))
  assert.equal(L.pictureOf(p, 1, 'l', t0 + HOUR - 1).url, sig('d1l'))
  for (const size of ['t', 'l']) assert.equal(L.pictureOf(p, 1, size, t0 + HOUR), null)
  assert.equal(L.pictureOf(p, 1, 't', t0 + HOUR + 5 * HOUR), null)
  assert.equal(L.pictureOf(p, 9, 't', t0), null); assert.equal(L.pictureOf(null, 1, 't', t0), null)
})
check('2. pictureOf: the original set when asked and kept, else the design set', () => {
  const both = L.parsePreviews(prevAnswer('ready', 1, true), t0), only = L.parsePreviews(prevAnswer('ready', 1, false), t0)
  assert.equal(L.pictureOf(both, 1, 't', t0, 'original').url, sig('o1t'))
  assert.equal(L.pictureOf(both, 1, 't', t0, 'design').url, sig('d1t'))
  assert.equal(L.pictureOf(only, 1, 't', t0, 'original').url, sig('d1t'))
})
check('2. previewsStale: the margin before expiry, and no pictures at all', () => {
  const p = L.parsePreviews(prevAnswer(), t0)
  assert.equal(L.previewsStale(p, t0 + HOUR - L.EXPIRY_MARGIN_MS - 1), false)
  assert.equal(L.previewsStale(p, t0 + HOUR - L.EXPIRY_MARGIN_MS), true); assert.equal(L.previewsStale(null, t0), true)
})
check('2. parseLibrary: a cover and a state per row; a cover past its expiry is left out; a bad state is unknown', () => {
  const lib = L.parseLibrary({ templates: [{ id: 'a', preview_status: 'ready', cover: sig('ca') }, { id: 'b', preview_status: 'none', cover: null }, { id: 'c', preview_status: 'odd', cover: 'javascript:1' }, { id: 'd' }, { name: 'no id' }, 7] }, t0)
  deq([...lib.rows.keys()], ['a', 'b', 'c', 'd'])
  assert.equal(lib.rows.get('a').status, 'ready'); assert.equal(lib.rows.get('a').cover.url, sig('ca')); assert.equal(lib.rows.get('b').cover, null)
  assert.equal(lib.rows.get('c').status, null); assert.equal(lib.rows.get('c').cover, null); assert.equal(lib.rows.get('d').status, null)
  assert.equal(L.infoNow(lib.rows.get('a'), t0).cover.url, sig('ca')); assert.equal(L.infoNow(lib.rows.get('a'), t0 + HOUR).cover, null)
  assert.equal(L.parseLibrary({ templates: 'x' }, t0), null); assert.equal(L.parseLibrary(null, t0), null)
  assert.equal(L.libraryStale(lib, t0), false); assert.equal(L.libraryStale(lib, t0 + HOUR - L.EXPIRY_MARGIN_MS), true)
})

const place = (id, kind, over = {}) => ({ id, kind, box: { x: 96, y: 54, w: 960, h: 270 }, words: 14, lines: 2, columns: null, as_picture: false, measured: true, choice: null, ...over })
const placesAnswer = () => ({ canvas: { w: 1920, h: 1080 }, slides: [
  { n: 1, places: [place('p1', 'text'), place('p2', 'text', { words: 40, lines: 5 }), place('p3', 'picture', { as_picture: true, words: null, lines: null }), place('u1', 'unknown', { measured: false, box: { x: 10, y: 600, w: 400, h: 300 }, words: null, lines: null, choice: 'stay' })] },
  { n: 2, places: [place('t1', 'table', { columns: 5, words: null, lines: null }), place('c1', 'chart', { as_picture: true, words: null, lines: null }), place('u2', 'text', { measured: false, words: null, lines: null, choice: 'leave' })] },
  { n: 3, places: [] },
] })
const slideRow = (n, title, places = null, partly = false) => ({ n, title, places, counts: null, partly, kinds: [] })

check('2. parsePlaces reads the contract (box, room, choice; an unmeasured place always has a choice, a measured one never)', () => {
  const p = L.parsePlaces(placesAnswer())
  deq(p.canvas, { w: 1920, h: 1080 }); assert.equal(p.slides.size, 3)
  const [a, b, c, u] = p.slides.get(1)
  assert.equal(a.words, 14); assert.equal(a.lines, 2); assert.equal(c.asPicture, true); assert.equal(a.choice, null); assert.equal(u.measured, false); assert.equal(u.choice, 'stay')
  assert.equal(p.slides.get(2)[0].columns, 5); assert.equal(p.slides.get(2)[2].choice, 'leave'); deq(p.slides.get(3), [])
})
check('2. parsePlaces: a place without a boolean `measured` or an id is dropped; a bad box is none; boxes are kept inside the canvas; an unknown kind is "unknown"', () => {
  const raw = { canvas: { w: 1920, h: 1080 }, slides: [{ n: 1, places: [place('a', 'text', { measured: 'yes' }), place('', 'text'), place('b', 'text', { box: { x: 'a', y: 0, w: 1, h: 1 } }), place('c', 'text', { box: { x: 0, y: 0, w: 0, h: 5 } }),
    place('d', 'text', { box: { x: 1800, y: 1000, w: 500, h: 500 } }), place('e', 'hologram'), place('f', 'text', { box: { x: 5000, y: 0, w: 10, h: 10 } })] }, { n: 'x', places: [] }, { n: 2 }, null] }
  const [b, c, d, e, f] = L.parsePlaces(raw).slides.get(1)
  assert.equal(b.id, 'b'); assert.equal(b.box, null); assert.equal(c.box, null); deq(d.box, { x: 1800, y: 1000, w: 120, h: 80 }); assert.equal(e.kind, 'unknown'); assert.equal(f.box, null)
  deq([...L.parsePlaces(raw).slides.keys()], [1])
})
check('2. parsePlaces: a missing canvas is 1920 x 1080; not the contract is null', () => {
  deq(L.parsePlaces({ slides: [] }).canvas, { w: 1920, h: 1080 })
  for (const bad of [null, {}, { slides: 'x' }, 'x']) assert.equal(L.parsePlaces(bad), null)
})
check('2. placesFit: an answer of another length is not used (an off-by-one numbering puts boxes on the wrong slide)', () => {
  const p = L.parsePlaces(placesAnswer())
  assert.equal(L.placesFit(p, 3), true); assert.equal(L.placesFit(p, null), true); assert.equal(L.placesFit(p, 2), false); assert.equal(L.placesFit(p, 4), false); assert.equal(L.placesFit(null, 3), false)
})
check('2. applyPlaces: places replace the list; the words that fit; table columns; numbering of the same kind; an unmeasured place is "not measured" and makes the slide partly read', () => {
  const live = L.parsePlaces(placesAnswer())
  const out = L.applyPlaces([slideRow(1, 'Cover'), slideRow(2, 'Results'), slideRow(3, 'Empty')], live)
  const [one, two] = out
  deq(one.places.map(p => p.name), ['Text 1', 'Text 2', 'Picture', 'Place']); deq(one.places.map(p => p.kind), ['t', 't', 'p', 'x'])
  deq(one.places[0].fits, ['Up to 14 words, 2 lines']); deq(one.places[1].fits, ['Up to 40 words, 5 lines'])
  assert.equal(one.partly, true); assert.equal(one.places[3].choice, 'stay'); assert.equal(one.places[3].id, 'u1'); assert.equal(one.places[3].measured, false)
  deq(two.places.map(p => p.name), ['Table', 'Chart', 'Text']); deq(two.places[0].fits, ['5 columns']); assert.equal(two.places[1].asPicture, true); assert.equal(two.places[2].kind, 'x'); assert.equal(two.places[2].choice, 'leave')
  deq(one.places[0].box, { x: 96, y: 54, w: 960, h: 270 })
})
check('2. applyPlaces: a slide with places: [] (no index) is the very same row, no boxes; null changes nothing', () => {
  const rows = [slideRow(3, 'Empty', [{ kind: 't', name: 'Title', fits: ['x'], gives: [], stays: false, asPicture: false }])]
  const out = L.applyPlaces(rows, L.parsePlaces(placesAnswer()))
  assert.equal(out[0], rows[0]); assert.equal(out[0].places[0].box, undefined)
  assert.equal(L.applyPlaces(rows, null), rows)
  deq(L.applyPlaces([slideRow(1, 'a')], L.parsePlaces({ slides: [{ n: 1, places: [] }, { n: 2, places: [] }] })).map(s => s.places), [null])
})
check('2. a text place with no room figure, or a measured one with room 0, names no words', () => {
  const live = L.parsePlaces({ slides: [{ n: 1, places: [place('a', 'text', { words: null, lines: null, measured: false, choice: 'stay' }), place('b', 'text', { words: 0, lines: 0 }), place('c', 'text', { words: 9, lines: 1 })] }] })
  const [s] = L.applyPlaces([slideRow(1, 'x')], live); deq(s.places.map(p => p.fits), [[], [], ['Up to 9 words, 1 line']])
})
check('2. choicesBody holds EVERY choice (the PUT replaces the whole map), with the change applied; measured places never appear', () => {
  const live = L.parsePlaces(placesAnswer())
  deq(L.choicesBody(live, { n: 1, id: 'u1', choice: 'leave' }), { choices: { 1: { u1: 'leave' }, 2: { u2: 'leave' } } })
  deq(L.choicesBody(live, { n: 2, id: 'u2', choice: 'stay' }), { choices: { 1: { u1: 'stay' }, 2: { u2: 'stay' } } })
})
check('2. withPlaceChoice changes one unmeasured place and nothing else; a measured place never takes one', () => {
  const live = L.parsePlaces(placesAnswer()), next = L.withPlaceChoice(live, { n: 1, id: 'u1', choice: 'leave' })
  assert.equal(next.slides.get(1)[3].choice, 'leave'); assert.equal(live.slides.get(1)[3].choice, 'stay'); assert.equal(next.slides.get(2)[2].choice, 'leave')
  assert.equal(L.withPlaceChoice(live, { n: 1, id: 'p1', choice: 'leave' }).slides.get(1)[0].choice, null)
})
check('2. typicalLine: nothing below 5 samples (TR-D1), nothing without minutes, a range or "about" otherwise', () => {
  for (const bad of [null, {}, { samples: 0 }, { minutes_low: 3, minutes_high: 6, samples: 4 }, { minutes_low: 3, minutes_high: 6 }, { minutes_low: 0, minutes_high: 6, samples: 9 }, { minutes_low: 6, minutes_high: 3, samples: 9 }, { minutes_low: '3', minutes_high: 6, samples: 9 }, { minutes_low: 3.5, minutes_high: 6, samples: 9 }]) assert.equal(L.typicalLine(bad), null, JSON.stringify(bad))
  assert.equal(L.typicalLine({ minutes_low: 3, minutes_high: 6, samples: 5 }), 'Typical time for a deck of this size: 3 to 6 minutes')
  assert.equal(L.typicalLine({ minutes_low: 4, minutes_high: 4, samples: 12 }), 'Typical time for a deck of this size: about 4 minutes')
  assert.equal(L.typicalLine({ minutes_low: 1, minutes_high: 1, samples: 12 }), 'Typical time for a deck of this size: about a minute')
})

// ---- 3. the calls ----------------------------------------------------------------------------------------------------------------------------------------------------------------
const mockFetch = routes => { const calls = []; const f = async (url, init = {}) => { calls.push({ url, method: init.method ?? 'GET', body: init.body ?? null }); const r = routes(url, init); if (r instanceof Error) throw r; return new Response(JSON.stringify(r.body), { status: r.status ?? 200 }) }; f.calls = calls; return f }
await acheck('3. every call goes to the right relay path with the right method and body', async () => {
  const f = mockFetch(url => url.includes('/previews') && !url.includes('draw-missing') ? { body: prevAnswer() } : url.includes('/places') ? { body: placesAnswer() } : url.includes('draw-missing') ? { status: 202, body: { queued: 6 } }
    : url.includes('typical') ? { body: { minutes_low: 3, minutes_high: 6, samples: 7 } } : url.includes('composer-library') ? { body: { templates: [{ id: 'a', preview_status: 'ready', cover: sig('c') }] } } : { status: 202, body: { status: 'drawing' } })
  const api = L.liveApi(f, () => t0)
  assert.equal((await api.previews('a/b c')).status, 'ready'); assert.equal((await api.places('t1')).slides.size, 3); assert.equal(await api.draw('t1'), true); assert.equal(await api.drawMissing(), 6)
  assert.equal(await api.typical(9), 'Typical time for a deck of this size: 3 to 6 minutes'); assert.equal((await api.library()).rows.get('a').status, 'ready')
  assert.equal(await api.putChoices('t1', { choices: { 1: { u1: 'leave' } } }), true)
  deq(f.calls.map(c => `${c.method} ${c.url}`), ['GET /api/templates/a%2Fb%20c/previews', 'GET /api/templates/t1/places', 'POST /api/templates/t1/previews', 'POST /api/templates/previews/draw-missing',
    'GET /api/templates/typical-time?slides=9', 'GET /api/composer-library/templates', 'PUT /api/templates/t1/place-choices'])
  assert.equal(f.calls[6].body, JSON.stringify({ choices: { 1: { u1: 'leave' } } })); assert.equal(f.calls[2].body, null)
})
await acheck('3. a refusal, a missing route, a bad body or a network error is null / false and never throws (fail soft: today\'s screens stay)', async () => {
  const api = L.liveApi(mockFetch(() => ({ status: 404, body: { error: 'Not found' } })), () => t0)
  assert.equal(await api.previews('a'), null); assert.equal(await api.places('a'), null); assert.equal(await api.draw('a'), false); assert.equal(await api.drawMissing(), null); assert.equal(await api.typical(5), null); assert.equal(await api.library(), null)
  assert.equal(await api.putChoices('a', { choices: {} }), false)
  const down = L.liveApi(mockFetch(() => new Error('offline')), () => t0)
  assert.equal(await down.previews('a'), null); assert.equal(await down.draw('a'), false); assert.equal(await down.putChoices('a', { choices: {} }), false); assert.equal(await down.drawMissing(), null)
  const junk = L.liveApi(async () => new Response('<html>', { status: 200 }), () => t0)
  assert.equal(await junk.previews('a'), null); assert.equal(await junk.places('a'), null); assert.equal(await junk.typical(5), null); assert.equal(await junk.drawMissing(), null)
  const odd = L.liveApi(mockFetch(url => (url.includes('draw-missing') ? { status: 202, body: { queued: 'six' } } : { body: { status: 'weird' } })), () => t0)
  assert.equal(await odd.drawMissing(), null); assert.equal(await odd.previews('a'), null)
})
await acheck('3. typical time is never asked for a slide count that is not a whole number of 1 or more', async () => {
  const f = mockFetch(() => ({ body: { minutes_low: 3, minutes_high: 6, samples: 7 } })); const api = L.liveApi(f, () => t0)
  for (const bad of [0, -2, 2.5, NaN]) assert.equal(await api.typical(bad), null)
  assert.equal(f.calls.length, 0)
})
await acheck('3. the picture links are stamped with the time of the READ (an old answer cannot look new)', async () => {
  let now = t0; const api = L.liveApi(mockFetch(() => ({ body: prevAnswer() })), () => now)
  const first = await api.previews('a'); now = t0 + 40 * 60 * 1000; const second = await api.previews('a')
  assert.equal(first.expiresAt, t0 + HOUR); assert.equal(second.expiresAt, t0 + 40 * 60 * 1000 + HOUR)
})

// ---- 4. the five relays ----------------------------------------------------------------------------------------------------------------------------------------------------------
{
  const routeFiles = { typical: 'app/api/templates/typical-time/route.ts', draw: 'app/api/templates/previews/draw-missing/route.ts', previews: 'app/api/templates/[id]/previews/route.ts', places: 'app/api/templates/[id]/places/route.ts', choices: 'app/api/templates/[id]/place-choices/route.ts' }
  const env = {}, upstream = [], sessions = { calls: 0, user: { id: 'trusted-user', email: 'owner@example.test' }, approved: true }
  let answer = () => ({ status: 200, body: {} })
  const serviceUrl = head(env)('lib/service-url.ts'), composer = head(env)('lib/composer-library.ts')
  const stubs = () => ({
    '@/lib/service-url': serviceUrl, '@/lib/composer-library': composer, 'next/server': { NextResponse: Response, NextRequest: class {} },
    'next-auth': { getServerSession: async () => { sessions.calls++; return sessions.user ? { user: sessions.user } : null } }, '@/lib/auth-options': { authOptions: {} },
    '@/lib/prisma': { prisma: { user: { findUnique: async () => ({ id: 'trusted-user', approved: sessions.approved }) } } },
    fetch: async (url, init) => { upstream.push({ url, method: init.method, headers: init.headers, body: init.body ?? null, redirect: init.redirect }); const r = answer(url, init); return r instanceof Error ? Promise.reject(r) : new Response(typeof r.body === 'string' ? r.body : JSON.stringify(r.body), { status: r.status ?? 200 }) },
  })
  const setEnv = values => { for (const k of Object.keys(env)) delete env[k]; Object.assign(env, values) }
  const ON = { ...LIVE_ENV, NEXT_PUBLIC_COMPOSER_LIBRARY_ENABLED: 'true', COMPOSER_DIRECTOR_URL: 'https://directorv40-uat.up.railway.app', COMPOSER_FRONTDOOR_TOKEN: 'sekret-front-door-token' }
  const mods = () => {
    const overrides = stubs(); const ld = loader(fromDisk, env, overrides)
    return Object.fromEntries(Object.entries(routeFiles).map(([k, f]) => [k, ld(f)]))
  }
  const req = (body, extra = {}) => ({ text: async () => (typeof body === 'string' ? body : JSON.stringify(body)), nextUrl: new URL(`http://x.test/${extra.query ?? ''}`), ...extra })
  const ctx = id => ({ params: Promise.resolve({ id }) })
  const reset = () => { upstream.length = 0; sessions.calls = 0; sessions.user = { id: 'trusted-user', email: 'owner@example.test' }; sessions.approved = true; answer = () => ({ status: 200, body: {} }) }

  await acheck('4. switch off (or the library proxy off): every route is a 404 before the session or Director is touched', async () => {
    for (const off of [{ ...ON, NEXT_PUBLIC_STUDIO_TEMPLATES_LIVE: undefined }, { ...ON, NEXT_PUBLIC_STUDIO_V4_SHELL: undefined }, { ...ON, NEXT_PUBLIC_COMPOSER_LIBRARY_ENABLED: undefined }]) {
      setEnv(off); reset(); const r = mods()
      const answers = [await r.typical.GET(req('', { query: '?slides=9' })), await r.draw.POST(), await r.previews.GET(req(''), ctx('t1')), await r.previews.POST(req(''), ctx('t1')), await r.places.GET(req(''), ctx('t1')), await r.choices.PUT(req({ choices: {} }), ctx('t1'))]
      deq(answers.map(a => a.status), [404, 404, 404, 404, 404, 404]); assert.equal(upstream.length, 0); assert.equal(sessions.calls, 0)
    }
  })
  await acheck('4. on: each route forwards to the one Director path with the front-door bearer and the database user id (never the email), no body where none is meant', async () => {
    setEnv(ON); reset(); const r = mods()
    const seen = []
    const go = async (fn) => { const before = upstream.length; const res = await fn(); assert.equal(res.status, 200); assert.equal(upstream.length, before + 1); seen.push(upstream.at(-1)) }
    await go(() => r.typical.GET(req('', { query: '?slides=12' }))); await go(() => r.draw.POST()); await go(() => r.previews.GET(req(''), ctx('tpl-1'))); await go(() => r.previews.POST(req(''), ctx('tpl-1')))
    await go(() => r.places.GET(req(''), ctx('tpl-1'))); await go(() => r.choices.PUT(req({ choices: { 1: { u1: 'leave' } } }), ctx('tpl-1')))
    const base = 'https://directorv40-uat.up.railway.app/api/template-ingest/stage/'
    deq(seen.map(c => `${c.method} ${c.url.slice(base.length)}`), ['GET templates/typical-time?slides=12', 'POST templates/previews/draw-missing', 'GET templates/tpl-1/previews', 'POST templates/tpl-1/previews', 'GET templates/tpl-1/places', 'PUT templates/tpl-1/place-choices'])
    for (const c of seen) { assert.equal(c.headers.Authorization, 'Bearer sekret-front-door-token'); assert.equal(c.headers['X-Composer-User-Id'], 'trusted-user'); assert.equal(c.redirect, 'error') }
    deq(seen.map(c => c.body), [null, null, null, null, null, JSON.stringify({ choices: { 1: { u1: 'leave' } } })])
  })
  await acheck('4. a signed-out request is 401 and Director is not called; a bad id or slide count is 400', async () => {
    setEnv(ON); reset(); const r = mods(); sessions.user = null
    assert.equal((await r.previews.GET(req(''), ctx('t1'))).status, 401); assert.equal((await r.draw.POST()).status, 401); assert.equal(upstream.length, 0)
    // Piece 002 (CA2-2359 §B.2): unapproved user gets 403 across the relay with zero Director calls
    sessions.user = { id: 'trusted-user', email: 'owner@example.test' }; sessions.approved = false
    assert.equal((await r.previews.GET(req(''), ctx('t1'))).status, 403); assert.equal((await r.draw.POST()).status, 403); assert.equal(upstream.length, 0)
    sessions.approved = true
    for (const id of ['a/b', '..', 'x y', '', 'a'.repeat(201), 'a?b']) { assert.equal((await r.previews.GET(req(''), ctx(id))).status, 400, id); assert.equal((await r.places.GET(req(''), ctx(id))).status, 400); assert.equal((await r.choices.PUT(req({ choices: {} }), ctx(id))).status, 400) }
    for (const q of ['', '?slides=', '?slides=0', '?slides=-1', '?slides=abc', '?slides=1.5', '?slides=1001', '?slides=99999', '?slides=1;2']) assert.equal((await r.typical.GET(req('', { query: q }))).status, 400, q)
    assert.equal(upstream.length, 0)
  })
  await acheck('4. place-choices takes only {choices: {...}}: another key, no body, bad JSON, an array, or a huge body is 400', async () => {
    setEnv(ON); reset(); const r = mods()
    for (const body of [{ choices: {}, extra: 1 }, {}, [], { choices: [] }, { choices: 'x' }, null, 'not json', '', 'x'.repeat(70000)]) assert.equal((await r.choices.PUT(req(body), ctx('t1'))).status, 400, JSON.stringify(body)?.slice(0, 40))
    assert.equal(upstream.length, 0)
    assert.equal((await r.choices.PUT(req({ choices: {} }), ctx('t1'))).status, 200)
  })
  await acheck("4. Director's own answers go back with their status (a 202, a 404, Director's 422), a non-JSON or dead upstream is a 502, and the token is never in anything sent back", async () => {
    setEnv(ON); reset(); const r = mods()
    answer = () => ({ status: 202, body: { queued: 3 } }); let res = await r.draw.POST(); assert.equal(res.status, 202); deq(await res.json(), { queued: 3 })
    answer = () => ({ status: 422, body: { detail: 'Only a place Deckster could not measure takes a choice.' } }); res = await r.choices.PUT(req({ choices: { 1: { p1: 'leave' } } }), ctx('t1')); assert.equal(res.status, 422)
    answer = () => ({ status: 404, body: { detail: 'Stage template not found' } }); assert.equal((await r.places.GET(req(''), ctx('t1'))).status, 404)
    answer = () => ({ status: 200, body: '<html>' }); res = await r.previews.GET(req(''), ctx('t1')); assert.equal(res.status, 502)
    answer = () => new Error('connect refused'); res = await r.previews.GET(req(''), ctx('t1')); assert.equal(res.status, 502)
    answer = () => ({ status: 502, body: 'bad gateway' }); res = await r.previews.GET(req(''), ctx('t1')); assert.equal(res.status, 502)
    for (const out of [await r.previews.GET(req(''), ctx('t1')), await r.draw.POST()]) { const text = await out.clone().text(); assert.ok(!text.includes('sekret') && !text.includes('trusted-user')) }
  })
  await acheck('4. an unconfigured Director or token is a plain 503 (no names, no token)', async () => {
    reset(); setEnv({ ...ON, COMPOSER_FRONTDOOR_TOKEN: undefined }); let res = await mods().previews.GET(req(''), ctx('t1')); assert.equal(res.status, 503)
    setEnv({ ...ON, COMPOSER_DIRECTOR_URL: 'https://evil.example.test' }); res = await mods().previews.GET(req(''), ctx('t1')); assert.equal(res.status, 503)
    setEnv({ ...ON, COMPOSER_DIRECTOR_URL: undefined }); res = await mods().previews.GET(req(''), ctx('t1')); assert.equal(res.status, 503)
    assert.equal(upstream.length, 0)
  })
  check('4. the relay logs nothing and returns no response header of Director\'s', () => {
    const src = fromDisk('lib/studio-templates-live-relay.ts') + Object.values(routeFiles).map(fromDisk).join('')
    assert.ok(!/console\.|logger|print\(/.test(src)); assert.ok(!/response\.headers|\.headers\.get/.test(src))
  })
}

// ---- 5. with the switch off the screens are the base's screens, byte for byte ---------------------------------------------------------------------------------------------------------
const fixtures = ld => {
  const M2 = ld(`${T}/model.ts`), S = ld(`${T}/screens.tsx`), D = ld(`${T}/dialogs.tsx`)
  const row = (id, name, extra = {}) => ({ id, name, created_at: '2026-10-29T10:00:00Z', updated_at: '2026-10-29T10:00:00Z', slide_count: 9, usage_count: 0, blueprint_generation_method: 'llm', blueprint_enrichment_status: 'complete', template_purity_status: 'clean', ...extra })
  const composer = (id, name, extra = {}) => row(id, name, { stage_template_summary: { slide_count: 9, schema_version: 'v1', sha256: 'abc' }, ...extra })
  const rows = [composer('c1', 'J1-rollout-40-stores.pptx \u2014 upload 2026-10-29 14:52 UTC [3f2a9c1e-7b44-4d0a-9f51-2b8e6a1c0d77]'), composer('c2', 'Q3 board update'), row('s1', 'Operating model review', { blueprint_enrichment_status: 'running' }), row('s2', 'Board update', { blueprint_enrichment_status: 'failed' })]
  const tpls = rows.map(M2.toTpl)
  const places = [{ kind: 't', name: 'Title', fits: ['One headline, up to 14 words'], gives: [], stays: false, asPicture: false }, { kind: 'g', name: 'Table', fits: [], gives: [], stays: false, asPicture: false }, { kind: 'c', name: 'Chart', fits: [], gives: ['Revenue by month'], stays: false, asPicture: false },
    { kind: 'p', name: 'Picture', fits: [], gives: [], stays: true, asPicture: false }, { kind: 'c', name: 'Locked chart', fits: [], gives: [], stays: true, asPicture: true }, { kind: 'x', name: 'Rows with icons', fits: [], gives: [], stays: false, asPicture: false }]
  const slides = [{ n: 1, title: 'Cover', places, counts: null, partly: true, kinds: ['Text', 'Table'] }, { n: 2, title: 'Results', places: [places[0]], counts: null, partly: false, kinds: ['Text'] }, { n: 3, title: 'Counts only', places: null, counts: { editable: 3, picture: 1, dropped: 1, textListed: 0, floor: false }, partly: true, kinds: [] }, { n: 4, title: 'Unknown', places: null, counts: null, partly: false, kinds: [] }]
  const unread = [{ slide: 1, place: 5, name: 'Rows with icons', note: 'Stays as in your file' }, { slide: null, place: null, name: 'A footnote', note: 'Left out' }]
  const pm = (over = {}) => ({ end: false, lost: false, stage: 1, elapsedS: 75, heartbeatS: 4, late: false, done: 3, total: 9, etaS: 150, dots: [true, true, false, false], asIs: true, note: null, detailed: true, ...over })
  const E = React.createElement, html = el => renderToStaticMarkup(el)
  const noop = () => {}
  const screens = {
    card: () => html(E(S.TemplateCard, { t: tpls[0], onOpen: noop })), cardReading: () => html(E(S.TemplateCard, { t: tpls[1], onOpen: noop, reading: 'Reading: 3 of 9 slides' })),
    list: () => html(E(S.TemplatesList, { list: tpls, q: '', onQ: noop, onOpen: noop, onUpload: noop, reading: { name: 'New deck', line: 'Still working', templateId: null }, readingFor: () => null, uploadOff: false })),
    listQ: () => html(E(S.TemplatesList, { list: tpls, q: 'zzz', onQ: noop, onOpen: noop, onUpload: noop, reading: null, readingFor: () => null, uploadOff: true })),
    hero: () => html(E(S.Hero, { onFile: noop, onStudioDeck: noop })), choose: () => html(E(S.UploadChoose, { onFile: noop, off: false })),
    progressEarly: () => html(E(S.ProgressCard, { name: 'Deck', sendPct: null, m: pm({ stage: 1 }), problem: null, retryable: false, onUseNow: noop, onTryAgain: null, onDismiss: noop, usingNow: false })),
    progressLate: () => html(E(S.ProgressCard, { name: 'Deck', sendPct: null, m: pm({ stage: 3, late: true }), problem: 'Still working', retryable: false, onUseNow: noop, onTryAgain: null, onDismiss: noop, usingNow: false })),
    progressEnd: () => html(E(S.ProgressCard, { name: 'Deck', sendPct: null, m: pm({ stage: 3, end: true, note: 'It stopped.' }), problem: null, retryable: true, onUseNow: null, onTryAgain: noop, onDismiss: noop, usingNow: false })),
    progressSend: () => html(E(S.ProgressCard, { name: 'Deck', sendPct: 40, m: null, problem: null, retryable: false, onUseNow: null, onTryAgain: null, onDismiss: noop, usingNow: false })),
    read: () => html(E(S.ReadScreen, { slides, unread, onSlide: noop, onMiss: noop, onOk: noop, unknown: false })), readUnknown: () => html(E(S.ReadScreen, { slides: [], unread: [], onSlide: noop, onMiss: noop, onOk: noop, unknown: true })),
    slide: () => html(E(S.SlideScreen, { s: slides[0], index: 0, total: 4, place: null, onPlace: noop, onTurn: noop, onBack: noop })),
    slideX: () => html(E(S.SlideScreen, { s: slides[0], index: 0, total: 4, place: 5, onPlace: noop, onTurn: noop, onBack: noop })),
    slideT: () => html(E(S.SlideScreen, { s: slides[0], index: 0, total: 4, place: 0, onPlace: noop, onTurn: noop, onBack: noop })),
    slideC: () => html(E(S.SlideScreen, { s: slides[0], index: 0, total: 4, place: 4, onPlace: noop, onTurn: noop, onBack: noop })),
    slideCounts: () => html(E(S.SlideScreen, { s: slides[2], index: 2, total: 4, place: null, onPlace: noop, onTurn: noop, onBack: noop })), slideNone: () => html(E(S.SlideScreen, { s: slides[3], index: 3, total: 4, place: null, onPlace: noop, onTurn: noop, onBack: noop })),
    save: () => html(E(S.SaveScreen, { name: 'Q3 board update', onName: noop, canRename: true, onBack: noop, onSave: noop, saving: false })), saveNo: () => html(E(S.SaveScreen, { name: '', onName: noop, canRename: false, onBack: noop, onSave: noop, saving: true })),
    one: () => html(E(S.OneScreen, { t: tpls[1], slides, canUse: true, useHeld: null, useOriginal: true, newTopic: true, busy: false, onBack: noop, onUse: noop, onCopy: noop, onMore: noop, onRedraw: noop, onRead: noop, reading: null })),
    onePrepared: () => html(E(S.OneScreen, { t: { ...tpls[2], readiness: 'prepared' }, slides, canUse: false, useHeld: null, useOriginal: false, newTopic: true, busy: false, onBack: noop, onUse: noop, onCopy: noop, onMore: noop, onRedraw: noop, onRead: noop, reading: null })),
    oneFailed: () => html(E(S.OneScreen, { t: { ...tpls[3], readiness: 'failed' }, slides, canUse: false, useHeld: null, useOriginal: false, newTopic: true, busy: false, onBack: noop, onUse: noop, onCopy: noop, onMore: noop, onRedraw: noop, onRead: noop, reading: null })),
    decks: () => html(E(S.StudioDecks, { decks: [{ id: 'd1', title: 'Summer plan', slides: 12, date: '10 Dec', presentationId: 'p1' }], state: 'ok', onPick: noop, busy: null })),
    miss: () => html(E(D.MissDialog, { unread, onClose: noop, onFix: noop })), useTopic: () => html(E(D.UseDialog, { mode: 'topic', topic: 'A new topic', onTopic: noop, onClose: noop, onGo: noop, busy: false, error: null, minLen: 20 })),
    useSoon: () => html(E(D.UseDialog, { mode: 'soon', topic: '', onTopic: noop, onClose: noop, onGo: noop, busy: false, error: null, minLen: 20 })), copy: () => html(E(D.CopyDialog, { slides: 9, onClose: noop, onGo: noop, busy: false, error: null })),
    more: () => html(E(D.MoreDialog, { t: tpls[0], manage: true, deleteReason: null, onClose: noop, onRename: noop, onDelete: noop })), moreOff: () => html(E(D.MoreDialog, { t: tpls[0], manage: false, deleteReason: 'Not yet', onClose: noop, onRename: noop, onDelete: noop })),
    rename: () => html(E(D.NameDialog, { name: 'X', onName: noop, onClose: noop, onSave: noop, busy: false })), del: () => html(E(D.DelDialog, { name: 'X', onClose: noop, onDelete: noop })), bad: () => html(E(D.BadDialog, { what: 'a.key', why: 'Keynote', onClose: noop, onPick: noop })),
  }
  const model = {
    toTpl: JSON.stringify(rows.map(M2.toTpl).map(t => ({ ...t, raw: undefined }))), unread: JSON.stringify(M2.unreadOf(slides, null)),
    slidesOf: JSON.stringify(M2.slidesOf({ template_blueprint: { slides: [{ slide_index: 0, slide_title: 'Cover', elements: [{ element_key: 'a', purpose: 'p', fixedness: 'variable', atom_contract: { kind: 'text' } }, { element_key: 'b', purpose: 'q', fixedness: 'constant', atom_contract: { kind: 'unknown' } }] }] } }, null, 1)),
  }
  return { screens, model, tpls, slides, M2, S, D, E, html, noop, pm, places, unread }
}
{
  // The same fixtures rendered from the base's sources and from this branch's, with the switch unset and with it unset but the shell on: identical bytes.
  for (const [label, env] of [['unset', {}], ['shell on, live unset', { NEXT_PUBLIC_STUDIO_V4_SHELL: 'true' }], ['shell on, live "false"', { NEXT_PUBLIC_STUDIO_V4_SHELL: 'true', NEXT_PUBLIC_STUDIO_TEMPLATES_LIVE: 'false' }], ['live "true" without the shell', { NEXT_PUBLIC_STUDIO_TEMPLATES_LIVE: 'true' }]]) {
    const baseOk = fromBase(`${T}/screens.tsx`) !== null
    check(`5. [${label}] the base sources are readable (git show ${BASE})`, () => assert.ok(baseOk))
    if (!baseOk) continue
    const b = fixtures(base(env)), h = fixtures(head(env))
    const names = Object.keys(b.screens)
    check(`5. [${label}] ${names.length} screens and dialogs render the same bytes as origin/uat`, () => {
      const diff = names.filter(n => sha(b.screens[n]()) !== sha(h.screens[n]()))
      deq(diff, [])
    })
    check(`5. [${label}] the model helpers (toTpl, unreadOf, slidesOf) give the same answers`, () => deq(h.model, b.model))
  }
  const baseHtml = fixtures(base({})).screens, headHtml = fixtures(head({})).screens
  check('5. the hashes are real (the screens are not empty and differ from one another)', () => { const hs = new Set(Object.keys(baseHtml).map(n => sha(baseHtml[n]()))); assert.ok(hs.size > 25); for (const n of Object.keys(baseHtml)) assert.ok(baseHtml[n]().length > 100, n) })
  check('5. off: no screen carries a live marker, a picture or a box', () => { for (const n of Object.keys(headHtml)) { const out = headHtml[n](); assert.ok(!/data-live|<img|class="ar /.test(out), n) } })
  check('5. off: the four "Coming soon" parts are still notices (previews, boxes, choices, typical time, draw, removing the old words)', () => {
    const f = fixtures(head({}))
    assert.ok(f.screens.list().includes('Draw the previews') && f.screens.list().includes('Coming soon'))
    assert.ok(f.screens.slide().includes('Each place marked on the slide')); assert.ok(f.screens.slideX().includes('Choosing for each place'))
    assert.ok(f.screens.progressEarly().includes('Typical time for a deck of this size')); assert.ok(f.screens.save().includes('Removing the old words and pictures'))
  })
}

// ---- 6. the screens with the switch on ----------------------------------------------------------------------------------------------------------------------------------------------
{
  const f = fixtures(head(LIVE_ENV)), { S, D, M2, E, html, noop, pm, tpls, slides } = f
  const fresh = (url, ms = HOUR) => ({ url, expiresAt: clock.now + ms })
  const tpl = (i, extra = {}) => ({ ...tpls[i], ...extra })
  const live = L.parsePlaces(placesAnswer())

  check('6. title: the record\'s own `title` is the name; a row without one keeps today\'s name; off ignores `title`', () => {
    const row = { id: 'c1', name: 'J1-rollout-40-stores.pptx \u2014 upload 2026-10-29 14:52 UTC [3f2a9c1e-7b44-4d0a-9f51-2b8e6a1c0d77]', stage_template_summary: { slide_count: 9 }, title: ' J1 rollout 40 stores ' }
    assert.equal(M2.toTpl(row).name, 'J1 rollout 40 stores')
    assert.equal(M2.toTpl({ ...row, title: null }).name, row.name); assert.equal(M2.toTpl({ ...row, title: '   ' }).name, row.name); assert.equal(M2.toTpl({ ...row, title: 7 }).name, row.name)
    assert.equal(fixtures(head({})).M2.toTpl(row).name, row.name)
    const withHeadings = fixtures(head({ ...LIVE_ENV, NEXT_PUBLIC_STUDIO_HEADINGS_V2: 'true' })).M2
    assert.equal(withHeadings.toTpl({ ...row, title: null }).name, 'J1-rollout-40-stores'); assert.equal(withHeadings.toTpl(row).name, 'J1 rollout 40 stores')
  })
  check('6. withLive: drawing is "prepared, not checked yet", failed is TP2-19, none / unknown / no read keeps today\'s state; a Studio deck row never gets a cover', () => {
    const t = tpls[1], cover = { status: 'ready', cover: fresh(sig('c')) }
    assert.equal(M2.withLive(t, { status: 'drawing', cover: null }).readiness, 'prepared'); assert.equal(M2.withLive(t, { status: 'failed', cover: null }).readiness, 'failed')
    for (const info of [{ status: 'none', cover: null }, { status: null, cover: null }, cover, undefined]) assert.equal(M2.withLive(t, info).readiness, t.readiness)
    assert.equal(M2.withLive(t, cover).cover.url, sig('c')); assert.equal(M2.withLive(t, undefined).cover, null); assert.equal(M2.withLive(tpls[2], cover).cover, null); assert.equal(M2.withLive(tpls[2], { status: 'failed', cover: null }).readiness, tpls[2].readiness)
  })
  check('6. cards: a fresh cover is the picture; none, or one past its expiry, is "No preview yet" (never a stale link)', () => {
    const card = c => html(E(S.TemplateCard, { t: tpl(1, { cover: c }), onOpen: noop }))
    assert.ok(card(fresh(sig('cv'))).includes(`<img class="pic" src="${sig('cv').replace(/&/g, '&amp;')}"`)); assert.ok(!card(fresh(sig('cv'))).includes('No preview yet'))
    for (const c of [null, fresh(sig('old'), -1), fresh(sig('old'), 0)]) { const out = card(c); assert.ok(out.includes('No preview yet') && !out.includes('<img'), JSON.stringify(c)) }
  })
  check('6. cards: a Studio deck (cover null) and an unread library (cover undefined) both read "No preview yet"', () => {
    assert.ok(html(E(S.TemplateCard, { t: tpl(2, { cover: null }), onOpen: noop })).includes('No preview yet')); assert.ok(html(E(S.TemplateCard, { t: tpls[2], onOpen: noop })).includes('No preview yet'))
  })
  check('6. cards: while reading, the reading tile shows, not the cover', () => { const out = html(E(S.TemplateCard, { t: tpl(1, { cover: fresh(sig('cv')) }), onOpen: noop, reading: 'Reading: 3 of 9 slides' })); assert.ok(out.includes('Reading: 3 of 9') && !out.includes('<img')) })
  check('6. "Draw the previews": a live button with the count; drawing disables it; nothing missing shows no banner; no preview state anywhere keeps today\'s notice', () => {
    const list = draw => html(E(S.TemplatesList, { list: tpls, q: '', onQ: noop, onOpen: noop, onUpload: noop, reading: null, readingFor: () => null, uploadOff: false, draw }))
    let out = list({ missing: 6, drawing: false, onDraw: noop }); assert.ok(out.includes('These 6 were uploaded before previews existed') && out.includes('>Draw the previews</button>') && !out.includes('Coming soon') && !/Draw the previews<\/button>.*disabled/.test(out))
    out = list({ missing: 1, drawing: false, onDraw: noop }); assert.ok(out.includes('One template was uploaded before previews existed. It works'))
    out = list({ missing: 0, drawing: true, onDraw: noop }); assert.ok(out.includes('Deckster is drawing the previews') && /<button[^>]*disabled[^>]*>Drawing the previews…/.test(out))
    out = list({ missing: 0, drawing: false, onDraw: noop }); assert.ok(!out.includes('uploaded before previews existed') && !out.includes('Draw the previews') && !out.includes('Coming soon'))
    out = list(undefined); assert.ok(out.includes('Coming soon') && out.includes('Draw the previews'))
  })
  check('6. the clock card: a typical-time line (live), nothing (live, none yet: TR-D1), and today\'s notice (off)', () => {
    const card = typical => html(E(S.ProgressCard, { name: 'Deck', sendPct: null, m: pm({ stage: 1 }), problem: null, retryable: false, onUseNow: noop, onTryAgain: null, onDismiss: noop, usingNow: false, typical }))
    let out = card('Typical time for a deck of this size: 3 to 6 minutes'); assert.ok(out.includes('data-live-typical') && out.includes('3 to 6 minutes') && !out.includes('Coming soon'))
    out = card(null); assert.ok(!out.includes('Typical time') && !out.includes('data-live-typical')); assert.ok(card(undefined).includes('Typical time for a deck of this size <span class="soon">Coming soon</span>'))
    out = html(E(S.ProgressCard, { name: 'Deck', sendPct: null, m: pm({ stage: 3 }), problem: null, retryable: false, onUseNow: noop, onTryAgain: null, onDismiss: noop, usingNow: false, typical: 'x' })); assert.ok(!out.includes('data-live-typical'))
  })
  check('6. the read view: a small picture per slide while fresh, "No preview yet" for the rest and for an expired one', () => {
    const out = html(E(S.ReadScreen, { slides, unread: [], onSlide: noop, onMiss: noop, onOk: noop, unknown: false, thumb: n => (n === 1 ? fresh(sig('s1')) : n === 2 ? fresh(sig('s2'), -1) : null) }))
    assert.equal((out.match(/<img/g) || []).length, 1); assert.equal((out.match(/No preview yet/g) || []).length, 3)
  })
  check('6. one template: the cards take thumbs; prepared and failed keep their words and the redraw button', () => {
    const one = (t, thumb) => html(E(S.OneScreen, { t, slides, canUse: false, useHeld: null, useOriginal: true, newTopic: true, busy: false, onBack: noop, onUse: noop, onCopy: noop, onMore: noop, onRedraw: noop, onRead: noop, reading: null, thumb }))
    const th = n => fresh(sig(`o${n}`))
    let out = one(tpl(1, { readiness: 'ready' }), th); assert.equal((out.match(/<img/g) || []).length, 4); assert.ok(out.includes('Ready'))
    out = one(tpl(1, { readiness: 'prepared' }), th); assert.ok(out.includes('Prepared, not checked yet') && out.includes('Deckster draws every slide once'))
    out = one(tpl(1, { readiness: 'failed' }), () => null); assert.ok(out.includes('The preview could not be drawn') && out.includes('Draw it again') && !out.includes('<img'))
  })
  const sl = () => L.applyPlaces(slides.map(s => ({ ...s, places: null, partly: false, kinds: [] })), live)
  const slideOf = (n, props = {}) => { const s = sl().find(x => x.n === n); return html(E(S.SlideScreen, { s, index: n - 1, total: 3, place: null, onPlace: noop, onTurn: noop, onBack: noop, live: { src: fresh(sig(`l${n}`)), canvas: { w: 1920, h: 1080 }, onEnlarge: noop, onBad: noop, onChoice: noop, saving: false }, ...props })) }
  check('6. slide view: the picture, one box per place at its place (percent of the 1920 x 1080 canvas), the names, the enlarge link', () => {
    const out = slideOf(1)
    assert.ok(out.includes(`<img class="pic" src="${sig('l1').replace(/&/g, '&amp;')}"`) && out.includes('data-live-slide="picture"'))
    assert.equal((out.match(/class="ar /g) || []).length, 4); assert.ok(out.includes('left:5%;top:5%;width:50%;height:25%'), out.slice(0, 0))
    for (const name of ['Text 1', 'Text 2', 'Picture']) assert.ok(out.includes(`aria-label="${name}"`)); assert.ok(out.includes('class="ar x"')); assert.ok(out.includes('Enlarge the slide')); assert.ok(out.includes('Select a place on the slide, or in the list.')); assert.ok(!out.includes('Each place marked on the slide'))
  })
  check('6. slide view: the selected place is marked on the picture and the list; no picture means the boxes on an empty slide (TP2-35)', () => {
    let out = slideOf(1, { place: 1 }); assert.ok(/class="ar t on"[^>]*aria-pressed="true"/.test(out))
    out = slideOf(1, { live: { src: null, canvas: { w: 1920, h: 1080 }, onEnlarge: noop, onBad: noop, onChoice: noop, saving: false } })
    assert.ok(out.includes('data-live-slide="empty"') && out.includes('An empty slide') && !out.includes('<img') && out.includes('class="ar ') && !out.includes('Enlarge the slide') && out.includes('There is no picture of this slide'))
    out = slideOf(1, { live: { src: fresh(sig('x'), -1), canvas: { w: 1920, h: 1080 }, onEnlarge: noop, onBad: noop, onChoice: noop, saving: false } }); assert.ok(out.includes('data-live-slide="empty"') && !out.includes('<img'))
  })
  check('6. slide view: a template with no index (places: []) renders without boxes, as today (picture alone, or "No preview yet"), and keeps the notice', () => {
    const none = { n: 3, title: 'Empty', places: [{ kind: 't', name: 'Title', fits: [], gives: [], stays: false, asPicture: false }], counts: null, partly: false, kinds: [] }
    for (const src of [fresh(sig('p')), null]) {
      const out = html(E(S.SlideScreen, { s: none, index: 2, total: 3, place: null, onPlace: noop, onTurn: noop, onBack: noop, live: { src, canvas: { w: 1920, h: 1080 }, onEnlarge: noop, onBad: noop, onChoice: noop, saving: false } }))
      assert.ok(!out.includes('class="ar ')); assert.ok(out.includes('Each place marked on the slide') && out.includes('Coming soon')); assert.equal(out.includes('<img'), !!src); assert.equal(out.includes('No preview yet'), !src)
    }
    const out = html(E(S.SlideScreen, { s: { ...none, places: null }, index: 2, total: 3, place: null, onPlace: noop, onTurn: noop, onBack: noop, live: { src: null, canvas: { w: 1920, h: 1080 }, onEnlarge: noop, onBad: noop, onChoice: noop, saving: false } })); assert.ok(out.includes('No preview yet') && !out.includes('class="ar '))
  })
  check('6. a place with no box is in the list but not drawn', () => {
    const s = L.applyPlaces([slideRow(1, 'x')], L.parsePlaces({ slides: [{ n: 1, places: [place('a', 'text'), place('b', 'text', { box: null })] }] }))[0]
    const out = html(E(S.SlideScreen, { s, index: 0, total: 1, place: null, onPlace: noop, onTurn: noop, onBack: noop, live: { src: fresh(sig('z')), canvas: { w: 1920, h: 1080 }, onEnlarge: noop, onBad: noop, onChoice: noop, saving: false } }))
    assert.equal((out.match(/class="ar /g) || []).length, 1); assert.equal((out.match(/class="rw pr2"/g) || []).length, 2)
  })
  check('6. the words that fit are on the place: "Up to 14 words, 2 lines"; a table\'s columns; a measured place has no choice buttons', () => {
    let out = slideOf(1, { place: 0 }); assert.ok(out.includes('Up to 14 words, 2 lines') && !out.includes('data-live-choice'))
    out = slideOf(2, { place: 0 }); assert.ok(out.includes('5 columns'))
  })
  check('6. a place it could not measure takes a choice: both buttons live, the saved one pressed; the list says what it does', () => {
    let out = slideOf(1, { place: 3 }); assert.ok(out.includes('data-live-choice') && !out.includes('Choosing for each place') && !/<button[^>]*disabled[^>]*aria-pressed/.test(out))
    assert.ok(/<button type="button" aria-pressed="true"><b>Keep it as in your file/.test(out) && /<button type="button" aria-pressed="false"><b>Leave it out/.test(out))
    out = slideOf(2, { place: 2 }); assert.ok(/aria-pressed="false"><b>Keep it as in your file/.test(out) && /aria-pressed="true"><b>Leave it out/.test(out))
    out = slideOf(1, { place: 3, live: { src: null, canvas: { w: 1920, h: 1080 }, onEnlarge: noop, onBad: noop, onChoice: noop, saving: true } }); assert.ok(/<button type="button" disabled=""[^>]*><b>Keep it as in your file/.test(out) || /disabled=""[^>]*aria-pressed="true"/.test(out))
  })
  check('6. the unread list says what each choice does (stays as in your file / left out)', () => {
    const notes = M2.unreadOf(sl(), null).map(u => `${u.slide}:${u.name}:${u.note}`)
    deq(notes, ['1:Place:Stays as in your file', '2:Text:Left out'])
    const out = html(E(D.MissDialog, { unread: M2.unreadOf(sl(), null), onClose: noop, onFix: noop })); assert.ok(out.includes('Left out') && out.includes('Stays as in your file'))
  })
  check('6. the lightbox: the large picture with the same boxes, in a dialog with a close button', () => {
    const s = sl()[0], out = html(E(D.LightboxDialog, { n: 1, src: fresh(sig('big')), canvas: { w: 1920, h: 1080 }, places: s.places, selected: 0, onPlace: noop, onBad: noop, onClose: noop }))
    assert.ok(out.includes('role="dialog"') && out.includes('dlg wide') && out.includes('aria-label="Slide 1"') && out.includes('lv lg') && out.includes(sig('big').replace(/&/g, '&amp;')) && (out.match(/class="ar /g) || []).length === 4 && out.includes('aria-label="Close"'))
  })
  check('6. Save: both choices live and pressed by the choice; the three small pictures follow it; off they stay disabled', () => {
    const save = (keep, thumb) => html(E(S.SaveScreen, { name: 'Q3', onName: noop, canRename: true, onBack: noop, onSave: noop, saving: false, live: { keep, onKeep: noop, thumb, onBad: noop } }))
    let out = save(false, n => fresh(sig(`d${n}`))); assert.ok(out.includes('data-live-keep') && !out.includes('Removing the old words and pictures') && /aria-pressed="true"><b>The design only/.test(out) && /aria-pressed="false"><b>The design and the original/.test(out)); assert.equal((out.match(/<img/g) || []).length, 4)
    out = save(true, () => null); assert.ok(/aria-pressed="true"><b>The design and the original/.test(out) && !out.includes('<img') && (out.match(/No preview yet/g) || []).length === 4)
  })
  check('6. no screen shows a picture address past its expiry (every picture path checks the clock)', () => {
    const past = fresh(sig('gone'), -1000)
    const outs = [html(E(S.TemplateCard, { t: tpl(1, { cover: past }), onOpen: noop })), html(E(S.ReadScreen, { slides, unread: [], onSlide: noop, onMiss: noop, onOk: noop, unknown: false, thumb: () => past })),
      slideOf(1, { live: { src: past, canvas: { w: 1920, h: 1080 }, onEnlarge: noop, onBad: noop, onChoice: noop, saving: false } }), html(E(D.LightboxDialog, { n: 1, src: past, canvas: { w: 1920, h: 1080 }, places: [], selected: null, onPlace: noop, onBad: noop, onClose: noop })),
      html(E(S.SaveScreen, { name: 'x', onName: noop, canRename: true, onBack: noop, onSave: noop, saving: false, live: { keep: false, onKeep: noop, thumb: () => past, onBad: noop } }))]
    for (const out of outs) assert.ok(!out.includes('gone'))
  })
  check('6. the time moves: a picture fresh at one moment is not shown an hour later (the clock is read when it is drawn)', () => {
    const src = fresh(sig('tick'), 10 * 60 * 1000), draw = () => html(E(S.TemplateCard, { t: tpl(1, { cover: src }), onOpen: noop }))
    assert.ok(draw().includes('<img')); clock.now += 11 * 60 * 1000; assert.ok(!draw().includes('<img')); clock.now -= 11 * 60 * 1000
  })
}

// ---- 7. source-level guards -----------------------------------------------------------------------------------------------------------------------------------------------------------------
{
  const container = fromDisk(`${T}/sv2-templates.tsx`), hooks = fromDisk(`${T}/use-template-live.ts`), parts = fromDisk(`${T}/live-parts.tsx`), liveTs = fromDisk(`${T}/live.ts`)
  const code = s => s.split('\n').filter(l => !/^\s*(\/\/|\/\*|\*)/.test(l)).join('\n')
  check('7. the container reads the switch once, from the helper, and every live hook is given it (off: no request is made)', () => {
    assert.equal((container.match(/studioTemplatesLiveOn\(\)/g) || []).length, 1); assert.ok(/const LIVE = studioTemplatesLiveOn\(\)/.test(container))
    for (const call of container.match(/use(LiveLibrary|LivePreviews|LivePlaces|TypicalLine)\([^\n]*\)/g)) assert.ok(/LIVE|liveTpl/.test(call), call)
  })
  check('7. the hooks do nothing unless enabled (every effect returns before asking)', () => {
    for (const fn of ['useLiveLibrary', 'useLivePreviews', 'useLivePlaces', 'useTypicalLine']) assert.ok(new RegExp(`export function ${fn}\\(`).test(hooks))
    assert.ok(/if \(enabled\) void refresh\(true\)/.test(hooks)); assert.ok(/if \(!enabled \|\| !id\)/.test(hooks)); assert.ok(/if \(!enabled \|\| !slides/.test(hooks)); assert.ok(/if \(!enabled \|\| !lib/.test(hooks)); assert.ok(/if \(!enabled \|\| !drawing\)/.test(hooks))
  })
  check('7. the picture links are refetched before they expire, when a picture does not load, and (floor) not in a loop', () => {
    assert.ok(/expiresAt - EXPIRY_MARGIN_MS/.test(hooks)); assert.ok(/REFETCH_FLOOR_MS/.test(hooks)); assert.ok(/onError=\{onBad\}/.test(parts))
    assert.ok(/onBad=\{LIVE \? \(\) => \{ void lib\.refresh\(\) \} : undefined\}/.test(container)); assert.ok(/onBad=\{liveTpl \? pv\.refetch : undefined\}/.test(container))
    assert.ok(/refetch = useCallback\(\(\) =>/.test(hooks))
  })
  check('7. the only place the new reads are made is live.ts (no fetch in a component or a hook)', () => {
    for (const [n, s] of [['container', container], ['hooks', hooks], ['parts', parts]]) assert.ok(!/\bfetch\(/.test(code(s)), n)
    assert.equal((code(liveTs).match(/fetcher\(/g) || []).length, 2); assert.ok(!/localStorage|sessionStorage|document\.cookie/.test(code(liveTs) + code(hooks) + code(parts)))
  })
  check('7. no token, user id or secret is read in the browser code; env reads stay literal NEXT_PUBLIC_*', () => {
    const all = [container, hooks, parts, liveTs, fromDisk('lib/studio-templates-live.ts')].map(code).join('\n')
    assert.ok(!/COMPOSER_FRONTDOOR_TOKEN|Authorization|X-Composer-User-Id|process\.env\[/.test(all)); for (const m of all.matchAll(/process\.env\.([A-Z0-9_]+)/g)) assert.ok(m[1].startsWith('NEXT_PUBLIC_'), m[1])
  })
  check('7. the Save choice uses the page\'s own blueprint save (no new purity route), never when already clean, never for "with the original"', () => {
    assert.ok(/updateTemplateBlueprint\(t\.id, blueprint\)/.test(container) && /LIVE && tpl && tpl\.composer && !keep && tpl\.raw\.template_purity_status !== 'clean'/.test(container)); assert.ok(/setKeep\(tpl\.raw\.template_purity_status !== 'clean'\)/.test(container))
    assert.ok(/The original content could not be removed\. The template is saved as uploaded\./.test(container))
  })
  check('7. a choice that cannot be saved goes back and says so; the PUT carries every choice', () => {
    assert.ok(/lp\.set\(before\); toast\.say\('Your choice could not be saved\. Try again\.'\)/.test(container)); assert.ok(/choicesBody\(before, change\)/.test(container))
  })
  check('7. an answer for another number of slides is not used (boxes never land on the wrong slide)', () => { assert.ok(/placesFit\(lp\.data, tpl\?\.slides \?\? null\)/.test(container)) })
  check('7. the files this package adds are the card\'s; the five relay paths exist', () => {
    for (const f of ['lib/studio-templates-live.ts', 'lib/studio-templates-live-relay.ts', 'app/api/templates/typical-time/route.ts', 'app/api/templates/previews/draw-missing/route.ts', 'app/api/templates/[id]/previews/route.ts', 'app/api/templates/[id]/places/route.ts', 'app/api/templates/[id]/place-choices/route.ts', `${T}/live.ts`, `${T}/live-parts.tsx`, `${T}/use-template-live.ts`, `${T}/templates-live.css`]) assert.ok(fs.existsSync(path.join(root, f)), f)
  })
}

console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
