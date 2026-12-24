// COMP-1 Speech Shapes Lip Movement (CA2-327, OWNER-F, CHIEF-ARCHITECT DESIGN.md).
// Pure, import-free, zero DOM/React, zero console.*: safe to run in a bare vm or browser animation frame.
// Feature flag: NEXT_PUBLIC_STUDIO_AVATAR_SPEECH_SHAPES_ENABLED (exact "true", default OFF).
// Ports reference/al.py, reference/last.py, reference/mouth.py, and reference/classes.json.

export const AVATAR_SPEECH_SHAPES_FLAG = 'NEXT_PUBLIC_STUDIO_AVATAR_SPEECH_SHAPES_ENABLED'
/** Read as a literal so Next.js can inline it into client bundles; safe when `process` is absent. */
export const AVATAR_SPEECH_SHAPES_ENABLED =
  typeof process !== 'undefined' && process.env.NEXT_PUBLIC_STUDIO_AVATAR_SPEECH_SHAPES_ENABLED === 'true'

/** Strict flag check: exact string "true" only. */
export function avatarSpeechShapesOn(env: Readonly<Record<string, string | undefined>> | null | undefined): boolean {
  return Boolean(env && env[AVATAR_SPEECH_SHAPES_FLAG] === 'true')
}

export const CMUDICT_COMPACT_URL = '/speech-shapes/cmudict/cmudict.compact.txt'

// ---------------------------------------------------------------------------
// Types & reference constants
// ---------------------------------------------------------------------------

/** The 8 speaking mouth shapes (NEVER "smile" while speaking, DESIGN.md §3). */
export type SpeechShape = 'closed' | 'slight' | 'ah' | 'ee' | 'oh' | 'oo' | 'fv' | 'mbp'

export type SoundClass = 'SIL' | 'VOW' | 'SON' | 'STOP' | 'SIB' | 'WEAK'

export interface SpokenWordToken {
  readonly word: string
  readonly pause: boolean
  readonly mark: string
}

export interface PhoneEntry {
  readonly phone: string
  readonly wordIndex: number
}

export interface AlignedPhoneSegment {
  readonly phone: string
  readonly wordIndex: number
  readonly startSec: number
  readonly endSec: number
}

export interface SpeechShapeCue {
  readonly tSec: number
  readonly mouth: SpeechShape
}

export type SpeechShapesFallbackReason =
  | 'confidence'
  | 'non_english'
  | 'empty_audio'
  | 'empty_text'
  | 'decode_failed'

export interface SpeechShapesTimeline {
  readonly cues: readonly SpeechShapeCue[]
  readonly durationSec: number
  readonly confidence: number
  readonly fallback: boolean
  readonly fallbackReason?: SpeechShapesFallbackReason
}

export interface SpeechShapeSample {
  readonly mouth: SpeechShape
  readonly previousMouth: SpeechShape
  readonly mouthMix: number
}

export type ArticulationEventV2 =
  | { readonly atMs: number; readonly blendMs: number; readonly shape: 'closed'; readonly kind: 'rest' }
  | { readonly atMs: number; readonly blendMs: number; readonly shape: ArticulationOpening; readonly kind: 'vowel' }
  | {
    readonly atMs: number
    readonly blendMs: number
    readonly shape: 'mbp' | 'fv'
    readonly kind: 'contact'
    readonly soundFromMs: number
    readonly soundToMs: number
  }
  | {
    readonly atMs: number
    readonly blendMs: number
    readonly shape: ArticulationOpening
    readonly kind: 'release'
    readonly soundFromMs: number
    readonly soundToMs: number
  }

type ArticulationOpening = Exclude<SpeechShape, 'closed' | 'mbp' | 'fv'>

export interface ArticulationPlanV2 {
  readonly schema: 2
  readonly durationMs: number
  readonly confidence: number
  readonly events: readonly ArticulationEventV2[]
  readonly status: 'aligned' | SpeechShapesFallbackReason
  readonly tongueContacts?: readonly { readonly fromMs: number; readonly toMs: number }[]
  readonly diagnostics: {
    readonly denseContacts: number
    readonly denseReleases: number
    readonly suppressedContacts: number
    readonly suppressedReleases: number
  }
}

export interface CompactCmuDict {
  readonly symbols: readonly string[]
  readonly entries: ReadonlyMap<string, string>
}

export interface SoundClassStats {
  readonly mean: readonly [number, number, number, number, number, number]
  readonly spread: readonly [number, number, number, number, number, number]
}

export type SoundClassModel = Readonly<Record<SoundClass, SoundClassStats>>

/** Exact timing & calm-cue constants from reference/mouth.py and reference/al.py. */
export const SPEECH_SHAPES_LEAD_SEC = 0.05
export const SPEECH_SHAPES_HOLD_SEC = 0.18
export const SPEECH_SHAPES_LIPS_SEC = 0.07
export const SPEECH_SHAPES_REST_SEC = 0.25
export const SPEECH_SHAPES_STRONG_SEC = 0.10
export const SPEECH_SHAPES_FADE_SEC = 0.075
export const SPEECH_SHAPES_CONF_THRESHOLD = 1.3
export const SPEECH_SHAPES_QUIET_VOWEL_DB = -11
export const SPEECH_SHAPES_EMISSION_WEIGHT = 0.35
export const SPEECH_SHAPES_DUR_SPREAD = 0.3
export const SPEECH_SHAPES_PAUSE_PENALTY = -18

export const SOUND_CLASSES: readonly SoundClass[] = Object.freeze(['SIL', 'VOW', 'SON', 'STOP', 'SIB', 'WEAK'])

/** Exact acoustic class means and spreads from reference/classes.json. */
export const SPEECH_SHAPES_CLASSES: SoundClassModel = Object.freeze({
  SIL: Object.freeze({
    mean: Object.freeze([-45.54, 0.34, 0.08, -0.08, -0.31, -0.81] as const),
    spread: Object.freeze([2.5, 2.5, 2.5, 2.5, 2.5, 7.1] as const),
  }),
  VOW: Object.freeze({
    mean: Object.freeze([-2.31, 11.14, -0.74, -10.72, -30.89, -0.13] as const),
    spread: Object.freeze([2.5, 2.5, 7.6, 7.21, 8.64, 5.97] as const),
  }),
  SON: Object.freeze({
    mean: Object.freeze([-4.76, 12.4, -13.18, -23.66, -36.52, -0.61] as const),
    spread: Object.freeze([5.14, 2.5, 7.45, 7.67, 7.43, 9.34] as const),
  }),
  STOP: Object.freeze({
    mean: Object.freeze([-22.52, 6.93, -8.42, -10.66, -15.24, 1.76] as const),
    spread: Object.freeze([13.27, 7.65, 9.28, 11.84, 13.12, 21.64] as const),
  }),
  SIB: Object.freeze({
    mean: Object.freeze([-14.36, -7.42, -18.75, -14.23, -1.12, -1.96] as const),
    spread: Object.freeze([6.53, 15.61, 7.08, 7.78, 4.88, 10.17] as const),
  }),
  WEAK: Object.freeze({
    mean: Object.freeze([-23.47, 2.5, -5.78, -4.71, -7.48, -1.69] as const),
    spread: Object.freeze([9.0, 8.72, 8.0, 8.48, 9.79, 14.74] as const),
  }),
})

const VOWELS = new Set([
  'AA', 'AE', 'AH', 'AO', 'AW', 'AY', 'EH', 'ER', 'EY', 'IH', 'IY', 'OW', 'OY', 'UH', 'UW',
])
const SONORANTS = new Set(['M', 'N', 'NG', 'L', 'R', 'W', 'Y'])
const STOPS = new Set(['P', 'B', 'T', 'D', 'K', 'G', 'DH'])
const SIBILANTS = new Set(['S', 'Z', 'SH', 'ZH', 'CH', 'JH'])
const LONG_DIPHTHONGS = new Set(['AY', 'AW', 'OY', 'OW', 'EY'])
const LONG_VOWELS = new Set(['AA', 'AE', 'AO', 'IY', 'UW', 'ER'])

const CONSONANT_DUR_MS: Readonly<Record<string, number>> = Object.freeze({
  S: 95, Z: 80, SH: 100, ZH: 80, CH: 105, JH: 85,
  F: 85, V: 55, TH: 75, HH: 50,
  M: 68, N: 60, NG: 65, L: 60, R: 55, W: 58, Y: 50,
  P: 85, B: 68, T: 68, D: 52, K: 80, G: 62, DH: 42,
})

/** Exact 46-entry letter-to-sound fallback table from reference/last.py `RULE`. */
const LETTER_RULES: readonly (readonly [string, readonly string[]])[] = Object.freeze([
  ['tion', ['SH', 'AH0', 'N']],
  ['igh', ['AY1']],
  ['ee', ['IY1']],
  ['ea', ['IY1']],
  ['ie', ['IY1']],
  ['ei', ['EY1']],
  ['oo', ['UW1']],
  ['ou', ['AW1']],
  ['ow', ['OW1']],
  ['ew', ['UW1']],
  ['oa', ['OW1']],
  ['ai', ['EY1']],
  ['ay', ['EY1']],
  ['ch', ['CH']],
  ['sh', ['SH']],
  ['th', ['TH']],
  ['ng', ['NG']],
  ['qu', ['K', 'W']],
  ['ck', ['K']],
  ['ph', ['F']],
  ['a', ['AE1']],
  ['e', ['EH1']],
  ['i', ['IH1']],
  ['y', ['IY0']],
  ['o', ['AA1']],
  ['u', ['AH1']],
  ['b', ['B']],
  ['c', ['K']],
  ['d', ['D']],
  ['f', ['F']],
  ['g', ['G']],
  ['h', ['HH']],
  ['j', ['JH']],
  ['k', ['K']],
  ['l', ['L']],
  ['m', ['M']],
  ['n', ['N']],
  ['p', ['P']],
  ['r', ['R']],
  ['s', ['S']],
  ['t', ['T']],
  ['v', ['V']],
  ['w', ['W']],
  ['x', ['K', 'S']],
  ['z', ['Z']],
])

// ---------------------------------------------------------------------------
// Step A: Text normalization & word tokenization (DESIGN.md §2A)
// ---------------------------------------------------------------------------

const ONES = [
  'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine',
  'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen',
]
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']

const ORDINAL_MAP: Readonly<Record<string, string>> = Object.freeze({
  one: 'first',
  two: 'second',
  three: 'third',
  five: 'fifth',
  eight: 'eighth',
  nine: 'ninth',
  twelve: 'twelfth',
})

function underThousandToWords(n: number): string {
  const parts: string[] = []
  const h = Math.floor(n / 100)
  const rem = n % 100
  if (h > 0) parts.push(`${ONES[h]} hundred`)
  if (rem > 0) {
    if (rem < 20) {
      parts.push(ONES[rem]!)
    } else {
      const t = Math.floor(rem / 10)
      const o = rem % 10
      parts.push(o > 0 ? `${TENS[t]} ${ONES[o]}` : TENS[t]!)
    }
  }
  return parts.join(' ')
}

export function integerToWords(raw: number): string {
  if (!Number.isFinite(raw)) return ''
  const n = Math.floor(Math.abs(raw))
  if (n === 0) return 'zero'
  const scales: readonly [number, string][] = [
    [1_000_000_000, 'billion'],
    [1_000_000, 'million'],
    [1_000, 'thousand'],
    [1, ''],
  ]
  const parts: string[] = []
  let rem = n
  for (const [unit, label] of scales) {
    if (rem >= unit) {
      const chunk = Math.floor(rem / unit)
      rem %= unit
      const words = underThousandToWords(chunk)
      parts.push(label ? `${words} ${label}` : words)
    }
  }
  return parts.join(' ')
}

