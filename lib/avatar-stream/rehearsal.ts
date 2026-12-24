import { RATE, MediaPart, counter, type ClientControl, type Watermark } from './protocol'

type Mode = 'hold' | 'hands_free'
type Binding = {
  origin: string; session: string; conversationId: string; presenter: string; limit: number
}
type Request = { conversationId: string; mode: Mode }
type Intent = 'chat' | 'slide' | 'decision' | 'create' | 'edit'
type Result = { verified: boolean; text: string; approved: boolean; version: number; citation: boolean }
type Lease = {
  turn: number
  kind: Intent
  input: MediaPart
  committed: boolean
  responseCount: number
  output?: MediaPart
  heardSamples: number
  finished: boolean
  interrupted: boolean
  owner: 'direct' | 'director'
  item?: string
  result?: Result
}

function check(valid: unknown, code = 'protocol'): asserts valid {
  if (!valid) throw new Error(code)
}

/** Synthetic Director result store. All actions are counters. No mutations or external effects. */
export class OfflineDirector {
  private readonly results = new Map<string, Result>()
  applied = 0
  review(key: string, kind: Intent, version: number, result: Result, scoped: boolean) {
    check(scoped && result.verified && result.version === version && result.citation, 'denied')
    if (kind === 'create' || kind === 'edit' || kind === 'decision') check(result.approved, 'denied')
    const known = this.results.get(key)
    if (known) return known
    const copy = Object.freeze({ ...result })
    this.results.set(key, copy)
    if (kind !== 'chat' && kind !== 'slide') this.applied++
    return copy
  }
}

type Admission = {
  enabled: boolean; allowlisted: boolean; authenticated: boolean; csrf: boolean; permitted: boolean
  configured: boolean; voiceApproved: boolean; offlineCapture: boolean; bounded: boolean
}

export class OfflineSessionRoute {
  private readonly grants = new Map<string, { expires: number; binding: Binding; mode: Mode }>()
  private readonly active = new Set<string>()
  private debt = false
  private epoch = 0
  constructor(private now: () => number, private allowOrigin: string) {}

  issue(body: Request, binding: Binding, prerequisites: Admission) {
    const denied = (status: number) => ({ status, cache: 'no-store' as const })
    if (!prerequisites.enabled) return denied(404)
    if (!prerequisites.authenticated) return denied(401)
    if (!prerequisites.permitted || !prerequisites.csrf || !prerequisites.allowlisted || !prerequisites.voiceApproved
      || !prerequisites.offlineCapture || binding.origin !== this.allowOrigin || !binding.session || !binding.presenter
      || !body || body.conversationId !== binding.conversationId || !['hold', 'hands_free'].includes(body.mode)
      || Object.keys(body).length !== 2) return denied(403)
    if (this.active.size) return denied(409)
    for (const [key, record] of this.grants) if (record.expires <= this.now()) this.grants.delete(key)
    if (this.debt || !prerequisites.configured || !prerequisites.bounded || !Number.isSafeInteger(binding.limit) || binding.limit <= 0) return denied(503)
    const grant = crypto.randomUUID()
    const expiresAt = this.now() + 30_000
    this.grants.set(grant, { expires: expiresAt, binding: { ...binding }, mode: body.mode })
    return { status: 200, cache: 'no-store' as const, body: { grant, v: 1, expiresAt, socketUrl: 'wss://localhost/v1/studio/voice/realtime' } }
  }

  open(frame: Extract<ClientControl, { type: 'open' }>, binding: Binding, connectedAt: number, director: OfflineDirector) {
    const record = this.grants.get(frame.grant)
    this.grants.delete(frame.grant)
    check(record && !this.debt && !this.active.size && frame.type === 'open' && frame.v === 1 && Object.keys(frame).length === 3
      && this.now() < record.expires && this.now() >= connectedAt && this.now() - connectedAt <= 3000, 'denied')
    check((Object.keys(record.binding) as (keyof Binding)[]).every(key => binding[key] === record.binding[key]), 'denied')
    this.active.add(binding.session)
    return new OfflineRouter(++this.epoch, record.mode, record.binding, this.now, director, hold => {
      this.active.delete(binding.session)
      this.debt ||= hold
    })
  }
}

