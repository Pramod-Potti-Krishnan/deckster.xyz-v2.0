"use client"

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  FileText,
  Layers,
  Loader2,
  RefreshCw,
} from 'lucide-react'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import type { SerializedPublishedDeck } from '@/lib/publish/serialize'

export type SourceEffectiveState = 'off' | 'on_after_rebuild' | 'on'

export interface QaSource {
  sourceRef: string
  sourceKind: 'deck' | 'document' | string
  sourceLabel: string | null
  uploadedAt?: string | null
  shortId?: string | null
  chunkCount: number
  allowedForQa: boolean
  effectiveState?: SourceEffectiveState
  available?: boolean
  canTurnOn?: boolean
  canTurnOff?: boolean
}

export interface UnavailableQaSource {
  sourceRef: string | null
  sourceKind: 'document' | string
  sourceLabel: string
  uploadedAt: string | null
  shortId: string | null
  chunkCount: number
  allowedForQa: boolean
  effectiveState: SourceEffectiveState
  available: false
  reason: string
  canTurnOn: false
  canTurnOff: boolean
}

interface PublishQaSettingsProps {
  record: SerializedPublishedDeck
  onRecordChange: (record: SerializedPublishedDeck) => void
  disabled?: boolean
}

const FILE_CONSENT_WARNING =
  'Anyone with the link can get answers from anything in this file, even details that aren’t on the slides.'

const TONE_PRESETS: { value: string; label: string; hint: string }[] = [
  { value: 'professional', label: 'Professional', hint: 'Clear and businesslike.' },
  { value: 'friendly', label: 'Friendly', hint: 'Warm and conversational, still precise.' },
  { value: 'concise', label: 'Concise', hint: 'One or two sentences wherever possible.' },
  { value: 'technical', label: 'Technical', hint: 'Keeps technical terms rather than simplifying.' },
]

const VISITOR_LIMIT_PRESETS: {
  value: string
  label: string
  burst: number
  daily: number
  hint: string
}[] = [
  {
    value: 'strict',
    label: 'Strict — 5 every 5 minutes',
    burst: 5,
    daily: 20,
    hint: 'For a deck shared with a small named audience.',
  },
  {
    value: 'standard',
    label: 'Standard — 10 every 5 minutes',
    burst: 10,
    daily: 40,
    hint: 'Comfortable for a reader working through the deck.',
  },
  {
    value: 'generous',
    label: 'Generous — 20 every 5 minutes',
    burst: 20,
    daily: 100,
    hint: 'For a deck you expect people to interrogate properly.',
  },
  {
    value: 'event',
    label: 'Live event — 40 every 5 minutes',
    burst: 40,
    daily: 200,
    hint: 'For a room asking questions at once. Watch the daily cap below.',
  },
]

function matchVisitorPreset(burst: number, daily: number): string {
  const found = VISITOR_LIMIT_PRESETS.find((p) => p.burst === burst && p.daily === daily)
  return found?.value ?? 'custom'
}

function isLegacyStatusValue(status: string): boolean {
  return status === 'ready' || status === 'partial' || status === 'slides_ready'
}

