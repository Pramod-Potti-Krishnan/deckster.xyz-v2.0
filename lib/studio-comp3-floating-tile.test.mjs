// OWNER-G (CA2-231 / COMP-3 / AV-G8 & AV-G10):
// Unit, component, WCAG contrast, AV-G9 copy hygiene, CF-S8 strip, ownership fence,
// and deliberate mutant proof for the Floating Presenter Tile & per-deck opt-in switches.
// Run: node lib/studio-comp3-floating-tile.test.mjs

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import React from 'react'
import * as jsx from 'react/jsx-runtime'
import ts from 'typescript'
import {
  STUDIO_COMP3_TILE_BASE_COMMIT,
  STUDIO_COMP3_TILE_ENV_BLOCK,
  STUDIO_COMP3_TILE_SCOPE_FILES,
  stripStudioComp3Tile,
} from '../scripts/studio-comp3-tile-strip.mjs'
import {
  LATER_CHANGE_FILES,
  LATER_STRIPS,
  stripLaterChanges,
} from '../scripts/studio-later-changes.mjs'

const ROOT = path.resolve(fileURLToPath(new URL('../', import.meta.url)))
const plain = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)))

const LIB_REL = 'lib/studio-comp3-floating-tile.ts'
const TILE_REL = 'components/publish/floating-presenter-tile.tsx'
const CSS_REL = 'components/publish/floating-presenter-tile.css'
const VIEWER_REL = 'components/published-viewer.tsx'
const DIALOG_REL = 'components/publish-dialog.tsx'
const ENV_REL = '.env.example'
const REGISTRY_REL = 'scripts/studio-later-changes.mjs'

const LIB_SRC = fs.readFileSync(path.join(ROOT, LIB_REL), 'utf8')
const TILE_SRC = fs.readFileSync(path.join(ROOT, TILE_REL), 'utf8')
const CSS_SRC = fs.readFileSync(path.join(ROOT, CSS_REL), 'utf8')
const VIEWER_SRC = fs.readFileSync(path.join(ROOT, VIEWER_REL), 'utf8')
const DIALOG_SRC = fs.readFileSync(path.join(ROOT, DIALOG_REL), 'utf8')

// Offline proof: refuse any network access.
globalThis.fetch = () => {
  throw new Error('Network is forbidden in offline COMP-3 proof')
}

let passed = 0
const failed = []

async function check(label, fn) {
  try {
    await fn()
    passed++
    console.log(`PASS ${label}`)
  } catch (err) {
    failed.push(label)
    console.error(`FAIL ${label}: ${err?.stack?.split('\n').slice(0, 4).join(' | ') ?? err}`)
  }
}

class SwapError extends Error {}

function swapOnce(src, target, replacement) {
  const parts = src.split(target)
  if (parts.length !== 2) {
    throw new SwapError(`Expected 1 match for ${JSON.stringify(target.slice(0, 80))}, got ${parts.length - 1}`)
  }
  return parts[0] + replacement + parts[1]
}

let mutantsCaught = 0
const mutantsMissed = []

async function mutant(label, fn) {
  try {
    await fn()
    mutantsMissed.push(label)
    console.error(`MISSED mutant ${label}`)
  } catch (err) {
    if (err instanceof SwapError || err?.code !== 'ERR_ASSERTION') {
      mutantsMissed.push(label)
      console.error(`MISSED mutant ${label}: ${String(err?.message ?? err).slice(0, 140)}`)
    } else {
      mutantsCaught++
      console.log(`CAUGHT mutant ${label}`)
    }
  }
}

function makeMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial))
  return {
    getItem(key) {
      return map.has(key) ? map.get(key) : null
    },
    setItem(key, value) {
      map.set(key, String(value))
    },
    snapshot() {
      return Object.fromEntries(map.entries())
    },
  }
}