function twoDigitToWords(n: number): string {
  if (n < 20) return ONES[n]!
  const t = Math.floor(n / 10)
  const o = n % 10
  return o > 0 ? `${TENS[t]} ${ONES[o]}` : TENS[t]!
}

function yearToWords(n: number): string {
  if (n === 2000) return 'two thousand'
  if (n >= 2001 && n <= 2009) return `two thousand ${ONES[n - 2000]}`
  if (n >= 2010 && n <= 2099) return `twenty ${twoDigitToWords(n - 2000)}`
  if (n === 1900) return 'nineteen hundred'
  if (n >= 1901 && n <= 1909) return `nineteen oh ${ONES[n - 1900]}`
  if (n >= 1910 && n <= 1999) return `nineteen ${twoDigitToWords(n - 1900)}`
  return integerToWords(n)
}

function decimalToWords(raw: string): string {
  const clean = raw.replace(/,/g, '')
  const [intPart, fracPart] = clean.split('.')
  const intVal = Number(intPart || '0')
  const head = integerToWords(intVal)
  if (!fracPart) return head
  const digits = fracPart.split('').map(d => ONES[Number(d)] ?? '').filter(Boolean).join(' ')
  return digits ? `${head} point ${digits}` : head
}

function ordinalToWords(n: number): string {
  const base = integerToWords(n)
  const words = base.split(' ')
  const last = words[words.length - 1] ?? ''
  if (Object.prototype.hasOwnProperty.call(ORDINAL_MAP, last)) {
    words[words.length - 1] = ORDINAL_MAP[last]!
  } else if (last.endsWith('y')) {
    words[words.length - 1] = `${last.slice(0, -1)}ieth`
  } else {
    words[words.length - 1] = `${last}th`
  }
  return words.join(' ')
}