function formatUploadDate(iso: string | null | undefined): string | null {
  if (!iso) return null
  const parsed = new Date(iso)
  if (Number.isNaN(parsed.getTime())) return null
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

function stateLabel(
  allowedForQa: boolean,
  effectiveState: SourceEffectiveState | undefined,
  corpusStatus: string
): 'Off' | 'On after rebuild' | 'On' {
  if (!allowedForQa) return 'Off'
  if (effectiveState === 'on' && corpusStatus === 'consent_ready') return 'On'
  return 'On after rebuild'
}

function unavailableReasonCopy(reason: string): string {
  switch (reason) {
    case 'not_ready':
      return 'Still processing'
    case 'unsupported':
      return 'Format not supported for Q&A'
    case 'removed':
      return 'Upload no longer available'
    case 'inventory_unavailable':
      return 'Could not verify upload right now'
    case 'ambiguous':
      return 'Ownership could not be verified'
    default:
      return 'Not verified for Q&A'
  }
}

/** How long a build may run before we offer a way out of it. */
const BUILD_STALL_MS = 90_000

function CorpusStatusRow({
  status,
  qaAutoAnswer,
  rebuilding,
  legacyAutoAnswer,
  onLegacyAutoAnswerChange,
  onRebuild,
  disabled,
}: {
  status: string
  qaAutoAnswer: boolean
  rebuilding: boolean
  legacyAutoAnswer: boolean
  onLegacyAutoAnswerChange: (next: boolean) => void
  onRebuild: (options?: { legacyAutoAnswer?: boolean }) => void
  disabled: boolean
}) {
  const [stalled, setStalled] = useState(false)

  useEffect(() => {
    if (status !== 'building') {
      setStalled(false)
      return
    }
    const timer = setTimeout(() => setStalled(true), BUILD_STALL_MS)
    return () => clearTimeout(timer)
  }, [status])

  if (status === 'consent_ready') {
    return (
      <div className="space-y-1.5 studio-publish-corpus">
        <p className="flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="h-3.5 w-3.5 flex-shrink-0" />
          {qaAutoAnswer
            ? 'Ready to answer questions from your selected slides and files.'
            : 'Answer index ready. Automatic answers are off, so questions go to you.'}
        </p>
        <button
          type="button"
          onClick={() => onRebuild()}
          disabled={disabled || rebuilding}
          className="inline-flex items-center gap-1.5 text-xs text-slate-600 underline underline-offset-2 transition-colors hover:text-slate-900 disabled:opacity-50 dark:text-slate-400 dark:hover:text-slate-100"
        >
          <RefreshCw className={`h-3 w-3 ${rebuilding ? 'animate-spin' : ''}`} />
          {rebuilding ? 'Rebuilding…' : 'Rebuild now'}
        </button>
      </div>
    )
  }

  if (status === 'building') {
    return (
      <div className="studio-publish-corpus space-y-1 text-xs text-slate-600 dark:text-slate-400">
        <p className="flex items-center gap-1.5">
          <Loader2 className="h-3.5 w-3.5 flex-shrink-0 animate-spin" />
          Preparing this deck&apos;s content — questions asked meanwhile go to you.
        </p>
        {stalled && (
          <button
            type="button"
            onClick={() => onRebuild()}
            disabled={disabled || rebuilding}
            className="inline-flex items-center gap-1.5 underline underline-offset-2 disabled:opacity-50"
          >
            <RefreshCw className={`h-3 w-3 ${rebuilding ? 'animate-spin' : ''}`} />
            Taking too long? Start again
          </button>
        )}
      </div>
    )
  }

  if (status === 'needs_rebuild') {
    return (
      <div
        className="studio-publish-corpus flex items-start gap-1.5 rounded-md bg-amber-50 px-2.5 py-2 text-xs text-amber-800 dark:bg-amber-950 dark:text-amber-300"
        data-qa-corpus-status="needs_rebuild"
      >
        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
        <div className="space-y-1.5">
          <p className="font-medium">Questions go to you until you rebuild</p>
          <button
            type="button"
            onClick={() => onRebuild()}
            disabled={disabled || rebuilding}
            className="inline-flex items-center gap-1.5 rounded border border-amber-300 px-2 py-1 font-medium transition-colors hover:bg-amber-100 disabled:opacity-50 dark:border-amber-800 dark:hover:bg-amber-900"
          >
            <RefreshCw className={`h-3 w-3 ${rebuilding ? 'animate-spin' : ''}`} />
            {rebuilding ? 'Starting…' : 'Rebuild now'}
          </button>
        </div>
      </div>
    )
  }

  const isLegacy = isLegacyStatusValue(status)

  return (
    <div className="studio-publish-corpus flex items-start gap-1.5 rounded-md bg-amber-50 px-2.5 py-2 text-xs text-amber-800 dark:bg-amber-950 dark:text-amber-300">
      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
      <div className="space-y-2">
        <p>
          {status === 'failed'
            ? "This deck's content could not be prepared, so questions are being collected for you rather than answered."
            : isLegacy
              ? 'This deck uses an older index. Questions go to you until you rebuild with your current slide and file permissions.'
              : "Questions go to you until this deck's content is prepared."}
        </p>
        {isLegacy && (
          <label
            htmlFor="publish-qa-legacy-auto"
            className="flex items-center gap-2 text-xs font-normal text-amber-900 dark:text-amber-200"
          >
            <input
              id="publish-qa-legacy-auto"
              type="checkbox"
              checked={legacyAutoAnswer}
              onChange={(e) => onLegacyAutoAnswerChange(e.target.checked)}
              disabled={disabled || rebuilding}
              className="h-3.5 w-3.5 rounded border-amber-400"
            />
            <span>Answer automatically after rebuild</span>
          </label>
        )}
        <button
          type="button"
          onClick={() => onRebuild(isLegacy ? { legacyAutoAnswer } : undefined)}
          disabled={disabled || rebuilding}
          className="inline-flex items-center gap-1.5 rounded border border-amber-300 px-2 py-1 font-medium transition-colors hover:bg-amber-100 disabled:opacity-50 dark:border-amber-800 dark:hover:bg-amber-900"
        >
          <RefreshCw className={`h-3 w-3 ${rebuilding ? 'animate-spin' : ''}`} />
          {rebuilding ? 'Starting…' : isLegacy ? 'Rebuild now' : 'Prepare now'}
        </button>
      </div>
    </div>
  )
}

export function PublishQaSettings({
  record,
  onRecordChange,
  disabled = false,
}: PublishQaSettingsProps) {
  const [saving, setSaving] = useState<string | null>(null)
  const [savingSourceRef, setSavingSourceRef] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [sources, setSources] = useState<QaSource[] | null>(null)
  const [unavailableSources, setUnavailableSources] = useState<UnavailableQaSource[]>([])
  const [inventoryAvailable, setInventoryAvailable] = useState(true)
  const [sourcesLoadError, setSourcesLoadError] = useState(false)
  const [deckVersion, setDeckVersion] = useState<number | null>(
    typeof record.version === 'number' ? record.version : null
  )
  const [sourcesOpen, setSourcesOpen] = useState(false)
  const [corpusStatus, setCorpusStatus] = useState(record.qaCorpusStatus)
  const [rebuilding, setRebuilding] = useState(false)
  // Unchecked by default when enabling questions or rebuilding a legacy deck.
  const [enableAutoAnswer, setEnableAutoAnswer] = useState(false)
  const [legacyAutoAnswer, setLegacyAutoAnswer] = useState(false)
  const recordRef = useRef(record)
  recordRef.current = record
  const onRecordChangeRef = useRef(onRecordChange)
  onRecordChangeRef.current = onRecordChange

  const patch = useCallback(
    async (field: string, body: Record<string, unknown>) => {
      setSaving(field)
      setError(null)
      try {
        const response = await fetch(`/api/publish/${record.slug}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        })
        const data = await response.json().catch(() => ({}))
        if (!response.ok) throw new Error(data.error || 'Could not save that setting')
        if (data.deck) {
          const nextDeck = data.deck as SerializedPublishedDeck
          if (typeof nextDeck.version === 'number') setDeckVersion(nextDeck.version)
          onRecordChange(nextDeck)
          setCorpusStatus(nextDeck.qaCorpusStatus)
          if (!nextDeck.qaEnabled) {
            setEnableAutoAnswer(false)
          }
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not save that setting')
      } finally {
        setSaving(null)
      }
    },
    [record.slug, onRecordChange]
  )

  useEffect(() => {
    setCorpusStatus(record.qaCorpusStatus)
  }, [record.qaCorpusStatus])

  useEffect(() => {
    if (typeof record.version === 'number') {
      setDeckVersion(record.version)
    }
  }, [record.version])

  useEffect(() => {
    if (!record.qaEnabled) {
      setEnableAutoAnswer(false)
    }
  }, [record.qaEnabled])

  const loadSources = useCallback(async () => {
    setSourcesLoadError(false)
    try {
      const response = await fetch(`/api/publish/${record.slug}/qa-sources`)
      if (!response.ok) {
        setSourcesLoadError(true)
        setInventoryAvailable(false)
        return
      }
      const data = await response.json()
      const nextSources = ((data?.sources ?? []) as QaSource[]).filter((row) => {
        const kind = (row.sourceKind || '').trim().toLowerCase()
        return kind === 'deck' || kind === 'document'
      })
      setSources(nextSources)
      setUnavailableSources((data?.unavailableSources ?? []) as UnavailableQaSource[])
      setInventoryAvailable(data?.inventoryAvailable !== false)
      if (typeof data?.deckVersion === 'number') setDeckVersion(data.deckVersion)
      if (typeof data?.corpusStatus === 'string') setCorpusStatus(data.corpusStatus)
      const currentRecord = recordRef.current
      const nextRecord: SerializedPublishedDeck = {
        ...currentRecord,
        ...(typeof data?.deckVersion === 'number' ? { version: data.deckVersion } : {}),
        ...(typeof data?.corpusStatus === 'string' ? { qaCorpusStatus: data.corpusStatus } : {}),
        ...(typeof data?.qaAutoAnswer === 'boolean' ? { qaAutoAnswer: data.qaAutoAnswer } : {}),
      }
      if (
        nextRecord.version !== currentRecord.version ||
        nextRecord.qaCorpusStatus !== currentRecord.qaCorpusStatus ||
        nextRecord.qaAutoAnswer !== currentRecord.qaAutoAnswer
      ) {
        onRecordChangeRef.current(nextRecord)
      }
    } catch {
      setSourcesLoadError(true)
      setInventoryAvailable(false)
    }
  }, [record.slug])

  // Poll ONLY while a build is in progress. Never self-heal on needs_rebuild or legacy decks.
  useEffect(() => {
    if (corpusStatus !== 'building') return
    let cancelled = false
    const timer = setInterval(async () => {
      try {
        const response = await fetch(`/api/publish/${record.slug}/qa-corpus`)
        if (!response.ok) return
        const data = await response.json()
        if (cancelled) return
        if (typeof data?.deckVersion === 'number') setDeckVersion(data.deckVersion)
        if (data?.status && data.status !== 'building') {
          setCorpusStatus(data.status)
          setRebuilding(false)
          onRecordChange({
            ...record,
            qaCorpusStatus: data.status,
            ...(typeof data.deckVersion === 'number' ? { version: data.deckVersion } : {}),
            ...(typeof data.qaAutoAnswer === 'boolean' ? { qaAutoAnswer: data.qaAutoAnswer } : {}),
          })
          if (sourcesOpen) {
            void loadSources()
          } else {
            setSources(null)
            setUnavailableSources([])
            setSourcesLoadError(false)
          }
        }
      } catch {
        // Transient; the next tick tries again.
      }
    }, 4000)
    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [corpusStatus, record, onRecordChange, sourcesOpen, loadSources])

  const rebuildCorpus = useCallback(
    async (options?: { legacyAutoAnswer?: boolean }) => {
      if (savingSourceRef !== null) return
      setRebuilding(true)
      setError(null)
      try {
        const payload =
          options && typeof options.legacyAutoAnswer === 'boolean'
            ? { qaAutoAnswer: options.legacyAutoAnswer }
            : {}
        const response = await fetch(`/api/publish/${record.slug}/qa-corpus`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        })
        const data = await response.json().catch(() => ({}))
        if (!response.ok) throw new Error(data.error || 'Could not start the rebuild')
        setCorpusStatus('building')
        if (typeof data?.deckVersion === 'number') setDeckVersion(data.deckVersion)
        onRecordChange({
          ...record,
          qaCorpusStatus: 'building',
          ...(typeof data?.deckVersion === 'number' ? { version: data.deckVersion } : {}),
          ...(typeof data?.qaAutoAnswer === 'boolean' ? { qaAutoAnswer: data.qaAutoAnswer } : {}),
        })
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not start the rebuild')
      } finally {
        setRebuilding(false)
      }
    },
    [record, onRecordChange, savingSourceRef]
  )

  useEffect(() => {
    if (sourcesOpen && sources === null && !sourcesLoadError) void loadSources()
  }, [sourcesOpen, sources, sourcesLoadError, loadSources])

  const toggleSource = useCallback(
    async (
      source: { sourceRef: string; sourceKind: string; allowedForQa: boolean },
      next: boolean
    ) => {
      if (savingSourceRef !== null || saving !== null) return
      if (deckVersion === null) {
        setError('Still loading deck version. Please try again.')
        await loadSources()
        return
      }

      setSavingSourceRef(source.sourceRef)
      setError(null)
      setSources((current) =>
        (current ?? []).map((row) =>
          row.sourceRef === source.sourceRef
            ? { ...row, allowedForQa: next, effectiveState: next ? 'on_after_rebuild' : 'off' }
            : row
        )
      )
      setUnavailableSources((current) =>
        current.map((row) =>
          row.sourceRef === source.sourceRef
            ? { ...row, allowedForQa: next, effectiveState: next ? 'on_after_rebuild' : 'off' }
            : row
        )
      )

      try {
        const response = await fetch(`/api/publish/${record.slug}/qa-sources`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sourceRef: source.sourceRef,
            sourceKind: source.sourceKind,
            allowedForQa: next,
            expectedVersion: deckVersion,
          }),
        })
        const data = await response.json().catch(() => ({}))
        if (response.status === 409) {
          setError(data.error || 'Settings changed in another tab. Reloading latest state.')
          await loadSources()
          return
        }
        if (!response.ok) {
          throw new Error(data.error || 'Could not update that source')
        }

        // Discard cached Ready immediately: every enabled source is now
        // waiting on a rebuild and questions go to the owner until rebuilt.
        const nextStatus = typeof data.corpusStatus === 'string' ? data.corpusStatus : 'needs_rebuild'
        if (typeof data.deckVersion === 'number') setDeckVersion(data.deckVersion)
        setCorpusStatus(nextStatus)
        onRecordChange({
          ...record,
          qaCorpusStatus: nextStatus,
          ...(typeof data.deckVersion === 'number' ? { version: data.deckVersion } : {}),
          ...(typeof data.qaAutoAnswer === 'boolean' ? { qaAutoAnswer: data.qaAutoAnswer } : {}),
        })
        setSources((current) =>
          (current ?? []).map((row) => {
            const allowed = row.sourceRef === source.sourceRef ? next : row.allowedForQa
            return {
              ...row,
              allowedForQa: allowed,
              effectiveState: allowed ? 'on_after_rebuild' : 'off',
            }
          })
        )
        setUnavailableSources((current) =>
          current.map((row) => {
            const allowed = row.sourceRef === source.sourceRef ? next : row.allowedForQa
            return {
              ...row,
              allowedForQa: allowed,
              effectiveState: allowed ? 'on_after_rebuild' : 'off',
            }
          })
        )
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not update that source')
        await loadSources()
      } finally {
        setSavingSourceRef(null)
      }
    },
    [record, onRecordChange, deckVersion, savingSourceRef, saving, loadSources]
  )

  const sourceSaving = savingSourceRef !== null
  const busy = disabled || saving !== null || sourceSaving
  const documentSources = (sources ?? []).filter(
    (row) => row.sourceKind.trim().toLowerCase() === 'document'
  )
  const slideSources = (sources ?? []).filter(
    (row) => row.sourceKind.trim().toLowerCase() === 'deck'
  )

  return (
    <div className="space-y-4 studio-publish-qa">
      {process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' && saving && (
        <p role="status" className="studio-publish-saving">
          <Loader2 size={12} className="animate-spin" />
          Saving question settings…
        </p>
      )}
      <div className="flex items-start justify-between gap-3 studio-publish-qa-master">
        <div className="space-y-0.5">
          <Label htmlFor="publish-qa-enabled" className="font-normal">
            Answer questions from viewers
          </Label>
          <p className="text-xs text-muted-foreground">
            Viewers can ask about this deck. Choose which slides and supporting files may answer;
            anything else is passed to you.
          </p>
        </div>
        <Switch
          id="publish-qa-enabled"
          checked={record.qaEnabled}
          onCheckedChange={(next) =>
            patch('qaEnabled', {
              qaEnabled: next,
              qaAutoAnswer: next ? enableAutoAnswer : false,
            })
          }
          disabled={busy}
          className="mt-0.5 flex-shrink-0"
        />
      </div>

      {!record.qaEnabled && (
        <div className="ml-4 border-l border-gray-200 pl-3 dark:border-slate-700">
          <label
            htmlFor="publish-qa-enable-auto"
            className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300"
          >
            <input
              id="publish-qa-enable-auto"
              type="checkbox"
              checked={enableAutoAnswer}
              onChange={(e) => setEnableAutoAnswer(e.target.checked)}
              disabled={busy}
              className="h-3.5 w-3.5 rounded border-gray-300"
            />
            <span>Answer automatically when turned on</span>
          </label>
        </div>
      )}

      {record.qaEnabled && (
        <>
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-0.5">
              <Label htmlFor="publish-qa-auto-settings" className="font-normal">
                Answer automatically
              </Label>
              <p className="text-xs text-muted-foreground">
                {record.qaAutoAnswer
                  ? 'Grounded answers go out immediately; everything else comes to you.'
                  : 'Automatic answers are off — every question waits for you.'}
              </p>
            </div>
            <Switch
              id="publish-qa-auto-settings"
              checked={record.qaAutoAnswer}
              onCheckedChange={(next) => patch('qaAutoAnswer', { qaAutoAnswer: next })}
              disabled={busy}
              className="mt-0.5 flex-shrink-0"
            />
          </div>

          <CorpusStatusRow
            status={corpusStatus}
            qaAutoAnswer={record.qaAutoAnswer}
            rebuilding={rebuilding}
            legacyAutoAnswer={legacyAutoAnswer}
            onLegacyAutoAnswerChange={setLegacyAutoAnswer}
            onRebuild={rebuildCorpus}
            disabled={busy}
          />

          <div className="space-y-1.5">
            <Label htmlFor="publish-qa-tone">Answer style</Label>
            <Select
              value={record.qaTonePreset}
              onValueChange={(value) => patch('qaTonePreset', { qaTonePreset: value })}
              disabled={busy}
            >
              <SelectTrigger id="publish-qa-tone">
                <SelectValue />
              </SelectTrigger>
              <SelectContent
                data-studio-v4-shell={process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true'}
                data-studio-publish-popup={process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true'}
              >
                {TONE_PRESETS.map((preset) => (
                  <SelectItem key={preset.value} value={preset.value}>
                    {preset.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              {TONE_PRESETS.find((preset) => preset.value === record.qaTonePreset)?.hint}{' '}
              Style only — it never changes what the answer is willing to say.
            </p>
          </div>

          <div className="flex items-center justify-between gap-3">
            <div className="space-y-0.5">
              <Label htmlFor="publish-qa-cite-web" className="font-normal">
                Name public web sources
              </Label>
              <p className="text-xs text-muted-foreground">
                Applies only to public web links in approved FAQs. Supporting files are never named
                to visitors.
              </p>
            </div>
            <Switch
              id="publish-qa-cite-web"
              checked={record.qaCiteWebSources}
              onCheckedChange={(next) => patch('qaCiteWebSources', { qaCiteWebSources: next })}
              disabled={busy}
              className="flex-shrink-0"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="publish-qa-visitor-rate">How often one visitor can ask</Label>
            <Select
              value={matchVisitorPreset(record.qaVisitorBurstLimit, record.qaVisitorDailyLimit)}
              onValueChange={(next) => {
                const preset = VISITOR_LIMIT_PRESETS.find((p) => p.value === next)
                if (!preset) return
                void patch('qaVisitorRate', {
                  qaVisitorBurstLimit: preset.burst,
                  qaVisitorDailyLimit: preset.daily,
                })
              }}
              disabled={busy}
            >
              <SelectTrigger id="publish-qa-visitor-rate">
                <SelectValue />
              </SelectTrigger>
              <SelectContent
                data-studio-v4-shell={process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true'}
                data-studio-publish-popup={process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true'}
              >
                {VISITOR_LIMIT_PRESETS.map((preset) => (
                  <SelectItem key={preset.value} value={preset.value}>
                    {preset.label}
                  </SelectItem>
                ))}
                {matchVisitorPreset(record.qaVisitorBurstLimit, record.qaVisitorDailyLimit) ===
                  'custom' && (
                  <SelectItem value="custom" disabled>
                    Custom — {record.qaVisitorBurstLimit} every 5 minutes
                  </SelectItem>
                )}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              {VISITOR_LIMIT_PRESETS.find(
                (p) =>
                  p.value ===
                  matchVisitorPreset(record.qaVisitorBurstLimit, record.qaVisitorDailyLimit)
              )?.hint ?? 'Set through the API.'}{' '}
              Also {record.qaVisitorDailyLimit} per day each. You are exempt on your own deck, so
              you can test it freely.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 studio-publish-qa-caps">
            <div className="space-y-1.5">
              <Label htmlFor="publish-qa-daily">Questions per day</Label>
              <Input
                id="publish-qa-daily"
                type="number"
                min={0}
                max={1000}
                defaultValue={record.qaDailyCap}
                onBlur={(e) => {
                  const value = Number(e.target.value)
                  if (Number.isFinite(value) && value !== record.qaDailyCap) {
                    void patch('qaDailyCap', { qaDailyCap: value })
                  }
                }}
                disabled={busy}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="publish-qa-monthly">Per month</Label>
              <Input
                id="publish-qa-monthly"
                type="number"
                min={0}
                max={20000}
                defaultValue={record.qaMonthlyCap}
                onBlur={(e) => {
                  const value = Number(e.target.value)
                  if (Number.isFinite(value) && value !== record.qaMonthlyCap) {
                    void patch('qaMonthlyCap', { qaMonthlyCap: value })
                  }
                }}
                disabled={busy}
              />
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            Answering uses your plan allowance. These caps are the ceiling on what this deck can
            spend.
          </p>

          <div className="rounded-md border border-gray-200 dark:border-slate-700 studio-publish-sources">
            <button
              type="button"
              onClick={() => {
                setSourcesOpen((value) => {
                  if (!value) setSourcesLoadError(false)
                  return !value
                })
              }}
              className="flex w-full items-center justify-between px-3 py-2 text-sm text-slate-800 dark:text-slate-200"
              aria-expanded={sourcesOpen}
            >
              <span>What it can answer from</span>
              <ChevronDown
                className={`h-4 w-4 text-slate-400 transition-transform ${sourcesOpen ? 'rotate-180' : ''}`}
              />
            </button>

            {sourcesOpen && (
              <div className="space-y-4 border-t border-gray-100 px-3 py-3 dark:border-slate-700">
                {sources === null ? (
                  sourcesLoadError ? (
                    <div className="flex items-start gap-1.5 rounded bg-amber-50 px-2 py-1.5 text-xs text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
                      <span>Could not load supporting files and slides right now.</span>
                    </div>
                  ) : (
                    <p className="flex items-center gap-2 text-xs text-muted-foreground">
                      <Loader2 className="h-3 w-3 animate-spin" /> Loading…
                    </p>
                  )
                ) : (
                  <>
                    {/* Supporting files: one switch per eligible file, NO bulk enable */}
                    <div className="space-y-2.5">
                      <p className="text-xs font-medium text-slate-700 dark:text-slate-200">
                        Supporting files
                      </p>

                      {!inventoryAvailable && (
                        <div className="flex items-start gap-1.5 rounded bg-amber-50 px-2 py-1.5 text-xs text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
                          <span>
                            Supporting files could not be verified right now. Saved choices are
                            preserved — you can still turn files off, and turning new files on is
                            paused until the list loads.
                          </span>
                        </div>
                      )}

                      {documentSources.length === 0 && unavailableSources.length === 0 ? (
                        inventoryAvailable && !sourcesLoadError ? (
                          <p className="text-xs text-muted-foreground">
                            No supporting files uploaded for this deck.
                          </p>
                        ) : null
                      ) : (
                        <div className="space-y-2.5">
                          {documentSources.map((source) => {
                            const statusText = stateLabel(
                              source.allowedForQa,
                              source.effectiveState,
                              corpusStatus
                            )
                            const dateStr = formatUploadDate(source.uploadedAt)
                            const metaLine = [
                              dateStr,
                              source.shortId ? `ID ${source.shortId}` : null,
                              source.chunkCount > 0 ? `${source.chunkCount} sections` : null,
                            ]
                              .filter(Boolean)
                              .join(' · ')
                            const rowDisabled =
                              busy ||
                              (!source.allowedForQa && source.canTurnOn === false)

                            return (
                              <div
                                key={source.sourceRef}
                                className="rounded-md border border-gray-100 p-2.5 dark:border-slate-700/80"
                                data-qa-source-ref={source.sourceRef}
                                data-qa-source-state={statusText}
                              >
                                <div className="flex items-start justify-between gap-3">
                                  <div className="min-w-0 flex-1 space-y-1">
                                    <div className="flex items-center gap-2">
                                      <FileText className="h-3.5 w-3.5 flex-shrink-0 text-slate-400" />
                                      <span className="truncate text-xs font-medium text-slate-800 dark:text-slate-200">
                                        {source.sourceLabel || source.sourceRef}
                                      </span>
                                      <span
                                        className={`inline-flex flex-shrink-0 items-center rounded px-1.5 py-0.5 text-[10px] font-medium ${
                                          statusText === 'On'
                                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                                            : statusText === 'On after rebuild'
                                              ? 'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300'
                                              : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                                        }`}
                                      >
                                        {statusText}
                                      </span>
                                    </div>
                                    {metaLine && (
                                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                        {metaLine}
                                      </p>
                                    )}
                                    <p className="text-[11px] leading-snug text-muted-foreground">
                                      {FILE_CONSENT_WARNING}
                                    </p>
                                  </div>
                                  <Switch
                                    aria-label={`Use ${source.sourceLabel || source.sourceRef} to answer viewer questions`}
                                    checked={source.allowedForQa}
                                    onCheckedChange={(next) => void toggleSource(source, next)}
                                    disabled={rowDisabled}
                                    className="mt-0.5 flex-shrink-0"
                                  />
                                </div>
                              </div>
                            )
                          })}

                          {unavailableSources.map((item, idx) => {
                            const dateStr = formatUploadDate(item.uploadedAt)
                            const metaLine = [
                              dateStr,
                              item.shortId ? `ID ${item.shortId}` : null,
                              unavailableReasonCopy(item.reason),
                            ]
                              .filter(Boolean)
                              .join(' · ')
                            const statusText = item.sourceRef
                              ? stateLabel(item.allowedForQa, item.effectiveState, corpusStatus)
                              : null

                            return (
                              <div
                                key={item.sourceRef ?? `unavailable-${idx}-${item.sourceLabel}`}
                                className="rounded-md border border-dashed border-gray-200 bg-slate-50/70 p-2.5 dark:border-slate-700 dark:bg-slate-900/40"
                                data-qa-source-unavailable="true"
                              >
                                <div className="flex items-start justify-between gap-3">
                                  <div className="min-w-0 flex-1 space-y-0.5">
                                    <div className="flex items-center gap-2">
                                      <FileText className="h-3.5 w-3.5 flex-shrink-0 text-slate-400" />
                                      <span className="truncate text-xs text-slate-600 dark:text-slate-400">
                                        {item.sourceLabel}
                                      </span>
                                      <span className="inline-flex flex-shrink-0 items-center rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                                        Unavailable
                                      </span>
                                      {statusText && item.allowedForQa && (
                                        <span className="inline-flex flex-shrink-0 items-center rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:bg-amber-950 dark:text-amber-300">
                                          {statusText}
                                        </span>
                                      )}
                                    </div>
                                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                      {metaLine}
                                    </p>
                                  </div>
                                  {item.sourceRef && item.canTurnOff && item.allowedForQa && (
                                    <Switch
                                      aria-label={`Turn off ${item.sourceLabel}`}
                                      checked={true}
                                      onCheckedChange={(next) => {
                                        if (!next && item.sourceRef) {
                                          void toggleSource(
                                            {
                                              sourceRef: item.sourceRef,
                                              sourceKind: 'document',
                                              allowedForQa: true,
                                            },
                                            false
                                          )
                                        }
                                      }}
                                      disabled={busy}
                                      className="mt-0.5 flex-shrink-0"
                                    />
                                  )}
                                </div>
                              </div>
                            )
                          })}
                        </div>
                      )}
                    </div>

                    {/* Published slides */}
                    <div className="space-y-2 border-t border-gray-100 pt-3 dark:border-slate-700">
                      <p className="text-xs font-medium text-slate-700 dark:text-slate-200">
                        Published slides
                      </p>
                      {slideSources.length === 0 ? (
                        <p className="text-xs text-muted-foreground">
                          Slides are included by default once built. Rebuild the deck to list
                          individual slide controls.
                        </p>
                      ) : (
                        <div className="space-y-1.5">
                          {slideSources.map((source) => (
                            <div
                              key={source.sourceRef}
                              className="flex items-center justify-between gap-2"
                            >
                              <div className="flex min-w-0 items-center gap-2">
                                <Layers className="h-3.5 w-3.5 flex-shrink-0 text-slate-400" />
                                <span className="truncate text-xs text-slate-700 dark:text-slate-300">
                                  {source.sourceLabel || source.sourceRef}
                                </span>
                              </div>
                              <Switch
                                aria-label={`Use ${source.sourceLabel || source.sourceRef} to answer viewer questions`}
                                checked={source.allowedForQa}
                                onCheckedChange={(next) => void toggleSource(source, next)}
                                disabled={busy}
                                className="flex-shrink-0"
                              />
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </>
      )}

      {error && (
        <p className="text-xs text-red-600 dark:text-red-400" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
