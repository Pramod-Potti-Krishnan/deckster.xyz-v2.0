// Piece 167 (CHECK-3: C3-01, C3-02, C3-03 — STUDIO_ACCOUNT_GUARDS_ENABLED)
// test-only comparison helper: reverses ONLY the exact Piece 167 hunks back to base
// 727fc5b20848ba45508f29f54356c8bcd01da6da in memory for historical base-commit / saved-baseline comparisons.
import assert from 'node:assert/strict'

export const ACCOUNT_GUARDS_167_BASE_COMMIT = "727fc5b20848ba45508f29f54356c8bcd01da6da"
const REGISTRY = 'scripts/studio-later-changes.mjs'

export const ACCOUNT_GUARDS_167_FILES = [
  "app/admin/users/page.tsx",
  "app/api/account/export/route.ts",
  "app/api/admin/users/approve/route.ts",
  "app/api/admin/users/route.ts",
  "app/api/narration/voice/route.ts",
  "app/api/publish/[slug]/rotate/route.ts",
  "app/api/publish/[slug]/route.ts",
  "components/admin/studio-p2-admin.tsx",
  "lib/connectors-gdrive-server.ts",
  "lib/kg-proxy.ts",
  "lib/knowledge-live-server.ts",
  "lib/studio-p2-admin.ts"
]

export const ACCOUNT_GUARDS_167_SCOPE_FILES = new Set([
  ...ACCOUNT_GUARDS_167_FILES,
  'lib/studio-account-guards.ts',
  'scripts/studio-167-account-guards-strip.mjs',
  'scripts/test-order-account-guards-167.mjs',
  'scripts/studio-join3-strip.mjs',
  'scripts/test-studio-p2-admin.mjs',
  'scripts/test-studio-p2-publish.mjs',
  'scripts/test-order-unpublish-165.mjs',
  'scripts/test-order-close-deck-058.mjs',
  'scripts/test-order-silent-publish-088.mjs',
  REGISTRY,
])

export const ACCOUNT_GUARDS_167_SIGS = {
  "app/admin/users/page.tsx": [
    "isSelf?: boolean",
    "user.isSelf"
  ],
  "app/api/account/export/route.ts": [
    "studio-account-guards",
    "isStudioAccountGuardsEnabled"
  ],
  "app/api/admin/users/approve/route.ts": [
    "studio-account-guards",
    "isStudioAccountGuardsEnabled"
  ],
  "app/api/admin/users/route.ts": [
    "studio-account-guards",
    "isStudioAccountGuardsEnabled"
  ],
  "app/api/narration/voice/route.ts": [
    "studio-account-guards",
    "isStudioAccountGuardsEnabled"
  ],
  "app/api/publish/[slug]/rotate/route.ts": [
    "studio-account-guards",
    "isStudioAccountGuardsEnabled"
  ],
  "app/api/publish/[slug]/route.ts": [
    "studio-account-guards",
    "isStudioAccountGuardsEnabled"
  ],
  "components/admin/studio-p2-admin.tsx": [
    "user.isSelf"
  ],
  "lib/kg-proxy.ts": [
    "studio-account-guards",
    "isStudioAccountGuardsEnabled"
  ],
  "lib/studio-p2-admin.ts": [
    "isSelf?: boolean"
  ],
  "lib/connectors-gdrive-server.ts": [
    "allowUnapprovedForRemoval"
  ],
  "lib/knowledge-live-server.ts": [
    "allowUnapprovedForRemoval"
  ]
}