function createHarness({ env = {}, libOverride, tileOverride, storageInitial = {}, dark = false } = {}) {
  const storage = makeMemoryStorage(storageInitial)
  let active = null
  const reactStub = {
    ...React,
    useState: (initial) => active.useState(initial),
    useRef: (initial) => active.useRef(initial),
    useEffect: (fn, deps) => active.effect(fn, deps),
    useMemo: (fn, deps) => active.memo(fn, deps),
    useCallback: (fn, deps) => active.memo(() => fn, deps),
  }

  const stubs = {
    react: reactStub,
    'react/jsx-runtime': jsx,
    'lucide-react': new Proxy({}, { get: (_, name) => 'icon-' + String(name) }),
  }

  const context = vm.createContext({
    console,
    Math,
    Number,
    Object,
    Array,
    String,
    Boolean,
    JSON,
    Promise,
    Error,
    encodeURIComponent,
    process: { env: { ...env } },
    window: { localStorage: storage },
    document: { documentElement: { classList: { contains: (cls) => cls === 'dark' && dark } } },
  })

  const cache = new Map()
  function load(rel) {
    if (cache.has(rel)) return cache.get(rel).exports
    let src
    if (rel === LIB_REL && libOverride !== undefined) src = libOverride
    else if (rel === TILE_REL && tileOverride !== undefined) src = tileOverride
    else src = fs.readFileSync(path.join(ROOT, rel), 'utf8')

    const mod = { exports: {} }
    cache.set(rel, mod)
    const out = ts.transpileModule(src, {
      fileName: rel,
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true,
      },
    }).outputText

    const req = (name) => {
      if (name in stubs) return stubs[name]
      if (name.endsWith('.css')) return {}
      if (name.startsWith('@/')) {
        const base = name.slice(2)
        const target = fs.existsSync(path.join(ROOT, base + '.ts')) ? base + '.ts' : base + '.tsx'
        return load(target)
      }
      throw new Error(`Unexpected require ${name} from ${rel}`)
    }

    vm.runInContext(`(function(module,exports,require){${out}\n})`, context, { filename: rel })(
      mod,
      mod.exports,
      req,
    )
    return mod.exports
  }

  function nodes(tree) {
    if (!tree) return []
    if (Array.isArray(tree)) return tree.flatMap(nodes)
    if (typeof tree !== 'object') return []
    return [tree, ...nodes(tree.props?.children)]
  }

  function textOf(tree) {
    if (tree == null || typeof tree === 'boolean') return ''
    if (typeof tree === 'string' || typeof tree === 'number') return String(tree)
    if (Array.isArray(tree)) return tree.map(textOf).join(' ')
    if (typeof tree === 'object') return textOf(tree.props?.children)
    return ''
  }

  function mount(Component, initialProps) {
    let cursor = 0
    const slots = []
    const pending = []
    let dirty = false
    let props = initialProps
    let tree = null
    const same = (a, b) => a?.length === b?.length && a?.every((v, i) => Object.is(v, b[i]))
    const scope = {
      useState(init) {
        const i = cursor++
        if (!slots[i]) slots[i] = { value: typeof init === 'function' ? init() : init }
        return [
          slots[i].value,
          (upd) => {
            const val = typeof upd === 'function' ? upd(slots[i].value) : upd
            if (!Object.is(val, slots[i].value)) {
              slots[i].value = val
              dirty = true
            }
          },
        ]
      },
      useRef(init) {
        const i = cursor++
        if (!slots[i]) slots[i] = { current: init }
        return slots[i]
      },
      memo(fn, deps) {
        const i = cursor++
        if (!slots[i] || !same(slots[i].deps, deps)) slots[i] = { value: fn(), deps }
        return slots[i].value
      },
      effect(fn, deps) {
        const i = cursor++
        const old = slots[i]
        if (!old || !same(old.deps, deps)) {
          const slot = { deps, cleanup: old?.cleanup }
          slots[i] = slot
          pending.push(() => {
            slot.cleanup?.()
            slot.cleanup = fn()
          })
        }
      },
    }

    function render(next = props) {
      props = next
      let loops = 0
      do {
        dirty = false
        cursor = 0
        active = scope
        tree = Component(props)
        while (pending.length) pending.shift()()
        active = null
        assert.ok(++loops < 20, 'Render loop detected')
      } while (dirty || pending.length)
      return tree
    }

    render()
    return {
      render,
      get tree() {
        return tree
      },
      allNodes() {
        return nodes(tree)
      },
      text() {
        return textOf(tree)
      },
      find(fn) {
        return nodes(tree).find(fn)
      },
    }
  }

  return { load, mount, storage }
}

