/** Offline wire contract. The browser adapter has no credential, network or recorder implementation. */
export const RATE = 24_000
export const BLOCK = 480
const HEADER_BYTES = 6 * 4

type Scope = { epoch: number; turn: number }
type Output = Scope & { part: number }
export type Watermark = Output & { type: 'played' | 'interrupt'; heardSamples: number }
export type ClientControl =
  | { type: 'open'; v: 1; grant: string; context?: string }
  | Scope & { type: 'begin' | 'commit' | 'close' }
  | Scope & { type: 'mute'; muted: boolean }
  | Watermark
export type ServerControl =
  | { type: 'ready'; epoch: number; rateHz: 24000 }
  | Scope & { type: 'listening' | 'committed' | 'cancelled' }
  | Scope & { type: 'turn_end'; status: 'completed' | 'cancelled' | 'incomplete' | 'failed' }
  | Scope & { type: 'error'; code: 'denied' | 'protocol' | 'limit' | 'reconnect' }
  | Output & { type: 'part_start' }
  | Output & { type: 'text_delta'; seq: number; text: string; final: boolean; sample?: number }
  | Output & { type: 'part_end'; totalSamples: number }

export function counter(value: number) {
  return Number.isSafeInteger(value) && value >= 0 && value <= 0xffffffff
}

export function mediaFrame(scope: Output, sequence: number, firstSample: number, pcm: Int16Array) {
  const fields = [scope.epoch, scope.turn, scope.part, sequence, firstSample, pcm.length]
  if (!fields.every(counter) || !pcm.length || pcm.length > BLOCK) throw new Error('protocol')
  const frame = new ArrayBuffer(HEADER_BYTES + pcm.byteLength)
  const view = new DataView(frame)
  fields.forEach((value, index) => view.setUint32(index * 4, value, true))
  for (let i = 0; i < pcm.length; i++) view.setInt16(HEADER_BYTES + i * 2, pcm[i]!, true)
  return frame
}

/** Per-direction, per-part. A rejected or late frame never moves the read cursor. */
export class MediaPart {
  private sequence = 0
  private textSeq = 0
  private hints: {sample:number; length:number}[] = []
  /** Only completed words with an audible anchor. Untimed hints are never chat history. */
  heardText(heard:number) {
    if (!counter(heard) || !heard || heard > this.samples) return ''
    let length = 0
    for (const hint of this.hints) {
      if (hint.sample > heard) break
      length = hint.length
    }
    const text = this.text.slice(0,length)
    if (this.sealed && heard === this.samples) return text.trimEnd()
    return text.replace(/[^\s.!?,;:。！？]+$/u, '').trimEnd()
  }
  private final = false
  private sealed = false
  private tail = false
  text = ''
  samples = 0

  get complete() { return this.sealed }
  invalidate() {
    this.sealed = true
    this.text = ''
    this.hints.length = 0
  }

  constructor(readonly scope: Output) {
    if (![scope.epoch, scope.turn, scope.part].every(counter) || !scope.epoch || !scope.turn) throw new Error('protocol')
  }

  push(buffer: ArrayBuffer) {
    if (this.sealed || (this.tail && !this.scope.part) || buffer.byteLength < HEADER_BYTES) throw new Error('protocol')
    const view = new DataView(buffer)
    const expected = [this.scope.epoch, this.scope.turn, this.scope.part, this.sequence, this.samples]
    if (expected.some((value, index) => view.getUint32(index * 4, true) !== value)) throw new Error('protocol')
    const count = view.getUint32(20, true)
    if (!count || count > BLOCK || buffer.byteLength !== HEADER_BYTES + 2 * count) throw new Error('protocol')
    const pcm = new Int16Array(count)
    for (let i = 0; i < count; i++) pcm[i] = view.getInt16(HEADER_BYTES + 2 * i, true)
    this.samples += count
    this.sequence++
    this.tail = count < BLOCK
    return pcm
  }

