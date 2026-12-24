// AV-B3 (Studio W5 Step B): pure, import-free server proxy helper for /api/avatar/spawn/**.
// Behind STUDIO_AVATAR_SPAWN_LIVE_ENABLED (strict === 'true', default off): when OFF, every route answers one
// uniform 404 before reading session, allow-list, or upstream configuration.
// Owner ALWAYS comes from the server session (getServerSession -> session.user.id), never from the browser body.
// Allow-list of one (AVATAR_SPAWN_ALLOWED_USERS) fails closed when empty/missing/malformed (uniform 404 on
// create/status/pick/cancel); DELETE /api/avatar/spawn/[id] permits any signed-in owner so an existing spawn can
// always be erased even after allow-list changes. Zero console calls; zero secrets, URLs, owner IDs, or photo bytes in responses.

type Env = Record<string, string | undefined>

export const SPAWN_LIVE_SERVER_FLAG = 'STUDIO_AVATAR_SPAWN_LIVE_ENABLED'
export const SPAWN_ALLOWED_USERS_VAR = 'AVATAR_SPAWN_ALLOWED_USERS'
export const SPAWN_SERVICE_URL_VAR = 'AVATAR_SPAWN_SERVICE_URL'
export const SPAWN_APP_VAR = 'AVATAR_SPAWN_APP'
export const SPAWN_APP_KEY_VAR = 'AVATAR_SPAWN_APP_KEY'
export const SPAWN_TENANT_VAR = 'AVATAR_SPAWN_TENANT'

export const DEFAULT_SPAWN_APP = 'deckster'
export const DEFAULT_SPAWN_TENANT = 'deckster'
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024
export const STAGED_PHOTO_BYTES = 3 * 1024 * 1024
export const USER_ID_MAX = 200
export const LIVE_CONSENT_VERSION = 'placeholder-2'
export const REQUIRED_CONSENT_ITEMS: readonly string[] = ['photo_use', 'cartoon_result', 'adult', 'own_face']
export const ALLOWED_PHOTO_TYPES: readonly string[] = ['image/jpeg', 'image/png', 'image/webp']
export const PACK_ROUTE_BASE = '/api/avatar/pack'

export const JOB_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/
export const CANDIDATE_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/
export const PACK_ID_PATTERN = /^u-[a-z0-9]{26}$/
const IDENTIFIER_PATTERN = /^[A-Za-z0-9_.@-]{1,128}$/
const VISIBLE_ASCII_PATTERN = /^[\x21-\x7e]+$/
const TZ_ISO_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/
const ALLOWED_USER_ID_PATTERN = /^[A-Za-z0-9_.@:-]{1,200}$/
const MAX_GENERATED_PACKS = 100
const REVIEW_TOKEN = /^[A-Za-z0-9_-]{43}$/
const IDEMPOTENCY_KEY = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const APPROVED_SPAWN_ORIGIN = 'https://avatar-spawn-uat.up.railway.app'

export function avatarPhotoTerms(env: Env): { processors: string; retention: string } | null {
  const processors = env.AVATAR_SPAWN_QA_PROCESSORS?.trim()
  const retention = env.AVATAR_SPAWN_QA_RETENTION_TERMS?.trim()
  return processors && retention && processors.length <= 200 && retention.length <= 1000 &&
    env.AVATAR_SPAWN_QA_TERMS_VERIFIED === 'true' ? { processors, retention } : null
}

export function privateAvatarMutationAllowed(request: Request): boolean {
  const source = request.headers.get('origin')
  const fetchSite = request.headers.get('sec-fetch-site')
  return source === new URL(request.url).origin && (fetchSite === null || fetchSite === 'same-origin')
}

function checkPrivateMutation(request: Request, env: Env): boolean {
  const requireSameOrigin = env.NODE_ENV === 'production' || studioGeneratedAvatarPacksOn(env)
  return !requireSameOrigin || privateAvatarMutationAllowed(request)
}

export interface SpawnProxyDeps {
  env: Env
  userId: () => Promise<string | null>
  fetch: typeof globalThis.fetch
}

export interface UpstreamConfig {
  baseUrl: string
  app: string
  appKey: string
  tenantId: string
}

export interface ProxySpawnStatus {
  id: string
  status: string
  progress: number
  candidates: Array<{ id: string; previewUrl: string }>
  packId: string | null
  packBaseUrl: string | null
  refusal: { code: string; message: string } | null
  failure: { code: string } | null
}

const NO_STORE_JSON = { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' }

export function refuse(): Response {
  return new Response(JSON.stringify({ error: 'Not found' }), { status: 404, headers: NO_STORE_JSON })
}

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), { status, headers: NO_STORE_JSON })
}

function unavailable(): Response {
  return jsonResponse({ error: 'Avatar creation is unavailable' }, 503)
}

export function studioAvatarSpawnLiveServerOn(env: Env): boolean {
  return env[SPAWN_LIVE_SERVER_FLAG] === 'true'
}

