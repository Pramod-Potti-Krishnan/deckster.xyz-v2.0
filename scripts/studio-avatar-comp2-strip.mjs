// OWNER-F (CA2-228 F-N5 / COMP-2): stock + own companions list with ONE persistent primary companion (default OFF).
// Plain node, no disk or git reads, zero console.*. Restores COMP-2 hunks back to #687 (94a8d9b8) and chains stripAvatarFn1Fn4 so stripLaterChanges restores every modified file to exact d417a867 baseline.
import { stripAvatarFn1Fn4 } from './studio-avatar-fn1-fn4-strip.mjs'

export const AVATAR_COMP2_SCOPE_FILES = new Set([
  'app/api/avatar/companions/route.ts',
  'lib/avatar-primary-companion.ts',
  'lib/server/avatar-pack-access.ts',
  'lib/studio-my-companions.ts',
  'scripts/test-studio-avatar-fn5.mjs',
  'scripts/studio-avatar-comp2-strip.mjs',
  'scripts/studio-later-changes.mjs',
  '.env.example',
])

export const AVATAR_COMP2_ENV_BLOCK =
  '# STUDIO AVATAR CA2-228 F-N5 / COMP-2 (OWNER-F: stock + own companions list with ONE persistent primary companion). Exact string "true" enables it; default OFF.\n' +
  '# Off: /api/avatar/companions omits primary_companion_id and stays 100% byte-identical to baseline.\n' +
  '# On: GET /api/avatar/companions resolves primary_companion_id (stock felix/bob/maya or live owned pack, else felix) and PATCH persists it in the HMAC-SHA256 HttpOnly owner-bound cookie.\n' +
  'NEXT_PUBLIC_STUDIO_AVATAR_PRIMARY_COMPANION_ENABLED="false"\n'

export const AVATAR_COMP2_REGISTRY_LINES = [
  "  ...(await import('./studio-avatar-comp2-strip.mjs')).AVATAR_COMP2_SCOPE_FILES, // LATER-CHANGE: OWNER-F, CA2-228 F-N5 COMP-2 primary companion contract and /api/avatar/companions persistence (NEXT_PUBLIC_STUDIO_AVATAR_PRIMARY_COMPANION_ENABLED)\n",
  "  (await import('./studio-avatar-comp2-strip.mjs')).AVATAR_COMP2_ENV_BLOCK, // LATER-CHANGE: OWNER-F, CA2-228 F-N5 COMP-2 primary companion contract and /api/avatar/companions persistence (NEXT_PUBLIC_STUDIO_AVATAR_PRIMARY_COMPANION_ENABLED)\n",
  "  (await import('./studio-avatar-comp2-strip.mjs')).stripAvatarComp2, // LATER-CHANGE: OWNER-F, CA2-228 F-N5 COMP-2 primary companion contract and /api/avatar/companions persistence (NEXT_PUBLIC_STUDIO_AVATAR_PRIMARY_COMPANION_ENABLED)\n",
]

