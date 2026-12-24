// F-N5 (CA2-228 / AV-G5): Stock + own companions list with ONE persistent primary companion.
// Pure, import-free, zero-console, framework-agnostic contract module.
// Strictly default-OFF behind NEXT_PUBLIC_STUDIO_AVATAR_PRIMARY_COMPANION_ENABLED === 'true'
// (paired with NEXT_PUBLIC_STUDIO_V4_SHELL === 'true').

export const AVATAR_PRIMARY_COMPANION_FLAG = 'NEXT_PUBLIC_STUDIO_AVATAR_PRIMARY_COMPANION_ENABLED'

/** Build-time client flag: shell and primary-companion env literals must be the exact string "true". */
export const AVATAR_PRIMARY_COMPANION_ENABLED =
  typeof process !== 'undefined' &&
  process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' &&
  process.env.NEXT_PUBLIC_STUDIO_AVATAR_PRIMARY_COMPANION_ENABLED === 'true'

/** The same check on any environment record: exact "true" for shell and primary-companion flag. */
export function avatarPrimaryCompanionOn(
  env?: Readonly<Record<string, string | undefined>> | null,
): boolean {
  if (env === null) return false
  const target = env ?? (typeof process !== 'undefined' ? process.env : undefined)
  if (!target) return false
  return (
    target.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' &&
    target[AVATAR_PRIMARY_COMPANION_FLAG] === 'true'
  )
}

export const STOCK_COMPANION_IDS = Object.freeze(['felix', 'bob', 'maya'] as const)
export type StockCompanionId = (typeof STOCK_COMPANION_IDS)[number]

/** Fresh accounts start with Felix as primary; if a saved primary becomes unavailable, fall back to Felix. */
export const DEFAULT_PRIMARY_COMPANION_ID: StockCompanionId = 'felix'

/** Private user pack id pattern: u- followed by 26 lowercase base36 chars. */
export const USER_PACK_ID_PATTERN = /^u-[a-z0-9]{26}$/
export const PRIVATE_PACK_ROUTE_BASE = '/api/avatar/pack'
export const MAX_PRIVATE_COMPANIONS = 20
export const MAX_COMPANION_DISPLAY_NAME = 40

/** First-audio ceiling in seconds for live Q&A answers (aligned with AV-G1.7 / AV-G5). */
export const LIVE_ANSWER_MAX_FIRST_AUDIO_SECONDS = 2.0

export type CompanionKind = 'stock' | 'private'
export type CompanionPresenterLabel = 'man' | 'woman' | 'boy' | 'girl' | 'neutral'

export interface CompanionProfileInput {
  readonly voice_id: string
  readonly label: string
}

export interface CompanionPresenterProfile {
  readonly voice_id: string
  readonly label: CompanionPresenterLabel
}

export interface VoiceCatalogEntry {
  readonly voiceId: string
  readonly voiceLabel: string
  readonly canAnswerAloud: boolean
  readonly firstAudioSeconds: number
}

/**
 * Voice catalog metadata aligned with AV-G1.7 / AV-G5:
 * - Live answer voices (<= 2.0 s first audio): andrew, ava, alloy -> canAnswerAloud: true
 * - Narration-only voices (> 2.0 s first audio): heart, zephyr, puck, charon, kore, aoede -> canAnswerAloud: false
 */
export const VOICE_CATALOG_LABELS: Readonly<Record<string, Readonly<VoiceCatalogEntry>>> =
  Object.freeze({
    andrew: Object.freeze({
      voiceId: 'andrew',
      voiceLabel: 'Male · clear · mid pace',
      canAnswerAloud: true,
      firstAudioSeconds: 0.83,
    }),
    ava: Object.freeze({
      voiceId: 'ava',
      voiceLabel: 'Female · bright · mid pace',
      canAnswerAloud: true,
      firstAudioSeconds: 0.68,
    }),
    alloy: Object.freeze({
      voiceId: 'alloy',
      voiceLabel: 'Neutral · warm · mid pace',
      canAnswerAloud: true,
      firstAudioSeconds: 0.87,
    }),
    heart: Object.freeze({
      voiceId: 'heart',
      voiceLabel: 'Female · calm · narration only',
      canAnswerAloud: false,
      firstAudioSeconds: 4.66,
    }),
    zephyr: Object.freeze({
      voiceId: 'zephyr',
      voiceLabel: 'Neutral · expressive · narration only',
      canAnswerAloud: false,
      firstAudioSeconds: 17.74,
    }),
    puck: Object.freeze({
      voiceId: 'puck',
      voiceLabel: 'Male · bright · narration only',
      canAnswerAloud: false,
      firstAudioSeconds: 9.02,
    }),
    charon: Object.freeze({
      voiceId: 'charon',
      voiceLabel: 'Male · measured · narration only',
      canAnswerAloud: false,
      firstAudioSeconds: 7.65,
    }),
    kore: Object.freeze({
      voiceId: 'kore',
      voiceLabel: 'Female · precise · narration only',
      canAnswerAloud: false,
      firstAudioSeconds: 10.41,
    }),
    aoede: Object.freeze({
      voiceId: 'aoede',
      voiceLabel: 'Female · soft · narration only',
      canAnswerAloud: false,
      firstAudioSeconds: 9.18,
    }),
  })