  control(event: Extract<ServerControl, { type: 'text_delta' | 'part_end' }>) {
    const { epoch, turn, part } = this.scope
    if (!event || !['text_delta', 'part_end'].includes(event.type) || event.epoch !== epoch || event.turn !== turn || event.part !== part || this.sealed) throw new Error('protocol')
    if (event.type === 'part_end') {
      if (!this.samples || !counter(event.totalSamples) || event.totalSamples !== this.samples) throw new Error('protocol')
      this.sealed = true
      return
    }
    if (this.final || event.seq !== this.textSeq || typeof event.text !== 'string' || typeof event.final !== 'boolean') throw new Error('protocol')
    const text = event.final ? event.text : this.text + event.text
    if (text.length > 4096) throw new Error('protocol')
    if (event.sample !== undefined) {
      if (!counter(event.sample) || event.sample > this.samples ||
          event.sample < (this.hints.at(-1)?.sample ?? 0)) throw Error('protocol')
      if (event.final) this.hints.length = 0
      if (event.text) this.hints.push({sample:event.sample,length:text.length})
    } else if (event.final) this.hints.length = 0
    this.text = text
    this.final = event.final
    this.textSeq++
  }
}

export type PartEvent = ArrayBuffer | Extract<ServerControl, { type: 'text_delta' | 'part_end' }>
export type SimulatedSource = (scope: Output, signal: AbortSignal) => AsyncIterable<PartEvent>

/** Only the local simulator sees the whole recording. Playback sees the same ordered blocks as a paced sender. */
export async function* simulateOutput(scope: Output, pcm: Int16Array, text: string, signal: AbortSignal,
  options: { delayMs?: number | null; jitter?: readonly number[]; burst?: number; refill?: 'rolling'; stallAt?: number; stallMs?: number } = {},
): AsyncGenerator<PartEvent> {
  const words = text.match(/\S+\s*/gu) ?? []
  const start = performance.now()
  const burst = options.burst ?? 1
  if (!Number.isInteger(burst) || burst <= 0 || burst > 60) throw new Error('protocol')
  let sentWords = 0
  const delay = options.delayMs ?? 0
  // Fixture delivery can run ahead in a burst, as the PCM server does. Hide
  // all future words until the server has emitted their supporting packets.
  for (let first = 0, seq = 0; first < pcm.length; first += BLOCK, seq++) {
    // Burst mode: establish the initial contiguous 80ms at the normal pace.
    // Subsequent bursts may contain enough lookahead for a supported beat.
    // Experimental test input only. The player keeps the grouped default.
    // Preserve the original first four packet deadlines and the first full
    // group. Later refills keep a bounded lookahead instead of draining to zero.
    const slot = options.refill === 'rolling' ? Math.max(4, seq - burst + 1)
      : 4 + Math.floor((seq - 4) / burst) * burst
    const due = (seq < 4 ? seq : slot) * 20
      + (options.jitter?.[seq % options.jitter.length] ?? 0)
      + (seq >= (options.stallAt ?? Infinity) ? options.stallMs ?? 0 : 0)
    if (signal.aborted) return
    const remaining = start + due - performance.now()
    if (remaining > 0) await new Promise<void>(resolve => {
      const finish = () => { clearTimeout(timer); signal.removeEventListener('abort', finish); resolve() }
      const timer = setTimeout(finish, remaining)
      signal.addEventListener('abort', finish, { once: true })
    })
    if (signal.aborted) return
    // Transcript delivery is a hint only. No per-word time crosses the wire.
    const generatedThroughMs = Math.max(due, first / 24)
    while (options.delayMs !== null && sentWords < words.length && sentWords * pcm.length / words.length / 24 + delay <= generatedThroughMs) {
      yield { ...scope, type: 'text_delta', seq: sentWords, text: words[sentWords++]!, final: false }
    }
    yield mediaFrame(scope, seq, first, pcm.subarray(first, first + BLOCK))
  }
  if (signal.aborted) return
  if (options.delayMs !== null) yield { ...scope, type: 'text_delta', seq: sentWords, text, final: true }
  if (!signal.aborted) yield { ...scope, type: 'part_end', totalSamples: pcm.length }
}
