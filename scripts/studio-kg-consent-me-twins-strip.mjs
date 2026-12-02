// CARD-KG-STUDIO-CALLER-AND-CONSENT-UI (L7 Card 2 Part 2, Rev 1.1): Studio /me write/query callers,
// versioned consent policy & forced re-consent UI, honest partial-backfill reporting, and H2 log hygiene.
// Plain node, nothing is read from disk or git here.

const REGISTRY = 'scripts/studio-later-changes.mjs'
const ENV = '.env.example'

export const KG_CONSENT_ME_TWINS_BASE_COMMIT = 'd078fcaa5fc7'
export const KG_CONSENT_ME_TWINS_SERVER_FLAG = 'STUDIO_KG_CONSENT_ME_TWINS_V1_ENABLED'
export const KG_CONSENT_ME_TWINS_CLIENT_FLAG = 'NEXT_PUBLIC_STUDIO_KG_CONSENT_V2_ENABLED'

export const KG_CONSENT_ME_TWINS_ENV_BLOCK = [
  '# STUDIO KG CONSENT & /ME WRITE TWINS (L7 Card 2 Part 2). Both flags take the exact string "true" and default off.',
  '# Activate STUDIO_KG_CONSENT_ME_TWINS_V1_ENABLED only after Researcher M333 (/me write twins) is live; NEXT_PUBLIC_STUDIO_KG_CONSENT_V2_ENABLED enables the versioned consent UI and honest partial backfill.',
  'STUDIO_KG_CONSENT_ME_TWINS_V1_ENABLED="false"',
  'NEXT_PUBLIC_STUDIO_KG_CONSENT_V2_ENABLED="false"',
  '',
].join('\n')

const entry = "(await import('./studio-kg-consent-me-twins-strip.mjs'))"
const note = ' // LATER-CHANGE: L7 (LEAD-KG-AGCL), KG Studio /me write twins and versioned consent UI (STUDIO_KG_CONSENT_ME_TWINS_V1_ENABLED / NEXT_PUBLIC_STUDIO_KG_CONSENT_V2_ENABLED)'
export const KG_CONSENT_ME_TWINS_REGISTRY_LINES = [
  '  ...' + entry + '.KG_CONSENT_ME_TWINS_SCOPE_FILES,' + note + '\n',
  '  ' + entry + '.KG_CONSENT_ME_TWINS_ENV_BLOCK,' + note + '\n',
  '  ' + entry + '.stripKgConsentMeTwins,' + note + '\n',
]