const SLIDE_1920 = { x: 0, y: 0, width: 1920, height: 1080 }

async function runCoreChecks(opts = {}) {
  const hOff = createHarness({ ...opts, env: {} })
  const libOff = hOff.load(LIB_REL)

  // 1. Default-OFF switch
  assert.equal(libOff.STUDIO_COMP3_FLOATING_TILE_FLAG, 'NEXT_PUBLIC_STUDIO_COMP3_FLOATING_TILE_ENABLED')
  assert.equal(libOff.STUDIO_COMP3_FLOATING_TILE_ENABLED, false)
  assert.equal(libOff.isStudioComp3FloatingTileEnabled(undefined), false)
  assert.equal(libOff.isStudioComp3FloatingTileEnabled('false'), false)
  assert.equal(libOff.isStudioComp3FloatingTileEnabled('1'), false)
  assert.equal(libOff.isStudioComp3FloatingTileEnabled('TRUE'), false)
  assert.equal(libOff.isStudioComp3FloatingTileEnabled('true'), true)

  const hOn = createHarness({
    ...opts,
    env: { NEXT_PUBLIC_STUDIO_COMP3_FLOATING_TILE_ENABLED: 'true' },
  })
  const lib = hOn.load(LIB_REL)
  assert.equal(lib.STUDIO_COMP3_FLOATING_TILE_ENABLED, true)

  // 2. AV-G10 geometry reusing OWNER-F's lib/avatar-tile-playback.ts
  assert.deepEqual(plain(lib.computeDefaultTileSizeForSlide(1920)), { width: 240, height: 135 })
  assert.deepEqual(plain(lib.TILE_DEFAULT_SIZE), { width: 240, height: 135 })
  assert.deepEqual(plain(lib.TILE_MIN_SIZE), { width: 160, height: 90 })
  assert.deepEqual(plain(lib.TILE_MAX_SIZE), { width: 480, height: 270 })
  assert.equal(lib.TILE_CORNER_MARGIN_PX, 24)
  assert.deepEqual(plain(lib.TILE_CHIP_MAX_SIZE), { width: 220, height: 56 })
  assert.deepEqual(plain(lib.clampTileChipSize({ width: 300, height: 80 })), { width: 220, height: 56 })

  // 3. Smart placement: empty slide -> bottom-right at 24px inset
  const emptyPlace = lib.pickEmptiestCorner(SLIDE_1920, [], { width: 240, height: 135 })
  assert.equal(emptyPlace.corner, 'bottom-right')
  assert.equal(emptyPlace.overlapArea, 0)
  assert.equal(emptyPlace.startMinimized, false)
  assert.deepEqual(plain(emptyPlace.rect), {
    x: 1920 - 24 - 240,
    y: 1080 - 24 - 135,
    width: 240,
    height: 135,
  })

  // 4. Smart placement: bottom corners occupied -> picks top-right free corner
  const bottomOccupied = [
    { x: 1500, y: 800, width: 400, height: 260 },
    { x: 0, y: 800, width: 400, height: 260 },
  ]
  const topRightPlace = lib.pickEmptiestCorner(SLIDE_1920, bottomOccupied, { width: 240, height: 135 })
  assert.equal(topRightPlace.corner, 'top-right')
  assert.equal(topRightPlace.overlapArea, 0)
  assert.equal(topRightPlace.startMinimized, false)

  // 5. Smart placement: open helper chat panel excluded -> never picks right corners
  const chatRight = [{ x: 1560, y: 0, width: 360, height: 1080 }]
  const chatAvoidPlace = lib.pickEmptiestCorner(SLIDE_1920, [], { width: 240, height: 135 }, 24, chatRight)
  assert.equal(chatAvoidPlace.corner, 'bottom-left')
  assert.equal(chatAvoidPlace.excluded, false)
  assert.equal(chatAvoidPlace.overlapArea, 0)
  assert.equal(chatAvoidPlace.startMinimized, false)

  // 6. Smart placement: all 4 corners covered by content -> auto-minimizes to 220x56 chip
  const fullContent = [{ x: 0, y: 0, width: 1920, height: 1080 }]
  const crowdedPlace = lib.pickEmptiestCorner(SLIDE_1920, fullContent, { width: 240, height: 135 })
  assert.equal(crowdedPlace.startMinimized, true)
  assert.ok(crowdedPlace.chipSize.width <= 220)
  assert.ok(crowdedPlace.chipSize.height <= 56)

  // 7. Drag-snap to nearest non-excluded corner with 24px inset
  const snapTL = lib.snapTileToNearestCorner(SLIDE_1920, { x: 120, y: 90 }, { width: 240, height: 135 })
  assert.equal(snapTL.corner, 'top-left')
  assert.deepEqual(plain(snapTL.rect), { x: 24, y: 24, width: 240, height: 135 })

  const snapAvoidChat = lib.snapTileToNearestCorner(
    SLIDE_1920,
    { x: 1850, y: 980 },
    { width: 240, height: 135 },
    24,
    chatRight,
  )
  assert.equal(snapAvoidChat.corner, 'bottom-left')

  // 7b. DEFECT-1: dragged userCorner ('bottom-right') automatically yields to placementCorner when chat opens
  assert.equal(
    lib.resolveActiveTileCorner({
      userCorner: 'bottom-right',
      placementCorner: 'bottom-left',
      slideRect: SLIDE_1920,
      tileSize: { width: 240, height: 135 },
      marginPx: 24,
      excludedRects: chatRight,
    }),
    'bottom-left',
    'dragged userCorner overlapping chat must yield to placementCorner',
  )
  assert.equal(
    lib.resolveActiveTileCorner({
      userCorner: 'top-left',
      placementCorner: 'bottom-left',
      slideRect: SLIDE_1920,
      tileSize: { width: 240, height: 135 },
      marginPx: 24,
      excludedRects: chatRight,
    }),
    'top-left',
    'dragged userCorner clear of chat stays in userCorner',
  )

  // 8. Aspect-locked 16:9 resize clamped to 160x90..480x270
  assert.deepEqual(plain(lib.resizeTileAspectLocked({ width: 240, height: 135 }, 160)), {
    width: 400,
    height: 225,
  })
  assert.deepEqual(plain(lib.resizeTileAspectLocked({ width: 240, height: 135 }, 900)), {
    width: 480,
    height: 270,
  })
  assert.deepEqual(plain(lib.resizeTileAspectLocked({ width: 240, height: 135 }, -500)), {
    width: 160,
    height: 90,
  })
  assert.deepEqual(plain(lib.resizeTileAspectLocked({ width: 240, height: 135 }, 400, 320)), {
    width: 272,
    height: 153,
  })

  // 9. Room storage match ('deckster.voiceCall.background.v1', default 'studio')
  assert.equal(lib.COMP3_ROOM_STORAGE_KEY, 'deckster.voiceCall.background.v1')
  const roomStore = makeMemoryStorage()
  assert.equal(lib.readComp3Room(roomStore), 'studio')
  roomStore.setItem('deckster.voiceCall.background.v1', 'library')
  assert.equal(lib.readComp3Room(roomStore), 'library')
  roomStore.setItem('deckster.voiceCall.background.v1', 'city')
  assert.equal(lib.readComp3Room(roomStore), 'city')
  roomStore.setItem('deckster.voiceCall.background.v1', 'plain')
  assert.equal(lib.readComp3Room(roomStore), 'plain')
  roomStore.setItem('deckster.voiceCall.background.v1', 'invalid-room')
  assert.equal(lib.readComp3Room(roomStore), 'studio')
  assert.equal(lib.readComp3Room(null), 'studio')

  // 10. AV-G8 per-deck opt-in (both OFF by default, per-deck isolated, immediately reversible)
  const deckStore = makeMemoryStorage()
  assert.deepEqual(plain(lib.readDeckCompanionOptIn(deckStore, 'deck-a')), {
    presenterEnabled: false,
    helperEnabled: false,
  })
  assert.equal(lib.shouldShowFloatingPresenterTile(true, lib.readDeckCompanionOptIn(deckStore, 'deck-a')), false)
  const optedA = lib.writeDeckCompanionOptIn(deckStore, 'deck-a', { presenterEnabled: true })
  assert.deepEqual(plain(optedA), { presenterEnabled: true, helperEnabled: false })
  assert.equal(lib.shouldShowFloatingPresenterTile(true, optedA), true)
  assert.equal(lib.shouldShowFloatingPresenterTile(false, optedA), false)
  // Deck B stays strictly OFF
  assert.deepEqual(plain(lib.readDeckCompanionOptIn(deckStore, 'deck-b')), {
    presenterEnabled: false,
    helperEnabled: false,
  })
  // Reversible immediately
  const reversedA = lib.writeDeckCompanionOptIn(deckStore, 'deck-a', { presenterEnabled: false })
  assert.deepEqual(plain(reversedA), { presenterEnabled: false, helperEnabled: false })
  assert.equal(lib.shouldShowFloatingPresenterTile(true, reversedA), false)

  // 11. WCAG >= 4.5:1 contrast across all light & dark token pairs
  for (const mode of ['light', 'dark']) {
    const t = lib.COMP3_CONTRAST_TOKENS[mode]
    assert.ok(lib.contrastRatio(t.chipFg, t.chipBg) >= 4.5, `${mode} chip fg/bg`)
    assert.ok(lib.contrastRatio(t.chipMutedFg, t.chipBg) >= 4.5, `${mode} chip muted/bg`)
    assert.ok(lib.contrastRatio(t.controlFg, t.controlBg) >= 4.5, `${mode} control fg/bg`)
    assert.ok(lib.contrastRatio(t.captionFg, t.captionBg) >= 4.5, `${mode} caption fg/bg`)
    assert.ok(lib.contrastRatio(t.optInFg, t.optInBg) >= 4.5, `${mode} optIn fg/bg`)
    assert.ok(lib.contrastRatio(t.optInMutedFg, t.optInBg) >= 4.5, `${mode} optIn muted/bg`)
    assert.ok(lib.contrastRatio('#ffffff', t.optInTrackOn) >= 4.5, `${mode} trackOn`)
  }
}