export function handleMethodNotAllowed(env: Env): Response {
  if (!studioAvatarSpawnLiveServerOn(env)) return refuse()
  return jsonResponse({ error: 'Method not allowed' }, 405)
}

/** Parse AVATAR_SPAWN_ALLOWED_USERS as a JSON string array or comma-separated IDs. Empty/malformed fails closed (empty Set). */
export function parseAllowedUsers(raw: unknown): Set<string> {
  if (typeof raw !== 'string') return new Set()
  const trimmed = raw.trim()
  if (trimmed.length === 0 || trimmed.length > 50_000) return new Set()
  if (trimmed.startsWith('[') || trimmed.startsWith('{') || trimmed.startsWith('"')) {
    try {
      const parsed: unknown = JSON.parse(trimmed)
      if (!Array.isArray(parsed)) return new Set()
      const out = new Set<string>()
      for (const item of parsed) {
        if (typeof item !== 'string') return new Set()
        const id = item.trim()
        if (!ALLOWED_USER_ID_PATTERN.test(id)) return new Set()
        out.add(id)
      }
      return out
    } catch {
      return new Set()
    }
  }
  const out = new Set<string>()
  for (const part of trimmed.split(',')) {
    const id = part.trim()
    if (!id) continue
    if (!ALLOWED_USER_ID_PATTERN.test(id)) return new Set()
    out.add(id)
  }
  return out
}

function isAllowedSpawnUser(env: Env, userId: string): boolean {
  const allowed = parseAllowedUsers(env[SPAWN_ALLOWED_USERS_VAR])
  return allowed.size === 1 && allowed.has(userId) && IDENTIFIER_PATTERN.test(userId)
}

export function studioGeneratedAvatarPacksOn(env: Env): boolean {
  return studioAvatarSpawnLiveServerOn(env)
    && env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true'
    && env.NEXT_PUBLIC_STUDIO_MY_COMPANIONS === 'true'
    && env.NEXT_PUBLIC_STUDIO_AVATAR_SPAWN === 'true'
    && env.NEXT_PUBLIC_STUDIO_AVATAR_SPAWN_LIVE === 'true'
}

export function resolveUpstreamConfig(env: Env, requireApprovedOrigin = false): UpstreamConfig | null {
  const rawUrl = typeof env[SPAWN_SERVICE_URL_VAR] === 'string' ? env[SPAWN_SERVICE_URL_VAR].trim() : ''
  const rawKey = typeof env[SPAWN_APP_KEY_VAR] === 'string' ? env[SPAWN_APP_KEY_VAR].trim() : ''
  const app = (typeof env[SPAWN_APP_VAR] === 'string' ? env[SPAWN_APP_VAR].trim() : '') || DEFAULT_SPAWN_APP
  const tenantId = (typeof env[SPAWN_TENANT_VAR] === 'string' ? env[SPAWN_TENANT_VAR].trim() : '') || DEFAULT_SPAWN_TENANT
  if (!rawUrl || rawUrl.length > 2048 || !rawKey || rawKey.length > 512 || !VISIBLE_ASCII_PATTERN.test(rawKey)) return null
  if (!IDENTIFIER_PATTERN.test(app) || !IDENTIFIER_PATTERN.test(tenantId)) return null
  let parsed: URL
  try {
    parsed = new URL(rawUrl)
  } catch {
    return null
  }
  if ((parsed.protocol !== 'https:' && parsed.protocol !== 'http:') || !parsed.hostname) return null
  if (parsed.username || parsed.password || parsed.search || parsed.hash) return null
  const normalizedPath = parsed.pathname.replace(/\/+$/, '')
  if ((env.NODE_ENV === 'production' || requireApprovedOrigin) && (parsed.origin !== APPROVED_SPAWN_ORIGIN || normalizedPath)) return null
  return { baseUrl: `${parsed.origin}${normalizedPath}`, app, appKey: rawKey, tenantId }
}

function upstreamHeaders(config: UpstreamConfig, userId: string): Record<string, string> {
  return {
    'X-Spawn-App': config.app,
    'X-Spawn-App-Key': config.appKey,
    'X-Spawn-Tenant': config.tenantId,
    'X-Spawn-User': userId,
  }
}

type GeneratedPackDeps = Pick<SpawnProxyDeps, 'env' | 'fetch'>

