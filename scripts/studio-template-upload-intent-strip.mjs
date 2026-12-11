// Pure zero-I/O strip for OWNER-G CA2-064 Doc D T2 Template-Upload Custody Sender Seam (default-OFF).
// Restores every modified file byte-for-byte to origin/uat base 0240c515daef8b14fcfadd45b96c91ba798054f8.

export const STUDIO_TEMPLATE_UPLOAD_INTENT_BASE_COMMIT = '0240c515daef8b14fcfadd45b96c91ba798054f8'

export const STUDIO_TEMPLATE_UPLOAD_INTENT_FLAGS = [
  'NEXT_PUBLIC_STUDIO_TEMPLATE_UPLOAD_INTENT_ENABLED',
]

export const STUDIO_TEMPLATE_UPLOAD_INTENT_ENV_BLOCK = [
  '# STUDIO TEMPLATE UPLOAD INTENT (OWNER-G, CA2-064 Doc D T2 template-upload custody sender seam). Exact "true" enables it; default OFF.',
  '# Off: `/api/v1/files/storage-upload-url` request body and auth flow are 100% unchanged.',
  '# On: template-ingest uploads (`intent: "template_ingest"`) include `intent: "template_ingest"` in `/api/v1/files/storage-upload-url` and fail closed BEFORE sending the request unless a freshly minted non-empty `X-Deckster-Session-Token` is available (or the same-origin upload proxy is enabled). Ordinary deck/chat uploads remain unchanged.',
  'NEXT_PUBLIC_STUDIO_TEMPLATE_UPLOAD_INTENT_ENABLED="false"',
  '',
].join('\n')

export const STUDIO_TEMPLATE_UPLOAD_INTENT_REGISTRY_LINES = [
  "  ...(await import('./studio-template-upload-intent-strip.mjs')).STUDIO_TEMPLATE_UPLOAD_INTENT_SCOPE_FILES, // LATER-CHANGE: OWNER-G, CA2-064 Doc D T2 template-upload custody sender seam (NEXT_PUBLIC_STUDIO_TEMPLATE_UPLOAD_INTENT_ENABLED)",
  "  (await import('./studio-template-upload-intent-strip.mjs')).STUDIO_TEMPLATE_UPLOAD_INTENT_ENV_BLOCK, // LATER-CHANGE: OWNER-G, CA2-064 Doc D T2 template-upload custody sender seam (NEXT_PUBLIC_STUDIO_TEMPLATE_UPLOAD_INTENT_ENABLED)",
  "  (await import('./studio-template-upload-intent-strip.mjs')).stripStudioTemplateUploadIntent, // LATER-CHANGE: OWNER-G, CA2-064 Doc D T2 template-upload custody sender seam (NEXT_PUBLIC_STUDIO_TEMPLATE_UPLOAD_INTENT_ENABLED)",
]

export const STUDIO_TEMPLATE_UPLOAD_INTENT_SCOPE_FILES = [
  '.env.example',
  'components/template-ingest-dialog.tsx',
  'lib/researcher-upload.ts',
  'lib/studio-template-upload-intent.ts',
  'scripts/studio-later-changes.mjs',
  'scripts/studio-template-upload-intent-strip.mjs',
  'scripts/test-studio-row5-browser-ticket.mjs',
  'scripts/test-studio-template-upload-intent.mjs',
  'scripts/test-studio-uat-monthly-cap.mjs',
]

