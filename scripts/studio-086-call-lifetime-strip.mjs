// Piece 086 (Stop a private call, NEXT_PUBLIC_STUDIO_CALL_LIFETIME_ENABLED): exact reverse-hunk strip for
// lib/server/studio-voice-router.ts (required so scripts/test-studio-voice-provider-adapter.mjs keeps its
// byte-for-byte pin on lib/server/studio-voice-router.ts outside Piece 086's exact hunks).
// Plain node, no imports, nothing read from disk or git here.

export const CALL_LIFETIME_086_BASE_COMMIT = 'e3b918cf5fc26acd66b5efd8baeff7a604bec53a'
export const CALL_LIFETIME_086_FLAG = 'NEXT_PUBLIC_STUDIO_CALL_LIFETIME_ENABLED'

const CALL_LIFETIME_086_HUNKS = {
  'lib/server/studio-voice-router.ts': [
    [
      `    transcribe(input: { wav: Uint8Array; userId: string; traceId: string | null }, call: { env: Env; fetch: FetchLike; log?: (line: string) => void; timeoutMs?: number; signal?: AbortSignal }): Promise<Response>
    speak(input: { text: string; voiceId: string; userId: string; traceId: string | null }, call: { env: Env; fetch: FetchLike; log?: (line: string) => void; timeoutMs?: number; signal?: AbortSignal }): Promise<Response>`,
      `    transcribe(input: { wav: Uint8Array; userId: string; traceId: string | null }, call: { env: Env; fetch: FetchLike; log?: (line: string) => void; timeoutMs?: number }): Promise<Response>
    speak(input: { text: string; voiceId: string; userId: string; traceId: string | null }, call: { env: Env; fetch: FetchLike; log?: (line: string) => void; timeoutMs?: number }): Promise<Response>`,
      'timeoutMs?: number; signal?: AbortSignal }): Promise<Response>',
    ],
    [
      `/** Exactly the string "true". Default off. Carries request.signal with timeout through the entire response body read. */
export function voiceCallLifetimeOn(env: Env): boolean {
  return env.NEXT_PUBLIC_STUDIO_CALL_LIFETIME_ENABLED === 'true'
}

`,
      ``,
      'export function voiceCallLifetimeOn(env: Env): boolean {',
    ],
    [
      `export async function handleTranscribe(request: Request, deps: SpeechDeps): Promise<Response> {
  const gated = await gate(deps)
  if ('error' in gated) return gated.error
  const lifetime = voiceCallLifetimeOn(deps.env)
  if (lifetime && request.signal?.aborted) return json(499, 'The request was cancelled')
  const type = (request.headers.get('content-type') ?? '').toLowerCase()
  if (!type.startsWith('multipart/form-data')) return json(415, 'Send the recording as multipart/form-data')
  const declared = Number(request.headers.get('content-length') ?? '')
  if (Number.isFinite(declared) && declared > VOICE_STT_MAX_BODY) return json(413, 'That recording is too long')
  let file: unknown
  try { file = (await request.formData()).get('audio') } catch { return lifetime && request.signal?.aborted ? json(499, 'The request was cancelled') : json(415, 'Send the recording as multipart/form-data') }
  if (lifetime && request.signal?.aborted) return json(499, 'The request was cancelled')
  if (!file || typeof file === 'string' || typeof (file as Blob).arrayBuffer !== 'function') return json(415, 'The recording is missing')
  if ((file as Blob).size > VOICE_STT_MAX_BYTES) return json(413, 'That recording is too long')
  const blobType = ((file as Blob).type || '').toLowerCase()
  if (blobType && blobType !== 'audio/wav' && blobType !== 'audio/x-wav' && blobType !== 'audio/wave' && blobType !== 'application/octet-stream') return json(415, 'The recording must be a WAV')
  const wav = new Uint8Array(await (file as Blob).arrayBuffer())
  if (lifetime && request.signal?.aborted) return json(499, 'The request was cancelled')
  if (wav.byteLength > VOICE_STT_MAX_BYTES) return json(413, 'That recording is too long')
  if (!isCallWav(readWavHeader(wav))) return json(415, 'The recording must be a 16 kHz mono 16-bit WAV')
  if ('viaAdapter' in gated) {
    const adapter = await adapterFor(deps)
    return adapter.transcribe({ wav, userId: gated.userId, traceId: deps.traceId?.() ?? null }, lifetime ? { env: deps.env, fetch: deps.fetch, log: deps.log, timeoutMs: deps.timeoutMs, signal: request.signal } : { env: deps.env, fetch: deps.fetch, log: deps.log, timeoutMs: deps.timeoutMs })
  }
  if (lifetime) return handleTranscribeWithLifetime(request, deps, gated.address, gated.userId, wav)`,
      `export async function handleTranscribe(request: Request, deps: SpeechDeps): Promise<Response> {
  const gated = await gate(deps)
  if ('error' in gated) return gated.error
  const type = (request.headers.get('content-type') ?? '').toLowerCase()
  if (!type.startsWith('multipart/form-data')) return json(415, 'Send the recording as multipart/form-data')
  const declared = Number(request.headers.get('content-length') ?? '')
  if (Number.isFinite(declared) && declared > VOICE_STT_MAX_BODY) return json(413, 'That recording is too long')
  let file: unknown
  try { file = (await request.formData()).get('audio') } catch { return json(415, 'Send the recording as multipart/form-data') }
  if (!file || typeof file === 'string' || typeof (file as Blob).arrayBuffer !== 'function') return json(415, 'The recording is missing')
  if ((file as Blob).size > VOICE_STT_MAX_BYTES) return json(413, 'That recording is too long')
  const blobType = ((file as Blob).type || '').toLowerCase()
  if (blobType && blobType !== 'audio/wav' && blobType !== 'audio/x-wav' && blobType !== 'audio/wave' && blobType !== 'application/octet-stream') return json(415, 'The recording must be a WAV')
  const wav = new Uint8Array(await (file as Blob).arrayBuffer())
  if (wav.byteLength > VOICE_STT_MAX_BYTES) return json(413, 'That recording is too long')
  if (!isCallWav(readWavHeader(wav))) return json(415, 'The recording must be a 16 kHz mono 16-bit WAV')
  if ('viaAdapter' in gated) {
    const adapter = await adapterFor(deps)
    return adapter.transcribe({ wav, userId: gated.userId, traceId: deps.traceId?.() ?? null }, { env: deps.env, fetch: deps.fetch, log: deps.log, timeoutMs: deps.timeoutMs })
  }`,
      'if (lifetime) return handleTranscribeWithLifetime(request, deps, gated.address, gated.userId, wav)',
    ],
    [
      `export async function handleSpeak(request: Request, deps: SpeechDeps): Promise<Response> {
  const gated = await gate(deps)
  if ('error' in gated) return gated.error
  const lifetime = voiceCallLifetimeOn(deps.env)
  if (lifetime && request.signal?.aborted) return json(499, 'The request was cancelled')
  if (!(request.headers.get('content-type') ?? '').toLowerCase().startsWith('application/json')) return json(415, 'Send JSON')
  let body: { text?: unknown; voice?: unknown }
  try { body = await request.json() } catch { return lifetime && request.signal?.aborted ? json(499, 'The request was cancelled') : json(400, 'Invalid request body') }
  if (lifetime && request.signal?.aborted) return json(499, 'The request was cancelled')
  const text = typeof body?.text === 'string' ? body.text.trim() : ''
  if (!text) return json(400, 'text is required')
  if (text.length > VOICE_TTS_MAX_CHARS) return json(413, 'That line is too long')
  const voice = body.voice === undefined || body.voice === null ? VOICE_TTS_DEFAULT : body.voice
  if (typeof voice !== 'string' || !Object.prototype.hasOwnProperty.call(VOICE_TTS_VOICES, voice)) return json(400, 'Unknown voice')
  if ('viaAdapter' in gated) {
    const adapter = await adapterFor(deps)
    return adapter.speak({ text, voiceId: voice, userId: gated.userId, traceId: deps.traceId?.() ?? null }, lifetime ? { env: deps.env, fetch: deps.fetch, log: deps.log, timeoutMs: deps.timeoutMs, signal: request.signal } : { env: deps.env, fetch: deps.fetch, log: deps.log, timeoutMs: deps.timeoutMs })
  }
  if (lifetime) return handleSpeakWithLifetime(request, deps, gated.address, gated.userId, text, voice)`,
      `export async function handleSpeak(request: Request, deps: SpeechDeps): Promise<Response> {
  const gated = await gate(deps)
  if ('error' in gated) return gated.error
  if (!(request.headers.get('content-type') ?? '').toLowerCase().startsWith('application/json')) return json(415, 'Send JSON')
  let body: { text?: unknown; voice?: unknown }
  try { body = await request.json() } catch { return json(400, 'Invalid request body') }
  const text = typeof body?.text === 'string' ? body.text.trim() : ''
  if (!text) return json(400, 'text is required')
  if (text.length > VOICE_TTS_MAX_CHARS) return json(413, 'That line is too long')
  const voice = body.voice === undefined || body.voice === null ? VOICE_TTS_DEFAULT : body.voice
  if (typeof voice !== 'string' || !Object.prototype.hasOwnProperty.call(VOICE_TTS_VOICES, voice)) return json(400, 'Unknown voice')
  if ('viaAdapter' in gated) {
    const adapter = await adapterFor(deps)
    return adapter.speak({ text, voiceId: voice, userId: gated.userId, traceId: deps.traceId?.() ?? null }, { env: deps.env, fetch: deps.fetch, log: deps.log, timeoutMs: deps.timeoutMs })
  }`,
      'if (lifetime) return handleSpeakWithLifetime(request, deps, gated.address, gated.userId, text, voice)',
    ],
    [
      `  return new Response(routed.response.body, { status: 200, headers })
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

async function fetchWithCombined(deps: SpeechDeps, url: string, init: { method: string; headers: Record<string, string>; body: string; signal: AbortSignal }): Promise<Response> {
  const pending = deps.fetch(url, init)
  void pending.then(res => { if (init.signal.aborted) void res?.body?.cancel?.().catch(() => {}) }, () => {})
  return raceSignal(pending, init.signal)
}

async function handleTranscribeWithLifetime(request: Request, deps: SpeechDeps, address: RouterAddress, userId: string, wav: Uint8Array): Promise<Response> {
  if (request.signal?.aborted) return json(499, 'The request was cancelled')
  const combined = combineSignals(request.signal, deps.timeoutMs ?? VOICE_STT_TIMEOUT_MS)
  try {
    const response = await fetchWithCombined(deps, \`\${address.baseUrl}/v1/chat/completions\`, {
      method: 'POST',
      headers: routerHeaders(address, VOICE_TASKS.stt, userId, deps.traceId?.() ?? null),
      body: buildTranscribeBody(wav),
      signal: combined.signal,
    })
    if (!response.ok) {
      try { await response.body?.cancel() } catch {}
      return json(mapRouterStatus(response.status), 'The speech service refused that')
    }
    let body: unknown
    try {
      body = await readJsonWithSignal(response, combined.signal)
    } catch (error) {
      if (combined.reason() === 'caller' || request.signal?.aborted) return json(499, 'The request was cancelled')
      if (combined.reason() === 'timeout' || isAbort(error) || combined.signal.aborted) return json(504, 'The speech service took too long')
      return json(502, 'The speech service answered something unreadable')
    }
    const text = parseTranscript(body)
    if (text === null) return json(502, 'The speech service answered something unreadable')
    const headers: Record<string, string> = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
    logSignal(deps, VOICE_TASKS.stt, response.headers, body)
    return new Response(JSON.stringify({ text }), { status: 200, headers })
  } catch (error) {
    if (combined.reason() === 'caller' || request.signal?.aborted) return json(499, 'The request was cancelled')
    if (combined.reason() === 'timeout' || isAbort(error) || combined.signal.aborted) return json(504, 'The speech service took too long')
    return json(502, 'The speech service could not be reached')
  } finally {
    combined.cleanup()
  }
}

async function handleSpeakWithLifetime(request: Request, deps: SpeechDeps, address: RouterAddress, userId: string, text: string, voice: string): Promise<Response> {
  if (request.signal?.aborted) return json(499, 'The request was cancelled')
  const combined = combineSignals(request.signal, deps.timeoutMs ?? VOICE_TTS_TIMEOUT_MS)
  try {
    const response = await fetchWithCombined(deps, \`\${address.baseUrl}/v1/audio/speech\`, {
      method: 'POST',
      headers: routerHeaders(address, VOICE_TASKS.tts, userId, deps.traceId?.() ?? null),
      body: buildSpeakBody(text, voice, deps.env),
      signal: combined.signal,
    })
    if (!response.ok) {
      try { await response.body?.cancel() } catch {}
      return json(mapRouterStatus(response.status), 'The speech service refused that')
    }
    const contentType = response.headers.get('content-type') ?? ''
    if (!contentType.toLowerCase().startsWith('audio/')) {
      try { await response.body?.cancel() } catch {}
      return json(502, 'The speech service answered something that is not audio')
    }
    const audio = await readBytesWithSignal(response, combined.signal)
    const headers: Record<string, string> = { 'Content-Type': contentType, 'Cache-Control': 'no-store' }
    const generation = response.headers.get('x-generation-id')
    if (generation) headers['x-generation-id'] = generation
    logSignal(deps, VOICE_TASKS.tts, response.headers)
    return new Response(audio as BodyInit, { status: 200, headers })
  } catch (error) {
    if (combined.reason() === 'caller' || request.signal?.aborted) return json(499, 'The request was cancelled')
    if (combined.reason() === 'timeout' || isAbort(error) || combined.signal.aborted) return json(504, 'The speech service took too long')
    return json(502, 'The speech service could not be reached')
  } finally {
    combined.cleanup()
  }
}`,
      `  return new Response(routed.response.body, { status: 200, headers })
}`,
      'async function handleSpeakWithLifetime(',
    ],
  ],
}

