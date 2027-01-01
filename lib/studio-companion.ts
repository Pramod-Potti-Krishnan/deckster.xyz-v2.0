// PK-2012-P slice K (DECK-1, 21 Dec 2026): F10 of "Studio Chat · Fix Plan" (PK approved all eleven fixes; Q1: Maya for everyone until they choose in Settings, and a conversation from before this
// change locks to whatever Settings say the first time it is opened afterwards). ONE companion for the Studio chat: the header, the thread, the welcome, the notes and the call all show the same one.
// Behind PK-2012-K's switch: NEXT_PUBLIC_STUDIO_CHAT_V2, exact "true", counted only inside NEXT_PUBLIC_STUDIO_V4_SHELL (exact "true"); default off, build-time, no flag of its own. Off, nothing here runs:
// every caller asks studioCompanionOn() first, and the store is then never fed (it answers Maya, which nothing drawn with the switch off reads).
//
// WHICH COMPANION, in order: (1) the conversation's lock from Director (sync_response.payload.companion, once Director sends one: H's half, behind Director's own flag); (2) this device's lock for the conversation
// (kept the first time the conversation is opened with the switch on: newest 200 conversations, localStorage); (3) the account's companion from Settings, only when the account CHOSE one (GET
// /api/avatar/companion-choice says chosen: true; the names and packs come from GET /api/avatar/companions, whose primary_companion_id is Felix also for an account that never chose); (4) Maya. A Settings change applies to new conversations only. A companion of the owner's own (u-...) that the account no longer lists is not drawn (its pack cannot load): Maya is shown instead, the lock is kept.
// THE WIRE (frontend half; the Director half is H's): two query params on the socket handshake, companion_id (stock, authorized pilot stock, or u- and 26 of [a-z0-9]) and companion_name (1 to 40 characters, control
// characters out, spaces collapsed), both or neither. Sent only once the conversation's companion is settled (a lock, an echo, or an account read that has answered); Director keeps the first it is sent and echoes
// it as sync_response.payload.companion = { id, name }.
// IMPORT-FREE BY DESIGN: the socket hook imports it, and scripts/test-studio-chat-v2-fix-k.mjs runs it in a bare vm. The switch is read with literal process.env reads so Next inlines them. Nothing here logs.

/** The switch (lib/studio-chat-v2.ts studioChatV2On, read here with literal env reads because this file stays import-free). */
export const studioCompanionOn = (): boolean => process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' && process.env.NEXT_PUBLIC_STUDIO_CHAT_V2 === 'true'
export const STUDIO_STOCK_ONLY_FLAG = 'NEXT_PUBLIC_STUDIO_STOCK_ONLY_ENABLED'
/** Stock-only first-release switch (exact "true", default off, build-time literal read). */
export const studioStockOnlyOn = (): boolean => process.env.NEXT_PUBLIC_STUDIO_STOCK_ONLY_ENABLED === 'true'

export const DEFAULT_COMPANION_ID = 'maya'
/** The cast (packs committed under public/companions/) and the name each goes by. */
const CAST: Readonly<Record<string, string>> = Object.freeze({ maya: 'Maya', felix: 'Felix', bob: 'Bob' })
export const RELEASED_HUMAN_COMPANIONS = Object.freeze({
  arjun: { name: 'Arjun', voice: 'andrew' },
  gabe: { name: 'Gabe', voice: 'andrew' },
  kofi: { name: 'Kofi', voice: 'andrew' },
  hana: { name: 'Hana', voice: 'ava' },
  noor: { name: 'Noor', voice: 'ava' },
  lucia: { name: 'Lucia', voice: 'ava' },
  dottie: { name: 'Dottie', voice: 'alloy' },
} as const)
export type ReleasedHumanCompanionId = keyof typeof RELEASED_HUMAN_COMPANIONS
export const RELEASED_HUMAN_COMPANION_IDS = Object.freeze(Object.keys(RELEASED_HUMAN_COMPANIONS) as ReleasedHumanCompanionId[])
export function releasedHumanCompanionPortrait(id: ReleasedHumanCompanionId): string {
  return `/api/avatar/pilot/human-call/${id}/portrait-256.webp`
}
const TAO_PORTRAIT = '/api/avatar/pilot/assets/eaae9651770bda38ce86d661fde993c3447c2f1f9b2531953e42632a38fd7ea2/tao/portrait-256.webp'
const pilotTaoOn = (): boolean => process.env.STUDIO_AVATAR_PILOT_TAO_BUILD === 'true' &&
  typeof window !== 'undefined' && window.location.hostname === 'deckster-xyz-uat.vercel.app'
