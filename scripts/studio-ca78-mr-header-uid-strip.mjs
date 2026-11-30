// Exact reverse edits for Studio Model Router caller proofs.
const registry = 'scripts/studio-later-changes.mjs'
export const CA78_MR_ENV_BLOCK = [
  '# STUDIO MODEL ROUTER HEADER IDENTITY (CA-78 Stage B, server-only). Exact "true" enables the paired header routes.',
  '# Activate only after the Model Router receiver switch is available.',
  'STUDIO_ROUTER_HEADER_USER_ID_ROUTES_ENABLED="false"',
  '',
].join('\n')

const entry = "(await import('./studio-ca78-mr-header-uid-strip.mjs'))"
const note = ' // LATER-CHANGE: PLATFORM (LEAD-STUDIO-CODEX), CA-78 Stage B Model Router header identity'
export const CA78_MR_REGISTRY_LINES = [
  '  ...' + entry + '.CA78_MR_SCOPE_FILES,' + note + '\n',
  '  ' + entry + '.CA78_MR_ENV_BLOCK,' + note + '\n',
  '  ' + entry + '.stripCa78MrHeaderUid,' + note + '\n',
]

const reverseEdits = {
  "scripts/test-studio-model-picker.mjs": [
    [
      "import { stripCa78MrHeaderUid } from './studio-ca78-mr-header-uid-strip.mjs' // LATER-CHANGES: registry read (CA-78 MR)\n",
      "",
    ],
    [
      "const read = rel => { const text = rel in overrides ? overrides[rel] : fs.readFileSync(path.join(root, rel), 'utf8'); return rel === SERVER ? stripCa78MrHeaderUid(rel, text) : text }\n",
      "const read = rel => (rel in overrides ? overrides[rel] : fs.readFileSync(path.join(root, rel), 'utf8'))\n",
    ],
  ],
  "scripts/test-studio-usage-credits.mjs": [
    [
      "import { stripCa78MrHeaderUid } from './studio-ca78-mr-header-uid-strip.mjs' // LATER-CHANGES: registry read (CA-78 MR)\n",
      ""
    ],
    [
      "const read = rel => { const text = fs.readFileSync(path.join(root, rel), 'utf8'); return rel === 'app/api/usage/credits/route.ts' ? stripCa78MrHeaderUid(rel, text) : text } // LATER-CHANGES: registry read (CA-78 MR)\n",
      "const read = rel => fs.readFileSync(path.join(root, rel), 'utf8')\n"
    ]
  ],
  "scripts/test-studio-model-choice.mjs": [
    [
      "import { stripCa78MrHeaderUid } from './studio-ca78-mr-header-uid-strip.mjs' // LATER-CHANGES: registry read (CA-78 MR)\n",
      ""
    ],
    [
      "const read = rel => { const text = stripVoiceCore(rel, (rel in overrides ? overrides[rel] : fs.readFileSync(path.join(root, rel), 'utf8'))); return rel === 'lib/studio-model-choice-server.ts' ? stripCa78MrHeaderUid(rel, text) : text } // LATER-CHANGES: registry read (CA-78 MR)\n",
      "const read = rel => stripVoiceCore(rel, (rel in overrides ? overrides[rel] : fs.readFileSync(path.join(root, rel), 'utf8')))\n"
    ]
  ],
  "scripts/test-studio-model-choice-deck-save.mjs": [
    [
      "import { stripCa78MrHeaderUid } from './studio-ca78-mr-header-uid-strip.mjs' // LATER-CHANGES: registry read (CA-78 MR)\n",
      ""
    ],
    [
      "const read = rel => { const text = (rel in overrides ? overrides[rel] : fs.readFileSync(path.join(root, rel), 'utf8')); return rel === 'lib/studio-model-choice-server.ts' ? stripCa78MrHeaderUid(rel, text) : text } // LATER-CHANGES: registry read (CA-78 MR)\n",
      "const read = rel => (rel in overrides ? overrides[rel] : fs.readFileSync(path.join(root, rel), 'utf8'))\n"
    ]
  ],
  "scripts/test-studio-model-choice-prefs-version.mjs": [
    [
      "import { stripCa78MrHeaderUid } from './studio-ca78-mr-header-uid-strip.mjs' // LATER-CHANGES: registry read (CA-78 MR)\n",
      ""
    ],
    [
      "const read = rel => { const text = (rel in overrides ? overrides[rel] : fs.readFileSync(path.join(root, rel), 'utf8')); return rel === 'lib/studio-model-choice-server.ts' ? stripCa78MrHeaderUid(rel, text) : text } // LATER-CHANGES: registry read (CA-78 MR)\n",
      "const read = rel => (rel in overrides ? overrides[rel] : fs.readFileSync(path.join(root, rel), 'utf8'))\n"
    ]
  ],
  "scripts/test-studio-billing-l5.mjs": [
    [
      "import { stripCa78MrHeaderUid } from './studio-ca78-mr-header-uid-strip.mjs' // LATER-CHANGES: registry read (CA-78 MR)\n",
      ""
    ],
    [
      "const read = rel => { const text = fs.readFileSync(path.join(root, rel), 'utf8'); return rel === 'lib/billing/router-entitlements.ts' ? stripCa78MrHeaderUid(rel, text) : text } // LATER-CHANGES: registry read (CA-78 MR)\n",
      "const read = rel => fs.readFileSync(path.join(root, rel), 'utf8')\n"
    ]
  ],
  "app/api/usage/credits/route.ts": [
    [
      "import { buildRouterUserTarget } from '@/lib/router-header-user-id-routes'\n",
      ""
    ],
    [
      "    const target = buildRouterUserTarget(userId, () => `/v1/usage/user/${encodeURIComponent(userId)}/credits`, '/v1/usage/credits')\n    if (!target) return fail(422, 'usage_read_user_invalid')\n\n",
      ""
    ],
    [
      "      res = await fetch(`${base}${target.path}`, {\n",
      "      res = await fetch(`${base}/v1/usage/user/${encodeURIComponent(userId)}/credits`, {\n"
    ],
    [
      "        headers: { Authorization: `Bearer ${key}`, Accept: 'application/json', ...target.identityHeaders },\n",
      "        headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' },\n"
    ]
  ],
  "lib/billing/router-entitlements.ts": [
    [
      "import { buildRouterUserTarget } from '@/lib/router-header-user-id-routes'\n",
      ""
    ],
    [
      "    const target = buildRouterUserTarget(built.userId, () => `/v1/entitlements/${encodeURIComponent(built.userId)}`, '/v1/entitlements')\n    if (!target) return { skipped: true, reason: 'invalid_user_id' }\n\n",
      ""
    ],
    [
      "      res = await fetch(`${base}${target.path}`, {\n",
      "      res = await fetch(`${base}/v1/entitlements/${encodeURIComponent(built.userId)}`, {\n"
    ],
    [
      "        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Accept: 'application/json', ...target.identityHeaders },\n",
      "        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Accept: 'application/json' },\n"
    ]
  ],
  "lib/studio-model-choice-server.ts": [
    [
      "import { buildRouterUserTarget } from '@/lib/router-header-user-id-routes'\n",
      ""
    ],
    [
      "export type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body?: string; signal?: AbortSignal; cache?: string; redirect?: RequestRedirect }) => Promise<{ status: number; headers: { get(name: string): string | null }; json(): Promise<unknown> }>\n",
      "export type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body?: string; signal?: AbortSignal; cache?: string }) => Promise<{ status: number; headers: { get(name: string): string | null }; json(): Promise<unknown> }>\n"
    ],
    [
      "async function callRouter(fetchImpl: FetchLike, config: RouterConfig, method: string, routerPath: string, payload?: unknown, ifMatch?: string | null, identityHeaders?: Record<string, string>): Promise<Call> {\n  const headers: Record<string, string> = { Accept: 'application/json', Authorization: `Bearer ${config.key}`, ...identityHeaders }\n",
      "async function callRouter(fetchImpl: FetchLike, config: RouterConfig, method: string, routerPath: string, payload?: unknown, ifMatch?: string | null): Promise<Call> {\n  const headers: Record<string, string> = { Accept: 'application/json', Authorization: `Bearer ${config.key}` }\n"
    ],
    [
      "    const response = await fetchImpl(`${config.baseUrl}${routerPath}`, { method, headers, body: payload === undefined ? undefined : JSON.stringify(payload), cache: 'no-store', signal: AbortSignal.timeout(ROUTER_TIMEOUT_MS), ...(identityHeaders ? { redirect: 'error' as const } : {}) })\n",
      "    const response = await fetchImpl(`${config.baseUrl}${routerPath}`, { method, headers, body: payload === undefined ? undefined : JSON.stringify(payload), cache: 'no-store', signal: AbortSignal.timeout(ROUTER_TIMEOUT_MS) })\n"
    ],
    [
      "  const headerPath = deckKey ? `/v1/prefs/sessions/${encodeURIComponent(deckKey)}` : '/v1/prefs'\n  const target = buildRouterUserTarget(user?.id || user?.email || '', () => routerPrefsPath(userId, deckKey), headerPath, deps.env)\n  if (!target) return fail(422, 'invalid_user_id', 'Sign in again.', false)\n",
      "  const routerPath = routerPrefsPath(userId, deckKey)\n"
    ],
    [
      "  const current = await callRouter(deps.fetch, config, 'GET', target.path, undefined, undefined, target.identityHeaders)\n",
      "  const current = await callRouter(deps.fetch, config, 'GET', routerPath)\n"
    ],
    [
      "    written = await callRouter(deps.fetch, config, 'PUT', target.path, { preferences: merged }, current.etag, target.identityHeaders)\n",
      "    written = await callRouter(deps.fetch, config, 'PUT', routerPath, { preferences: merged }, current.etag)\n"
    ],
    [
      "    written = await callRouter(deps.fetch, config, 'PATCH', target.path, { preferences: changes }, current.etag, target.identityHeaders)\n",
      "    written = await callRouter(deps.fetch, config, 'PATCH', routerPath, { preferences: changes }, current.etag)\n"
    ],
    [
      "    const again = await callRouter(deps.fetch, config, 'GET', target.path, undefined, undefined, target.identityHeaders)\n",
      "    const again = await callRouter(deps.fetch, config, 'GET', routerPath)\n"
    ]
  ]
}

export const CA78_MR_SCOPE_FILES = new Set([
  ...Object.keys(reverseEdits),
  '.env.example',
  registry,
  'lib/router-header-user-id-routes.ts',
  'scripts/studio-ca78-mr-header-uid-strip.mjs',
  'scripts/test-studio-ca78-mr-header-uid-routes.mjs',
])

export function stripCa78MrHeaderUid(rel, text) {
  if (typeof text !== 'string') return text
  if (rel === '.env.example') {
    const trailingBlock = '\n\n' + CA78_MR_ENV_BLOCK
    if (text.endsWith(trailingBlock)) return text.slice(0, -trailingBlock.length) + '\n'
    return text.replace(CA78_MR_ENV_BLOCK + '\n', '')
  }
  if (rel === registry) return CA78_MR_REGISTRY_LINES.reduce((out, line) => out.replace(line, ''), text)
  return (reverseEdits[rel] ?? []).reduce((out, [now, before]) => out.replace(now, before), text)
}
