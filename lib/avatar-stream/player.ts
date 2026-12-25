import { mixToMono, resampleLinear } from '../studio-voice-call-ui'
import { createUtteranceTimingSignal, quietInRing, type UtteranceTimingSignal } from '../studio-voice-timing'
import { RATE, MediaPart, simulateOutput, type SimulatedSource, type Watermark } from './protocol'
import { RollingPlan, type WindowInput, type WindowPlan } from './rolling'
import { AudibleClock, adjustBuffer, outputFrame, type RenderSpan } from './clock'

export function createStreamCompiler() {
  return new Worker(new URL('./compiler.worker.ts', import.meta.url), { type: 'module' })
}

export type VoiceMetric = {
  stage: 'queued' | 'audio_ready' | 'aligned' | 'fallback' | 'playing' | 'ended' | 'interrupted' | 'underrun'
    | 'degraded_ms' | 'heard_samples' | 'latency_unknown' | 'error' | 'first_pcm' | 'buffer_ms' | 'first_audible' | 'reconnect' | 'window_aligned' | 'window_degraded'
  atMs: number
  turn: number
  value?: number
}
export type PlaybackHooks = {
  compiler?: Worker
  onStart(): void
  onEnd(): void
  onError(): void
  text?: string
  alignHumanSpeech?: boolean
  stream?: boolean
  readyPlayback?: boolean
  burst?: number
  onWatermark?(mark: Watermark): void
  measure?(stage: VoiceMetric['stage'], value?: number): void
  onText?(text: string, final: boolean): void
  source?: SimulatedSource
  turn?: number
  part?: number
}

async function* recordingAdapter(context: AudioContext, audio: Blob, text: string, scope: MediaPart['scope'], signal: AbortSignal, burst = 1) {
  const decoded = await context.decodeAudioData(await audio.arrayBuffer())
  if (signal.aborted) return
  const channels = Array.from({ length: decoded.numberOfChannels }, (_, i) => decoded.getChannelData(i))
  const mono = resampleLinear(mixToMono(channels), decoded.sampleRate, RATE)
  const pcm = Int16Array.from(mono, sample => Math.max(-32768, Math.min(32767, Math.round(sample * 32768))))
  // Use grouped delivery. Continuous refills overwork the aligner under load.
  yield* simulateOutput(scope, pcm, text, signal, { burst })
}

/** Owns a single media generation. Stop invalidates the port and its worker synchronously. */
export class StreamOutput {
  private readonly cancellation = new AbortController()
  private readonly clock: AudibleClock
  private readonly part: MediaPart
  private readonly plan = new RollingPlan()
  private readonly recent = new Float32Array(RATE * 2)
  private readonly gain: GainNode
  private node?: AudioWorkletNode
  private worker?: Worker
  private watchdog?: number
  private began = false
  private ended = false
  private lastHeard = 0
  private lastMark = 0
  private firstAudible = Infinity
  private markedOnset = false
  private receivedAt = performance.now()
  private progressedAt = performance.now()
  private confirmed = ''
  private draft = ''
  private underruns = 0
  private wasStarved = false
  private loading = false
  private pending = false
  private lastWindow = 0
  private readonly levels: { until: number; level: number }[] = []
  private volumeAt(atMs: number) {
    if (!this.signal.active) return 0
    return this.levels.find(span => span.until > atMs * 24)?.level ?? 0
  }
  private visiblePlan?: ReturnType<RollingPlan['snapshot']>
  readonly signal: UtteranceTimingSignal

  constructor(
    private context: AudioContext,
    readonly hooks: PlaybackHooks,
    id: number,
    private bufferMs: number,
    private setBuffer: (ms: number) => void,
  ) {
    this.gain = context.createGain()
    this.clock = new AudibleClock(context.sampleRate)
    this.part = new MediaPart({ epoch: id, turn: hooks.turn || 1, part: hooks.part || 1 })
    // The compositor queries gestures, envelope, plan and lips synchronously.
    // Share one timestamp for that draw. Stop and the 100ms watermark always
    // take a fresh reading, even when fired in the same task as a paint.
    let cached: ReturnType<typeof this.read> | undefined
    const read = () => {
      if (this.cancellation.signal.aborted) return this.read()
      if (!cached) {
        cached = this.read()
        queueMicrotask(() => { cached = undefined })
      }
      return cached
    }
    const position = () => read().heard / 24
    const envelope = createUtteranceTimingSignal({
      utteranceId: 'pcm-' + id, frames: [], durationMs: 0, getAudioTimeMs: position,
      isActive: () => read().running,
    })
    const owner = this
    this.signal = {
      ...envelope,
      stream: true,
      get streamComplete() { return owner.ended },
      getAmplitudeAt: ms => owner.volumeAt(ms),
      isSilentAt: ms => quietInRing(owner.recent, owner.part.samples, ms, owner.ended),
      streamedText: () => owner.draft,
      get active() { return read().running },
      get durationMs() { return Math.ceil(owner.part.samples / 24) },
      get articulationPlan() { return owner.visiblePlan },
      get degradedMs() { return owner.plan.degradedMs(position()) },
      get speechMode() { return owner.plan.supports(position()) ? 'aligned' : 'level' },
      getHeardSamples: () => read().heard,
      mediaTimeSec: () => position() / 1000,
    }
  }