export const isHumanCompanionUatOrigin = (): boolean =>
  typeof window !== 'undefined' && window.location.origin === 'https://deckster-xyz-uat.vercel.app'
export const STUDIO_COMPANION_CAST: readonly string[] = Object.freeze(Object.keys(CAST))
/** The owner's own companion: u- and 26 characters from [a-z0-9] (lib/studio-my-companions.ts USER_PACK_ID_PATTERN, the same). */
const USER_PACK = /^u-[a-z0-9]{26}$/
export const COMPANION_NAME_MAX = 40
export const COMPANIONS_ROUTE = '/api/avatar/companions'
/** Whether the account CHOSE its primary companion (the companions GET answers Felix for "chose Felix" and for "chose nothing" alike). */
export const COMPANION_CHOICE_ROUTE = '/api/avatar/companion-choice' // CHAT-V2-FIX-K
export const COMPANION_LOCK_KEY = 'deckster.studio.companionBySession.v1'
export const COMPANION_LOCK_MAX = 200
/** The header's one-line tooltip (the only place to choose is Settings). */
export const COMPANION_TIP = 'Change your companion in Settings'

export interface CompanionLock { id: string; name: string }
export interface StudioCompanion extends CompanionLock {
  /** The photo the chat draws (38 / 44 / 24 px): a cast member's 96 px icon, an own companion's portrait through the pack route. */
  photo: string
  /** For the 26 px avatar slot beside older Director messages: a cast member's 64 px icon. */
  photoSmall: string
  /** The companion's own voice when Settings gave one (an own companion's presenter profile), else null: the call keeps its own choice. */
  voiceId: string | null
  from: 'director' | 'lock' | 'settings' | 'default'
}

const own = (obj: object, key: string): boolean => Object.prototype.hasOwnProperty.call(obj, key)
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
export const isCastCompanion = (value: unknown): value is string => typeof value === 'string' && (own(CAST, value) || (value === 'tao' && pilotTaoOn()))
export const isReleasedHumanCompanionId = (value: unknown): value is ReleasedHumanCompanionId =>
  typeof value === 'string' && own(RELEASED_HUMAN_COMPANIONS, value)
export const isOwnCompanion = (value: unknown): value is string => typeof value === 'string' && USER_PACK.test(value)

/** A name as Settings or Director gives it, tidied (control characters out, spaces collapsed), or null when nothing usable is left or it is longer than 40 (lib/avatar-primary-companion.ts cleanCompanionDisplayName, the same rule). */
export function cleanCompanionName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const name = raw.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim()
  return name.length >= 1 && name.length <= COMPANION_NAME_MAX ? name : null
}

/** {id, name} for a companion, or null. A cast member always goes by the cast's own name (whatever name came with it); an own companion needs a usable name. */
export function companionLockOf(id: unknown, name?: unknown): CompanionLock | null {
  if (isReleasedHumanCompanionId(id)) return { id, name: RELEASED_HUMAN_COMPANIONS[id].name }
  if (isCastCompanion(id)) return { id, name: id === 'tao' ? 'Tao' : CAST[id]! }
  if (!isOwnCompanion(id)) return null
  const clean = cleanCompanionName(name)
  return clean ? { id, name: clean } : null
}

export function companionPhoto(id: string, small = false): string {
  if (isReleasedHumanCompanionId(id) && isHumanCompanionUatOrigin()) return releasedHumanCompanionPortrait(id)
  if (id === 'tao' && pilotTaoOn()) return TAO_PORTRAIT
  if (studioStockOnlyOn() && isOwnCompanion(id)) return `/companions/${DEFAULT_COMPANION_ID}/icon-${small ? 64 : 96}.webp`
  return isOwnCompanion(id) ? `/api/avatar/pack/${id}/portrait-512.webp` : `/companions/${isCastCompanion(id) ? id : DEFAULT_COMPANION_ID}/icon-${small ? 64 : 96}.webp`
}