export const STUDIO_TEMPLATE_UPLOAD_INTENT_REVERSE_HUNKS = {
  'lib/researcher-upload.ts': [
    [
      "import { uploadSessionTokenClient } from '@/lib/upload-session-token' // CA2-064-TEMPLATE-UPLOAD-INTENT\nimport { buildStorageUploadUrlBody, resolveTemplateUploadPrepareHeaders } from '@/lib/studio-template-upload-intent' // CA2-064-TEMPLATE-UPLOAD-INTENT\n",
      '',
    ],
    [
      [
        '  const _templatePrepareHeaders = await resolveTemplateUploadPrepareHeaders({ fetchImpl: fetch, sessionId: researcherSessionId, userId, intent, client: uploadSessionTokenClient }) // CA2-064-TEMPLATE-UPLOAD-INTENT',
        '  const _prepareBody = buildStorageUploadUrlBody({ session_id: researcherSessionId, filename: file.name, content_type: contentType }, intent) // CA2-064-TEMPLATE-UPLOAD-INTENT',
        '',
      ].join('\n'),
      '',
    ],
    [
      [
        "    headers: { 'Content-Type': 'application/json', ..._templatePrepareHeaders }, // CA2-064-TEMPLATE-UPLOAD-INTENT",
        '    body: JSON.stringify(_prepareBody), // CA2-064-TEMPLATE-UPLOAD-INTENT',
        '',
      ].join('\n'),
      [
        "    headers: { 'Content-Type': 'application/json' },",
        '    body: JSON.stringify({',
        '      session_id: researcherSessionId,',
        '      filename: file.name,',
        '      content_type: contentType,',
        '    }),',
        '',
      ].join('\n'),
    ],
  ],
  'components/template-ingest-dialog.tsx': [
    [
      "        if (process.env.NEXT_PUBLIC_STUDIO_TEMPLATE_UPLOAD_INTENT_ENABLED === 'true' && !checkpoint.sessionCreated) { const dbSession = await createSession(newSessionId, `Template: ${file.name}`); if (!live()) return; if (!dbSession) throw new Error('Failed to create a new builder session'); checkpoint.sessionCreated = true } // CA2-064-TEMPLATE-UPLOAD-INTENT\n",
      '',
    ],
  ],
  'scripts/test-studio-row5-browser-ticket.mjs': [
    [
      "import { stripStudioTemplateUploadIntent } from './studio-template-upload-intent-strip.mjs' // CA2-064-TEMPLATE-UPLOAD-INTENT\n",
      '',
    ],
    [
      "const read = rel => stripStudioTemplateUploadIntent(rel, fs.readFileSync(path.join(root, rel), 'utf8')) // CA2-064-TEMPLATE-UPLOAD-INTENT\n",
      "const read = rel => fs.readFileSync(path.join(root, rel), 'utf8')\n",
    ],
  ],
  'scripts/test-studio-uat-monthly-cap.mjs': [
    [
      "import { stripStudioTemplateUploadIntent } from './studio-template-upload-intent-strip.mjs' // CA2-064-TEMPLATE-UPLOAD-INTENT\n",
      '',
    ],
    [
      "const curReg = stripStudioTemplateUploadIntent('scripts/studio-later-changes.mjs', readFileSync('scripts/studio-later-changes.mjs', 'utf8')) // CA2-064-TEMPLATE-UPLOAD-INTENT\n",
      "const curReg = readFileSync('scripts/studio-later-changes.mjs', 'utf8')\n",
    ],
  ],
}

function takeOut(text, snippet) {
  const at = text.indexOf(snippet)
  return at === -1 ? text : text.slice(0, at) + text.slice(at + snippet.length)
}

export function stripStudioTemplateUploadIntent(rel, text) {
  if (typeof text !== 'string') return text
  if (rel === '.env.example') {
    let out = takeOut(text, '\n' + STUDIO_TEMPLATE_UPLOAD_INTENT_ENV_BLOCK)
    out = takeOut(out, STUDIO_TEMPLATE_UPLOAD_INTENT_ENV_BLOCK + '\n')
    out = takeOut(out, STUDIO_TEMPLATE_UPLOAD_INTENT_ENV_BLOCK)
    return out
  }
  if (rel === 'scripts/studio-later-changes.mjs') {
    let out = text
    for (const line of STUDIO_TEMPLATE_UPLOAD_INTENT_REGISTRY_LINES) {
      out = takeOut(out, line + '\n')
      out = takeOut(out, line)
    }
    return out
  }
  const hunks = STUDIO_TEMPLATE_UPLOAD_INTENT_REVERSE_HUNKS[rel]
  if (!hunks) return text
  let out = text
  for (const [added, orig] of hunks) {
    const at = out.indexOf(added)
    if (at !== -1) out = out.slice(0, at) + orig + out.slice(at + added.length)
  }
  return out
}
