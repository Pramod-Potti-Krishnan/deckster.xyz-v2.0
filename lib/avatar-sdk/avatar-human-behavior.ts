export const HUMAN_HEAD_KINDS = ['interest', 'greeting', 'yes', 'no', 'thinking'] as const
const HAND_KINDS = ['present', 'welcome'] as const
const BROW_KINDS = ['lift'] as const

export type HumanHeadKind = typeof HUMAN_HEAD_KINDS[number]
export type HumanHandKind = typeof HAND_KINDS[number]
export type HumanBrowKind = typeof BROW_KINDS[number]

export type HumanBehaviorIdentity = {
  readonly turnId: string
  readonly epoch: number
  readonly durationMs: number
}

type HeadCue = {
  readonly kind: HumanHeadKind
  readonly startMs: number
  readonly endMs: number
}

type Beat<K> = {
  readonly id: string
  readonly kind: K
  readonly startMs: number
  readonly peakMs: number
  readonly endMs: number
}

type Track<K> = { readonly kind: K; readonly progress: number }

export type BehaviorPlanV1 = HumanBehaviorIdentity & {
  readonly schema: 1
  readonly preRollMs: number
  readonly head: HeadCue | null
  readonly hands: readonly Beat<HumanHandKind>[]
  readonly brows: readonly Beat<HumanBrowKind>[]
}

export type HumanTierCapabilities = {
  readonly head: readonly HumanHeadKind[]
  readonly brows: readonly HumanBrowKind[]
  readonly hands?: readonly HumanHandKind[]
  readonly deskRest?: boolean
}

export type HumanBehaviorClock = {
  readonly phase: 'pre-speech' | 'speech' | 'rest'
  readonly positionMs: number
  readonly reducedMotion?: boolean
}

export type HumanBehaviorPlaybackSample = {
  /** Authored turn and independently resolved media identity. Epochs increase within a player. */
  readonly identity: HumanBehaviorIdentity
  readonly plan: unknown
  /** The caller freezes the appropriate clock on pause or buffer and clears it on cancellation. */
  readonly streaming?: boolean
  readonly clock: HumanBehaviorClock
}

export type HumanBehaviorPose = {
  readonly returning?: true
  readonly head: Track<HumanHeadKind> | null
  readonly hands: Track<HumanHandKind> | null
  readonly brows: Track<HumanBrowKind> | null
}
const neutral: HumanBehaviorPose = Object.freeze({head: null, hands: null, brows: null})
const headDurations = {
  interest: [500, 900],
  greeting: [320, 550],
  yes: [450, 900],
  no: [550, 750],
  thinking: [450, 700],
} as const

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

const integer = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

const member = <K extends string>(value: unknown, values: readonly K[]): value is K =>
  typeof value === 'string' && (values as readonly string[]).includes(value)

function validateHead(raw: unknown, preRollMs: number): HeadCue | null {
  if (!isRecord(raw)) return null
  const {kind, startMs, endMs} = raw
  if (!member(kind, HUMAN_HEAD_KINDS) || !integer(startMs) || !integer(endMs)) return null
  const [min, max] = headDurations[kind]
  const duration = endMs - startMs
  if (duration < min || duration > max || endMs > preRollMs - 120) return null
  return {kind, startMs, endMs}
}

function validateTrack<K extends string>(
  raw: unknown,
  kinds: readonly K[],
  durationMs: number,
  limits: {min: number; max: number; leg: number; gap: number},
): Beat<K>[] {
  if (!Array.isArray(raw) || raw.length > 64) return []
  const ids = new Set<string>()
  const result: Beat<K>[] = []
  for (const item of raw) {
    if (!isRecord(item)) return []
    const {id, kind, startMs, peakMs, endMs} = item
    if (typeof id !== 'string' || !id.length || id.length > 96 || ids.has(id)
      || !member(kind, kinds) || !integer(startMs) || !integer(peakMs) || !integer(endMs)) return []
    const previous = result.at(-1)
    if (endMs > durationMs || (endMs - startMs) < limits.min || (endMs - startMs) > limits.max
      || (peakMs - startMs) < limits.leg || (endMs - peakMs) < limits.leg
      || (previous && startMs - previous.endMs < limits.gap)) return []
    ids.add(id)
    result.push({id, kind, startMs, peakMs, endMs})
  }
  return result
}

/** Compile one admitted turn. Invalid optional lanes have no effect on the other lanes. */
export function compileHumanBehavior(raw: unknown, identity: HumanBehaviorIdentity): BehaviorPlanV1 | null {
  if (!isRecord(raw) || raw.schema !== 1
    || typeof raw.turnId !== 'string' || !raw.turnId.length || raw.turnId.length > 128 || raw.turnId !== identity.turnId
    || !integer(raw.epoch) || raw.epoch !== identity.epoch
    || !integer(raw.durationMs) || raw.durationMs === 0 || raw.durationMs !== identity.durationMs
    || !integer(raw.preRollMs) || raw.preRollMs > 1400) return null
  const {turnId, epoch, durationMs, preRollMs} = raw
  return {
    schema: 1, turnId, epoch, durationMs, preRollMs,
    head: validateHead(raw.head, preRollMs),
    hands: validateTrack(raw.hands, HAND_KINDS, durationMs, {min: 520, max: 1400, leg: 180, gap: 200}),
    brows: validateTrack(raw.brows, BROW_KINDS, durationMs, {min: 240, max: 650, leg: 100, gap: 160}),
  }
}

