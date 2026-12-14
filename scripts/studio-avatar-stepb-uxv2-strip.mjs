// OWNER-F (CA2-258): Studio Step B UXV-2 / AV-G9 / G-PAY-1 seam (default OFF).
// Plain node, no imports, no disk or git reads. Restores modified shared files and .env.example cleanly and idempotently.

export const AVATAR_STEPB_UXV2_SCOPE_FILES = new Set([
  'lib/avatar-spawn-uxv2.ts',
  'components/studio-avatar-spawn/uxv2-flow.tsx',
  'scripts/test-studio-avatar-spawn-uxv2.mjs',
  'scripts/studio-avatar-stepb-uxv2-strip.mjs',
  'scripts/test-studio-avatar-fn1.mjs',
  'scripts/test-studio-avatar-fn5.mjs',
  'scripts/studio-later-changes.mjs',
  '.env.example',
])

export const AVATAR_STEPB_UXV2_ENV_BLOCK =
  '# STUDIO AVATAR SPAWN UXV-2 / AV-G9 / G-PAY-1 (OWNER-F, CA2-258). Exact "true" enables it; default OFF.\n' +
  '# Off: existing avatar creation flow and companion routes stay unchanged.\n' +
  '# On: enables single-credit cost confirmation, generic 3-stage progress with zero intermediate images, finished-only Accept/Redraw review, and payment-first G-PAY-1 state machine.\n' +
  'NEXT_PUBLIC_STUDIO_AVATAR_SPAWN_UXV2_ENABLED="false"\n'

export const AVATAR_STEPB_UXV2_REGISTRY_LINES = [
  "  ...(await import('./studio-avatar-stepb-uxv2-strip.mjs')).AVATAR_STEPB_UXV2_SCOPE_FILES, // LATER-CHANGE: OWNER-F, CA2-258 Studio Step B UXV-2 / AV-G9 / G-PAY-1 seam (NEXT_PUBLIC_STUDIO_AVATAR_SPAWN_UXV2_ENABLED)\n",
  "  (await import('./studio-avatar-stepb-uxv2-strip.mjs')).AVATAR_STEPB_UXV2_ENV_BLOCK, // LATER-CHANGE: OWNER-F, CA2-258 Studio Step B UXV-2 / AV-G9 / G-PAY-1 seam (NEXT_PUBLIC_STUDIO_AVATAR_SPAWN_UXV2_ENABLED)\n",
  "  (await import('./studio-avatar-stepb-uxv2-strip.mjs')).stripAvatarStepbUxv2, // LATER-CHANGE: OWNER-F, CA2-258 Studio Step B UXV-2 / AV-G9 / G-PAY-1 seam (NEXT_PUBLIC_STUDIO_AVATAR_SPAWN_UXV2_ENABLED)\n",
]

