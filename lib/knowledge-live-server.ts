/**
 * Server-only handlers for /api/knowledge/** (WP-7, switch NEXT_PUBLIC_STUDIO_KNOWLEDGE_LIVE, default off). Never import from client components.
 * One relay per Researcher /api/v1/knowledge person route (contracts/knowledge-live/v1), plus the per-provider OAuth callback, which does the exchange (there is no browser-facing exchange route).
 * Same rules as the Drive relays (lib/connectors-gdrive-server.ts): the owner is ALWAYS session.user.id (never the body or the query); every Researcher call carries the service key AND the K-06 connector
 * token (sid = "lib:<owner>") that file mints (connectorIdentityHeader: this file adds no mint site), no secret = 503 and no call; no redirect is followed; answers are read up to a cap; only a Researcher 4xx with an allow-listed
 * code keeps its status. Answers go through an explicit allow-list: no token, code, state or provider detail ever reaches the browser. Nothing is logged but fixed words (never a title, a folder name or a code).
 * Off (the build switch): every route answers 404 and nothing is fetched.
 */
import { createHmac, timingSafeEqual } from 'node:crypto'
import { NextResponse, type NextRequest } from 'next/server'
import { requireKgEntitled, kgHeaders } from '@/lib/kg-proxy'
import { requireServiceUrl } from '@/lib/service-url'
import { IdentityUnavailable, connectorIdentityHeader } from '@/lib/connectors-gdrive-server'
import { studioKnowledgeLiveOn } from '@/lib/studio-sections-v2'
import {
  KN_PROVIDERS, isAdminConsentRedirect, isKnProvider, knErrorCode, knLandingUrl, readFolders, readSourceView, readSources, readUsageWire,
  type KnLanding, type KnProvider, type SourceWire,
} from '@/lib/knowledge-live-wire'

const notFound = () => NextResponse.json({ error: 'Not found' }, { status: 404 })
const NO_STORE = { 'Cache-Control': 'no-store' }
const fail = (status: number, error: string, error_code?: string) => NextResponse.json({ error, ...(error_code ? { error_code } : {}) }, { status, headers: NO_STORE })

export const KN_TIMEOUT_MS = 8000
export const KN_EXCHANGE_TIMEOUT_MS = 20000 // the code exchange alone, as the Drive callback (vercel.json gives app/api/**/route.ts 30 s)
export const KN_MAX_BODY_BYTES = 1024 * 1024
export const KN_STATE_COOKIE = 'kn_oauth_state'
export const KN_ADMIN_COOKIE = 'kn_admin'
export const KN_COOKIE_PATH = '/api/knowledge'
const STATE_MAX_AGE_S = 600
const ADMIN_MAX_AGE_S = 7 * 24 * 3600
const MAX_FOLDERS = 50

class UpstreamUnusable extends Error {}

const researcherBase = () => requireServiceUrl('Researcher', [{ name: 'KNOWLEDGE_SERVICE_URL', value: process.env.KNOWLEDGE_SERVICE_URL }], { stripTrailingSlash: true })
const secureCookies = () => (process.env.NEXTAUTH_URL ?? '').startsWith('https://')
const redirectUri = (p: KnProvider): string | null => {
  const base = process.env.NEXTAUTH_URL
  return base ? `${base.replace(/\/+$/, '')}${KN_COOKIE_PATH}/${p}/callback` : null
}

type Gate = { userId: string; error?: undefined } | { userId?: undefined; error: NextResponse }
async function gate(options?: { allowUnapprovedForRemoval?: boolean }): Promise<Gate> {
  if (!studioKnowledgeLiveOn()) return { error: notFound() }
  const g = await requireKgEntitled(options) // the Knowledge page's own plan rule (Pro and above)
  if (g.error) g.error.headers.set('Cache-Control', 'no-store')
  return g
}

