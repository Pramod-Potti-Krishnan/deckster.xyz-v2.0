// AV-B3 (Studio W5 Step B, LEAD-AVATAR-GM, 2 Dec 2026): real HttpSpawnClient, server spawn proxy
// (/api/avatar/spawn/**), placeholder-2 consent (PK P1 30-day OpenAI wording), and allow-list of one.
// Two default-off flags: STUDIO_AVATAR_SPAWN_LIVE_ENABLED="false" (server) and NEXT_PUBLIC_STUDIO_AVATAR_SPAWN_LIVE="false" (client).
// Plain node, no imports, nothing read from disk or git here.

export const AVATAR_SPAWN_LIVE_BASE_COMMIT = 'd078fcaa'
export const AVATAR_SPAWN_LIVE_MARK = 'AV-B3'

export const AVATAR_SPAWN_LIVE_BASE_SCOPE_FILES = new Set([
  'lib/server/avatar-spawn-proxy.ts',
  'app/api/avatar/spawn/route.ts',
  'app/api/avatar/spawn/[id]/route.ts',
  'app/api/avatar/spawn/[id]/pick/route.ts',
  'app/api/avatar/spawn/[id]/cancel/route.ts',
  'lib/studio-avatar-spawn-http.ts',
  'lib/studio-avatar-spawn.ts',
  'components/studio-avatar-spawn/studio-avatar-spawn-app.tsx',
  '.env.example',
  'scripts/studio-avatar-spawn-live-strip.mjs',
  'scripts/studio-later-changes.mjs',
  'scripts/test-studio-avatar-spawn-live.mjs',
])

export const AVATAR_SPAWN_LIVE_COEXIST_SCOPE_FILES = new Set([
  'app/(app)/studio/companions/page.tsx',
  'app/(app)/studio/companions/creation-access.ts',
  'app/(app)/studio/companions/layout.tsx',
  'app/(app)/studio/companions/create/page.tsx',
  'app/(app)/studio/companions/coexist.test.mjs',
  'scripts/test-studio-avatar-spawn.mjs',
  'components/studio-avatar-spawn/creation-access-context.tsx',
  'components/studio-avatar-spawn/my-companions-page.tsx',
  'components/studio-avatar-spawn/studio-avatar-spawn-app.tsx',
  'scripts/studio-avatar-spawn-live-strip.mjs',
  'scripts/test-studio-avatar-spawn-live.mjs',
])

export const AVATAR_SPAWN_LIVE_CANCEL_SCOPE_FILES = new Set([
  'components/studio-avatar-spawn/steps.tsx',
  'components/studio-avatar-spawn/studio-avatar-spawn-app.tsx',
  'lib/studio-avatar-spawn-http.ts',
  'lib/studio-avatar-spawn.ts',
  'scripts/studio-avatar-spawn-live-strip.mjs',
  'scripts/test-studio-avatar-spawn-live.mjs',
])

export const AVATAR_SPAWN_LIVE_PACKS_SCOPE_FILES = new Set([
  'app/api/avatar/companions/route.ts',
  'app/api/avatar/pack/[packId]/[...path]/route.ts',
  'lib/server/avatar-pack-access.ts',
  'lib/server/avatar-spawn-proxy.ts',
  'scripts/studio-avatar-spawn-live-strip.mjs',
  'scripts/test-studio-avatar-pack-route.mjs',
  'scripts/test-studio-avatar-spawn-live.mjs',
])

export const AVATAR_SPAWN_LIVE_ERASE_SCOPE_FILES = new Set([
  'app/api/avatar/spawn/packs/[id]/route.ts',
  'components/studio-avatar-spawn/studio-avatar-spawn-app.tsx',
  'lib/server/avatar-pack-access.ts',
  'lib/server/avatar-spawn-proxy.ts',
  'lib/studio-avatar-spawn-http.ts',
  'lib/studio-avatar-spawn.ts',
  'scripts/studio-avatar-spawn-live-strip.mjs',
  'scripts/test-studio-avatar-pack-route.mjs',
  'scripts/test-studio-avatar-spawn-live.mjs',
])

export const AVATAR_SPAWN_LIVE_SCOPE_FILES = new Set([
  ...AVATAR_SPAWN_LIVE_BASE_SCOPE_FILES,
  ...AVATAR_SPAWN_LIVE_COEXIST_SCOPE_FILES,
  ...AVATAR_SPAWN_LIVE_CANCEL_SCOPE_FILES,
  ...AVATAR_SPAWN_LIVE_PACKS_SCOPE_FILES,
  ...AVATAR_SPAWN_LIVE_ERASE_SCOPE_FILES,
])

export const AVATAR_SPAWN_LIVE_ENV_BLOCK =
  '# STUDIO AVATAR SPAWN LIVE (AV-B3, W5 Step B). Both flags take the exact string "true" and default off.\n' +
  '# Off: every /api/avatar/spawn/** route returns uniform 404 before reading session or config, and StudioAvatarSpawnApp stays on MockSpawnClient (placeholder-1).\n' +
  '# On: server routes proxy to W4 with server-derived session owner and AVATAR_SPAWN_ALLOWED_USERS (allow-list of one), using server env vars AVATAR_SPAWN_SERVICE_URL, AVATAR_SPAWN_APP, AVATAR_SPAWN_APP_KEY, AVATAR_SPAWN_TENANT (never sent to browser); client uses HttpSpawnClient with placeholder-2 consent.\n' +
  'STUDIO_AVATAR_SPAWN_LIVE_ENABLED="false"\n' +
  'NEXT_PUBLIC_STUDIO_AVATAR_SPAWN_LIVE="false"\n'

export const AVATAR_SPAWN_LIVE_REGISTRY_LINES = [
  "  ...(await import('./studio-avatar-spawn-live-strip.mjs')).AVATAR_SPAWN_LIVE_SCOPE_FILES, // LATER-CHANGE: PLATFORM (LEAD-AVATAR-GM), AV-B3 Studio W5 Step B live spawn proxy & HttpSpawnClient (STUDIO_AVATAR_SPAWN_LIVE_ENABLED / NEXT_PUBLIC_STUDIO_AVATAR_SPAWN_LIVE)\n",
  "  (await import('./studio-avatar-spawn-live-strip.mjs')).AVATAR_SPAWN_LIVE_ENV_BLOCK, // LATER-CHANGE: PLATFORM (LEAD-AVATAR-GM), AV-B3 Studio W5 Step B live spawn proxy & HttpSpawnClient (STUDIO_AVATAR_SPAWN_LIVE_ENABLED / NEXT_PUBLIC_STUDIO_AVATAR_SPAWN_LIVE)\n",
  "  (await import('./studio-avatar-spawn-live-strip.mjs')).stripAvatarSpawnLive, // LATER-CHANGE: PLATFORM (LEAD-AVATAR-GM), AV-B3 Studio W5 Step B live spawn proxy & HttpSpawnClient (STUDIO_AVATAR_SPAWN_LIVE_ENABLED / NEXT_PUBLIC_STUDIO_AVATAR_SPAWN_LIVE)\n",
]