async function generatedPackRequest(
  userId: string,
  deps: GeneratedPackDeps,
  path: string,
  init: { method: 'GET' | 'POST'; body?: string },
): Promise<unknown> {
  if (!studioGeneratedAvatarPacksOn(deps.env) || !isAllowedSpawnUser(deps.env, userId)) return null
  const config = resolveUpstreamConfig(deps.env)
  if (!config) return null

  try {
    const response = await deps.fetch(config.baseUrl + path, {
      ...init,
      headers: { ...upstreamHeaders(config, userId), ...(init.body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
    })
    return response.ok ? await response.json() : null
  } catch {
    return null
  }
}

export async function listGeneratedSpawnPacks(
  userId: string,
  deps: GeneratedPackDeps,
): Promise<{ ids: string[]; complete: boolean } | null> {
  const payload = (await generatedPackRequest(userId, deps, '/v1/packs', { method: 'GET' })) as { packs?: unknown } | null
  if (!Array.isArray(payload?.packs) || payload.packs.length > MAX_GENERATED_PACKS) return null

  const ids = new Set<string>()
  for (const pack of payload.packs) {
    if (typeof pack?.packId !== 'string' || !PACK_ID_PATTERN.test(pack.packId)) return null
    ids.add(pack.packId)
  }
  return { ids: [...ids], complete: payload.packs.length < MAX_GENERATED_PACKS }
}

export async function mintGeneratedSpawnPack(
  userId: string,
  packId: string,
  path: string,
  deps: GeneratedPackDeps,
): Promise<{ url: string; expiresAt: number } | null> {
  if (!PACK_ID_PATTERN.test(packId)) return null
  const payload = (await generatedPackRequest(userId, deps, `/v1/packs/${packId}/mint`, {
    method: 'POST',
    body: JSON.stringify({ path }),
  })) as { url?: unknown; expiresAt?: unknown } | null
  if (typeof payload?.url !== 'string' || typeof payload.expiresAt !== 'string' || !TZ_ISO_PATTERN.test(payload.expiresAt)) return null
  const expiresAt = Date.parse(payload.expiresAt)
  return Number.isFinite(expiresAt) ? { url: payload.url, expiresAt } : null
}

async function sessionUserId(deps: SpawnProxyDeps): Promise<string | null> {
  try {
    const id = await deps.userId()
    return typeof id === 'string' && id.length > 0 && id.length <= USER_ID_MAX && IDENTIFIER_PATTERN.test(id) ? id : null
  } catch {
    return null
  }
}

function validConsentTime(value: unknown): value is string {
  if (typeof value !== 'string' || !TZ_ISO_PATTERN.test(value) || !Number.isFinite(Date.parse(value))) return false
  // Date.parse can roll an invalid day or 24:00 into the following date.
  // Check the written calendar date independently of its timezone offset.
  const day = value.slice(0, 10)
  if (day.startsWith('0000-') || Number(value.slice(11, 13)) > 23) return false
  const midnight = Date.parse(day + 'T00:00:00Z')
  return Number.isFinite(midnight) && new Date(midnight).toISOString().slice(0, 10) === day
}

function validateLiveConsent(raw: unknown): { version: string; acceptedAt: string; items: string[] } | null {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 4096) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return null
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
  const obj = parsed as Record<string, unknown>
  // The consent schema has just three fields and no nested objects. Count
  // field separators outside JSON strings to catch repeated keys (including
  // escaped spellings) that JSON.parse otherwise silently collapses.
  const separators = raw.replace(/"(?:[^"\\]|\\.)*"/g, '').match(/:/g)
  if (separators?.length !== 3 || Object.keys(obj).length !== 3) return null
  if (obj.version !== LIVE_CONSENT_VERSION) return null
  if (!validConsentTime(obj.acceptedAt)) return null
  if (!Array.isArray(obj.items) || obj.items.length !== REQUIRED_CONSENT_ITEMS.length) return null
  if (!REQUIRED_CONSENT_ITEMS.every(req => (obj.items as string[]).includes(req))) return null
  return { version: LIVE_CONSENT_VERSION, acceptedAt: obj.acceptedAt, items: [...REQUIRED_CONSENT_ITEMS] }
}

function safePreviewUrl(raw: unknown): string | null {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 2048 || !VISIBLE_ASCII_PATTERN.test(raw)) return null
  if (raw.startsWith('/') && !raw.startsWith('//') && !raw.includes('..') && !raw.includes('\\')) return raw
  if (raw.startsWith('https://')) {
    try {
      const parsed = new URL(raw)
      if (parsed.protocol === 'https:' && parsed.hostname && !parsed.username && !parsed.password) return raw
    } catch {
      return null
    }
  }
  return null
}

const JOB_STATES = new Set(['intake', 'master', 'awaiting_pick', 'body', 'face', 'pictures_done', 'pack', 'ready', 'failed', 'refused'])
const REFUSALS = new Set(['under_18_unconfirmed', 'public_figure', 'not_a_photo', 'quality'])
const FAILURES = new Set([
  'cancelled', 'cap_reached', 'intake_error', 'intake_unconfigured', 'lost_reply_unconfirmed', 'draw_failed',
  'pack_command_unconfigured', 'pack_command_failed', 'pack_invalid', 'gate_failed', 'gate_incomplete',
  'gate_error', 'gate_command_unconfigured', 'pack_upload_failed', 'erase_pending',
])