type Method = 'GET' | 'POST' | 'PUT'
async function callKnowledge(ownerId: string, method: Method, path: string, o: { body?: Record<string, unknown>; query?: Record<string, string>; timeoutMs?: number } = {}) {
  const identity = connectorIdentityHeader(ownerId) // the owner's own library token (sid "lib:<owner>"), minted by the Drive relays' one reviewed site: this file mints nothing
  const url = new URL(`${researcherBase()}/api/v1/knowledge${path}`)
  for (const [k, v] of Object.entries(o.query ?? {})) url.searchParams.set(k, v)
  return fetch(url.toString(), {
    method, cache: 'no-store', redirect: 'manual', signal: AbortSignal.timeout(o.timeoutMs ?? KN_TIMEOUT_MS),
    headers: kgHeaders({ ...(o.body ? { 'Content-Type': 'application/json' } : {}), ...identity }),
    body: o.body ? JSON.stringify(o.body) : undefined,
  })
}

/** The answer's JSON object, read up to KN_MAX_BODY_BYTES (longer = UpstreamUnusable); not a JSON object: {}. */
async function readCapped(res: Response): Promise<Record<string, unknown>> {
  if (Number(res.headers.get('content-length')) > KN_MAX_BODY_BYTES) throw new UpstreamUnusable('too large')
  const reader = res.body?.getReader()
  if (!reader) return {}
  const chunks: Uint8Array[] = []
  let bytes = 0
  while (true) {
    const chunk = await reader.read()
    if (chunk.done) break
    bytes += chunk.value.byteLength
    if (bytes > KN_MAX_BODY_BYTES) { await reader.cancel().catch(() => {}); throw new UpstreamUnusable('too large') }
    chunks.push(chunk.value)
  }
  try {
    const data: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    return data && typeof data === 'object' && !Array.isArray(data) ? (data as Record<string, unknown>) : {}
  } catch { return {} }
}

/** Relay an answer through `keep` (an allow-list that returns null for a shape it does not know: that is a 502, never a guess). */
async function relay<T>(res: Response, keep: (data: unknown) => T | null, failMsg: string, extra?: (res: NextResponse, view: T) => void): Promise<NextResponse> {
  const redirected = res.status >= 300 && res.status < 400
  const data = redirected ? {} : await readCapped(res)
  if (!res.ok) {
    const code = redirected ? null : knErrorCode(data.detail)
    return fail(code && res.status >= 400 && res.status < 500 ? res.status : 502, failMsg, code ?? undefined)
  }
  const view = keep(data)
  if (view === null) return fail(502, failMsg)
  const out = NextResponse.json(view, { headers: NO_STORE })
  extra?.(out, view)
  return out
}

async function guarded(failMsg: string, fn: () => Promise<NextResponse>): Promise<NextResponse> {
  try { return await fn() } catch (e) {
    if (e instanceof IdentityUnavailable) return fail(503, 'Your sources are not set up on this server yet.')
    if ((e as { name?: unknown } | null)?.name === 'TimeoutError') return fail(504, failMsg)
    return fail(502, failMsg)
  }
}

const unknownProvider = () => fail(404, 'Unknown source.', 'KNOWLEDGE_PROVIDER_UNKNOWN')

