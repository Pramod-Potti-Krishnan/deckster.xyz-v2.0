import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'
import { STUDIO_CALL_TILE_BASE, STUDIO_CALL_TILE_SCOPE, stripStudioCallTile } from './studio-call-tile-strip.mjs'
import { LATER_CHANGE_FILES, LATER_STRIPS } from './studio-later-changes.mjs'
import { stripKnowledgeSearch } from './studio-knowledge-search-strip.mjs' // LATER-CHANGES: registry read (KNOWLEDGE-SEARCH): the Studio chat search moment (registered after this change) adds two lines to the registry; this proof reads the registry as the change before left it
import { stripChatV2 } from './studio-chat-v2-strip.mjs' // CHAT-V2 (PK-2012-K, registered after this change): the Studio chat panel's top bar and bottom box mark lines in the Builder page and add two registry lines; this proof reads both as the change before left them

const read = relative => readFileSync(new URL('../' + relative, import.meta.url), 'utf8')

function load(relative, env, dependencies = {}) {
  const compilerOptions = { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  const source = ts.transpileModule(read(relative), { compilerOptions }).outputText
  const exports = {}
  vm.runInNewContext(source, {
    exports,
    require: (name) => {
      assert.ok(Object.hasOwn(dependencies, name), 'Unexpected dependency ' + name)
      return dependencies[name]
    },
    process: { env },
  })
  return exports
}

const geometry = load('lib/avatar-tile-playback.ts', {})
const model = (env = {}) => load('lib/studio-call-painted-boxes.ts', env, { './avatar-tile-playback': geometry })
const identity = { index: 2, id: 'synthetic-slide-three' }
const plane = { x: 0, y: 0, w: 1920, h: 1080 }
const reply = (changes = {}) => ({
  success: true, action: 'getPaintedBoxes', version: 1, slideIndex: identity.index,
  slideId: identity.id, settled: true, slide: plane, boxes: [], ...changes,
})
const plain = value => JSON.parse(JSON.stringify(value))
const yes = () => true
const slide = { x: 0, y: 0, width: 1920, height: 1080 }

test('the public flag accepts only exact true', () => {
  for (const value of [undefined, 'false', 'True', '1', ' true ']) {
    assert.equal(model({ NEXT_PUBLIC_STUDIO_COMP3_CALL_TILE_ENABLED: value }).STUDIO_COMP3_CALL_TILE_ENABLED, false)
  }
  assert.equal(model({ NEXT_PUBLIC_STUDIO_COMP3_CALL_TILE_ENABLED: 'true' }).STUDIO_COMP3_CALL_TILE_ENABLED, true)
})

test('a native slide notice has exactly the four public identity fields', () => {
  const { isStudioSlideShownNotice: isNotice } = model()
  const valid = { type: 'deckster:slide-shown', version: 1, slideIndex: 0, slideId: 'synthetic-a' }
  assert.equal(isNotice(valid), true)
  assert.equal(isNotice({ ...valid, slideIndex: 2, slideId: 'synthetic-c' }), true)
  for (const patch of [
    { type: 'slidechanged' }, { version: '1' }, { version: 2 },
    { slideIndex: -1 }, { slideIndex: 1.1 }, { slideIndex: '0' }, { slideIndex: Infinity },
    { slideId: '' }, { slideId: ' synthetic-a ' }, { slideId: null },
    { boxes: [] }, { requestId: 'fixture-reply' },
  ]) assert.equal(isNotice({ ...valid, ...patch }), false, JSON.stringify(patch))
  assert.equal(isNotice({ type: valid.type, version: valid.version, slideIndex: valid.slideIndex }), false)
  assert.equal(isNotice(Object.assign(Object.create({ slideId: valid.slideId }), {
    type: valid.type, version: valid.version, slideIndex: valid.slideIndex, boxes: [],
  })), false)
  assert.equal(isNotice(null), false)
})

test('requires literal identity, version, complete in-plane geometry and no more than 200 boxes', () => {
  const { readStudioCallPaintedBoxes: readBoxes } = model()
  const box = { x: 10, y: 20, w: 30, h: 40 }
  for (const change of [
    { success: 'true' }, { success: false }, { action: 'getCurrentSlideInfo' }, { version: 2 },
    { slideIndex: 1 }, { slideIndex: '2' }, { slideId: 'different-slide' }, { settled: 'true' },
    { slide: { ...plane, x: 1 } }, { slide: { ...plane, w: 1600 } }, { boxes: null },
    { boxes: Array.from({ length: 201 }, () => box) },
    ...[{ h: 0 }, { w: Infinity }, { x: NaN }, { y: -1 }, { w: 2000 }, { h: 1080 }, { x: '10' }]
      .map(shape => ({ boxes: [{ ...box, ...shape }] })),
  ]) assert.equal(readBoxes(reply(change), identity), null, JSON.stringify(change))

  assert.deepEqual(plain(readBoxes(reply(), identity)), { settled: true, boxes: [] })
  assert.deepEqual(plain(readBoxes(reply({ boxes: [box], settled: false }), identity)),
    { settled: false, boxes: [{ x: 10, y: 20, width: 30, height: 40 }] })
  assert.equal(readBoxes(reply({ boxes: Array.from({ length: 200 }, () => box) }), identity).boxes.length, 200)
})

test('only unsettled responses retry, at most six times, and stale responses cannot commit', async () => {
  const { settleStudioCallPaintedBoxes: settle } = model()
  let reads = 0
  const waits = []
  const wait = async ms => { waits.push(ms) }
  assert.equal(await settle(identity, async () => { reads++; return reply({ settled: false }) }, wait, yes), null)
  assert.equal(reads, 7)
  assert.deepEqual(waits, [500, 500, 500, 500, 500, 500])

  reads = 0
  const result = await settle(identity, async () => reply({ settled: ++reads > 1 }), wait, yes)
  assert.equal(result.length, 0)
  assert.equal(reads, 2)

  reads = 0
  assert.equal(await settle(identity, async () => { reads++; return reply({ slideId: 'changed' }) }, wait, yes), null)
  assert.equal(reads, 1)
  let current = true
  assert.equal(await settle(identity, async () => { current = false; return reply() }, wait, () => current), null)
  current = true
  assert.equal(await settle(identity, async () => reply({ settled: false }), async () => { current = false }, () => current), null)
})

test('Reveal projection accounts for letterbox, CSS scaling and the supported scale range', () => {
  const { projectStudioCallSlide: project } = model()
  assert.deepEqual(plain(project({ x: 50, y: 60, width: 960, height: 720 }, 960, 720)),
    { x: 50, y: 150, width: 960, height: 540 })
  assert.deepEqual(plain(project({ x: 50, y: 60, width: 480, height: 360 }, 960, 720)),
    { x: 50, y: 105, width: 480, height: 270 })
  assert.deepEqual(plain(project({ x: 0, y: 0, width: 7680, height: 4320 }, 7680, 4320)),
    { x: 960, y: 540, width: 5760, height: 3240 })
  assert.equal(project({ x: 0, y: 0, width: 100, height: 100 }, 100, 100), null)
  assert.equal(project({ x: 0, y: 0, width: 500, height: 500 }, 0, 0), null)
})

test('four corners use 12.5% size, 24 px margins, and reject even subpixel foreground or chat overlap', () => {
  const { chooseStudioCallCorner: corner, overlapsStudioCallRect: overlaps } = model()
  const first = { x: 1656, y: 921, width: 240, height: 135 }
  const leftBottom = { ...first, x: 24 }
  const rightTop = { ...first, y: 24 }
  const leftTop = { ...rightTop, x: 24 }
  assert.deepEqual(plain(corner(slide, [], [], yes)), first)
  const subpixel = { x: 1895.98, y: 1055.98, width: 0.1, height: 0.1 }
  assert.ok(overlaps(first, subpixel))
  assert.deepEqual(plain(corner(slide, [subpixel], [], yes)), leftBottom)
  assert.deepEqual(plain(corner(slide, [subpixel], [leftBottom], yes)), rightTop)
  assert.deepEqual(plain(corner(slide, [first, rightTop], [leftBottom], yes)), leftTop)
  assert.equal(corner(slide, [first, rightTop, leftBottom, leftTop], [], yes), null)
  assert.equal(corner(slide, [], [], () => false), null)
  assert.equal(corner({ x: 0, y: 0, width: 48, height: 27 }, [], [], yes), null)
  assert.equal(overlaps(first, { ...leftBottom, x: first.x + first.width }), false)
})

test('compact chip fits only in measured off-slide call space', () => {
  const { studioCallChipRect: chip } = model()
  const dock = { x: 1930, y: 10, width: 300, height: 400 }
  assert.deepEqual(plain(chip(dock, slide)), { x: 1970, y: 182, width: 220, height: 56 })
  assert.equal(chip({ ...dock, x: 10 }, slide), null)
  assert.equal(chip({ ...dock, width: 120 }, slide), null)
  assert.equal(chip({ ...dock, height: 55 }, slide), null)
  const unresolvedFrame = { x: 20, y: 30, width: 160, height: 100 }
  const narrowDock = { x: 20, y: 30, width: 160, height: 100 }
  assert.equal(model().projectStudioCallSlide(unresolvedFrame, 160, 100), null)
  assert.equal(chip(narrowDock, unresolvedFrame), null)
})

test('the strip restores shared files byte for byte and preserves unrelated lines', () => {
  assert.ok(LATER_STRIPS.includes(stripStudioCallTile))
  assert.ok(STUDIO_CALL_TILE_SCOPE.every(relative => LATER_CHANGE_FILES.has(relative)))
  for (const relative of [...STUDIO_CALL_TILE_SCOPE.slice(0, 3), 'scripts/studio-later-changes.mjs']) {
    const base = execFileSync('git', ['show', STUDIO_CALL_TILE_BASE + ':' + relative], { encoding: 'utf8' })
    const current = read(relative)
    const suffix = '\n// Existing independent integration\n'
    const issued = stripStudioCallTile(relative, stripChatV2(relative, stripKnowledgeSearch(relative, current)) + suffix)
    assert.ok(issued === base + suffix, relative + ' must restore pinned baseline and preserve unrelated edits')
  }
})
