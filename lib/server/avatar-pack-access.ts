// AVATAR-W5 Step A (A-1, A-3, A-5): the SERVER decisions behind the two same-origin routes of "my companions" (app/api/avatar/companions/route.ts, app/api/avatar/pack/[packId]/[...path]/route.ts). The route files are thin; the
// session, the flag, the registry, the path rules and the answer are all here, IMPORT-FREE (no imports at all; the environment, the signed-in user and the link minter are injected) so the proof runs it with fakes and no network.
// The rules (FRONTEND-1, owner, 19 Nov): the flag off, a signed-out caller, a caller who is not the pack's owner, an unknown or erased pack, an unsafe path, a file that cannot be linked and a link that cannot be minted ALL get
// ONE identical 404 (same status, same headers, same body; refuse()). The owner of a registered, live pack gets a 302 to a short-lived link for that ONE file. The owner comes from the SERVER session only, never from the request.
// Nothing here logs (a log line could carry a user id, a pack id or a link) and no error text ever names any of them. Behind NEXT_PUBLIC_STUDIO_MY_COMPANIONS (exactly "true", and only with the Studio shell flag exactly "true"): with it off
// both routes answer the one 404 before the session, the registry or the minter is touched.
// NO OPEN REDIRECT (FRONTEND-1, 19 Nov 22:51Z): the Location of the 302 is the link the minter answered, accepted only when it is the configured Supabase storage origin (NEXT_PUBLIC_SUPABASE_URL) plus the signing path of exactly this pack and file,
// or, in development with the stand-in on, exactly Maya's path (redirectTarget). Nothing from the request (host, forwarded headers, origin, referer, query) is ever read into it; every other link is the one 404.
// Server variables (names only; nobody creates them here): AVATAR_COMPANIONS_REGISTRY (JSON, the registry of ONE), plus the minter's own (see lib/server/avatar-pack-link.ts).

type Env = Record<string, string | undefined>

/** Same shapes as lib/server/avatar-pack-link.ts (that file and this one are both import-free, so the types are written out in both; the proof runs them together). */
export interface PackOwner { app: string; tenantId: string; userId: string }
export interface PackLinkMinter {
  mint(input: { owner: PackOwner; packId: string; path: string; ttlSeconds: number }): Promise<string | null>
}

export const MY_COMPANIONS_FLAG = 'NEXT_PUBLIC_STUDIO_MY_COMPANIONS'
/** The Studio shell flag this one also needs (the exact string "true"). */
export const STUDIO_SHELL_FLAG = 'NEXT_PUBLIC_STUDIO_V4_SHELL'
/** F-N1 presenter profile flag (default-off; requires shell + my-companions + this flag all exact "true"). */
export const PRESENTER_PROFILE_FLAG = ['NEXT_PUBLIC_STUDIO', 'AVATAR_PRESENTER_PROFILE', 'ENABLED'].join('_')
/** F-N5 primary companion flag (default-off; requires shell + my-companions + this flag all exact "true", independent of F-N1). */
export const PRIMARY_COMPANION_FLAG = ['NEXT_PUBLIC_STUDIO', 'AVATAR_PRIMARY_COMPANION', 'ENABLED'].join('_')
export const STOCK_COMPANION_IDS: readonly string[] = Object.freeze(['felix', 'bob', 'maya'])
export const DEFAULT_PRIMARY_COMPANION_ID = 'felix'
export const REGISTRY_VAR = 'AVATAR_COMPANIONS_REGISTRY'
export const REGISTRY_MAX_ENTRIES = 20
export const REGISTRY_MAX_CHARS = 100_000
export const OWNER_APP = 'deckster'
export const OWNER_TENANT = 'deckster'
export const USER_ID_MAX = 200
export const NAME_MAX = 40
export const PACK_ROUTE_BASE = '/api/avatar/pack'
export const PROFILE_BODY_MAX = 4096

export type PresenterLabel = 'man' | 'woman' | 'boy' | 'girl' | 'neutral'
export type PresenterVoiceId = 'andrew' | 'ava' | 'alloy'
export interface PresenterProfile { voice_id: PresenterVoiceId; label: PresenterLabel }
export interface StoredPresenterProfiles { default_profile?: PresenterProfile; by_pack: Record<string, PresenterProfile>; primary_companion_id?: string }
export interface PresenterProfileStore {
  read(userId: string, request: RequestLike): Promise<StoredPresenterProfiles | null>
  write(userId: string, state: StoredPresenterProfiles): Promise<string | null>
}
export const DEFAULT_PRESENTER_PROFILE: Readonly<PresenterProfile> = Object.freeze({ voice_id: 'alloy', label: 'neutral' })