export const KG_CONSENT_ME_TWINS_REVERSE_HUNKS = {
  "lib/researcher-header-uid-routes.ts": [
    [
      "\ntype KgWriteRoute = 'subscribe' | 'unsubscribe' | 'query' | 'backfill' // KG-CONSENT-ME-TWINS\ntype KgRoute = 'settings' | 'purge' | 'stats' | 'graph' | 'search' | KgWriteRoute | { nodeId: string } // KG-CONSENT-ME-TWINS\ntype KgRequest =\n",
      "\ntype KgRoute = 'settings' | 'purge' | 'stats' | 'graph' | 'search' | { nodeId: string }\ntype KgRequest =\n"
    ],
    [
      "\nexport function isStudioKgConsentMeTwinsEnabled(): boolean { // KG-CONSENT-ME-TWINS\n  return process.env.STUDIO_KG_CONSENT_ME_TWINS_V1_ENABLED === 'true' // KG-CONSENT-ME-TWINS\n} // KG-CONSENT-ME-TWINS\n\nconst KG_WRITE_ROUTES = new Set<string>(['subscribe', 'unsubscribe', 'query', 'backfill']) // KG-CONSENT-ME-TWINS\n\n/** Matches the canonical owner accepted by the paired Researcher receiver. */\n",
      "\n/** Matches the canonical owner accepted by the paired Researcher receiver. */\n"
    ],
    [
      "\n  const isWriteRoute = typeof route === 'string' && KG_WRITE_ROUTES.has(route) // KG-CONSENT-ME-TWINS\n  const useMeRoute = isWriteRoute ? isStudioKgConsentMeTwinsEnabled() : isResearcherHeaderUidRoutesEnabled() // KG-CONSENT-ME-TWINS\n  if (!useMeRoute) { // KG-CONSENT-ME-TWINS\n    const legacyPath = isWriteRoute ? '/' + route // KG-CONSENT-ME-TWINS\n      : route === 'settings' ? '/settings/' + userId\n      : route === 'purge' ? '/' + userId\n",
      "\n  if (!isResearcherHeaderUidRoutesEnabled()) {\n    const legacyPath = route === 'settings' ? '/settings/' + userId\n      : route === 'purge' ? '/' + userId\n"
    ]
  ],
  "app/api/knowledge-graph/subscribe/route.ts": [
    [
      "import { getKgBaseUrl, kgHeaders, requireKgEntitled } from '@/lib/kg-proxy'\nimport { CURRENT_KG_CONSENT_VERSION } from '@/lib/kg-consent-policy' // KG-CONSENT-ME-TWINS\nimport { buildKgResearcherRequest, isStudioKgConsentMeTwinsEnabled } from '@/lib/researcher-header-uid-routes' // KG-CONSENT-ME-TWINS\n\nexport async function POST(request?: Request) { // KG-CONSENT-ME-TWINS\n  // Paid-entitlement gate (review finding 1): only a Pro-and-above account\n",
      "import { getKgBaseUrl, kgHeaders, requireKgEntitled } from '@/lib/kg-proxy'\n\nexport async function POST() {\n  // Paid-entitlement gate (review finding 1): only a Pro-and-above account\n"
    ],
    [
      "  const userId = gate.userId\n  const meTwins = isStudioKgConsentMeTwinsEnabled() // KG-CONSENT-ME-TWINS\n\n  if (meTwins) { // KG-CONSENT-ME-TWINS\n    let reqBody: { consent_version?: unknown } = {} // KG-CONSENT-ME-TWINS\n    if (request && typeof request.json === 'function') { // KG-CONSENT-ME-TWINS\n      try { reqBody = (await request.json()) ?? {} } catch { reqBody = {} } // KG-CONSENT-ME-TWINS\n    } // KG-CONSENT-ME-TWINS\n    const version = typeof reqBody.consent_version === 'string' ? reqBody.consent_version.trim() : '' // KG-CONSENT-ME-TWINS\n    if (!version) { // KG-CONSENT-ME-TWINS\n      return NextResponse.json({ error: 'Consent version is required', error_code: 'KG_CONSENT_VERSION_REQUIRED', required_consent_version: CURRENT_KG_CONSENT_VERSION }, { status: 422 }) // KG-CONSENT-ME-TWINS\n    } // KG-CONSENT-ME-TWINS\n    if (version !== CURRENT_KG_CONSENT_VERSION) { // KG-CONSENT-ME-TWINS\n      return NextResponse.json({ error: 'Consent version does not match current policy', error_code: 'KG_CONSENT_VERSION_MISMATCH', required_consent_version: CURRENT_KG_CONSENT_VERSION }, { status: 422 }) // KG-CONSENT-ME-TWINS\n    } // KG-CONSENT-ME-TWINS\n  } // KG-CONSENT-ME-TWINS\n\n",
      "  const userId = gate.userId\n\n"
    ],
    [
      "    const kgBaseUrl = getKgBaseUrl()\n    const upstream = meTwins ? buildKgResearcherRequest(kgBaseUrl, 'subscribe', userId, { 'Content-Type': 'application/json' }) : null // KG-CONSENT-ME-TWINS\n    if (upstream?.error) return upstream.error // KG-CONSENT-ME-TWINS\n    const resp = await fetch(upstream ? upstream.url : `${kgBaseUrl}/api/v1/kg/subscribe`, { // KG-CONSENT-ME-TWINS\n      method: 'POST',\n      headers: upstream ? upstream.headers : kgHeaders({ 'Content-Type': 'application/json' }), // KG-CONSENT-ME-TWINS\n      ...(upstream?.options ?? {}), // KG-CONSENT-ME-TWINS\n      body: JSON.stringify(meTwins ? { cross_session_enabled: true, consent_version: CURRENT_KG_CONSENT_VERSION } : { // KG-CONSENT-ME-TWINS\n        user_id: userId,\n",
      "    const kgBaseUrl = getKgBaseUrl()\n    const resp = await fetch(`${kgBaseUrl}/api/v1/kg/subscribe`, {\n      method: 'POST',\n      headers: kgHeaders({ 'Content-Type': 'application/json' }),\n      body: JSON.stringify({\n        user_id: userId,\n"
    ],
    [
      "    if (!resp.ok) {\n      const body = meTwins ? 'upstream_failure' : await resp.text() // KG-CONSENT-ME-TWINS\n      console.error('[KG Proxy] Subscribe error:', resp.status, body)\n",
      "    if (!resp.ok) {\n      const body = await resp.text()\n      console.error('[KG Proxy] Subscribe error:', resp.status, body)\n"
    ],
    [
      "    if (e instanceof ServiceUrlConfigError) return NextResponse.json({ error: e.message, code: e.code, service_unavailable: true }, { status: 503 })\n    console.error('[KG Proxy] Subscribe network error:', meTwins ? 'upstream_network_failure' : e) // KG-CONSENT-ME-TWINS\n    return NextResponse.json(\n",
      "    if (e instanceof ServiceUrlConfigError) return NextResponse.json({ error: e.message, code: e.code, service_unavailable: true }, { status: 503 })\n    console.error('[KG Proxy] Subscribe network error:', e)\n    return NextResponse.json(\n"
    ]
  ],
  "app/api/knowledge-graph/unsubscribe/route.ts": [
    [
      "import { getKgBaseUrl, kgHeaders } from '@/lib/kg-proxy'\nimport { buildKgResearcherRequest, isStudioKgConsentMeTwinsEnabled } from '@/lib/researcher-header-uid-routes' // KG-CONSENT-ME-TWINS\n\n",
      "import { getKgBaseUrl, kgHeaders } from '@/lib/kg-proxy'\n\n"
    ],
    [
      "  }\n  const meTwins = isStudioKgConsentMeTwinsEnabled() // KG-CONSENT-ME-TWINS\n\n",
      "  }\n\n"
    ],
    [
      "    const kgBaseUrl = getKgBaseUrl()\n    const upstream = meTwins ? buildKgResearcherRequest(kgBaseUrl, 'unsubscribe', session.user.id, { 'Content-Type': 'application/json' }) : null // KG-CONSENT-ME-TWINS\n    if (upstream?.error) return upstream.error // KG-CONSENT-ME-TWINS\n    const resp = await fetch(upstream ? upstream.url : `${kgBaseUrl}/api/v1/kg/unsubscribe`, { // KG-CONSENT-ME-TWINS\n      method: 'POST',\n      headers: upstream ? upstream.headers : kgHeaders({ 'Content-Type': 'application/json' }), // KG-CONSENT-ME-TWINS\n      ...(upstream?.options ?? {}), // KG-CONSENT-ME-TWINS\n      body: JSON.stringify(meTwins ? {} : { user_id: session.user.id }), // KG-CONSENT-ME-TWINS\n    })\n",
      "    const kgBaseUrl = getKgBaseUrl()\n    const resp = await fetch(`${kgBaseUrl}/api/v1/kg/unsubscribe`, {\n      method: 'POST',\n      headers: kgHeaders({ 'Content-Type': 'application/json' }),\n      body: JSON.stringify({ user_id: session.user.id }),\n    })\n"
    ],
    [
      "    if (!resp.ok) {\n      const body = meTwins ? 'upstream_failure' : await resp.text() // KG-CONSENT-ME-TWINS\n      console.error('[KG Proxy] Unsubscribe error:', resp.status, body)\n",
      "    if (!resp.ok) {\n      const body = await resp.text()\n      console.error('[KG Proxy] Unsubscribe error:', resp.status, body)\n"
    ],
    [
      "    if (e instanceof ServiceUrlConfigError) return NextResponse.json({ error: e.message, code: e.code, service_unavailable: true }, { status: 503 })\n    console.error('[KG Proxy] Unsubscribe network error:', meTwins ? 'upstream_network_failure' : e) // KG-CONSENT-ME-TWINS\n    return NextResponse.json(\n",
      "    if (e instanceof ServiceUrlConfigError) return NextResponse.json({ error: e.message, code: e.code, service_unavailable: true }, { status: 503 })\n    console.error('[KG Proxy] Unsubscribe network error:', e)\n    return NextResponse.json(\n"
    ]
  ],
  "app/api/knowledge-graph/query/route.ts": [
    [
      "import { requireApprovedUser } from '@/lib/api-hardening'\nimport { buildKgResearcherRequest, isStudioKgConsentMeTwinsEnabled } from '@/lib/researcher-header-uid-routes' // KG-CONSENT-ME-TWINS\n\n",
      "import { requireApprovedUser } from '@/lib/api-hardening'\n\n"
    ],
    [
      "\n  const meTwins = typeof isStudioKgConsentMeTwinsEnabled === 'function' && isStudioKgConsentMeTwinsEnabled() // KG-CONSENT-ME-TWINS\n  try {\n    const kgBaseUrl = getKgBaseUrl()\n    const upstream = meTwins ? buildKgResearcherRequest(kgBaseUrl, 'query', gate.userId, { 'Content-Type': 'application/json' }) : null // KG-CONSENT-ME-TWINS\n    if (upstream?.error) return upstream.error // KG-CONSENT-ME-TWINS\n    const fullBody = studioKgAskBackendBody(gate.userId, checked.question) // KG-CONSENT-ME-TWINS\n    const { user_id: _omittedUserId, ...meQueryBody } = fullBody // KG-CONSENT-ME-TWINS\n    const resp = await fetch(upstream ? upstream.url : `${kgBaseUrl}/api/v1/kg/query`, { // KG-CONSENT-ME-TWINS\n      method: 'POST',\n      headers: upstream ? upstream.headers : kgHeaders({ 'Content-Type': 'application/json' }), // KG-CONSENT-ME-TWINS\n      ...(upstream?.options ?? {}), // KG-CONSENT-ME-TWINS\n      body: JSON.stringify(meTwins ? meQueryBody : fullBody), // KG-CONSENT-ME-TWINS\n    })\n",
      "\n  try {\n    const kgBaseUrl = getKgBaseUrl()\n    const resp = await fetch(`${kgBaseUrl}/api/v1/kg/query`, {\n      method: 'POST',\n      headers: kgHeaders({ 'Content-Type': 'application/json' }),\n      body: JSON.stringify(studioKgAskBackendBody(gate.userId, checked.question)),\n    })\n"
    ],
    [
      "    if (e instanceof ServiceUrlConfigError) return NextResponse.json({ error: e.message, code: e.code, service_unavailable: true }, { status: 503 })\n    console.error('[KG Proxy] Ask error:', meTwins ? 'upstream_network_failure' : e) // KG-CONSENT-ME-TWINS\n    return NextResponse.json(\n",
      "    if (e instanceof ServiceUrlConfigError) return NextResponse.json({ error: e.message, code: e.code, service_unavailable: true }, { status: 503 })\n    console.error('[KG Proxy] Ask error:', e)\n    return NextResponse.json(\n"
    ]
  ],
  "app/api/knowledge-graph/backfill/route.ts": [
    [
      "import { requireApprovedUser } from '@/lib/api-hardening'\nimport { buildKgResearcherRequest, isStudioKgConsentMeTwinsEnabled } from '@/lib/researcher-header-uid-routes' // KG-CONSENT-ME-TWINS\n\n",
      "import { requireApprovedUser } from '@/lib/api-hardening'\n\n"
    ],
    [
      "\n  const meTwins = isStudioKgConsentMeTwinsEnabled() // KG-CONSENT-ME-TWINS\n  try {\n    const kgBaseUrl = getKgBaseUrl()\n    const upstream = meTwins ? buildKgResearcherRequest(kgBaseUrl, 'backfill', userId, { 'Content-Type': 'application/json' }) : null // KG-CONSENT-ME-TWINS\n    if (upstream?.error) return upstream.error // KG-CONSENT-ME-TWINS\n    const resp = await fetch(upstream ? upstream.url : `${kgBaseUrl}/api/v1/kg/backfill`, { // KG-CONSENT-ME-TWINS\n      method: 'POST',\n      headers: upstream ? upstream.headers : kgHeaders({ 'Content-Type': 'application/json' }), // KG-CONSENT-ME-TWINS\n      ...(upstream?.options ?? {}), // KG-CONSENT-ME-TWINS\n      body: JSON.stringify(meTwins ? { session_ids: sessionIds } : { user_id: userId, session_ids: sessionIds }), // KG-CONSENT-ME-TWINS\n    })\n",
      "\n  try {\n    const kgBaseUrl = getKgBaseUrl()\n    const resp = await fetch(`${kgBaseUrl}/api/v1/kg/backfill`, {\n      method: 'POST',\n      headers: kgHeaders({ 'Content-Type': 'application/json' }),\n      body: JSON.stringify({ user_id: userId, session_ids: sessionIds }),\n    })\n"
    ],
    [
      "    if (!resp.ok) {\n      const body = meTwins ? 'upstream_failure' : await resp.text() // KG-CONSENT-ME-TWINS\n      console.error('[KG Proxy] Backfill error:', resp.status, body)\n",
      "    if (!resp.ok) {\n      const body = await resp.text()\n      console.error('[KG Proxy] Backfill error:', resp.status, body)\n"
    ],
    [
      "    if (e instanceof ServiceUrlConfigError) return NextResponse.json({ error: e.message, code: e.code, service_unavailable: true }, { status: 503 })\n    console.error('[KG Proxy] Backfill network error:', meTwins ? 'upstream_network_failure' : e) // KG-CONSENT-ME-TWINS\n    return NextResponse.json(\n",
      "    if (e instanceof ServiceUrlConfigError) return NextResponse.json({ error: e.message, code: e.code, service_unavailable: true }, { status: 503 })\n    console.error('[KG Proxy] Backfill network error:', e)\n    return NextResponse.json(\n"
    ]
  ],
  "app/api/knowledge-graph/purge/route.ts": [
    [
      "import { getKgBaseUrl } from '@/lib/kg-proxy'\nimport { buildKgResearcherRequest, isResearcherHeaderUidRoutesEnabled, isStudioKgConsentMeTwinsEnabled } from '@/lib/researcher-header-uid-routes' // KG-CONSENT-ME-TWINS\n\n",
      "import { getKgBaseUrl } from '@/lib/kg-proxy'\nimport { buildKgResearcherRequest, isResearcherHeaderUidRoutesEnabled } from '@/lib/researcher-header-uid-routes'\n\n"
    ],
    [
      "    if (!resp.ok) {\n      const body = (isResearcherHeaderUidRoutesEnabled() || isStudioKgConsentMeTwinsEnabled()) ? 'upstream_failure' : await resp.text() // KG-CONSENT-ME-TWINS\n      console.error('[KG Proxy] Purge error:', resp.status, body)\n",
      "    if (!resp.ok) {\n      const body = isResearcherHeaderUidRoutesEnabled() ? 'upstream_failure' : await resp.text()\n      console.error('[KG Proxy] Purge error:', resp.status, body)\n"
    ],
    [
      "    if (e instanceof ServiceUrlConfigError) return NextResponse.json({ error: e.message, code: e.code, service_unavailable: true }, { status: 503 })\n    console.error('[KG Proxy] Purge network error:', isStudioKgConsentMeTwinsEnabled() ? 'upstream_network_failure' : isResearcherHeaderUidRoutesEnabled() ? 'upstream_failure' : e) // KG-CONSENT-ME-TWINS\n    return NextResponse.json(\n",
      "    if (e instanceof ServiceUrlConfigError) return NextResponse.json({ error: e.message, code: e.code, service_unavailable: true }, { status: 503 })\n    console.error('[KG Proxy] Purge network error:', isResearcherHeaderUidRoutesEnabled() ? 'upstream_failure' : e)\n    return NextResponse.json(\n"
    ]
  ],
  "hooks/use-knowledge-graph.ts": [
    [
      "import { isKgEntitled } from '@/lib/kg-entitlement'\nimport { CURRENT_KG_CONSENT_VERSION, evaluateKgConsentState, getCurrentKgConsentPolicy, isStudioKgConsentV2Enabled } from '@/lib/kg-consent-policy' // KG-CONSENT-ME-TWINS\n\n",
      "import { isKgEntitled } from '@/lib/kg-entitlement'\n\n"
    ],
    [
      "  updated_at: string | null\n  current_consent_version?: string | null // KG-CONSENT-ME-TWINS\n  reconsent_required?: boolean | null // KG-CONSENT-ME-TWINS\n  /** Set by the proxy when the KG backend is unreachable / not activated. */\n",
      "  updated_at: string | null\n  /** Set by the proxy when the KG backend is unreachable / not activated. */\n"
    ],
    [
      "  evidence_deleted: number\n  identifiers_erased?: number | null // KG-CONSENT-ME-TWINS\n  limit_note?: string | null // KG-CONSENT-ME-TWINS\n}\n",
      "  evidence_deleted: number\n}\n"
    ],
    [
      "\n  const subscribe = useCallback(async (consentVersion?: string): Promise<boolean> => { // KG-CONSENT-ME-TWINS\n    if (!paidMountedRef.current || !enabled || !userId || paidContextRef.current.lifetime !== paidLifetime) return false\n",
      "\n  const subscribe = useCallback(async (): Promise<boolean> => {\n    if (!paidMountedRef.current || !enabled || !userId || paidContextRef.current.lifetime !== paidLifetime) return false\n"
    ],
    [
      "    try {\n      const consentV2 = isStudioKgConsentV2Enabled() // KG-CONSENT-ME-TWINS\n      const resp = await fetch('/api/knowledge-graph/subscribe', {\n        method: 'POST',\n        ...(consentV2 ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ consent_version: consentVersion ?? CURRENT_KG_CONSENT_VERSION }) } : {}), // KG-CONSENT-ME-TWINS\n        signal: controller.signal,\n",
      "    try {\n      const resp = await fetch('/api/knowledge-graph/subscribe', {\n        method: 'POST',\n        signal: controller.signal,\n"
    ],
    [
      "  const currentSettings = accessResolved ? settings : null\n  const consentV2 = isStudioKgConsentV2Enabled() // KG-CONSENT-ME-TWINS\n  const consentEval = consentV2 ? evaluateKgConsentState(currentSettings) : null // KG-CONSENT-ME-TWINS\n  const isSubscribed = !!(currentSettings?.subscribed && currentSettings?.cross_session_enabled)\n  const reconsentRequired = Boolean(consentEval?.reconsentRequired) // KG-CONSENT-ME-TWINS\n  const currentConsentPolicy = consentV2 ? getCurrentKgConsentPolicy() : null // KG-CONSENT-ME-TWINS\n  const accessLoading =\n",
      "  const currentSettings = accessResolved ? settings : null\n  const isSubscribed = !!(currentSettings?.subscribed && currentSettings?.cross_session_enabled)\n  const accessLoading =\n"
    ],
    [
      "    isSubscribed,\n    reconsentRequired, // KG-CONSENT-ME-TWINS\n    currentConsentPolicy, // KG-CONSENT-ME-TWINS\n    serviceAvailable: accessResolved ? serviceAvailable : true,\n",
      "    isSubscribed,\n    serviceAvailable: accessResolved ? serviceAvailable : true,\n"
    ],
    [
      "\n  const mutate = useCallback(async (action: 'subscribe' | 'unsubscribe' | 'purge', consentVersion?: string): Promise<KgSettings | PurgeResult | null> => { // KG-CONSENT-ME-TWINS\n    const live = liveRef.current\n",
      "\n  const mutate = useCallback(async (action: 'subscribe' | 'unsubscribe' | 'purge'): Promise<KgSettings | PurgeResult | null> => {\n    const live = liveRef.current\n"
    ],
    [
      "      dispatchedRef.current = { owner, action }\n      const sendVersion = action === 'subscribe' && isStudioKgConsentV2Enabled() // KG-CONSENT-ME-TWINS\n      const response = await fetch(`/api/knowledge-graph/${action}`, { method: action === 'purge' ? 'DELETE' : 'POST', ...(sendVersion ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ consent_version: consentVersion ?? CURRENT_KG_CONSENT_VERSION }) } : {}), signal: controller.signal }) // KG-CONSENT-ME-TWINS\n      if (!isCurrent()) return null\n",
      "      dispatchedRef.current = { owner, action }\n      const response = await fetch(`/api/knowledge-graph/${action}`, { method: action === 'purge' ? 'DELETE' : 'POST', signal: controller.signal })\n      if (!isCurrent()) return null\n"
    ],
    [
      "\n  const subscribe = useCallback(async (consentVersion?: string) => Boolean(await mutate('subscribe', consentVersion)), [mutate]) // KG-CONSENT-ME-TWINS\n  const unsubscribe = useCallback(async () => Boolean(await mutate('unsubscribe')), [mutate])\n",
      "\n  const subscribe = useCallback(async () => Boolean(await mutate('subscribe')), [mutate])\n  const unsubscribe = useCallback(async () => Boolean(await mutate('unsubscribe')), [mutate])\n"
    ],
    [
      "\n  const consentV2 = isStudioKgConsentV2Enabled() // KG-CONSENT-ME-TWINS\n  const mgmtConsentEval = consentV2 ? evaluateKgConsentState(currentRecord?.verified ? currentRecord.settings : null) : null // KG-CONSENT-ME-TWINS\n\n  return {\n",
      "\n  return {\n"
    ],
    [
      "    isSubscribed: !!(currentRecord?.verified && currentRecord.settings?.subscribed && currentRecord.settings.cross_session_enabled),\n    reconsentRequired: Boolean(mgmtConsentEval?.reconsentRequired), // KG-CONSENT-ME-TWINS\n    currentConsentPolicy: consentV2 ? getCurrentKgConsentPolicy() : null, // KG-CONSENT-ME-TWINS\n    isLoading: paid.sessionStatus === 'loading' || (enabled && authenticated && (!currentRecord || currentReadLoading && !currentRecord.settings)),\n",
      "    isSubscribed: !!(currentRecord?.verified && currentRecord.settings?.subscribed && currentRecord.settings.cross_session_enabled),\n    isLoading: paid.sessionStatus === 'loading' || (enabled && authenticated && (!currentRecord || currentReadLoading && !currentRecord.settings)),\n"
    ]
  ],
  "app/(app)/settings/knowledge-graph/page.tsx": [
    [
      "import Link from \"next/link\"\nimport { CURRENT_KG_CONSENT_VERSION, formatPurgeReceiptMessage, getCurrentKgConsentPolicy, isStudioKgConsentV2Enabled } from \"@/lib/kg-consent-policy\" // KG-CONSENT-ME-TWINS\n\n",
      "import Link from \"next/link\"\n\n"
    ],
    [
      "const STUDIO_SHELL = process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === \"true\"\nconst CONSENT_V2 = typeof isStudioKgConsentV2Enabled === \"function\" && isStudioKgConsentV2Enabled() // KG-CONSENT-ME-TWINS\ntype KnowledgeGraphAccess = ReturnType<typeof useKnowledgeGraph>\n",
      "const STUDIO_SHELL = process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === \"true\"\ntype KnowledgeGraphAccess = ReturnType<typeof useKnowledgeGraph>\n"
    ],
    [
      "  const [operationNotice, setOperationNotice] = useState<string | null>(null)\n  const [policyAccepted, setPolicyAccepted] = useState(false) // KG-CONSENT-ME-TWINS\n  const consentPolicy = CONSENT_V2 ? (kg.currentConsentPolicy ?? getCurrentKgConsentPolicy()) : null // KG-CONSENT-ME-TWINS\n  const actionGenerationRef = useRef(0)\n",
      "  const [operationNotice, setOperationNotice] = useState<string | null>(null)\n  const actionGenerationRef = useRef(0)\n"
    ],
    [
      "  const recordVerified = !!(kg.settings && kg.capability.available && kg.serviceAvailable)\n  const reconsentRequired = Boolean(CONSENT_V2 && recordVerified && kg.reconsentRequired) // KG-CONSENT-ME-TWINS\n  const consentEnabled = !!(recordVerified && kg.settings?.cross_session_enabled)\n  const consentActive = consentEnabled && !reconsentRequired // KG-CONSENT-ME-TWINS\n\n",
      "  const recordVerified = !!(kg.settings && kg.capability.available && kg.serviceAvailable)\n  const consentEnabled = !!(recordVerified && kg.settings?.cross_session_enabled)\n\n"
    ],
    [
      "    setPurgeUnconfirmed(interruptedRef.current)\n    setPolicyAccepted(false) // KG-CONSENT-ME-TWINS\n    setOperationNotice(interruptedRef.current ? \"A previous management request is unconfirmed after access changed. Already dispatched work may have completed. Check the current settings before deciding whether to send another request.\" : null)\n",
      "    setPurgeUnconfirmed(interruptedRef.current)\n    setOperationNotice(interruptedRef.current ? \"A previous management request is unconfirmed after access changed. Already dispatched work may have completed. Check the current settings before deciding whether to send another request.\" : null)\n"
    ],
    [
      "  const toggleConsent = async (checked: boolean) => {\n    if (!canStart() || confirmationRef.current || (checked && !liveRef.current.canEnable) || (checked && CONSENT_V2 && !policyAccepted)) return // KG-CONSENT-ME-TWINS\n    mutationBusyRef.current = true\n",
      "  const toggleConsent = async (checked: boolean) => {\n    if (!canStart() || confirmationRef.current || (checked && !liveRef.current.canEnable)) return\n    mutationBusyRef.current = true\n"
    ],
    [
      "    try {\n      const confirmed = checked ? await kg.subscribe(CONSENT_V2 ? (consentPolicy?.version ?? CURRENT_KG_CONSENT_VERSION) : undefined) : await kg.unsubscribe() // KG-CONSENT-ME-TWINS\n      if (!isCurrent() || actionGenerationRef.current !== generation) return\n      if (confirmed && checked && CONSENT_V2) setPolicyAccepted(false) // KG-CONSENT-ME-TWINS\n      setOperationNotice(confirmed ? checked ? \"Across-deck consent enabled and checked against the current record.\" : \"Across-deck consent paused and checked against the current record. Retained Knowledge Graph data was not requested for deletion.\" : \"The consent change was not confirmed. Already dispatched work may have completed. Retry settings to review the current record before trying again.\")\n",
      "    try {\n      const confirmed = checked ? await kg.subscribe() : await kg.unsubscribe()\n      if (!isCurrent() || actionGenerationRef.current !== generation) return\n      setOperationNotice(confirmed ? checked ? \"Across-deck consent enabled and checked against the current record.\" : \"Across-deck consent paused and checked against the current record. Retained Knowledge Graph data was not requested for deletion.\" : \"The consent change was not confirmed. Already dispatched work may have completed. Retry settings to review the current record before trying again.\")\n"
    ],
    [
      "        setShowPurgeConfirm(false)\n        setPurgeResult(CONSENT_V2 ? formatPurgeReceiptMessage(result) : `Deletion receipt acknowledged: ${result.nodes_deleted} entities, ${result.edges_deleted} relations, and ${result.evidence_deleted} evidence items removed. Settings record removed: ${result.settings_deleted ? \"yes\" : \"no\"}. This receipt does not describe uploaded files or presentations.`) // KG-CONSENT-ME-TWINS\n      } else setPurgeUnconfirmed(true)\n",
      "        setShowPurgeConfirm(false)\n        setPurgeResult(`Deletion receipt acknowledged: ${result.nodes_deleted} entities, ${result.edges_deleted} relations, and ${result.evidence_deleted} evidence items removed. Settings record removed: ${result.settings_deleted ? \"yes\" : \"no\"}. This receipt does not describe uploaded files or presentations.`)\n      } else setPurgeUnconfirmed(true)\n"
    ],
    [
      "        <div className=\"space-y-0.5\"><Label htmlFor=\"knowledge-graph-subscription\">Across-deck Knowledge consent</Label><p id=\"knowledge-graph-subscription-help\" className=\"text-sm text-muted-foreground\">Pause existing consent to stop engagement while retaining graph data. Enabling or resuming requires verified paid eligibility.</p></div>\n        <Switch id=\"knowledge-graph-subscription\" aria-label=\"Across-deck Knowledge consent\" aria-describedby=\"knowledge-graph-subscription-help\" aria-busy={toggleLoading} checked={CONSENT_V2 ? consentActive : consentEnabled} disabled={busy || confirmationVisible || !kg.managementReady || (!(CONSENT_V2 ? consentActive : consentEnabled) && (kg.isEntitlementLoading || !kg.isEntitled || (CONSENT_V2 && !policyAccepted)))} onCheckedChange={toggleConsent} /> {/* KG-CONSENT-ME-TWINS */}\n      </div>\n      {CONSENT_V2 && reconsentRequired && consentPolicy && <Alert data-studio-knowledge-settings-reconsent=\"true\" className=\"border-amber-300 dark:border-amber-800\"><AlertTriangle className=\"h-4 w-4 text-amber-600\" /><AlertDescription className=\"space-y-3\"><p><strong>Consent update required ({consentPolicy.version}):</strong> {consentPolicy.retainedUnusedNotice}</p><div className=\"flex flex-wrap gap-2\"><Button size=\"sm\" disabled={busy || confirmationVisible || !kg.managementReady || !kg.isEntitled || kg.isEntitlementLoading || !policyAccepted} onClick={() => void toggleConsent(true)}>Accept {consentPolicy.version} and resume</Button><Button size=\"sm\" variant=\"outline\" disabled={busy || confirmationVisible || !kg.managementReady} onClick={() => void toggleConsent(false)}>Pause instead</Button></div></AlertDescription></Alert>} {/* KG-CONSENT-ME-TWINS */}\n      {CONSENT_V2 && consentPolicy && (!consentActive) && <section data-studio-knowledge-settings-policy=\"true\" aria-label=\"Knowledge Graph consent policy\" className=\"space-y-2 rounded-lg border p-4 text-sm\"><div className=\"flex items-center justify-between gap-2\"><strong>{consentPolicy.title}</strong><span data-studio-knowledge-settings-policy-version={consentPolicy.version} className=\"rounded border px-2 py-0.5 font-mono text-xs\">{consentPolicy.version}</span></div><p className=\"text-muted-foreground\">{consentPolicy.summary}</p><ul className=\"list-disc space-y-1 pl-5 text-muted-foreground\">{consentPolicy.disclosures.map((line, i) => <li key={i}>{line}</li>)}</ul><label htmlFor=\"knowledge-graph-consent-ack\" className=\"flex items-start gap-2 pt-1\"><input id=\"knowledge-graph-consent-ack\" type=\"checkbox\" checked={policyAccepted} disabled={busy || !kg.managementReady} onChange={(e) => setPolicyAccepted(e.target.checked)} className=\"mt-1\" /><span>I have read and accept the Knowledge Graph consent policy version {consentPolicy.version}.</span></label></section>} {/* KG-CONSENT-ME-TWINS */}\n      {kg.error && <p data-studio-knowledge-settings-error={STUDIO_SHELL ? \"true\" : undefined} role=\"alert\" className=\"text-sm text-red-600\">{kg.error}</p>}\n",
      "        <div className=\"space-y-0.5\"><Label htmlFor=\"knowledge-graph-subscription\">Across-deck Knowledge consent</Label><p id=\"knowledge-graph-subscription-help\" className=\"text-sm text-muted-foreground\">Pause existing consent to stop engagement while retaining graph data. Enabling or resuming requires verified paid eligibility.</p></div>\n        <Switch id=\"knowledge-graph-subscription\" aria-label=\"Across-deck Knowledge consent\" aria-describedby=\"knowledge-graph-subscription-help\" aria-busy={toggleLoading} checked={consentEnabled} disabled={busy || confirmationVisible || !kg.managementReady || (!consentEnabled && (kg.isEntitlementLoading || !kg.isEntitled))} onCheckedChange={toggleConsent} />\n      </div>\n      {kg.error && <p data-studio-knowledge-settings-error={STUDIO_SHELL ? \"true\" : undefined} role=\"alert\" className=\"text-sm text-red-600\">{kg.error}</p>}\n"
    ],
    [
      "      {!confirmationVisible ? <div data-studio-knowledge-settings-delete={STUDIO_SHELL ? \"true\" : undefined} className=\"flex items-center justify-between rounded-lg border border-red-200 p-4 dark:border-red-900/50\">\n        <div className=\"flex items-center gap-3\"><Trash2 className=\"h-5 w-5 text-red-500\" /><div><p className=\"font-medium text-red-700 dark:text-red-400\">Delete retained Knowledge Graph data</p><p className=\"text-sm text-muted-foreground\">{CONSENT_V2 && consentPolicy ? consentPolicy.eraseScopeNotice : \"This requests deletion of graph records, not uploaded files or presentations. Availability does not establish how much data is retained.\"}</p></div></div> {/* KG-CONSENT-ME-TWINS */}\n        <Button ref={deleteButtonRef} data-studio-knowledge-settings-outline={STUDIO_SHELL ? \"true\" : undefined} variant=\"outline\" className=\"text-red-600 hover:bg-red-50 hover:text-red-700\" disabled={busy || !kg.managementReady} onClick={() => { if (!canStart()) return; confirmationRef.current = ownerLifetime; setPurgeUnconfirmed(false); setPurgeResult(null); setShowPurgeConfirm(true) }}>Delete</Button>\n      </div> : <Alert data-studio-knowledge-settings-confirm={STUDIO_SHELL ? \"true\" : undefined} className=\"border-red-200 dark:border-red-900/50\"><AlertTriangle className=\"h-4 w-4 text-red-600\" /><AlertDescription className=\"space-y-4\">\n        <p>{CONSENT_V2 && consentPolicy ? `${consentPolicy.eraseScopeNotice} Deletion cannot be undone once the service performs it.` : \"This requests deletion of your retained Knowledge Graph entities, relations, evidence, and settings. Deletion cannot be undone once the service performs it. Uploaded files and presentations are not included in this request.\"}</p> {/* KG-CONSENT-ME-TWINS */}\n        {purgeLoading && <p role=\"status\">Waiting for the deletion receipt. Do not change consent while this request is pending.</p>}\n",
      "      {!confirmationVisible ? <div data-studio-knowledge-settings-delete={STUDIO_SHELL ? \"true\" : undefined} className=\"flex items-center justify-between rounded-lg border border-red-200 p-4 dark:border-red-900/50\">\n        <div className=\"flex items-center gap-3\"><Trash2 className=\"h-5 w-5 text-red-500\" /><div><p className=\"font-medium text-red-700 dark:text-red-400\">Delete retained Knowledge Graph data</p><p className=\"text-sm text-muted-foreground\">This requests deletion of graph records, not uploaded files or presentations. Availability does not establish how much data is retained.</p></div></div>\n        <Button ref={deleteButtonRef} data-studio-knowledge-settings-outline={STUDIO_SHELL ? \"true\" : undefined} variant=\"outline\" className=\"text-red-600 hover:bg-red-50 hover:text-red-700\" disabled={busy || !kg.managementReady} onClick={() => { if (!canStart()) return; confirmationRef.current = ownerLifetime; setPurgeUnconfirmed(false); setPurgeResult(null); setShowPurgeConfirm(true) }}>Delete</Button>\n      </div> : <Alert data-studio-knowledge-settings-confirm={STUDIO_SHELL ? \"true\" : undefined} className=\"border-red-200 dark:border-red-900/50\"><AlertTriangle className=\"h-4 w-4 text-red-600\" /><AlertDescription className=\"space-y-4\">\n        <p>This requests deletion of your retained Knowledge Graph entities, relations, evidence, and settings. Deletion cannot be undone once the service performs it. Uploaded files and presentations are not included in this request.</p>\n        {purgeLoading && <p role=\"status\">Waiting for the deletion receipt. Do not change consent while this request is pending.</p>}\n"
    ]
  ],
  "app/(app)/knowledge/page.tsx": [
    [
      "import \"@/components/knowledge/studio-knowledge.css\"\nimport { getCurrentKgConsentPolicy, isStudioKgConsentV2Enabled, summarizeBackfillOutcome, type BackfillSessionOutcomeLike } from \"@/lib/kg-consent-policy\" // KG-CONSENT-ME-TWINS\n\n",
      "import \"@/components/knowledge/studio-knowledge.css\"\n\n"
    ],
    [
      "const KG_ASK = process.env.NEXT_PUBLIC_STUDIO_KG_ASK === \"true\" && STUDIO_SHELL\nconst CONSENT_V2 = typeof isStudioKgConsentV2Enabled === \"function\" && isStudioKgConsentV2Enabled() // KG-CONSENT-ME-TWINS\n\n",
      "const KG_ASK = process.env.NEXT_PUBLIC_STUDIO_KG_ASK === \"true\" && STUDIO_SHELL\n\n"
    ],
    [
      "}: {\n  kind: \"loading\" | \"locked\" | \"paused\" | \"unavailable\" | \"reconsent\" // KG-CONSENT-ME-TWINS\n  onRetry?: () => void\n",
      "}: {\n  kind: \"loading\" | \"locked\" | \"paused\" | \"unavailable\"\n  onRetry?: () => void\n"
    ],
    [
      "    },\n    reconsent: { // KG-CONSENT-ME-TWINS\n      icon: ShieldCheck, // KG-CONSENT-ME-TWINS\n      title: \"Knowledge Graph consent update required\", // KG-CONSENT-ME-TWINS\n      description: getCurrentKgConsentPolicy().retainedUnusedNotice, // KG-CONSENT-ME-TWINS\n    }, // KG-CONSENT-ME-TWINS\n  }[kind]\n",
      "    },\n  }[kind]\n"
    ],
    [
      "            )}\n            {kind === \"reconsent\" && ( // KG-CONSENT-ME-TWINS\n              <div className=\"mt-7 flex flex-wrap gap-3\"> {/* KG-CONSENT-ME-TWINS */}\n                <Button data-studio-v4-access-role=\"primary\" asChild><Link href=\"/settings/knowledge-graph\"><ShieldCheck className=\"mr-2 h-4 w-4\" /> Review and renew consent</Link></Button> {/* KG-CONSENT-ME-TWINS */}\n                <Button data-studio-v4-access-role=\"secondary\" asChild variant=\"outline\"><Link href=\"/builder\">{process.env.NEXT_PUBLIC_STUDIO_V4_LABELS === \"true\" ? \"Back to Studio\" : \"Back to Builder\"}</Link></Button> {/* KG-CONSENT-ME-TWINS */}\n              </div> // KG-CONSENT-ME-TWINS\n            )} {/* KG-CONSENT-ME-TWINS */}\n          </div>\n",
      "            )}\n          </div>\n"
    ],
    [
      "\n  const [reconsentBlocked, setReconsentBlocked] = useState(false) // KG-CONSENT-ME-TWINS\n  // Match the rendered gate below. Hook loading can temporarily hide resolved\n",
      "\n  // Match the rendered gate below. Hook loading can temporarily hide resolved\n"
    ],
    [
      "  const accessStatus = kg.isLoading ? \"pending\" :\n    !kg.isEntitled || !kg.serviceAvailable || (kg.error && !kg.settings) || !kg.isSubscribed || (CONSENT_V2 && (kg.reconsentRequired || reconsentBlocked)) ? \"blocked\" : \"ready\" // KG-CONSENT-ME-TWINS\n  const accessRef = useRef({ owner: kg.accountKey, lifetime: 0, revision: 0, status: accessStatus })\n",
      "  const accessStatus = kg.isLoading ? \"pending\" :\n    !kg.isEntitled || !kg.serviceAvailable || (kg.error && !kg.settings) || !kg.isSubscribed ? \"blocked\" : \"ready\"\n  const accessRef = useRef({ owner: kg.accountKey, lifetime: 0, revision: 0, status: accessStatus })\n"
    ],
    [
      "      if (!statsResponse.ok || !graphResponse.ok) {\n        if (CONSENT_V2 && (statsResponse.status === 403 || graphResponse.status === 403)) { // KG-CONSENT-ME-TWINS\n          const errBody = await (statsResponse.status === 403 ? statsResponse : graphResponse).json().catch(() => ({})) as { error_code?: string; detail?: { error_code?: string } } // KG-CONSENT-ME-TWINS\n          if (errBody?.error_code === \"KG_RECONSENT_REQUIRED\" || errBody?.detail?.error_code === \"KG_RECONSENT_REQUIRED\") { // KG-CONSENT-ME-TWINS\n            setReconsentBlocked(true) // KG-CONSENT-ME-TWINS\n            return // KG-CONSENT-ME-TWINS\n          } // KG-CONSENT-ME-TWINS\n        } // KG-CONSENT-ME-TWINS\n        const unavailable = statsResponse.status === 503 || graphResponse.status === 503\n",
      "      if (!statsResponse.ok || !graphResponse.ok) {\n        const unavailable = statsResponse.status === 503 || graphResponse.status === 503\n"
    ],
    [
      "      retryable: 0,\n      skipped: 0, // KG-CONSENT-ME-TWINS\n      anyIncompleteFlag: false, // KG-CONSENT-ME-TWINS\n      results: [] as BackfillSessionOutcomeLike[], // KG-CONSENT-ME-TWINS\n      alreadyPresent: 0,\n",
      "      retryable: 0,\n      alreadyPresent: 0,\n"
    ],
    [
      "        totals.retryable += Number(body.sessions_retryable ?? 0)\n        if (typeof body.sessions_skipped === \"number\") totals.skipped += body.sessions_skipped // KG-CONSENT-ME-TWINS\n        if (body.backfill_complete === false) totals.anyIncompleteFlag = true // KG-CONSENT-ME-TWINS\n        if (Array.isArray(body.results)) totals.results.push(...(body.results as BackfillSessionOutcomeLike[])) // KG-CONSENT-ME-TWINS\n        totals.alreadyPresent += Number(body.sessions_already_consolidated ?? 0)\n",
      "        totals.retryable += Number(body.sessions_retryable ?? 0)\n        totals.alreadyPresent += Number(body.sessions_already_consolidated ?? 0)\n"
    ],
    [
      "      if (!await admitted() || !isCurrent()) return\n      if (CONSENT_V2) { // KG-CONSENT-ME-TWINS\n        const summary = summarizeBackfillOutcome({ // KG-CONSENT-ME-TWINS\n          sessions_processed: totals.processed, // KG-CONSENT-ME-TWINS\n          sessions_completed: totals.completed, // KG-CONSENT-ME-TWINS\n          sessions_retryable: totals.retryable, // KG-CONSENT-ME-TWINS\n          sessions_skipped: totals.skipped || undefined, // KG-CONSENT-ME-TWINS\n          sessions_already_consolidated: totals.alreadyPresent, // KG-CONSENT-ME-TWINS\n          entities_created: totals.entitiesCreated, // KG-CONSENT-ME-TWINS\n          entities_merged: totals.entitiesMerged, // KG-CONSENT-ME-TWINS\n          backfill_complete: totals.anyIncompleteFlag ? false : undefined, // KG-CONSENT-ME-TWINS\n          more_batches_remain: moreBatchesRemain, // KG-CONSENT-ME-TWINS\n          results: totals.results, // KG-CONSENT-ME-TWINS\n        }) // KG-CONSENT-ME-TWINS\n        setImportNotice({ tone: summary.tone, text: summary.text }) // KG-CONSENT-ME-TWINS\n      } else { // KG-CONSENT-ME-TWINS\n      setImportNotice({\n",
      "      if (!await admitted() || !isCurrent()) return\n      setImportNotice({\n"
    ],
    [
      "      })\n      } // KG-CONSENT-ME-TWINS\n      if (await admitted() && isCurrent()) await loadData()\n",
      "      })\n      if (await admitted() && isCurrent()) await loadData()\n"
    ],
    [
      "  if (!kg.serviceAvailable || (kg.error && !kg.settings)) return <AccessState kind=\"unavailable\" onRetry={() => void kg.refetch()} />\n  if (CONSENT_V2 && (kg.reconsentRequired || reconsentBlocked)) return <AccessState kind=\"reconsent\" /> // KG-CONSENT-ME-TWINS\n  if (!kg.isSubscribed) return <AccessState kind=\"paused\" />\n",
      "  if (!kg.serviceAvailable || (kg.error && !kg.settings)) return <AccessState kind=\"unavailable\" onRetry={() => void kg.refetch()} />\n  if (!kg.isSubscribed) return <AccessState kind=\"paused\" />\n"
    ]
  ],
  "scripts/test-studio-researcher-token-mint-sites.mjs": [
    [
      "  const allowed = ['backfill', 'graph', 'nodes/[nodeId]', 'purge', 'query', 'search', 'settings', 'stats', 'subscribe', 'unsubscribe']",
      "  const allowed = ['graph', 'nodes/[nodeId]', 'purge', 'search', 'settings', 'stats']"
    ]
  ],
  "scripts/test-studio-kg-ask.mjs": [
    [
      "import { stripChatParityMore, CHAT_PARITY_MORE_FILES } from './studio-chat-parity-more-strip.mjs' // LATER-CHANGES: registry read (CHAT-PARITY-MORE): the remaining slash commands (stacked after the workspace's) mark lines in the Knowledge, Themes and Templates files; this proof reads them as the workspace commands left them\nimport { stripKgConsentMeTwins } from './studio-kg-consent-me-twins-strip.mjs' // LATER-CHANGE: L7 Card 2 Part 2 (KG-CONSENT-ME-TWINS): strip its Knowledge page lines before this proof reads them\n\nconst repoRoot = path.resolve(new URL('..', import.meta.url).pathname)\n{ const realRead = fs.readFileSync; fs.readFileSync = function (file, ...rest) { const out = realRead.call(this, file, ...rest); const rel = typeof file === 'string' ? path.relative(repoRoot, file) : ''; const withoutKg = typeof out === 'string' && (rel === 'app/(app)/knowledge/page.tsx' || rel === 'app/api/knowledge-graph/query/route.ts') ? stripKgConsentMeTwins(rel, out) : out; return typeof withoutKg === 'string' && CHAT_PARITY_MORE_FILES.includes(rel) ? stripChatParityMore(rel, withoutKg) : withoutKg } } // LATER-CHANGES: registry read (CHAT-PARITY-MORE): every read of a file the remaining commands touched is the file without their marked lines (that change's own strip, never the registry, before this proof's own strips read it)",
      "import { stripChatParityMore, CHAT_PARITY_MORE_FILES } from './studio-chat-parity-more-strip.mjs' // LATER-CHANGES: registry read (CHAT-PARITY-MORE): the remaining slash commands (stacked after the workspace's) mark lines in the Knowledge, Themes and Templates files; this proof reads them as the workspace commands left them\n\nconst repoRoot = path.resolve(new URL('..', import.meta.url).pathname)\n{ const realRead = fs.readFileSync; fs.readFileSync = function (file, ...rest) { const out = realRead.call(this, file, ...rest); const rel = typeof file === 'string' ? path.relative(repoRoot, file) : ''; return typeof out === 'string' && CHAT_PARITY_MORE_FILES.includes(rel) ? stripChatParityMore(rel, out) : out } } // LATER-CHANGES: registry read (CHAT-PARITY-MORE): every read of a file the remaining commands touched is the file without their marked lines (that change's own strip, never the registry, before this proof's own strips read it)"
    ]
  ]
}