function mapUpstreamStatus(raw: unknown, expectedId: string | null, staged = false): ProxySpawnStatus | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const obj = raw as Record<string, unknown>
  if (typeof obj.id !== 'string' || (expectedId && obj.id !== expectedId) || !JOB_ID_PATTERN.test(obj.id)) return null
  const jobId = obj.id
  if (staged && (!Number.isSafeInteger(obj.progress) || Number(obj.progress) < 0 || Number(obj.progress) > 157)) return null
  if (typeof obj.status !== 'string' || (!JOB_STATES.has(obj.status) && !(staged && obj.status === 'awaiting_review'))) return null
  const progress = typeof obj.progress === 'number' && Number.isFinite(obj.progress) ? Math.max(0, Math.min(157, Math.floor(obj.progress))) : 0
  const candidates: Array<{ id: string; previewUrl: string }> = []
  if (obj.status === 'awaiting_pick' && Array.isArray(obj.candidates)) {
    for (const item of obj.candidates) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue
      const c = item as Record<string, unknown>
      const rawPreview = staged ? 'reconstruct' : safePreviewUrl(c.previewUrl)
      if (typeof c.id === 'string' && CANDIDATE_ID_PATTERN.test(c.id) && rawPreview !== null) {
        const previewUrl =
          staged || rawPreview === `/v1/spawns/candidates/${c.id}` || rawPreview.startsWith('/v1/spawns/candidates/')
            ? `/api/avatar/spawn/${jobId}/candidates/${encodeURIComponent(c.id)}`
            : rawPreview
        candidates.push({ id: c.id, previewUrl })
      }
    }
  }
  if (staged && obj.status === 'awaiting_pick' &&
      (candidates.length !== 3 || new Set(candidates.map(item => item.id)).size !== 3)) return null
  let packId: string | null = null
  let packBaseUrl: string | null = null
  const rawPackId = typeof obj.pack_id === 'string' ? obj.pack_id : typeof obj.packId === 'string' ? obj.packId : null
  if (obj.status === 'ready' && rawPackId !== null && PACK_ID_PATTERN.test(rawPackId)) {
    packId = rawPackId
    packBaseUrl = `${PACK_ROUTE_BASE}/${rawPackId}`
  }
  let refusal: { code: string; message: string } | null = null
  // Only stable codes cross into Studio. The UI owns the human-readable copy.
  if (obj.status === 'refused') {
    const code = (obj.refusal as { code?: unknown } | null)?.code
    if (typeof code !== 'string' || !REFUSALS.has(code)) return null
    refusal = { code, message: 'Upload declined' }
  }
  let failure: { code: string } | null = null
  if (obj.status === 'failed') {
    const code = (obj.failure as { code?: unknown } | null)?.code
    failure = { code: typeof code === 'string' && FAILURES.has(code) ? code : 'spawn_failed' }
  }
  const reviewToken = obj.status === 'awaiting_review' && typeof obj.reviewToken === 'string' && REVIEW_TOKEN.test(obj.reviewToken)
    ? obj.reviewToken : undefined
  if (staged && ((obj.status === 'awaiting_review' && !reviewToken) || (obj.status === 'ready' && !packId))) return null
  return { id: jobId, status: obj.status, progress, candidates, packId, packBaseUrl, refusal, failure, ...(reviewToken ? { reviewToken } : {}) }
}

function photoExtension(mime: string): string {
  if (mime === 'image/png') return 'png'
  if (mime === 'image/webp') return 'webp'
  return 'jpg'
}