/** Detects non-English script text so §4 fallback engages cleanly. */
export function isLikelyEnglishText(text: string): boolean {
  if (typeof text !== 'string' || !text.trim()) return false
  const nonLatin = text.match(/[\u0370-\u03ff\u0400-\u05ff\u0600-\u06ff\u0900-\u0e7f\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g)
  if (!nonLatin || nonLatin.length === 0) return true
  const latin = text.match(/[A-Za-z]/g)
  const latinCount = latin ? latin.length : 0
  return latinCount > 0 && nonLatin.length / (latinCount + nonLatin.length) < 0.2
}

/**
 * Normalizes numbers, currency, percentages, years, ordinals, and codes into spoken words
 * while preserving pause punctuation (`. , ; : ! ?`).
 */
export function normalizeSpokenText(text: string): string {
  if (typeof text !== 'string') return ''
  let s = text.replace(/[\u2018\u2019]/g, "'").replace(/[\u2013\u2014]/g, ' ')

  // Currency: $26,198 or $12.50, €, £
  s = s.replace(/([$€£])(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?/g, (_m, sym: string, whole: string, cents?: string) => {
    const val = Number(whole.replace(/,/g, ''))
    const unit = sym === '€' ? (val === 1 ? 'euro' : 'euros') : sym === '£' ? (val === 1 ? 'pound' : 'pounds') : (val === 1 ? 'dollar' : 'dollars')
    const main = `${integerToWords(val)} ${unit}`
    if (!cents) return main
    const cVal = Number(cents.length === 1 ? `${cents}0` : cents)
    if (cVal === 0) return main
    const subUnit = sym === '£' ? (cVal === 1 ? 'penny' : 'pence') : (cVal === 1 ? 'cent' : 'cents')
    return `${main} and ${integerToWords(cVal)} ${subUnit}`
  })

  // Percentages: 12%, 3.5%
  s = s.replace(/(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?%/g, (_m, whole: string, frac?: string) => {
    const num = frac ? decimalToWords(`${whole}.${frac}`) : integerToWords(Number(whole.replace(/,/g, '')))
    return `${num} percent`
  })

  // Alphanumeric codes: Q3 -> q three, FY26 -> f y twenty six, v2 -> v two
  s = s.replace(/\b([A-Za-z]{1,2})(\d{1,2})\b/g, (_m, letters: string, digits: string) => {
    const spelledLetters = letters.toLowerCase().split('').join(' ')
    const num = integerToWords(Number(digits))
    return `${spelledLetters} ${num}`
  })

  // Ordinals: 1st, 2nd, 3rd, 4th
  s = s.replace(/\b(\d+)(?:st|nd|rd|th)\b/gi, (_m, digits: string) => ordinalToWords(Number(digits)))

  // Decimal numbers: 3.14
  s = s.replace(/\b(\d{1,3}(?:,\d{3})+|\d+)\.(\d+)\b/g, (_m, whole: string, frac: string) => decimalToWords(`${whole}.${frac}`))

  // Standalone 4-digit years (1900..2099, no commas)
  s = s.replace(/\b(19\d\d|20\d\d)\b/g, (_m, yr: string) => yearToWords(Number(yr)))

  // Remaining integers (with optional commas)
  s = s.replace(/\b(\d{1,3}(?:,\d{3})+|\d+)\b/g, (_m, num: string) => integerToWords(Number(num.replace(/,/g, ''))))

  // Hyphens between letters act as word boundaries
  s = s.replace(/([A-Za-z])-([A-Za-z])/g, '$1 $2')

  return s
}

/** Tokenizes normalized text into words + pause-punctuation flags matching reference/al.py `words()`. */
export function tokenizeSpokenWords(text: string): SpokenWordToken[] {
  const normalized = normalizeSpokenText(text)
  const out: SpokenWordToken[] = []
  const re = /([A-Za-z']+)([.,;:!?]*)/g
  let match: RegExpExecArray | null
  while ((match = re.exec(normalized)) !== null) {
    const word = match[1]!.toLowerCase().replace(/^'+|'+$/g, '')
    const mark = match[2] ?? ''
    if (!word) continue
    out.push({ word, pause: mark.length > 0, mark })
  }
  return out
}

// ---------------------------------------------------------------------------
// Step B: Compact CMUdict parser & letter-to-sound rules (reference/last.py)
// ---------------------------------------------------------------------------

/** Parses `public/speech-shapes/cmudict/cmudict.compact.txt` into a fast O(1) lookup map. */
export function parseCompactCmuDict(text: string): CompactCmuDict {
  const symbols: string[] = new Array(128).fill('')
  const entries = new Map<string, string>()
  if (typeof text !== 'string' || !text.length) return { symbols, entries }

  const lines = text.split('\n')
  let start = 0
  if (lines[0]?.startsWith('#SYMS ')) {
    const pairs = lines[0].slice(6).trim().split(' ')
    for (const pair of pairs) {
      if (pair.length >= 3 && pair.charAt(1) === ':') {
        const code = pair.charCodeAt(0)
        if (code >= 0 && code < 128) symbols[code] = pair.slice(2)
      }
    }
    start = 1
  }

  for (let i = start; i < lines.length; i++) {
    const line = lines[i]
    if (!line) continue
    const sp = line.indexOf(' ')
    if (sp <= 0) continue
    const word = line.slice(0, sp)
    const encoded = line.slice(sp + 1).trim()
    if (encoded) entries.set(word, encoded)
  }

  return { symbols, entries }
}

/** Exact port of reference/last.py `letters(w)` fallback rule table. */
export function lettersToPhones(word: string): string[] {
  let w = word.toLowerCase().replace(/'/g, '')
  if (w.length > 3 && w.endsWith('e')) w = w.slice(0, -1)
  w = w.replace(/(.)\1/g, (m, ch: string) => (ch === 'e' || ch === 'o' ? m : ch))
  const out: string[] = []
  while (w.length > 0) {
    let matched = false
    for (let i = 0; i < LETTER_RULES.length; i++) {
      const [prefix, phones] = LETTER_RULES[i]!
      if (w.startsWith(prefix)) {
        for (let j = 0; j < phones.length; j++) out.push(phones[j]!)
        w = w.slice(prefix.length)
        matched = true
        break
      }
    }
    if (!matched) w = w.slice(1)
  }
  return out
}

/** Looks up one word in CompactCmuDict, falling back to `lettersToPhones`. */
export function lookupWordPhones(word: string, dict?: CompactCmuDict | null): string[] {
  const key = word.toLowerCase().replace(/^'+|'+$/g, '')
  if (!key) return []
  if (dict) {
    const encoded = dict.entries.get(key)
    if (encoded) {
      const decoded: string[] = new Array(encoded.length)
      let ok = true
      for (let i = 0; i < encoded.length; i++) {
        const sym = dict.symbols[encoded.charCodeAt(i)]
        if (!sym) { ok = false; break }
        decoded[i] = sym
      }
      if (ok && decoded.length > 0) return decoded
    }
  }
  const fallback = lettersToPhones(key)
  return fallback.length > 0 ? fallback : ['AH0']
}

/** Builds the SIL-delimited phone sequence matching reference/al.py `phones(W)`. */
export function wordsToPhones(words: readonly SpokenWordToken[], dict?: CompactCmuDict | null): PhoneEntry[] {
  const out: PhoneEntry[] = [{ phone: 'SIL', wordIndex: -1 }]
  for (let i = 0; i < words.length; i++) {
    const token = words[i]!
    const phones = lookupWordPhones(token.word, dict)
    for (let j = 0; j < phones.length; j++) {
      out.push({ phone: phones[j]!, wordIndex: i })
    }
    out.push({ phone: 'SIL', wordIndex: token.pause ? -2 : -1 })
  }
  return out
}

// ---------------------------------------------------------------------------
// Step C: Sound classes, durations, FFT features, Viterbi DP & conf()
// ---------------------------------------------------------------------------

export function soundClassOf(phone: string): SoundClass {
  if (phone === 'SIL') return 'SIL'
  const base = phone.replace(/\d/g, '')
  if (VOWELS.has(base)) return 'VOW'
  if (SONORANTS.has(base)) return 'SON'
  if (STOPS.has(base)) return 'STOP'
  if (SIBILANTS.has(base)) return 'SIB'
  return 'WEAK'
}

export function soundClassIndex(c: SoundClass): number {
  switch (c) {
    case 'SIL': return 0
    case 'VOW': return 1
    case 'SON': return 2
    case 'STOP': return 3
    case 'SIB': return 4
    case 'WEAK': return 5
  }
}

/** Expected phone duration in ms matching reference/al.py `dur(p)`. */
export function phoneDurationMs(phone: string): number {
  const base = phone.replace(/\d/g, '')
  const last = phone.charAt(phone.length - 1)
  const stressed = last === '1' || last === '2'
  if (LONG_DIPHTHONGS.has(base)) return stressed ? 150 : 100
  if (VOWELS.has(base)) return stressed ? (LONG_VOWELS.has(base) ? 120 : 95) : 58
  return CONSONANT_DUR_MS[base] ?? 65
}

// Radix-2 Cooley-Tukey FFT cache (precomputed bit-reversal & twiddle tables per size N)
interface FftPlan {
  readonly n: number
  readonly rev: Uint32Array
  readonly cos: Float64Array
  readonly sin: Float64Array
}

const fftPlanCache = new Map<number, FftPlan>()

function getFftPlan(n: number): FftPlan {
  const cached = fftPlanCache.get(n)
  if (cached) return cached
  const bits = Math.round(Math.log2(n))
  const rev = new Uint32Array(n)
  for (let i = 0; i < n; i++) {
    let x = i
    let y = 0
    for (let b = 0; b < bits; b++) {
      y = (y << 1) | (x & 1)
      x >>= 1
    }
    rev[i] = y
  }
  const half = n >> 1
  const cos = new Float64Array(half)
  const sin = new Float64Array(half)
  for (let i = 0; i < half; i++) {
    const angle = (-2 * Math.PI * i) / n
    cos[i] = Math.cos(angle)
    sin[i] = Math.sin(angle)
  }
  const plan: FftPlan = { n, rev, cos, sin }
  fftPlanCache.set(n, plan)
  return plan
}

function fftInPlace(re: Float64Array, im: Float64Array, plan: FftPlan): void {
  const { n, rev, cos, sin } = plan
  for (let i = 0; i < n; i++) {
    const j = rev[i]!
    if (j > i) {
      const tr = re[i]!; re[i] = re[j]!; re[j] = tr
      const ti = im[i]!; im[i] = im[j]!; im[j] = ti
    }
  }
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1
    const step = n / size
    for (let i = 0; i < n; i += size) {
      for (let j = 0; j < half; j++) {
        const twIdx = j * step
        const wr = cos[twIdx]!
        const wi = sin[twIdx]!
        const k = i + j
        const l = k + half
        const lr = re[l]!
        const li = im[l]!
        const tr = wr * lr - wi * li
        const ti = wr * li + wi * lr
        re[l] = re[k]! - tr
        im[l] = im[k]! - ti
        re[k] = re[k]! + tr
        im[k] = im[k]! + ti
      }
    }
  }
}

function percentile(values: Float64Array, p: number): number {
  const len = values.length
  if (len === 0) return 0
  const sorted = new Float64Array(values)
  sorted.sort()
  if (len === 1) return sorted[0]!
  const pos = (p / 100) * (len - 1)
  const lo = Math.floor(pos)
  const hi = Math.min(len - 1, lo + 1)
  const frac = pos - lo
  return sorted[lo]! * (1 - frac) + sorted[hi]! * frac
}

export interface SpeechFeatures {
  /** Flat row-major Float64Array of length frameCount * 6. */
  readonly data: Float64Array
  readonly frameCount: number
  readonly durationSec: number
}

/**
 * Extracts 6 acoustic features per 10 ms frame (25 ms Hann window) matching reference/al.py `feats(x, r)`.
 * Features: [totalDbRel95, band100_500RelTotal, band500_1100RelTotal, band1100_3000RelTotal, band3500_7800RelTotal, delta40ms].
 */
export function extractSpeechFeatures(pcm: Float32Array | readonly number[], sampleRate: number): SpeechFeatures {
  if (!pcm || pcm.length === 0 || !Number.isFinite(sampleRate) || sampleRate <= 0) {
    return { data: new Float64Array(0), frameCount: 0, durationSec: 0 }
  }
  const h = Math.max(1, Math.floor(sampleRate * 0.01))
  const winLen = Math.max(4, Math.floor(sampleRate * 0.025))
  const T = Math.floor(pcm.length / h)
  const durationSec = pcm.length / sampleRate
  if (T <= 0) return { data: new Float64Array(0), frameCount: 0, durationSec }

  // Next power of two >= winLen for fast O(N log N) FFT (band means are scale-invariant to zero-padding).
  let fftSize = 64
  while (fftSize < winLen) fftSize <<= 1
  const plan = getFftPlan(fftSize)
  const halfBins = (fftSize >> 1) + 1

  // Symmetric Hann window matching np.hanning(winLen)
  const hann = new Float64Array(winLen)
  const denom = winLen > 1 ? winLen - 1 : 1
  for (let k = 0; k < winLen; k++) {
    hann[k] = 0.5 - 0.5 * Math.cos((2 * Math.PI * k) / denom)
  }

  // Band bin ranges [loBin, hiBin) for f = k * sampleRate / fftSize
  const bandRange = (loHz: number, hiHz: number): [number, number] => {
    const lo = Math.max(0, Math.ceil((loHz * fftSize) / sampleRate))
    const hi = Math.min(halfBins, Math.ceil((hiHz * fftSize) / sampleRate))
    return [lo, Math.max(lo, hi)]
  }
  const r0 = bandRange(80, 8000)
  const r1 = bandRange(100, 500)
  const r2 = bandRange(500, 1100)
  const r3 = bandRange(1100, 3000)
  const r4 = bandRange(3500, 7800)

  const m0 = new Float64Array(T)
  const m1 = new Float64Array(T)
  const m2 = new Float64Array(T)
  const m3 = new Float64Array(T)
  const m4 = new Float64Array(T)

  const re = new Float64Array(fftSize)
  const im = new Float64Array(fftSize)
  const padLeft = Math.floor(winLen / 2)
  const srcLen = pcm.length

  const bandMean = (lo: number, hi: number): number => {
    const count = hi - lo
    if (count <= 0) return 0
    let sum = 0
    for (let k = lo; k < hi; k++) {
      const rv = re[k]!
      const iv = im[k]!
      sum += rv * rv + iv * iv
    }
    return sum / count
  }

  for (let i = 0; i < T; i++) {
    re.fill(0)
    im.fill(0)
    const base = i * h - padLeft
    for (let k = 0; k < winLen; k++) {
      const idx = base + k
      const s = idx >= 0 && idx < srcLen ? pcm[idx]! : 0
      re[k] = (Number.isFinite(s) ? s : 0) * hann[k]!
    }
    fftInPlace(re, im, plan)
    m0[i] = bandMean(r0[0], r0[1])
    m1[i] = bandMean(r1[0], r1[1])
    m2[i] = bandMean(r2[0], r2[1])
    m3[i] = bandMean(r3[0], r3[1])
    m4[i] = bandMean(r4[0], r4[1])
  }

  const p95Power = percentile(m0, 95)
  const floor = Math.max(p95Power * Math.pow(10, -4.6), 1e-24)
  const log10Scale = 10 / Math.LN10

  const L = new Float64Array(T)
  const B1 = new Float64Array(T)
  const B2 = new Float64Array(T)
  const B3 = new Float64Array(T)
  const B4 = new Float64Array(T)
  for (let i = 0; i < T; i++) {
    L[i] = Math.log(m0[i]! + floor) * log10Scale
    B1[i] = Math.log(m1[i]! + floor) * log10Scale
    B2[i] = Math.log(m2[i]! + floor) * log10Scale
    B3[i] = Math.log(m3[i]! + floor) * log10Scale
    B4[i] = Math.log(m4[i]! + floor) * log10Scale
  }

  const pk = percentile(L, 95)
  const data = new Float64Array(T * 6)
  for (let i = 0; i < T; i++) {
    const a0 = Math.max(L[i]! - pk, -70)
    const a1 = Math.max(B1[i]! - pk, -70)
    const a2 = Math.max(B2[i]! - pk, -70)
    const a3 = Math.max(B3[i]! - pk, -70)
    const a4 = Math.max(B4[i]! - pk, -70)
    const d = i >= 2 && i < T - 2 ? L[i + 2]! - L[i - 2]! : 0
    const off = i * 6
    data[off] = a0
    data[off + 1] = a1 - a0
    data[off + 2] = a2 - a0
    data[off + 3] = a3 - a0
    data[off + 4] = a4 - a0
    data[off + 5] = d
  }

  return { data, frameCount: T, durationSec }
}

/** Precomputes per-frame Gaussian log-likelihoods for all 6 sound classes. */
function computeFrameEmissions(
  features: SpeechFeatures,
  model: SoundClassModel,
): { readonly frameLogLik: readonly Float64Array[]; readonly prefixSums: readonly Float64Array[] } {
  const T = features.frameCount
  const data = features.data
  const frameLogLik: Float64Array[] = new Array(6)
  const prefixSums: Float64Array[] = new Array(6)

  for (let ci = 0; ci < 6; ci++) {
    const clsName = SOUND_CLASSES[ci]!
    const stats = model[clsName]
    const mean = stats.mean
    const spread = stats.spread
    let logSpreadSum = 0
    for (let k = 0; k < 6; k++) logSpreadSum += Math.log(spread[k]!)

    const ll = new Float64Array(T)
    const ps = new Float64Array(T + 1)
    let running = 0
    for (let t = 0; t < T; t++) {
      const off = t * 6
      let sq = 0
      for (let k = 0; k < 6; k++) {
        const z = (data[off + k]! - mean[k]!) / spread[k]!
        sq += z * z
      }
      const val = -0.5 * sq - logSpreadSum
      ll[t] = val
      running += val * SPEECH_SHAPES_EMISSION_WEIGHT
      ps[t + 1] = running
    }
    frameLogLik[ci] = ll
    prefixSums[ci] = ps
  }

  return { frameLogLik, prefixSums }
}

export interface ViterbiAlignmentResult {
  readonly segments: readonly AlignedPhoneSegment[]
  readonly scorePerFrame: number
  readonly confidence: number
}

/**
 * Semi-Markov Viterbi DP forced alignment matching reference/al.py `align()` and reference/last.py `conf()`.
 */
export function alignPhonesViterbi(
  features: SpeechFeatures,
  phoneSeq: readonly PhoneEntry[],
  model: SoundClassModel = SPEECH_SHAPES_CLASSES,
  lam = 1.0,
): ViterbiAlignmentResult {
  const T = features.frameCount
  const P = phoneSeq.length
  if (T <= 0 || P === 0) {
    return { segments: [], scorePerFrame: -Infinity, confidence: 15 }
  }

  const { frameLogLik, prefixSums } = computeFrameEmissions(features, model)

  // Pre-pause final syllable lengthening (1.7x), exact port of al.py lines 43-50
  const lengthened = new Uint8Array(P)
  for (let n = 0; n < P; n++) {
    const entry = phoneSeq[n]!
    if (entry.phone === 'SIL' && (entry.wordIndex === -2 || n === P - 1)) {
      let m = n - 1
      while (m > 0 && phoneSeq[m]!.phone !== 'SIL') {
        lengthened[m] = 1
        if (soundClassOf(phoneSeq[m]!.phone) === 'VOW') break
        m--
      }
    }
  }

  const expectedDur = new Float64Array(P)
  let totalExpectedMs = 0
  for (let n = 0; n < P; n++) {
    const p = phoneSeq[n]!.phone
    const d = p === 'SIL' ? 0 : phoneDurationMs(p) * (lengthened[n] ? 1.7 : 1)
    expectedDur[n] = d
    totalExpectedMs += d
  }

  let speechFrames = 0
  for (let t = 0; t < T; t++) {
    if (features.data[t * 6]! > -36) speechFrames++
  }
  const speechMs = speechFrames * 10
  const rawScale = totalExpectedMs > 0 ? speechMs / totalExpectedMs : 1
  const k = Math.max(0.6, Math.min(1.7, rawScale))

  // Check if default max durations can cover T; only expand edge silence if audio is extraordinarily padded.
  let defaultMaxFrames = 0
  for (let n = 0; n < P; n++) defaultMaxFrames += phoneSeq[n]!.phone === 'SIL' ? Math.min(T, 100) : Math.min(T, 45)
  const edgeSilMax = defaultMaxFrames < T ? T : Math.min(T, 100)

  const NEG_INF = -1e18
  let S = new Float64Array(T + 1)
  S.fill(NEG_INF)
  S[0] = 0
  let N = new Float64Array(T + 1)
  const back: Uint16Array[] = new Array(P)
  const penBuf = new Float64Array(Math.max(edgeSilMax, 45) + 1)

  let minReach = 0
  let maxReach = 0

  for (let n = 0; n < P; n++) {
    const entry = phoneSeq[n]!
    const isSil = entry.phone === 'SIL'
    const e = prefixSums[soundClassIndex(soundClassOf(entry.phone))]!
    N.fill(NEG_INF)
    const B = new Uint16Array(T + 1)

    let lo: number
    let hi: number
    if (isSil) {
      const edge = n === 0 || n === P - 1
      lo = 0
      hi = edge ? edgeSilMax : Math.min(T, 100)
      if (edge || entry.wordIndex === -2) {
        for (let d = 0; d <= hi; d++) {
          penBuf[d] = edge || d >= 6 ? 0 : -4
        }
      } else {
        penBuf[0] = 0
        for (let d = 1; d <= hi; d++) {
          penBuf[d] = SPEECH_SHAPES_PAUSE_PENALTY - 0.6 * Math.max(0, d - 8)
        }
      }
    } else {
      const mu = Math.log(Math.max(1e-6, (expectedDur[n]! * k) / 10))
      lo = 2
      hi = Math.min(T, 45)
      for (let d = 2; d <= hi; d++) {
        const z = (Math.log(d) - mu) / SPEECH_SHAPES_DUR_SPREAD
        penBuf[d] = -lam * 0.5 * z * z
      }
    }

    let nextMin = T + 1
    let nextMax = -1
    for (let d = lo; d <= hi; d++) {
      const pen = penBuf[d]!
      const tStart = minReach + d
      const tEnd = Math.min(T, maxReach + d)
      if (tStart > tEnd) continue
      if (tStart < nextMin) nextMin = tStart
      if (tEnd > nextMax) nextMax = tEnd
      for (let t = tStart; t <= tEnd; t++) {
        const prev = S[t - d]!
        if (prev <= NEG_INF * 0.5) continue
        const score = prev + (e[t]! - e[t - d]!) + pen
        if (score > N[t]!) {
          N[t] = score
          B[t] = d
        }
      }
    }
    minReach = nextMin <= nextMax ? nextMin : 0
    maxReach = nextMin <= nextMax ? nextMax : T

    // Swap buffers to avoid per-phone Float64Array allocations
    const tmp = S
    S = N
    N = tmp
    back[n] = B
  }

  // Backtrack segments
  const segments: AlignedPhoneSegment[] = new Array(P)
  let t = T
  for (let n = P - 1; n >= 0; n--) {
    const d = back[n]![t]!
    const startFrame = Math.max(0, t - d)
    segments[n] = {
      phone: phoneSeq[n]!.phone,
      wordIndex: phoneSeq[n]!.wordIndex,
      startSec: startFrame * 0.01,
      endSec: t * 0.01,
    }
    t = startFrame
  }

  // Compute match confidence matching reference/last.py `conf()`
  const labels = new Uint8Array(T) // 0 = SIL
  for (let n = 0; n < P; n++) {
    const seg = segments[n]!
    const ci = soundClassIndex(soundClassOf(seg.phone))
    const a = Math.max(0, Math.min(T, Math.round(seg.startSec * 100)))
    const b = Math.max(0, Math.min(T, Math.round(seg.endSec * 100)))
    for (let f = a; f < b; f++) labels[f] = ci
  }

  let gapSum = 0
  for (let f = 0; f < T; f++) {
    let best = -Infinity
    for (let ci = 0; ci < 6; ci++) {
      const v = frameLogLik[ci]![f]!
      if (v > best) best = v
    }
    const chosen = frameLogLik[labels[f]!]![f]!
    gapSum += Math.min(best - chosen, 15)
  }
  const confidence = gapSum / T

  return {
    segments,
    scorePerFrame: S[T]! / T,
    confidence,
  }
}

// ---------------------------------------------------------------------------
// Step D: Calm mouth cues (exact port of reference/mouth.py)
// ---------------------------------------------------------------------------

export interface PhoneMouthSpec {
  readonly mouth: SpeechShape
  readonly priority: number
}

/** Exact phoneme -> mouth shape & priority mapping from reference/mouth.py `shape(p)`. */
export function shapeForPhone(phone: string): readonly PhoneMouthSpec[] {
  const base = phone.replace(/\d/g, '')
  const last = phone.charAt(phone.length - 1)
  const stressed = last === '1' || last === '2'

  if (base === 'M' || base === 'B' || base === 'P') return [{ mouth: 'mbp', priority: 3 }]
  if (base === 'F' || base === 'V') return [{ mouth: 'fv', priority: 3 }]
  if (base === 'UW' || base === 'W') return [{ mouth: 'oo', priority: stressed || base === 'W' ? 2 : 1 }]
  if (base === 'UH') return [{ mouth: 'oo', priority: 1.5 }]
  if (base === 'OW' || base === 'AO') return [{ mouth: 'oh', priority: stressed ? 2 : 1 }]
  if (base === 'OY') return [{ mouth: 'oh', priority: 2 }, { mouth: 'ee', priority: 1 }]
  if (base === 'AA' || base === 'AE') return [{ mouth: stressed ? 'ah' : 'slight', priority: stressed ? 2 : 1 }]
  if (base === 'AH') return stressed ? [{ mouth: 'ah', priority: 1.8 }] : [{ mouth: 'slight', priority: 1 }]
  if (base === 'AY') return [{ mouth: 'ah', priority: 2 }, { mouth: 'ee', priority: 1.2 }]
  if (base === 'AW') return [{ mouth: 'ah', priority: 2 }, { mouth: 'oo', priority: 1.2 }]
  if (base === 'IY' || base === 'EY') return [{ mouth: 'ee', priority: stressed ? 2 : 1 }]
  if (base === 'EH') return [{ mouth: stressed ? 'ee' : 'slight', priority: stressed ? 1.6 : 1 }]
  if (base === 'IH' || base === 'ER') return [{ mouth: 'slight', priority: stressed ? 1.2 : 1 }]
  return []
}

const strengths = new WeakMap<SpeechShapeCue, number>()

function speechCue(tSec: number, mouth: SpeechShape, priority: number): SpeechShapeCue {
  const cue = { tSec, mouth }
  strengths.set(cue, priority)
  return cue
}

interface CueEvent {
  start: number
  end: number
  mouth: SpeechShape
  priority: number
}

function softenQuietOpening(spec: PhoneMouthSpec, segment: AlignedPhoneSegment, features: SpeechFeatures): PhoneMouthSpec {
  if ((spec.mouth !== 'ah' && spec.mouth !== 'ee' && spec.mouth !== 'oh') || features.frameCount === 0) return spec
  const first = Math.max(0, Math.min(features.frameCount - 1, Math.floor(segment.startSec * 100)))
  const end = Math.max(first + 1, Math.min(features.frameCount, Math.floor(segment.endSec * 100)))
  let sumDb = 0
  for (let frame = first; frame < end; frame++) sumDb += features.data[frame * 6]!
  return sumDb / (end - first) < SPEECH_SHAPES_QUIET_VOWEL_DB
    ? { mouth: 'slight', priority: Math.min(spec.priority, 1.2) }
    : spec
}

/**
 * Turns aligned phoneme segments + loudness features into calm cues matching reference/mouth.py `cues()`.
 * Applies the 50 ms lead ONCE on non-"closed" cues (never double-lead during playback).
 */
export function buildCalmCues(
  segments: readonly AlignedPhoneSegment[],
  features: SpeechFeatures,
  durationSec: number,
): SpeechShapeCue[] {
  let ev: CueEvent[] = []

  for (let si = 0; si < segments.length; si++) {
    const seg = segments[si]!
    const a = seg.startSec
    const b = seg.endSec
    if (seg.phone === 'SIL') {
      if (b - a >= 0.1 || a === 0) {
        ev.push({ start: a, end: b, mouth: 'closed', priority: 4 })
      }
      continue
    }
    const shapes = shapeForPhone(seg.phone)
    for (let i = 0; i < shapes.length; i++) {
      const { mouth, priority } = softenQuietOpening(shapes[i]!, seg, features)
      const x = a + (b - a) * i * 0.55
      const y = i === shapes.length - 1 ? b : a + (b - a) * 0.55
      ev.push({ start: x, end: y, mouth, priority })
    }
  }

  ev.push({ start: durationSec, end: durationSec + 1, mouth: 'closed', priority: 4 })

  // Apply 50 ms lead ONCE on non-"closed" cues (reference/mouth.py line 31)
  for (let i = 0; i < ev.length; i++) {
    const e = ev[i]!
    if (e.mouth !== 'closed') {
      e.start = Math.max(0, e.start - SPEECH_SHAPES_LEAD_SEC)
    }
  }

  // Iterative merge + calm-dial resolution (reference/mouth.py lines 33-51)
  let changed = true
  let guard = 0
  const maxIter = ev.length * 6 + 64
  while (changed && guard++ < maxIter) {
    changed = false
    const merged: CueEvent[] = []
    for (let i = 0; i < ev.length; i++) {
      const e = ev[i]!
      const prev = merged.length > 0 ? merged[merged.length - 1]! : null
      if (prev && prev.mouth === e.mouth) {
        prev.end = e.end
        prev.priority = Math.max(prev.priority, e.priority)
        changed = true
        continue
      }
      merged.push(e)
    }
    ev = merged

    for (let i = 0; i < ev.length - 1; i++) {
      const cur = ev[i]!
      const nxt = ev[i + 1]!
      const need =
        cur.mouth === 'mbp' || cur.mouth === 'fv'
          ? SPEECH_SHAPES_LIPS_SEC
          : cur.priority >= 1.6
            ? SPEECH_SHAPES_STRONG_SEC
            : SPEECH_SHAPES_HOLD_SEC
      if (cur.mouth !== 'closed' && nxt.start - cur.start < need - 1e-6) {
        if (cur.priority >= 3 && nxt.priority < 3) {
          nxt.start = cur.start + need
        } else if (cur.priority >= 3) {
          if (nxt.mouth === 'closed') {
            cur.start = Math.max(0, Math.min(cur.start, nxt.start - need))
          }
          if (nxt.start - cur.start < need - 1e-6) {
            nxt.start = cur.start + need
          }
        } else if (cur.priority >= 1.6 && nxt.priority >= 3 && nxt.end - cur.start >= need + 0.04) {
          nxt.start = cur.start + need
        } else if (nxt.priority > cur.priority) {
          ev.splice(i, 1)
        } else {
          ev.splice(i + 1, 1)
        }
        changed = true
        break
      }
    }
  }

  // Wide-to-slight decay after 250 ms without a new shape (reference/mouth.py lines 53-57)
  const res: SpeechShapeCue[] = []
  for (let i = 0; i < ev.length; i++) {
    const e = ev[i]!
    res.push(speechCue(e.start, e.mouth, e.priority))
    const nextStart = i + 1 < ev.length ? ev[i + 1]!.start : durationSec + 1
    if (
      (e.mouth === 'ah' || e.mouth === 'ee' || e.mouth === 'oh' || e.mouth === 'oo') &&
      nextStart - e.end > SPEECH_SHAPES_REST_SEC
    ) {
      res.push(speechCue(Math.max(e.end - 0.02, e.start + SPEECH_SHAPES_HOLD_SEC), 'slight', 1))
    }
  }

  return res
}

type SpeechAlignment =
  | { durationSec: number; confidence: number; fallbackReason: SpeechShapesFallbackReason }
  | { durationSec: number; confidence: number; segments: readonly AlignedPhoneSegment[]; features: SpeechFeatures }

function alignSpeech(
  text: string,
  pcm: Float32Array | readonly number[],
  sampleRate: number,
  dict?: CompactCmuDict | null,
): SpeechAlignment {
  const durationSec =
    pcm && pcm.length > 0 && Number.isFinite(sampleRate) && sampleRate > 0 ? pcm.length / sampleRate : 0

  if (!pcm || pcm.length === 0 || !Number.isFinite(sampleRate) || sampleRate <= 0) {
    return { durationSec: 0, confidence: 15, fallbackReason: 'empty_audio' }
  }
  for (const sample of pcm) {
    if (!Number.isFinite(sample)) {
      return { durationSec, confidence: 15, fallbackReason: 'decode_failed' }
    }
  }
  if (typeof text !== 'string' || !text.trim()) {
    return { durationSec, confidence: 15, fallbackReason: 'empty_text' }
  }
  if (!isLikelyEnglishText(text)) {
    return { durationSec, confidence: 15, fallbackReason: 'non_english' }
  }

  const words = tokenizeSpokenWords(text)
  if (words.length === 0) {
    return { durationSec, confidence: 15, fallbackReason: 'empty_text' }
  }

  const features = extractSpeechFeatures(pcm, sampleRate)
  if (features.frameCount === 0) {
    return { durationSec, confidence: 15, fallbackReason: 'empty_audio' }
  }

  const phoneSeq = wordsToPhones(words, dict)
  const aligned = alignPhonesViterbi(features, phoneSeq, SPEECH_SHAPES_CLASSES, 1.0)
  if (!eligibleConfidence(aligned.confidence)) {
    return {
      durationSec,
      confidence: Number.isFinite(aligned.confidence) ? aligned.confidence : 15,
      fallbackReason: 'confidence',
    }
  }

  return { durationSec, confidence: aligned.confidence, segments: aligned.segments, features }
}

/** Full reference COMP-1 pipeline. V2 presentation is available through a separate entry point. */
export function buildSpeechShapesTimeline(
  text: string,
  pcm: Float32Array | readonly number[],
  sampleRate: number,
  dict?: CompactCmuDict | null,
): SpeechShapesTimeline {
  const aligned = alignSpeech(text, pcm, sampleRate, dict)
  const { durationSec, confidence } = aligned
  if ('fallbackReason' in aligned) {
    return { cues: [], durationSec, confidence, fallback: true, fallbackReason: aligned.fallbackReason }
  }
  return {
    cues: playableCues(buildCalmCues(aligned.segments, aligned.features, durationSec), durationSec),
    durationSec,
    confidence,
    fallback: false,
  }
}

const contact = (mouth: SpeechShape) => mouth === 'mbp' || mouth === 'fv'
const protectedMouth = (mouth: SpeechShape) => mouth === 'closed' || contact(mouth)
function eligibleConfidence(score: number): boolean {
  return Number.isFinite(score) && score >= 0 && score < SPEECH_SHAPES_CONF_THRESHOLD
}

const playableMouths: ReadonlySet<SpeechShape> = new Set(['closed', 'slight', 'ah', 'ee', 'oh', 'oo', 'fv', 'mbp'])
const firstNonRestSec = 0.01
const paintEpsilon = 1e-8

function priorityOf(cue: SpeechShapeCue): number {
  return strengths.get(cue) ?? (cue.mouth === 'closed' ? 4 : contact(cue.mouth) ? 3 : cue.mouth === 'slight' ? 1 : 2)
}

function coalesce(cues: SpeechShapeCue[]): SpeechShapeCue[] {
  const result: SpeechShapeCue[] = []
  for (const cue of cues) {
    const previous = result.at(-1)
    if (previous?.mouth === cue.mouth) {
      strengths.set(previous, Math.max(priorityOf(previous), priorityOf(cue)))
    } else {
      result.push(speechCue(cue.tSec, cue.mouth, priorityOf(cue)))
    }
  }
  return result
}

/** Enforce the public clock contract without changing the pre-paint reference cues. */
function playableCues(input: readonly SpeechShapeCue[], durationSec: number): SpeechShapeCue[] {
  const byStart = new Map<number, SpeechShapeCue>([[0, speechCue(0, 'closed', 4)]])
  for (const cue of input) {
    if (!Number.isFinite(cue.tSec) || cue.tSec < 0 || cue.tSec >= durationSec || !playableMouths.has(cue.mouth)) continue
    const tSec = cue.tSec === 0 && cue.mouth !== 'closed' ? firstNonRestSec : cue.tSec
    if (tSec >= durationSec) continue
    const previous = byStart.get(tSec)
    if (!previous || priorityOf(cue) >= priorityOf(previous)) {
      byStart.set(tSec, speechCue(tSec, cue.mouth, priorityOf(cue)))
    }
  }
  return coalesce([...byStart.values()].sort((a, b) => a.tSec - b.tSec))
}

function holdOf(cue: SpeechShapeCue): number {
  return protectedMouth(cue.mouth) || priorityOf(cue) >= 1.6 ? SPEECH_SHAPES_STRONG_SEC : SPEECH_SHAPES_HOLD_SEC
}

/** Extend a short contact by borrowing time from neighbouring non-contact cues. */
function extendContacts(cues: SpeechShapeCue[], durationSec: number): void {
  for (let index = 1; index < cues.length; index++) {
    const cue = cues[index]!
    if (!contact(cue.mouth)) continue
    const next = cues[index + 1]
    const previous = cues[index - 1]!
    const end = next?.tSec ?? durationSec
    if (end - cue.tSec >= SPEECH_SHAPES_STRONG_SEC - paintEpsilon) continue
    const after = cues[index + 2]?.tSec ?? durationSec
    if (next && !protectedMouth(next.mouth) && cue.tSec + SPEECH_SHAPES_STRONG_SEC < after - paintEpsilon) {
      cues[index + 1] = speechCue(cue.tSec + SPEECH_SHAPES_STRONG_SEC, next.mouth, priorityOf(next))
    } else if (!protectedMouth(previous.mouth) && end - SPEECH_SHAPES_STRONG_SEC > previous.tSec + paintEpsilon) {
      cues[index] = speechCue(end - SPEECH_SHAPES_STRONG_SEC, cue.mouth, priorityOf(cue))
    }
  }
}

function removeShortVowels(cues: SpeechShapeCue[], durationSec: number): SpeechShapeCue[] {
  for (let index = cues.length - 1; index >= 1; index--) {
    const cue = cues[index]!
    const end = cues[index + 1]?.tSec ?? durationSec
    if (!protectedMouth(cue.mouth) && end - cue.tSec < holdOf(cue) - paintEpsilon) {
      cues.splice(index, 1)
    }
  }
  return coalesce(cues)
}

function trimTransitionRate(cues: SpeechShapeCue[]): SpeechShapeCue[] {
  // The first rest is a baseline, so only indices >= 1 count as transitions.
  let first = 1
  while (first + 6 < cues.length) {
    if (cues[first + 6]!.tSec - cues[first]!.tSec >= 1 - paintEpsilon) {
      first++
      continue
    }
    let weakest = -1
    for (let index = first; index < cues.length && cues[index]!.tSec - cues[first]!.tSec < 1 - paintEpsilon; index++) {
      const cue = cues[index]!
      if (!protectedMouth(cue.mouth) && (weakest < 0 || priorityOf(cue) <= priorityOf(cues[weakest]!))) weakest = index
    }
    if (weakest < 0) {
      first++
      continue
    }
    cues.splice(weakest, 1)
    cues = coalesce(cues)
    first = Math.max(1, first - 6)
  }
  return cues
}

/** Calms the aligned timeline before transferring it to the player. Silence and contacts keep priority. */
export function calmForPaint(timeline: SpeechShapesTimeline): SpeechShapesTimeline {
  if (timeline.fallback) return timeline
  const { durationSec, cues } = timeline
  if (!Number.isFinite(durationSec) || durationSec <= 0 || !eligibleConfidence(timeline.confidence)
    || cues.length === 0 || cues[0]!.tSec !== 0 || cues[0]!.mouth !== 'closed'
    || cues.some((cue, index) => !playableMouths.has(cue.mouth) || !Number.isFinite(cue.tSec)
      || cue.tSec >= durationSec || (index > 0 && cues[index - 1]!.tSec >= cue.tSec))) {
    return { ...timeline, cues: [], fallback: true, fallbackReason: 'decode_failed' }
  }
  const playable = coalesce([...cues])
  extendContacts(playable, durationSec)
  return { ...timeline, cues: trimTransitionRate(removeShortVowels(playable, durationSec)) }
}

/** Numeric proof of constraints that can be impossible when mandatory contacts and silence are dense. */
export function speechPaintViolations(timeline: SpeechShapesTimeline): { shortHolds: number; fastWindows: number } {
  const { cues, durationSec } = timeline
  let shortHolds = 0
  let fastWindows = 0
  for (let index = 1; index < cues.length; index++) {
    const cue = cues[index]!
    const end = cues[index + 1]?.tSec ?? durationSec
    if (cue.mouth !== 'closed' && end - cue.tSec < holdOf(cue) - paintEpsilon) shortHolds++
    const seventh = cues[index + 6]
    if (seventh && seventh.tSec - cue.tSec < 1 - paintEpsilon) fastWindows++
  }
  return { shortHolds, fastWindows }
}

const articulationLeadMs = SPEECH_SHAPES_LEAD_SEC * 1000
const articulationReleaseLeadMs = 20
const articulationReleaseBlendMs = 40
const articulationContactBlendMs = 32
const articulationFrameMs = Math.ceil(1000 / 24)
const acousticRestMs = 100
const acousticShortRestMs = 60
const acousticHopMs = 10
const acousticWindowMs = 40
const acousticSilencePower = 10 ** (-45 / 10)

interface ArticulationWindow {
  fromMs: number
  toMs: number
}

interface ArticulationCandidate {
  event: ArticulationEventV2
  priority: number
}

/** Find absolute silence with the 40 ms RMS and 10 ms hop used in the stock timing contract. */
function acousticRestWindows(
  pcm: Float32Array | readonly number[], sampleRate: number, durationMs: number,
): { sustained: ArticulationWindow[]; short: ArticulationWindow[] } {
  const sustained: ArticulationWindow[] = []
  const short: ArticulationWindow[] = []
  const half = Math.max(1, Math.floor(sampleRate * 0.02))
  let left = 0
  let right = 0
  let power = 0
  let fromMs = -1
  for (let atMs = 0; atMs < durationMs; atMs += acousticHopMs) {
    const center = Math.floor(atMs * sampleRate / 1000)
    const end = Math.min(pcm.length, center + half)
    const start = Math.min(end, Math.max(0, center - half))
    while (right < end) power += pcm[right++]! ** 2
    while (left < start) power -= pcm[left++]! ** 2
    if (right > left && power < acousticSilencePower * (right - left)) {
      if (fromMs < 0) fromMs = atMs
    } else if (fromMs >= 0) {
      if (fromMs === 0 || atMs - fromMs >= acousticRestMs) sustained.push({ fromMs, toMs: atMs })
      else if (atMs - fromMs >= acousticWindowMs) short.push({ fromMs, toMs: atMs })
      fromMs = -1
    }
  }
  if (fromMs >= 0) sustained.push({ fromMs, toMs: durationMs })
  return { sustained, short }
}

/**
 * Refine a sustained RMS onset within its preceding hop. For a rectangular
 * window on constant-per-sample PCM, integrated power is linear between
 * adjacent centers. Only the last falling crossing can start uninterrupted
 * quiet. Require complete windows and exact whole-millisecond sample counts.
 */
function acousticRestEdge(
  pcm: Float32Array | readonly number[], sampleRate: number, atMs: number,
): number {
  const perMs = sampleRate / 1000
  if (!Number.isSafeInteger(perMs) || perMs < 1) return atMs
  const width = acousticWindowMs * perMs
  const hop = acousticHopMs * perMs
  const left = atMs * perMs - hop - width / 2
  if (left < 0 || left + width + hop > pcm.length) return atMs

  const threshold = acousticSilencePower * width
  let power = 0
  for (let i = left; i < left + width; i++) power += pcm[i]! ** 2
  if (!Number.isFinite(power) || power < threshold) return atMs
  let crossing = NaN
  for (let i = 0; i < hop; i++) {
    const previous = power
    power += pcm[left + width + i]! ** 2 - pcm[left + i]! ** 2
    if (previous >= threshold && power < threshold) {
      crossing = i + (previous - threshold) / (previous - power)
    }
  }
  if (!Number.isFinite(power) || power >= threshold || !Number.isFinite(crossing)) return atMs
  return atMs - acousticHopMs + Math.floor(crossing / perMs) + 1
}

/** First rest that extends beyond `atMs`, including one already underway. */
function nextArticulationRest(rests: readonly ArticulationWindow[], atMs: number): ArticulationWindow | undefined {
  let low = 0
  let high = rests.length
  while (low < high) {
    const mid = (low + high) >>> 1
    if (rests[mid]!.toMs <= atMs) low = mid + 1
    else high = mid
  }
  return rests[low]
}

function articulationStart(
  rests: readonly ArticulationWindow[], atMs: number, fromMs: number, toMs: number,
): number | null {
  const rest = nextArticulationRest(rests, atMs)
  const start = Math.max(1, rest && rest.fromMs <= fromMs ? rest.toMs : atMs)
  return start < toMs ? start : null
}

function isArticulationOpening(shape: SpeechShape): shape is ArticulationOpening {
  return shape !== 'closed' && shape !== 'mbp' && shape !== 'fv'
}

/** Apply the existing calm timing limits to removable openings. Mandatory boundaries survive. */
function calmArticulation(candidates: ArticulationCandidate[], durationMs: number): void {
  for (let index = candidates.length - 1; index > 0; index--) {
    const cue = candidates[index]!
    if (cue.event.kind !== 'vowel') continue
    const next = candidates[index + 1]?.event
    const previous = candidates[index - 1]!.event
    const holdMs = (next?.atMs ?? durationMs) - cue.event.atMs
    const minimumMs = 1000 * (cue.priority >= 1.6 ? SPEECH_SHAPES_STRONG_SEC : SPEECH_SHAPES_HOLD_SEC)
    if (cue.event.shape === previous.shape || holdMs < minimumMs || (next?.shape === previous.shape && holdMs < 120)) {
      candidates.splice(index, 1)
    }
  }

  // Same-shape protected markers carry acoustic information without causing a visible change.
  // Keep the first opening after rest or a contact as the cadence budget tightens.
  function canTrim(index: number): boolean {
    return candidates[index]!.event.kind === 'vowel'
      && isArticulationOpening(candidates[index - 1]!.event.shape)
  }

  function weakestIn(from: number, to: number): number {
    let weakest = -1
    for (let index = from; index < to; index++) {
      if (!canTrim(index)) continue
      if (weakest < 0 || candidates[index]!.priority <= candidates[weakest]!.priority) weakest = index
    }
    return weakest
  }

  function changesBetween(from: number, to: number): number {
    let changes = 0
    for (let index = from; index < to; index++) {
      if (candidates[index]!.event.shape !== candidates[index - 1]!.event.shape) changes++
    }
    return changes
  }

  function removeOpening(index: number): void {
    candidates.splice(index, 1)
    if (candidates[index]?.event.kind === 'vowel' &&
      candidates[index]!.event.shape === candidates[index - 1]!.event.shape) candidates.splice(index, 1)
  }

  let start = 1
  while (start + 6 < candidates.length) {
    const until = candidates[start]!.event.atMs + 1000
    let end = start + 1
    while (end < candidates.length && candidates[end]!.event.atMs < until) end++
    const weakest = changesBetween(start, end) > 6 ? weakestIn(start, end) : -1
    if (weakest < 0) start++
    else removeOpening(weakest)
  }

  const maximumChanges = Math.floor(durationMs * 5 / 1000)
  let changes = changesBetween(1, candidates.length)
  while (changes > maximumChanges) {
    const weakest = weakestIn(1, candidates.length)
    if (weakest < 0) break
    removeOpening(weakest)
    changes = changesBetween(1, candidates.length)
  }

  for (let index = 2; index < candidates.length; index++) {
    const before = candidates[index - 2]!.event
    const previous = candidates[index - 1]!.event
    const current = candidates[index]!.event
    if (current.shape === before.shape && current.shape !== previous.shape
      && current.atMs - previous.atMs < 120 && canTrim(index)) {
      removeOpening(index)
      index--
    }
  }
}

function settleUnmappedRestTails(
  ordered: ArticulationCandidate[],
  phones: readonly (ArticulationWindow & { specs: readonly unknown[] })[],
  quiet: readonly ArticulationWindow[],
): void {
  let next = 1
  for (const { fromMs, toMs } of quiet) {
    while (next < ordered.length && ordered[next]!.event.atMs <= fromMs) next++
    const rest = ordered[next]
    if (rest?.event.kind !== 'rest') continue
    const currentStart = rest.event.atMs
    const previous = ordered[next - 1]!.event
    if (currentStart <= toMs || currentStart - toMs > acousticWindowMs
      || (previous.kind !== 'vowel' && previous.kind !== 'release')
      || fromMs - previous.atMs < SPEECH_SHAPES_HOLD_SEC * 1000
      || (previous.kind === 'release' && previous.soundToMs > fromMs)) continue
    if (phones.some(phone => phone.specs.length && phone.fromMs < currentStart && phone.toMs > fromMs)) continue

    // Moving a rest earlier can only add transitions to windows ending at it.
    let earlier = 1
    let original = 1
    for (let index = next - 1; index >= 1; index--) {
      const event = ordered[index]!.event
      if (fromMs - event.atMs >= 1000) break
      if (event.shape === ordered[index - 1]!.event.shape) continue
      earlier++
      if (currentStart - event.atMs < 1000) original++
    }
    if (earlier <= Math.max(6, original)) rest.event = { ...rest.event, atMs: fromMs }
  }
}

/**
 * A neighboring contact can consume an entire release on a 24 Hz display.
 * Reclaim unused anticipation from the following contact first, then shorten
 * the release blend as needed. Never discard a protected event, touch acoustic
 * bounds, delay a contact past its sound, or squeeze its settled frame.
 */
function fitProtectedReleases(
  ordered: ArticulationCandidate[], durationMs: number, preserveOnsets: boolean,
): void {
  for (let index = 1; index < ordered.length; index++) {
    const entry = ordered[index]!
    const release = entry.event
    if (release.kind !== 'release') continue
    const next = ordered[index + 1]
    const boundary = next?.event.atMs ?? durationMs
    const preferredEnd = release.atMs + release.blendMs / 2 + articulationFrameMs
    let endMs = boundary
    if (!preserveOnsets && next?.event.kind === 'contact' && boundary < preferredEnd) {
      const contact = next.event
      const after = ordered[index + 2]?.event.atMs ?? durationMs
      const latest = Math.min(contact.soundFromMs, after - articulationFrameMs, boundary + articulationLeadMs)
      endMs = Math.max(boundary, Math.min(latest, preferredEnd))
      if (endMs > boundary) next.event = { ...contact, atMs: endMs }
    }
    const cap = 2 * Math.max(0, endMs - release.atMs - articulationFrameMs)
    if (cap < release.blendMs) entry.event = { ...release, blendMs: cap }
  }
}

/**
 * The presentation compiler accepts the unchanged reference alignment and exact media PCM.
 * It retains acoustic contact windows before applying optional-vowel cleanup.
 */
export function compileArticulationPlan(
  segments: readonly AlignedPhoneSegment[],
  features: SpeechFeatures,
  confidence: number,
  pcm: Float32Array | readonly number[],
  sampleRate: number,
  options?: { humanDetail?: boolean; preserveReference?: boolean; retainLead?: boolean },
): ArticulationPlanV2 {
  const durationSec = pcm.length / sampleRate
  if (!Number.isFinite(durationSec) || durationSec <= 0) return restArticulationPlan(0, confidence, 'empty_audio')
  if (!segments.length || !eligibleConfidence(confidence)) return restArticulationPlan(durationSec, confidence, 'confidence')
  const durationMs = Math.max(1, Math.round(durationSec * 1000))
  const phones = segments.map(segment => {
    const fromMs = Math.max(0, Math.round(segment.startSec * 1000))
    const toMs = Math.min(durationMs, Math.round(segment.endSec * 1000))
    return { fromMs, toMs, phone: segment.phone, specs: shapeForPhone(segment.phone).map(spec => softenQuietOpening(spec, segment, features)) }
  }).filter(phone => phone.toMs > phone.fromMs)
  const tongueContacts = options?.humanDetail
    ? phones.filter(({ phone }) => phone === 'L').map(({ fromMs, toMs }) => ({ fromMs, toMs }))
    : []

  const { sustained, short: shortQuiet } = acousticRestWindows(pcm, sampleRate, durationMs)
  const quiet = [...sustained]
  for (const phone of phones) {
    if (phone.phone === 'SIL' && phone.toMs - phone.fromMs >= acousticRestMs) quiet.push(phone)
  }
  quiet.sort((left, right) => left.fromMs - right.fromMs)
  const rests: ArticulationWindow[] = []
  for (const interval of quiet) {
    const previous = rests.at(-1)
    if (previous && interval.fromMs <= previous.toMs) previous.toMs = Math.max(previous.toMs, interval.toMs)
    else rests.push({ fromMs: interval.fromMs, toMs: interval.toMs })
  }

  const candidates: ArticulationCandidate[] = [{ event: { atMs: 0, blendMs: 0, shape: 'closed', kind: 'rest' }, priority: 6 }]
  for (const rest of rests) {
    if (rest.fromMs > 0) candidates.push({ event: { atMs: rest.fromMs, blendMs: 0, shape: 'closed', kind: 'rest' }, priority: 6 })
  }

  const releasedPhones = new Set<number>()
  const vowelStarts: { phoneIndex: number; afterProtectedMs: number }[] = []
  let lastProtectedSpeechMs = 0
  let suppressedContacts = 0
  let suppressedReleases = 0
  for (let index = 0; index < phones.length; index++) {
    const phone = phones[index]!
    const first = phone.specs[0]?.mouth
    if (first === 'mbp' || first === 'fv') {
      const soundFromMs = phone.fromMs
      const previousPhone = phones[index - 1]
      let soundToMs = phone.toMs
      // Only contiguous contacts can share a visual event and an acoustic window.
      while (phones[index + 1]?.specs[0]?.mouth === first && phones[index + 1]!.fromMs === soundToMs) {
        const rest = nextArticulationRest(rests, soundToMs)
        if (rest && rest.fromMs <= soundToMs) break
        soundToMs = phones[++index]!.toMs
      }
      // Keep the visible airflow of a preceding TH before closing both lips.
      const leadMs = options?.humanDetail && first === 'mbp' && previousPhone?.phone === 'TH'
        && previousPhone.toMs === soundFromMs ? 25 : articulationLeadMs
      const earliestMs = Math.max(soundFromMs - leadMs, lastProtectedSpeechMs + 1)
      const atMs = articulationStart(rests, earliestMs, soundFromMs, soundToMs)
      if (atMs === null) {
        suppressedContacts++
        continue
      }
      candidates.push({
        event: { atMs, blendMs: articulationContactBlendMs, shape: first, kind: 'contact', soundFromMs, soundToMs },
        priority: 5,
      })
      lastProtectedSpeechMs = atMs

      let openingIndex = index + 1
      while (openingIndex < phones.length && phones[openingIndex]!.specs.length === 0) openingIndex++
      const opening = phones[openingIndex]
      const openingShape = opening?.specs[0]?.mouth
      const rest = nextArticulationRest(rests, soundToMs)
      if (!opening || !openingShape || !isArticulationOpening(openingShape) || (rest && rest.fromMs <= opening.fromMs)) continue
      const releaseMs = Math.max(atMs + 1, Math.max(soundToMs, opening.fromMs) - articulationReleaseLeadMs)
      if (releaseMs >= opening.toMs) {
        suppressedReleases++
        continue
      }
      candidates.push({
        event: { atMs: releaseMs, blendMs: articulationReleaseBlendMs, shape: openingShape, kind: 'release', soundFromMs, soundToMs },
        priority: 4,
      })
      releasedPhones.add(openingIndex)
      lastProtectedSpeechMs = releaseMs
    } else if (phone.specs.length > 0) {
      vowelStarts.push({ phoneIndex: index, afterProtectedMs: lastProtectedSpeechMs + 1 })
    }
  }

  // A short power dip may be part of a closure. Add rest only when it leaves the protected
  // acoustic and blend windows intact and an aligned opening can resume on the other side.
  const protectedSpeech = candidates.map(({ event }) => event)
    .filter(event => event.kind === 'contact' || event.kind === 'release')
  const vowelRests = [...rests]
  for (const interval of shortQuiet) {
    if (interval.toMs - interval.fromMs < acousticShortRestMs) continue
    const rest = nextArticulationRest(rests, interval.fromMs)
    if (rest && rest.fromMs <= interval.toMs) continue
    if (protectedSpeech.some(event =>
      event.atMs < interval.toMs && Math.max(event.soundToMs, event.atMs + event.blendMs) > interval.fromMs)) continue
    if (!vowelStarts.some(({ phoneIndex }) => {
      const phone = phones[phoneIndex]!
      return phone.fromMs <= interval.toMs + articulationLeadMs && phone.toMs > interval.toMs
    })) continue
    candidates.push({ event: { atMs: interval.fromMs, blendMs: 0, shape: 'closed', kind: 'rest' }, priority: 6 })
    vowelRests.push(interval)
  }
  vowelRests.sort((left, right) => left.fromMs - right.fromMs)
  for (const { phoneIndex, afterProtectedMs } of vowelStarts) {
    const phone = phones[phoneIndex]!
    for (let shapeIndex = releasedPhones.has(phoneIndex) ? 1 : 0; shapeIndex < phone.specs.length; shapeIndex++) {
      const { mouth, priority } = phone.specs[shapeIndex]!
      if (!isArticulationOpening(mouth)) continue
      const splitMs = Math.round(phone.fromMs + (phone.toMs - phone.fromMs) * 0.55)
      const fromMs = shapeIndex === 0 ? phone.fromMs : splitMs
      const toMs = shapeIndex === 0 && phone.specs.length > 1 ? splitMs : phone.toMs
      const earliestMs = Math.max(fromMs - articulationLeadMs, afterProtectedMs)
      let atMs = articulationStart(vowelRests, earliestMs, fromMs, toMs)
      while (atMs !== null) {
        candidates.push({ event: { atMs, blendMs: SPEECH_SHAPES_FADE_SEC * 1000, shape: mouth, kind: 'vowel' }, priority })
        const pause = nextArticulationRest(vowelRests, atMs)
        atMs = pause && pause.toMs < toMs ? pause.toMs : null
      }
    }
  }

  candidates.sort((left, right) => left.event.atMs - right.event.atMs || right.priority - left.priority)
  const ordered: ArticulationCandidate[] = []
  for (const candidate of candidates) {
    const previous = ordered.at(-1)?.event
    const { event } = candidate
    if (event.atMs === previous?.atMs || event.atMs >= durationMs) {
      if (event.kind === 'contact') suppressedContacts++
      if (event.kind === 'release') suppressedReleases++
    } else if (event.kind !== 'rest' || previous?.kind !== 'rest') {
      ordered.push(candidate)
    }
  }

  calmArticulation(ordered, durationMs)
  settleUnmappedRestTails(ordered, phones, shortQuiet)
  if (options?.humanDetail) {
    for (const [index, phone] of phones.entries()) {
      const previous = phones[index - 1]
      const next = phones[index + 1]
      const terminalSibilant = ['S', 'Z'].includes(phone.phone) && phone.toMs - phone.fromMs >= 150
        && previous && ['AH0', 'IH0'].includes(previous.phone) && (!next || next.phone === 'SIL')
      const beforeClosure = phone.phone === 'TH' && next?.specs[0]?.mouth === 'mbp' && phone.toMs - phone.fromMs >= 65
      if (!terminalSibilant && !beforeClosure) continue
      const atMs = phone.fromMs - (terminalSibilant ? 19 : 24)
      const slot = ordered.findIndex(({ event }) => event.atMs > atMs)
      if (slot < 1) continue
      const earlier = ordered[slot - 1]!.event
      const later = ordered[slot]!.event
      if (earlier.kind === 'rest' || earlier.kind === 'contact'
        || atMs - earlier.atMs < Math.max(32, earlier.blendMs)
        || later.atMs - atMs < 42
        || (earlier.kind === 'release' && atMs < earlier.soundToMs)
        || !((terminalSibilant && later.kind === 'rest' && Math.abs(later.atMs - phone.toMs) <= 35)
          || (beforeClosure && later.kind === 'contact' && later.soundFromMs === next?.fromMs))) continue
      ordered.splice(slot, 0, {
        event: { atMs, blendMs: 37, shape: terminalSibilant ? 'ee' : 'slight', kind: 'vowel' },
        priority: 2,
      })
    }
  }
  // Refine only after selection, so no alignment, calm or release decision
  // uses the earlier boundary. Exclude SIL-only and short-tail rest starts.
  const acousticStarts = new Set(sustained.map(rest => rest.fromMs))
  for (let i = 1; i < ordered.length; i++) {
    const rest = ordered[i]!
    const previous = ordered[i - 1]!.event
    const { atMs } = rest.event
    if (rest.event.kind !== 'rest' || previous.kind !== 'vowel' || !acousticStarts.has(atMs)) continue
    const edge = acousticRestEdge(pcm, sampleRate, atMs)
    if (edge >= atMs || edge - previous.atMs < Math.max(SPEECH_SHAPES_HOLD_SEC * 1000, previous.blendMs)) continue
    if (segments.some(segment => segment.startSec * 1000 < atMs && segment.endSec * 1000 > edge
      && segment.endSec > segment.startSec && shapeForPhone(segment.phone).length > 0)) continue
    rest.event = { ...rest.event, atMs: edge }
  }
  if (!options?.preserveReference) fitProtectedReleases(ordered, durationMs, Boolean(options?.retainLead))
  let denseContacts = 0
  let denseReleases = 0
  const events = ordered.map(({ event }, index) => {
    const windowMs = (ordered[index + 1]?.event.atMs ?? durationMs) - event.atMs
    if (event.kind === 'contact') {
      if (windowMs < articulationFrameMs) denseContacts++
      // Leave a full settled frame when spacing allows and use a shorter blend near a release.
      const settledFrameCap = windowMs >= articulationFrameMs ? windowMs - articulationFrameMs : windowMs
      return { ...event, blendMs: Math.min(event.blendMs, settledFrameCap) }
    }
    if (event.kind === 'release' && windowMs < articulationFrameMs) denseReleases++
    return { ...event, blendMs: Math.min(event.blendMs, windowMs) }
  })
  return {
    schema: 2, durationMs, confidence, events, status: 'aligned',
    ...(tongueContacts.length ? { tongueContacts } : {}),
    diagnostics: { denseContacts, denseReleases, suppressedContacts, suppressedReleases },
  }
}

function restArticulationPlan(durationSec: number, confidence: number, status: SpeechShapesFallbackReason): ArticulationPlanV2 {
  return {
    schema: 2,
    durationMs: Number.isFinite(durationSec * 1000) ? Math.max(1, Math.round(durationSec * 1000)) : 1,
    confidence: Number.isFinite(confidence) ? confidence : 15,
    status,
    events: [{ atMs: 0, blendMs: 0, shape: 'closed', kind: 'rest' }],
    diagnostics: { denseContacts: 0, denseReleases: 0, suppressedContacts: 0, suppressedReleases: 0 },
  }
}

/** Build V2 for a queued item with the same input validation, aligner and fallback reasons as COMP-1. */
export function buildArticulationPlan(
  text: string, pcm: Float32Array | readonly number[], sampleRate: number, dict?: CompactCmuDict | null,
  options?: { humanDetail?: boolean; preserveReference?: boolean; retainLead?: boolean },
): ArticulationPlanV2 {
  const aligned = alignSpeech(text, pcm, sampleRate, dict)
  if ('fallbackReason' in aligned) {
    return restArticulationPlan(aligned.durationSec, aligned.confidence, aligned.fallbackReason)
  }
  return compileArticulationPlan(aligned.segments, aligned.features, aligned.confidence, pcm, sampleRate, options)
}

export function sampleMayaTongueLift(
  plan: ArticulationPlanV2 | null | undefined,
  timeSec: number | undefined,
  sample: { mouth: string; previousMouth?: string; mouthMix?: number },
): number {
  if (!plan?.tongueContacts?.length || plan.status !== 'aligned' || typeof timeSec !== 'number'
    || !Number.isFinite(timeSec) || timeSec < 0 || timeSec * 1000 >= plan.durationMs
    || sample.mouth === 'closed' || sample.mouth === 'mbp' || sample.mouth === 'fv') return 0
  const mix = sample.mouthMix ?? 1
  const openness = sample.mouth === 'ah' ? mix : sample.previousMouth === 'ah' ? 1 - mix : 0
  if (openness < .65) return 0
  const timeMs = timeSec * 1000
  const contact = plan.tongueContacts.find(({ fromMs, toMs }) => timeMs >= fromMs && timeMs < toMs + 78)
  if (!contact) return 0
  const edge = (value: number) => {
    const t = Math.max(0, Math.min(1, value))
    return t * t * (3 - 2 * t)
  }
  const amount = 6.5 * edge((timeMs - contact.fromMs) / 13) * (1 - edge((timeMs - contact.toMs) / 78)) * openness
  return amount >= .3 ? amount : 0
}

// ---------------------------------------------------------------------------
// Step E: Direct audio.currentTime playback & closed/slight-only fallback
// ---------------------------------------------------------------------------

function clamp01(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0
  return value >= 1 ? 1 : value
}

/** Sample a V2 plan by absolute media time. A caller can pass null for an inactive item. */
export function sampleArticulationPlan(
  plan: ArticulationPlanV2 | null | undefined, mediaTimeSec: number, options?: { reduced?: boolean },
): SpeechShapeSample {
  const rest: SpeechShapeSample = { mouth: 'closed', previousMouth: 'closed', mouthMix: 1 }
  if (options?.reduced || plan?.schema !== 2 || plan.status !== 'aligned' || !eligibleConfidence(plan.confidence)) return rest
  const timeMs = mediaTimeSec * 1000
  if (!Number.isFinite(timeMs) || timeMs < 0 || !Number.isSafeInteger(plan.durationMs) || timeMs >= plan.durationMs) return rest
  let low = 0
  let high = plan.events.length
  while (low < high) {
    const mid = (low + high) >>> 1
    if (plan.events[mid]!.atMs <= timeMs) low = mid + 1
    else high = mid
  }
  const event = plan.events[low - 1]
  if (!event || event.kind === 'rest') return rest
  const previousMouth = plan.events[low - 2]?.shape ?? 'closed'
  const mouthMix = event.blendMs === 0 || previousMouth === event.shape ? 1 : clamp01((timeMs - event.atMs) / event.blendMs)
  return { mouth: event.shape, previousMouth, mouthMix }
}

/**
 * Samples a SpeechShapesTimeline at `audioTimeSec` (direct `audio.currentTime`).
 * Does NOT apply an extra 50 ms lead (the 50 ms lead is already baked once into `timeline.cues`).
 * Applies a smooth 75 ms crossfade between shapes and NEVER returns "smile".
 */
export function sampleSpeechShapes(
  timeline: SpeechShapesTimeline | null | undefined,
  audioTimeSec: number,
  options?: { reduced?: boolean; crispContacts?: boolean },
): SpeechShapeSample {
  if (options?.reduced || !timeline || timeline.fallback || !eligibleConfidence(timeline.confidence) || timeline.cues.length === 0) {
    return { mouth: 'closed', previousMouth: 'closed', mouthMix: 1 }
  }
  if (!Number.isFinite(audioTimeSec) || audioTimeSec < 0 || !Number.isFinite(timeline.durationSec)
    || audioTimeSec >= timeline.durationSec) {
    return { mouth: 'closed', previousMouth: 'closed', mouthMix: 1 }
  }

  const cues = timeline.cues
  // Binary search for the last cue with tSec <= audioTimeSec (matches reference/mouth.py `at()`).
  let lo = 0
  let hi = cues.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (cues[mid]!.tSec <= audioTimeSec) lo = mid + 1
    else hi = mid
  }
  const idx = lo - 1
  if (idx < 0) {
    return { mouth: 'closed', previousMouth: 'closed', mouthMix: 1 }
  }

  const cur = cues[idx]!
  const prevMouth: SpeechShape = idx > 0 ? cues[idx - 1]!.mouth : 'closed'
  if (prevMouth === cur.mouth) {
    return { mouth: cur.mouth, previousMouth: cur.mouth, mouthMix: 1 }
  }

  const nextStart = idx + 1 < cues.length ? cues[idx + 1]!.tSec : Infinity
  const window = nextStart - cur.tSec
  const contact = (mouth: SpeechShape) => mouth === 'mbp' || mouth === 'fv' || mouth === 'closed'
  const fade = options?.crispContacts && contact(cur.mouth)
    ? Math.min(0.032, window / 2)
    : Math.min(SPEECH_SHAPES_FADE_SEC, window)
  const mix = clamp01((audioTimeSec - cur.tSec) / fade)
  return {
    mouth: cur.mouth,
    previousMouth: prevMouth,
    mouthMix: mix,
  }
}

// ---------------------------------------------------------------------------
// DESIGN.md §4 fallback: ONLY "closed" and "slight" from loudness
// ---------------------------------------------------------------------------

export interface FallbackSlightMemory {
  readonly mouth: 'closed' | 'slight'
  readonly previousMouth: 'closed' | 'slight'
  readonly changedAtMs: number
  readonly openedAtMs: number | null
  readonly quietSinceMs: number | null
  readonly lastAmp: number
  readonly lastAudioTimeMs: number | null
}

export const FALLBACK_SLIGHT_REST: Readonly<FallbackSlightMemory> = Object.freeze({
  mouth: 'closed',
  previousMouth: 'closed',
  changedAtMs: 0,
  openedAtMs: null,
  quietSinceMs: null,
  lastAmp: 0,
  lastAudioTimeMs: null,
})

const FALLBACK_OPEN_THRESHOLD = 0.045
const FALLBACK_CLOSE_THRESHOLD = 0.030
const FALLBACK_SILENCE_CLOSE_MS = 35
const FALLBACK_MIN_OPEN_MS = 40
const FALLBACK_FADE_MS = 75

export interface FallbackSlightInput {
  speaking: boolean
  reduced?: boolean
  nowMs: number
  level: number
  getAmplitudeAt?: (tMs: number) => number
  audioTimeMs?: number
}

/**
 * DESIGN.md §4 loudness fallback: outputs ONLY "closed" and "slight" (never wide shapes),
 * with the same silence-close gate and 75 ms fade.
 */
export function stepFallbackSlightMouth(
  input: FallbackSlightInput,
  memory: FallbackSlightMemory = FALLBACK_SLIGHT_REST,
): { sample: SpeechShapeSample; memory: FallbackSlightMemory } {
  const tMs =
    typeof input.audioTimeMs === 'number' && Number.isFinite(input.audioTimeMs) && input.audioTimeMs >= 0
      ? input.audioTimeMs
      : Number.isFinite(input.nowMs) && input.nowMs >= 0
        ? input.nowMs
        : 0

  if (!input.speaking || input.reduced) {
    return {
      sample: { mouth: 'closed', previousMouth: 'closed', mouthMix: 1 },
      memory: { ...FALLBACK_SLIGHT_REST, changedAtMs: tMs },
    }
  }

  if (memory.lastAudioTimeMs !== null && tMs + 1e-6 < memory.lastAudioTimeMs) {
    return {
      sample: { mouth: 'closed', previousMouth: 'closed', mouthMix: 1 },
      memory: { ...FALLBACK_SLIGHT_REST, changedAtMs: tMs, lastAudioTimeMs: tMs },
    }
  }

  let amp = clamp01(input.level)
  let closeAmp = amp
  let confirmedQuietMs = 0
  if (typeof input.getAmplitudeAt === 'function') {
    const a0 = clamp01(input.getAmplitudeAt(tMs))
    const a1 = clamp01(input.getAmplitudeAt(tMs + 10))
    const a2 = clamp01(input.getAmplitudeAt(tMs + 30))
    const a3 = clamp01(input.getAmplitudeAt(tMs + 45))
    amp = clamp01((a1 + a2 + a3) / 3)
    closeAmp = clamp01((a2 + a3) / 2)
    if (
      a0 < FALLBACK_CLOSE_THRESHOLD &&
      a1 < FALLBACK_CLOSE_THRESHOLD &&
      a2 < FALLBACK_CLOSE_THRESHOLD &&
      a3 < FALLBACK_CLOSE_THRESHOLD
    ) {
      confirmedQuietMs = 45
    }
  }

  let mouth: 'closed' | 'slight' = memory.mouth
  let previousMouth: 'closed' | 'slight' = memory.previousMouth
  let changedAtMs = memory.changedAtMs
  let openedAtMs = memory.openedAtMs
  let quietSinceMs = memory.quietSinceMs

  if (mouth === 'closed') {
    if (amp >= FALLBACK_OPEN_THRESHOLD) {
      previousMouth = 'closed'
      mouth = 'slight'
      changedAtMs = tMs
      openedAtMs = tMs
      quietSinceMs = null
    }
  } else if (closeAmp < FALLBACK_CLOSE_THRESHOLD) {
    const qStart = quietSinceMs ?? tMs
    quietSinceMs = qStart
    const quietMs = Math.max(tMs - qStart, confirmedQuietMs)
    const openMs = tMs - (openedAtMs ?? changedAtMs)
    const reqMs = closeAmp < FALLBACK_CLOSE_THRESHOLD * 0.35 ? FALLBACK_SILENCE_CLOSE_MS * 0.5 : FALLBACK_SILENCE_CLOSE_MS
    if (quietMs >= reqMs && openMs >= FALLBACK_MIN_OPEN_MS) {
      previousMouth = 'slight'
      mouth = 'closed'
      changedAtMs = tMs
      openedAtMs = null
      quietSinceMs = null
    }
  } else {
    quietSinceMs = null
  }

  const nextMemory: FallbackSlightMemory = {
    mouth,
    previousMouth,
    changedAtMs,
    openedAtMs,
    quietSinceMs,
    lastAmp: amp,
    lastAudioTimeMs: tMs,
  }
  const mouthMix =
    previousMouth === mouth ? 1 : clamp01((tMs - changedAtMs) / FALLBACK_FADE_MS)
  return {
    sample: { mouth, previousMouth, mouthMix },
    memory: nextMemory,
  }
}

// ---------------------------------------------------------------------------
// DESIGN.md §3: Bob & Felix (v1) 8-shape mapping & mouth-only patch region
// ---------------------------------------------------------------------------

/**
 * Exact frame index inside Bob/Felix 9-frame talk clips (`closed, slight, ah, ee, oh, oo, fv, mbp, smile`).
 * NEVER returns index 8 ("smile") while speaking!
 */
export function v1SpeechShapeIndex(mouth: SpeechShape, frameCount: number): number {
  if (!Number.isFinite(frameCount) || frameCount <= 1) return 0
  const count = Math.floor(frameCount)
  if (count >= 8) {
    switch (mouth) {
      case 'closed': return 0
      case 'slight': return 1
      case 'ah': return 2
      case 'ee': return 3
      case 'oh': return 4
      case 'oo': return 5
      case 'fv': return 6
      case 'mbp': return 7
      default: return 0
    }
  }
  const maxIndex = count - 1
  switch (mouth) {
    case 'closed': return 0
    case 'slight':
    case 'fv':
    case 'mbp': return Math.min(1, maxIndex)
    case 'ee':
    case 'oh':
    case 'oo': return Math.min(maxIndex, Math.max(1, Math.floor(count / 2)))
    case 'ah': return maxIndex
    default: return 0
  }
}

export interface V1MouthEllipse {
  readonly cx: number
  readonly cy: number
  readonly rx: number
  readonly ry: number
  readonly feather: number
}

export interface V1PackCropHint {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

// Normalized (0..1 of 768x768 full-body frame) mouth ellipses measured directly on Bob & Felix talk_*_ah vs neutral.
// Strictly inside the face interior, completely excluding outer head contours and Felix's ears.
const V1_MOUTH_NORM: Readonly<Record<string, Readonly<Record<'neutral' | 'left' | 'right', { cx: number; cy: number; rx: number; ry: number }>>>> = Object.freeze({
  bob: Object.freeze({
    neutral: Object.freeze({ cx: 367 / 768, cy: 236 / 768, rx: 64 / 768, ry: 60 / 768 }),
    left: Object.freeze({ cx: 344 / 768, cy: 235 / 768, rx: 62 / 768, ry: 58 / 768 }),
    right: Object.freeze({ cx: 399 / 768, cy: 232 / 768, rx: 62 / 768, ry: 58 / 768 }),
  }),
  felix: Object.freeze({
    neutral: Object.freeze({ cx: 384 / 768, cy: 364 / 768, rx: 74 / 768, ry: 52 / 768 }),
    left: Object.freeze({ cx: 363 / 768, cy: 364 / 768, rx: 76 / 768, ry: 52 / 768 }),
    right: Object.freeze({ cx: 405 / 768, cy: 364 / 768, rx: 76 / 768, ry: 52 / 768 }),
  }),
})

/**
 * Returns the mouth-only clip ellipse in manifest pixel coordinates for v1 packs (Bob, Felix),
 * or null if the pack is not a known v1 whole-frame mouth pack.
 * Handles both full-body packs (768x768) and face-crop disc packs (`crop` present).
 */
export function v1MouthEllipseFor(
  packName: string,
  clipName: string,
  manifestSize: { readonly width: number; readonly height: number },
  crop?: V1PackCropHint | null,
): V1MouthEllipse | null {
  const key = packName.toLowerCase()
  const table = Object.prototype.hasOwnProperty.call(V1_MOUTH_NORM, key) ? V1_MOUTH_NORM[key]! : null
  if (!table) return null
  const angle: 'neutral' | 'left' | 'right' =
    clipName.includes('_left') ? 'left' : clipName.includes('_right') ? 'right' : 'neutral'
  const norm = table[angle]

  const w = manifestSize.width
  const h = manifestSize.height
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return null

  if (crop && crop.width > 0 && crop.height > 0) {
    const cx = ((norm.cx - crop.x) / crop.width) * w
    const cy = ((norm.cy - crop.y) / crop.height) * h
    const rx = (norm.rx / crop.width) * w
    const ry = (norm.ry / crop.height) * h
    return { cx, cy, rx, ry, feather: Math.max(8, Math.min(rx, ry) * 0.28) }
  }

  const cx = norm.cx * w
  const cy = norm.cy * h
  const rx = norm.rx * w
  const ry = norm.ry * h
  return { cx, cy, rx, ry, feather: Math.max(6, Math.min(rx, ry) * 0.28) }
}
