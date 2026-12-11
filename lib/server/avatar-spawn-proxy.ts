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

const NO_STORE_JSON = { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' }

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

export function resolveUpstreamConfig(env: Env): UpstreamConfig | null {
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
      signal: AbortSignal.timeout(3000),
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
  if (obj.version !== LIVE_CONSENT_VERSION) return null
  if (typeof obj.acceptedAt !== 'string' || !TZ_ISO_PATTERN.test(obj.acceptedAt) || Number.isNaN(Date.parse(obj.acceptedAt))) return null
  if (!Array.isArray(obj.items) || !obj.items.every(item => typeof item === 'string')) return null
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

function mapUpstreamStatus(raw: unknown): ProxySpawnStatus | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const obj = raw as Record<string, unknown>
  if (typeof obj.id !== 'string' || !JOB_ID_PATTERN.test(obj.id)) return null
  if (typeof obj.status !== 'string' || obj.status.length === 0 || obj.status.length > 32) return null
  const progress = typeof obj.progress === 'number' && Number.isFinite(obj.progress) ? Math.max(0, Math.min(157, Math.floor(obj.progress))) : 0
  const candidates: Array<{ id: string; previewUrl: string }> = []
  if (Array.isArray(obj.candidates)) {
    for (const item of obj.candidates) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue
      const c = item as Record<string, unknown>
      const previewUrl = safePreviewUrl(c.previewUrl)
      if (typeof c.id === 'string' && CANDIDATE_ID_PATTERN.test(c.id) && previewUrl !== null) {
        candidates.push({ id: c.id, previewUrl })
      }
    }
  }
  let packId: string | null = null
  let packBaseUrl: string | null = null
  const rawPackId = typeof obj.pack_id === 'string' ? obj.pack_id : typeof obj.packId === 'string' ? obj.packId : null
  if (obj.status === 'ready' && rawPackId !== null && PACK_ID_PATTERN.test(rawPackId)) {
    packId = rawPackId
    packBaseUrl = `${PACK_ROUTE_BASE}/${rawPackId}`
  }
  let refusal: { code: string; message: string } | null = null
  if (obj.refusal && typeof obj.refusal === 'object' && !Array.isArray(obj.refusal)) {
    const r = obj.refusal as Record<string, unknown>
    if (typeof r.code === 'string' && r.code.length > 0 && typeof r.message === 'string') {
      refusal = { code: r.code, message: r.message }
    }
  }
  let failure: { code: string } | null = null
  if (obj.failure && typeof obj.failure === 'object' && !Array.isArray(obj.failure)) {
    const f = obj.failure as Record<string, unknown>
    if (typeof f.code === 'string' && f.code.length > 0) {
      failure = { code: f.code }
    }
  }
  return { id: obj.id, status: obj.status, progress, candidates, packId, packBaseUrl, refusal, failure }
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
  try {
    form = await request.formData()
  } catch {
    return jsonResponse({ error: 'Invalid intake request' }, 422)
  }

  const consent = validateLiveConsent(form.get('consent'))
  if (consent === null) return jsonResponse({ error: 'Invalid or incomplete consent' }, 422)

  const photos = form.getAll('photo')
  if (photos.length !== 1) return jsonResponse({ error: 'One photo is required' }, 422)
  const photo = photos[0]
  if (typeof photo === 'string' || !photo || typeof photo.arrayBuffer !== 'function') {
    return jsonResponse({ error: 'One photo is required' }, 422)
  }
  const mime = typeof photo.type === 'string' ? photo.type.toLowerCase().trim() : ''
  if (!ALLOWED_PHOTO_TYPES.includes(mime)) return jsonResponse({ error: 'Unsupported photo format' }, 422)
  if (typeof photo.size === 'number' && photo.size > MAX_PHOTO_BYTES) return jsonResponse({ error: 'Photo too large' }, 413)

  let bytes: ArrayBuffer
  try {
    bytes = await photo.arrayBuffer()
  } catch {
    return jsonResponse({ error: 'Invalid photo upload' }, 422)
  }
  if (bytes.byteLength === 0) return jsonResponse({ error: 'Empty photo' }, 422)
  if (bytes.byteLength > MAX_PHOTO_BYTES) return jsonResponse({ error: 'Photo too large' }, 413)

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
      headers: upstreamHeaders(config, userId),
      body: outbound,
    })
  } catch {
    return unavailable()
  }

  if (upstream.status === 404 || upstream.status === 401) return refuse()
  if (upstream.status === 413) return jsonResponse({ error: 'Photo too large' }, 413)
  if (upstream.status === 422) return jsonResponse({ error: 'Invalid intake request' }, 422)
  if (!upstream.ok) return unavailable()

  try {
    const data = (await upstream.json()) as Record<string, unknown>
    if (typeof data?.id !== 'string' || !JOB_ID_PATTERN.test(data.id) || typeof data?.status !== 'string') {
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
      headers: upstreamHeaders(config, userId),
    })
  } catch {
    return unavailable()
  }

  if (upstream.status === 404 || upstream.status === 401) return refuse()
  if (!upstream.ok) return unavailable()

  try {
    const mapped = mapUpstreamStatus(await upstream.json())
    return mapped === null ? unavailable() : jsonResponse(mapped, 200)
  } catch {
    return unavailable()
  }
}

