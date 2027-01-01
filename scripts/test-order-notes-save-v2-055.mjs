// Piece 055 V2 ("Keep speaker notes with the slide on screen") — exhaustive offline proof suite.
// Ported from tools/notes-cases/ (c1–c5 + harness) with strict failing assertions plus every
// scenario required under "## Proof for the new SHA" in pieces/055-notes-save.md.
// Zero Chrome, zero Playwright, zero next build, zero external network (127.0.0.1 loopback only).
process.env.NODE_ENV = 'production'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import net from 'node:net'
import dns from 'node:dns'
import {
  REPO_ROOT,
  readRepoFile,
  plain,
  settle,
  tick,
  installLoopbackOnlyNetworkGuard,
  makeComposeReceipt,
  threeSlides,
  threeSimpleSlides,
  jsonResponse,
  createLoopbackLayoutServer,
  createCanvasVersionReceiver,
  createMountedNotesV2Harness,
} from './notes-save-v2-harness.mjs'
import {
  NOTES_SAVE_V2_055_BASE_COMMIT,
  NOTES_SAVE_V2_055_FILES,
  NOTES_SAVE_V2_055_PAIRS,
  stripNotesSaveV2055,
  stripNotesSaveV2055Idempotent,
} from './studio-055-notes-save-v2-strip.mjs'

const releaseNetwork = installLoopbackOnlyNetworkGuard(net, dns)

let passed = 0
let failed = 0
async function check(label, fn) {
  try {
    await fn()
    passed += 1
    console.log(`  ok   ${label}`)
  } catch (error) {
    failed += 1
    console.log(
      `  FAIL ${label}\n       ${String(error?.stack ?? error?.message ?? error)
        .split('\n')
        .slice(0, 10)
        .join('\n       ')}`,
    )
  }
}

const T = (h, label = 'Speaker notes') => h.textareaByLabel(label).props.value
const D = (h, label = 'Speaker notes') => Boolean(h.textareaByLabel(label).props.disabled)
const sec = async (h, n) => {
  for (let i = 0; i < n; i += 1) await h.clock.advance(1000)
}
const slideById = (deck, id) => deck.slides.find((s) => s.slide_id === id)
const patchIds = (h) =>
  h.patches().map((p) => decodeURIComponent(p.url.match(/\/slides\/([^/]+)\/narration$/)[1]))

console.log('Piece 055 V2 Studio offline proof suite')

// ============================================================================
// 1. Ported c1.mjs — Rule 1: The picture decides the order (C1, C1b, C2, C3)
// ============================================================================
console.log('1. Ported c1.mjs (C1, C1b, C2, C3 — picture order authority)')

await check('C1: another tab moves C to front; I type on slide 1 (frame still shows A) -> every char stays on slide_a, slide_c untouched', async () => {
  const h = createMountedNotesV2Harness({ slides: threeSimpleSlides() })
  h.render()
  await settle()
  assert.equal(h.snapshot.activeSlideId, 'slide_a')
  assert.equal(T(h), 'Note A')

  // Foreign tab moves C to front on server
  const s = h.stored.slides
  h.stored.slides = [s[2], s[0], s[1]]
  h.stored.updated_at = '2027-01-01T12:30:00.000Z'

  assert.equal(h.typeIn('Speaker notes', 'Note A plus mine'), true)
  await h.clock.advance(800)
  assert.equal(h.snapshot.activeSlideId, 'slide_a', 'GET must never reassign field to slide_c')
  assert.equal(T(h), 'Note A plus mine')
  assert.equal(slideById(h.stored, 'slide_a').speaker_notes, 'Note A plus mine')
  assert.equal(slideById(h.stored, 'slide_c').speaker_notes, 'Note C')

  // Continue typing on same screen -> STILL slide_a!
  assert.equal(h.typeIn('Speaker notes', `${T(h)} and more`), true)
  await h.clock.advance(800)
  assert.equal(h.snapshot.activeSlideId, 'slide_a')
  assert.equal(T(h), 'Note A plus mine and more')
  assert.equal(slideById(h.stored, 'slide_a').speaker_notes, 'Note A plus mine and more')
  assert.equal(slideById(h.stored, 'slide_c').speaker_notes, 'Note C', 'slide_c never touched')
  assert.ok(patchIds(h).every((id) => id === 'slide_a'), 'every PATCH targeted slide_a only')
  assert.equal(h.fieldConflictNode('notes'), null)
  assert.equal(h.hasBeforeUnloadListener(), false)
  h.unmount()
})

await check('C1b: another tab deletes slide A; I am on slide B (index 1) and type -> every char stays on slide_b, slide_c untouched', async () => {
  const h = createMountedNotesV2Harness({ slides: threeSimpleSlides(), initialSlideIndex: 1 })
  h.render()
  await settle()
  assert.equal(h.snapshot.activeSlideId, 'slide_b')
  assert.equal(T(h), 'Note B')

  h.stored.slides = h.stored.slides.slice(1)
  h.stored.updated_at = '2027-01-01T12:30:00.000Z'

  h.typeIn('Speaker notes', 'Note B plus mine')
  await h.clock.advance(800)
  assert.equal(h.snapshot.activeSlideId, 'slide_b')
  assert.equal(T(h), 'Note B plus mine')
  assert.equal(slideById(h.stored, 'slide_b').speaker_notes, 'Note B plus mine')
  assert.equal(slideById(h.stored, 'slide_c').speaker_notes, 'Note C')

  h.typeIn('Speaker notes', `${T(h)} and more`)
  await h.clock.advance(800)
  assert.equal(h.snapshot.activeSlideId, 'slide_b')
  assert.equal(slideById(h.stored, 'slide_b').speaker_notes, 'Note B plus mine and more')
  assert.equal(slideById(h.stored, 'slide_c').speaker_notes, 'Note C')
  assert.ok(patchIds(h).every((id) => id === 'slide_b'))
  assert.equal(h.hasBeforeUnloadListener(), false)
  h.unmount()
})

await check('C2: move refused (060) because another tab moved C to front; frame still shows A -> retains A, keeps 060 warning, 0 move retries, saves on slide_a', async () => {
  const h = createMountedNotesV2Harness({ slides: threeSimpleSlides() })
  h.render()
  await settle()
  assert.equal(h.snapshot.activeSlideId, 'slide_a')

  const s = h.stored.slides
  h.stored.slides = [s[2], s[0], s[1]]
  h.stored.updated_at = '2027-01-01T12:30:00.000Z'
  h.frame.refuseStructural = true

  await h.viewerCtx.handleReorderSlides(1, 2)
  await settle()

  const reorderCalls = h.sentCommands.filter((c) => c.action === 'reorderSlides')
  assert.equal(reorderCalls.length, 1, 'refused move must never be retried')
  assert.equal(h.deckConflictNotices.length, 1, '060 conflict warning retained')
  assert.equal(h.snapshot.selectionStatus, 'confirmed')
  assert.equal(h.snapshot.activeSlideId, 'slide_a', 'retained previous confirmed selection A')
  assert.equal(T(h), 'Note A')

  assert.equal(h.typeIn('Speaker notes', `${T(h)} typed while looking at A`), true)
  await h.clock.advance(800)
  assert.equal(slideById(h.stored, 'slide_a').speaker_notes, 'Note A typed while looking at A')
  assert.equal(slideById(h.stored, 'slide_c').speaker_notes, 'Note C')
  assert.ok(patchIds(h).every((id) => id === 'slide_a'))
  assert.equal(h.hasBeforeUnloadListener(), false)
  h.unmount()
})

await check('C3: Director sends same deck in new order (same count) -> WS slideStructure alone never reassigns; picture (composeGetState) decides', async () => {
  const h = createMountedNotesV2Harness({ slides: threeSimpleSlides() })
  h.render()
  await settle()
  assert.equal(h.snapshot.activeSlideId, 'slide_a')

  // Server & WS reorder to [C, A, B], while picture STILL shows A at index 0
  const s = h.stored.slides
  h.stored.slides = [s[2], s[0], s[1]]
  h.stored.updated_at = '2027-01-01T12:30:00.000Z'
  h.render({
    slideStructure: { slides: h.stored.slides.map((x) => ({ slide_id: x.slide_id, speaker_notes: x.speaker_notes })) },
  })
  await settle()
  assert.equal(h.snapshot.activeSlideId, 'slide_a', 'picture still shows A -> field stays on A')
  assert.equal(T(h), 'Note A')

  // Now picture itself updates to [C, A, B] at index 0 and confirms
  h.frame.ids = ['slide_c', 'slide_a', 'slide_b']
  h.frame.idx = 0
  h.render({
    slideStructure: { slides: h.stored.slides.map((x) => ({ slide_id: x.slide_id, speaker_notes: x.speaker_notes })) },
  })
  await settle()
  assert.equal(h.snapshot.activeSlideId, 'slide_c', 'picture now shows C -> field follows C')
  assert.equal(T(h), 'Note C')

  h.typeIn('Speaker notes', `${T(h)} typed on C`)
  await h.clock.advance(800)
  assert.equal(slideById(h.stored, 'slide_c').speaker_notes, 'Note C typed on C')
  assert.equal(slideById(h.stored, 'slide_a').speaker_notes, 'Note A')
  assert.deepEqual(patchIds(h), ['slide_c'])
  h.unmount()
})

// ============================================================================
// 2. Ported c2.mjs — Stale GET, dropped replies, deletions, legacy notes, deck 404
// ============================================================================
console.log('2. Ported c2.mjs (C4, C5, C6, C7, C8, C9, C10)')

await check('C4: stale GET started before save arrives after save -> discarded (incl. stamp), saved text preserved, later typing saves cleanly', async () => {
  let hold = null
  let holdNext = false
  const h = createMountedNotesV2Harness({
    slides: threeSimpleSlides(),
    customFetch: (call, { stored }) => {
      if (call.method === 'GET' && holdNext) {
        holdNext = false
        const snap = plain(stored)
        return new Promise((resolve) => {
          hold = () => resolve(jsonResponse(200, snap))
        })
      }
    },
  })
  h.render()
  await settle()

  h.typeIn('Speaker notes', 'Note A, my new sentence')
  await h.clock.advance(500)

  // Build adds slide D -> triggers GET #2 while save is still debouncing
  holdNext = true
  h.stored.slides.push({ slide_id: 'slide_d', script: '', speaker_notes: '', references: [] })
  h.frame.ids = ['slide_a', 'slide_b', 'slide_c', 'slide_d']
  h.render({ slideStructure: { slides: h.stored.slides.map((x) => ({ slide_id: x.slide_id })) } })
  await settle()
  assert.ok(hold, 'delayed GET captured')

  // Debounce fires -> PATCH succeeds (confirmedSaveSeq increments 0 -> 1)
  await h.clock.advance(400)
  assert.equal(slideById(h.stored, 'slide_a').speaker_notes, 'Note A, my new sentence')
  assert.equal(T(h), 'Note A, my new sentence')

  // Now the older GET arrives with pre-save text & pre-save stamp -> MUST be discarded!
  hold()
  await settle()
  assert.equal(T(h), 'Note A, my new sentence', 'stale GET must never replace saved text')
  assert.equal(h.fieldConflictNode('notes'), null, 'zero false conflict')

  // Next typing saves cleanly on top of saved text
  h.typeIn('Speaker notes', `${T(h)} next`)
  await h.clock.advance(800)
  assert.equal(T(h), 'Note A, my new sentence next')
  assert.equal(slideById(h.stored, 'slide_a').speaker_notes, 'Note A, my new sentence next')
  assert.equal(h.fieldConflictNode('notes'), null)
  assert.equal(h.hasBeforeUnloadListener(), false)
  h.unmount()
})

await check('C5: lost first reply (applied on server) then second undelivered save (offline) -> recovers without false conflict', async () => {
  let patchNum = 0
  let offline = false
  const h = createMountedNotesV2Harness({
    slides: threeSimpleSlides(),
    customFetch: (call, { stored, nextVersion }) => {
      if (offline) throw new Error('offline')
      if (call.method === 'PATCH') {
        patchNum += 1
        if (patchNum === 1) {
          stored.slides[0].speaker_notes = call.body.speaker_notes
          stored.updated_at = nextVersion()
          throw new Error('network')
        }
        if (patchNum === 2) {
          throw new Error('offline')
        }
      }
    },
  })
  h.render()
  await settle()

  h.typeIn('Speaker notes', 'Note A one')
  await h.clock.advance(800)
  assert.equal(slideById(h.stored, 'slide_a').speaker_notes, 'Note A one')
  assert.ok(h.statusText().includes('Not saved'), 'unacked save must show Not saved, never Saved')
  assert.ok(!h.statusText().includes('Saved'))
  assert.equal(h.hasBeforeUnloadListener(), true)

  // Type on while second attempt also fails
  h.typeIn('Speaker notes', 'Note A one two')
  await h.clock.advance(800)
  assert.equal(h.fieldConflictNode('notes'), null, 'no false conflict on unanswered submission')

  // Line back -> backoff retry recovers cleanly
  await sec(h, 6)
  assert.equal(T(h), 'Note A one two')
  assert.equal(slideById(h.stored, 'slide_a').speaker_notes, 'Note A one two')
  assert.equal(h.fieldConflictNode('notes'), null, 'no false conflict after recovery')
  assert.equal(h.hasBeforeUnloadListener(), false)
  h.unmount()
})