function view(lock: CompanionLock, from: StudioCompanion['from'], voiceId: string | null = null): StudioCompanion {
  return Object.freeze({ id: lock.id, name: lock.name, photo: companionPhoto(lock.id), photoSmall: companionPhoto(lock.id, true), voiceId, from })
}
const MAYA_LOCK: CompanionLock = Object.freeze({ id: DEFAULT_COMPANION_ID, name: CAST[DEFAULT_COMPANION_ID]! })
export const MAYA: StudioCompanion = view(MAYA_LOCK, 'default')

// ---- the account read (Settings) ---------------------------------------------------------------------------------------------------------------------------------
/** What GET /api/avatar/companions said: not yet (or it failed: no lock is taken from it), or an answer (a choice, or none: Maya), with the own companions the account still has. */
export type AccountCompanionRead =
  { settled: boolean; choice: (CompanionLock & { voiceId: string | null }) | null; owned: readonly string[]; pilotHumanAvailable?: true }
export const ACCOUNT_UNREAD: AccountCompanionRead = Object.freeze({ settled: false, choice: null, owned: Object.freeze([]) as readonly string[] })
const VOICES = ['andrew', 'ava', 'alloy']

/** GET /api/avatar/companion-choice read strictly (CHAT-V2-FIX-K). 404 (a flag off, or signed out) is an answer: nothing chosen. 200: the id when chosen is exactly true and the id is a cast member or an
 *  own companion; chosen false, missing or anything else: nothing chosen. Any other status or body: not an answer. */
export interface CompanionChoiceRead { answered: boolean; id: string | null } // CHAT-V2-FIX-K
export function readCompanionChoice(status: unknown, json: unknown, pilotHumanAvailable = false): CompanionChoiceRead { // CHAT-V2-FIX-K
  if (status === 404) return { answered: true, id: null }
  if (status !== 200 || !isRecord(json)) return { answered: false, id: null }
  const id = json.primary_companion_id
  const humanAllowed = pilotHumanAvailable && isHumanCompanionUatOrigin() && isReleasedHumanCompanionId(id)
  const ownAllowed = !studioStockOnlyOn() && isOwnCompanion(id)
  return { answered: true, id: json.chosen === true && (isCastCompanion(id) || ownAllowed || humanAllowed) ? id : null }
}
// GET /api/avatar/companion-choice, asked and read: the ONE place that asks it (the store below and Settings' Companions section both call it). Never throws: no fetch, a network error or any answer // CHAT-V2-FIX-K2
// readCompanionChoice does not take is { answered: false }. `fetchFn` is the page's fetch unless a test hands in its own. // CHAT-V2-FIX-K2
export async function fetchCompanionChoice(fetchFn?: CompanionFetch | null, pilotHumanAvailable = false): Promise<CompanionChoiceRead> { // CHAT-V2-FIX-K2
  try { // CHAT-V2-FIX-K2
    const get = fetchFn ?? (typeof globalThis !== 'undefined' && typeof globalThis.fetch === 'function' ? (globalThis.fetch.bind(globalThis) as unknown as CompanionFetch) : null) // CHAT-V2-FIX-K2
    if (typeof get !== 'function') return { answered: false, id: null } // CHAT-V2-FIX-K2
    const asked = await get(COMPANION_CHOICE_ROUTE, { method: 'GET', credentials: 'same-origin', cache: 'no-store' }) // CHAT-V2-FIX-K2
    const askedStatus = asked && typeof asked.status === 'number' ? asked.status : 0 // CHAT-V2-FIX-K2
    return readCompanionChoice(askedStatus, askedStatus === 200 ? await asked.json() : null, pilotHumanAvailable) // CHAT-V2-FIX-K2
  } catch { return { answered: false, id: null } } // CHAT-V2-FIX-K2
} // CHAT-V2-FIX-K2
// The primary companion Settings' Companions section draws. The companions GET answers Felix both for "chose Felix" and for "chose nothing", so with the Studio chat on the choice route decides, the // CHAT-V2-FIX-K2
// same answer the chat reads: nothing chosen is Maya (the chat's default), a choice is that companion. Not answered (or the switch off): the server's own answer, as before. // CHAT-V2-FIX-K2
export function settingsPrimaryCompanionId(serverPrimaryId: string, choice: CompanionChoiceRead | null | undefined): string { // CHAT-V2-FIX-K2
  if (!studioCompanionOn() || !choice || !choice.answered) {
    return studioCompanionOn() && studioStockOnlyOn() && isOwnCompanion(serverPrimaryId) ? DEFAULT_COMPANION_ID : serverPrimaryId
  }
  const chosenId = studioStockOnlyOn() && isOwnCompanion(choice.id) ? null : choice.id
  return chosenId ?? DEFAULT_COMPANION_ID // CHAT-V2-FIX-K2
} // CHAT-V2-FIX-K2
// Settings' read of the account's companions (any { ok, primaryCompanionId }), with the primary the chat will use. Switch off: the same promise back, nothing asked. On: one more GET (the choice route) once the // CHAT-V2-FIX-K2
// companions answered, and only for an answer that was ok (a failed read keeps its own default). // CHAT-V2-FIX-K2
export function withCompanionChoice<T extends { ok: boolean; primaryCompanionId: string; pilotHumanAvailable?: true }>(pending: Promise<T>, fetchFn?: CompanionFetch | null): Promise<T> { // CHAT-V2-FIX-K2
  if (!studioCompanionOn()) return pending // CHAT-V2-FIX-K2
  return pending.then(async result => (result && result.ok ? { ...result, primaryCompanionId: settingsPrimaryCompanionId(result.primaryCompanionId, await fetchCompanionChoice(fetchFn, result.pilotHumanAvailable)) } : result)) // CHAT-V2-FIX-K2
} // CHAT-V2-FIX-K2

