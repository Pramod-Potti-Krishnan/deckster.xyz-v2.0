// Piece 048 (Attribute every paid path before starting it, STUDIO_COST_OWNER_ENABLED): exact reverse-hunk strip for
// lib/server/studio-voice-router.ts, app/api/studio/voice/{speak,transcribe}/route.ts, and
// app/api/narration/voice/sample/[voiceId]/route.ts (required so scripts/test-studio-voice-provider-adapter.mjs,
// scripts/test-order-call-lifetime-086.mjs, and scripts/test-studio-narration-router.mjs keep their byte-for-byte
// pins outside Piece 048's exact hunks).
// Plain node, no imports, nothing read from disk or git here.

export const COST_OWNER_048_BASE_COMMIT = '9d1d0edd4aba98799f9230d83879b0b376caa9d9'
export const COST_OWNER_048_FLAG = 'STUDIO_COST_OWNER_ENABLED'

const COST_OWNER_048_HUNKS = {
  'lib/server/studio-voice-router.ts': [
    [
      `export interface VoiceOwnerContext {
  sessionId?: string | null
  presentationId?: string | null
}

export type VoiceContextResolution =
  | { ok: true; sessionId?: string | null; presentationId?: string | null }
  | { ok: false; reason: 'missing' | 'unbound' | 'unavailable' }

export interface SpeechDeps {
  env: Env
  fetch: FetchLike
  /** The signed-in Studio user's opaque id, or null when nobody is signed in. */
  userId: () => Promise<string | null>
  timeoutMs?: number
  traceId?: () => string
  /** Where the internal figures go (server log). Default console.info. */
  log?: (line: string) => void
  /** Ignored unless the provider-adapter flag is exactly "true". A returned response is the route's answer. */
  approveUser?: () => Promise<Response | null>
  /** Ignored unless STUDIO_COST_OWNER_ENABLED is exactly "true". Verifies owned session & available deck. */
  voiceContext?: (input: { userId: string; sessionId: string | null; presentationId: string | null }) => Promise<VoiceContextResolution>
  /** Ignored unless the provider-adapter flag is exactly "true". Tests inject one; otherwise the router adapter is used. */
  provider?: {
    isConfigured(env: Env): boolean
    transcribe(input: { wav: Uint8Array; userId: string; traceId: string | null; sessionId?: string | null; presentationId?: string | null }, call: { env: Env; fetch: FetchLike; log?: (line: string) => void; timeoutMs?: number; signal?: AbortSignal }): Promise<Response>
    speak(input: { text: string; voiceId: string; userId: string; traceId: string | null; sessionId?: string | null; presentationId?: string | null }, call: { env: Env; fetch: FetchLike; log?: (line: string) => void; timeoutMs?: number; signal?: AbortSignal }): Promise<Response>
  }
}`,
      `export interface SpeechDeps {
  env: Env
  fetch: FetchLike
  /** The signed-in Studio user's opaque id, or null when nobody is signed in. */
  userId: () => Promise<string | null>
  timeoutMs?: number
  traceId?: () => string
  /** Where the internal figures go (server log). Default console.info. */
  log?: (line: string) => void
  /** Ignored unless the provider-adapter flag is exactly "true". A returned response is the route's answer. */
  approveUser?: () => Promise<Response | null>
  /** Ignored unless the provider-adapter flag is exactly "true". Tests inject one; otherwise the router adapter is used. */
  provider?: {
    isConfigured(env: Env): boolean
    transcribe(input: { wav: Uint8Array; userId: string; traceId: string | null }, call: { env: Env; fetch: FetchLike; log?: (line: string) => void; timeoutMs?: number; signal?: AbortSignal }): Promise<Response>
    speak(input: { text: string; voiceId: string; userId: string; traceId: string | null }, call: { env: Env; fetch: FetchLike; log?: (line: string) => void; timeoutMs?: number; signal?: AbortSignal }): Promise<Response>
  }
}`,
      'export interface VoiceOwnerContext {',
    ],
    [
      `/** Exactly the string "true". Default off. Requires owned session and available deck context before speech spend. */
export function voiceCostOwnerOn(env: Env): boolean {
  return env.STUDIO_COST_OWNER_ENABLED === 'true'
}

`,
      ``,
      'export function voiceCostOwnerOn(env: Env): boolean {',
    ],
    [
      `export function routerHeaders(address: RouterAddress, task: string, userId: string | null, traceId: string | null, context?: VoiceOwnerContext | null): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', Authorization: \`Bearer \${address.key}\`, 'X-MR-Service': 'studio', 'X-MR-Task': task, 'X-MR-Signal': 'headers' }
  if (userId && ID_SHAPE.test(userId)) headers['X-MR-User-ID'] = userId
  if (context?.sessionId && ID_SHAPE.test(context.sessionId)) headers['X-MR-Session-ID'] = context.sessionId
  if (context?.presentationId && ID_SHAPE.test(context.presentationId)) headers['X-MR-Presentation-ID'] = context.presentationId
  if (traceId && ID_SHAPE.test(traceId)) headers['X-MR-Trace-ID'] = traceId
  return headers
}`,
      `export function routerHeaders(address: RouterAddress, task: string, userId: string | null, traceId: string | null): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', Authorization: \`Bearer \${address.key}\`, 'X-MR-Service': 'studio', 'X-MR-Task': task, 'X-MR-Signal': 'headers' }
  if (userId && ID_SHAPE.test(userId)) headers['X-MR-User-ID'] = userId
  if (traceId && ID_SHAPE.test(traceId)) headers['X-MR-Trace-ID'] = traceId
  return headers
}`,
      'context?: VoiceOwnerContext | null): Record<string, string>',
    ],
    [
      `async function callRouter(deps: SpeechDeps, address: RouterAddress, path: string, task: string, body: string, userId: string, context?: VoiceOwnerContext | null): Promise<{ response: Response } | { error: Response }> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), deps.timeoutMs ?? (task === VOICE_TASKS.stt ? VOICE_STT_TIMEOUT_MS : VOICE_TTS_TIMEOUT_MS))
  try {
    const response = await deps.fetch(\`\${address.baseUrl}\${path}\`, { method: 'POST', headers: routerHeaders(address, task, userId, deps.traceId?.() ?? null, context), body, signal: controller.signal })`,
      `async function callRouter(deps: SpeechDeps, address: RouterAddress, path: string, task: string, body: string, userId: string): Promise<{ response: Response } | { error: Response }> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), deps.timeoutMs ?? (task === VOICE_TASKS.stt ? VOICE_STT_TIMEOUT_MS : VOICE_TTS_TIMEOUT_MS))
  try {
    const response = await deps.fetch(\`\${address.baseUrl}\${path}\`, { method: 'POST', headers: routerHeaders(address, task, userId, deps.traceId?.() ?? null), body, signal: controller.signal })`,
      'deps.traceId?.() ?? null, context), body',
    ],
    [
      `  let form: FormData
  let file: unknown
  try { form = await request.formData(); file = form.get('audio') } catch { return lifetime && request.signal?.aborted ? json(499, 'The request was cancelled') : json(415, 'Send the recording as multipart/form-data') }
  if (lifetime && request.signal?.aborted) return json(499, 'The request was cancelled')
  if (!file || typeof file === 'string' || typeof (file as Blob).arrayBuffer !== 'function') return json(415, 'The recording is missing')
  if ((file as Blob).size > VOICE_STT_MAX_BYTES) return json(413, 'That recording is too long')
  const blobType = ((file as Blob).type || '').toLowerCase()
  if (blobType && blobType !== 'audio/wav' && blobType !== 'audio/x-wav' && blobType !== 'audio/wave' && blobType !== 'application/octet-stream') return json(415, 'The recording must be a WAV')
  const wav = new Uint8Array(await (file as Blob).arrayBuffer())
  if (lifetime && request.signal?.aborted) return json(499, 'The request was cancelled')
  if (wav.byteLength > VOICE_STT_MAX_BYTES) return json(413, 'That recording is too long')
  if (!isCallWav(readWavHeader(wav))) return json(415, 'The recording must be a 16 kHz mono 16-bit WAV')
  let ownedContext: VoiceOwnerContext | null = null
  if (voiceCostOwnerOn(deps.env)) {
    const resolved = await resolveOwnedVoiceContext(request, deps, gated.userId, form.get('sessionId'), form.get('presentationId'), form.get('deckId'))
    if ('error' in resolved) return resolved.error
    ownedContext = resolved.context
  }
  if ('viaAdapter' in gated) {
    const adapter = await adapterFor(deps)
    return adapter.transcribe(ownedContext ? { wav, userId: gated.userId, traceId: deps.traceId?.() ?? null, sessionId: ownedContext.sessionId ?? null, presentationId: ownedContext.presentationId ?? null } : { wav, userId: gated.userId, traceId: deps.traceId?.() ?? null }, lifetime ? { env: deps.env, fetch: deps.fetch, log: deps.log, timeoutMs: deps.timeoutMs, signal: request.signal } : { env: deps.env, fetch: deps.fetch, log: deps.log, timeoutMs: deps.timeoutMs })
  }
  if (lifetime) return handleTranscribeWithLifetime(request, deps, gated.address, gated.userId, wav, ownedContext)
  const routed = await callRouter(deps, gated.address, '/v1/chat/completions', VOICE_TASKS.stt, buildTranscribeBody(wav), gated.userId, ownedContext)`,
      `  let file: unknown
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
  if (lifetime) return handleTranscribeWithLifetime(request, deps, gated.address, gated.userId, wav)
  const routed = await callRouter(deps, gated.address, '/v1/chat/completions', VOICE_TASKS.stt, buildTranscribeBody(wav), gated.userId)`,
      'handleTranscribeWithLifetime(request, deps, gated.address, gated.userId, wav, ownedContext)',
    ],
    [
      `  let body: { text?: unknown; voice?: unknown; sessionId?: unknown; presentationId?: unknown; deckId?: unknown }
  try { body = await request.json() } catch { return lifetime && request.signal?.aborted ? json(499, 'The request was cancelled') : json(400, 'Invalid request body') }
  if (lifetime && request.signal?.aborted) return json(499, 'The request was cancelled')
  const text = typeof body?.text === 'string' ? body.text.trim() : ''
  if (!text) return json(400, 'text is required')
  if (text.length > VOICE_TTS_MAX_CHARS) return json(413, 'That line is too long')
  const voice = body.voice === undefined || body.voice === null ? VOICE_TTS_DEFAULT : body.voice
  if (typeof voice !== 'string' || !Object.prototype.hasOwnProperty.call(VOICE_TTS_VOICES, voice)) return json(400, 'Unknown voice')
  let ownedContext: VoiceOwnerContext | null = null
  if (voiceCostOwnerOn(deps.env)) {
    const resolved = await resolveOwnedVoiceContext(request, deps, gated.userId, body.sessionId, body.presentationId, body.deckId)
    if ('error' in resolved) return resolved.error
    ownedContext = resolved.context
  }
  if ('viaAdapter' in gated) {
    const adapter = await adapterFor(deps)
    return adapter.speak(ownedContext ? { text, voiceId: voice, userId: gated.userId, traceId: deps.traceId?.() ?? null, sessionId: ownedContext.sessionId ?? null, presentationId: ownedContext.presentationId ?? null } : { text, voiceId: voice, userId: gated.userId, traceId: deps.traceId?.() ?? null }, lifetime ? { env: deps.env, fetch: deps.fetch, log: deps.log, timeoutMs: deps.timeoutMs, signal: request.signal } : { env: deps.env, fetch: deps.fetch, log: deps.log, timeoutMs: deps.timeoutMs })
  }
  if (lifetime) return handleSpeakWithLifetime(request, deps, gated.address, gated.userId, text, voice, ownedContext)
  const routed = await callRouter(deps, gated.address, '/v1/audio/speech', VOICE_TASKS.tts, buildSpeakBody(text, voice, deps.env), gated.userId, ownedContext) // MAI-VOICE-21`,
      `  let body: { text?: unknown; voice?: unknown }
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
  if (lifetime) return handleSpeakWithLifetime(request, deps, gated.address, gated.userId, text, voice)
  const routed = await callRouter(deps, gated.address, '/v1/audio/speech', VOICE_TASKS.tts, buildSpeakBody(text, voice, deps.env), gated.userId) // MAI-VOICE-21`,
      'handleSpeakWithLifetime(request, deps, gated.address, gated.userId, text, voice, ownedContext)',
    ],
    [
      `async function handleTranscribeWithLifetime(request: Request, deps: SpeechDeps, address: RouterAddress, userId: string, wav: Uint8Array, context?: VoiceOwnerContext | null): Promise<Response> {
  if (request.signal?.aborted) return json(499, 'The request was cancelled')
  const combined = combineSignals(request.signal, deps.timeoutMs ?? VOICE_STT_TIMEOUT_MS)
  try {
    const response = await fetchWithCombined(deps, \`\${address.baseUrl}/v1/chat/completions\`, {
      method: 'POST',
      headers: routerHeaders(address, VOICE_TASKS.stt, userId, deps.traceId?.() ?? null, context),`,
      `async function handleTranscribeWithLifetime(request: Request, deps: SpeechDeps, address: RouterAddress, userId: string, wav: Uint8Array): Promise<Response> {
  if (request.signal?.aborted) return json(499, 'The request was cancelled')
  const combined = combineSignals(request.signal, deps.timeoutMs ?? VOICE_STT_TIMEOUT_MS)
  try {
    const response = await fetchWithCombined(deps, \`\${address.baseUrl}/v1/chat/completions\`, {
      method: 'POST',
      headers: routerHeaders(address, VOICE_TASKS.stt, userId, deps.traceId?.() ?? null),`,
      'headers: routerHeaders(address, VOICE_TASKS.stt, userId, deps.traceId?.() ?? null, context),',
    ],
    [
      `async function handleSpeakWithLifetime(request: Request, deps: SpeechDeps, address: RouterAddress, userId: string, text: string, voice: string, context?: VoiceOwnerContext | null): Promise<Response> {
  if (request.signal?.aborted) return json(499, 'The request was cancelled')
  const combined = combineSignals(request.signal, deps.timeoutMs ?? VOICE_TTS_TIMEOUT_MS)
  try {
    const response = await fetchWithCombined(deps, \`\${address.baseUrl}/v1/audio/speech\`, {
      method: 'POST',
      headers: routerHeaders(address, VOICE_TASKS.tts, userId, deps.traceId?.() ?? null, context),`,
      `async function handleSpeakWithLifetime(request: Request, deps: SpeechDeps, address: RouterAddress, userId: string, text: string, voice: string): Promise<Response> {
  if (request.signal?.aborted) return json(499, 'The request was cancelled')
  const combined = combineSignals(request.signal, deps.timeoutMs ?? VOICE_TTS_TIMEOUT_MS)
  try {
    const response = await fetchWithCombined(deps, \`\${address.baseUrl}/v1/audio/speech\`, {
      method: 'POST',
      headers: routerHeaders(address, VOICE_TASKS.tts, userId, deps.traceId?.() ?? null),`,
      'headers: routerHeaders(address, VOICE_TASKS.tts, userId, deps.traceId?.() ?? null, context),',
    ],
    [
      `

type ParsedCandidate = { ok: true; value: string | null } | { ok: false }

function parseCandidateId(primary: unknown, fallbackHeader: string | null): ParsedCandidate {
  if (primary !== undefined && primary !== null) {
    if (typeof primary !== 'string') return { ok: false }
    const trimmed = primary.trim()
    if (trimmed) return ID_SHAPE.test(trimmed) ? { ok: true, value: trimmed } : { ok: false }
  }
  const hdr = (fallbackHeader ?? '').trim()
  if (!hdr) return { ok: true, value: null }
  return ID_SHAPE.test(hdr) ? { ok: true, value: hdr } : { ok: false }
}

function parseDeckCandidate(
  rawPresentationId: unknown,
  rawDeckId: unknown,
  headerPresentationId: string | null,
  headerDeckId: string | null,
): ParsedCandidate {
  const pres = parseCandidateId(rawPresentationId, headerPresentationId)
  if (!pres.ok) return pres
  const deck = parseCandidateId(rawDeckId, headerDeckId)
  if (!deck.ok) return deck
  if (pres.value && deck.value && pres.value !== deck.value) return { ok: false }
  return { ok: true, value: pres.value ?? deck.value }
}

export async function verifyOwnedVoiceContext(input: {
  userId: string
  sessionId: string | null
  presentationId: string | null
}): Promise<VoiceContextResolution> {
  const { userId, sessionId, presentationId } = input
  if (!userId || !ID_SHAPE.test(userId)) return { ok: false, reason: 'unavailable' }
  if (!sessionId && !presentationId) return { ok: true, sessionId: null, presentationId: null }
  if (sessionId && !ID_SHAPE.test(sessionId)) return { ok: false, reason: 'unbound' }
  if (presentationId && !ID_SHAPE.test(presentationId)) return { ok: false, reason: 'unbound' }
  try {
    const { prisma } = await import('@/lib/prisma')
    if (sessionId) {
      const row = await prisma.chatSession.findUnique({
        where: { id: sessionId },
        select: { id: true, userId: true, status: true, finalPresentationId: true, strawmanPresentationId: true, blankPresentationId: true },
      })
      if (!row || row.userId !== userId || row.status === 'deleted' || row.status === 'closing') {
        return { ok: false, reason: 'unbound' }
      }
      const ownedDecks = [row.finalPresentationId, row.strawmanPresentationId, row.blankPresentationId].filter(
        (v): v is string => typeof v === 'string' && ID_SHAPE.test(v),
      )
      if (presentationId) {
        return ownedDecks.includes(presentationId)
          ? { ok: true, sessionId: row.id, presentationId }
          : { ok: false, reason: 'unbound' }
      }
      return { ok: true, sessionId: row.id, presentationId: ownedDecks[0] ?? null }
    }
    const row = await prisma.chatSession.findFirst({
      where: {
        userId,
        status: { notIn: ['deleted', 'closing'] },
        OR: [
          { finalPresentationId: presentationId! },
          { strawmanPresentationId: presentationId! },
          { blankPresentationId: presentationId! },
        ],
      },
      select: { id: true, userId: true, status: true, finalPresentationId: true, strawmanPresentationId: true, blankPresentationId: true },
    })
    if (!row || row.userId !== userId || row.status === 'deleted' || row.status === 'closing') {
      return { ok: false, reason: 'unbound' }
    }
    const ownedDecks = [row.finalPresentationId, row.strawmanPresentationId, row.blankPresentationId].filter(
      (v): v is string => typeof v === 'string' && ID_SHAPE.test(v),
    )
    if (!ownedDecks.includes(presentationId!)) {
      return { ok: false, reason: 'unbound' }
    }
    return { ok: true, sessionId: row.id, presentationId }
  } catch {
    return { ok: false, reason: 'unavailable' }
  }
}

async function resolveOwnedVoiceContext(
  request: Request,
  deps: SpeechDeps,
  userId: string,
  rawSessionId: unknown,
  rawPresentationId: unknown,
  rawDeckId?: unknown,
): Promise<{ context: VoiceOwnerContext } | { error: Response }> {
  if (!ID_SHAPE.test(userId)) return { error: json(503, 'Speech context is not available') }
  const parsedSession = parseCandidateId(rawSessionId, request.headers.get('x-studio-session-id'))
  if (!parsedSession.ok) return { error: json(403, 'Voice session is not bound to this deck') }
  const parsedPres = parseDeckCandidate(
    rawPresentationId,
    rawDeckId,
    request.headers.get('x-studio-presentation-id'),
    request.headers.get('x-studio-deck-id'),
  )
  if (!parsedPres.ok) return { error: json(403, 'Voice session is not bound to this deck') }
  const candidateSessionId = parsedSession.value
  const candidatePresentationId = parsedPres.value
  if (!candidateSessionId && !candidatePresentationId) {
    return { context: { sessionId: null, presentationId: null } }
  }
  let verdict: VoiceContextResolution
  const resolver = deps.voiceContext ?? verifyOwnedVoiceContext
  try {
    verdict = await resolver({ userId, sessionId: candidateSessionId, presentationId: candidatePresentationId })
  } catch {
    return { error: json(503, 'Speech context is not available') }
  }
  if (!verdict.ok) {
    return { error: verdict.reason === 'unbound' ? json(403, 'Voice session is not bound to this deck') : json(503, 'Speech context is not available') }
  }
  const sid = verdict.sessionId ?? null
  if (sid !== null && !ID_SHAPE.test(sid)) return { error: json(503, 'Speech context is not available') }
  if (candidateSessionId && sid !== candidateSessionId) return { error: json(403, 'Voice session is not bound to this deck') }
  const pres = verdict.presentationId ?? null
  if (pres !== null && !ID_SHAPE.test(pres)) return { error: json(403, 'Voice session is not bound to this deck') }
  if (candidatePresentationId && pres !== candidatePresentationId) return { error: json(403, 'Voice session is not bound to this deck') }
  return { context: { sessionId: sid, presentationId: pres } }
}`,
      ``,
      'async function resolveOwnedVoiceContext(',
    ],
  ],
  'app/api/studio/voice/speak/route.ts': [
    [
      `import { handleSpeak, verifyOwnedVoiceContext, voiceSpeechOn } from '@/lib/server/studio-voice-router'`,
      `import { handleSpeak, voiceSpeechOn } from '@/lib/server/studio-voice-router'`,
      'verifyOwnedVoiceContext',
    ],
    [
      `    // Approval already verified unconditionally above before reading the request or calling upstream.
    approveUser: async () => null,
    voiceContext: verifyOwnedVoiceContext,
  })`,
      `    // Approval already verified unconditionally above before reading the request or calling upstream.
    approveUser: async () => null,
  })`,
      'voiceContext: verifyOwnedVoiceContext,',
    ],
  ],
  'app/api/studio/voice/transcribe/route.ts': [
    [
      `import { handleTranscribe, verifyOwnedVoiceContext, voiceSpeechOn } from '@/lib/server/studio-voice-router'`,
      `import { handleTranscribe, voiceSpeechOn } from '@/lib/server/studio-voice-router'`,
      'verifyOwnedVoiceContext',
    ],
    [
      `    // Approval already verified unconditionally above before reading the request or calling upstream.
    approveUser: async () => null,
    voiceContext: verifyOwnedVoiceContext,
  })`,
      `    // Approval already verified unconditionally above before reading the request or calling upstream.
    approveUser: async () => null,
  })`,
      'voiceContext: verifyOwnedVoiceContext,',
    ],
  ],
  'app/api/narration/voice/sample/[voiceId]/route.ts': [
    [
      `function isStudioCostOwnerEnabled(): boolean {
  return typeof process !== 'undefined' && process.env?.STUDIO_COST_OWNER_ENABLED === 'true';
}

`,
      ``,
      'function isStudioCostOwnerEnabled(): boolean {',
    ],
    [
      `    // Piece 048 (STUDIO_COST_OWNER_ENABLED): serve shared samples from cache only.
    if (isStudioCostOwnerEnabled()) {
      return NextResponse.json(
        { error: 'Voice sample is not available' },
        { status: 503, headers: { 'Cache-Control': 'no-store' } }
      );
    }

`,
      ``,
      '// Piece 048 (STUDIO_COST_OWNER_ENABLED): serve shared samples from cache only.',
    ],
  ],
}

