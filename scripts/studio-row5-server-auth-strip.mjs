// Pure zero-I/O strip for OWNER-G Pre-Row-5 Server Auth + G-S6 Duplicate DeckBinding (dark-by-default).
// Restores every modified file byte-for-byte to origin/uat base 9bb02cdc53e9c8c878ceb4ce30c87ce5c7fa54b1.

export const STUDIO_ROW5_SERVER_AUTH_BASE_COMMIT = '9bb02cdc53e9c8c878ceb4ce30c87ce5c7fa54b1'

export const STUDIO_ROW5_SERVER_AUTH_FLAGS = [
  'STUDIO_LAYOUT_SERVER_AUTH_V1_ENABLED',
  'STUDIO_PUBLISH_DOWNLOADS_AUTH_V1_ENABLED',
]

export const STUDIO_ROW5_SERVER_AUTH_ENV_BLOCK = [
  '# STUDIO ROW 5 SERVER AUTH + DUPLICATE DECK BINDING (OWNER-G, G-P8 / G-S6). Both server-only flags take the exact string "true" and default OFF.',
  '# Off: Layout server fetches (publish/narration) and publish-download server calls send exact baseline headers; duplicate route DeckBinding write stays gated by STUDIO_DECK_BINDINGS_WRITE_V1_ENABLED.',
  '# On: STUDIO_LAYOUT_SERVER_AUTH_V1_ENABLED attaches X-Layout-Service-Token (from LAYOUT_SERVICE_TOKEN) on server-side Layout fetches; STUDIO_PUBLISH_DOWNLOADS_AUTH_V1_ENABLED attaches a short-lived HS256 Authorization Bearer token (from SUPABASE_JWT_SECRET) for the published deck owner on Downloads export calls.',
  'STUDIO_LAYOUT_SERVER_AUTH_V1_ENABLED="false"',
  'STUDIO_PUBLISH_DOWNLOADS_AUTH_V1_ENABLED="false"',
  '',
].join('\n')

export const STUDIO_ROW5_SERVER_AUTH_REGISTRY_LINES = [
  "  ...(await import('./studio-row5-server-auth-strip.mjs')).STUDIO_ROW5_SERVER_AUTH_SCOPE_FILES, // LATER-CHANGE: OWNER-G, pre-Row-5 server auth for Layout/Downloads and duplicate DeckBinding write (STUDIO_LAYOUT_SERVER_AUTH_V1_ENABLED / STUDIO_PUBLISH_DOWNLOADS_AUTH_V1_ENABLED / STUDIO_DECK_BINDINGS_WRITE_V1_ENABLED)",
  "  (await import('./studio-row5-server-auth-strip.mjs')).STUDIO_ROW5_SERVER_AUTH_ENV_BLOCK, // LATER-CHANGE: OWNER-G, pre-Row-5 server auth for Layout/Downloads and duplicate DeckBinding write (STUDIO_LAYOUT_SERVER_AUTH_V1_ENABLED / STUDIO_PUBLISH_DOWNLOADS_AUTH_V1_ENABLED / STUDIO_DECK_BINDINGS_WRITE_V1_ENABLED)",
  "  (await import('./studio-row5-server-auth-strip.mjs')).stripStudioRow5ServerAuth, // LATER-CHANGE: OWNER-G, pre-Row-5 server auth for Layout/Downloads and duplicate DeckBinding write (STUDIO_LAYOUT_SERVER_AUTH_V1_ENABLED / STUDIO_PUBLISH_DOWNLOADS_AUTH_V1_ENABLED / STUDIO_DECK_BINDINGS_WRITE_V1_ENABLED)",
]

export const STUDIO_ROW5_SERVER_AUTH_SCOPE_FILES = [
  '.env.example',
  'app/api/presentations/[id]/duplicate/route.ts',
  'app/api/publish/[slug]/download/[format]/route.ts',
  'lib/layout-server-auth.ts',
  'lib/layout-service-client.ts',
  'lib/publish/layout.ts',
  'scripts/studio-later-changes.mjs',
  'scripts/studio-row5-server-auth-strip.mjs',
  'scripts/test-export-view-only.mjs',
  'scripts/test-studio-pl70-b1-server-duplicate.mjs',
  'scripts/test-studio-row5-server-auth.mjs',
  'scripts/test-studio-theme-auto-palette-mode.mjs',
]

