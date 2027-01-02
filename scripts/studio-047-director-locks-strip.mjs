// Strict exact-once strip helper for Piece 047 ("Turn on Director checks only after Studio signs", Studio half).
// Restores every modified file in Piece 047 back to its verified Piece 046 base (da118b13dc51fd54a062876600ae24bcb30d7c55) byte-for-byte.
// Pure in-memory string transform: zero disk I/O, zero git subprocesses, fail-closed on drift or duplicate hunks.

export const PIECE_047_BASE_COMMIT = "da118b13dc51fd54a062876600ae24bcb30d7c55"

const PIECE_047_HUNKS = {
  "app/api/director/sessions/[sourceSessionId]/handoff/route.ts": [
    [
      "import { requireServiceUrl, ServiceUrlConfigError } from '@/lib/service-url'\nimport { directorRestSignRefusalBody, requireDirectorRestSignHeaders } from '@/lib/studio-director-rest-sign' // DIRECTOR-REST-SIGN\nimport { resolveDirectorUserId } from '@/lib/studio-director-rest-sign'\nimport { NextRequest, NextResponse } from 'next/server'\n",
      "import { requireServiceUrl, ServiceUrlConfigError } from '@/lib/service-url'\nimport { directorRestSignHeaders } from '@/lib/studio-director-rest-sign' // DIRECTOR-REST-SIGN\nimport { resolveDirectorUserId } from '@/lib/studio-director-rest-sign'\nimport { NextRequest, NextResponse } from 'next/server'\n",
      "import { directorRestSignRefusalBody, requireDirectorRestSignHeaders } from '@/lib/studio-director-rest-sign' // DIRECTOR-REST-SIGN"
    ],
    [
      "\n  try {\n    const signed = await requireDirectorRestSignHeaders(userId, 'POST', { path: `/api/sessions/${encodeURIComponent(sourceSessionId)}/handoff` })\n    if (!signed.ok) return NextResponse.json(directorRestSignRefusalBody(signed), { status: signed.status })\n    const response = await fetch(\n      `${directorBaseUrl()}/api/sessions/${encodeURIComponent(sourceSessionId)}/handoff`,\n      {\n        method: 'POST',\n        headers: { 'Content-Type': 'application/json', ...signed.headers }, // DIRECTOR-REST-SIGN\n        body: JSON.stringify(payload),\n        cache: 'no-store',\n",
      "\n  try {\n    const response = await fetch(\n      `${directorBaseUrl()}/api/sessions/${encodeURIComponent(sourceSessionId)}/handoff`,\n      {\n        method: 'POST',\n        headers: { 'Content-Type': 'application/json', ...(await directorRestSignHeaders(userId, 'POST', { path: `/api/sessions/${encodeURIComponent(sourceSessionId)}/handoff` })) }, // DIRECTOR-REST-SIGN\n        body: JSON.stringify(payload),\n        cache: 'no-store',\n",
      "const signed = await requireDirectorRestSignHeaders(userId, 'POST', { path: `/api/sessions/${encodeURIComponent(sourceSessionId)}/handoff` })"
    ]
  ],
  "app/api/director/sessions/[sourceSessionId]/library/route.ts": [
    [
      "import { prisma } from '@/lib/prisma'\nimport { requireServiceUrl, ServiceUrlConfigError } from '@/lib/service-url'\nimport { dbVerifiedSessionUserId, directorRestSignRefusalBody, isStudioDirectorRestSignAllEnabled, requireDirectorRestSignHeaders } from '@/lib/studio-director-rest-sign'\nimport { directorEmailFallbackRead, missOnForbiddenOrNotFound } from '@/lib/studio-director-email-fallback' // DUAL-LOOKUP\n\n",
      "import { prisma } from '@/lib/prisma'\nimport { requireServiceUrl, ServiceUrlConfigError } from '@/lib/service-url'\nimport { dbVerifiedSessionUserId, directorRestSignHeaders, isStudioDirectorRestSignAllEnabled } from '@/lib/studio-director-rest-sign'\nimport { directorEmailFallbackRead, missOnForbiddenOrNotFound } from '@/lib/studio-director-email-fallback' // DUAL-LOOKUP\n\n",
      "import { dbVerifiedSessionUserId, directorRestSignRefusalBody, isStudioDirectorRestSignAllEnabled, requireDirectorRestSignHeaders } from '@/lib/studio-director-rest-sign'"
    ],
    [
      "\n  try {\n    const libraryPath = `/sessions/${encodeURIComponent(sessionId)}/library`\n    const signed = await requireDirectorRestSignHeaders(userId, 'GET', { path: libraryPath })\n    if (!signed.ok) return NextResponse.json(directorRestSignRefusalBody(signed), { status: signed.status, headers: NO_STORE })\n    const base = requireServiceUrl('Director', [{ name: 'DIRECTOR_API_URL', value: process.env.DIRECTOR_API_URL }]).replace(/\\/$/, '')\n    const upstream = await fetch(`${base}${libraryPath}`, {\n      cache: 'no-store',\n      headers: signed.headers,\n    })\n    const legacy = await directorEmailFallbackRead(upstream, userId, (_id, headers) => fetch(`${base}/sessions/${encodeURIComponent(sessionId)}/library`, { cache: 'no-store', headers }), missOnForbiddenOrNotFound) // DUAL-LOOKUP\n",
      "\n  try {\n    const base = requireServiceUrl('Director', [{ name: 'DIRECTOR_API_URL', value: process.env.DIRECTOR_API_URL }]).replace(/\\/$/, '')\n    const upstream = await fetch(`${base}/sessions/${encodeURIComponent(sessionId)}/library`, {\n      cache: 'no-store',\n      headers: await directorRestSignHeaders(userId, 'GET'),\n    })\n    const legacy = await directorEmailFallbackRead(upstream, userId, (_id, headers) => fetch(`${base}/sessions/${encodeURIComponent(sessionId)}/library`, { cache: 'no-store', headers }), missOnForbiddenOrNotFound) // DUAL-LOOKUP\n",
      "const libraryPath = `/sessions/${encodeURIComponent(sessionId)}/library`"
    ]
  ],
  "app/api/director/ws-token/route.ts": [
    [
      "import { mintResearcherSessionToken, researcherSessionTokenSecret } from '@/lib/researcher-session-token' // D16-OWNER-PROOF\nimport { isStudioDirectorRestSignAllEnabled, requireDbVerifiedSessionUserId } from '@/lib/studio-director-rest-sign'\n\nexport const runtime = 'nodejs'\n",
      "import { mintResearcherSessionToken, researcherSessionTokenSecret } from '@/lib/researcher-session-token' // D16-OWNER-PROOF\n\nexport const runtime = 'nodejs'\n",
      "import { isStudioDirectorRestSignAllEnabled, requireDbVerifiedSessionUserId } from '@/lib/studio-director-rest-sign'"
    ],
    [
      "  if (notApproved) return notApproved\n  const session = await getServerSession(authOptions)\n  const signedMode = isStudioDirectorRestSignAllEnabled()\n  let verifiedUserId: string | null = null\n  if (signedMode) {\n    const verified = await requireDbVerifiedSessionUserId({\n      sessionUser: async () => session?.user as { id?: string | null; email?: string | null } | undefined,\n    })\n    if (!verified.ok) {\n      return NextResponse.json(\n        { error: verified.status === 401 ? 'Unauthorized' : 'Could not verify account identity' },\n        { status: verified.status },\n      )\n    }\n    verifiedUserId = verified.userId\n  } else if (!session?.user?.id) {\n    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })\n  }\n  const userId = verifiedUserId ?? session!.user.id\n\n  const sessionId = request.nextUrl.searchParams.get('session_id')?.trim()\n",
      "  if (notApproved) return notApproved\n  const session = await getServerSession(authOptions)\n  if (!session?.user?.id) {\n    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })\n  }\n\n  const sessionId = request.nextUrl.searchParams.get('session_id')?.trim()\n",
      "const signedMode = isStudioDirectorRestSignAllEnabled()"
    ],
    [
      "  const secret = process.env.DIRECTOR_WS_AUTH_SECRET\n  if (!secret) {\n    if (signedMode) {\n      return NextResponse.json(\n        { error: 'Director authentication unavailable', code: 'director_signing_unavailable' },\n        { status: 503 },\n      )\n    }\n    // Legacy environments keep working while KG is disabled. Director fails\n    // closed if KG_ENABLED=true without this same secret configured.\n",
      "  const secret = process.env.DIRECTOR_WS_AUTH_SECRET\n  if (!secret) {\n    // Legacy environments keep working while KG is disabled. Director fails\n    // closed if KG_ENABLED=true without this same secret configured.\n",
      "if (signedMode) {"
    ],
    [
      "      select: { userId: true, status: true },\n    })\n    canMintResearcherProof = Boolean(existingSession && existingSession.userId === userId && existingSession.status !== 'deleted') // D16-OWNER-PROOF\n    if (existingSession && existingSession.userId !== userId) {\n      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })\n    }\n",
      "      select: { userId: true, status: true },\n    })\n    canMintResearcherProof = Boolean(existingSession && existingSession.userId === session.user.id && existingSession.status !== 'deleted') // D16-OWNER-PROOF\n    if (existingSession && existingSession.userId !== session.user.id) {\n      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })\n    }\n",
      "canMintResearcherProof = Boolean(existingSession && existingSession.userId === userId && existingSession.status !== 'deleted') // D16-OWNER-PROOF"
    ],
    [
      "    const [dbUser, subscription] = await Promise.all([\n      prisma.user.findUnique({\n        where: { id: userId },\n        select: { tier: true },\n      }),\n      getUserSubscription(userId),\n    ])\n    kgEntitled = isKgEntitled(dbUser?.tier, subscription)\n",
      "    const [dbUser, subscription] = await Promise.all([\n      prisma.user.findUnique({\n        where: { id: session.user.id },\n        select: { tier: true },\n      }),\n      getUserSubscription(session.user.id),\n    ])\n    kgEntitled = isKgEntitled(dbUser?.tier, subscription)\n",
      "where: { id: userId },"
    ],
    [
      "  // client-writable and are never read for it. A lookup failure never fails\n  // the mint: it becomes ok:null and Director decides whether to retry.\n  const bq = isWsBqClaimEnabled()\n    ? await (verifiedUserId ? mintBuildQuotaClaim(verifiedUserId) : mintBuildQuotaClaim(session!.user.id))\n    : null\n\n  const now = Math.floor(Date.now() / 1000)\n  const payload = base64UrlJson({\n    sub: userId,\n    sid: sessionId,\n    iat: now,\n",
      "  // client-writable and are never read for it. A lookup failure never fails\n  // the mint: it becomes ok:null and Director decides whether to retry.\n  const bq = isWsBqClaimEnabled() ? await mintBuildQuotaClaim(session.user.id) : null\n\n  const now = Math.floor(Date.now() / 1000)\n  const payload = base64UrlJson({\n    sub: session.user.id,\n    sid: sessionId,\n    iat: now,\n",
      "? await (verifiedUserId ? mintBuildQuotaClaim(verifiedUserId) : mintBuildQuotaClaim(session!.user.id))"
    ],
    [
      "          secret: researcherSecret, // D16-OWNER-PROOF\n          sessionId, // D16-OWNER-PROOF\n          userId, // D16-OWNER-PROOF\n          ttlSeconds: TOKEN_TTL_SECONDS, // D16-OWNER-PROOF\n          nowSeconds: now, // D16-OWNER-PROOF\n",
      "          secret: researcherSecret, // D16-OWNER-PROOF\n          sessionId, // D16-OWNER-PROOF\n          userId: session.user.id, // D16-OWNER-PROOF\n          ttlSeconds: TOKEN_TTL_SECONDS, // D16-OWNER-PROOF\n          nowSeconds: now, // D16-OWNER-PROOF\n",
      "userId, // D16-OWNER-PROOF"
    ]
  ],
  "app/api/ingest-jobs/[jobId]/route.ts": [
    [
      "import { requireServiceUrl, ServiceUrlConfigError } from '@/lib/service-url'\nimport { directorRestSignRefusalBody, requireDirectorRestSignHeaders } from '@/lib/studio-director-rest-sign' // DIRECTOR-REST-SIGN\nimport { resolveDirectorUserId } from '@/lib/studio-director-rest-sign'\nimport { directorEmailFallbackRead, missOnNotFound } from '@/lib/studio-director-email-fallback' // DUAL-LOOKUP\n",
      "import { requireServiceUrl, ServiceUrlConfigError } from '@/lib/service-url'\nimport { directorRestSignHeaders } from '@/lib/studio-director-rest-sign' // DIRECTOR-REST-SIGN\nimport { resolveDirectorUserId } from '@/lib/studio-director-rest-sign'\nimport { directorEmailFallbackRead, missOnNotFound } from '@/lib/studio-director-email-fallback' // DUAL-LOOKUP\n",
      "import { directorRestSignRefusalBody, requireDirectorRestSignHeaders } from '@/lib/studio-director-rest-sign' // DIRECTOR-REST-SIGN"
    ],
    [
      "  const { jobId } = await params;\n  try {\n    const signed = await requireDirectorRestSignHeaders(userId, 'GET', { path: `/api/users/${encodeURIComponent(userId)}/ingest-jobs/${encodeURIComponent(jobId)}` })\n    if (!signed.ok) return NextResponse.json(directorRestSignRefusalBody(signed), { status: signed.status })\n    const r = await fetch(\n      `${directorBaseUrl()}/api/users/${encodeURIComponent(userId)}/ingest-jobs/${encodeURIComponent(jobId)}`,\n      { cache: 'no-store', headers: signed.headers }, // DIRECTOR-REST-SIGN\n    );\n    const legacy = await directorEmailFallbackRead(r, userId, (id, headers) => fetch(`${directorBaseUrl()}/api/users/${encodeURIComponent(id)}/ingest-jobs/${encodeURIComponent(jobId)}`, { cache: 'no-store', headers }), missOnNotFound) // DUAL-LOOKUP\n",
      "  const { jobId } = await params;\n  try {\n    const r = await fetch(\n      `${directorBaseUrl()}/api/users/${encodeURIComponent(userId)}/ingest-jobs/${encodeURIComponent(jobId)}`,\n      { cache: 'no-store', headers: await directorRestSignHeaders(userId, 'GET', { path: `/api/users/${encodeURIComponent(userId)}/ingest-jobs/${encodeURIComponent(jobId)}` }) }, // DIRECTOR-REST-SIGN\n    );\n    const legacy = await directorEmailFallbackRead(r, userId, (id, headers) => fetch(`${directorBaseUrl()}/api/users/${encodeURIComponent(id)}/ingest-jobs/${encodeURIComponent(jobId)}`, { cache: 'no-store', headers }), missOnNotFound) // DUAL-LOOKUP\n",
      "const signed = await requireDirectorRestSignHeaders(userId, 'GET', { path: `/api/users/${encodeURIComponent(userId)}/ingest-jobs/${encodeURIComponent(jobId)}` })"
    ]
  ],
  "app/api/models/catalogue/route.ts": [
    [
      "import { authOptions } from '@/lib/auth-options'\nimport { catalogueCallFailure, mapDirectorCatalogueResponse, parseCatalogueQuery } from '@/lib/studio-model-catalog'\nimport { directorRestSignRefusalBody, isStudioDirectorRestSignAllEnabled, requireDbVerifiedSessionUserId, signDirectorEntitlementForVerifiedUser } from '@/lib/studio-director-rest-sign'\n\nexport const dynamic = 'force-dynamic'\n",
      "import { authOptions } from '@/lib/auth-options'\nimport { catalogueCallFailure, mapDirectorCatalogueResponse, parseCatalogueQuery } from '@/lib/studio-model-catalog'\n\nexport const dynamic = 'force-dynamic'\n",
      "import { directorRestSignRefusalBody, isStudioDirectorRestSignAllEnabled, requireDbVerifiedSessionUserId, signDirectorEntitlementForVerifiedUser } from '@/lib/studio-director-rest-sign'"
    ],
    [
      "  if (!query.ok) return NextResponse.json({ error: query.error, code: query.code }, { status: 400 })\n\n  let authHeaders: Record<string, string> = {}\n  if (isStudioDirectorRestSignAllEnabled()) {\n    const verified = await requireDbVerifiedSessionUserId({\n      sessionUser: async () => session?.user as { id?: string | null; email?: string | null } | undefined,\n    })\n    if (!verified.ok) {\n      return NextResponse.json(\n        directorRestSignRefusalBody(verified, verified.status === 503 ? { service_unavailable: true } : {}),\n        { status: verified.status },\n      )\n    }\n    const signed = signDirectorEntitlementForVerifiedUser(verified.userId, 'GET', '/api/v1/models/catalogue')\n    if (!signed.ok) {\n      return NextResponse.json(\n        directorRestSignRefusalBody(signed, signed.status === 503 ? { service_unavailable: true } : {}),\n        { status: signed.status },\n      )\n    }\n    authHeaders = signed.headers\n  }\n\n  try {\n    const response = await fetch(`${directorBaseUrl()}/api/v1/models/catalogue${query.search}`, {\n",
      "  if (!query.ok) return NextResponse.json({ error: query.error, code: query.code }, { status: 400 })\n\n  try {\n    const response = await fetch(`${directorBaseUrl()}/api/v1/models/catalogue${query.search}`, {\n",
      "let authHeaders: Record<string, string> = {}"
    ],
    [
      "      // TODO(entitlement): Director's REST reads need a signed `X-Deckster-Entitlement` header (minted for GET) once DIRECTOR_REST_ENTITLEMENT_READ_REQUIRED_ENABLED goes on. No Studio proxy sends\n      // one yet, and Director does not check it today, so none is sent. When Studio gains the minting helper, add the header here (and nowhere else: nothing identifying the person goes with this request).\n      headers: { Accept: 'application/json', ...authHeaders },\n      cache: 'no-store',\n      signal: AbortSignal.timeout(DIRECTOR_TIMEOUT_MS),\n",
      "      // TODO(entitlement): Director's REST reads need a signed `X-Deckster-Entitlement` header (minted for GET) once DIRECTOR_REST_ENTITLEMENT_READ_REQUIRED_ENABLED goes on. No Studio proxy sends\n      // one yet, and Director does not check it today, so none is sent. When Studio gains the minting helper, add the header here (and nowhere else: nothing identifying the person goes with this request).\n      headers: { Accept: 'application/json' },\n      cache: 'no-store',\n      signal: AbortSignal.timeout(DIRECTOR_TIMEOUT_MS),\n",
      "headers: { Accept: 'application/json', ...authHeaders },"
    ]
  ],
  "app/api/slides/compose/route.ts": [
    [
      "import { composeEntitlementHeaders } from '@/lib/studio-compose-entitlement'\nimport { COMPOSE_BODY_KEYS, isApiHardeningEnabled, pickAllowedKeys, requireApprovedUser, requireSessionOwner } from '@/lib/api-hardening'\nimport { directorRestSignRefusalBody, isStudioDirectorRestSignAllEnabled, requireDirectorRestSignHeaders } from '@/lib/studio-director-rest-sign' // DIRECTOR-REST-SIGN\nimport { resolveDirectorUserId } from '@/lib/studio-director-rest-sign'\n\n",
      "import { composeEntitlementHeaders } from '@/lib/studio-compose-entitlement'\nimport { COMPOSE_BODY_KEYS, isApiHardeningEnabled, pickAllowedKeys, requireApprovedUser, requireSessionOwner } from '@/lib/api-hardening'\nimport { directorRestSignHeaders, isStudioDirectorRestSignAllEnabled } from '@/lib/studio-director-rest-sign' // DIRECTOR-REST-SIGN\nimport { resolveDirectorUserId } from '@/lib/studio-director-rest-sign'\n\n",
      "import { directorRestSignRefusalBody, isStudioDirectorRestSignAllEnabled, requireDirectorRestSignHeaders } from '@/lib/studio-director-rest-sign' // DIRECTOR-REST-SIGN"
    ],
    [
      "  const entitlement = composeEntitlementHeaders(payload.user_id, canonicalUserId)\n  // STUDIO_DIRECTOR_REST_SIGN_ALL_ENABLED (default off): sign compose-one for the DB-verified session id instead (supersedes the compose-only signer when on). // DIRECTOR-REST-SIGN\n  if (isStudioDirectorRestSignAllEnabled()) {\n    const signed = await requireDirectorRestSignHeaders(payload.user_id, 'POST', { path: '/api/v1/slides/compose-one' })\n    if (!signed.ok) return NextResponse.json(directorRestSignRefusalBody(signed, { status: 'error', stage: 'proxy' }), { status: signed.status })\n    for (const key of Object.keys(entitlement)) delete entitlement[key]\n    Object.assign(entitlement, signed.headers)\n  } // DIRECTOR-REST-SIGN\n\n  try {\n",
      "  const entitlement = composeEntitlementHeaders(payload.user_id, canonicalUserId)\n  // STUDIO_DIRECTOR_REST_SIGN_ALL_ENABLED (default off): sign compose-one for the DB-verified session id instead (supersedes the compose-only signer when on). // DIRECTOR-REST-SIGN\n  if (isStudioDirectorRestSignAllEnabled()) { for (const key of Object.keys(entitlement)) delete entitlement[key]; Object.assign(entitlement, await directorRestSignHeaders(payload.user_id, 'POST', { path: '/api/v1/slides/compose-one' })) } // DIRECTOR-REST-SIGN\n\n  try {\n",
      "const signed = await requireDirectorRestSignHeaders(payload.user_id, 'POST', { path: '/api/v1/slides/compose-one' })"
    ]
  ],
  "app/api/slides/jobs/[jobId]/route.ts": [
    [
      "import { requireServiceUrl, ServiceUrlConfigError } from '@/lib/service-url'\nimport { directorRestSignRefusalBody, requireDirectorRestSignHeaders } from '@/lib/studio-director-rest-sign' // DIRECTOR-REST-SIGN\nimport { resolveDirectorUserId } from '@/lib/studio-director-rest-sign'\nimport { NextRequest, NextResponse } from 'next/server'\n",
      "import { requireServiceUrl, ServiceUrlConfigError } from '@/lib/service-url'\nimport { directorRestSignHeaders } from '@/lib/studio-director-rest-sign' // DIRECTOR-REST-SIGN\nimport { resolveDirectorUserId } from '@/lib/studio-director-rest-sign'\nimport { NextRequest, NextResponse } from 'next/server'\n",
      "import { directorRestSignRefusalBody, requireDirectorRestSignHeaders } from '@/lib/studio-director-rest-sign' // DIRECTOR-REST-SIGN"
    ],
    [
      "  if (presentationId) query.set('presentation_id', presentationId)\n\n  const signed = await requireDirectorRestSignHeaders(userId, 'GET', { path: `/api/v1/slides/compose-jobs/${encodeURIComponent(jobId)}` })\n  if (!signed.ok) return NextResponse.json(directorRestSignRefusalBody(signed, { status: 'error', stage: 'proxy' }), { status: signed.status })\n\n  try {\n    const response = await fetch(\n      `${directorBaseUrl()}/api/v1/slides/compose-jobs/${encodeURIComponent(jobId)}?${query.toString()}`,\n      { cache: 'no-store', headers: signed.headers }, // DIRECTOR-REST-SIGN\n    )\n    const text = await response.text()\n",
      "  if (presentationId) query.set('presentation_id', presentationId)\n\n  try {\n    const response = await fetch(\n      `${directorBaseUrl()}/api/v1/slides/compose-jobs/${encodeURIComponent(jobId)}?${query.toString()}`,\n      { cache: 'no-store', headers: await directorRestSignHeaders(userId, 'GET', { path: `/api/v1/slides/compose-jobs/${encodeURIComponent(jobId)}` }) }, // DIRECTOR-REST-SIGN\n    )\n    const text = await response.text()\n",
      "const signed = await requireDirectorRestSignHeaders(userId, 'GET', { path: `/api/v1/slides/compose-jobs/${encodeURIComponent(jobId)}` })"
    ]
  ],
  "app/api/slides/refine/route.ts": [
    [
      "import { requireServiceUrl, ServiceUrlConfigError } from '@/lib/service-url'\nimport { directorRestSignRefusalBody, requireDirectorRestSignHeaders } from '@/lib/studio-director-rest-sign' // DIRECTOR-REST-SIGN\nimport { resolveDirectorUserId } from '@/lib/studio-director-rest-sign'\nimport { NextRequest, NextResponse } from 'next/server'\n",
      "import { requireServiceUrl, ServiceUrlConfigError } from '@/lib/service-url'\nimport { directorRestSignHeaders } from '@/lib/studio-director-rest-sign' // DIRECTOR-REST-SIGN\nimport { resolveDirectorUserId } from '@/lib/studio-director-rest-sign'\nimport { NextRequest, NextResponse } from 'next/server'\n",
      "import { directorRestSignRefusalBody, requireDirectorRestSignHeaders } from '@/lib/studio-director-rest-sign' // DIRECTOR-REST-SIGN"
    ],
    [
      "  }\n\n  const signed = await requireDirectorRestSignHeaders(userId, 'POST', { path: `/api/v1/slides/refine-one` })\n  if (!signed.ok) return NextResponse.json(directorRestSignRefusalBody(signed, { status: 'error', stage: 'proxy' }), { status: signed.status })\n\n  try {\n    const response = await fetch(`${directorBaseUrl()}/api/v1/slides/refine-one`, {\n",
      "  }\n\n  try {\n    const response = await fetch(`${directorBaseUrl()}/api/v1/slides/refine-one`, {\n",
      "const signed = await requireDirectorRestSignHeaders(userId, 'POST', { path: `/api/v1/slides/refine-one` })"
    ],
    [
      "      headers: {\n        'Content-Type': 'application/json',\n        ...signed.headers, // DIRECTOR-REST-SIGN\n      },\n      body: JSON.stringify(payload),\n",
      "      headers: {\n        'Content-Type': 'application/json',\n        ...(await directorRestSignHeaders(userId, 'POST', { path: `/api/v1/slides/refine-one` })), // DIRECTOR-REST-SIGN\n      },\n      body: JSON.stringify(payload),\n",
      "...signed.headers, // DIRECTOR-REST-SIGN"
    ]
  ],
  "app/api/studio-deck-import/jobs/[jobId]/route.ts": [
    [
      "import { requireComposerServiceUrl } from '@/lib/composer-library'\nimport { restEntitlementHeaders } from '@/lib/director-rest-entitlement'\nimport { isStudioDirectorRestSignAllEnabled, signDirectorEntitlementForVerifiedUser } from '@/lib/studio-director-rest-sign'\nimport { DECK_IMPORT_WORDS, deckImportJobIdValid, projectDeckImportJob } from '@/lib/studio-deck-import'\n\n",
      "import { requireComposerServiceUrl } from '@/lib/composer-library'\nimport { restEntitlementHeaders } from '@/lib/director-rest-entitlement'\nimport { DECK_IMPORT_WORDS, deckImportJobIdValid, projectDeckImportJob } from '@/lib/studio-deck-import'\n\n",
      "import { isStudioDirectorRestSignAllEnabled, signDirectorEntitlementForVerifiedUser } from '@/lib/studio-director-rest-sign'"
    ],
    [
      "    const user = await prisma.user.findUnique({ where: { email: session.user.email }, select: { id: true } })\n    if (!user) return NextResponse.json({ error: 'Sign in to import a deck.' }, { status: 401 })\n    const sessionUserId = (session.user as { id?: string | null }).id\n    if (isStudioDirectorRestSignAllEnabled() && typeof sessionUserId === 'string' && sessionUserId && sessionUserId !== user.id) {\n      return NextResponse.json({ error: 'Sign in to import a deck.' }, { status: 401 })\n    }\n    userId = user.id\n",
      "    const user = await prisma.user.findUnique({ where: { email: session.user.email }, select: { id: true } })\n    if (!user) return NextResponse.json({ error: 'Sign in to import a deck.' }, { status: 401 })\n    userId = user.id\n",
      "if (isStudioDirectorRestSignAllEnabled() && typeof sessionUserId === 'string' && sessionUserId && sessionUserId !== user.id) {"
    ],
    [
      "\n  try {\n    let entitlement: Record<string, string> = {}\n    if (isStudioDirectorRestSignAllEnabled()) {\n      const signed = signDirectorEntitlementForVerifiedUser(userId, 'GET', `/api/template-ingest/stage/jobs/${encodeURIComponent(jobId)}`)\n      if (!signed.ok) return NextResponse.json({ error: DECK_IMPORT_WORDS.IMPORT_UNAVAILABLE }, { status: signed.status })\n      entitlement = signed.headers\n    } else if (process.env.NEXT_PUBLIC_STUDIO_DECK_IMPORT === 'true' && process.env.DECKSTER_REST_ENTITLEMENT_HEADER_ENABLED === 'true') {\n      entitlement = restEntitlementHeaders(userId, 'GET')\n    }\n    const response = await fetch(`${base}/api/template-ingest/stage/jobs/${encodeURIComponent(jobId)}`, {\n      method: 'GET',\n",
      "\n  try {\n    const entitlement = process.env.NEXT_PUBLIC_STUDIO_DECK_IMPORT === 'true' && process.env.DECKSTER_REST_ENTITLEMENT_HEADER_ENABLED === 'true'\n      ? restEntitlementHeaders(userId, 'GET')\n      : {}\n    const response = await fetch(`${base}/api/template-ingest/stage/jobs/${encodeURIComponent(jobId)}`, {\n      method: 'GET',\n",
      "let entitlement: Record<string, string> = {}"
    ]
  ],
  "app/api/studio-deck-import/route.ts": [
    [
      "import { requireComposerServiceUrl } from '@/lib/composer-library'\nimport { restEntitlementHeaders } from '@/lib/director-rest-entitlement'\nimport { isStudioDirectorRestSignAllEnabled, signDirectorEntitlementForVerifiedUser } from '@/lib/studio-director-rest-sign'\nimport { DECK_IMPORT_START_MAX_BYTES, DECK_IMPORT_WORDS, parseDeckImportStart } from '@/lib/studio-deck-import'\nimport { requireApprovedUser } from '@/lib/api-hardening'\n",
      "import { requireComposerServiceUrl } from '@/lib/composer-library'\nimport { restEntitlementHeaders } from '@/lib/director-rest-entitlement'\nimport { DECK_IMPORT_START_MAX_BYTES, DECK_IMPORT_WORDS, parseDeckImportStart } from '@/lib/studio-deck-import'\nimport { requireApprovedUser } from '@/lib/api-hardening'\n",
      "import { isStudioDirectorRestSignAllEnabled, signDirectorEntitlementForVerifiedUser } from '@/lib/studio-director-rest-sign'"
    ],
    [
      "    const user = await prisma.user.findUnique({ where: { email: session.user.email }, select: { id: true } })\n    if (!user) return NextResponse.json({ error: 'Sign in to import a deck.' }, { status: 401 })\n    const sessionUserId = (session.user as { id?: string | null }).id\n    if (isStudioDirectorRestSignAllEnabled() && typeof sessionUserId === 'string' && sessionUserId && sessionUserId !== user.id) {\n      return NextResponse.json({ error: 'Sign in to import a deck.' }, { status: 401 })\n    }\n    userId = user.id\n",
      "    const user = await prisma.user.findUnique({ where: { email: session.user.email }, select: { id: true } })\n    if (!user) return NextResponse.json({ error: 'Sign in to import a deck.' }, { status: 401 })\n    userId = user.id\n",
      "if (isStudioDirectorRestSignAllEnabled() && typeof sessionUserId === 'string' && sessionUserId && sessionUserId !== user.id) {"
    ],
    [
      "\n  try {\n    let entitlement: Record<string, string> = {}\n    if (isStudioDirectorRestSignAllEnabled()) {\n      const signed = signDirectorEntitlementForVerifiedUser(userId, 'POST', '/api/template-ingest/stage/import-reference')\n      if (!signed.ok) return NextResponse.json({ error: DECK_IMPORT_WORDS.IMPORT_UNAVAILABLE }, { status: signed.status })\n      entitlement = signed.headers\n    } else if (process.env.NEXT_PUBLIC_STUDIO_DECK_IMPORT === 'true' && process.env.DECKSTER_REST_ENTITLEMENT_HEADER_ENABLED === 'true') {\n      entitlement = restEntitlementHeaders(userId, 'POST')\n    }\n    const response = await fetch(`${base}/api/template-ingest/stage/import-reference`, {\n      method: 'POST',\n",
      "\n  try {\n    const entitlement = process.env.NEXT_PUBLIC_STUDIO_DECK_IMPORT === 'true' && process.env.DECKSTER_REST_ENTITLEMENT_HEADER_ENABLED === 'true'\n      ? restEntitlementHeaders(userId, 'POST')\n      : {}\n    const response = await fetch(`${base}/api/template-ingest/stage/import-reference`, {\n      method: 'POST',\n",
      "let entitlement: Record<string, string> = {}"
    ]
  ],
  "app/api/templates/[id]/blueprint/route.ts": [
    [
      "import { requireServiceUrl, ServiceUrlConfigError } from '@/lib/service-url'\nimport { directorRestSignRefusalBody, requireDirectorRestSignHeaders } from '@/lib/studio-director-rest-sign' // DIRECTOR-REST-SIGN\nimport { resolveDirectorUserId } from '@/lib/studio-director-rest-sign'\nimport { NextRequest, NextResponse } from 'next/server';\n",
      "import { requireServiceUrl, ServiceUrlConfigError } from '@/lib/service-url'\nimport { directorRestSignHeaders } from '@/lib/studio-director-rest-sign' // DIRECTOR-REST-SIGN\nimport { resolveDirectorUserId } from '@/lib/studio-director-rest-sign'\nimport { NextRequest, NextResponse } from 'next/server';\n",
      "import { directorRestSignRefusalBody, requireDirectorRestSignHeaders } from '@/lib/studio-director-rest-sign' // DIRECTOR-REST-SIGN"
    ],
    [
      "\n  try {\n    const signed = await requireDirectorRestSignHeaders(userId, 'PATCH', { path: `/api/users/${encodeURIComponent(userId)}/templates/${encodeURIComponent(id)}/blueprint` })\n    if (!signed.ok) return NextResponse.json(directorRestSignRefusalBody(signed), { status: signed.status })\n    const r = await fetch(\n      `${directorBaseUrl()}/api/users/${encodeURIComponent(userId)}/templates/${encodeURIComponent(id)}/blueprint`,\n      {\n        method: 'PATCH',\n        headers: { 'Content-Type': 'application/json', ...signed.headers }, // DIRECTOR-REST-SIGN\n        body: JSON.stringify(payload),\n      },\n",
      "\n  try {\n    const r = await fetch(\n      `${directorBaseUrl()}/api/users/${encodeURIComponent(userId)}/templates/${encodeURIComponent(id)}/blueprint`,\n      {\n        method: 'PATCH',\n        headers: { 'Content-Type': 'application/json', ...(await directorRestSignHeaders(userId, 'PATCH', { path: `/api/users/${encodeURIComponent(userId)}/templates/${encodeURIComponent(id)}/blueprint` })) }, // DIRECTOR-REST-SIGN\n        body: JSON.stringify(payload),\n      },\n",
      "const signed = await requireDirectorRestSignHeaders(userId, 'PATCH', { path: `/api/users/${encodeURIComponent(userId)}/templates/${encodeURIComponent(id)}/blueprint` })"
    ]
  ],
  "app/api/templates/[id]/enrich/route.ts": [
    [
      "import { requireServiceUrl, ServiceUrlConfigError } from '@/lib/service-url'\nimport { directorRestSignRefusalBody, requireDirectorRestSignHeaders } from '@/lib/studio-director-rest-sign' // DIRECTOR-REST-SIGN\nimport { resolveDirectorUserId } from '@/lib/studio-director-rest-sign'\nimport { NextRequest, NextResponse } from 'next/server';\n",
      "import { requireServiceUrl, ServiceUrlConfigError } from '@/lib/service-url'\nimport { directorRestSignHeaders } from '@/lib/studio-director-rest-sign' // DIRECTOR-REST-SIGN\nimport { resolveDirectorUserId } from '@/lib/studio-director-rest-sign'\nimport { NextRequest, NextResponse } from 'next/server';\n",
      "import { directorRestSignRefusalBody, requireDirectorRestSignHeaders } from '@/lib/studio-director-rest-sign' // DIRECTOR-REST-SIGN"
    ],
    [
      "\n  try {\n    const signed = await requireDirectorRestSignHeaders(userId, 'POST', { path: `/api/users/${encodeURIComponent(userId)}/templates/${encodeURIComponent(id)}/enrich` })\n    if (!signed.ok) return NextResponse.json(directorRestSignRefusalBody(signed), { status: signed.status })\n    const r = await fetch(\n      `${directorBaseUrl()}/api/users/${encodeURIComponent(userId)}/templates/${encodeURIComponent(id)}/enrich`,\n      { method: 'POST', headers: signed.headers }, // DIRECTOR-REST-SIGN\n    );\n    const body = await r.json();\n",
      "\n  try {\n    const r = await fetch(\n      `${directorBaseUrl()}/api/users/${encodeURIComponent(userId)}/templates/${encodeURIComponent(id)}/enrich`,\n      { method: 'POST', headers: await directorRestSignHeaders(userId, 'POST', { path: `/api/users/${encodeURIComponent(userId)}/templates/${encodeURIComponent(id)}/enrich` }) }, // DIRECTOR-REST-SIGN\n    );\n    const body = await r.json();\n",
      "const signed = await requireDirectorRestSignHeaders(userId, 'POST', { path: `/api/users/${encodeURIComponent(userId)}/templates/${encodeURIComponent(id)}/enrich` })"
    ]
  ],
  "app/api/templates/[id]/route.ts": [
    [
      "import { requireServiceUrl, ServiceUrlConfigError } from '@/lib/service-url'\nimport { directorRestSignRefusalBody, requireDirectorRestSignHeaders } from '@/lib/studio-director-rest-sign' // DIRECTOR-REST-SIGN\nimport { resolveDirectorUserId } from '@/lib/studio-director-rest-sign'\nimport { directorEmailFallbackRead, missOnNotFound } from '@/lib/studio-director-email-fallback' // DUAL-LOOKUP\n",
      "import { requireServiceUrl, ServiceUrlConfigError } from '@/lib/service-url'\nimport { directorRestSignHeaders } from '@/lib/studio-director-rest-sign' // DIRECTOR-REST-SIGN\nimport { resolveDirectorUserId } from '@/lib/studio-director-rest-sign'\nimport { directorEmailFallbackRead, missOnNotFound } from '@/lib/studio-director-email-fallback' // DUAL-LOOKUP\n",
      "import { directorRestSignRefusalBody, requireDirectorRestSignHeaders } from '@/lib/studio-director-rest-sign' // DIRECTOR-REST-SIGN"
    ],
    [
      "  const { id } = await params;\n  try {\n    const signed = await requireDirectorRestSignHeaders(userId, 'GET', { path: `/api/users/${encodeURIComponent(userId)}/templates/${encodeURIComponent(id)}` })\n    if (!signed.ok) return NextResponse.json(directorRestSignRefusalBody(signed), { status: signed.status })\n    const r = await fetch(\n      `${directorBaseUrl()}/api/users/${encodeURIComponent(userId)}/templates/${encodeURIComponent(id)}`,\n      { cache: 'no-store', headers: signed.headers }, // DIRECTOR-REST-SIGN\n    );\n    const legacy = await directorEmailFallbackRead(r, userId, (uid, headers) => fetch(`${directorBaseUrl()}/api/users/${encodeURIComponent(uid)}/templates/${encodeURIComponent(id)}`, { cache: 'no-store', headers }), missOnNotFound) // DUAL-LOOKUP\n",
      "  const { id } = await params;\n  try {\n    const r = await fetch(\n      `${directorBaseUrl()}/api/users/${encodeURIComponent(userId)}/templates/${encodeURIComponent(id)}`,\n      { cache: 'no-store', headers: await directorRestSignHeaders(userId, 'GET', { path: `/api/users/${encodeURIComponent(userId)}/templates/${encodeURIComponent(id)}` }) }, // DIRECTOR-REST-SIGN\n    );\n    const legacy = await directorEmailFallbackRead(r, userId, (uid, headers) => fetch(`${directorBaseUrl()}/api/users/${encodeURIComponent(uid)}/templates/${encodeURIComponent(id)}`, { cache: 'no-store', headers }), missOnNotFound) // DUAL-LOOKUP\n",
      "const signed = await requireDirectorRestSignHeaders(userId, 'GET', { path: `/api/users/${encodeURIComponent(userId)}/templates/${encodeURIComponent(id)}` })"
    ],
    [
      "  const { id } = await params;\n  try {\n    const signed = await requireDirectorRestSignHeaders(userId, 'DELETE', { path: `/api/users/${encodeURIComponent(userId)}/templates/${encodeURIComponent(id)}` })\n    if (!signed.ok) return NextResponse.json(directorRestSignRefusalBody(signed), { status: signed.status })\n    const r = await fetch(\n      `${directorBaseUrl()}/api/users/${encodeURIComponent(userId)}/templates/${encodeURIComponent(id)}`,\n      { method: 'DELETE', headers: signed.headers }, // DIRECTOR-REST-SIGN\n    );\n    const body = await r.json();\n",
      "  const { id } = await params;\n  try {\n    const r = await fetch(\n      `${directorBaseUrl()}/api/users/${encodeURIComponent(userId)}/templates/${encodeURIComponent(id)}`,\n      { method: 'DELETE', headers: await directorRestSignHeaders(userId, 'DELETE', { path: `/api/users/${encodeURIComponent(userId)}/templates/${encodeURIComponent(id)}` }) }, // DIRECTOR-REST-SIGN\n    );\n    const body = await r.json();\n",
      "const signed = await requireDirectorRestSignHeaders(userId, 'DELETE', { path: `/api/users/${encodeURIComponent(userId)}/templates/${encodeURIComponent(id)}` })"
    ],
    [
      "  const name = payload && typeof payload === 'object' ? (payload as { name?: unknown }).name : undefined;\n  try {\n    const signed = await requireDirectorRestSignHeaders(userId, 'PATCH', { path: `/api/users/${encodeURIComponent(userId)}/templates/${encodeURIComponent(id)}` })\n    if (!signed.ok) return NextResponse.json(directorRestSignRefusalBody(signed), { status: signed.status })\n    const r = await fetch(\n      `${directorBaseUrl()}/api/users/${encodeURIComponent(userId)}/templates/${encodeURIComponent(id)}`,\n      { method: 'PATCH', headers: { 'Content-Type': 'application/json', ...signed.headers }, body: JSON.stringify({ name }) }, // DIRECTOR-REST-SIGN\n    );\n    const body = await r.json().catch(() => ({}));\n",
      "  const name = payload && typeof payload === 'object' ? (payload as { name?: unknown }).name : undefined;\n  try {\n    const r = await fetch(\n      `${directorBaseUrl()}/api/users/${encodeURIComponent(userId)}/templates/${encodeURIComponent(id)}`,\n      { method: 'PATCH', headers: { 'Content-Type': 'application/json', ...(await directorRestSignHeaders(userId, 'PATCH', { path: `/api/users/${encodeURIComponent(userId)}/templates/${encodeURIComponent(id)}` })) }, body: JSON.stringify({ name }) }, // DIRECTOR-REST-SIGN\n    );\n    const body = await r.json().catch(() => ({}));\n",
      "const signed = await requireDirectorRestSignHeaders(userId, 'PATCH', { path: `/api/users/${encodeURIComponent(userId)}/templates/${encodeURIComponent(id)}` })"
    ]
  ],
  "app/api/templates/route.ts": [
    [
      "import { requireServiceUrl, ServiceUrlConfigError } from '@/lib/service-url'\nimport { directorRestSignRefusalBody, requireDirectorRestSignHeaders } from '@/lib/studio-director-rest-sign' // DIRECTOR-REST-SIGN\nimport { resolveDirectorUserId } from '@/lib/studio-director-rest-sign'\nimport { directorEmailFallbackRead, missOnEmpty } from '@/lib/studio-director-email-fallback' // DUAL-LOOKUP\n",
      "import { requireServiceUrl, ServiceUrlConfigError } from '@/lib/service-url'\nimport { directorRestSignHeaders } from '@/lib/studio-director-rest-sign' // DIRECTOR-REST-SIGN\nimport { resolveDirectorUserId } from '@/lib/studio-director-rest-sign'\nimport { directorEmailFallbackRead, missOnEmpty } from '@/lib/studio-director-email-fallback' // DUAL-LOOKUP\n",
      "import { directorRestSignRefusalBody, requireDirectorRestSignHeaders } from '@/lib/studio-director-rest-sign' // DIRECTOR-REST-SIGN"
    ],
    [
      "  }\n  try {\n    const signed = await requireDirectorRestSignHeaders(userId, 'GET', { path: `/api/users/${encodeURIComponent(userId)}/templates` })\n    if (!signed.ok) return NextResponse.json(directorRestSignRefusalBody(signed), { status: signed.status })\n    const r = await fetch(\n      `${directorBaseUrl()}/api/users/${encodeURIComponent(userId)}/templates`,\n      { cache: 'no-store', headers: signed.headers }, // DIRECTOR-REST-SIGN\n    );\n    const legacy = await directorEmailFallbackRead(r, userId, (id, headers) => fetch(`${directorBaseUrl()}/api/users/${encodeURIComponent(id)}/templates`, { cache: 'no-store', headers }), missOnEmpty('templates')) // DUAL-LOOKUP\n",
      "  }\n  try {\n    const r = await fetch(\n      `${directorBaseUrl()}/api/users/${encodeURIComponent(userId)}/templates`,\n      { cache: 'no-store', headers: await directorRestSignHeaders(userId, 'GET', { path: `/api/users/${encodeURIComponent(userId)}/templates` }) }, // DIRECTOR-REST-SIGN\n    );\n    const legacy = await directorEmailFallbackRead(r, userId, (id, headers) => fetch(`${directorBaseUrl()}/api/users/${encodeURIComponent(id)}/templates`, { cache: 'no-store', headers }), missOnEmpty('templates')) // DUAL-LOOKUP\n",
      "const signed = await requireDirectorRestSignHeaders(userId, 'GET', { path: `/api/users/${encodeURIComponent(userId)}/templates` })"
    ],
    [
      "  }\n  try {\n    const signed = await requireDirectorRestSignHeaders(userId, 'POST', { path: `/api/users/${encodeURIComponent(userId)}/templates` })\n    if (!signed.ok) return NextResponse.json(directorRestSignRefusalBody(signed), { status: signed.status })\n    const r = await fetch(\n      `${directorBaseUrl()}/api/users/${encodeURIComponent(userId)}/templates`,\n      {\n        method: 'POST',\n        headers: { 'Content-Type': 'application/json', ...signed.headers }, // DIRECTOR-REST-SIGN\n        body: JSON.stringify(payload),\n      },\n",
      "  }\n  try {\n    const r = await fetch(\n      `${directorBaseUrl()}/api/users/${encodeURIComponent(userId)}/templates`,\n      {\n        method: 'POST',\n        headers: { 'Content-Type': 'application/json', ...(await directorRestSignHeaders(userId, 'POST', { path: `/api/users/${encodeURIComponent(userId)}/templates` })) }, // DIRECTOR-REST-SIGN\n        body: JSON.stringify(payload),\n      },\n",
      "const signed = await requireDirectorRestSignHeaders(userId, 'POST', { path: `/api/users/${encodeURIComponent(userId)}/templates` })"
    ]
  ],
  "app/api/themes/[id]/brand/route.ts": [
    [
      "import { requireServiceUrl, ServiceUrlConfigError } from '@/lib/service-url'\nimport { isStudioDirectorRestSignAllEnabled, requireDirectorRestSignHeaders, resolveDirectorUserId, type DirectorRestSignResult } from '@/lib/studio-director-rest-sign'\nimport { directorEmailFallbackRead, missOnNotFound } from '@/lib/studio-director-email-fallback'\nimport { NextRequest, NextResponse } from 'next/server'\n",
      "import { requireServiceUrl, ServiceUrlConfigError } from '@/lib/service-url'\nimport { directorRestSignHeaders, isStudioDirectorRestSignAllEnabled, resolveDirectorUserId } from '@/lib/studio-director-rest-sign'\nimport { directorEmailFallbackRead, missOnNotFound } from '@/lib/studio-director-email-fallback'\nimport { NextRequest, NextResponse } from 'next/server'\n",
      "import { isStudioDirectorRestSignAllEnabled, requireDirectorRestSignHeaders, resolveDirectorUserId, type DirectorRestSignResult } from '@/lib/studio-director-rest-sign'"
    ],
    [
      "  method: 'GET' | 'PUT',\n  path: string,\n): Promise<DirectorRestSignResult> {\n  if (isStudioDirectorRestSignAllEnabled()) {\n    return requireDirectorRestSignHeaders(userId, method, { path })\n  }\n  if (process.env.DECKSTER_REST_ENTITLEMENT_HEADER_ENABLED !== 'true') {\n    return { ok: true, headers: {} }\n  }\n  const headers = restEntitlementHeaders(userId, method)\n  return Object.keys(headers).length\n    ? { ok: true, headers }\n    : { ok: false, status: 503, reason: 'signing_unavailable' }\n}\n\nfunction brandSignRefusal(result: Extract<DirectorRestSignResult, { ok: false }>): NextResponse {\n  return result.status === 401\n    ? refuse(401, 'signin')\n    : refuse(503, 'entitlement_unavailable', { retryable: true })\n}\n\n",
      "  method: 'GET' | 'PUT',\n  path: string,\n): Promise<Record<string, string>> {\n  if (isStudioDirectorRestSignAllEnabled()) {\n    return directorRestSignHeaders(userId, method, { path })\n  }\n  return restEntitlementHeaders(userId, method)\n}\n\n",
      "): Promise<DirectorRestSignResult> {"
    ],
    [
      "  try {\n    const path = directorBrandPath(userId, id)\n    const auth = await directorBrandAuthHeaders(userId, 'GET', path)\n    if (!auth.ok) return brandSignRefusal(auth)\n    const r = await fetch(\n      `${directorBaseUrl()}${path}`,\n      { cache: 'no-store', headers: auth.headers },\n    )\n    const legacy = await directorEmailFallbackRead(\n",
      "  try {\n    const path = directorBrandPath(userId, id)\n    const r = await fetch(\n      `${directorBaseUrl()}${path}`,\n      { cache: 'no-store', headers: await directorBrandAuthHeaders(userId, 'GET', path) },\n    )\n    const legacy = await directorEmailFallbackRead(\n",
      "const auth = await directorBrandAuthHeaders(userId, 'GET', path)"
    ],
    [
      "  try {\n    const path = directorBrandPath(userId, id)\n    const auth = await directorBrandAuthHeaders(userId, 'PUT', path)\n    if (!auth.ok) return brandSignRefusal(auth)\n    const r = await fetch(\n      `${directorBaseUrl()}${path}`,\n      {\n        method: 'PUT',\n        headers: { 'Content-Type': 'application/json', ...auth.headers },\n        body: JSON.stringify(checked.record),\n      },\n",
      "  try {\n    const path = directorBrandPath(userId, id)\n    const r = await fetch(\n      `${directorBaseUrl()}${path}`,\n      {\n        method: 'PUT',\n        headers: { 'Content-Type': 'application/json', ...(await directorBrandAuthHeaders(userId, 'PUT', path)) },\n        body: JSON.stringify(checked.record),\n      },\n",
      "const auth = await directorBrandAuthHeaders(userId, 'PUT', path)"
    ]
  ],
  "app/api/themes/[id]/route.ts": [
    [
      "import { requireServiceUrl, ServiceUrlConfigError } from '@/lib/service-url'\nimport { directorRestSignRefusalBody, requireDirectorRestSignHeaders } from '@/lib/studio-director-rest-sign' // DIRECTOR-REST-SIGN\nimport { resolveDirectorUserId } from '@/lib/studio-director-rest-sign'\nimport { directorEmailFallbackRead, missOnNotFound } from '@/lib/studio-director-email-fallback' // DUAL-LOOKUP\n",
      "import { requireServiceUrl, ServiceUrlConfigError } from '@/lib/service-url'\nimport { directorRestSignHeaders } from '@/lib/studio-director-rest-sign' // DIRECTOR-REST-SIGN\nimport { resolveDirectorUserId } from '@/lib/studio-director-rest-sign'\nimport { directorEmailFallbackRead, missOnNotFound } from '@/lib/studio-director-email-fallback' // DUAL-LOOKUP\n",
      "import { directorRestSignRefusalBody, requireDirectorRestSignHeaders } from '@/lib/studio-director-rest-sign' // DIRECTOR-REST-SIGN"
    ],
    [
      "  const { id } = await context.params\n  try {\n    const signed = await requireDirectorRestSignHeaders(userId, 'GET', { path: `/api/users/${encodeURIComponent(userId)}/themes/${encodeURIComponent(id)}` }) // DIRECTOR-REST-SIGN\n    if (!signed.ok) return NextResponse.json(directorRestSignRefusalBody(signed), { status: signed.status }) // DIRECTOR-REST-SIGN\n    const r = await fetch(\n      `${directorBaseUrl()}/api/users/${encodeURIComponent(userId)}/themes/${encodeURIComponent(id)}`,\n      ((_b: RequestInit, _h: Record<string, string>) => Object.keys(_h).length ? { ..._b, headers: { ...(_b.headers as Record<string, string> | undefined), ..._h } } : _b)( // DIRECTOR-REST-SIGN\n      { cache: 'no-store', ...brandKitSignedInit(userId, 'GET') }, // BRAND-KIT-CALLER\n      signed.headers), // DIRECTOR-REST-SIGN\n    )\n    const legacy = await directorEmailFallbackRead(r, userId, (uid, headers) => fetch(`${directorBaseUrl()}/api/users/${encodeURIComponent(uid)}/themes/${encodeURIComponent(id)}`, { cache: 'no-store', headers }), missOnNotFound) // DUAL-LOOKUP\n",
      "  const { id } = await context.params\n  try {\n    const r = await fetch(\n      `${directorBaseUrl()}/api/users/${encodeURIComponent(userId)}/themes/${encodeURIComponent(id)}`,\n      ((_b: RequestInit, _h: Record<string, string>) => Object.keys(_h).length ? { ..._b, headers: { ...(_b.headers as Record<string, string> | undefined), ..._h } } : _b)( // DIRECTOR-REST-SIGN\n      { cache: 'no-store', ...brandKitSignedInit(userId, 'GET') }, // BRAND-KIT-CALLER\n      await directorRestSignHeaders(userId, 'GET', { path: `/api/users/${encodeURIComponent(userId)}/themes/${encodeURIComponent(id)}` })), // DIRECTOR-REST-SIGN\n    )\n    const legacy = await directorEmailFallbackRead(r, userId, (uid, headers) => fetch(`${directorBaseUrl()}/api/users/${encodeURIComponent(uid)}/themes/${encodeURIComponent(id)}`, { cache: 'no-store', headers }), missOnNotFound) // DUAL-LOOKUP\n",
      "const signed = await requireDirectorRestSignHeaders(userId, 'GET', { path: `/api/users/${encodeURIComponent(userId)}/themes/${encodeURIComponent(id)}` }) // DIRECTOR-REST-SIGN"
    ],
    [
      "  }\n  try {\n    const signed = await requireDirectorRestSignHeaders(userId, 'PATCH', { path: `/api/users/${encodeURIComponent(userId)}/themes/${encodeURIComponent(id)}` }) // DIRECTOR-REST-SIGN\n    if (!signed.ok) return NextResponse.json(directorRestSignRefusalBody(signed), { status: signed.status }) // DIRECTOR-REST-SIGN\n    const r = await fetch(\n      `${directorBaseUrl()}/api/users/${encodeURIComponent(userId)}/themes/${encodeURIComponent(id)}`,\n",
      "  }\n  try {\n    const r = await fetch(\n      `${directorBaseUrl()}/api/users/${encodeURIComponent(userId)}/themes/${encodeURIComponent(id)}`,\n",
      "const signed = await requireDirectorRestSignHeaders(userId, 'PATCH', { path: `/api/users/${encodeURIComponent(userId)}/themes/${encodeURIComponent(id)}` }) // DIRECTOR-REST-SIGN"
    ],
    [
      "        ...((_b: { headers: Record<string, string> }, _h: Record<string, string>) => Object.keys(_h).length ? { headers: { ..._b.headers, ..._h } } : _b)({ // DIRECTOR-REST-SIGN\n        headers: { 'Content-Type': 'application/json', ...brandKitSignedHeaders(userId, 'PATCH') }, // BRAND-KIT-CALLER\n        }, signed.headers), // DIRECTOR-REST-SIGN\n        body: JSON.stringify(payload),\n      },\n",
      "        ...((_b: { headers: Record<string, string> }, _h: Record<string, string>) => Object.keys(_h).length ? { headers: { ..._b.headers, ..._h } } : _b)({ // DIRECTOR-REST-SIGN\n        headers: { 'Content-Type': 'application/json', ...brandKitSignedHeaders(userId, 'PATCH') }, // BRAND-KIT-CALLER\n        }, await directorRestSignHeaders(userId, 'PATCH', { path: `/api/users/${encodeURIComponent(userId)}/themes/${encodeURIComponent(id)}` })), // DIRECTOR-REST-SIGN\n        body: JSON.stringify(payload),\n      },\n",
      "}, signed.headers), // DIRECTOR-REST-SIGN"
    ],
    [
      "  const { id } = await context.params\n  try {\n    const signed = await requireDirectorRestSignHeaders(userId, 'DELETE', { path: `/api/users/${encodeURIComponent(userId)}/themes/${encodeURIComponent(id)}` }) // DIRECTOR-REST-SIGN\n    if (!signed.ok) return NextResponse.json(directorRestSignRefusalBody(signed), { status: signed.status }) // DIRECTOR-REST-SIGN\n    const r = await fetch(\n      `${directorBaseUrl()}/api/users/${encodeURIComponent(userId)}/themes/${encodeURIComponent(id)}`,\n      ((_b: RequestInit, _h: Record<string, string>) => Object.keys(_h).length ? { ..._b, headers: { ...(_b.headers as Record<string, string> | undefined), ..._h } } : _b)( // DIRECTOR-REST-SIGN\n      { method: 'DELETE', ...brandKitSignedInit(userId, 'DELETE') }, // BRAND-KIT-CALLER\n      signed.headers), // DIRECTOR-REST-SIGN\n    )\n    const body = await r.json()\n",
      "  const { id } = await context.params\n  try {\n    const r = await fetch(\n      `${directorBaseUrl()}/api/users/${encodeURIComponent(userId)}/themes/${encodeURIComponent(id)}`,\n      ((_b: RequestInit, _h: Record<string, string>) => Object.keys(_h).length ? { ..._b, headers: { ...(_b.headers as Record<string, string> | undefined), ..._h } } : _b)( // DIRECTOR-REST-SIGN\n      { method: 'DELETE', ...brandKitSignedInit(userId, 'DELETE') }, // BRAND-KIT-CALLER\n      await directorRestSignHeaders(userId, 'DELETE', { path: `/api/users/${encodeURIComponent(userId)}/themes/${encodeURIComponent(id)}` })), // DIRECTOR-REST-SIGN\n    )\n    const body = await r.json()\n",
      "const signed = await requireDirectorRestSignHeaders(userId, 'DELETE', { path: `/api/users/${encodeURIComponent(userId)}/themes/${encodeURIComponent(id)}` }) // DIRECTOR-REST-SIGN"
    ]
  ],
  "app/api/themes/[id]/standard/route.ts": [
    [
      "import { requireServiceUrl, ServiceUrlConfigError } from '@/lib/service-url'\nimport { directorRestSignRefusalBody, requireDirectorRestSignHeaders } from '@/lib/studio-director-rest-sign' // DIRECTOR-REST-SIGN\nimport { resolveDirectorUserId } from '@/lib/studio-director-rest-sign'\nimport { NextRequest, NextResponse } from 'next/server'\n",
      "import { requireServiceUrl, ServiceUrlConfigError } from '@/lib/service-url'\nimport { directorRestSignHeaders } from '@/lib/studio-director-rest-sign' // DIRECTOR-REST-SIGN\nimport { resolveDirectorUserId } from '@/lib/studio-director-rest-sign'\nimport { NextRequest, NextResponse } from 'next/server'\n",
      "import { directorRestSignRefusalBody, requireDirectorRestSignHeaders } from '@/lib/studio-director-rest-sign' // DIRECTOR-REST-SIGN"
    ],
    [
      "  const { id } = await context.params\n  try {\n    const signed = await requireDirectorRestSignHeaders(userId, 'PUT', { path: `/api/users/${encodeURIComponent(userId)}/themes/${encodeURIComponent(id)}/standard` }) // DIRECTOR-REST-SIGN\n    if (!signed.ok) return NextResponse.json(directorRestSignRefusalBody(signed), { status: signed.status }) // DIRECTOR-REST-SIGN\n    const r = await fetch(\n      `${directorBaseUrl()}/api/users/${encodeURIComponent(userId)}/themes/${encodeURIComponent(id)}/standard`,\n      ((_b: RequestInit, _h: Record<string, string>) => Object.keys(_h).length ? { ..._b, headers: { ...(_b.headers as Record<string, string> | undefined), ..._h } } : _b)( // DIRECTOR-REST-SIGN\n      { method: 'PUT', ...brandKitSignedInit(userId, 'PUT') }, // BRAND-KIT-CALLER\n      signed.headers), // DIRECTOR-REST-SIGN\n    )\n    const body = await r.json()\n",
      "  const { id } = await context.params\n  try {\n    const r = await fetch(\n      `${directorBaseUrl()}/api/users/${encodeURIComponent(userId)}/themes/${encodeURIComponent(id)}/standard`,\n      ((_b: RequestInit, _h: Record<string, string>) => Object.keys(_h).length ? { ..._b, headers: { ...(_b.headers as Record<string, string> | undefined), ..._h } } : _b)( // DIRECTOR-REST-SIGN\n      { method: 'PUT', ...brandKitSignedInit(userId, 'PUT') }, // BRAND-KIT-CALLER\n      await directorRestSignHeaders(userId, 'PUT', { path: `/api/users/${encodeURIComponent(userId)}/themes/${encodeURIComponent(id)}/standard` })), // DIRECTOR-REST-SIGN\n    )\n    const body = await r.json()\n",
      "const signed = await requireDirectorRestSignHeaders(userId, 'PUT', { path: `/api/users/${encodeURIComponent(userId)}/themes/${encodeURIComponent(id)}/standard` }) // DIRECTOR-REST-SIGN"
    ]
  ],
  "app/api/themes/route.ts": [
    [
      "import { requireServiceUrl, ServiceUrlConfigError } from '@/lib/service-url'\nimport { directorRestSignRefusalBody, requireDirectorRestSignHeaders } from '@/lib/studio-director-rest-sign' // DIRECTOR-REST-SIGN\nimport { resolveDirectorUserId } from '@/lib/studio-director-rest-sign'\nimport { directorEmailFallbackRead, missOnEmpty } from '@/lib/studio-director-email-fallback' // DUAL-LOOKUP\n",
      "import { requireServiceUrl, ServiceUrlConfigError } from '@/lib/service-url'\nimport { directorRestSignHeaders } from '@/lib/studio-director-rest-sign' // DIRECTOR-REST-SIGN\nimport { resolveDirectorUserId } from '@/lib/studio-director-rest-sign'\nimport { directorEmailFallbackRead, missOnEmpty } from '@/lib/studio-director-email-fallback' // DUAL-LOOKUP\n",
      "import { directorRestSignRefusalBody, requireDirectorRestSignHeaders } from '@/lib/studio-director-rest-sign' // DIRECTOR-REST-SIGN"
    ],
    [
      "  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })\n  try {\n    const signed = await requireDirectorRestSignHeaders(userId, 'GET', { path: `/api/users/${encodeURIComponent(userId)}/themes` }) // DIRECTOR-REST-SIGN\n    if (!signed.ok) return NextResponse.json(directorRestSignRefusalBody(signed), { status: signed.status }) // DIRECTOR-REST-SIGN\n    const r = await fetch(\n      `${directorBaseUrl()}/api/users/${encodeURIComponent(userId)}/themes`,\n      ((_b: RequestInit, _h: Record<string, string>) => Object.keys(_h).length ? { ..._b, headers: { ...(_b.headers as Record<string, string> | undefined), ..._h } } : _b)( // DIRECTOR-REST-SIGN\n      { cache: 'no-store', ...brandKitSignedInit(userId, 'GET') }, // BRAND-KIT-CALLER\n      signed.headers), // DIRECTOR-REST-SIGN\n    )\n    const legacy = await directorEmailFallbackRead(r, userId, (id, headers) => fetch(`${directorBaseUrl()}/api/users/${encodeURIComponent(id)}/themes`, { cache: 'no-store', headers }), missOnEmpty('themes')) // DUAL-LOOKUP\n",
      "  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })\n  try {\n    const r = await fetch(\n      `${directorBaseUrl()}/api/users/${encodeURIComponent(userId)}/themes`,\n      ((_b: RequestInit, _h: Record<string, string>) => Object.keys(_h).length ? { ..._b, headers: { ...(_b.headers as Record<string, string> | undefined), ..._h } } : _b)( // DIRECTOR-REST-SIGN\n      { cache: 'no-store', ...brandKitSignedInit(userId, 'GET') }, // BRAND-KIT-CALLER\n      await directorRestSignHeaders(userId, 'GET', { path: `/api/users/${encodeURIComponent(userId)}/themes` })), // DIRECTOR-REST-SIGN\n    )\n    const legacy = await directorEmailFallbackRead(r, userId, (id, headers) => fetch(`${directorBaseUrl()}/api/users/${encodeURIComponent(id)}/themes`, { cache: 'no-store', headers }), missOnEmpty('themes')) // DUAL-LOOKUP\n",
      "const signed = await requireDirectorRestSignHeaders(userId, 'GET', { path: `/api/users/${encodeURIComponent(userId)}/themes` }) // DIRECTOR-REST-SIGN"
    ],
    [
      "  }\n  try {\n    const signed = await requireDirectorRestSignHeaders(userId, 'POST', { path: `/api/users/${encodeURIComponent(userId)}/themes` }) // DIRECTOR-REST-SIGN\n    if (!signed.ok) return NextResponse.json(directorRestSignRefusalBody(signed), { status: signed.status }) // DIRECTOR-REST-SIGN\n    const r = await fetch(\n      `${directorBaseUrl()}/api/users/${encodeURIComponent(userId)}/themes`,\n",
      "  }\n  try {\n    const r = await fetch(\n      `${directorBaseUrl()}/api/users/${encodeURIComponent(userId)}/themes`,\n",
      "const signed = await requireDirectorRestSignHeaders(userId, 'POST', { path: `/api/users/${encodeURIComponent(userId)}/themes` }) // DIRECTOR-REST-SIGN"
    ],
    [
      "        ...((_b: { headers: Record<string, string> }, _h: Record<string, string>) => Object.keys(_h).length ? { headers: { ..._b.headers, ..._h } } : _b)({ // DIRECTOR-REST-SIGN\n        headers: { 'Content-Type': 'application/json', ...brandKitSignedHeaders(userId, 'POST') }, // BRAND-KIT-CALLER\n        }, signed.headers), // DIRECTOR-REST-SIGN\n        body: JSON.stringify(payload),\n      },\n",
      "        ...((_b: { headers: Record<string, string> }, _h: Record<string, string>) => Object.keys(_h).length ? { headers: { ..._b.headers, ..._h } } : _b)({ // DIRECTOR-REST-SIGN\n        headers: { 'Content-Type': 'application/json', ...brandKitSignedHeaders(userId, 'POST') }, // BRAND-KIT-CALLER\n        }, await directorRestSignHeaders(userId, 'POST', { path: `/api/users/${encodeURIComponent(userId)}/themes` })), // DIRECTOR-REST-SIGN\n        body: JSON.stringify(payload),\n      },\n",
      "}, signed.headers), // DIRECTOR-REST-SIGN"
    ]
  ],
  "app/api/themes/standard/route.ts": [
    [
      "import { requireServiceUrl, ServiceUrlConfigError } from '@/lib/service-url'\nimport { directorRestSignRefusalBody, requireDirectorRestSignHeaders } from '@/lib/studio-director-rest-sign' // DIRECTOR-REST-SIGN\nimport { resolveDirectorUserId } from '@/lib/studio-director-rest-sign'\nimport { directorEmailFallbackRead, missOnEmpty } from '@/lib/studio-director-email-fallback' // DUAL-LOOKUP\n",
      "import { requireServiceUrl, ServiceUrlConfigError } from '@/lib/service-url'\nimport { directorRestSignHeaders } from '@/lib/studio-director-rest-sign' // DIRECTOR-REST-SIGN\nimport { resolveDirectorUserId } from '@/lib/studio-director-rest-sign'\nimport { directorEmailFallbackRead, missOnEmpty } from '@/lib/studio-director-email-fallback' // DUAL-LOOKUP\n",
      "import { directorRestSignRefusalBody, requireDirectorRestSignHeaders } from '@/lib/studio-director-rest-sign' // DIRECTOR-REST-SIGN"
    ],
    [
      "  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })\n  try {\n    const signed = await requireDirectorRestSignHeaders(userId, 'GET', { path: `/api/users/${encodeURIComponent(userId)}/themes/standard` }) // DIRECTOR-REST-SIGN\n    if (!signed.ok) return NextResponse.json(directorRestSignRefusalBody(signed), { status: signed.status }) // DIRECTOR-REST-SIGN\n    const r = await fetch(\n      `${directorBaseUrl()}/api/users/${encodeURIComponent(userId)}/themes/standard`,\n      ((_b: RequestInit, _h: Record<string, string>) => Object.keys(_h).length ? { ..._b, headers: { ...(_b.headers as Record<string, string> | undefined), ..._h } } : _b)( // DIRECTOR-REST-SIGN\n      { cache: 'no-store', ...brandKitSignedInit(userId, 'GET') }, // BRAND-KIT-CALLER\n      signed.headers), // DIRECTOR-REST-SIGN\n    )\n    const legacy = await directorEmailFallbackRead(r, userId, (id, headers) => fetch(`${directorBaseUrl()}/api/users/${encodeURIComponent(id)}/themes/standard`, { cache: 'no-store', headers }), missOnEmpty('theme')) // DUAL-LOOKUP\n",
      "  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })\n  try {\n    const r = await fetch(\n      `${directorBaseUrl()}/api/users/${encodeURIComponent(userId)}/themes/standard`,\n      ((_b: RequestInit, _h: Record<string, string>) => Object.keys(_h).length ? { ..._b, headers: { ...(_b.headers as Record<string, string> | undefined), ..._h } } : _b)( // DIRECTOR-REST-SIGN\n      { cache: 'no-store', ...brandKitSignedInit(userId, 'GET') }, // BRAND-KIT-CALLER\n      await directorRestSignHeaders(userId, 'GET', { path: `/api/users/${encodeURIComponent(userId)}/themes/standard` })), // DIRECTOR-REST-SIGN\n    )\n    const legacy = await directorEmailFallbackRead(r, userId, (id, headers) => fetch(`${directorBaseUrl()}/api/users/${encodeURIComponent(id)}/themes/standard`, { cache: 'no-store', headers }), missOnEmpty('theme')) // DUAL-LOOKUP\n",
      "const signed = await requireDirectorRestSignHeaders(userId, 'GET', { path: `/api/users/${encodeURIComponent(userId)}/themes/standard` }) // DIRECTOR-REST-SIGN"
    ],
    [
      "  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })\n  try {\n    const signed = await requireDirectorRestSignHeaders(userId, 'DELETE', { path: `/api/users/${encodeURIComponent(userId)}/themes/standard` }) // DIRECTOR-REST-SIGN\n    if (!signed.ok) return NextResponse.json(directorRestSignRefusalBody(signed), { status: signed.status }) // DIRECTOR-REST-SIGN\n    const r = await fetch(\n      `${directorBaseUrl()}/api/users/${encodeURIComponent(userId)}/themes/standard`,\n      ((_b: RequestInit, _h: Record<string, string>) => Object.keys(_h).length ? { ..._b, headers: { ...(_b.headers as Record<string, string> | undefined), ..._h } } : _b)( // DIRECTOR-REST-SIGN\n      { method: 'DELETE', ...brandKitSignedInit(userId, 'DELETE') }, // BRAND-KIT-CALLER\n      signed.headers), // DIRECTOR-REST-SIGN\n    )\n    const body = await r.json()\n",
      "  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })\n  try {\n    const r = await fetch(\n      `${directorBaseUrl()}/api/users/${encodeURIComponent(userId)}/themes/standard`,\n      ((_b: RequestInit, _h: Record<string, string>) => Object.keys(_h).length ? { ..._b, headers: { ...(_b.headers as Record<string, string> | undefined), ..._h } } : _b)( // DIRECTOR-REST-SIGN\n      { method: 'DELETE', ...brandKitSignedInit(userId, 'DELETE') }, // BRAND-KIT-CALLER\n      await directorRestSignHeaders(userId, 'DELETE', { path: `/api/users/${encodeURIComponent(userId)}/themes/standard` })), // DIRECTOR-REST-SIGN\n    )\n    const body = await r.json()\n",
      "const signed = await requireDirectorRestSignHeaders(userId, 'DELETE', { path: `/api/users/${encodeURIComponent(userId)}/themes/standard` }) // DIRECTOR-REST-SIGN"
    ]
  ],
  "lib/studio-director-email-fallback.ts": [
    [
      "    if (!email) return null\n    const signed = mintRestEntitlement({ sub: email, method })\n    if (!signed) return null\n    const legacy = await refetch(email, { [REST_ENTITLEMENT_HEADER]: signed })\n    if (!legacy.ok || (await isMiss(legacy))) return null\n    return legacy\n",
      "    if (!email) return null\n    const signed = mintRestEntitlement({ sub: email, method })\n    const legacy = await refetch(email, signed ? { [REST_ENTITLEMENT_HEADER]: signed } : {})\n    if (!legacy.ok || (await isMiss(legacy))) return null\n    return legacy\n",
      "if (!signed) return null"
    ]
  ],
  "lib/studio-director-rest-sign.ts": [
    [
      "\n/**\n * Result of evaluating signed-mode Director REST headers.\n * When STUDIO_DIRECTOR_REST_SIGN_ALL_ENABLED is off, always returns `{ ok: true, headers: {} }`.\n * When on, any identity mismatch, missing DB row, DB error, or signing failure returns `{ ok: false, status, reason }`\n * so signed-mode proxies stop locally instead of forwarding an unsigned request.\n */\nexport type DirectorRestSignResult =\n  | { ok: true; headers: Record<string, string> }\n  | { ok: false; status: 401 | 503; reason: 'invalid_identity' | 'db_error' | 'signing_unavailable' }\n\nexport type VerifiedDirectorSessionResult =\n  | { ok: true; userId: string }\n  | { ok: false; status: 401 | 503; reason: 'invalid_identity' | 'db_error' }\n\n/** Verify the signed-in session user exists in the DB, distinguishing missing/stale identity (401) from DB failure (503). */\nexport async function requireDbVerifiedSessionUserId(\n  deps: DirectorRestSignDeps = {},\n): Promise<VerifiedDirectorSessionResult> {\n  try {\n    const verified = await dbVerifiedSessionUserId(deps)\n    if (!verified) return { ok: false, status: 401, reason: 'invalid_identity' }\n    return { ok: true, userId: verified }\n  } catch {\n    return { ok: false, status: 503, reason: 'db_error' }\n  }\n}\n\n/** Mint a method/path-bound entitlement for an already DB-verified user id when signed-mode is enabled; fails closed (503) if signing fails. */\nexport function signDirectorEntitlementForVerifiedUser(\n  verifiedUserId: string,\n  method: string,\n  path?: string,\n): DirectorRestSignResult {\n  if (!isStudioDirectorRestSignAllEnabled()) return { ok: true, headers: {} }\n  if (typeof verifiedUserId !== 'string' || !verifiedUserId) {\n    return { ok: false, status: 401, reason: 'invalid_identity' }\n  }\n  try {\n    const value = mintRestEntitlement({ sub: verifiedUserId, method, ...(path ? { path } : {}) })\n    return value\n      ? { ok: true, headers: { [REST_ENTITLEMENT_HEADER]: value } }\n      : { ok: false, status: 503, reason: 'signing_unavailable' }\n  } catch {\n    return { ok: false, status: 503, reason: 'signing_unavailable' }\n  }\n}\n\n/** Clean refusal JSON body for a signed-mode proxy when identity or signing fails locally. */\nexport function directorRestSignRefusalBody(\n  result: Extract<DirectorRestSignResult, { ok: false }>,\n  extra: Record<string, unknown> = {},\n): Record<string, unknown> {\n  if (result.status === 401) {\n    return { error: 'Unauthorized', code: 'director_identity_unverified', ...extra }\n  }\n  return { error: 'Director signing unavailable', code: 'director_signing_unavailable', ...extra }\n}\n\nasync function evaluateDirectorRestSign(\n  sentUserId: string,\n  method: string,\n  options: DirectorRestSignOptions = {},\n): Promise<DirectorRestSignResult> {\n  if (!isStudioDirectorRestSignAllEnabled()) return { ok: true, headers: {} }\n  try {\n    if (typeof sentUserId !== 'string' || !sentUserId) {\n      return { ok: false, status: 401, reason: 'invalid_identity' }\n    }\n    const verified = await dbVerifiedSessionUserId(options)\n    if (!verified || verified !== sentUserId) {\n",
      "\n/**\n * Headers to spread into a Director REST `fetch`: `{ 'X-Deckster-Entitlement': ... }` or `{}`.\n * @param sentUserId the exact user_id string the proxy sends to Director for this call.\n * @param method     the HTTP method of that Director call.\n * @param options    `path`: the Director path of the call (bound in the claims); the rest is for tests.\n */\nexport async function directorRestSignHeaders(\n  sentUserId: string,\n  method: string,\n  options: DirectorRestSignOptions = {},\n): Promise<Record<string, string>> {\n  if (!isStudioDirectorRestSignAllEnabled()) return {}\n  try {\n    if (typeof sentUserId !== 'string' || !sentUserId) return {}\n    const verified = await dbVerifiedSessionUserId(options)\n    if (!verified || verified !== sentUserId) {\n",
      "* Result of evaluating signed-mode Director REST headers."
    ],
    [
      "        console.warn('[studio-director-rest-sign] no entitlement header: the session has no user id, so the proxy sent the e-mail fallback (fail-closed; keep Director DIRECTOR_REST_AUTH_ALL_ENABLED off until every session has an id)')\n      }\n      return { ok: false, status: 401, reason: 'invalid_identity' }\n    }\n    const value = mintRestEntitlement({ sub: sentUserId, method, ...(options.path ? { path: options.path } : {}) })\n    return value\n      ? { ok: true, headers: { [REST_ENTITLEMENT_HEADER]: value } }\n      : { ok: false, status: 503, reason: 'signing_unavailable' }\n  } catch {\n    return { ok: false, status: 503, reason: 'db_error' }\n  }\n}\n\n/**\n * Signed-mode header requirement for Director REST proxies: returns `{ ok: true, headers }` when off or validly signed,\n * or `{ ok: false, status: 401 | 503, reason }` so the proxy stops locally without sending an unsigned request.\n */\nexport async function requireDirectorRestSignHeaders(\n  sentUserId: string,\n  method: string,\n  options: DirectorRestSignOptions = {},\n): Promise<DirectorRestSignResult> {\n  return evaluateDirectorRestSign(sentUserId, method, options)\n}\n\n/**\n * Headers to spread into a Director REST `fetch`: `{ 'X-Deckster-Entitlement': ... }` or `{}`.\n * @param sentUserId the exact user_id string the proxy sends to Director for this call.\n * @param method     the HTTP method of that Director call.\n * @param options    `path`: the Director path of the call (bound in the claims); the rest is for tests.\n */\nexport async function directorRestSignHeaders(\n  sentUserId: string,\n  method: string,\n  options: DirectorRestSignOptions = {},\n): Promise<Record<string, string>> {\n  const result = await evaluateDirectorRestSign(sentUserId, method, options)\n  return result.ok ? result.headers : {}\n}\n\n/**\n * The user id a Director REST proxy sends (and therefore signs).\n",
      "        console.warn('[studio-director-rest-sign] no entitlement header: the session has no user id, so the proxy sent the e-mail fallback (fail-closed; keep Director DIRECTOR_REST_AUTH_ALL_ENABLED off until every session has an id)')\n      }\n      return {}\n    }\n    const value = mintRestEntitlement({ sub: sentUserId, method, ...(options.path ? { path: options.path } : {}) })\n    return value ? { [REST_ENTITLEMENT_HEADER]: value } : {}\n  } catch {\n    return {}\n  }\n}\n\n/**\n * The user id a Director REST proxy sends (and therefore signs).\n",
      "return { ok: false, status: 401, reason: 'invalid_identity' }"
    ]
  ],
  "scripts/test-order-brand-owner-046.mjs": [
    [
      "  }\n\n  // 7. SIGN_ALL ON: Fail-closed locally when DB row missing (Piece 047: 401 signin, 0 fetches)\n  {\n    const h = makeBrandRouteHarness({ env: { NEXT_PUBLIC_STUDIO_BRAND_KIT: 'true', STUDIO_DIRECTOR_REST_SIGN_ALL_ENABLED: 'true' }, session: { user: { email: EMAIL } }, dbRows: new Map(), directorFetch: () => ({ status: 401, body: { detail: 'unauthorized' } }), overrides })\n    const res = await h.put('prof-b', BRAND_B)\n    assert.equal(res.status, 401)\n    assert.equal((await res.json()).code, 'signin')\n    assert.equal(h.state.fetches.length, 0)\n  }\n\n",
      "  }\n\n  // 7. SIGN_ALL ON: Fail-closed when DB row missing\n  {\n    const h = makeBrandRouteHarness({ env: { NEXT_PUBLIC_STUDIO_BRAND_KIT: 'true', STUDIO_DIRECTOR_REST_SIGN_ALL_ENABLED: 'true' }, session: { user: { email: EMAIL } }, dbRows: new Map(), directorFetch: () => ({ status: 401, body: { detail: 'unauthorized' } }), overrides })\n    await h.put('prof-b', BRAND_B)\n    assert.equal(h.state.fetches[0].headers['X-Deckster-Entitlement'], undefined)\n  }\n\n",
      "// 7. SIGN_ALL ON: Fail-closed locally when DB row missing (Piece 047: 401 signin, 0 fetches)"
    ],
    [
      "        ],\n        [\n          'brand route omits path from requireDirectorRestSignHeaders',\n          checkBrandSigned,\n          { [BRAND_ROUTE]: swap(readRaw(BRAND_ROUTE), 'return requireDirectorRestSignHeaders(userId, method, { path })', 'return requireDirectorRestSignHeaders(userId, method)') },\n        ],\n        [\n",
      "        ],\n        [\n          'brand route omits path from directorRestSignHeaders',\n          checkBrandSigned,\n          { [BRAND_ROUTE]: swap(readRaw(BRAND_ROUTE), 'return directorRestSignHeaders(userId, method, { path })', 'return directorRestSignHeaders(userId, method)') },\n        ],\n        [\n",
      "'brand route omits path from requireDirectorRestSignHeaders',"
    ],
    [
      "  await check('5. exact-once strip helper (scripts/studio-046-brand-owner-strip.mjs) restores e3b918cf byte-for-byte', async () => {\n    const { PIECE_046_BASE_COMMIT, PIECE_046_STRIP_FILES, undo046BrandOwner } = await import('./studio-046-brand-owner-strip.mjs')\n    const { undo047DirectorLocks } = await import('./studio-047-director-locks-strip.mjs')\n    const { stripJoinStudio3 } = await import('./studio-join3-strip.mjs')\n    const { stripAppText } = await import('./studio-app-text-strip.mjs')\n    assert.equal(PIECE_046_BASE_COMMIT, BASE_COMMIT)\n    for (const rel of PIECE_046_STRIP_FILES) {\n      const current = undo047DirectorLocks(rel, readRaw(rel))\n      const base = git('show', `${PIECE_046_BASE_COMMIT}:${rel}`)\n      const stripped = undo046BrandOwner(rel, current)\n",
      "  await check('5. exact-once strip helper (scripts/studio-046-brand-owner-strip.mjs) restores e3b918cf byte-for-byte', async () => {\n    const { PIECE_046_BASE_COMMIT, PIECE_046_STRIP_FILES, undo046BrandOwner } = await import('./studio-046-brand-owner-strip.mjs')\n    const { stripJoinStudio3 } = await import('./studio-join3-strip.mjs')\n    const { stripAppText } = await import('./studio-app-text-strip.mjs')\n    assert.equal(PIECE_046_BASE_COMMIT, BASE_COMMIT)\n    for (const rel of PIECE_046_STRIP_FILES) {\n      const current = readRaw(rel)\n      const base = git('show', `${PIECE_046_BASE_COMMIT}:${rel}`)\n      const stripped = undo046BrandOwner(rel, current)\n",
      "const { undo047DirectorLocks } = await import('./studio-047-director-locks-strip.mjs')"
    ],
    [
      "    const driftedPage = readRaw(BUILDER_PAGE).replace('captureRestoredThemeProfile(message)', 'captureRestoredThemeProfile( message )')\n    assert.throws(() => undo046BrandOwner(BUILDER_PAGE, driftedPage), /drifted|partial match|expected exact 1/i)\n    const brandAt046 = undo047DirectorLocks(BRAND_ROUTE, readRaw(BRAND_ROUTE))\n    const driftedRoute = brandAt046.replace('return resolveDirectorUserId(uid)', 'return resolveDirectorUserId( uid )')\n    assert.throws(() => undo046BrandOwner(BRAND_ROUTE, driftedRoute), /drifted|partial match|expected exact 1/i)\n    // Duplicate trap throws\n    const dup = brandAt046 + '\\n' + brandAt046\n    assert.throws(() => undo046BrandOwner(BRAND_ROUTE, dup), /appeared 2 times|expected exact 1/i)\n  })\n",
      "    const driftedPage = readRaw(BUILDER_PAGE).replace('captureRestoredThemeProfile(message)', 'captureRestoredThemeProfile( message )')\n    assert.throws(() => undo046BrandOwner(BUILDER_PAGE, driftedPage), /drifted|partial match|expected exact 1/i)\n    const driftedRoute = readRaw(BRAND_ROUTE).replace('return resolveDirectorUserId(uid)', 'return resolveDirectorUserId( uid )')\n    assert.throws(() => undo046BrandOwner(BRAND_ROUTE, driftedRoute), /drifted|partial match|expected exact 1/i)\n    // Duplicate trap throws\n    const dup = readRaw(BRAND_ROUTE) + '\\n' + readRaw(BRAND_ROUTE)\n    assert.throws(() => undo046BrandOwner(BRAND_ROUTE, dup), /appeared 2 times|expected exact 1/i)\n  })\n",
      "const brandAt046 = undo047DirectorLocks(BRAND_ROUTE, readRaw(BRAND_ROUTE))"
    ]
  ],
  "scripts/test-studio-card4-firm-logo.mjs": [
    [
      "import { LATER_CHANGE_FILES, LATER_ENV_BLOCKS, LATER_STRIPS, stripLaterChanges } from \"./studio-later-changes.mjs\"\nimport { stripPrivacyCut075AccountRoute } from \"./studio-075-privacy-cut-strip.mjs\"\nimport { undo047DirectorLocks } from \"./studio-047-director-locks-strip.mjs\"\n\nconst root = path.resolve(fileURLToPath(new URL(\"../\", import.meta.url)))\n",
      "import { LATER_CHANGE_FILES, LATER_ENV_BLOCKS, LATER_STRIPS, stripLaterChanges } from \"./studio-later-changes.mjs\"\nimport { stripPrivacyCut075AccountRoute } from \"./studio-075-privacy-cut-strip.mjs\"\n\nconst root = path.resolve(fileURLToPath(new URL(\"../\", import.meta.url)))\n",
      "import { undo047DirectorLocks } from \"./studio-047-director-locks-strip.mjs\""
    ],
    [
      "  assert.equal(modified.length, 19, \"exact 19 modified files in Card 4 scope\")\n  for (const rel of modified) {\n    const raw = undo047DirectorLocks(rel, stripPrivacyCut075AccountRoute(rel, read(rel)))\n    const cur = peelLaterPeers(rel, raw)\n    const base = git(\"show\", `${STUDIO_CARD4_FIRM_LOGO_BASE_COMMIT}:${rel}`)\n",
      "  assert.equal(modified.length, 19, \"exact 19 modified files in Card 4 scope\")\n  for (const rel of modified) {\n    const raw = stripPrivacyCut075AccountRoute(rel, read(rel))\n    const cur = peelLaterPeers(rel, raw)\n    const base = git(\"show\", `${STUDIO_CARD4_FIRM_LOGO_BASE_COMMIT}:${rel}`)\n",
      "const raw = undo047DirectorLocks(rel, stripPrivacyCut075AccountRoute(rel, read(rel)))"
    ]
  ],
  "scripts/test-studio-director-rest-sign.mjs": [
    [
      "  eq(state.warns, [], 'flag on, an id session: nothing logged')\n\n  // ---- 4. flag on, local refusal (Piece 047: signed-mode proxies stop locally on identity/signing failure — 0 Director fetches)\n  async function expectRefused(label, expectedStatus) {\n    fresh()\n    for (const [rel, method, call] of ROUTES) {\n      state.fetches = []\n      const res = await call(load(rel))\n      eq(state.fetches.length, 0, `${label}: ${rel} ${method} stops locally (0 fetches)`)\n      eq(res?.status, expectedStatus, `${label}: ${rel} ${method} returns ${expectedStatus}`)\n    }\n  }\n  state.dbRows.clear(); await expectRefused('no DB row', 401)\n  state.session = { user: { email: 'b@example.test' } }; state.dbRows.set('email:b@example.test', 'cm-other'); state.warns = []\n  fresh() // LATER-CHANGES: flip enablers: an e-mail-only session resolves to its DB id at the proxy, so the routes send AND sign it; the e-mail fallback is reached at the signer\n",
      "  eq(state.warns, [], 'flag on, an id session: nothing logged')\n\n  // ---- 4. flag on, no header\n  async function expectNone(label) { fresh(); for (const c of await runAll()) eq(header(c.f), null, `${label}: ${c.rel} ${c.method}`) }\n  state.dbRows.clear(); await expectNone('no DB row')\n  state.session = { user: { email: 'b@example.test' } }; state.dbRows.set('email:b@example.test', 'cm-other'); state.warns = []\n  fresh() // LATER-CHANGES: flip enablers: an e-mail-only session resolves to its DB id at the proxy, so the routes send AND sign it; the e-mail fallback is reached at the signer\n",
      "// ---- 4. flag on, local refusal (Piece 047: signed-mode proxies stop locally on identity/signing failure — 0 Director fetches)"
    ],
    [
      "  ok(/e-mail fallback/.test(state.warns[0]) && /DIRECTOR_REST_AUTH_ALL_ENABLED/.test(state.warns[0]), 'the line names the fallback and the Director flag')\n  ok(!state.warns[0].includes('b@example.test') && !state.warns[0].includes(SECRET), 'the line holds neither the e-mail nor the secret')\n  state.dbRows.delete('email:b@example.test'); await expectRefused('e-mail session, no DB row', 401) // LATER-CHANGES: flip enablers\n  env.STUDIO_DIRECTOR_REST_SIGN_ALL_ENABLED = 'false'; fresh(); for (const c of await runAll()) { eq(header(c.f), null, `${c.rel}: flag off, no header`); eq(sentUserId(c.f), 'b@example.test', `${c.rel}: flag off sends the e-mail as before`) } env.STUDIO_DIRECTOR_REST_SIGN_ALL_ENABLED = 'true' // LATER-CHANGES: flip enablers\n  state.session = { user: { id: UID } }; state.dbRows.set(`id:${UID}`, 'someone-else'); state.warns = []; await expectRefused('DB id mismatch', 401)\n  eq(state.warns, [], 'an id mismatch is not the e-mail fallback: no line')\n  state.dbRows.set(`id:${UID}`, UID); state.dbThrows = true; await expectRefused('DB error', 503)\n  state.dbThrows = false; delete env.DIRECTOR_WS_AUTH_SECRET; await expectRefused('secret unset', 503)\n  env.DIRECTOR_WS_AUTH_SECRET = SECRET\n\n",
      "  ok(/e-mail fallback/.test(state.warns[0]) && /DIRECTOR_REST_AUTH_ALL_ENABLED/.test(state.warns[0]), 'the line names the fallback and the Director flag')\n  ok(!state.warns[0].includes('b@example.test') && !state.warns[0].includes(SECRET), 'the line holds neither the e-mail nor the secret')\n  state.dbRows.delete('email:b@example.test'); await expectNone('e-mail session, no DB row') // LATER-CHANGES: flip enablers\n  env.STUDIO_DIRECTOR_REST_SIGN_ALL_ENABLED = 'false'; fresh(); for (const c of await runAll()) { eq(header(c.f), null, `${c.rel}: flag off, no header`); eq(sentUserId(c.f), 'b@example.test', `${c.rel}: flag off sends the e-mail as before`) } env.STUDIO_DIRECTOR_REST_SIGN_ALL_ENABLED = 'true' // LATER-CHANGES: flip enablers\n  state.session = { user: { id: UID } }; state.dbRows.set(`id:${UID}`, 'someone-else'); state.warns = []; await expectNone('DB id mismatch')\n  eq(state.warns, [], 'an id mismatch is not the e-mail fallback: no line')\n  state.dbRows.set(`id:${UID}`, UID); state.dbThrows = true; await expectNone('DB error')\n  state.dbThrows = false; delete env.DIRECTOR_WS_AUTH_SECRET; await expectNone('secret unset')\n  env.DIRECTOR_WS_AUTH_SECRET = SECRET\n\n",
      "state.dbRows.delete('email:b@example.test'); await expectRefused('e-mail session, no DB row', 401) // LATER-CHANGES: flip enablers"
    ]
  ],
  "scripts/test-studio-dual-lookup.mjs": [
    [
      "    { const h = setup(true, { user: { id: UID, email: EMAIL } }, rows); h.state.answer = () => miss; await call(h.load(rel))\n      eq(h.state.fetches.length, 1, `${rel}: session has an id: no fallback`); ok(!JSON.stringify(h.state.fetches).includes('example.test'), `${rel}: session has an id: no e-mail sent`) }\n    // no fallback: no DB row for the e-mail -> Piece 047 stops locally with 401 and 0 Director fetches\n    { const h = setup(true, { user: { email: EMAIL } }, []); h.state.answer = () => miss; const r = await call(h.load(rel))\n      eq(h.state.fetches.length, 0, `${rel}: no DB row: stops locally (0 fetches)`); eq(r.status, 401, `${rel}: no DB row: 401`) }\n  }\n  // lib: the e-mail is only ever the session's own (no parameter can carry one)\n",
      "    { const h = setup(true, { user: { id: UID, email: EMAIL } }, rows); h.state.answer = () => miss; await call(h.load(rel))\n      eq(h.state.fetches.length, 1, `${rel}: session has an id: no fallback`); ok(!JSON.stringify(h.state.fetches).includes('example.test'), `${rel}: session has an id: no e-mail sent`) }\n    // no fallback: no DB row for the e-mail (not switched: the raw key goes out once, as before)\n    { const h = setup(true, { user: { email: EMAIL } }, []); h.state.answer = () => miss; await call(h.load(rel))\n      ok(h.state.fetches.length <= 1, `${rel}: no DB row: no fallback`); if (!isLib) eq(h.state.fetches[0].url, urlFor(EMAIL), `${rel}: no DB row: raw key`) }\n  }\n  // lib: the e-mail is only ever the session's own (no parameter can carry one)\n",
      "// no fallback: no DB row for the e-mail -> Piece 047 stops locally with 401 and 0 Director fetches"
    ]
  ],
  "scripts/test-studio-api-hardening.mjs": [
    [
      "const afterApiHardening = LATER_STRIPS.slice(LATER_STRIPS.indexOf(strip.stripApiHardening) + 1)\nconst postStripsOrdered = [...afterApiHardening.filter(fn => typeof fn === 'function' && fn.stripFirst === true), ...afterApiHardening.filter(fn => typeof fn !== 'function' || fn.stripFirst !== true)]\nconst otherStrips = (rel, text) => typeof text !== 'string' ? text : ((t) => rel !== 'prisma/schema.prisma' ? t : LATER_STRIPS.filter(fn => fn !== strip.stripApiHardening).reduce((out, fn) => { const next = typeof fn === 'function' ? fn(rel, out) : out; return typeof next === 'string' ? next : out }, t))(postStripsOrdered.reduce((out, fn) => { const next = typeof fn === 'function' ? fn(rel, out) : out; return typeof next === 'string' ? next : out }, text))",
      "const otherStrips = (rel, text) => typeof text !== 'string' ? text : ((t) => rel !== 'prisma/schema.prisma' ? t : LATER_STRIPS.filter(fn => fn !== strip.stripApiHardening).reduce((out, fn) => { const next = typeof fn === 'function' ? fn(rel, out) : out; return typeof next === 'string' ? next : out }, t))(LATER_STRIPS.slice(LATER_STRIPS.indexOf(strip.stripApiHardening) + 1).reduce((out, fn) => { const next = typeof fn === 'function' ? fn(rel, out) : out; return typeof next === 'string' ? next : out }, text))",
      "const postStripsOrdered = [...afterApiHardening.filter(fn => typeof fn === 'function' && fn.stripFirst === true)"
    ]
  ],
  "scripts/test-studio-pl70-b2-deck-bindings.mjs": [
    [
      "  '@/lib/studio-director-rest-sign': {\n    directorRestSignHeaders: async () => ({}), resolveDirectorUserId: async id => id,\n    dbVerifiedSessionUserId: async () => world.verifiedUserId,\n    requireDirectorRestSignHeaders: async () => ({ ok: true, headers: {} }),\n    directorRestSignRefusalBody: result => ({ error: result?.status === 401 ? 'Unauthorized' : 'Director signing unavailable' }),\n  },",
      "  '@/lib/studio-director-rest-sign': {\n    directorRestSignHeaders: async () => ({}), resolveDirectorUserId: async id => id,\n    dbVerifiedSessionUserId: async () => world.verifiedUserId,\n  },",
      "requireDirectorRestSignHeaders: async () => ({ ok: true, headers: {} }),"
    ]
  ],
  "scripts/test-studio-researcher-token-mint-sites.mjs": [
    [
      "  const signedUser = objectProp(mint.arguments[0], 'userId')\n  assert.ok(signedUser && ts.isIdentifier(signedUser) && signedUser.text === 'userId', 'the mint signs the authenticated userId')\n  const row = lookup.parent?.parent\n  assert.ok(row && ts.isAwaitExpression(lookup.parent) && ts.isVariableDeclaration(row) && ts.isIdentifier(row.name), 'the awaited lookup is bound to the checked row')\n\n  const declarations = nodesOf(home.body, n => ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.name.text === 'canMintResearcherProof')\n  equal(declarations.length, 1, 'there is one eligibility binding')\n  const [eligibility] = declarations\n  assert.ok(eligibility.initializer?.kind === ts.SyntaxKind.FalseKeyword, 'eligibility starts false')\n  const references = nodesOf(home.body, n => ts.isIdentifier(n) && n !== eligibility.name && n.text === eligibility.name.text && bindingOf(n) === eligibility.name)\n  equal(references.length, 2, 'eligibility has only its assignment and its guard use')\n  const assignment = references.find(n => ts.isBinaryExpression(n.parent) && n.parent.left === n && n.parent.operatorToken.kind === ts.SyntaxKind.EqualsToken)?.parent\n  assert.ok(assignment && startOf(eligibility) < startOf(lookup) && startOf(lookup) < startOf(assignment), 'the row result sets eligibility after lookup')\n  equal(compact(assignment.right), \"Boolean(existingSession&&existingSession.userId===userId&&existingSession.status!=='deleted')\",\n    'eligibility requires an existing row owned by the authenticated user and rejects deleted rows')\n  const rowUses = nodesOf(assignment.right, n => ts.isIdentifier(n) && n.text === row.name.text && !isPropertyNameOnly(n))\n  assert.ok(rowUses.length === 3 && rowUses.every(n => bindingOf(n) === row.name), 'eligibility checks the looked-up row')\n  const checkedUser = nodesOf(assignment.right, n => ts.isIdentifier(n) && n.text === 'userId' && !isPropertyNameOnly(n))[0]\n  assert.ok(checkedUser && bindingOf(checkedUser) && bindingOf(checkedUser) === bindingOf(signedUser), 'the eligibility and mint use the same authenticated userId')\n  const userIdDecl = bindingOf(checkedUser).parent\n  assert.ok(ts.isVariableDeclaration(userIdDecl) && (ts.getCombinedNodeFlags(userIdDecl) & ts.NodeFlags.Const) && startOf(userIdDecl) < startOf(lookup),\n    'userId is a const declared before lookup')\n  equal(compact(userIdDecl.initializer), 'verifiedUserId??session!.user.id',\n    'userId comes from verifiedUserId when signing is on and session!.user.id when signing is off')\n  // Prove the OFF branch source: `session` comes from `const session = await getServerSession(authOptions)`.\n  const sessionRef = nodesOf(userIdDecl.initializer, n => ts.isIdentifier(n) && n.text === 'session' && !isPropertyNameOnly(n))[0]\n  assert.ok(sessionRef && bindingOf(sessionRef), 'userId fallback references the handler session')\n  const authenticatedSession = bindingOf(sessionRef).parent\n  assert.ok(ts.isVariableDeclaration(authenticatedSession) && (ts.getCombinedNodeFlags(authenticatedSession) & ts.NodeFlags.Const) &&\n    compact(authenticatedSession.initializer) === 'awaitgetServerSession(authOptions)', 'eligibility uses the server-authenticated session')\n  // Prove the ON branch source: `verifiedUserId` starts null and is assigned ONLY inside `if (signedMode)` from `requireDbVerifiedSessionUserId` for that exact `session` after an `!verified.ok` return.\n  const restSignImports = nodesOf(sf, n => ts.isImportDeclaration(n) && ts.isStringLiteral(n.moduleSpecifier) && n.moduleSpecifier.text === '@/lib/studio-director-rest-sign')\n  const restSignTaken = restSignImports.flatMap(d => {\n    const bound = d.importClause?.namedBindings\n    return bound && ts.isNamedImports(bound) ? bound.elements.map(el => (el.propertyName ? `${el.propertyName.text} as ${el.name.text}` : el.name.text)) : []\n  })\n  assert.ok(restSignTaken.includes('isStudioDirectorRestSignAllEnabled') && restSignTaken.includes('requireDbVerifiedSessionUserId'),\n    'ws-token imports unaliased signing flag and DB verifier from @/lib/studio-director-rest-sign')\n  const verifiedUserRef = nodesOf(userIdDecl.initializer, n => ts.isIdentifier(n) && n.text === 'verifiedUserId' && !isPropertyNameOnly(n))[0]\n  assert.ok(verifiedUserRef && bindingOf(verifiedUserRef), 'userId references verifiedUserId')\n  const verifiedUserDecl = bindingOf(verifiedUserRef).parent\n  assert.ok(ts.isVariableDeclaration(verifiedUserDecl) && verifiedUserDecl.initializer?.kind === ts.SyntaxKind.NullKeyword &&\n    startOf(verifiedUserDecl) < startOf(userIdDecl), 'verifiedUserId starts null before userId')\n  const verifiedMutations = nodesOf(home.body, n => ts.isIdentifier(n) && n !== verifiedUserDecl.name && n.text === verifiedUserDecl.name.text &&\n    bindingOf(n) === verifiedUserDecl.name && (\n      (ts.isBinaryExpression(n.parent) && n.parent.left === n && n.parent.operatorToken.kind >= ts.SyntaxKind.FirstAssignment && n.parent.operatorToken.kind <= ts.SyntaxKind.LastAssignment) ||\n      ts.isPrefixUnaryExpression(n.parent) || ts.isPostfixUnaryExpression(n.parent)\n    ))\n  equal(verifiedMutations.length, 1, 'verifiedUserId has exactly one mutation in GET')\n  const verifiedAssign = verifiedMutations[0].parent\n  assert.ok(ts.isBinaryExpression(verifiedAssign) && verifiedAssign.operatorToken.kind === ts.SyntaxKind.EqualsToken &&\n    startOf(verifiedAssign) < startOf(userIdDecl), 'verifiedUserId is assigned via = before userId')\n  const signedBranches = nodesOf(home.body, n => ts.isIfStatement(n) && n.parent === home.body && startOf(n) < startOf(userIdDecl) &&\n    nodesOf(n.thenStatement, x => x === verifiedAssign).length === 1)\n  equal(signedBranches.length, 1, 'verifiedUserId is assigned only inside a single top-level signedMode branch')\n  const signedBranch = signedBranches[0]\n  assert.ok(ts.isIdentifier(signedBranch.expression) && bindingOf(signedBranch.expression), 'signed branch tests a local signedMode flag')\n  const signedModeDecl = bindingOf(signedBranch.expression).parent\n  assert.ok(ts.isVariableDeclaration(signedModeDecl) && (ts.getCombinedNodeFlags(signedModeDecl) & ts.NodeFlags.Const) &&\n    compact(signedModeDecl.initializer) === 'isStudioDirectorRestSignAllEnabled()', 'signedMode comes from isStudioDirectorRestSignAllEnabled()')\n  const offBranch = signedBranch.elseStatement\n  assert.ok(offBranch && ts.isIfStatement(offBranch) && compact(offBranch.expression) === '!session?.user?.id' &&\n    nodesOf(offBranch.thenStatement, x => ts.isReturnStatement(x) && nearestFunction(x) === home).length > 0,\n    'when signing is off, missing session.user.id returns before userId is used')\n  const offSessionRef = nodesOf(offBranch.expression, n => ts.isIdentifier(n) && n.text === 'session' && !isPropertyNameOnly(n))[0]\n  assert.ok(offSessionRef && bindingOf(offSessionRef) === authenticatedSession.name, 'off-branch guard checks the same server-authenticated session')\n  assert.ok(ts.isPropertyAccessExpression(verifiedAssign.right) && verifiedAssign.right.name.text === 'userId' &&\n    ts.isIdentifier(verifiedAssign.right.expression) && bindingOf(verifiedAssign.right.expression),\n    'verifiedUserId is assigned from verified.userId')\n  const verifiedDecl = bindingOf(verifiedAssign.right.expression).parent\n  assert.ok(ts.isVariableDeclaration(verifiedDecl) && (ts.getCombinedNodeFlags(verifiedDecl) & ts.NodeFlags.Const) &&\n    ts.isAwaitExpression(verifiedDecl.initializer) && isCallTo(verifiedDecl.initializer.expression, 'requireDbVerifiedSessionUserId') &&\n    startOf(verifiedDecl) >= startOf(signedBranch.thenStatement) && startOf(verifiedDecl) < startOf(verifiedAssign),\n    'verified comes from await requireDbVerifiedSessionUserId(...) inside the signedMode branch')\n  const lookupSessionArg = objectProp(verifiedDecl.initializer.expression.arguments[0], 'sessionUser')\n  const lookupSessionRefs = lookupSessionArg ? nodesOf(lookupSessionArg, n => ts.isIdentifier(n) && n.text === 'session' && !isPropertyNameOnly(n)) : []\n  assert.ok(lookupSessionRefs.length === 1 && bindingOf(lookupSessionRefs[0]) === authenticatedSession.name &&\n    compact(lookupSessionArg)?.includes('session?.user'),\n    'requireDbVerifiedSessionUserId verifies the same server-authenticated session.user')\n  const verifiedRefusals = nodesOf(signedBranch.thenStatement, n => ts.isIfStatement(n) &&\n    startOf(n) > startOf(verifiedDecl) && n.getEnd() <= startOf(verifiedAssign) &&\n    compact(n.expression) === `!${verifiedDecl.name.text}.ok` &&\n    nodesOf(n.expression, x => ts.isIdentifier(x) && x.text === verifiedDecl.name.text && bindingOf(x) === verifiedDecl.name).length === 1 &&\n    nodesOf(n.thenStatement, x => ts.isReturnStatement(x) && nearestFunction(x) === home).length > 0)\n  equal(verifiedRefusals.length, 1, 'failed DB identity verification returns before verifiedUserId is assigned')",
      "  const signedUser = objectProp(mint.arguments[0], 'userId')\n  equal(compact(signedUser), 'session.user.id', 'the mint signs the authenticated user')\n  const row = lookup.parent?.parent\n  assert.ok(row && ts.isAwaitExpression(lookup.parent) && ts.isVariableDeclaration(row) && ts.isIdentifier(row.name), 'the awaited lookup is bound to the checked row')\n\n  const declarations = nodesOf(home.body, n => ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.name.text === 'canMintResearcherProof')\n  equal(declarations.length, 1, 'there is one eligibility binding')\n  const [eligibility] = declarations\n  assert.ok(eligibility.initializer?.kind === ts.SyntaxKind.FalseKeyword, 'eligibility starts false')\n  const references = nodesOf(home.body, n => ts.isIdentifier(n) && n !== eligibility.name && n.text === eligibility.name.text && bindingOf(n) === eligibility.name)\n  equal(references.length, 2, 'eligibility has only its assignment and its guard use')\n  const assignment = references.find(n => ts.isBinaryExpression(n.parent) && n.parent.left === n && n.parent.operatorToken.kind === ts.SyntaxKind.EqualsToken)?.parent\n  assert.ok(assignment && startOf(eligibility) < startOf(lookup) && startOf(lookup) < startOf(assignment), 'the row result sets eligibility after lookup')\n  equal(compact(assignment.right), \"Boolean(existingSession&&existingSession.userId===session.user.id&&existingSession.status!=='deleted')\",\n    'eligibility requires an existing row owned by the authenticated user and rejects deleted rows')\n  const rowUses = nodesOf(assignment.right, n => ts.isIdentifier(n) && n.text === row.name.text && !isPropertyNameOnly(n))\n  assert.ok(rowUses.length === 3 && rowUses.every(n => bindingOf(n) === row.name), 'eligibility checks the looked-up row')\n  const checkedUser = nodesOf(assignment.right, n => ts.isIdentifier(n) && n.text === 'session' && !isPropertyNameOnly(n))[0]\n  const mintUser = nodesOf(signedUser, n => ts.isIdentifier(n) && n.text === 'session' && !isPropertyNameOnly(n))[0]\n  assert.ok(checkedUser && mintUser && bindingOf(checkedUser) && bindingOf(checkedUser) === bindingOf(mintUser), 'the eligibility and mint use the same authenticated session')\n  const authenticatedSession = bindingOf(checkedUser).parent\n  assert.ok(ts.isVariableDeclaration(authenticatedSession) && (ts.getCombinedNodeFlags(authenticatedSession) & ts.NodeFlags.Const) &&\n    compact(authenticatedSession.initializer) === 'awaitgetServerSession(authOptions)', 'eligibility uses the server-authenticated session')",
      "equal(compact(userIdDecl.initializer), 'verifiedUserId??session!.user.id',"
    ]
  ],
  "scripts/test-studio-sessions-owner.mjs": [
    [
      "    '@/lib/stripe/stripe-utils': { getUserSubscription: async () => null },\n    '@/lib/api-hardening': { requireApprovedUser: async () => null },\n    '@/lib/studio-director-rest-sign': { isStudioDirectorRestSignAllEnabled: () => false, requireDbVerifiedSessionUserId: async () => assert.fail('signed mode is off') },\n  }, { Buffer, console: { log: quiet, warn: quiet, error: quiet, info: quiet, debug: quiet }, process: { env: { DIRECTOR_WS_AUTH_SECRET: signingKey } } })",
      "    '@/lib/stripe/stripe-utils': { getUserSubscription: async () => null },\n    '@/lib/api-hardening': { requireApprovedUser: async () => null },\n  }, { Buffer, console: { log: quiet, warn: quiet, error: quiet, info: quiet, debug: quiet }, process: { env: { DIRECTOR_WS_AUTH_SECRET: signingKey } } })",
      "'@/lib/studio-director-rest-sign': { isStudioDirectorRestSignAllEnabled: () => false, requireDbVerifiedSessionUserId: async () => assert.fail('signed mode is off') },"
    ],
    [
      "  // follow-up 2 (c): the mint (unchanged route) and the socket hook's side of it\n  'mint: the owner check is removed': swap('mintSource', 'existingSession.userId !== userId', 'false'),\n  'mint: the owner check is inverted': swap('mintSource', 'existingSession.userId !== userId', 'existingSession.userId === userId'),\n  'mint: the owner check compares the e-mail': swap('mintSource', 'existingSession.userId !== userId', 'existingSession.userId !== session.user.email'),",
      "  // follow-up 2 (c): the mint (unchanged route) and the socket hook's side of it\n  'mint: the owner check is removed': swap('mintSource', 'existingSession.userId !== session.user.id', 'false'),\n  'mint: the owner check is inverted': swap('mintSource', 'existingSession.userId !== session.user.id', 'existingSession.userId === session.user.id'),\n  'mint: the owner check compares the e-mail': swap('mintSource', 'existingSession.userId !== session.user.id', 'existingSession.userId !== session.user.email'),",
      "'mint: the owner check is removed': swap('mintSource', 'existingSession.userId !== userId', 'false'),"
    ]
  ],
  "scripts/test-studio-theme-library-manage.mjs": [
    [
      "import { undo047DirectorLocks } from './studio-047-director-locks-strip.mjs'\n",
      "",
      "import { undo047DirectorLocks } from './studio-047-director-locks-strip.mjs'"
    ],
    [
      "{ const realRead = fs.readFileSync; fs.readFileSync = function (file, ...rest) { const out = realRead.call(this, file, ...rest); const rel = typeof file === 'string' ? path.relative(root, file) : ''; return typeof out === 'string' ? undo047DirectorLocks(rel, out) : out } }\n",
      "",
      "return typeof out === 'string' ? undo047DirectorLocks(rel, out) : out"
    ]
  ]
}