// Fixed integer fixture credits. This is an admission/settlement double, never a price estimate.
export class OfflineRouter {
  private readonly startedAt: number
  private lastActivity: number
  private lease?: Lease
  private closed = false
  private muted = false
  private readonly committed = new Set<string>()
  private readonly usage = new Map<string, number>()
  private readonly captions = new Map<string, string | null>()
  private readonly pending = new Map<string, number>()
  private readonly reservations = new Map<number, number>()
  private readonly outstanding = new Set<string>()
  private remaining: number
  /** Synthetic configuration only. No provider SDK or upstream connection. */
  readonly tools = Object.freeze(['ask_director'] as const)
  readonly profile = Object.freeze({ model: 'gpt-realtime-2.1', voice: 'marin', rateHz: RATE, maxOutputTokens: 384 })
  readonly semanticVad: { eagerness: 'auto'; create_response: false; interrupt_response: false } | null
  readonly confirmed: { turn: number; samples: number; text: string | null; interrupted: boolean }[] = []
  readonly cancellations: { cancel: boolean; truncateMs: number; contentIndex: 0 }[] = []
  readonly standardSends = 0
  constructor(readonly epoch: number, private mode: Mode, private lock: Binding, private now: () => number,
    private director: OfflineDirector, private release: (hold: boolean) => void) {
    this.lastActivity = this.startedAt = now()
    this.remaining = lock.limit
    this.semanticVad = mode === 'hands_free' ? { eagerness: 'auto', create_response: false, interrupt_response: false } : null
  }

  private live() {
    const at = this.now()
    if (at - this.lastActivity >= 60_000 || at - this.startedAt >= 300_000) this.close()
    check(!this.closed && !this.outstanding.size, 'reconnect')
    this.lastActivity = at
  }

  private current() {
    this.live()
    check(this.lease && !this.lease.interrupted)
    return this.lease
  }

  begin(turn: number, kind: Intent, bound: number) {
    this.live()
    check(['chat', 'slide', 'edit', 'create', 'decision'].includes(kind))
    check(!this.muted && (!this.lease || this.lease.finished) && turn === (this.lease?.turn ?? 0) + 1)
    check(turn <= 10 && Number.isSafeInteger(bound) && bound > 0 && bound <= this.remaining, 'limit')
    this.remaining -= bound
    this.reservations.set(turn, bound)
    const input = new MediaPart({ epoch: this.epoch, turn, part: 0 })
    this.lease = { turn, kind, input, committed: false, responseCount: 0, heardSamples: 0,
      finished: false, interrupted: false, owner: kind === 'chat' ? 'direct' : 'director' }
  }

  input(frame: ArrayBuffer) {
    const lease = this.current()
    check(!lease.finished && !lease.committed && !this.muted)
    lease.input.push(frame)
  }

  commit(item: string, automatic: boolean) {
    if (this.committed.has(item)) return false
    const lease = this.current()
    check(!lease.finished && !this.muted && item && lease.input.samples && !lease.committed && automatic === !!this.semanticVad)
    lease.item = item
    lease.committed = true
    this.committed.add(item)
    return true
  }

  /** Optional input transcript is reconciled by committed item, independently
   * of the direct response. Unknown or duplicate completion never adds text. */
  transcript(item: string, text: string | null, actual: number | undefined) {
    this.live()
    check(this.committed.has(item) && this.lease?.item === item)
    if (this.captions.has(item)) return false
    if (actual === undefined || !Number.isSafeInteger(actual) || actual < 0 || actual > this.remaining) {
      this.outstanding.add('transcription')
      this.close()
      throw new Error('limit')
    }
    this.remaining -= actual
    this.captions.set(item, text?.trim() || null)
    return true
  }