  private read() {
    if (this.cancellation.signal.aborted || this.context.state !== 'running') {
      return { heard: this.lastHeard, running: false, finished: false }
    }
    const cursor = this.clock.at(outputFrame(this.context))
    if (cursor.heard > this.lastHeard) {
      this.lastHeard = cursor.heard
      this.progressedAt = performance.now()
    }
    return cursor
  }

  private report(type: Watermark['type']) {
    const heardSamples = this.read().heard
    this.hooks.onWatermark?.({ ...this.part.scope, type, heardSamples })
    this.hooks.measure?.('heard_samples', heardSamples)
    this.lastMark = heardSamples
  }

  stop(completed = false) {
    if (this.cancellation.signal.aborted) return
    this.read()
    this.cancellation.abort()
    window.clearInterval(this.watchdog)
    if (this.worker) this.worker.terminate()
    else this.hooks.compiler?.terminate()
    this.node?.port.postMessage('stop')
    this.node?.port.close()
    const node = this.node
    if (!completed && node && this.context.state === 'running') {
      const now = this.context.currentTime
      this.gain.gain.setValueAtTime(1, now)
      this.gain.gain.linearRampToValueAtTime(0, now + .006)
      window.setTimeout(() => { node.disconnect(); this.gain.disconnect() }, 10)
    } else {
      node?.disconnect()
      this.gain.disconnect()
    }
    this.levels.length = 0
    this.visiblePlan = undefined
    this.part.invalidate()
    this.draft = this.confirmed = ''
    this.recent.fill(0)
    this.report(completed ? 'played' : 'interrupt')
    this.setBuffer(adjustBuffer(this.bufferMs, this.underruns))
    this.hooks.measure?.('degraded_ms', this.plan.degradedMs(this.lastHeard / 24))
    this.plan.clear()
    if (!completed) this.hooks.measure?.('interrupted')
  }

  private fail = () => {
    if (this.cancellation.signal.aborted) return
    this.stop()
    this.hooks.measure?.('reconnect')
    this.hooks.onError()
  }

  private tick = () => {
    if (this.cancellation.signal.aborted) return
    const now = performance.now()
    const state = this.read()
    if (!this.markedOnset && state.heard > this.firstAudible) {
      this.markedOnset = true
      this.hooks.measure?.('first_audible', this.firstAudible)
    }
    if (state.heard > 0 && !this.began) {
      this.began = true
      this.hooks.onStart()
    }
    if (this.cancellation.signal.aborted) return
    if (state.finished && this.ended) {
      // This protocol has no word boundaries. Only a completed, fully heard
      // part verifies the phrase. Interruption can still retain earlier parts.
      if (this.confirmed) this.hooks.onText?.(this.confirmed, true)
      this.stop(true)
      this.hooks.onEnd()
      return
    }
    // Allow one watchdog poll and one render quantum before the 100 ms
    // watermark deadline. Report only the actual device cursor.
    const leadSamples = Math.ceil(RATE * (.010 + 128 / this.context.sampleRate))
    if (state.heard - this.lastMark >= RATE / 10 - leadSamples) this.report('played')
    if (this.part.samples ? now - this.progressedAt >= 500 : now - this.receivedAt >= 5000) this.fail()
  }

  private analyze() {
    if (!this.worker || !this.part.samples || this.cancellation.signal.aborted) return
    if (this.loading) { this.pending = true; return }
    this.loading = true
    this.lastWindow = this.part.samples
    // A worker may lag a burst. Coalesce obsolete requests, bound each request
    // to 320ms history plus available lookahead (2s maximum queue).
    const first = Math.max(0, Math.floor(this.read().heard / 240) * 240 - 7680, this.part.samples - this.recent.length)
    const pcm = new Float32Array(this.part.samples - first)
    for (let i = 0; i < pcm.length; i++) pcm[i] = this.recent[(first + i) % this.recent.length]!
    const request: WindowInput = { pcm, text: this.part.text, offsetMs: first / 24, final: this.ended && !!this.confirmed }
    this.worker.postMessage(request, [pcm.buffer])
  }

