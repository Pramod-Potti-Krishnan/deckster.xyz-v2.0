"use client"

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Check,
  Copy,
  ExternalLink,
  Globe,
  Globe2,
  KeyRound,
  Loader2,
  RefreshCw,
  Share2,
} from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { PublishQaSettings } from '@/components/publish-qa-settings'
import { PublishSessionControls } from '@/components/publish-session-controls'
import {
  PublishWizard,
  type WizardChoices,
  type WizardStepResult,
} from '@/components/publish-wizard'
import { NarrationVoicePicker } from '@/components/narration-voice-picker'
import { StudioPublishViewerSummary } from '@/components/studio-publish-viewer-summary'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useToast } from '@/hooks/use-toast'
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard'
import type { SerializedPublishedDeck } from '@/lib/publish/serialize'
import type { StudioPublishPreviewSource } from '@/lib/studio-publish-preview'
import { STUDIO_TOP_BAR_V2_ENABLED } from '@/lib/studio-top-bar-v2'
import { PublishManageDock, PublishPasscodeCounter, PublishPasscodeInput, PublishQuestionsBadge, publishedLink, useP2ManageFacts } from '@/components/publish-p2'
import { audienceCopy, dialogSubtitle, narrationFact, PASSCODE_MIN_LENGTH, passcodeShortBy, questionsFact, recordingVerdict, STUDIO_P2_PUBLISH_ENABLED as STUDIO_P2_PUBLISH } from '@/lib/studio-p2-publish'
import { passcodeLengthPlausible, UNLOCK_MAX_PASSCODE_LENGTH } from '@/lib/api-hardening-core'
import { STUDIO_COMP3_FLOATING_TILE_ENABLED } from '@/lib/studio-comp3-floating-tile'
import { PublishCompanionOptInSwitches } from '@/components/publish/floating-presenter-tile'
import './studio-publish.css'

const STUDIO_PUBLISH = process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true'
const STUDIO_STOCK_ONLY_ENABLED = process.env.NEXT_PUBLIC_STUDIO_STOCK_ONLY_ENABLED === 'true'
const STUDIO_SILENT_PUBLISH_ENABLED = (() => {
  try {
    return process.env.NEXT_PUBLIC_STUDIO_SILENT_PUBLISH_ENABLED === 'true'
  } catch {
    return false
  }
})()
// PASS2-PK-FOUR #1 (NEXT_PUBLIC_STUDIO_TOP_BAR_V2, default off): the Publish trigger carries the mockup's globe icon. Off: as before.
const STUDIO_TOP_BAR_GLOBE = STUDIO_PUBLISH && STUDIO_TOP_BAR_V2_ENABLED

/** Keep classic's DOM intact; v4 scrolls settings inside fixed dialog chrome. */
function PublishDialogBody({ children }: { children: React.ReactNode }) {
  return STUDIO_PUBLISH ? <div className="studio-publish-body">{children}</div> : <>{children}</>
}

type PublishVisibility = 'public' | 'unlisted' | 'restricted'

/** Which single setting is mid-flight; also what `busy` is derived from */
type SettingsField = 'visibility' | 'allowPdf' | 'allowPptx' | 'passcode'

/**
 * Staleness is THREE-valued, plus an in-flight state. 'unknown' is not a
 * synonym for 'current': the record may have no baseline (published before the
 * column existed, or by a publish whose Layout read failed), or the check
 * itself may not have come back. Those must read as "can't verify", never as
 * "up to date" — an owner who is told nothing is wrong will not republish.
 */
type Staleness = 'checking' | 'unknown' | 'current' | 'stale'

/**
 * Client-side ceiling on the staleness check. The server bounds its own Layout
 * reads, but nothing bounded the browser's wait for that response — so a hung
 * request left the verdict on 'checking' forever. Sits above the server's own
 * budget so a slow-but-working check still gets to answer.
 */
const STALENESS_CHECK_TIMEOUT_MS = 8000

const parseStaleness = (value: unknown): Staleness =>
  value === 'stale' || value === 'current' ? value : 'unknown'

/**
 * After a republish/rotate the server re-baselined by construction — but only
 * if it managed to read one. An echoed-back null baseline means the copy is
 * fresh and yet unverifiable from here on, so say 'unknown' rather than claim
 * a verification we can't repeat.
 */
const stalenessAfterResnapshot = (deck: SerializedPublishedDeck | null | undefined): Staleness =>
  deck?.sourceUpdatedAt ? 'current' : 'unknown'