const UNKNOWN_VOICE_METADATA: Readonly<VoiceCatalogEntry> = Object.freeze({
  voiceId: '',
  voiceLabel: 'Narration only',
  canAnswerAloud: false,
  firstAudioSeconds: Number.POSITIVE_INFINITY,
})

const DEFAULT_FALLBACK_PROFILE: Readonly<CompanionPresenterProfile> = Object.freeze({
  voice_id: 'alloy',
  label: 'neutral',
})

const VALID_PRESENTER_LABELS: readonly CompanionPresenterLabel[] = Object.freeze([
  'man',
  'woman',
  'boy',
  'girl',
  'neutral',
])

export interface StockCompanion {
  readonly id: StockCompanionId
  readonly displayName: string
  readonly kind: 'stock'
  readonly packBaseUrl: string
  readonly presenter_profile: Readonly<CompanionPresenterProfile>
  readonly voiceLabel: string
  readonly canAnswerAloud: boolean
}

/** Frozen stock companion catalog in canonical order (Felix, Bob, Maya). */
export const STOCK_COMPANIONS: readonly StockCompanion[] = Object.freeze([
  Object.freeze({
    id: 'felix',
    displayName: 'Felix',
    kind: 'stock',
    packBaseUrl: '/companions/felix',
    presenter_profile: Object.freeze({ voice_id: 'andrew', label: 'man' }),
    voiceLabel: 'Male · clear · mid pace',
    canAnswerAloud: true,
  }),
  Object.freeze({
    id: 'bob',
    displayName: 'Bob',
    kind: 'stock',
    packBaseUrl: '/companions/bob',
    presenter_profile: Object.freeze({ voice_id: 'alloy', label: 'man' }),
    voiceLabel: 'Male · warm · mid pace',
    canAnswerAloud: true,
  }),
  Object.freeze({
    id: 'maya',
    displayName: 'Maya',
    kind: 'stock',
    packBaseUrl: '/companions/maya',
    presenter_profile: Object.freeze({ voice_id: 'ava', label: 'woman' }),
    voiceLabel: 'Female · bright · mid pace',
    canAnswerAloud: true,
  }),
])

export interface OwnedPrivateCompanionInput {
  readonly id: string
  readonly displayName: string
  readonly packBaseUrl: string
  readonly presenter_profile?: CompanionProfileInput
}

export interface CatalogCompanion {
  readonly id: string
  readonly displayName: string
  readonly kind: CompanionKind
  readonly packBaseUrl: string
  readonly presenter_profile: CompanionPresenterProfile
  readonly voiceLabel: string
  readonly canAnswerAloud: boolean
  readonly isPrimary: boolean
}

export interface BuildCompanionCatalogInput {
  readonly ownedPrivate: readonly OwnedPrivateCompanionInput[]
  readonly primaryId?: string | null
  readonly defaultProfile?: CompanionProfileInput
}

export interface CompanionCatalogResult {
  readonly companions: CatalogCompanion[]
  readonly primaryCompanionId: string
}

export interface SetPrimaryPayload {
  readonly primary_companion_id: string
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const hasOwn = (obj: object, key: string): boolean =>
  Object.prototype.hasOwnProperty.call(obj, key)

export function isStockCompanionId(value: unknown): value is StockCompanionId {
  return (
    typeof value === 'string' &&
    (STOCK_COMPANION_IDS as readonly string[]).includes(value)
  )
}

export function isUserPackId(value: unknown): value is string {
  return typeof value === 'string' && USER_PACK_ID_PATTERN.test(value)
}

export function isValidCompanionId(value: unknown, stockIds: readonly string[] = STOCK_COMPANION_IDS): value is string {
  return typeof value === 'string' && (stockIds.includes(value) || isUserPackId(value))
}

export function cleanCompanionDisplayName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const cleaned = raw
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return cleaned.length >= 1 && cleaned.length <= MAX_COMPANION_DISPLAY_NAME ? cleaned : null
}