export interface RegistryEntry { id: string; displayName: string; packBaseUrl: string; owner: PackOwner; erased: boolean; presenter_profile?: PresenterProfile }
/** What the list route may say about a companion (never the owner). */
export interface CompanionView { id: string; displayName: string; packBaseUrl: string; presenter_profile?: PresenterProfile }

export interface AccessDeps {
  env: Env
  /** The signed-in Studio user's opaque id from the SERVER session, or null when nobody is signed in. Called only after the flag is known to be on. */
  userId: () => Promise<string | null>
  /** Optional owner-bound presenter profile store (used only when the presenter profile flag is on). */
  profileStore?: PresenterProfileStore
  listGenerated?: (userId: string) => Promise<{ ids: readonly string[]; complete: boolean } | null>
  confirmErased?: () => string | null
  castIds?: readonly string[]
  pilotTaoAvailable?: () => Promise<boolean>
  /** Static stock IDs plus the same authenticated UAT capability check that protects their assets. */
  pilotHumanCompanions?: { ids: readonly string[]; available: () => Promise<boolean> }
}
export interface PackDeps extends AccessDeps {
  /** The minter, or a function that builds it from the environment (called only once the caller is known to own the pack, so a signer is never built for anyone else). */
  minter: PackLinkMinter | ((env: Env) => PackLinkMinter)
  mintGenerated?: (userId: string, packId: string, path: string) => Promise<{ url: string; expiresAt: number } | null>
}
/** Minimal request shape needed by the handlers. */
export type RequestLike = {
  method: string
  url: string
  headers?: { get(name: string): string | null } | Record<string, string | undefined>
  text?: () => Promise<string>
  json?: () => Promise<unknown>
}

// ---- written out here (this file is import-free); lib/server/avatar-pack-link.ts has the same rules and the proof runs one table through both. A ".." inside a segment ("a..b.webp") is refused by the raw-path check in handlePack
// (the raw path must equal the segments joined, and may not contain ".."), which link's safePackPath does by itself. ----
const PACK_ID_PATTERN = /^u-[a-z0-9]{26}$/
const SEGMENT_PATTERN = /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$/
const PATH_MAX_SEGMENTS = 6
const PATH_MAX_LENGTH = 200
const FILE_EXTENSIONS: readonly string[] = ['.json', '.webp', '.png']
const LINK_TTL_VAR = 'AVATAR_PACK_LINK_TTL_SECONDS'
const SUPABASE_URL_VAR = 'NEXT_PUBLIC_SUPABASE_URL'
const DEV_STAND_IN_VAR = 'AVATAR_PACK_DEV_STANDIN'
/** What Supabase's createSignedUrl returns: `<project url>/storage/v1/object/sign/<bucket>/<packId>/<path>?token=...`. */
const SIGN_PREFIX = '/storage/v1/object/sign/'
const GENERATED_SIGN_PREFIX = SIGN_PREFIX + 'avatar-packs/'
const GENERATED_LINK_TTL_MS = 300_000
/** The dev stand-in's whole link: Maya's committed pack under public/, this same origin. */
const DEV_STAND_IN_PATH = '/companions/maya/'

function isSameOriginProfilePatch(request: RequestLike, env: Env): boolean {
  if (env.STUDIO_AVATAR_SPAWN_LIVE_ENABLED !== 'true' || env.NEXT_PUBLIC_STUDIO_AVATAR_SPAWN !== 'true' ||
      env.NEXT_PUBLIC_STUDIO_AVATAR_SPAWN_LIVE !== 'true') return true
  const headers = request.headers
  if (!headers || typeof headers.get !== 'function') return false
  const site = headers.get('sec-fetch-site')
  try {
    return headers.get('origin') === new URL(request.url).origin && (site === null || site === 'same-origin')
  } catch { return false }
}

function packPath(segments: unknown): string | null {
  if (!Array.isArray(segments) || segments.length < 1 || segments.length > PATH_MAX_SEGMENTS) return null
  for (const segment of segments) if (typeof segment !== 'string' || !SEGMENT_PATTERN.test(segment)) return null
  const path = (segments as string[]).join('/')
  if (path.length > PATH_MAX_LENGTH) return null
  const last = (segments as string[])[segments.length - 1]
  const dot = last.lastIndexOf('.')
  if (dot < 1 || !FILE_EXTENSIONS.includes(last.slice(dot))) return null
  return path
}

function linkTtl(env: Env): number {
  const raw = env[LINK_TTL_VAR]
  const n = typeof raw === 'string' && /^\s*-?\d{1,9}\s*$/.test(raw) ? Number(raw) : Number.NaN
  if (!Number.isInteger(n)) return 300
  return Math.min(900, Math.max(60, n))
}

