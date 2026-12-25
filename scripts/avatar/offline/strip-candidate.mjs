import { stripAvatarComp2 } from '../../studio-avatar-comp2-strip.mjs'
import { stripAvatarStepbUxv2 } from '../../studio-avatar-stepb-uxv2-strip.mjs'

// Source proof only. Each pair reverses an exact candidate fragment to its
// predecessor. Never read a base file at runtime or discard unrecognized edits.
const REGISTRY = 'scripts/studio-later-changes.mjs'
export const AVATAR_CANDIDATE_ROWS = [
  "  ...(await import('./avatar/offline/strip-candidate.mjs')).AVATAR_CANDIDATE_SCOPE_FILES, // LATER-CHANGE: AVATAR, offline cast and owner-session compatibility\n",
  "  (await import('./avatar/offline/strip-candidate.mjs')).stripAvatarCandidate, // LATER-CHANGE: AVATAR, offline cast and owner-session compatibility\n",
]

// 9b1380b5 -> ac9c7ea0. The Tao and human pilot commits already preceded
// this work. Their unregistered changes also break COMP-2 and Step B on HEAD.
const pilot = new Map([
  ["app/api/avatar/companions/route.ts", [
    [
      "export async function OPTIONS(request: NextRequest) {\n",
      "export async function OPTIONS(request: Request) {\n",
    ],
    [
      "export async function DELETE(request: NextRequest) {\n",
      "export async function DELETE(request: Request) {\n",
    ],
    [
      "export async function PATCH(request: NextRequest) {\n",
      "export async function PATCH(request: Request) {\n",
    ],
    [
      "export async function PUT(request: NextRequest) {\n",
      "export async function PUT(request: Request) {\n",
    ],
    [
      "export async function POST(request: NextRequest) {\n",
      "export async function POST(request: Request) {\n",
    ],
    [
      "export async function HEAD(request: NextRequest) {\n",
      "export async function HEAD(request: Request) {\n",
    ],
    [
      "    pilotTaoAvailable: () => canAccessAvatarPilot(request),\n    pilotHumanCompanions: { ids: RELEASED_HUMAN_COMPANION_IDS, available: () => canAccessHumanCall(request) },\n",
      "",
    ],
    [
      "export async function GET(request: NextRequest) {\n",
      "export async function GET(request: Request) {\n",
    ],
    [
      "function cookieProfileStore(request: NextRequest): PresenterProfileStore {\n",
      "function cookieProfileStore(request: Request): PresenterProfileStore {\n",
    ],
    [
      "  const clean = sanitizeStoredProfiles(state, RELEASED_HUMAN_COMPANION_IDS)\n",
      "  const clean = sanitizeStoredProfiles(state)\n",
    ],
    [
      "    return sanitizeStoredProfiles({ default_profile: record.d, by_pack: record.p, primary_companion_id: record.c }, RELEASED_HUMAN_COMPANION_IDS)\n",
      "    return sanitizeStoredProfiles({ default_profile: record.d, by_pack: record.p, primary_companion_id: record.c })\n",
    ],
    [
      "import type { NextRequest } from 'next/server'\nimport { canAccessAvatarPilot } from '@/lib/server/avatar-pilot-access'\nimport { canAccessHumanCall } from '@/lib/server/human-call-assets'\nimport { RELEASED_HUMAN_COMPANION_IDS } from '@/lib/studio-companion'\n",
      "",
    ],
  ]],
  ["lib/server/avatar-pack-access.ts", [
    [
      "    if (!isStockCompanionId(candidate) && !(candidate === 'tao' && pilotTaoAvailable) && !isAvailableHuman(candidate)) {\n",
      "    if (!isStockCompanionId(candidate)) {\n",
    ],
    [
      "    if (primaryOn) {\n      const primary = stored.primary_companion_id\n      payload.primary_companion_id = (pilotTaoAvailable && primary === 'tao') || isAvailableHuman(primary)\n        ? primary\n        : resolveLivePrimaryCompanion(primary, companions)\n      if (pilotTaoAvailable) payload.pilot_tao_available = true\n      if (pilotHumanAvailable) payload.pilot_human_available = true\n    }\n",
      "    if (primaryOn) payload.primary_companion_id = resolveLivePrimaryCompanion(stored.primary_companion_id, companions)\n",
    ],
    [
      "  const humanIds = deps.pilotHumanCompanions?.ids ?? []\n  const stored = await readStoredProfiles(deps.profileStore, userId, request, humanIds)\n  const pilotTaoAvailable = primaryOn && (await deps.pilotTaoAvailable?.()) === true\n  const pilotHumanAvailable = primaryOn && humanIds.length > 0 && (await deps.pilotHumanCompanions?.available()) === true\n  const isAvailableHuman = (id: unknown): id is string =>\n    pilotHumanAvailable && typeof id === 'string' && humanIds.includes(id)\n",
      "  const stored = await readStoredProfiles(deps.profileStore, userId, request)\n",
    ],
    [
      "    return sanitizeStoredProfiles(await store.read(userId, request), pilotHumanIds)\n",
      "    return sanitizeStoredProfiles(await store.read(userId, request))\n",
    ],
    [
      "async function readStoredProfiles(store: PresenterProfileStore | undefined, userId: string, request: RequestLike, pilotHumanIds: readonly string[]): Promise<StoredPresenterProfiles> {\n",
      "async function readStoredProfiles(store: PresenterProfileStore | undefined, userId: string, request: RequestLike): Promise<StoredPresenterProfiles> {\n",
    ],
    [
      "  const primary = ownKey(record, 'primary_companion_id') && isValidPrimaryCompanionId(record.primary_companion_id, pilotHumanIds)\n",
      "  const primary = ownKey(record, 'primary_companion_id') && isValidPrimaryCompanionId(record.primary_companion_id)\n",
    ],
    [
      "export function sanitizeStoredProfiles(raw: unknown, pilotHumanIds: readonly string[] = []): StoredPresenterProfiles {\n",
      "export function sanitizeStoredProfiles(raw: unknown): StoredPresenterProfiles {\n",
    ],
    [
      "function isValidPrimaryCompanionId(value: unknown, pilotHumanIds: readonly string[]): value is string {\n  return value === 'tao' || isStockCompanionId(value) ||\n    (typeof value === 'string' && (PACK_ID_PATTERN.test(value) || pilotHumanIds.includes(value)))\n",
      "function isValidPrimaryCompanionId(value: unknown): value is string {\n  return isStockCompanionId(value) || (typeof value === 'string' && PACK_ID_PATTERN.test(value))\n",
    ],
    [
      "  pilotTaoAvailable?: () => Promise<boolean>\n  /** Static stock IDs plus the same authenticated UAT capability check that protects their assets. */\n  pilotHumanCompanions?: { ids: readonly string[]; available: () => Promise<boolean> }\n",
      "",
    ],
  ]],
])