const FN1_COEXIST_REVERSE_HUNKS = {
  "app/api/avatar/companions/route.ts": [
    [
      "} from '@/lib/server/avatar-pack-access'\n" +
      "import { listGeneratedSpawnPacks } from '@/lib/server/avatar-spawn-proxy'\n",
      "} from '@/lib/server/avatar-pack-access'\n",
    ],
    [
      "    profileStore: cookieProfileStore(request),\n" +
      "    listGenerated: userId => listGeneratedSpawnPacks(userId, { env: process.env, fetch: globalThis.fetch }),\n" +
      "    confirmErased: () => request.headers.get('X-Avatar-Confirm-Erase'),\n" +
      "  })\n",
      "    profileStore: cookieProfileStore(request),\n" +
      "  })\n",
    ],
  ],
  "lib/server/avatar-pack-access.ts": [
    [
      "  profileStore?: PresenterProfileStore\n" +
      "  listGenerated?: (userId: string) => Promise<{ ids: readonly string[]; complete: boolean } | null>\n" +
      "  confirmErased?: () => string | null\n" +
      "}\n",
      "  profileStore?: PresenterProfileStore\n" +
      "}\n",
    ],
    [
      "  if (!profileOn && !primaryOn) {\n" +
      "    if (!isReadMethod(request)) return refuse()\n" +
      "    const userId = await sessionUserId(deps)\n" +
      "    if (userId === null) return refuse()\n" +
      "    const registry = registryFromEnv(deps.env)\n" +
      "    const companions = companionsFor(registry, userId)\n" +
      "    const requested = deps.confirmErased?.()\n" +
      "    const confirmId = typeof requested === 'string' && PACK_ID_PATTERN.test(requested) ? requested : null\n" +
      "    let generatedRead: 'current' | 'present' | 'absent' | null = null\n" +
      "    if (deps.listGenerated && (companions.length < REGISTRY_MAX_ENTRIES || confirmId !== null)) {\n" +
      "      try {\n" +
      "        const known = new Set(registry.map(entry => entry.id))\n" +
      "        let generatedCount = 0\n" +
      "        const generated = await deps.listGenerated(userId)\n" +
      "        if (generated) {\n" +
      "          // Test membership against the unprojected list. A full transport page cannot prove absence.\n" +
      "          if (confirmId === null) generatedRead = 'current'\n" +
      "          else if (generated.ids.includes(confirmId)) generatedRead = 'present'\n" +
      "          else if (generated.complete) generatedRead = 'absent'\n" +
      "        }\n" +
      "        for (const id of generated?.ids ?? []) {\n" +
      "          if (companions.length >= REGISTRY_MAX_ENTRIES) break\n" +
      "          if (typeof id !== 'string' || !PACK_ID_PATTERN.test(id) || known.has(id)) continue\n" +
      "          known.add(id)\n" +
      "          generatedCount++\n" +
      "          const displayName = generatedCount === 1 ? 'My avatar' : `My avatar ${generatedCount}`\n" +
      "          companions.push({ id, displayName, packBaseUrl: `${PACK_ROUTE_BASE}/${id}` })\n" +
      "        }\n" +
      "      } catch {\n" +
      "        // The owner's registered Step A companions remain available when Spawn is down.\n" +
      "      }\n" +
      "    }\n" +
      "    const response = new Response(JSON.stringify({ companions }), { status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' } })\n" +
      "    if (generatedRead) response.headers.set('X-Avatar-Generated-Packs', generatedRead)\n" +
      "    return response\n" +
      "  }\n",
      "  if (!profileOn && !primaryOn) {\n" +
      "    if (!isReadMethod(request)) return refuse()\n" +
      "    const userId = await sessionUserId(deps)\n" +
      "    if (userId === null) return refuse()\n" +
      "    const companions = companionsFor(registryFromEnv(deps.env), userId)\n" +
      "    return new Response(JSON.stringify({ companions }), { status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' } })\n" +
      "  }\n",
    ],
    [
      "    const registry = registryFromEnv(deps.env)\n" +
      "    const companions: CompanionView[] = profileOn\n" +
      "      ? registry\n" +
      "        .filter(entry => !entry.erased && entry.owner.userId === userId)\n" +
      "        .map(entry => ({\n" +
      "          id: entry.id,\n" +
      "          displayName: entry.displayName,\n" +
      "          packBaseUrl: entry.packBaseUrl,\n" +
      "          presenter_profile: ownPackProfile(stored.by_pack, entry.id) ?? entry.presenter_profile ?? stored.default_profile ?? neutralProfile(),\n" +
      "        }))\n" +
      "      : companionsFor(registry, userId)\n" +
      "    const requested = deps.confirmErased?.()\n" +
      "    const confirmId = typeof requested === 'string' && PACK_ID_PATTERN.test(requested) ? requested : null\n" +
      "    let generatedRead: 'current' | 'present' | 'absent' | null = null\n" +
      "    if (deps.listGenerated && (companions.length < REGISTRY_MAX_ENTRIES || confirmId !== null)) {\n" +
      "      try {\n" +
      "        const known = new Set(registry.map(entry => entry.id))\n" +
      "        let generatedCount = 0\n" +
      "        const generated = await deps.listGenerated(userId)\n" +
      "        if (generated) {\n" +
      "          if (confirmId === null) generatedRead = 'current'\n" +
      "          else if (generated.ids.includes(confirmId)) generatedRead = 'present'\n" +
      "          else if (generated.complete) generatedRead = 'absent'\n" +
      "        }\n" +
      "        for (const id of generated?.ids ?? []) {\n" +
      "          if (companions.length >= REGISTRY_MAX_ENTRIES) break\n" +
      "          if (typeof id !== 'string' || !PACK_ID_PATTERN.test(id) || known.has(id)) continue\n" +
      "          known.add(id)\n" +
      "          generatedCount++\n" +
      "          const displayName = generatedCount === 1 ? 'My avatar' : `My avatar ${generatedCount}`\n" +
      "          companions.push(profileOn\n" +
      "            ? { id, displayName, packBaseUrl: `${PACK_ROUTE_BASE}/${id}`, presenter_profile: ownPackProfile(stored.by_pack, id) ?? stored.default_profile ?? neutralProfile() }\n" +
      "            : { id, displayName, packBaseUrl: `${PACK_ROUTE_BASE}/${id}` })\n" +
      "        }\n" +
      "      } catch {\n" +
      "        // The owner's registered Step A companions remain available when Spawn is down.\n" +
      "      }\n" +
      "    }\n" +
      "    const payload: Record<string, unknown> = { companions }\n" +
      "    if (profileOn) payload.default_presenter_profile = stored.default_profile ?? neutralProfile()\n" +
      "    if (primaryOn) payload.primary_companion_id = resolveLivePrimaryCompanion(stored.primary_companion_id, companions)\n" +
      "    const response = new Response(JSON.stringify(payload), {\n" +
      "      status: 200,\n" +
      "      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' },\n" +
      "    })\n" +
      "    if (generatedRead) response.headers.set('X-Avatar-Generated-Packs', generatedRead)\n" +
      "    return response\n",
      "    const registry = registryFromEnv(deps.env)\n" +
      "    const companions: CompanionView[] = profileOn\n" +
      "      ? registry\n" +
      "        .filter(entry => !entry.erased && entry.owner.userId === userId)\n" +
      "        .map(entry => ({\n" +
      "          id: entry.id,\n" +
      "          displayName: entry.displayName,\n" +
      "          packBaseUrl: entry.packBaseUrl,\n" +
      "          presenter_profile: ownPackProfile(stored.by_pack, entry.id) ?? entry.presenter_profile ?? stored.default_profile ?? neutralProfile(),\n" +
      "        }))\n" +
      "      : companionsFor(registry, userId)\n" +
      "    const payload: Record<string, unknown> = { companions }\n" +
      "    if (profileOn) payload.default_presenter_profile = stored.default_profile ?? neutralProfile()\n" +
      "    if (primaryOn) payload.primary_companion_id = resolveLivePrimaryCompanion(stored.primary_companion_id, companions)\n" +
      "    return new Response(JSON.stringify(payload), {\n" +
      "      status: 200,\n" +
      "      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' },\n" +
      "    })\n",
    ],
  ],
}

const ERASE_MEMBERSHIP_REVERSE_HUNKS = {
  "app/api/avatar/companions/route.ts": [
    [
      "    listGenerated: userId => listGeneratedSpawnPacks(userId, { env: process.env, fetch: globalThis.fetch }),\n" +
      "    confirmErased: () => request.headers.get('X-Avatar-Confirm-Erase'),\n" +
      "  })\n",
      "    listGenerated: userId => listGeneratedSpawnPacks(userId, { env: process.env, fetch: globalThis.fetch }),\n" +
      "  })\n",
    ],
  ],
  "lib/server/avatar-pack-access.ts": [
    [
      "  userId: () => Promise<string | null>\n" +
      "  listGenerated?: (userId: string) => Promise<{ ids: readonly string[]; complete: boolean } | null>\n" +
      "  confirmErased?: () => string | null\n" +
      "}\n",
      "  userId: () => Promise<string | null>\n" +
      "  listGenerated?: (userId: string) => Promise<readonly string[] | null>\n" +
      "}\n",
    ],
    [
      "  const companions = companionsFor(registry, userId)\n" +
      "  const requested = deps.confirmErased?.()\n" +
      "  const confirmId = typeof requested === 'string' && PACK_ID_PATTERN.test(requested) ? requested : null\n" +
      "  let generatedRead: 'current' | 'present' | 'absent' | null = null\n" +
      "  if (deps.listGenerated && (companions.length < REGISTRY_MAX_ENTRIES || confirmId !== null)) {\n" +
      "    try {\n",
      "  const companions = companionsFor(registry, userId)\n" +
      "  let generatedRead = false\n" +
      "  if (deps.listGenerated && companions.length < REGISTRY_MAX_ENTRIES) {\n" +
      "    try {\n",
    ],
    [
      "      const generated = await deps.listGenerated(userId)\n" +
      "      if (generated) {\n" +
      "        // Test membership against the unprojected list. A full transport page cannot prove absence.\n" +
      "        if (confirmId === null) generatedRead = 'current'\n" +
      "        else if (generated.ids.includes(confirmId)) generatedRead = 'present'\n" +
      "        else if (generated.complete) generatedRead = 'absent'\n" +
      "      }\n" +
      "      for (const id of generated?.ids ?? []) {\n" +
      "        if (companions.length >= REGISTRY_MAX_ENTRIES) break\n",
      "      const generated = await deps.listGenerated(userId)\n" +
      "      generatedRead = Array.isArray(generated)\n" +
      "      for (const id of generated ?? []) {\n" +
      "        if (companions.length >= REGISTRY_MAX_ENTRIES) break\n",
    ],
    [
      "  const response = new Response(JSON.stringify({ companions }), { status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' } })\n" +
      "  if (generatedRead) response.headers.set('X-Avatar-Generated-Packs', generatedRead)\n" +
      "  return response\n",
      "  const response = new Response(JSON.stringify({ companions }), { status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' } })\n" +
      "  if (generatedRead) response.headers.set('X-Avatar-Generated-Packs', 'current')\n" +
      "  return response\n",
    ],
  ],
  "lib/server/avatar-spawn-proxy.ts": [
    [
      "const ALLOWED_USER_ID_PATTERN = /^[A-Za-z0-9_.@:-]{1,200}$/\n" +
      "const MAX_GENERATED_PACKS = 100\n" +
      "\n",
      "const ALLOWED_USER_ID_PATTERN = /^[A-Za-z0-9_.@:-]{1,200}$/\n" +
      "const MAX_GENERATED_PACKS = 20\n" +
      "\n",
    ],
    [
      "\n" +
      "export async function listGeneratedSpawnPacks(\n" +
      "  userId: string,\n" +
      "  deps: GeneratedPackDeps,\n" +
      "): Promise<{ ids: string[]; complete: boolean } | null> {\n" +
      "  const payload = (await generatedPackRequest(userId, deps, '/v1/packs', { method: 'GET' })) as { packs?: unknown } | null\n",
      "\n" +
      "export async function listGeneratedSpawnPacks(userId: string, deps: GeneratedPackDeps): Promise<string[] | null> {\n" +
      "  const payload = (await generatedPackRequest(userId, deps, '/v1/packs', { method: 'GET' })) as { packs?: unknown } | null\n",
    ],
    [
      "  }\n" +
      "  return { ids: [...ids], complete: payload.packs.length < MAX_GENERATED_PACKS }\n" +
      "}\n",
      "  }\n" +
      "  return [...ids]\n" +
      "}\n",
    ],
  ],
  "lib/studio-avatar-spawn-http.ts": [
    [
      "        cache: 'no-store',\n" +
      "        ...(confirmErased === undefined ? {} : { headers: { 'X-Avatar-Confirm-Erase': confirmErased } }),\n" +
      "      })\n",
      "        cache: 'no-store',\n" +
      "      })\n",
    ],
    [
      "        if (confirmErased !== undefined) {\n" +
      "          if (res.headers.get('X-Avatar-Generated-Packs') !== 'absent' || !Array.isArray(data?.companions) ||\n" +
      "              data.companions.some(entry => entry?.id === confirmErased)) throw new Error('spawn_erase_unconfirmed')\n",
      "        if (confirmErased !== undefined) {\n" +
      "          if (res.headers.get('X-Avatar-Generated-Packs') !== 'current' || !Array.isArray(data?.companions) ||\n" +
      "              data.companions.some(entry => entry?.id === confirmErased)) throw new Error('spawn_erase_unconfirmed')\n",
    ],
  ],
}

