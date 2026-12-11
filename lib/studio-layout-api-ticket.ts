/**
 * Browser-side Layout REST API viewer-ticket auth (OWNER-G, Row 5 / G-S4).
 *
 * When Layout activates `LAYOUT_AUTH_REQUIRED_ENABLED=true`, browser-side Studio fetches to Layout
 * (`/slides/inventory`, `/api/presentations/{id}`, `/theme/css-variables`, `/derivative-elements`,
 * `PUT /slides`) must carry `X-Layout-Viewer-Ticket: <ticket>` minted via Studio's existing
 * `POST /api/presentations/{id}/viewer-ticket?scope=view|edit` endpoint.
 *
 * Flag `NEXT_PUBLIC_STUDIO_LAYOUT_API_TICKET_ENABLED` (exact string `"true"`, default OFF).
 * - OFF: `fetchLayoutWithTicket` calls `fetch(url, init)` directly with zero extra network calls and zero extra headers;
 *        `getLayoutApiTicketHeaders` returns `{}` immediately.
 * - ON:  mints, caches (TTL with safety margin), and deduplicates in-flight tickets per `(presentationId, scope)`,
 *        attaches `X-Layout-Viewer-Ticket`, invalidates + retries once on Layout `401`, and fails soft (`{}`)
 *        when the ticket endpoint is unavailable / returns 404 (e.g. while Layout auth is still OFF).
 *
 * Import-free and server-safe so any client module or bare VM test harness can load it without extra stubs.
 */

export const LAYOUT_API_TICKET_HEADER = 'X-Layout-Viewer-Ticket'
export const LAYOUT_API_TICKET_TTL_FRACTION = 0.75
export const LAYOUT_API_TICKET_DEFAULT_TTL_SECONDS = 600
export const LAYOUT_API_TICKET_MAX_CACHE_ENTRIES = 200
export const LAYOUT_API_PRESENTATION_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,254}$/

export type LayoutApiTicketScope = 'view' | 'edit'

export interface LayoutApiTicketOptions {
  forceRefresh?: boolean
  fetchImpl?: typeof fetch
  now?: () => number
}

export interface FetchLayoutWithTicketOptions {
  fetchImpl?: typeof fetch
  ticketFetchImpl?: typeof fetch
  now?: () => number
}

interface CachedTicket {
  ticket: string
  expiresAt: number
}

const ticketCache = new Map<string, CachedTicket>()
const inFlightMints = new Map<string, Promise<string | null>>()
const cacheGeneration = new Map<string, number>()

export function isStudioLayoutApiTicketEnabled(): boolean {
  return process.env.NEXT_PUBLIC_STUDIO_LAYOUT_API_TICKET_ENABLED === 'true'
}

export function layoutApiTicketPath(presentationId: string, scope: LayoutApiTicketScope = 'view'): string {
  return `/api/presentations/${encodeURIComponent(presentationId)}/viewer-ticket?scope=${scope}`
}

function cacheKey(presentationId: string, scope: LayoutApiTicketScope): string {
  return `${presentationId}\0${scope}`
}

function bumpGeneration(key: string): number {
  const next = (cacheGeneration.get(key) ?? 0) + 1
  cacheGeneration.set(key, next)
  return next
}

function evictOverflow(): void {
  while (ticketCache.size > LAYOUT_API_TICKET_MAX_CACHE_ENTRIES) {
    const oldest = ticketCache.keys().next().value
    if (oldest === undefined) break
    ticketCache.delete(oldest)
  }
}

export function invalidateLayoutApiTicket(presentationId: string, scope?: LayoutApiTicketScope): void {
  const scopes: readonly LayoutApiTicketScope[] = scope ? [scope] : ['view', 'edit']
  for (const s of scopes) {
    const key = cacheKey(presentationId, s)
    bumpGeneration(key)
    ticketCache.delete(key)
    inFlightMints.delete(key)
  }
}

export function clearLayoutApiTicketCache(): void {
  for (const key of new Set([...ticketCache.keys(), ...inFlightMints.keys(), ...cacheGeneration.keys()])) {
    bumpGeneration(key)
  }
  ticketCache.clear()
  inFlightMints.clear()
}

function computeTtlMs(expiresInSeconds: unknown): number {
  const numeric = typeof expiresInSeconds === 'number' ? expiresInSeconds : Number(expiresInSeconds)
  const seconds = Number.isFinite(numeric) && numeric > 0 ? numeric : LAYOUT_API_TICKET_DEFAULT_TTL_SECONDS
  return Math.max(0, Math.floor(seconds * 1000 * LAYOUT_API_TICKET_TTL_FRACTION))
}

async function mintTicket(
  presentationId: string,
  scope: LayoutApiTicketScope,
  key: string,
  generation: number,
  fetchImpl: typeof fetch,
  now: () => number,
): Promise<string | null> {
  try {
    const response = await fetchImpl(layoutApiTicketPath(presentationId, scope), {
      method: 'POST',
      cache: 'no-store',
      credentials: 'same-origin',
    })
    if (!response || !response.ok) return null
    const body = await response.json().catch(() => null) as { ticket?: unknown; expires_in?: unknown } | null
    if (!body || typeof body.ticket !== 'string' || !body.ticket) return null
    if ((cacheGeneration.get(key) ?? 0) === generation) {
      const ttlMs = computeTtlMs(body.expires_in)
      if (ttlMs > 0) {
        ticketCache.delete(key)
        ticketCache.set(key, { ticket: body.ticket, expiresAt: now() + ttlMs })
        evictOverflow()
      }
    }
    return body.ticket
  } catch {
    return null
  }
}