export const ACCOUNT_GUARDS_167_PAIRS = {
  "app/admin/users/page.tsx": [
    [
      "  tier: string;\n  isSelf?: boolean;\n}",
      "  tier: string;\n}",
      "page.tsx:167-hunk-1"
    ],
    [
      "                          </Button>\n                        ) : !user.isSelf ? (\n                          <Button",
      "                          </Button>\n                        ) : (\n                          <Button",
      "page.tsx:167-hunk-2"
    ],
    [
      "                          </Button>\n                        ) : null}\n                      </div>",
      "                          </Button>\n                        )}\n                      </div>",
      "page.tsx:167-hunk-3"
    ]
  ],
  "app/api/account/export/route.ts": [
    [
      "import { getUserFirmLogoUrl } from \"@/lib/firm-logo-db\" // CARD4-FIRM-LOGO\nimport {\n  ACCOUNT_EXPORT_SESSION_SELECT,\n  isStudioAccountGuardsEnabled,\n  sanitizeAccountExportSessions,\n} from \"@/lib/studio-account-guards\"\nimport { attachmentsFromPayload } from \"@/lib/user-message-attachments\"\n",
      "import { getUserFirmLogoUrl } from \"@/lib/firm-logo-db\" // CARD4-FIRM-LOGO\n",
      "route.ts:167-hunk-1"
    ],
    [
      "    const userId = session.user.id\n    const accountGuardsEnabled = isStudioAccountGuardsEnabled()\n",
      "    const userId = session.user.id\n",
      "route.ts:167-hunk-2"
    ],
    [
      "        }),\n        accountGuardsEnabled\n          ? prisma.chatSession.findMany({\n              where: { userId },\n              orderBy: { createdAt: \"desc\" },\n              select: ACCOUNT_EXPORT_SESSION_SELECT,\n            })\n          : prisma.chatSession.findMany({\n              where: { userId },\n              orderBy: { createdAt: \"desc\" },\n              include: {\n                messages: {\n                  orderBy: { timestamp: \"asc\" },\n                  select: {\n                    id: true,\n                    messageType: true,\n                    timestamp: true,\n                    userText: true,\n                    payload: true,\n                  },\n                },\n              },\n            }),\n        prisma.uploadedFile.findMany({",
      "        }),\n        prisma.chatSession.findMany({\n          where: { userId },\n          orderBy: { createdAt: \"desc\" },\n          include: {\n            messages: {\n              orderBy: { timestamp: \"asc\" },\n              select: {\n                id: true,\n                messageType: true,\n                timestamp: true,\n                userText: true,\n                payload: true,\n              },\n            },\n          },\n        }),\n        prisma.uploadedFile.findMany({",
      "route.ts:167-hunk-3"
    ],
    [
      "      profile: user && firmLogoUrl !== undefined ? { ...user, firmLogoUrl } : user, // CARD4-FIRM-LOGO\n      presentations: accountGuardsEnabled\n        ? sanitizeAccountExportSessions(chatSessions, {\n            extractAttachmentNames: (payload) => attachmentsFromPayload(payload).map((att) => att.name),\n          })\n        : chatSessions,\n      uploadedFiles,",
      "      profile: user && firmLogoUrl !== undefined ? { ...user, firmLogoUrl } : user, // CARD4-FIRM-LOGO\n      presentations: chatSessions,\n      uploadedFiles,",
      "route.ts:167-hunk-4"
    ],
    [
      "        \"Content-Disposition\": `attachment; filename=\"deckster-export-${date}.json\"`,\n        ...(accountGuardsEnabled ? { \"Cache-Control\": \"private, no-store\" } : {}),\n      },",
      "        \"Content-Disposition\": `attachment; filename=\"deckster-export-${date}.json\"`,\n      },",
      "route.ts:167-hunk-5"
    ]
  ],
  "app/api/admin/users/approve/route.ts": [
    [
      "import { requireApprovedUser } from '@/lib/api-hardening';\nimport { isStudioAccountGuardsEnabled } from '@/lib/studio-account-guards';\n",
      "import { requireApprovedUser } from '@/lib/api-hardening';\n",
      "route.ts:167-hunk-1"
    ],
    [
      "\n    if (!session || !session.user || (isStudioAccountGuardsEnabled() && (typeof session.user.id !== 'string' || !session.user.id.trim()))) {\n      return NextResponse.json(",
      "\n    if (!session || !session.user) {\n      return NextResponse.json(",
      "route.ts:167-hunk-2"
    ],
    [
      "\n    if (isStudioAccountGuardsEnabled()) {\n      if (typeof userId !== 'string' || !userId.trim()) {\n        return NextResponse.json(\n          { error: 'Invalid request body' },\n          { status: 400 }\n        );\n      }\n      if (approved === false && userId.trim() === session.user.id.trim()) {\n        return NextResponse.json(\n          { error: 'Invalid request body' },\n          { status: 400 }\n        );\n      }\n    }\n\n    // Update user approval status",
      "\n    // Update user approval status",
      "route.ts:167-hunk-3"
    ]
  ],
  "app/api/admin/users/route.ts": [
    [
      "import { requireApprovedUser } from '@/lib/api-hardening';\nimport { isStudioAccountGuardsEnabled, markSelfAdminUsers } from '@/lib/studio-account-guards';\n",
      "import { requireApprovedUser } from '@/lib/api-hardening';\n",
      "route.ts:167-hunk-1"
    ],
    [
      "      return NextResponse.json({\n        users: isStudioAccountGuardsEnabled() ? markSelfAdminUsers(pageOfUsers, session.user.id) : pageOfUsers,\n        page: window.page,",
      "      return NextResponse.json({\n        users: pageOfUsers,\n        page: window.page,",
      "route.ts:167-hunk-2"
    ],
    [
      "\n    return NextResponse.json({\n      users: isStudioAccountGuardsEnabled() ? markSelfAdminUsers(users, session.user.id) : users,\n    });\n  } catch (error) {",
      "\n    return NextResponse.json({ users });\n  } catch (error) {",
      "route.ts:167-hunk-3"
    ]
  ],
  "app/api/narration/voice/route.ts": [
    [
      "import { authOptions } from '@/lib/auth-options';\nimport { requireApprovedUser } from '@/lib/api-hardening';\nimport { isStudioAccountGuardsEnabled } from '@/lib/studio-account-guards';\nimport { prisma } from '@/lib/prisma';",
      "import { authOptions } from '@/lib/auth-options';\nimport { prisma } from '@/lib/prisma';",
      "route.ts:167-hunk-1"
    ],
    [
      "export async function GET(request: NextRequest) {\n  if (isStudioSilentPublishEnabled()) return silentPublishClosedResponse();\n  if (isStudioAccountGuardsEnabled()) {\n    const notApproved = await requireApprovedUser();\n    if (notApproved) return notApproved;\n  }\n  try {\n    const owned = await requireOwnedSession(new URL(request.url).searchParams.get('sessionId'));",
      "export async function GET(request: NextRequest) {\n  if (isStudioSilentPublishEnabled()) return silentPublishClosedResponse();\n  try {\n    const owned = await requireOwnedSession(new URL(request.url).searchParams.get('sessionId'));",
      "route.ts:167-hunk-2"
    ],
    [
      "export async function PATCH(request: NextRequest) {\n  if (isStudioSilentPublishEnabled()) return silentPublishClosedResponse();\n  if (isStudioAccountGuardsEnabled()) {\n    const notApproved = await requireApprovedUser();\n    if (notApproved) return notApproved;\n  }\n  try {\n    let body: Record<string, unknown>;",
      "export async function PATCH(request: NextRequest) {\n  if (isStudioSilentPublishEnabled()) return silentPublishClosedResponse();\n  try {\n    let body: Record<string, unknown>;",
      "route.ts:167-hunk-3"
    ]
  ],
  "app/api/publish/[slug]/rotate/route.ts": [
    [
      "import { authOptions } from '@/lib/auth-options';\nimport { requireApprovedUser } from '@/lib/api-hardening';\nimport { isStudioAccountGuardsEnabled } from '@/lib/studio-account-guards';\nimport { prisma } from '@/lib/prisma';",
      "import { authOptions } from '@/lib/auth-options';\nimport { prisma } from '@/lib/prisma';",
      "route.ts:167-hunk-1"
    ],
    [
      "  try {\n    if (isStudioAccountGuardsEnabled()) {\n      const notApproved = await requireApprovedUser();\n      if (notApproved) return notApproved;\n    }\n\n    // Await params (Next.js 15 requirement)",
      "  try {\n    // Await params (Next.js 15 requirement)",
      "route.ts:167-hunk-2"
    ]
  ],
  "app/api/publish/[slug]/route.ts": [
    [
      "import { passcodeLengthPlausible } from '@/lib/api-hardening-core';\nimport { requireApprovedUser } from '@/lib/api-hardening';\nimport { isRetryCleanupOnlyPublishPatchBody, isStudioAccountGuardsEnabled } from '@/lib/studio-account-guards';\nimport { prisma } from '@/lib/prisma';",
      "import { passcodeLengthPlausible } from '@/lib/api-hardening-core';\nimport { prisma } from '@/lib/prisma';",
      "route.ts:167-hunk-1"
    ],
    [
      "  try {\n    const accountGuardsEnabled = isStudioAccountGuardsEnabled();\n    // eslint-disable-next-line @typescript-eslint/no-explicit-any\n    let preParsedBody: any = undefined;\n\n    // Await params (Next.js 15 requirement)",
      "  try {\n    // Await params (Next.js 15 requirement)",
      "route.ts:167-hunk-2"
    ],
    [
      "\n    if (accountGuardsEnabled) {\n      preParsedBody = await req.json().catch(() => null);\n      if (!isRetryCleanupOnlyPublishPatchBody(preParsedBody)) {\n        const notApproved = await requireApprovedUser();\n        if (notApproved) return notApproved;\n      }\n    }\n\n    // Get user from database",
      "\n    // Get user from database",
      "route.ts:167-hunk-3"
    ],
    [
      "    // Parse request body — explicit field whitelist, never spread raw bodies\n    const body = accountGuardsEnabled ? preParsedBody : await req.json().catch(() => null);\n    if (!body || typeof body !== 'object') {",
      "    // Parse request body — explicit field whitelist, never spread raw bodies\n    const body = await req.json().catch(() => null);\n    if (!body || typeof body !== 'object') {",
      "route.ts:167-hunk-4"
    ]
  ],
  "components/admin/studio-p2-admin.tsx": [
    [
      "                    </div>\n                    {!(user.approved && user.isSelf) && (\n                      <button type=\"button\" className=\"sa-btn\" data-primary={user.approved ? undefined : \"true\"} data-tone={user.approved ? \"danger\" : undefined} disabled={busy} aria-busy={busy || undefined} aria-label={`${user.approved ? WORDS.revoke : WORDS.approve} ${user.name || user.email}`} onClick={() => decide(user, !user.approved)}>\n                        {busy ? <RefreshCw className=\"sa-spinning\" aria-hidden=\"true\" /> : user.approved ? <X aria-hidden=\"true\" /> : <Check aria-hidden=\"true\" />}{user.approved ? WORDS.revoke : WORDS.approve}\n                      </button>\n                    )}\n                  </li>",
      "                    </div>\n                    <button type=\"button\" className=\"sa-btn\" data-primary={user.approved ? undefined : \"true\"} data-tone={user.approved ? \"danger\" : undefined} disabled={busy} aria-busy={busy || undefined} aria-label={`${user.approved ? WORDS.revoke : WORDS.approve} ${user.name || user.email}`} onClick={() => decide(user, !user.approved)}>\n                      {busy ? <RefreshCw className=\"sa-spinning\" aria-hidden=\"true\" /> : user.approved ? <X aria-hidden=\"true\" /> : <Check aria-hidden=\"true\" />}{user.approved ? WORDS.revoke : WORDS.approve}\n                    </button>\n                  </li>",
      "studio-p2-admin.tsx:167-hunk-1"
    ]
  ],
  "lib/connectors-gdrive-server.ts": [
    [
      "type Gate = { userId: string; error?: undefined } | { userId?: undefined; error: NextResponse }\nasync function gate(options?: { allowUnapprovedForRemoval?: boolean }): Promise<Gate> {\n  if (!isGdriveConnectorEnabled()) return { error: notFound() }\n  const g = await requireKgEntitled(options) // TODO(C1): connector tier gate pending PK decision; Knowledge entitlement for now\n  if (g.error) g.error.headers.set('Cache-Control', 'no-store') // hardening (REVIEW-1 #3): the signed-out / not-entitled answers are no-store too",
      "type Gate = { userId: string; error?: undefined } | { userId?: undefined; error: NextResponse }\nasync function gate(): Promise<Gate> {\n  if (!isGdriveConnectorEnabled()) return { error: notFound() }\n  const g = await requireKgEntitled() // TODO(C1): connector tier gate pending PK decision; Knowledge entitlement for now\n  if (g.error) g.error.headers.set('Cache-Control', 'no-store') // hardening (REVIEW-1 #3): the signed-out / not-entitled answers are no-store too",
      "connectors-gdrive-server.ts:167-hunk-1"
    ],
    [
      "export async function handleDisconnect(): Promise<NextResponse> {\n  const g = await gate({ allowUnapprovedForRemoval: true }); if (g.error) return g.error\n  const msg = 'Could not disconnect Google Drive. Please try again.'",
      "export async function handleDisconnect(): Promise<NextResponse> {\n  const g = await gate(); if (g.error) return g.error\n  const msg = 'Could not disconnect Google Drive. Please try again.'",
      "connectors-gdrive-server.ts:167-hunk-2"
    ],
    [
      "export async function handleItemsDelete(req: Request): Promise<NextResponse> {\n  const g = await gate({ allowUnapprovedForRemoval: true }); if (g.error) return g.error\n  const body = (await req.json().catch(() => null)) as { item_ids?: unknown } | null",
      "export async function handleItemsDelete(req: Request): Promise<NextResponse> {\n  const g = await gate(); if (g.error) return g.error\n  const body = (await req.json().catch(() => null)) as { item_ids?: unknown } | null",
      "connectors-gdrive-server.ts:167-hunk-3"
    ]
  ],
  "lib/kg-proxy.ts": [
    [
      "import { isKgEntitled } from '@/lib/kg-entitlement'\nimport { requireApprovedUser } from '@/lib/api-hardening'\nimport { isStudioAccountGuardsEnabled } from '@/lib/studio-account-guards'\nimport { inspectServiceUrl, requireServiceUrl } from '@/lib/service-url'",
      "import { isKgEntitled } from '@/lib/kg-entitlement'\nimport { inspectServiceUrl, requireServiceUrl } from '@/lib/service-url'",
      "kg-proxy.ts:167-hunk-1"
    ],
    [
      " */\nexport interface RequireKgEntitledOptions {\n  /**\n   * Server-only removal intent (Piece 167 R2): allows a withdrawn user to finish\n   * disconnecting/removing/pausing their own sources by skipping ONLY Piece 167's\n   * approval check while keeping auth, ownership, entitlement, and service checks.\n   * Must NEVER be populated from request body, query params, or headers.\n   */\n  allowUnapprovedForRemoval?: boolean\n}\n\nexport async function requireKgEntitled(\n  options?: RequireKgEntitledOptions,\n): Promise<\n  { userId: string; error?: undefined } | { userId?: undefined; error: NextResponse }\n> {\n  if (isStudioAccountGuardsEnabled() && options?.allowUnapprovedForRemoval !== true) {\n    const notApproved = await requireApprovedUser()\n    if (notApproved) return { error: notApproved }\n  }\n  const session = await getServerSession(authOptions)",
      " */\nexport async function requireKgEntitled(): Promise<\n  { userId: string; error?: undefined } | { userId?: undefined; error: NextResponse }\n> {\n  const session = await getServerSession(authOptions)",
      "kg-proxy.ts:167-hunk-2"
    ]
  ],
  "lib/knowledge-live-server.ts": [
    [
      "type Gate = { userId: string; error?: undefined } | { userId?: undefined; error: NextResponse }\nasync function gate(options?: { allowUnapprovedForRemoval?: boolean }): Promise<Gate> {\n  if (!studioKnowledgeLiveOn()) return { error: notFound() }\n  const g = await requireKgEntitled(options) // the Knowledge page's own plan rule (Pro and above)\n  if (g.error) g.error.headers.set('Cache-Control', 'no-store')",
      "type Gate = { userId: string; error?: undefined } | { userId?: undefined; error: NextResponse }\nasync function gate(): Promise<Gate> {\n  if (!studioKnowledgeLiveOn()) return { error: notFound() }\n  const g = await requireKgEntitled() // the Knowledge page's own plan rule (Pro and above)\n  if (g.error) g.error.headers.set('Cache-Control', 'no-store')",
      "knowledge-live-server.ts:167-hunk-1"
    ],
    [
      "export async function handleStatus(p: string, which: 'pause' | 'resume'): Promise<NextResponse> {\n  const g = await gate(which === 'pause' ? { allowUnapprovedForRemoval: true } : undefined); if (g.error) return g.error\n  if (!isKnProvider(p)) return unknownProvider()",
      "export async function handleStatus(p: string, which: 'pause' | 'resume'): Promise<NextResponse> {\n  const g = await gate(); if (g.error) return g.error\n  if (!isKnProvider(p)) return unknownProvider()",
      "knowledge-live-server.ts:167-hunk-2"
    ],
    [
      "export async function handleDisconnect(p: string, req: NextRequest): Promise<NextResponse> {\n  const g = await gate({ allowUnapprovedForRemoval: true }); if (g.error) return g.error\n  if (!isKnProvider(p)) return unknownProvider()",
      "export async function handleDisconnect(p: string, req: NextRequest): Promise<NextResponse> {\n  const g = await gate(); if (g.error) return g.error\n  if (!isKnProvider(p)) return unknownProvider()",
      "knowledge-live-server.ts:167-hunk-3"
    ],
    [
      "export async function handleDisconnectAll(): Promise<NextResponse> {\n  const g = await gate({ allowUnapprovedForRemoval: true }); if (g.error) return g.error\n  const msg = 'Could not disconnect your sources. Please try again.'",
      "export async function handleDisconnectAll(): Promise<NextResponse> {\n  const g = await gate(); if (g.error) return g.error\n  const msg = 'Could not disconnect your sources. Please try again.'",
      "knowledge-live-server.ts:167-hunk-4"
    ]
  ],
  "lib/studio-p2-admin.ts": [
    [
      "  tier: string\n  isSelf?: boolean\n}",
      "  tier: string\n}",
      "studio-p2-admin.ts:167-hunk-1"
    ]
  ]
}

