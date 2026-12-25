import { nextRenderSequence } from './render-epoch'
import { buildArticulationPlan, FALLBACK_SLIGHT_REST, type ArticulationPlanV2,
  type CompactCmuDict, type SpeechShapeSample, type FallbackSlightMemory } from './avatar-speech-shapes'
import { createUtteranceTimingSignal, extractAmplitudeEnvelope, silenceDetector,
  type UtteranceTimingEnvelope, type UtteranceTimingSignal } from './timing'
import { compileHumanBehavior, sampleHumanBehavior, type BehaviorPlanV1, type HumanBehaviorPose,
  type HumanTierCapabilities, type HumanBehaviorPlaybackSample } from './avatar-human-behavior'
import { bindAvatarBehavior, contextualCue, type AuthoredCue } from './cues'
import { readSpeechMouth } from './avatar-mouth-mask'

export interface PreparedTurn {
  articulation: ArticulationPlanV2
  envelope?: UtteranceTimingEnvelope
  /** Trusted, authored tracks. Pass null to suppress inferred gestures. */
  cue?: AuthoredCue | null
}

export interface PresenterFrame {
  readonly positionMs: number
  readonly epoch: number
  readonly pose: HumanBehaviorPose
  readonly shape: SpeechShapeSample
  readonly playback: HumanBehaviorPlaybackSample | null
  readonly signal: UtteranceTimingSignal | null
  readonly reducedMotion: boolean
}

/** Run on a short decoded utterance. The caller owns the audio and any worker. */
export function prepareSpeech(input: {
  text: string; pcm: Float32Array; sampleRate: number; dictionary?: CompactCmuDict
  cue?: AuthoredCue | null; humanDetail?: boolean
}): PreparedTurn {
  const {text, pcm, sampleRate, dictionary} = input
  if (!(pcm instanceof Float32Array) || !Number.isSafeInteger(sampleRate) || sampleRate < 8000 ||
      sampleRate > 192000 || pcm.length < sampleRate / 100 || pcm.length > sampleRate * 30 ||
      typeof text !== 'string' || text.length > 1200 || !pcm.every(Number.isFinite)) throw RangeError('Invalid utterance')
  const articulation = buildArticulationPlan(text, pcm, sampleRate, dictionary, {humanDetail: input.humanDetail ?? true})
  const envelope = extractAmplitudeEnvelope(pcm, sampleRate)
  envelope.isSilentAt = silenceDetector(pcm, sampleRate)
  return {articulation, envelope, cue: input.cue === undefined ? contextualCue(text.trim(),0) : input.cue}
}

const defaultTracks: HumanTierCapabilities = {
  head: [], hands: ['welcome','present'], brows: ['lift'], deskRest: true,
}
const closed: SpeechShapeSample = Object.freeze({mouth:'closed', previousMouth:'closed', mouthMix:1})

/** One owner and one audible clock per instance. No timers, singleton or credentials. */
export function createPresenter(paint: (frame: PresenterFrame) => void, tracks = defaultTracks) {
  let epoch = 0, disposed = false, reducedMotion = false
  let current: { plan: BehaviorPlanV1; signal: UtteranceTimingSignal } | null = null
  let ms = 0
  let memory: FallbackSlightMemory = FALLBACK_SLIGHT_REST
  const rest = () => {
    memory = FALLBACK_SLIGHT_REST
    ms = 0
    current = null
    paint({epoch, positionMs:0, signal:null, shape:closed, playback:null, reducedMotion,
      pose:{head:null, hands:null, brows:null}})
  }
  function draw(key: number, atMs: number) {
    if (disposed || !current || key !== epoch) return false
    const {plan, signal} = current
    if (!Number.isFinite(atMs) || atMs < 0 || atMs >= plan.durationMs) { rest(); return false }
    if (atMs < ms) memory = FALLBACK_SLIGHT_REST
    ms = atMs
    const clock = {phase:'speech' as const,positionMs:Math.floor(ms),reducedMotion}
    const pose = sampleHumanBehavior(plan, clock, tracks)
    const sample = readSpeechMouth(signal, signal.getAmplitudeAt(ms), ms, true, reducedMotion, memory, true)
    memory = sample.memory
    paint({epoch,positionMs:ms,shape:sample.sample,pose,reducedMotion,
      signal:reducedMotion ? null : signal, playback:{identity:plan,plan,clock}})
    return true
  }
  rest()
  return {
    start(turn: PreparedTurn) {
      if (disposed) throw Error('Presenter disposed')
      const {articulation, envelope, cue} = turn
      const duration = Math.round(envelope?.durationMs ?? articulation.durationMs)
      if (articulation.schema !== 2 || !Number.isSafeInteger(duration) || duration <= 0 ||
          !Array.isArray(articulation.events)) throw RangeError('Invalid turn')
      const key = ++epoch
      rest()
      const bound = bindAvatarBehavior({sequence:nextRenderSequence(), cue:cue ?? {head:null,hands:[],brows:[]}},'speech',duration)
      const plan = compileHumanBehavior(bound.plan,bound.identity)
      if (!plan) throw RangeError('Invalid behavior')
      const signal = createUtteranceTimingSignal({
        utteranceId:plan.turnId, durationMs:duration, frames:envelope?.frames ?? [],
        sampleIntervalMs:envelope?.sampleIntervalMs, isSilentAt:envelope?.isSilentAt,
        getAudioTimeMs:()=>ms, isActive:()=>!disposed && key===epoch && current!==null,
      })
      signal.mediaTimeSec = () => ms/1000
      signal.articulationPlan = articulation
      signal.speechMode = articulation.status === 'aligned' ? 'aligned' : 'level'
      current = {plan, signal}
      return {
        /** Return false at the end or for a superseded callback. */
        draw:(atMs:number)=>draw(key,atMs),
        stop(){ if (!disposed && current && key===epoch) rest() },
      }
    },
    setReducedMotion(value: boolean) {
      if (disposed || value===reducedMotion) return
      reducedMotion = value
      if (current) draw(epoch,ms)
      else rest()
    },
    dispose() { if (!disposed) { disposed = true; rest() } },
  }
}