const ERASE_REVERSE_HUNKS = {
  "components/studio-avatar-spawn/studio-avatar-spawn-app.tsx": [
    [
      "const UPLOAD_UNCONFIRMED = 'We could not confirm the upload. You can go back to My companions.'\n" +
      "const ERASE_UNCONFIRMED = 'We could not confirm deletion. Please try again.'\n" +
      "const WAITING_STAGES = ['intake', 'masters', 'building']\n",
      "const UPLOAD_UNCONFIRMED = 'We could not confirm the upload. You can go back to My companions.'\n" +
      "const WAITING_STAGES = ['intake', 'masters', 'building']\n",
    ],
    [
      "  const pollGeneration = useRef(0)\n" +
      "  const listGeneration = useRef(0)\n" +
      "  const retiredJob = useRef<string | null>(null)\n",
      "  const pollGeneration = useRef(0)\n" +
      "  const retiredJob = useRef<string | null>(null)\n",
    ],
    [
      "    let live = true\n" +
      "    const generation = ++listGeneration.current\n" +
      "    const isCurrent = () => live && (!SPAWN_LIVE_ON || generation === listGeneration.current)\n" +
      "    if (client) client.listPacks().then(list => { if (isCurrent()) setEntries(list) }).catch(() => { if (isCurrent()) setError(TRY_AGAIN) })\n" +
      "    return () => { live = false }\n",
      "    let live = true\n" +
      "    if (client) client.listPacks().then(list => { if (live) setEntries(list) }).catch(() => { if (live) setError(TRY_AGAIN) })\n" +
      "    return () => { live = false }\n",
    ],
    [
      "\n" +
      "  const refresh = () => {\n" +
      "    if (!client) return\n" +
      "    const generation = ++listGeneration.current\n" +
      "    const isCurrent = () => !SPAWN_LIVE_ON || generation === listGeneration.current\n" +
      "    client.listPacks().then(list => { if (isCurrent()) setEntries(list) }).catch(() => { if (isCurrent()) setError(TRY_AGAIN) })\n" +
      "  }\n" +
      "  const discardPhoto = () => {\n",
      "\n" +
      "  const refresh = () => { if (client) client.listPacks().then(setEntries).catch(() => setError(TRY_AGAIN)) }\n" +
      "  const discardPhoto = () => {\n",
    ],
    [
      "          setConfirmingId(null)\n" +
      "          if (SPAWN_LIVE_ON) {\n" +
      "            run(async () => {\n" +
      "              listGeneration.current++\n" +
      "              const receipt = await client.deletePack(id)\n" +
      "              if (receipt.id !== id || receipt.erased !== true) throw new Error('spawn_erase_unconfirmed')\n" +
      "              const current = await client.listPacks({ confirmErased: id })\n" +
      "              if (current.some(entry => entry.id === id)) throw new Error('spawn_erase_unconfirmed')\n" +
      "              setEntries(current)\n" +
      "              setChosenId(chosen => chosen === id ? null : chosen)\n" +
      "              setNotice(deletedNotice(gone?.displayName ?? null))\n" +
      "            }, ERASE_UNCONFIRMED)\n" +
      "            return\n" +
      "          }\n" +
      "          client.deletePack(id).then(() => {\n",
      "          setConfirmingId(null)\n" +
      "          client.deletePack(id).then(() => {\n",
    ],
  ],
  "lib/server/avatar-pack-access.ts": [
    [
      "  userId: () => Promise<string | null>\n" +
      "  listGenerated?: (userId: string) => Promise<readonly string[] | null>\n" +
      "}\n",
      "  userId: () => Promise<string | null>\n" +
      "  listGenerated?: (userId: string) => Promise<readonly string[]>\n" +
      "}\n",
    ],
    [
      "  const companions = companionsFor(registry, userId)\n" +
      "  let generatedRead = false\n" +
      "  if (deps.listGenerated && companions.length < REGISTRY_MAX_ENTRIES) {\n",
      "  const companions = companionsFor(registry, userId)\n" +
      "  if (deps.listGenerated && companions.length < REGISTRY_MAX_ENTRIES) {\n",
    ],
    [
      "      let generatedCount = 0\n" +
      "      const generated = await deps.listGenerated(userId)\n" +
      "      generatedRead = Array.isArray(generated)\n" +
      "      for (const id of generated ?? []) {\n" +
      "        if (companions.length >= REGISTRY_MAX_ENTRIES) break\n",
      "      let generatedCount = 0\n" +
      "      for (const id of await deps.listGenerated(userId)) {\n" +
      "        if (companions.length >= REGISTRY_MAX_ENTRIES) break\n",
    ],
    [
      "  }\n" +
      "  const response = new Response(JSON.stringify({ companions }), { status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' } })\n" +
      "  if (generatedRead) response.headers.set('X-Avatar-Generated-Packs', 'current')\n" +
      "  return response\n" +
      "}\n",
      "  }\n" +
      "  return new Response(JSON.stringify({ companions }), { status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' } })\n" +
      "}\n",
    ],
  ],
  "lib/server/avatar-spawn-proxy.ts": [
    [
      "\n" +
      "export async function listGeneratedSpawnPacks(userId: string, deps: GeneratedPackDeps): Promise<string[] | null> {\n" +
      "  const payload = (await generatedPackRequest(userId, deps, '/v1/packs', { method: 'GET' })) as { packs?: unknown } | null\n" +
      "  if (!Array.isArray(payload?.packs) || payload.packs.length > MAX_GENERATED_PACKS) return null\n" +
      "\n",
      "\n" +
      "export async function listGeneratedSpawnPacks(userId: string, deps: GeneratedPackDeps): Promise<string[]> {\n" +
      "  const payload = (await generatedPackRequest(userId, deps, '/v1/packs', { method: 'GET' })) as { packs?: unknown } | null\n" +
      "  if (!Array.isArray(payload?.packs)) return []\n" +
      "\n",
    ],
    [
      "  for (const pack of payload.packs) {\n" +
      "    if (typeof pack?.packId !== 'string' || !PACK_ID_PATTERN.test(pack.packId)) return null\n" +
      "    ids.add(pack.packId)\n" +
      "  }\n",
      "  for (const pack of payload.packs) {\n" +
      "    if (ids.size >= MAX_GENERATED_PACKS) break\n" +
      "    if (typeof pack?.packId === 'string' && PACK_ID_PATTERN.test(pack.packId)) ids.add(pack.packId)\n" +
      "  }\n",
    ],
    [
      "}\n" +
      "\n" +
      "/** Like job erasure, pack erasure remains available to its owner after removal from the creation allowlist. */\n" +
      "export async function handleDeleteGeneratedPack(\n" +
      "  request: Request,\n" +
      "  packId: string,\n" +
      "  deps: SpawnProxyDeps & { isRegistered: (id: string) => boolean },\n" +
      "): Promise<Response> {\n" +
      "  if (!studioAvatarSpawnLiveServerOn(deps.env)) return refuse()\n" +
      "  if (request.method.toUpperCase() !== 'DELETE' || typeof packId !== 'string' || !PACK_ID_PATTERN.test(packId)) return refuse()\n" +
      "  const ownerId = await sessionUserId(deps)\n" +
      "  if (ownerId === null || deps.isRegistered(packId)) return refuse()\n" +
      "\n" +
      "  const config = resolveUpstreamConfig(deps.env)\n" +
      "  if (!config) return unavailable()\n" +
      "  try {\n" +
      "    const upstream = await deps.fetch(`${config.baseUrl}/v1/packs/${packId}`, {\n" +
      "      method: 'DELETE',\n" +
      "      headers: upstreamHeaders(config, ownerId),\n" +
      "      cache: 'no-store',\n" +
      "      redirect: 'error',\n" +
      "    })\n" +
      "    if (upstream.status === 404 || upstream.status === 401) return refuse()\n" +
      "    if (upstream.status !== 200) return unavailable()\n" +
      "    const receipt = (await upstream.json()) as { erased?: unknown; spawns?: unknown; packs?: unknown; files?: unknown } | null\n" +
      "    if (typeof receipt?.erased !== 'boolean' || ![receipt.spawns, receipt.packs, receipt.files].every(\n" +
      "      count => typeof count === 'number' && Number.isSafeInteger(count) && count >= 0,\n" +
      "    )) return unavailable()\n" +
      "    return jsonResponse({ id: packId, erased: receipt.erased }, 200)\n" +
      "  } catch {\n" +
      "    return unavailable()\n" +
      "  }\n" +
      "}\n",
      "}\n",
    ],
  ],
  "lib/studio-avatar-spawn-http.ts": [
    [
      "\n" +
      "  async listPacks({ confirmErased }: { confirmErased?: string } = {}): Promise<StoredCompanionEntry[]> {\n" +
      "    const local = this.localEntries()\n",
      "\n" +
      "  async listPacks(): Promise<StoredCompanionEntry[]> {\n" +
      "    const local = this.localEntries()\n",
    ],
    [
      "      })\n" +
      "      if (!res.ok && confirmErased !== undefined) throw new Error('spawn_erase_unconfirmed')\n" +
      "      if (res.ok) {\n" +
      "        const data = (await res.json()) as { companions?: unknown }\n" +
      "        if (confirmErased !== undefined) {\n" +
      "          if (res.headers.get('X-Avatar-Generated-Packs') !== 'current' || !Array.isArray(data?.companions) ||\n" +
      "              data.companions.some(entry => entry?.id === confirmErased)) throw new Error('spawn_erase_unconfirmed')\n" +
      "          this.forgetErased(confirmErased)\n" +
      "          byId.delete(confirmErased)\n" +
      "        }\n" +
      "        if (Array.isArray(data?.companions)) {\n",
      "      })\n" +
      "      if (res.ok) {\n" +
      "        const data = (await res.json()) as { companions?: unknown }\n" +
      "        if (Array.isArray(data?.companions)) {\n",
    ],
    [
      "      }\n" +
      "    } catch (error) {\n" +
      "      if (confirmErased !== undefined) throw error\n" +
      "      // Keep local entries when companions listing is unavailable.\n",
      "      }\n" +
      "    } catch {\n" +
      "      // Keep local entries when companions listing is unavailable.\n",
    ],
    [
      "\n" +
      "  private forgetErased(id: string, jobId = this.jobIdByPackId.get(id)): void {\n" +
      "    const entries = this.localEntries()\n" +
      "    const kept = entries.filter(entry => entry.id !== id && (jobId === undefined || this.jobIdByPackId.get(entry.id) !== jobId))\n" +
      "    if (kept.length !== entries.length) this.saveLocalEntries(kept)\n" +
      "    this.jobIdByPackId.delete(id)\n" +
      "    if (jobId !== undefined) this.readyJobs.delete(jobId)\n" +
      "  }\n" +
      "\n" +
      "  async deletePack(packIdOrJobId: string): Promise<EraseReceipt> {\n" +
      "    const pack = PACK_ID_PATTERN.test(packIdOrJobId)\n" +
      "    const path = (pack ? '/packs/' : '/') + encodeURIComponent(packIdOrJobId)\n" +
      "    const res = await this.fetchImpl(`${this.baseUrl}/api/avatar/spawn${path}`, { method: 'DELETE' })\n" +
      "    if (res.status === 404) return { id: packIdOrJobId, erased: false }\n" +
      "    if (!res.ok) throw new Error(`spawn_delete_failed_${res.status}`)\n" +
      "\n" +
      "    const data = (await res.json()) as { id?: unknown; erased?: unknown } | null\n" +
      "    const erased = data?.id === packIdOrJobId && data.erased === true\n" +
      "    if (erased && !pack) this.forgetErased(packIdOrJobId, packIdOrJobId)\n" +
      "    return { id: packIdOrJobId, erased }\n",
      "\n" +
      "  async deletePack(packIdOrJobId: string): Promise<EraseReceipt> {\n" +
      "    const targetId = this.jobIdByPackId.get(packIdOrJobId) ?? packIdOrJobId\n" +
      "    const res = await this.fetchImpl(`${this.baseUrl}/api/avatar/spawn/${encodeURIComponent(targetId)}`, {\n" +
      "      method: 'DELETE',\n" +
      "    })\n" +
      "    if (res.status === 404) {\n" +
      "      return { id: packIdOrJobId, erased: false }\n" +
      "    }\n" +
      "    if (!res.ok) throw new Error(`spawn_delete_failed_${res.status}`)\n" +
      "    const data = (await res.json()) as { erased?: unknown }\n" +
      "    const erased = Boolean(data?.erased)\n" +
      "    if (erased) {\n" +
      "      const entries = this.localEntries()\n" +
      "      const kept = entries.filter(e => e.id !== packIdOrJobId && this.jobIdByPackId.get(e.id) !== targetId)\n" +
      "      if (kept.length !== entries.length) this.saveLocalEntries(kept)\n" +
      "      this.jobIdByPackId.delete(packIdOrJobId)\n" +
      "      this.readyJobs.delete(targetId)\n" +
      "    }\n" +
      "    return { id: packIdOrJobId, erased }\n",
    ],
  ],
  "lib/studio-avatar-spawn.ts": [
    [
      "  /** The owner's packs (spec section 4: visible only in that user's picker). */\n" +
      "  listPacks(options?: { confirmErased?: string }): Promise<StoredCompanionEntry[]>\n" +
      "  /** DELETE /v1/spawns/{id}: erases the pack and its previews; the receipt says whether there was one. */\n",
      "  /** The owner's packs (spec section 4: visible only in that user's picker). */\n" +
      "  listPacks(): Promise<StoredCompanionEntry[]>\n" +
      "  /** DELETE /v1/spawns/{id}: erases the pack and its previews; the receipt says whether there was one. */\n",
    ],
  ],
}