await check('C6: conflict on slide B, then slide B is deleted -> fresh read removes lock & dirty count, shows selectable notice until dismissed', async () => {
  const h = createMountedNotesV2Harness({ slides: threeSimpleSlides(), initialSlideIndex: 1 })
  h.render()
  await settle()
  assert.equal(h.snapshot.activeSlideId, 'slide_b')

  h.stored.slides[1].speaker_notes = 'Other text B'
  h.stored.updated_at = '2027-01-01T12:30:00.000Z'
  h.typeIn('Speaker notes', 'My text B')
  await h.clock.advance(800)
  assert.ok(h.fieldConflictNode('notes'), 'slide B locked in conflict')
  assert.ok(h.statusText().includes('Slide 2 · Speaker notes changed elsewhere'))
  assert.equal(h.hasBeforeUnloadListener(), true)

  // Slide B deleted on server; frame updates to [A, C] at index 1 (C)
  h.stored.slides = h.stored.slides.filter((s) => s.slide_id !== 'slide_b')
  h.stored.updated_at = '2027-01-01T12:31:00.000Z'
  h.frame.ids = ['slide_a', 'slide_c']
  h.frame.idx = 1
  h.render({ slideStructure: { slides: h.stored.slides.map((s) => ({ slide_id: s.slide_id })) } })
  await settle()

  assert.equal(h.snapshot.activeSlideId, 'slide_c')
  assert.equal(T(h), 'Note C', 'deleted text never attached to neighbour slide C')
  assert.equal(h.snapshot.allConflicts.length, 0, 'deleted slide conflict removed')
  assert.equal(h.hasBeforeUnloadListener(), false, 'deleted slide dirty count removed')
  assert.ok(h.removedNoticeNode('slide_b'), 'removed slide notice shown')
  assert.ok(h.removedNoticeText('slide_b').includes('Slide removed. Your text was not saved.'))
  assert.ok(h.removedNoticeText('slide_b').includes('My text B'), 'unsaved text preserved selectable in notice')

  // Dismiss notice
  h.removedDismissButton('slide_b').props.onClick()
  h.root.flush()
  assert.equal(h.removedNoticeNode('slide_b'), null)

  // Slide C and Slide A save cleanly with zero stuck conflict
  h.typeIn('Speaker notes', 'Note C x')
  await h.clock.advance(800)
  assert.equal(slideById(h.stored, 'slide_c').speaker_notes, 'Note C x')
  assert.equal(h.hasBeforeUnloadListener(), false)
  h.unmount()
})

await check('C7: user deletes slide B in viewer (Director WS list unchanged) -> confirms frame, typing on slide 2 saves to slide_c', async () => {
  const h = createMountedNotesV2Harness({ slides: threeSimpleSlides(), initialSlideIndex: 1 })
  h.render()
  await settle()
  assert.equal(h.snapshot.activeSlideId, 'slide_b')

  await h.deleteSlideInViewer(1)
  await settle()

  assert.equal(h.snapshot.activeSlideId, 'slide_c', 'viewer confirmed frame shows slide_c now')
  assert.equal(T(h), 'Note C')

  assert.equal(h.typeIn('Speaker notes', 'Long text for C'), true)
  await h.clock.advance(800)
  assert.equal(slideById(h.stored, 'slide_c').speaker_notes, 'Long text for C')
  assert.deepEqual(patchIds(h), ['slide_c'], 'never PATCHed deleted slide_b')
  assert.equal(h.removedNoticeNode('slide_b'), null)
  assert.equal(h.hasBeforeUnloadListener(), false)
  h.unmount()
})

await check('C8: legacy deck note only inside content.speaker_notes -> clearing writes top-level "" which overrides content.speaker_notes on subsequent reads', async () => {
  const sl = threeSimpleSlides()
  sl[0] = {
    slide_id: 'slide_a',
    script: '',
    references: [],
    content: { speaker_notes: 'Old note in content' },
  }
  const h = createMountedNotesV2Harness({ slides: sl })
  h.render()
  await settle()
  assert.equal(T(h), 'Old note in content', 'falls back to content.speaker_notes when top-level absent')

  h.typeIn('Speaker notes', '')
  await h.clock.advance(800)
  assert.equal(slideById(h.stored, 'slide_a').speaker_notes, '')
  assert.equal(slideById(h.stored, 'slide_a').content.speaker_notes, 'Old note in content')

  // Deck read again (e.g. build adds slide D) -> top-level "" MUST win over legacy content.speaker_notes!
  h.stored.slides.push({ slide_id: 'slide_d', script: '', speaker_notes: '', references: [] })
  h.frame.ids = ['slide_a', 'slide_b', 'slide_c', 'slide_d']
  h.render({ slideStructure: { slides: h.stored.slides.map((s) => ({ slide_id: s.slide_id })) } })
  await settle()
  assert.equal(T(h), '', 'cleared legacy note must NOT resurrect')

  // Canvas bumps version, then user types 'n' -> no false conflict!
  h.stored.updated_at = '2027-01-01T12:31:00.000Z'
  h.typeIn('Speaker notes', 'n')
  await h.clock.advance(800)
  assert.equal(T(h), 'n')
  assert.equal(slideById(h.stored, 'slide_a').speaker_notes, 'n')
  assert.equal(h.fieldConflictNode('notes'), null, 'zero false conflict after cleared legacy note')
  h.unmount()
})

await check('C9: typing before delayed first read returns -> server holds other text -> locks cleanly without overwriting', async () => {
  let hold = null
  let first = true
  const h = createMountedNotesV2Harness({
    slides: threeSimpleSlides(),
    customFetch: (call, { stored }) => {
      if (call.method === 'GET' && first) {
        first = false
        const snap = plain(stored)
        return new Promise((resolve) => {
          hold = () => resolve(jsonResponse(200, snap))
        })
      }
    },
  })
  h.render()
  await settle()
  assert.equal(h.snapshot.activeSlideId, 'slide_a', 'frame confirmed before GET returned')
  assert.equal(T(h), '')
  assert.ok(hold)

  h.typeIn('Speaker notes', 'Typed early')
  hold()
  await settle()
  await h.clock.advance(800)

  assert.equal(h.patches().length, 0, 'ZERO PATCHes sent over pre-existing server note')
  assert.equal(slideById(h.stored, 'slide_a').speaker_notes, 'Note A', 'server note untouched')
  assert.equal(T(h), 'Typed early', 'user draft preserved')
  assert.ok(h.fieldConflictNode('notes'), 'conflict shown with Keep mine / Use the other text')
  assert.equal(h.hasBeforeUnloadListener(), true)
  h.unmount()
})

await check('C10: whole deck missing (404) -> stops automatic retries, keeps drafts copyable, offers Retry (and recovers when restored)', async () => {
  let gone = false
  const h = createMountedNotesV2Harness({
    slides: threeSimpleSlides(),
    customFetch: () => (gone ? jsonResponse(404, { detail: 'Presentation not found' }) : undefined),
  })
  h.render()
  await settle()

  gone = true
  h.typeIn('Speaker notes', 'Unsaved text to copy')
  await h.clock.advance(800)
  await settle()
  const countAfter404 = h.fetchCalls.length

  // Advance 40 seconds -> ZERO automatic retry storm!
  await sec(h, 40)
  assert.equal(h.fetchCalls.length, countAfter404, 'whole deck 404 must stop automatic retries completely')
  assert.ok(h.deckMissingNode(), 'deck missing notice shown')
  assert.ok(h.syncRetryButton(), 'Retry button offered')
  const copyables = h.copyableDraftNodes()
  assert.equal(copyables.length, 1)
  assert.ok(JSON.stringify(copyables).includes('Unsaved text to copy'), 'draft kept available to copy')
  assert.equal(h.hasBeforeUnloadListener(), true)

  // Restore deck and click Retry -> recovers and saves!
  gone = false
  h.syncRetryButton().props.onClick()
  await settle()
  await h.clock.advance(800)
  assert.equal(h.deckMissingNode(), null)
  assert.equal(slideById(h.stored, 'slide_a').speaker_notes, 'Unsaved text to copy')
  assert.equal(h.hasBeforeUnloadListener(), false)
  h.unmount()
})

// ============================================================================
// 3. Ported c3.mjs — Structural Moves, Rapid Moves, Add/Duplicate/Delete, Stalled Reads
// ============================================================================
console.log('3. Ported c3.mjs (M1–M7, rapid moves, add, duplicate, delete)')

await check('M1: move slide 1 behind slide 3 with unsaved text -> follows slide_a, then go to slide 1 (slide_b) and type', async () => {
  const h = createMountedNotesV2Harness({ slides: threeSimpleSlides() })
  h.render()
  await settle()

  h.typeIn('Speaker notes', 'Note A mine')
  await h.viewerCtx.handleReorderSlides(0, 2)
  h.render({ currentSlideIndex: h.frame.idx })
  await settle()

  assert.equal(h.snapshot.activeSlideId, 'slide_a')
  assert.equal(h.snapshot.confirmedVisualIndex, 2)
  assert.ok(h.statusText().includes('Slide 3'))
  assert.equal(T(h), 'Note A mine')

  await h.clock.advance(800)
  assert.equal(slideById(h.stored, 'slide_a').speaker_notes, 'Note A mine')

  h.typeIn('Speaker notes', `${T(h)} 2`)
  await h.clock.advance(800)
  assert.equal(slideById(h.stored, 'slide_a').speaker_notes, 'Note A mine 2')

  // Go to visual slide 1 (index 0, now slide_b)
  await h.viewerCtx.handleGoToSlide(0)
  h.render({ currentSlideIndex: 0 })
  await settle()
  assert.equal(h.snapshot.activeSlideId, 'slide_b')
  assert.equal(T(h), 'Note B')

  h.typeIn('Speaker notes', `${T(h)} on slide 1`)
  await h.clock.advance(800)
  assert.equal(slideById(h.stored, 'slide_b').speaker_notes, 'Note B on slide 1')
  assert.equal(slideById(h.stored, 'slide_a').speaker_notes, 'Note A mine 2')
  h.unmount()
})

await check('M2 + M3: refused move (060) with foreign reorder OR foreign text keeps frame order, 060 warning, and waiting draft saves to slide_a', async () => {
  // M2: foreign reorder
  const h2 = createMountedNotesV2Harness({ slides: threeSimpleSlides() })
  h2.render()
  await settle()
  const s = h2.stored.slides
  h2.stored.slides = [s[2], s[0], s[1]]
  h2.stored.updated_at = '2027-01-01T12:30:00.000Z'
  h2.frame.refuseStructural = true
  await h2.viewerCtx.handleReorderSlides(1, 2)
  await settle()
  assert.equal(h2.snapshot.activeSlideId, 'slide_a')
  assert.equal(h2.deckConflictNotices.length, 1)
  h2.typeIn('Speaker notes', `${T(h2)} (typed)`)
  await h2.clock.advance(800)
  assert.equal(slideById(h2.stored, 'slide_a').speaker_notes, 'Note A (typed)')
  assert.equal(slideById(h2.stored, 'slide_c').speaker_notes, 'Note C')
  h2.unmount()

  // M3: foreign text on B while note on A waits
  const h3 = createMountedNotesV2Harness({ slides: threeSimpleSlides() })
  h3.render()
  await settle()
  h3.stored.slides[1].speaker_notes = 'B other'
  h3.stored.updated_at = '2027-01-01T12:30:00.000Z'
  h3.frame.refuseStructural = true
  h3.typeIn('Speaker notes', 'Note A waiting')
  await h3.viewerCtx.handleReorderSlides(1, 2)
  await settle()
  await h3.clock.advance(800)
  assert.equal(slideById(h3.stored, 'slide_a').speaker_notes, 'Note A waiting')
  assert.equal(slideById(h3.stored, 'slide_b').speaker_notes, 'B other')
  h3.unmount()
})

await check('M4: after a good move the deck GET never answers -> bounded to 15 s timeout, shows Not saved + Retry, Retry recovers', async () => {
  let stallGet = false
  const h = createMountedNotesV2Harness({
    slides: threeSimpleSlides(),
    customFetch: (call) => (call.method === 'GET' && stallGet ? new Promise(() => {}) : undefined),
  })
  h.render()
  await settle()

  stallGet = true
  await h.viewerCtx.handleReorderSlides(0, 1)
  h.render({ currentSlideIndex: h.frame.idx })
  await settle()

  // Frame confirmed slide_a at index 1 immediately; GET is still pending
  assert.equal(h.snapshot.activeSlideId, 'slide_a')
  assert.equal(D(h), false, 'confirmed frame does not lock field forever while GET stalls')

  // Advance 15 seconds -> GET times out cleanly (NOT stuck for 60s!)
  await h.clock.advance(15_000)
  assert.ok(h.syncRetryButton(), 'Retry offered after 15 s GET timeout')

  // Recover on Retry
  stallGet = false
  h.syncRetryButton().props.onClick()
  await settle()
  assert.equal(h.snapshot.lastError, null)
  h.typeIn('Speaker notes', 'Saved after GET timeout')
  await h.clock.advance(800)
  assert.equal(slideById(h.stored, 'slide_a').speaker_notes, 'Saved after GET timeout')
  h.unmount()
})

await check('M5: after a good move the frame gives no order -> freezes input, keeps drafts, Retry confirms order and unlocks', async () => {
  const h = createMountedNotesV2Harness({ slides: threeSimpleSlides() })
  h.render()
  await settle()

  h.typeIn('Speaker notes', 'Draft kept across missing order')
  h.frame.composeOk = false
  await h.viewerCtx.handleReorderSlides(0, 1)
  h.render({ currentSlideIndex: h.frame.idx })
  await settle()

  assert.equal(h.snapshot.selectionStatus, 'error')
  assert.equal(D(h), true, 'input frozen while frame order is uncertain')
  assert.ok(h.orderRetryButton(), 'order Retry button offered')
  assert.equal(h.typeIn('Speaker notes', 'should be blocked'), false)

  // Retry succeeds -> draft preserved on slide_a and saves!
  h.frame.composeOk = true
  h.orderRetryButton().props.onClick()
  await settle()
  assert.equal(h.snapshot.selectionStatus, 'confirmed')
  assert.equal(h.snapshot.activeSlideId, 'slide_a')
  assert.equal(D(h), false)
  assert.equal(T(h), 'Draft kept across missing order')
  await h.clock.advance(800)
  assert.equal(slideById(h.stored, 'slide_a').speaker_notes, 'Draft kept across missing order')
  h.unmount()
})

