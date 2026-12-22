// PK-2012-P slice W (DECK-1, 22 Dec 2026; PK-2012-R truth trace, CHIEF CA2-574): Web search is OFF by default in the new Studio chat's Advanced options, behind its own switch.
// NEXT_PUBLIC_STUDIO_CHAT_V2_WEB_OFF, exact "true", default off, build-time (a literal env read, so Next inlines it). It counts only where the chat v2 box counts (studioChatV2On(): NEXT_PUBLIC_STUDIO_CHAT_V2 and NEXT_PUBLIC_STUDIO_V4_SHELL).
// WHY: PK-2012-L2 made Web search ON the default of the new box, and the box applies its default on the first load of every chat (onWeb(true)), so every typed brief went out as data.web_search = true; the old chat sent false.
// With Web on the Director latches has_web_search and researches even for Light and Medium, so a brief's own figures ("use only the figures below") competed with web research. Until a replay shows the brief's figures on the slides, the default is off.
// With the switch ON: (1) the default for Web search is OFF (Deep research and Your knowledge stay off; the speed stays left to Deckster); (2) the remembered choices live under a NEW storage key (prefs.v2), so a browser that already opened a chat
// under the L2 default (prefs.v1 holds last.web = true) does not keep Web search on: the v1 record is ignored, never migrated; (3) the Advanced footnote says so; (4) a person who turns Web search on still gets it, and it is remembered under the v2 key as before.
// With the switch OFF nothing here changes anything: every function below returns exactly what the base function it wraps returns. Pure: nothing here sends or fetches; the storage helpers take the storage they write to.
import { chatV2PrefsKey, chatV2ReadPrefs, chatV2WritePrefs, studioChatV2On, type ChatV2Prefs, type ChatV2Storage } from '@/lib/studio-chat-v2'

export const STUDIO_CHAT_V2_WEB_OFF = process.env.NEXT_PUBLIC_STUDIO_CHAT_V2_WEB_OFF === 'true'

/** The switch: exact "true", and only where the chat v2 box counts. */
export const studioChatV2WebOff = (): boolean => STUDIO_CHAT_V2_WEB_OFF && studioChatV2On()

/** What the Advanced footnote says with the switch on (one constant; with the switch off the box keeps K's own words). */
export const CHAT_V2_FIX_W_FOOTNOTE = "Web search is off by default so your brief's own figures are used. Turn it on to add research. Changes apply to this deck; we remember them for next time."

/** The defaults with the switch on: nothing researched unless the person turns it on; the speed is left to Deckster. */
export const CHAT_V2_FIX_W_DEFAULT_PREFS: Readonly<ChatV2Prefs> = Object.freeze({ speed: 'auto', web: false, deep: false, knowledge: false })

/** The new storage entry, one per signed-in account like the old one (prefs.v1). An old v1 record is never read with the switch on. */
export const chatV2FixWPrefsKey = (account: string): string => `deckster.studio-chat-v2.prefs.v2.${account}`

/** The words the box takes over K's own with the switch on; nothing with it off. */
export function chatV2FixWWords(): { footnote?: string } {
  return studioChatV2WebOff() ? { footnote: CHAT_V2_FIX_W_FOOTNOTE } : {}
}

/** The same storage with the one key K's helpers use for this account pointed at the v2 entry (so K's own read and write rules, the per-deck cap and the checks on what is read, apply unchanged). */
function underV2Key(storage: ChatV2Storage | null | undefined, account: string | null): ChatV2Storage | null {
  if (!storage || !account) return null
  const v1 = chatV2PrefsKey(account), v2 = chatV2FixWPrefsKey(account)
  return { getItem: key => storage.getItem(key === v1 ? v2 : key), setItem: (key, value) => storage.setItem(key === v1 ? v2 : key, value) }
}

/** K's chatV2ReadPrefs with the switch off, exactly. With it on: the v2 entry, and Web search off when nothing is stored (a v1 record is not looked at). */
export function chatV2FixWReadPrefs(storage: ChatV2Storage | null | undefined, account: string | null, deck: string | null): ReturnType<typeof chatV2ReadPrefs> {
  if (!studioChatV2WebOff()) return chatV2ReadPrefs(storage, account, deck)
  const read = chatV2ReadPrefs(underV2Key(storage, account), account, deck)
  return read.from === 'default' ? { prefs: { ...CHAT_V2_FIX_W_DEFAULT_PREFS }, from: 'default' } : read
}

/** K's chatV2WritePrefs with the switch off, exactly. With it on: written to the v2 entry. */
export function chatV2FixWWritePrefs(storage: ChatV2Storage | null | undefined, account: string | null, deck: string | null, prefs: ChatV2Prefs): void {
  if (!studioChatV2WebOff()) return chatV2WritePrefs(storage, account, deck, prefs)
  chatV2WritePrefs(underV2Key(storage, account), account, deck, prefs)
}