export const PIECE_047_STRIP_FILES = Object.keys(PIECE_047_HUNKS)

export const PIECE_047_DIRECTOR_LOCKS_SCOPE_FILES = new Set([
  ...PIECE_047_STRIP_FILES,
  "scripts/studio-047-director-locks-strip.mjs",
  "scripts/studio-app-text-strip.mjs",
  "scripts/studio-later-changes.mjs",
  "scripts/test-order-director-locks-047.mjs",
])

function countOccurrences(text, needle) {
  let count = 0
  let pos = 0
  while (true) {
    const idx = text.indexOf(needle, pos)
    if (idx === -1) return count
    count += 1
    pos = idx + needle.length
  }
}

const DIRECTOR_REST_SIGN_MARKER_RE_047 = /(?<![\w-])DIRECTOR-REST-SIGN(?![\w-])/
const DIRECTOR_REST_SIGN_BASE_RESTORE = {
  "app/api/director/sessions/[sourceSessionId]/handoff/route.ts": [
    [
      "        headers: { 'Content-Type': 'application/json', ...(await directorRestSignHeaders(userId, 'POST', { path: `/api/sessions/${encodeURIComponent(sourceSessionId)}/handoff` })) }, // DIRECTOR-REST-SIGN",
      "        headers: { 'Content-Type': 'application/json' },",
    ],
  ],
  "app/api/ingest-jobs/[jobId]/route.ts": [
    [
      "      { cache: 'no-store', headers: await directorRestSignHeaders(userId, 'GET', { path: `/api/users/${encodeURIComponent(userId)}/ingest-jobs/${encodeURIComponent(jobId)}` }) }, // DIRECTOR-REST-SIGN",
      "      { cache: 'no-store' },",
    ],
  ],
  "app/api/slides/jobs/[jobId]/route.ts": [
    [
      "      { cache: 'no-store', headers: await directorRestSignHeaders(userId, 'GET', { path: `/api/v1/slides/compose-jobs/${encodeURIComponent(jobId)}` }) }, // DIRECTOR-REST-SIGN",
      "      { cache: 'no-store' },",
    ],
  ],
  "app/api/templates/[id]/blueprint/route.ts": [
    [
      "        headers: { 'Content-Type': 'application/json', ...(await directorRestSignHeaders(userId, 'PATCH', { path: `/api/users/${encodeURIComponent(userId)}/templates/${encodeURIComponent(id)}/blueprint` })) }, // DIRECTOR-REST-SIGN",
      "        headers: { 'Content-Type': 'application/json' },",
    ],
  ],
  "app/api/templates/[id]/enrich/route.ts": [
    [
      "      { method: 'POST', headers: await directorRestSignHeaders(userId, 'POST', { path: `/api/users/${encodeURIComponent(userId)}/templates/${encodeURIComponent(id)}/enrich` }) }, // DIRECTOR-REST-SIGN",
      "      { method: 'POST' },",
    ],
  ],
  "app/api/templates/[id]/route.ts": [
    [
      "      { cache: 'no-store', headers: await directorRestSignHeaders(userId, 'GET', { path: `/api/users/${encodeURIComponent(userId)}/templates/${encodeURIComponent(id)}` }) }, // DIRECTOR-REST-SIGN",
      "      { cache: 'no-store' },",
    ],
    [
      "      { method: 'DELETE', headers: await directorRestSignHeaders(userId, 'DELETE', { path: `/api/users/${encodeURIComponent(userId)}/templates/${encodeURIComponent(id)}` }) }, // DIRECTOR-REST-SIGN",
      "      { method: 'DELETE' },",
    ],
    [
      "      { method: 'PATCH', headers: { 'Content-Type': 'application/json', ...(await directorRestSignHeaders(userId, 'PATCH', { path: `/api/users/${encodeURIComponent(userId)}/templates/${encodeURIComponent(id)}` })) }, body: JSON.stringify({ name }) }, // DIRECTOR-REST-SIGN",
      "      { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) },",
    ],
  ],
  "app/api/templates/route.ts": [
    [
      "      { cache: 'no-store', headers: await directorRestSignHeaders(userId, 'GET', { path: `/api/users/${encodeURIComponent(userId)}/templates` }) }, // DIRECTOR-REST-SIGN",
      "      { cache: 'no-store' },",
    ],
    [
      "        headers: { 'Content-Type': 'application/json', ...(await directorRestSignHeaders(userId, 'POST', { path: `/api/users/${encodeURIComponent(userId)}/templates` })) }, // DIRECTOR-REST-SIGN",
      "        headers: { 'Content-Type': 'application/json' },",
    ],
  ],
}

