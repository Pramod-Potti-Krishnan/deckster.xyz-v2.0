// Voice call provider seam. Import-free: fetch, the clock and the environment are injected.
// Router only. This file never reads a vendor key and never calls a vendor host.

const VOICE_STT_MODEL = 'google/gemini-3.5-flash-lite'
const VOICE_TTS_VOICES: Record<string, { model: string; providerVoice: string }> = {
  ava: { model: 'microsoft/mai-voice-2-flash', providerVoice: 'en-US-AvaNeural' },
  andrew: { model: 'microsoft/mai-voice-2-flash', providerVoice: 'en-US-AndrewNeural' },
  alloy: { model: 'fish-audio/s2.1-pro', providerVoice: 'alloy' },
}
// MAI-VOICE-21 (STUDIO_MAI_VOICE_21_ENABLED, exactly "true", default off): microsoft/mai-voice-2-flash ends on 31 Dec 2026; its successor speaks Ava and Andrew under the same names. Only the model named in the call changes.
export const servedSpeechModel = (model: string, env: Record<string, string | undefined>): string => env.STUDIO_MAI_VOICE_21_ENABLED === 'true' && model === 'microsoft/mai-voice-2-flash' ? 'microsoft/mai-voice-2.1-flash' : model // MAI-VOICE-21
const STT_INSTRUCTION = 'Transcribe this recording exactly as spoken. Reply with only the words, no quotes, no notes. If there are no words, reply with nothing.'
const STT_TIMEOUT_MS = 30_000
const TTS_TIMEOUT_MS = 30_000
const KEY_SHAPE = /^[\x21-\x7e]+$/
const ID_SHAPE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,254}$/
const STT_MODEL_SHAPE = /^[a-z0-9][a-z0-9._/-]{1,120}$/
const TASKS = { stt: 'studio.voice_stt', tts: 'studio.voice_tts' } as const

type Env = Record<string, string | undefined>
type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal: AbortSignal }) => Promise<Response>

export interface AdapterCallDeps {
  env: Env
  fetch: FetchLike
  log?: (line: string) => void
  timeoutMs?: number
  signal?: AbortSignal
}

export interface VoiceSpeechProviderAdapter {
  isConfigured(env: Env): boolean
  transcribe(input: { wav: Uint8Array; userId: string; traceId: string | null; sessionId?: string | null; presentationId?: string | null }, deps: AdapterCallDeps): Promise<Response>
  speak(input: { text: string; voiceId: string; userId: string; traceId: string | null; sessionId?: string | null; presentationId?: string | null }, deps: AdapterCallDeps): Promise<Response>
}

interface RouterAddress { baseUrl: string; key: string }

const json = (status: number, error: string) => new Response(JSON.stringify({ error }), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })
const isAbort = (error: unknown) => typeof error === 'object' && error !== null && ((error as { name?: string }).name === 'AbortError' || (error as { name?: string }).name === 'TimeoutError')
const voiceCallLifetimeOn = (env: Env): boolean => env.NEXT_PUBLIC_STUDIO_CALL_LIFETIME_ENABLED === 'true'
const voiceCostOwnerOn = (env: Env): boolean => env.STUDIO_COST_OWNER_ENABLED === 'true'

function validateCostOwnerInput(input: { userId: string; sessionId?: string | null; presentationId?: string | null }): Response | null {
  if (!input.userId || !ID_SHAPE.test(input.userId)) return json(503, 'Speech context is not available')
  if (input.sessionId !== undefined && input.sessionId !== null && input.sessionId !== '' && !ID_SHAPE.test(input.sessionId)) {
    return json(403, 'Voice session is not bound to this deck')
  }
  if (input.presentationId !== undefined && input.presentationId !== null && input.presentationId !== '' && !ID_SHAPE.test(input.presentationId)) {
    return json(403, 'Voice session is not bound to this deck')
  }
  return null
}

