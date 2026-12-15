// OWNER-F: Bob default voice alloy + spawn 429 daily-cap forwarding + authenticated candidate preview proxy route.
// Plain node, no disk or git reads, zero console.*. Restores modified shared files cleanly and idempotently.

export const AVATAR_BOB_ALLOY_SPAWN_429_SCOPE_FILES = new Set([
  'lib/avatar-primary-companion.ts',
  'lib/server/avatar-spawn-proxy.ts',
  'app/api/avatar/spawn/[id]/candidates/[candidateId]/route.ts',
  'scripts/test-studio-avatar-fn5.mjs',
  'scripts/test-studio-avatar-spawn-live.mjs',
  'scripts/studio-avatar-bob-alloy-spawn-429-strip.mjs',
  'scripts/studio-later-changes.mjs',
])

export const AVATAR_BOB_ALLOY_SPAWN_429_REGISTRY_LINES = [
  "  ...(await import('./studio-avatar-bob-alloy-spawn-429-strip.mjs')).AVATAR_BOB_ALLOY_SPAWN_429_SCOPE_FILES, // LATER-CHANGE: OWNER-F, Bob alloy voice default, spawn 429 cap forwarding, and authenticated candidate preview proxy (no new flag; no .env.example block)\n",
  "  (await import('./studio-avatar-bob-alloy-spawn-429-strip.mjs')).stripAvatarBobAlloySpawn429, // LATER-CHANGE: OWNER-F, Bob alloy voice default, spawn 429 cap forwarding, and authenticated candidate preview proxy (no new flag; no .env.example block)\n",
]