const PACKS_REVERSE_HUNKS = {
  "app/api/avatar/companions/route.ts": [
    [
      "import { handleCompanions } from '@/lib/server/avatar-pack-access'\n" +
      "import { listGeneratedSpawnPacks } from '@/lib/server/avatar-spawn-proxy'\n" +
      "\n",
      "import { handleCompanions } from '@/lib/server/avatar-pack-access'\n" +
      "\n",
    ],
    [
      "    },\n" +
      "    listGenerated: userId => listGeneratedSpawnPacks(userId, { env: process.env, fetch: globalThis.fetch }),\n" +
      "  })\n",
      "    },\n" +
      "  })\n",
    ],
  ],
  "app/api/avatar/pack/[packId]/[...path]/route.ts": [
    [
      "import { mintPackLink, selectMinter } from '@/lib/server/avatar-pack-link'\n" +
      "import { mintGeneratedSpawnPack } from '@/lib/server/avatar-spawn-proxy'\n" +
      "\n",
      "import { mintPackLink, selectMinter } from '@/lib/server/avatar-pack-link'\n" +
      "\n",
    ],
    [
      "    },\n" +
      "    mintGenerated: (userId, id, file) => mintGeneratedSpawnPack(userId, id, file, { env: process.env, fetch: globalThis.fetch }),\n" +
      "    // Explicit Step A registry entries stay with the existing signer.\n" +
      "    minter: env => {\n",
      "    },\n" +
      "    // The route asks mintPackLink(owner, packId, path) for the link; in Step B the inside of that module becomes one call to the spawn service and this route does not change.\n" +
      "    minter: env => {\n",
    ],
  ],
  "lib/server/avatar-pack-access.ts": [
    [
      "  userId: () => Promise<string | null>\n" +
      "  listGenerated?: (userId: string) => Promise<readonly string[]>\n" +
      "}\n",
      "  userId: () => Promise<string | null>\n" +
      "}\n",
    ],
    [
      "  minter: PackLinkMinter | ((env: Env) => PackLinkMinter)\n" +
      "  mintGenerated?: (userId: string, packId: string, path: string) => Promise<{ url: string; expiresAt: number } | null>\n" +
      "}\n",
      "  minter: PackLinkMinter | ((env: Env) => PackLinkMinter)\n" +
      "}\n",
    ],
    [
      "const SIGN_PREFIX = '/storage/v1/object/sign/'\n" +
      "const GENERATED_SIGN_PREFIX = SIGN_PREFIX + 'avatar-packs/'\n" +
      "const GENERATED_LINK_TTL_MS = 300_000\n" +
      "/** The dev stand-in's whole link: Maya's committed pack under public/, this same origin. */\n",
      "const SIGN_PREFIX = '/storage/v1/object/sign/'\n" +
      "/** The dev stand-in's whole link: Maya's committed pack under public/, this same origin. */\n",
    ],
    [
      " *  Anything else (another origin or scheme or port, a lookalike host, another pack or file, a path on this site outside (b), a protocol-relative link, an unset or unusable NEXT_PUBLIC_SUPABASE_URL) is null, which is the one 404. */\n" +
      "function redirectTarget(link: unknown, env: Env, packId: string, path: string, generated = false): string | null {\n" +
      "  if (typeof link !== 'string' || link.length === 0 || link.length > 2048 || !/^[\\x21-\\x7e]+$/.test(link)) return null\n" +
      "  if (!link.startsWith('https://')) return !generated && devStandInOn(env) && link === `${DEV_STAND_IN_PATH}${path}` ? link : null\n" +
      "  const origin = storageOrigin(env)\n",
      " *  Anything else (another origin or scheme or port, a lookalike host, another pack or file, a path on this site outside (b), a protocol-relative link, an unset or unusable NEXT_PUBLIC_SUPABASE_URL) is null, which is the one 404. */\n" +
      "function redirectTarget(link: unknown, env: Env, packId: string, path: string): string | null {\n" +
      "  if (typeof link !== 'string' || link.length === 0 || link.length > 2048 || !/^[\\x21-\\x7e]+$/.test(link)) return null\n" +
      "  if (!link.startsWith('https://')) return devStandInOn(env) && link === `${DEV_STAND_IN_PATH}${path}` ? link : null\n" +
      "  const origin = storageOrigin(env)\n",
    ],
    [
      "  if (rawPath !== parsed.pathname || rawPath.includes('%') || rawPath.includes('//') || rawPath.includes('..')) return null\n" +
      "  if (generated) {\n" +
      "    const tokens = parsed.searchParams.getAll('token')\n" +
      "    if (rawPath !== `${GENERATED_SIGN_PREFIX}${packId}/${path}` || tokens.length !== 1 || !tokens[0]) return null\n" +
      "  } else if (!rawPath.startsWith(SIGN_PREFIX) || !rawPath.endsWith(`/${packId}/${path}`)) return null\n" +
      "  return link\n",
      "  if (rawPath !== parsed.pathname || rawPath.includes('%') || rawPath.includes('//') || rawPath.includes('..')) return null\n" +
      "  if (!rawPath.startsWith(SIGN_PREFIX) || !rawPath.endsWith(`/${packId}/${path}`)) return null\n" +
      "  return link\n",
    ],
    [
      "  if (userId === null) return refuse()\n" +
      "  const registry = registryFromEnv(deps.env)\n" +
      "  const companions = companionsFor(registry, userId)\n" +
      "  if (deps.listGenerated && companions.length < REGISTRY_MAX_ENTRIES) {\n" +
      "    try {\n" +
      "      const known = new Set(registry.map(entry => entry.id))\n" +
      "      let generatedCount = 0\n" +
      "      for (const id of await deps.listGenerated(userId)) {\n" +
      "        if (companions.length >= REGISTRY_MAX_ENTRIES) break\n" +
      "        if (typeof id !== 'string' || !PACK_ID_PATTERN.test(id) || known.has(id)) continue\n" +
      "        known.add(id)\n" +
      "        generatedCount++\n" +
      "        const displayName = generatedCount === 1 ? 'My avatar' : `My avatar ${generatedCount}`\n" +
      "        companions.push({ id, displayName, packBaseUrl: `${PACK_ROUTE_BASE}/${id}` })\n" +
      "      }\n" +
      "    } catch {\n" +
      "      // The owner's registered Step A companions remain available when Spawn is down.\n" +
      "    }\n" +
      "  }\n" +
      "  return new Response(JSON.stringify({ companions }), { status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' } })\n",
      "  if (userId === null) return refuse()\n" +
      "  const companions = companionsFor(registryFromEnv(deps.env), userId)\n" +
      "  return new Response(JSON.stringify({ companions }), { status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' } })\n",
    ],
    [
      "  const entry = registryFromEnv(deps.env).find(candidate => candidate.id === packId)\n" +
      "  if (!entry) {\n" +
      "    if (!deps.mintGenerated) return refuse()\n" +
      "    try {\n" +
      "      const minted = await deps.mintGenerated(userId, packId, path)\n" +
      "      const now = Date.now()\n" +
      "      if (!minted || !Number.isFinite(minted.expiresAt) || minted.expiresAt <= now || minted.expiresAt > now + GENERATED_LINK_TTL_MS) return refuse()\n" +
      "      const link = redirectTarget(minted.url, deps.env, packId, path, true)\n" +
      "      if (link === null) return refuse()\n" +
      "      return new Response(null, { status: 302, headers: { Location: link, 'Cache-Control': 'private, no-store', Vary: 'Cookie', 'Referrer-Policy': 'no-referrer' } })\n" +
      "    } catch {\n" +
      "      return refuse()\n" +
      "    }\n" +
      "  }\n" +
      "  if (entry.erased || entry.owner.userId !== userId) return refuse()\n" +
      "  const ttlSeconds = linkTtl(deps.env)\n",
      "  const entry = registryFromEnv(deps.env).find(candidate => candidate.id === packId)\n" +
      "  if (!entry || entry.erased || entry.owner.userId !== userId) return refuse()\n" +
      "  const ttlSeconds = linkTtl(deps.env)\n",
    ],
  ],
  "lib/server/avatar-spawn-proxy.ts": [
    [
      "const ALLOWED_USER_ID_PATTERN = /^[A-Za-z0-9_.@:-]{1,200}$/\n" +
      "const MAX_GENERATED_PACKS = 20\n" +
      "\n",
      "const ALLOWED_USER_ID_PATTERN = /^[A-Za-z0-9_.@:-]{1,200}$/\n" +
      "\n",
    ],
    [
      "\n" +
      "function isAllowedSpawnUser(env: Env, userId: string): boolean {\n" +
      "  const allowed = parseAllowedUsers(env[SPAWN_ALLOWED_USERS_VAR])\n" +
      "  return allowed.size === 1 && allowed.has(userId) && IDENTIFIER_PATTERN.test(userId)\n" +
      "}\n" +
      "\n" +
      "export function studioGeneratedAvatarPacksOn(env: Env): boolean {\n" +
      "  return studioAvatarSpawnLiveServerOn(env)\n" +
      "    && env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true'\n" +
      "    && env.NEXT_PUBLIC_STUDIO_MY_COMPANIONS === 'true'\n" +
      "    && env.NEXT_PUBLIC_STUDIO_AVATAR_SPAWN === 'true'\n" +
      "    && env.NEXT_PUBLIC_STUDIO_AVATAR_SPAWN_LIVE === 'true'\n" +
      "}\n" +
      "\n" +
      "export function resolveUpstreamConfig(env: Env): UpstreamConfig | null {\n",
      "\n" +
      "export function resolveUpstreamConfig(env: Env): UpstreamConfig | null {\n",
    ],
    [
      "\n" +
      "type GeneratedPackDeps = Pick<SpawnProxyDeps, 'env' | 'fetch'>\n" +
      "\n" +
      "async function generatedPackRequest(\n" +
      "  userId: string,\n" +
      "  deps: GeneratedPackDeps,\n" +
      "  path: string,\n" +
      "  init: { method: 'GET' | 'POST'; body?: string },\n" +
      "): Promise<unknown> {\n" +
      "  if (!studioGeneratedAvatarPacksOn(deps.env) || !isAllowedSpawnUser(deps.env, userId)) return null\n" +
      "  const config = resolveUpstreamConfig(deps.env)\n" +
      "  if (!config) return null\n" +
      "\n" +
      "  try {\n" +
      "    const response = await deps.fetch(config.baseUrl + path, {\n" +
      "      ...init,\n" +
      "      headers: { ...upstreamHeaders(config, userId), ...(init.body === undefined ? {} : { 'Content-Type': 'application/json' }) },\n" +
      "      cache: 'no-store',\n" +
      "      redirect: 'error',\n" +
      "      signal: AbortSignal.timeout(3000),\n" +
      "    })\n" +
      "    return response.ok ? await response.json() : null\n" +
      "  } catch {\n" +
      "    return null\n" +
      "  }\n" +
      "}\n" +
      "\n" +
      "export async function listGeneratedSpawnPacks(userId: string, deps: GeneratedPackDeps): Promise<string[]> {\n" +
      "  const payload = (await generatedPackRequest(userId, deps, '/v1/packs', { method: 'GET' })) as { packs?: unknown } | null\n" +
      "  if (!Array.isArray(payload?.packs)) return []\n" +
      "\n" +
      "  const ids = new Set<string>()\n" +
      "  for (const pack of payload.packs) {\n" +
      "    if (ids.size >= MAX_GENERATED_PACKS) break\n" +
      "    if (typeof pack?.packId === 'string' && PACK_ID_PATTERN.test(pack.packId)) ids.add(pack.packId)\n" +
      "  }\n" +
      "  return [...ids]\n" +
      "}\n" +
      "\n" +
      "export async function mintGeneratedSpawnPack(\n" +
      "  userId: string,\n" +
      "  packId: string,\n" +
      "  path: string,\n" +
      "  deps: GeneratedPackDeps,\n" +
      "): Promise<{ url: string; expiresAt: number } | null> {\n" +
      "  if (!PACK_ID_PATTERN.test(packId)) return null\n" +
      "  const payload = (await generatedPackRequest(userId, deps, `/v1/packs/${packId}/mint`, {\n" +
      "    method: 'POST',\n" +
      "    body: JSON.stringify({ path }),\n" +
      "  })) as { url?: unknown; expiresAt?: unknown } | null\n" +
      "  if (typeof payload?.url !== 'string' || typeof payload.expiresAt !== 'string' || !TZ_ISO_PATTERN.test(payload.expiresAt)) return null\n" +
      "  const expiresAt = Date.parse(payload.expiresAt)\n" +
      "  return Number.isFinite(expiresAt) ? { url: payload.url, expiresAt } : null\n" +
      "}\n" +
      "\n" +
      "async function sessionUserId(deps: SpawnProxyDeps): Promise<string | null> {\n",
      "\n" +
      "async function sessionUserId(deps: SpawnProxyDeps): Promise<string | null> {\n",
    ],
    [
      "  if (userId === null) return refuse()\n" +
      "  if (!isAllowedSpawnUser(deps.env, userId)) return refuse()\n" +
      "\n",
      "  if (userId === null) return refuse()\n" +
      "  const allowed = parseAllowedUsers(deps.env[SPAWN_ALLOWED_USERS_VAR])\n" +
      "  if (!allowed.has(userId)) return refuse()\n" +
      "\n",
    ],
    [
      "  if (userId === null) return refuse()\n" +
      "  if (!isAllowedSpawnUser(deps.env, userId)) return refuse()\n" +
      "  if (typeof jobId !== 'string' || !JOB_ID_PATTERN.test(jobId)) return refuse()\n",
      "  if (userId === null) return refuse()\n" +
      "  const allowed = parseAllowedUsers(deps.env[SPAWN_ALLOWED_USERS_VAR])\n" +
      "  if (!allowed.has(userId)) return refuse()\n" +
      "  if (typeof jobId !== 'string' || !JOB_ID_PATTERN.test(jobId)) return refuse()\n",
    ],
    [
      "  if (userId === null) return refuse()\n" +
      "  if (!isAllowedSpawnUser(deps.env, userId)) return refuse()\n" +
      "  if (typeof jobId !== 'string' || !JOB_ID_PATTERN.test(jobId)) return refuse()\n",
      "  if (userId === null) return refuse()\n" +
      "  const allowed = parseAllowedUsers(deps.env[SPAWN_ALLOWED_USERS_VAR])\n" +
      "  if (!allowed.has(userId)) return refuse()\n" +
      "  if (typeof jobId !== 'string' || !JOB_ID_PATTERN.test(jobId)) return refuse()\n",
    ],
    [
      "  if (userId === null) return refuse()\n" +
      "  if (!isAllowedSpawnUser(deps.env, userId)) return refuse()\n" +
      "  if (typeof jobId !== 'string' || !JOB_ID_PATTERN.test(jobId)) return refuse()\n",
      "  if (userId === null) return refuse()\n" +
      "  const allowed = parseAllowedUsers(deps.env[SPAWN_ALLOWED_USERS_VAR])\n" +
      "  if (!allowed.has(userId)) return refuse()\n" +
      "  if (typeof jobId !== 'string' || !JOB_ID_PATTERN.test(jobId)) return refuse()\n",
    ],
  ],
}

