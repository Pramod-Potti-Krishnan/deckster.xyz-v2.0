// PL-70 Step B Slice B3a (Platform card CARD-STUDIO-PL70-B3A, 2 Dec 2026): the nine server consumers (the session owner check, the session list, publish, rotate, by-session and four narration routes) read the deck ids from
// DeckBinding behind two server flags that default off (STUDIO_DECK_BINDINGS_SHADOW_V1_ENABLED, STUDIO_DECK_BINDINGS_V1_ENABLED), and PATCH /api/sessions/[id] refuses the six pointer fields when the second is on and
// STUDIO_DECK_BINDINGS_WRITE_V1_ENABLED is on too. Flags off, every file below behaves as it did.
// Twelve existing source files get marked lines (PL-70 B3a), and three older proofs (the P2 publish, sessions owner and narration router proofs) are taught one read line each (LATER-CHANGES: registry read (PL-70-STEPB-B3A)):
// they hold the routes to their own base text, byte for byte, and read them through this strip, innermost. The .env.example block and the three registry lines are this change's own. Put each [has, was] pair back (has = the text
// the file has now, was = the text the file had at PL70_B3A_BASE_COMMIT), take the env block and the registry lines out, and every file is its base, byte for byte. Plain node, nothing is read from disk or git here.

export const PL70_B3A_BASE_COMMIT = 'bcae9280e6f3' // origin/uat this change was last repinned onto (M352, after #669); the twelve owned source files are byte-identical there to the first cut at d078fcaa5fc7 (after #668, PL-60b), so every was-text below is unchanged
export const PL70_B3A_COMMIT_SUBJECT = /^PL-70 B3a:/
export const PL70_B3A_MARKER_RE = /(?<![\w-])PL-70 B3a(?![\w-])/
export const PL70_B3A_FLAGS = ['STUDIO_DECK_BINDINGS_SHADOW_V1_ENABLED', 'STUDIO_DECK_BINDINGS_V1_ENABLED']

/** The .env.example block, exactly as added (the registry and this strip take it out). It ENDS with an empty element, so the text ends with a newline: a pin that takes it out as "\n" + block leaves no stray newline behind. */
export const PL70_B3A_ENV_BLOCK = [
  "# STUDIO DECK BINDINGS READS (PL-70 Step B Slice B3a, server-side). Both flags take the exact string \"true\" and default off; off, every server consumer behaves exactly as before and touches no binding.",
  "# SHADOW: the consumers also read DeckBinding, compare it with the legacy ChatSession column and log only a closed reason, route and slot (never an id, user, e-mail, slug or URL); the legacy answer is returned and a failed read is only logged.",
  "# V1 (enforce): the consumers answer from DeckBinding only (an unbound deck fails closed) and PATCH /api/sessions/[id] refuses a client write of the six pointer fields. It takes effect only with STUDIO_DECK_BINDINGS_WRITE_V1_ENABLED also \"true\" (else shadow).",
  "# Order: WRITE on, a verified backfill, a SHADOW soak that reads lookup_failed and the mismatch counts, then V1. Roll back: V1 off, then SHADOW off.",
  "STUDIO_DECK_BINDINGS_SHADOW_V1_ENABLED=\"false\"",
  "STUDIO_DECK_BINDINGS_V1_ENABLED=\"false\"",
  "",
].join('\n')

const registryModule = "(await import('./studio-pl70-stepb-b3a-strip.mjs'))"
const registryMark = ' // LATER-CHANGE: PLATFORM (LEAD-STUDIO-SONNET2), PL-70 Step B Slice B3a server consumers read deck bindings (STUDIO_DECK_BINDINGS_SHADOW_V1_ENABLED / STUDIO_DECK_BINDINGS_V1_ENABLED)'
/** The three lines this change adds to scripts/studio-later-changes.mjs, exactly as registered (the strip takes them out: an older pin strips every registered change out of the registry). */
export const PL70_B3A_REGISTRY_LINES = [
  '  ...' + registryModule + '.PL70_B3A_SCOPE_FILES,' + registryMark + '\n',
  '  ' + registryModule + '.PL70_B3A_ENV_BLOCK,' + registryMark + '\n',
  '  ' + registryModule + '.stripPl70StepBB3a,' + registryMark + '\n',
]