/** Returns voice catalog metadata for a voice id; unknown voices default to canAnswerAloud: false. */
export function getVoiceMetadata(voiceId: unknown): Readonly<VoiceCatalogEntry> {
  if (typeof voiceId === 'string' && hasOwn(VOICE_CATALOG_LABELS, voiceId)) {
    return VOICE_CATALOG_LABELS[voiceId]
  }
  return UNKNOWN_VOICE_METADATA
}

/** True iff voiceId is a known catalog voice with <= 2.0 s first-audio latency. */
export function canVoiceAnswerAloud(voiceId: unknown): boolean {
  const entry = getVoiceMetadata(voiceId)
  return (
    entry.canAnswerAloud === true &&
    entry.firstAudioSeconds <= LIVE_ANSWER_MAX_FIRST_AUDIO_SECONDS
  )
}

function parseProfile(raw: unknown): CompanionPresenterProfile | null {
  if (!isRecord(raw)) return null
  if (!hasOwn(raw, 'voice_id') || !hasOwn(raw, 'label')) return null
  const voiceId = raw.voice_id
  const label = raw.label
  if (typeof voiceId !== 'string' || !hasOwn(VOICE_CATALOG_LABELS, voiceId)) return null
  if (
    typeof label !== 'string' ||
    !(VALID_PRESENTER_LABELS as readonly string[]).includes(label)
  ) {
    return null
  }
  return { voice_id: voiceId, label: label as CompanionPresenterLabel }
}

/**
 * Resolves the active primary companion id against the list of available ids.
 * - Returns requestedPrimaryId ONLY if it is a non-empty string present in availableIds.
 * - Otherwise returns 'felix' if present in availableIds, else availableIds[0] ?? 'felix'.
 * Guarantees EXACTLY ONE primary at all times (never 0, never 2).
 */
export function resolvePrimaryCompanionId(
  availableIds: readonly string[],
  requestedPrimaryId: unknown,
): string {
  const validIds: string[] = Array.isArray(availableIds)
    ? availableIds.filter((id): id is string => typeof id === 'string' && id.length > 0)
    : []
  if (
    typeof requestedPrimaryId === 'string' &&
    requestedPrimaryId.length > 0 &&
    validIds.includes(requestedPrimaryId)
  ) {
    return requestedPrimaryId
  }
  if (validIds.includes(DEFAULT_PRIMARY_COMPANION_ID)) {
    return DEFAULT_PRIMARY_COMPANION_ID
  }
  return validIds[0] ?? DEFAULT_PRIMARY_COMPANION_ID
}

/**
 * Combines STOCK_COMPANIONS + strictly validated ownedPrivate companions.
 * - Validates every ownedPrivate entry: user pack id /^u-[a-z0-9]{26}$/, exact /api/avatar/pack/<id> base,
 *   cleaned 1..40 char display name, deduplicated, capped at MAX_PRIVATE_COMPANIONS.
 * - Resolves exactly ONE primaryCompanionId via resolvePrimaryCompanionId.
 * - Marks isPrimary === true on EXACTLY ONE companion.
 * - Orders companions with PRIMARY strictly at index 0, followed by remaining owned private companions,
 *   then remaining stock companions (preserving stable relative order within each group).
 */