function makeAbortError(): Error {
  const err = new Error('The request was cancelled')
  err.name = 'AbortError'
  return err
}

interface CombinedSignal {
  signal: AbortSignal
  reason: () => 'caller' | 'timeout' | null
  cleanup: () => void
}

function combineSignals(callerSignal: AbortSignal | undefined, timeoutMs: number): CombinedSignal {
  const controller = new AbortController()
  let why: 'caller' | 'timeout' | null = null
  let cleaned = false
  let timer: ReturnType<typeof setTimeout> | null = null
  const onCallerAbort = () => {
    if (why === null) why = 'caller'
    cleanup()
    if (!controller.signal.aborted) controller.abort(callerSignal?.reason)
  }
  const cleanup = () => {
    if (cleaned) return
    cleaned = true
    if (timer !== null) { clearTimeout(timer); timer = null }
    if (callerSignal) callerSignal.removeEventListener('abort', onCallerAbort)
  }
  if (callerSignal?.aborted) {
    why = 'caller'
    cleaned = true
    controller.abort(callerSignal.reason)
    return { signal: controller.signal, reason: () => why, cleanup }
  }
  if (callerSignal) callerSignal.addEventListener('abort', onCallerAbort, { once: true })
  timer = setTimeout(() => {
    if (why === null) why = 'timeout'
    cleanup()
    if (!controller.signal.aborted) controller.abort()
  }, timeoutMs)
  return { signal: controller.signal, reason: () => why, cleanup }
}

function raceSignal<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(makeAbortError())
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => { cleanup(); reject(makeAbortError()) }
    const cleanup = () => { signal.removeEventListener('abort', onAbort) }
    signal.addEventListener('abort', onAbort, { once: true })
    promise.then(
      value => { cleanup(); resolve(value) },
      error => { cleanup(); reject(error) },
    )
  })
}

async function readBytesWithSignal(response: Response, signal: AbortSignal): Promise<Uint8Array> {
  if (signal.aborted) {
    try { await response.body?.cancel() } catch {}
    throw makeAbortError()
  }
  if (!response.body || typeof response.body.getReader !== 'function') {
    return new Uint8Array(await raceSignal(response.arrayBuffer(), signal))
  }
  const reader = response.body.getReader()
  let cancelled = false
  const cancelReader = () => {
    if (cancelled) return Promise.resolve()
    cancelled = true
    return reader.cancel().catch(() => {})
  }
  const onAbort = () => { void cancelReader() }
  signal.addEventListener('abort', onAbort, { once: true })
  const chunks: Uint8Array[] = []
  let total = 0
  try {
    for (;;) {
      const { done, value } = await raceSignal(reader.read(), signal)
      if (done) break
      if (value && value.byteLength > 0) {
        const chunk = value instanceof Uint8Array ? value : new Uint8Array(value)
        chunks.push(chunk)
        total += chunk.byteLength
      }
    }
    if (signal.aborted) throw makeAbortError()
    const out = new Uint8Array(total)
    let offset = 0
    for (const chunk of chunks) { out.set(chunk, offset); offset += chunk.byteLength }
    return out
  } catch (error) {
    await cancelReader()
    throw error
  } finally {
    signal.removeEventListener('abort', onAbort)
    try { reader.releaseLock() } catch {}
  }
}

async function readJsonWithSignal(response: Response, signal: AbortSignal): Promise<unknown> {
  if (!response.body || typeof response.body.getReader !== 'function') {
    return raceSignal(response.json(), signal)
  }
  const bytes = await readBytesWithSignal(response, signal)
  return JSON.parse(new TextDecoder().decode(bytes))
}

async function fetchWithCombined(deps: AdapterCallDeps, url: string, init: { method: string; headers: Record<string, string>; body: string; signal: AbortSignal }): Promise<Response> {
  const pending = deps.fetch(url, init)
  void pending.then(res => { if (init.signal.aborted) void res?.body?.cancel?.().catch(() => {}) }, () => {})
  return raceSignal(pending, init.signal)
}