function countOccurrences(haystack, needle) {
  let count = 0
  let pos = 0
  while (true) {
    const idx = haystack.indexOf(needle, pos)
    if (idx === -1) return count
    count += 1
    pos = idx + needle.length
  }
}

function replaceAllExactOnce(rel, text, hunks) {
  let matched = 0
  for (let i = 0; i < hunks.length; i += 1) {
    const [after] = hunks[i]
    const n = countOccurrences(text, after)
    if (n > 1) {
      throw new Error(`stripCallLifetime086(${rel}): hunk #${i} appeared ${n} times (expected exact 1)`)
    }
    if (n === 1) matched += 1
  }
  if (matched === 0) {
    for (let i = 0; i < hunks.length; i += 1) {
      const [, , sig] = hunks[i]
      if (sig && text.includes(sig)) {
        throw new Error(`stripCallLifetime086(${rel}): hunk #${i} drifted (signature present but exact hunk missing)`)
      }
    }
    return text
  }
  if (matched !== hunks.length) {
    throw new Error(`stripCallLifetime086(${rel}): partial match (${matched}/${hunks.length} hunks present) — refusing to skip`)
  }
  let out = text
  for (let i = 0; i < hunks.length; i += 1) {
    const [after, before] = hunks[i]
    const n = countOccurrences(out, after)
    if (n !== 1) {
      throw new Error(`stripCallLifetime086(${rel}): hunk #${i} count=${n} during replacement (expected 1)`)
    }
    out = out.replace(after, () => before)
  }
  return out
}

/** Strip ONLY exact Piece 086 hunks from pinned files; any other file is returned untouched. */
export function stripCallLifetime086(rel, text) {
  if (typeof text !== 'string' || !Object.hasOwn(CALL_LIFETIME_086_HUNKS, rel)) return text
  return replaceAllExactOnce(rel, text, CALL_LIFETIME_086_HUNKS[rel])
}