const WS_BQ_CLAIM_BLOCK_RESTORED =
  "  // Signed build-quota claim (contract F-quota-bq-claim v1). Dark: only minted\n" +
  "  // when DECKSTER_WS_BQ_CLAIM_ENABLED=true; off leaves the payload and this\n" +
  "  // response exactly as they were. It is computed from the live database by\n" +
  "  // user id alone; the session JWT's tier / approved / wallet are\n" +
  "  // client-writable and are never read for it. A lookup failure never fails\n" +
  "  // the mint: it becomes ok:null and Director decides whether to retry.\n" +
  "  const bq = isWsBqClaimEnabled() ? await mintBuildQuotaClaim(session.user.id) : null\n\n"

function projectStripDirectorRestSign(rel, s, isBefore) {
  let out = s
  if (isBefore) {
    for (const [has, was] of DIRECTOR_REST_SIGN_BASE_RESTORE[rel] || []) {
      out = out.split('\n').map(line => (line === has ? was : line)).join('\n')
    }
  }
  return out.split('\n').filter(line => !DIRECTOR_REST_SIGN_MARKER_RE_047.test(line)).join('\n')
}

function projectEarlierMarkers(rel, s, text, isBefore) {
  let out = s
  if (!text.includes('// DIRECTOR-REST-SIGN') && s.includes('// DIRECTOR-REST-SIGN')) {
    out = projectStripDirectorRestSign(rel, out, isBefore)
  }
  if (!text.includes('// DUAL-LOOKUP') && out.includes('// DUAL-LOOKUP')) {
    out = out.split('\n').filter(line => !line.includes('// DUAL-LOOKUP')).join('\n')
  }
  if (!text.includes('// D16-OWNER-PROOF') && out.includes('// D16-OWNER-PROOF')) {
    out = out.split('\n').filter(line => !line.includes('// D16-OWNER-PROOF')).join('\n')
  }
  if (rel === 'app/api/studio-deck-import/route.ts' && !text.includes("import { requireApprovedUser } from '@/lib/api-hardening'")) {
    out = out.replace("import { requireApprovedUser } from '@/lib/api-hardening'\n", '')
  }
  if (rel === 'app/api/slides/compose/route.ts' && !text.includes("from '@/lib/api-hardening'")) {
    out = out.replace("import { COMPOSE_BODY_KEYS, isApiHardeningEnabled, pickAllowedKeys, requireApprovedUser, requireSessionOwner } from '@/lib/api-hardening'\n", '')
  }
  if (rel === 'app/api/director/ws-token/route.ts' && !text.includes('if (notApproved) return notApproved')) {
    out = out.replace('  if (notApproved) return notApproved\n', '')
  }
  return out
}