await check('M6 + M7 + rapid moves + duplicate: late GET and late composeGetState ignored; saved paragraph survives slow post-move GET', async () => {
  // M6: 409 GET started before move answers after move
  let hold6 = null
  let arm6 = false
  const h6 = createMountedNotesV2Harness({
    slides: threeSimpleSlides(),
    customFetch: (call, { stored }) => {
      if (call.method === 'GET' && arm6) {
        arm6 = false
        const snap = plain(stored)
        return new Promise((r) => { hold6 = () => r(jsonResponse(200, snap)) })
      }
    },
  })
  h6.render()
  await settle()
  h6.stored.updated_at = '2027-01-01T12:10:00.000Z'
  h6.typeIn('Speaker notes', 'Note A mine')
  arm6 = true
  await h6.clock.advance(800)
  assert.ok(hold6)
  await h6.viewerCtx.handleReorderSlides(0, 2)
  h6.render({ currentSlideIndex: h6.frame.idx })
  await settle()
  hold6()
  await settle()
  await h6.clock.advance(1500)
  assert.equal(h6.snapshot.activeSlideId, 'slide_a')
  assert.equal(T(h6), 'Note A mine')
  h6.typeIn('Speaker notes', `${T(h6)} (typed)`)
  await h6.clock.advance(800)
  assert.equal(slideById(h6.stored, 'slide_a').speaker_notes, 'Note A mine (typed)')
  h6.unmount()

  // M7: type, move immediately; slow GET taken before save arrives after save
  let hold7 = null
  let arm7 = false
  const h7 = createMountedNotesV2Harness({
    slides: threeSimpleSlides(),
    customFetch: (call, { stored }) => {
      if (call.method === 'GET' && arm7) {
        arm7 = false
        const snap = plain(stored)
        return new Promise((r) => { hold7 = () => r(jsonResponse(200, snap)) })
      }
    },
  })
  h7.render()
  await settle()
  h7.typeIn('Speaker notes', 'Note A, a whole new paragraph')
  arm7 = true
  await h7.viewerCtx.handleReorderSlides(0, 2)
  h7.render({ currentSlideIndex: h7.frame.idx })
  await settle()
  await h7.clock.advance(900)
  assert.equal(slideById(h7.stored, 'slide_a').speaker_notes, 'Note A, a whole new paragraph')
  assert.ok(hold7)
  hold7()
  await settle()
  await h7.clock.advance(2500)
  assert.equal(T(h7), 'Note A, a whole new paragraph', 'slow pre-save GET never clobbers saved paragraph')
  assert.equal(h7.fieldConflictNode('notes'), null)
  h7.unmount()

  // Rapid moves with out-of-order composeGetState replies + duplicate slide
  const composeResolvers = []
  let holdCompose = false
  const hr = createMountedNotesV2Harness({
    slides: threeSimpleSlides(),
    onSendCommand: (action) => {
      if (action === 'composeGetState' && holdCompose) {
        const snapIds = [...hr.frame.ids]
        const snapIdx = hr.frame.idx
        return new Promise((resolve) => {
          composeResolvers.push(() => resolve(makeComposeReceipt(snapIds, snapIdx)))
        })
      }
    },
  })
  hr.render()
  await settle()

  holdCompose = true
  await hr.viewerCtx.handleReorderSlides(0, 1) // Move 1: [B, A, C], idx 1 -> compose #1 held
  await settle(4)
  await hr.viewerCtx.handleReorderSlides(1, 2) // Move 2: [B, C, A], idx 2 -> compose #2 held
  await settle(4)
  assert.equal(composeResolvers.length, 2)
  // Resolve #2 first, then stale #1 late!
  composeResolvers[1]()
  await settle()
  assert.equal(hr.snapshot.activeSlideId, 'slide_a')
  assert.equal(hr.snapshot.confirmedVisualIndex, 2)
  composeResolvers[0]() // Late stale reply MUST be ignored!
  await settle()
  assert.equal(hr.snapshot.confirmedVisualIndex, 2, 'late composeGetState reply ignored')
  assert.deepEqual(plain(hr.snapshot.confirmedSlideIds), ['slide_b', 'slide_c', 'slide_a'])

  // Duplicate slide -> confirms new copy ID and saves on it
  holdCompose = false
  await hr.viewerCtx.handleDuplicateSlide(0) // duplicates slide_b -> slide_b_copy at index 1
  hr.render({ currentSlideIndex: hr.frame.idx })
  await settle()
  assert.equal(hr.snapshot.activeSlideId, 'slide_b_copy')
  hr.typeIn('Speaker notes', 'Note on duplicated slide')
  await hr.clock.advance(800)
  assert.equal(slideById(hr.stored, 'slide_b_copy').speaker_notes, 'Note on duplicated slide')
  assert.equal(slideById(hr.stored, 'slide_b').speaker_notes, 'Note B')
  hr.unmount()
})

// ============================================================================
// 4. Ported c4.mjs — All 8 CA2-2434 Rows + X1/X2/X3
// ============================================================================
console.log('4. Ported c4.mjs (CA2-2434 Rows 1–8 + X1, X2, X3)')

await check('CA2-2434 Row 1 (R1 + R1b): lost ack unchanged (no false Saved, no relay) & 504 with newer typing both converge without lock', async () => {
  // R1: answer lost, text unchanged
  let n1 = 0
  const h1 = createMountedNotesV2Harness({
    slides: threeSimpleSlides(),
    customFetch: (c, { stored, nextVersion }) => {
      if (c.method === 'PATCH' && ++n1 === 1) {
        stored.slides[0].speaker_notes = c.body.speaker_notes
        stored.updated_at = nextVersion()
        throw new Error('net')
      }
    },
  })
  h1.render()
  await settle()
  h1.typeIn('Speaker notes', 'Mine')
  await h1.clock.advance(800)
  assert.ok(h1.statusText().includes('Not saved'))
  assert.equal(h1.versionSteps().length, 0, 'unacknowledged PATCH must NEVER relay version step')
  await sec(h1, 6)
  // GET proved equality (Row 1): clean, no lock, no version relay from GET, never falsely labeled Saved!
  assert.equal(h1.hasBeforeUnloadListener(), false)
  assert.equal(h1.fieldConflictNode('notes'), null)
  assert.equal(h1.patches().length, 1, 'no redundant PATCH after GET proved equality')
  assert.equal(h1.versionSteps().length, 0, 'GET equality must NEVER relay recordDeckVersionStep')
  assert.ok(!h1.statusText().includes('Saved'), 'unacknowledged send never labeled Saved')

  h1.typeIn('Speaker notes', 'Mine 2')
  await sec(h1, 2)
  assert.equal(slideById(h1.stored, 'slide_a').speaker_notes, 'Mine 2')
  assert.equal(h1.versionSteps().length, 1, 'confirmed PATCH 2 relays exact step once')
  h1.unmount()

  // R1b: saved on server, gateway answers 504, user types on
  let n2 = 0
  const h2 = createMountedNotesV2Harness({
    slides: threeSimpleSlides(),
    customFetch: (c, { stored, nextVersion }) => {
      if (c.method === 'PATCH' && ++n2 === 1) {
        stored.slides[0].speaker_notes = c.body.speaker_notes
        stored.updated_at = nextVersion()
        return jsonResponse(504, {})
      }
    },
  })
  h2.render()
  await settle()
  h2.typeIn('Speaker notes', 'Mine')
  await h2.clock.advance(800)
  h2.typeIn('Speaker notes', 'Mine 2')
  await sec(h2, 6)
  assert.equal(T(h2), 'Mine 2')
  assert.equal(slideById(h2.stored, 'slide_a').speaker_notes, 'Mine 2')
  assert.equal(h2.fieldConflictNode('notes'), null)
  assert.equal(h2.hasBeforeUnloadListener(), false)
  h2.unmount()
})

await check('CA2-2434 Row 2 (R2): 7 consecutive canvas writes during save -> 1 immediate retry then backoff, 0 lock, converges to saved', async () => {
  let n = 0
  let t = 30
  const h = createMountedNotesV2Harness({
    slides: threeSimpleSlides(),
    customFetch: (c, { stored }) => {
      if (c.method === 'PATCH' && ++n <= 7) {
        t += 1
        stored.updated_at = `2027-01-01T12:${t}:00.000Z`
      }
    },
  })
  h.render()
  await settle()

  h.typeIn('Speaker notes', 'Mine')
  await h.clock.advance(800)
  // After 1st 409, immediate retry runs ONCE (2 PATCHes total at 800ms), then backs off!
  assert.equal(h.patches().length, 2, '409 retries ONCE immediately, then backs off')
  assert.equal(h.fieldConflictNode('notes'), null)

  await sec(h, 16)
  assert.equal(slideById(h.stored, 'slide_a').speaker_notes, 'Mine')
  assert.equal(h.patches().length, 8, '7 refused + 1 succeeding PATCH')
  assert.equal(h.fieldConflictNode('notes'), null)
  assert.equal(h.hasBeforeUnloadListener(), false)
  h.unmount()
})

await check('CA2-2434 Row 3 (R3): unknown start value (first GET fails 500) -> empty server saves; filled server locks without overwriting', async () => {
  for (const filled of [false, true]) {
    let getCount = 0
    let patchCount = 0
    const sl = threeSimpleSlides()
    if (!filled) sl[0].speaker_notes = ''
    const h = createMountedNotesV2Harness({
      slides: sl,
      customFetch: (c, { stored }) => {
        if (c.method === 'GET' && ++getCount === 1) return jsonResponse(500, {})
        if (c.method === 'PATCH' && ++patchCount === 1) stored.updated_at = '2027-01-01T12:40:00.000Z'
      },
    })
    h.render()
    await settle()
    assert.equal(h.snapshot.activeSlideId, 'slide_a')
    h.typeIn('Speaker notes', 'Mine')
    await sec(h, 6)

    if (!filled) {
      assert.equal(slideById(h.stored, 'slide_a').speaker_notes, 'Mine')
      assert.equal(h.fieldConflictNode('notes'), null)
      assert.equal(h.hasBeforeUnloadListener(), false)
    } else {
      assert.equal(slideById(h.stored, 'slide_a').speaker_notes, 'Note A', 'filled server field untouched')
      assert.equal(h.patches().length, 0, '0 PATCHes sent to conflicting filled field')
      assert.ok(h.fieldConflictNode('notes'), 'filled server field locked')
      assert.equal(T(h), 'Mine')
      assert.equal(h.hasBeforeUnloadListener(), true)
    }
    h.unmount()
  }
})

await check('CA2-2434 Row 4 (R4): two dirty slides waiting, another tab edits slide 2 -> slide 1 saves, slide 2 locks (0 PATCHes to slide 2)', async () => {
  const h = createMountedNotesV2Harness({ slides: threeSimpleSlides() })
  h.render()
  await settle()

  h.typeIn('Speaker notes', 'Mine A')
  await h.viewerCtx.handleGoToSlide(1)
  h.render({ currentSlideIndex: 1 })
  await settle()
  h.typeIn('Speaker notes', 'Mine B')

  h.stored.slides[1].speaker_notes = 'Other B'
  h.stored.updated_at = '2027-01-01T12:35:00.000Z'

  await sec(h, 3)
  assert.equal(slideById(h.stored, 'slide_a').speaker_notes, 'Mine A', 'slide 1 saved cleanly')
  assert.equal(slideById(h.stored, 'slide_b').speaker_notes, 'Other B', 'slide 2 server text untouched')
  assert.ok(patchIds(h).every((id) => id === 'slide_a'), '0 PATCHes sent to conflicted slide_b')
  assert.ok(h.fieldConflictNode('notes'), 'slide 2 locked in conflict')
  assert.equal(T(h), 'Mine B')
  assert.equal(h.hasBeforeUnloadListener(), true)
  h.unmount()
})

await check('CA2-2434 Row 5 (R5 + R5b): edited mark cleared after save -> fresh read shows later foreign text; typing without read detects conflict', async () => {
  // R5: fresh read after save shows foreign text
  const h1 = createMountedNotesV2Harness({ slides: threeSimpleSlides() })
  h1.render()
  await settle()
  h1.typeIn('Speaker notes', 'Mine')
  await sec(h1, 1)
  assert.equal(slideById(h1.stored, 'slide_a').speaker_notes, 'Mine')

  h1.stored.slides[0].speaker_notes = 'Other A'
  h1.stored.updated_at = '2027-01-01T12:36:00.000Z'
  h1.stored.slides.push({ slide_id: 'slide_d', script: '', speaker_notes: '', references: [] })
  h1.frame.ids = ['slide_a', 'slide_b', 'slide_c', 'slide_d']
  h1.render({ slideStructure: { slides: h1.stored.slides.map((s) => ({ slide_id: s.slide_id })) } })
  await settle()
  assert.equal(T(h1), 'Other A', 'clean field updated to foreign text on fresh read')
  assert.equal(h1.fieldConflictNode('notes'), null)
  h1.unmount()

  // R5b: no read before next edit -> 409 detects foreign change and locks
  const h2 = createMountedNotesV2Harness({ slides: threeSimpleSlides() })
  h2.render()
  await settle()
  h2.typeIn('Speaker notes', 'Mine')
  await sec(h2, 1)
  h2.stored.slides[0].speaker_notes = 'Other A'
  h2.stored.updated_at = '2027-01-01T12:37:00.000Z'
  h2.typeIn('Speaker notes', 'Mine x')
  await sec(h2, 2)
  assert.ok(h2.fieldConflictNode('notes'))
  assert.equal(T(h2), 'Mine x')
  assert.equal(slideById(h2.stored, 'slide_a').speaker_notes, 'Other A')
  h2.unmount()
})