// Candidate -> 9b1380b5. Undo the newer edits first where the pilots overlap.
const candidate = new Map([
  ["app/api/avatar/companions/route.ts", [
    [
      "    castIds: callCastRevision ? STUDIO_COMPANION_CAST : undefined,\n",
      "",
    ],
    [
      "  const clean = sanitizeStoredProfiles(state, STUDIO_COMPANION_CAST.concat(RELEASED_HUMAN_COMPANION_IDS))\n",
      "  const clean = sanitizeStoredProfiles(state, RELEASED_HUMAN_COMPANION_IDS)\n",
    ],
    [
      "    return sanitizeStoredProfiles({ default_profile: record.d, by_pack: record.p, primary_companion_id: record.c }, STUDIO_COMPANION_CAST.concat(RELEASED_HUMAN_COMPANION_IDS))\n",
      "    return sanitizeStoredProfiles({ default_profile: record.d, by_pack: record.p, primary_companion_id: record.c }, RELEASED_HUMAN_COMPANION_IDS)\n",
    ],
    [
      "import { callCastRevision, STUDIO_COMPANION_CAST, RELEASED_HUMAN_COMPANION_IDS } from '@/lib/studio-companion'\n",
      "import { RELEASED_HUMAN_COMPANION_IDS } from '@/lib/studio-companion'\n",
    ],
  ]],
  ["lib/server/avatar-pack-access.ts", [
    [
      "    if (typeof candidate !== 'string') return badPrimary()\n    if (!castIds.includes(candidate) && !isStockCompanionId(candidate) && !(candidate === 'tao' && pilotTaoAvailable) && !isAvailableHuman(candidate)) {\n",
      "    if (!isStockCompanionId(candidate) && !(candidate === 'tao' && pilotTaoAvailable) && !isAvailableHuman(candidate)) {\n",
    ],
    [
      "  if (!isSameOriginProfilePatch(request, deps.env)) return refuse()\n",
      "",
    ],
    [
      "      if (castIds.length) payload.primary_companion_explicit = primary !== undefined\n",
      "",
    ],
    [
      "      payload.primary_companion_id = (typeof primary === 'string' && castIds.includes(primary)) || (pilotTaoAvailable && primary === 'tao') || isAvailableHuman(primary)\n",
      "      payload.primary_companion_id = (pilotTaoAvailable && primary === 'tao') || isAvailableHuman(primary)\n",
    ],
    [
      "  const castIds = deps.castIds ?? []\n  const stored = await readStoredProfiles(deps.profileStore, userId, request, [...humanIds, ...castIds])\n",
      "  const stored = await readStoredProfiles(deps.profileStore, userId, request, humanIds)\n",
    ],
    [
      "          const stagedNames = deps.env.NODE_ENV === 'production' && deps.env.NEXT_PUBLIC_STUDIO_AVATAR_SPAWN_LIVE === 'true'\n          const genericName = stagedNames ? 'My companion' : 'My avatar'\n          const displayName = generatedCount === 1 ? genericName : `${genericName} ${generatedCount}`\n",
      "          const displayName = generatedCount === 1 ? 'My avatar' : `My avatar ${generatedCount}`\n", 2,
    ],
    [
      "\nfunction isSameOriginProfilePatch(request: RequestLike, env: Env): boolean {\n  if (env.STUDIO_AVATAR_SPAWN_LIVE_ENABLED !== 'true' || env.NEXT_PUBLIC_STUDIO_AVATAR_SPAWN !== 'true' ||\n      env.NEXT_PUBLIC_STUDIO_AVATAR_SPAWN_LIVE !== 'true') return true\n  const headers = request.headers\n  if (!headers || typeof headers.get !== 'function') return false\n  const site = headers.get('sec-fetch-site')\n  try {\n    return headers.get('origin') === new URL(request.url).origin && (site === null || site === 'same-origin')\n  } catch { return false }\n}\n",
      "",
    ],
    [
      "  castIds?: readonly string[]\n",
      "",
    ],
  ]],
  ["lib/studio-my-companions.ts", [
    [
      "    if (!isPrimaryCompanionChoice(saved, stockIds)) return { ok: false, status }\n",
      "    if (!isPrimaryCompanionChoice(saved)) return { ok: false, status }\n",
    ],
    [
      "    if (typeof fetchFn !== 'function' || !isPrimaryCompanionChoice(primaryCompanionId, stockIds)) {\n",
      "    if (typeof fetchFn !== 'function' || !isPrimaryCompanionChoice(primaryCompanionId)) {\n",
    ],
    [
      "  primaryCompanionId: unknown,\n  stockIds: readonly string[] = PRIMARY_STOCK_IDS,\n",
      "  primaryCompanionId: unknown,\n",
    ],
    [
      "function isPrimaryCompanionChoice(value: unknown, stockIds: readonly string[]): value is string {\n  return typeof value === 'string' && (stockIds.includes(value) || isUserPackId(value))\n",
      "function isPrimaryCompanionChoice(value: unknown): value is string {\n  return typeof value === 'string' && (PRIMARY_STOCK_IDS.includes(value) || isUserPackId(value))\n",
    ],
    [
      "}\n\nexport async function loadMyCompanions(fetchFn: MyCompanionsFetch | null | undefined): Promise<MyCompanion[] | null> {\n  return (await loadMyCompanionSession(fetchFn))?.mine ?? null\n",
      "",
    ],
    [
      "    const body = await response.json()\n    if (!isRecord(body)) return null\n    const mine = companionsOf(body)\n    if (!mine) return null\n    const rawPrimary = body.primary_companion_id\n    const primary = body.primary_companion_explicit === false || !hasOwn(body, 'primary_companion_id') ? null :\n      typeof rawPrimary === 'string' && (stockIds.includes(rawPrimary) || mine.some(entry => entry.id === rawPrimary))\n        ? rawPrimary\n        : 'felix'\n    return { mine, primary }\n",
      "    return companionsOf(await response.json())\n",
    ],
    [
      "export interface MyCompanionSession {\n  mine: MyCompanion[]\n  /** A missing field means that no explicit owner primary was returned. */\n  primary: string | null\n}\n\n/** Load owner choices and the primary from the same fresh owner-scoped response. */\nexport async function loadMyCompanionSession(\n  fetchFn: MyCompanionsFetch | null | undefined,\n  stockIds: readonly string[] = PRIMARY_STOCK_IDS,\n): Promise<MyCompanionSession | null> {\n",
      "/** The list, or null when it could not be had (no fetch, a network error, any status but 200, a body that is not JSON or not the list's shape). Never throws. The page tells an empty list from a failure with it. */\nexport async function loadMyCompanions(fetchFn: MyCompanionsFetch | null | undefined): Promise<MyCompanion[] | null> {\n",
    ],
  ]],
  ["scripts/test-studio-avatar-fn5.mjs", [
    [
      "    '@/lib/studio-companion': pathToFileURL(companionPath).href,\n    '@/lib/server/avatar-pilot-access': pathToFileURL(pilotPath).href,\n    '@/lib/server/human-call-assets': pathToFileURL(pilotPath).href,\n",
      "",
    ],
    [
      "  const companionPath = path.join(tmpDir, `cast-${id}.mjs`)\n  fs.writeFileSync(companionPath, transpileTs(fs.readFileSync('lib/studio-companion.ts', 'utf8'), 'lib/studio-companion.ts', ts.ModuleKind.ESNext))\n  const pilotPath = path.join(tmpDir, `pilot-${id}.mjs`)\n  fs.writeFileSync(pilotPath, 'export const canAccessAvatarPilot = async () => false, canAccessHumanCall = async () => false')\n",
      "",
    ],
  ]],
  ["scripts/test-studio-avatar-pack-route.mjs", [
    [
      "  ['companions', \"export async function OPTIONS(request: NextRequest) {\\n  return GET(request)\\n}\\n\", \"\"],\n",
      "  ['companions', \"export async function OPTIONS(request: Request) {\\n  return GET(request)\\n}\\n\", \"\"],\n",
    ],
    [
      "    const {url: companion} = await load(fs.readFileSync('lib/studio-companion.ts','utf8'))\n    const gates = stub('closed-pilots.mjs', 'export const canAccessAvatarPilot = async () => false, canAccessHumanCall = async () => false')\n    const replace = { '@/lib/server/avatar-pilot-access':gates, '@/lib/server/human-call-assets':gates, '@/lib/studio-companion':companion, 'next-auth': nextAuth, '@/lib/auth-options': authOptions, '@supabase/supabase-js': supabase, '@/lib/server/avatar-pack-access': accessUrl, '@/lib/server/avatar-pack-link': linkUrl, '@/lib/server/avatar-spawn-proxy': spawnUrl }\n",
      "    const replace = { 'next-auth': nextAuth, '@/lib/auth-options': authOptions, '@supabase/supabase-js': supabase, '@/lib/server/avatar-pack-access': accessUrl, '@/lib/server/avatar-pack-link': linkUrl, '@/lib/server/avatar-spawn-proxy': spawnUrl }\n",
    ],
  ]],
  ["lib/avatar-primary-companion.ts", [
    [
      "  if (!isUserPackId(candidateId) && stockIds.includes(candidateId)) return true\n",
      "  if (isStockCompanionId(candidateId)) return true\n",
    ],
    [
      "  stockIds: readonly string[] = STOCK_COMPANION_IDS,\n",
      "",
    ],
    [
      "  if (typeof id === 'string' && stockIds?.includes(id)) return { primary_companion_id: id }\n",
      "",
    ],
    [
      "export function parseSetPrimaryPayload(raw: unknown, stockIds?: readonly string[]): SetPrimaryPayload | null {\n",
      "export function parseSetPrimaryPayload(raw: unknown): SetPrimaryPayload | null {\n",
    ],
    [
      "export function isValidCompanionId(value: unknown, stockIds: readonly string[] = STOCK_COMPANION_IDS): value is string {\n  return typeof value === 'string' && (stockIds.includes(value) || isUserPackId(value))\n",
      "export function isValidCompanionId(value: unknown): value is string {\n  return isStockCompanionId(value) || isUserPackId(value)\n",
    ],
  ]],
])