export const STUDIO_ROW5_SERVER_AUTH_REVERSE_HUNKS = {
  'app/api/presentations/[id]/duplicate/route.ts': [
    [
      "import { isStudioDeckBindingsWriteEnabled, upsertDeckBinding } from '@/lib/studio-deck-bindings' // ROW5-SERVER-AUTH\n",
      '',
    ],
    [
      [
        '          if (isStudioDeckBindingsWriteEnabled()) { // ROW5-SERVER-AUTH',
        '            await upsertDeckBinding(tx, { // ROW5-SERVER-AUTH',
        '              sessionId, // ROW5-SERVER-AUTH',
        '              userId, // ROW5-SERVER-AUTH',
        '              slot, // ROW5-SERVER-AUTH',
        '              presentationId, // ROW5-SERVER-AUTH',
        "              source: 'duplicate', // ROW5-SERVER-AUTH",
        '            }) // ROW5-SERVER-AUTH',
        '          } // ROW5-SERVER-AUTH',
        '',
      ].join('\n'),
      '',
    ],
  ],
  'app/api/publish/[slug]/download/[format]/route.ts': [
    [
      "import { mintSupabaseAccessToken } from '@/lib/downloads-access-token'; // ROW5-SERVER-AUTH\n",
      '',
    ],
    [
      [
        '    const downloadsAuthHeaders: Record<string, string> = {}; // ROW5-SERVER-AUTH',
        "    if (process.env.STUDIO_PUBLISH_DOWNLOADS_AUTH_V1_ENABLED === 'true') { // ROW5-SERVER-AUTH",
        "      const secret = process.env.SUPABASE_JWT_SECRET?.trim() || ''; // ROW5-SERVER-AUTH",
        '      const minted = secret && deck.userId ? mintSupabaseAccessToken({ secret, sub: deck.userId }) : null; // ROW5-SERVER-AUTH',
        '      if (minted?.token) downloadsAuthHeaders.Authorization = `Bearer ${minted.token}`; // ROW5-SERVER-AUTH',
        '    } // ROW5-SERVER-AUTH',
        '',
        '',
      ].join('\n'),
      '',
    ],
    [
      '        ...downloadsAuthHeaders, // ROW5-SERVER-AUTH\n',
      '',
    ],
  ],
  'lib/layout-service-client.ts': [
    [
      "import { layoutServerAuthHeaders } from '@/lib/layout-server-auth' // ROW5-SERVER-AUTH\n",
      '',
    ],
    [
      "        headers: { 'Content-Type': 'application/json', ...layoutServerAuthHeaders() }, // ROW5-SERVER-AUTH\n",
      "        headers: { 'Content-Type': 'application/json' },\n",
    ],
    [
      '    const authHeaders = layoutServerAuthHeaders() // ROW5-SERVER-AUTH\n',
      '',
    ],
    [
      '        ...(Object.keys(authHeaders).length > 0 ? { headers: authHeaders } : {}), // ROW5-SERVER-AUTH\n',
      '',
    ],
  ],
  'lib/publish/layout.ts': [
    [
      "import { layoutServerAuthHeaders } from '@/lib/layout-server-auth' // ROW5-SERVER-AUTH\n",
      '',
    ],
    [
      [
        '    const authHeaders = layoutServerAuthHeaders() // ROW5-SERVER-AUTH',
        '    const response = await fetch(',
        '      `${getLayoutServiceBaseUrl()}/api/presentations/${presentationId}/snapshot`,',
        "      { method: 'POST', ...(Object.keys(authHeaders).length > 0 ? { headers: authHeaders } : {}) } // ROW5-SERVER-AUTH",
        '',
      ].join('\n'),
      [
        '    const response = await fetch(',
        '      `${getLayoutServiceBaseUrl()}/api/presentations/${presentationId}/snapshot`,',
        "      { method: 'POST' }",
        '',
      ].join('\n'),
    ],
    [
      "        headers: { 'X-Publish-Key': process.env.LAYOUT_PUBLISH_KEY || '', ...layoutServerAuthHeaders() }, // ROW5-SERVER-AUTH\n",
      "        headers: { 'X-Publish-Key': process.env.LAYOUT_PUBLISH_KEY || '' },\n",
    ],
    [
      [
        '    const authHeaders = layoutServerAuthHeaders() // ROW5-SERVER-AUTH',
        '    const response = await fetch(',
        '      `${getLayoutServiceBaseUrl()}/api/presentations/${presentationId}`,',
        '      { signal: AbortSignal.timeout(PRESENTATION_META_TIMEOUT_MS), ...(Object.keys(authHeaders).length > 0 ? { headers: authHeaders } : {}) } // ROW5-SERVER-AUTH',
        '',
      ].join('\n'),
      [
        '    const response = await fetch(',
        '      `${getLayoutServiceBaseUrl()}/api/presentations/${presentationId}`,',
        '      { signal: AbortSignal.timeout(PRESENTATION_META_TIMEOUT_MS) }',
        '',
      ].join('\n'),
    ],
    [
      [
        '    const authHeaders = layoutServerAuthHeaders() // ROW5-SERVER-AUTH',
        '    const response = await fetch(',
        '      `${getLayoutServiceBaseUrl()}/api/presentations/${presentationId}`,',
        '      { signal: AbortSignal.timeout(PRESENTATION_JSON_TIMEOUT_MS), ...(Object.keys(authHeaders).length > 0 ? { headers: authHeaders } : {}) } // ROW5-SERVER-AUTH',
        '',
      ].join('\n'),
      [
        '    const response = await fetch(',
        '      `${getLayoutServiceBaseUrl()}/api/presentations/${presentationId}`,',
        '      { signal: AbortSignal.timeout(PRESENTATION_JSON_TIMEOUT_MS) }',
        '',
      ].join('\n'),
    ],
  ],
  'scripts/test-export-view-only.mjs': [
    [
      "import { stripStudioRow5ServerAuth } from './studio-row5-server-auth-strip.mjs' // ROW5-SERVER-AUTH\n",
      '',
    ],
    [
      "const read = path => stripStudioRow5ServerAuth(path, fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')) // ROW5-SERVER-AUTH\n",
      "const read = path => fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')\n",
    ],
  ],
  'scripts/test-studio-pl70-b1-server-duplicate.mjs': [
    [
      "import { stripStudioRow5ServerAuth } from './studio-row5-server-auth-strip.mjs' // ROW5-SERVER-AUTH\n",
      '',
    ],
    [
      "const read = (rel) => stripStudioRow5ServerAuth(rel, fs.readFileSync(path.join(root, rel), 'utf8')) // ROW5-SERVER-AUTH\n",
      "const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8')\n",
    ],
    [
      '    assert.equal(stripPeers(untouched, read(untouched)), stripPeers(untouched, git(\'show\', `${PL70_B1_BASE_COMMIT}:${untouched}`)), `${untouched} MUST NOT be touched in Slice B1`) // ROW5-SERVER-AUTH\n',
      '    assert.equal(read(untouched), git(\'show\', `${PL70_B1_BASE_COMMIT}:${untouched}`), `${untouched} MUST NOT be touched in Slice B1`)\n',
    ],
  ],
  'scripts/test-studio-theme-auto-palette-mode.mjs': [
    [
      'import { stripStudioRow5ServerAuth } from "./studio-row5-server-auth-strip.mjs" // ROW5-SERVER-AUTH\n',
      '',
    ],
    [
      'const read = (rel) => stripStudioRow5ServerAuth(rel, fs.readFileSync(path.join(root, rel), "utf8")) // ROW5-SERVER-AUTH\n',
      'const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8")\n',
    ],
  ],
}