const CANCEL_REVERSE_HUNKS = {
  "components/studio-avatar-spawn/steps.tsx": [
    [
      "\n" +
      "export function UploadStep({ previewUrl, hasFile, onFile, onContinue, onCancel, busy, live = false, submissionUnconfirmed = false }: { previewUrl: string | null; hasFile: boolean; onFile: (file: File) => void; onContinue: () => void; onCancel: () => void; busy?: boolean; live?: boolean; submissionUnconfirmed?: boolean }) {\n" +
      "  return (\n",
      "\n" +
      "export function UploadStep({ previewUrl, hasFile, onFile, onContinue, onCancel, busy }: { previewUrl: string | null; hasFile: boolean; onFile: (file: File) => void; onContinue: () => void; onCancel: () => void; busy?: boolean }) {\n" +
      "  return (\n",
    ],
    [
      "      <h2 id=\"sas-upload-title\">Add a photo</h2>\n" +
      "      <p className=\"sas-note\" data-sas-part=\"privacy\">{live ? 'Choose Make my avatar to send your photo for creation.' : 'Your photo stays in this tab. It is not saved, logged or sent anywhere.'}</p>\n" +
      "      <div className=\"sas-field\">\n" +
      "        <label htmlFor=\"sas-photo\">A clear photo of your own face</label>\n" +
      "        <input id=\"sas-photo\" type=\"file\" accept={live ? 'image/jpeg,image/png,image/webp' : 'image/jpeg,image/png,image/heic,image/heif'} disabled={submissionUnconfirmed} onChange={event => { const file = event.target.files?.[0]; if (file) onFile(file) }} />\n" +
      "      </div>\n",
      "      <h2 id=\"sas-upload-title\">Add a photo</h2>\n" +
      "      <p className=\"sas-note\" data-sas-part=\"privacy\">Your photo stays in this tab. It is not saved, logged or sent anywhere.</p>\n" +
      "      <div className=\"sas-field\">\n" +
      "        <label htmlFor=\"sas-photo\">A clear photo of your own face</label>\n" +
      "        <input id=\"sas-photo\" type=\"file\" accept=\"image/jpeg,image/png,image/heic,image/heif\" onChange={event => { const file = event.target.files?.[0]; if (file) onFile(file) }} />\n" +
      "      </div>\n",
    ],
    [
      "      <div className=\"sas-actions\">\n" +
      "        <button type=\"button\" className=\"sas-primary\" disabled={!hasFile || !!busy || submissionUnconfirmed} onClick={onContinue}>Make my avatar</button>\n" +
      "        <button type=\"button\" className=\"sas-secondary\" disabled={submissionUnconfirmed} onClick={onCancel}>Cancel</button>\n" +
      "      </div>\n",
      "      <div className=\"sas-actions\">\n" +
      "        <button type=\"button\" className=\"sas-primary\" disabled={!hasFile || !!busy} onClick={onContinue}>Make my avatar</button>\n" +
      "        <button type=\"button\" className=\"sas-secondary\" onClick={onCancel}>Cancel</button>\n" +
      "      </div>\n",
    ],
    [
      "\n" +
      "export function ProgressStep({ job, onCancel, busy }: { job: Pick<SpawnJob, 'stage' | 'progress'>; onCancel?: () => void; busy?: boolean }) {\n" +
      "  const at = WAITING.indexOf(job.stage as SpawnStage)\n",
      "\n" +
      "export function ProgressStep({ job }: { job: Pick<SpawnJob, 'stage' | 'progress'> }) {\n" +
      "  const at = WAITING.indexOf(job.stage as SpawnStage)\n",
    ],
    [
      "      </ol>\n" +
      "      {onCancel ? <button type=\"button\" className=\"sas-secondary\" disabled={busy} onClick={onCancel}>Cancel</button> : null}\n" +
      "    </section>\n",
      "      </ol>\n" +
      "    </section>\n",
    ],
    [
      "\n" +
      "export function MastersStep({ candidates, selectedId, onSelect, onPick, busy, live = false, onCancel }: { candidates: readonly SpawnCandidate[]; selectedId: string | null; onSelect: (id: string) => void; onPick: () => void; busy?: boolean; live?: boolean; onCancel?: () => void }) {\n" +
      "  return (\n",
      "\n" +
      "export function MastersStep({ candidates, selectedId, onSelect, onPick, busy }: { candidates: readonly SpawnCandidate[]; selectedId: string | null; onSelect: (id: string) => void; onPick: () => void; busy?: boolean }) {\n" +
      "  return (\n",
    ],
    [
      "      <h2 id=\"sas-pick-title\">Choose your look</h2>\n" +
      "      {!live ? <p className=\"sas-note\" data-sas-part=\"placeholder-looks\">These four looks are placeholders from our existing cast. The real service will draw them from your photo.</p> : null}\n" +
      "      <fieldset className=\"sas-picks\">\n",
      "      <h2 id=\"sas-pick-title\">Choose your look</h2>\n" +
      "      <p className=\"sas-note\" data-sas-part=\"placeholder-looks\">These four looks are placeholders from our existing cast. The real service will draw them from your photo.</p>\n" +
      "      <fieldset className=\"sas-picks\">\n",
    ],
    [
      "      </fieldset>\n" +
      "      {!live ? <p className=\"sas-note\">When you pick, your photo is let go of for good.</p> : null}\n" +
      "      <div className=\"sas-actions\">\n" +
      "        <button type=\"button\" className=\"sas-primary\" disabled={selectedId === null || !!busy} onClick={onPick}>That&apos;s me</button>\n" +
      "        {onCancel ? <button type=\"button\" className=\"sas-secondary\" disabled={busy} onClick={onCancel}>Cancel</button> : null}\n" +
      "      </div>\n",
      "      </fieldset>\n" +
      "      <p className=\"sas-note\">When you pick, your photo is let go of for good.</p>\n" +
      "      <div className=\"sas-actions\">\n" +
      "        <button type=\"button\" className=\"sas-primary\" disabled={selectedId === null || !!busy} onClick={onPick}>That&apos;s me</button>\n" +
      "      </div>\n",
    ],
  ],
  "components/studio-avatar-spawn/studio-avatar-spawn-app.tsx": [
    [
      "const TRY_AGAIN = 'Something went wrong. Please try again.'\n" +
      "const CANCEL_UNCONFIRMED = 'We could not confirm cancellation. Please try again.'\n" +
      "const UPLOAD_UNCONFIRMED = 'We could not confirm the upload. You can go back to My companions.'\n" +
      "const WAITING_STAGES = ['intake', 'masters', 'building']\n",
      "const TRY_AGAIN = 'Something went wrong. Please try again.'\n" +
      "const WAITING_STAGES = ['intake', 'masters', 'building']\n",
    ],
    [
      "  const [busy, setBusy] = useState(false)\n" +
      "  const [submissionUnconfirmed, setSubmissionUnconfirmed] = useState(false)\n" +
      "  const liveMutation = useRef(false)\n" +
      "  const photoSubmitted = useRef(false)\n" +
      "  const pollGeneration = useRef(0)\n" +
      "  const retiredJob = useRef<string | null>(null)\n" +
      "  const holdRef = useRef<PhotoHold | null>(null)\n",
      "  const [busy, setBusy] = useState(false)\n" +
      "  const holdRef = useRef<PhotoHold | null>(null)\n",
    ],
    [
      "    const timer = setInterval(() => {\n" +
      "      if (retiredJob.current === jobId || liveMutation.current) return\n" +
      "      const generation = pollGeneration.current\n" +
      "      const isCurrent = () => live && retiredJob.current !== jobId && pollGeneration.current === generation\n" +
      "      client.getJob(jobId).then(next => {\n" +
      "        if (!isCurrent() || !next) return\n" +
      "        if (next.stage === 'refused') { hold().discard(); setPreviewUrl(null); setHasFile(false) }\n" +
      "        setJob(next)\n" +
      "      }).catch(() => { if (isCurrent()) { if (SPAWN_LIVE_ON) { hold().discard(); setPreviewUrl(null); setHasFile(false); clearInterval(timer) } setError(TRY_AGAIN) } }) // AV-B3\n" +
      "    }, SPAWN_LIVE_ON ? 3000 : 400) // AV-B3\n",
      "    const timer = setInterval(() => {\n" +
      "      client.getJob(jobId).then(next => {\n" +
      "        if (!live || !next) return\n" +
      "        if (next.stage === 'refused') { hold().discard(); setPreviewUrl(null); setHasFile(false) }\n" +
      "        setJob(next)\n" +
      "      }).catch(() => { if (live) { if (SPAWN_LIVE_ON) { hold().discard(); setPreviewUrl(null); setHasFile(false); clearInterval(timer) } setError(TRY_AGAIN) } }) // AV-B3\n" +
      "    }, SPAWN_LIVE_ON ? 3000 : 400) // AV-B3\n",
    ],
    [
      "  const refresh = () => { if (client) client.listPacks().then(setEntries).catch(() => setError(TRY_AGAIN)) }\n" +
      "  const discardPhoto = () => {\n" +
      "    hold().discard()\n" +
      "    setPreviewUrl(null)\n" +
      "    setHasFile(false)\n" +
      "  }\n" +
      "  const reset = () => {\n" +
      "    if (SPAWN_LIVE_ON && job) retiredJob.current = job.id\n" +
      "    discardPhoto()\n" +
      "    photoSubmitted.current = false\n" +
      "    setSubmissionUnconfirmed(false)\n" +
      "    setJob(null); setTicked([]); setSelectedId(null); setName(''); setError(null); setBusy(false); setMode('list')\n" +
      "  }\n" +
      "  const run = (task: () => Promise<void>, errorMessage = TRY_AGAIN) => {\n" +
      "    if (SPAWN_LIVE_ON) {\n" +
      "      if (liveMutation.current) return\n" +
      "      liveMutation.current = true\n" +
      "      pollGeneration.current++\n" +
      "    }\n" +
      "    setBusy(true)\n" +
      "    setError(null)\n" +
      "    task().catch(() => setError(errorMessage)).finally(() => {\n" +
      "      liveMutation.current = false\n" +
      "      setBusy(false)\n" +
      "    })\n" +
      "  }\n" +
      "  const submit = (currentJob: SpawnJob) => {\n" +
      "    const photo = hold().current()\n" +
      "    if (!photo || !client || photoSubmitted.current) return\n" +
      "    run(async () => {\n" +
      "      if (SPAWN_LIVE_ON) {\n" +
      "        photoSubmitted.current = true\n" +
      "        setSubmissionUnconfirmed(true)\n" +
      "      }\n" +
      "      try {\n" +
      "        const next = await client.submitPhoto(currentJob.id, photo)\n" +
      "        setSubmissionUnconfirmed(false)\n" +
      "        setJob(next)\n" +
      "      } catch (error) {\n" +
      "        if (SPAWN_LIVE_ON && error instanceof Error && /^spawn_create_failed_(409|413|422)$/.test(error.message)) {\n" +
      "          reset()\n" +
      "          setNotice(error.message === 'spawn_create_failed_409'\n" +
      "            ? 'An avatar is already in progress. Finish that creation before starting another.'\n" +
      "            : 'The upload was declined. Start again with a JPEG, PNG or WebP photo up to 10 MB.')\n" +
      "          return\n" +
      "        }\n" +
      "        if (SPAWN_LIVE_ON) discardPhoto()\n" +
      "        throw error\n" +
      "      }\n" +
      "    }, SPAWN_LIVE_ON ? UPLOAD_UNCONFIRMED : TRY_AGAIN)\n" +
      "  }\n" +
      "  const cancelAction = (currentJob: SpawnJob) => {\n" +
      "    if (!SPAWN_LIVE_ON || !client?.cancelJob) return undefined\n" +
      "    const cancel = client.cancelJob.bind(client)\n" +
      "    return () => {\n" +
      "      if (retiredJob.current === currentJob.id) return\n" +
      "      run(async () => {\n" +
      "        discardPhoto()\n" +
      "        if (!await cancel(currentJob.id)) throw new Error('cancel_unconfirmed')\n" +
      "        reset()\n" +
      "        setNotice('Creation cancelled.')\n" +
      "      }, CANCEL_UNCONFIRMED)\n" +
      "    }\n" +
      "  }\n" +
      "\n",
      "  const refresh = () => { if (client) client.listPacks().then(setEntries).catch(() => setError(TRY_AGAIN)) }\n" +
      "  const reset = () => {\n" +
      "    hold().discard()\n" +
      "    setPreviewUrl(null); setHasFile(false); setJob(null); setTicked([]); setSelectedId(null); setName(''); setError(null); setBusy(false); setMode('list')\n" +
      "  }\n" +
      "  const run = (task: () => Promise<void>) => { setBusy(true); setError(null); task().catch(() => setError(TRY_AGAIN)).finally(() => setBusy(false)) }\n" +
      "\n",
    ],
    [
      "              <button type=\"button\" className=\"sas-primary\" disabled={!all || !!busy} onClick={() => { const consent = buildConsentRecord(ticked, Date.now(), CONSENT_VERSION_LIVE); if (!consent || !client) return; run(async () => { setJob(await client.createJob(consent)); setMode('flow') }) }}>Continue</button> {/* AV-B3 */}\n" +
      "              <button type=\"button\" className=\"sas-secondary\" disabled={busy} onClick={() => { if (!liveMutation.current && !photoSubmitted.current) reset() }}>Cancel</button> {/* AV-B3 */}\n" +
      "            </div> {/* AV-B3 */}\n",
      "              <button type=\"button\" className=\"sas-primary\" disabled={!all || !!busy} onClick={() => { const consent = buildConsentRecord(ticked, Date.now(), CONSENT_VERSION_LIVE); if (!consent || !client) return; run(async () => { setJob(await client.createJob(consent)); setMode('flow') }) }}>Continue</button> {/* AV-B3 */}\n" +
      "              <button type=\"button\" className=\"sas-secondary\" onClick={reset}>Cancel</button> {/* AV-B3 */}\n" +
      "            </div> {/* AV-B3 */}\n",
    ],
    [
      "            onFile={file => {\n" +
      "              if (SPAWN_LIVE_ON) {\n" +
      "                if (liveMutation.current || photoSubmitted.current) return\n" +
      "                if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type.toLowerCase()) || !file.size || file.size > 10 * 1024 * 1024) {\n" +
      "                  discardPhoto()\n" +
      "                  setError('Choose a JPEG, PNG or WebP photo up to 10 MB.')\n" +
      "                  return\n" +
      "                }\n" +
      "                setError(null)\n" +
      "              }\n" +
      "              setPreviewUrl(hold().hold(file))\n" +
      "              setHasFile(true)\n" +
      "            }}\n" +
      "            live={SPAWN_LIVE_ON}\n" +
      "            submissionUnconfirmed={submissionUnconfirmed}\n" +
      "            onCancel={() => { if (!liveMutation.current && !photoSubmitted.current) reset() }}\n" +
      "            onContinue={() => submit(job)}\n" +
      "          />\n",
      "            onFile={file => { setPreviewUrl(hold().hold(file)); setHasFile(true) }}\n" +
      "            onCancel={reset}\n" +
      "            onContinue={() => { const photo = hold().current(); if (!photo || !client) return; run(async () => { setJob(await client.submitPhoto(job.id, photo)) }) }}\n" +
      "          />\n",
    ],
    [
      "      }\n" +
      "      if (view === 'progress') return <ProgressStep job={job} onCancel={cancelAction(job)} busy={busy} />\n" +
      "      if (view === 'pick') {\n",
      "      }\n" +
      "      if (view === 'progress') return <ProgressStep job={job} />\n" +
      "      if (view === 'pick') {\n",
    ],
    [
      "            busy={busy}\n" +
      "            live={SPAWN_LIVE_ON}\n" +
      "            onCancel={cancelAction(job)}\n" +
      "            onSelect={setSelectedId}\n" +
      "            onPick={() => {\n" +
      "              if (!selectedId || !client || liveMutation.current || retiredJob.current === job.id) return\n" +
      "              setPreviewUrl(null); setHasFile(false)\n" +
      "              run(async () => { setJob(await pickAndDiscard(client, hold(), job.id, selectedId)) })\n" +
      "            }}\n" +
      "          />\n",
      "            busy={busy}\n" +
      "            onSelect={setSelectedId}\n" +
      "            onPick={() => { if (!selectedId || !client) return; setPreviewUrl(null); setHasFile(false); run(async () => { setJob(await pickAndDiscard(client, hold(), job.id, selectedId)) }) }}\n" +
      "          />\n",
    ],
  ],
  "lib/studio-avatar-spawn-http.ts": [
    [
      "\n" +
      "  async cancelJob(jobId: string): Promise<boolean> {\n" +
      "    const res = await this.fetchImpl(`${this.baseUrl}/api/avatar/spawn/${encodeURIComponent(jobId)}/cancel`, {\n",
      "\n" +
      "  async cancelJob(jobId: string): Promise<SpawnJob | null> {\n" +
      "    const res = await this.fetchImpl(`${this.baseUrl}/api/avatar/spawn/${encodeURIComponent(jobId)}/cancel`, {\n",
    ],
    [
      "    })\n" +
      "    if (res.status === 404) return false\n" +
      "    if (!res.ok) throw new Error(`spawn_cancel_failed_${res.status}`)\n" +
      "    try {\n" +
      "      const receipt = (await res.json()) as { id?: unknown; status?: unknown; failure?: { code?: unknown } } | null\n" +
      "      return receipt?.id === jobId && receipt.status === 'failed' && receipt.failure?.code === 'cancelled'\n" +
      "    } catch {\n" +
      "      return false\n" +
      "    }\n",
      "    })\n" +
      "    if (res.status === 404) return null\n" +
      "    if (!res.ok) throw new Error(`spawn_cancel_failed_${res.status}`)\n" +
      "    try {\n" +
      "      return mapProxyStatusToSpawnJob(await res.json())\n" +
      "    } catch {\n" +
      "      return null\n" +
      "    }\n",
    ],
  ],
  "lib/studio-avatar-spawn.ts": [
    [
      "  pickMaster(jobId: string, candidateId: string): Promise<SpawnJob>\n" +
      "  /** True only when the live service confirms cancellation of this job. */\n" +
      "  cancelJob?(jobId: string): Promise<boolean>\n" +
      "  /** The owner's packs (spec section 4: visible only in that user's picker). */\n",
      "  pickMaster(jobId: string, candidateId: string): Promise<SpawnJob>\n" +
      "  /** The owner's packs (spec section 4: visible only in that user's picker). */\n",
    ],
  ],
}