// ---- "waiting for your company" (status admin) when the provider's redirect carried the error and no code
// Researcher can only record `admin` from an exchange that raised it, and a redirect with an error has no code to exchange, so the callback keeps the state itself, in a signed cookie bound to the owner
// (no owner id inside it). The sources relay adds the waiting provider to Researcher's list until the person connects or disconnects it. Researcher's own `admin` row, when it has one, always wins.
const b64url = (b: Buffer | string) => Buffer.from(b).toString('base64url')
const adminMac = (secret: string, ownerId: string, payload: string) => b64url(createHmac('sha256', secret).update(`kn-admin|${ownerId}|${payload}`).digest())
export function readAdminOverlay(secret: string, ownerId: string, cookie: string | undefined | null, now = Date.now()): KnProvider[] {
  if (!secret || !cookie) return []
  const [payload, mac] = cookie.split('.')
  if (!payload || !mac) return []
  const want = adminMac(secret, ownerId, payload)
  if (want.length !== mac.length || !timingSafeEqual(Buffer.from(want), Buffer.from(mac))) return []
  try {
    const v = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { p?: unknown; e?: unknown }
    if (typeof v.e !== 'number' || v.e < now || !Array.isArray(v.p)) return []
    return KN_PROVIDERS.filter(p => (v.p as unknown[]).includes(p))
  } catch { return [] }
}
export function adminOverlayCookie(secret: string, ownerId: string, providers: readonly KnProvider[], now = Date.now()): string {
  const payload = b64url(JSON.stringify({ p: KN_PROVIDERS.filter(p => providers.includes(p)), e: now + ADMIN_MAX_AGE_S * 1000 }))
  return `${payload}.${adminMac(secret, ownerId, payload)}`
}
const stateSecret = () => process.env.NEXTAUTH_SECRET ?? ''
function setOverlay(res: NextResponse, ownerId: string, providers: readonly KnProvider[]) {
  const secret = stateSecret()
  const opts = { httpOnly: true, secure: secureCookies(), sameSite: 'lax' as const, path: KN_COOKIE_PATH }
  if (!providers.length || !secret) res.cookies.set(KN_ADMIN_COOKIE, '', { ...opts, maxAge: 0 })
  else res.cookies.set(KN_ADMIN_COOKIE, adminOverlayCookie(secret, ownerId, providers), { ...opts, maxAge: ADMIN_MAX_AGE_S })
}
const overlayOf = (req: Pick<NextRequest, 'cookies'>, ownerId: string) => readAdminOverlay(stateSecret(), ownerId, req.cookies.get(KN_ADMIN_COOKIE)?.value)

// ---- relays
export async function handleSources(req: NextRequest): Promise<NextResponse> {
  const g = await gate(); if (g.error) return g.error
  const msg = 'Your sources could not be loaded. Please try again.'
  const waiting = overlayOf(req, g.userId)
  return guarded(msg, async () => {
    let still: KnProvider[] = [] // the waiting providers Researcher does not list (yet): they stay in the cookie and in the answer; one it now lists drops out of the cookie
    return relay(await callKnowledge(g.userId, 'GET', '/sources', { query: { owner_id: g.userId } }), d => {
      const view = readSources(d)
      if (!view) return null
      const listed = new Set(view.sources.map(s => s.provider))
      still = waiting.filter(p => !listed.has(p))
      if (!still.length) return view
      const added = still.map((provider): SourceWire => ({ provider, status: 'admin', scope: { kind: 'all' }, account_label: null }))
      return { ...view, sources: [...view.sources, ...added].sort((a, b) => KN_PROVIDERS.indexOf(a.provider) - KN_PROVIDERS.indexOf(b.provider)) }
    }, msg, out => { if (still.length !== waiting.length) setOverlay(out, g.userId, still) })
  })
}

export async function handleStart(p: string): Promise<NextResponse> {
  const g = await gate(); if (g.error) return g.error
  if (!isKnProvider(p)) return unknownProvider()
  const uri = redirectUri(p)
  const msg = 'Could not start the sign-in. Please try again.'
  if (!uri) return fail(503, 'Your sources are not set up on this server yet.')
  return guarded(msg, async () => {
    const res = await callKnowledge(g.userId, 'POST', `/sources/${p}/start`, { body: { owner_id: g.userId, redirect_uri: uri } })
    const redirected = res.status >= 300 && res.status < 400
    const data = redirected ? {} : await readCapped(res)
    if (!res.ok) {
      const code = redirected ? null : knErrorCode(data.detail)
      const words = code === 'KNOWLEDGE_PROVIDER_UNAVAILABLE' ? 'This sign-in is not set up yet.' : msg
      return fail(code && res.status >= 400 && res.status < 500 ? res.status : 502, words, code ?? undefined)
    }
    const authUrl = typeof data.auth_url === 'string' ? data.auth_url : '', state = typeof data.state === 'string' ? data.state : ''
    let ok = false
    try { const u = new URL(authUrl); ok = u.protocol === 'https:' || (u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1')) } catch { ok = false }
    if (!ok || !state || state.length > 512) return fail(502, msg)
    const out = NextResponse.json({ auth_url: authUrl }, { headers: NO_STORE }) // the state travels only in the provider's redirect and this cookie
    out.cookies.set(KN_STATE_COOKIE, state, { httpOnly: true, secure: secureCookies(), sameSite: 'lax', path: KN_COOKIE_PATH, maxAge: STATE_MAX_AGE_S })
    return out
  })
}

const sameState = (a: string | null | undefined, b: string | null | undefined) => !!a && !!b && a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b))

