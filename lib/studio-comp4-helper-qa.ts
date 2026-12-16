// OWNER-G (CA2-231 / COMP-4 / AV-G7):
// Pure helper Q&A coordinator, triple-gate state wrapper, existing /api/publish/[slug]/ask
// payload parser, per-deck opt-in reader, and WCAG contrast tokens for published decks.
// Default-OFF behind NEXT_PUBLIC_STUDIO_COMP4_HELPER_QA_ENABLED.
// Directly reuses OWNER-F's lib/avatar-helper-player.ts without modifying it.

import {
  HELPER_REFUSAL_COPY,
  INITIAL_HELPER_PLAYER_STATE,
  LIVE_ANSWER_VOICES,
  canHelperSpeakVoice,
  coordinateActiveCompanion,
  createHelperPlayerState,
  reduceHelperPlayerState,
  type CompanionArbitrationInput,
  type CompanionArbitrationResult,
  type HelperPlayerEvent,
  type HelperPlayerGate,
  type HelperPlayerState,
  type HelperPlayerStatus,
  type LiveAnswerVoiceId,
} from '@/lib/avatar-helper-player'

export {
  HELPER_REFUSAL_COPY,
  INITIAL_HELPER_PLAYER_STATE,
  LIVE_ANSWER_VOICES,
  canHelperSpeakVoice,
  coordinateActiveCompanion,
  createHelperPlayerState,
  reduceHelperPlayerState,
}
export type {
  CompanionArbitrationInput,
  CompanionArbitrationResult,
  HelperPlayerEvent,
  HelperPlayerGate,
  HelperPlayerState,
  HelperPlayerStatus,
  LiveAnswerVoiceId,
}

export const STUDIO_COMP4_HELPER_QA_FLAG = 'NEXT_PUBLIC_STUDIO_COMP4_HELPER_QA_ENABLED'

export function isStudioComp4HelperQaEnabled(
  raw: string | undefined = process.env.NEXT_PUBLIC_STUDIO_COMP4_HELPER_QA_ENABLED,
): boolean {
  return raw === 'true'
}

export const STUDIO_COMP4_HELPER_QA_ENABLED: boolean =
  process.env.NEXT_PUBLIC_STUDIO_COMP4_HELPER_QA_ENABLED === 'true'

/** AV-G7.3 required disclosure copy (exact wording). */
export interface PublishedCompanion {
  answer: true
  present: false
  name: string
  voiceId: string
  kind: 'stock'
}

export const HELPER_DISCLOSURE_COPY = "AI answers on the owner's behalf"

/** Primary + fallback localStorage keys shared with AV-G8 per-deck opt-in switches. */
export const COMP4_DECK_OPT_IN_KEYS = Object.freeze([
  'deckster.comp3.deckOptIn.v1',
  'deckster.comp3.deckPresenter.v1',
] as const)

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

export interface HelperGateInput {
  flagEnabled: boolean
  deckOptInEnabled: boolean
  groundedQaEnabled: boolean
}

export function buildHelperGate(input: HelperGateInput): HelperPlayerGate {
  return {
    enabled: input.flagEnabled === true,
    deckAnswerOptIn: input.deckOptInEnabled === true,
    groundedQaEnabled: input.groundedQaEnabled === true,
  }
}

export function createGatedHelperState(input: HelperGateInput): HelperPlayerState {
  return createHelperPlayerState(buildHelperGate(input))
}

/**
 * Reads per-deck `helperEnabled` opt-in state. Strictly returns `false` by default
 * (never exposes companion on a deck unless explicitly opted in).
 */
export function readDeckHelperOptIn(
  storage: StorageLike | null | undefined,
  deckKey: string | null | undefined,
): boolean {
  const key = typeof deckKey === 'string' ? deckKey.trim() : ''
  if (!key) return false
  let target = storage
  if (target === undefined && typeof window !== 'undefined') {
    try {
      target = window.localStorage
    } catch {
      return false
    }
  }
  if (!target) return false
  for (const storageKey of COMP4_DECK_OPT_IN_KEYS) {
    try {
      const raw = target.getItem(storageKey)
      if (!raw) continue
      const parsed = JSON.parse(raw)
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) continue
      const entry = (parsed as Record<string, unknown>)[key]
      if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
        const rec = entry as Record<string, unknown>
        if (typeof rec.helperEnabled === 'boolean') {
          return rec.helperEnabled === true
        }
      }
    } catch {
      // Malformed storage entry -> fail closed (false).
    }
  }
  return false
}

export function shouldUseCompanionQaHelper(
  flagEnabled: boolean,
  groundedQaEnabled: boolean,
  deckKey: string | null | undefined,
  storage?: StorageLike | null,
): boolean {
  return (
    flagEnabled === true &&
    groundedQaEnabled === true &&
    readDeckHelperOptIn(storage, deckKey) === true
  )
}

/**
 * Studio's existing published-deck grounded Q&A endpoint (AV-G7.6: zero new answering routes).
 */
export function publishedDeckAskEndpoint(slug: string): string {
  return `/api/publish/${encodeURIComponent(slug)}/ask`
}

export interface HelperCitation {
  kind: 'slide' | 'web'
  label: string
  slideNumber?: number
  href?: string
}

export interface ParsedHelperAnswer {
  grounded: boolean
  refused: boolean
  answerText: string
  citations: HelperCitation[]
  provenanceLine: string | null
}

