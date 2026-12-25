import {
  alignPhonesViterbi, compileArticulationPlan, extractSpeechFeatures, phoneDurationMs, tokenizeSpokenWords,
  SPEECH_SHAPES_HOLD_SEC, SPEECH_SHAPES_STRONG_SEC,
  wordsToPhones, SPEECH_SHAPES_CONF_THRESHOLD, type ArticulationEventV2, type ArticulationPlanV2, type CompactCmuDict,
} from '../avatar-speech-shapes'
import { RATE } from './protocol'

export type WindowInput = { pcm: Float32Array; text: string; offsetMs: number; final: boolean }
export type WindowPlan = { from: number; to: number; events: ArticulationEventV2[]; degraded: boolean; confidence: number }

export function analyzeWindow({ pcm, text, offsetMs, final }: WindowInput, dict?: CompactCmuDict): WindowPlan {
  const features = extractSpeechFeatures(pcm, RATE)
  const duration = features.frameCount * 10
  const to = offsetMs + duration
  const events: ArticulationEventV2[] = []
  const complete = final ? text : text.replace(/\S+$/u, '')
  // In a partial phrase only try the phones that can plausibly fit. Never squeeze a
  // complete transcript into the first packet or assume that a word has finished.
  const available = wordsToPhones(tokenizeSpokenWords(complete), dict)
  const speech = available.filter(entry => entry.phone !== 'SIL')
  const starts: number[] = []
  let elapsed = 0
  let voicedMs = 0
  for (let frame = 0; frame < features.frameCount; frame++) {
    if (features.data[frame * 6]! > -36) voicedMs += 10
  }
  for (const entry of speech) {
    starts.push(elapsed)
    elapsed += phoneDurationMs(entry.phone)
  }
  const boundary = starts.findIndex(at => at >= offsetMs)
  const initial = boundary < 0 ? speech.length : boundary
  let before = starts.length - 1
  while (before >= 0 && starts[before]! > to) before--
  let best: ReturnType<typeof alignPhonesViterbi> | undefined
  let score = -Infinity
  // A sequence of deltas is not a sequence of timestamps. Pick an acoustic
  // span from the words delivered so far. Allow the duration model to drift
  // when a speaker is faster or slower than the dictionary. In particular,
  // a nominal word ending in the history window need not already be over.
  if (speech.length && voicedMs >= 40 && features.frameCount >= 7) {
    const last = Math.min(speech.length, before + 3)
    const count = Math.max(1, Math.round(voicedMs / 83))
    const minimum = Math.max(1, Math.ceil(voicedMs / 180))
    const maximum = Math.min(Math.ceil(voicedMs / 30), Math.floor(features.frameCount / 2))
    for (let end = last; end >= Math.max(minimum, last - 3); end--) {
      const expected = Math.max(0, end - count)
      const left = offsetMs === 0 ? 0 : Math.max(0, Math.min(initial - 1, expected - 1), end - maximum)
      const right = offsetMs === 0 ? 0 : Math.min(end - minimum, Math.max(initial + 1, expected + 1))
      for (let start = left; start <= right; start++) {
        if (end - start < minimum || end - start > maximum) continue
        const sequence = [
          { phone: 'SIL', wordIndex: -1 },
          ...speech.slice(start, end),
          { phone: 'SIL', wordIndex: -1 },
        ]
        const candidate = alignPhonesViterbi(features, sequence)
        const fit = candidate.scorePerFrame - .06 * Math.abs(initial - start) - .04 * (last - end)
        if (fit <= score) continue
        best = candidate
        score = fit
      }
    }
  }
  if (best && score > -1e12 && best.confidence < SPEECH_SHAPES_CONF_THRESHOLD) {
    const result = best
    const plan = compileArticulationPlan(result.segments, features, result.confidence, pcm, RATE)
    if (plan.status === 'aligned' && plan.events.some(event => event.kind !== 'rest')) {
      for (const event of plan.events) {
        if (event.kind === 'contact' || event.kind === 'release') {
          if (!final && event.soundToMs > duration - 10) continue
          events.push({ ...event, atMs: event.atMs + offsetMs, soundFromMs: event.soundFromMs + offsetMs, soundToMs: event.soundToMs + offsetMs })
        } else events.push({ ...event, atMs: event.atMs + offsetMs })
      }
      return { from: offsetMs, to, events, degraded: false, confidence: result.confidence }
    }
  }
  // Conservative 10ms envelope from the same PCM. Absolute power closes even on
  // a whole silent window (the spectral features are normalized within a window).
  let open = false
  for (let frame = 0; frame < features.frameCount; frame++) {
    let power = 0
    for (let i = frame * 240; i < (frame + 1) * 240; i++) power += pcm[i]! ** 2
    const audible: boolean = power / 240 > (open ? 0.00004 : 0.00016)
    const atMs = offsetMs + frame * 10
    if (audible !== open || !frame) events.push(audible
      ? { atMs: Math.max(1, atMs), kind: 'vowel', shape: 'slight', blendMs: 30 }
      : { atMs, kind: 'rest', shape: 'closed', blendMs: 0 })
    open = audible
  }
  return { from: offsetMs, to, events, degraded: true, confidence: 15 }
}