/** [text the file has now, text the file had at PL70_B3A_BASE_COMMIT] per hunk of the committed diff, in the order they sit in each file. */
export const PL70_B3A_REVERSE_HUNKS = {
  "lib/studio-deck-bindings.ts": [
    [
      "\n// PL-70 B3a START (STUDIO_DECK_BINDINGS_SHADOW_V1_ENABLED / STUDIO_DECK_BINDINGS_V1_ENABLED, both default off)\n// Step B slice B3a: the server consumers read the deck ids from DeckBinding. Off (the default) every consumer returns before it touches db.deckBinding and answers exactly as it did;\n// shadow reads the binding next to the legacy ChatSession column, logs only a closed reason + route + slot, and answers with the legacy value; enforce answers with the binding or, with no binding, with nothing (never the untrusted column).\nexport const DECK_BINDINGS_SHADOW_FLAG = 'STUDIO_DECK_BINDINGS_SHADOW_V1_ENABLED'\nexport const DECK_BINDINGS_ENFORCE_FLAG = 'STUDIO_DECK_BINDINGS_V1_ENABLED'\nconst DECK_BINDINGS_WRITE_FLAG = 'STUDIO_DECK_BINDINGS_WRITE_V1_ENABLED'\ntype FlagEnv = Record<string, string | undefined> | null | undefined\nexport type DeckBindingsReadMode = 'off' | 'shadow' | 'enforce'\ntype BindingReadDb = { deckBinding: Pick<PrismaClient['deckBinding'], 'findFirst'> }\ntype BindingBatchDb = { deckBinding: Pick<PrismaClient['deckBinding'], 'findMany'> }\n\n/** Exactly the string \"true\" and nothing looser; no env at all is off. */\nconst flagIsTrue = (env: FlagEnv, name: string): boolean => !!env && typeof env === 'object' && env[name] === 'true'\nexport function isStudioDeckBindingsShadowEnabled(env: FlagEnv = process.env): boolean { return flagIsTrue(env, DECK_BINDINGS_SHADOW_FLAG) }\nexport function isStudioDeckBindingsEnforceEnabled(env: FlagEnv = process.env): boolean { return flagIsTrue(env, DECK_BINDINGS_ENFORCE_FLAG) }\n\n/** The routes and reasons a log line may name: closed lists, so no request value ever reaches a line. */\nexport const DECK_BINDING_ROUTES = ['sessions.get', 'sessions.patch', 'api_hardening', 'publish.create', 'publish.rotate', 'publish.by_session', 'narration.manifest', 'narration.render', 'narration.script', 'narration.segment'] as const\nexport type DeckBindingRoute = typeof DECK_BINDING_ROUTES[number]\nexport const DECK_BINDING_LOG_REASONS = ['missing_binding', 'binding_mismatch', 'foreign_binding_only', 'pointer_server_owned', 'lookup_failed', 'enforce_requires_write_flag'] as const\nexport type DeckBindingLogReason = typeof DECK_BINDING_LOG_REASONS[number]\n\n/**\n * One line: the prefix, the mode, the route, the slot and the reason, each from a closed list; `n` is a count (only a plain non-negative integer is written, anything else is dropped, never echoed);\n * `keys` is the PATCH key-name label the session guard builds from its own closed labels. Never an id, a user, an e-mail, a slug or a URL.\n */\nexport function deckBindingLogLine(entry: { mode?: 'shadow' | 'enforce'; route?: DeckBindingRoute; slot?: DeckBindingSlot; reason: DeckBindingLogReason; n?: number; keys?: string }): string {\n  const mode = entry.mode === 'enforce' ? 'enforce' : 'shadow'\n  const parts = ['[deck-bindings ' + mode + ']', 'mode=' + mode]\n  if ((DECK_BINDING_ROUTES as readonly string[]).includes(entry.route as string)) parts.push('route=' + entry.route)\n  if (typeof entry.slot === 'string' && isBindingSlot(entry.slot)) parts.push('slot=' + entry.slot)\n  parts.push('reason=' + ((DECK_BINDING_LOG_REASONS as readonly string[]).includes(entry.reason) ? entry.reason : 'lookup_failed'))\n  if (typeof entry.n === 'number' && Number.isSafeInteger(entry.n) && entry.n >= 0) parts.push('n=' + entry.n)\n  if (typeof entry.keys === 'string' && /^[A-Za-z0-9,()]{1,400}$/.test(entry.keys)) parts.push('keys=' + entry.keys)\n  return parts.join(' ')\n}\nexport function noteDeckBindingShadow(entry: Parameters<typeof deckBindingLogLine>[0]): void {\n  try { console.warn(deckBindingLogLine(entry)) } catch { /* a log that cannot be written never changes an answer */ }\n}\n\nlet enforceNeedsWriteNoted = false\n/**\n * off unless a flag is exactly \"true\". Enforce needs BOTH the enforce flag and the existing WRITE flag (bindings exist only once the write paths and the backfill have filled the table): the enforce flag without\n * WRITE degrades to shadow, with ONE closed-reason line per process. Rollout order: WRITE on, verified backfill, SHADOW soak (counting lookup_failed), then the enforce flag.\n */\nexport function deckBindingsReadMode(env: FlagEnv = process.env): DeckBindingsReadMode {\n  if (isStudioDeckBindingsEnforceEnabled(env)) {\n    if (flagIsTrue(env, DECK_BINDINGS_WRITE_FLAG)) return 'enforce'\n    if (!enforceNeedsWriteNoted) { enforceNeedsWriteNoted = true; noteDeckBindingShadow({ reason: 'enforce_requires_write_flag' }) }\n    return 'shadow'\n  }\n  return isStudioDeckBindingsShadowEnabled(env) ? 'shadow' : 'off'\n}\n\n/** A failed binding read throws ONE fixed error: the database's own error can quote the query (the ids in it), and a route logs the error it catches. */\nasync function bindingRead<T>(read: () => Promise<T>): Promise<T> {\n  try { return await read() } catch { throw new Error('deck_binding_lookup_failed') }\n}\n\n/** What a shadow read says about the legacy value next to the binding: null when they agree (both absent counts as agreeing). */\nfunction shadowReason(legacy: string | null | undefined, bound: string | null): 'missing_binding' | 'binding_mismatch' | null {\n  const legacyId = typeof legacy === 'string' && legacy !== '' ? legacy : null\n  if (legacyId === bound) return null\n  return bound === null ? 'missing_binding' : 'binding_mismatch'\n}\n\n/** The bound id of one slot of one ACTIVE session of this user, or null. A malformed row is no binding. */\nasync function readBoundSlot(db: BindingReadDb, sessionId: string, userId: string, slot: DeckBindingSlot): Promise<string | null> {\n  if (typeof sessionId !== 'string' || sessionId === '' || !isDeckBindingAccountId(userId) || !isBindingSlot(slot)) return null\n  const row = await bindingRead(() => db.deckBinding.findFirst({\n    where: { sessionId, userId, slot, session: { userId, status: { not: 'deleted' } } },\n    select: { presentationId: true },\n  }))\n  return row && isDeckBindingPresentationId(row.presentationId) ? row.presentationId : null\n}\n\n/**\n * The deck id one slot of a session answers with. off: the legacy value, no read. shadow: the binding is read and compared (a closed reason is logged on a difference; a failed read logs lookup_failed and is NEVER a match),\n * the legacy value is returned. enforce: the binding, or null when there is none (fail closed, never the untrusted ChatSession column); a failed read throws, it is not a pass.\n */\nexport async function resolveAuthoritativeSlotPresentationId(\n  db: BindingReadDb,\n  args: { sessionId: string; userId: string; slot: DeckBindingSlot; legacyPresentationId: string | null | undefined; route: DeckBindingRoute; mode?: DeckBindingsReadMode },\n): Promise<string | null> {\n  const mode = args.mode ?? deckBindingsReadMode()\n  const legacy = args.legacyPresentationId ?? null\n  if (mode === 'off') return legacy\n  if (mode === 'shadow') {\n    try {\n      const reason = shadowReason(legacy, await readBoundSlot(db, args.sessionId, args.userId, args.slot))\n      if (reason) noteDeckBindingShadow({ route: args.route, slot: args.slot, reason })\n    } catch {\n      noteDeckBindingShadow({ route: args.route, slot: args.slot, reason: 'lookup_failed' })\n    }\n    return legacy\n  }\n  try {\n    return await readBoundSlot(db, args.sessionId, args.userId, args.slot)\n  } catch (error) {\n    noteDeckBindingShadow({ mode: 'enforce', route: args.route, slot: args.slot, reason: 'lookup_failed' })\n    throw error\n  }\n}\n\n/** All bindings of this user's active sessions in ONE query (no N+1). Sessions with no binding are absent from the map. */\nexport async function resolveDeckBindingsBatch(db: BindingBatchDb, userId: string, sessionIds: readonly string[]): Promise<Map<string, DeckBindings>> {\n  const bySession = new Map<string, DeckBindings>()\n  const ids = [...new Set(sessionIds.filter((id): id is string => typeof id === 'string' && id !== ''))]\n  if (!isDeckBindingAccountId(userId) || ids.length === 0) return bySession\n  const rows = await bindingRead(() => db.deckBinding.findMany({\n    where: { userId, sessionId: { in: ids }, session: { userId, status: { not: 'deleted' } } },\n    select: { sessionId: true, slot: true, presentationId: true },\n  }))\n  for (const { sessionId, slot, presentationId } of rows) {\n    if (isBindingSlot(slot) && isDeckBindingPresentationId(presentationId)) bySession.set(sessionId, { ...bySession.get(sessionId), [slot]: presentationId })\n  }\n  return bySession\n}\n\n/** The id of this user's active session whose bound final deck is `presentationId`, or null. */\nexport async function findOwnedSessionByBoundFinalPresentation(db: BindingReadDb, userId: string, presentationId: string): Promise<string | null> {\n  if (!isDeckBindingAccountId(userId) || !isDeckBindingPresentationId(presentationId)) return null\n  const row = await bindingRead(() => db.deckBinding.findFirst({\n    where: { userId, slot: 'final', presentationId, session: { userId, status: { not: 'deleted' } } },\n    select: { sessionId: true },\n  }))\n  return row && typeof row.sessionId === 'string' && row.sessionId !== '' ? row.sessionId : null\n}\n\n/** Does ANOTHER user's binding record this deck? An existence query, never a list of foreign rows. A deck id that is not a canonical id is in no binding. */\nexport async function hasForeignDeckBindingOwner(db: BindingReadDb, userId: string, presentationId: string): Promise<boolean> {\n  if (!isDeckBindingPresentationId(presentationId)) return false\n  const row = await bindingRead(() => db.deckBinding.findFirst({ where: { presentationId, userId: { not: userId } }, select: { sessionId: true } }))\n  return Boolean(row)\n}\n\ntype ListedSession = {\n  id: string\n  blankPresentationId: string | null\n  blankPresentationUrl: string | null\n  strawmanPreviewUrl: string | null\n  finalPresentationUrl: string | null\n}\nconst idOfLegacyUrl = (url: string | null | undefined): string | null => (typeof url === 'string' ? /\\/p\\/([^/?#]+)/.exec(url)?.[1] ?? null : null)\n\n/**\n * GET /api/sessions: the rows with their pointer fields. off: the rows, untouched, no read. shadow: ONE batch read; the differences are counted and logged as ONE closed line per request per (slot, reason) with\n * the count n (at most six lines, whatever the page size), the rows untouched (a failed read logs ONE lookup_failed line).\n * enforce: ONE batch read and the pointer fields come from the bindings only (an unbound slot is null, so a stale or foreign URL is never sent); a failed read throws (the route answers its own 500).\n */\nexport async function applyDeckBindingsToSessionList<T extends ListedSession>(\n  db: BindingBatchDb, userId: string, rows: T[], layoutUrl: string, mode: DeckBindingsReadMode = deckBindingsReadMode(),\n): Promise<T[]> {\n  if (mode === 'off') return rows\n  if (mode === 'shadow') {\n    try {\n      const bySession = await resolveDeckBindingsBatch(db, userId, rows.map(row => row.id))\n      const counts = new Map<string, number>()\n      for (const row of rows) {\n        const bound = bySession.get(row.id) ?? {}\n        const legacy: Record<DeckBindingSlot, string | null> = { blank: row.blankPresentationId ?? idOfLegacyUrl(row.blankPresentationUrl), strawman: idOfLegacyUrl(row.strawmanPreviewUrl), final: idOfLegacyUrl(row.finalPresentationUrl) }\n        for (const slot of DECK_BINDING_SLOTS) {\n          const reason = shadowReason(legacy[slot], bound[slot] ?? null)\n          if (reason) counts.set(slot + '|' + reason, (counts.get(slot + '|' + reason) ?? 0) + 1)\n        }\n      }\n      for (const slot of DECK_BINDING_SLOTS) {\n        for (const reason of ['missing_binding', 'binding_mismatch'] as const) {\n          const n = counts.get(slot + '|' + reason)\n          if (n) noteDeckBindingShadow({ route: 'sessions.get', slot, reason, n })\n        }\n      }\n    } catch {\n      noteDeckBindingShadow({ route: 'sessions.get', reason: 'lookup_failed' })\n    }\n    return rows\n  }\n  let bySession: Map<string, DeckBindings>\n  try {\n    bySession = await resolveDeckBindingsBatch(db, userId, rows.map(row => row.id))\n  } catch (error) {\n    noteDeckBindingShadow({ mode: 'enforce', route: 'sessions.get', reason: 'lookup_failed' })\n    throw error\n  }\n  return rows.map(row => {\n    const bound = bySession.get(row.id) ?? {}\n    const urls = deriveViewerUrlsFromBindings(bound, layoutUrl)\n    return { ...row, blankPresentationId: bound.blank ?? null, blankPresentationUrl: urls.blankPresentationUrl, strawmanPreviewUrl: urls.strawmanPreviewUrl, finalPresentationUrl: urls.finalPresentationUrl }\n  })\n}\n// PL-70 B3a END\n",
      ""
    ],
  ],
  "lib/studio-session-patch-allowlist.ts": [
    [
      "  'pointer_server_owned', // PL-70 B3a: a pointer column is written by the server only (STUDIO_DECK_BINDINGS_V1_ENABLED)\n",
      ""
    ],
    [
      "  refusePointers?: boolean // PL-70 B3a: true refuses a body that carries any of the six pointer keys (default false: Step A is unchanged)\n",
      ""
    ],
    [
      "\n/** PL-70 B3a: the pointer keys a body carries (the three ids, the three URLs), in the body's own order. Pure; a body that is not a plain object carries none. */\nexport function sessionPatchPointerKeys(body: unknown): string[] { // PL-70 B3a\n  if (!isPlainObject(body)) return [] // PL-70 B3a\n  return Object.keys(body).filter((key) => (SESSION_POINTER_ID_FIELDS as readonly string[]).includes(key) || (SESSION_POINTER_URL_FIELDS as readonly string[]).includes(key)) // PL-70 B3a\n} // PL-70 B3a\n",
      ""
    ],
    [
      "  if (context?.refusePointers === true) { // PL-70 B3a\n    const pointerKeys = sessionPatchPointerKeys(body) // PL-70 B3a\n    if (pointerKeys.length > 0) return refuse('pointer_server_owned', pointerKeys) // PL-70 B3a\n  } // PL-70 B3a\n",
      ""
    ],
  ],
  "lib/studio-session-patch-guard.ts": [
    [
      "import type { PrismaClient } from '@prisma/client' // PL-70 B3a\n",
      ""
    ],
    [
      "  sessionPatchLogKeys, // PL-70 B3a\n",
      ""
    ],
    [
      "  sessionPatchPointerKeys, // PL-70 B3a\n",
      ""
    ],
    [
      "import { deckBindingsReadMode, hasForeignDeckBindingOwner, noteDeckBindingShadow, type DeckBindingsReadMode } from '@/lib/studio-deck-bindings' // PL-70 B3a\n",
      ""
    ],
    [
      "  deckBinding?: Pick<PrismaClient['deckBinding'], 'findFirst'> // PL-70 B3a: read only in shadow, to see whether a binding names a deck another user holds\n",
      ""
    ],
    [
      "/** PL-70 B3a, shadow only: does a binding name this deck for another user while no ChatSession column does? Only a closed reason is logged; a failed read logs lookup_failed and never changes the verdict. */\nasync function shadowForeignBinding(prisma: GuardPrisma, userId: string, id: string): Promise<void> { // PL-70 B3a\n  try { // PL-70 B3a\n    if (!prisma.deckBinding) throw new Error('no deckBinding client') // PL-70 B3a\n    if (await hasForeignDeckBindingOwner({ deckBinding: prisma.deckBinding }, userId, id)) noteDeckBindingShadow({ route: 'sessions.patch', reason: 'foreign_binding_only' }) // PL-70 B3a\n  } catch { // PL-70 B3a\n    noteDeckBindingShadow({ route: 'sessions.patch', reason: 'lookup_failed' }) // PL-70 B3a\n  } // PL-70 B3a\n} // PL-70 B3a\n\nasync function judgePatch(args: { prisma: GuardPrisma; userId: string; existing: unknown; body: unknown; bindings?: DeckBindingsReadMode }): Promise<Verdict> { // PL-70 B3a: bindings\n  const decision = decideSessionPatch(args.body, { row: args.existing as Record<string, string | null | undefined> | null, urlPolicy: LAYOUT_VIEWER_URL_POLICY, refusePointers: args.bindings === 'enforce' }) // PL-70 B3a: refusePointers\n",
      "async function judgePatch(args: { prisma: GuardPrisma; userId: string; existing: unknown; body: unknown }): Promise<Verdict> {\n  const decision = decideSessionPatch(args.body, { row: args.existing as Record<string, string | null | undefined> | null, urlPolicy: LAYOUT_VIEWER_URL_POLICY })\n"
    ],
    [
      "    if (args.bindings === 'shadow') await shadowForeignBinding(args.prisma, args.userId, id) // PL-70 B3a: shadow only (in enforce every pointer key is refused before this loop)\n",
      ""
    ],
    [
      "  bindingsMode?: DeckBindingsReadMode // PL-70 B3a: tests only; absent, the mode is read from the env\n",
      ""
    ],
    [
      "  const bindings = args.bindingsMode ?? deckBindingsReadMode() // PL-70 B3a\n  if (mode === 'off' && bindings === 'off') return null // PL-70 B3a: both off, nothing is read (not the body, not the database)\n  if (bindings === 'enforce' && mode !== 'enforce') { // PL-70 B3a: Step A is off or shadow: ONLY the pointer keys are refused (the full allowlist would newly refuse unrelated keys); everything else carries on exactly as it does today\n    const pointerKeys = sessionPatchPointerKeys(args.body) // PL-70 B3a\n    if (pointerKeys.length > 0) { logRefusal('enforce', 'pointer_server_owned', pointerKeys); return sessionPatchRefusal() } // PL-70 B3a: the uniform 400, nothing written\n  } // PL-70 B3a\n  if (bindings === 'shadow') { // PL-70 B3a: a pointer key is only noted, the write follows; a failure here never reaches the request\n    try { // PL-70 B3a\n      const pointerKeys = sessionPatchPointerKeys(args.body) // PL-70 B3a\n      if (pointerKeys.length > 0) noteDeckBindingShadow({ route: 'sessions.patch', reason: 'pointer_server_owned', keys: sessionPatchLogKeys(pointerKeys) }) // PL-70 B3a\n    } catch { /* PL-70 B3a: nothing */ } // PL-70 B3a\n  } // PL-70 B3a\n",
      ""
    ],
    [
      "      const verdict = await judgePatch({ ...args, bindings }) // PL-70 B3a: bindings\n",
      "      const verdict = await judgePatch(args)\n"
    ],
    [
      "  const verdict = await judgePatch({ ...args, bindings }) // PL-70 B3a: bindings (enforce refuses the pointer keys here)\n",
      "  const verdict = await judgePatch(args)\n"
    ],
  ],
  "lib/api-hardening.ts": [
    [
      "import { deckBindingsReadMode, hasForeignDeckBindingOwner, noteDeckBindingShadow } from '@/lib/studio-deck-bindings' // PL-70 B3a\nconst FOREIGN_BINDING_OWNER = 'deck-binding-foreign-owner' // PL-70 B3a: stands for \"another user\" in the verdict when only a binding names the deck\n",
      ""
    ],
    [
      "    // PL-70 B3a START: with a presentation id, ask the bindings too (off: nothing is read). Shadow only logs a closed reason when a binding names another user's deck and no ChatSession column does; enforce denies when EITHER the\n    // PL-70 B3a: legacy lookup or the bindings name another owner, and a failed binding read is the same 503 a failed legacy read answers.\n    const bindingMode = pid ? deckBindingsReadMode() : 'off'\n    if (bindingMode !== 'off') {\n      let foreignBinding = false\n      try {\n        foreignBinding = await hasForeignDeckBindingOwner(prisma, userId, pid)\n      } catch {\n        noteDeckBindingShadow({ mode: bindingMode, route: 'api_hardening', reason: 'lookup_failed' })\n        if (bindingMode === 'enforce') return NextResponse.json({ error: 'Could not verify session ownership' }, { status: 503 })\n      }\n      if (foreignBinding && bindingMode === 'shadow' && !foreignOwner) noteDeckBindingShadow({ route: 'api_hardening', reason: 'foreign_binding_only' })\n      if (foreignBinding && bindingMode === 'enforce') presentationOwners.push({ userId: userId === FOREIGN_BINDING_OWNER ? FOREIGN_BINDING_OWNER + '#' : FOREIGN_BINDING_OWNER }) // the placeholder owner the unchanged verdict compares with the caller: it can never equal the caller's own id (never logged, never returned)\n    }\n    // PL-70 B3a END\n",
      ""
    ],
  ],
  "app/api/sessions/route.ts": [
    [
      "import { applyDeckBindingsToSessionList } from '@/lib/studio-deck-bindings'; // PL-70 B3a\n",
      ""
    ],
    [
      "    // PL-70 B3a: off (both flags unset) returns the same rows without a read; shadow compares and logs a closed reason only; enforce takes the pointer fields from DeckBinding only\n    const listedSessions = await applyDeckBindingsToSessionList(prisma, user.id, sessions, process.env.NEXT_PUBLIC_LAYOUT_SERVICE_URL ?? ''); // PL-70 B3a\n\n",
      ""
    ],
    [
      "      sessions: listedSessions, // PL-70 B3a\n",
      "      sessions,\n"
    ],
  ],
  "app/api/publish/route.ts": [
    [
      "import { resolveAuthoritativeSlotPresentationId } from '@/lib/studio-deck-bindings'; // PL-70 B3a\n",
      ""
    ],
    [
      "    // PL-70 B3a: the final deck id comes from one place (off and shadow: the ChatSession column as before; enforce: the DeckBinding, or none)\n    const finalPresentationId = await resolveAuthoritativeSlotPresentationId(prisma, { sessionId, userId: user.id, slot: 'final', legacyPresentationId: chatSession.finalPresentationId, route: 'publish.create' }); // PL-70 B3a\n\n",
      ""
    ],
    [
      "    if (!finalPresentationId) { // PL-70 B3a\n",
      "    if (!chatSession.finalPresentationId) {\n"
    ],
    [
      "      finalPresentationId, // PL-70 B3a\n",
      "      chatSession.finalPresentationId,\n"
    ],
    [
      "    const snapshot = await snapshotPresentation(finalPresentationId); // PL-70 B3a\n",
      "    const snapshot = await snapshotPresentation(chatSession.finalPresentationId);\n"
    ],
    [
      "    const sourceUpdatedAtAfter = await getPresentationUpdatedAt(finalPresentationId); // PL-70 B3a\n",
      "    const sourceUpdatedAtAfter = await getPresentationUpdatedAt(chatSession.finalPresentationId);\n"
    ],
    [
      "          sourcePresentationId: finalPresentationId, // PL-70 B3a (republish)\n",
      "          sourcePresentationId: chatSession.finalPresentationId,\n"
    ],
    [
      "            sourcePresentationId: finalPresentationId, // PL-70 B3a (first publish)\n",
      "            sourcePresentationId: chatSession.finalPresentationId,\n"
    ],
  ],
  "app/api/publish/[slug]/rotate/route.ts": [
    [
      "import { resolveAuthoritativeSlotPresentationId } from '@/lib/studio-deck-bindings'; // PL-70 B3a\n",
      ""
    ],
    [
      "    // PL-70 B3a: off and shadow keep the ChatSession column first; enforce takes the bound final deck, else the id this deck recorded when it was published (server-written), never the column\n    const boundFinalId = await resolveAuthoritativeSlotPresentationId(prisma, { sessionId: existing.sessionId, userId: user.id, slot: 'final', legacyPresentationId: chatSession?.finalPresentationId, route: 'publish.rotate' }); // PL-70 B3a\n",
      ""
    ],
    [
      "      boundFinalId || existing.sourcePresentationId; // PL-70 B3a\n",
      "      chatSession?.finalPresentationId || existing.sourcePresentationId;\n"
    ],
  ],
  "app/api/publish/by-session/[sessionId]/route.ts": [
    [
      "import { resolveAuthoritativeSlotPresentationId } from '@/lib/studio-deck-bindings'; // PL-70 B3a\n",
      ""
    ],
    [
      "    // PL-70 B3a: the same rule as rotate (enforce: the bound final deck, else the recorded source, never the ChatSession column)\n    const boundFinalId = await resolveAuthoritativeSlotPresentationId(prisma, { sessionId: deck.sessionId, userId: deck.userId, slot: 'final', legacyPresentationId: chatSession?.finalPresentationId, route: 'publish.by_session' }); // PL-70 B3a\n",
      ""
    ],
    [
      "      boundFinalId || deck.sourcePresentationId; // PL-70 B3a\n",
      "      chatSession?.finalPresentationId || deck.sourcePresentationId;\n"
    ],
  ],
  "app/api/narration/manifest/route.ts": [
    [
      "import { deckBindingsReadMode, findOwnedSessionByBoundFinalPresentation, noteDeckBindingShadow, resolveAuthoritativeSlotPresentationId } from '@/lib/studio-deck-bindings'; // PL-70 B3a\n",
      ""
    ],
    [
      "      presentationId = await resolveAuthoritativeSlotPresentationId(prisma, { sessionId: deck.sessionId, userId: deck.userId, slot: 'final', legacyPresentationId: deck.session?.finalPresentationId, route: 'narration.manifest' }); // PL-70 B3a: enforce: the bound final deck or none\n",
      "      presentationId = deck.session?.finalPresentationId ?? null;\n"
    ],
    [
      "            // PL-70 B3a: enforce asks the bindings and nothing else (the ChatSession column is not asked); off and shadow ask the column as before, and shadow also asks the bindings and logs a closed reason on a difference\n            const bindingMode = deckBindingsReadMode(); // PL-70 B3a\n            const boundSessionId = bindingMode === 'enforce' ? await findOwnedSessionByBoundFinalPresentation(prisma, user.id, presentationIdParam) : null; // PL-70 B3a\n            const owned = bindingMode === 'enforce' ? (boundSessionId ? { id: boundSessionId } : null) : await prisma.chatSession.findFirst({ // PL-70 B3a\n",
      "            const owned = await prisma.chatSession.findFirst({\n"
    ],
    [
      "            if (bindingMode === 'shadow') { // PL-70 B3a\n              try { // PL-70 B3a\n                const shadowSessionId = await findOwnedSessionByBoundFinalPresentation(prisma, user.id, presentationIdParam); // PL-70 B3a\n                if ((owned?.id ?? null) !== shadowSessionId) noteDeckBindingShadow({ route: 'narration.manifest', slot: 'final', reason: shadowSessionId === null ? 'missing_binding' : 'binding_mismatch' }); // PL-70 B3a\n              } catch { // PL-70 B3a\n                noteDeckBindingShadow({ route: 'narration.manifest', slot: 'final', reason: 'lookup_failed' }); // PL-70 B3a\n              } // PL-70 B3a\n            } // PL-70 B3a\n",
      ""
    ],
  ],
  "app/api/narration/render/route.ts": [
    [
      "import { resolveAuthoritativeSlotPresentationId } from '@/lib/studio-deck-bindings' // PL-70 B3a\n",
      ""
    ],
    [
      "    const presentationId = await resolveAuthoritativeSlotPresentationId(prisma, { sessionId: deck.sessionId, userId: deck.userId, slot: 'final', legacyPresentationId: deck.session?.finalPresentationId, route: 'narration.render' }); // PL-70 B3a: enforce: the bound final deck or none\n",
      "    const presentationId = deck.session?.finalPresentationId;\n"
    ],
  ],
  "app/api/narration/script/route.ts": [
    [
      "import { resolveAuthoritativeSlotPresentationId } from '@/lib/studio-deck-bindings' // PL-70 B3a\n",
      ""
    ],
    [
      "    const presentationId = await resolveAuthoritativeSlotPresentationId(prisma, { sessionId: deck.sessionId, userId: deck.userId, slot: 'final', legacyPresentationId: deck.session?.finalPresentationId, route: 'narration.script' }); // PL-70 B3a: enforce: the bound final deck or none\n",
      "    const presentationId = deck.session?.finalPresentationId;\n"
    ],
  ],
  "app/api/narration/segment/[segmentId]/route.ts": [
    [
      "import { resolveAuthoritativeSlotPresentationId } from '@/lib/studio-deck-bindings'; // PL-70 B3a\n",
      ""
    ],
    [
      "            sessionId: true, // PL-70 B3a\n            userId: true, // PL-70 B3a\n",
      ""
    ],
    [
      "        // PL-70 B3a: the deck's final id is the bound one in enforce (none when unbound: no audio), the ChatSession column as before otherwise\n        const finalPresentationId = deck ? await resolveAuthoritativeSlotPresentationId(prisma, { sessionId: deck.sessionId, userId: deck.userId, slot: 'final', legacyPresentationId: deck.session?.finalPresentationId, route: 'narration.segment' }) : null; // PL-70 B3a\n        const sameDeck = finalPresentationId === segment.presentationId; // PL-70 B3a\n",
      "        const sameDeck = deck?.session?.finalPresentationId === segment.presentationId;\n"
    ],
  ],
  "scripts/test-studio-narration-router.mjs": [
    [
      "import { stripPl70StepBB3a } from './studio-pl70-stepb-b3a-strip.mjs' // LATER-CHANGES: registry read (PL-70-STEPB-B3A): this test reads the routes through the strip of the change registered after it\n",
      ""
    ],
    [
      "const tryRead = rel => { try { return stripApiHardening(rel, stripVoiceCore(rel, stripPl70StepBB3a(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8')))) } catch { return null } } // LATER-CHANGE: PROGRAM-1 API hardening reads through its strip // LATER-CHANGES: registry read (PL-70-STEPB-B3A): innermost, so the older strips see the file as it was before this change\n",
      "const tryRead = rel => { try { return stripApiHardening(rel, stripVoiceCore(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8'))) } catch { return null } } // LATER-CHANGE: PROGRAM-1 API hardening reads through its strip\n"
    ],
  ],
  "scripts/test-studio-p2-publish.mjs": [
    [
      "import { stripPl70StepBB3a } from './studio-pl70-stepb-b3a-strip.mjs' // LATER-CHANGES: registry read (PL-70-STEPB-B3A): this test reads the routes through the strip of the change registered after it\n",
      ""
    ],
    [
      "const read = rel => stripP2Polish(rel, stripVoiceCore(rel, stripPl70StepBB3a(rel, fs.readFileSync(path.join(root, rel), 'utf8')))) // LATER-CHANGES: registry read (PL-70-STEPB-B3A): innermost, so the older strips see the file as it was before this change\n",
      "const read = rel => stripP2Polish(rel, stripVoiceCore(rel, fs.readFileSync(path.join(root, rel), 'utf8')))\n"
    ],
  ],
  "scripts/test-studio-sessions-owner.mjs": [
    [
      "import { stripPl70StepBB3a } from './studio-pl70-stepb-b3a-strip.mjs' // LATER-CHANGES: registry read (PL-70-STEPB-B3A): this test reads the routes through the strip of the change registered after it\n",
      ""
    ],
    [
      "const read = rel => stripPl70StepBB3a(rel, fs.readFileSync(new URL(rel, ROOT), 'utf8')) // LATER-CHANGES: registry read (PL-70-STEPB-B3A): innermost, so the older strips see the file as it was before this change\n",
      "const read = rel => fs.readFileSync(new URL(rel, ROOT), 'utf8')\n"
    ],
  ],
}