function takeOut(text, snippet) {
  const at = text.indexOf(snippet)
  return at === -1 ? text : text.slice(0, at) + text.slice(at + snippet.length)
}

export function stripStudioRow5ServerAuth(rel, text) {
  if (typeof text !== 'string') return text
  if (rel === '.env.example') {
    let out = takeOut(text, '\n' + STUDIO_ROW5_SERVER_AUTH_ENV_BLOCK)
    out = takeOut(out, STUDIO_ROW5_SERVER_AUTH_ENV_BLOCK + '\n')
    out = takeOut(out, STUDIO_ROW5_SERVER_AUTH_ENV_BLOCK)
    return out
  }
  if (rel === 'scripts/studio-later-changes.mjs') {
    let out = text
    for (const line of STUDIO_ROW5_SERVER_AUTH_REGISTRY_LINES) {
      out = takeOut(out, line + '\n')
      out = takeOut(out, line)
    }
    return out
  }
  const hunks = STUDIO_ROW5_SERVER_AUTH_REVERSE_HUNKS[rel]
  if (!hunks) return text
  let out = text
  for (const [added, orig] of hunks) {
    const at = out.indexOf(added)
    if (at !== -1) out = out.slice(0, at) + orig + out.slice(at + added.length)
  }
  return out
}
