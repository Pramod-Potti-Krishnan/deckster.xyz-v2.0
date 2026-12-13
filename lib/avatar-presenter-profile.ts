// F-N1 (CA2-228): Presenter profile on the companion record (pure, import-free, zero console.*).
// Strictly default-OFF behind NEXT_PUBLIC_STUDIO_AVATAR_PRESENTER_PROFILE_ENABLED === 'true'
// (and requiring NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' && NEXT_PUBLIC_STUDIO_MY_COMPANIONS === 'true').
// Explicit user-owned voice + label metadata only: NEVER inferred from face, image, pixels, or display name.

export const AVATAR_PRESENTER_PROFILE_FLAG = 'NEXT_PUBLIC_STUDIO_AVATAR_PRESENTER_PROFILE_ENABLED'

/** Build-time client flag: all three Next public env literals must be the exact string "true". */
export const AVATAR_PRESENTER_PROFILE_ENABLED =
  typeof process !== 'undefined' &&
  process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' &&
  process.env.NEXT_PUBLIC_STUDIO_MY_COMPANIONS === 'true' &&
  process.env.NEXT_PUBLIC_STUDIO_AVATAR_PRESENTER_PROFILE_ENABLED === 'true'

/** The same check on any environment record: exact "true" for shell, my-companions, and presenter-profile. */
export function avatarPresenterProfileOn(env: Record<string, string | undefined>): boolean {
  return (
    env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' &&
    env.NEXT_PUBLIC_STUDIO_MY_COMPANIONS === 'true' &&
    env[AVATAR_PRESENTER_PROFILE_FLAG] === 'true'
  )
}

export const PRESENTER_PROFILE_LABELS = ['man', 'woman', 'boy', 'girl', 'neutral'] as const
export type PresenterLabel = (typeof PRESENTER_PROFILE_LABELS)[number]

/** Stock voices aligned with OWNER-G VOICE_TTS_VOICES: andrew (male), ava (female), alloy (neutral). */
export const PRESENTER_STOCK_VOICES = ['andrew', 'ava', 'alloy'] as const
export type PresenterVoiceId = (typeof PRESENTER_STOCK_VOICES)[number]

export interface PresenterProfile {
  voice_id: PresenterVoiceId
  label: PresenterLabel
}

/** Explicit neutral fallback when neither owner override, registry baseline, nor owner default is set. */
export const DEFAULT_PRESENTER_PROFILE: Readonly<PresenterProfile> = Object.freeze({
  voice_id: 'alloy',
  label: 'neutral',
})

const hasOwn = (obj: object, key: string): boolean => Object.prototype.hasOwnProperty.call(obj, key)

export function isPresenterLabel(value: unknown): value is PresenterLabel {
  return typeof value === 'string' && (PRESENTER_PROFILE_LABELS as readonly string[]).includes(value)
}

export function isPresenterVoiceId(value: unknown): value is PresenterVoiceId {
  return typeof value === 'string' && (PRESENTER_STOCK_VOICES as readonly string[]).includes(value)
}

/** Deterministic stock voice default for an explicit presenter label. */
export function defaultVoiceForLabel(label: PresenterLabel): PresenterVoiceId {
  switch (label) {
    case 'man':
    case 'boy':
      return 'andrew'
    case 'woman':
    case 'girl':
      return 'ava'
    case 'neutral':
      return 'alloy'
    default:
      return 'alloy'
  }
}

/**
 * Strictly parses `{ label, voice_id? }` from untrusted input.
 * Requires an own valid `label`. If `voice_id` is omitted or undefined, fills `defaultVoiceForLabel(label)`.
 * If `voice_id` is provided, it must be one of PRESENTER_STOCK_VOICES. Any invalid input returns null.
 */
export function parsePresenterProfile(raw: unknown): PresenterProfile | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null
  if (!hasOwn(raw, 'label')) return null
  const record = raw as Record<string, unknown>
  const label = record.label
  if (!isPresenterLabel(label)) return null
  const hasVoice = hasOwn(record, 'voice_id') && record.voice_id !== undefined
  if (!hasVoice) {
    return { voice_id: defaultVoiceForLabel(label), label }
  }
  const voiceId = record.voice_id
  if (!isPresenterVoiceId(voiceId)) return null
  return { voice_id: voiceId, label }
}

/** Picks the first valid PresenterProfile from an ordered list, falling back to DEFAULT_PRESENTER_PROFILE. */
export function resolvePresenterProfile(...candidates: readonly (PresenterProfile | null | undefined)[]): PresenterProfile {
  for (const candidate of candidates) {
    const parsed = parsePresenterProfile(candidate)
    if (parsed !== null) return parsed
  }
  return { voice_id: DEFAULT_PRESENTER_PROFILE.voice_id, label: DEFAULT_PRESENTER_PROFILE.label }
}