/** The route's answer read strictly. 404 (the My companions flags off, or signed out) is an answer: no choice. 200: the companion the account CHOSE (`choice`, the choice route's answer, decides when
 *  the answer names a primary: chosen false or missing is no choice, Maya; not asked or no answer yet is not an answer) when it is a cast member or one of the listed own companions (its name and voice
 *  from the list); no primary (the primary-companion flag off): no choice. Any other status or body: not an answer. */
export function readAccountCompanion(status: unknown, json: unknown, choice?: CompanionChoiceRead): AccountCompanionRead {
  if (status === 404) return { settled: true, choice: null, owned: [] }
  if (status !== 200 || !isRecord(json) || !Array.isArray(json.companions)) return ACCOUNT_UNREAD
  const stockOnly = studioStockOnlyOn()
  const listed = new Map<string, { name: string; voiceId: string | null }>()
  if (!stockOnly) {
    for (const item of json.companions) {
      if (!isRecord(item) || !isOwnCompanion(item.id) || listed.has(item.id)) continue
      const name = cleanCompanionName(item.displayName)
      if (!name) continue
      const profile = isRecord(item.presenter_profile) ? item.presenter_profile : null
      const voiceId = profile && typeof profile.voice_id === 'string' && VOICES.includes(profile.voice_id) ? profile.voice_id : null
      listed.set(item.id, { name, voiceId })
    }
  }
  const owned = [...listed.keys()]
  const named = own(json, 'primary_companion_id') // CHAT-V2-FIX-K: Felix here may be the server's fallback, so the choice route decides
  if (named && !choice?.answered) return ACCOUNT_UNREAD // CHAT-V2-FIX-K
  const primary: unknown = named ? choice!.id : undefined // CHAT-V2-FIX-K
  const pilotHumanAvailable = studioCompanionOn() && isHumanCompanionUatOrigin() && json.pilot_human_available === true
  if (pilotHumanAvailable && isReleasedHumanCompanionId(primary)) {
    const { name, voice } = RELEASED_HUMAN_COMPANIONS[primary]
    return { settled: true, choice: { id: primary, name, voiceId: voice }, owned, pilotHumanAvailable: true }
  }
  const capability = pilotHumanAvailable ? { pilotHumanAvailable: true as const } : {}
  const castChoice = isCastCompanion(primary) ? companionLockOf(primary) : null
  if (castChoice) return { settled: true, choice: { ...castChoice, voiceId: null }, owned, ...capability }
  const mine = !stockOnly && isOwnCompanion(primary) ? listed.get(primary) : undefined
  return { settled: true, choice: mine ? { id: primary as string, name: mine.name, voiceId: mine.voiceId } : null, owned, ...capability }
}