await check('1. Core COMP-3 flag, geometry, collision, snap, resize, room, opt-in & WCAG contrast', async () => {
  await runCoreChecks()
})

await check('2. FloatingPresenterTile & PublishCompanionOptInSwitches OFF-by-default & ON interactions', async () => {
  // Flag OFF -> both components render null
  const hOff = createHarness({ env: {} })
  const tileModOff = hOff.load(TILE_REL)
  const offTile = hOff.mount(tileModOff.FloatingPresenterTile, {
    deckKey: 'deck-alpha',
    optInOverride: { presenterEnabled: true, helperEnabled: true },
  })
  assert.equal(offTile.tree, null)
  const offSwitches = hOff.mount(tileModOff.PublishCompanionOptInSwitches, {
    deckKey: 'deck-alpha',
  })
  assert.equal(offSwitches.tree, null)

  // Flag ON, deck NOT opted in -> FloatingPresenterTile renders null
  const hOn = createHarness({
    env: { NEXT_PUBLIC_STUDIO_COMP3_FLOATING_TILE_ENABLED: 'true' },
    storageInitial: { 'deckster.voiceCall.background.v1': 'library' },
  })
  const tileMod = hOn.load(TILE_REL)
  const unoptedTile = hOn.mount(tileMod.FloatingPresenterTile, {
    deckKey: 'deck-alpha',
    slideRectOverride: SLIDE_1920,
  })
  assert.equal(unoptedTile.tree, null)

  // Flag ON, PublishCompanionOptInSwitches -> both switches OFF by default, toggleable & reversible
  const switches = hOn.mount(tileMod.PublishCompanionOptInSwitches, {
    deckKey: 'deck-alpha',
  })
  assert.ok(switches.text().includes('Present with my companion'))
  assert.ok(switches.text().includes('Answer questions as my companion'))
  const presenterBtn = switches.find((n) => n.props?.['data-comp3-opt-in'] === 'presenter')
  const helperBtn = switches.find((n) => n.props?.['data-comp3-opt-in'] === 'helper')
  assert.equal(presenterBtn.props['aria-checked'], false)
  assert.equal(helperBtn.props['aria-checked'], false)
  presenterBtn.props.onClick()
  switches.render()
  assert.equal(switches.find((n) => n.props?.['data-comp3-opt-in'] === 'presenter').props['aria-checked'], true)
  // Reverse back OFF
  switches.find((n) => n.props?.['data-comp3-opt-in'] === 'presenter').props.onClick()
  switches.render()
  assert.equal(switches.find((n) => n.props?.['data-comp3-opt-in'] === 'presenter').props['aria-checked'], false)

  // Flag ON + opted in + free slide -> renders expanded tile with library room, controls, minimize->chip, expand, hide
  const tile = hOn.mount(tileMod.FloatingPresenterTile, {
    deckKey: 'deck-alpha',
    companionName: 'Felix',
    caption: 'Welcome to the quarterly update',
    slideRectOverride: SLIDE_1920,
    optInOverride: { presenterEnabled: true, helperEnabled: false },
  })
  const rootNode = tile.find((n) => n.props?.['data-studio-comp3-tile'] === 'root')
  assert.ok(rootNode)
  assert.equal(rootNode.props['data-comp3-room'], 'library')
  assert.equal(rootNode.props['data-comp3-corner'], 'bottom-right')
  assert.equal(rootNode.props['data-comp3-minimized'], 'false')
  assert.equal(rootNode.props.style.width, '240px')
  assert.equal(rootNode.props.style.height, '135px')
  assert.ok(tile.text().includes('AI presenter'))
  assert.ok(tile.text().includes('Welcome to the quarterly update'))

  // Toggle Play -> Pause
  tile.find((n) => n.props?.['aria-label'] === 'Play narration').props.onClick()
  tile.render()
  assert.equal(tile.find((n) => n.props?.['data-studio-comp3-tile'] === 'root').props['data-comp3-playing'], 'true')
  assert.ok(tile.find((n) => n.props?.['aria-label'] === 'Pause narration'))

  // Minimize to chip (<= 220x56) and Expand back
  tile.find((n) => n.props?.['aria-label'] === 'Minimize presenter').props.onClick()
  tile.render()
  const chipRoot = tile.find((n) => n.props?.['data-studio-comp3-tile'] === 'root')
  assert.equal(chipRoot.props['data-comp3-minimized'], 'true')
  assert.equal(chipRoot.props.style.width, '220px')
  assert.equal(chipRoot.props.style.height, '56px')
  assert.ok(tile.text().includes('Felix'))
  assert.ok(tile.text().includes('AI presenter'))
  tile.find((n) => n.props?.['aria-label'] === 'Expand presenter').props.onClick()
  tile.render()
  assert.equal(tile.find((n) => n.props?.['data-studio-comp3-tile'] === 'root').props['data-comp3-minimized'], 'false')

  // Hide presenter
  tile.find((n) => n.props?.['aria-label'] === 'Hide presenter').props.onClick()
  tile.render()
  assert.equal(tile.tree, null)

  // Crowded slide -> auto-starts minimized as <= 220x56 chip
  const crowdedTile = hOn.mount(tileMod.FloatingPresenterTile, {
    deckKey: 'deck-crowded',
    slideRectOverride: SLIDE_1920,
    contentRects: [{ x: 0, y: 0, width: 1920, height: 1080 }],
    optInOverride: { presenterEnabled: true, helperEnabled: false },
  })
  const crowdedRoot = crowdedTile.find((n) => n.props?.['data-studio-comp3-tile'] === 'root')
  assert.equal(crowdedRoot.props['data-comp3-minimized'], 'true')
  assert.equal(crowdedRoot.props.style.width, '220px')
  assert.equal(crowdedRoot.props.style.height, '56px')
})