function maxAge(ttlSeconds: number): number {
  return Math.min(60, Math.floor(ttlSeconds / 5))
}

/** The origin of the configured Supabase project: NEXT_PUBLIC_SUPABASE_URL must itself be an https URL with no credentials in it, else null (so no link can be accepted). */
function storageOrigin(env: Env): string | null {
  const raw = env[SUPABASE_URL_VAR]
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 2048) return null
  try {
    const url = new URL(raw)
    if (url.protocol !== 'https:' || !url.hostname || url.username || url.password) return null
    return url.origin
  } catch {
    return null
  }
}

/** The dev-only stand-in is on: NODE_ENV exactly "development" and the variable exactly "true" (the same rule as lib/server/avatar-pack-link.ts). */
function devStandInOn(env: Env): boolean {
  return env.NODE_ENV === 'development' && env[DEV_STAND_IN_VAR] === 'true'
}

/** The ONLY links a 302 may carry (no open redirect): what the minter answered is checked against the server's own configuration and the one file asked for, never against anything in the request.
 *  (a) the configured Supabase storage origin (https, the same origin as NEXT_PUBLIC_SUPABASE_URL) with the signing path `/storage/v1/object/sign/<bucket>/<packId>/<path>` for exactly this pack and file: no userinfo, no fragment, no backslash,
 *      no "%", no "//", no "..", no dot-segment (the raw path equals the cleaned one), printable ASCII, 2048 characters at most; or
 *  (b) only while the dev stand-in is on, exactly `/companions/maya/<path>`.
 *  Anything else (another origin or scheme or port, a lookalike host, another pack or file, a path on this site outside (b), a protocol-relative link, an unset or unusable NEXT_PUBLIC_SUPABASE_URL) is null, which is the one 404. */
function redirectTarget(link: unknown, env: Env, packId: string, path: string, generated = false): string | null {
  if (typeof link !== 'string' || link.length === 0 || link.length > 2048 || !/^[\x21-\x7e]+$/.test(link)) return null
  if (!link.startsWith('https://')) return !generated && devStandInOn(env) && link === `${DEV_STAND_IN_PATH}${path}` ? link : null
  const origin = storageOrigin(env)
  if (origin === null) return null
  const parts = /^https:\/\/[^/?#]*(\/[^?#]*)(?:\?[^#]*)?$/.exec(link)
  if (!parts || link.includes('\\')) return null
  let parsed: URL
  try { parsed = new URL(link) } catch { return null }
  if (parsed.origin !== origin || parsed.username || parsed.password) return null
  const rawPath = parts[1]
  if (rawPath !== parsed.pathname || rawPath.includes('%') || rawPath.includes('//') || rawPath.includes('..')) return null
  if (generated) {
    const tokens = parsed.searchParams.getAll('token')
    if (rawPath !== `${GENERATED_SIGN_PREFIX}${packId}/${path}` || tokens.length !== 1 || !tokens[0]) return null
  } else if (!rawPath.startsWith(SIGN_PREFIX) || !rawPath.endsWith(`/${packId}/${path}`)) return null
  return link
}

// ---- the flag ----
/** Show my companions (no upload): the shell flag AND this one, each exactly "true". Server and client read the same two names. */
export function studioMyCompanionsOn(env: Env): boolean {
  return env[STUDIO_SHELL_FLAG] === 'true' && env[MY_COMPANIONS_FLAG] === 'true'
}

/** F-N1 presenter profile flag: shell + my-companions + presenter-profile, each exact "true". */
export function presenterProfileOn(env: Env): boolean {
  return studioMyCompanionsOn(env) && env[PRESENTER_PROFILE_FLAG] === 'true'
}

/** F-N5 primary companion flag: shell + my-companions + primary-companion, each exact "true" (independent of F-N1). */
export function primaryCompanionOn(env: Env): boolean {
  return studioMyCompanionsOn(env) && env[PRIMARY_COMPANION_FLAG] === 'true'
}

function isStockCompanionId(value: unknown): value is string {
  return typeof value === 'string' && STOCK_COMPANION_IDS.includes(value)
}

function isValidPrimaryCompanionId(value: unknown, pilotHumanIds: readonly string[]): value is string {
  return value === 'tao' || isStockCompanionId(value) ||
    (typeof value === 'string' && (PACK_ID_PATTERN.test(value) || pilotHumanIds.includes(value)))
}

function resolveLivePrimaryCompanion(storedPrimary: unknown, ownedLive: readonly { id: string }[]): string {
  if (isStockCompanionId(storedPrimary)) return storedPrimary
  if (typeof storedPrimary === 'string' && PACK_ID_PATTERN.test(storedPrimary) && ownedLive.some(entry => entry.id === storedPrimary)) {
    return storedPrimary
  }
  return DEFAULT_PRIMARY_COMPANION_ID
}

// ---- presenter profile rules (inline; file is import-free) ----
const PROFILE_LABELS: readonly PresenterLabel[] = ['man', 'woman', 'boy', 'girl', 'neutral']
const PROFILE_VOICES: readonly PresenterVoiceId[] = ['andrew', 'ava', 'alloy']
const ownKey = (obj: object, key: string): boolean => Object.prototype.hasOwnProperty.call(obj, key)

function voiceForLabel(label: PresenterLabel): PresenterVoiceId {
  if (label === 'man' || label === 'boy') return 'andrew'
  if (label === 'woman' || label === 'girl') return 'ava'
  return 'alloy'
}

export function parsePresenterProfile(raw: unknown): PresenterProfile | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  if (!ownKey(raw, 'label')) return null
  const record = raw as Record<string, unknown>
  const label = record.label
  if (typeof label !== 'string' || !(PROFILE_LABELS as readonly string[]).includes(label)) return null
  const hasVoice = ownKey(record, 'voice_id') && record.voice_id !== undefined
  if (!hasVoice) return { voice_id: voiceForLabel(label as PresenterLabel), label: label as PresenterLabel }
  const voice = record.voice_id
  if (typeof voice !== 'string' || !(PROFILE_VOICES as readonly string[]).includes(voice)) return null
  return { voice_id: voice as PresenterVoiceId, label: label as PresenterLabel }
}