await check('CA2-2434 Row 6 (R6): Keep mine (incl. re-changed guard), Use the other text (per-field only), Reload deck (confirmed vs cancelled), script keeps saving', async () => {
  // Keep mine (with script saving in parallel + subsequent typing)
  const hk = createMountedNotesV2Harness({ slides: threeSimpleSlides() })
  hk.render()
  await settle()
  hk.stored.slides[0].speaker_notes = 'Other A'
  hk.stored.updated_at = '2027-01-01T12:38:00.000Z'
  hk.typeIn('Speaker notes', 'Mine')
  await sec(hk, 1)
  assert.ok(hk.fieldConflictNode('notes'))
  hk.typeIn('Speaker notes', 'Mine longer')
  hk.typeIn('Slide script', 'Script goes on')
  await sec(hk, 2)
  assert.equal(slideById(hk.stored, 'slide_a').script, 'Script goes on', 'unrelated field keeps saving while notes locked')
  assert.equal(slideById(hk.stored, 'slide_a').speaker_notes, 'Other A', 'locked notes not written')

  // If server changes AGAIN before Keep mine -> MUST show new choice, NOT overwrite!
  hk.stored.slides[0].speaker_notes = 'Other A v2'
  hk.stored.updated_at = '2027-01-01T12:39:00.000Z'
  hk.conflictButton('keep-mine', 'notes').props.onClick()
  await sec(hk, 2)
  assert.equal(slideById(hk.stored, 'slide_a').speaker_notes, 'Other A v2', 'Keep mine must NOT overwrite newer foreign text')
  assert.ok(hk.fieldConflictNode('notes'), 'shows new conflict choice')
  assert.equal(hk.snapshot.activeFieldConflicts.notes.serverText, 'Other A v2')

  // Now click Keep mine against the inspected 'Other A v2' -> saves!
  hk.conflictButton('keep-mine', 'notes').props.onClick()
  await sec(hk, 2)
  assert.equal(hk.fieldConflictNode('notes'), null)
  assert.equal(slideById(hk.stored, 'slide_a').speaker_notes, 'Mine longer')
  hk.typeIn('Speaker notes', `${T(hk)} +`)
  await sec(hk, 2)
  assert.equal(slideById(hk.stored, 'slide_a').speaker_notes, 'Mine longer +')
  assert.equal(hk.hasBeforeUnloadListener(), false)
  hk.unmount()

  // Use the other text: takes ONLY that field, keeps unrelated pending edit & leave warning
  const hu = createMountedNotesV2Harness({ slides: threeSimpleSlides() })
  hu.render()
  await settle()
  hu.stored.slides[0].speaker_notes = 'Other A'
  hu.stored.updated_at = '2027-01-01T12:40:00.000Z'
  hu.typeIn('Speaker notes', 'Mine')
  await sec(hu, 1)
  assert.ok(hu.fieldConflictNode('notes'))
  // Type unsaved edit on script right before clicking Use the other text on notes
  hu.typeIn('Slide script', 'Unsaved script kept')
  hu.conflictButton('use-other', 'notes').props.onClick()
  await settle()
  assert.equal(hu.fieldConflictNode('notes'), null)
  assert.equal(T(hu, 'Speaker notes'), 'Other A')
  assert.equal(T(hu, 'Slide script'), 'Unsaved script kept', 'unrelated edit preserved')
  assert.equal(hu.hasBeforeUnloadListener(), true, 'leave warning kept while unrelated edit still pending')
  await sec(hu, 2)
  assert.equal(slideById(hu.stored, 'slide_a').script, 'Unsaved script kept')
  hu.typeIn('Speaker notes', `${T(hu)} +`)
  await sec(hu, 2)
  assert.equal(slideById(hu.stored, 'slide_a').speaker_notes, 'Other A +')
  hu.unmount()

  // Reload deck: Cancel keeps drafts & conflicts; Confirm clears them together
  const hr = createMountedNotesV2Harness({ slides: threeSimpleSlides() })
  hr.render()
  await settle()
  hr.stored.slides[0].speaker_notes = 'Other A'
  hr.stored.updated_at = '2027-01-01T12:41:00.000Z'
  hr.typeIn('Speaker notes', 'Mine')
  await sec(hr, 1)
  assert.ok(hr.fieldConflictNode('notes'))

  // Trigger Reload deck -> Cancel -> draft & conflict stay!
  hr.reloadTriggerButton().props.onClick()
  hr.root.flush()
  assert.ok(hr.reloadCancelButton())
  hr.reloadCancelButton().props.onClick()
  hr.root.flush()
  assert.ok(hr.fieldConflictNode('notes'), 'Cancel keeps conflict')
  assert.equal(T(hr), 'Mine', 'Cancel keeps draft')
  assert.equal(hr.hasBeforeUnloadListener(), true)

  // Trigger Reload deck -> Confirm -> clears draft & conflict and loads saved text!
  hr.reloadTriggerButton().props.onClick()
  hr.root.flush()
  hr.reloadConfirmButton().props.onClick()
  await settle()
  assert.equal(hr.fieldConflictNode('notes'), null, 'Confirmed reload clears conflict')
  assert.equal(T(hr), 'Other A', 'Confirmed reload loads saved server text')
  assert.equal(hr.hasBeforeUnloadListener(), false)
  hr.typeIn('Speaker notes', `${T(hr)} +`)
  await sec(hr, 2)
  assert.equal(slideById(hr.stored, 'slide_a').speaker_notes, 'Other A +')
  hr.unmount()
})

await check('CA2-2434 Row 7 (R7): fullscreen unmounts SlideNotesPanelV2 & panel collapse hides editors while controller above preserves draft, conflict & leave warning', async () => {
  const h = createMountedNotesV2Harness({ slides: threeSimpleSlides() })
  h.render()
  await settle()
  h.stored.slides[0].speaker_notes = 'Other A'
  h.stored.updated_at = '2027-01-01T12:42:00.000Z'
  h.typeIn('Speaker notes', 'Mine kept in fullscreen')
  await sec(h, 1)
  assert.ok(h.fieldConflictNode('notes'))
  assert.equal(h.hasBeforeUnloadListener(), true)

  // Collapse panel -> reopen
  h.handleButton().props.onClick()
  h.root.flush()
  assert.equal(h.panelNode(), null, 'panel body collapsed')
  assert.equal(h.hasBeforeUnloadListener(), true, 'leave warning stays while collapsed')
  h.handleButton().props.onClick()
  h.root.flush()
  assert.equal(T(h), 'Mine kept in fullscreen')

  // Enter fullscreen (SlideNotesPanelV2 unmounts completely!) -> exit fullscreen
  h.render({ isFullscreen: true })
  await sec(h, 2)
  assert.equal(h.panelNode(), null, 'panel hidden in fullscreen')
  assert.equal(h.hasBeforeUnloadListener(), true, 'controller above keeps leave warning in fullscreen')
  h.render({ isFullscreen: false })
  await settle()
  assert.equal(T(h), 'Mine kept in fullscreen', 'draft survives fullscreen')
  assert.ok(h.fieldConflictNode('notes'), 'conflict lock survives fullscreen')
  assert.equal(h.hasBeforeUnloadListener(), true)
  h.unmount()
})

await check('CA2-2434 Row 8 (R8): slide 404 alone proves nothing (failed GET keeps draft); fresh complete deck read confirming deletion removes dirty & shows selectable notice', async () => {
  let failGetAfter404 = true
  const h = createMountedNotesV2Harness({
    slides: threeSimpleSlides(),
    customFetch: (call) => {
      if (call.method === 'GET' && failGetAfter404 && h.gets().length >= 2) {
        return jsonResponse(500, { detail: 'temporary read outage' })
      }
    },
  })
  h.render()
  await settle()

  h.typeIn('Speaker notes', 'Waiting on deleted slide')
  h.stored.slides.shift()
  h.stored.updated_at = '2027-01-01T12:43:00.000Z'

  // First attempt: PATCH gets 404, follow-up GET fails 500 -> MUST NOT drop draft!
  await h.clock.advance(800)
  assert.equal(h.removedNoticeNode('slide_a'), null, 'failed GET after 404 must NEVER prove deletion')
  assert.equal(T(h), 'Waiting on deleted slide', 'draft kept until complete deck read confirms deletion')
  assert.equal(h.hasBeforeUnloadListener(), true)

  // Now GET succeeds and confirms slide_a is gone -> stops writes, removes dirty/beforeunload, shows notice!
  failGetAfter404 = false
  await sec(h, 4)
  assert.equal(h.hasBeforeUnloadListener(), false, 'confirmed deletion clears dirty warning')
  assert.ok(h.removedNoticeNode('slide_a'))
  assert.ok(h.removedNoticeText('slide_a').includes('Slide removed. Your text was not saved.'))
  assert.ok(h.removedNoticeText('slide_a').includes('Waiting on deleted slide'))
  assert.equal(slideById(h.stored, 'slide_b').speaker_notes, 'Note B', 'never attached to neighbour B')
  h.unmount()
})

await check('X1 + X2 + X3: 10 s 500 outage recovers; stalled PATCH times out at 15 s & recovers; 40 keys 300 ms apart produce EXACTLY 1 PATCH', async () => {
  // X1: 500 for 10 s then works
  let down = true
  const h1 = createMountedNotesV2Harness({
    slides: threeSimpleSlides(),
    customFetch: (c) => (c.method === 'PATCH' && down ? jsonResponse(500, {}) : undefined),
  })
  h1.render()
  await settle()
  h1.typeIn('Speaker notes', 'Mine')
  await sec(h1, 10)
  assert.ok(h1.statusText().includes('Not saved'))
  down = false
  await sec(h1, 6)
  assert.equal(slideById(h1.stored, 'slide_a').speaker_notes, 'Mine')
  assert.equal(h1.hasBeforeUnloadListener(), false)
  h1.unmount()

  // X2: stalled PATCH never answers -> bounded to 15 s, typing continues and saves!
  let pNum = 0
  const h2 = createMountedNotesV2Harness({
    slides: threeSimpleSlides(),
    customFetch: (c) => (c.method === 'PATCH' && ++pNum === 1 ? new Promise(() => {}) : undefined),
  })
  h2.render()
  await settle()
  h2.typeIn('Speaker notes', 'Mine')
  await sec(h2, 2)
  h2.typeIn('Speaker notes', 'Mine on')
  // At 15 s stalled PATCH times out cleanly, shows Not saved + Retry, and backoff retry reads & saves!
  await sec(h2, 14)
  assert.equal(h2.snapshot.lastError !== null || slideById(h2.stored, 'slide_a').speaker_notes === 'Mine on', true)
  await sec(h2, 6)
  assert.equal(slideById(h2.stored, 'slide_a').speaker_notes, 'Mine on', 'stalled PATCH bounded to 15 s and later edit saved')
  assert.equal(h2.fieldConflictNode('notes'), null)
  assert.equal(h2.hasBeforeUnloadListener(), false)
  h2.unmount()

  // X3: 40 keys one by one, 300 ms apart -> field always as typed, EXACTLY 1 PATCH!
  const h3 = createMountedNotesV2Harness({ slides: threeSimpleSlides() })
  h3.render()
  await settle()
  let expected = 'Note A'
  for (let i = 0; i < 40; i += 1) {
    expected += 'x'
    h3.typeIn('Speaker notes', expected)
    await h3.clock.advance(300)
    assert.equal(T(h3), expected, `field matched typed value at key ${i + 1}`)
  }
  assert.equal(h3.patches().length, 0, '0 PATCHes during continuous 300 ms typing')
  await h3.clock.advance(800)
  assert.equal(h3.patches().length, 1, 'EXACTLY 1 PATCH for 40 keys 300 ms apart')
  assert.equal(slideById(h3.stored, 'slide_a').speaker_notes, expected)
  h3.unmount()
})

// ============================================================================
// 5. Ported c5.mjs — A1, A2, A3
// ============================================================================
console.log('5. Ported c5.mjs (A1, A2, A3)')

await check('A1: add slide in front via viewer (Director WS list unchanged) -> confirms slide_x, note saves to slide_x (never slide_a)', async () => {
  const h = createMountedNotesV2Harness({ slides: threeSimpleSlides() })
  h.render()
  await settle()

  await h.viewerCtx.handleAddSlide('C1-text', { position: 0 })
  h.render({ currentSlideIndex: h.frame.idx })
  await settle()

  assert.equal(h.snapshot.activeSlideId, 'slide_x')
  assert.equal(T(h), '')
  h.typeIn('Speaker notes', 'Meant for X')
  await sec(h, 2)
  assert.equal(slideById(h.stored, 'slide_x').speaker_notes, 'Meant for X')
  assert.equal(slideById(h.stored, 'slide_a').speaker_notes, 'Note A', 'slide_a untouched')
  assert.deepEqual(patchIds(h), ['slide_x'])
  h.unmount()
})

await check('A2: typing letter by letter 150 ms apart with 900 ms pause while other tab moves C ahead of A -> every character stays on A', async () => {
  const h = createMountedNotesV2Harness({ slides: threeSimpleSlides() })
  h.render()
  await settle()

  const s = h.stored.slides
  h.stored.slides = [s[2], s[0], s[1]]
  h.stored.updated_at = '2027-01-01T12:30:00.000Z'

  for (const ch of ' first part') {
    h.typeIn('Speaker notes', T(h) + ch)
    await h.clock.advance(150)
  }
  await h.clock.advance(900)
  assert.equal(h.snapshot.activeSlideId, 'slide_a')
  assert.equal(T(h), 'Note A first part')
  for (const ch of ' second part') {
    h.typeIn('Speaker notes', T(h) + ch)
    await h.clock.advance(150)
  }
  await sec(h, 2)
  assert.equal(h.snapshot.activeSlideId, 'slide_a')
  assert.equal(T(h), 'Note A first part second part')
  assert.equal(slideById(h.stored, 'slide_a').speaker_notes, 'Note A first part second part')
  assert.equal(slideById(h.stored, 'slide_c').speaker_notes, 'Note C', 'slide_c completely untouched')
  assert.ok(patchIds(h).every((id) => id === 'slide_a'))
  h.unmount()
})

