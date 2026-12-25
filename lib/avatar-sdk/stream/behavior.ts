import type { BehaviorPlanV1, HumanBehaviorIdentity, HumanBehaviorPlaybackSample, HumanHandKind, HumanTierCapabilities } from '../avatar-human-behavior'

const defaults: HumanTierCapabilities = { head: [], hands: ['present', 'welcome'], brows: ['lift'], deskRest: true }
type Beat<K extends string> = { id: string; kind: K; startMs: number; peakMs: number; endMs: number }

/** A turn-local, audio-driven planner. Call with the audible source clock, not wall time. */
export class LiveBehavior {
  private readonly identity: HumanBehaviorIdentity
  private readonly hands: Beat<HumanHandKind>[] = []
  private readonly brows: Beat<'lift'>[] = []
  private plan: BehaviorPlanV1
  private readonly tracks: HumanTierCapabilities
  private lastMs: number | null = null
  private lastText = ''
  private lastLevel = 0
  private silenceAt: number | null = null
  private voiced = 0
  private lastHandVoice = -2450
  private lastBrowVoice = -1350
  private handEnd = -Infinity
  private browEnd = -Infinity
  private intent: { until: number; kind: 'welcome' | 'present' } | null = null
  private emphasisUntil = -Infinity
  private serial = 0

  constructor(epoch: number, tracks: HumanTierCapabilities = defaults) {
    if (!Number.isSafeInteger(epoch) || epoch < 0) throw new RangeError('Invalid behavior epoch')
    this.tracks = tracks
    this.identity = { turnId: `live-${epoch}`, epoch, durationMs: 86_400_000 }
    this.plan = { schema: 1, ...this.identity, preRollMs: 0, head: null, hands: [], brows: [] }
  }

  sample(atMs: number, text: string, level: number, reducedMotion: boolean): HumanBehaviorPlaybackSample {
    const at = Number.isFinite(atMs) ? Math.max(0, Math.min(this.identity.durationMs - 1, Math.floor(atMs))) : 0
    const input = typeof text === 'string' ? text : ''
    const delta = this.lastMs === null ? 0 : at - this.lastMs
    let changed = false
    if (delta < 0 || delta > 500) {
      changed = this.hands.length > 0 || this.brows.length > 0
      this.hands.length = 0; this.brows.length = 0
      this.voiced = 0; this.lastHandVoice = -2450; this.lastBrowVoice = -1350
      this.handEnd = this.browEnd = -Infinity
      this.intent = null; this.emphasisUntil = -Infinity; this.silenceAt = null
    }
    const audible = Number.isFinite(level) && level >= .06
    // Examine only newly completed words, including a word split across updates.
    if (audible && !reducedMotion && input.startsWith(this.lastText) && input.length > this.lastText.length) {
      const from = Math.max(0, this.lastText.length - 24)
      const tail = input.slice(from)
      const matches = [...tail.matchAll(/\b(hello|welcome|first|second|finally|recommend|suggest|option|because|important)\b/giu)]
      const match = matches.filter(m => from + m.index! + m[0].length > this.lastText.length).at(-1)
      if (match) this.intent = { until: at + 900, kind: /^(?:hello|welcome)$/iu.test(match[0]) ? 'welcome' : 'present' }
    }
    if (audible && !reducedMotion && level >= .35 && level - this.lastLevel >= .18) this.emphasisUntil = at + 500
    this.lastText = input
    this.lastLevel = Number.isFinite(level) ? level : 0
    this.lastMs = at
    if (audible) this.silenceAt = null
    else this.silenceAt ??= at
    if (audible && !reducedMotion) this.voiced += Math.max(0, Math.min(delta, 100))
    if (this.intent && this.intent.until < at) this.intent = null

    for (const lane of [this.hands, this.brows]) {
      for (let i = lane.length - 1; i >= 0; i--) {
        if (lane[i]!.endMs <= at || reducedMotion) { lane.splice(i, 1); changed = true }
      }
    }
    // Brief unvoiced consonants do not interrupt a beat. A longer silence
    // starts a short return, never creating a later peak from an old cue.
    if (!audible && this.silenceAt !== null && at - this.silenceAt >= 180) {
      this.intent = null; this.emphasisUntil = -Infinity
      for (const lane of [this.hands, this.brows]) {
        const cue = lane[0]
        if (!cue || cue.endMs <= at + 220) continue
        const peakMs = Math.min(cue.peakMs, at)
        const endMs = Math.max(at + 220, cue.startMs + (lane === this.hands ? 520 : 240), peakMs + (lane === this.hands ? 180 : 100))
        if (endMs < cue.endMs) {
          if (lane === this.hands) this.hands[0] = { ...this.hands[0]!, peakMs, endMs }
          else this.brows[0] = { ...this.brows[0]!, peakMs, endMs }
          changed = true
        }
      }
    }
    if (audible && !reducedMotion) {
      const semantic = this.intent !== null
      const emphasis = at <= this.emphasisUntil
      const handInterval = semantic ? 2300 : emphasis ? 2600 : 3300
      const handReady = this.voiced >= 400 && this.voiced - this.lastHandVoice >= handInterval && at - this.handEnd >= 200
      if (handReady && this.tracks.deskRest && this.tracks.hands?.length) {
        const kind: HumanHandKind | undefined = this.intent?.kind === 'welcome' && this.tracks.hands.includes('welcome') ? 'welcome'
          : this.tracks.hands.includes('present') ? 'present' : undefined
        if (kind && at + 950 < this.identity.durationMs) {
          const endMs = at + 950
          this.hands.push({ id: `${semantic ? 'semantic' : emphasis ? 'emphasis' : 'voiced'}-hand-${++this.serial}`, kind, startMs: at, peakMs: at + 475, endMs })
          changed = true; this.handEnd = endMs; this.lastHandVoice = this.voiced; this.intent = null
        }
      }
      const browInterval = semantic || emphasis ? 1550 : 1900
      if (this.voiced - this.lastBrowVoice >= browInterval && at - this.browEnd >= 160 && this.tracks.brows.includes('lift') && at + 360 < this.identity.durationMs) {
        const endMs = at + 360
        this.brows.push({ id: `${semantic ? 'semantic' : emphasis ? 'emphasis' : 'voiced'}-brow-${++this.serial}`, kind: 'lift', startMs: at, peakMs: at + 180, endMs })
        changed = true; this.browEnd = endMs; this.lastBrowVoice = this.voiced
      }
    }
    if (changed) this.plan = { ...this.plan, hands: [...this.hands], brows: [...this.brows] }
    return { identity: this.identity, plan: this.plan, streaming: true,
      clock: { phase: 'speech', positionMs: at, reducedMotion } }
  }
}