// Additional exact paths for the offline candidate, relative to 9b1380b5.
// Earlier unrelated changes have separate owners. Unlisted edits still fail.
const OFFLINE_SCOPE = [
  "app/api/avatar/cast/[revision]/[...path]/route.ts",
  "app/api/avatar/cast/status/route.ts",
  "app/api/avatar/spawn/[id]/review/[...path]/route.ts",
  "app/api/avatar/spawn/[id]/review/route.ts",
  "app/api/avatar/spawn/current/route.ts",
  "app/api/studio/voice/realtime/session/route.ts",
  "components/builder/voice-call/avatar-picker.module.css",
  "components/builder/voice-call/avatar-picker.tsx",
  "components/builder/voice-call/avatar-scene-stock.ts",
  "components/studio-avatar-spawn/live-avatar-journey.tsx",
  "lib/avatar-cast.ts",
  "lib/avatar-deck-playback.ts",
  "lib/avatar-paint-clock.ts",
  "lib/avatar-scene.ts",
  "lib/avatar-stock-preferences.ts",
  "lib/avatar-stream/clock.ts",
  "lib/avatar-stream/compiler.worker.ts",
  "lib/avatar-stream/player.ts",
  "lib/avatar-stream/protocol.ts",
  "lib/avatar-stream/rehearsal.ts",
  "lib/avatar-stream/review-store.ts",
  "lib/avatar-stream/rolling.ts",
  "lib/server/avatar-cast.ts",
  "lib/server/avatar-voice-session.ts",
  "public/avatar-stream/pcm.js",
  "scripts/avatar/F1/check.mjs",
  "scripts/avatar/F2/check.mjs",
  "scripts/avatar/F2/compare.mjs",
  "scripts/avatar/F2/fixture.tsx",
  "scripts/avatar/F2/profile-fixture.tsx",
  "scripts/avatar/F3/README.md",
  "scripts/avatar/F3/check.mjs",
  "scripts/avatar/F3/stage.mjs",
  "scripts/avatar/F4/check.mjs",
  "scripts/avatar/F5/check.mjs",
  "scripts/avatar/F6/check.mjs",
  "scripts/avatar/offline/app-fixture.js",
  "scripts/avatar/offline/app-test.mjs",
  "scripts/avatar/offline/walkthrough.mjs",
  "scripts/avatar/offline/board-check.mjs",
  "scripts/avatar/offline/boot-next.py",
  "scripts/avatar/offline/README.md",
  "scripts/avatar/offline/browser.mjs",
  "scripts/avatar/offline/build-next.py",
  "scripts/avatar/offline/check-sql-client.mjs",
  "scripts/avatar/offline/compile.mjs",
  "scripts/avatar/offline/director.py",
  "scripts/avatar/offline/fixture-index.mjs",
  "scripts/avatar/offline/grant.mjs",
  "scripts/avatar/offline/guided-test.mjs",
  "scripts/avatar/offline/guided.ts",
  "scripts/avatar/offline/instrumented.tsx",
  "scripts/avatar/offline/interaction.mjs",
  "scripts/avatar/offline/next-inputs.py",
  "scripts/avatar/offline/pair-fixture.cjs",
  "scripts/avatar/offline/pair-next.py",
  "scripts/avatar/offline/report-timing.py",
  "scripts/avatar/offline/restart.py",
  "scripts/avatar/offline/review.css",
  "scripts/avatar/offline/review.tsx",
  "scripts/avatar/offline/server.mjs",
  "scripts/avatar/offline/source-check.py",
  "scripts/avatar/offline/sources.py",
  "scripts/avatar/offline/start.mjs",
  "scripts/avatar/offline/timing-observer.mjs",
  "scripts/avatar/offline/timing.tsx",
  "scripts/avatar/offline/tsconfig.json",
  "scripts/avatar/scene/board.css",
  "scripts/avatar/scene/board.tsx",
  "scripts/avatar/scene/check.mjs",
  "scripts/avatar/scene/deck-check.mjs",
  "scripts/avatar/scene/deck.css",
  "scripts/avatar/scene/deck.tsx",
  "scripts/avatar/voice/README.md",
  "scripts/avatar/voice/anchors.mjs",
  "scripts/avatar/voice/browser-player.mjs",
  "scripts/avatar/voice/check.mjs",
  "scripts/avatar/voice/conflict.mjs",
  "scripts/avatar/voice/cuts.mjs",
  "scripts/avatar/voice/handback.mjs",
  "scripts/avatar/voice/load.mjs",
  "scripts/avatar/voice/player.mjs",
  "scripts/avatar/voice/replay.mjs",
  "scripts/avatar/voice/resources.mjs",
  "scripts/avatar/voice/suite.mjs",
  "scripts/avatar/voice/tracker.mjs",
]

