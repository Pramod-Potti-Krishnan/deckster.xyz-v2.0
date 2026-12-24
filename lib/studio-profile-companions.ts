// OWNER-G (CA2-231 / COMP-2, AV-G5 + AV-G9): Profile page Companions logic.
// Default-OFF behind NEXT_PUBLIC_STUDIO_PROFILE_COMPANIONS_ENABLED (exact "true").
// IMPORT-FREE BY DESIGN so plain-Node offline tests execute this file directly in a bare vm.

export const STUDIO_PROFILE_COMPANIONS_FLAG = 'NEXT_PUBLIC_STUDIO_PROFILE_COMPANIONS_ENABLED' as const
export const PROFILE_COMPANIONS_REDIRECT_HREF = '/settings/profile#companions' as const
export const DEFAULT_PRIMARY_COMPANION_ID = (process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' && process.env.NEXT_PUBLIC_STUDIO_CHAT_V2 === 'true' ? 'maya' : 'felix') // CHAT-V2-FIX-K (PK-2012-P slice K, F10; NEXT_PUBLIC_STUDIO_CHAT_V2 with the shell, default off): Settings' default companion is Maya with the Studio chat on (PK Q1); off, Felix as before
export const FALLBACK_PORTRAIT_URL = '/companions/felix/portrait-512.webp' as const
export const PROFILE_PREVIEW_MAX_MS = 4000
export const PROFILE_DISPLAY_NAME_MAX = 24

const USER_PACK_ID_PATTERN = /^u-[a-z0-9]{26}$/
const PACK_ROUTE_PREFIX = '/api/avatar/pack/'
const COMPANIONS_API_PATH = '/api/avatar/companions'

export function isStudioProfileCompanionsEnabled(
  raw: string | undefined = process.env.NEXT_PUBLIC_STUDIO_PROFILE_COMPANIONS_ENABLED,
): boolean {
  return raw === 'true'
}

export const STUDIO_PROFILE_COMPANIONS_ENABLED =
  process.env.NEXT_PUBLIC_STUDIO_PROFILE_COMPANIONS_ENABLED === 'true'

export type ProfileVoiceId = 'andrew' | 'ava' | 'alloy'
export type PresenterType = 'man' | 'woman' | 'neutral'
export type PresenterTypeChoiceId = PresenterType | 'boy' | 'girl'
export type PresenterPace = 'slow' | 'normal' | 'brisk'

export interface ProfileVoiceOption {
  readonly id: ProfileVoiceId
  readonly name: string
  readonly label: string
  readonly voiceTag: 'Can answer aloud'
}

export const PROFILE_VOICE_OPTIONS: readonly ProfileVoiceOption[] = [
  { id: 'andrew', name: 'Andrew', label: 'Andrew — Clear, lower register', voiceTag: 'Can answer aloud' },
  { id: 'ava', name: 'Ava', label: 'Ava — Clear, bright', voiceTag: 'Can answer aloud' },
  { id: 'alloy', name: 'Alloy', label: 'Alloy — Warm, even', voiceTag: 'Can answer aloud' },
]

export interface PresenterTypeOption {
  readonly id: PresenterTypeChoiceId
  readonly label: string
  readonly enabled: boolean
  readonly defaultVoiceId: ProfileVoiceId | null
}

export const PRESENTER_TYPE_OPTIONS: readonly PresenterTypeOption[] = [
  { id: 'man', label: 'Man', enabled: true, defaultVoiceId: 'andrew' },
  { id: 'woman', label: 'Woman', enabled: true, defaultVoiceId: 'ava' },
  { id: 'neutral', label: 'Neutral', enabled: true, defaultVoiceId: 'alloy' },
  { id: 'boy', label: 'Boy', enabled: false, defaultVoiceId: null },
  { id: 'girl', label: 'Girl', enabled: false, defaultVoiceId: null },
]

export interface PresenterPaceOption {
  readonly id: PresenterPace
  readonly label: string
}

export const PRESENTER_PACE_OPTIONS: readonly PresenterPaceOption[] = [
  { id: 'slow', label: 'Slow' },
  { id: 'normal', label: 'Normal' },
  { id: 'brisk', label: 'Brisk' },
]

export interface CompanionPresenterProfile {
  displayName?: string
  presenterType: PresenterType
  voiceId: ProfileVoiceId
  pace: PresenterPace
}

export interface OwnedCompanionRecord {
  id: string
  displayName: string
  packBaseUrl: string
  presenterProfile: CompanionPresenterProfile | null
}

export interface ProfileCompanionBase {
  readonly id: string
  readonly name: string
  readonly kind: 'stock' | 'private'
  readonly voiceId: ProfileVoiceId | null
  readonly voiceLabel: string
  readonly portraitUrl: string
  readonly presenterProfile: CompanionPresenterProfile | null
}

export interface ProfileCompanionCard extends ProfileCompanionBase {
  readonly isPrimary: boolean
}

export const STOCK_PROFILE_COMPANIONS: readonly ProfileCompanionBase[] = [
  {
    id: 'felix',
    name: 'Felix',
    kind: 'stock',
    voiceId: 'andrew',
    voiceLabel: 'Andrew — Clear, lower register',
    portraitUrl: '/companions/felix/portrait-512.webp',
    presenterProfile: null,
  },
  {
    id: 'bob',
    name: 'Bob',
    kind: 'stock',
    voiceId: 'alloy',
    voiceLabel: 'Alloy — Warm, even',
    portraitUrl: '/companions/bob/portrait-512.webp',
    presenterProfile: null,
  },
  {
    id: 'maya',
    name: 'Maya',
    kind: 'stock',
    voiceId: 'ava',
    voiceLabel: 'Ava — Clear, bright',
    portraitUrl: '/companions/maya/portrait-512.webp',
    presenterProfile: null,
  },
]

const TAO_PROFILE: ProfileCompanionBase = {
  id: 'tao',
  name: 'Tao',
  kind: 'stock',
  voiceId: null,
  voiceLabel: '',
  portraitUrl: '/api/avatar/pilot/assets/eaae9651770bda38ce86d661fde993c3447c2f1f9b2531953e42632a38fd7ea2/tao/portrait-256.webp',
  presenterProfile: null,
}

const STOCK_ID_SET = new Set<string>(STOCK_PROFILE_COMPANIONS.map((item) => item.id))

export function isStockCompanionId(value: unknown): value is 'felix' | 'bob' | 'maya' | 'tao' {
  return typeof value === 'string' && (value === 'tao' || STOCK_ID_SET.has(value))
}

export function isUserCompanionId(value: unknown): value is string {
  return typeof value === 'string' && USER_PACK_ID_PATTERN.test(value)
}

export function isValidCompanionId(value: unknown): value is string {
  return isStockCompanionId(value) || isUserCompanionId(value)
}

export function isProfileVoiceId(value: unknown): value is ProfileVoiceId {
  return value === 'andrew' || value === 'ava' || value === 'alloy'
}

export function isPresenterType(value: unknown): value is PresenterType {
  return value === 'man' || value === 'woman' || value === 'neutral'
}

export function isPresenterPace(value: unknown): value is PresenterPace {
  return value === 'slow' || value === 'normal' || value === 'brisk'
}

export function voiceLabelFor(voiceId: unknown): string {
  const found = PROFILE_VOICE_OPTIONS.find((opt) => opt.id === voiceId)
  return found ? found.label : 'Voice not set'
}

export function defaultVoiceForPresenterType(presenterType: PresenterType): ProfileVoiceId {
  const opt = PRESENTER_TYPE_OPTIONS.find((item) => item.id === presenterType && item.enabled)
  return opt?.defaultVoiceId ?? 'andrew'
}

/** Pre-rendered voice sample URL (AV-G5.7: 0 live speech synthesis calls, <= 4000 ms cap). */
export function voiceSampleUrl(voiceId: string | null | undefined): string {
  const safeVoice: ProfileVoiceId = isProfileVoiceId(voiceId) ? voiceId : 'andrew'
  return `/api/narration/voice/sample/${encodeURIComponent(safeVoice)}`
}

function cleanDisplayName(value: unknown, maxLen = 40): string | null {
  if (typeof value !== 'string') return null
  const cleaned = value
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return cleaned.length >= 1 && cleaned.length <= maxLen ? cleaned : null
}

const VOICE_PROFILE_STORAGE_PREFIX = 'deckster:studio:voice-profile:v1:' // COMP12-VOICE-TIMING-WIRING

function normalizeServerPresenterType(raw: unknown): PresenterType | null { // COMP12-VOICE-TIMING-WIRING
  if (raw === 'man' || raw === 'woman' || raw === 'neutral') return raw // COMP12-VOICE-TIMING-WIRING
  if (raw === 'boy') return 'man' // COMP12-VOICE-TIMING-WIRING
  if (raw === 'girl') return 'woman' // COMP12-VOICE-TIMING-WIRING
  return null // COMP12-VOICE-TIMING-WIRING
} // COMP12-VOICE-TIMING-WIRING

export function sanitizePresenterProfile(raw: unknown): CompanionPresenterProfile | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const rec = raw as Record<string, unknown>
  const rawType = normalizeServerPresenterType(rec.label ?? rec.presenter_type ?? rec.presenterType) // COMP12-VOICE-TIMING-WIRING
  const rawVoice = rec.voice_id ?? rec.voiceId
  const rawPace = rec.pace ?? rec.speaking_pace ?? 'normal'
  if (!rawType || !isProfileVoiceId(rawVoice)) return null // COMP12-VOICE-TIMING-WIRING
  const pace: PresenterPace = isPresenterPace(rawPace) ? rawPace : 'normal'
  const name = cleanDisplayName(rec.display_name ?? rec.displayName, PROFILE_DISPLAY_NAME_MAX)
  return name
    ? { displayName: name, presenterType: rawType, voiceId: rawVoice, pace }
    : { presenterType: rawType, voiceId: rawVoice, pace }
}