function canUseHumanCompanion(id: string, account: AccountCompanionRead): boolean {
  return !isReleasedHumanCompanionId(id) ||
    (account.settled && account.pilotHumanAvailable === true && studioCompanionOn() && isHumanCompanionUatOrigin())
}

// ---- which companion ---------------------------------------------------------------------------------------------------------------------------------------------
export function resolveCompanion(input: { echo?: CompanionLock | null; lock?: CompanionLock | null; account: AccountCompanionRead }): StudioCompanion {
  const stockOnly = studioStockOnlyOn()
  const drawable = (lock: CompanionLock): boolean =>
    (!stockOnly || !isOwnCompanion(lock.id)) &&
    canUseHumanCompanion(lock.id, input.account) &&
    (!isOwnCompanion(lock.id) || !input.account.settled || input.account.owned.includes(lock.id))
  const voiceOf = (id: string): string | null => isReleasedHumanCompanionId(id)
    ? RELEASED_HUMAN_COMPANIONS[id].voice
    : input.account.choice && input.account.choice.id === id ? input.account.choice.voiceId : null
  const locked = input.echo ? { lock: input.echo, from: 'director' as const } : input.lock ? { lock: input.lock, from: 'lock' as const } : null
  if (locked) {
    if (stockOnly && isOwnCompanion(locked.lock.id)) return view(MAYA_LOCK, locked.from, null)
    return drawable(locked.lock) ? view(locked.lock, locked.from, voiceOf(locked.lock.id)) : MAYA
  }
  const choice = input.account.choice
  return choice && drawable(choice) ? view(choice, 'settings', voiceOf(choice.id)) : MAYA
}

// ---- this device's lock per conversation -------------------------------------------------------------------------------------------------------------------------
export interface CompanionStorage { getItem(key: string): string | null; setItem(key: string, value: string): void }
interface LockFile { v: 1; by: Record<string, CompanionLock>; order: string[] }
/** A conversation id that can hold a lock: a real id (the new-chat placeholder "new" and an empty id cannot). */
export function isLockableSession(session: unknown): session is string {
  return typeof session === 'string' && session !== 'new' && session.length <= 128 && /^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(session)
}
function readFile(storage: CompanionStorage | null | undefined): LockFile {
  try {
    const parsed = JSON.parse(storage?.getItem(COMPANION_LOCK_KEY) || '{}') as unknown
    if (!isRecord(parsed) || !isRecord(parsed.by) || !Array.isArray(parsed.order)) return { v: 1, by: {}, order: [] }
    const by: Record<string, CompanionLock> = {}
    for (const [session, value] of Object.entries(parsed.by)) {
      const lock = isLockableSession(session) && isRecord(value) ? companionLockOf(value.id, value.name) : null
      if (lock) by[session] = lock
    }
    return { v: 1, by, order: parsed.order.filter((session): session is string => typeof session === 'string' && own(by, session)) }
  } catch { return { v: 1, by: {}, order: [] } }
}
export function readCompanionLock(storage: CompanionStorage | null | undefined, session: unknown): CompanionLock | null {
  if (!isLockableSession(session)) return null
  const file = readFile(storage)
  return own(file.by, session) ? file.by[session]! : null
}
/** Locks a conversation to a companion. An existing lock is never changed, except by Director's own echo (replace). Keeps the newest COMPANION_LOCK_MAX. A storage that throws is not an error. */
export function writeCompanionLock(storage: CompanionStorage | null | undefined, session: unknown, lock: CompanionLock | null, replace = false): boolean {
  if (!storage || !isLockableSession(session) || !lock) return false
  const clean = companionLockOf(lock.id, lock.name)
  if (!clean) return false
  const file = readFile(storage)
  const had = own(file.by, session) ? file.by[session]! : null
  if (had && (!replace || (had.id === clean.id && had.name === clean.name))) return false
  file.by[session] = clean
  file.order = [...file.order.filter(id => id !== session), session]
  while (file.order.length > COMPANION_LOCK_MAX) delete file.by[file.order.shift() as string]
  try { storage.setItem(COMPANION_LOCK_KEY, JSON.stringify(file)); return true } catch { return false }
}

