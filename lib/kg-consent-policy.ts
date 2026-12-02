/**
 * Authoritative Knowledge Graph consent policy registry and pure state helpers
 * (CARD-KG-STUDIO-CALLER-AND-CONSENT-UI, Part 2 — default-OFF behind
 * NEXT_PUBLIC_STUDIO_KG_CONSENT_V2_ENABLED / STUDIO_KG_CONSENT_ME_TWINS_V1_ENABLED).
 *
 * Import-safe for both client and server modules (zero Node/DB/Next imports).
 */

export const CURRENT_KG_CONSENT_VERSION = '2026-12-02-v2'

export function isStudioKgConsentV2Enabled(): boolean {
  return process.env.NEXT_PUBLIC_STUDIO_KG_CONSENT_V2_ENABLED === 'true'
}

export interface KgConsentPolicy {
  readonly version: string
  readonly title: string
  readonly summary: string
  readonly disclosures: readonly string[]
  readonly eraseScopeNotice: string
  readonly retainedUnusedNotice: string
}

export const KG_CONSENT_POLICIES: Readonly<Record<string, KgConsentPolicy>> = {
  '2026-12-02-v2': {
    version: '2026-12-02-v2',
    title: 'Knowledge Graph Cross-Session Consent (2026-12-02-v2)',
    summary:
      'Allow Deckster to store and reuse extracted entities, relationships, and source snippets from your owned research sessions across future decks.',
    disclosures: [
      'What is stored: entities, relationships, and source evidence snippets extracted from your owned research sessions.',
      'How it is used: your Knowledge Graph is consulted only while you are opted in and have accepted the current consent version (2026-12-02-v2).',
      'Pause and policy updates: pausing consent or a consent policy update stops consulting your Knowledge Graph while keeping any previously retained graph data unused — it is not erased.',
      'Erase scope: explicit deletion removes Knowledge Graph records (entities, relations, evidence, consent settings, and processing markers) stored under identifiers known for this account in owner_aliases only. Records stored under any identifier that was never recorded in owner_aliases cannot be found and are not proven erased. Uploaded files, presentations, and data held by other services are explicitly out of scope.',
    ],
    eraseScopeNotice:
      'Deletion covers Knowledge Graph records (entities, relations, evidence, consent settings, and processing markers) stored under identifiers known for this account in owner_aliases only. Records stored under any unrecorded identifier cannot be found and are not proven erased. Uploaded files, presentations, and data held by other services are explicitly out of scope.',
    retainedUnusedNotice:
      'Your Knowledge Graph is not currently consulted because the consent policy updated to version 2026-12-02-v2. Any previously retained Knowledge Graph data is kept unused — it has not been erased.',
  },
}

/**
 * Return the exact policy entry bound to `version`.
 * Fails closed (throws) if `version` has no matching entry in `KG_CONSENT_POLICIES`.
 */
export function getKgConsentPolicy(version: string = CURRENT_KG_CONSENT_VERSION): KgConsentPolicy {
  const key = typeof version === 'string' ? version.trim() : ''
  const policy = key ? KG_CONSENT_POLICIES[key] : undefined
  if (!policy || policy.version !== key) {
    throw new Error(`No Knowledge Graph consent policy is registered for version "${key || 'empty'}".`)
  }
  return policy
}

export function getCurrentKgConsentPolicy(): KgConsentPolicy {
  return getKgConsentPolicy(CURRENT_KG_CONSENT_VERSION)
}

export interface KgConsentSettingsLike {
  subscribed?: boolean | null
  cross_session_enabled?: boolean | null
  consent_version?: string | null
  current_consent_version?: string | null
  reconsent_required?: boolean | null
}

export interface KgConsentEvaluation {
  isSubscribed: boolean
  isVersionCurrent: boolean
  reconsentRequired: boolean
  canConsultGraph: boolean
}

export function evaluateKgConsentState(
  settings: KgConsentSettingsLike | null | undefined,
  currentVersion: string = CURRENT_KG_CONSENT_VERSION,
): KgConsentEvaluation {
  const isSubscribed = Boolean(settings?.subscribed && settings?.cross_session_enabled)
  const isVersionCurrent = Boolean(settings && settings.consent_version === currentVersion)
  const reconsentRequired = Boolean(
    settings?.reconsent_required === true || (isSubscribed && !isVersionCurrent),
  )
  const canConsultGraph = isSubscribed && isVersionCurrent && !reconsentRequired
  return { isSubscribed, isVersionCurrent, reconsentRequired, canConsultGraph }
}