export async function handlePickSpawn(request: Request, jobId: string, deps: SpawnProxyDeps): Promise<Response> {
  if (!studioAvatarSpawnLiveServerOn(deps.env)) return refuse()
  if (request.method.toUpperCase() !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405)
  const userId = await sessionUserId(deps)
  if (userId === null) return refuse()
  if (!isAllowedSpawnUser(deps.env, userId)) return refuse()
  if (typeof jobId !== 'string' || !JOB_ID_PATTERN.test(jobId)) return refuse()

  let candidate: string
  try {
    const parsed = (await request.json()) as Record<string, unknown>
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || typeof parsed.candidate !== 'string' || !CANDIDATE_ID_PATTERN.test(parsed.candidate)) {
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
      headers: { ...upstreamHeaders(config, userId), 'Content-Type': 'application/json' },
      body: JSON.stringify({ candidate }),
    })
  } catch {
    return unavailable()
  }

  if (upstream.status === 404 || upstream.status === 401) return refuse()
  if (upstream.status === 409) return jsonResponse({ error: 'Invalid job state' }, 409)
  if (upstream.status === 422) return jsonResponse({ error: 'Invalid candidate' }, 422)
  if (!upstream.ok) return unavailable()

  try {
    const mapped = mapUpstreamStatus(await upstream.json())
    return mapped === null ? unavailable() : jsonResponse(mapped, 200)
  } catch {
    return unavailable()
  }
}

export async function handleCancelSpawn(request: Request, jobId: string, deps: SpawnProxyDeps): Promise<Response> {
  if (!studioAvatarSpawnLiveServerOn(deps.env)) return refuse()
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
      headers: upstreamHeaders(config, userId),
    })
  } catch {
    return unavailable()
  }

  if (upstream.status === 404 || upstream.status === 401) return refuse()
  if (upstream.status === 409) return jsonResponse({ error: 'Invalid job state' }, 409)
  if (!upstream.ok) return unavailable()

  try {
    const mapped = mapUpstreamStatus(await upstream.json())
    return mapped === null ? unavailable() : jsonResponse(mapped, 200)
  } catch {
    return unavailable()
  }
}

/** Owner Erase Exception: requires live flag + valid signed-in session userId, NOT allow-list membership. */
export async function handleDeleteSpawn(request: Request, jobId: string, deps: SpawnProxyDeps): Promise<Response> {
  if (!studioAvatarSpawnLiveServerOn(deps.env)) return refuse()
  if (request.method.toUpperCase() !== 'DELETE') return jsonResponse({ error: 'Method not allowed' }, 405)
  const userId = await sessionUserId(deps)
  if (userId === null) return refuse()
  if (typeof jobId !== 'string' || !JOB_ID_PATTERN.test(jobId)) return refuse()

  const config = resolveUpstreamConfig(deps.env)
  if (config === null) return unavailable()

  let upstream: Response
  try {
    upstream = await deps.fetch(`${config.baseUrl}/v1/spawns/${encodeURIComponent(jobId)}`, {
      method: 'DELETE',
      headers: upstreamHeaders(config, userId),
    })
  } catch {
    return unavailable()
  }

  if (upstream.status === 404 || upstream.status === 401) return refuse()
  if (!upstream.ok) return unavailable()

  try {
    const data = (await upstream.json()) as Record<string, unknown>
    return jsonResponse({ id: jobId, erased: Boolean(data?.erased) }, 200)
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
  if (!studioAvatarSpawnLiveServerOn(deps.env)) return refuse()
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
    const receipt = (await upstream.json()) as { erased?: unknown; spawns?: unknown; packs?: unknown; files?: unknown } | null
    if (typeof receipt?.erased !== 'boolean' || ![receipt.spawns, receipt.packs, receipt.files].every(
      count => typeof count === 'number' && Number.isSafeInteger(count) && count >= 0,
    )) return unavailable()
    return jsonResponse({ id: packId, erased: receipt.erased }, 200)
  } catch {
    return unavailable()
  }
}
