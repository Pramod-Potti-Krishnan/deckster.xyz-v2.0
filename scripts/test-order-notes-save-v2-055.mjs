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
import { stripVersionCheck060R2Notice } from './studio-060-version-check-strip.mjs'
import { stripSafeSlideMenu063Later } from './studio-063-safe-slide-menu-strip.mjs'
import { stripTemplateGuard090Later } from './studio-090-template-guard-strip.mjs'
import { stripSafeRefine062Later } from './studio-062-safe-refine-strip.mjs'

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

await check('C9: before delayed first read returns -> UI is readOnly showing "Loading notes…" (no accidental conflict); controller unknown-baseline guard still locks filled server field', async () => {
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
  assert.equal(T(h), 'Loading notes…', 'before first good read box shows Loading notes…')
  assert.equal(h.textareaByLabel('Speaker notes').props.readOnly, true, 'before first good read box is readOnly')
  assert.equal(h.textareaByLabel('Speaker notes').props.disabled, false, 'readOnly (not disabled) keeps cursor')
  assert.equal(h.typeIn('Speaker notes', 'Typed early'), false, 'UI rejects typing before first good read')
  assert.ok(hold)

  // Controller-level defense in depth: an unknown-baseline edit still locks without overwriting filled server text!
  assert.equal(h.controller.editField('deck-055', 'slide_a', 'speaker_notes', 'Typed early'), true)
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

  await sec(h, 45)
  assert.equal(slideById(h.stored, 'slide_a').speaker_notes, 'Mine')
  assert.equal(h.patches().length, 8, '7 refused + 1 succeeding PATCH')
  assert.equal(h.fieldConflictNode('notes'), null)
  assert.equal(h.hasBeforeUnloadListener(), false)
  h.unmount()
})