export async function handleCreateSpawn(request: Request, deps: SpawnProxyDeps): Promise<Response> {
  if (!studioAvatarSpawnLiveServerOn(deps.env)) return refuse()
  if (request.method.toUpperCase() !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405)
  const userId = await sessionUserId(deps)
  if (userId === null) return refuse()
  if (!isAllowedSpawnUser(deps.env, userId)) return refuse()

  let form: FormData
  const staged = studioGeneratedAvatarPacksOn(deps.env)
  if (!checkPrivateMutation(request, deps.env)) return refuse()
  if (staged && !avatarPhotoTerms(deps.env)) return unavailable()
  const nonce = request.headers.get('idempotency-key')
  if (staged && (!nonce || !IDEMPOTENCY_KEY.test(nonce))) return jsonResponse({ error: 'Check your photo and consent' }, 422)
  const maxPhoto = staged ? STAGED_PHOTO_BYTES : MAX_PHOTO_BYTES
  const declaredBytes = Number(request.headers.get('content-length'))
  if (staged && declaredBytes > maxPhoto + 64 * 1024) return jsonResponse({ error: 'Photo too large' }, 413)

  try {
    if (staged) {
      const body = await readPrivateBytes(request.body, maxPhoto + 64 * 1024)
      if (!body) return jsonResponse({ error: 'Photo too large' }, 413)
      form = await new Response(new Blob(body), { headers: { 'Content-Type': request.headers.get('content-type') ?? '' } }).formData()
    } else form = await request.formData()
  } catch {
    return jsonResponse({ error: 'Invalid intake request' }, 422)
  }

  // Reject ambiguous form parts before rebuilding the server-owned upload.
  // Caller-supplied text attribution is ignored, as before.
  if (form.getAll('consent').length !== 1 || form.has('photo[]')) {
    return jsonResponse({ error: 'Invalid intake request' }, 422)
  }
  for (const [key, value] of form.entries()) {
    if ((staged && key !== 'photo' && key !== 'consent') || (key !== 'photo' && typeof value !== 'string')) return jsonResponse({ error: 'One photo is required' }, 422)
  }
  const consent = validateLiveConsent(form.get('consent'))
  const consentTime = consent ? Date.parse(consent.acceptedAt) : 0
  if (staged && (consentTime < Date.now() - 15 * 60_000 || consentTime > Date.now() + 60_000)) {
    return jsonResponse({ error: 'Check your photo and consent' }, 422)
  }
  if (consent === null) return jsonResponse({ error: 'Invalid or incomplete consent' }, 422)

  const photos = form.getAll('photo')
  if (photos.length !== 1) return jsonResponse({ error: 'One photo is required' }, 422)
  const photo = photos[0]
  if (typeof photo === 'string' || !photo || typeof photo.arrayBuffer !== 'function') {
    return jsonResponse({ error: 'One photo is required' }, 422)
  }
  const mime = typeof photo.type === 'string' ? photo.type.toLowerCase().trim() : ''
  if (!ALLOWED_PHOTO_TYPES.includes(mime)) return jsonResponse({ error: 'Unsupported photo format' }, 422)
  if (typeof photo.size === 'number' && photo.size > maxPhoto) return jsonResponse({ error: 'Photo too large' }, 413)

  let bytes: ArrayBuffer
  try {
    bytes = await photo.arrayBuffer()
  } catch {
    return jsonResponse({ error: 'Invalid photo upload' }, 422)
  }
  if (bytes.byteLength === 0) return jsonResponse({ error: 'Empty photo' }, 422)
  if (bytes.byteLength > maxPhoto) return jsonResponse({ error: 'Photo too large' }, 413)

  if (staged && !hasImageSignature(new Uint8Array(bytes), mime)) return jsonResponse({ error: 'Check your photo and consent' }, 422)
  const config = resolveUpstreamConfig(deps.env)
  if (config === null) return unavailable()

  const outbound = new FormData()
  outbound.set('owner', JSON.stringify({ app: config.app, tenantId: config.tenantId, userId }))
  outbound.set('consent', JSON.stringify(consent))
  outbound.set('photo', new Blob([bytes], { type: mime }), `upload.${photoExtension(mime)}`)

  let upstream: Response
  try {
    upstream = await deps.fetch(`${config.baseUrl}/v1/spawns`, {
      method: 'POST',
      cache: 'no-store',
      redirect: 'error',
      headers: { ...upstreamHeaders(config, userId), ...(staged && nonce ? { 'Idempotency-Key': nonce } : {}) },
      ...(staged ? { signal: AbortSignal.timeout(30_000) } : {}),
      body: outbound,
    })
  } catch {
    return unavailable()
  }

  if (upstream.status === 404 || upstream.status === 401) return refuse()
  if (upstream.status === 409) return jsonResponse({ error: 'Avatar creation already in progress' }, 409)
  if (upstream.status === 413) return jsonResponse({ error: 'Photo too large' }, 413)
  if (upstream.status === 422) return jsonResponse({ error: 'Invalid intake request' }, 422)
  if (upstream.status === 429) return jsonResponse({ error: 'Daily generation limit reached' }, 429)
  if (upstream.status !== 202) return unavailable()

  try {
    const data = (await upstream.json()) as Record<string, unknown>
    if (typeof data?.id !== 'string' || !JOB_ID_PATTERN.test(data.id) || data.status !== 'intake') {
      return unavailable()
    }
    return jsonResponse({ id: data.id, status: data.status }, 202)
  } catch {
    return unavailable()
  }
}

export async function handleGetSpawn(request: Request, jobId: string, deps: SpawnProxyDeps): Promise<Response> {
  if (!studioAvatarSpawnLiveServerOn(deps.env)) return refuse()
  if (request.method.toUpperCase() !== 'GET') return jsonResponse({ error: 'Method not allowed' }, 405)
  const userId = await sessionUserId(deps)
  if (userId === null) return refuse()
  if (!isAllowedSpawnUser(deps.env, userId)) return refuse()
  if (typeof jobId !== 'string' || !JOB_ID_PATTERN.test(jobId)) return refuse()

  const config = resolveUpstreamConfig(deps.env)
  if (config === null) return unavailable()

  let upstream: Response
  try {
    upstream = await deps.fetch(`${config.baseUrl}/v1/spawns/${encodeURIComponent(jobId)}`, {
      method: 'GET',
      cache: 'no-store',
      redirect: 'error',
      headers: upstreamHeaders(config, userId),
      ...(studioGeneratedAvatarPacksOn(deps.env) ? { signal: AbortSignal.timeout(10_000) } : {}),
    })
  } catch {
    return unavailable()
  }

  if (upstream.status === 404 || upstream.status === 401) return refuse()
  if (upstream.status !== 200) return unavailable()

  try {
    const mapped = mapUpstreamStatus(await upstream.json(), jobId, studioGeneratedAvatarPacksOn(deps.env))
    return mapped === null ? unavailable() : jsonResponse(mapped, 200)
  } catch {
    return unavailable()
  }
}