function routerAddress(env: Env): RouterAddress | null {
  const raw = (env.MODEL_ROUTER_URL ?? '').trim()
  const key = (env.MODEL_ROUTER_STUDIO_KEY ?? '').trim()
  if (!raw || !KEY_SHAPE.test(key)) return null
  let url: URL
  try { url = new URL(raw) } catch { return null }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
  return { baseUrl: `${url.origin}${url.pathname}`.replace(/\/+$/, '').replace(/\/v1$/, ''), key }
}

/** A set override must be a slug. Unset uses the registered speech model. A bad value is refused, not sent. */
export function studioVoiceSttModel(env: Env): string | null {
  const raw = (env.STUDIO_VOICE_STT_MODEL ?? '').trim()
  if (!raw) return VOICE_STT_MODEL
  if (!STT_MODEL_SHAPE.test(raw)) return null
  return raw
}

function mintTrace(): string {
  const bytes = new Uint8Array(6)
  crypto.getRandomValues(bytes)
  let hex = ''
  for (const b of bytes) hex += b.toString(16).padStart(2, '0')
  return `trc_${hex}`
}

function traceFor(traceId: string | null): string {
  if (traceId && ID_SHAPE.test(traceId)) return traceId
  return mintTrace()
}

function routerHeaders(address: RouterAddress, task: string, userId: string, traceId: string | null, sessionId?: string | null, presentationId?: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${address.key}`,
    'X-MR-Service': 'studio',
    'X-MR-Task': task,
    'X-MR-Signal': 'headers',
  }
  if (userId && ID_SHAPE.test(userId)) headers['X-MR-User-ID'] = userId
  if (sessionId && ID_SHAPE.test(sessionId)) headers['X-MR-Session-ID'] = sessionId
  if (presentationId && ID_SHAPE.test(presentationId)) headers['X-MR-Presentation-ID'] = presentationId
  headers['X-MR-Trace-ID'] = traceFor(traceId)
  return headers
}

function logSignal(deps: AdapterCallDeps, task: string, headers: Headers, body?: unknown) {
  const parts: string[] = []
  for (const name of ['x-mr-cost-usd', 'x-mr-model-served', 'x-mr-fallback-depth', 'x-mr-attempts'] as const) {
    const v = headers.get(name)
    if (v && /^[\x20-\x7e]{1,128}$/.test(v)) parts.push(`${name.slice(5)}=${v}`)
  }
  const usage = (body as { usage?: { cost?: unknown } } | null)?.usage?.cost
  if (typeof usage === 'number' && Number.isFinite(usage)) parts.push(`usage-cost=${usage}`)
  if (parts.length) (deps.log ?? (line => console.info(line)))(`[VoiceCall] ${task} ${parts.join(' ')}`)
}

async function callRouter(deps: AdapterCallDeps, address: RouterAddress, path: string, task: string, body: string, userId: string, traceId: string | null, timeoutMs: number, sessionId?: string | null, presentationId?: string | null): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), deps.timeoutMs ?? timeoutMs)
  try {
    const response = await deps.fetch(`${address.baseUrl}${path}`, {
      method: 'POST',
      headers: routerHeaders(address, task, userId, traceId, sessionId, presentationId),
      body,
      signal: controller.signal,
    })
    if (!response.ok) {
      const status = response.status === 402 || response.status === 429 ? 429 : 502
      return json(status, 'The speech service refused that')
    }
    return response
  } catch (error) {
    if (isAbort(error) || controller.signal.aborted) return json(504, 'The speech service took too long')
    return json(502, 'The speech service could not be reached')
  } finally {
    clearTimeout(timer)
  }
}

export class ModelRouterVoiceSpeechAdapter implements VoiceSpeechProviderAdapter {
  isConfigured(env: Env): boolean {
    return routerAddress(env) !== null && studioVoiceSttModel(env) !== null
  }

  async transcribe(input: { wav: Uint8Array; userId: string; traceId: string | null; sessionId?: string | null; presentationId?: string | null }, deps: AdapterCallDeps): Promise<Response> {
    const address = routerAddress(deps.env)
    const model = studioVoiceSttModel(deps.env)
    if (!address || !model) return json(503, 'Speech is not connected')
    const costOwner = voiceCostOwnerOn(deps.env)
    if (costOwner) {
      const refused = validateCostOwnerInput(input)
      if (refused) return refused
    }
    const sessionId = costOwner ? (input.sessionId ?? null) : null
    const presentationId = costOwner ? (input.presentationId ?? null) : null
    const body = JSON.stringify({
      model,
      temperature: 0,
      messages: [{ role: 'user', content: [
        { type: 'text', text: STT_INSTRUCTION },
        { type: 'input_audio', input_audio: { data: Buffer.from(input.wav.buffer, input.wav.byteOffset, input.wav.byteLength).toString('base64'), format: 'wav' } },
      ] }],
    })
    if (voiceCallLifetimeOn(deps.env)) {
      if (deps.signal?.aborted) return json(499, 'The request was cancelled')
      const combined = combineSignals(deps.signal, deps.timeoutMs ?? STT_TIMEOUT_MS)
      try {
        const response = await fetchWithCombined(deps, `${address.baseUrl}/v1/chat/completions`, {
          method: 'POST',
          headers: routerHeaders(address, TASKS.stt, input.userId, input.traceId, sessionId, presentationId),
          body,
          signal: combined.signal,
        })
        if (!response.ok) {
          try { await response.body?.cancel() } catch {}
          const status = response.status === 402 || response.status === 429 ? 429 : 502
          return json(status, 'The speech service refused that')
        }
        let parsed: unknown
        try {
          parsed = await readJsonWithSignal(response, combined.signal)
        } catch (error) {
          if (combined.reason() === 'caller' || deps.signal?.aborted) return json(499, 'The request was cancelled')
          if (combined.reason() === 'timeout' || isAbort(error) || combined.signal.aborted) return json(504, 'The speech service took too long')
          return json(502, 'The speech service answered something unreadable')
        }
        const choice = (parsed as { choices?: unknown[] } | null)?.choices?.[0] as { message?: { content?: unknown } } | undefined
        const content = choice?.message?.content
        const text = typeof content === 'string'
          ? content.trim()
          : Array.isArray(content)
            ? content.map(part => (part && typeof (part as { text?: unknown }).text === 'string' ? (part as { text: string }).text : '')).join('').trim()
            : null
        if (text === null) return json(502, 'The speech service answered something unreadable')
        logSignal(deps, TASKS.stt, response.headers, parsed)
        return new Response(JSON.stringify({ text }), { status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })
      } catch (error) {
        if (combined.reason() === 'caller' || deps.signal?.aborted) return json(499, 'The request was cancelled')
        if (combined.reason() === 'timeout' || isAbort(error) || combined.signal.aborted) return json(504, 'The speech service took too long')
        return json(502, 'The speech service could not be reached')
      } finally {
        combined.cleanup()
      }
    }
    const response = await callRouter(deps, address, '/v1/chat/completions', TASKS.stt, body, input.userId, input.traceId, STT_TIMEOUT_MS, sessionId, presentationId)
    if (!response.ok) return response
    let parsed: unknown
    try { parsed = await response.json() } catch { return json(502, 'The speech service answered something unreadable') }
    const choice = (parsed as { choices?: unknown[] } | null)?.choices?.[0] as { message?: { content?: unknown } } | undefined
    const content = choice?.message?.content
    const text = typeof content === 'string'
      ? content.trim()
      : Array.isArray(content)
        ? content.map(part => (part && typeof (part as { text?: unknown }).text === 'string' ? (part as { text: string }).text : '')).join('').trim()
        : null
    if (text === null) return json(502, 'The speech service answered something unreadable')
    logSignal(deps, TASKS.stt, response.headers, parsed)
    return new Response(JSON.stringify({ text }), { status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })
  }

  async speak(input: { text: string; voiceId: string; userId: string; traceId: string | null; sessionId?: string | null; presentationId?: string | null }, deps: AdapterCallDeps): Promise<Response> {
    const address = routerAddress(deps.env)
    const voice = VOICE_TTS_VOICES[input.voiceId]
    if (!address || studioVoiceSttModel(deps.env) === null) return json(503, 'Speech is not connected')
    if (!voice) return json(400, 'Unknown voice')
    const costOwner = voiceCostOwnerOn(deps.env)
    if (costOwner) {
      const refused = validateCostOwnerInput(input)
      if (refused) return refused
    }
    const sessionId = costOwner ? (input.sessionId ?? null) : null
    const presentationId = costOwner ? (input.presentationId ?? null) : null
    const body = JSON.stringify({ model: servedSpeechModel(voice.model, deps.env), input: input.text, voice: voice.providerVoice, response_format: 'mp3' }) // MAI-VOICE-21
    if (voiceCallLifetimeOn(deps.env)) {
      if (deps.signal?.aborted) return json(499, 'The request was cancelled')
      const combined = combineSignals(deps.signal, deps.timeoutMs ?? TTS_TIMEOUT_MS)
      try {
        const response = await fetchWithCombined(deps, `${address.baseUrl}/v1/audio/speech`, {
          method: 'POST',
          headers: routerHeaders(address, TASKS.tts, input.userId, input.traceId, sessionId, presentationId),
          body,
          signal: combined.signal,
        })
        if (!response.ok) {
          try { await response.body?.cancel() } catch {}
          const status = response.status === 402 || response.status === 429 ? 429 : 502
          return json(status, 'The speech service refused that')
        }
        const contentType = response.headers.get('content-type') ?? ''
        if (!contentType.toLowerCase().startsWith('audio/')) {
          try { await response.body?.cancel() } catch {}
          return json(502, 'The speech service answered something that is not audio')
        }
        const audio = await readBytesWithSignal(response, combined.signal)
        const headers: Record<string, string> = { 'Content-Type': contentType, 'Cache-Control': 'no-store' }
        const generation = response.headers.get('x-generation-id')
        if (generation && /^[\x20-\x7e]{1,128}$/.test(generation)) headers['x-generation-id'] = generation
        logSignal(deps, TASKS.tts, response.headers)
        return new Response(audio as BodyInit, { status: 200, headers })
      } catch (error) {
        if (combined.reason() === 'caller' || deps.signal?.aborted) return json(499, 'The request was cancelled')
        if (combined.reason() === 'timeout' || isAbort(error) || combined.signal.aborted) return json(504, 'The speech service took too long')
        return json(502, 'The speech service could not be reached')
      } finally {
        combined.cleanup()
      }
    }
    const response = await callRouter(deps, address, '/v1/audio/speech', TASKS.tts, body, input.userId, input.traceId, TTS_TIMEOUT_MS, sessionId, presentationId)
    if (!response.ok) return response
    const contentType = response.headers.get('content-type') ?? ''
    if (!contentType.toLowerCase().startsWith('audio/')) return json(502, 'The speech service answered something that is not audio')
    const headers: Record<string, string> = { 'Content-Type': contentType, 'Cache-Control': 'no-store' }
    const generation = response.headers.get('x-generation-id')
    if (generation && /^[\x20-\x7e]{1,128}$/.test(generation)) headers['x-generation-id'] = generation
    logSignal(deps, TASKS.tts, response.headers)
    return new Response(response.body, { status: 200, headers })
  }
}

export function getVoiceSpeechProviderAdapter(): VoiceSpeechProviderAdapter {
  return new ModelRouterVoiceSpeechAdapter()
}