function countOccurrences(haystack, needle) {
  if (!needle) return 0
  let count = 0
  let pos = 0
  for (;;) {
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
      throw new Error(`stripCostOwner048(${rel}): hunk #${i} appeared ${n} times (expected exact 1)`)
    }
    if (n === 1) matched += 1
  }
  if (matched === 0) {
    for (let i = 0; i < hunks.length; i += 1) {
      const [, , sig] = hunks[i]
      if (sig && text.includes(sig)) {
        throw new Error(`stripCostOwner048(${rel}): hunk #${i} drifted (signature present but exact hunk missing)`)
      }
    }
    return text
  }
  if (matched !== hunks.length) {
    throw new Error(`stripCostOwner048(${rel}): partial match (${matched}/${hunks.length} hunks present) — refusing to skip`)
  }
  let out = text
  for (let i = 0; i < hunks.length; i += 1) {
    const [after, before] = hunks[i]
    const n = countOccurrences(out, after)
    if (n !== 1) {
      throw new Error(`stripCostOwner048(${rel}): hunk #${i} count=${n} during replacement (expected 1)`)
    }
    out = out.replace(after, () => before)
  }
  return out
}

/** Strip ONLY exact Piece 048 hunks from pinned files; any other file is returned untouched. */
export function stripCostOwner048(rel, text) {
  if (typeof text !== 'string' || !Object.hasOwn(COST_OWNER_048_HUNKS, rel)) return text
  return replaceAllExactOnce(rel, text, COST_OWNER_048_HUNKS[rel])
}