export function undo047DirectorLocks(rel, text) {
  if (typeof text !== "string") return text
  const hunks = PIECE_047_HUNKS[rel]
  if (!hunks) return text

  const matchCounts = hunks.map(([after]) => countOccurrences(text, after))
  const totalMatches = matchCounts.reduce((a, b) => a + b, 0)
  const sigPresent = hunks.some(([, , sig]) => text.includes(sig))

  // Order-independent path: ONLY when an earlier strip in LATER_STRIPS already peeled marker lines from this file.
  const earlierStripped =
    (hunks.some(([a]) => a.includes('// DIRECTOR-REST-SIGN')) && !text.includes('// DIRECTOR-REST-SIGN'))
    || (hunks.some(([a]) => a.includes('// DUAL-LOOKUP')) && !text.includes('// DUAL-LOOKUP'))
    || (hunks.some(([a]) => a.includes('// D16-OWNER-PROOF')) && !text.includes('// D16-OWNER-PROOF'))
    || (rel === 'app/api/studio-deck-import/route.ts' && !text.includes("import { requireApprovedUser } from '@/lib/api-hardening'"))
    || (rel === 'app/api/slides/compose/route.ts' && !text.includes("from '@/lib/api-hardening'"))
    || (rel === 'app/api/director/ws-token/route.ts' && (!text.includes('if (notApproved) return notApproved') || !text.includes("import { isWsBqClaimEnabled }")))

  if (totalMatches === 0 && !sigPresent && !earlierStripped) return text

  if (earlierStripped) {
    const projected = hunks.map(([after, before, sig]) => [
      projectEarlierMarkers(rel, after, text, false),
      projectEarlierMarkers(rel, before, text, true),
      sig,
    ])
    const active = projected.filter(([a, b]) => a !== b)
    const projMatches = active.map(([a]) => countOccurrences(text, a))
    if (projMatches.every(n => n === 0)) {
      // Check no active 047 signature survived.
      for (const [a, , sig] of active) {
        const checkSig = projectEarlierMarkers(rel, sig, text, false).trim()
        if (checkSig && text.includes(checkSig)) {
          throw new Error(`studio-047-director-locks-strip: ${rel} drifted after earlier strip (${checkSig.slice(0, 60)})`)
        }
      }
      return text
    }
    let out = text
    for (let i = 0; i < active.length; i += 1) {
      const [after, before] = active[i]
      const n = countOccurrences(out, after)
      if (n !== 1) {
        throw new Error(`studio-047-director-locks-strip: ${rel} projected hunk #${i + 1} expected exact 1 match (appeared ${n} times)`)
      }
      out = out.replace(after, () => before)
    }
    if (rel === 'app/api/director/ws-token/route.ts' && !out.includes("import { isWsBqClaimEnabled }")) {
      out = out.replace(WS_BQ_CLAIM_BLOCK_RESTORED, '')
    }
    for (const [, , sig] of active) {
      const checkSig = projectEarlierMarkers(rel, sig, text, false).trim()
      if (checkSig && out.includes(checkSig)) {
        throw new Error(`studio-047-director-locks-strip: ${rel} signature remained after projected strip (${checkSig.slice(0, 60)})`)
      }
    }
    return out
  }

  let out = text
  for (let i = 0; i < hunks.length; i++) {
    const [after, before] = hunks[i]
    const n = countOccurrences(out, after)
    if (n !== 1) {
      throw new Error(
        `studio-047-director-locks-strip: ${rel} hunk #${i + 1} expected exact 1 match (drifted or partial match: appeared ${n} times)`,
      )
    }
    out = out.replace(after, () => before)
  }

  for (let i = 0; i < hunks.length; i++) {
    const [, , sig] = hunks[i]
    if (out.includes(sig)) {
      throw new Error(
        `studio-047-director-locks-strip: ${rel} hunk #${i + 1} signature remained after strip (duplicate or drifted hunk)`,
      )
    }
  }
  return out
}

undo047DirectorLocks.stripFirst = true