export function sanitizeStoredProfiles(raw: unknown, pilotHumanIds: readonly string[] = []): StoredPresenterProfiles {
  const byPack: Record<string, PresenterProfile> = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { by_pack: byPack }
  const record = raw as Record<string, unknown>
  const def = ownKey(record, 'default_profile') ? parsePresenterProfile(record.default_profile) : null
  const rawMap = ownKey(record, 'by_pack') ? record.by_pack : null
  if (rawMap && typeof rawMap === 'object' && !Array.isArray(rawMap)) {
    let kept = 0
    for (const [packId, candidate] of Object.entries(rawMap as Record<string, unknown>)) {
      if (kept >= REGISTRY_MAX_ENTRIES) break
      if (!PACK_ID_PATTERN.test(packId)) continue
      const parsed = parsePresenterProfile(candidate)
      if (parsed === null) continue
      byPack[packId] = parsed
      kept++
    }
  }
  const primary = ownKey(record, 'primary_companion_id') && isValidPrimaryCompanionId(record.primary_companion_id, pilotHumanIds)
    ? record.primary_companion_id
    : undefined
  const out: StoredPresenterProfiles = def !== null ? { default_profile: def, by_pack: byPack } : { by_pack: byPack }
  if (primary !== undefined) out.primary_companion_id = primary
  return out
}

function ownPackProfile(map: Record<string, PresenterProfile>, packId: string): PresenterProfile | null {
  return ownKey(map, packId) ? parsePresenterProfile(map[packId]) : null
}

function neutralProfile(): PresenterProfile {
  return { voice_id: DEFAULT_PRESENTER_PROFILE.voice_id, label: DEFAULT_PRESENTER_PROFILE.label }
}

// ---- the registry of ONE (A-3) ----
function cleanName(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const name = value.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g, ' ').replace(/\s+/g, ' ').trim()
  return name.length >= 1 && name.length <= NAME_MAX ? name : null
}

/** The registry from a JSON string (or an already parsed array): at most 20 entries, each `{ id, displayName, owner: { userId }, erased? }`. A bad JSON text or a value that is not an array is an empty registry; a bad entry is dropped
 *  (a bad id, name or owner; a given packBaseUrl that is not exactly the one derived from the id). The first entry for an id wins. An `erased` that is anything but absent or false counts as erased (fail closed). Never throws. */