const FILE_HUNKS = {
  'app/api/avatar/companions/route.ts': [
    [
      "    const record = decoded as { v?: unknown; uid?: unknown; d?: unknown; p?: unknown; c?: unknown }\n    if (record.v !== 1 || typeof record.uid !== 'string' || record.uid !== userId) return null\n    return sanitizeStoredProfiles({ default_profile: record.d, by_pack: record.p, primary_companion_id: record.c })",
      "    const record = decoded as { v?: unknown; uid?: unknown; d?: unknown; p?: unknown }\n    if (record.v !== 1 || typeof record.uid !== 'string' || record.uid !== userId) return null\n    return sanitizeStoredProfiles({ default_profile: record.d, by_pack: record.p })",
    ],
    [
      "  const payload: {\n    v: 1\n    uid: string\n    d?: StoredPresenterProfiles['default_profile']\n    p?: StoredPresenterProfiles['by_pack']\n    c?: StoredPresenterProfiles['primary_companion_id']\n  } = {\n    v: 1,\n    uid: userId,\n  }\n  if (clean.default_profile) payload.d = clean.default_profile\n  if (Object.keys(clean.by_pack).length > 0) payload.p = clean.by_pack\n  if (clean.primary_companion_id) payload.c = clean.primary_companion_id",
      "  const payload: { v: 1; uid: string; d?: StoredPresenterProfiles['default_profile']; p?: StoredPresenterProfiles['by_pack'] } = {\n    v: 1,\n    uid: userId,\n  }\n  if (clean.default_profile) payload.d = clean.default_profile\n  if (Object.keys(clean.by_pack).length > 0) payload.p = clean.by_pack",
    ],
  ],
  'lib/server/avatar-pack-access.ts': [
    [
      "/** F-N1 presenter profile flag (default-off; requires shell + my-companions + this flag all exact \"true\"). */\nexport const PRESENTER_PROFILE_FLAG = ['NEXT_PUBLIC_STUDIO', 'AVATAR_PRESENTER_PROFILE', 'ENABLED'].join('_')\n/** F-N5 primary companion flag (default-off; requires shell + my-companions + this flag all exact \"true\", independent of F-N1). */\nexport const PRIMARY_COMPANION_FLAG = ['NEXT_PUBLIC_STUDIO', 'AVATAR_PRIMARY_COMPANION', 'ENABLED'].join('_')\nexport const STOCK_COMPANION_IDS: readonly string[] = Object.freeze(['felix', 'bob', 'maya'])\nexport const DEFAULT_PRIMARY_COMPANION_ID = 'felix'\nexport const REGISTRY_VAR = 'AVATAR_COMPANIONS_REGISTRY'",
      "/** F-N1 presenter profile flag (default-off; requires shell + my-companions + this flag all exact \"true\"). */\nexport const PRESENTER_PROFILE_FLAG = ['NEXT_PUBLIC_STUDIO', 'AVATAR_PRESENTER_PROFILE', 'ENABLED'].join('_')\nexport const REGISTRY_VAR = 'AVATAR_COMPANIONS_REGISTRY'",
    ],
    [
      'export interface StoredPresenterProfiles { default_profile?: PresenterProfile; by_pack: Record<string, PresenterProfile>; primary_companion_id?: string }',
      'export interface StoredPresenterProfiles { default_profile?: PresenterProfile; by_pack: Record<string, PresenterProfile> }',
    ],
    [
      "/** F-N1 presenter profile flag: shell + my-companions + presenter-profile, each exact \"true\". */\nexport function presenterProfileOn(env: Env): boolean {\n  return studioMyCompanionsOn(env) && env[PRESENTER_PROFILE_FLAG] === 'true'\n}\n\n/** F-N5 primary companion flag: shell + my-companions + primary-companion, each exact \"true\" (independent of F-N1). */\nexport function primaryCompanionOn(env: Env): boolean {\n  return studioMyCompanionsOn(env) && env[PRIMARY_COMPANION_FLAG] === 'true'\n}\n\nfunction isStockCompanionId(value: unknown): value is string {\n  return typeof value === 'string' && STOCK_COMPANION_IDS.includes(value)\n}\n\nfunction isValidPrimaryCompanionId(value: unknown): value is string {\n  return isStockCompanionId(value) || (typeof value === 'string' && PACK_ID_PATTERN.test(value))\n}\n\nfunction resolveLivePrimaryCompanion(storedPrimary: unknown, ownedLive: readonly { id: string }[]): string {\n  if (isStockCompanionId(storedPrimary)) return storedPrimary\n  if (typeof storedPrimary === 'string' && PACK_ID_PATTERN.test(storedPrimary) && ownedLive.some(entry => entry.id === storedPrimary)) {\n    return storedPrimary\n  }\n  return DEFAULT_PRIMARY_COMPANION_ID\n}",
      "/** F-N1 presenter profile flag: shell + my-companions + presenter-profile, each exact \"true\". */\nexport function presenterProfileOn(env: Env): boolean {\n  return studioMyCompanionsOn(env) && env[PRESENTER_PROFILE_FLAG] === 'true'\n}",
    ],
    [
      "  const primary = ownKey(record, 'primary_companion_id') && isValidPrimaryCompanionId(record.primary_companion_id)\n    ? record.primary_companion_id\n    : undefined\n  const out: StoredPresenterProfiles = def !== null ? { default_profile: def, by_pack: byPack } : { by_pack: byPack }\n  if (primary !== undefined) out.primary_companion_id = primary\n  return out\n}",
      '  return def !== null ? { default_profile: def, by_pack: byPack } : { by_pack: byPack }\n}',
    ],
    [
      "function badProfile(): Response {\n  return new Response(JSON.stringify({ error: 'Invalid presenter profile' }), { status: 400, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' } })\n}\n\nfunction badPrimary(): Response {\n  return new Response(JSON.stringify({ error: 'Invalid primary companion' }), { status: 400, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' } })\n}",
      "function badProfile(): Response {\n  return new Response(JSON.stringify({ error: 'Invalid presenter profile' }), { status: 400, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' } })\n}",
    ],
    [
      "/** GET /api/avatar/companions -> 200 `{ companions: [{ id, displayName, packBaseUrl }] }`: only this user's own live entries, `Cache-Control: private, no-store`. When F-N1 or F-N5 flag is on, resolves `presenter_profile` and/or `primary_companion_id` and accepts owner-only `PATCH`. Anything else is the one 404. */\nexport async function handleCompanions(request: RequestLike, deps: AccessDeps): Promise<Response> {\n  if (!studioMyCompanionsOn(deps.env)) return refuse()\n  const profileOn = deps.env[PRESENTER_PROFILE_FLAG] === 'true'\n  const primaryOn = deps.env[PRIMARY_COMPANION_FLAG] === 'true'\n  if (!profileOn && !primaryOn) {",
      "/** GET /api/avatar/companions -> 200 `{ companions: [{ id, displayName, packBaseUrl }] }`: only this user's own live entries, `Cache-Control: private, no-store`. When F-N1 flag is on, resolves `presenter_profile` and accepts owner-only `PATCH`. Anything else is the one 404. */\nexport async function handleCompanions(request: RequestLike, deps: AccessDeps): Promise<Response> {\n  if (!studioMyCompanionsOn(deps.env)) return refuse()\n  const profileOn = deps.env[PRESENTER_PROFILE_FLAG] === 'true'\n  if (!profileOn) {",
    ],
    [
      "  if (isReadMethod(request)) {\n    const registry = registryFromEnv(deps.env)\n    const companions: CompanionView[] = profileOn\n      ? registry\n        .filter(entry => !entry.erased && entry.owner.userId === userId)\n        .map(entry => ({\n          id: entry.id,\n          displayName: entry.displayName,\n          packBaseUrl: entry.packBaseUrl,\n          presenter_profile: ownPackProfile(stored.by_pack, entry.id) ?? entry.presenter_profile ?? stored.default_profile ?? neutralProfile(),\n        }))\n      : companionsFor(registry, userId)\n    const payload: Record<string, unknown> = { companions }\n    if (profileOn) payload.default_presenter_profile = stored.default_profile ?? neutralProfile()\n    if (primaryOn) payload.primary_companion_id = resolveLivePrimaryCompanion(stored.primary_companion_id, companions)\n    return new Response(JSON.stringify(payload), {\n      status: 200,\n      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' },\n    })\n  }\n  const body = await readPatchBody(request)\n  if (body === null) return profileOn ? badProfile() : badPrimary()\n  const hasPrimary = ownKey(body, 'primary_companion_id')\n  const hasId = ownKey(body, 'id')\n  const hasProfile = ownKey(body, 'presenter_profile')\n  const hasDefault = ownKey(body, 'default_presenter_profile')\n  if (hasPrimary) {\n    if (!primaryOn) return badProfile()\n    if (hasId || hasProfile || hasDefault) return badPrimary()\n    const candidate = body.primary_companion_id\n    if (!isStockCompanionId(candidate)) {\n      if (typeof candidate !== 'string' || !PACK_ID_PATTERN.test(candidate)) return badPrimary()\n      const ownedPrimary = registryFromEnv(deps.env).find(entry => entry.id === candidate)\n      if (!ownedPrimary || ownedPrimary.erased || ownedPrimary.owner.userId !== userId) return refuse()\n    }\n    const nextState: StoredPresenterProfiles = stored.default_profile\n      ? { default_profile: stored.default_profile, by_pack: { ...stored.by_pack }, primary_companion_id: candidate }\n      : { by_pack: { ...stored.by_pack }, primary_companion_id: candidate }\n    let setCookie: string | null = null\n    if (deps.profileStore && typeof deps.profileStore.write === 'function') {\n      try {\n        setCookie = await deps.profileStore.write(userId, nextState)\n      } catch {\n        return new Response(JSON.stringify({ error: 'Could not save primary companion' }), { status: 500, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' } })\n      }\n    }\n    return profileResponse({ primary_companion_id: candidate }, setCookie)\n  }\n  if (!profileOn) return badPrimary()",
      "  if (isReadMethod(request)) {\n    const defaultProfile = stored.default_profile ?? neutralProfile()\n    const companions: CompanionView[] = registryFromEnv(deps.env)\n      .filter(entry => !entry.erased && entry.owner.userId === userId)\n      .map(entry => ({\n        id: entry.id,\n        displayName: entry.displayName,\n        packBaseUrl: entry.packBaseUrl,\n        presenter_profile: ownPackProfile(stored.by_pack, entry.id) ?? entry.presenter_profile ?? stored.default_profile ?? neutralProfile(),\n      }))\n    return new Response(JSON.stringify({ companions, default_presenter_profile: defaultProfile }), {\n      status: 200,\n      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' },\n    })\n  }\n  const body = await readPatchBody(request)\n  if (body === null) return badProfile()\n  const hasId = ownKey(body, 'id')\n  const hasProfile = ownKey(body, 'presenter_profile')\n  const hasDefault = ownKey(body, 'default_presenter_profile')",
    ],
    [
      '    const nextState: StoredPresenterProfiles = stored.default_profile ? { default_profile: stored.default_profile, by_pack: nextByPack } : { by_pack: nextByPack }\n    if (stored.primary_companion_id) nextState.primary_companion_id = stored.primary_companion_id',
      '    const nextState: StoredPresenterProfiles = stored.default_profile ? { default_profile: stored.default_profile, by_pack: nextByPack } : { by_pack: nextByPack }',
    ],
    [
      '    const nextState: StoredPresenterProfiles = { default_profile: parsedDefault, by_pack: { ...stored.by_pack } }\n    if (stored.primary_companion_id) nextState.primary_companion_id = stored.primary_companion_id',
      '    const nextState: StoredPresenterProfiles = { default_profile: parsedDefault, by_pack: { ...stored.by_pack } }',
    ],
  ],
  'lib/studio-my-companions.ts': [
    [
      "\n\nconst PRIMARY_STOCK_IDS: readonly string[] = ['felix', 'bob', 'maya']\n\nfunction isPrimaryCompanionChoice(value: unknown): value is string {\n  return typeof value === 'string' && (PRIMARY_STOCK_IDS.includes(value) || isUserPackId(value))\n}\n\nexport interface SavePrimaryCompanionResult {\n  ok: boolean\n  status: number\n  primary_companion_id?: string\n}\n\n/** Saves the signed-in user's persistent primary companion via PATCH /api/avatar/companions. Never throws. */\nexport async function savePrimaryCompanion(\n  fetchFn: SavePresenterProfileFetch | null | undefined,\n  primaryCompanionId: unknown,\n): Promise<SavePrimaryCompanionResult> {\n  try {\n    if (typeof fetchFn !== 'function' || !isPrimaryCompanionChoice(primaryCompanionId)) {\n      return { ok: false, status: 0 }\n    }\n    const response = await fetchFn(COMPANIONS_ROUTE, {\n      method: 'PATCH',\n      credentials: 'same-origin',\n      cache: 'no-store',\n      headers: { 'Content-Type': 'application/json' },\n      body: JSON.stringify({ primary_companion_id: primaryCompanionId }),\n    })\n    const status = response && typeof response.status === 'number' ? response.status : 0\n    if (status !== 200) return { ok: false, status }\n    const json = await response.json()\n    if (!isRecord(json) || !hasOwn(json, 'primary_companion_id')) return { ok: false, status }\n    const saved = json.primary_companion_id\n    if (!isPrimaryCompanionChoice(saved)) return { ok: false, status }\n    return { ok: true, status, primary_companion_id: saved }\n  } catch {\n    return { ok: false, status: 0 }\n  }\n}",
      '',
    ],
  ],
}

export function stripAvatarComp2(rel, text) {
  if (typeof text !== 'string') return text
  if (rel === 'scripts/studio-later-changes.mjs') {
    let reg = text
    for (const line of AVATAR_COMP2_REGISTRY_LINES) {
      const at = reg.indexOf(line)
      if (at >= 0) reg = reg.slice(0, at) + reg.slice(at + line.length)
    }
    return stripAvatarFn1Fn4(rel, reg)
  }
  if (rel === '.env.example') {
    const out = text.replace('\n' + AVATAR_COMP2_ENV_BLOCK, '')
    return stripAvatarFn1Fn4(rel, out)
  }
  if (!Object.prototype.hasOwnProperty.call(FILE_HUNKS, rel)) return text
  let out = text
  for (const [needle, repl] of FILE_HUNKS[rel]) {
    if (out.includes(needle)) out = out.replace(needle, repl)
  }
  return stripAvatarFn1Fn4(rel, out)
}