/**
 * Parses a response from Studio's existing POST /api/publish/[slug]/ask endpoint into
 * a grounded answer or safe refusal (HELPER_REFUSAL_COPY) with zero invented text.
 */
export function parsePublishedAskResponse(raw: unknown): ParsedHelperAnswer {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      grounded: false,
      refused: true,
      answerText: HELPER_REFUSAL_COPY,
      citations: [],
      provenanceLine: null,
    }
  }
  const rec = raw as Record<string, unknown>
  const status = typeof rec.status === 'string' ? rec.status : ''
  const rawAnswer = typeof rec.answer === 'string' ? rec.answer.trim() : ''
  const explicitlyRefused =
    rec.refused === true ||
    rec.grounded === false ||
    status === 'refused' ||
    status === 'ungrounded' ||
    status === 'deferred'

  if (explicitlyRefused || status !== 'answered' || rawAnswer.length === 0) {
    return {
      grounded: false,
      refused: true,
      answerText: HELPER_REFUSAL_COPY,
      citations: [],
      provenanceLine: null,
    }
  }

  const citations: HelperCitation[] = []
  if (Array.isArray(rec.citations)) {
    for (const item of rec.citations) {
      if (!item || typeof item !== 'object') continue
      const c = item as Record<string, unknown>
      const slideNum =
        typeof c.slideNumber === 'number' && Number.isInteger(c.slideNumber) && c.slideNumber > 0
          ? c.slideNumber
          : typeof c.slide_number === 'number' && Number.isInteger(c.slide_number) && c.slide_number > 0
            ? c.slide_number
            : undefined
      const label =
        typeof c.label === 'string' && c.label.trim()
          ? c.label.trim()
          : typeof c.source_label === 'string' && c.source_label.trim()
            ? c.source_label.trim()
            : slideNum
              ? `Slide ${slideNum}`
              : ''
      if (!label) continue
      const kind: 'slide' | 'web' =
        c.kind === 'web' || c.source_kind === 'web' ? 'web' : 'slide'
      const href =
        typeof c.href === 'string'
          ? c.href
          : typeof c.source_url === 'string'
            ? c.source_url
            : undefined
      citations.push({
        kind,
        label,
        ...(slideNum !== undefined ? { slideNumber: slideNum } : {}),
        ...(kind === 'web' && href ? { href } : {}),
      })
    }
  }

  const provenanceLine =
    typeof rec.provenanceLine === 'string' && rec.provenanceLine.trim()
      ? rec.provenanceLine.trim()
      : null

  return {
    grounded: true,
    refused: false,
    answerText: rawAnswer,
    citations,
    provenanceLine,
  }
}

export function statusLabelForHelper(status: HelperPlayerStatus): string {
  switch (status) {
    case 'thinking':
      return 'Thinking'
    case 'speaking':
      return 'Speaking'
    case 'idle':
      return 'Ready'
    case 'absent':
    default:
      return ''
  }
}

/** Sanitizes a companion display label so no private pack ID or path ever leaks to viewers. */
export function safeCompanionDisplayName(raw: string | null | undefined): string {
  const cleaned = typeof raw === 'string' ? raw.trim() : ''
  if (!cleaned) return 'Felix'
  if (/[\\/]|\.(png|webp|json)$|^pack[_-]|^u-[a-z0-9]{12,}$/i.test(cleaned)) return 'Felix'
  return cleaned.slice(0, 32)
}

/**
 * High-contrast palette tokens for CompanionQaHelper in both light and dark themes
 * (every foreground/background pair >= 4.5:1 per WCAG AA & AV-G7.3).
 */
export const COMP4_CONTRAST_TOKENS = Object.freeze({
  light: Object.freeze({
    panelBg: '#ffffff',
    panelFg: '#172320',
    disclosureFg: '#3d514a',
    badgeBg: '#172320',
    badgeFg: '#ffffff',
    buttonBg: '#1f6459',
    buttonFg: '#ffffff',
    secondaryBtnBg: '#eef3f0',
    secondaryBtnFg: '#172320',
    citationBg: '#edf4f1',
    citationFg: '#1a5249',
    refusalBg: '#f6f2e9',
    refusalFg: '#3f3018',
  }),
  dark: Object.freeze({
    panelBg: '#172223',
    panelFg: '#f2f7f5',
    disclosureFg: '#b8cac3',
    badgeBg: '#0b1213',
    badgeFg: '#f8faf9',
    buttonBg: '#236e62',
    buttonFg: '#ffffff',
    secondaryBtnBg: '#233233',
    secondaryBtnFg: '#f2f7f5',
    citationBg: '#203230',
    citationFg: '#b2e3d9',
    refusalBg: '#2b2418',
    refusalFg: '#f5e4c3',
  }),
})

function parseHexChannel(hex: string, offset: number): number {
  const n = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255
  return n <= 0.03928 ? n / 12.92 : Math.pow((n + 0.055) / 1.055, 2.4)
}

export function relativeLuminance(hex: string): number {
  const clean = hex.replace(/^#/, '')
  const full = clean.length === 3
    ? clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2]
    : clean
  const r = parseHexChannel(full, 0)
  const g = parseHexChannel(full, 2)
  const b = parseHexChannel(full, 4)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function contrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA)
  const l2 = relativeLuminance(hexB)
  const lighter = Math.max(l1, l2)
  const darker = Math.min(l1, l2)
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2))
}