export interface PurgeReceiptLike {
  nodes_deleted: number
  edges_deleted: number
  evidence_deleted: number
  settings_deleted: boolean
  identifiers_erased?: number | null
  limit_note?: string | null
}

export function formatPurgeReceiptMessage(result: PurgeReceiptLike): string {
  const base =
    `Deletion receipt acknowledged: ${result.nodes_deleted} entities, ${result.edges_deleted} relations, and ${result.evidence_deleted} evidence items removed. ` +
    `Settings record removed: ${result.settings_deleted ? 'yes' : 'no'}.`
  if (typeof result.limit_note === 'string' && result.limit_note.trim()) {
    return `${base} ${result.limit_note.trim()}`
  }
  return `${base} ${getCurrentKgConsentPolicy().eraseScopeNotice}`
}

export interface BackfillSessionOutcomeLike {
  session_id?: string
  completed?: boolean
  retryable?: boolean
  failure_reason?: string | null
}

export interface BackfillOutcomeLike {
  sessions_processed?: number
  sessions_completed?: number
  sessions_retryable?: number
  sessions_skipped?: number | null
  sessions_already_consolidated?: number
  entities_created?: number
  entities_merged?: number
  backfill_complete?: boolean | null
  more_batches_remain?: boolean
  results?: readonly BackfillSessionOutcomeLike[]
}

export interface BackfillSummary {
  complete: boolean
  partial: boolean
  tone: 'success' | 'neutral' | 'error'
  processed: number
  completed: number
  skipped: number
  retryable: number
  skipReasons: string[]
  text: string
}

export function summarizeBackfillOutcome(result: BackfillOutcomeLike): BackfillSummary {
  const processed = Math.max(0, Number(result.sessions_processed ?? 0))
  const completed = Math.max(0, Number(result.sessions_completed ?? 0))
  const retryable = Math.max(0, Number(result.sessions_retryable ?? 0))
  const inferredSkipped = Math.max(processed - completed - retryable, 0)
  const skipped =
    typeof result.sessions_skipped === 'number' && Number.isFinite(result.sessions_skipped)
      ? Math.max(0, result.sessions_skipped)
      : inferredSkipped
  const alreadyPresent = Math.max(0, Number(result.sessions_already_consolidated ?? 0))
  const entitiesCreated = Math.max(0, Number(result.entities_created ?? 0))
  const entitiesMerged = Math.max(0, Number(result.entities_merged ?? 0))
  const moreBatchesRemain = Boolean(result.more_batches_remain)

  const complete =
    result.backfill_complete === false
      ? false
      : skipped === 0 && retryable === 0 && !moreBatchesRemain && completed === processed
  const partial = !complete

  const skipReasons = Array.from(
    new Set(
      (result.results ?? [])
        .filter((item) => !item.completed && !item.retryable && typeof item.failure_reason === 'string' && item.failure_reason.trim())
        .map((item) => String(item.failure_reason).trim()),
    ),
  )

  const parts: string[] = [`${completed} completed`]
  if (skipped > 0) parts.push(`${skipped} skipped`)
  if (retryable > 0) parts.push(`${retryable} ${retryable === 1 ? 'needs' : 'need'} another attempt`)

  const prefix = partial
    ? `Partial import (${processed} session ${processed === 1 ? 'ID' : 'IDs'} processed): ${parts.join(', ')}.`
    : `Imported ${processed} session ${processed === 1 ? 'ID' : 'IDs'}: ${parts.join(', ')}.`
  const reasonsNote = skipReasons.length > 0 ? ` Skip reasons: ${skipReasons.join(', ')}.` : ''
  const entityNote = ` ${entitiesCreated} new ${entitiesCreated === 1 ? 'entity' : 'entities'} and ${entitiesMerged} reinforced.`
  const alreadyNote =
    alreadyPresent > 0
      ? ` ${alreadyPresent} ${alreadyPresent === 1 ? 'was' : 'were'} already in your graph.`
      : ''
  const cursorNote = moreBatchesRemain
    ? ' More eligible sessions remain according to the returned cursor. You can run Import past sessions again.'
    : ''

  return {
    complete,
    partial,
    tone: skipped > 0 ? 'error' : partial ? 'neutral' : 'success',
    processed,
    completed,
    skipped,
    retryable,
    skipReasons,
    text: `${prefix}${reasonsNote}${entityNote}${alreadyNote}${cursorNote}`,
  }
}