function sampleTrack<K extends string>(
  track: readonly Beat<K>[], supported: readonly K[], time: number,
): Track<K> | null {
  const cue = track.find(item => item.startMs <= time && time < item.endMs && supported.includes(item.kind))
  if (!cue) return null
  const t = time <= cue.peakMs
    ? (time - cue.startMs) / (cue.peakMs - cue.startMs)
    : (cue.endMs - time) / (cue.endMs - cue.peakMs)
  return {kind: cue.kind, progress: t*t*(3 - 2*t)}
}

/** The caller gets this clock from the current turn and audio player. It owns pause, restart and cue admission. */
export function sampleHumanBehavior(
  plan: BehaviorPlanV1 | null,
  clock: HumanBehaviorClock,
  capabilities: HumanTierCapabilities,
): HumanBehaviorPose {
  if (!plan || clock.reducedMotion || !integer(clock.positionMs)) return neutral
  const time = clock.positionMs
  if (clock.phase === 'pre-speech' && time < plan.preRollMs) {
    const head = plan.head
    if (!head || !capabilities.head.includes(head.kind) || time < head.startMs || time >= head.endMs) return neutral
    return {
      ...neutral,
      head: {kind: head.kind, progress: (time - head.startMs)/(head.endMs - head.startMs)},
    }
  }
  if (clock.phase !== 'speech' || time >= plan.durationMs) return neutral
  return {
    head: null,
    hands: capabilities.deskRest ? sampleTrack(plan.hands, capabilities.hands ?? [], time) : null,
    brows: sampleTrack(plan.brows, capabilities.brows, time),
  }
}

/** Admit a completed plan once per playback epoch, including when the player is restarted or seeks. */
export function createHumanBehaviorPlaybackSampler(now: () => number = () => performance.now()) {
  let release: { hand: Track<HumanHandKind>; at: number } | null = null
  let epoch = -1
  let active: BehaviorPlanV1 | null = null
  let headConsumed = false
  let revision: unknown
  return (
    playback: HumanBehaviorPlaybackSample | null,
    capabilities: HumanTierCapabilities,
    options: { audible: boolean; reducedMotion: boolean },
  ): HumanBehaviorPose => {
    if (!playback) {
      active = null
      // Keep only the last rendered limb weight, never the old turn or its
      // audio. A truncated rise must reverse from here without a new peak.
      if (release && !options.reducedMotion && capabilities.deskRest && capabilities.hands?.includes(release.hand.kind)) {
        const t = Math.max(0, now() - release.at) / 440
        if (t < 1) return { ...neutral, returning: true, hands: {
          kind: release.hand.kind, progress: release.hand.progress * (1 - t*t*(3 - 2*t)),
        } }
      }
      release = null
      return neutral
    }
    release = null
    const { identity, clock } = playback
    if (!integer(identity.epoch) || identity.epoch < epoch) return neutral
    if (identity.epoch > epoch) {
      epoch = identity.epoch
      active = compileHumanBehavior(playback.plan, identity)
      headConsumed = false
      revision = playback.plan
    } else if (playback.streaming && active && active.turnId === identity.turnId &&
        active.durationMs === identity.durationMs && playback.plan !== revision) {
      // A live answer can acquire gestures after its first audible frame.
      // Never revive a retired epoch or admit a new head track mid-speech.
      const update = compileHumanBehavior(playback.plan, identity)
      if (update && clock.phase === 'speech') {
        active = { ...active, hands: update.hands, brows: update.brows }
        revision = playback.plan
      }
    }
    if (!active || active.turnId !== identity.turnId || active.durationMs !== identity.durationMs) return neutral
    if (clock.phase === 'rest') {
      active = null
      return neutral
    }
    const reduced = options.reducedMotion || Boolean(clock.reducedMotion)
    const head = active.head
    const headUnavailable = head && clock.positionMs >= head.startMs && !capabilities.head.includes(head.kind)
    if (clock.phase === 'speech' || options.audible || reduced || headUnavailable || clock.positionMs >= (head?.endMs ?? 0)) {
      headConsumed = true
    }
    if (clock.phase === 'pre-speech' && headConsumed) return neutral
    const pose = sampleHumanBehavior(active, { ...clock, reducedMotion: reduced }, capabilities)
    if (playback.streaming && pose.hands) release = { hand: pose.hands, at: now() }
    return pose
  }
}