export function parseOwnedCompanions(raw: unknown): OwnedCompanionRecord[] {
  if (!Array.isArray(raw)) return []
  const out: OwnedCompanionRecord[] = []
  const seen = new Set<string>()
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue
    const rec = item as Record<string, unknown>
    if (!isUserCompanionId(rec.id) || seen.has(rec.id)) continue
    const expectedBase = `${PACK_ROUTE_PREFIX}${rec.id}`
    if (rec.packBaseUrl !== undefined && rec.packBaseUrl !== expectedBase) continue
    const displayName = cleanDisplayName(rec.displayName ?? rec.display_name ?? rec.name, 40)
    if (!displayName) continue
    const presenterProfile = sanitizePresenterProfile(rec.presenter_profile ?? rec.presenterProfile)
    seen.add(rec.id)
    out.push({
      id: rec.id,
      displayName,
      packBaseUrl: expectedBase,
      presenterProfile,
    })
  }
  return out
}

/**
 * Combine stock + owner private companions, enforce EXACTLY ONE primary (fallback to Felix),
 * and place the primary card FIRST in DOM order (top-left on screen).
 */
export function buildProfileCompanionCards(input: {
  ownedCompanions?: readonly OwnedCompanionRecord[] | null
  requestedPrimaryId?: string | null
  pilotTaoAvailable?: boolean
  castCards?: readonly ProfileCompanionBase[]
  pilotHumanCards?: readonly ProfileCompanionBase[]
}): ProfileCompanionCard[] {
  const privateCards: ProfileCompanionBase[] = []
  const seen = new Set<string>(STOCK_ID_SET)
  for (const owned of input.ownedCompanions ?? []) {
    if (!owned || !isUserCompanionId(owned.id) || seen.has(owned.id)) continue
    seen.add(owned.id)
    const profile = owned.presenterProfile ?? null
    const voiceId = profile && isProfileVoiceId(profile.voiceId) ? profile.voiceId : null
    const displayName = profile?.displayName || owned.displayName
    privateCards.push({
      id: owned.id,
      name: displayName,
      kind: 'private',
      voiceId,
      voiceLabel: voiceId ? voiceLabelFor(voiceId) : 'Voice not set',
      portraitUrl: `${PACK_ROUTE_PREFIX}${owned.id}/portrait-512.webp`,
      presenterProfile: profile,
    })
  }

  const stock = input.pilotTaoAvailable ? [...STOCK_PROFILE_COMPANIONS, TAO_PROFILE] : STOCK_PROFILE_COMPANIONS
  const all: ProfileCompanionBase[] = [...(input.castCards ?? [...stock, ...(input.pilotHumanCards ?? [])]), ...privateCards]
  const requested = typeof input.requestedPrimaryId === 'string' ? input.requestedPrimaryId : null
  const primaryId =
    requested && all.some((card) => card.id === requested)
      ? requested
      : DEFAULT_PRIMARY_COMPANION_ID

  const ordered = [
    ...all.filter((card) => card.id === primaryId),
    ...all.filter((card) => card.id !== primaryId),
  ]

  return ordered.map((card) => ({
    ...card,
    isPrimary: card.id === primaryId,
  }))
}