export function parseRegistry(raw: unknown): RegistryEntry[] {
  let value: unknown = raw
  try {
    if (typeof raw === 'string') {
      if (raw.length === 0 || raw.length > REGISTRY_MAX_CHARS) return []
      value = JSON.parse(raw)
    }
  } catch {
    return []
  }
  if (!Array.isArray(value)) return []
  const entries: RegistryEntry[] = []
  const seen = new Set<string>()
  for (const item of value) {
    if (entries.length >= REGISTRY_MAX_ENTRIES) break
    try {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue
      const entry = item as { id?: unknown; displayName?: unknown; packBaseUrl?: unknown; owner?: unknown; erased?: unknown; presenter_profile?: unknown }
      if (typeof entry.id !== 'string' || !PACK_ID_PATTERN.test(entry.id) || seen.has(entry.id)) continue
      const packBaseUrl = `${PACK_ROUTE_BASE}/${entry.id}`
      if (entry.packBaseUrl !== undefined && entry.packBaseUrl !== packBaseUrl) continue
      const displayName = cleanName(entry.displayName)
      if (displayName === null) continue
      const owner = entry.owner as { userId?: unknown } | null | undefined
      if (!owner || typeof owner !== 'object' || typeof owner.userId !== 'string' || owner.userId.length === 0 || owner.userId.length > USER_ID_MAX) continue
      seen.add(entry.id)
      const parsedEntry: RegistryEntry = { id: entry.id, displayName, packBaseUrl, owner: { app: OWNER_APP, tenantId: OWNER_TENANT, userId: owner.userId }, erased: entry.erased !== undefined && entry.erased !== false }
      const profile = ownKey(entry, 'presenter_profile') ? parsePresenterProfile(entry.presenter_profile) : null
      if (profile !== null) parsedEntry.presenter_profile = profile
      entries.push(parsedEntry)
    } catch {
      continue
    }
  }
  return entries
}

export function registryFromEnv(env: Env): RegistryEntry[] {
  return parseRegistry(env[REGISTRY_VAR])
}

/** What this user may see: their own, live (not erased) companions, as `{ id, displayName, packBaseUrl }`. No user id, or a user id that is not a non-empty string, sees none. */
export function companionsFor(registry: RegistryEntry[], userId: unknown): CompanionView[] {
  if (typeof userId !== 'string' || userId.length === 0) return []
  return registry
    .filter(entry => !entry.erased && entry.owner.userId === userId)
    .map(entry => ({ id: entry.id, displayName: entry.displayName, packBaseUrl: entry.packBaseUrl }))
}