await check('3. AV-G9 user-facing copy hygiene & CSS isolation', () => {
  // User-facing strings inside floating-presenter-tile.tsx must not leak forbidden internal terms
  const banned = /\b(viseme|TTS|endpoint|seed|preset|sprite|layered-face)\b/i
  const jsxTextMatches = TILE_SRC.match(/>([^<{]+)</g) ?? []
  for (const chunk of jsxTextMatches) {
    assert.ok(!banned.test(chunk), `Forbidden internal copy in JSX: ${chunk}`)
  }
  assert.ok(!/object-fit\s*:\s*(cover|fill)/i.test(CSS_SRC), 'CSS must not use object-fit cover/fill')
  assert.ok(CSS_SRC.includes('[data-studio-comp3-tile="root"]'))
  assert.ok(CSS_SRC.includes('[data-studio-comp3-opt-in="section"]'))
})

await check('4. CF-S8 strip byte-identity, idempotency, stack safety & ownership fence', () => {
  const forbiddenOwnerF = [
    'components/builder/voice-call/companion-player.tsx',
    'components/builder/voice-call/layered-face.ts',
    'lib/avatar-tile-playback.ts',
    'lib/avatar-helper-player.ts',
    'lib/avatar-lip-sync.ts',
    'lib/avatar-thinking-gaze.ts',
    'lib/studio-voice-call-ui.ts',
    'prisma/schema.prisma',
    'package.json',
    'pnpm-lock.yaml',
  ]
  for (const f of STUDIO_COMP3_TILE_SCOPE_FILES) {
    assert.ok(!forbiddenOwnerF.includes(f), `Scope must not include forbidden file ${f}`)
    assert.ok(!f.startsWith('lib/studio/voice-v2/'), `Scope must not touch voice-v2: ${f}`)
    assert.ok(LATER_CHANGE_FILES.has(f), `Scope file missing from LATER_CHANGE_FILES: ${f}`)
  }

  // Peel registered peers added after our strip (stack-safe for future PRs)
  const myIdx = LATER_STRIPS.indexOf(stripStudioComp3Tile)
  assert.ok(myIdx >= 0, 'stripStudioComp3Tile must be registered in LATER_STRIPS')
  const peelLaterPeers = (rel, text) => {
    let out = text
    for (let i = LATER_STRIPS.length - 1; i > myIdx; i--) {
      const fn = LATER_STRIPS[i]
      if (typeof fn === 'function') {
        const next = fn(rel, out)
        if (typeof next === 'string') out = next
      }
    }
    return out
  }

  for (const rel of [VIEWER_REL, DIALOG_REL, ENV_REL, REGISTRY_REL]) {
    const baseText = execFileSync('git', ['show', `${STUDIO_COMP3_TILE_BASE_COMMIT}:${rel}`], {
      cwd: ROOT,
      encoding: 'utf8',
    })
    const current = fs.readFileSync(path.join(ROOT, rel), 'utf8')
    const peeled = peelLaterPeers(rel, current)
    const stripped = stripStudioComp3Tile(rel, peeled)
    assert.equal(stripped, baseText, `stripStudioComp3Tile must restore ${rel} byte-for-byte`)
    assert.equal(stripStudioComp3Tile(rel, stripped), stripped, `stripStudioComp3Tile must be idempotent on ${rel}`)
  }

  // Commutativity with stripLaterChanges
  assert.equal(
    stripLaterChanges(VIEWER_REL, VIEWER_SRC),
    stripLaterChanges(VIEWER_REL, stripStudioComp3Tile(VIEWER_REL, VIEWER_SRC)),
  )
  assert.equal(
    stripLaterChanges(DIALOG_REL, DIALOG_SRC),
    stripLaterChanges(DIALOG_REL, stripStudioComp3Tile(DIALOG_REL, DIALOG_SRC)),
  )
  assert.ok(STUDIO_COMP3_TILE_ENV_BLOCK.endsWith('\n'), 'ENV_BLOCK must end with newline')

  // Unregistered diff files check
  const diffFiles = execFileSync(
    'git',
    ['diff', '--name-only', STUDIO_COMP3_TILE_BASE_COMMIT],
    { cwd: ROOT, encoding: 'utf8' },
  )
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean)
  const unregistered = diffFiles.filter((f) => !LATER_CHANGE_FILES.has(f))
  assert.deepEqual(unregistered, [], `Unregistered diff files: ${unregistered.join(', ')}`)
})