export type ProfileCompanionsFetch = (
  input: string,
  init?: RequestInit,
) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>

export interface FetchProfileCompanionsResult {
  ok: boolean
  ownedCompanions: OwnedCompanionRecord[]
  primaryCompanionId: string
  defaultPresenterProfile: CompanionPresenterProfile | null
  pilotTaoAvailable?: true
  pilotHumanAvailable?: true
}

export async function fetchProfileCompanions(
  fetchImpl?: ProfileCompanionsFetch | null,
  pilotHumanCards: readonly ProfileCompanionBase[] = [],
): Promise<FetchProfileCompanionsResult> {
  const empty: FetchProfileCompanionsResult = {
    ok: false,
    ownedCompanions: [],
    primaryCompanionId: DEFAULT_PRIMARY_COMPANION_ID,
    defaultPresenterProfile: null,
  }
  const fn =
    fetchImpl ??
    (typeof globalThis !== 'undefined' && typeof globalThis.fetch === 'function'
      ? (globalThis.fetch.bind(globalThis) as ProfileCompanionsFetch)
      : null)
  if (!fn) return empty

  try {
    const res = await fn(COMPANIONS_API_PATH, {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
    })
    if (!res || res.status !== 200) return empty
    const body = await res.json()
    if (!body || typeof body !== 'object' || Array.isArray(body)) return empty
    const rec = body as Record<string, unknown>
    const ownedCompanions = parseOwnedCompanions(rec.companions)
    const rawPrimary = rec.primary_companion_id ?? rec.primaryCompanionId
    const pilotHumanAvailable = pilotHumanCards.length > 0 && rec.pilot_human_available === true
    const ordinaryPrimary = isValidCompanionId(rawPrimary) &&
      (isStockCompanionId(rawPrimary) || ownedCompanions.some((c) => c.id === rawPrimary))
    const humanPrimary = pilotHumanAvailable && typeof rawPrimary === 'string' && pilotHumanCards.some(card => card.id === rawPrimary)
    const primaryCompanionId =
      (rawPrimary !== 'tao' || rec.pilot_tao_available === true) &&
      typeof rawPrimary === 'string' && (ordinaryPrimary || humanPrimary)
        ? rawPrimary
        : DEFAULT_PRIMARY_COMPANION_ID
    const defaultPresenterProfile = sanitizePresenterProfile(
      rec.default_presenter_profile ?? rec.defaultPresenterProfile,
    )
    return {
      ok: true,
      ownedCompanions,
      primaryCompanionId,
      defaultPresenterProfile,
      ...(rec.pilot_tao_available === true ? { pilotTaoAvailable: true } : {}),
      ...(pilotHumanAvailable ? { pilotHumanAvailable: true } : {}),
    }
  } catch {
    return empty
  }
}