export async function handleCallback(p: string, req: NextRequest): Promise<NextResponse> {
  const g = await gate(); if (g.error) return g.error
  if (!isKnProvider(p)) return unknownProvider()
  const url = new URL(req.url)
  const q = url.searchParams
  const cookieState = req.cookies.get(KN_STATE_COOKIE)?.value
  const waiting = overlayOf(req, g.userId)
  const back = (landing: KnLanding, providers?: readonly KnProvider[]) => {
    const res = NextResponse.redirect(new URL(knLandingUrl(landing, p), url.origin))
    res.cookies.set(KN_STATE_COOKIE, '', { httpOnly: true, secure: secureCookies(), sameSite: 'lax', path: KN_COOKIE_PATH, maxAge: 0 })
    if (providers) setOverlay(res, g.userId, providers)
    return res
  }
  const stateOk = sameState(cookieState, q.get('state'))
  if (q.get('error')) {
    // the provider sent the person back with an error and no code: nothing is exchanged. An administrator-consent error is "waiting for your company"; anything else is a cancel.
    if (isAdminConsentRedirect(q.get('error'), q.get('error_description'))) return stateOk ? back('admin', [...waiting.filter(x => x !== p), p]) : back('invalid')
    return back('cancelled')
  }
  const code = q.get('code'), state = q.get('state'), uri = redirectUri(p)
  if (!stateOk || !code || !state || !uri) return back('invalid')
  try {
    const res = await callKnowledge(g.userId, 'POST', `/sources/${p}/exchange`, { body: { owner_id: g.userId, code, state, redirect_uri: uri }, timeoutMs: KN_EXCHANGE_TIMEOUT_MS })
    if (!res.ok) {
      const detail = knErrorCode((await readCapped(res).catch((): Record<string, unknown> => ({}))).detail)
      return back(detail === 'KNOWLEDGE_STATE_INVALID' ? 'invalid' : 'failed') // the body (and anything in it) is never forwarded
    }
    const data = await readCapped(res)
    const rest = waiting.filter(x => x !== p)
    return data.status === 'admin' ? back('admin', [...rest, p]) : back('connected', rest)
  } catch {
    console.error('[knowledge] exchange failed')
    return back('failed')
  }
}

export async function handleFolders(p: string, req: NextRequest): Promise<NextResponse> {
  const g = await gate(); if (g.error) return g.error
  if (!isKnProvider(p)) return unknownProvider()
  const parent = new URL(req.url).searchParams.get('parent')
  if (parent !== null && (parent.length < 1 || parent.length > 256 || /[\u0000-\u001f\u007f]/.test(parent))) return fail(400, 'That folder is not valid.')
  const msg = 'Your folders could not be loaded. Please try again.'
  return guarded(msg, async () => relay(await callKnowledge(g.userId, 'GET', `/sources/${p}/folders`, { query: { owner_id: g.userId, ...(parent ? { parent } : {}) } }),
    d => { const f = readFolders(d); return f ? { folders: f } : null }, msg))
}

/** PUT body from the page: {kind: "all"} or {kind: "folders", folder_ids, folder_names} (same order, 1 to 50, no repeats). Anything else: null. */
export function readScopeBody(body: unknown): { kind: 'all' } | { kind: 'folders'; folder_ids: string[]; folder_names: string[] } | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null
  const b = body as Record<string, unknown>
  if (b.kind === 'all') return { kind: 'all' }
  if (b.kind !== 'folders' || !Array.isArray(b.folder_ids) || !Array.isArray(b.folder_names)) return null
  const ids = b.folder_ids, names = b.folder_names
  if (ids.length < 1 || ids.length > MAX_FOLDERS || names.length !== ids.length || new Set(ids).size !== ids.length) return null
  if (!ids.every(i => typeof i === 'string' && i.length >= 1 && i.length <= 256) || !names.every(n => typeof n === 'string' && n.length <= 256)) return null
  return { kind: 'folders', folder_ids: ids as string[], folder_names: names as string[] }
}