export function stripKgConsentMeTwins(rel, text) {
  if (typeof text !== 'string') return text
  if (rel === REGISTRY) {
    let out = text
    for (const line of KG_CONSENT_ME_TWINS_REGISTRY_LINES) out = out.replace(line, '')
    return out
  }
  if (rel === ENV) {
    const block = '\n' + KG_CONSENT_ME_TWINS_ENV_BLOCK
    if (text.includes(block)) return text.replace(block, '')
    const bare = '\n' + KG_CONSENT_ME_TWINS_ENV_BLOCK.trimEnd()
    return text.includes(bare) ? text.replace(bare, '') : text
  }
  const hunks = KG_CONSENT_ME_TWINS_REVERSE_HUNKS[rel]
  if (!hunks) return text
  let out = text
  for (const [now, before] of hunks) {
    const at = out.indexOf(now)
    if (at >= 0) out = out.slice(0, at) + before + out.slice(at + now.length)
  }
  return out
}

export const KG_CONSENT_ME_TWINS_SCOPE_FILES = new Set([
  "lib/kg-consent-policy.ts",
  "lib/researcher-header-uid-routes.ts",
  "app/api/knowledge-graph/subscribe/route.ts",
  "app/api/knowledge-graph/unsubscribe/route.ts",
  "app/api/knowledge-graph/query/route.ts",
  "app/api/knowledge-graph/backfill/route.ts",
  "app/api/knowledge-graph/purge/route.ts",
  "hooks/use-knowledge-graph.ts",
  "app/(app)/settings/knowledge-graph/page.tsx",
  "app/(app)/knowledge/page.tsx",
  ".env.example",
  "scripts/studio-kg-consent-me-twins-strip.mjs",
  "scripts/studio-later-changes.mjs",
  "scripts/test-studio-kg-consent-me-twins.mjs",
  "scripts/test-studio-researcher-token-mint-sites.mjs",
  "scripts/test-studio-kg-ask.mjs"
])