// ---- Deliberate Mutants (12 mutants) ----------------------------------------

await mutant('M1: flag defaults to true when unset', async () => {
  const m = swapOnce(LIB_SRC, "return raw === 'true'", "return raw !== 'false'")
  await runCoreChecks({ libOverride: m })
})

await mutant('M2: pickEmptiestCorner ignores excludedRects (covers open chat)', async () => {
  const m = swapOnce(
    LIB_SRC,
    '  const allowed = candidates.filter((c) => !c.excluded)\n  const pool = allowed.length > 0 ? allowed : candidates\n\n  let best = pool[0]',
    '  const allowed = candidates\n  const pool = candidates\n\n  let best = pool[0]',
  )
  await runCoreChecks({ libOverride: m })
})

await mutant('M3: crowded slide fails to auto-minimize to chip', async () => {
  const m = swapOnce(LIB_SRC, 'const startMinimized = !hasZeroOverlapAllowed', 'const startMinimized = false')
  await runCoreChecks({ libOverride: m })
})

await mutant('M4: pickEmptiestCorner picks highest overlap instead of lowest', async () => {
  const m = swapOnce(LIB_SRC, 'if (pool[i].overlapArea < best.overlapArea)', 'if (pool[i].overlapArea > best.overlapArea)')
  await runCoreChecks({ libOverride: m })
})