const REVERSE_HUNKS = {
  'scripts/test-studio-avatar-spawn.mjs': [
    [
      "  ['photo: the page reads it with a FileReader', APP, 'setPreviewUrl(hold().hold(file))', 'new FileReader().readAsDataURL(file); setPreviewUrl(hold().hold(file))', 'leaks'],\n",
      "  ['photo: the page reads it with a FileReader', APP, 'onFile={file => { setPreviewUrl(hold().hold(file)); setHasFile(true) }}', 'onFile={file => { new FileReader().readAsDataURL(file); setPreviewUrl(hold().hold(file)); setHasFile(true) }}', 'leaks'],\n",
    ],
    [
      "  ['photo kept: cancel keeps it', APP, '    discardPhoto()\\n    photoSubmitted.current = false', '    photoSubmitted.current = false', 'container'],\n",
      "  ['photo kept: cancel keeps it', APP, '  const reset = () => {\\n    hold().discard()\\n', '  const reset = () => {\\n', 'container'],\n",
    ],
    [
      "// Restore the mock route in reverse order. The creation gate changed the owner-list marker.\nimport { readFileSync as readOriginal } from 'node:fs'\nimport { stripAvatarSpawnLive } from './studio-avatar-spawn-live-strip.mjs'\nconst read = rel => {\n  const file = path.join(root, rel)\n  if (rel !== PAGE) return fs.readFileSync(file, 'utf8')\n  return stripMyCompanions(rel, stripAvatarSpawnLive(rel, readOriginal(file, 'utf8')))\n}\n",
      "const read = rel => fs.readFileSync(path.join(root, rel), 'utf8')\n",
    ],
  ],
  'app/(app)/studio/companions/page.tsx': [
    [
      "  // MY-COMPANIONS: The owner list remains the landing view. Live creation has a separate entry from that list.\n",
      "  // MY-COMPANIONS (NEXT_PUBLIC_STUDIO_MY_COMPANIONS): the owner's own companions, list only. It wins over the upload mock even when that flag is on too: until Step B's real client there is nothing real to upload to.\n",
    ],
    [
      "import { useAvatarCreationAccess } from \"@/components/studio-avatar-spawn/creation-access-context\"\n",
      '',
    ],
    [
      "  const canCreate = useAvatarCreationAccess()\n" +
      "  if (process.env.NEXT_PUBLIC_STUDIO_AVATAR_SPAWN_LIVE === \"true\" && !canCreate) notFound()\n",
      '',
    ],
  ],
  'components/studio-avatar-spawn/my-companions-page.tsx': [
    [
      "// load: the mock's CompanionThumb, reused) and its name. Live creation is a separate page for the server-authorized owner. The look is the mock list's (studio-avatar-spawn.css, unchanged).\n",
      "// load: the mock's CompanionThumb, reused) and its name. No Pick, no Create, no Delete, no file input: there is nothing real to upload to until Step B. The look is the mock list's (studio-avatar-spawn.css, unchanged).\n",
    ],
    [
      "import Link from 'next/link'\n",
      '',
    ],
    [
      "import { useAvatarCreationAccess } from './creation-access-context'\n",
      '',
    ],
    [
      "export function MyCompanionsList({ view, canCreate = false }: { view: MyCompanionsView; canCreate?: boolean }) {\n",
      "export function MyCompanionsList({ view }: { view: MyCompanionsView }) {\n",
    ],
    [
      "        {canCreate ? (\n" +
      "          <div className=\"sas-actions mt-4\">\n" +
      "            <Link className=\"sas-primary\" href=\"/studio/companions/create\" prefetch={false}>Create my avatar</Link>\n" +
      "          </div>\n" +
      "        ) : null}\n",
      '',
    ],
    [
      "function MyCompanionsLoader({ fetchFn, canCreate }: { fetchFn?: MyCompanionsFetch; canCreate: boolean }) {\n",
      "function MyCompanionsLoader({ fetchFn }: { fetchFn?: MyCompanionsFetch }) {\n",
    ],
    [
      "  return <MyCompanionsList view={result?.session === session ? result.view : { state: 'loading' }} canCreate={canCreate} />\n",
      "  return <MyCompanionsList view={result?.session === session ? result.view : { state: 'loading' }} />\n",
    ],
    [
      "  const canCreate = useAvatarCreationAccess()\n",
      '',
    ],
    [
      "  return <MyCompanionsLoader fetchFn={fetchFn} canCreate={canCreate} />\n",
      "  return <MyCompanionsLoader fetchFn={fetchFn} />\n",
    ],
  ],
  'lib/studio-avatar-spawn.ts': [
    [
      "\nexport const STUDIO_AVATAR_SPAWN_LIVE_FLAG = 'NEXT_PUBLIC_STUDIO_AVATAR_SPAWN_LIVE' // AV-B3\n" +
      "export function studioAvatarSpawnLiveOn(env: Record<string, string | undefined>): boolean { return studioAvatarSpawnOn(env) && env[STUDIO_AVATAR_SPAWN_LIVE_FLAG] === 'true' } // AV-B3\n" +
      "export const STUDIO_AVATAR_SPAWN_LIVE_ENABLED = STUDIO_AVATAR_SPAWN_ENABLED && ((typeof process !== 'undefined' && process && (process as unknown as Record<string, Record<string, string | undefined> | undefined>)['env']?.[STUDIO_AVATAR_SPAWN_LIVE_FLAG]) === 'true') // AV-B3\n",
      '',
    ],
    [
      "export const CONSENT_VERSION_LIVE = 'placeholder-2' // AV-B3\n" +
      "export const CONSENT_ITEMS_LIVE: ReadonlyArray<{ id: string; text: string }> = [ // AV-B3\n" +
      "  { id: 'photo_use', text: 'I understand what happens to my photo: it is sent once to our image provider to draw my cartoon. Deckster deletes its copy when I pick my look. The image provider may keep the photo for up to 30 days to check for abuse, and then deletes it. It is not used to train models.' }, // AV-B3\n" +
      "  { id: 'cartoon_result', text: 'I understand that the result is a cartoon of me, not a photo.' }, // AV-B3\n" +
      "  { id: 'adult', text: 'I am 18 or older.' }, // AV-B3\n" +
      "  { id: 'own_face', text: 'This is my own face, or I have the permission of the adult in the photo.' }, // AV-B3\n" +
      "] // AV-B3\n",
      '',
    ],
    [
      'export function buildConsentRecord(ticked: readonly string[], now: number | Date, version: string = CONSENT_VERSION): ConsentRecord | null { // AV-B3\n',
      'export function buildConsentRecord(ticked: readonly string[], now: number | Date): ConsentRecord | null {\n',
    ],
    [
      '  return { version, acceptedAt: at.toISOString(), items: CONSENT_ITEMS.map(item => item.id) } // AV-B3\n',
      '  return { version: CONSENT_VERSION, acceptedAt: at.toISOString(), items: CONSENT_ITEMS.map(item => item.id) }\n',
    ],
  ],
  'components/studio-avatar-spawn/studio-avatar-spawn-app.tsx': [
    [
      "export function StudioAvatarSpawnApp({ userId, client, startAtConsent = false }: { userId: string | null | undefined; client?: SpawnClient; startAtConsent?: boolean }) {\n",
      "export function StudioAvatarSpawnApp({ userId, client }: { userId: string | null | undefined; client?: SpawnClient }) {\n",
    ],
    [
      "        {userId ? <AvatarSpawnFlow key={userId} userId={userId} client={client} startAtConsent={SPAWN_LIVE_ON && startAtConsent} /> : <p className=\"sas-note\" role=\"status\">Loading…</p>}\n",
      "        {userId ? <AvatarSpawnFlow key={userId} userId={userId} client={client} /> : <p className=\"sas-note\" role=\"status\">Loading…</p>}\n",
    ],
    [
      "function AvatarSpawnFlow({ userId, client: given, startAtConsent }: { userId: string; client?: SpawnClient; startAtConsent: boolean }) {\n",
      "function AvatarSpawnFlow({ userId, client: given }: { userId: string; client?: SpawnClient }) {\n",
    ],
    [
      "  const [mode, setMode] = useState<Mode>(startAtConsent ? 'consent' : 'list')\n",
      "  const [mode, setMode] = useState<Mode>('list')\n",
    ],
    [
      "  CONSENT_ITEMS_LIVE, // AV-B3\n  CONSENT_PLACEHOLDER_NOTE, // AV-B3\n  CONSENT_VERSION_LIVE, // AV-B3\n",
      '',
    ],
    [
      "  allConsentTicked, // AV-B3\n",
      '',
    ],
    [
      "const SPAWN_LIVE_ON = STUDIO_AVATAR_SPAWN_ENABLED && process.env.NEXT_PUBLIC_STUDIO_AVATAR_SPAWN_LIVE === 'true' // AV-B3\n",
      '',
    ],
    [
      "      {SPAWN_LIVE_ON ? <p className=\"mt-1 text-sm text-muted-foreground\" data-sas-part=\"live\">Create your own companion from a photo. Deckster deletes its copy when you pick your look, cancel, or are refused (and after 24 hours if abandoned); our image provider may keep the photo for up to 30 days for abuse checks.</p> : <p className=\"mt-1 text-sm text-muted-foreground\" data-sas-part=\"mock\">This is a preview. Nothing is sent anywhere and no picture is made yet.</p>}\n",
      "      <p className=\"mt-1 text-sm text-muted-foreground\" data-sas-part=\"mock\">This is a preview. Nothing is sent anywhere and no picture is made yet.</p>\n",
    ],
    [
      "    if (SPAWN_LIVE_ON) { // AV-B3\n" +
      "      let active = true // AV-B3\n" +
      "      import('@/lib/studio-avatar-spawn-http').then(({ HttpSpawnClient }) => { if (active) setClient(new HttpSpawnClient({ userId })) }).catch(() => { if (active) setError(TRY_AGAIN) }) // AV-B3\n" +
      "      return () => { active = false } // AV-B3\n" +
      "    } // AV-B3\n",
      '',
    ],
    [
      "      }).catch(() => { if (live) { if (SPAWN_LIVE_ON) { hold().discard(); setPreviewUrl(null); setHasFile(false); clearInterval(timer) } setError(TRY_AGAIN) } }) // AV-B3\n    }, SPAWN_LIVE_ON ? 3000 : 400) // AV-B3\n",
      "      }).catch(() => { if (live) setError(TRY_AGAIN) })\n    }, 400)\n",
    ],
    [
      "      if (SPAWN_LIVE_ON) { // AV-B3\n" +
      "        const all = allConsentTicked(ticked) // AV-B3\n" +
      "        return ( // AV-B3\n" +
      "          <section className=\"sas-card\" data-sas-step=\"consent\" aria-labelledby=\"sas-consent-title\"> {/* AV-B3 */}\n" +
      "            <h2 id=\"sas-consent-title\">Before we start</h2> {/* AV-B3 */}\n" +
      "            <p className=\"sas-placeholder\" data-sas-part=\"placeholder\">{CONSENT_PLACEHOLDER_NOTE}</p> {/* AV-B3 */}\n" +
      "            <ul className=\"sas-consent\"> {/* AV-B3 */}\n" +
      "              {CONSENT_ITEMS_LIVE.map(item => ( // AV-B3\n" +
      "                <li key={item.id}> {/* AV-B3 */}\n" +
      "                  <label> {/* AV-B3 */}\n" +
      "                    <input type=\"checkbox\" checked={ticked.includes(item.id)} onChange={() => setTicked(current => (current.includes(item.id) ? current.filter(entry => entry !== item.id) : [...current, item.id]))} data-sas-consent={item.id} /> {/* AV-B3 */}\n" +
      "                    <span>{item.text}</span> {/* AV-B3 */}\n" +
      "                  </label> {/* AV-B3 */}\n" +
      "                </li> // AV-B3\n" +
      "              ))} {/* AV-B3 */}\n" +
      "            </ul> {/* AV-B3 */}\n" +
      "            <div className=\"sas-actions\"> {/* AV-B3 */}\n" +
      "              <button type=\"button\" className=\"sas-primary\" disabled={!all || !!busy} onClick={() => { const consent = buildConsentRecord(ticked, Date.now(), CONSENT_VERSION_LIVE); if (!consent || !client) return; run(async () => { setJob(await client.createJob(consent)); setMode('flow') }) }}>Continue</button> {/* AV-B3 */}\n" +
      "              <button type=\"button\" className=\"sas-secondary\" onClick={reset}>Cancel</button> {/* AV-B3 */}\n" +
      "            </div> {/* AV-B3 */}\n" +
      "          </section> // AV-B3\n" +
      "        ) // AV-B3\n" +
      "      } // AV-B3\n",
      '',
    ],
  ],
}

export function stripAvatarSpawnLive(rel, text) {
  if (typeof text !== 'string') return text
  if (rel === 'scripts/studio-later-changes.mjs') {
    let reg = text
    for (const line of AVATAR_SPAWN_LIVE_REGISTRY_LINES) {
      const at = reg.indexOf(line)
      if (at >= 0) reg = reg.slice(0, at) + reg.slice(at + line.length)
    }
    return reg
  }
  if (rel === '.env.example') return text.replace('\n' + AVATAR_SPAWN_LIVE_ENV_BLOCK, '')
  const hunks = [
    ...(FN1_COEXIST_REVERSE_HUNKS[rel] ?? []),
    ...(ERASE_MEMBERSHIP_REVERSE_HUNKS[rel] ?? []),
    ...(ERASE_REVERSE_HUNKS[rel] ?? []),
    ...(PACKS_REVERSE_HUNKS[rel] ?? []),
    ...(CANCEL_REVERSE_HUNKS[rel] ?? []),
    ...(REVERSE_HUNKS[rel] ?? []),
  ]
  let out = text
  for (const [now, before] of hunks) {
    const at = out.indexOf(now)
    if (at >= 0) out = out.slice(0, at) + before + out.slice(at + now.length)
  }
  return out
}