await check('CA2-2434 Row 3 (R3): unknown start value (first GET fails 500) -> UI readOnly until good read; unknown-baseline empty server saves, filled server locks without overwriting', async () => {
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
    // CA2-2482 §C.7: UI stays readOnly + "Loading notes…" until first good read
    assert.equal(h.textareaByLabel('Speaker notes').props.readOnly, true)
    assert.equal(T(h), 'Loading notes…')
    assert.equal(h.typeIn('Speaker notes', 'Blocked in UI'), false)
    // Controller-level Row 3/Row 4 defense in depth when baseline is unknown
    assert.equal(h.controller.editField('deck-055', 'slide_a', 'speaker_notes', 'Mine'), true)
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

await check('CA2-2434 Row 8 (R8) + ORDER-LEAD incomplete-read protection: all 9 incomplete/206 replies preserve draft, leave warning, conflicts & re-read-before-retry; valid A saves once; separate complete deletion shows selectable notice', async () => {
  const baseB = { slide_id: 'slide_b', script: '', speaker_notes: 'Note B', references: [] }
  const baseC = { slide_id: 'slide_c', script: '', speaker_notes: 'Note C', references: [] }
  const incompleteCases = [
    {
      name: '200 with row missing slide_id',
      makeReply: () => jsonResponse(200, {
        id: 'deck-055',
        updated_at: '2027-01-01T12:43:00.000Z',
        slides: [plain(baseB), plain(baseC), { script: '', speaker_notes: 'No ID row', references: [] }],
      }),
    },
    {
      name: '200 with duplicate slide_id',
      makeReply: () => jsonResponse(200, {
        id: 'deck-055',
        updated_at: '2027-01-01T12:43:00.000Z',
        slides: [plain(baseB), plain(baseC), plain(baseB)],
      }),
    },
    {
      name: '200 with another deck id',
      makeReply: () => jsonResponse(200, {
        id: 'deck-other',
        updated_at: '2027-01-01T12:43:00.000Z',
        slides: [plain(baseB), plain(baseC)],
      }),
    },
    {
      name: '200 with missing updated_at stamp',
      makeReply: () => jsonResponse(200, {
        id: 'deck-055',
        slides: [plain(baseB), plain(baseC)],
      }),
    },
    {
      name: '200 with inconsistent slide_count',
      makeReply: () => jsonResponse(200, {
        id: 'deck-055',
        updated_at: '2027-01-01T12:43:00.000Z',
        slide_count: 3,
        slides: [plain(baseB), plain(baseC)],
      }),
    },
    {
      name: '200 with non-integer slide_count',
      makeReply: () => jsonResponse(200, {
        id: 'deck-055',
        updated_at: '2027-01-01T12:43:00.000Z',
        slide_count: 2.5,
        slides: [plain(baseB), plain(baseC)],
      }),
    },
    {
      name: '200 with null slide row',
      makeReply: () => jsonResponse(200, {
        id: 'deck-055',
        updated_at: '2027-01-01T12:43:00.000Z',
        slides: [plain(baseB), null, plain(baseC)],
      }),
    },
    {
      name: '200 with blank slide_id',
      makeReply: () => jsonResponse(200, {
        id: 'deck-055',
        updated_at: '2027-01-01T12:43:00.000Z',
        slides: [plain(baseB), { slide_id: '   ', script: '', speaker_notes: 'Blank ID', references: [] }, plain(baseC)],
      }),
    },
    {
      name: '200 with blank updated_at stamp',
      makeReply: () => jsonResponse(200, {
        id: 'deck-055',
        updated_at: '   ',
        slides: [plain(baseB), plain(baseC)],
      }),
    },
    {
      name: '206 partial response',
      makeReply: () => jsonResponse(206, {
        id: 'deck-055',
        updated_at: '2027-01-01T12:43:00.000Z',
        slide_count: 2,
        slides: [plain(baseB), plain(baseC)],
      }),
    },
  ]

  for (const tc of incompleteCases) {
    let return404Once = true
    let returnIncomplete = true
    const h = createMountedNotesV2Harness({
      slides: threeSimpleSlides(),
      customFetch: (call) => {
        if (call.method === 'PATCH' && return404Once) {
          return404Once = false
          return jsonResponse(404, { detail: 'Slide not found' })
        }
        if (call.method === 'GET' && returnIncomplete && h.gets().length >= 2) {
          return tc.makeReply()
        }
      },
    })
    h.render()
    await settle()

    // Edit slide A -> PATCH returns 404 -> recovery GET returns incomplete payload!
    h.typeIn('Speaker notes', `Draft kept (${tc.name})`)
    await h.clock.advance(800)

    assert.equal(h.snapshot.lastError, 'Incomplete presentation payload', `${tc.name}: exact Incomplete presentation payload error`)
    assert.ok(h.statusText().includes('Not saved'), `${tc.name}: shows Not saved`)
    assert.ok(h.syncRetryButton(), `${tc.name}: offers Retry`)
    assert.equal(T(h), `Draft kept (${tc.name})`, `${tc.name}: draft stays in A's field`)
    assert.equal(h.snapshot.activeSlideId, 'slide_a', `${tc.name}: active selection preserved`)
    assert.equal(h.hasBeforeUnloadListener(), true, `${tc.name}: leave warning stays`)
    assert.equal(h.removedNoticeNode('slide_a'), null, `${tc.name}: ZERO false removal notice`)
    assert.equal(h.versionSteps().length, 0, `${tc.name}: ZERO version step relayed`)
    assert.equal(h.patches().length, 1, `${tc.name}: only the initial 404 PATCH`)

    // Even across backoff ticks AND manual Retry while incomplete replies continue: ZERO extra PATCHes!
    await sec(h, 4)
    h.syncRetryButton().props.onClick()
    await settle()
    assert.equal(h.patches().length, 1, `${tc.name}: ZERO extra PATCH until valid read`)
    assert.equal(T(h), `Draft kept (${tc.name})`, `${tc.name}: draft still in A's field`)
    assert.equal(h.removedNoticeNode('slide_a'), null, `${tc.name}: still no removal notice`)
    assert.equal(h.hasBeforeUnloadListener(), true, `${tc.name}: leave warning still armed`)

    // Now return valid 200 with A (unchanged baseline 'Note A') and matching slide_count -> saves draft ONCE!
    returnIncomplete = false
    h.stored.slide_count = h.stored.slides.length
    h.syncRetryButton().props.onClick()
    await settle()
    await sec(h, 2)

    assert.equal(h.patches().length, 2, `${tc.name}: valid recovery read saves draft ONCE`)
    assert.equal(slideById(h.stored, 'slide_a').speaker_notes, `Draft kept (${tc.name})`)
    assert.equal(h.removedNoticeNode('slide_a'), null)
    assert.equal(h.hasBeforeUnloadListener(), false)
    h.unmount()
  }

  // Separate run 1: 500 recovery GET keeps draft, then complete 200 deletion ([B, C] with matching slide_count)
  // shows selectable notice, no neighbour write, and clears pending count!
  let failGetAfter404 = true
  const hd = createMountedNotesV2Harness({
    slides: threeSimpleSlides(),
    customFetch: (call) => {
      if (call.method === 'GET' && failGetAfter404 && hd.gets().length >= 2) {
        return jsonResponse(500, { detail: 'temporary read outage' })
      }
    },
  })
  hd.render()
  await settle()

  hd.typeIn('Speaker notes', 'Waiting on deleted slide')
  hd.stored.slides.shift()
  hd.stored.slide_count = hd.stored.slides.length
  hd.stored.updated_at = '2027-01-01T12:43:00.000Z'

  await hd.clock.advance(800)
  assert.equal(hd.removedNoticeNode('slide_a'), null, 'failed GET after 404 must NEVER prove deletion')
  assert.equal(T(hd), 'Waiting on deleted slide', 'draft kept until complete deck read confirms deletion')
  assert.equal(hd.hasBeforeUnloadListener(), true)

  failGetAfter404 = false
  await sec(hd, 4)
  assert.equal(hd.hasBeforeUnloadListener(), false, 'confirmed deletion clears dirty warning')
  assert.ok(hd.removedNoticeNode('slide_a'))
  assert.ok(hd.removedNoticeText('slide_a').includes('Slide removed. Your text was not saved.'))
  assert.ok(hd.removedNoticeText('slide_a').includes('Waiting on deleted slide'))
  assert.equal(slideById(hd.stored, 'slide_b').speaker_notes, 'Note B', 'never attached to neighbour B')
  assert.equal(slideById(hd.stored, 'slide_c').speaker_notes, 'Note C', 'never attached to neighbour C')
  assert.equal(hd.patches().length, 1, '0 neighbour writes')
  hd.unmount()

  // Separate run 3: verify conflicts on slide B AND unanswered attempts on slide A are BOTH preserved across incomplete read!
  let fail500Once = true
  let returnBadGet = false
  const hp = createMountedNotesV2Harness({
    slides: threeSimpleSlides(),
    customFetch: (call, { stored }) => {
      if (call.method === 'PATCH' && call.url.includes('slide_a') && fail500Once) {
        fail500Once = false
        returnBadGet = true
        return jsonResponse(500, { detail: 'uncertain' })
      }
      if (call.method === 'GET' && returnBadGet) {
        return jsonResponse(200, {
          id: 'deck-055',
          updated_at: stored.updated_at,
          slides: [plain(baseB), { script: '', speaker_notes: 'Missing ID row', references: [] }],
        })
      }
    },
  })
  hp.render(); await settle()
  // Create a conflict on slide B first
  await hp.viewerCtx.handleGoToSlide(1); hp.render({ currentSlideIndex: 1 }); await settle()
  hp.stored.slides[1].speaker_notes = 'Other B'
  hp.stored.updated_at = '2027-01-01T12:41:00.000Z'
  hp.typeIn('Speaker notes', 'My conflict B')
  await hp.clock.advance(800)
  assert.ok(hp.fieldConflictNode('notes'), 'conflict created on B')
  // Now edit slide A -> PATCH A returns 500 (leaves unanswered attempt) -> recovery GET returns incomplete payload!
  await hp.viewerCtx.handleGoToSlide(0); hp.render({ currentSlideIndex: 0 }); await settle()
  hp.typeIn('Speaker notes', 'Unanswered draft A')
  await hp.clock.advance(800) // PATCH A -> 500 (unanswered attempt recorded)
  const deckStateBefore = hp.controller.getDeckStateForTest('deck-055')
  assert.equal(deckStateBefore.slides.get('slide_a').speaker_notes.unanswered.length, 1, 'unanswered attempt recorded')
  await hp.clock.advance(1200) // Backoff GET -> incomplete payload!
  assert.equal(hp.snapshot.lastError, 'Incomplete presentation payload')
  assert.equal(hp.snapshot.allConflicts.length, 1, 'existing conflict on slide B preserved across incomplete read')
  assert.equal(hp.snapshot.allConflicts[0].slideId, 'slide_b')
  assert.equal(deckStateBefore.slides.get('slide_a').speaker_notes.unanswered.length, 1, 'unanswered attempt preserved across incomplete read')
  assert.equal(T(hp), 'Unanswered draft A', 'draft on A preserved')
  assert.equal(hp.snapshot.activeSlideId, 'slide_a', 'active selection preserved')
  assert.equal(hp.removedNoticeNode('slide_a'), null)
  assert.equal(hp.hasBeforeUnloadListener(), true)
  hp.unmount()

  // Separate run 2: valid empty slides array (slides: [], slide_count: 0) is accepted as complete deletion
  const he = createMountedNotesV2Harness({ slides: threeSimpleSlides() })
  he.render()
  await settle()
  he.typeIn('Speaker notes', 'Draft on emptied deck')
  he.stored.slides = []
  he.stored.slide_count = 0
  he.stored.updated_at = '2027-01-01T12:44:00.000Z'
  await he.clock.advance(800)
  assert.equal(he.hasBeforeUnloadListener(), false, 'valid empty array clears pending count')
  assert.ok(he.removedNoticeNode('slide_a'), 'valid empty array accepted as complete deletion')
  assert.ok(he.removedNoticeText('slide_a').includes('Draft on emptied deck'))
  he.unmount()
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
          // CA2-2482 §C.7: UI stays readOnly + "Loading notes…" until first good read!
          assert.equal(h.textareaByLabel(spec.label).props.readOnly, true)
          assert.equal(T(h, spec.label), 'Loading notes…')
          assert.equal(h.typeIn(spec.label, spec.draftVal), false)

          // Controller-level Row 3/Row 4 defense in depth for unknown baseline
          assert.equal(h.controller.editField('deck-055', 'slide_a', spec.key, spec.draftVal), true)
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

  // CA2-2542 §A.1: during ordinary saving (<=10s), Reload deck MUST stay hidden; after >10s (11s) it appears while still in flight!
  assert.equal(h.reloadTriggerButton(), null, 'Reload deck stays hidden during ordinary saving (0s waiting)')
  await h.clock.advance(11_000)

  // Click UI Reload deck -> Confirm while PATCH is still in flight (11s < 15s request timeout)
  const triggerBtn = h.reloadTriggerButton()
  assert.ok(triggerBtn, 'Reload deck trigger visible after saving waited >10s while still in flight')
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
// 8b. CA2-2482 §C.1–§C.8 & §D Repair Proof Suite (All 7 Cases + Extra §D Proofs)
// ============================================================================
console.log('8b. CA2-2482 §C.1–§C.8 & §D repair proofs (all 7 cases, per-field, strictMode, 30s backoff)')

const ALL_THREE_FIELDS = [
  { key: 'script', tab: 'script', label: 'Slide script', toStored: (s) => s, initVal: (x) => `Script ${x}` },
  { key: 'speaker_notes', tab: 'notes', label: 'Speaker notes', toStored: (s) => s, initVal: (x) => `Note ${x}` },
  { key: 'references', tab: 'references', label: 'Slide references', toStored: (s) => [s], initVal: (x) => [`Ref ${x}1`] },
]

await check('CA2-2482 §C.1 (Case 1 + §D): 422 on slide A rests A and saves B -> new edit on A wakes A & saves; 500 on A reads then saves B FIRST and tries A LAST (across script, speaker_notes, references)', async () => {
  for (const field of ALL_THREE_FIELDS) {
    // 1a. 422 refusal on A -> B saves -> new edit on A sends A again (and succeeds once refusal lifts)
    let refuseA = true
    const h422 = createMountedNotesV2Harness({
      slides: threeSlides(),
      customFetch: (c) => (c.method === 'PATCH' && c.url.includes('slide_a') && refuseA ? jsonResponse(422, { detail: 'invalid field' }) : undefined),
    })
    h422.render(); await settle()
    assert.equal(h422.typeIn(field.label, `A422 ${field.key}`), true)
    await h422.clock.advance(1000)
    assert.equal(h422.patches().filter((p) => p.url.includes('slide_a')).length, 1, `${field.key}: A tried once and rests`)

    await h422.viewerCtx.handleGoToSlide(1); h422.render({ currentSlideIndex: 1 }); await settle()
    assert.equal(h422.typeIn(field.label, `B_ok ${field.key}`), true)
    await h422.clock.advance(5000)
    assert.deepEqual(slideById(h422.stored, 'slide_b')[field.key], field.toStored(`B_ok ${field.key}`), `${field.key}: B saved despite 422 on A`)
    assert.equal(h422.patches().filter((p) => p.url.includes('slide_a')).length, 1, `${field.key}: A stayed resting while B saved`)
    assert.equal(h422.patches().filter((p) => p.url.includes('slide_b')).length, 1)
    assert.ok(h422.statusText().includes('Not saved'), `${field.key}: status stays Not saved while A is unsaved`)
    assert.equal(h422.hasBeforeUnloadListener(), true)

    // New edit on A wakes A and sends again!
    refuseA = false
    await h422.viewerCtx.handleGoToSlide(0); h422.render({ currentSlideIndex: 0 }); await settle()
    assert.equal(h422.typeIn(field.label, `A_fixed ${field.key}`), true)
    await h422.clock.advance(1000)
    assert.equal(h422.patches().filter((p) => p.url.includes('slide_a')).length, 2, `${field.key}: new edit on A wakes A and sends again`)
    assert.deepEqual(slideById(h422.stored, 'slide_a')[field.key], field.toStored(`A_fixed ${field.key}`))
    assert.equal(h422.hasBeforeUnloadListener(), false)
    h422.unmount()

    // 1b. 500 uncertain on A -> read first, then OTHER slides (B) FIRST, failing slide (A) LAST!
    const patchOrderAfter500 = []
    let sawFirst500 = false
    const h500 = createMountedNotesV2Harness({
      slides: threeSlides(),
      customFetch: (c) => {
        if (c.method === 'PATCH') {
          if (sawFirst500) patchOrderAfter500.push(c.url.includes('slide_b') ? 'slide_b' : 'slide_a')
          if (c.url.includes('slide_a')) {
            sawFirst500 = true
            return jsonResponse(500, { detail: 'server error on A' })
          }
        }
      },
    })
    h500.render(); await settle()
    assert.equal(h500.typeIn(field.label, `A500 ${field.key}`), true)
    await h500.clock.advance(1000) // A hits 500 at 800ms
    await h500.viewerCtx.handleGoToSlide(1); h500.render({ currentSlideIndex: 1 }); await settle()
    assert.equal(h500.typeIn(field.label, `B_first ${field.key}`), true)
    await h500.clock.advance(5000)
    assert.deepEqual(slideById(h500.stored, 'slide_b')[field.key], field.toStored(`B_first ${field.key}`), `${field.key}: B saved while A always 500s`)
    assert.equal(patchOrderAfter500[0], 'slide_b', `${field.key}: after 500 on A, B is tried FIRST`)
    assert.equal(patchOrderAfter500[1], 'slide_a', `${field.key}: after B saves, deferred A is tried LAST`)
    assert.equal(h500.patches().filter((p) => p.url.includes('slide_b')).length, 1)
    h500.unmount()
  }
})

await check('CA2-2482 §C.2 (Case 2 + §D): leaving (unmount) 300 ms after typing saves single slide (per field), saves TWO dirty slides (incl. while PATCH 1 in flight), with ZERO picture/relay/message/retry timers after unmount', async () => {
  // 2a. Leave 300 ms after last key on each field
  for (const field of ALL_THREE_FIELDS) {
    const h = createMountedNotesV2Harness({ slides: threeSlides() })
    h.render(); await settle()
    assert.equal(h.typeIn(field.label, `Leave ${field.key}`), true)
    await h.clock.advance(300)
    const composeBefore = h.composeCalls().length
    const stepsBefore = h.versionSteps().length
    const toastsBefore = h.toasts.length

    h.unmount()
    await settle(60)
    await h.clock.advance(5000)

    assert.deepEqual(slideById(h.decks.get('deck-055'), 'slide_a')[field.key], field.toStored(`Leave ${field.key}`), `${field.key}: saved on leave within 800 ms`)
    assert.equal(h.composeCalls().length, composeBefore, `${field.key}: zero composeGetState after unmount`)
    assert.equal(h.versionSteps().length, stepsBefore, `${field.key}: zero recordDeckVersionStep relay after unmount`)
    assert.equal(h.toasts.length, toastsBefore, `${field.key}: zero toast messages after unmount`)
    assert.equal(h.clock.count(), 0, `${field.key}: zero retry/debounce timers after unmount`)
  }

  // 2b. Leave with TWO dirty slides (A and B) saves BOTH
  const h2 = createMountedNotesV2Harness({ slides: threeSimpleSlides() })
  h2.render(); await settle()
  h2.typeIn('Speaker notes', 'A leave mine')
  await h2.clock.advance(300)
  await h2.viewerCtx.handleGoToSlide(1); h2.render({ currentSlideIndex: 1 }); await settle()
  h2.typeIn('Speaker notes', 'B leave mine')
  const compose2Before = h2.composeCalls().length

  h2.unmount()
  await settle(120)
  await h2.clock.advance(5000)

  assert.equal(slideById(h2.decks.get('deck-055'), 'slide_a').speaker_notes, 'A leave mine', 'slide A saved on leave')
  assert.equal(slideById(h2.decks.get('deck-055'), 'slide_b').speaker_notes, 'B leave mine', 'slide B saved on leave')
  assert.equal(h2.composeCalls().length, compose2Before, 'zero composeGetState after unmount')
  assert.equal(h2.versionSteps().length, 0, 'zero version step relays after unmount')
  assert.equal(h2.clock.count(), 0, 'zero timers left after unmount')

  // 2c. Leave while first PATCH A is IN FLIGHT with newer typing on A AND dirty B -> BOTH newer A and B save!
  let releaseFirstPatch = null
  const h3 = createMountedNotesV2Harness({
    slides: threeSimpleSlides(),
    customFetch: (c, { stored, nextVersion }) => {
      if (c.method === 'PATCH' && !releaseFirstPatch && c.url.includes('slide_a')) {
        return new Promise((res) => {
          releaseFirstPatch = () => {
            slideById(stored, 'slide_a').speaker_notes = c.body.speaker_notes
            const after = nextVersion()
            stored.updated_at = after
            res(jsonResponse(200, { ok: true, slide_id: 'slide_a', updated_at: after }))
          }
        })
      }
    },
  })
  h3.render(); await settle()
  h3.typeIn('Speaker notes', 'A v1')
  await h3.clock.advance(800) // PATCH A v1 is now in flight
  assert.ok(releaseFirstPatch)
  h3.typeIn('Speaker notes', 'A v2 newer')
  await h3.viewerCtx.handleGoToSlide(1); h3.render({ currentSlideIndex: 1 }); await settle()
  h3.typeIn('Speaker notes', 'B while A in flight')

  h3.unmount()
  releaseFirstPatch()
  await settle(120)
  await h3.clock.advance(5000)

  assert.equal(slideById(h3.decks.get('deck-055'), 'slide_a').speaker_notes, 'A v2 newer', 'newer A edit saved after in-flight PATCH settled on leave')
  assert.equal(slideById(h3.decks.get('deck-055'), 'slide_b').speaker_notes, 'B while A in flight', 'slide B saved on leave')
  assert.equal(h3.versionSteps().length, 0, 'zero version step relays after unmount')
  assert.equal(h3.clock.count(), 0, 'zero timers left after unmount')
})

await check('CA2-2482 §C.2: reactStrictMode double-mount resets remembered deck so 2nd mount with fresh controller receives its deck, loads notes & saves cleanly', async () => {
  const h = createMountedNotesV2Harness({ slides: threeSimpleSlides() })
  h.render(); await settle()
  const ctrl1 = h.controller
  assert.ok(ctrl1)
  assert.equal(h.snapshot.activeSlideId, 'slide_a')
  assert.equal(T(h), 'Note A')

  // Simulate React 18/19 StrictMode unmount cleanup + second mount with preserved refs!
  h.simulateStrictModeDoubleMount()
  await settle(40)

  const ctrl2 = h.controller
  assert.ok(ctrl2, 'second mount has a live controller')
  assert.notEqual(ctrl2, ctrl1, 'second mount created a fresh controller')
  assert.equal(h.snapshot.presentationId, 'deck-055', 'second mount controller received its deck (not dead!)')
  assert.equal(h.snapshot.selectionStatus, 'confirmed')
  assert.equal(h.snapshot.activeSlideId, 'slide_a')
  assert.equal(h.textareaByLabel('Speaker notes').props.disabled, false)
  assert.equal(h.textareaByLabel('Speaker notes').props.readOnly, false)
  assert.equal(T(h), 'Note A')

  assert.equal(h.typeIn('Speaker notes', 'Saved after StrictMode double-mount'), true)
  await h.clock.advance(800)
  assert.equal(slideById(h.stored, 'slide_a').speaker_notes, 'Saved after StrictMode double-mount')
  h.unmount()
})

await check('CA2-2482 §C.3 (Case 3 + §D): placeholder under construction leaves finished slides open (per field); placeholder itself locks in calm grey WITHOUT Retry; when placeholder becomes real slide text stays on its own slide', async () => {
  for (const field of ALL_THREE_FIELDS) {
    let phase = 'building' // 'building' (placeholder at visual_index 2, shifting slide_c to visual_index 3) -> 'reconciled'
    const h = createMountedNotesV2Harness({
      slides: threeSlides(),
      onSendCommand: async (a, p, { frame }) => {
        if (a !== 'composeGetState') return undefined
        if (phase === 'building') {
          return {
            success: true,
            action: 'composeGetState',
            real_slide_count: 3,
            visual_section_count: 4,
            total_visual_sections: 4,
            placeholders: [{ job_id: 'job-p1', visual_index: 2 }],
            current_placeholder_job_id: frame.idx === 2 ? 'job-p1' : null,
            current_visual_index: frame.idx,
            slides: [
              { slide_id: 'slide_a', visual_index: 0, layout_index: 0 },
              { slide_id: 'slide_b', visual_index: 1, layout_index: 1 },
              { slide_id: 'slide_c', visual_index: 3, layout_index: 2 },
            ],
          }
        }
        return makeComposeReceipt(['slide_a', 'slide_b', 'slide_d', 'slide_c'], frame.idx)
      },
    })
    h.render(); await settle()

    // Finished slide A is OPEN while placeholder is building at index 2!
    assert.equal(h.snapshot.selectionStatus, 'confirmed')
    assert.equal(h.snapshot.activeSlideId, 'slide_a')
    assert.equal(h.textareaByLabel(field.label).props.disabled, false)
    assert.equal(h.textareaByLabel(field.label).props.readOnly, false)
    assert.equal(h.typeIn(field.label, `Typed on A during build (${field.key})`), true)
    await h.clock.advance(1000)
    assert.deepEqual(slideById(h.stored, 'slide_a')[field.key], field.toStored(`Typed on A during build (${field.key})`))

    // Finished slide C (shifted to visual_index 3 after placeholder at index 2) is ALSO OPEN!
    h.frame.idx = 3; h.render({ currentSlideIndex: 3 }); await settle()
    assert.equal(h.snapshot.activeSlideId, 'slide_c', `${field.key}: shifted slide_c resolves at visual_index 3`)
    assert.equal(h.typeIn(field.label, `Typed on C during build (${field.key})`), true)
    await h.clock.advance(1000)
    assert.deepEqual(slideById(h.stored, 'slide_c')[field.key], field.toStored(`Typed on C during build (${field.key})`))

    // Navigate onto the placeholder itself (visual_index 2): calm grey locked, NO Retry!
    h.frame.idx = 2; h.render({ currentSlideIndex: 2 }); await settle()
    assert.equal(h.snapshot.selectionStatus, 'placeholder')
    assert.equal(h.snapshot.isPlaceholderSlide, true)
    assert.equal(h.textareaByLabel(field.label).props.disabled, true, `${field.key}: placeholder slide locked`)
    assert.ok(h.placeholderStatusNode(), `${field.key}: calm grey Building slide… status`)
    assert.equal(h.orderRetryButton(), null, `${field.key}: NO order Retry button on placeholder`)
    assert.equal(h.syncRetryButton(), null, `${field.key}: NO sync Retry button on placeholder`)
    assert.equal(h.typeIn(field.label, 'blocked on placeholder'), false)

    // Placeholder reconciles into real slide_d at visual_index 2!
    phase = 'reconciled'
    h.stored.slides.splice(2, 0, { slide_id: 'slide_d', script: '', speaker_notes: '', references: [] })
    h.stored.updated_at = h.nextVersion()
    h.frame.ids = ['slide_a', 'slide_b', 'slide_d', 'slide_c']
    h.render({ slideStructure: { slides: h.stored.slides.map((s) => ({ slide_id: s.slide_id })), reconciled: true } })
    await settle()

    assert.equal(h.snapshot.selectionStatus, 'confirmed')
    assert.equal(h.snapshot.activeSlideId, 'slide_d', `${field.key}: placeholder became real slide_d`)
    assert.equal(h.textareaByLabel(field.label).props.disabled, false)
    assert.equal(h.typeIn(field.label, `New slide D (${field.key})`), true)
    await h.clock.advance(1000)
    assert.deepEqual(slideById(h.stored, 'slide_d')[field.key], field.toStored(`New slide D (${field.key})`))
    assert.deepEqual(slideById(h.stored, 'slide_a')[field.key], field.toStored(`Typed on A during build (${field.key})`), `${field.key}: slide A text stayed on slide A`)
    assert.deepEqual(slideById(h.stored, 'slide_c')[field.key], field.toStored(`Typed on C during build (${field.key})`), `${field.key}: slide C text stayed on slide C`)
    h.unmount()
  }
})

await check('CA2-2482 §C.4 (Case 4 + §D): ten build messages with 300 ms picture delay keep box open (0 locked, 0 lost, per field); short waits use readOnly (not disabled); chat deleting active slide shows removal notice with words', async () => {
  // 4a. Ten build messages while typing across all 3 fields -> 0 locked, 0 lost
  for (const field of ALL_THREE_FIELDS) {
    let slow = false
    let h
    h = createMountedNotesV2Harness({
      slides: threeSlides(),
      onSendCommand: async (a) => {
        if (a === 'composeGetState' && slow) {
          await new Promise((r) => h.clock.setTimeout(r, 300))
        }
        return undefined
      },
    })
    h.render(); await settle()
    slow = true
    let locked = 0
    let lost = 0
    let text = `Start_${field.key}`
    for (let k = 0; k < 10; k += 1) {
      h.render({ slideStructure: { slides: h.stored.slides.map((s) => ({ slide_id: s.slide_id })), k } })
      await settle(10); h.root.flush()
      const ta = h.textareaByLabel(field.label)
      if (ta.props.disabled || ta.props.readOnly) locked += 1
      text += 'x'
      if (!h.typeIn(field.label, text)) lost += 1
      await h.clock.advance(400)
    }
    await h.clock.advance(2000)
    assert.equal(locked, 0, `${field.key}: 0 of 10 build messages locked box`)
    assert.equal(lost, 0, `${field.key}: 0 keystrokes lost`)
    assert.deepEqual(slideById(h.stored, 'slide_a')[field.key], field.toStored(text))
    h.unmount()
  }

  // 4b. Short waits (slide change, own move, new picture) use readOnly (NOT disabled) so cursor stays!
  let releaseCompose = null
  let holdCompose = false
  const hw = createMountedNotesV2Harness({
    slides: threeSimpleSlides(),
    onSendCommand: (a, p, { frame }) => {
      if (a === 'composeGetState' && holdCompose) {
        const snapIds = [...frame.ids]
        const snapIdx = frame.idx
        return new Promise((r) => {
          releaseCompose = () => r(makeComposeReceipt(snapIds, snapIdx))
        })
      }
    },
  })
  hw.render(); await settle()
  assert.equal(hw.textareaByLabel('Speaker notes').props.readOnly, false)
  assert.equal(hw.textareaByLabel('Speaker notes').props.disabled, false)

  // Slide change short wait -> readOnly=true, disabled=false
  holdCompose = true
  const navPromise = hw.viewerCtx.handleGoToSlide(1)
  await settle(10); hw.root.flush()
  assert.equal(hw.snapshot.selectionStatus, 'confirming')
  assert.equal(hw.textareaByLabel('Speaker notes').props.readOnly, true, 'slide change uses readOnly')
  assert.equal(hw.textareaByLabel('Speaker notes').props.disabled, false, 'slide change does NOT use disabled')
  assert.equal(hw.typeIn('Speaker notes', 'blocked during nav'), false)
  holdCompose = false
  releaseCompose(); releaseCompose = null
  await navPromise; hw.render({ currentSlideIndex: 1 }); await settle()
  assert.equal(hw.textareaByLabel('Speaker notes').props.readOnly, false)

  // Own move short wait -> readOnly=true, disabled=false
  holdCompose = true
  const movePromise = hw.viewerCtx.handleReorderSlides(1, 0)
  await settle(10); hw.root.flush()
  assert.equal(hw.snapshot.selectionStatus, 'confirming')
  assert.equal(hw.textareaByLabel('Speaker notes').props.readOnly, true, 'own move uses readOnly')
  assert.equal(hw.textareaByLabel('Speaker notes').props.disabled, false, 'own move does NOT use disabled')
  holdCompose = false
  releaseCompose(); releaseCompose = null
  await movePromise; hw.render({ currentSlideIndex: hw.frame.idx }); await settle()
  assert.equal(hw.textareaByLabel('Speaker notes').props.readOnly, false)

  // Automatic frame URL change short wait -> readOnly=true, disabled=false
  holdCompose = true
  hw.render({ approvedIframeNavigationUrl: 'https://layout.example/p/deck-055?v=new' })
  await settle(10); hw.root.flush()
  assert.equal(hw.snapshot.selectionStatus, 'confirming')
  assert.equal(hw.textareaByLabel('Speaker notes').props.readOnly, true, 'new picture uses readOnly')
  assert.equal(hw.textareaByLabel('Speaker notes').props.disabled, false, 'new picture does NOT use disabled')
  holdCompose = false
  releaseCompose(); releaseCompose = null
  await settle()
  assert.equal(hw.textareaByLabel('Speaker notes').props.readOnly, false)
  hw.unmount()

  // 4c. Chat message deleting the slide on screen shows the removal notice WITH the words (per field)!
  for (const field of ALL_THREE_FIELDS) {
    const hc = createMountedNotesV2Harness({ slides: threeSlides(), initialSlideIndex: 1 })
    hc.render(); await settle()
    assert.equal(hc.snapshot.activeSlideId, 'slide_b')
    assert.equal(hc.typeIn(field.label, `Unsaved words on deleted B (${field.key})`), true)
    await hc.clock.advance(200) // still debouncing (unsaved)

    // Chat deletes slide B on server and updates frame + slideStructure
    hc.stored.slides = hc.stored.slides.filter((s) => s.slide_id !== 'slide_b')
    hc.stored.updated_at = hc.nextVersion()
    hc.frame.ids = ['slide_a', 'slide_c']
    hc.frame.idx = 1
    hc.render({ slideStructure: { slides: hc.stored.slides.map((s) => ({ slide_id: s.slide_id })), chatDeletedB: true } })
    await settle()

    assert.equal(hc.snapshot.activeSlideId, 'slide_c', `${field.key}: frame moved to slide_c`)
    assert.ok(hc.removedNoticeNode('slide_b'), `${field.key}: removal notice shown`)
    assert.ok(hc.removedNoticeText('slide_b').includes('Slide removed. Your text was not saved.'))
    assert.ok(hc.removedNoticeText('slide_b').includes(`Unsaved words on deleted B (${field.key})`), `${field.key}: notice contains typed words`)
    assert.equal(hc.hasBeforeUnloadListener(), false, `${field.key}: dirty count cleared`)
    assert.deepEqual(slideById(hc.stored, 'slide_c')[field.key], field.initVal('C'), `${field.key}: neighbour C untouched`)
    hc.unmount()
  }
})

await check('CA2-2482 §C.5 (Case 5): 404 is not final -> NO timer loop, and BOTH a build message OR a new picture read once more and recover', async () => {
  // 5a. Recovery on build message (no new picture needed)
  let missing1 = true
  const h1 = createMountedNotesV2Harness({
    slides: threeSimpleSlides(),
    customFetch: (c) => (c.method === 'GET' && missing1 ? jsonResponse(404, { detail: 'Presentation not found' }) : undefined),
  })
  h1.render(); await settle()
  assert.equal(h1.snapshot.deckMissing, true)
  const getsAfter404 = h1.gets().length
  await sec(h1, 20)
  assert.equal(h1.gets().length, getsAfter404, '404 starts ZERO automatic timer retries')

  missing1 = false
  h1.render({ slideStructure: { slides: h1.stored.slides.map((s) => ({ slide_id: s.slide_id })), v: 2 } })
  await settle()
  assert.equal(h1.snapshot.deckMissing, false, 'build message reads once more and clears 404')
  assert.equal(h1.typeIn('Speaker notes', 'Saved after build message'), true)
  await h1.clock.advance(800)
  assert.equal(slideById(h1.stored, 'slide_a').speaker_notes, 'Saved after build message')
  h1.unmount()

  // 5b. Recovery on new picture (no build message needed)
  let missing2 = true
  const h2 = createMountedNotesV2Harness({
    slides: threeSimpleSlides(),
    customFetch: (c) => (c.method === 'GET' && missing2 ? jsonResponse(404, { detail: 'Presentation not found' }) : undefined),
  })
  h2.render(); await settle()
  assert.equal(h2.snapshot.deckMissing, true)
  missing2 = false
  h2.replaceIframeInstance('https://layout.example/p/deck-055?v=2')
  h2.viewerCtx.notesV2BridgeRef.current?.onFrameLoaded()
  await settle()
  assert.equal(h2.snapshot.deckMissing, false, 'new picture reads once more and clears 404')
  assert.equal(h2.typeIn('Speaker notes', 'Saved after new picture'), true)
  await h2.clock.advance(800)
  assert.equal(slideById(h2.stored, 'slide_a').speaker_notes, 'Saved after new picture')
  h2.unmount()
})

await check('CA2-2482 §C.6 (Case 6): old decks whose stored slides lack slide_id NEVER trigger false removal notice; words stay in box (per field)', async () => {
  for (const field of ALL_THREE_FIELDS) {
    const h = createMountedNotesV2Harness({ slides: threeSlides() })
    h.render(); await settle()
    for (const s of h.stored.slides) delete s.slide_id
    h.render({ slideStructure: { slides: [{}, {}, {}] } })
    await settle()

    assert.equal(h.typeIn(field.label, `Old deck words (${field.key})`), true)
    await h.clock.advance(6000)

    assert.equal(h.snapshot.removedNotices.length, 0, `${field.key}: ZERO false removal notices`)
    assert.equal(T(h, field.label), `Old deck words (${field.key})`, `${field.key}: words stay in box`)
    assert.equal(h.hasBeforeUnloadListener(), true)
    h.unmount()
  }
})

await check('CA2-2482 §C.7 (Case 7): before first good read, box is readOnly (not disabled) showing "Loading notes…" (per field) -> unlocks cleanly with server text & zero false conflict', async () => {
  for (const field of ALL_THREE_FIELDS) {
    let h
    h = createMountedNotesV2Harness({
      slides: threeSlides(),
      customFetch: async (c) => {
        if (c.method === 'GET') await new Promise((r) => h.clock.setTimeout(r, 1500))
        return undefined
      },
    })
    h.render(); await settle(20)
    const taBefore = h.textareaByLabel(field.label)
    assert.equal(taBefore.props.value, 'Loading notes…', `${field.key}: displays "Loading notes…" before first read`)
    assert.equal(taBefore.props.readOnly, true, `${field.key}: box is readOnly before first read`)
    assert.equal(taBefore.props.disabled, false, `${field.key}: box is NOT disabled before first read`)
    assert.equal(h.typeIn(field.label, 'early blocked'), false, `${field.key}: cannot type before first good read`)

    await h.clock.advance(2000)
    const taAfter = h.textareaByLabel(field.label)
    assert.equal(taAfter.props.readOnly, false, `${field.key}: unlocks after first good read`)
    assert.equal(h.fieldConflictNode(field.tab), null, `${field.key}: zero false conflict`)
    assert.equal(h.patches().length, 0)

    assert.equal(h.typeIn(field.label, `After load ${field.key}`), true)
    await h.clock.advance(1000)
    assert.deepEqual(slideById(h.stored, 'slide_a')[field.key], field.toStored(`After load ${field.key}`))
    h.unmount()
  }
})

await check('CA2-2482 §C.8: exponential backoff reaches 30 s ceiling (10 fake minutes of 503 produces far fewer than 301 calls, and late retry gaps are 30,000 ms)', async () => {
  let down = false
  const getTimes = []
  let h
  h = createMountedNotesV2Harness({
    slides: threeSimpleSlides(),
    customFetch: (c) => {
      if (!down) return undefined
      if (c.method === 'GET') getTimes.push(h.clock.now())
      return jsonResponse(503, { detail: 'away' })
    },
  })
  h.render(); await settle()
  down = true
  const before = h.fetchCalls.length
  h.typeIn('Speaker notes', 'outage text')
  for (let i = 0; i < 60; i += 1) await h.clock.advance(10_000)

  const totalCalls = h.fetchCalls.length - before
  assert.ok(totalCalls <= 30, `10 min outage must stay <= 30 calls (got ${totalCalls}, far below 301)`)
  assert.ok(getTimes.length >= 10, 'multiple backoff GETs observed')
  const lastGap = getTimes[getTimes.length - 1] - getTimes[getTimes.length - 2]
  assert.equal(lastGap, 30_000, `steady-state backoff ceiling must be 30,000 ms (got ${lastGap})`)
  h.unmount()
})

// ============================================================================
// 8c. ORDER-LEAD Late-422 (all 8 modes + extra proofs) & CHIEF CA2-2488 §B.1–§B.2
// ============================================================================
console.log('8c. ORDER-LEAD late-422 (all 8 modes + cross-field + double-422 + hidden/visible + leave) & CA2-2488 §B.1–§B.2')

await check('ORDER-LEAD late-422: all 8 probe-late-422 modes pass with exact PATCH slide IDs/values, max concurrency 1, no Saved notice while A is parked, and no late UI/relay/timers after unmount', async () => {
  for (const mode of ['unchanged', 'edit-after', 'success', 'open', 'leave-before', 'leave-after', 'visible', 'other-slide']) {
    let release = null
    const pending = new Promise((resolve) => { release = resolve })
    let started = 0
    let activePatches = 0
    let maxParallelPatches = 0
    let detached = false
    let stateChangesAfterUnmount = 0
    const patchLog = []
    let h = null
    h = createMountedNotesV2Harness({
      slides: threeSimpleSlides(),
      envOverrides: { NEXT_PUBLIC_STUDIO_NOTES_SAVE_V2_ENABLED: 'true' },
      async customFetch(call, { stored, nextVersion }) {
        if (call.method !== 'PATCH') return undefined
        const slideMatch = call.url.match(/\/slides\/([^/]+)\/narration$/)
        const slideId = slideMatch ? decodeURIComponent(slideMatch[1]) : 'unknown'
        activePatches += 1
        maxParallelPatches = Math.max(maxParallelPatches, activePatches)
        patchLog.push({ slideId, body: plain(call.body), keepalive: call.keepalive })
        try {
          if (++started !== 1) return undefined
          await pending
          if (mode !== 'success') return jsonResponse(422, { detail: 'Refused first submission' })
          const s = stored.slides.find((x) => x.slide_id === slideId)
          if (s && 'speaker_notes' in call.body) s.speaker_notes = call.body.speaker_notes
          const after = nextVersion()
          stored.updated_at = after
          return jsonResponse(200, { ok: true, slide_id: slideId, updated_at: after })
        } finally {
          activePatches -= 1
        }
      },
    })
    let versionStepsAtLeave = 0
    let toastsAtLeave = 0
    const leave = () => {
      versionStepsAtLeave = h.versionSteps().length
      toastsAtLeave = h.toasts.length
      h.unmount()
      detached = true
    }
    try {
      h.render(); await settle(50); h.render(); await settle(20)
      assert.equal(h.typeIn('Speaker notes', 'first'), true, `${mode}: type first`)
      const keepalive = mode === 'visible' || mode === 'other-slide'
      if (keepalive) {
        h.triggerHidden(); await settle(30)
        h.triggerVisible(); await settle(30)
      } else {
        await h.clock.advance(800)
      }
      assert.equal(started, 1, `${mode}: first PATCH dispatched`)
      if (mode === 'edit-after') { release(); await settle(40) }
      if (mode === 'other-slide') {
        h.frame.idx = 1
        h.render({ currentSlideIndex: 1 })
        await settle(50); h.render(); await settle(20)
      }
      if (mode !== 'unchanged') assert.equal(h.typeIn('Speaker notes', 'fixed'), true, `${mode}: type fixed`)
      await h.clock.advance(keepalive ? 1200 : 100)
      assert.equal(started, 1, `${mode}: single writer never starts parallel PATCH`)
      if (mode === 'leave-before' || mode === 'success') leave()
      release()
      await settle(80)
      if (mode === 'leave-after') leave()
      await h.clock.advance(10000)
      await settle(50)

      const [a, b] = h.decks.get('deck-055').slides
      const warning = h.triggerBeforeUnload().defaultPrevented
      const actual = [started, a.speaker_notes, b.speaker_notes, warning]
      const expected = mode === 'unchanged'
        ? [1, 'Note A', 'Note B', true]
        : mode === 'other-slide'
          ? [2, 'Note A', 'fixed', true]
          : [2, 'fixed', 'Note B', false]
      assert.deepEqual(actual, expected, `${mode}: exact [patches, A, B, beforeunload]`)
      assert.equal(maxParallelPatches, 1, `${mode}: zero parallel writers`)
      assert.equal(patchLog[0].slideId, 'slide_a', `${mode}: PATCH 1 targets slide_a`)
      assert.equal(patchLog[0].body.speaker_notes, 'first', `${mode}: PATCH 1 carries "first"`)
      if (mode === 'unchanged') {
        assert.equal(patchLog.length, 1, 'unchanged: 0 repeat PATCHes')
        assert.equal(T(h), 'first', 'unchanged: never restores old text')
        assert.ok(h.statusText().includes('Not saved'), 'unchanged: shows Not saved')
        assert.ok(!h.statusText().includes('Saved'), 'unchanged: never shows Saved')
        assert.ok(h.syncRetryButton(), 'unchanged: offers Retry')
      } else if (mode === 'other-slide') {
        assert.equal(patchLog.length, 2, 'other-slide: exactly 2 PATCHes (A refused, B saved)')
        assert.equal(patchLog[1].slideId, 'slide_b', 'other-slide: PATCH 2 targets slide_b')
        assert.equal(patchLog[1].body.speaker_notes, 'fixed', 'other-slide: PATCH 2 carries "fixed"')
        assert.ok(h.statusText().includes('Not saved'), 'other-slide: keeps Not saved while A is parked')
        assert.ok(!h.statusText().includes('Saved'), 'other-slide: ZERO Saved notice while A is parked')
        assert.ok(h.syncRetryButton(), 'other-slide: keeps Retry while A is parked')
        assert.equal(h.controller.getDeckStateForTest('deck-055').slides.get('slide_a').speaker_notes.draftText, 'first', 'other-slide: A text never restored')
      } else {
        assert.equal(patchLog.length, 2, `${mode}: exactly 2 PATCHes`)
        assert.equal(patchLog[1].slideId, 'slide_a', `${mode}: PATCH 2 targets slide_a`)
        assert.equal(patchLog[1].body.speaker_notes, 'fixed', `${mode}: PATCH 2 carries "fixed"`)
        if (detached) {
          assert.equal(h.versionSteps().length, versionStepsAtLeave, `${mode}: zero stamp relay after unmount`)
          assert.equal(h.toasts.length, toastsAtLeave, `${mode}: zero late toasts after unmount`)
          assert.equal(h.clock.count(), 0, `${mode}: zero timers after unmount`)
        } else {
          assert.equal(T(h), 'fixed', `${mode}: textarea keeps "fixed"`)
        }
      }
      assert.equal(stateChangesAfterUnmount, 0)
    } finally {
      release?.()
      if (!detached) leave()
      await settle(50)
    }
  }
})

await check('ORDER-LEAD late-422 extras: different field edited on A during first PATCH (script & references), debounce-fired-while-busy resume on release, second 422 on corrected value rests, hidden-422->visible resumes B without second hidden send, and unchanged refusal never repeats on leave', async () => {
  // 1. Different field (script, then references) on slide A edited during first speaker_notes PATCH -> 422 does NOT park A!
  for (const extraField of [
    { key: 'script', label: 'Slide script', value: 'Script updated in flight', expectedWire: 'Script updated in flight' },
    { key: 'references', label: 'Slide references', value: 'Ref new 1\nRef new 2', expectedWire: ['Ref new 1', 'Ref new 2'] },
  ]) {
    let release = null
    const pending = new Promise((r) => { release = r })
    let pCount = 0
    const log = []
    const h = createMountedNotesV2Harness({
      slides: threeSlides(),
      async customFetch(c) {
        if (c.method !== 'PATCH') return undefined
        const slideId = decodeURIComponent(c.url.match(/\/slides\/([^/]+)\/narration$/)[1])
        log.push({ slideId, body: plain(c.body) })
        if (++pCount === 1) {
          await pending
          return jsonResponse(422, { detail: 'Refused first notes-only body' })
        }
      },
    })
    h.render(); await settle(50)
    assert.equal(h.typeIn('Speaker notes', 'Notes first'), true)
    await h.clock.advance(800)
    assert.equal(pCount, 1)
    // Edit a DIFFERENT field outside the submitted body while PATCH #1 is still in flight!
    assert.equal(h.typeIn(extraField.label, extraField.value), true)
    await h.clock.advance(100)
    assert.equal(pCount, 1, 'no parallel PATCH while PATCH #1 in flight')
    release(); await settle(50)
    // Debounce timer (700 ms remaining) still respected before PATCH #2
    assert.equal(pCount, 1, 'waits for remaining debounce before resending')
    await h.clock.advance(800)
    assert.equal(pCount, 2, `${extraField.key}: PATCH #2 sent after debounce`)
    assert.equal(log[1].slideId, 'slide_a')
    assert.equal(log[1].body.speaker_notes, 'Notes first')
    assert.deepEqual(log[1].body[extraField.key], extraField.expectedWire)
    assert.equal(slideById(h.stored, 'slide_a').speaker_notes, 'Notes first')
    assert.deepEqual(slideById(h.stored, 'slide_a')[extraField.key], extraField.expectedWire)
    assert.equal(h.hasBeforeUnloadListener(), false)
    h.unmount()
  }

  // 2. Normal drainDeck PATCH #1 in flight while debounce timer ALREADY fired (>800 ms) -> resumes immediately on release!
  //    AND second 422 on the corrected value THEN rests (no 3rd PATCH over 10 s), keeps corrected text, Not saved + Retry!
  {
    let release1 = null
    const p1 = new Promise((r) => { release1 = r })
    let pCount = 0
    const log = []
    const h = createMountedNotesV2Harness({
      slides: threeSimpleSlides(),
      async customFetch(c) {
        if (c.method !== 'PATCH') return undefined
        log.push(plain(c.body))
        pCount += 1
        if (pCount === 1) {
          await p1
          return jsonResponse(422, { detail: 'First refused' })
        }
        if (pCount === 2) {
          return jsonResponse(422, { detail: 'Corrected also refused' })
        }
      },
    })
    h.render(); await settle(50)
    h.typeIn('Speaker notes', 'first')
    await h.clock.advance(800)
    assert.equal(pCount, 1)
    h.typeIn('Speaker notes', 'fixed-still-bad')
    // Advance 1200 ms so debounce timer fires WHILE PATCH #1 is still busy!
    await h.clock.advance(1200)
    assert.equal(pCount, 1, 'no parallel writer while PATCH #1 busy')
    release1(); await settle(80)
    // Timer already fired while busy -> PATCH #2 ran immediately on release!
    assert.equal(pCount, 2, 'resumed immediately on release after debounce fired while busy')
    assert.equal(log[0].speaker_notes, 'first')
    assert.equal(log[1].speaker_notes, 'fixed-still-bad')
    // Corrected value ALSO got 422 with no newer edit -> now RESTS for 10 s!
    await h.clock.advance(10_000)
    assert.equal(pCount, 2, 'second 422 on unchanged corrected value rests (0 third PATCH)')
    assert.equal(T(h), 'fixed-still-bad', 'never restores old text after second 422')
    assert.ok(h.statusText().includes('Not saved'), 'shows Not saved while resting')
    assert.ok(!h.statusText().includes('Saved'), 'no Saved notice while resting')
    assert.ok(h.syncRetryButton(), 'offers Retry while resting')
    assert.equal(h.hasBeforeUnloadListener(), true, 'keeps leave warning while resting')
    // Explicit Retry wakes it and succeeds (3rd PATCH returns 200)
    h.syncRetryButton().props.onClick()
    await settle(60)
    assert.equal(pCount, 3, 'Retry wakes resting slide')
    assert.equal(slideById(h.stored, 'slide_a').speaker_notes, 'fixed-still-bad')
    assert.equal(h.hasBeforeUnloadListener(), false)
    h.unmount()
  }

  // 3. Keepalive 422 on A while tab STAYS hidden with B also dirty -> ZERO second hidden send;
  //    then handleVisibilityVisible resumes B even with saveState === 'error', keeping A parked + Not saved + Retry + NO Saved notice!
  {
    const log = []
    const h = createMountedNotesV2Harness({
      slides: threeSimpleSlides(),
      customFetch(c) {
        if (c.method !== 'PATCH') return undefined
        const slideId = decodeURIComponent(c.url.match(/\/slides\/([^/]+)\/narration$/)[1])
        log.push({ slideId, body: plain(c.body), keepalive: c.keepalive })
        if (slideId === 'slide_a') return jsonResponse(422, { detail: 'A refused while hidden' })
      },
    })
    h.render(); await settle(50)
    h.typeIn('Speaker notes', 'A bad')
    await h.viewerCtx.handleGoToSlide(1); h.render({ currentSlideIndex: 1 }); await settle(50)
    h.typeIn('Speaker notes', 'B good')
    // Tab hides: sends ONLY 1 keepalive PATCH (A -> 422); MUST NOT send a 2nd hidden PATCH for B!
    h.triggerHidden()
    await settle(60)
    await h.clock.advance(5000)
    assert.equal(log.length, 1, 'no second hidden send after keepalive 422 on A')
    assert.equal(log[0].slideId, 'slide_a')
    assert.equal(log[0].keepalive, true)
    assert.equal(slideById(h.stored, 'slide_b').speaker_notes, 'Note B', 'B waits while tab hidden')

    // Tab returns visible -> handleVisibilityVisible resumes B even though saveState === 'error' due to parked A!
    h.triggerVisible()
    await h.clock.advance(1000)
    await settle(50)
    assert.equal(log.length, 2, 'B saved after returning visible despite parked A error state')
    assert.equal(log[1].slideId, 'slide_b')
    assert.equal(log[1].body.speaker_notes, 'B good')
    assert.equal(log[1].keepalive, false)
    assert.equal(slideById(h.stored, 'slide_b').speaker_notes, 'B good')
    assert.equal(slideById(h.stored, 'slide_a').speaker_notes, 'Note A')
    assert.ok(h.statusText().includes('Not saved'), 'Not saved stays visible for parked A')
    assert.ok(!h.statusText().includes('Saved'), 'no Saved notice while A is parked')
    assert.ok(h.syncRetryButton(), 'Retry stays visible for parked A')
    assert.equal(h.hasBeforeUnloadListener(), true, 'beforeunload stays armed for parked A')
    // Unchanged refused A does NOT repeat on leave either!
    h.unmount()
    await settle(60)
    await h.clock.advance(5000)
    assert.equal(log.length, 2, 'unchanged refused A is never repeated on leave')
    assert.equal(h.clock.count(), 0, 'zero timers after unmount')
  }

  // 4. Unchanged refusal on leave-before (unmount while first PATCH in flight, no newer edit) -> 0 repeat, 0 late UI/relay/timers!
  //    And keepalive leave-before WITH newer edit -> flushDeckOnLeave saves newer edit with 0 late UI/relay/timers!
  {
    let release = null
    const pending = new Promise((r) => { release = r })
    let pCount = 0
    const h = createMountedNotesV2Harness({
      slides: threeSimpleSlides(),
      async customFetch(c) {
        if (c.method !== 'PATCH') return undefined
        pCount += 1
        await pending
        return jsonResponse(422, { detail: 'Unchanged refused on leave' })
      },
    })
    h.render(); await settle(50)
    h.typeIn('Speaker notes', 'only-bad')
    await h.clock.advance(800)
    assert.equal(pCount, 1)
    h.unmount()
    release()
    await settle(80)
    await h.clock.advance(10_000)
    assert.equal(pCount, 1, 'leave-before on unchanged refusal NEVER repeats the refused PATCH')
    assert.equal(h.versionSteps().length, 0)
    assert.equal(h.toasts.length, 0)
    assert.equal(h.clock.count(), 0)
  }
  {
    let release = null
    const pending = new Promise((r) => { release = r })
    let pCount = 0
    const h = createMountedNotesV2Harness({
      slides: threeSimpleSlides(),
      async customFetch(c) {
        if (c.method !== 'PATCH') return undefined
        if (++pCount === 1) {
          await pending
          return jsonResponse(422, { detail: 'Keepalive refused before leave' })
        }
      },
    })
    h.render(); await settle(50)
    h.typeIn('Speaker notes', 'ka-first')
    h.triggerHidden(); await settle(30)
    h.triggerVisible(); await settle(30)
    assert.equal(pCount, 1)
    h.typeIn('Speaker notes', 'ka-fixed')
    h.unmount()
    release()
    await settle(80)
    await h.clock.advance(5000)
    assert.equal(pCount, 2, 'keepalive leave-before with newer edit flushes ka-fixed cleanly')
    assert.equal(h.decks.get('deck-055').slides[0].speaker_notes, 'ka-fixed')
    assert.equal(h.versionSteps().length, 0)
    assert.equal(h.toasts.length, 0)
    assert.equal(h.clock.count(), 0)
  }
})

await check('CHIEF CA2-2488 §B.1 (patch_404_slide_still_there): 404 + good read still holding slide defers A & backs off (1 save + 1 read at once, <=8 saves/min), saves B straight away, keeps A words + Not saved + Retry, and recovers when 404 clears', async () => {
  let failA404 = true
  const patchOrderAfter404 = []
  let sawFirst404 = false
  const h = createMountedNotesV2Harness({
    slides: threeSimpleSlides(),
    customFetch(c) {
      if (c.method === 'PATCH') {
        const sid = decodeURIComponent(c.url.match(/\/slides\/([^/]+)\/narration$/)[1])
        if (sawFirst404) patchOrderAfter404.push(sid)
        if (sid === 'slide_a' && failA404) {
          sawFirst404 = true
          return jsonResponse(404, { detail: 'Slide not found' })
        }
      }
      return undefined
    },
  })
  h.render(); await settle(50)
  const getsBefore = h.gets().length
  assert.equal(h.typeIn('Speaker notes', 'A mine'), true)
  await h.clock.advance(1000)
  await settle(100)
  // 1 save and 1 recovery read at once — NEVER 108!
  assert.equal(h.patches().length, 1, 'exactly 1 PATCH within the first second (no 108-save spin)')
  assert.equal(h.gets().length - getsBefore, 1, 'exactly 1 recovery GET at once')
  assert.equal(T(h), 'A mine', 'words on A kept')
  assert.ok(h.statusText().includes('Not saved'), 'status shows Not saved')
  assert.ok(h.syncRetryButton(), 'Retry offered')

  // Switch to B and type -> B saves straight away BEFORE deferred A; <= 8 saves in first minute!
  h.frame.idx = 1; h.render({ currentSlideIndex: 1 }); await settle(40)
  assert.equal(h.typeIn('Speaker notes', 'B mine'), true)
  await h.clock.advance(60_000)
  assert.equal(slideById(h.stored, 'slide_b').speaker_notes, 'B mine', 'slide B saved straight away')
  assert.equal(patchOrderAfter404[0], 'slide_b', 'other slide B tried FIRST before deferred A')
  assert.ok(h.patches().length <= 8, `at most 8 saves in the first minute (got ${h.patches().length})`)
  assert.ok(h.gets().length <= 10, `GETs bounded by exponential backoff (got ${h.gets().length})`)
  assert.equal(h.controller.getDeckStateForTest('deck-055').slides.get('slide_a').speaker_notes.draftText, 'A mine', 'words on A kept after a minute')
  assert.ok(h.statusText().includes('Not saved'), 'Not saved stays shown for A')
  assert.ok(!h.statusText().includes('Saved'), 'no false Saved while A is unsaved')
  assert.ok(h.syncRetryButton(), 'Retry stays shown')
  assert.equal(h.hasBeforeUnloadListener(), true, 'beforeunload stays armed for A')

  // When A stops answering 404, backoff retry saves A cleanly!
  failA404 = false
  await h.clock.advance(35_000)
  assert.equal(slideById(h.stored, 'slide_a').speaker_notes, 'A mine', 'A recovers on backoff once 404 clears')
  assert.equal(h.hasBeforeUnloadListener(), false)
  h.unmount()
})

await check('CHIEF CA2-2488 §B.2 (first_read_500_once): failed first read auto-retries with backoff up to 30 s, keeps status "Loading notes…" with Retry and NEVER shows "Not saved" without user words, and stops on leave or success', async () => {
  // 1. Single 500 on first read -> status stays "Loading notes…" + Retry (NO "Not saved"), then auto-recovers!
  {
    let n = 0
    const h = createMountedNotesV2Harness({
      slides: threeSimpleSlides(),
      customFetch(c) {
        if (c.method === 'GET' && ++n === 1) return jsonResponse(500, { detail: 'Transient 500' })
      },
    })
    h.render(); await settle(50)
    // Immediately after first 500 (before 1 s backoff fires):
    assert.equal(h.textareaByLabel('Speaker notes').props.value, 'Loading notes…')
    assert.equal(h.textareaByLabel('Speaker notes').props.readOnly, true)
    assert.equal(h.textareaByLabel('Speaker notes').props.disabled, false)
    assert.ok(h.statusText().includes('Loading notes…'), `status stays "Loading notes…" (got "${h.statusText()}")`)
    assert.ok(h.syncRetryButton(), 'Retry button offered during failed first read')
    assert.ok(!h.statusText().includes('Not saved'), `"Not saved" MUST NOT appear when nobody typed (got "${h.statusText()}")`)
    assert.equal(h.hasBeforeUnloadListener(), false, 'no beforeunload warning when nobody typed')

    // Wait a minute without pressing anything -> auto-retries at 1 s and unlocks cleanly!
    await h.clock.advance(60_000)
    assert.equal(h.textareaByLabel('Speaker notes').props.value, 'Note A', 'box unlocked with Note A after auto-retry')
    assert.equal(h.textareaByLabel('Speaker notes').props.readOnly, false)
    assert.equal(h.textareaByLabel('Speaker notes').props.disabled, false)
    assert.equal(h.statusText(), 'Slide 1', 'status settles cleanly to Slide 1')
    assert.equal(h.gets().length, 2, 'exactly 2 GETs (1 failed + 1 succeeded) — stopped retrying on success')

    // Next slide works cleanly without extra GET
    h.frame.idx = 1; h.render({ currentSlideIndex: 1 }); await settle(40)
    await h.clock.advance(2000)
    assert.equal(h.textareaByLabel('Speaker notes').props.value, 'Note B')
    assert.equal(h.gets().length, 2, 'no extra GET after first read already succeeded')
    h.unmount()
  }

  // 2. Persistent 500 on first read -> exponential backoff up to 30 s, stays "Loading notes…" + Retry (NO "Not saved"),
  //    and stops immediately on unmount (leave) AND on switching away to another deck!
  {
    const getTimes = []
    let h = null
    h = createMountedNotesV2Harness({
      slides: threeSimpleSlides(),
      customFetch(c) {
        if (c.method === 'GET') {
          getTimes.push(h.clock.now())
          return jsonResponse(500, { detail: 'Still down' })
        }
      },
    })
    h.render(); await settle(50)
    for (let i = 0; i < 18; i += 1) await h.clock.advance(10_000) // 3 fake minutes
    assert.ok(h.statusText().includes('Loading notes…'), 'still shows Loading notes… during outage')
    assert.ok(h.syncRetryButton(), 'still offers Retry during outage')
    assert.ok(!h.statusText().includes('Not saved'), 'still NEVER shows Not saved when nobody typed')
    const lastGap = getTimes[getTimes.length - 1] - getTimes[getTimes.length - 2]
    assert.equal(lastGap, 30_000, `first-read backoff reaches 30 s ceiling (got ${lastGap})`)

    // Leaving stops first-read retries completely!
    const getsAtLeave = h.gets().length
    h.unmount()
    await h.clock.advance(120_000)
    assert.equal(h.gets().length, getsAtLeave, 'leaving stops first-read auto-retry completely')
    assert.equal(h.clock.count(), 0, 'zero timers left after leaving')
  }

  // 3. Switching away from a failing first-read deck stops its retries!
  {
    const h = createMountedNotesV2Harness({
      slides: threeSimpleSlides(),
      extraDecks: {
        'deck-other': {
          id: 'deck-other',
          updated_at: '2027-01-01T12:00:00.000Z',
          slides: [{ slide_id: 'slide_z', script: '', speaker_notes: 'Other note', references: [] }],
        },
      },
      customFetch(c) {
        if (c.method === 'GET' && c.url.includes('deck-055')) return jsonResponse(500, { detail: 'Deck 1 down' })
      },
    })
    h.render(); await settle(50)
    const deck1GetsBeforeSwitch = h.gets().filter((g) => g.url.includes('deck-055')).length
    assert.equal(deck1GetsBeforeSwitch, 1)
    h.frame.ids = ['slide_z']; h.frame.idx = 0
    h.render({ presentationId: 'deck-other', approvedIframeNavigationUrl: 'https://layout.example/p/deck-other' })
    await settle(50)
    await h.clock.advance(60_000)
    const deck1GetsAfterSwitch = h.gets().filter((g) => g.url.includes('deck-055')).length
    assert.equal(deck1GetsAfterSwitch, deck1GetsBeforeSwitch, 'switching decks stops deck-055 first-read retries')
    assert.equal(T(h), 'Other note', 'deck-other loaded cleanly')
    h.unmount()
  }
})

await check('CHIEF CA2-2542 §A (showReloadAction & 3-conflict scroll): ordinary type->save->answer NEVER shows Reload deck; conflict, failed save, and >10s (11s) waiting DO show Reload deck with confirmation; continuous across same-deck slide switch & mid-save typing; clears on settle/deck-switch/unmount; conflict view scrolls and keeps >=2-line textarea', async () => {
  // 1. Ordinary type -> debounce -> saving -> 200 answer -> Saved -> idle: Reload deck NEVER appears (0 times)!
  {
    let release = null
    const h = createMountedNotesV2Harness({
      slides: threeSimpleSlides(),
      customFetch: (c, { stored, nextVersion }) => {
        if (c.method === 'PATCH') {
          return new Promise((res) => {
            release = () => {
              slideById(stored, 'slide_a').speaker_notes = c.body.speaker_notes
              const after = nextVersion()
              stored.updated_at = after
              res(jsonResponse(200, { ok: true, slide_id: 'slide_a', updated_at: after }))
            }
          })
        }
      },
    })
    h.render(); await settle()
    assert.equal(h.reloadTriggerButton(), null, 'idle: Reload deck hidden')
    assert.ok(!h.statusText().includes('Reload deck'))

    // Typing & debouncing
    assert.equal(h.typeIn('Speaker notes', 'Normal edit'), true)
    assert.equal(h.reloadTriggerButton(), null, 'immediately after typing: Reload deck hidden')
    assert.ok(!h.statusText().includes('Reload deck'))
    await h.clock.advance(400)
    assert.equal(h.reloadTriggerButton(), null, 'mid-debounce: Reload deck hidden')

    // PATCH starts -> ordinary saving ("Saving…" ONLY, NO "Reload deck")
    await h.clock.advance(400)
    assert.ok(release, 'PATCH in flight')
    assert.equal(h.snapshot.saveState, 'saving')
    assert.ok(h.statusText().includes('Saving…'), 'shows Saving… while saving')
    assert.equal(h.reloadTriggerButton(), null, 'during ordinary saving: Reload deck MUST NOT appear')
    assert.ok(!h.statusText().includes('Reload deck'), 'status bar shows only Saving…, never Reload deck')

    // Still ordinary after 2s -> answer arrives -> Saved -> idle
    await h.clock.advance(2000)
    assert.equal(h.reloadTriggerButton(), null, 'at 2s saving: Reload deck still hidden')
    release(); await settle()
    assert.equal(h.snapshot.saveState, 'saved')
    assert.ok(h.statusText().includes('Saved'))
    assert.equal(h.reloadTriggerButton(), null, 'after save answer: Reload deck hidden')
    assert.ok(!h.statusText().includes('Reload deck'))

    await h.clock.advance(2500)
    assert.equal(h.reloadTriggerButton(), null, 'after Saved clears to idle: Reload deck hidden')
    assert.equal(h.clock.count(), 0, 'zero timers left after normal fast save settles')
    h.unmount()
  }

  // 2. Conflict: Reload deck appears immediately with confirmation question, AND conflict panel scrolls & keeps >=2-line textarea (CA2-2542 §A.3)!
  {
    const h = createMountedNotesV2Harness({ slides: threeSimpleSlides() })
    h.render(); await settle()
    h.stored.slides[0].speaker_notes = 'Other tab note'
    h.stored.updated_at = '2027-01-01T12:30:00.000Z'
    h.typeIn('Speaker notes', 'My conflicting note')
    await h.clock.advance(800)
    assert.ok(h.fieldConflictNode('notes'), 'conflict card rendered')
    const trigger = h.reloadTriggerButton()
    assert.ok(trigger, 'conflict: Reload deck appears')
    trigger.props.onClick(); h.root.flush()
    assert.ok(h.reloadConfirmButton(), 'confirmation question shown on click')
    assert.ok(h.reloadCancelButton(), 'cancel button shown on click')
    h.reloadCancelButton().props.onClick(); h.root.flush()
    assert.ok(h.reloadTriggerButton(), 'Cancel returns to Reload deck trigger while conflict persists')

    // CA2-2542 §A.3: scrollable body + non-shrinking TabsContent + >=2-line textarea min-height!
    const body = h.notesBodyNode()
    assert.ok(body, 'scrollable notes body wrapper present')
    assert.ok(String(body.props.className || '').includes('overflow-y-auto'), `notes body scrolls vertically (got "${body.props.className}")`)
    for (const [tab, label] of [['script', 'Slide script'], ['notes', 'Speaker notes'], ['references', 'Slide references']]) {
      const tc = h.tabContentNode(tab)
      assert.ok(tc, `${tab} tab content present`)
      assert.ok(String(tc.props.className || '').includes('shrink-0'), `${tab} tab content does not squash below content height`)
      const ta = h.textareaByLabel(label)
      const taClass = String(ta.props.className || '')
      assert.ok(!/\bmin-h-0\b/.test(taClass), `${label} textarea must NOT pass min-h-0 (clips below 2 lines)`)
      assert.ok(taClass.includes('min-h-[80px]'), `${label} textarea keeps min-h-[80px] (>=2 visible lines, got "${taClass}")`)
    }
    h.unmount()
  }

  // 3. Failed save (error / Not saved): Reload deck appears, confirmation stays, and hides again once recovered!
  {
    let fail = true
    const h = createMountedNotesV2Harness({
      slides: threeSimpleSlides(),
      customFetch: (c) => (c.method === 'PATCH' && fail ? jsonResponse(422, { detail: 'Refused save' }) : undefined),
    })
    h.render(); await settle()
    h.typeIn('Speaker notes', 'Failed save draft')
    await h.clock.advance(800)
    assert.equal(h.snapshot.saveState, 'error')
    assert.ok(h.statusText().includes('Not saved'))
    assert.ok(h.reloadTriggerButton(), 'failed save: Reload deck appears')
    h.reloadTriggerButton().props.onClick(); h.root.flush()
    assert.ok(h.reloadConfirmButton(), 'failed save: clicking Reload deck shows confirmation question')
    h.reloadCancelButton().props.onClick(); h.root.flush()

    // Retry succeeds -> Reload deck hides cleanly!
    fail = false
    h.syncRetryButton().props.onClick()
    await settle()
    assert.equal(h.snapshot.saveState, 'saved')
    assert.equal(h.reloadTriggerButton(), null, 'after recovery: Reload deck hides cleanly')
    h.unmount()
  }

  // 3b. Failed first read when nobody typed -> shows Loading notes… + Retry, NEVER Reload deck!
  {
    const h = createMountedNotesV2Harness({
      slides: threeSimpleSlides(),
      customFetch: (c) => (c.method === 'GET' ? jsonResponse(500, { detail: 'Read failed' }) : undefined),
    })
    h.render(); await settle()
    assert.equal(h.snapshot.saveState, 'error')
    assert.equal(h.snapshot.hasUnsavedOrInFlightCurrentDeck, false)
    assert.equal(h.reloadTriggerButton(), null, 'failed first read without user words: Reload deck stays hidden')
    h.unmount()
  }

  // 4. Saving waiting >10s (fake clock): hidden at 9.9s AND 10.0s, appears at 11s, hides again cleanly once save settles (and clears stale confirm)!
  {
    let release = null
    let patchNum = 0
    const h = createMountedNotesV2Harness({
      slides: threeSimpleSlides(),
      customFetch: (c, { stored, nextVersion }) => {
        if (c.method === 'PATCH') {
          patchNum += 1
          if (patchNum === 1) {
            return new Promise((res) => {
              release = () => {
                slideById(stored, 'slide_a').speaker_notes = c.body.speaker_notes
                const after = nextVersion()
                stored.updated_at = after
                res(jsonResponse(200, { ok: true, slide_id: 'slide_a', updated_at: after }))
              }
            })
          }
        }
      },
    })
    h.render(); await settle()
    h.typeIn('Speaker notes', 'Slow save draft')
    await h.clock.advance(800) // PATCH #1 starts at t=800ms
    assert.ok(release)
    assert.equal(h.snapshot.saveState, 'saving')
    assert.equal(h.reloadTriggerButton(), null, 'at 0.0s waiting: hidden')

    await h.clock.advance(9_900) // 9.9s waiting
    assert.equal(h.snapshot.saveState, 'saving')
    assert.equal(h.reloadTriggerButton(), null, 'at 9.9s waiting: STILL hidden')

    await h.clock.advance(100) // exactly 10.0s (10,000ms) waiting — NOT yet > 10s!
    assert.equal(h.snapshot.saveState, 'saving')
    assert.equal(h.reloadTriggerButton(), null, 'at 10.0s (10000ms) waiting: STILL hidden')

    await h.clock.advance(1_000) // 11.0s waiting (>10s, <15s request timeout)
    assert.equal(h.snapshot.saveState, 'saving')
    assert.ok(h.statusText().includes('Saving…'), 'still Saving… at 11s')
    assert.ok(h.reloadTriggerButton(), 'at 11.0s waiting: Reload deck appears!')

    // Open confirmation, then let the slow save succeed -> confirmation AND trigger hide cleanly!
    h.reloadTriggerButton().props.onClick(); h.root.flush()
    assert.ok(h.reloadConfirmButton(), 'confirmation opens at 11s')
    release(); await settle()
    assert.equal(h.snapshot.saveState, 'saved')
    assert.equal(h.reloadTriggerButton(), null, 'after slow save settles: Reload deck hides cleanly')
    assert.equal(h.reloadConfirmButton(), null, 'after slow save settles: open confirmation closes cleanly')

    // Subsequent ordinary fast save must NOT remember old slowSaveWaiting state!
    h.typeIn('Speaker notes', 'Fast follow-up edit')
    assert.equal(h.reloadTriggerButton(), null, 'fast follow-up typing: hidden')
    await h.clock.advance(800)
    assert.equal(h.reloadTriggerButton(), null, 'fast follow-up settled: hidden')
    assert.equal(slideById(h.stored, 'slide_a').speaker_notes, 'Fast follow-up edit')
    h.unmount()
  }

  // 5. Continuous slow-save timer across same-deck slide switch & mid-save typing (REPAIR-GEMINI-C.md L32 / Defect D1);
  //    resets & clears cleanly ONLY on settlement, deck change, or unmount (zero extra/leaked timers)!
  {
    let release = null
    const h = createMountedNotesV2Harness({
      slides: threeSimpleSlides(),
      customFetch: (c, { stored, nextVersion }) => {
        if (c.method === 'PATCH') {
          return new Promise((res) => {
            release = () => {
              slideById(stored, 'slide_a').speaker_notes = c.body.speaker_notes
              const after = nextVersion()
              stored.updated_at = after
              res(jsonResponse(200, { ok: true, slide_id: 'slide_a', updated_at: after }))
            }
          })
        }
      },
    })
    h.render(); await settle()
    h.typeIn('Speaker notes', 'Switch-slide slow save')
    await h.clock.advance(800) // PATCH starts; 2 timers: 15s PATCH timeout + 10_001ms slow-save timer
    assert.equal(h.clock.count(), 2, '15s PATCH timeout + 10_001ms slow-save timer')
    await h.clock.advance(6_000) // 6s waiting on Slide 1
    assert.equal(h.reloadTriggerButton(), null, 'still hidden at 6s on Slide 1')

    // Switch to Slide 2 on the SAME deck while continuously saving -> MUST NOT reset timer or add extra timers!
    h.frame.idx = 1; h.render({ currentSlideIndex: 1 }); await settle()
    assert.equal(h.clock.count(), 2, 'same-deck slide switch adds zero extra timers')
    await h.clock.advance(4_000) // 10,000ms total continuous saving -> still hidden at exact 10.0s
    assert.equal(h.reloadTriggerButton(), null, 'still hidden at exact 10,000ms total across slide switch')
    await h.clock.advance(1) // 10,001ms total continuous saving -> Reload deck appears!
    assert.ok(h.reloadTriggerButton(), 'at 10,001ms total across same-deck slide switch: Reload deck appears')
    assert.equal(h.clock.count(), 1, 'slow-save timer fired, leaving only 15s PATCH timeout')

    // At 10.5s with Reload deck visible & confirmation open, switching to Slide 3 on SAME deck keeps Reload deck & confirmation!
    await h.clock.advance(499) // 10,500ms total
    h.reloadTriggerButton().props.onClick(); h.root.flush()
    assert.ok(h.reloadConfirmButton(), 'confirmation opened at 10.5s')
    h.frame.idx = 2; h.render({ currentSlideIndex: 2 }); await settle()
    assert.ok(h.reloadConfirmButton(), 'same-deck slide switch at 10.5s preserves open Reload confirmation')
    h.reloadCancelButton().props.onClick(); h.root.flush()
    assert.ok(h.reloadTriggerButton(), 'Reload deck remains visible after Cancel on Slide 3 until save settles')

    // Settlement hides Reload deck cleanly
    release(); await settle()
    assert.equal(h.reloadTriggerButton(), null, 'settlement hides Reload deck cleanly')
    h.unmount()
  }

  // 5b. Mid-save typing on same deck MUST NOT reset the 10_001ms slow-save timer!
  {
    let release = null
    const h = createMountedNotesV2Harness({
      slides: threeSimpleSlides(),
      customFetch: (c) => {
        if (c.method === 'PATCH') return new Promise((res) => { release = res })
      },
    })
    h.render(); await settle()
    h.typeIn('Speaker notes', 'First draft')
    await h.clock.advance(800) // PATCH #1 starts
    await h.clock.advance(4_000) // 4s waiting
    assert.equal(h.reloadTriggerButton(), null)
    // User types more text mid-save -> debounce timer runs, slow-save timer MUST NOT reset!
    h.typeIn('Speaker notes', 'First draft plus more')
    await h.clock.advance(6_001) // 10,001ms total continuous saving
    assert.ok(h.reloadTriggerButton(), 'mid-save typing does NOT reset 10,001ms slow-save timer')
    h.unmount()
    release(jsonResponse(200, { ok: true, slide_id: 'slide_a', updated_at: h.nextVersion() }))
    await settle()
    await h.clock.advance(15_000)
    assert.equal(h.clock.count(), 0)
  }

  // 5c. Deck switch & unmount immediately clear slow-save timer and Reload confirmation (zero leaked timers)!
  {
    let release = null
    const h = createMountedNotesV2Harness({
      slides: threeSimpleSlides(),
      extraDecks: {
        'deck-other': {
          id: 'deck-other',
          updated_at: '2027-01-01T12:00:00.000Z',
          slides: [{ slide_id: 'slide_z', script: '', speaker_notes: 'Other note', references: [] }],
        },
      },
      customFetch: (c) => {
        if (c.method === 'PATCH') return new Promise((res) => { release = res })
      },
    })
    h.render(); await settle()
    h.typeIn('Speaker notes', 'Deck-switch slow save')
    await h.clock.advance(800)
    await h.clock.advance(11_000)
    assert.ok(h.reloadTriggerButton(), 'Reload deck visible at 11s on deck-055')
    h.reloadTriggerButton().props.onClick(); h.root.flush()
    assert.ok(h.reloadConfirmButton(), 'confirmation open on deck-055')

    // Switch to another deck -> clears Reload deck & confirmation cleanly!
    h.frame.ids = ['slide_z']; h.frame.idx = 0
    h.render({ presentationId: 'deck-other', approvedIframeNavigationUrl: 'https://layout.example/p/deck-other' })
    await settle()
    assert.equal(h.reloadTriggerButton(), null, 'deck switch clears Reload deck')
    assert.equal(h.reloadConfirmButton(), null, 'deck switch clears open confirmation')
    h.unmount()
    release(jsonResponse(200, { ok: true, slide_id: 'slide_a', updated_at: h.nextVersion() }))
    await settle()
    await h.clock.advance(15_000)
    assert.equal(h.clock.count(), 0, 'zero timers after deck switch, unmount & settle')
  }
  {
    let release = null
    const h = createMountedNotesV2Harness({
      slides: threeSimpleSlides(),
      customFetch: (c) => {
        if (c.method === 'PATCH') return new Promise((res) => { release = res })
      },
    })
    h.render(); await settle()
    h.typeIn('Speaker notes', 'Unmount slow save')
    await h.clock.advance(800)
    const timersBeforeUnmount = h.clock.count()
    assert.equal(timersBeforeUnmount, 2, 'in-flight PATCH timeout + panel slow-save timer active before unmount')
    h.unmount()
    assert.equal(h.clock.count(), 1, 'unmount immediately clears panel slow-save timer cleanly')
    release(jsonResponse(200, { ok: true, slide_id: 'slide_a', updated_at: h.nextVersion() }))
    await settle()
    await h.clock.advance(15_000)
    assert.equal(h.clock.count(), 0, 'zero timers after unmount & settle')
  }
})

// ============================================================================
// 8d. CA2-2646 §C: Layout paints the slides first and gives them their ids later
// ============================================================================
console.log('8d. CA2-2646 §C (a picture without slide ids yet is asked again, everything else stays an error at once)')

const withoutIds = (ids, idx = 0) => makeComposeReceipt(ids.map(() => null), idx)
const nothingPainted = () => makeComposeReceipt([], 0)
const ASK_AGAIN_WAITS = [300, 600, 1200, 2400, 4800, 5000, 5000, 5000, 5000]
const box = (h, label = 'Speaker notes') => h.textareaByLabel(label).props
const locked = (h) => Boolean(box(h).disabled || box(h).readOnly)
/** The picture answers `answers[n]` to question n; after the list it answers normally. */
const pictureAnswers = (answers) => {
  let asked = 0
  return {
    asked: () => asked,
    onSendCommand: (action, _params, { frame }) => {
      if (action !== 'composeGetState') return undefined
      const answer = answers === 'never' ? withoutIds : answers[asked]
      asked += 1
      return typeof answer === 'function' ? answer(frame.ids, frame.idx) : answer
    },
  }
}

await check('CA2-2646 §C.1 + §C.2 + §C.4 + §C.6: no ids in the first two answers -> field locked with the calm line, asked again after 0.3 s and 0.6 s, then open; the deck is read once', async () => {
  for (const first of [withoutIds, nothingPainted]) {
    const picture = pictureAnswers([first, withoutIds])
    const h = createMountedNotesV2Harness({ slides: threeSimpleSlides(), onSendCommand: picture.onSendCommand })
    h.render()
    await settle()
    assert.equal(h.snapshot.selectionStatus, 'confirming')
    assert.equal(locked(h), true)
    assert.equal(h.orderRetryButton(), null, 'no Retry and no error while it is still painting')
    assert.equal(h.typeIn('Speaker notes', 'too early'), false)
    const help = JSON.stringify(h.tabContentNode('notes').children ?? h.tabContentNode('notes').props.children ?? '')
    assert.ok(!/Could not confirm/.test(help))
    assert.equal(picture.asked(), 1)
    await h.clock.advance(299)
    assert.equal(picture.asked(), 1)
    await h.clock.advance(1)
    assert.equal(picture.asked(), 2)
    await h.clock.advance(599)
    assert.equal(picture.asked(), 2)
    await h.clock.advance(1)
    assert.equal(picture.asked(), 3)
    assert.equal(h.snapshot.selectionStatus, 'confirmed')
    assert.equal(h.snapshot.activeSlideId, 'slide_a')
    assert.equal(locked(h), false)
    assert.equal(T(h), 'Note A')
    assert.equal(h.gets().length, 1, 'the deck is read from Layout once, not with every question')
    assert.equal(h.clock.count(), 0, 'no timer is left behind')
    await sec(h, 60)
    assert.equal(picture.asked(), 3, 'nothing is asked after the answer')
    h.typeIn('Speaker notes', 'After the ids came')
    await h.clock.advance(800)
    assert.equal(slideById(h.stored, 'slide_a').speaker_notes, 'After the ids came')
    h.unmount()
  }
})

await check('CA2-2646 §C.2: a picture that never gives ids -> exact waits, 30 s in all, then the same error with Retry; Retry starts afresh', async () => {
  let never = true
  let asked = 0
  const h = createMountedNotesV2Harness({
    slides: threeSimpleSlides(),
    onSendCommand: (action, _params, { frame }) => {
      if (action !== 'composeGetState') return undefined
      asked += 1
      return never ? withoutIds(frame.ids, frame.idx) : undefined
    },
  })
  h.render()
  await settle()
  let at = 0
  for (const [n, wait] of ASK_AGAIN_WAITS.entries()) {
    await h.clock.advance(wait - 1)
    assert.equal(asked, n + 1, `question ${n + 2} is not early`)
    await h.clock.advance(1)
    assert.equal(asked, n + 2, `question ${n + 2} after ${wait} ms`)
    at += wait
    assert.equal(h.snapshot.selectionStatus, 'confirming')
  }
  assert.equal(at, 29_300)
  await h.clock.advance(699)
  assert.equal(h.snapshot.selectionStatus, 'confirming')
  await h.clock.advance(1)
  assert.equal(h.snapshot.selectionStatus, 'error')
  assert.equal(h.snapshot.selectionError, 'Could not confirm which slide is on screen. Retry to continue editing.')
  assert.ok(h.orderRetryButton())
  assert.equal(h.gets().length, 1)
  assert.equal(h.clock.count(), 0)
  await sec(h, 60)
  assert.equal(asked, 10, 'after giving up nothing is asked')
  never = false
  h.orderRetryButton().props.onClick()
  await settle()
  assert.equal(h.snapshot.selectionStatus, 'confirmed')
  assert.equal(locked(h), false)
  h.unmount()
})

await check('CA2-2646 §C.2: 30 s count even when an answer is still on its way; the late answer no longer counts', async () => {
  let asked = 0
  let late = null
  const h = createMountedNotesV2Harness({
    slides: threeSimpleSlides(),
    onSendCommand: (action, _params, { frame }) => {
      if (action !== 'composeGetState') return undefined
      asked += 1
      if (asked === 1) return withoutIds(frame.ids, frame.idx)
      return new Promise((resolve) => { late = () => resolve(makeComposeReceipt(frame.ids, frame.idx)) })
    },
  })
  h.render()
  await settle()
  await h.clock.advance(30_000)
  assert.equal(asked, 2)
  assert.equal(h.snapshot.selectionStatus, 'error')
  late()
  await settle()
  assert.equal(h.snapshot.selectionStatus, 'error')
  h.unmount()
})

await check('CA2-2646 §C.1: every other answer that is wrong stays an error at once and is never asked again', async () => {
  const change = (fn) => (ids, idx) => { const r = withoutIds(ids, idx); return fn(r) ?? r }
  const wrong = {
    'not successful': change((r) => { r.success = false }),
    'another action': change((r) => { r.action = 'getState' }),
    'no slides list': change((r) => { delete r.slides }),
    'count does not fit': change((r) => { r.real_slide_count = 2 }),
    'sections do not fit': change((r) => { r.total_visual_sections = 9 }),
    'position outside': change((r) => { r.current_visual_index = 3 }),
    'wrong layout place': change((r) => { r.slides[1].layout_index = 2 }),
    'two slides in one place': change((r) => { r.slides[1].visual_index = 0 }),
    'an id that is a number': change((r) => { r.slides[1].slide_id = 7 }),
    'an id with a space': change((r) => { r.slides[1].slide_id = ' x' }),
    'the same id twice': change((r) => { r.slides[1].slide_id = 'x'; r.slides[2].slide_id = 'x' }),
    'a building job where a slide stands': change((r) => { r.current_placeholder_job_id = 'job-1' }),
    'nothing painted, but a position': () => makeComposeReceipt([], 2),
    'nothing painted, but not successful': () => ({ ...makeComposeReceipt([], 0), success: false }),
    'no answer': () => null,
    'the command fails': () => { throw new Error('composeGetState timeout') },
  }
  for (const [name, answer] of Object.entries(wrong)) {
    let asked = 0
    const h = createMountedNotesV2Harness({
      slides: threeSimpleSlides(),
      onSendCommand: (action, _params, { frame }) => {
        if (action !== 'composeGetState') return undefined
        asked += 1
        return answer(frame.ids, frame.idx)
      },
    })
    h.render()
    await settle()
    assert.equal(h.snapshot.selectionStatus, 'error', name)
    assert.ok(h.orderRetryButton(), name)
    await sec(h, 35)
    assert.equal(asked, 1, `${name}: asked once`)
    h.unmount()
  }
})

await check('CA2-2646 §C.3: a deck change, a new frame, a slide change, closing the panel and leaving each stop the old question', async () => {
  // Deck change while waiting: only the new deck's question goes on, and nothing of the old one arrives.
  {
    const asked = []
    const other = { id: 'deck-two', updated_at: '2027-01-01T12:00:00.000Z', slides: [{ slide_id: 'two_a', script: '', speaker_notes: 'Two A', references: [] }] }
    let currentDeck = 'deck-055'
    const h = createMountedNotesV2Harness({
      slides: threeSimpleSlides(),
      extraDecks: { 'deck-two': other },
      onSendCommand: (action, _params, { frame }) => {
        if (action !== 'composeGetState') return undefined
        asked.push(currentDeck)
        return currentDeck === 'deck-055' ? withoutIds(frame.ids, frame.idx) : makeComposeReceipt(['two_a'], 0)
      },
    })
    h.render()
    await settle()
    await h.clock.advance(300)
    assert.deepEqual(asked, ['deck-055', 'deck-055'])
    currentDeck = 'deck-two'
    h.render({ presentationId: 'deck-two', approvedIframeNavigationUrl: 'https://layout.example/p/deck-two', slideStructure: null })
    await settle()
    assert.equal(h.snapshot.activeSlideId, 'two_a')
    assert.equal(T(h), 'Two A')
    const before = asked.length
    await sec(h, 40)
    assert.equal(asked.length, before, 'the old deck is not asked again')
    assert.equal(h.snapshot.selectionStatus, 'confirmed')
    assert.equal(h.clock.count(), 0)
    h.unmount()
  }
  // New frame on the same deck: one chain of questions, not two.
  {
    const picture = pictureAnswers('never')
    const h = createMountedNotesV2Harness({ slides: threeSimpleSlides(), onSendCommand: picture.onSendCommand })
    h.render()
    await settle()
    await h.clock.advance(200)
    h.v2.bridge.onFrameLoaded()
    await settle()
    const asked = picture.asked()
    await h.clock.advance(299)
    assert.equal(picture.asked(), asked, 'the old frame timer is gone')
    await h.clock.advance(1)
    assert.equal(picture.asked(), asked + 1)
    assert.equal(h.clock.count(), 2, 'one wait and one limit')
    h.unmount()
    assert.equal(h.clock.count(), 0, 'leaving stops both timers')
  }
  // Slide change while waiting: the newest question counts and ends on the new slide.
  {
    const picture = pictureAnswers([withoutIds])
    const h = createMountedNotesV2Harness({ slides: threeSimpleSlides(), onSendCommand: picture.onSendCommand })
    h.render()
    await settle()
    h.frame.idx = 2
    h.render({ currentSlideIndex: 2 })
    await settle()
    assert.equal(h.snapshot.activeSlideId, 'slide_c')
    const asked = picture.asked()
    await sec(h, 40)
    assert.equal(picture.asked(), asked)
    assert.equal(h.clock.count(), 0)
    h.unmount()
  }
  // Closing the panel stops the questions; opening it asks once more.
  {
    const picture = pictureAnswers([withoutIds, withoutIds])
    const h = createMountedNotesV2Harness({ slides: threeSimpleSlides(), onSendCommand: picture.onSendCommand })
    h.render()
    await settle()
    h.handleButton().props.onClick()
    h.render()
    await settle()
    assert.equal(h.clock.count(), 0)
    await sec(h, 60)
    assert.equal(picture.asked(), 1)
    assert.notEqual(h.snapshot.selectionStatus, 'error')
    h.handleButton().props.onClick()
    h.render()
    await settle()
    assert.equal(picture.asked(), 2)
    await h.clock.advance(300)
    assert.equal(h.snapshot.selectionStatus, 'confirmed')
    assert.equal(h.snapshot.activeSlideId, 'slide_a')
    h.unmount()
  }
  // A panel that is closed from the start asks once; opening it takes the question up.
  {
    const picture = pictureAnswers([withoutIds])
    const h = createMountedNotesV2Harness({ slides: threeSimpleSlides(), initialExpanded: false, onSendCommand: picture.onSendCommand })
    h.render()
    await settle()
    await sec(h, 60)
    assert.equal(picture.asked(), 1)
    assert.equal(h.clock.count(), 0)
    h.handleButton().props.onClick()
    h.render()
    await settle()
    assert.equal(picture.asked(), 2)
    assert.equal(h.snapshot.selectionStatus, 'confirmed')
    assert.equal(T(h), 'Note A')
    h.unmount()
  }
})

await check('CA2-2646 §C.5: text typed before the picture is painted anew stays, is locked while waiting and is saved on its own slide', async () => {
  let painting = false
  const h = createMountedNotesV2Harness({
    slides: threeSimpleSlides(),
    onSendCommand: (action, _params, { frame }) =>
      action === 'composeGetState' && painting ? withoutIds(frame.ids, frame.idx) : undefined,
  })
  h.render()
  await settle()
  h.typeIn('Speaker notes', 'Typed just before')
  painting = true
  h.v2.bridge.onFrameLoaded()
  await settle()
  h.render()
  assert.equal(h.snapshot.selectionStatus, 'confirming')
  assert.equal(locked(h), true)
  await h.clock.advance(300)
  assert.equal(h.snapshot.selectionStatus, 'confirming')
  painting = false
  await h.clock.advance(600)
  assert.equal(h.snapshot.selectionStatus, 'confirmed')
  assert.equal(T(h), 'Typed just before')
  await h.clock.advance(2_000)
  assert.equal(slideById(h.stored, 'slide_a').speaker_notes, 'Typed just before')
  assert.ok(patchIds(h).every((id) => id === 'slide_a'))
  h.unmount()
})

await check('CA2-2646 §C: a refused move while the picture still has no ids goes on asking instead of ending in an error', async () => {
  const picture = pictureAnswers([withoutIds, withoutIds])
  const h = createMountedNotesV2Harness({ slides: threeSimpleSlides(), onSendCommand: picture.onSendCommand })
  h.render()
  await settle()
  const move = h.controller.beginStructuralChange('move')
  assert.equal(h.clock.count(), 0, 'nothing is asked during the move')
  move.failed({ refused: true, ambiguous: false })
  await settle()
  assert.equal(h.snapshot.selectionStatus, 'confirming')
  await h.clock.advance(300)
  assert.equal(h.snapshot.selectionStatus, 'confirmed')
  assert.equal(h.snapshot.activeSlideId, 'slide_a')
  h.unmount()
})

await check('CA2-2646 §C negative controls: without asking again the field stays shut; without the limit it never ends; asking on every wrong answer is caught', async () => {
  const src = readRepoFile('lib/studio-notes-save-v2.ts')
  const mutate = (from, to) => {
    assert.equal(src.split(from).length, 2, from)
    return { 'lib/studio-notes-save-v2.ts': src.replace(from, to) }
  }
  const run = async (sourceOverrides, answer, ms) => {
    let asked = 0
    const h = createMountedNotesV2Harness({
      slides: threeSimpleSlides(),
      sourceOverrides,
      onSendCommand: (action, _params, { frame }) => {
        if (action !== 'composeGetState') return undefined
        asked += 1
        return answer(asked, frame)
      },
    })
    h.render()
    await settle()
    for (let t = 0; t < ms; t += 1000) await h.clock.advance(1000)
    const result = { status: h.snapshot.selectionStatus, asked }
    h.unmount()
    return result
  }
  const twoWithout = (n, frame) => (n <= 2 ? withoutIds(frame.ids, frame.idx) : undefined)
  const neverIds = (_n, frame) => withoutIds(frame.ids, frame.idx)
  const wrongCount = (_n, frame) => ({ ...withoutIds(frame.ids, frame.idx), real_slide_count: 2 })
  const askAgain = 'if (failedMessage === null && isNotesV2FrameStillPainting(receipt)) {'
  assert.equal((await run(null, twoWithout, 2_000)).status, 'confirmed')
  assert.equal((await run(mutate(askAgain, 'if (false) {'), twoWithout, 2_000)).status, 'error')
  assert.equal((await run(null, neverIds, 31_000)).status, 'error')
  assert.equal((await run(mutate('}, NOTES_V2_ASK_AGAIN_LIMIT_MS)', '}, 9e9)'), neverIds, 31_000)).status, 'confirming')
  assert.equal((await run(null, wrongCount, 3_000)).asked, 1)
  assert.ok((await run(mutate(askAgain, 'if (failedMessage === null) {'), wrongCount, 3_000)).asked > 1)
})

// ============================================================================
// 9. CA2-2427 OFF Parity vs e3b918cf, Byte-Identical Panel, Strip & Mutants
// ============================================================================
console.log('9. CA2-2427 OFF parity (unset / false / 1), byte-identical panel & native-slide-order, strip & mutants')

await check('components/slide-notes-panel.tsx (e18ce2b9) AND lib/studio-native-slide-order.ts are 100% byte-identical to e3b918cf', () => {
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
  const baseNativeOrder = execFileSync('git', ['show', `${NOTES_SAVE_V2_055_BASE_COMMIT}:lib/studio-native-slide-order.ts`], {
    cwd: REPO_ROOT,
    env: cleanGitEnv(),
    encoding: 'utf8',
  })
  assert.equal(readRepoFile('lib/studio-native-slide-order.ts'), baseNativeOrder)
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
    const peeled = stripNotesSaveV2055(rel, stripVersionCheck060R2Notice(rel, stripSafeRefine062Later(rel, stripSafeSlideMenu063Later(rel, stripTemplateGuard090Later(rel, cur)))))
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

await check('12 load-bearing behavioral negative-control mutants caught RED (legacy empty note, stale GET saveSeq, Row 2 unanswered, refused-stamp 409, 60 KB keepalive, strict PATCH ack, incomplete-read missing slide_id, StrictMode remembered deck, late-422 snapshot check, 404 still-there backoff, first-read 500 auto-retry, CA2-2542 showReloadAction)', async () => {
  const coreSrc = readRepoFile('lib/studio-notes-save-v2.ts')
  const clientSrc = readRepoFile('lib/layout-service-client.ts')
  const hookSrc = readRepoFile('hooks/use-slide-notes-v2.ts')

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

  // Mutant 4: disable refusedStamp check in fetchDeck -> stale GET returning refused stamp replays PATCH immediately
  const m4 = coreSrc.replace('if (deck.refusedStamp !== null && serverStamp === deck.refusedStamp)', 'if (false)')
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

  // Mutant 7: bypass missing slide_id check in validatePresentationPayloadForNotesV2 + fetchDeck -> falsely declares deletion!
  const m7Client = clientSrc.replace(
    "if (typeof slideId !== 'string' || slideId.trim().length === 0) return null",
    "if (typeof slideId !== 'string' || slideId.trim().length === 0) continue",
  )
  const m7Core = coreSrc.replace(
    "if (!extracted || serverSlidesById.has(extracted.slideId)) {",
    "if (!extracted) continue; if (serverSlidesById.has(extracted.slideId)) {",
  )
  assert.notEqual(m7Client, clientSrc)
  assert.notEqual(m7Core, coreSrc)
  let r7 = true
  const h7 = createMountedNotesV2Harness({
    slides: threeSimpleSlides(),
    sourceOverrides: { 'lib/layout-service-client.ts': m7Client, 'lib/studio-notes-save-v2.ts': m7Core },
    customFetch: (c) => {
      if (c.method === 'PATCH' && r7) { r7 = false; return jsonResponse(404, { detail: 'missing' }) }
      if (c.method === 'GET' && h7.gets().length >= 2) {
        return jsonResponse(200, {
          id: 'deck-055',
          updated_at: '2027-01-01T12:43:00.000Z',
          slides: [
            { slide_id: 'slide_b', script: '', speaker_notes: 'Note B', references: [] },
            { script: '', speaker_notes: 'Row missing ID', references: [] },
          ],
        })
      }
    },
  })
  h7.render(); await settle()
  h7.typeIn('Speaker notes', 'Mutant 7 draft')
  await h7.clock.advance(800)
  assert.ok(h7.removedNoticeNode('slide_a') !== null, 'mutant 7 falsely triggers removal notice on missing slide_id and is caught')
  h7.unmount()

  // Mutant 8: omit prevDeckIdRef reset in useSlideNotesV2 unmount cleanup -> StrictMode 2nd mount stays dead!
  const m8Hook = hookSrc.replace('prevDeckIdRef.current = undefined', '/* mutant: forgot reset */')
  assert.notEqual(m8Hook, hookSrc)
  const h8 = createMountedNotesV2Harness({
    slides: threeSimpleSlides(),
    sourceOverrides: { 'hooks/use-slide-notes-v2.ts': m8Hook },
  })
  h8.render(); await settle()
  h8.simulateStrictModeDoubleMount()
  await settle(40)
  assert.equal(h8.snapshot.presentationId, null, 'mutant 8 leaves StrictMode 2nd mount dead and is caught')
  h8.unmount()

  // Mutant 9: always treat late 422 as unchanged -> newer edit during in-flight PATCH gets parked and dropped!
  const m9 = coreSrc.replace(
    'const revisionUnchanged = this.slideRevisionsMatch(deck, job.slideId, dispatchRevisions)',
    'const revisionUnchanged = true /* mutant: ignore newer revision */',
  )
  assert.notEqual(m9, coreSrc)
  let rel9 = null
  const p9 = new Promise((r) => { rel9 = r })
  let n9 = 0
  const h9 = createMountedNotesV2Harness({
    slides: threeSimpleSlides(),
    sourceOverrides: { 'lib/studio-notes-save-v2.ts': m9 },
    async customFetch(c) {
      if (c.method === 'PATCH' && ++n9 === 1) { await p9; return jsonResponse(422, { detail: 'refused' }) }
    },
  })
  h9.render(); await settle(40)
  h9.typeIn('Speaker notes', 'first'); await h9.clock.advance(800)
  h9.typeIn('Speaker notes', 'fixed'); await h9.clock.advance(100)
  rel9(); await settle(60); await h9.clock.advance(5000)
  assert.equal(n9, 1, 'mutant 9 strands newer edit after late 422 and is caught')
  assert.equal(slideById(h9.stored, 'slide_a').speaker_notes, 'Note A')
  h9.unmount()

  // Mutant 10: bypass CA2-2488 §B.1 404 still-there defer+backoff -> spins in a tight loop (>10 PATCHes in 1 s)!
  const m10 = coreSrc.replace(
    "if (readOutcome === 'ok' && deck.slides.has(job.slideId)) {",
    "if (false && readOutcome === 'ok' && deck.slides.has(job.slideId)) {",
  )
  assert.notEqual(m10, coreSrc)
  let n10 = 0
  const h10 = createMountedNotesV2Harness({
    slides: threeSimpleSlides(),
    sourceOverrides: { 'lib/studio-notes-save-v2.ts': m10 },
    customFetch(c) {
      if (c.method === 'PATCH' && c.url.includes('slide_a')) {
        if (++n10 <= 25) return jsonResponse(404, { detail: 'Slide not found' })
      }
    },
  })
  h10.render(); await settle(40)
  h10.typeIn('Speaker notes', 'A spin'); await h10.clock.advance(1000); await settle(80)
  assert.ok(n10 > 10, `mutant 10 spins in tight 404 loop (${n10} PATCHes in 1 s) and is caught`)
  h10.unmount()

  // Mutant 11: disable CA2-2488 §B.2 initial-read backoff retry -> first_read_500_once stays stuck after 60 s!
  const m11 = coreSrc.replace(
    "else if (!deck.hasCompletedRead && this.activeDeckId === deckId) {",
    "else if (false && !deck.hasCompletedRead && this.activeDeckId === deckId) {",
  )
  assert.notEqual(m11, coreSrc)
  let g11 = 0
  const h11 = createMountedNotesV2Harness({
    slides: threeSimpleSlides(),
    sourceOverrides: { 'lib/studio-notes-save-v2.ts': m11 },
    customFetch(c) {
      if (c.method === 'GET' && ++g11 === 1) return jsonResponse(500, { detail: 'once' })
    },
  })
  h11.render(); await settle(40)
  await h11.clock.advance(60_000)
  assert.equal(T(h11), 'Loading notes…', 'mutant 11 leaves panel stuck at Loading notes… after 60 s and is caught')
  h11.unmount()

  // Mutant 12: revert CA2-2542 §A showReloadAction to old (hasConflicts || hasUnsavedOrInFlightCurrentDeck) -> Reload deck wrongly flashes during ordinary saving!
  const panelSrc = readRepoFile('components/slide-notes-panel-v2.tsx')
  const m12 = panelSrc.replace(
    'Boolean(presentationId) && (hasConflicts || hasFailedSave || (isSavingWaiting && slowSaveWaiting))',
    'Boolean(presentationId) && (hasConflicts || snapshot.hasUnsavedOrInFlightCurrentDeck)',
  )
  assert.notEqual(m12, panelSrc)
  const h12 = createMountedNotesV2Harness({
    slides: threeSimpleSlides(),
    sourceOverrides: { 'components/slide-notes-panel-v2.tsx': m12 },
    customFetch: (c) => (c.method === 'PATCH' ? new Promise(() => {}) : undefined),
  })
  h12.render(); await settle()
  h12.typeIn('Speaker notes', 'Ordinary typing')
  await h12.clock.advance(800)
  assert.ok(h12.reloadTriggerButton() !== null, 'mutant 12 flashes Reload deck immediately during ordinary saving and is caught')
  h12.unmount()
})

releaseNetwork()
console.log(`\n${failed ? 'FAILED' : 'PASS'}: ${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