const FILE_HUNKS = {
  'app/(app)/studio/companions/page.tsx': [
    [
      'import { STUDIO_AVATAR_SPAWN_ENABLED } from "@/lib/studio-avatar-spawn"\n' +
      'import { useAvatarCreationAccess } from "@/components/studio-avatar-spawn/creation-access-context"\n',
      'import { STUDIO_AVATAR_SPAWN_ENABLED } from "@/lib/studio-avatar-spawn"\n',
    ],
    [
      '  // MY-COMPANIONS: The owner list remains the landing view. Live creation has a separate entry from that list.\n',
      '  // MY-COMPANIONS (NEXT_PUBLIC_STUDIO_MY_COMPANIONS): the owner\'s own companions, list only. It wins over the upload mock even when that flag is on too: until Step B\'s real client there is nothing real to upload to.\n',
    ],
    [
      '  const { user } = useAuth()\n' +
      '  const canCreate = useAvatarCreationAccess()\n' +
      '  if (process.env.NEXT_PUBLIC_STUDIO_AVATAR_SPAWN_LIVE === "true" && !canCreate) notFound()\n' +
      '  return <StudioAvatarSpawnApp userId={user?.id ?? null} />\n',
      '  const { user } = useAuth()\n' +
      '  return <StudioAvatarSpawnApp userId={user?.id ?? null} />\n',
    ],
  ],
  'app/api/avatar/companions/route.ts': [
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
  'lib/server/avatar-pack-access.ts': [
    [
      "  profileStore?: PresenterProfileStore\n" +
      "  listGenerated?: (userId: string) => Promise<{ ids: readonly string[]; complete: boolean } | null>\n" +
      "  confirmErased?: () => string | null\n" +
      "}\n",
      "  profileStore?: PresenterProfileStore\n" +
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
  'scripts/test-studio-avatar-fn1.mjs': [
    [
      "    const nextAuth = stubFile('next-auth.mjs', 'export async function getServerSession() { return globalThis.__fn1Session ?? null }')\n" +
      "    const authOptions = stubFile('auth-options.mjs', 'export const authOptions = {}')\n" +
      "    const spawnProxy = stubFile('avatar-spawn-proxy.mjs', 'export async function listGeneratedSpawnPacks() { return null }')\n" +
      "    const { m: route } = await loadEsm(src.route, {\n" +
      "      'next-auth': nextAuth,\n" +
      "      '@/lib/auth-options': authOptions,\n" +
      "      '@/lib/server/avatar-pack-access': accessUrl,\n" +
      "      '@/lib/server/avatar-spawn-proxy': spawnProxy,\n" +
      "    })\n",
      "    const nextAuth = stubFile('next-auth.mjs', 'export async function getServerSession() { return globalThis.__fn1Session ?? null }')\n" +
      "    const authOptions = stubFile('auth-options.mjs', 'export const authOptions = {}')\n" +
      "    const { m: route } = await loadEsm(src.route, {\n" +
      "      'next-auth': nextAuth,\n" +
      "      '@/lib/auth-options': authOptions,\n" +
      "      '@/lib/server/avatar-pack-access': accessUrl,\n" +
      "    })\n",
    ],
  ],
  'scripts/test-studio-avatar-fn5.mjs': [
    [
      "  const authOptionsPath = path.join(tmpDir, `auth-options-${id}.mjs`)\n" +
      "  const accessPath = path.join(tmpDir, `access-${id}.mjs`)\n" +
      "  const spawnProxyPath = path.join(tmpDir, `spawn-proxy-${id}.mjs`)\n" +
      "  const routePath = path.join(tmpDir, `route-${id}.mjs`)\n" +
      "\n" +
      "  fs.writeFileSync(nextAuthPath, 'export async function getServerSession() { return globalThis.__fn5Session ?? null }\\n')\n" +
      "  fs.writeFileSync(authOptionsPath, 'export const authOptions = {}\\n')\n" +
      "  fs.writeFileSync(spawnProxyPath, 'export async function listGeneratedSpawnPacks() { return null }\\n')\n" +
      "  fs.writeFileSync(accessPath, transpileTs(accessSource, ACCESS_REL, ts.ModuleKind.ESNext))\n" +
      "\n" +
      "  let routeJs = transpileTs(routeSource, ROUTE_REL, ts.ModuleKind.ESNext)\n" +
      "  const replacements = {\n" +
      "    'next-auth': pathToFileURL(nextAuthPath).href,\n" +
      "    '@/lib/auth-options': pathToFileURL(authOptionsPath).href,\n" +
      "    '@/lib/server/avatar-pack-access': pathToFileURL(accessPath).href,\n" +
      "    '@/lib/server/avatar-spawn-proxy': pathToFileURL(spawnProxyPath).href,\n" +
      "  }\n",
      "  const authOptionsPath = path.join(tmpDir, `auth-options-${id}.mjs`)\n" +
      "  const accessPath = path.join(tmpDir, `access-${id}.mjs`)\n" +
      "  const routePath = path.join(tmpDir, `route-${id}.mjs`)\n" +
      "\n" +
      "  fs.writeFileSync(nextAuthPath, 'export async function getServerSession() { return globalThis.__fn5Session ?? null }\\n')\n" +
      "  fs.writeFileSync(authOptionsPath, 'export const authOptions = {}\\n')\n" +
      "  fs.writeFileSync(accessPath, transpileTs(accessSource, ACCESS_REL, ts.ModuleKind.ESNext))\n" +
      "\n" +
      "  let routeJs = transpileTs(routeSource, ROUTE_REL, ts.ModuleKind.ESNext)\n" +
      "  const replacements = {\n" +
      "    'next-auth': pathToFileURL(nextAuthPath).href,\n" +
      "    '@/lib/auth-options': pathToFileURL(authOptionsPath).href,\n" +
      "    '@/lib/server/avatar-pack-access': pathToFileURL(accessPath).href,\n" +
      "  }\n",
    ],
  ],
}

export function stripAvatarStepbUxv2(rel, text) {
  if (typeof text !== 'string') return text
  if (rel === 'scripts/studio-later-changes.mjs') {
    let reg = text
    for (const line of AVATAR_STEPB_UXV2_REGISTRY_LINES) {
      const at = reg.indexOf(line)
      if (at >= 0) reg = reg.slice(0, at) + reg.slice(at + line.length)
    }
    return reg
  }
  if (rel === '.env.example') {
    const needle = '\n' + AVATAR_STEPB_UXV2_ENV_BLOCK
    const at = text.indexOf(needle)
    return at >= 0 ? text.slice(0, at) + text.slice(at + needle.length) : text
  }
  if (!Object.prototype.hasOwnProperty.call(FILE_HUNKS, rel)) return text
  let out = text
  for (const [needle, repl] of FILE_HUNKS[rel]) {
    if (out.includes(needle)) out = out.replace(needle, repl)
  }
  return out
}
