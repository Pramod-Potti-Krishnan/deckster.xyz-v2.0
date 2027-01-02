// Exact reverse-hunk strip for Piece 020 (owner-chain) Studio owner forwarding.
// Pure zero-I/O helper: peels Piece 020 hunks from all modified Studio files (publish helpers/routes,
// Text Labs createSession, Layout service client, narration routes, and pinned narration-router read)
// so historical Row-5 / Block-A / narration byte-pin checks compare against their exact pre-020 baselines.

const HUNKS = {
  'lib/publish/layout.ts': [
    [
      "function cleanPublishOwnerUserId(ownerUserId?: string | null): string | null {\n  if (typeof ownerUserId !== 'string') return null\n  const owner = ownerUserId.trim()\n  if (!owner || owner.length > 320 || owner.includes(',') || !/^[\\x21-\\x7e]+$/.test(owner)) {\n    return null\n  }\n  return owner\n}\n\nfunction withVerifiedPublishOwner(\n  authHeaders: Record<string, string>,\n  ownerUserId?: string | null,\n): Record<string, string> {\n  const owner = cleanPublishOwnerUserId(ownerUserId)\n  if (Object.keys(authHeaders).length > 0 && owner) {\n    return { ...authHeaders, 'X-Deckster-User-Id': owner }\n  }\n  return authHeaders\n}\n\n",
      '',
    ],
    [
      'export async function snapshotPresentation(\n  presentationId: string,\n  ownerUserId?: string,\n): Promise<SnapshotResult | null> {\n  try {\n    const authHeaders = withVerifiedPublishOwner(layoutServerAuthHeaders(), ownerUserId) // ROW5-SERVER-AUTH\n',
      'export async function snapshotPresentation(presentationId: string): Promise<SnapshotResult | null> {\n  try {\n    const authHeaders = layoutServerAuthHeaders() // ROW5-SERVER-AUTH\n',
    ],
    [
      "export async function deletePresentationSnapshot(\n  presentationId: string,\n  ownerUserId?: string,\n): Promise<DeleteResult> {\n  try {\n    const deleteInit: { method: string; headers: Record<string, string> } = {\n      method: 'DELETE',\n      headers: { 'X-Publish-Key': process.env.LAYOUT_PUBLISH_KEY || '', ...layoutServerAuthHeaders() }, // ROW5-SERVER-AUTH\n    }\n    const owner = cleanPublishOwnerUserId(ownerUserId)\n    if (owner && 'X-Layout-Service-Token' in deleteInit.headers) {\n      deleteInit.headers['X-Deckster-User-Id'] = owner\n    }\n    const response = await fetch(\n      `${getLayoutServiceBaseUrl()}/api/presentations/${presentationId}`,\n      deleteInit\n    )\n",
      "export async function deletePresentationSnapshot(presentationId: string): Promise<DeleteResult> {\n  try {\n    const response = await fetch(\n      `${getLayoutServiceBaseUrl()}/api/presentations/${presentationId}`,\n      {\n        method: 'DELETE',\n        headers: { 'X-Publish-Key': process.env.LAYOUT_PUBLISH_KEY || '', ...layoutServerAuthHeaders() }, // ROW5-SERVER-AUTH\n      }\n    )\n",
    ],
    [
      'export async function retryDeleteStaleSnapshots(\n  ids: readonly string[],\n  deckRef?: string,\n  ownerUserId?: string,\n): Promise<string[]> {\n',
      'export async function retryDeleteStaleSnapshots(\n  ids: readonly string[],\n  deckRef?: string,\n): Promise<string[]> {\n',
    ],
    [
      '      const { ok } = await deletePresentationSnapshot(id, ownerUserId)\n',
      '      const { ok } = await deletePresentationSnapshot(id)\n',
    ],
    [
      'export async function getPresentationMeta(\n  presentationId: string,\n  ownerUserId?: string,\n): Promise<PresentationMeta> {\n  try {\n    const authHeaders = withVerifiedPublishOwner(layoutServerAuthHeaders(), ownerUserId) // ROW5-SERVER-AUTH\n',
      'export async function getPresentationMeta(presentationId: string): Promise<PresentationMeta> {\n  try {\n    const authHeaders = layoutServerAuthHeaders() // ROW5-SERVER-AUTH\n',
    ],
    [
      'export async function getPresentationSlideCount(\n  presentationId: string,\n  ownerUserId?: string,\n): Promise<number | null> {\n  const { slideCount } = await getPresentationMeta(presentationId, ownerUserId)\n',
      'export async function getPresentationSlideCount(presentationId: string): Promise<number | null> {\n  const { slideCount } = await getPresentationMeta(presentationId)\n',
    ],
    [
      'export async function getPresentationUpdatedAt(\n  presentationId: string,\n  ownerUserId?: string,\n): Promise<string | null> {\n  const { updatedAt } = await getPresentationMeta(presentationId, ownerUserId)\n',
      'export async function getPresentationUpdatedAt(presentationId: string): Promise<string | null> {\n  const { updatedAt } = await getPresentationMeta(presentationId)\n',
    ],
    [
      'export async function getPresentationUpdatedAtWithRetry(\n  presentationId: string,\n  attempts = 2,\n  delayMs = 250,\n  ownerUserId?: string,\n): Promise<string | null> {\n  for (let i = 0; i < attempts; i++) {\n    const updatedAt = await getPresentationUpdatedAt(presentationId, ownerUserId)\n',
      'export async function getPresentationUpdatedAtWithRetry(\n  presentationId: string,\n  attempts = 2,\n  delayMs = 250,\n): Promise<string | null> {\n  for (let i = 0; i < attempts; i++) {\n    const updatedAt = await getPresentationUpdatedAt(presentationId)\n',
    ],
    [
      'export async function getSnapshotSlideCountWithRetry(\n  snapshotId: string,\n  attempts = 3,\n  delayMs = 250,\n  ownerUserId?: string,\n): Promise<number | null> {\n  for (let i = 0; i < attempts; i++) {\n    const count = await getPresentationSlideCount(snapshotId, ownerUserId)\n',
      'export async function getSnapshotSlideCountWithRetry(\n  snapshotId: string,\n  attempts = 3,\n  delayMs = 250,\n): Promise<number | null> {\n  for (let i = 0; i < attempts; i++) {\n    const count = await getPresentationSlideCount(snapshotId)\n',
    ],
  ],
  'app/api/publish/by-session/[sessionId]/route.ts': [
    [
      '    const { updatedAt, slideCount } = await getPresentationMeta(currentSourceId, user.id);\n',
      '    const { updatedAt, slideCount } = await getPresentationMeta(currentSourceId);\n',
    ],
  ],
  'app/api/publish/route.ts': [
    [
      '    const sourceUpdatedAtBefore = await getPresentationUpdatedAtWithRetry(\n      finalPresentationId, // PL-70 B3a\n      2,\n      250,\n      user.id,\n    );\n',
      '    const sourceUpdatedAtBefore = await getPresentationUpdatedAtWithRetry(\n      finalPresentationId, // PL-70 B3a\n    );\n',
    ],
    [
      '    const snapshot = await snapshotPresentation(finalPresentationId, user.id); // PL-70 B3a\n',
      '    const snapshot = await snapshotPresentation(finalPresentationId); // PL-70 B3a\n',
    ],
    [
      '    const slideCount = await getSnapshotSlideCountWithRetry(snapshot.snapshotId, 3, 250, user.id);\n    if (!slideCount || slideCount <= 0) {\n      // Couldn\'t read the authoritative count — drop the just-created snapshot so\n      // it doesn\'t orphan, then ask to retry rather than publish a wrong count.\n      await deletePresentationSnapshot(snapshot.snapshotId, user.id);\n',
      '    const slideCount = await getSnapshotSlideCountWithRetry(snapshot.snapshotId);\n    if (!slideCount || slideCount <= 0) {\n      // Couldn\'t read the authoritative count — drop the just-created snapshot so\n      // it doesn\'t orphan, then ask to retry rather than publish a wrong count.\n      await deletePresentationSnapshot(snapshot.snapshotId);\n',
    ],
    [
      '    const sourceUpdatedAtAfter = await getPresentationUpdatedAt(finalPresentationId, user.id); // PL-70 B3a\n',
      '    const sourceUpdatedAtAfter = await getPresentationUpdatedAt(finalPresentationId); // PL-70 B3a\n',
    ],
    [
      '      const carriedStale = await retryDeleteStaleSnapshots(existing.staleSnapshotIds, existing.id, user.id);\n',
      '      const carriedStale = await retryDeleteStaleSnapshots(existing.staleSnapshotIds, existing.id);\n',
    ],
    [
      '        const { ok } = await deletePresentationSnapshot(snapshot.snapshotId, user.id);\n',
      '        const { ok } = await deletePresentationSnapshot(snapshot.snapshotId);\n',
    ],
    [
      '      if (willReapOld) {\n        const { ok } = await deletePresentationSnapshot(oldSnapshotId, user.id);\n',
      '      if (willReapOld) {\n        const { ok } = await deletePresentationSnapshot(oldSnapshotId);\n',
    ],
    [
      "        if (error?.code === 'P2002') {\n          await deletePresentationSnapshot(snapshot.snapshotId, user.id);\n",
      "        if (error?.code === 'P2002') {\n          await deletePresentationSnapshot(snapshot.snapshotId);\n",
    ],
  ],
  'app/api/publish/[slug]/rotate/route.ts': [
    [
      '    const sourceUpdatedAtBefore = await getPresentationUpdatedAtWithRetry(sourcePresentationId, 2, 250, user.id);\n\n    const snapshot = await snapshotPresentation(sourcePresentationId, user.id);\n',
      '    const sourceUpdatedAtBefore = await getPresentationUpdatedAtWithRetry(sourcePresentationId);\n\n    const snapshot = await snapshotPresentation(sourcePresentationId);\n',
    ],
    [
      "    const slideCount = await getSnapshotSlideCountWithRetry(snapshot.snapshotId, 3, 250, user.id);\n    if (!slideCount || slideCount <= 0) {\n      // Couldn't read the authoritative count — drop the just-created snapshot so\n      // it doesn't orphan, then ask to retry rather than persist a wrong count.\n      await deletePresentationSnapshot(snapshot.snapshotId, user.id);\n",
      "    const slideCount = await getSnapshotSlideCountWithRetry(snapshot.snapshotId);\n    if (!slideCount || slideCount <= 0) {\n      // Couldn't read the authoritative count — drop the just-created snapshot so\n      // it doesn't orphan, then ask to retry rather than persist a wrong count.\n      await deletePresentationSnapshot(snapshot.snapshotId);\n",
    ],
    [
      '    const sourceUpdatedAtAfter = await getPresentationUpdatedAt(sourcePresentationId, user.id);\n',
      '    const sourceUpdatedAtAfter = await getPresentationUpdatedAt(sourcePresentationId);\n',
    ],
    [
      '    const carriedStale = await retryDeleteStaleSnapshots(existing.staleSnapshotIds, existing.id, user.id);\n',
      '    const carriedStale = await retryDeleteStaleSnapshots(existing.staleSnapshotIds, existing.id);\n',
    ],
    [
      '          const { ok } = await deletePresentationSnapshot(snapshot.snapshotId, user.id);\n',
      '          const { ok } = await deletePresentationSnapshot(snapshot.snapshotId);\n',
    ],
    [
      "    if (swapCount === 0) {\n      // Exhausted slug-collision retries — drop the just-created snapshot so it\n      // doesn't orphan.\n      await deletePresentationSnapshot(snapshot.snapshotId, user.id);\n",
      "    if (swapCount === 0) {\n      // Exhausted slug-collision retries — drop the just-created snapshot so it\n      // doesn't orphan.\n      await deletePresentationSnapshot(snapshot.snapshotId);\n",
    ],
    [
      '    if (willReapOld) {\n      const { ok } = await deletePresentationSnapshot(oldSnapshotId, user.id);\n',
      '    if (willReapOld) {\n      const { ok } = await deletePresentationSnapshot(oldSnapshotId);\n',
    ],
  ],
  'lib/textlabs-client.ts': [
    [
      "  // NEXT_PUBLIC_STUDIO_TL_SIGNED_REQUESTS (default off): canvas session creation carries Studio's short-lived identity token. Loaded only when on.\n  const signed = process.env.NEXT_PUBLIC_STUDIO_TL_SIGNED_REQUESTS === 'true' ? await import('@/lib/text-labs-signed-fetch') : null\n  const response = await (signed ? signed.textLabsSignedFetch : fetch)(`${getTextLabsServiceUrl()}/api/canvas/session`, {\n",
      '  const response = await fetch(`${getTextLabsServiceUrl()}/api/canvas/session`, {\n',
    ],
  ],
  'app/api/publish/[slug]/route.ts': [
    [
      '      // Self-heal: retry earlier failed deletes (safe anytime — unreferenced).\n      const carriedStale = await retryDeleteStaleSnapshots(current.staleSnapshotIds, existing.id, user.id);\n',
      '      // Self-heal: retry earlier failed deletes (safe anytime — unreferenced).\n      const carriedStale = await retryDeleteStaleSnapshots(current.staleSnapshotIds, existing.id);\n',
    ],
    [
      '    if (revokedSnapshotId) {\n      const { ok } = await deletePresentationSnapshot(revokedSnapshotId, user.id);\n',
      '    if (revokedSnapshotId) {\n      const { ok } = await deletePresentationSnapshot(revokedSnapshotId);\n',
    ],
  ],
  'lib/layout-service-client.ts': [
    [
      "\nfunction cleanLayoutOwnerUserId(ownerUserId?: string | null): string | null {\n  if (typeof ownerUserId !== 'string') return null\n  const owner = ownerUserId.trim()\n  if (!owner || owner.length > 320 || owner.includes(',') || !/^[\\x21-\\x7e]+$/.test(owner)) {\n    return null\n  }\n  return owner\n}\n\nfunction isConfiguredLayoutOrigin(targetUrl: string): boolean {\n  const configured = inspectServiceUrl('Layout service', layoutCandidates()).url\n  if (!configured) return false\n  try {\n    return new URL(targetUrl).origin === new URL(configured).origin\n  } catch {\n    return false\n  }\n}\n\nfunction withVerifiedLayoutClientOwner(\n  authHeaders: Record<string, string>,\n  targetUrl: string,\n  ownerUserId?: string | null,\n): Record<string, string> {\n  if (typeof window !== 'undefined' || !isConfiguredLayoutOrigin(targetUrl)) {\n    return {}\n  }\n  const owner = cleanLayoutOwnerUserId(ownerUserId)\n  if (Object.keys(authHeaders).length > 0 && owner) {\n    return { ...authHeaders, 'X-Deckster-User-Id': owner }\n  }\n  return authHeaders\n}\n",
      '',
    ],
    [
      "export async function updateSlideNarration(\n  presentationId: string,\n  slideId: string,\n  fields: SlideNarrationFields,\n  expectedUpdatedAt: string,\n  baseUrl?: string,\n  ownerUserId?: string\n): Promise<SlideNarrationUpdateResult> {\n  try {\n    const targetUrl = getLayoutServiceUrl(baseUrl)\n    const requestInit: RequestInit & { headers: Record<string, string> } = {\n      method: 'PATCH',\n      headers: { 'Content-Type': 'application/json', ...layoutServerAuthHeaders() }, // ROW5-SERVER-AUTH\n      body: JSON.stringify({ ...fields, expected_updated_at: expectedUpdatedAt }),\n    }\n    if (typeof window === 'undefined' && isConfiguredLayoutOrigin(targetUrl)) {\n      const owner = cleanLayoutOwnerUserId(ownerUserId)\n      if (owner && 'X-Layout-Service-Token' in requestInit.headers) {\n        requestInit.headers['X-Deckster-User-Id'] = owner\n      }\n    } else {\n      delete requestInit.headers['X-Layout-Service-Token']\n    }\n    const response = await fetch(\n      `${targetUrl}/api/presentations/${presentationId}/slides/${encodeURIComponent(\n        slideId\n      )}/narration`,\n      requestInit\n    )\n",
      "export async function updateSlideNarration(\n  presentationId: string,\n  slideId: string,\n  fields: SlideNarrationFields,\n  expectedUpdatedAt: string,\n  baseUrl?: string\n): Promise<SlideNarrationUpdateResult> {\n  try {\n    const response = await fetch(\n      `${getLayoutServiceUrl(baseUrl)}/api/presentations/${presentationId}/slides/${encodeURIComponent(\n        slideId\n      )}/narration`,\n      {\n        method: 'PATCH',\n        headers: { 'Content-Type': 'application/json', ...layoutServerAuthHeaders() }, // ROW5-SERVER-AUTH\n        body: JSON.stringify({ ...fields, expected_updated_at: expectedUpdatedAt }),\n      }\n    )\n",
    ],
    [
      'export async function getPresentation(\n  presentationId: string,\n  baseUrl?: string,\n  ownerUserId?: string\n): Promise<Record<string, any> | null> {\n  try {\n    const targetUrl = getLayoutServiceUrl(baseUrl)\n    const authHeaders = withVerifiedLayoutClientOwner(layoutServerAuthHeaders(), targetUrl, ownerUserId) // ROW5-SERVER-AUTH\n    const response = await fetch(\n      `${targetUrl}/api/presentations/${presentationId}`,\n',
      'export async function getPresentation(\n  presentationId: string,\n  baseUrl?: string\n): Promise<Record<string, any> | null> {\n  try {\n    const authHeaders = layoutServerAuthHeaders() // ROW5-SERVER-AUTH\n    const response = await fetch(\n      `${getLayoutServiceUrl(baseUrl)}/api/presentations/${presentationId}`,\n',
    ],
  ],
  'app/api/narration/script/route.ts': [
    [
      '    getLayoutServiceUrl();\n    const presentation = await getPresentation(presentationId, undefined, user.id);\n',
      '    getLayoutServiceUrl();\n    const presentation = await getPresentation(presentationId);\n',
    ],
    [
      '      let write = await updateSlideNarration(presentationId, item.slideId, fields, token, undefined, user.id);\n\n      if (!write?.success && write?.status === 409 && write.currentUpdatedAt) {\n        token = write.currentUpdatedAt;\n        write = await updateSlideNarration(presentationId, item.slideId, fields, token, undefined, user.id);\n      }\n',
      '      let write = await updateSlideNarration(presentationId, item.slideId, fields, token);\n\n      if (!write?.success && write?.status === 409 && write.currentUpdatedAt) {\n        token = write.currentUpdatedAt;\n        write = await updateSlideNarration(presentationId, item.slideId, fields, token);\n      }\n',
    ],
  ],
  'app/api/narration/render/route.ts': [
    [
      '    getLayoutServiceUrl();\n    const presentation = await getPresentation(presentationId, undefined, user.id);\n',
      '    getLayoutServiceUrl();\n    const presentation = await getPresentation(presentationId);\n',
    ],
  ],
  'app/api/narration/manifest/route.ts': [
    [
      '    let ownerId: string | null = null;\n    let privatePreviewOwnerId: string | undefined;\n    let allowed = false;\n',
      '    let ownerId: string | null = null;\n    let allowed = false;\n',
    ],
    [
      '              ownerId = user.id;\n              privatePreviewOwnerId = user.id;\n              allowed = true;\n',
      '              ownerId = user.id;\n              allowed = true;\n',
    ],
    [
      '    getLayoutServiceUrl();\n    const presentation = await getPresentation(presentationId, undefined, privatePreviewOwnerId);\n',
      '    getLayoutServiceUrl();\n    const presentation = await getPresentation(presentationId);\n',
    ],
  ],
  'scripts/test-studio-narration-router.mjs': [
    [
      "import { stripNarrationExtra } from './studio-narration-extra-strip.mjs' // NARRATION-EXTRA: a later change on files this proof reads; its lines come out first\nimport { strip020OwnerChain } from './studio-020-owner-chain-strip.mjs' // PIECE-020: peel Piece 020 narration owner hunks before historical base comparison\n",
      "import { stripNarrationExtra } from './studio-narration-extra-strip.mjs' // NARRATION-EXTRA: a later change on files this proof reads; its lines come out first\n",
    ],
    [
      "const tryRead = rel => { try { return stripApiHardening(rel, stripVoiceCore(rel, stripPl70StepBB3a(rel, stripNarrationExtra(rel, strip020OwnerChain(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8')))))) } catch { return null } } // LATER-CHANGE: PROGRAM-1 API hardening reads through its strip // LATER-CHANGES: registry read (PL-70-STEPB-B3A): innermost, so the older strips see the file as it was before this change // NARRATION-EXTRA\n",
      "const tryRead = rel => { try { return stripApiHardening(rel, stripVoiceCore(rel, stripPl70StepBB3a(rel, stripNarrationExtra(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8'))))) } catch { return null } } // LATER-CHANGE: PROGRAM-1 API hardening reads through its strip // LATER-CHANGES: registry read (PL-70-STEPB-B3A): innermost, so the older strips see the file as it was before this change // NARRATION-EXTRA\n",
    ],
  ],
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

const PUBLISH_ROUTE_PL70_STRIPPED_HUNKS = [
  [
    '    const sourceUpdatedAtBefore = await getPresentationUpdatedAtWithRetry(\n      chatSession.finalPresentationId,\n      2,\n      250,\n      user.id,\n    );\n',
    '    const sourceUpdatedAtBefore = await getPresentationUpdatedAtWithRetry(\n      chatSession.finalPresentationId,\n    );\n',
  ],
  [
    '    const snapshot = await snapshotPresentation(finalPresentationId, user.id); // PL-70 B3a\n',
    '    const snapshot = await snapshotPresentation(chatSession.finalPresentationId);\n',
  ],
  [
    '    const sourceUpdatedAtAfter = await getPresentationUpdatedAt(finalPresentationId, user.id); // PL-70 B3a\n',
    '    const sourceUpdatedAtAfter = await getPresentationUpdatedAt(chatSession.finalPresentationId);\n',
  ],
]

const ROW5_RESTORED_CLEANUP = {
  'lib/layout-service-client.ts': [
    [
      "        headers: { 'Content-Type': 'application/json', ...layoutServerAuthHeaders() }, // ROW5-SERVER-AUTH\n",
      "        headers: { 'Content-Type': 'application/json' },\n",
    ],
    [
      '    const authHeaders = layoutServerAuthHeaders() // ROW5-SERVER-AUTH\n',
      '',
    ],
  ],
  'lib/publish/layout.ts': [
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
  ],
}

export function strip020OwnerChain(rel, text) {
  if (typeof text !== 'string' || !Object.hasOwn(HUNKS, rel)) return text
  const hunks = HUNKS[rel]
  const pl70AlreadyStripped = rel === 'app/api/publish/route.ts' && !text.includes('resolveAuthoritativeSlotPresentationId')
  const row5AlreadyStripped =
    (rel === 'lib/layout-service-client.ts' || rel === 'lib/publish/layout.ts')
    && !text.includes("import { layoutServerAuthHeaders } from '@/lib/layout-server-auth'")
  let matched = 0
  const resolved = []
  for (let i = 0; i < hunks.length; i += 1) {
    let [after, before] = hunks[i]
    let n = countOccurrences(text, after)
    if (n === 0 && pl70AlreadyStripped) {
      const alt = PUBLISH_ROUTE_PL70_STRIPPED_HUNKS.find(([a]) => countOccurrences(text, a) === 1 && (
        (i === 0 && a.includes('getPresentationUpdatedAtWithRetry'))
        || (i === 1 && a.includes('snapshotPresentation'))
        || (i === 3 && a.includes('getPresentationUpdatedAt('))
      ))
      if (alt) {
        ;[after, before] = alt
        n = 1
      }
    }
    if (n === 0 && row5AlreadyStripped) {
      // Strip ROW5-SERVER-AUTH line inside 020's deletePresentationSnapshot hunk if stripStudioRow5ServerAuth already stripped that inner line.
      const altAfter = after
        .replace("headers: { 'X-Publish-Key': process.env.LAYOUT_PUBLISH_KEY || '', ...layoutServerAuthHeaders() }, // ROW5-SERVER-AUTH", "headers: { 'X-Publish-Key': process.env.LAYOUT_PUBLISH_KEY || '' },")
        .replace("headers: { 'Content-Type': 'application/json', ...layoutServerAuthHeaders() }, // ROW5-SERVER-AUTH", "headers: { 'Content-Type': 'application/json' },")
      const altBefore = before
        .replace("headers: { 'X-Publish-Key': process.env.LAYOUT_PUBLISH_KEY || '', ...layoutServerAuthHeaders() }, // ROW5-SERVER-AUTH", "headers: { 'X-Publish-Key': process.env.LAYOUT_PUBLISH_KEY || '' },")
        .replace("headers: { 'Content-Type': 'application/json', ...layoutServerAuthHeaders() }, // ROW5-SERVER-AUTH", "headers: { 'Content-Type': 'application/json' },")
      if (altAfter !== after && countOccurrences(text, altAfter) === 1) {
        after = altAfter
        before = altBefore
        n = 1
      }
    }
    if (n > 1) throw new Error(`strip020OwnerChain(${rel}): hunk #${i} appeared ${n} times`)
    if (n === 1) {
      matched += 1
      resolved.push([after, before])
    }
  }
  if (matched === 0) return text
  if (matched !== hunks.length) {
    throw new Error(`strip020OwnerChain(${rel}): partial match (${matched}/${hunks.length})`)
  }
  let out = text
  for (const [after, before] of resolved) {
    out = out.replace(after, () => before)
  }
  if (pl70AlreadyStripped) {
    out = out
      .replace('    const snapshot = await snapshotPresentation(finalPresentationId); // PL-70 B3a\n', '    const snapshot = await snapshotPresentation(chatSession.finalPresentationId);\n')
      .replace('    const sourceUpdatedAtAfter = await getPresentationUpdatedAt(finalPresentationId); // PL-70 B3a\n', '    const sourceUpdatedAtAfter = await getPresentationUpdatedAt(chatSession.finalPresentationId);\n')
  }
  if (row5AlreadyStripped && Object.hasOwn(ROW5_RESTORED_CLEANUP, rel)) {
    for (const [added, orig] of ROW5_RESTORED_CLEANUP[rel]) {
      out = out.replace(added, () => orig)
    }
  }
  return out
}