await mutant('M5: snapTileToNearestCorner ignores excludedRects', async () => {
  const m = swapOnce(
    LIB_SRC,
    '  const allowed = candidates.filter((c) => !c.excluded)\n  const pool = allowed.length > 0 ? allowed : candidates\n\n  let nearest = pool[0]',
    '  const pool = candidates\n\n  let nearest = pool[0]',
  )
  await runCoreChecks({ libOverride: m })
})

await mutant('M6: cornerRectForSlide drops 24px inset margin', async () => {
  const m = swapOnce(LIB_SRC, 'const margin = Math.max(0, finiteNumber(marginPx, TILE_CORNER_MARGIN_PX))', 'const margin = 0')
  await runCoreChecks({ libOverride: m })
})

await mutant('M7: resizeTileAspectLocked skips slide width cap', async () => {
  const m = swapOnce(LIB_SRC, 'nextWidth = Math.min(nextWidth, maxSlideInner)', 'nextWidth = nextWidth')
  await runCoreChecks({ libOverride: m })
})

await mutant('M8: readComp3Room defaults to plain instead of studio', async () => {
  const m = swapOnce(LIB_SRC, "return isComp3Room(raw) ? raw : 'studio'", "return isComp3Room(raw) ? raw : 'plain'")
  await runCoreChecks({ libOverride: m })
})