await check('A3: conflict on slide 1 while viewing slide 3 -> shows Slide 1 label + Go to slide by ID; automatic URL change preserves conflict & draft', async () => {
  const h = createMountedNotesV2Harness({ slides: threeSimpleSlides() })
  h.render({ approvedIframeNavigationUrl: 'https://layout.example/p/deck-055?refresh=1' })
  await settle()

  h.stored.slides[0].speaker_notes = 'Other A'
  h.stored.updated_at = '2027-01-01T12:30:00.000Z'
  h.typeIn('Speaker notes', 'My long kept text')
  await sec(h, 1)
  assert.ok(h.fieldConflictNode('notes'))

  // Move to slide 3 (index 2)
  await h.viewerCtx.handleGoToSlide(2)
  h.render({ currentSlideIndex: 2 })
  await settle()
  assert.equal(h.snapshot.activeSlideId, 'slide_c')
  assert.ok(h.statusText().includes('Slide 1 · Speaker notes changed elsewhere'))
  assert.ok(h.conflictGotoButton('slide_a'), 'Go to slide button offered from slide 3')

  // Automatic URL change (chat edit / refresh token) -> NEVER clears draft, conflict, or dirty warning!
  h.render({ approvedIframeNavigationUrl: 'https://layout.example/p/deck-055?refresh=2' })
  await settle()
  assert.equal(h.snapshot.allConflicts.length, 1, 'automatic URL change preserves conflict')
  assert.equal(h.snapshot.allConflicts[0].draftText, 'My long kept text')
  assert.equal(h.hasBeforeUnloadListener(), true)

  // Click Go to slide -> navigates by ID back to slide_a and exposes conflict card
  h.conflictGotoButton('slide_a').props.onClick()
  await settle()
  assert.equal(h.snapshot.activeSlideId, 'slide_a')
  assert.equal(T(h), 'My long kept text')
  assert.ok(h.fieldConflictNode('notes'))
  h.unmount()
})

// ============================================================================
// 6. Spec Deep Checks: First-GET Matrix, Same-Stamp 409, Absent-From-Frame Conflict,
//    Multi-Deck Isolation, Confirmed Reload Waiting on In-Flight Write, All 3 Fields
// ============================================================================
console.log('6. First-GET matrix, same-stamp 409, absent-slide conflict, deck switch, all 3 fields')

await check('First GET before & after debounce, empty & filled, WITHOUT extra version bump AND WITH it, plus hidden tab — across script, speaker_notes, references', async () => {
  const fieldSpecs = [
    { key: 'script', tab: 'script', label: 'Slide script', emptyVal: '', filledVal: 'Existing server script', draftVal: 'Early script draft' },
    { key: 'speaker_notes', tab: 'notes', label: 'Speaker notes', emptyVal: '', filledVal: 'Existing server note', draftVal: 'Early notes draft' },
    { key: 'references', tab: 'references', label: 'Slide references', emptyVal: [], filledVal: ['Existing ref 1', 'Existing ref 2'], draftVal: 'Early ref 1\nEarly ref 2' },
  ]

  for (const spec of fieldSpecs) {
    for (const timing of ['before-debounce', 'after-debounce', 'hidden']) {
      for (const filled of [false, true]) {
        for (const extraBump of [false, true]) {
          let releaseGet = null
          let getNum = 0
          const sl = threeSimpleSlides()
          sl[0][spec.key] = filled ? spec.filledVal : spec.emptyVal
          const h = createMountedNotesV2Harness({
            slides: sl,
            customFetch: (call, { stored }) => {
              if (call.method === 'GET' && ++getNum === 1) {
                const snap = plain(stored)
                return new Promise((r) => { releaseGet = () => r(jsonResponse(200, snap)) })
              }
            },
          })
          h.render()
          await settle()
          assert.ok(releaseGet, `held first GET (${spec.key}/${timing}/${filled}/${extraBump})`)

          h.typeIn(spec.label, spec.draftVal)
          if (extraBump) {
            h.stored.updated_at = '2027-01-01T12:55:00.000Z'
          }

          if (timing === 'before-debounce') {
            await h.clock.advance(300)
            releaseGet()
            await settle()
            await h.clock.advance(600)
          } else if (timing === 'after-debounce') {
            await h.clock.advance(900)
            // Debounce fired while first GET still pending; 0 PATCHes allowed before first GET!
            assert.equal(h.patches().length, 0)
            releaseGet()
            await settle()
            await h.clock.advance(1000)
          } else {
            // Hidden before first GET completes -> 0 keepalive PATCHes!
            h.triggerHidden()
            await settle()
            assert.equal(h.patches().length, 0, 'hidden tab must NEVER bypass first-read comparison')
            releaseGet()
            await settle()
            await h.clock.advance(1000)
          }

          if (!filled) {
            const expectedStored = spec.key === 'references' ? ['Early ref 1', 'Early ref 2'] : spec.draftVal
            assert.deepEqual(
              slideById(h.stored, 'slide_a')[spec.key],
              expectedStored,
              `empty server field must save (${spec.key}/${timing}/${extraBump})`,
            )
            assert.equal(h.fieldConflictNode(spec.tab), null)
          } else {
            assert.deepEqual(
              slideById(h.stored, 'slide_a')[spec.key],
              spec.filledVal,
              `filled server field must NOT be overwritten (${spec.key}/${timing}/${extraBump})`,
            )
            assert.equal(h.patches().length, 0, `0 PATCHes on filled conflict (${spec.key}/${timing}/${extraBump})`)
            assert.ok(h.fieldConflictNode(spec.tab), `conflict locked (${spec.key}/${timing}/${extraBump})`)
            assert.equal(h.hasBeforeUnloadListener(), true)
          }
          h.unmount()
        }
      }
    }
  }
})

await check('References ordered-array comparison: reordered items conflict; trailing whitespace/newline matches cleanly', async () => {
  const h = createMountedNotesV2Harness({ slides: threeSlides() })
  h.render()
  await settle()

  // Trailing newline produces identical ordered array ['Ref A1'] -> no conflict after server bump
  h.stored.slides[0].references = ['Ref A1', 'Ref A2']
  h.stored.updated_at = '2027-01-01T12:15:00.000Z'
  h.typeIn('Slide references', 'Ref A2\nRef A1') // reversed order!
  await h.clock.advance(800)
  assert.ok(h.fieldConflictNode('references'), 'different order in references MUST conflict')
  assert.deepEqual(slideById(h.stored, 'slide_a').references, ['Ref A1', 'Ref A2'])

  // Server matches our exact ordered array with different trailing newline -> Row 1 clean match!
  h.stored.slides[0].references = ['Ref A2', 'Ref A1']
  h.stored.updated_at = '2027-01-01T12:16:00.000Z'
  h.typeIn('Slide references', 'Ref A2\nRef A1\n')
  await h.controller.fetchDeck('deck-055', { reason: 'retry' })
  await settle()
  assert.equal(h.fieldConflictNode('references'), null, 'ordered array equality clears conflict')
  assert.equal(h.hasBeforeUnloadListener(), false)
  h.unmount()
})

await check('Rule 2: 409 followed by GET still returning the exact refused stamp -> does NOT retry immediately; backs off until fresh stamp arrives', async () => {
  let staleGetCount = 0
  const initialStamp = '2027-01-01T12:00:00.000Z'
  const h = createMountedNotesV2Harness({
    slides: threeSimpleSlides(),
    initialUpdatedAt: initialStamp,
    customFetch: (call, { stored }) => {
      if (call.method === 'GET' && h.patches().length >= 1 && staleGetCount < 2) {
        staleGetCount += 1
        // Stale read cache returns the EXACT stamp that was just refused by 409!
        return jsonResponse(200, { ...plain(stored), updated_at: initialStamp })
      }
    },
  })
  h.render()
  await settle()

  // Server actually moved to T1, so PATCH at T0 gets 409
  h.stored.updated_at = '2027-01-01T12:20:00.000Z'
  h.typeIn('Speaker notes', 'Note A updated')
  await h.clock.advance(800)

  // Because GET returned refused stamp T0, controller MUST NOT immediately replay a 2nd PATCH!
  assert.equal(h.patches().length, 1, 'must NOT replay write when GET still returns refused stamp')
  assert.equal(staleGetCount, 1)

  // Backoff retries GET; 2nd GET still returns T0 -> still 1 PATCH!
  await h.clock.advance(600)
  assert.equal(h.patches().length, 1, 'still 1 PATCH while GET keeps returning refused stamp')
  assert.equal(staleGetCount, 2)

  // 3rd GET returns fresh T1 -> now compares & saves cleanly!
  await h.clock.advance(1500)
  assert.equal(h.patches().length, 2)
  assert.equal(slideById(h.stored, 'slide_a').speaker_notes, 'Note A updated')
  assert.equal(h.hasBeforeUnloadListener(), false)
  h.unmount()
})

await check('Rule 4: conflict on slide ID absent from current frame but still stored on server -> choices offered directly in status area', async () => {
  const h = createMountedNotesV2Harness({ slides: threeSimpleSlides() })
  h.render()
  await settle()

  h.stored.slides[0].speaker_notes = 'Server edited A'
  h.stored.updated_at = '2027-01-01T12:30:00.000Z'
  h.typeIn('Speaker notes', 'Local draft A')
  await h.clock.advance(800)
  assert.ok(h.fieldConflictNode('notes'))

  // Frame updates so slide_a is absent from current frame (e.g. only B & C in view) while slide_a is STILL stored on server!
  h.frame.ids = ['slide_b', 'slide_c']
  h.frame.idx = 0
  await h.controller.confirmFrame('selection')
  await settle()

  assert.equal(h.snapshot.activeSlideId, 'slide_b')
  assert.ok(h.statusConflictNode('slide_a'), 'absent-from-frame conflict renders full choices in status area')
  assert.ok(h.conflictButton('keep-mine', 'notes', 'slide_a'))
  assert.ok(h.conflictButton('use-other', 'notes', 'slide_a'))

  // Resolve via status area Keep mine -> saves slide_a!
  h.conflictButton('keep-mine', 'notes', 'slide_a').props.onClick()
  await sec(h, 2)
  assert.equal(h.statusConflictNode('slide_a'), null)
  assert.equal(slideById(h.stored, 'slide_a').speaker_notes, 'Local draft A')
  assert.equal(h.hasBeforeUnloadListener(), false)
  h.unmount()
})

await check('Deck switch isolation, another deck reload isolation, confirmed reload waits for in-flight write, and ZERO drafts in localStorage', async () => {
  let holdPatchA = null
  const h = createMountedNotesV2Harness({
    presentationId: 'deck-A',
    slides: threeSimpleSlides(),
    extraDecks: {
      'deck-B': {
        id: 'deck-B',
        updated_at: '2027-01-01T13:00:00.000Z',
        slides: [
          { slide_id: 'slide_b_0', script: '', speaker_notes: 'Deck B note', references: [] },
        ],
      },
    },
    customFetch: (call, { decks, nextVersion }) => {
      if (call.method === 'PATCH' && call.url.includes('/deck-A/') && !holdPatchA) {
        return new Promise((resolve) => {
          holdPatchA = () => {
            const d = decks.get('deck-A')
            d.slides[0].speaker_notes = call.body.speaker_notes
            const after = nextVersion()
            d.updated_at = after
            resolve(jsonResponse(200, { ok: true, slide_id: 'slide_a', updated_at: after }))
          }
        })
      }
    },
  })
  h.render()
  await settle()

  // Edit Deck A, then switch immediately to Deck B (Deck A flushes in background!)
  h.typeIn('Speaker notes', 'Pending on Deck A')
  h.frame.ids = ['slide_b_0']
  h.frame.idx = 0
  h.render({ presentationId: 'deck-B', approvedIframeNavigationUrl: 'https://layout.example/p/deck-B' })
  await settle()
  assert.ok(holdPatchA, 'Deck A flush started isolated in background on switch')
  assert.equal(h.snapshot.activeSlideId, 'slide_b_0')
  assert.equal(T(h), 'Deck B note')
  assert.equal(h.hasBeforeUnloadListener(), true, 'beforeunload stays armed while Deck A write is in flight')

  // Create conflict on Deck B
  h.decks.get('deck-B').slides[0].speaker_notes = 'Deck B server edit'
  h.decks.get('deck-B').updated_at = '2027-01-01T13:05:00.000Z'
  h.typeIn('Speaker notes', 'Deck B local draft')
  await h.clock.advance(800)
  assert.ok(h.fieldConflictNode('notes'))

  // Confirmed reload on Deck B clears ONLY Deck B (NOT Deck A!)
  await h.controller.confirmReloadDeck('deck-B')
  await settle()
  assert.equal(T(h), 'Deck B server edit')
  assert.equal(h.fieldConflictNode('notes'), null)
  assert.equal(h.controller.hasDeckUnsavedOrInFlight('deck-A'), true, 'reloading Deck B must NOT touch Deck A')

  // Finish Deck A in-flight write -> Deck A saves cleanly to deck-A!
  holdPatchA()
  await settle()
  assert.equal(slideById(h.decks.get('deck-A'), 'slide_a').speaker_notes, 'Pending on Deck A')
  assert.equal(h.hasBeforeUnloadListener(), false)

  // Verify confirmed reload waits for an in-flight write on THAT deck to settle and invalidates old callbacks
  let holdPatchB = null
  const hReload = createMountedNotesV2Harness({
    presentationId: 'deck-R',
    slides: threeSimpleSlides(),
    customFetch: (call, { stored, nextVersion }) => {
      if (call.method === 'PATCH' && !holdPatchB) {
        return new Promise((resolve) => {
          holdPatchB = () => {
            stored.slides[0].speaker_notes = 'Committed while reload waited'
            const after = nextVersion()
            stored.updated_at = after
            resolve(jsonResponse(200, { ok: true, slide_id: 'slide_a', updated_at: after }))
          }
        })
      }
    },
  })
  hReload.render()
  await settle()
  hReload.typeIn('Speaker notes', 'In flight draft')
  await hReload.clock.advance(800)
  assert.ok(holdPatchB)
  const getsBeforeReload = hReload.gets().length
  const reloadPromise = hReload.controller.confirmReloadDeck('deck-R')
  await settle()
  // Fresh GET must NOT fire before in-flight PATCH settles!
  assert.equal(hReload.gets().length, getsBeforeReload, 'confirmed reload waits for in-flight write to settle before GET')
  holdPatchB()
  await reloadPromise
  await settle()
  assert.equal(hReload.versionSteps().length, 0, 'invalidated old write callback must NOT relay version step')
  assert.equal(T(hReload), 'Committed while reload waited', 'reloaded current saved state after in-flight write settled')
  assert.equal(hReload.hasBeforeUnloadListener(), false)

  // ZERO draft storage outside tab memory!
  for (const [k, v] of h.storageMap.entries()) {
    assert.ok(
      k === 'deckster.notesPanel.collapsed' || k === 'deckster.notesPanel.tab',
      `unexpected storage key ${k}`,
    )
    assert.ok(!String(v).includes('Pending on Deck A') && !String(v).includes('Deck B'))
  }
  hReload.unmount()
  h.unmount()
})

