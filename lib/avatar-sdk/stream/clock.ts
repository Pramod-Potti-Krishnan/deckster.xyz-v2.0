import { RATE } from './protocol'

export interface RenderSpan {
  frame: number
  written: number
  first: number
  received: number
  done: boolean
  starved: boolean
}

/** Keep device latency history including empty quanta so that a future render
 * callback cannot move the lips or advance the truncation watermark. */
export class AudibleClock {
  private pending: RenderSpan[] = []
  private heard = 0
  private running = false
  private activeBoundary: number | undefined
  private finished = false
  private observedFrame = -1
  private observedUntil = 0
  private previousSource = -1
  private nextSource = 0

  constructor(readonly deviceRate: number) {}

  add(span: RenderSpan) {
    if (this.finished || !Number.isSafeInteger(span.frame) || !Number.isSafeInteger(span.first)
      || !Number.isSafeInteger(span.written) || span.written < 0 || span.frame < 0) return
    // An output device may repeat its frame timestamp across a resume. A
    // stale notification must never rewind the clock or escape a message
    // callback as an uncaught exception. Source position remains authoritative.
    if (span.first < this.nextSource || (span.frame <= this.observedFrame && span.first === this.previousSource)) return
    const frame = Math.max(span.frame, this.observedUntil)
    this.previousSource = span.first
    this.nextSource = span.first + span.written * RATE
    this.observedFrame = frame
    this.observedUntil = frame + span.written
    this.pending.push(frame === span.frame ? span : { ...span, frame })
  }

  at(deviceFrame: number) {
    while (this.pending.length && this.pending[0]!.frame <= deviceFrame) {
      const span = this.pending[0]!
      const advanced = Math.min(deviceFrame - span.frame, span.written)
      const source = Math.floor((span.first + advanced * RATE) / this.deviceRate)
      this.heard = Math.max(this.heard, Math.min(span.received, source))
      // With zero reported latency, currentTime can land exactly at the end
      // of every delivered quantum. Preserve continuity for that frame only
      // when more audio was buffered. Never advance the heard watermark.
      this.activeBoundary = span.written > 0 && !span.starved && !span.done && this.heard < span.received
        ? span.frame + span.written : undefined
      this.running = advanced < span.written
      if (this.running) break
      this.finished = span.done
      this.pending.shift()
    }
    return { heard: this.heard, running: this.running || deviceFrame === this.activeBoundary, finished: this.finished }
  }
}

export function outputFrame(context: AudioContext) {
  const timestamp = context.getOutputTimestamp?.()
  const now = context.currentTime
  if (timestamp && timestamp.contextTime && timestamp.performanceTime) {
    const seconds = timestamp.contextTime + Math.max(0, performance.now() - timestamp.performanceTime) / 1000
    return Math.floor(Math.min(now, seconds) * context.sampleRate)
  }
  return Math.floor(Math.max(0, now - (context.outputLatency || 0) - (context.baseLatency || 0)) * context.sampleRate)
}

export function adjustBuffer(targetMs: number, underruns: number) {
  return Math.max(60, Math.min(140, targetMs + (underruns ? 20 : -10)))
}