export async function handleGetSpawnCandidate(
  request: Request,
  jobId: string,
  candidateId: string,
  deps: SpawnProxyDeps,
): Promise<Response> {
  if (!studioAvatarSpawnLiveServerOn(deps.env)) return refuse()
  if (request.method.toUpperCase() !== 'GET') return jsonResponse({ error: 'Method not allowed' }, 405)
  const userId = await sessionUserId(deps)
  if (userId === null) return refuse()
  if (!isAllowedSpawnUser(deps.env, userId)) return refuse()
  if (typeof jobId !== 'string' || !JOB_ID_PATTERN.test(jobId)) return refuse()
  if (typeof candidateId !== 'string' || !CANDIDATE_ID_PATTERN.test(candidateId)) return refuse()

  const config = resolveUpstreamConfig(deps.env)
  if (config === null) return unavailable()

  let upstream: Response
  try {
    upstream = await deps.fetch(
      `${config.baseUrl}/v1/spawns/${encodeURIComponent(jobId)}/candidates/${encodeURIComponent(candidateId)}`,
      {
        method: 'GET',
        cache: 'no-store',
        redirect: 'error',
        headers: upstreamHeaders(config, userId),
      },
    )
  } catch {
    return unavailable()
  }

  if (upstream.status === 404 || upstream.status === 401) return refuse()
  if (upstream.status !== 200) return unavailable()

  const contentType = upstream.headers.get('content-type')
  if (typeof contentType !== 'string' || !contentType.trim().toLowerCase().startsWith('image/png')) {
    return unavailable()
  }

  let bytes: ArrayBuffer
  try {
    bytes = await upstream.arrayBuffer()
  } catch {
    return unavailable()
  }
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_PHOTO_BYTES) {
    return unavailable()
  }

  return new Response(bytes, {
    status: 200,
    headers: {
      'Content-Type': 'image/png',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}

export async function handlePickSpawn(request: Request, jobId: string, deps: SpawnProxyDeps): Promise<Response> {
  if (!studioAvatarSpawnLiveServerOn(deps.env) || !checkPrivateMutation(request, deps.env)) return refuse()
  if (request.method.toUpperCase() !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405)
  const userId = await sessionUserId(deps)
  if (userId === null) return refuse()
  if (!isAllowedSpawnUser(deps.env, userId)) return refuse()
  if (typeof jobId !== 'string' || !JOB_ID_PATTERN.test(jobId)) return refuse()

  let candidate: string
  try {
    const parsed = (await request.json()) as Record<string, unknown>
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) ||
        (studioGeneratedAvatarPacksOn(deps.env) && Object.keys(parsed).length !== 1) || typeof parsed.candidate !== 'string' || !CANDIDATE_ID_PATTERN.test(parsed.candidate)) {
      return jsonResponse({ error: 'Invalid candidate' }, 422)
    }
    candidate = parsed.candidate
  } catch {
    return jsonResponse({ error: 'Invalid candidate' }, 422)
  }

  const config = resolveUpstreamConfig(deps.env)
  if (config === null) return unavailable()

  let upstream: Response
  try {
    upstream = await deps.fetch(`${config.baseUrl}/v1/spawns/${encodeURIComponent(jobId)}/pick`, {
      method: 'POST',
      cache: 'no-store',
      redirect: 'error',
      headers: { ...upstreamHeaders(config, userId), 'Content-Type': 'application/json' },
      ...(studioGeneratedAvatarPacksOn(deps.env) ? { signal: AbortSignal.timeout(10_000) } : {}),
      body: JSON.stringify({ candidate }),
    })
  } catch {
    return unavailable()
  }

  if (upstream.status === 404 || upstream.status === 401) return refuse()
  if (upstream.status === 409) return jsonResponse({ error: 'Invalid job state' }, 409)
  if (upstream.status === 422) return jsonResponse({ error: 'Invalid candidate' }, 422)
  if (upstream.status !== 200) return unavailable()

  try {
    const mapped = mapUpstreamStatus(await upstream.json(), jobId, studioGeneratedAvatarPacksOn(deps.env))
    return mapped === null ? unavailable() : jsonResponse(mapped, 200)
  } catch {
    return unavailable()
  }
}