// ============================================================================
// 7. Existing Save Contract & Real Loopback HTTP: notesThenCanvas,
//    foreignStepRejected, pictureRaceRejected, dirtyUnload (59,999 vs 60,000 bytes)
// ============================================================================
console.log('7. Loopback HTTP + Save contract (notesThenCanvas, foreignStepRejected, pictureRaceRejected, dirtyUnload 59,999/60,000 B)')

await check('notesThenCanvas (real loopback HTTP 127.0.0.1): verified note PATCH relays exact (deckId, before, after) once -> canvas PUT succeeds & racing canvas retries once', async () => {
  const srv = await createLoopbackLayoutServer({
    decks: {
      'deck-http': {
        id: 'deck-http',
        updated_at: '2027-01-01T10:00:00.000Z',
        slides: threeSlides(),
      },
    },
  })
  try {
    const h = createMountedNotesV2Harness({
      presentationId: 'deck-http',
      layoutBaseUrl: srv.baseUrl,
      slides: threeSlides(),
    })
    h.render()
    await settle()

    const canvas = createCanvasVersionReceiver('deck-http', '2027-01-01T10:00:00.000Z')

    // 1. Sequential note -> relay -> canvas save
    h.typeIn('Speaker notes', 'Note before canvas')
    await h.clock.advance(800)
    await settle()

    assert.equal(h.versionSteps().length, 1)
    const step1 = h.versionSteps()[0]
    assert.equal(step1.deckId, 'deck-http')
    assert.equal(step1.before, '2027-01-01T10:00:00.000Z')
    assert.equal(step1.after, srv.store.get('deck-http').updated_at)
    assert.equal(canvas.recordDeckVersionStep(step1), true)

    const canvasRes1 = await canvas.saveCanvas(srv.store.get('deck-http'), 'Canvas Title 1', srv.nextVersion)
    assert.equal(canvasRes1.ok, true)
    assert.equal(canvas.putCount, 1)

    // 2. Racing canvas PUT (captured version before note saved) + note saves & relays -> canvas retries ONCE across verified note step!
    const canvasRes2 = await canvas.saveCanvas(
      srv.store.get('deck-http'),
      'Racing Canvas Title',
      srv.nextVersion,
      {
        racingBeforeSend: async () => {
          h.typeIn('Speaker notes', 'Note racing canvas')
          await h.clock.advance(800)
          await settle()
          const latestStep = h.versionSteps()[h.versionSteps().length - 1]
          assert.equal(canvas.recordDeckVersionStep(latestStep), true)
        },
      },
    )
    assert.equal(canvasRes2.ok, true, 'racing canvas retries once across verified note step')
    assert.equal(canvas.savedCanvasTitle, 'Racing Canvas Title')
    assert.equal(slideById(srv.store.get('deck-http'), 'slide_a').speaker_notes, 'Note racing canvas')
    h.unmount()
  } finally {
    await srv.close()
  }
})

await check('foreignStepRejected: unacked/wrong-slide_id/missing-ok/missing-updated_at/GET-equality/foreign-step/replaced-frame NEVER bridge a foreign or uncertain step', async () => {
  const srv = await createLoopbackLayoutServer({
    decks: {
      'deck-for': {
        id: 'deck-for',
        updated_at: '2027-01-01T10:00:00.000Z',
        slides: threeSimpleSlides(),
      },
    },
    onRequest: (rec, { send }) => {
      if (rec.method === 'PATCH' && rec.body?.speaker_notes === 'bad-no-ok') {
        send(200, { slide_id: 'slide_a', updated_at: '2027-01-01T10:00:09.000Z' })
        return true
      }
      if (rec.method === 'PATCH' && rec.body?.speaker_notes === 'bad-wrong-slide') {
        send(200, { ok: true, slide_id: 'slide_b', updated_at: '2027-01-01T10:00:10.000Z' })
        return true
      }
      if (rec.method === 'PATCH' && rec.body?.speaker_notes === 'bad-no-stamp') {
        send(200, { ok: true, slide_id: 'slide_a' })
        return true
      }
      return false
    },
  })
  try {
    const h = createMountedNotesV2Harness({
      presentationId: 'deck-for',
      layoutBaseUrl: srv.baseUrl,
      slides: threeSimpleSlides(),
    })
    h.render()
    await settle()

    const canvas = createCanvasVersionReceiver('deck-for', '2027-01-01T10:00:00.000Z')

    // 1. Missing ok:true, mismatched slide_id, missing updated_at -> ALL treated as uncertain, 0 relays!
    for (const bad of ['bad-no-ok', 'bad-wrong-slide', 'bad-no-stamp']) {
      h.typeIn('Speaker notes', bad)
      await h.clock.advance(800)
      await settle()
      assert.equal(h.versionSteps().length, 0, `${bad} must NEVER relay version step`)
      assert.ok(h.statusText().includes('Not saved'), `${bad} must show Not saved`)
    }

    // 2. Foreign tab advances deck v0 -> vForeign; note reads vForeign and saves vForeign -> vNote.
    // Studio relays ONLY (vForeign, vNote) — NEVER bridges (v0, vForeign) — so Layout rejects!
    const deck = srv.store.get('deck-for')
    deck.updated_at = '2027-01-01T10:55:00.000Z'
    h.typeIn('Speaker notes', 'Safe after foreign stamp')
    await h.clock.advance(800)
    await settle()
    await h.clock.advance(2500)
    await settle()

    assert.equal(h.versionSteps().length, 1)
    const step = h.versionSteps()[0]
    assert.equal(step.before, '2027-01-01T10:55:00.000Z', 'exact expected stamp only; never bridged v0')
    assert.equal(canvas.recordDeckVersionStep(step), false, 'Layout rejects foreign gap step')
    const canvasRefused = await canvas.saveCanvas(deck, 'Stale Canvas', srv.nextVersion)
    assert.equal(canvasRefused.ok, false, 'canvas refuses across foreign change')

    // 3. Frame replaced mid-PATCH -> NEVER relays to the new frame!
    let releaseMid = null
    const hFrame = createMountedNotesV2Harness({
      slides: threeSimpleSlides(),
      customFetch: (call, { stored, nextVersion }) => {
        if (call.method === 'PATCH') {
          return new Promise((resolve) => {
            releaseMid = () => {
              stored.slides[0].speaker_notes = call.body.speaker_notes
              const after = nextVersion()
              stored.updated_at = after
              resolve(jsonResponse(200, { ok: true, slide_id: 'slide_a', updated_at: after }))
            }
          })
        }
      },
    })
    hFrame.render()
    await settle()
    hFrame.typeIn('Speaker notes', 'Mid-frame-swap')
    await hFrame.clock.advance(800)
    assert.ok(releaseMid)
    hFrame.replaceIframeInstance('https://layout.example/p/deck-055?v=new-frame')
    await settle()
    releaseMid()
    await settle()
    assert.equal(hFrame.versionSteps().length, 0, 'must NOT relay step after edit frame was replaced')
    hFrame.unmount()
    h.unmount()
  } finally {
    await srv.close()
  }
})

await check('pictureRaceRejected: note -> picture and picture -> note partial chains NEVER trigger stale canvas retry; new picture survives', async () => {
  const srv = await createLoopbackLayoutServer({
    decks: {
      'deck-pic': {
        id: 'deck-pic',
        updated_at: '2027-01-01T10:00:00.000Z',
        slides: threeSlides(),
      },
    },
  })
  try {
    const h = createMountedNotesV2Harness({
      presentationId: 'deck-pic',
      layoutBaseUrl: srv.baseUrl,
      slides: threeSlides(),
    })
    h.render()
    await settle()
    const deck = srv.store.get('deck-pic')
    const canvas = createCanvasVersionReceiver('deck-pic', deck.updated_at)

    // Mixed order 1: note -> picture (partial chain!) while canvas PUT races from v0
    const res1 = await canvas.saveCanvas(deck, 'Stale Canvas Over Picture 1', srv.nextVersion, {
      racingBeforeSend: async () => {
        h.typeIn('Speaker notes', 'Note before picture')
        await h.clock.advance(800)
        await settle()
        const step = h.versionSteps()[h.versionSteps().length - 1]
        assert.equal(canvas.recordDeckVersionStep(step), true)
        canvas.applyOwnPictureWrite(deck, 'https://cdn.example/new-picture-1.png', srv.nextVersion)
      },
    })
    assert.equal(res1.ok, false, 'note -> picture partial chain must NOT retry canvas')
    assert.equal(canvas.savedPictureUrl, 'https://cdn.example/new-picture-1.png', 'new picture survives')
    assert.equal(canvas.savedCanvasTitle, 'Initial Canvas Title', 'stale canvas body rejected')
    assert.equal(canvas.lastStatus, 'error')

    // Mixed order 2: picture -> note while canvas PUT races
    const res2 = await canvas.saveCanvas(deck, 'Stale Canvas Over Picture 2', srv.nextVersion, {
      racingBeforeSend: async () => {
        canvas.applyOwnPictureWrite(deck, 'https://cdn.example/new-picture-2.png', srv.nextVersion)
        h.typeIn('Speaker notes', 'Note after picture')
        await h.clock.advance(800)
        await settle()
        const step = h.versionSteps()[h.versionSteps().length - 1]
        assert.equal(canvas.recordDeckVersionStep(step), true)
      },
    })
    assert.equal(res2.ok, false, 'picture -> note must NOT retry stale canvas body')
    assert.equal(canvas.savedPictureUrl, 'https://cdn.example/new-picture-2.png', 'new picture 2 survives')
    assert.equal(slideById(deck, 'slide_a').speaker_notes, 'Note after picture')
    h.unmount()
  } finally {
    await srv.close()
  }
})

await check('dirtyUnload: beforeunload warns for EITHER saver; hidden keepalive sends at exact 59,999 UTF-8 bytes and stays pending at exact 60,000 UTF-8 bytes; unacked keepalive stays dirty', async () => {
  // Helper to construct a speaker_notes string whose complete JSON UTF-8 body is exact `targetBytes`
  // (using multi-byte UTF-8 'é' = 2 bytes to verify UTF-8 byte length rather than UTF-16 code units!)
  const makeExactByteNote = (expectedUpdatedAt, targetBytes) => {
    const baseBytes = new TextEncoder().encode(
      JSON.stringify({ speaker_notes: '', expected_updated_at: expectedUpdatedAt }),
    ).length
    const needed = targetBytes - baseBytes
    assert.ok(needed > 10)
    // Include one 2-byte UTF-8 char 'é' (1 JS char = 2 UTF-8 bytes) so char length != byte length!
    const text = `é${'a'.repeat(needed - 2)}`
    const actual = new TextEncoder().encode(
      JSON.stringify({ speaker_notes: text, expected_updated_at: expectedUpdatedAt }),
    ).length
    assert.equal(actual, targetBytes, 'constructed exact UTF-8 byte body')
    return text
  }

  const stamp = '2027-01-01T12:00:00.000Z'

  // 1. Exact 59,999 UTF-8 bytes -> sends ONE keepalive:true PATCH and clears on ack!
  const h59 = createMountedNotesV2Harness({ slides: threeSimpleSlides(), initialUpdatedAt: stamp })
  h59.render()
  await settle()
  assert.equal(h59.hasBeforeUnloadListener(), false)

  // Canvas dirty alone arms beforeunload
  h59.render({ canvasDirtyOrInFlight: true })
  assert.equal(h59.hasBeforeUnloadListener(), true, 'beforeunload armed when canvas dirty')
  const evCanvas = h59.triggerBeforeUnload()
  assert.equal(evCanvas.defaultPrevented, true)
  h59.render({ canvasDirtyOrInFlight: false })
  assert.equal(h59.hasBeforeUnloadListener(), false, 'beforeunload disarmed when both clean')

  const note59999 = makeExactByteNote(stamp, 59_999)
  h59.typeIn('Speaker notes', note59999)
  assert.equal(h59.hasBeforeUnloadListener(), true, 'beforeunload armed when notes dirty')
  const evNotes = h59.triggerBeforeUnload()
  assert.equal(evNotes.defaultPrevented, true)

  h59.triggerHidden()
  await settle()
  assert.equal(h59.patches().length, 1, '59,999-byte ready PATCH MUST send on hidden')
  assert.equal(h59.patches()[0].keepalive, true)
  assert.equal(h59.patches()[0].rawBytes, 59_999)
  assert.equal(slideById(h59.stored, 'slide_a').speaker_notes, note59999)
  assert.equal(h59.versionSteps().length, 1, 'acked keepalive PATCH relays version step once')
  assert.equal(h59.hasBeforeUnloadListener(), false)
  h59.unmount()

  // 2. Exact 60,000 UTF-8 bytes -> MUST NOT send keepalive (0 fetches, stays pending & dirty!)
  const h60 = createMountedNotesV2Harness({ slides: threeSimpleSlides(), initialUpdatedAt: stamp })
  h60.render()
  await settle()
  const note60000 = makeExactByteNote(stamp, 60_000)
  h60.typeIn('Speaker notes', note60000)
  h60.triggerHidden()
  await settle()
  assert.equal(h60.patches().length, 0, '60,000-byte body MUST stay pending (0 keepalive fetches)')
  assert.equal(h60.hasBeforeUnloadListener(), true, 'larger pending work keeps beforeunload armed')
  // Normal (non-keepalive) debounce save still persists it cleanly!
  await h60.clock.advance(800)
  assert.equal(h60.patches().length, 1)
  assert.equal(h60.patches()[0].hasKeepaliveKey, false, 'normal PATCH omits keepalive key')
  assert.equal(slideById(h60.stored, 'slide_a').speaker_notes, note60000)
  h60.unmount()

  // 3. Unacknowledged keepalive (network fail / 200 {}) NEVER marks saved and keeps dirty armed; no 2nd writer while busy
  let dropKeepalive = true
  const hu = createMountedNotesV2Harness({
    slides: threeSimpleSlides(),
    initialUpdatedAt: stamp,
    customFetch: (c) => {
      if (c.method === 'PATCH' && dropKeepalive) return jsonResponse(200, {})
    },
  })
  hu.render()
  await settle()
  hu.typeIn('Speaker notes', 'Unacked keepalive text')
  hu.triggerHidden()
  await settle()
  assert.equal(hu.patches().length, 1)
  assert.equal(hu.patches()[0].keepalive, true)
  assert.ok(!hu.statusText().includes('Saved'), 'unacked keepalive never labeled Saved')
  assert.equal(hu.hasBeforeUnloadListener(), true, 'unacked keepalive keeps beforeunload armed')
  assert.equal(hu.versionSteps().length, 0)
  // Second hidden event while uncertain MUST NOT send a second keepalive without reading first!
  hu.triggerHidden()
  await settle()
  assert.equal(hu.patches().length, 1, 'uncertain work stays pending on hidden (0 extra keepalive fetches)')
  hu.unmount()
})

