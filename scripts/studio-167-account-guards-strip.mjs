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
  "lib/kg-proxy.ts",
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
      "import { getUserFirmLogoUrl } from \"@/lib/firm-logo-db\" // CARD4-FIRM-LOGO\nimport {\n  ACCOUNT_EXPORT_SESSION_SELECT,\n  isStudioAccountGuardsEnabled,\n  sanitizeAccountExportSessions,\n} from \"@/lib/studio-account-guards\"\n",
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
      "      profile: user && firmLogoUrl !== undefined ? { ...user, firmLogoUrl } : user, // CARD4-FIRM-LOGO\n      presentations: accountGuardsEnabled ? sanitizeAccountExportSessions(chatSessions) : chatSessions,\n      uploadedFiles,",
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
      "import { getServerSession } from 'next-auth';\nimport { authOptions } from '@/lib/auth-options';\nimport { requireApprovedUser } from '@/lib/api-hardening';\nimport { isStudioAccountGuardsEnabled } from '@/lib/studio-account-guards';\nimport { prisma } from '@/lib/prisma';\nimport { getSessionVoiceId, setSessionVoiceId } from '@/lib/narration/voice-store';",
      "import { getServerSession } from 'next-auth';\nimport { authOptions } from '@/lib/auth-options';\nimport { prisma } from '@/lib/prisma';\nimport { getSessionVoiceId, setSessionVoiceId } from '@/lib/narration/voice-store';",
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
      "import { passcodeLengthPlausible } from '@/lib/api-hardening-core';\nimport { requireApprovedUser } from '@/lib/api-hardening';\nimport { isStudioAccountGuardsEnabled } from '@/lib/studio-account-guards';\nimport { prisma } from '@/lib/prisma';",
      "import { passcodeLengthPlausible } from '@/lib/api-hardening-core';\nimport { prisma } from '@/lib/prisma';",
      "route.ts:167-hunk-1"
    ],
    [
      "  try {\n    if (isStudioAccountGuardsEnabled()) {\n      const notApproved = await requireApprovedUser();\n      if (notApproved) return notApproved;\n    }\n\n    // Await params (Next.js 15 requirement)",
      "  try {\n    // Await params (Next.js 15 requirement)",
      "route.ts:167-hunk-2"
    ]
  ],
  "components/admin/studio-p2-admin.tsx": [
    [
      "                    </div>\n                    {!(user.approved && user.isSelf) && (\n                      <button type=\"button\" className=\"sa-btn\" data-primary={user.approved ? undefined : \"true\"} data-tone={user.approved ? \"danger\" : undefined} disabled={busy} aria-busy={busy || undefined} aria-label={`${user.approved ? WORDS.revoke : WORDS.approve} ${user.name || user.email}`} onClick={() => decide(user, !user.approved)}>\n                        {busy ? <RefreshCw className=\"sa-spinning\" aria-hidden=\"true\" /> : user.approved ? <X aria-hidden=\"true\" /> : <Check aria-hidden=\"true\" />}{user.approved ? WORDS.revoke : WORDS.approve}\n                      </button>\n                    )}\n                  </li>",
      "                    </div>\n                    <button type=\"button\" className=\"sa-btn\" data-primary={user.approved ? undefined : \"true\"} data-tone={user.approved ? \"danger\" : undefined} disabled={busy} aria-busy={busy || undefined} aria-label={`${user.approved ? WORDS.revoke : WORDS.approve} ${user.name || user.email}`} onClick={() => decide(user, !user.approved)}>\n                      {busy ? <RefreshCw className=\"sa-spinning\" aria-hidden=\"true\" /> : user.approved ? <X aria-hidden=\"true\" /> : <Check aria-hidden=\"true\" />}{user.approved ? WORDS.revoke : WORDS.approve}\n                    </button>\n                  </li>",
      "studio-p2-admin.tsx:167-hunk-1"
    ]
  ],
  "lib/kg-proxy.ts": [
    [
      "import { isKgEntitled } from '@/lib/kg-entitlement'\nimport { requireApprovedUser } from '@/lib/api-hardening'\nimport { isStudioAccountGuardsEnabled } from '@/lib/studio-account-guards'\nimport { inspectServiceUrl, requireServiceUrl } from '@/lib/service-url'",
      "import { isKgEntitled } from '@/lib/kg-entitlement'\nimport { inspectServiceUrl, requireServiceUrl } from '@/lib/service-url'",
      "kg-proxy.ts:167-hunk-1"
    ],
    [
      "> {\n  if (isStudioAccountGuardsEnabled()) {\n    const notApproved = await requireApprovedUser()\n    if (notApproved) return { error: notApproved }\n  }\n  const session = await getServerSession(authOptions)",
      "> {\n  const session = await getServerSession(authOptions)",
      "kg-proxy.ts:167-hunk-2"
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
