import { AudibleClock, outputFrame, type RenderSpan } from './clock'
import { RATE, BLOCK } from './protocol'

type DeviceMessage =
  | { type: 'input', revision: number, pcm: Int16Array }
  | { type: 'render', epoch: number, generation: number, span: RenderSpan }

/** Host owns the stream, its permissions, and AudioContext lifecycle. */
export async function createDuplexDevice(
  context: AudioContext,
  mic: MediaStream,
  workletUrl: string,
  onInput: (pcm: Int16Array) => void,
  signal?: AbortSignal,
) {
  await context.audioWorklet.addModule(workletUrl)
  if (signal?.aborted) throw Error('Retired call')
  const source = context.createMediaStreamSource(mic)
  const node = new AudioWorkletNode(context, 'avatar-duplex', {
    numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1],
    channelCountMode: 'explicit', channelCount: 1,
    processorOptions: { rate: RATE, block: BLOCK },
  })
  // Silence the output independently of the input on interruption.
  const gate = context.createGain()
  let activeEpoch = 0
  let generation = 0
  let revision = 0
  let muted = false
  let disposed = false
  let accepting = false
  let clock: AudibleClock | undefined
  let heard = 0

  function read() {
    if (!clock || context.state !== 'running') return { heard, running: false, finished: false }
    const cursor = clock.at(outputFrame(context))
    heard = cursor.heard
    return cursor
  }

  function stop() {
    if (!clock) return
    read()
    clock = undefined
    accepting = false
    gate.gain.value = 0
    node.port.postMessage({ type: 'stop' })
  }

  function dispose() {
    if (disposed) return
    stop()
    disposed = true
    source.disconnect()
    node.disconnect()
    gate.disconnect()
    node.port.onmessage = null
    node.port.postMessage({ type: 'dispose' })
    node.port.close()
  }

  node.port.onmessage = ({ data }: MessageEvent<DeviceMessage>) => {
    if (disposed) return
    if (data.type === 'input') {
      // Ignore already posted audio across either edge of a mute.
      if (!muted && data.revision === revision) onInput(data.pcm)
    } else if (data.epoch === activeEpoch && data.generation === generation) {
      // Retire audible history even if the host pauses animation updates.
      read()
      clock?.add(data.span)
    }
  }

  try {
    source.connect(node)
    node.connect(gate).connect(context.destination)
  } catch (error) {
    dispose()
    throw error
  }

  return {
    start(epoch: number, bufferMs: number) {
      if (disposed) throw new Error('Device disposed')
      if (!Number.isFinite(bufferMs) || bufferMs < 0) throw new RangeError('Invalid buffer duration')
      stop()
      heard = 0
      activeEpoch = epoch
      clock = new AudibleClock(context.sampleRate)
      accepting = true
      gate.gain.value = 1
      // The session epoch may span multiple consecutive playback parts.
      node.port.postMessage({ type: 'start', epoch, generation: ++generation, target: bufferMs * RATE / 1000 })
    },
    push(pcm: Int16Array) {
      if (!accepting || !pcm.length) return
      // Keep the caller's PCM usable for animation and transcript alignment.
      const copy = pcm.slice()
      node.port.postMessage({ type: 'pcm', pcm: copy }, [copy.buffer])
    },
    end() {
      if (!accepting) return
      accepting = false
      node.port.postMessage({ type: 'end' })
    },
    read,
    stop,
    dispose,
    mute(value: boolean) {
      if (disposed || muted === value) return
      muted = value
      node.port.postMessage({ type: 'mute', value, revision: ++revision })
    },
  }
}