  private startCompiler() {
    const { signal } = this.cancellation
    try {
      const worker = this.hooks.compiler ?? createStreamCompiler()
      this.worker = worker
      worker.onmessage = ({ data }: MessageEvent<WindowPlan>) => {
        if (signal.aborted) return
        this.loading = false
        this.plan.merge(data, this.read().heard / 24)
        this.visiblePlan = this.plan.snapshot(this.signal.durationMs)
        this.hooks.measure?.(data.degraded ? 'window_degraded' : 'window_aligned')
        if (this.pending) { this.pending = false; this.analyze() }
      }
      worker.onerror = () => {
        worker.terminate()
        this.worker = undefined
      }
    } catch {
      // Audio continues under the conservative envelope if Worker construction is forbidden.
      this.worker = undefined
    }
  }

  async play(audio: Blob) {
    const { signal } = this.cancellation
    const deadline = window.setTimeout(this.fail, 5000)
    signal.addEventListener('abort', () => window.clearTimeout(deadline), { once: true })
    try {
      this.startCompiler()
      if (!this.context.audioWorklet) throw new Error('worklet')
      await this.context.audioWorklet.addModule('/avatar-stream/pcm.js')
      if (signal.aborted) return
      if (this.context.state === 'suspended') await this.context.resume()
      if (signal.aborted) return
      if (!this.context.getOutputTimestamp?.().contextTime) this.hooks.measure?.('latency_unknown')
      const node = new AudioWorkletNode(this.context, 'studio-pcm-output', {
        numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [1],
        processorOptions: { target: this.bufferMs * RATE / 1000 },
      })
      this.node = node
      node.port.onmessage = ({ data }: MessageEvent<RenderSpan>) => {
        if (signal.aborted) return
        if (data.starved && !this.wasStarved) this.hooks.measure?.('underrun', ++this.underruns)
        this.wasStarved = data.starved
        this.clock.add(data)
      }
      node.onprocessorerror = this.fail
      node.connect(this.gain).connect(this.context.destination)
      this.watchdog = window.setInterval(this.tick, 10)
      const locked = () => { if (document.hidden) this.fail() }
      document.addEventListener('visibilitychange', locked, { signal })
      window.addEventListener('pagehide', this.fail, { signal })
      if (document.hidden) { this.fail(); return }
      this.context.addEventListener?.('statechange', () => {
        if (this.context.state === 'closed') this.fail()
      }, { signal })
      const { scope } = this.part
      const events = this.hooks.source?.(scope, signal) ?? recordingAdapter(this.context, audio, this.hooks.text ?? '', scope, signal, this.hooks.burst ?? 56)
      for await (const event of events) {
        if (signal.aborted) return
        if (event instanceof ArrayBuffer) {
          if (!this.part.samples) {
            window.clearTimeout(deadline)
            this.progressedAt = performance.now()
            this.hooks.measure?.('first_pcm')
            this.hooks.measure?.('buffer_ms', this.bufferMs)
          }
          const offset = this.part.samples
          const block = this.part.push(event)
          if (this.part.samples - this.read().heard > this.recent.length - 7680) throw new Error('overflow')
          let power = 0
          for (let i = 0; i < block.length; i++) {
            const value = block[i]! / 32768
            this.recent[(offset + i) % this.recent.length] = value
            power += value * value
          }
          if (power > block.length * 10 ** -4.5 && !Number.isFinite(this.firstAudible)) {
            this.firstAudible = offset + Math.max(0, block.findIndex(value => Math.abs(value) >= 185))
          }
          this.levels.push({ until: this.part.samples, level: Math.min(1, Math.sqrt(power / block.length) * 4) })
          while (this.levels.length && this.levels[0]!.until <= this.lastHeard) this.levels.shift()
          node.port.postMessage(block, [block.buffer])
          if (this.part.samples - this.lastWindow >= 960) this.analyze()
        } else {
          this.part.control(event)
          if (event.type === 'part_end') {
            this.ended = true
            node.port.postMessage('end')
          } else {
            this.draft = this.part.text
            if (event.final) this.confirmed = this.draft
          }
          this.analyze()
        }
      }
      if (!this.ended) this.fail()
    } catch { this.fail() }
  }
}