// ---- the wire ----------------------------------------------------------------------------------------------------------------------------------------------------
/** The two handshake params for a settled companion (both or none). */
export function companionHandshake(lock: CompanionLock | null | undefined, humanAuthorized = false): { companion_id: string; companion_name: string } | null {
  const clean = lock ? companionLockOf(lock.id, lock.name) : null
  if (!clean || (isReleasedHumanCompanionId(clean.id) && (!humanAuthorized || !studioCompanionOn() || !isHumanCompanionUatOrigin()))) return null
  if (studioStockOnlyOn() && isOwnCompanion(clean.id)) return { companion_id: MAYA_LOCK.id, companion_name: MAYA_LOCK.name }
  return { companion_id: clean.id, companion_name: clean.name }
}
/** Director's echo (sync_response.payload.companion = { id, name }), read strictly; anything else is no echo. */
export function companionFromEcho(value: unknown): CompanionLock | null {
  return isRecord(value) ? companionLockOf(value.id, value.name) : null
}

// ---- the chat's words for a companion ----------------------------------------------------------------------------------------------------------------------------
/** The words that name the companion (PK-2012-K's CHAT_V2_WORDS and slice D's busy line say Maya): the same sentences with the companion's name. */
export function companionWords(name: string) {
  return {
    companion: name,
    withCompanion: `with ${name}`,
    headerLabel: `Chat with ${name}`,
    online: `${name} is online`,
    offline: `${name} is offline`,
    call: `Call ${name}`,
    video: `Video call with ${name}`,
    mic: `Talk to ${name}`,
    busyHint: `${name} is working. Starters will be available when this step finishes.`,
    tip: COMPANION_TIP,
  }
}
/** A header line that starts with "with Maya" (PK-2012-K's chatV2Header) with the companion's name instead. */
export function companionLine(line: string, mayaWith: string, name: string): string {
  return line.startsWith(mayaWith) ? companionWords(name).withCompanion + line.slice(mayaWith.length) : line
}

// ---- the store: the one place the socket hook, the call and the chat's parts meet --------------------------------------------------------------------------------
function deviceStorage(): CompanionStorage | null {
  try { return typeof window !== 'undefined' ? window.localStorage : null } catch { return null }
}
export type CompanionFetch = (input: string, init?: { method?: 'GET'; credentials?: 'same-origin'; cache?: 'no-store' }) => Promise<{ status: number; json(): Promise<unknown> }>