await mutant('M9: AV-G8 presenterEnabled defaults to true instead of false', async () => {
  const m = swapOnce(LIB_SRC, '  presenterEnabled: false,\n  helperEnabled: false,', '  presenterEnabled: true,\n  helperEnabled: false,')
  await runCoreChecks({ libOverride: m })
})

await mutant('M10: shouldShowFloatingPresenterTile ignores opt-in when flag ON', async () => {
  const m = swapOnce(LIB_SRC, 'return flagEnabled === true && optIn?.presenterEnabled === true', 'return flagEnabled === true')
  await runCoreChecks({ libOverride: m })
})

await mutant('M11: FloatingPresenterTile renders when flag OFF', async () => {
  const m = swapOnce(TILE_SRC, 'if (!shouldRender || hidden) {', 'if (hidden) {')
  const h = createHarness({ env: {}, tileOverride: m })
  const mod = h.load(TILE_REL)
  const mounted = h.mount(mod.FloatingPresenterTile, {
    deckKey: 'deck-alpha',
    optInOverride: { presenterEnabled: true, helperEnabled: false },
  })
  assert.equal(mounted.tree, null)
})

await mutant('M12: low contrast light chip muted fg breaks WCAG 4.5:1', async () => {
  const m = swapOnce(LIB_SRC, "chipMutedFg: '#3f534c',", "chipMutedFg: '#b0bab6',")
  await runCoreChecks({ libOverride: m })
})

await mutant('M13: resolveActiveTileCorner keeps dragged userCorner on top of open chat', async () => {
  const m = swapOnce(
    LIB_SRC,
    'return totalOverlapArea(rect, excluded) > 0 ? input.placementCorner : input.userCorner',
    'return input.userCorner',
  )
  await runCoreChecks({ libOverride: m })
})

console.log(`\nCOMP-3 summary: ${passed} checks passed, ${failed.length} failed; ${mutantsCaught}/13 mutants caught (${mutantsMissed.length} missed)`)
if (failed.length > 0 || mutantsMissed.length > 0) {
  process.exit(1)
}
