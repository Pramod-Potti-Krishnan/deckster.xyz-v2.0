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
}

export interface VoiceSpeechProviderAdapter {
  isConfigured(env: Env): boolean
  transcribe(input: { wav: Uint8Array; userId: string; traceId: string | null }, deps: AdapterCallDeps): Promise<Response>
  speak(input: { text: string; voiceId: string; userId: string; traceId: string | null }, deps: AdapterCallDeps): Promise<Response>
}

interface RouterAddress { baseUrl: string; key: string }

const json = (status: number, error: string) => new Response(JSON.stringify({ error }), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })
const isAbort = (error: unknown) => typeof error === 'object' && error !== null && ((error as { name?: string }).name === 'AbortError' || (error as { name?: string }).name === 'TimeoutError')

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

function routerHeaders(address: RouterAddress, task: string, userId: string, traceId: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${address.key}`,
    'X-MR-Service': 'studio',
    'X-MR-Task': task,
    'X-MR-Signal': 'headers',
  }
  if (userId && ID_SHAPE.test(userId)) headers['X-MR-User-ID'] = userId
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

async function callRouter(deps: AdapterCallDeps, address: RouterAddress, path: string, task: string, body: string, userId: string, traceId: string | null, timeoutMs: number): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), deps.timeoutMs ?? timeoutMs)
  try {
    const response = await deps.fetch(`${address.baseUrl}${path}`, {
      method: 'POST',
      headers: routerHeaders(address, task, userId, traceId),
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

  async transcribe(input: { wav: Uint8Array; userId: string; traceId: string | null }, deps: AdapterCallDeps): Promise<Response> {
    const address = routerAddress(deps.env)
    const model = studioVoiceSttModel(deps.env)
    if (!address || !model) return json(503, 'Speech is not connected')
    const body = JSON.stringify({
      model,
      temperature: 0,
      messages: [{ role: 'user', content: [
        { type: 'text', text: STT_INSTRUCTION },
        { type: 'input_audio', input_audio: { data: Buffer.from(input.wav.buffer, input.wav.byteOffset, input.wav.byteLength).toString('base64'), format: 'wav' } },
      ] }],
    })
    const response = await callRouter(deps, address, '/v1/chat/completions', TASKS.stt, body, input.userId, input.traceId, STT_TIMEOUT_MS)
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

  async speak(input: { text: string; voiceId: string; userId: string; traceId: string | null }, deps: AdapterCallDeps): Promise<Response> {
    const address = routerAddress(deps.env)
    const voice = VOICE_TTS_VOICES[input.voiceId]
    if (!address || studioVoiceSttModel(deps.env) === null) return json(503, 'Speech is not connected')
    if (!voice) return json(400, 'Unknown voice')
    const body = JSON.stringify({ model: servedSpeechModel(voice.model, deps.env), input: input.text, voice: voice.providerVoice, response_format: 'mp3' }) // MAI-VOICE-21
    const response = await callRouter(deps, address, '/v1/audio/speech', TASKS.tts, body, input.userId, input.traceId, TTS_TIMEOUT_MS)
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