const FILE_HUNKS = {
  'lib/avatar-primary-companion.ts': [
    [
      "  Object.freeze({\n" +
      "    id: 'bob',\n" +
      "    displayName: 'Bob',\n" +
      "    kind: 'stock',\n" +
      "    packBaseUrl: '/companions/bob',\n" +
      "    presenter_profile: Object.freeze({ voice_id: 'alloy', label: 'man' }),\n",
      "  Object.freeze({\n" +
      "    id: 'bob',\n" +
      "    displayName: 'Bob',\n" +
      "    kind: 'stock',\n" +
      "    packBaseUrl: '/companions/bob',\n" +
      "    presenter_profile: Object.freeze({ voice_id: 'andrew', label: 'man' }),\n",
    ],
  ],
  'lib/server/avatar-spawn-proxy.ts': [
    [
      "      const rawPreview = safePreviewUrl(c.previewUrl)\n" +
      "      if (typeof c.id === 'string' && CANDIDATE_ID_PATTERN.test(c.id) && rawPreview !== null) {\n" +
      "        const previewUrl =\n" +
      "          rawPreview === `/v1/spawns/candidates/${c.id}` || rawPreview.startsWith('/v1/spawns/candidates/')\n" +
      "            ? `/api/avatar/spawn/${expectedId}/candidates/${encodeURIComponent(c.id)}`\n" +
      "            : rawPreview\n" +
      "        candidates.push({ id: c.id, previewUrl })\n" +
      "      }\n",
      "      const previewUrl = safePreviewUrl(c.previewUrl)\n" +
      "      if (typeof c.id === 'string' && CANDIDATE_ID_PATTERN.test(c.id) && previewUrl !== null) {\n" +
      "        candidates.push({ id: c.id, previewUrl })\n" +
      "      }\n",
    ],
    [
      "  if (upstream.status === 422) return jsonResponse({ error: 'Invalid intake request' }, 422)\n" +
      "  if (upstream.status === 429) return jsonResponse({ error: 'Daily generation limit reached' }, 429)\n" +
      "  if (upstream.status !== 202) return unavailable()\n",
      "  if (upstream.status === 422) return jsonResponse({ error: 'Invalid intake request' }, 422)\n" +
      "  if (upstream.status !== 202) return unavailable()\n",
    ],
    [
      "\n" +
      "export async function handleGetSpawnCandidate(\n" +
      "  request: Request,\n" +
      "  jobId: string,\n" +
      "  candidateId: string,\n" +
      "  deps: SpawnProxyDeps,\n" +
      "): Promise<Response> {\n" +
      "  if (!studioAvatarSpawnLiveServerOn(deps.env)) return refuse()\n" +
      "  if (request.method.toUpperCase() !== 'GET') return jsonResponse({ error: 'Method not allowed' }, 405)\n" +
      "  const userId = await sessionUserId(deps)\n" +
      "  if (userId === null) return refuse()\n" +
      "  if (!isAllowedSpawnUser(deps.env, userId)) return refuse()\n" +
      "  if (typeof jobId !== 'string' || !JOB_ID_PATTERN.test(jobId)) return refuse()\n" +
      "  if (typeof candidateId !== 'string' || !CANDIDATE_ID_PATTERN.test(candidateId)) return refuse()\n" +
      "\n" +
      "  const config = resolveUpstreamConfig(deps.env)\n" +
      "  if (config === null) return unavailable()\n" +
      "\n" +
      "  let upstream: Response\n" +
      "  try {\n" +
      "    upstream = await deps.fetch(\n" +
      "      `${config.baseUrl}/v1/spawns/${encodeURIComponent(jobId)}/candidates/${encodeURIComponent(candidateId)}`,\n" +
      "      {\n" +
      "        method: 'GET',\n" +
      "        cache: 'no-store',\n" +
      "        redirect: 'error',\n" +
      "        headers: upstreamHeaders(config, userId),\n" +
      "      },\n" +
      "    )\n" +
      "  } catch {\n" +
      "    return unavailable()\n" +
      "  }\n" +
      "\n" +
      "  if (upstream.status === 404 || upstream.status === 401) return refuse()\n" +
      "  if (upstream.status !== 200) return unavailable()\n" +
      "\n" +
      "  const contentType = upstream.headers.get('content-type')\n" +
      "  if (typeof contentType !== 'string' || !contentType.trim().toLowerCase().startsWith('image/png')) {\n" +
      "    return unavailable()\n" +
      "  }\n" +
      "\n" +
      "  let bytes: ArrayBuffer\n" +
      "  try {\n" +
      "    bytes = await upstream.arrayBuffer()\n" +
      "  } catch {\n" +
      "    return unavailable()\n" +
      "  }\n" +
      "  if (bytes.byteLength === 0 || bytes.byteLength > MAX_PHOTO_BYTES) {\n" +
      "    return unavailable()\n" +
      "  }\n" +
      "\n" +
      "  return new Response(bytes, {\n" +
      "    status: 200,\n" +
      "    headers: {\n" +
      "      'Content-Type': 'image/png',\n" +
      "      'Cache-Control': 'private, no-store',\n" +
      "      'X-Content-Type-Options': 'nosniff',\n" +
      "    },\n" +
      "  })\n" +
      "}\n",
      '',
    ],
  ],
  'scripts/test-studio-avatar-fn5.mjs': [
    [
      "    assert.deepEqual(plain(M.STOCK_COMPANIONS[1]), {\n" +
      "      id: 'bob', displayName: 'Bob', kind: 'stock', packBaseUrl: '/companions/bob',\n" +
      "      presenter_profile: { voice_id: 'alloy', label: 'man' }, voiceLabel: 'Male · warm · mid pace', canAnswerAloud: true,\n" +
      "    })\n" +
      "    assert.deepEqual(plain(M.STOCK_COMPANIONS[2]), {\n" +
      "      id: 'maya', displayName: 'Maya', kind: 'stock', packBaseUrl: '/companions/maya',\n" +
      "      presenter_profile: { voice_id: 'ava', label: 'woman' }, voiceLabel: 'Female · bright · mid pace', canAnswerAloud: true,\n" +
      "    })\n" +
      "    assert.deepEqual(\n" +
      "      plain(M.STOCK_COMPANIONS.map((s) => [s.id, s.presenter_profile.voice_id])),\n" +
      "      [['felix', 'andrew'], ['bob', 'alloy'], ['maya', 'ava']],\n" +
      "      'stock companions must cover all 3 live voices (felix -> andrew, bob -> alloy, maya -> ava)',\n" +
      "    )\n",
      "    assert.deepEqual(plain(M.STOCK_COMPANIONS[1]), {\n" +
      "      id: 'bob', displayName: 'Bob', kind: 'stock', packBaseUrl: '/companions/bob',\n" +
      "      presenter_profile: { voice_id: 'andrew', label: 'man' }, voiceLabel: 'Male · warm · mid pace', canAnswerAloud: true,\n" +
      "    })\n" +
      "    assert.deepEqual(plain(M.STOCK_COMPANIONS[2]), {\n" +
      "      id: 'maya', displayName: 'Maya', kind: 'stock', packBaseUrl: '/companions/maya',\n" +
      "      presenter_profile: { voice_id: 'ava', label: 'woman' }, voiceLabel: 'Female · bright · mid pace', canAnswerAloud: true,\n" +
      "    })\n",
    ],
  ],
}

export function stripAvatarBobAlloySpawn429(rel, text) {
  if (typeof text !== 'string') return text
  if (rel === 'scripts/studio-later-changes.mjs') {
    let reg = text
    for (const line of AVATAR_BOB_ALLOY_SPAWN_429_REGISTRY_LINES) {
      const at = reg.indexOf(line)
      if (at >= 0) reg = reg.slice(0, at) + reg.slice(at + line.length)
    }
    return reg
  }
  if (!Object.prototype.hasOwnProperty.call(FILE_HUNKS, rel)) return text
  let out = text
  for (const [needle, repl] of FILE_HUNKS[rel]) {
    if (out.includes(needle)) out = out.replace(needle, repl)
  }
  return out
}