export async function handleCancelSpawn(request: Request, jobId: string, deps: SpawnProxyDeps): Promise<Response> {
  if (!studioAvatarSpawnLiveServerOn(deps.env) || !checkPrivateMutation(request, deps.env)) return refuse()
  if (request.method.toUpperCase() !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405)
  const userId = await sessionUserId(deps)
  if (userId === null) return refuse()
  if (!isAllowedSpawnUser(deps.env, userId)) return refuse()
  if (typeof jobId !== 'string' || !JOB_ID_PATTERN.test(jobId)) return refuse()

  const config = resolveUpstreamConfig(deps.env)
  if (config === null) return unavailable()

  let upstream: Response
  try {
    upstream = await deps.fetch(`${config.baseUrl}/v1/spawns/${encodeURIComponent(jobId)}/cancel`, {
      method: 'POST',
      cache: 'no-store',
      redirect: 'error',
      headers: upstreamHeaders(config, userId),
      ...(studioGeneratedAvatarPacksOn(deps.env) ? { signal: AbortSignal.timeout(10_000) } : {}),
    })
  } catch {
    return unavailable()
  }

  if (upstream.status === 404 || upstream.status === 401) return refuse()
  if (upstream.status === 409) return jsonResponse({ error: 'Invalid job state' }, 409)
  if (upstream.status !== 200) return unavailable()

  try {
    const mapped = mapUpstreamStatus(await upstream.json(), jobId, studioGeneratedAvatarPacksOn(deps.env))
    return mapped === null ? unavailable() : jsonResponse(mapped, 200)
  } catch {
    return unavailable()
  }
}

function eraseResult(id: string, raw: unknown, byPack: boolean): Response {
  const receipt = raw as { erased?: unknown; spawns?: unknown; packs?: unknown; files?: unknown } | null
  if (typeof receipt?.erased !== 'boolean' || ![receipt.spawns, receipt.packs, receipt.files].every(
    count => typeof count === 'number' && Number.isSafeInteger(count) && count >= 0,
  )) return unavailable()
  if (receipt.erased) {
    if (receipt.spawns !== 1 || !(receipt.packs === 1 || (!byPack && receipt.packs === 0))) return unavailable()
  } else if (receipt.spawns !== 0 || receipt.packs !== 0 || receipt.files !== 0) {
    return unavailable()
  }
  return jsonResponse({ id, erased: receipt.erased }, 200)
}

/** Owner Erase Exception: requires live flag + valid signed-in session userId, NOT allow-list membership. */
export async function handleDeleteSpawn(request: Request, jobId: string, deps: SpawnProxyDeps): Promise<Response> {
  if (!studioAvatarSpawnLiveServerOn(deps.env)) return refuse()
  if (request.method.toUpperCase() !== 'DELETE') return jsonResponse({ error: 'Method not allowed' }, 405)
  const userId = await sessionUserId(deps)
  if (userId === null) return refuse()
  if (!checkPrivateMutation(request, deps.env)) return refuse()
  if (typeof jobId !== 'string' || !JOB_ID_PATTERN.test(jobId)) return refuse()

  const config = resolveUpstreamConfig(deps.env)
  if (config === null) return unavailable()

  let upstream: Response
  try {
    upstream = await deps.fetch(`${config.baseUrl}/v1/spawns/${encodeURIComponent(jobId)}`, {
      method: 'DELETE',
      cache: 'no-store',
      redirect: 'error',
      headers: upstreamHeaders(config, userId),
      ...(studioGeneratedAvatarPacksOn(deps.env) ? { signal: AbortSignal.timeout(10_000) } : {}),
    })
  } catch {
    return unavailable()
  }

  if (upstream.status === 404 || upstream.status === 401) return refuse()
  if (upstream.status !== 200) return unavailable()

  try {
    return eraseResult(jobId, await upstream.json(), false)
  } catch {
    return unavailable()
  }
}

/** Like job erasure, pack erasure remains available to its owner after removal from the creation allowlist. */
export async function handleDeleteGeneratedPack(
  request: Request,
  packId: string,
  deps: SpawnProxyDeps & { isRegistered: (id: string) => boolean },
): Promise<Response> {
  if (!studioAvatarSpawnLiveServerOn(deps.env) || !checkPrivateMutation(request, deps.env)) return refuse()
  if (request.method.toUpperCase() !== 'DELETE' || typeof packId !== 'string' || !PACK_ID_PATTERN.test(packId)) return refuse()
  const ownerId = await sessionUserId(deps)
  if (ownerId === null || deps.isRegistered(packId)) return refuse()

  const config = resolveUpstreamConfig(deps.env)
  if (!config) return unavailable()
  try {
    const upstream = await deps.fetch(`${config.baseUrl}/v1/packs/${packId}`, {
      method: 'DELETE',
      headers: upstreamHeaders(config, ownerId),
      cache: 'no-store',
      redirect: 'error',
    })
    if (upstream.status === 404 || upstream.status === 401) return refuse()
    if (upstream.status !== 200) return unavailable()
    return eraseResult(packId, await upstream.json(), true)
  } catch {
    return unavailable()
  }
}

function hasImageSignature(bytes: Uint8Array, mime: string): boolean {
  if (mime === 'image/jpeg') return bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
  if (mime === 'image/png') {
    return bytes.length >= 24 && [137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => bytes[index] === value)
  }
  const ascii = (start: number, end: number) => String.fromCharCode(...bytes.slice(start, end))
  return bytes.length >= 20 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP' &&
    (ascii(12, 16) !== 'VP8X' || (bytes.length >= 30 && !(bytes[20] & 2)))
}

