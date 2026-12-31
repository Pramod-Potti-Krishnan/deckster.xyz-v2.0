/**
 * Building and tearing down a published deck's Q&A corpus.
 *
 * Two rules govern everything here.
 *
 * **It freezes the SNAPSHOT, never the source deck.** Viewers see the snapshot;
 * the owner keeps editing the source. Grounding answers in the source would let
 * the deck answer questions about slides the audience cannot see, and cite
 * slide numbers that no longer line up with what is on their screen.
 *
 * **It can fail without failing anything else.** Publishing is the user's
 * action; the corpus is a derived convenience. A freeze that throws must never
 * take a publish, a settings change or an unpublish down with it, so every
 * entry point here resolves rather than rejects.
 */

import { prisma } from '@/lib/prisma'
import { getPresentationJson } from '@/lib/publish/layout'
import { deleteQaCorpus, freezeQaCorpus, isQaBackendConfigured } from '@/lib/publish/qa'

/** 'none' | 'building' | 'slides_ready' | 'ready' | 'partial' | 'failed' */
export type CorpusStatus = 'none' | 'building' | 'slides_ready' | 'ready' | 'partial' | 'failed'

export function isCorpusUsable(status: string): boolean {
  return status === 'slides_ready'
}

const NUMBERED_CHUNK_SUFFIX = /#\d+$/

/** Strip a Researcher split-chunk suffix (`slide_2#1` -> `slide_2`). */
export function baseSlideSourceRef(sourceRef: string): string {
  return sourceRef.trim().replace(NUMBERED_CHUNK_SUFFIX, '')
}

/**
 * Expand denied refs so denying either a slide (`slide_2`) or any numbered chunk
 * (`slide_2#1`) denies the base slide and every numbered chunk of it.
 */
export function expandDeniedSlideRefs(refs: readonly string[]): string[] {
  const expanded = new Set<string>()
  for (const raw of refs) {
    const trimmed = raw.trim()
    if (!trimmed) continue
    expanded.add(trimmed)
    const base = baseSlideSourceRef(trimmed)
    if (base) expanded.add(base)
  }
  return [...expanded]
}

const PRIVATE_SLIDE_KEYS = [
  'speaker_notes',
  'speakerNotes',
  'notes',
  'script',
  'script_compressed',
  'narration_pacing_hints',
  'narration_duration_seconds',
  'narration_extra_facts',
] as const

const PRIVATE_CONTENT_KEYS = [
  'speaker_notes',
  'speakerNotes',
  'notes',
  'script',
  'script_compressed',
  'narration_pacing_hints',
  'narration_duration_seconds',
  'narration_extra_facts',
] as const

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function isHiddenMarker(value: unknown): boolean {
  return value === true || value === 'true' || value === 'True' || value === 1
}

/**
 * Confirm that a fetched Layout snapshot JSON is a publish snapshot stripped of
 * private speaker notes, narration script fields, and hidden slides.
 *
 * Fails closed: unreadable/null payloads, non-snapshot payloads, or any slide
 * carrying a private note/script key return false so callers defer rather than
 * index or answer from private authoring fields.
 */
export function isSnapshotStripped(presentation: unknown): boolean {
  if (!isPlainRecord(presentation)) return false
  const metadata = presentation.metadata
  if (!isPlainRecord(metadata) || metadata.source !== 'publish_snapshot') return false
  if (!Array.isArray(presentation.slides)) return false

  for (const slide of presentation.slides) {
    if (!isPlainRecord(slide)) return false
    if (isHiddenMarker(slide.hidden) || isHiddenMarker(slide.is_hidden)) return false
    for (const key of PRIVATE_SLIDE_KEYS) {
      if (Object.prototype.hasOwnProperty.call(slide, key) && slide[key] !== undefined) {
        return false
      }
    }
    if (isPlainRecord(slide.content)) {
      for (const key of PRIVATE_CONTENT_KEYS) {
        if (
          Object.prototype.hasOwnProperty.call(slide.content, key) &&
          slide.content[key] !== undefined
        ) {
          return false
        }
      }
    }
  }
  return true
}

/**
 * Rebuild the corpus for a published deck.
 *
 * Never throws and never returns a rejected promise — callers run it from
 * `after()`, where an unhandled rejection is an unhandled rejection in a
 * background task nobody is watching.
 */