export const AVATAR_CANDIDATE_SCOPE_FILES = new Set([
  ...OFFLINE_SCOPE,
  ...candidate.keys(),
  REGISTRY,
  'scripts/avatar/offline/strip-candidate.mjs',
  'scripts/avatar/offline/strip-check.mjs',
])

function undo(text, hunks) {
  if (!hunks) return text
  for (const [needle, before, expected = 1] of hunks) {
    const fragments = text.split(needle)
    if (fragments.length === expected + 1) text = fragments.join(before)
  }
  return text
}

export function stripAvatarCandidate(rel, text) {
  if (typeof text !== 'string') return text
  if (rel === REGISTRY) return undo(text, AVATAR_CANDIDATE_ROWS.map(line => [line, '']))
  const restored = undo(undo(text, candidate.get(rel)), pilot.get(rel))
  if (text === restored) return text

  // Forward registry traversal may already have removed a peer hunk elsewhere
  // in the file. Only retry that peer on its recognized intermediate state.
  if (rel === 'app/api/avatar/companions/route.ts' && restored.includes('const payload: { v: 1; uid: string;')) {
    return stripAvatarComp2(rel, restored)
  }
  if (rel === 'lib/server/avatar-pack-access.ts' && !restored.includes('export const PRIMARY_COMPANION_FLAG')) {
    // COMP-2 narrowed this branch while the live-generated names still
    // occupied it. Restore Step B's exact anchor, then let both peers check
    // all their own hunks, including the contents of that branch.
    const anchor = '  if (!profileOn) {\n    if (!isReadMethod(request)) return refuse()\n'
    const retry = restored.includes('if (deps.listGenerated &&')
      ? restored.replace(anchor, anchor.replace('!profileOn', '!profileOn && !primaryOn'))
      : restored
    return stripAvatarComp2(rel, stripAvatarStepbUxv2(rel, retry).replace(
      anchor.replace('!profileOn', '!profileOn && !primaryOn'), anchor,
    ))
  }
  if (rel === 'lib/studio-my-companions.ts' && !restored.includes('export type CompanionPresenterLabel')) {
    return stripAvatarComp2(rel, restored)
  }
  return restored
}