export interface SavePrimaryCompanionResult {
  ok: boolean
  primaryCompanionId: string
  error?: string
}

export async function savePrimaryCompanion(
  companionId: string,
  fetchImpl?: ProfileCompanionsFetch | null,
  pilotHumanCards: readonly ProfileCompanionBase[] = [],
): Promise<SavePrimaryCompanionResult> {
  const humanPrimary = pilotHumanCards.some(card => card.id === companionId)
  if (!isValidCompanionId(companionId) && !humanPrimary) {
    return {
      ok: false,
      primaryCompanionId: DEFAULT_PRIMARY_COMPANION_ID,
      error: 'Choose a valid companion.',
    }
  }
  const fn =
    fetchImpl ??
    (typeof globalThis !== 'undefined' && typeof globalThis.fetch === 'function'
      ? (globalThis.fetch.bind(globalThis) as ProfileCompanionsFetch)
      : null)
  if (!fn) {
    return {
      ok: false,
      primaryCompanionId: DEFAULT_PRIMARY_COMPANION_ID,
      error: 'Could not save your primary companion. Please try again.',
    }
  }

  try {
    const res = await fn(COMPANIONS_API_PATH, {
      method: 'PATCH',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ primary_companion_id: companionId }),
    })
    if (!res || !res.ok) {
      return {
        ok: false,
        primaryCompanionId: DEFAULT_PRIMARY_COMPANION_ID,
        error: 'Could not save your primary companion. Please try again.',
      }
    }
    let savedId = companionId
    let humanConfirmed = false
    try {
      const body = await res.json()
      if (body && typeof body === 'object' && !Array.isArray(body)) {
        const rec = body as Record<string, unknown>
        const returned = rec.primary_companion_id ?? rec.primaryCompanionId
        humanConfirmed = humanPrimary && returned === companionId
        if (isValidCompanionId(returned)) savedId = returned
      }
    } catch {
      // Accept 200/204 without JSON body using requested companionId
    }
    if (humanPrimary && !humanConfirmed) {
      return { ok: false, primaryCompanionId: DEFAULT_PRIMARY_COMPANION_ID, error: 'Could not save your primary companion. Please try again.' }
    }
    return { ok: true, primaryCompanionId: savedId }
  } catch {
    return {
      ok: false,
      primaryCompanionId: DEFAULT_PRIMARY_COMPANION_ID,
      error: 'Could not save your primary companion. Please try again.',
    }
  }
}