async function stagedOwner(request: Request, deps: SpawnProxyDeps, mutate = false) {
  if (!studioGeneratedAvatarPacksOn(deps.env) || (mutate && !privateAvatarMutationAllowed(request))) return null
  const owner = await sessionUserId(deps)
  if (!owner || !isAllowedSpawnUser(deps.env, owner)) return null
  return { owner, config: resolveUpstreamConfig(deps.env, true) }
}

async function stagedRequest(
  request: Request, deps: SpawnProxyDeps, path: string,
  options: { method: 'GET' | 'POST'; body?: string },
  receive: (response: Response) => Promise<Response>,
): Promise<Response> {
  const identity = await stagedOwner(request, deps, options.method === 'POST')
  if (!identity) return refuse()
  if (!identity.config) return unavailable()
  const { owner, config } = identity
  try {
    const response = await deps.fetch(config.baseUrl + path, {
      ...options,
      headers: { ...upstreamHeaders(config, owner), ...(options.body ? { 'Content-Type': 'application/json' } : {}) },
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
    })
    if (response.status === 401 || response.status === 404) return refuse()
    if (response.status === 409) return jsonResponse({ error: 'Refresh your creation' }, 409)
    if (response.status === 422) return jsonResponse({ error: 'Refresh your creation' }, 422)
    if (response.status !== 200) return unavailable()
    return await receive(response)
  } catch { return unavailable() }
}

function stagedStatus(id: string | null) {
  return async (response: Response) => {
    const result = mapUpstreamStatus(await response.json(), id, true)
    return result ? jsonResponse(result, 200) : unavailable()
  }
}

export function handleCurrentSpawn(request: Request, deps: SpawnProxyDeps): Promise<Response> {
  return stagedRequest(request, deps, '/v1/spawns/current', { method: 'GET' }, stagedStatus(null))
}

const REVIEW_FILE = /^(?:[A-Za-z0-9_-]+\/){0,5}[A-Za-z0-9_-]+\.(?:json|webp|png)$/

async function readPrivateBytes(body: ReadableStream<Uint8Array> | null, maxBytes: number): Promise<Uint8Array<ArrayBuffer>[] | null> {
  if (!body) return null
  const reader = body.getReader()
  const parts: Uint8Array<ArrayBuffer>[] = []
  let size = 0
  try {
    for (;;) {
      const part = await reader.read()
      if (part.done) break
      size += part.value.byteLength
      if (size > maxBytes) {
        void reader.cancel().catch(() => {})
        return null
      }
      parts.push(Uint8Array.from(part.value))
    }
  } finally { reader.releaseLock() }
  return size ? parts : null
}

async function reviewFile(response: Response, path: string): Promise<Response> {
  const type = path.endsWith('.json') ? 'application/json' : path.endsWith('.png') ? 'image/png' : 'image/webp'
  if (response.headers.get('content-type')?.split(';')[0].trim() !== type) return unavailable()
  const parts = await readPrivateBytes(response.body, 2 * 1024 * 1024)
  return parts ? new Response(new Blob(parts), { status: 200, headers: { ...NO_STORE_JSON, 'Content-Type': type } }) : unavailable()
}

export async function handleReadSpawnReview(
  request: Request, jobId: string, segments: string[], deps: SpawnProxyDeps,
): Promise<Response> {
  if (!JOB_ID_PATTERN.test(jobId) || !Array.isArray(segments) || segments.some(segment => segment.includes('/'))) return refuse()
  const path = segments.join('/')
  const requestUrl = new URL(request.url)
  if (!REVIEW_FILE.test(path) || path.length > 200 || /(?:^|\/)(?:pack-report|pack-inputs)\./.test(path) ||
      requestUrl.pathname !== `/api/avatar/spawn/${jobId}/review/${path}` || requestUrl.search) return refuse()
  return stagedRequest(request, deps, `/v1/spawns/${jobId}/review/${path}`, { method: 'GET' }, response => reviewFile(response, path))
}

export async function handleDecideSpawnReview(request: Request, jobId: string, deps: SpawnProxyDeps): Promise<Response> {
  if (!JOB_ID_PATTERN.test(jobId) || !await stagedOwner(request, deps, true)) return refuse()
  let review: unknown
  try {
    const parts = await readPrivateBytes(request.body, 256)
    const raw = parts ? await new Blob(parts).text() : ''
    if (raw.length <= 256 && raw.replace(/"(?:[^"\\]|\\.)*"/g, '').match(/:/g)?.length === 2) review = JSON.parse(raw)
  } catch { /* local validation below */ }
  const body = review as { reviewToken?: unknown; decision?: unknown } | null
  if (!body || Object.keys(body).length !== 2 || typeof body.reviewToken !== 'string' || !REVIEW_TOKEN.test(body.reviewToken) ||
      (body.decision !== 'approve' && body.decision !== 'reject')) return jsonResponse({ error: 'Refresh your creation' }, 422)
  return stagedRequest(request, deps, `/v1/spawns/${jobId}/review`,
    { method: 'POST', body: JSON.stringify(body) }, stagedStatus(jobId))
}