/**
 * Returns `{ 'X-Layout-Viewer-Ticket': ticket }` when `NEXT_PUBLIC_STUDIO_LAYOUT_API_TICKET_ENABLED === 'true'`
 * and a valid ticket is cached or minted; otherwise `{}` (flag OFF, invalid id, or ticket endpoint unavailable/404).
 */
export async function getLayoutApiTicketHeaders(
  presentationId: string | null | undefined,
  scope: LayoutApiTicketScope = 'view',
  opts?: LayoutApiTicketOptions,
): Promise<Record<string, string>> {
  if (!isStudioLayoutApiTicketEnabled()) return {}
  if (typeof presentationId !== 'string' || !LAYOUT_API_PRESENTATION_ID_PATTERN.test(presentationId)) return {}
  if (scope !== 'view' && scope !== 'edit') return {}

  const now = opts?.now ?? Date.now
  const fetchImpl = opts?.fetchImpl ?? fetch
  const key = cacheKey(presentationId, scope)

  if (opts?.forceRefresh) {
    invalidateLayoutApiTicket(presentationId, scope)
  } else {
    const cached = ticketCache.get(key)
    if (cached) {
      if (cached.expiresAt > now()) {
        return { [LAYOUT_API_TICKET_HEADER]: cached.ticket }
      }
      ticketCache.delete(key)
    }
    const existing = inFlightMints.get(key)
    if (existing) {
      const ticket = await existing
      return ticket ? { [LAYOUT_API_TICKET_HEADER]: ticket } : {}
    }
  }

  const generation = cacheGeneration.get(key) ?? 0
  const promise = mintTicket(presentationId, scope, key, generation, fetchImpl, now).finally(() => {
    if (inFlightMints.get(key) === promise) {
      inFlightMints.delete(key)
    }
  })
  inFlightMints.set(key, promise)
  const ticket = await promise
  return ticket ? { [LAYOUT_API_TICKET_HEADER]: ticket } : {}
}

function mergeInitWithTicketHeader(init: RequestInit | undefined, ticket: string): RequestInit {
  const existing = init?.headers
  let headers: HeadersInit
  if (!existing) {
    headers = { [LAYOUT_API_TICKET_HEADER]: ticket }
  } else if (typeof Headers === 'function' && existing instanceof Headers) {
    const next = new Headers(existing)
    next.set(LAYOUT_API_TICKET_HEADER, ticket)
    headers = next
  } else if (Array.isArray(existing)) {
    const filtered = existing.filter(([k]) => String(k).toLowerCase() !== LAYOUT_API_TICKET_HEADER.toLowerCase())
    filtered.push([LAYOUT_API_TICKET_HEADER, ticket])
    headers = filtered
  } else {
    const next: Record<string, string> = {}
    for (const [k, v] of Object.entries(existing)) {
      if (k.toLowerCase() !== LAYOUT_API_TICKET_HEADER.toLowerCase()) {
        next[k] = v
      }
    }
    next[LAYOUT_API_TICKET_HEADER] = ticket
    headers = next
  }
  return { ...(init ?? {}), headers }
}

/**
 * Browser-side Layout fetch wrapper:
 * - Flag OFF: calls `fetch(url, init)` directly (zero extra calls, zero extra headers, `init` untouched).
 * - Flag ON:  attaches `X-Layout-Viewer-Ticket` (fail-soft when ticket route returns 404/unavailable)
 *             and on Layout `401` invalidates the cached ticket, mints a fresh one, and retries once.
 */
export async function fetchLayoutWithTicket(
  url: string | URL | Request,
  init: RequestInit | undefined,
  presentationId: string | null | undefined,
  scope: LayoutApiTicketScope = 'view',
  opts?: FetchLayoutWithTicketOptions,
): Promise<Response> {
  const doFetch = opts?.fetchImpl ?? fetch
  if (!isStudioLayoutApiTicketEnabled()) {
    return doFetch(url, init)
  }
  if (!presentationId) {
    return doFetch(url, init)
  }

  const ticketFetch = opts?.ticketFetchImpl ?? opts?.fetchImpl ?? fetch
  const ticketHeaders = await getLayoutApiTicketHeaders(presentationId, scope, {
    fetchImpl: ticketFetch,
    now: opts?.now,
  })
  const ticket = ticketHeaders[LAYOUT_API_TICKET_HEADER]
  const firstInit = ticket ? mergeInitWithTicketHeader(init, ticket) : init
  const response = await doFetch(url, firstInit)

  if (response.status !== 401 || init?.signal?.aborted) {
    return response
  }

  invalidateLayoutApiTicket(presentationId, scope)
  const freshHeaders = await getLayoutApiTicketHeaders(presentationId, scope, {
    forceRefresh: true,
    fetchImpl: ticketFetch,
    now: opts?.now,
  })
  const freshTicket = freshHeaders[LAYOUT_API_TICKET_HEADER]
  if (!freshTicket) {
    return response
  }
  return doFetch(url, mergeInitWithTicketHeader(init, freshTicket))
}

/**
 * Returns a drop-in `fetch`-compatible function bound to `(presentationId, scope)` that delegates to
 * `fetchLayoutWithTicket` (flag OFF: passes through directly to `fetch(input, init)`).
 */
export function layoutApiFetchFor(
  presentationId: string | null | undefined,
  scope: LayoutApiTicketScope = 'view',
  opts?: FetchLayoutWithTicketOptions,
): typeof fetch {
  return ((input: RequestInfo | URL, init?: RequestInit) =>
    fetchLayoutWithTicket(input, init, presentationId, scope, opts)) as typeof fetch
}