function createStore() {
  let storageOf: () => CompanionStorage | null = deviceStorage
  let session: string | null = null
  let account: AccountCompanionRead = ACCOUNT_UNREAD
  let reading: Promise<void> | null = null
  let readAt = 0
  const echoes = new Map<string, CompanionLock>()
  const temporaryLocks = new Map<string, CompanionLock>()
  const listeners = new Set<() => void>()
  let current: StudioCompanion = MAYA

  const lockFor = (id: string) => readCompanionLock(storageOf(), id) ?? temporaryLocks.get(id) ?? null
  const resolveFor = (id: string | null): StudioCompanion => resolveCompanion({ echo: id ? echoes.get(id) ?? null : null, lock: id ? lockFor(id) : null, account })
  const publish = () => {
    const next = resolveFor(session)
    if (next.id === current.id && next.name === current.name && next.from === current.from && next.voiceId === current.voiceId) return
    current = next
    for (const listener of [...listeners]) listener()
  }
  const stockLock = (lock: CompanionLock): CompanionLock =>
    studioStockOnlyOn() && isOwnCompanion(lock.id) ? MAYA_LOCK : lock
  /** A conversation is locked the first time its companion is settled: Director's echo, an existing lock, or the account's answer (its choice, else Maya). Returns the lock, or null while unsettled. */
  const settle = (id: string | null): CompanionLock | null => {
    if (!isLockableSession(id)) return null
    const echo = echoes.get(id)
    if (echo) return canUseHumanCompanion(echo.id, account) ? stockLock(echo) : null
    const lock = lockFor(id)
    if (lock) return canUseHumanCompanion(lock.id, account) ? stockLock(lock) : null
    if (!account.settled) return null
    const pick = account.choice ? stockLock({ id: account.choice.id, name: account.choice.name }) : MAYA_LOCK
    if (!canUseHumanCompanion(pick.id, account)) return null
    if (!writeCompanionLock(storageOf(), id, pick)) {
      temporaryLocks.set(id, pick)
      if (temporaryLocks.size > COMPANION_LOCK_MAX) temporaryLocks.delete(temporaryLocks.keys().next().value!)
    }
    return pick
  }

  const api = {
    /** The companion of the conversation on screen (Maya until something is known). The same object until it changes. */
    get: (): StudioCompanion => current,
    hasCurrentLock(id: string | null, companionId: string): boolean {
      return isLockableSession(id) && id === session && current.id === companionId
        && (current.from === 'lock' || current.from === 'director')
    },
    subscribe(listener: () => void): () => void { listeners.add(listener); return () => { listeners.delete(listener) } },
    /** The conversation on screen (the call hook says, from the page's session key). It is locked once its companion is settled. */
    setSession(id: string | null | undefined): void { session = typeof id === 'string' && id ? id : null; settle(session); publish() },
    /** The account's answer. The conversation on screen is locked by it if it had no lock yet. */
    setAccount(read: AccountCompanionRead): void { account = read; if (read.settled) readAt = Date.now(); settle(session); publish() },
    /** GET /api/avatar/companions (and, when it names a primary, GET /api/avatar/companion-choice), once at a time. `fresh`: read again (the Builder came back from Settings) unless a read answered in the last 3 s. Never throws. */
    readAccount(fetchFn: CompanionFetch | null | undefined, fresh = false): Promise<void> {
      if (reading) return reading
      if (account.settled && (!fresh || Date.now() - readAt < 3000)) return Promise.resolve()
      if (typeof fetchFn !== 'function') return Promise.resolve()
      if (account.settled) account = { settled: false, choice: account.choice, owned: account.owned } // until it answers, nothing new is locked with the old answer (what is drawn stays)
      reading = (async () => {
        let next: AccountCompanionRead = { settled: false, choice: account.choice, owned: account.owned }
        try {
          const init = { method: 'GET', credentials: 'same-origin', cache: 'no-store' } as const
          const response = await fetchFn(COMPANIONS_ROUTE, init)
          const status = response && typeof response.status === 'number' ? response.status : 0
          const body = status === 200 ? await response.json() : null
          let choice: CompanionChoiceRead | undefined // CHAT-V2-FIX-K: asked only when the answer names a primary (the primary-companion flag on)
          if (isRecord(body) && own(body, 'primary_companion_id')) { // CHAT-V2-FIX-K
            choice = await fetchCompanionChoice(fetchFn, body.pilot_human_available === true) // CHAT-V2-FIX-K2
          } // CHAT-V2-FIX-K
          const read = readAccountCompanion(status, body, choice)
          if (read.settled) next = read
        } catch { /* not an answer: nothing is locked from it */ }
        reading = null
        api.setAccount(next)
      })()
      return reading
    },
    /** Director's echo for a conversation: it wins, and becomes this device's lock too. */
    echo(id: string, value: unknown): void {
      const lock = companionFromEcho(value)
      if (!lock || !isLockableSession(id) || !canUseHumanCompanion(lock.id, account)) return
      const locked = echoes.get(id) ?? lockFor(id)
      if (locked && !canUseHumanCompanion(locked.id, account)) return
      echoes.set(id, lock)
      if (!(studioStockOnlyOn() && isOwnCompanion(lock.id))) writeCompanionLock(storageOf(), id, lock, true)
      if (id === session) publish()
    },
    /** The handshake's two params for this socket's conversation, once its companion is settled (it is locked then); nothing while it is not. */
    handshake(params: { set(name: string, value: string): void }, id: string): void {
      const wire = companionHandshake(settle(id), account.pilotHumanAvailable === true)
      if (wire) { params.set('companion_id', wire.companion_id); params.set('companion_name', wire.companion_name) }
      if (id === session) publish()
    },
    /** Tests: another storage, and a clean slate. */
    useStorage(fn: () => CompanionStorage | null): void { storageOf = fn },
    reset(): void { session = null; account = ACCOUNT_UNREAD; reading = null; readAt = 0; echoes.clear(); temporaryLocks.clear(); current = MAYA; storageOf = deviceStorage },
  }
  return api
}
export const studioCompanionStore = createStore()