/** Freeze by source time when results arrive, not when analysis was requested.
 * A stale window cannot change the currently playing blend or the next 20ms.
 * Keep degraded intervals separate from the confidence of aligned events. */
export class RollingPlan {
  private events: ArticulationEventV2[] = [{ atMs: 0, kind: 'rest', shape: 'closed', blendMs: 0 }]
  private aligned: { from: number; to: number }[] = []
  private confidence = 0
  private through = 0

  merge(window: WindowPlan, heardMs: number) {
    const freeze = heardMs > 0 ? Math.ceil(heardMs) + 20 : 0
    // Do not erase an already supported acoustic decision when a shorter
    // provisional dictionary prefix or a single low-confidence update arrives.
    // Its exact end remains the limit of support. No prediction crosses it.
    const retained = window.degraded ? this.aligned.at(-1)?.to ?? 0 : 0
    const from = Math.max(window.from, freeze, retained)
    if (from >= window.to || this.through > window.to) return
    this.through = window.to
    this.events = this.events.filter(event => event.atMs === 0 || event.atMs < from)
    this.aligned = this.aligned.filter(span => span.from < from)
    const span = this.aligned.at(-1)
    if (span) span.to = Math.min(span.to, from)
    if (!window.degraded) {
      this.confidence = window.confidence
      if (span && span.to === from) span.to = window.to
      else this.aligned.push({ from, to: window.to })
    }
    // A corrected prefix can flip back to the previous vowel after only
    // one frame. Only optional vowels can be deferred. Never defer a rest,
    // protected opening or contact, or carry a fallback pose into alignment.
    const openingFits = (time: number, shape: ArticulationEventV2['shape']) => {
      const current = this.events.at(-1)!
      if (window.degraded || (current.kind !== 'release' && current.kind !== 'vowel')
        || !this.supports(current.atMs)) return true
      if (this.events.at(-2)?.shape === shape && time - current.atMs < 120) return false
      const minimum = current.shape === 'slight' ? SPEECH_SHAPES_HOLD_SEC : SPEECH_SHAPES_STRONG_SEC
      return current.kind !== 'release' || time - current.atMs >= 1000 * minimum
    }
    // A word may turn from provisional to aligned after its onset was
    // frozen. Catch up at the first mutable sample only if it is still audible.
    const boundary = window.events.findIndex(event => event.atMs >= from)
    const active = boundary < 0 ? window.events.at(-1) : window.events[boundary - 1]
    if (active && !window.events.some(event => event.atMs === from)
      && active.shape !== this.events.at(-1)?.shape && this.events.at(-1)!.atMs < from) {
      // A release can be in the frozen prefix of a newly arrived window while
      // the previous window still holds the contact. Resume only its remaining
      // opening, never a release from an unrelated or degraded interval.
      const prior = this.events.at(-1)!
      const release = !window.degraded && active.kind === 'release' && prior.kind === 'contact'
        && active.soundFromMs < prior.soundToMs && prior.soundFromMs < active.soundToMs
        && from >= Math.max(active.soundToMs, prior.soundToMs) - 20
        && window.events.some(contact => contact.kind === 'contact' && contact.shape === prior.shape
          && contact.soundFromMs === active.soundFromMs && contact.soundToMs === active.soundToMs)
      if (release || active.kind === 'rest' || (active.kind === 'vowel' && openingFits(from, active.shape)) ||
        (active.kind === 'contact' && active.soundFromMs <= from && active.soundToMs > from + 20)) {
        const limit = boundary < 0 ? window.to : window.events[boundary]!.atMs
        this.events.push({ ...active, atMs: from, blendMs: Math.min(20, active.blendMs, limit - from) })
      }
    }
    for (const event of window.events) {
      if (event.atMs < from || event.atMs >= window.to || (event.kind === 'vowel' && !openingFits(event.atMs, event.shape))) continue
      const previous = this.events.at(-1)!
      const changed = event.shape !== previous.shape || event.kind === 'contact' || event.kind === 'release'
      if (event.atMs > previous.atMs && changed) {
        this.events.push(event)
      }
    }
  }

  clear() {
    this.aligned = []
    this.events = []
    this.through = 0
  }

  supports(atMs: number) {
    return this.aligned.some(span => span.from <= atMs && atMs < span.to)
  }

  degradedMs(heardMs: number) {
    return heardMs - this.aligned.reduce((sum, span) => sum + Math.max(0, Math.min(heardMs, span.to) - span.from), 0)
  }

  snapshot(durationMs: number): ArticulationPlanV2 {
    return {
      schema: 2, status: this.aligned.length ? 'aligned' : 'confidence', durationMs, events: this.events,
      confidence: this.aligned.length ? this.confidence : 15,
      diagnostics: { denseContacts: 0, denseReleases: 0, suppressedContacts: 0, suppressedReleases: 0 },
    }
  }
}
