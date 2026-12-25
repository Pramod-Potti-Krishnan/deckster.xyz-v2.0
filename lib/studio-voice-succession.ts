// DECK-1 (25 Dec 2026), the architect's ruling on the end of microsoft/mai-voice-2-flash (31 Dec): the voices Ava and Andrew run on it.
// Switch NEXT_PUBLIC_STUDIO_VOICE_SUCCESSION_ENABLED, exact "true", default off, build-time. Off: nothing here is reached and every file is as it was.
// On:
//   - Ava and Andrew stay in the narration table exactly as they are, so recordings already made in them are still found (their hash does not move);
//     no picker offers them, and nothing new is recorded or spoken in them: a recording or a spoken line asked for in one of them is refused and the successor
//     is offered, the whole deck in one voice (no silent swap in a recorded deck).
//   - The live call has no recordings: an old id (the default, a stock or private companion, a stale tab) speaks as its successor and is shown by its name.
//     The live call's stored preferences keep the old id as the name of the slot (their modules are import-free by design and are not touched).
// IMPORT-FREE: the narration table, the server's speech routes and the call screens all read this file; nothing else holds the pair.
// The successors are PROVISIONAL (the owner has not chosen by ear): changing the pair is an edit of VOICE_SUCCESSORS below and nothing else.

export const VOICE_SUCCESSION_FLAG = 'NEXT_PUBLIC_STUDIO_VOICE_SUCCESSION_ENABLED'

/** The switch, read as the literal expression so that Next puts the build's value in the client too. */
export const STUDIO_VOICE_SUCCESSION_ENABLED = process.env.NEXT_PUBLIC_STUDIO_VOICE_SUCCESSION_ENABLED === 'true'

/** The same switch for code that is handed its environment (the server's speech routes). */
export function voiceSuccessionOn(env: Record<string, string | undefined> | null | undefined): boolean {
  return env?.NEXT_PUBLIC_STUDIO_VOICE_SUCCESSION_ENABLED === 'true'
}

/** The model the successors run on, and how it names a voice: <locale>-<name>:MAI-Voice-2.1-Flash. */
export const SUCCESSOR_MODEL = 'microsoft/mai-voice-2.1-flash'
export function successorProviderVoice(locale: string, name: string): string {
  return `${locale}-${name}:MAI-Voice-2.1-Flash`
}

export interface VoiceSuccessor {
  /** The retired voice: our id and the name people know it by. */
  readonly retiredId: string
  readonly retiredName: string
  /** The new voice: an id of its own (never the old one), its name and its locale (the provider voice is made from both). */
  readonly id: string
  readonly name: string
  readonly locale: string
  /** Words for the pickers. Nothing here says how the voice sounds: nobody has chosen it by ear yet. */
  readonly description: string
  readonly short: string
  readonly trait: string
  /**
   * PROVISIONAL, NOT MEASURED. The narration table's rule is that its cost and first-audio figures are measured (scripts/narration-voice-bakeoff.mjs).
   * The new model has not been measured: these are the retired voice's own measured figures, carried over until the bake-off is run on it.
   */
  readonly provisionalFigures: { readonly measured: false; readonly carriedFrom: string; readonly costPerMinuteUsd: number; readonly firstAudioSeconds: number }
}

// ============================================================================================================================================
// THE ONE PLACE. The provisional pair (25 Dec 2026): Harper for Ava, Ethan for Andrew. Other candidates named: Olivia, Iris, Grant, Jasper.
// ============================================================================================================================================
export const VOICE_SUCCESSORS: readonly VoiceSuccessor[] = [
  {
    retiredId: 'ava',
    retiredName: 'Ava',
    id: 'harper',
    name: 'Harper',
    locale: 'en-US',
    description: 'Takes over from Ava. Its price and start-up time are not measured yet.',
    short: 'New voice',
    trait: 'New',
    provisionalFigures: { measured: false, carriedFrom: 'ava', costPerMinuteUsd: 0.0137, firstAudioSeconds: 0.68 }, // PROVISIONAL: Ava's measured figures
  },
  {
    retiredId: 'andrew',
    retiredName: 'Andrew',
    id: 'ethan',
    name: 'Ethan',
    locale: 'en-US',
    description: 'Takes over from Andrew. Its price and start-up time are not measured yet.',
    short: 'New voice',
    trait: 'New',
    provisionalFigures: { measured: false, carriedFrom: 'andrew', costPerMinuteUsd: 0.0142, firstAudioSeconds: 0.83 }, // PROVISIONAL: Andrew's measured figures
  },
]