const VISIBILITY_LABELS: Record<PublishVisibility, { label: string; hint: string }> = {
  unlisted: { label: 'Unlisted', hint: 'Anyone with the link can view' },
  public: { label: 'Public', hint: 'Anyone can view; search engines may index it' },
  restricted: { label: 'Restricted', hint: 'Viewers must enter a passcode' },
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`
const PASSCODE_TOO_LONG_ERROR = 'Passcode must be 128 characters or fewer.'
const CLEANUP_PENDING_ERROR = 'Old access may still work. Retry removal.'
const LINK_STILL_OPEN_CODE = 'LINK_STILL_OPEN'
const LINK_STILL_OPEN_ERROR = 'The link is still open. Please try again.'

type LinkStillOpenTarget = {
  sessionId: string
  id: string
  slug: string
  snapshotPresentationId: string
  version: number
}

const matchesLinkStillOpenTarget = (
  deck: SerializedPublishedDeck | null | undefined,
  target: LinkStillOpenTarget | null,
  currentSessionId?: string,
): boolean =>
  Boolean(
    deck &&
      !deck.revokedAt &&
      target &&
      (currentSessionId === undefined || target.sessionId === currentSessionId) &&
      deck.id === target.id &&
      deck.slug === target.slug &&
      deck.snapshotPresentationId === target.snapshotPresentationId &&
      typeof deck.version === 'number' &&
      deck.version >= target.version
  )

export interface PublishControlsProps {
  /** ChatSession id — the publish record key */
  sessionId: string | null
  deckTitle: string | null
  slideCount: number | null
  /** True once a final deck exists (the API 409s without one) */
  hasFinalDeck: boolean
  /** Existing owned Final thumbnail metadata; Studio-only visual preview. */
  deckPreview?: StudioPublishPreviewSource | null
  className?: string
}

/**
 * PublishControls — "Publish" toolbar button + Share dialog. Sits next to
 * the download controls in the viewer toolbar (composed the same way in
 * components/builder/presentation-area.tsx).
 */
export function PublishControls({
  sessionId,
  deckTitle,
  slideCount,
  hasFinalDeck,
  deckPreview,
  className = '',
}: PublishControlsProps) {
  const publishTriggerRef = React.useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [publishedSlideCount, setPublishedSlideCount] = useState<number | null>(null)
  const enabled = Boolean(sessionId) && hasFinalDeck

  // Toolbar staleness dot. Publishing freezes a snapshot, so a deck edited after
  // publishing keeps serving the old copy until the owner republishes — the whole
  // point is that they shouldn't have to open the dialog to find that out.
  // Deliberately the PLAIN by-session read (no checkStale): the slide count we
  // compare against is already a prop, so this costs one small DB read and never
  // pulls the multi-MB deck JSON off the Layout Service. It only sees the
  // slide-count kind of change; the dialog does the exact updated_at comparison.
  // Re-runs when the dialog closes, since a publish/republish/unpublish in there
  // changes the answer.
  useEffect(() => {
    if (!sessionId || !enabled || open) return
    let cancelled = false
    fetch(`/api/publish/by-session/${sessionId}`)
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (cancelled) return
        const deck = data?.deck as SerializedPublishedDeck | null | undefined
        setPublishedSlideCount(deck && !deck.revokedAt ? deck.slideCount : null)
      })
      .catch(() => {
        if (!cancelled) setPublishedSlideCount(null)
      })
    return () => {
      cancelled = true
    }
  }, [sessionId, enabled, open])

  const slideCountDrifted =
    publishedSlideCount !== null &&
    typeof slideCount === 'number' &&
    slideCount > 0 &&
    publishedSlideCount !== slideCount

  return (
    <div className={`flex items-center ${className}`}>
      <button
        ref={publishTriggerRef}
        data-studio-publish-trigger={STUDIO_PUBLISH ? 'true' : undefined}
        data-studio-publish-session={STUDIO_PUBLISH ? sessionId : undefined}
        onClick={() => setOpen(true)}
        disabled={!enabled}
        className="relative flex h-12 min-w-[72px] flex-col items-center justify-center gap-0.5 rounded-md px-3 py-1 text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-white transition-colors disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-slate-700 dark:disabled:hover:text-slate-200"
        // Says ONLY what this dot actually knows. The dot compares slide COUNTS;
        // the dialog compares the source deck's updated_at, and the two can
        // legitimately disagree (edited slides at an unchanged count; an
        // unverifiable baseline). Asserting "republish to update the link" here
        // would let the toolbar make a claim the dialog then fails to back up.
        title={
          !enabled
            ? 'Publishing unlocks once the final deck is built'
            : slideCountDrifted
              ? `Published ${plural(publishedSlideCount!, 'slide')} · deck now has ${slideCount}`
              : 'Publish this deck to a shareable link'
        }
      >
        {STUDIO_TOP_BAR_GLOBE ? <Globe2 className="h-5 w-5" /> : <Globe className="h-5 w-5" />}
        {slideCountDrifted && (
          <span
            aria-hidden
            className="absolute right-2 top-1.5 h-2 w-2 rounded-full bg-amber-500 ring-2 ring-white dark:ring-slate-900"
          />
        )}
        <span className="text-[10px] font-medium">Publish</span>
      </button>
      {sessionId && (
        // Keyed by session so switching decks REMOUNTS the dialog rather than
        // reusing it: its settings form is local state, and a survivor from the
        // previous deck would silently become the next deck's publish payload.
        <PublishDialog
          key={sessionId}
          open={open}
          onOpenChange={setOpen}
          returnFocusRef={STUDIO_PUBLISH ? publishTriggerRef : undefined}
          sessionId={sessionId}
          deckTitle={deckTitle}
          slideCount={slideCount}
          deckPreview={STUDIO_PUBLISH ? deckPreview : undefined}
        />
      )}
    </div>
  )
}

interface PublishDialogProps {
  returnFocusRef?: React.RefObject<HTMLButtonElement | null>
  open: boolean
  onOpenChange: (open: boolean) => void
  sessionId: string
  deckTitle: string | null
  slideCount: number | null
  deckPreview?: StudioPublishPreviewSource | null
}

export function PublishDialog({
  returnFocusRef,
  open,
  onOpenChange,
  sessionId,
  deckTitle,
  slideCount,
  deckPreview,
}: PublishDialogProps) {
  const { toast } = useToast()
  const { copied, copy } = useCopyToClipboard()

  const [isLoading, setIsLoading] = useState(false)
  const [record, setRecord] = useState<SerializedPublishedDeck | null>(null)
  /** Pass-1 (the record read) failed — the publish state on screen is unverified */
  const [loadError, setLoadError] = useState(false)
  /** Bumped by Retry to re-run the load effect */
  const [reloadToken, setReloadToken] = useState(0)
  /** Exact (updated_at-based) verdict from the server, not a clock heuristic */
  const [staleness, setStaleness] = useState<Staleness>('unknown')
  const [currentSlideCount, setCurrentSlideCount] = useState<number | null>(null)

  // Settings form (drives both first publish and later PATCHes)
  const [visibility, setVisibility] = useState<PublishVisibility>('unlisted')
  const [passcode, setPasscode] = useState('')
  const [allowPdf, setAllowPdf] = useState(true)
  const [allowPptx, setAllowPptx] = useState(true)

  const [isPublishing, setIsPublishing] = useState(false)
  const [savingField, setSavingField] = useState<SettingsField | null>(null)
  const [isRotating, setIsRotating] = useState(false)
  const [isUnpublishing, setIsUnpublishing] = useState(false)
  const [linkStillOpenTarget, setLinkStillOpenTargetState] = useState<LinkStillOpenTarget | null>(null)
  const linkStillOpenTargetRef = React.useRef<LinkStillOpenTarget | null>(null)
  const currentRecordRef = React.useRef<SerializedPublishedDeck | null>(record)
  currentRecordRef.current = record
  const currentSessionIdRef = React.useRef(sessionId)
  currentSessionIdRef.current = sessionId
  const currentOpenRef = React.useRef(open)
  currentOpenRef.current = open
  const mountedRef = React.useRef(true)
  const dialogGenerationRef = React.useRef(0)
  const prevDialogKeyRef = React.useRef({ open, sessionId })
  if (
    prevDialogKeyRef.current.open !== open ||
    prevDialogKeyRef.current.sessionId !== sessionId
  ) {
    prevDialogKeyRef.current = { open, sessionId }
    dialogGenerationRef.current += 1
  }
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])
  const isStaleDialogRequest = useCallback(
    (reqSessionId: string, reqGen: number) =>
      !mountedRef.current ||
      !currentOpenRef.current ||
      currentSessionIdRef.current !== reqSessionId ||
      dialogGenerationRef.current !== reqGen,
    [],
  )
  const setLinkStillOpenTarget = useCallback(
    (
      next:
        | LinkStillOpenTarget
        | null
        | ((prev: LinkStillOpenTarget | null) => LinkStillOpenTarget | null),
    ) => {
      if (typeof next === 'function') {
        const resolved = next(linkStillOpenTargetRef.current)
        linkStillOpenTargetRef.current = resolved
        setLinkStillOpenTargetState(resolved)
        return
      }
      linkStillOpenTargetRef.current = next
      setLinkStillOpenTargetState(next)
    },
    [],
  )
  const [isRetryingCleanup, setIsRetryingCleanup] = useState(false)
  const [cleanupPending, setCleanupPending] = useState(false)
  const [confirmUnpublish, setConfirmUnpublish] = useState(false)
  const [confirmRotate, setConfirmRotate] = useState(false)

  const isLive = Boolean(record && !record.revokedAt)
  const activeLinkStillOpenTarget =
    isLive && matchesLinkStillOpenTarget(record, linkStillOpenTarget, sessionId)
      ? linkStillOpenTarget
      : null
  const isStale = staleness === 'stale'
  const busy = isPublishing || savingField !== null || isRotating || isUnpublishing || isRetryingCleanup
  // NEXT_PUBLIC_STUDIO_P2_PUBLISH (PUB-11): question counts and narration state of the live copy. Flag off: no request, nothing returned.
  const p2Facts = useP2ManageFacts(record, open)


  /**
   * Mirror the form onto the record — and, for a DEFINITIVE "not published",
   * back onto the defaults. Returning early there left the previous deck's
   * settings sitting in the form, so opening an unpublished deck after a public
   * one offered "Public" pre-selected and published it that way. Only ever
   * called with null for a real `{deck: null}` answer, never for a failed load.
   */
  const syncFormFromRecord = useCallback((deck: SerializedPublishedDeck | null) => {
    if (!deck) {
      setVisibility('unlisted')
      setAllowPdf(true)
      setAllowPptx(true)
      setPasscode('')
      setCleanupPending(false)
      setLinkStillOpenTarget(null)
      setConfirmUnpublish(false)
      setConfirmRotate(false)
      return
    }
    setLinkStillOpenTarget((prev) =>
      matchesLinkStillOpenTarget(deck, prev, currentSessionIdRef.current) ? prev : null
    )
    setVisibility((deck.visibility as PublishVisibility) || 'unlisted')
    setAllowPdf(deck.allowPdf)
    setAllowPptx(deck.allowPptx)
    setPasscode('')
  }, [setLinkStillOpenTarget])

  // Load the current publish state whenever the dialog opens, in TWO decoupled
  // passes — because the two facts have completely different failure costs.
  //
  // Pass 1 is the record: one DB read, zero Layout calls. It decides whether the
  // dialog shows the published state at all (link, copy, open, rotate,
  // unpublish), so it must not depend on the Layout Service being reachable.
  //
  // Pass 2 is the advisory staleness verdict, which DOES cost a multi-MB deck
  // GET. Its failure is contained: staleness falls back to 'unknown' and the
  // record is left untouched. A Layout outage must never make a genuinely
  // published deck render as "Publish deck" — that would strip every control the
  // owner has over a link that is still live and still serving viewers, and
  // offer a full republish as the only way out.
  //
  // A pass-1 FAILURE is not an answer, so it must not be treated as one. It
  // never nulls a record we already hold and never falls through to the publish
  // form: a POST from there carries the whole form, and the server applies it to
  // the record that is still there — turning a restricted deck unlisted (every
  // link-holder in, no passcode) and re-enabling downloads the owner had off.
  // Instead it raises loadError, which keeps the last known state on screen and
  // withholds Publish/Republish until a Retry gets a real answer. Only a
  // definitive `{deck: null}` may clear the record.
  useEffect(() => {
    if (!open) {
      setConfirmUnpublish(false)
      setConfirmRotate(false)
      setIsUnpublishing(false)
      setLinkStillOpenTarget(null)
      return
    }
    let cancelled = false
    setIsLoading(true)
    setLoadError(false)
    setConfirmUnpublish(false)
    setConfirmRotate(false)
    setIsUnpublishing(false)
    setLinkStillOpenTarget(null)
    setStaleness('checking')
    setCurrentSlideCount(null)

    const load = async () => {
      let deck: SerializedPublishedDeck | null = null
      let pendingCleanup = false
      try {
        const response = await fetch(`/api/publish/by-session/${sessionId}`)
        if (!response.ok) throw new Error('Failed to load publish state')
        const data = await response.json()
        deck = (data?.deck ?? null) as SerializedPublishedDeck | null
        pendingCleanup = Boolean(
          data?.snapshotDeleted === false ||
          (typeof data?.pendingCleanupCount === 'number' && data.pendingCleanupCount > 0)
        )
      } catch {
        if (cancelled) return
        // `record` is deliberately left as-is — see the note above.
        setLoadError(true)
        setStaleness('unknown')
        setIsLoading(false)
        return
      }
      if (cancelled) return
      setRecord(deck)
      syncFormFromRecord(deck)
      setCleanupPending(Boolean(deck && pendingCleanup))
      setIsLoading(false)

      // Nothing live to compare against (never published, or unpublished): the
      // server skips the Layout read for a revoked record anyway, so don't ask.
      if (!deck || deck.revokedAt) {
        setStaleness('unknown')
        return
      }

      try {
        // Client-side bound as well as the server's. Without it a hung request
        // parks the verdict on 'checking' indefinitely; the timeout aborts into
        // the catch below, which lands on 'unknown' — never on 'current'.
        const response = await fetch(`/api/publish/by-session/${sessionId}?checkStale=1`, {
          signal: AbortSignal.timeout(STALENESS_CHECK_TIMEOUT_MS),
        })
        if (!response.ok) throw new Error('Failed to check staleness')
        const data = await response.json()
        if (cancelled) return
        // Deliberately ignores data.deck: pass 1 already rendered the record, and
        // this response is older than any edit the owner has made since.
        setStaleness(parseStaleness(data?.staleness))
        setCurrentSlideCount(
          typeof data?.currentSlideCount === 'number' ? data.currentSlideCount : null
        )
      } catch {
        // Layout unreachable/slow, or the check errored. The published state
        // stays exactly as pass 1 rendered it; only the verdict is unknown.
        if (!cancelled) setStaleness('unknown')
      }
    }

    void load()
    return () => {
      cancelled = true
    }
  }, [open, sessionId, reloadToken, syncFormFromRecord, setLinkStillOpenTarget])

  // A revoked record keeps its passcode hash, so republishing a restricted
  // deck doesn't require re-entering one
  const needsPasscode =
    visibility === 'restricted' && !passcode && !record?.hasPasscode

  // 'restricted' selected but not yet persisted — held locally until a passcode
  // is supplied, because the server (correctly) 400s restricted-without-passcode.
  // Narrow by design: with auto-save this is the ONLY way the select can differ
  // from the record, so an in-flight ordinary visibility PATCH never trips it.
  const pendingRestricted =
    isLive &&
    visibility === 'restricted' &&
    record!.visibility !== 'restricted' &&
    !record!.hasPasscode
  const pendingPasscode = isLive && visibility === 'restricted' && passcode.length > 0
  const passcodeTooLong =
    passcode.length > 0 &&
    !passcodeLengthPlausible(passcode, PASSCODE_MIN_LENGTH) &&
    passcode.length > UNLOCK_MAX_PASSCODE_LENGTH
  /**
   * Only TYPED passcode text blocks Republish. A held 'restricted' selection
   * with an empty field must not: the button that would resolve it ("Update
   * passcode") is disabled while the field is empty, so blocking there pointed
   * the owner at a control they cannot press. Nothing is at risk either — the
   * held selection was never persisted, and Republish sends no settings, so
   * letting it through discards a local-only selection rather than a saved one
   * (the select visibly snaps back to the record's real visibility afterwards).
   */
  const blocksRepublish = pendingPasscode

  /**
   * Fold a PATCH response back into local state, mirroring ONLY the fields the
   * request actually sent. A blanket re-sync would clobber the two things the
   * owner may legitimately be holding un-applied: typed-but-not-yet-submitted
   * passcode text, and a 'restricted' selection that is deliberately not
   * persisted until that passcode lands.
   */
  const applySavedRecord = useCallback(
    (deck: SerializedPublishedDeck, sent: Record<string, unknown>) => {
      setRecord(deck)
      setLinkStillOpenTarget((prev) =>
        matchesLinkStillOpenTarget(deck, prev, currentSessionIdRef.current) ? prev : null
      )
      if (sent.visibility !== undefined) setVisibility(deck.visibility as PublishVisibility)
      if (sent.allowPdf !== undefined) setAllowPdf(deck.allowPdf)
      if (sent.allowPptx !== undefined) setAllowPptx(deck.allowPptx)
      if (sent.passcode !== undefined) setPasscode('')
    },
    [setLinkStillOpenTarget]
  )

  /**
   * Auto-save one setting. There is no "Save settings" button any more: discrete
   * toggles and selects commit on change (no debounce — they can't fire per
   * keystroke), and on failure `revert` puts the control back where it was so the
   * UI never claims a change the server rejected.
   */
  const patchSettings = useCallback(
    async (field: SettingsField, body: Record<string, unknown>, revert: () => void) => {
      if (!record) return
      setSavingField(field)
      try {
        const response = await fetch(`/api/publish/${record.slug}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        })
        const data = await response.json().catch(() => ({}))
        if (!response.ok) {
          throw new Error(data.error || 'Failed to save setting')
        }
        // Defensive: a 200 without a record would otherwise walk into
        // applySavedRecord, set `record` to undefined and THEN throw — flipping
        // a live published deck to the pre-publish "Publish deck" state on what
        // is really just a malformed response. Fail as an error instead, which
        // reverts the control and toasts.
        if (!data?.deck) throw new Error('The server did not return the updated settings')
        applySavedRecord(data.deck, body)
        if (data.snapshotDeleted === false) {
          setCleanupPending(true)
          toast({
            title: CLEANUP_PENDING_ERROR,
            description: data.cleanupError || CLEANUP_PENDING_ERROR,
            variant: 'destructive',
          })
        } else if (data.snapshotDeleted === true) {
          setCleanupPending(false)
        }
      } catch (error) {
        revert()
        toast({
          title: 'Change not saved',
          description: error instanceof Error ? error.message : 'Unknown error',
          variant: 'destructive',
        })
      } finally {
        setSavingField(null)
      }
    },
    [record, applySavedRecord, toast]
  )

  const handleToggleDownload = useCallback(
    (format: 'pdf' | 'pptx', next: boolean) => {
      const previous = format === 'pdf' ? allowPdf : allowPptx
      const setter = format === 'pdf' ? setAllowPdf : setAllowPptx
      setter(next) // optimistic — reverted by patchSettings if the PATCH fails
      void patchSettings(
        format === 'pdf' ? 'allowPdf' : 'allowPptx',
        format === 'pdf' ? { allowPdf: next } : { allowPptx: next },
        () => setter(previous)
      )
    },
    [allowPdf, allowPptx, patchSettings]
  )

  const handleVisibilityChange = useCallback(
    (next: PublishVisibility) => {
      if (next === visibility) return
      const previous = visibility
      setVisibility(next)
      if (!isLive) return // not published yet: the form is submitted by Publish

      // Switching to 'restricted' while the record has no passcode would be a
      // GUARANTEED 400 (server rule: restricted requires a passcode). Hold the
      // selection locally instead, reveal the passcode field, and send
      // visibility + passcode together when the owner applies it.
      if (next === 'restricted' && !record?.hasPasscode) return

      // Leaving restricted abandons any passcode typed for it; drop the text so a
      // field the owner can no longer see can't block Republish later. The revert
      // restores it along with the selection, so a failed PATCH loses nothing.
      // Say so when there was something to drop — the field vanishes with the
      // 'restricted' option, so a silent clear looks like the passcode was kept.
      const previousPasscode = passcode
      if (previous === 'restricted' && next !== 'restricted' && passcode) {
        setPasscode('')
        toast({
          title: 'Discarded the unsaved passcode',
          description: STUDIO_P2_PUBLISH
            ? `${audienceCopy(next)?.title ?? VISIBILITY_LABELS[next].label} needs no passcode. Nothing was saved — choose “Only people with a passcode” again to set one.`
            : `${VISIBILITY_LABELS[next].label} viewers don't need one. Nothing was saved — switch back to Restricted to set one.`,
        })
      }

      void patchSettings('visibility', { visibility: next }, () => {
        setVisibility(previous)
        setPasscode(previousPasscode)
      })
    },
    [visibility, passcode, isLive, record, patchSettings, toast]
  )

  const handlePasscodeSubmit = useCallback(() => {
    if (!passcode || passcodeTooLong) return
    const body: Record<string, unknown> = { passcode }
    // A held-but-unsaved 'restricted' selection rides along in the SAME request,
    // so the server sees visibility + passcode together and its
    // restricted-requires-a-passcode rule is satisfied by one atomic PATCH.
    if (pendingRestricted) body.visibility = visibility
    // Nothing to revert: keep the typed text on failure so it can be retried.
    void patchSettings('passcode', body, () => {})
  }, [passcode, passcodeTooLong, pendingRestricted, visibility, patchSettings])

  // Progress through the post-publish work. Null while the wizard is collecting
  // choices; an array once publishing has begun.
  const [wizardProgress, setWizardProgress] = useState<WizardStepResult[] | null>(null)
  // Republish runs the SAME wizard, pre-filled. A republished deck has changed,
  // so its scripts and its audio may no longer match it — offering the same
  // "write / record" steps is the only place that staleness gets resolved.
  const [republishing, setRepublishing] = useState(false)

  // Keep only an already active, non-media settings island during a Viewer
  // visit. Unvisited tools stay lazy; Voice retains its original audio cleanup.
  const managementOwnerRef = React.useRef({ sessionId, recordSessionId: record?.sessionId, recordId: record?.id, slug: record?.slug, snapshotId: record?.snapshotPresentationId, revokedAt: record?.revokedAt, open, isLoading, republishing, wizardActive: wizardProgress !== null })
  if (managementOwnerRef.current.sessionId !== sessionId || managementOwnerRef.current.recordId !== record?.id
    || managementOwnerRef.current.recordSessionId !== record?.sessionId || managementOwnerRef.current.snapshotId !== record?.snapshotPresentationId
    || managementOwnerRef.current.slug !== record?.slug || managementOwnerRef.current.revokedAt !== record?.revokedAt
    || managementOwnerRef.current.open !== open || managementOwnerRef.current.isLoading !== isLoading
    || managementOwnerRef.current.republishing !== republishing || managementOwnerRef.current.wizardActive !== (wizardProgress !== null)) {
    managementOwnerRef.current = { sessionId, recordSessionId: record?.sessionId, recordId: record?.id, slug: record?.slug, snapshotId: record?.snapshotPresentationId, revokedAt: record?.revokedAt, open, isLoading, republishing, wizardActive: wizardProgress !== null }
  }
  const managementOwner = managementOwnerRef.current
  const managementEligibilityRef = React.useRef({
    owner: managementOwner,
    qa: { available: record?.qaEnabled === true, occurrence: {} },
    voice: { available: !STUDIO_SILENT_PUBLISH_ENABLED && record?.narrationEnabled === true, occurrence: {} },
  })
  if (managementEligibilityRef.current.owner !== managementOwner) {
    managementEligibilityRef.current = {
      owner: managementOwner,
      qa: { available: record?.qaEnabled === true, occurrence: {} },
      voice: { available: !STUDIO_SILENT_PUBLISH_ENABLED && record?.narrationEnabled === true, occurrence: {} },
    }
  } else {
    if (managementEligibilityRef.current.qa.available !== (record?.qaEnabled === true)) {
      managementEligibilityRef.current.qa = { available: record?.qaEnabled === true, occurrence: {} }
    }
    if (managementEligibilityRef.current.voice.available !== (!STUDIO_SILENT_PUBLISH_ENABLED && record?.narrationEnabled === true)) {
      managementEligibilityRef.current.voice = { available: !STUDIO_SILENT_PUBLISH_ENABLED && record?.narrationEnabled === true, occurrence: {} }
    }
  }
  const qaOccurrence = managementEligibilityRef.current.qa.occurrence
  const voiceOccurrence = managementEligibilityRef.current.voice.occurrence
  const isManagementToolCurrent = useCallback((tool: string, occurrence: object | null) => {
    if (tool === 'qa' || tool === 'voice') {
      const eligibility = managementEligibilityRef.current[tool]
      return eligibility.available && eligibility.occurrence === occurrence
    }
    return true
  }, [])
  const [managementTabState, setManagementTabState] = useState<{
    owner: typeof managementOwner; active: string; lastSettings: string; toolOccurrence: object | null
  } | null>(null)
  const managementTab = managementTabState?.owner === managementOwner
    && isManagementToolCurrent(managementTabState.lastSettings, managementTabState.toolOccurrence) ? managementTabState
    : { owner: managementOwner, active: 'sharing', lastSettings: 'sharing', toolOccurrence: null }
  const handleManagementTabChange = useCallback((value: string) => {
    const targetOccurrence = value === 'qa' ? qaOccurrence : value === 'voice' ? voiceOccurrence : null
    if (!STUDIO_PUBLISH || !open || managementOwnerRef.current !== managementOwner
      || !(STUDIO_SILENT_PUBLISH_ENABLED ? ['sharing', 'qa', 'viewer'] : ['sharing', 'qa', 'voice', 'viewer']).includes(value)
      || !isManagementToolCurrent(managementTab.lastSettings, managementTab.toolOccurrence)
      || !isManagementToolCurrent(value, targetOccurrence)) return
    setManagementTabState(previous => {
      if (managementOwnerRef.current !== managementOwner
        || !isManagementToolCurrent(managementTab.lastSettings, managementTab.toolOccurrence)
        || !isManagementToolCurrent(value, targetOccurrence)) return previous
      const current = previous?.owner === managementOwner
        && isManagementToolCurrent(previous.lastSettings, previous.toolOccurrence) ? previous : managementTab
      return {
        owner: managementOwner, active: value,
        lastSettings: value === 'viewer' ? current.lastSettings : value,
        toolOccurrence: value === 'viewer' ? current.toolOccurrence : targetOccurrence,
      }
    })
  }, [managementOwner, open, managementTab, qaOccurrence, voiceOccurrence, isManagementToolCurrent])
  const retainedSettingsTab = STUDIO_PUBLISH && managementTab.active === 'viewer' ? managementTab.lastSettings : null


  /**
   * Publish, then do everything the choices implied.
   *
   * The order is forced rather than chosen: freezing the corpus, drafting a
   * script and recording audio all need a published deck to hang off. So the
   * publish happens first and the rest is reported step by step — which is also
   * the only moment when watching progress is genuinely useful.
   *
   * A step that fails does NOT abort the rest. A deck that published but could
   * not record is still published, and telling someone their deck failed
   * because the audio did would be false.
   */
  const runWizard = useCallback(async (choices: WizardChoices) => {
    const steps: WizardStepResult[] = STUDIO_SILENT_PUBLISH_ENABLED
      ? [
          { label: 'Publishing the deck', status: 'running' },
          { label: 'Applying your settings', status: 'pending' },
        ]
      : [
          { label: 'Publishing the deck', status: 'running' },
          { label: 'Applying your settings', status: 'pending' },
          {
            label: 'Writing the script',
            status: choices.narrationEnabled && choices.writeScript ? 'pending' : 'skipped',
          },
          {
            label: 'Recording the narration',
            status: choices.narrationEnabled && choices.recordNarration ? 'pending' : 'skipped',
          },
        ]
    const update = (i: number, patch: Partial<WizardStepResult>) => {
      steps[i] = { ...steps[i], ...patch }
      setWizardProgress([...steps])
    }
    setWizardProgress([...steps])
    setIsPublishing(true)

    try {
      if (
        choices.passcode &&
        !passcodeLengthPlausible(choices.passcode, PASSCODE_MIN_LENGTH) &&
        choices.passcode.length > UNLOCK_MAX_PASSCODE_LENGTH
      ) {
        update(0, { status: 'failed', detail: PASSCODE_TOO_LONG_ERROR })
        if (STUDIO_PUBLISH) {
          steps.forEach((item, i) => {
            if (item.status === 'pending') update(i, { status: 'skipped', detail: 'Publication did not complete' })
          })
        }
        return
      }
      const publishResponse = await fetch('/api/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId,
          visibility: choices.visibility,
          allowPdf: choices.allowPdf,
          allowPptx: choices.allowPptx,
          ...(choices.passcode ? { passcode: choices.passcode } : {}),
        }),
      })
      const published = await publishResponse.json().catch(() => ({}))
      if (!publishResponse.ok || !published?.deck) {
        update(0, { status: 'failed', detail: published?.error || 'Could not publish' })
        if (STUDIO_PUBLISH) {
          steps.forEach((item, i) => {
            if (item.status === 'pending') update(i, { status: 'skipped', detail: 'Publication did not complete' })
          })
        }
        return
      }
      const deck = published.deck as SerializedPublishedDeck
      const publishCleanupPending = published.snapshotDeleted === false
      setRecord(deck)
      setLinkStillOpenTarget(null)
      syncFormFromRecord(deck)
      setCleanupPending(publishCleanupPending)
      setStaleness(stalenessAfterResnapshot(deck))
      setCurrentSlideCount(deck?.slideCount ?? null)
      update(0, publishCleanupPending ? { status: 'done', detail: CLEANUP_PENDING_ERROR } : { status: 'done' })

      // The feature switches live on the published record, so they can only be
      // applied once it exists.
      update(1, { status: 'running' })
      const settings = await fetch(`/api/publish/${deck.slug}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          STUDIO_SILENT_PUBLISH_ENABLED
            ? {
                qaEnabled: choices.qaEnabled,
                qaAutoAnswer: choices.qaAutoAnswer,
                narrationEnabled: false,
              }
            : {
                qaEnabled: choices.qaEnabled,
                qaAutoAnswer: choices.qaAutoAnswer,
                narrationEnabled: choices.narrationEnabled,
                narrationBudgetMinutes: choices.narrationBudgetMinutes,
                qaReserveMinutes: choices.qaReserveMinutes,
              }
        ),
      })
      const settled = await settings.json().catch(() => ({}))
      if (settings.ok && settled?.deck) {
        setRecord(settled.deck)
        setLinkStillOpenTarget((prev) =>
          matchesLinkStillOpenTarget(settled.deck, prev, currentSessionIdRef.current) ? prev : null
        )
      }
      update(1, settings.ok ? { status: 'done' } : { status: 'failed', detail: settled?.error })

      if (!STUDIO_SILENT_PUBLISH_ENABLED && steps[2]?.status === 'pending') {
        update(2, { status: 'running' })
        const script = await fetch('/api/narration/script', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ slug: deck.slug }),
        })
        const scripted = await script.json().catch(() => ({}))
        update(
          2,
          script.ok
            ? {
                status: 'done',
                detail: `${scripted.written ?? 0} of ${scripted.total ?? 0} slides written`,
              }
            : { status: 'failed', detail: scripted?.error }
        )
      }

      if (!STUDIO_SILENT_PUBLISH_ENABLED && STUDIO_P2_PUBLISH && steps[3]?.status === 'pending') {
        // NEXT_PUBLIC_STUDIO_P2_PUBLISH: recording starts only if the price, checked against the script just written, is not above what was ticked.
        // The estimate mode generates nothing and charges nothing.
        const priced = await fetch('/api/narration/render', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ slug: deck.slug, estimate: true }),
        }).then((response) => response.json().catch(() => null)).catch(() => null)
        const verdict = recordingVerdict(choices.recordConsentCents, priced)
        if (!verdict.proceed) update(3, { status: 'skipped', detail: verdict.detail })
      }

      if (!STUDIO_SILENT_PUBLISH_ENABLED && steps[3]?.status === 'pending') {
        update(3, { status: 'running' })
        const render = await fetch('/api/narration/render', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ slug: deck.slug }),
        })
        const rendered = await render.json().catch(() => ({}))
        update(
          3,
          render.ok
            ? {
                status: 'done',
                detail: `${rendered.rendered ?? 0} segments · ${rendered.spentCents ?? 0}¢`,
              }
            : { status: 'failed', detail: rendered?.error }
        )
      }

      const setupFailed = STUDIO_PUBLISH && steps.some((item) => item.status === 'failed')
      if (publishCleanupPending) {
        toast({
          title: CLEANUP_PENDING_ERROR,
          description: published.cleanupError || CLEANUP_PENDING_ERROR,
          variant: 'destructive',
        })
      } else {
        toast({
          title: setupFailed ? 'Deck published · setup needs attention' : 'Your deck is live',
          description: setupFailed ? 'Review the setup results before sharing.' : 'Share the link with your audience.',
        })
      }
    } catch (error) {
      if (STUDIO_PUBLISH) {
        const detail = error instanceof Error ? error.message : 'Unknown error'
        steps.forEach((item, i) => {
          if (item.status === 'running') update(i, { status: 'failed', detail })
          else if (item.status === 'pending') update(i, { status: 'skipped', detail: 'Setup stopped after a request failed' })
        })
      }
      toast({
        title: STUDIO_PUBLISH && steps[0].status === 'done' ? 'Deck published · setup interrupted' : 'Publish failed',
        description: error instanceof Error ? error.message : 'Unknown error',
        variant: 'destructive',
      })
    } finally {
      setIsPublishing(false)
    }
  }, [sessionId, syncFormFromRecord, setLinkStillOpenTarget, toast])


  /**
   * Republish re-snapshots the SLIDES only — it deliberately sends no settings.
   * So rather than let a pending settings edit be silently swallowed (and then
   * wiped by the re-sync from the response), block and say so. Settings now
   * auto-save, so the only way to be here is a passcode typed but not applied
   * (optionally with the restricted switch waiting on it).
   */
  const handleRepublishClick = useCallback(() => {
    if (blocksRepublish) {
      toast({
        title: 'Apply your passcode first',
        description:
          'Republish only re-snapshots the slides. Press “Update passcode” to save the passcode' +
          (pendingRestricted ? ' and the restricted switch' : '') +
          ', then republish.',
        variant: 'destructive',
      })
      return
    }
    setWizardProgress(null)
    setRepublishing(true)
  }, [blocksRepublish, pendingRestricted, toast])

  const handleRotate = useCallback(async () => {
    if (!record) return
    setIsRotating(true)
    try {
      const response = await fetch(`/api/publish/${record.slug}/rotate`, { method: 'POST' })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        throw new Error(data.error || 'Failed to rotate link')
      }
      if (!data?.deck) throw new Error('The server did not return the rotated deck')
      setRecord(data.deck)
      setLinkStillOpenTarget(null)
      setConfirmRotate(false)
      if (data.frozenCopy !== true) {
        // Legacy re-snapshot rotate (STUDIO_FROZEN_ROTATION_ENABLED OFF):
        // server re-baselined staleness and slide count from the live draft.
        setStaleness(stalenessAfterResnapshot(data.deck))
        setCurrentSlideCount(data.deck?.slideCount ?? null)
      }
      // When data.frozenCopy === true, leave staleness and currentSlideCount
      // alone so the stale indicator stays visible until Republish.
      const cleanupFailed = data.snapshotDeleted === false
      setCleanupPending(cleanupFailed)
      if (cleanupFailed) {
        toast({
          title: CLEANUP_PENDING_ERROR,
          description: data.cleanupError || CLEANUP_PENDING_ERROR,
          variant: 'destructive',
        })
      } else {
        toast({
          title: 'Link rotated',
          description: 'The old link no longer works and the previous copy has been removed. Share the new one.',
        })
      }
    } catch (error) {
      toast({
        title: 'Failed to rotate link',
        description: error instanceof Error ? error.message : 'Unknown error',
        variant: 'destructive',
      })
    } finally {
      setIsRotating(false)
    }
  }, [record, setLinkStillOpenTarget, toast])

  const applyUnpublishResponse = useCallback(
    async (
      targetRecord: SerializedPublishedDeck,
      response: Response,
      reqSessionId: string,
      reqGen: number,
    ) => {
      const data = await response.json().catch(() => ({}))
      if (isStaleDialogRequest(reqSessionId, reqGen)) return
      if (!response.ok) {
        if (response.status === 409) {
          setConfirmUnpublish(false)
          setLinkStillOpenTarget(null)
          let refreshedLive = false
          try {
            const stateRes = await fetch(`/api/publish/by-session/${reqSessionId}`)
            if (isStaleDialogRequest(reqSessionId, reqGen)) return
            if (!stateRes.ok) {
              setLoadError(true)
              setStaleness('unknown')
              refreshedLive = true
            } else {
              const stateData = await stateRes.json().catch(() => ({}))
              if (isStaleDialogRequest(reqSessionId, reqGen)) return
              const freshDeck = (stateData?.deck ?? null) as SerializedPublishedDeck | null
              const pendingCleanup = Boolean(
                stateData?.snapshotDeleted === false ||
                (typeof stateData?.pendingCleanupCount === 'number' && stateData.pendingCleanupCount > 0)
              )
              setLoadError(false)
              setRecord(freshDeck)
              syncFormFromRecord(freshDeck)
              setCleanupPending(Boolean(freshDeck && pendingCleanup))
              setStaleness('unknown')
              setCurrentSlideCount(null)
              setConfirmUnpublish(false)
              setLinkStillOpenTarget(null)
              refreshedLive = Boolean(freshDeck && !freshDeck.revokedAt)
            }
          } catch {
            if (isStaleDialogRequest(reqSessionId, reqGen)) return
            setLoadError(true)
            setStaleness('unknown')
            refreshedLive = true
          }
          if (refreshedLive) {
            toast({
              title: 'Failed to unpublish',
              description: data.error || 'Publish state changed, please retry',
              variant: 'destructive',
            })
          }
          return
        }
        if (data?.code === LINK_STILL_OPEN_CODE) {
          setLinkStillOpenTarget({
            sessionId: reqSessionId,
            id: targetRecord.id,
            slug: targetRecord.slug,
            snapshotPresentationId: targetRecord.snapshotPresentationId,
            version: targetRecord.version,
          })
          setConfirmUnpublish(false)
          return
        }
        throw new Error(data.error || 'Failed to unpublish')
      }
      const returnedDeck = data?.deck as SerializedPublishedDeck | undefined
      if (
        !returnedDeck ||
        !returnedDeck.revokedAt ||
        returnedDeck.id !== targetRecord.id ||
        returnedDeck.slug !== targetRecord.slug ||
        returnedDeck.snapshotPresentationId !== targetRecord.snapshotPresentationId
      ) {
        throw new Error('Could not confirm that the link was closed. Please try again.')
      }
      setLinkStillOpenTarget(null)
      setRecord(returnedDeck)
      // No live copy left to compare against; the verdict is simply not applicable.
      setStaleness('unknown')
      setConfirmUnpublish(false)
      const cleanupFailed = data.snapshotDeleted === false
      setCleanupPending(cleanupFailed)
      if (cleanupFailed) {
        toast({
          title: CLEANUP_PENDING_ERROR,
          description: data.cleanupError || CLEANUP_PENDING_ERROR,
          variant: 'destructive',
        })
      } else {
        toast({
          title: 'Deck unpublished',
          description: 'The link no longer works and the copy has been removed. You can publish again anytime.',
        })
      }
    },
    [isStaleDialogRequest, setLinkStillOpenTarget, syncFormFromRecord, toast]
  )

  const handleUnpublish = useCallback(async () => {
    if (!record) return
    const targetRecord = record
    const reqSessionId = sessionId
    const reqGen = dialogGenerationRef.current
    setIsUnpublishing(true)
    try {
      const response = await fetch(`/api/publish/${targetRecord.slug}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deckId: targetRecord.id,
          snapshotPresentationId: targetRecord.snapshotPresentationId,
        }),
      })
      if (isStaleDialogRequest(reqSessionId, reqGen)) return
      await applyUnpublishResponse(targetRecord, response, reqSessionId, reqGen)
    } catch (error) {
      if (isStaleDialogRequest(reqSessionId, reqGen)) return
      toast({
        title: 'Failed to unpublish',
        description: error instanceof Error ? error.message : 'Unknown error',
        variant: 'destructive',
      })
    } finally {
      if (!isStaleDialogRequest(reqSessionId, reqGen)) {
        setIsUnpublishing(false)
      }
    }
  }, [record, sessionId, isStaleDialogRequest, applyUnpublishResponse, toast])

  const handleRetryUnpublish = useCallback(async () => {
    const target = linkStillOpenTargetRef.current
    const currentRecord = currentRecordRef.current
    const reqSessionId = sessionId
    const reqGen = dialogGenerationRef.current
    if (
      !target ||
      !matchesLinkStillOpenTarget(currentRecord, target, reqSessionId) ||
      isStaleDialogRequest(reqSessionId, reqGen)
    ) {
      setLinkStillOpenTarget(null)
      return
    }
    setIsUnpublishing(true)
    try {
      const stateRes = await fetch(`/api/publish/by-session/${reqSessionId}`)
      if (
        isStaleDialogRequest(reqSessionId, reqGen) ||
        linkStillOpenTargetRef.current !== target
      ) {
        return
      }
      if (!stateRes.ok) {
        throw new Error('Failed to refresh publish status')
      }
      const stateData = await stateRes.json().catch(() => ({}))
      if (
        isStaleDialogRequest(reqSessionId, reqGen) ||
        linkStillOpenTargetRef.current !== target
      ) {
        return
      }
      const freshDeck = (stateData?.deck ?? null) as SerializedPublishedDeck | null
      const pendingCleanup = Boolean(
        stateData?.snapshotDeleted === false ||
        (typeof stateData?.pendingCleanupCount === 'number' && stateData.pendingCleanupCount > 0)
      )
      if (!freshDeck || Boolean(freshDeck.revokedAt)) {
        setRecord(freshDeck)
        syncFormFromRecord(freshDeck)
        setCleanupPending(Boolean(freshDeck && pendingCleanup))
        setLinkStillOpenTarget(null)
        setStaleness('unknown')
        return
      }
      if (!matchesLinkStillOpenTarget(freshDeck, target, reqSessionId)) {
        setRecord(freshDeck)
        syncFormFromRecord(freshDeck)
        setCleanupPending(Boolean(pendingCleanup))
        setConfirmUnpublish(false)
        setLinkStillOpenTarget(null)
        return
      }
      setRecord(freshDeck)
      syncFormFromRecord(freshDeck)
      const response = await fetch(`/api/publish/${freshDeck.slug}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deckId: freshDeck.id,
          snapshotPresentationId: freshDeck.snapshotPresentationId,
        }),
      })
      if (
        isStaleDialogRequest(reqSessionId, reqGen) ||
        linkStillOpenTargetRef.current !== target
      ) {
        return
      }
      await applyUnpublishResponse(freshDeck, response, reqSessionId, reqGen)
    } catch (error) {
      if (isStaleDialogRequest(reqSessionId, reqGen)) return
      toast({
        title: 'Failed to unpublish',
        description: error instanceof Error ? error.message : 'Unknown error',
        variant: 'destructive',
      })
    } finally {
      if (!isStaleDialogRequest(reqSessionId, reqGen)) {
        setIsUnpublishing(false)
      }
    }
  }, [sessionId, isStaleDialogRequest, syncFormFromRecord, applyUnpublishResponse, setLinkStillOpenTarget, toast])

  const handleRetryCleanup = useCallback(async () => {
    if (!record) return
    setIsRetryingCleanup(true)
    try {
      const response = await fetch(`/api/publish/${record.slug}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ retryCleanup: true }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        throw new Error(data.error || CLEANUP_PENDING_ERROR)
      }
      if (data?.deck) setRecord(data.deck)
      const stillPending = data.snapshotDeleted !== true
      setCleanupPending(stillPending)
      if (stillPending) {
        toast({
          title: CLEANUP_PENDING_ERROR,
          description: data.cleanupError || CLEANUP_PENDING_ERROR,
          variant: 'destructive',
        })
      } else {
        toast({
          title: 'Previous copy removed',
          description: 'Old access has been removed.',
        })
      }
    } catch (error) {
      setCleanupPending(true)
      toast({
        title: CLEANUP_PENDING_ERROR,
        description: error instanceof Error ? error.message : CLEANUP_PENDING_ERROR,
        variant: 'destructive',
      })
    } finally {
      setIsRetryingCleanup(false)
    }
  }, [record, toast])

  const handleCopy = useCallback(async () => {
    if (!record) return
    const ok = await copy(publishedLink(record))
    if (!ok) {
      toast({
        title: 'Copy failed',
        description: 'Could not access the clipboard. Copy the link manually.',
        variant: 'destructive',
      })
    }
  }, [record, copy, toast])

  const formatDate = (iso: string | null) =>
    iso
      ? new Date(iso).toLocaleDateString(undefined, {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        })
      : null

  /** Concrete delta for the staleness banner, when we can compute one */
  const slideDelta = useMemo(() => {
    if (!record || currentSlideCount === null || currentSlideCount === record.slideCount) {
      return null
    }
    return `Published ${plural(record.slideCount, 'slide')} · deck now has ${currentSlideCount}`
  }, [record, currentSlideCount])

  const visibilitySelect = (
    <div className="space-y-1.5">
      <Label htmlFor="publish-visibility">Who can view</Label>
      <Select
        value={visibility}
        onValueChange={(value) => handleVisibilityChange(value as PublishVisibility)}
        disabled={busy}
      >
        <SelectTrigger id="publish-visibility" aria-describedby="publish-visibility-hint">
          <SelectValue />
        </SelectTrigger>
        <SelectContent data-studio-v4-shell={STUDIO_PUBLISH} data-studio-publish-popup={STUDIO_PUBLISH}>
          {(Object.keys(VISIBILITY_LABELS) as PublishVisibility[]).map((value) => (
            <SelectItem key={value} value={value}>
              {STUDIO_P2_PUBLISH ? audienceCopy(value)?.title : VISIBILITY_LABELS[value].label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <p id="publish-visibility-hint" className="text-xs text-muted-foreground">{(STUDIO_P2_PUBLISH ? audienceCopy(visibility)?.hint : VISIBILITY_LABELS[visibility]?.hint) ?? 'The saved access setting is not confirmed.'}</p>
    </div>
  )

  // Pre-publish form: nothing is persisted until the Publish button, so the
  // controls stay plain (no auto-save, no per-field buttons).
  const liveSettingsForm = (
    <div className="space-y-4 studio-publish-access">
      {visibilitySelect}

      {visibility === 'restricted' && (
        <div className="space-y-1.5">
          <Label htmlFor="publish-passcode">Passcode</Label>
          <div className="flex items-center gap-2">
            {STUDIO_P2_PUBLISH ? (
              <PublishPasscodeInput fieldId="publish-passcode" describedBy="publish-passcode-help" text={passcode} onText={setPasscode} locked={busy}
                placeholder={record?.hasPasscode ? 'Unchanged — type to replace' : 'Choose a passcode for viewers'} />
            ) : (
            <Input
              id="publish-passcode"
              aria-describedby={STUDIO_PUBLISH ? 'publish-passcode-help' : undefined}
              type="text"
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              placeholder={
                record?.hasPasscode ? 'Unchanged — type to replace' : 'Choose a passcode for viewers'
              }
              disabled={busy}
              autoComplete="off"
            />
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handlePasscodeSubmit}
              disabled={busy || !passcode || passcodeTooLong || (STUDIO_P2_PUBLISH && passcodeShortBy(passcode) > 0)}
              className="flex-shrink-0"
            >
              {savingField === 'passcode' ? (
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              ) : null}
              Update passcode
            </Button>
          </div>
          {passcodeTooLong && (
            <p role="alert" className="text-xs text-red-600 dark:text-red-400">
              {PASSCODE_TOO_LONG_ERROR}
            </p>
          )}
          {STUDIO_P2_PUBLISH && <PublishPasscodeCounter text={passcode} />}
          {STUDIO_PUBLISH && <p id="publish-passcode-help" className="text-xs text-muted-foreground">Use at least six characters. Apply the passcode with Update passcode.</p>}
          {pendingRestricted && (STUDIO_P2_PUBLISH ? (
            <p className="text-xs text-amber-700 dark:text-amber-400">
              The passcode lock starts once you set a passcode. Until then the deck stays {audienceCopy(record!.visibility)?.stays ?? record!.visibility}.
            </p>
          ) : (
            <p className="text-xs text-amber-700 dark:text-amber-400">
              Restricted takes effect once you set a passcode — the deck is still{' '}
              {VISIBILITY_LABELS[record!.visibility as PublishVisibility]?.label.toLowerCase() ??
                record!.visibility}
              .
            </p>
          ))}
          {!pendingRestricted && pendingPasscode && !passcodeTooLong && (
            <p className="text-xs text-amber-700 dark:text-amber-400">
              Unsaved passcode — press “Update passcode” to apply it.
            </p>
          )}
        </div>
      )}

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label htmlFor="publish-allow-pdf" className="font-normal">
            Allow PDF download
          </Label>
          <Switch
            id="publish-allow-pdf"
            checked={allowPdf}
            onCheckedChange={(next) => handleToggleDownload('pdf', next)}
            disabled={busy}
          />
        </div>
        <div className="flex items-center justify-between">
          <Label htmlFor="publish-allow-pptx" className="font-normal">
            Allow PPTX download
          </Label>
          <Switch
            id="publish-allow-pptx"
            checked={allowPptx}
            onCheckedChange={(next) => handleToggleDownload('pptx', next)}
            disabled={busy}
          />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">Sharing settings save as you change them.</p>

    </div>
  )

  /**
   * Sharing and Q&A as tabs rather than one stacked column.
   *
   * Stacked, the Q&A block pushed the dialog past the viewport and its controls
   * became unreachable — the settings existed but could not be operated. Tabs
   * bound the height instead of merely deferring the problem, and the split is
   * honest: these are two different decisions (who may see this / may it answer
   * questions) with separate routes behind them.
   *
   * Only rendered once a record exists — before publishing there is no Q&A to
   * configure, so the pre-publish form stays a single plain column.
   */
  const liveSettingsTabs = record ? (
    <Tabs defaultValue="sharing" className="w-full studio-publish-management"
      {...(STUDIO_PUBLISH ? { value: managementTab.active, onValueChange: handleManagementTabChange } : {})}>
      <TabsList className={STUDIO_SILENT_PUBLISH_ENABLED ? 'grid w-full grid-cols-2' : 'grid w-full grid-cols-3'} aria-label="Published deck settings">
        <TabsTrigger value="sharing">Sharing</TabsTrigger>
        {/* Disabled rather than hidden when the master switch is off: a tab that
            vanishes reads as a missing feature, while a dimmed one reads as a
            feature you have not switched on — which is the truth, and it points
            at the switch that turns it on. */}
        <TabsTrigger value="qa" aria-describedby={STUDIO_PUBLISH && !record.qaEnabled ? 'publish-feature-help' : undefined} disabled={!record.qaEnabled} title={!record.qaEnabled ? 'Turn on questions in Sharing to configure them' : undefined}>
          Questions
          {STUDIO_P2_PUBLISH && <PublishQuestionsBadge counts={p2Facts.questions} />}
          {STUDIO_PUBLISH && !record.qaEnabled && <span className="studio-publish-off">Off</span>}
          {record.qaEnabled && (
            <span
              aria-label="on"
              className="ml-1.5 h-1.5 w-1.5 rounded-full bg-emerald-500"
            />
          )}
        </TabsTrigger>
        {!STUDIO_SILENT_PUBLISH_ENABLED && (
          <TabsTrigger value="voice" aria-describedby={STUDIO_PUBLISH && !record.narrationEnabled ? 'publish-feature-help' : undefined} disabled={!record.narrationEnabled} title={!record.narrationEnabled ? 'Turn on narration in Sharing to choose a voice' : undefined}>
            Voice
            {STUDIO_PUBLISH && !record.narrationEnabled && <span className="studio-publish-off">Off</span>}
            {record.narrationEnabled && (
              <span
                aria-label="on"
                className="ml-1.5 h-1.5 w-1.5 rounded-full bg-emerald-500"
              />
            )}
          </TabsTrigger>
        )}
        {STUDIO_PUBLISH && <TabsTrigger value="viewer" data-studio-publish-viewer-tab="true">Viewer page</TabsTrigger>}
      </TabsList>
      {STUDIO_PUBLISH && (STUDIO_SILENT_PUBLISH_ENABLED ? !record.qaEnabled : (!record.qaEnabled || !record.narrationEnabled)) && (
        <p id="publish-feature-help" className="studio-publish-tab-hint">Turn on {STUDIO_SILENT_PUBLISH_ENABLED ? 'questions' : (!record.qaEnabled && !record.narrationEnabled ? 'questions or narration' : !record.qaEnabled ? 'questions' : 'narration')} in Sharing to open its settings.</p>
      )}
      <TabsContent value="sharing" className="mt-4 space-y-5 studio-publish-sharing"
        {...(STUDIO_PUBLISH ? {
          forceMount: retainedSettingsTab === 'sharing' ? true : undefined,
          hidden: retainedSettingsTab === 'sharing' ? true : undefined,
          inert: retainedSettingsTab === 'sharing' ? true : undefined,
          'aria-hidden': retainedSettingsTab === 'sharing' ? true : undefined,
          'data-studio-viewer-retained': retainedSettingsTab === 'sharing' ? 'true' : undefined,
        } : {})}>
        {liveSettingsForm}
        {/* The master switches sit UNDER sharing, not in a tab of their own:
            they are the decisions this dialog exists to make, and burying them
            one level down would leave the main tab describing only who can see
            the deck while what it DOES lived elsewhere. */}
        <div className="border-t border-gray-200 pt-4 dark:border-slate-700">
          <PublishSessionControls record={record} onRecordChange={setRecord} disabled={busy} />
        </div>
      </TabsContent>
      <TabsContent value="qa" className="mt-4"
        {...(STUDIO_PUBLISH ? {
          forceMount: retainedSettingsTab === 'qa' && record.qaEnabled === true ? true : undefined,
          hidden: retainedSettingsTab === 'qa' ? true : undefined,
          inert: retainedSettingsTab === 'qa' ? true : undefined,
          'aria-hidden': retainedSettingsTab === 'qa' ? true : undefined,
          'data-studio-viewer-retained': retainedSettingsTab === 'qa' ? 'true' : undefined,
        } : {})}>
        <PublishQaSettings record={record} onRecordChange={setRecord} disabled={busy} />
      </TabsContent>
      {!STUDIO_SILENT_PUBLISH_ENABLED && (
        <TabsContent value="voice" className="mt-4 studio-publish-voice">
          <NarrationVoicePicker
            sessionId={sessionId}
            slideCount={slideCount ?? null}
            slug={record.slug}
            hasBudget={Boolean(record.narrationBudgetMinutes)}
          />
          {!STUDIO_STOCK_ONLY_ENABLED && STUDIO_COMP3_FLOATING_TILE_ENABLED && (
            <PublishCompanionOptInSwitches
              deckKey={record.slug || sessionId}
              disabled={busy}
            />
          )}
        </TabsContent>
      )}
      {STUDIO_PUBLISH && <TabsContent value="viewer" className="mt-4">
        <StudioPublishViewerSummary record={record} sessionId={sessionId} isLoading={isLoading} loadError={loadError} staleness={staleness} {...(STUDIO_P2_PUBLISH ? { deckPreview } : {})} />
      </TabsContent>}
    </Tabs>
  ) : (
    liveSettingsForm
  )

  /**
   * Pass-1 failed. Shown ABOVE the live state when we still hold a record, and
   * INSTEAD of the publish form when we don't — because the form's Publish sends
   * every setting, and from an unknown state those settings are guesses that the
   * server would apply to whatever record actually exists. Either way the only
   * way forward is Retry.
   */
  const loadErrorNotice = (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-200">
      <p className="flex-1">
        <span className="font-medium">Couldn&rsquo;t load this deck&rsquo;s publish status.</span>{' '}
        {isLive
          ? 'What you see below is the last state we loaded. Publishing is paused until this loads.'
          : 'Publishing is paused until this loads — it can’t be done safely without knowing the current settings.'}
      </p>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => setReloadToken((token) => token + 1)}
        disabled={busy}
        className="flex-shrink-0"
      >
        Retry
      </Button>
    </div>
  )

  const linkStillOpenNotice = activeLinkStillOpenTarget && (
    <div
      role="alert"
      data-publish-link-still-open="true"
      className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-900 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-200"
    >
      <p className="flex-1 font-medium">{LINK_STILL_OPEN_ERROR}</p>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={handleRetryUnpublish}
        disabled={busy}
        className="flex-shrink-0"
      >
        {isUnpublishing ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : null}
        Try again
      </Button>
    </div>
  )

  const cleanupNotice = cleanupPending && record && (
    <div
      role="alert"
      data-publish-cleanup-pending="true"
      className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-900 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-200"
    >
      <p className="flex-1 font-medium">{CLEANUP_PENDING_ERROR}</p>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={handleRetryCleanup}
        disabled={busy}
        className="flex-shrink-0"
      >
        {isRetryingCleanup ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : null}
        Retry removal
      </Button>
    </div>
  )

  // Keep the source-backed four-state verdict ahead of long settings in v4.
  // A failed record read already owns the message and withholds Republish.
  const freshnessNotice = !loadError && (
    <>
      {STUDIO_PUBLISH && staleness === 'current' && (
        <p className="studio-publish-current"><Check size={13} />Published slides match the source at the last check.</p>
      )}
      {staleness === 'checking' && (
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Loader2 className="h-3 w-3 animate-spin" />
          Checking whether the published copy is up to date&hellip;
        </p>
      )}

      {staleness === 'stale' && (
        <div className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-200">
          <p className="font-medium">
            This deck has changed since you published it — republish to update the link.
          </p>
          {slideDelta && <p className="mt-0.5 opacity-90">{slideDelta}</p>}
        </div>
      )}

      {staleness === 'unknown' && (
        <p className="text-xs text-muted-foreground">
          Can&rsquo;t verify whether the published copy is up to date — republish if in
          doubt.
          {slideDelta ? ` ${slideDelta}.` : ''}
        </p>
      )}
    </>
  )

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-studio-v4-shell={STUDIO_PUBLISH} data-studio-publish={STUDIO_PUBLISH}
        portalContainer={STUDIO_PUBLISH && open && typeof document !== 'undefined' ? document.fullscreenElement : undefined}
        onCloseAutoFocus={STUDIO_PUBLISH ? event => {
          const trigger = returnFocusRef?.current
          if (!trigger?.isConnected || trigger.disabled || trigger.getAttribute('data-studio-publish-session') !== sessionId) return
          event.preventDefault()
          trigger.focus({ preventScroll: true })
        } : undefined}
        className="sm:max-w-2xl max-h-[85dvh] overflow-y-auto">
        <DialogHeader className="studio-publish-dialog-header">
          <DialogTitle className="flex items-center gap-2">
            {!STUDIO_PUBLISH && <Share2 className="h-4 w-4" />}
            {STUDIO_PUBLISH ? isLive ? 'Deck published' : 'Publish this deck' : isLive ? 'Deck published' : 'Publish deck'}
          </DialogTitle>
          <DialogDescription>
            {STUDIO_P2_PUBLISH ? dialogSubtitle({ live: isLive, title: deckTitle, slideCount: isLive ? record!.slideCount : slideCount }) : isLive
              ? STUDIO_PUBLISH && deckTitle ? `“${deckTitle}” · Anyone with access can view its frozen published copy.` : 'Anyone with access can view a frozen copy of this deck.'
              : `Share a view-only copy of ${deckTitle ? `“${deckTitle}”` : 'this deck'}${
                  slideCount ? ` (${slideCount} slides)` : ''
                } at a Deckster link.`}
          </DialogDescription>
        </DialogHeader>

        <PublishDialogBody>
        {isLoading ? (
          <div className="flex items-center justify-center py-10 studio-publish-loading" role={STUDIO_PUBLISH ? 'status' : undefined} aria-busy={STUDIO_PUBLISH ? true : undefined}>
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            {STUDIO_PUBLISH && <span><strong>Loading publish settings…</strong><small>Reading this deck's shared link and saved settings.</small></span>}
          </div>
        ) : loadError && !isLive ? (
          // Nothing loaded and nothing held: show the failure, not a form whose
          // defaults would be submitted as if they were this deck's settings.
          loadErrorNotice
        ) : STUDIO_PUBLISH && !loadError && (wizardProgress || !isLive || republishing) ? (
          <>
            {cleanupNotice}
            <PublishWizard
              sessionId={sessionId}
              deckPreview={deckPreview}
              slideCount={currentSlideCount ?? slideCount ?? null}
              record={isLive ? record : null}
              busy={busy}
              progress={wizardProgress}
              onPublish={runWizard}
              onProgressClose={() => {
                setWizardProgress(null)
                if (wizardProgress?.[0]?.status === 'done') setRepublishing(false)
              }}
              onCancel={() => {
                if (isLive) setRepublishing(false)
                else onOpenChange(false)
                setWizardProgress(null)
              }}
            />
          </>
        ) : !isLive ? (
          <>
            {cleanupNotice}
            <PublishWizard
              sessionId={sessionId}
              slideCount={currentSlideCount ?? slideCount ?? null}
              record={null}
              busy={busy}
              progress={wizardProgress}
              onPublish={runWizard}
              onCancel={() => onOpenChange(false)}
            />
          </>
        ) : republishing && record && (!STUDIO_PUBLISH || !loadError) ? (
          <>
            {cleanupNotice}
            <PublishWizard
              sessionId={sessionId}
              slideCount={currentSlideCount ?? slideCount ?? null}
              record={record}
              busy={busy}
              progress={wizardProgress}
              onPublish={runWizard}
              onCancel={() => {
                setRepublishing(false)
                setWizardProgress(null)
              }}
            />
          </>
        ) : (
          <div className="space-y-5 studio-publish-live">
            {loadError && loadErrorNotice}
            {linkStillOpenNotice}
            {cleanupNotice}

            {/* The link */}
            <div className="space-y-1.5 studio-publish-link">
              <Label>Public link</Label>
              <div className="flex items-center gap-2 studio-publish-link-actions">
                <Input readOnly value={publishedLink(record!)} aria-label="Published deck link" className="font-mono text-xs" />
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  onClick={handleCopy}
                  title="Copy link"
                  aria-label={copied ? 'Link copied' : 'Copy link'}
                  className="flex-shrink-0"
                >
                  {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  asChild
                  title="Open link"
                  aria-label="Open published link"
                  className="flex-shrink-0"
                >
                  <a href={publishedLink(record!)} target="_blank" rel="noopener noreferrer">
                    <ExternalLink className="h-4 w-4" />
                  </a>
                </Button>
                {/* Rotating mints a NEW link, so it belongs beside the link it
                    replaces — not in the footer next to Republish, where the two
                    read as interchangeable. It is also the single most
                    destructive control in this dialog: it permanently kills
                    every URL already shared (strictly worse than Unpublish,
                    which can be undone by republishing the same slug). So it
                    ARMS on the first press and only acts on an explicit confirm,
                    like Unpublish — and it wears a key, not a refresh glyph,
                    which belongs to Republish, the safe "update" action. */}
                <Button
                  type="button"
                  variant={confirmRotate ? 'secondary' : 'outline'}
                  size="icon"
                  onClick={() => {
                    setConfirmUnpublish(false) // never leave two confirms armed at once
                    setConfirmRotate((armed) => !armed)
                  }}
                  disabled={busy}
                  title="Mint a new link — the old one stops working"
                  aria-label="Mint a new link — the old one stops working"
                  aria-expanded={confirmRotate}
                  className="flex-shrink-0"
                >
                  {isRotating ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <KeyRound className="h-4 w-4" />
                  )}
                </Button>
              </div>

              {confirmRotate && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-200">
                  <p className="flex-1">
                    <span className="font-medium">Mint a new link?</span> This link stops working
                    permanently — anyone you already shared it with loses access. To publish your
                    latest slides on the SAME link, use Republish instead.
                  </p>
                  <div className="flex flex-shrink-0 items-center gap-1.5">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setConfirmRotate(false)}
                      disabled={busy}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      onClick={handleRotate}
                      disabled={busy}
                    >
                      {isRotating ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : null}
                      Mint new link
                    </Button>
                  </div>
                </div>
              )}
              <p className="text-xs text-muted-foreground">
                Published {formatDate(record!.publishedAt)}
                {record!.republishedAt ? ` · updated ${formatDate(record!.republishedAt)}` : ''}
                {record!.viewCount > 0 ? ` · ${record!.viewCount} view${record!.viewCount === 1 ? '' : 's'}` : ''}
              </p>
            </div>

            {STUDIO_PUBLISH && (
              <div className="studio-publish-features" aria-label="Published capabilities">
                <span>{record!.slideCount} slides · frozen copy</span>
                <span><Globe size={13} />{STUDIO_P2_PUBLISH ? audienceCopy(record!.visibility)?.title ?? record!.visibility : VISIBILITY_LABELS[record!.visibility as PublishVisibility]?.label ?? record!.visibility}</span>
                <span>Downloads: {[record!.allowPdf && 'PDF', record!.allowPptx && 'PowerPoint'].filter(Boolean).join(', ') || 'off'}</span>
                {STUDIO_P2_PUBLISH ? <span>{questionsFact(record!.qaEnabled, p2Facts.questions)}</span> : <span>Questions: {record!.qaEnabled ? 'on' : 'off'}</span>}
                {!STUDIO_SILENT_PUBLISH_ENABLED && (STUDIO_P2_PUBLISH ? <span>{narrationFact(record!.narrationEnabled, p2Facts.narration)}</span> : <span>Narration: {record!.narrationEnabled ? 'on' : 'off'}</span>)}
              </div>
            )}
            {STUDIO_PUBLISH && freshnessNotice}
            {liveSettingsTabs}

            {!STUDIO_PUBLISH && freshnessNotice}

            {STUDIO_PUBLISH && confirmUnpublish && (
              <div className="studio-publish-unpublish-notice" role="alert">
                <span><strong>Unpublish this deck?</strong><small>The share link stops working. You can publish it again later.</small></span>
                <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => setConfirmUnpublish(false)}>Keep published</Button>
              </div>
            )}
            <PublishManageDock onDone={() => onOpenChange(false)}>
            <DialogFooter className="sm:justify-between studio-publish-management-actions">
              {STUDIO_PUBLISH && !confirmUnpublish && <div className="studio-publish-manage-copy"><strong>Manage the published copy</strong><small>Republish updates this link with your latest slides and settings.</small></div>}
              {confirmUnpublish ? (
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  onClick={handleUnpublish}
                  disabled={busy}
                >
                  {isUnpublishing ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : null}
                  Confirm unpublish
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setConfirmRotate(false) // never leave two confirms armed at once
                    setConfirmUnpublish(true)
                  }}
                  disabled={busy}
                  className="text-red-600 hover:bg-red-50 hover:text-red-700 dark:text-red-400 dark:hover:bg-red-950"
                >
                  Unpublish
                </Button>
              )}
              {/* Primary when the published copy is out of date; still clickable
                  (a forced re-snapshot) when it isn't. It carries the refresh
                  glyph because THIS is the "update what's published" action —
                  the one Rotate used to wear while doing the opposite.
                  Gone entirely while loadError is up — the notice above owns the
                  next move (Retry), and no write should leave here until the
                  record on screen has been confirmed against the server. */}
              {!loadError && (
                <Button
                  type="button"
                  variant={isStale ? 'default' : 'outline'}
                  size="sm"
                  onClick={handleRepublishClick}
                  disabled={busy}
                  title={
                    isStale
                      ? 'Snapshot the latest version of the deck onto the same link'
                      : 'Re-snapshot the deck onto the same link'
                  }
                >
                  {isPublishing ? (
                    <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                  )}
                  Republish
                </Button>
              )}
            </DialogFooter>
            </PublishManageDock>
          </div>
        )}
        </PublishDialogBody>
      </DialogContent>
    </Dialog>
  )
}
