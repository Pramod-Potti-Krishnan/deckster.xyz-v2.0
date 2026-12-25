import { startDuplexCall, type DuplexPort } from '../avatar-sdk/stream/call'
import { openRouterPort } from '../avatar-sdk/stream/port'
import { echoCancelled, RouterCallError, type RouterOptions } from '../avatar-sdk/stream/router-session'
import type { PresenterFrame } from '../avatar-sdk/presenter'
import type { HumanTierCapabilities } from '../avatar-sdk/avatar-human-behavior'

/** The host owns the speech lease, track cleanup and AudioContext. Pass enabled only
 * for signed-in, opted-in hands-free calls. The ordinary call never invokes this. */
export async function attachStudioDuplex(options: RouterOptions & {
  socket: WebSocket
  context: AudioContext
  capabilities: HumanTierCapabilities
  reducedMotion: boolean
  signal: AbortSignal
  onHeardText?: (text: string, heardSamples: number) => void
  onEnd: () => void
}) {
  const { socket, context, microphone, signal } = options
  let current: PresenterFrame | undefined
  let port: DuplexPort | undefined
  let finished = false
  function finish() {
    if (finished) return
    finished = true
    current = undefined
    port?.close()
    if (socket.readyState < 2) socket.close()
    options.onEnd()
  }
  try {
    if (document.hidden || context.state !== 'running') throw new RouterCallError('denied')
    port = await openRouterPort(socket, options, signal)
    if (signal.aborted || !options.isCurrentLock() || !echoCancelled(microphone))
      throw new RouterCallError('denied')
    const call = await startDuplexCall({
      port, context, microphone, signal, tracks:options.capabilities, reducedMotion:options.reducedMotion,
      worker:new Worker(new URL('./compiler.worker.ts',import.meta.url),{type:'module'}),
      workletUrl:'/avatar-stream/duplex.js', bufferMs:100,
      onHeardText(text, heard) {
        if (!finished && options.isCurrentLock()) options.onHeardText?.(text, heard)
      },
      paint(frame) {
        if (finished) return
        if (!options.isCurrentLock()) throw new RouterCallError('denied')
        current = frame
      },
      onClose:finish,
    })
    return {
      ...call,
      getTimingSignal: () => current?.signal ?? null,
      getLevel: () => current?.signal?.getAmplitudeAt(current.positionMs) ?? 0,
      getHumanCallBehavior: () => current?.playback ?? null,
    }
  } catch (error) {
    finish()
    if (error instanceof RouterCallError) throw error
    throw Error('Live session unavailable')
  }
}