const REGISTRY = 'scripts/studio-later-changes.mjs'
const takeOut = (text, part) => { const at = text.indexOf(part); return at === -1 ? text : text.slice(0, at) + text.slice(at + part.length) }

/** Each file this change edits, with its lines put back; the registry loses this change's three lines and .env.example its block; every other file comes back untouched. */
export function stripPl70StepBB3a(rel, text) {
  if (typeof text !== 'string') return text
  if (rel === REGISTRY) return PL70_B3A_REGISTRY_LINES.reduce(takeOut, text)
  if (rel === '.env.example') return takeOut(text, '\n' + PL70_B3A_ENV_BLOCK)
  const hunks = PL70_B3A_REVERSE_HUNKS[rel]
  if (!hunks) return text
  let out = text
  for (const [now, before] of hunks) { const at = out.indexOf(now); if (at >= 0) out = out.slice(0, at) + before + out.slice(at + now.length) }
  return out
}

/** Every file this change's commits touch: what the older scope checks skip once the registry names it. */
export const PL70_B3A_SCOPE_FILES = new Set([
  ".env.example",
  "app/api/narration/manifest/route.ts",
  "app/api/narration/render/route.ts",
  "app/api/narration/script/route.ts",
  "app/api/narration/segment/[segmentId]/route.ts",
  "app/api/publish/[slug]/rotate/route.ts",
  "app/api/publish/by-session/[sessionId]/route.ts",
  "app/api/publish/route.ts",
  "app/api/sessions/route.ts",
  "lib/api-hardening.ts",
  "lib/studio-deck-bindings.ts",
  "lib/studio-session-patch-allowlist.ts",
  "lib/studio-session-patch-guard.ts",
  "scripts/studio-later-changes.mjs",
  "scripts/studio-pl70-stepb-b3a-strip.mjs",
  "scripts/test-studio-narration-router.mjs",
  "scripts/test-studio-p2-publish.mjs",
  "scripts/test-studio-pl70-b3a-consumer-cutover.mjs",
  "scripts/test-studio-sessions-owner.mjs"
])