  askDirector(request: { request: string }, result: Result, version: number, authorized: boolean) {
    const lease = this.current()
    check(lease.committed && !lease.finished && !lease.output && !!request && Object.keys(request).length === 1 && request.request?.trim())
    lease.owner = 'director'
    const key = [this.lock.conversationId, this.epoch, lease.turn].join('/')
    lease.result = this.director.review(key, lease.kind, version, result, authorized)
    return lease.result
  }

  admit(response: string, maximum: number) {
    const lease = this.current()
    check(lease.committed && !lease.finished && !this.pending.size && response && !this.pending.has(response) && !this.usage.has(response))
    check(!lease.responseCount || (lease.result && lease.responseCount === 1 && !lease.output))
    const available = this.reservations.get(lease.turn)!
    check(Number.isSafeInteger(maximum) && maximum > 0 && maximum <= available, 'limit')
    this.reservations.set(lease.turn, available - maximum)
    this.pending.set(response, maximum)
    lease.responseCount++
    return lease.owner === 'director' && !lease.result ? 'ask_director' : 'speech'
  }

  startPart(response: string, part: number, contentIndex: number) {
    const lease = this.current()
    check(!lease.finished && this.pending.has(response) && !lease.output && part > 0 && contentIndex === 0)
    check(lease.owner === 'direct' || lease.result?.verified, 'denied')
    lease.output = new MediaPart({ epoch: this.epoch, turn: lease.turn, part })
    return lease.output
  }

  settle(response: string, actual: number | undefined) {
    if (this.usage.has(response)) return false
    const maximum = this.pending.get(response)
    check(maximum !== undefined)
    if (actual === undefined || !Number.isSafeInteger(actual) || actual < 0 || actual > maximum) {
      this.outstanding.add(response)
      this.close()
      throw new Error('limit')
    }
    this.pending.delete(response)
    this.usage.set(response, actual)
    this.remaining += maximum - actual
    return true
  }

  playback(mark: Watermark) {
    const lease = this.current()
    const output = lease.output
    check((mark.type === 'interrupt' || mark.type === 'played') && output && !lease.finished && mark.epoch === this.epoch && mark.turn === lease.turn && mark.part === output.scope.part
      && counter(mark.heardSamples) && mark.heardSamples >= lease.heardSamples && mark.heardSamples <= output.samples)
    lease.heardSamples = mark.heardSamples
    if (mark.type === 'interrupt') {
      lease.interrupted = true
      output.invalidate()
      this.cancellations.push({ cancel: !!this.pending.size, contentIndex: 0, truncateMs: Math.floor(mark.heardSamples / 24) })
    }
  }

  reconcile(success: boolean, totalSamples: number) {
    const lease = this.lease
    check(!this.closed && lease && !lease.finished && lease.output && counter(totalSamples))
    if (!success) { this.close(); return }
    check(lease.interrupted || (lease.output.complete && lease.heardSamples === totalSamples && lease.output.samples === totalSamples))
    check(!this.pending.size)
    const samples = lease.heardSamples
    this.confirmed.push({ turn: lease.turn, samples, interrupted: lease.interrupted, text: lease.interrupted ? null : lease.output.text })
    this.remaining += this.reservations.get(lease.turn)!
    this.reservations.delete(lease.turn)
    lease.finished = true
  }

  mute(muted: boolean) {
    this.muted = muted
    if (muted && this.lease && !this.lease.committed && !this.lease.finished) {
      this.lease.input.invalidate()
      this.remaining += this.reservations.get(this.lease.turn)!
      this.reservations.delete(this.lease.turn)
      this.lease.finished = true
    }
  }

  close() {
    if (this.closed) return
    this.closed = true
    this.committed.clear()
    this.captions.clear()
    this.lease?.output?.invalidate()
    this.lease?.input.invalidate()
    this.lease = undefined
    this.release(!!this.pending.size || !!this.outstanding.size)
  }
}
