// CA2-228 G-N1: Companion voice & presenter profile selection (OWNER-G, default-OFF).
// Pure, import-free module behind NEXT_PUBLIC_STUDIO_VOICE_PRESENTER_PROFILE_ENABLED (exact "true").
// Off: voice resolution returns undefined so /api/studio/voice/speak receives the exact baseline request body.
// On: selects from the stock voice catalog matching VOICE_TTS_VOICES (ava, andrew, alloy),
// strictly from explicit owner choice or companion presenter_profile.voice_id — never from image, face, or name.

export const VOICE_PRESENTER_PROFILE_FLAG = 'NEXT_PUBLIC_STUDIO_VOICE_PRESENTER_PROFILE_ENABLED'

export function isStudioVoicePresenterProfileEnabled(
  raw: string | undefined = process.env.NEXT_PUBLIC_STUDIO_VOICE_PRESENTER_PROFILE_ENABLED,
): boolean {
  return raw === 'true'
}

export const STUDIO_VOICE_PRESENTER_PROFILE_ENABLED = isStudioVoicePresenterProfileEnabled()

export type StockVoiceId = 'ava' | 'andrew' | 'alloy'

export const DEFAULT_STOCK_VOICE_ID: StockVoiceId = 'ava'

export interface VoiceProfileChoice {
  readonly id: StockVoiceId
  readonly label: string
  readonly description: string
}

/** Stock voices matching VOICE_TTS_VOICES in the Studio voice speak route. */
export const VOICE_PROFILE_CHOICES: readonly VoiceProfileChoice[] = [
  { id: 'ava', label: 'Ava', description: 'Clear, bright' },
  { id: 'andrew', label: 'Andrew', description: 'Clear, lower register' },
  { id: 'alloy', label: 'Alloy', description: 'Warm, even' },
]

const STOCK_VOICE_SET: ReadonlySet<string> = new Set(VOICE_PROFILE_CHOICES.map(choice => choice.id))

export function isValidStockVoiceId(value: unknown): value is StockVoiceId {
  return typeof value === 'string' && STOCK_VOICE_SET.has(value)
}

/** Read-only view of an optional presenter_profile attached to a companion record (populated by F-N1). */
export interface CompanionPresenterProfile {
  readonly voice_id?: string | null
  readonly [key: string]: unknown
}

export function readCompanionPresenterProfile(entry: unknown): CompanionPresenterProfile | null {
  if (!entry || typeof entry !== 'object') return null
  const raw = (entry as { presenter_profile?: unknown }).presenter_profile
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  return raw as CompanionPresenterProfile
}

export interface ResolveCompanionVoiceInput {
  enabled?: boolean
  companionId?: string | null
  companionPresenterProfile?: CompanionPresenterProfile | null
  userPickedVoiceId?: string | null
  defaultVoiceId?: string | null
}

/**
 * Resolve the voice ID to send to /api/studio/voice/speak.
 * - Flag OFF: returns undefined (baseline behavior; server applies VOICE_TTS_DEFAULT).
 * - Flag ON: explicit user pick > companion presenter_profile.voice_id > owner default > 'ava'.
 * Zero image-, face-, or name-derived guessing.
 */
export const STOCK_COMPANION_DEFAULT_VOICES: Readonly<Record<string, StockVoiceId>> = { // COMP12-VOICE-TIMING-WIRING
  felix: 'andrew', // COMP12-VOICE-TIMING-WIRING
  bob: 'alloy', // COMP12-VOICE-TIMING-WIRING
  maya: 'ava', // COMP12-VOICE-TIMING-WIRING
} // COMP12-VOICE-TIMING-WIRING

export function stockCompanionDefaultVoiceId(companionId: string | null | undefined): StockVoiceId | null { // COMP12-VOICE-TIMING-WIRING
  if (typeof companionId !== 'string') return null // COMP12-VOICE-TIMING-WIRING
  return Object.prototype.hasOwnProperty.call(STOCK_COMPANION_DEFAULT_VOICES, companionId) ? STOCK_COMPANION_DEFAULT_VOICES[companionId]! : null // COMP12-VOICE-TIMING-WIRING
} // COMP12-VOICE-TIMING-WIRING

export function resolveCompanionVoiceId(input: ResolveCompanionVoiceInput): StockVoiceId | undefined {
  const active = input.enabled !== undefined ? input.enabled : STUDIO_VOICE_PRESENTER_PROFILE_ENABLED
  if (!active) return undefined
  if (isValidStockVoiceId(input.userPickedVoiceId)) return input.userPickedVoiceId
  if (isValidStockVoiceId(input.companionPresenterProfile?.voice_id)) return input.companionPresenterProfile.voice_id
  if (isValidStockVoiceId(input.defaultVoiceId)) return input.defaultVoiceId
  const stockVoice = stockCompanionDefaultVoiceId(input.companionId) // COMP12-VOICE-TIMING-WIRING
  if (stockVoice) return stockVoice // COMP12-VOICE-TIMING-WIRING
  return DEFAULT_STOCK_VOICE_ID
}

/** Key for TTS phrase caches so switching voices immediately renders the next line in the new voice. */
export function voiceTtsCacheKey(text: string, voiceId?: string | null): string {
  return typeof voiceId === 'string' && voiceId.length > 0 ? `${voiceId}\0${text}` : text
}

export const VOICE_PROFILE_STORAGE_PREFIX = 'deckster:studio:voice-profile:v1:'

export interface VoiceProfileStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem?(key: string): void
}

export function voiceProfileStorageKey(companionId: string): string {
  const safe = typeof companionId === 'string' ? companionId.trim() : ''
  return `${VOICE_PROFILE_STORAGE_PREFIX}${safe || 'default'}`
}

export function readStoredCompanionVoice(
  storage: VoiceProfileStorage | null | undefined,
  companionId: string,
): StockVoiceId | null {
  if (!storage) return null
  try {
    const raw = storage.getItem(voiceProfileStorageKey(companionId))
    return isValidStockVoiceId(raw) ? raw : null
  } catch {
    return null
  }
}

export function writeStoredCompanionVoice(
  storage: VoiceProfileStorage | null | undefined,
  companionId: string,
  voiceId: StockVoiceId,
): boolean {
  if (!storage || !isValidStockVoiceId(voiceId)) return false
  try {
    storage.setItem(voiceProfileStorageKey(companionId), voiceId)
    return true
  } catch {
    return false
  }
}

export type PersistCompanionVoiceHandler = (companionId: string, voiceId: StockVoiceId) => Promise<void> | void

export interface VoiceStageProfileBinding {
  readonly companionId: string
  readonly voiceId: StockVoiceId
  readonly voiceChoices: readonly VoiceProfileChoice[]
  readonly onSelectVoice: (voiceId: string) => void
}

let activeStageProfileBinding: VoiceStageProfileBinding | null = null
const stageProfileListeners = new Set<() => void>()

export function setVoiceStageProfileBinding(binding: VoiceStageProfileBinding | null): void {
  activeStageProfileBinding = binding
  for (const listener of [...stageProfileListeners]) listener()
}

export function getVoiceStageProfileBinding(): VoiceStageProfileBinding | null {
  return activeStageProfileBinding
}

export function subscribeVoiceStageProfileBinding(listener: () => void): () => void {
  stageProfileListeners.add(listener)
  return () => {
    stageProfileListeners.delete(listener)
  }
}