// Helper: strip all GIT_* env vars so tests pass under CA2-2460 §F polluted git env.
function cleanGitEnv() {
  const env = {}
  for (const [k, v] of Object.entries(process.env)) {
    if (!k.startsWith('GIT_')) env[k] = v
  }
  return env
}

// ============================================================================
// 8. Verifier Defect Regressions (P4, P6, P7, P8, P9, P10, Defect 6)
// ============================================================================
console.log('8. Verifier defect regressions (keepalive resume, nav/structural finally, reload settle, beforeunload)')

await check('P4 & P10: hidden keepalive resumes remaining dirty slides & newer edits upon visible without stranding', async () => {
  // P4: Slide A + Slide B dirty -> hidden sends 1 keepalive PATCH (Slide A) -> visible resumes and saves Slide B
  const h4 = createMountedNotesV2Harness({ slides: threeSimpleSlides() })
  h4.render(); await settle()
  h4.typeIn('Speaker notes', 'Dirty A')
  await h4.viewerCtx.handleGoToSlide(1); h4.render({ currentSlideIndex: 1 }); await settle()
  h4.typeIn('Speaker notes', 'Dirty B')
  h4.triggerHidden(); await settle()
  assert.equal(h4.patches().length, 1, 'hidden sends at most 1 keepalive PATCH')
  assert.equal(h4.patches()[0].keepalive, true)
  assert.equal(slideById(h4.stored, 'slide_a').speaker_notes, 'Dirty A')
  assert.equal(slideById(h4.stored, 'slide_b').speaker_notes, 'Note B', 'Slide B stays pending while hidden')
  assert.equal(h4.hasBeforeUnloadListener(), true, 'beforeunload stays armed while Slide B is still dirty')
  // Returning visible resumes draining Slide B!
  h4.triggerVisible()
  await h4.clock.advance(2000)
  await settle()
  assert.equal(h4.patches().length, 2, 'Slide B saves after returning visible')
  assert.equal(slideById(h4.stored, 'slide_b').speaker_notes, 'Dirty B')
  assert.equal(h4.hasBeforeUnloadListener(), false)
  h4.unmount()

  // P10: Edit 1 -> hidden (keepalive stays in flight) -> visible -> Edit 2 (800ms fires while keepalive in flight) -> keepalive settles -> Edit 2 saves!
  let resolveKeepalive = null
  const h10 = createMountedNotesV2Harness({
    slides: threeSimpleSlides(),
    customFetch: (c, { stored, nextVersion }) => {
      if (c.method === 'PATCH' && c.keepalive) {
        return new Promise((res) => {
          resolveKeepalive = () => {
            slideById(stored, 'slide_a').speaker_notes = c.body.speaker_notes
            const after = nextVersion()
            stored.updated_at = after
            res(jsonResponse(200, { ok: true, slide_id: 'slide_a', updated_at: after }))
          }
        })
      }
    },
  })
  h10.render(); await settle()
  h10.typeIn('Speaker notes', 'Edit 1')
  h10.triggerHidden(); await settle()
  assert.equal(h10.patches().length, 1)
  assert.ok(resolveKeepalive, 'keepalive PATCH is in flight')
  h10.triggerVisible(); await settle()
  h10.typeIn('Speaker notes', 'Edit 1 + Edit 2')
  // Advance 800ms WHILE keepalive is still in flight (debounce fires while isWriting === true!)
  await h10.clock.advance(900)
  assert.equal(h10.patches().length, 1, 'no second writer while keepalive is in flight')
  // Now settle the keepalive PATCH
  resolveKeepalive()
  await settle()
  // Advance debounce -> Edit 2 MUST drain and save (never stranded!)
  await h10.clock.advance(1000)
  await settle()
  assert.equal(h10.patches().length, 2, 'Edit 2 drained after keepalive settled')
  assert.equal(slideById(h10.stored, 'slide_a').speaker_notes, 'Edit 1 + Edit 2')
  assert.equal(h10.hasBeforeUnloadListener(), false)
  h10.unmount()

  // Keepalive 500 error sets lastError + offers Retry + resumes backoff on visible
  let failKa = true
  const he = createMountedNotesV2Harness({
    slides: threeSimpleSlides(),
    customFetch: (c) => {
      if (c.method === 'PATCH' && c.keepalive && failKa) {
        failKa = false
        return jsonResponse(500, { detail: 'Transient outage' })
      }
    },
  })
  he.render(); await settle()
  he.typeIn('Speaker notes', 'Keepalive 500 recovery')
  he.triggerHidden(); await settle()
  assert.equal(he.patches().length, 1)
  assert.ok(he.snapshot.lastError, 'keepalive failure sets lastError')
  assert.ok(he.syncRetryButton(), 'keepalive failure offers Retry button')
  he.triggerVisible()
  await he.clock.advance(4000)
  await settle()
  assert.equal(slideById(he.stored, 'slide_a').speaker_notes, 'Keepalive 500 recovery')
  he.unmount()
})

await check('P6: handleGoToSlide early exits (interrupted interaction / missing iframe / snapshotSelectionRef) never permanently freeze notes panel', async () => {
  const h = createMountedNotesV2Harness({ slides: threeSimpleSlides() })
  h.render(); await settle()
  assert.equal(h.textareaByLabel('Speaker notes').props.disabled, false)

  // Interrupt interaction mid-goToSlide (!interaction.isCurrent())
  const origBegin = h.viewerCtx.beginStudioViewerInteraction
  h.viewerCtx.beginStudioViewerInteraction = () => ({ iframe: h.iframeRef.current, isCurrent: () => false })
  await h.viewerCtx.handleGoToSlide(1)
  await settle()
  h.viewerCtx.beginStudioViewerInteraction = origBegin
  assert.equal(h.snapshot.selectionStatus, 'confirmed', 'interrupted goToSlide releases activeNavigationToken and confirms frame')
  assert.equal(h.textareaByLabel('Speaker notes').props.disabled, false, 'textarea stays editable after interrupted goToSlide')

  // Snapshot selection early return also releases token
  h.viewerCtx.snapshotSelectionRef.current = { index: 0 }
  await h.viewerCtx.handleGoToSlide(2)
  await settle()
  h.viewerCtx.snapshotSelectionRef.current = null
  assert.equal(h.snapshot.selectionStatus, 'confirmed', 'snapshot early return releases activeNavigationToken')
  assert.equal(h.textareaByLabel('Speaker notes').props.disabled, false)
  h.unmount()
})

await check('P7 & P9: handleDuplicateSlide, handleConfirmDelete, and handleReorderSlides early exits in finally never leak structuralInFlightCount', async () => {
  const h = createMountedNotesV2Harness({ slides: threeSimpleSlides() })
  h.render(); await settle()
  assert.equal(h.textareaByLabel('Speaker notes').props.disabled, false)

  // P7: duplicateSlide where mutation.isCurrent() turns false AFTER commit (2nd check at line 2721)
  const origMut = h.viewerCtx.beginStudioNativeSlideMutation
  let dupCalls = 0
  h.viewerCtx.beginStudioNativeSlideMutation = () => ({
    iframe: h.iframeRef.current,
    isCurrent: () => { dupCalls += 1; return dupCalls === 1 },
    isLogicalCurrent: () => true,
    commit: (s, v) => s(v),
    commitSelection: (s, v) => s(v),
    reportUnconfirmed() {},
    release() {},
  })
  await h.viewerCtx.handleDuplicateSlide(0)
  await settle()
  assert.equal(h.snapshot.selectionStatus, 'confirmed', 'P7 duplicate early exit releases structuralInFlightCount')
  assert.equal(h.textareaByLabel('Speaker notes').props.disabled, false)

  // P9: handleConfirmDelete where mutation.isCurrent() turns false at 2nd check (line 2876)
  let delCalls = 0
  h.viewerCtx.beginStudioNativeSlideMutation = () => ({
    iframe: h.iframeRef.current,
    isCurrent: () => { delCalls += 1; return delCalls === 1 },
    isLogicalCurrent: () => true,
    commit: (s, v) => s(v),
    commitSelection: (s, v) => s(v),
    reportUnconfirmed() {},
    release() {},
  })
  await h.deleteSlideInViewer(1)
  await settle()
  assert.equal(h.snapshot.selectionStatus, 'confirmed', 'P9 delete early exit releases structuralInFlightCount')
  assert.equal(h.textareaByLabel('Speaker notes').props.disabled, false)

  // Reorder throwing inside commit still settles structuralInFlightCount via finally
  h.viewerCtx.beginStudioNativeSlideMutation = () => ({
    iframe: h.iframeRef.current,
    isCurrent: () => true,
    isLogicalCurrent: () => true,
    commit: () => { throw new Error('unexpected commit throw') },
    commitSelection: () => {},
    reportUnconfirmed() {},
    release() {},
  })
  await h.viewerCtx.handleReorderSlides(0, 1)
  await settle()
  h.viewerCtx.beginStudioNativeSlideMutation = origMut
  assert.equal(h.snapshot.selectionStatus, 'confirmed', 'reorder throw settles structuralInFlightCount via finally')
  assert.equal(h.textareaByLabel('Speaker notes').props.disabled, false)
  h.unmount()
})

await check('P8: UI Reload deck Confirm awaits in-flight PATCH settlement BEFORE firing onRequestDeckReload & handles stale reload GET', async () => {
  let writeSettled = false
  let reloadFiredWhileInFlight = false
  let reloadCallCount = 0
  let resolveWrite = null

  const h = createMountedNotesV2Harness({
    slides: threeSimpleSlides(),
    customFetch: (c, { stored, nextVersion }) => {
      if (c.method === 'PATCH') {
        return new Promise((res) => {
          resolveWrite = () => {
            writeSettled = true
            slideById(stored, 'slide_a').speaker_notes = 'Server settled value'
            const after = nextVersion()
            stored.updated_at = after
            res(jsonResponse(200, { ok: true, slide_id: 'slide_a', updated_at: after }))
          }
        })
      }
    },
  })
  h.render({
    onRequestDeckReload: () => {
      reloadCallCount += 1
      if (!writeSettled) reloadFiredWhileInFlight = true
    },
  })
  await settle()

  // Trigger an in-flight PATCH
  h.typeIn('Speaker notes', 'In-flight draft')
  await h.clock.advance(800)
  assert.ok(resolveWrite, 'PATCH is in flight')

  // Click UI Reload deck -> Confirm while PATCH is still in flight
  const triggerBtn = h.reloadTriggerButton()
  assert.ok(triggerBtn, 'Reload deck trigger visible while in-flight')
  triggerBtn.props.onClick()
  h.root.flush()
  const confirmBtn = h.reloadConfirmButton()
  assert.ok(confirmBtn, 'Confirm reload button shown')
  const confirmPromise = confirmBtn.props.onClick()
  h.root.flush()
  await settle()

  assert.equal(reloadCallCount, 0, 'onRequestDeckReload MUST NOT fire before in-flight write settles')
  assert.equal(reloadFiredWhileInFlight, false)

  // Settle the in-flight write -> confirmReloadDeck finishes GET -> THEN onRequestDeckReload fires!
  resolveWrite()
  await confirmPromise
  await settle()
  assert.equal(writeSettled, true)
  assert.equal(reloadCallCount, 1, 'onRequestDeckReload fires once after in-flight write settles & reload GET finishes')
  assert.equal(reloadFiredWhileInFlight, false)
  assert.equal(h.textareaByLabel('Speaker notes').props.value, 'Server settled value')
  assert.notEqual(h.snapshot.saveState, 'syncing')
  h.unmount()
})