/** The successor of a retired id, or null for any other value. */
export function successorFor(id: unknown): VoiceSuccessor | null {
  if (typeof id !== 'string') return null
  return VOICE_SUCCESSORS.find(entry => entry.retiredId === id) ?? null
}

export function isRetiredVoice(id: unknown): boolean {
  return successorFor(id) !== null
}

/** A retired id becomes its successor's id; anything else (another voice, nothing, a value that is not a string) comes back as it was. */
export function successorOf<T>(id: T): T | string {
  return successorFor(id)?.id ?? id
}

/** A list without the retired voices, in its own order. */
export function offeredVoices<T extends { readonly id: string }>(list: readonly T[]): T[] {
  return list.filter(entry => !isRetiredVoice(entry.id))
}

/** The successors as rows of the narration table (lib/narration/voices.ts NarrationVoice). */
export function successorNarrationVoices(): { id: string; name: string; description: string; model: string; providerVoice: string; responseFormat: 'mp3'; costPerMinuteUsd: number; firstAudioSeconds: number }[] {
  return VOICE_SUCCESSORS.map(entry => ({
    id: entry.id,
    name: entry.name,
    description: entry.description,
    model: SUCCESSOR_MODEL,
    providerVoice: successorProviderVoice(entry.locale, entry.name),
    responseFormat: 'mp3',
    costPerMinuteUsd: entry.provisionalFigures.costPerMinuteUsd,
    firstAudioSeconds: entry.provisionalFigures.firstAudioSeconds,
  }))
}

/** The successors as entries of the call's speech table (lib/server/studio-voice-router.ts VOICE_TTS_VOICES). */
export function successorSpeechVoices(): Record<string, { model: string; providerVoice: string }> {
  const out: Record<string, { model: string; providerVoice: string }> = {}
  for (const entry of VOICE_SUCCESSORS) out[entry.id] = { model: SUCCESSOR_MODEL, providerVoice: successorProviderVoice(entry.locale, entry.name) }
  return out
}

export interface RetiredVoiceReport {
  readonly id: string
  readonly name: string
  readonly retired: true
  readonly successor: { readonly id: string; readonly name: string }
}

/** What a narration answer says about a deck whose voice is retired; null for any other voice. */
export function retiredVoiceReport(id: unknown): RetiredVoiceReport | null {
  const entry = successorFor(id)
  return entry ? { id: entry.retiredId, name: entry.retiredName, retired: true, successor: { id: entry.id, name: entry.name } } : null
}

export type RetiredVoiceAsk = 'choose' | 'record' | 'sample'

/** The plain words an answer gives when a retired voice is asked for. */
export function retiredVoiceMessage(id: unknown, ask: RetiredVoiceAsk): string {
  const entry = successorFor(id)
  if (!entry) return ''
  if (ask === 'choose') return `${entry.retiredName} is no longer available. Choose ${entry.name} instead.`
  if (ask === 'sample') return `${entry.retiredName} is no longer available. Listen to ${entry.name} instead.`
  return `${entry.retiredName} is no longer available for new recordings. Switch the whole deck to ${entry.name} to record it.`
}

/**
 * The call's lists keep the old id as the slot (the stored choices and the import-free modules that check them are not touched); a retired entry is shown as its
 * successor. `fields` says which of the list's own fields take the successor's words. Entries of other voices are returned as they are.
 */
export function liveCallVoiceEntries<T extends { readonly id: string }>(list: readonly T[], fields: (successor: VoiceSuccessor) => Partial<T>): T[] {
  return list.map(entry => {
    const successor = successorFor(entry.id)
    return successor ? { ...entry, ...fields(successor) } : entry
  })
}

/** "Harper — New voice" for a retired id, else the label given. */
export function liveCallVoiceLabel(id: unknown, label: string): string {
  const successor = successorFor(id)
  return successor ? `${successor.name} — ${successor.short}` : label
}

/** The narration picker's sample clip of a retired id's successor, or null for any other id (the caller keeps its own URL). */
export function successorSampleUrl(id: unknown): string | null {
  const successor = successorFor(id)
  return successor ? `/api/narration/voice/sample/${encodeURIComponent(successor.id)}` : null
}