function countOccurrences(haystack, needle) {
  let count = 0
  let pos = 0
  while (true) {
    const idx = haystack.indexOf(needle, pos)
    if (idx === -1) return count
    count += 1
    pos = idx + needle.length
  }
}

function replaceExactOnce(text, target, replacement, label) {
  const first = text.indexOf(target)
  assert.notEqual(first, -1, `stripAccountGuards167: expected hunk not found (${label})`)
  const second = text.indexOf(target, first + 1)
  assert.equal(second, -1, `stripAccountGuards167: expected hunk matched more than once (${label})`)
  return text.slice(0, first) + replacement + text.slice(first + target.length)
}

export function stripAccountGuards167(rel, text) {
  if (typeof text !== 'string') return text
  const pairs = ACCOUNT_GUARDS_167_PAIRS[rel]
  if (!pairs) return text
  let out = text
  for (const [after, before, label] of pairs) {
    out = replaceExactOnce(out, after, before, `${rel} :: ${label}`)
  }
  return out
}

export function stripAccountGuards167Later(rel, text) {
  if (typeof text !== 'string') return text
  if (rel === REGISTRY) {
    return text.replace(/^.*import\('\.\/studio-167-account-guards-strip\.mjs'\).*\/\/ LATER-CHANGE:.*\n/gm, '')
  }
  const pairs = ACCOUNT_GUARDS_167_PAIRS[rel]
  if (!pairs) return text
  let matched = 0
  for (const [after, , label] of pairs) {
    const n = countOccurrences(text, after)
    assert.ok(n <= 1, `stripAccountGuards167Later (${rel} :: ${label}): expected <=1 match, found ${n}`)
    if (n === 1) matched += 1
  }
  if (matched === pairs.length) {
    return stripAccountGuards167(rel, text)
  }
  if (matched === 0) {
    for (const sig of ACCOUNT_GUARDS_167_SIGS[rel] ?? []) {
      assert.equal(
        text.includes(sig),
        false,
        `stripAccountGuards167Later (${rel}): drifted (signature ${JSON.stringify(sig)} present but exact hunks missing)`,
      )
    }
    return text
  }
  assert.equal(
    matched,
    pairs.length,
    `stripAccountGuards167Later (${rel}): partial match (${matched}/${pairs.length} hunks) — refusing to skip`,
  )
  return text
}

stripAccountGuards167Later.stripFirst = true
