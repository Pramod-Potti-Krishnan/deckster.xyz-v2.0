import { getServerSession } from 'next-auth'
import { NextResponse } from 'next/server'
import { authOptions } from '@/lib/auth-options'

export const dynamic = 'force-dynamic'

// Piece 080 (E17-4): Surface failures without collecting chat or slide content.
// Server switch STUDIO_FAILURE_REPORTS_ENABLED (exact "true", default off).
// Off: returns 404 before reading auth, body, logs, or forwarding.
// On: requires authenticated session (401), accepts ONLY fixed codes 'render_failure' or 'job_timeout' (400 otherwise),
// enforces 1 report per session per minute (429), logs ONLY { code, environment, releaseVersion },
// relays a fixed A7 report under report scope with a 1s AbortController timeout ONLY for 'job_timeout'
// (no-op cleanly if destination unconfigured; never labels an ordinary exception a bypass), and returns 204.

export const STUDIO_FAILURE_REPORTS_SERVER_FLAG = 'STUDIO_FAILURE_REPORTS_ENABLED' as const
const ALLOWED_CODES = new Set(['render_failure', 'job_timeout'] as const)
type AllowedCode = 'render_failure' | 'job_timeout'

const MAX_BODY_BYTES = 256
const RATE_LIMIT_WINDOW_MS = 60_000
const MAX_RATE_LIMIT_ENTRIES = 10_000
const ROUTER_RELAY_TIMEOUT_MS = 1_000
const SAFE_ENV_RE = /^[a-z0-9_-]{1,32}$/
const SAFE_RELEASE_RE = /^[A-Za-z0-9._-]{1,40}$/
const SAFE_KEY_RE = /^[\x21-\x7e]{8,512}$/

const A7_FIXED_REPORT = Object.freeze({
  signal: 'A7',
  service: 'studio',
  summary: 'Studio reported an overdue Director job.',
  level: 'P2',
})

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' } as const

// In-memory per-session rate-limit table: sessionKey -> lastAcceptedTimestampMs.
// Keys are never logged or forwarded.
const lastAcceptedBySession = new Map<string, number>()

function isFailureReportsServerOn(): boolean {
  try {
    return process.env.STUDIO_FAILURE_REPORTS_ENABLED === 'true'
  } catch {
    return false
  }
}

function sanitizeEnvironment(): string {
  const raw = (process.env.VERCEL_ENV || process.env.NODE_ENV || '').trim().toLowerCase()
  return SAFE_ENV_RE.test(raw) ? raw : 'unknown'
}

function sanitizeReleaseVersion(): string {
  const raw = (
    process.env.VERCEL_GIT_COMMIT_SHA ||
    process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA ||
    process.env.NEXT_PUBLIC_BUILD_SHA ||
    ''
  ).trim()
  return SAFE_RELEASE_RE.test(raw) ? raw : 'unknown'
}

function parseRouterBaseUrl(raw: string | undefined): string | null {
  const trimmed = (raw ?? '').trim()
  if (!trimmed) return null
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
    if (parsed.username || parsed.password) return null
    const base = `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, '').replace(/\/v1$/, '')
    return base || null
  } catch {
    return null
  }
}

function checkAndRecordRateLimit(sessionKey: string, nowMs: number): boolean {
  const prev = lastAcceptedBySession.get(sessionKey)
  if (prev !== undefined && nowMs - prev < RATE_LIMIT_WINDOW_MS) {
    return false
  }
  if (lastAcceptedBySession.size >= MAX_RATE_LIMIT_ENTRIES) {
    for (const [k, ts] of lastAcceptedBySession.entries()) {
      if (nowMs - ts >= RATE_LIMIT_WINDOW_MS) {
        lastAcceptedBySession.delete(k)
      }
    }
    if (lastAcceptedBySession.size >= MAX_RATE_LIMIT_ENTRIES) {
      const oldest = lastAcceptedBySession.keys().next().value
      if (oldest !== undefined) lastAcceptedBySession.delete(oldest)
    }
  }
  lastAcceptedBySession.set(sessionKey, nowMs)
  return true
}

function parseAllowedCode(raw: string): AllowedCode | null {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return null
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return null
  }
  const keys = Object.keys(parsed as Record<string, unknown>)
  if (keys.length !== 1 || keys[0] !== 'code') {
    return null
  }
  const code = (parsed as Record<string, unknown>).code
  if (typeof code !== 'string' || !ALLOWED_CODES.has(code as AllowedCode)) {
    return null
  }
  return code as AllowedCode
}

async function relayJobTimeoutA7(): Promise<void> {
  const routerBase = parseRouterBaseUrl(process.env.MODEL_ROUTER_URL)
  const reportKey = (process.env.MODEL_ROUTER_ALERTS_REPORT_KEY ?? '').trim()
  if (!routerBase || !SAFE_KEY_RE.test(reportKey)) {
    // Destination unconfigured: clean no-op without logging credentials or URLs.
    return
  }
  const controller = new AbortController()
  const timer = setTimeout(() => {
    controller.abort()
  }, ROUTER_RELAY_TIMEOUT_MS)
  try {
    await fetch(`${routerBase}/v1/alerts/report`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${reportKey}`,
      },
      body: JSON.stringify(A7_FIXED_REPORT),
      signal: controller.signal,
    })
  } catch {
    // Best-effort 1s bounded relay; never surface relay failures or secrets to logs or clients.
  } finally {
    clearTimeout(timer)
  }
}

export async function POST(request: Request) {
  if (!isFailureReportsServerOn()) {
    return NextResponse.json({ error: 'Not found' }, { status: 404, headers: NO_STORE_HEADERS })
  }

  const session = await getServerSession(authOptions)
  const sessionKey =
    (typeof session?.user?.id === 'string' && session.user.id.trim()) ||
    (typeof session?.user?.email === 'string' && session.user.email.trim()) ||
    ''
  if (!sessionKey) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: NO_STORE_HEADERS })
  }

  const declared = Number(request.headers.get('content-length') ?? '0')
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
    return NextResponse.json({ error: 'invalid_failure_code' }, { status: 400, headers: NO_STORE_HEADERS })
  }

  let rawBody = ''
  try {
    rawBody = await request.text()
  } catch {
    return NextResponse.json({ error: 'invalid_failure_code' }, { status: 400, headers: NO_STORE_HEADERS })
  }
  if (Buffer.byteLength(rawBody, 'utf8') > MAX_BODY_BYTES) {
    return NextResponse.json({ error: 'invalid_failure_code' }, { status: 400, headers: NO_STORE_HEADERS })
  }

  const code = parseAllowedCode(rawBody)
  if (!code) {
    return NextResponse.json({ error: 'invalid_failure_code' }, { status: 400, headers: NO_STORE_HEADERS })
  }

  const nowMs = Date.now()
  if (!checkAndRecordRateLimit(sessionKey, nowMs)) {
    return new NextResponse(null, {
      status: 429,
      headers: {
        ...NO_STORE_HEADERS,
        'Retry-After': '60',
      },
    })
  }

  const environment = sanitizeEnvironment()
  const releaseVersion = sanitizeReleaseVersion()
  console.info(JSON.stringify({ code, environment, releaseVersion }))

  if (code === 'job_timeout') {
    await relayJobTimeoutA7()
  }

  return new NextResponse(null, { status: 204, headers: NO_STORE_HEADERS })
}