export async function refreshQaCorpus(deckId: string): Promise<CorpusStatus> {
  let claimedVersion: number | null = null
  try {
    if (!isQaBackendConfigured()) return 'none'

    const deck = await prisma.publishedDeck.findUnique({
      where: { id: deckId },
      select: {
        id: true,
        snapshotPresentationId: true,
        version: true,
        revokedAt: true,
        qaEnabled: true,
      },
    })
    // A deck unpublished while the build was queued must not get a corpus: the
    // owner has revoked it, and building one now would resurrect answerable
    // content for a link they just switched off.
    if (!deck || deck.revokedAt || !deck.qaEnabled) return 'none'

    // Claim a strictly fresher version by conditional increment BEFORE freezing.
    // Researcher supersedes only rows with corpus_version < new_version, so a
    // fresh incremented version guarantees prior legacy or excluded chunks are
    // removed cleanly and concurrent refreshes cannot collide on one version.
    const nextVersion = deck.version + 1
    const started = await prisma.publishedDeck.updateMany({
      where: {
        id: deckId,
        version: deck.version,
        revokedAt: null,
        qaEnabled: true,
      },
      data: {
        version: { increment: 1 },
        qaCorpusStatus: 'building',
        qaCorpusVersion: null,
      },
    })
    if (started.count === 0) return 'none'
    claimedVersion = nextVersion

    const presentation = await getPresentationJson(deck.snapshotPresentationId)
    if (!presentation || !isSnapshotStripped(presentation)) {
      console.error(
        '[Publish QA] snapshot unavailable or not confirmed stripped of private notes/script:',
        deckId
      )
      await setStatusIfCurrent(deckId, claimedVersion, 'failed')
      return 'failed'
    }

    // The publisher's slide denials travel IN on the freeze. Researcher never
    // reads this table — enforcement is that the denied slide (and all of its
    // numbered chunks) is not copied, so its bytes are absent rather than
    // filtered at query time.
    const denied = await prisma.publishedDeckSource.findMany({
      where: { publishedDeckId: deckId, allowedForQa: false },
      select: { sourceRef: true },
    })

    // Answers use published slides only in this release: never pass a private
    // session ID to Researcher, so private uploads are never copied into the
    // public Q&A corpus.
    const result = await freezeQaCorpus({
      qaCorpusId: deck.id,
      corpusVersion: claimedVersion,
      presentation,
      sessionId: null,
      excludedSourceRefs: expandDeniedSlideRefs(denied.map((row) => row.sourceRef)),
    })

    const status: CorpusStatus =
      result?.status === 'ready'
        ? 'slides_ready'
        : result?.status === 'partial'
          ? 'partial'
          : 'failed'

    const committed = await prisma.publishedDeck.updateMany({
      where: {
        id: deckId,
        version: claimedVersion,
        revokedAt: null,
        ...(status === 'slides_ready' ? { qaEnabled: true } : {}),
      },
      data: {
        qaCorpusStatus: status,
        qaCorpusVersion: status === 'slides_ready' ? claimedVersion : null,
      },
    })
    if (committed.count === 0) return 'none'
    return status
  } catch (error) {
    console.error('[Publish QA] corpus refresh failed:', deckId, error)
    if (claimedVersion !== null) {
      await setStatusIfCurrent(deckId, claimedVersion, 'failed').catch(() => {})
    }
    return 'failed'
  }
}

/**
 * Tear down the corpus for a deck being unpublished.
 *
 * Unpublish is the owner's revocation path and it has to work, so this is
 * best-effort: a Researcher that is down must not block a revoke. The corpus is
 * unreachable either way once `revokedAt` is set, because `/ask` refuses a
 * revoked deck before it looks at anything else — so a leaked corpus row is
 * wasted storage, not an exposure.
 */
export async function teardownQaCorpus(deckId: string): Promise<void> {
  try {
    if (!isQaBackendConfigured()) return
    await deleteQaCorpus(deckId)
    await prisma.publishedDeck
      .update({
        where: { id: deckId },
        data: { qaCorpusStatus: 'none', qaCorpusVersion: null },
      })
      .catch(() => {})
  } catch (error) {
    console.error('[Publish QA] corpus teardown failed:', deckId, error)
  }
}

async function setStatusIfCurrent(
  deckId: string,
  version: number,
  status: CorpusStatus
): Promise<void> {
  await prisma.publishedDeck.updateMany({
    where: { id: deckId, version, revokedAt: null },
    data: {
      qaCorpusStatus: status,
      ...(status !== 'building' ? { qaCorpusVersion: null } : {}),
    },
  })
}