export function buildCompanionCatalog(
  input: BuildCompanionCatalogInput,
): CompanionCatalogResult {
  const safeInput = isRecord(input) ? input : ({ ownedPrivate: [] } as BuildCompanionCatalogInput)
  const fallbackProfile = parseProfile(safeInput.defaultProfile) ?? DEFAULT_FALLBACK_PROFILE

  const validatedPrivate: Omit<CatalogCompanion, 'isPrimary'>[] = []
  const seenPrivateIds = new Set<string>()
  const rawPrivate = Array.isArray(safeInput.ownedPrivate) ? safeInput.ownedPrivate : []

  for (const item of rawPrivate) {
    if (validatedPrivate.length >= MAX_PRIVATE_COMPANIONS) break
    if (!isRecord(item)) continue
    if (!hasOwn(item, 'id') || !hasOwn(item, 'packBaseUrl') || !hasOwn(item, 'displayName')) {
      continue
    }
    const id = item.id
    if (!isUserPackId(id) || seenPrivateIds.has(id)) continue
    const expectedBaseUrl = `${PRIVATE_PACK_ROUTE_BASE}/${id}`
    if (item.packBaseUrl !== expectedBaseUrl) continue
    const displayName = cleanCompanionDisplayName(item.displayName)
    if (displayName === null) continue

    const parsedProfile = hasOwn(item, 'presenter_profile')
      ? parseProfile(item.presenter_profile)
      : null
    const profile: CompanionPresenterProfile = parsedProfile ?? {
      voice_id: fallbackProfile.voice_id,
      label: fallbackProfile.label,
    }
    const voiceMeta = getVoiceMetadata(profile.voice_id)

    seenPrivateIds.add(id)
    validatedPrivate.push({
      id,
      displayName,
      kind: 'private',
      packBaseUrl: expectedBaseUrl,
      presenter_profile: { voice_id: profile.voice_id, label: profile.label },
      voiceLabel: voiceMeta.voiceLabel,
      canAnswerAloud:
        voiceMeta.canAnswerAloud &&
        voiceMeta.firstAudioSeconds <= LIVE_ANSWER_MAX_FIRST_AUDIO_SECONDS,
    })
  }

  const stockBase: Omit<CatalogCompanion, 'isPrimary'>[] = STOCK_COMPANIONS.map((stock) => ({
    id: stock.id,
    displayName: stock.displayName,
    kind: 'stock',
    packBaseUrl: stock.packBaseUrl,
    presenter_profile: {
      voice_id: stock.presenter_profile.voice_id,
      label: stock.presenter_profile.label,
    },
    voiceLabel: stock.voiceLabel,
    canAnswerAloud: stock.canAnswerAloud,
  }))

  const availableIds = [
    ...stockBase.map((c) => c.id),
    ...validatedPrivate.map((c) => c.id),
  ]
  const primaryCompanionId = resolvePrimaryCompanionId(availableIds, safeInput.primaryId)

  const primaryEntry =
    validatedPrivate.find((c) => c.id === primaryCompanionId) ??
    stockBase.find((c) => c.id === primaryCompanionId) ??
    stockBase[0]

  const remainingPrivate = validatedPrivate.filter((c) => c.id !== primaryEntry.id)
  const remainingStock = stockBase.filter((c) => c.id !== primaryEntry.id)

  const companions: CatalogCompanion[] = [
    { ...primaryEntry, isPrimary: true },
    ...remainingPrivate.map((c) => ({ ...c, isPrimary: false })),
    ...remainingStock.map((c) => ({ ...c, isPrimary: false })),
  ]

  return {
    companions,
    primaryCompanionId: primaryEntry.id,
  }
}

/**
 * Strictly validates a set-primary request payload `{ primary_companion_id }`.
 * Accepts only a known stock id (felix/bob/maya) or a valid user pack id (/^u-[a-z0-9]{26}$/).
 * Rejects everything else with null.
 */
export function parseSetPrimaryPayload(raw: unknown, stockIds?: readonly string[]): SetPrimaryPayload | null {
  if (!isRecord(raw)) return null
  if (!hasOwn(raw, 'primary_companion_id')) return null
  const id = raw.primary_companion_id
  if (typeof id === 'string' && stockIds?.includes(id)) return { primary_companion_id: id }
  if (!isValidCompanionId(id)) return null
  return { primary_companion_id: id }
}

/**
 * Authorization predicate for changing the persistent primary companion.
 * True iff candidateId is a stock id OR is a valid user pack id present in ownedPrivateIds.
 * Prevents any non-owner from selecting another account's private companion as primary.
 */
export function canSetPrimaryCompanion(
  candidateId: string,
  ownedPrivateIds: readonly string[],
  stockIds: readonly string[] = STOCK_COMPANION_IDS,
): boolean {
  if (typeof candidateId !== 'string') return false
  if (!isUserPackId(candidateId) && stockIds.includes(candidateId)) return true
  if (!isUserPackId(candidateId)) return false
  if (!Array.isArray(ownedPrivateIds)) return false
  return ownedPrivateIds.includes(candidateId)
}