export interface SavePresenterProfileResult {
  ok: boolean
  profile?: CompanionPresenterProfile
  error?: string
}

export async function saveCompanionPresenterProfile(
  companionId: string,
  profile: CompanionPresenterProfile,
  fetchImpl?: ProfileCompanionsFetch | null,
): Promise<SavePresenterProfileResult> {
  if (!isUserCompanionId(companionId)) {
    return { ok: false, error: 'Only private companions can edit presenter settings.' }
  }
  if (!profile || !isPresenterType(profile.presenterType) || !isProfileVoiceId(profile.voiceId)) { // COMP12-VOICE-TIMING-WIRING
    return { ok: false, error: 'Choose both a presenter type and a voice before saving.' } // COMP12-VOICE-TIMING-WIRING
  } // COMP12-VOICE-TIMING-WIRING
  const clean = sanitizePresenterProfile(profile)
  if (!clean) {
    return { ok: false, error: 'Choose both a presenter type and a voice before saving.' }
  }
  const fn =
    fetchImpl ??
    (typeof globalThis !== 'undefined' && typeof globalThis.fetch === 'function'
      ? (globalThis.fetch.bind(globalThis) as ProfileCompanionsFetch)
      : null)
  if (!fn) {
    return { ok: false, error: 'Could not save presenter settings. Please try again.' }
  }

  const wireProfile: { label: PresenterType; voice_id: ProfileVoiceId } = { // COMP12-VOICE-TIMING-WIRING
    label: clean.presenterType, // COMP12-VOICE-TIMING-WIRING
    voice_id: clean.voiceId, // COMP12-VOICE-TIMING-WIRING
  } // COMP12-VOICE-TIMING-WIRING

  try {
    const res = await fn(COMPANIONS_API_PATH, {
      method: 'PATCH',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: companionId, presenter_profile: wireProfile }),
    })
    if (!res || !res.ok) {
      return { ok: false, error: 'Could not save presenter settings. Please try again.' }
    }
    try { (globalThis as { localStorage?: { removeItem?: (key: string) => void } }).localStorage?.removeItem?.(`${VOICE_PROFILE_STORAGE_PREFIX}${companionId}`) } catch {} // COMP12-VOICE-TIMING-WIRING
    return { ok: true, profile: clean }
  } catch {
    return { ok: false, error: 'Could not save presenter settings. Please try again.' }
  }
}
