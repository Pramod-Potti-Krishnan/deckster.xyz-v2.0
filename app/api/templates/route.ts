import { requireServiceUrl, ServiceUrlConfigError } from '@/lib/service-url'
import { directorRestSignRefusalBody, requireDirectorRestSignHeaders } from '@/lib/studio-director-rest-sign' // DIRECTOR-REST-SIGN
import { resolveDirectorUserId } from '@/lib/studio-director-rest-sign'
import { directorEmailFallbackRead, missOnEmpty } from '@/lib/studio-director-email-fallback' // DUAL-LOOKUP
import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { requireApprovedUser } from '@/lib/api-hardening'

/**
 * Template Builder proxy → Director CRUD (TEMPLATE_PLAN.md §5 C2).
 *
 * Storage lives in Director's Supabase (template_configs); this is a thin
 * authenticated proxy. The Director user_id MUST match the one the builder uses
 * on the Director WebSocket connect — the WS hook uses `user?.id || user?.email`
 * (use-deckster-websocket-v2.ts), so we derive the same here server-side.
 *
 * DIRECTOR_API_URL points at the Director HTTP host (local UAT: http://localhost:8000).
 */
function directorBaseUrl(): string {
  return requireServiceUrl('Director', [{ name: 'DIRECTOR_API_URL', value: process.env.DIRECTOR_API_URL }])
}

async function resolveUserId(): Promise<string | null> {
  const session = await getServerSession(authOptions);
  const uid = (session?.user as { id?: string } | undefined)?.id || session?.user?.email;
  return resolveDirectorUserId(uid);
}

// GET /api/templates → the user's saved templates (picker list)
export async function GET() {
  const userId = await resolveUserId();
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const signed = await requireDirectorRestSignHeaders(userId, 'GET', { path: `/api/users/${encodeURIComponent(userId)}/templates` })
    if (!signed.ok) return NextResponse.json(directorRestSignRefusalBody(signed), { status: signed.status })
    const r = await fetch(
      `${directorBaseUrl()}/api/users/${encodeURIComponent(userId)}/templates`,
      { cache: 'no-store', headers: signed.headers }, // DIRECTOR-REST-SIGN
    );
    const legacy = await directorEmailFallbackRead(r, userId, (id, headers) => fetch(`${directorBaseUrl()}/api/users/${encodeURIComponent(id)}/templates`, { cache: 'no-store', headers }), missOnEmpty('templates')) // DUAL-LOOKUP
    if (legacy) return NextResponse.json(await legacy.json(), { status: legacy.status }) // DUAL-LOOKUP
    const body = await r.json();
    return NextResponse.json(body, { status: r.status });
  } catch (error) {
    if (error instanceof ServiceUrlConfigError) return NextResponse.json({ error: error.message, code: error.code }, { status: 503 })
    return NextResponse.json(
      { error: 'director_unreachable', templates: [], count: 0 },
      { status: 502 },
    );
  }
}

// POST /api/templates → save the agreed deck as a template ({name, source_session_id})
export async function POST(req: NextRequest) {
  // STUDIO_API_HARDENING_V1_ENABLED (server, default off): approved users only, read from the DB. Off, this returns null and nothing changes.
  const notApproved = await requireApprovedUser()
  if (notApproved) return notApproved
  const userId = await resolveUserId();
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (process.env.NEXT_PUBLIC_STUDIO_TEMPLATE_GUARD_V1 === 'true') {
    return NextResponse.json(
      {
        error: 'Saving a deck as a template is unavailable.',
        code: 'TEMPLATE_SAVE_CLOSED',
        detail: {
          code: 'TEMPLATE_SAVE_CLOSED',
          message: 'Saving a deck as a template is unavailable.',
        },
      },
      { status: 403, headers: { 'Cache-Control': 'no-store' } },
    );
  }
  let payload: unknown;
  try {
    payload = await req.json();
  } catch {
    return NextResponse.json({ error: 'invalid json' }, { status: 400 });
  }
  try {
    const signed = await requireDirectorRestSignHeaders(userId, 'POST', { path: `/api/users/${encodeURIComponent(userId)}/templates` })
    if (!signed.ok) return NextResponse.json(directorRestSignRefusalBody(signed), { status: signed.status })
    const r = await fetch(
      `${directorBaseUrl()}/api/users/${encodeURIComponent(userId)}/templates`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...signed.headers }, // DIRECTOR-REST-SIGN
        body: JSON.stringify(payload),
      },
    );
    const body = await r.json();
    return NextResponse.json(body, { status: r.status });
  } catch (error) {
    if (error instanceof ServiceUrlConfigError) return NextResponse.json({ error: error.message, code: error.code }, { status: 503 })
    return NextResponse.json({ error: 'director_unreachable' }, { status: 502 });
  }
}