export async function handleScope(p: string, req: Request): Promise<NextResponse> {
  const g = await gate(); if (g.error) return g.error
  if (!isKnProvider(p)) return unknownProvider()
  const scope = readScopeBody(await req.json().catch(() => null))
  if (!scope) return fail(400, 'Please choose the whole drive, or between 1 and 50 folders.')
  const msg = 'Could not save where Deckster may look. Please try again.'
  return guarded(msg, async () => relay(await callKnowledge(g.userId, 'PUT', `/sources/${p}/scope`, { body: { owner_id: g.userId, ...scope } }), readSourceView, msg))
}

export async function handleStatus(p: string, which: 'pause' | 'resume'): Promise<NextResponse> {
  const g = await gate(which === 'pause' ? { allowUnapprovedForRemoval: true } : undefined); if (g.error) return g.error
  if (!isKnProvider(p)) return unknownProvider()
  const msg = which === 'pause' ? 'Could not pause this source. Please try again.' : 'Could not start this source again. Please try again.'
  return guarded(msg, async () => relay(await callKnowledge(g.userId, 'POST', `/sources/${p}/${which}`, { body: { owner_id: g.userId } }), readSourceView, msg))
}

const disconnectView = (d: unknown) => (d && typeof d === 'object' && (d as Record<string, unknown>).disconnected === true ? { disconnected: true as const, stored_documents: 0 as const } : null)

export async function handleDisconnect(p: string, req: NextRequest): Promise<NextResponse> {
  const g = await gate({ allowUnapprovedForRemoval: true }); if (g.error) return g.error
  if (!isKnProvider(p)) return unknownProvider()
  const msg = 'Could not disconnect this source. Please try again.'
  const waiting = overlayOf(req, g.userId)
  return guarded(msg, async () => relay(await callKnowledge(g.userId, 'POST', `/sources/${p}/disconnect`, { body: { owner_id: g.userId } }), disconnectView, msg,
    out => { if (waiting.includes(p)) setOverlay(out, g.userId, waiting.filter(x => x !== p)) }))
}

export async function handleDisconnectAll(): Promise<NextResponse> {
  const g = await gate({ allowUnapprovedForRemoval: true }); if (g.error) return g.error
  const msg = 'Could not disconnect your sources. Please try again.'
  return guarded(msg, async () => relay(await callKnowledge(g.userId, 'POST', '/sources/disconnect-all', { body: { owner_id: g.userId } }), disconnectView, msg, out => setOverlay(out, g.userId, [])))
}

export async function handleSettings(req: Request): Promise<NextResponse> {
  const g = await gate(); if (g.error) return g.error
  const body = (await req.json().catch(() => null)) as { docs_on?: unknown } | null
  if (typeof body?.docs_on !== 'boolean') return fail(400, 'Please say whether to search your documents.')
  const msg = 'Could not save this choice. Please try again.'
  return guarded(msg, async () => relay(await callKnowledge(g.userId, 'PUT', '/settings', { body: { owner_id: g.userId, docs_on: body.docs_on } }),
    d => (d && typeof d === 'object' && typeof (d as Record<string, unknown>).docs_on === 'boolean' ? { docs_on: (d as Record<string, unknown>).docs_on as boolean } : null), msg))
}

export async function handleUsage(req: Request): Promise<NextResponse> {
  const g = await gate(); if (g.error) return g.error
  const month = new URL(req.url).searchParams.get('month')
  if (month !== null && !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return fail(400, 'That month is not valid.')
  const msg = 'Your counts could not be loaded. Please try again.'
  return guarded(msg, async () => relay(await callKnowledge(g.userId, 'GET', '/usage', { query: { owner_id: g.userId, ...(month ? { month } : {}) } }), readUsageWire, msg))
}
