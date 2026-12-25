import type { DuplexPort } from './call'
import type { PartEvent } from './protocol'
import { deckRelay, opening, RouterCallError, type RouterFailure, type RouterOptions } from './router-session'

/** Host creates the authenticated connection. This module never dials a socket. */
export interface AdmittedChannel extends EventTarget {
  binaryType: string
  readonly readyState: number
  readonly bufferedAmount: number
  send(data: string | ArrayBuffer): void
  close(): void
}

const reasons = new Map<number, RouterFailure>([
  [4403,'denied'], [4400,'protocol'], [4429,'limit'], [4409,'reconnect'], [1012,'reconnect'],
])

/** Backward-compatible listener for hosts that handle admission themselves. */
export function waitForDuplexPort(channel: AdmittedChannel, signal?: AbortSignal) {
  return listen(channel, signal)
}

/** Attach listeners before sending the single-use grant. No automatic retries. */
export function openRouterPort(channel: AdmittedChannel & {readonly url:string}, options: RouterOptions,
  signal?: AbortSignal) {
  let first: string
  try {
    first = opening(channel.url, options)
  } catch {
    channel.close()
    return Promise.reject(new RouterCallError('denied'))
  }
  return listen(channel, signal, options, first)
}

function listen(channel: AdmittedChannel, signal?: AbortSignal, options?: RouterOptions, first?: string): Promise<DuplexPort> {
  return new Promise((resolve,reject) => {
    let epoch = 0, closed = false, queuedBytes = 0, subscribed = false, ended = false
    let receiver: Parameters<DuplexPort['subscribe']>[0] | undefined
    let failure: RouterCallError | undefined
    const pending: (PartEvent | {type:'delegate'})[] = []
    const owner = new AbortController()
    const opts = {signal:owner.signal}
    const deadline = setTimeout(() => fail('reconnect'),5000)
    const current = options?.isCurrentLock
    const onFailure = options?.onFailure
    const relay = options && deckRelay(options.grant.voiceSession, options.deck, wire => {
      if (closed || ended || !subscribed) return false
      try { send(wire); return true } catch { fail('reconnect'); return false }
    })
    function send(wire: string | ArrayBuffer) {
      if (closed || channel.readyState !== 1 || channel.bufferedAmount > 65536 || (current && !current()))
        throw new RouterCallError('reconnect')
      channel.send(wire)
    }
    function close() {
      if (closed) return
      closed = true
      clearTimeout(deadline)
      owner.abort()
      pending.length = 0
      receiver = undefined
      channel.close()
    }
    function fail(code: RouterFailure, report = true) {
      if (closed) return
      const notify = receiver
      failure = new RouterCallError(code)
      close()
      if (!epoch) reject(failure)
      else notify?.({type:'closed'})
      if (report) { try { onFailure?.(code) } catch {} }
    }
    function deliver(event: (typeof pending)[number]) {
      if (!(event instanceof ArrayBuffer) && event.type === 'delegate') {
        if (!relay) throw new RouterCallError('protocol')
        relay(event)
      } else receiver?.(event)
    }
    if (signal?.aborted || channel.readyState !== 1) { fail('reconnect', false); return }
    channel.binaryType = 'arraybuffer'
    signal?.addEventListener('abort', () => fail('reconnect',false), opts)
    channel.addEventListener('error', () => fail('reconnect'), opts)
    channel.addEventListener('close', event => {
      // The final audio can still be draining when the peer closes normally.
      if (ended && (event as CloseEvent).code === 1000) return
      fail(reasons.get((event as CloseEvent).code) ?? 'reconnect')
    },opts)
    channel.addEventListener('message', raw => {
      try {
        if (current && !current()) { fail('denied'); return }
        const data = (raw as MessageEvent).data
        const binary = data instanceof ArrayBuffer
        if (binary ? data.byteLength > 984 : typeof data !== 'string' || data.length > 16384) throw Error()
        const event = binary ? data : JSON.parse(data)
        if (event?.type === 'error') {
          if (![...reasons.values()].includes(event.code) ||
              (epoch && (event.epoch !== epoch || event.turn !== 1))) throw Error()
          fail(event.code)
          return
        }
        if (!epoch) {
          if (event?.type !== 'ready' || event.rateHz !== 24000 || !Number.isInteger(event.epoch) ||
              event.epoch < 1 || event.epoch > 0xffffffff) throw Error()
          epoch = event.epoch
          resolve({
            epoch,
            subscribe(listener) {
              if (subscribed || closed) throw failure ?? new RouterCallError('protocol')
              subscribed = true
              receiver = listener
              clearTimeout(deadline)
              try {
                for (const item of pending) { if (closed) break; deliver(item) }
              } catch { fail('protocol'); throw new RouterCallError('protocol') }
              pending.length = 0
              return () => { receiver = undefined }
            },
            send(value) {
              if (ended && channel.readyState !== 1 && !(value instanceof ArrayBuffer) && value.type === 'played') return
              send(value instanceof ArrayBuffer ? value : JSON.stringify(value))
            },
            close,
          })
          return
        }
        if (ended || (!binary && event?.type !== 'text_delta' && event?.type !== 'part_end' &&
            !(relay && event?.type === 'delegate'))) throw Error()
        if (relay && event.type === 'text_delta' && !Number.isSafeInteger(event.sample)) throw Error()
        if (event.type === 'part_end') ended = true
        if (receiver) deliver(event)
        else {
          queuedBytes += binary ? data.byteLength : data.length * 2
          if (subscribed || queuedBytes > 65536 || pending.length >= 128) throw Error()
          pending.push(event)
        }
      } catch { fail('protocol') }
    },opts)
    if (first) {
      try { send(first) } catch { fail('reconnect') }
    }
  })
}
