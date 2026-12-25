/** Session metadata comes from the signed-in host. Never serialize the whole object onto the socket. */
export interface RouterGrant {
  v: 1
  socketUrl: string
  grant: string
  expiresAt: number
  voiceSession: string
  context: string
}

export type RouterFailure = 'denied' | 'protocol' | 'limit' | 'reconnect'
export class RouterCallError extends Error {
  constructor(readonly code: RouterFailure) {
    super('Router unavailable')
    this.name = 'RouterCallError'
  }
}

export interface DeckRequest {
  readonly id: string
  readonly text: string
  /** Prior speech is display context only. Never submit it as part of the instruction. */
  readonly before: string
}

export interface SignedDeckResult {
  type: 'delegate_result'
  id: string
  status: 'started' | 'done' | 'failed' | 'needs_confirmation' | 'unknown'
  sentence: string
  slide?: number | null
  sig: string
}

export interface RouterOptions {
  enabled?: boolean
  grant: RouterGrant
  trustedRouterOrigin: string
  microphone: MediaStream
  isCurrentLock: () => boolean
  onFailure?: (code: RouterFailure) => void
  /** Independent opt-in. Only relay server-signed results. The SDK never performs an edit. */
  deck?: {
    enabled: true
    onRequest: (request: DeckRequest, reply: (result: SignedDeckResult) => boolean) => void
  }
}

export const handsFreeConstraints = Object.freeze({
  echoCancellation: true, noiseSuppression: true, autoGainControl: true,
})

export function echoCancelled(mic: MediaStream) {
  const tracks = mic.getAudioTracks()
  return tracks.length === 1 && tracks[0].readyState === 'live' &&
    tracks[0].getSettings?.().echoCancellation === true
}

function fields(obj: unknown, keys: string): obj is Record<string,unknown> {
  return !!obj && typeof obj === 'object' && !Array.isArray(obj) &&
    Object.keys(obj).sort().join(' ') === keys &&
    Object.keys(obj).length === keys.split(' ').length
}
function slide(value: unknown, min: number) {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= 100000
}
function validContext(raw: string) {
  if (typeof raw !== 'string' || raw.length > 8192 || new TextEncoder().encode(raw).length > 8192 ||
      /[\uD800-\uDFFF]/u.test(raw)) return false
  const data = JSON.parse(raw)
  return fields(data, 'currentSlide deckTitle role slides v') && data.v === 1 &&
    typeof data.role === 'string' && [...data.role].length <= 600 &&
    typeof data.deckTitle === 'string' && [...data.deckTitle].length <= 200 &&
    slide(data.currentSlide, 0) && Array.isArray(data.slides) && data.slides.every(item =>
      fields(item, 'n text title') && slide(item.n, 1) && typeof item.title === 'string' && typeof item.text === 'string')
}

/** Validate the actual connected endpoint and return only the four permitted fields. */
export function opening(url: string, options: RouterOptions) {
  const {grant, trustedRouterOrigin, microphone} = options
  const ttl = grant.expiresAt - Date.now()
  if (options.enabled !== true || !options.isCurrentLock() || !echoCancelled(microphone) ||
      !Number.isSafeInteger(grant.expiresAt) || ttl <= 0 || ttl > 30000 ||
      grant.v !== 1 || typeof grant.grant !== 'string' || !/^[-a-zA-Z0-9_]{43}$/.test(grant.grant) ||
      typeof grant.voiceSession !== 'string' || !/^[-a-zA-Z0-9_]{16,64}$/.test(grant.voiceSession) ||
      new URL(url).protocol !== 'wss:' || new URL(url).origin !== trustedRouterOrigin ||
      url !== trustedRouterOrigin + '/v1/studio/voice/realtime' || url !== grant.socketUrl ||
      !validContext(grant.context)) throw new RouterCallError('denied')
  return JSON.stringify({type:'open', v:1, grant:grant.grant, context:grant.context})
}

export function deckRelay(session: string, deck: RouterOptions['deck'], send: (wire: string) => boolean) {
  let next = 1
  return (event: Record<string,unknown>) => {
    if (!(fields(event,'id text type') || fields(event,'before id text type')) ||
        typeof event.id !== 'string' || typeof event.text !== 'string' || !event.text.trim() ||
        [...event.text].length > 4000 || (event.before !== undefined &&
          (typeof event.before !== 'string' || [...event.before].length > 4000))) throw new RouterCallError('protocol')
    const id = event.id
    const suffix = id.slice(session.length+1)
    if (!id.startsWith(session + ':') || !/^[1-9][0-9]{0,8}$/.test(suffix)) throw new RouterCallError('protocol')
    if (Number(suffix) < next) return
    if (Number(suffix) !== next++) throw new RouterCallError('protocol')
    // The legacy frame can combine an abandoned instruction with its correction.
    // Keep voice alive but never let that payload start work.
    if (deck?.enabled !== true || typeof event.before !== 'string') return
    let terminal = false
    const seen = new Set<string>()
    const request: DeckRequest = Object.freeze({id, text:event.text,
      before:event.before})
    deck.onRequest(request, result => {
      if (terminal || !result || result.id !== id || result.type !== 'delegate_result' ||
          !['started','done','failed','needs_confirmation','unknown'].includes(result.status) ||
          seen.has(result.status) || typeof result.sentence !== 'string' || [...result.sentence].length > 200 ||
          (result.slide != null && !slide(result.slide,1)) ||
          typeof result.sig !== 'string' || !/^[a-f0-9]{64}$/.test(result.sig)) return false
      const wire = JSON.stringify({type:result.type, id, status:result.status,
        sentence:result.sentence, slide:result.slide, sig:result.sig})
      if (!send(wire)) return false
      seen.add(result.status)
      terminal = result.status === 'done' || result.status === 'failed'
      return true
    })
  }
}