// ---- the answers ----
/** The one 404: the same status, headers and body for every refusal reason, so nothing tells a caller which check failed (or that the pack exists). */
export function refuse(): Response {
  return new Response(JSON.stringify({ error: 'Not found' }), { status: 404, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' } })
}

function isReadMethod(request: RequestLike): boolean {
  const method = typeof request?.method === 'string' ? request.method.toUpperCase() : ''
  return method === 'GET' || method === 'HEAD'
}

/** The caller's id from the server session; null for nobody, anything that is not a non-empty string, or a session that cannot be read. */
async function sessionUserId(deps: AccessDeps): Promise<string | null> {
  try {
    const id = await deps.userId()
    return typeof id === 'string' && id.length > 0 ? id : null
  } catch {
    return null
  }
}

/** The part of the RAW request path (before any decoding or dot-segment clean-up) after `/api/avatar/pack/<id>/`, or null when the URL is not for that pack. */
function rawPackPath(url: unknown, packId: string): string | null {
  if (typeof url !== 'string') return null
  const match = /^(?:[A-Za-z][A-Za-z0-9+.-]*:\/\/[^/?#]*)?(\/[^?#]*)/.exec(url)
  if (!match) return null
  const prefix = `${PACK_ROUTE_BASE}/${packId}/`
  return match[1].startsWith(prefix) ? match[1].slice(prefix.length) : null
}

function badProfile(): Response {
  return new Response(JSON.stringify({ error: 'Invalid presenter profile' }), { status: 400, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' } })
}

function badPrimary(): Response {
  return new Response(JSON.stringify({ error: 'Invalid primary companion' }), { status: 400, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' } })
}

async function readStoredProfiles(store: PresenterProfileStore | undefined, userId: string, request: RequestLike, pilotHumanIds: readonly string[]): Promise<StoredPresenterProfiles> {
  if (!store || typeof store.read !== 'function') return { by_pack: {} }
  try {
    return sanitizeStoredProfiles(await store.read(userId, request), pilotHumanIds)
  } catch {
    return { by_pack: {} }
  }
}

async function readPatchBody(request: RequestLike): Promise<Record<string, unknown> | null> {
  try {
    let parsed: unknown = null
    if (typeof request.text === 'function') {
      const rawText = await request.text()
      if (typeof rawText !== 'string' || rawText.length === 0 || new TextEncoder().encode(rawText).byteLength > PROFILE_BODY_MAX) return null
      parsed = JSON.parse(rawText)
    } else if (typeof request.json === 'function') {
      parsed = await request.json()
      const encoded = JSON.stringify(parsed)
      if (typeof encoded !== 'string' || new TextEncoder().encode(encoded).byteLength > PROFILE_BODY_MAX) return null
    } else {
      return null
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
    return parsed as Record<string, unknown>
  } catch {
    return null
  }
}

function profileResponse(body: unknown, setCookie: string | null): Response {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' }
  if (typeof setCookie === 'string' && setCookie.length > 0) headers['Set-Cookie'] = setCookie
  return new Response(JSON.stringify(body), { status: 200, headers })
}

/** GET /api/avatar/companions -> 200 `{ companions: [{ id, displayName, packBaseUrl }] }`: only this user's own live entries, `Cache-Control: private, no-store`. When F-N1 or F-N5 flag is on, resolves `presenter_profile` and/or `primary_companion_id` and accepts owner-only `PATCH`. Anything else is the one 404. */
export async function handleCompanions(request: RequestLike, deps: AccessDeps): Promise<Response> {
  if (!studioMyCompanionsOn(deps.env)) return refuse()
  const profileOn = deps.env[PRESENTER_PROFILE_FLAG] === 'true'
  const primaryOn = deps.env[PRIMARY_COMPANION_FLAG] === 'true'
  if (!profileOn && !primaryOn) {
    if (!isReadMethod(request)) return refuse()
    const userId = await sessionUserId(deps)
    if (userId === null) return refuse()
    const registry = registryFromEnv(deps.env)
    const companions = companionsFor(registry, userId)
    const requested = deps.confirmErased?.()
    const confirmId = typeof requested === 'string' && PACK_ID_PATTERN.test(requested) ? requested : null
    let generatedRead: 'current' | 'present' | 'absent' | null = null
    if (deps.listGenerated && (companions.length < REGISTRY_MAX_ENTRIES || confirmId !== null)) {
      try {
        const known = new Set(registry.map(entry => entry.id))
        let generatedCount = 0
        const generated = await deps.listGenerated(userId)
        if (generated) {
          // Test membership against the unprojected list. A full transport page cannot prove absence.
          if (confirmId === null) generatedRead = 'current'
          else if (generated.ids.includes(confirmId)) generatedRead = 'present'
          else if (generated.complete) generatedRead = 'absent'
        }
        for (const id of generated?.ids ?? []) {
          if (companions.length >= REGISTRY_MAX_ENTRIES) break
          if (typeof id !== 'string' || !PACK_ID_PATTERN.test(id) || known.has(id)) continue
          known.add(id)
          generatedCount++
          const stagedNames = deps.env.NODE_ENV === 'production' && deps.env.NEXT_PUBLIC_STUDIO_AVATAR_SPAWN_LIVE === 'true'
          const genericName = stagedNames ? 'My companion' : 'My avatar'
          const displayName = generatedCount === 1 ? genericName : `${genericName} ${generatedCount}`
          companions.push({ id, displayName, packBaseUrl: `${PACK_ROUTE_BASE}/${id}` })
        }
      } catch {
        // The owner's registered Step A companions remain available when Spawn is down.
      }
    }
    const response = new Response(JSON.stringify({ companions }), { status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' } })
    if (generatedRead) response.headers.set('X-Avatar-Generated-Packs', generatedRead)
    return response
  }
  const method = typeof request?.method === 'string' ? request.method.toUpperCase() : ''
  if (!isReadMethod(request) && method !== 'PATCH') return refuse()
  const userId = await sessionUserId(deps)
  if (userId === null) return refuse()
  const humanIds = deps.pilotHumanCompanions?.ids ?? []
  const castIds = deps.castIds ?? []
  const stored = await readStoredProfiles(deps.profileStore, userId, request, [...humanIds, ...castIds])
  const pilotTaoAvailable = primaryOn && (await deps.pilotTaoAvailable?.()) === true
  const pilotHumanAvailable = primaryOn && humanIds.length > 0 && (await deps.pilotHumanCompanions?.available()) === true
  const isAvailableHuman = (id: unknown): id is string =>
    pilotHumanAvailable && typeof id === 'string' && humanIds.includes(id)
  if (isReadMethod(request)) {
    const registry = registryFromEnv(deps.env)
    const companions: CompanionView[] = profileOn
      ? registry
        .filter(entry => !entry.erased && entry.owner.userId === userId)
        .map(entry => ({
          id: entry.id,
          displayName: entry.displayName,
          packBaseUrl: entry.packBaseUrl,
          presenter_profile: ownPackProfile(stored.by_pack, entry.id) ?? entry.presenter_profile ?? stored.default_profile ?? neutralProfile(),
        }))
      : companionsFor(registry, userId)
    const requested = deps.confirmErased?.()
    const confirmId = typeof requested === 'string' && PACK_ID_PATTERN.test(requested) ? requested : null
    let generatedRead: 'current' | 'present' | 'absent' | null = null
    if (deps.listGenerated && (companions.length < REGISTRY_MAX_ENTRIES || confirmId !== null)) {
      try {
        const known = new Set(registry.map(entry => entry.id))
        let generatedCount = 0
        const generated = await deps.listGenerated(userId)
        if (generated) {
          if (confirmId === null) generatedRead = 'current'
          else if (generated.ids.includes(confirmId)) generatedRead = 'present'
          else if (generated.complete) generatedRead = 'absent'
        }
        for (const id of generated?.ids ?? []) {
          if (companions.length >= REGISTRY_MAX_ENTRIES) break
          if (typeof id !== 'string' || !PACK_ID_PATTERN.test(id) || known.has(id)) continue
          known.add(id)
          generatedCount++
          const stagedNames = deps.env.NODE_ENV === 'production' && deps.env.NEXT_PUBLIC_STUDIO_AVATAR_SPAWN_LIVE === 'true'
          const genericName = stagedNames ? 'My companion' : 'My avatar'
          const displayName = generatedCount === 1 ? genericName : `${genericName} ${generatedCount}`
          companions.push(profileOn
            ? { id, displayName, packBaseUrl: `${PACK_ROUTE_BASE}/${id}`, presenter_profile: ownPackProfile(stored.by_pack, id) ?? stored.default_profile ?? neutralProfile() }
            : { id, displayName, packBaseUrl: `${PACK_ROUTE_BASE}/${id}` })
        }
      } catch {
        // The owner's registered Step A companions remain available when Spawn is down.
      }
    }
    const payload: Record<string, unknown> = { companions }
    if (profileOn) payload.default_presenter_profile = stored.default_profile ?? neutralProfile()
    if (primaryOn) {
      const primary = stored.primary_companion_id
      payload.primary_companion_id = (typeof primary === 'string' && castIds.includes(primary)) || (pilotTaoAvailable && primary === 'tao') || isAvailableHuman(primary)
        ? primary
        : resolveLivePrimaryCompanion(primary, companions)
      if (castIds.length) payload.primary_companion_explicit = primary !== undefined
      if (pilotTaoAvailable) payload.pilot_tao_available = true
      if (pilotHumanAvailable) payload.pilot_human_available = true
    }
    const response = new Response(JSON.stringify(payload), {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' },
    })
    if (generatedRead) response.headers.set('X-Avatar-Generated-Packs', generatedRead)
    return response
  }
  if (!isSameOriginProfilePatch(request, deps.env)) return refuse()
  const body = await readPatchBody(request)
  if (body === null) return profileOn ? badProfile() : badPrimary()
  const hasPrimary = ownKey(body, 'primary_companion_id')
  const hasId = ownKey(body, 'id')
  const hasProfile = ownKey(body, 'presenter_profile')
  const hasDefault = ownKey(body, 'default_presenter_profile')
  if (hasPrimary) {
    if (!primaryOn) return badProfile()
    if (hasId || hasProfile || hasDefault) return badPrimary()
    const candidate = body.primary_companion_id
    if (typeof candidate !== 'string') return badPrimary()
    if (!castIds.includes(candidate) && !isStockCompanionId(candidate) && !(candidate === 'tao' && pilotTaoAvailable) && !isAvailableHuman(candidate)) {
      if (typeof candidate !== 'string' || !PACK_ID_PATTERN.test(candidate)) return badPrimary()
      const ownedPrimary = registryFromEnv(deps.env).find(entry => entry.id === candidate)
      if (!ownedPrimary || ownedPrimary.erased || ownedPrimary.owner.userId !== userId) return refuse()
    }
    const nextState: StoredPresenterProfiles = stored.default_profile
      ? { default_profile: stored.default_profile, by_pack: { ...stored.by_pack }, primary_companion_id: candidate }
      : { by_pack: { ...stored.by_pack }, primary_companion_id: candidate }
    let setCookie: string | null = null
    if (deps.profileStore && typeof deps.profileStore.write === 'function') {
      try {
        setCookie = await deps.profileStore.write(userId, nextState)
      } catch {
        return new Response(JSON.stringify({ error: 'Could not save primary companion' }), { status: 500, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' } })
      }
    }
    return profileResponse({ primary_companion_id: candidate }, setCookie)
  }
  if (!profileOn) return badPrimary()
  if ((hasId || hasProfile) && hasDefault) return badProfile()
  if (hasId || hasProfile) {
    if (!hasId || !hasProfile) return badProfile()
    const parsedProfile = parsePresenterProfile(body.presenter_profile)
    if (parsedProfile === null) return badProfile()
    if (typeof body.id !== 'string' || !PACK_ID_PATTERN.test(body.id)) return refuse()
    const owned = registryFromEnv(deps.env).find(candidate => candidate.id === body.id)
    if (!owned || owned.erased || owned.owner.userId !== userId) return refuse()
    const nextByPack: Record<string, PresenterProfile> = { [owned.id]: parsedProfile }
    let count = 1
    for (const [packId, existing] of Object.entries(stored.by_pack)) {
      if (packId === owned.id) continue
      if (count >= REGISTRY_MAX_ENTRIES) break
      nextByPack[packId] = existing
      count++
    }
    const nextState: StoredPresenterProfiles = stored.default_profile ? { default_profile: stored.default_profile, by_pack: nextByPack } : { by_pack: nextByPack }
    if (stored.primary_companion_id) nextState.primary_companion_id = stored.primary_companion_id
    let setCookie: string | null = null
    if (deps.profileStore && typeof deps.profileStore.write === 'function') {
      try {
        setCookie = await deps.profileStore.write(userId, nextState)
      } catch {
        return new Response(JSON.stringify({ error: 'Could not save presenter profile' }), { status: 500, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' } })
      }
    }
    return profileResponse(
      {
        companion: { id: owned.id, displayName: owned.displayName, packBaseUrl: owned.packBaseUrl, presenter_profile: parsedProfile },
        presenter_profile: parsedProfile,
        default_presenter_profile: nextState.default_profile ?? neutralProfile(),
      },
      setCookie,
    )
  }
  if (hasDefault) {
    const parsedDefault = parsePresenterProfile(body.default_presenter_profile)
    if (parsedDefault === null) return badProfile()
    const nextState: StoredPresenterProfiles = { default_profile: parsedDefault, by_pack: { ...stored.by_pack } }
    if (stored.primary_companion_id) nextState.primary_companion_id = stored.primary_companion_id
    let setCookie: string | null = null
    if (deps.profileStore && typeof deps.profileStore.write === 'function') {
      try {
        setCookie = await deps.profileStore.write(userId, nextState)
      } catch {
        return new Response(JSON.stringify({ error: 'Could not save presenter profile' }), { status: 500, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' } })
      }
    }
    return profileResponse({ default_presenter_profile: parsedDefault }, setCookie)
  }
  return badProfile()
}

/** GET /api/avatar/pack/<packId>/<path...> -> 302 to a short-lived link for that one file, for the pack's owner only. Order: flag, method, pack id, path (the segments AND the raw URL), session, registry (known, live, owned),
 *  minter. Every way out but the redirect is the one 404. */
export async function handlePack(request: RequestLike, packId: string, segments: string[], deps: PackDeps): Promise<Response> {
  if (!studioMyCompanionsOn(deps.env)) return refuse()
  if (!isReadMethod(request)) return refuse()
  if (typeof packId !== 'string' || !PACK_ID_PATTERN.test(packId)) return refuse()
  const path = packPath(segments)
  if (path === null) return refuse()
  const raw = rawPackPath(request?.url, packId)
  if (raw === null || raw.includes('%') || raw.includes('\\') || raw.includes('//') || raw.includes('..') || raw !== path) return refuse()
  const userId = await sessionUserId(deps)
  if (userId === null) return refuse()
  const entry = registryFromEnv(deps.env).find(candidate => candidate.id === packId)
  if (!entry) {
    if (!deps.mintGenerated) return refuse()
    try {
      const minted = await deps.mintGenerated(userId, packId, path)
      const now = Date.now()
      if (!minted || !Number.isFinite(minted.expiresAt) || minted.expiresAt <= now || minted.expiresAt > now + GENERATED_LINK_TTL_MS) return refuse()
      const link = redirectTarget(minted.url, deps.env, packId, path, true)
      if (link === null) return refuse()
      return new Response(null, { status: 302, headers: { Location: link, 'Cache-Control': 'private, no-store', Vary: 'Cookie', 'Referrer-Policy': 'no-referrer' } })
    } catch {
      return refuse()
    }
  }
  if (entry.erased || entry.owner.userId !== userId) return refuse()
  const ttlSeconds = linkTtl(deps.env)
  let link: string | null = null
  try {
    const minter = typeof deps.minter === 'function' ? deps.minter(deps.env) : deps.minter
    link = redirectTarget(await minter.mint({ owner: entry.owner, packId, path, ttlSeconds }), deps.env, packId, path)
  } catch {
    return refuse()
  }
  if (link === null) return refuse()
  return new Response(null, { status: 302, headers: { Location: link, 'Cache-Control': `private, max-age=${maxAge(ttlSeconds)}`, Vary: 'Cookie', 'Referrer-Policy': 'no-referrer' } })
}