await check('Defect 6: entering Edit Mode without canvas edits does NOT arm beforeunload, while saveStatusChanged(hasPendingChanges=true) DOES arm it', async () => {
  const viewerSrc = readRepoFile('components/presentation-viewer.tsx')
  assert.ok(
    viewerSrc.includes("const canvasDirtyOrInFlight = isSaving || saveStatus !== 'saved'"),
    'presentation-viewer.tsx derives canvasDirtyOrInFlight from isSaving || saveStatus !== "saved" (not nativeSnapshotDirtyRef)',
  )
  assert.ok(
    !viewerSrc.includes('canvasDirtyOrInFlight = isSaving || saveStatus !== \'saved\' || nativeSnapshotDirtyRef.current'),
    'nativeSnapshotDirtyRef must NOT cause false permanent beforeunload warning',
  )

  const h = createMountedNotesV2Harness({ slides: threeSimpleSlides() })
  h.render({ canvasDirtyOrInFlight: false })
  await settle()
  assert.equal(h.hasBeforeUnloadListener(), false, 'clean canvas + clean notes = no beforeunload')

  // Untrusted origin message ignored
  h.postSaveStatus('saved', true, { origin: 'https://evil.example' })
  assert.equal(h.hasBeforeUnloadListener(), false, 'untrusted origin saveStatusChanged ignored')

  // Trusted saveStatusChanged with hasPendingChanges: true arms beforeunload even if status === "saved"
  h.postSaveStatus('saved', true)
  assert.equal(h.hasBeforeUnloadListener(), true, 'trusted saveStatusChanged hasPendingChanges=true arms beforeunload')
  const ev = h.triggerBeforeUnload()
  assert.equal(ev.defaultPrevented, true)

  // Trusted saveStatusChanged with hasPendingChanges: false disarms beforeunload
  h.postSaveStatus('saved', false)
  assert.equal(h.hasBeforeUnloadListener(), false, 'hasPendingChanges=false disarms beforeunload')
  h.unmount()
})

// ============================================================================
// 9. CA2-2427 OFF Parity vs e3b918cf, Byte-Identical Panel, Strip & Mutants
// ============================================================================
console.log('9. CA2-2427 OFF parity (unset / false / 1), byte-identical panel, strip & mutants')

await check('components/slide-notes-panel.tsx is 100% byte-identical to e3b918cf (blob e18ce2b90e8f6ddabbc5d5824dda0786240b8801)', () => {
  const blobSha = execFileSync('git', ['hash-object', 'components/slide-notes-panel.tsx'], {
    cwd: REPO_ROOT,
    env: cleanGitEnv(),
    encoding: 'utf8',
  }).trim()
  assert.equal(blobSha, 'e18ce2b90e8f6ddabbc5d5824dda0786240b8801')
  const basePanel = execFileSync('git', ['show', `${NOTES_SAVE_V2_055_BASE_COMMIT}:components/slide-notes-panel.tsx`], {
    cwd: REPO_ROOT,
    env: cleanGitEnv(),
    encoding: 'utf8',
  })
  assert.equal(readRepoFile('components/slide-notes-panel.tsx'), basePanel)
})

await check('CA2-2427 OFF parity at recorded UAT settings (020, 054, 060): unset, "false", and "1" all mount V1 SlideNotesPanel with ZERO V2 reads/relays/timers/listeners/commands', async () => {
  const uatEnv = {
    NEXT_PUBLIC_STUDIO_V4_SHELL: 'true',
    NEXT_PUBLIC_STUDIO_DECK_CHANGED_NOTICE: 'true',
    NEXT_PUBLIC_STUDIO_DECK_SAVE_REFUSED_NOTICE: 'true',
    NEXT_PUBLIC_STUDIO_DECK_SYNC_TRUTH: 'true',
    NEXT_PUBLIC_STUDIO_BUILD_GUARD_ENABLED: 'false',
  }

  for (const flagValue of [undefined, 'false', '1']) {
    const envOverrides = { ...uatEnv }
    if (flagValue === undefined) {
      envOverrides.NEXT_PUBLIC_STUDIO_NOTES_SAVE_V2_ENABLED = undefined
    } else {
      envOverrides.NEXT_PUBLIC_STUDIO_NOTES_SAVE_V2_ENABLED = flagValue
    }
    const h = createMountedNotesV2Harness({
      slides: threeSimpleSlides(),
      envOverrides,
    })
    h.render()
    await settle()

    assert.equal(h.v2, null, `flag=${String(flagValue)} must keep useSlideNotesV2 strictly OFF (null)`)
    assert.equal(h.composeCalls().length, 0, `flag=${String(flagValue)} sends 0 V2 composeGetState commands`)
    assert.equal(h.hasBeforeUnloadListener(), false, `flag=${String(flagValue)} attaches 0 beforeunload listeners`)
    assert.equal(h.hasVisibilityListener(), false, `flag=${String(flagValue)} attaches 0 visibilitychange listeners`)
    assert.equal(h.hasMessageListener(), false, `flag=${String(flagValue)} attaches 0 V2 message listeners`)
    assert.equal(h.panelNode()?.props?.['data-studio-notes-v2'], undefined, `flag=${String(flagValue)} mounts V1 SlideNotesPanel only`)

    // Edit & save via untouched V1 SlideNotesPanel -> 0 recordDeckVersionStep relays, 0 keepalive
    h.typeIn('Speaker notes', 'V1 OFF edit')
    await h.clock.advance(800)
    await settle()
    assert.equal(h.versionSteps().length, 0, `flag=${String(flagValue)} sends 0 V2 recordDeckVersionStep relays`)
    assert.equal(h.hasBeforeUnloadListener(), false)
    assert.equal(slideById(h.stored, 'slide_a').speaker_notes, 'V1 OFF edit')

    // 060 refused reorder behaves identically to e3b918cf
    h.frame.refuseStructural = true
    await h.viewerCtx.handleReorderSlides(0, 1)
    await settle()
    assert.equal(h.deckConflictNotices.length, 1, `flag=${String(flagValue)} preserves 060 refusal path`)
    assert.equal(h.composeCalls().length, 0, `flag=${String(flagValue)} adds 0 composeGetState commands on reorder`)

    h.unmount()
  }
})

await check('studio-055-notes-save-v2-strip.mjs restores presentation-viewer.tsx & layout-service-client.ts byte-for-byte to e3b918cf and catches drift/duplication', () => {
  for (const rel of NOTES_SAVE_V2_055_FILES) {
    const cur = readRepoFile(rel)
    const base = execFileSync('git', ['show', `${NOTES_SAVE_V2_055_BASE_COMMIT}:${rel}`], {
      cwd: REPO_ROOT,
      env: cleanGitEnv(),
      encoding: 'utf8',
      maxBuffer: 1 << 26,
    })
    const peeled = stripNotesSaveV2055(rel, cur)
    assert.equal(peeled, base, `${rel} must recover e3b918cf byte-for-byte`)
    assert.equal(stripNotesSaveV2055Idempotent(rel, peeled), base, `${rel} strip must be idempotent`)
    const pairs = NOTES_SAVE_V2_055_PAIRS[rel]
    for (const [after, _before, label] of pairs) {
      const mid = Math.max(1, Math.floor(after.length / 2))
      const drifted = cur.replace(after, () => `${after.slice(0, mid)}/*DRIFT*/${after.slice(mid)}`)
      assert.throws(() => stripNotesSaveV2055(rel, drifted), { code: 'ERR_ASSERTION' }, `${label} drift must fail`)
      assert.throws(() => stripNotesSaveV2055(rel, `${cur}\n${after}`), { code: 'ERR_ASSERTION' }, `${label} duplicate must fail`)
    }
  }
})

await check('6 load-bearing behavioral negative-control mutants caught RED (legacy empty note, stale GET saveSeq, Row 2 unanswered, refused-stamp 409, 60 KB keepalive, strict PATCH ack)', async () => {
  const coreSrc = readRepoFile('lib/studio-notes-save-v2.ts')
  const clientSrc = readRepoFile('lib/layout-service-client.ts')

  // Mutant 1: legacy empty speaker_notes bug (truthy check resurrects content.speaker_notes)
  const m1 = coreSrc.replace(
    "typeof slide?.speaker_notes === 'string'\n      ? slide.speaker_notes",
    "typeof slide?.speaker_notes === 'string' && slide.speaker_notes\n      ? slide.speaker_notes",
  )
  assert.notEqual(m1, coreSrc)
  const sl1 = threeSimpleSlides()
  sl1[0] = { slide_id: 'slide_a', script: '', speaker_notes: '', references: [], content: { speaker_notes: 'Legacy ghost' } }
  const h1 = createMountedNotesV2Harness({ slides: sl1, sourceOverrides: { 'lib/studio-notes-save-v2.ts': m1 } })
  h1.render(); await settle()
  assert.equal(T(h1), 'Legacy ghost', 'mutant 1 resurrects cleared legacy note and is caught')
  h1.unmount()

  // Mutant 2: disable confirmedSaveSeq !== startSaveSeq stale GET guard -> delayed pre-save GET overwrites saved text
  const m2 = coreSrc.replace('if (deck.confirmedSaveSeq !== startSaveSeq) {', 'if (false) {')
  assert.notEqual(m2, coreSrc)
  let holdM2 = null, armM2 = false
  const h2 = createMountedNotesV2Harness({
    slides: threeSimpleSlides(),
    sourceOverrides: { 'lib/studio-notes-save-v2.ts': m2 },
    customFetch: (c, { stored }) => {
      if (c.method === 'GET' && armM2) {
        armM2 = false; const snap = plain(stored)
        return new Promise((r) => { holdM2 = () => r(jsonResponse(200, snap)) })
      }
    },
  })
  h2.render(); await settle()
  h2.typeIn('Speaker notes', 'Saved sentence'); await h2.clock.advance(400)
  armM2 = true; void h2.controller.fetchDeck('deck-055', { reason: 'build-or-chat' }); await settle()
  await h2.clock.advance(500)
  assert.equal(T(h2), 'Saved sentence')
  holdM2(); await settle()
  assert.equal(T(h2), 'Note A', 'mutant 2 lets stale pre-save GET wipe saved text and is caught')
  h2.unmount()

  // Mutant 3: disable Row 2 unanswered submission check -> lost first reply + newer edit falsely locks
  const m3 = coreSrc.replace('if (matchedSubmissionRev >= 0) {', 'if (false) {')
  assert.notEqual(m3, coreSrc)
  let p3 = 0
  const h3 = createMountedNotesV2Harness({
    slides: threeSimpleSlides(),
    sourceOverrides: { 'lib/studio-notes-save-v2.ts': m3 },
    customFetch: (c, { stored, nextVersion }) => {
      if (c.method === 'PATCH' && ++p3 === 1) {
        stored.slides[0].speaker_notes = c.body.speaker_notes; stored.updated_at = nextVersion()
        throw new Error('lost')
      }
    },
  })
  h3.render(); await settle()
  h3.typeIn('Speaker notes', 'Draft 1'); await h3.clock.advance(800)
  h3.typeIn('Speaker notes', 'Draft 1 2'); await sec(h3, 3)
  assert.ok(h3.fieldConflictNode('notes') !== null, 'mutant 3 falsely locks own lost reply and is caught')
  h3.unmount()

  // Mutant 4: disable refusedStamp check on drainDeck pre-read -> stale GET replays refused stamp immediately
  const m4 = coreSrc.replace('|| deck.refusedStamp !== null', '')
  assert.notEqual(m4, coreSrc)
  const stamp4 = '2027-01-01T12:00:00.000Z'
  let sg4 = 0
  const h4 = createMountedNotesV2Harness({
    slides: threeSimpleSlides(),
    initialUpdatedAt: stamp4,
    sourceOverrides: { 'lib/studio-notes-save-v2.ts': m4 },
    customFetch: (c, { stored }) => {
      if (c.method === 'GET' && h4.patches().length >= 1 && sg4 < 2) {
        sg4 += 1; return jsonResponse(200, { ...plain(stored), updated_at: stamp4 })
      }
    },
  })
  h4.render(); await settle()
  h4.stored.updated_at = '2027-01-01T12:20:00.000Z'
  h4.typeIn('Speaker notes', 'Retry mutant')
  await h4.clock.advance(800)
  await h4.clock.advance(600)
  assert.ok(h4.patches().length >= 2, 'mutant 4 illegally replays PATCH with refused stamp and is caught')
  h4.unmount()

  // Mutant 5: relax 60,000 byte keepalive ceiling to 60,001 -> exact 60,000 byte payload illegally sends!
  const m5 = clientSrc.replace('export const NARRATION_KEEPALIVE_MAX_BYTES = 60_000', 'export const NARRATION_KEEPALIVE_MAX_BYTES = 60_001')
  assert.notEqual(m5, clientSrc)
  const h5 = createMountedNotesV2Harness({
    slides: threeSimpleSlides(),
    initialUpdatedAt: stamp4,
    sourceOverrides: { 'lib/layout-service-client.ts': m5 },
  })
  h5.render(); await settle()
  const baseB = new TextEncoder().encode(JSON.stringify({ speaker_notes: '', expected_updated_at: stamp4 })).length
  h5.typeIn('Speaker notes', 'a'.repeat(60_000 - baseB))
  h5.triggerHidden(); await settle()
  assert.equal(h5.patches().length, 1, 'mutant 5 illegally sends 60,000-byte keepalive and is caught')
  h5.unmount()

  // Mutant 6: relax strict slide_id ack verification -> wrong slide_id 200 falsely relays version step!
  const m6 = clientSrc.replace('if (!returnedOk || returnedSlideId !== slideId || !returnedUpdatedAt)', 'if (!returnedUpdatedAt)')
  assert.notEqual(m6, clientSrc)
  const h6 = createMountedNotesV2Harness({
    slides: threeSimpleSlides(),
    sourceOverrides: { 'lib/layout-service-client.ts': m6 },
    customFetch: (c) => (c.method === 'PATCH' ? jsonResponse(200, { ok: false, slide_id: 'slide_wrong', updated_at: '2027-01-01T12:99:00.000Z' }) : undefined),
  })
  h6.render(); await settle()
  h6.typeIn('Speaker notes', 'Bad ack')
  await h6.clock.advance(800)
  assert.equal(h6.versionSteps().length, 1, 'mutant 6 falsely relays unacknowledged mismatched slide_id and is caught')
  h6.unmount()
})

releaseNetwork()
console.log(`\n${failed ? 'FAILED' : 'PASS'}: ${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
