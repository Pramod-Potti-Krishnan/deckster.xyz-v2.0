// Exact reverse edits for the previous Studio proofs.
const REGISTRY = 'scripts/studio-later-changes.mjs'
const ENV = '.env.example'

export const CA78_RESEARCHER_ENV_BLOCK = [
  '# STUDIO RESEARCHER HEADER-UID ROUTES (CA-78 Stage B, server-only). Only the exact value "true" enables header-carried ownership.',
  '# The paired Researcher routes and existing server signing configuration must be available before activation.',
  'STUDIO_RESEARCHER_HEADER_UID_ROUTES_ENABLED="false"',
  '',
].join('\n')

const entry = "(await import('./studio-ca78-researcher-header-uid-strip.mjs'))"
const note = ' // LATER-CHANGE: PLATFORM (LEAD-STUDIO-CODEX), CA-78 Stage B Researcher header identity'
export const CA78_RESEARCHER_REGISTRY_LINES = [
  '  ...' + entry + '.CA78_RESEARCHER_SCOPE_FILES,' + note + '\n',
  '  ' + entry + '.CA78_RESEARCHER_ENV_BLOCK,' + note + '\n',
  '  ' + entry + '.stripCa78ResearcherHeaderUid,' + note + '\n',
]

const reverseEdits = {
  "scripts/test-studio-researcher-token-mint-sites.mjs": [
    [
      "const HEADER_UID_HELPER = 'lib/researcher-header-uid-routes.ts' // CA-78 Stage B\n",
      ""
    ],
    [
      "const ALLOWED_CALLS = { [INGEST_ROUTE]: 1, [TOKEN_ROUTE]: 1, [UPLOAD_PROXY_ROUTE]: 1, [CONNECTORS]: 2, [DIRECTOR_WS_ROUTE]: 1, [HEADER_UID_HELPER]: 1 }\n",
      "const ALLOWED_CALLS = { [INGEST_ROUTE]: 1, [TOKEN_ROUTE]: 1, [UPLOAD_PROXY_ROUTE]: 1, [CONNECTORS]: 2, [DIRECTOR_WS_ROUTE]: 1 }\n"
    ],
    [
      "// CA-78 Stage B: the additional mint site can sign only for the configured, authenticated KG caller.\ncheck('b. the CA-78 KG mint is server-only and signs a canonical owner scoped to kg:<uid>', () => {\n  const sf = need(parsed.get(HEADER_UID_HELPER), HEADER_UID_HELPER)\n  const [mint] = callsTo(sf, MINT)\n  assert.ok(mint && ts.isIdentifier(mint.expression))\n  const holder = nearestFunction(mint)\n  equal(functionName(holder), 'buildKgResearcherRequest', 'only the request builder can mint')\n  assert.ok(isExportedHandler(holder, 'buildKgResearcherRequest'))\n  assert.doesNotMatch(sf.text, /^\\s*['\"]use client['\"]/m)\n  assert.equal(objectProp(mint.arguments[0], 'sessionId')?.getText(sf), \"'kg:' + userId\")\n  assert.equal(objectProp(mint.arguments[0], 'userId')?.getText(sf), 'userId')\n  assert.equal(objectProp(mint.arguments[0], 'ttlSeconds')?.getText(sf), '300')\n  assert.ok(ts.isConditionalExpression(mint.parent) && mint.parent.whenTrue === mint)\n  assert.deepEqual(callsTo(mint.parent.condition, 'isCanonicalResearcherOwner').map(call => call.arguments[0]?.getText(sf)), ['userId'])\n  const callers = files.filter(rel => rel !== HEADER_UID_HELPER\n    && fs.readFileSync(path.join(root, rel), 'utf8').includes('researcher-header-uid-routes'))\n  const allowed = ['graph', 'nodes/[nodeId]', 'purge', 'search', 'settings', 'stats']\n    .map(route => `app/api/knowledge-graph/${route}/route.ts`)\n  deepEqual(callers.sort(), [...allowed, CONNECTORS].sort(), 'the mint helper is imported only by the authorized server files')\n})\n\n",
      ""
    ]
  ],
  "app/api/knowledge-graph/graph/route.ts": [
    [
      "import { getKgBaseUrl, requireKgEntitled } from '@/lib/kg-proxy'\nimport { buildKgResearcherRequest, isResearcherHeaderUidRoutesEnabled } from '@/lib/researcher-header-uid-routes'\n",
      "import { getKgBaseUrl, kgHeaders, requireKgEntitled } from '@/lib/kg-proxy'\n"
    ],
    [
      "    const upstream = buildKgResearcherRequest(kgBaseUrl, 'graph', gate.userId, { Accept: 'application/json' }, { limit })\n    if (upstream.error) return upstream.error\n    const resp = await fetch(upstream.url, { headers: upstream.headers, ...upstream.options })\n",
      "    const resp = await fetch(\n      `${kgBaseUrl}/api/v1/kg/${gate.userId}/graph?limit=${encodeURIComponent(limit)}`,\n      { headers: kgHeaders({ Accept: 'application/json' }) }\n    )\n"
    ],
    [
      "    console.error('[KG Proxy] Graph error:', isResearcherHeaderUidRoutesEnabled() ? 'upstream_failure' : e)\n",
      "    console.error('[KG Proxy] Graph error:', e)\n"
    ]
  ],
  "app/api/knowledge-graph/nodes/[nodeId]/route.ts": [
    [
      "import { getKgBaseUrl, requireKgEntitled } from '@/lib/kg-proxy'\n",
      "import { getKgBaseUrl, kgHeaders, requireKgEntitled } from '@/lib/kg-proxy'\n"
    ],
    [
      "import { buildKgResearcherRequest, isResearcherHeaderUidRoutesEnabled } from '@/lib/researcher-header-uid-routes'\n",
      ""
    ],
    [
      "    const upstream = buildKgResearcherRequest(kgBaseUrl, { nodeId }, gate.userId, { Accept: 'application/json' })\n    if (upstream.error) return upstream.error\n    const resp = await fetch(upstream.url, { headers: upstream.headers, ...upstream.options })\n",
      "    const resp = await fetch(\n      `${kgBaseUrl}/api/v1/kg/${gate.userId}/nodes/${encodeURIComponent(nodeId)}`,\n      { headers: kgHeaders({ Accept: 'application/json' }) }\n    )\n"
    ],
    [
      "    console.error('[KG Proxy] Node detail error:', isResearcherHeaderUidRoutesEnabled() ? 'upstream_failure' : e)\n",
      "    console.error('[KG Proxy] Node detail error:', e)\n"
    ]
  ],
  "app/api/knowledge-graph/purge/route.ts": [
    [
      "import { getKgBaseUrl } from '@/lib/kg-proxy'\nimport { buildKgResearcherRequest, isResearcherHeaderUidRoutesEnabled } from '@/lib/researcher-header-uid-routes'\n",
      "import { getKgBaseUrl, kgHeaders } from '@/lib/kg-proxy'\n"
    ],
    [
      "    const upstream = buildKgResearcherRequest(kgBaseUrl, 'purge', session.user.id)\n    if (upstream.error) return upstream.error\n    const resp = await fetch(upstream.url, {\n",
      "    const resp = await fetch(`${kgBaseUrl}/api/v1/kg/${session.user.id}`, {\n"
    ],
    [
      "      headers: upstream.headers,\n      ...upstream.options,\n",
      "      headers: kgHeaders(),\n"
    ],
    [
      "      const body = isResearcherHeaderUidRoutesEnabled() ? 'upstream_failure' : await resp.text()\n",
      "      const body = await resp.text()\n"
    ],
    [
      "    console.error('[KG Proxy] Purge network error:', isResearcherHeaderUidRoutesEnabled() ? 'upstream_failure' : e)\n",
      "    console.error('[KG Proxy] Purge network error:', e)\n"
    ]
  ],
  "app/api/knowledge-graph/search/route.ts": [
    [
      "import { getKgBaseUrl, requireKgEntitled } from '@/lib/kg-proxy'\n",
      "import { getKgBaseUrl, kgHeaders, requireKgEntitled } from '@/lib/kg-proxy'\n"
    ],
    [
      "import { buildKgResearcherRequest, isResearcherHeaderUidRoutesEnabled } from '@/lib/researcher-header-uid-routes'\n",
      ""
    ],
    [
      "    const upstream = buildKgResearcherRequest(kgBaseUrl, 'search', gate.userId, { 'Content-Type': 'application/json' })\n    if (upstream.error) return upstream.error\n",
      ""
    ],
    [
      "      upstream.url,\n",
      "      `${kgBaseUrl}/api/v1/kg/${gate.userId}/search`,\n"
    ],
    [
      "        headers: upstream.headers,\n        ...upstream.options,\n",
      "        headers: kgHeaders({ 'Content-Type': 'application/json' }),\n"
    ],
    [
      "    console.error('[KG Proxy] Search error:', isResearcherHeaderUidRoutesEnabled() ? 'upstream_failure' : e)\n",
      "    console.error('[KG Proxy] Search error:', e)\n"
    ]
  ],
  "app/api/knowledge-graph/settings/route.ts": [
    [
      "import { getKgBaseUrl } from '@/lib/kg-proxy'\nimport { buildKgResearcherRequest, isResearcherHeaderUidRoutesEnabled } from '@/lib/researcher-header-uid-routes'\n",
      "import { getKgBaseUrl, kgHeaders } from '@/lib/kg-proxy'\n"
    ],
    [
      "    const upstream = buildKgResearcherRequest(kgBaseUrl, 'settings', session.user.id, { Accept: 'application/json' })\n    if (upstream.error) return upstream.error\n",
      ""
    ],
    [
      "    const resp = await fetch(upstream.url, {\n      headers: upstream.headers,\n",
      "    const resp = await fetch(`${kgBaseUrl}/api/v1/kg/settings/${session.user.id}`, {\n      headers: kgHeaders({ Accept: 'application/json' }),\n"
    ],
    [
      "      ...upstream.options,\n",
      ""
    ],
    [
      "    console.error('[KG Proxy] Settings fetch error:', isResearcherHeaderUidRoutesEnabled() ? 'upstream_failure' : e)\n",
      "    console.error('[KG Proxy] Settings fetch error:', e)\n"
    ]
  ],
  "app/api/knowledge-graph/stats/route.ts": [
    [
      "import { getKgBaseUrl, requireKgEntitled } from '@/lib/kg-proxy'\nimport { buildKgResearcherRequest, isResearcherHeaderUidRoutesEnabled } from '@/lib/researcher-header-uid-routes'\n",
      "import { getKgBaseUrl, kgHeaders, requireKgEntitled } from '@/lib/kg-proxy'\n"
    ],
    [
      "    const upstream = buildKgResearcherRequest(kgBaseUrl, 'stats', gate.userId, { Accept: 'application/json' })\n    if (upstream.error) return upstream.error\n    const resp = await fetch(upstream.url, { headers: upstream.headers, ...upstream.options })\n",
      "    const resp = await fetch(\n      `${kgBaseUrl}/api/v1/kg/${gate.userId}/stats`,\n      { headers: kgHeaders({ Accept: 'application/json' }) }\n    )\n"
    ],
    [
      "    console.error('[KG Proxy] Stats error:', isResearcherHeaderUidRoutesEnabled() ? 'upstream_failure' : e)\n",
      "    console.error('[KG Proxy] Stats error:', e)\n"
    ]
  ],
  "lib/connectors-gdrive-server.ts": [
    [
      "import { gdriveItemsQuery, isCanonicalResearcherOwner, isResearcherHeaderUidRoutesEnabled } from '@/lib/researcher-header-uid-routes'\n",
      ""
    ],
    [
      "  if (isResearcherHeaderUidRoutesEnabled() && !isCanonicalResearcherOwner(g.userId)) return notConfigured()\n",
      ""
    ],
    [
      "  return guarded(msg, async () => relay(await callResearcher(g.userId, '/gdrive/items', 'GET', undefined, gdriveItemsQuery(g.userId)), listView, msg))\n",
      "  return guarded(msg, async () => relay(await callResearcher(g.userId, '/gdrive/items', 'GET', undefined, { owner_id: g.userId }), listView, msg))\n"
    ]
  ]
}

export const CA78_RESEARCHER_SCOPE_FILES = new Set([
  ...Object.keys(reverseEdits),
  ENV,
  REGISTRY,
  'lib/researcher-header-uid-routes.ts',
  'scripts/studio-ca78-researcher-header-uid-strip.mjs',
  'scripts/test-studio-ca78-researcher-header-uid-routes.mjs',
])

export function stripCa78ResearcherHeaderUid(rel, text) {
  if (typeof text !== 'string') return text
  if (rel === ENV) {
    const trailingBlock = '\n\n' + CA78_RESEARCHER_ENV_BLOCK
    if (text.endsWith(trailingBlock)) return text.slice(0, -trailingBlock.length) + '\n'
    return text.replace(CA78_RESEARCHER_ENV_BLOCK + '\n', '')
  }
  if (rel === REGISTRY) return CA78_RESEARCHER_REGISTRY_LINES.reduce((out, line) => out.replace(line, ''), text)
  const edits = reverseEdits[rel]
  if (!edits) return text
  return edits.reduce((out, [current, original]) => out.replace(current, original), text)
}
