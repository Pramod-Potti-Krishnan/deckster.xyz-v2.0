// KN-17 "Before you share it: show the names of my documents" (WP-7b). Switch NEXT_PUBLIC_STUDIO_KNOWLEDGE_HIDE_NAMES, exact "true", default off, build-time (a literal env read so Next inlines it);
// like the other Studio switches it only counts inside the Studio v4 shell. Off, the toggle in the chat's "Before you share it" dialog is the Coming-soon tag it is today and nothing is requested.
// On, the toggle reads and saves the deck's `hide_doc_names` setting through Studio's own relay (app/api/studio/knowledge-hide-names/route.ts), which asks Layout (PUT /api/presentations/{id},
// honoured only while Layout's LAYOUT_DOC_NAME_HIDE_ENABLED is on). Every read fails soft to today's Coming-soon tag; a save Layout ignored reads back as not saved.
// Import-free (words, shapes and two fetches), so a plain-node test can load it. No token, no document name and no title is ever in what this file sends or keeps.

export const STUDIO_KNOWLEDGE_HIDE_NAMES = process.env.NEXT_PUBLIC_STUDIO_KNOWLEDGE_HIDE_NAMES === 'true'
/** The switch counts only inside the Studio v4 shell, like the other Studio switches. */
export const studioKnowledgeHideNamesOn = (): boolean => process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' && STUDIO_KNOWLEDGE_HIDE_NAMES

export const HIDE_NAMES_URL = '/api/studio/knowledge-hide-names'
export const HIDE_NAMES_NOT_SAVED = 'Could not be saved. Readers will still see the names of your documents.'
export const HIDE_NAMES_NO_ANSWER = 'Something went wrong. Please try again.'

export type HideNamesRead = { ok: true; hide: boolean } | { ok: false }
export type HideNamesSave = { ok: true; hide: boolean; saved: boolean } | { ok: false; error: string }

/** The relay's answer to a read: exactly `{ hide: boolean }`, or null. */
export function readHideAnswer(raw: unknown): { hide: boolean; saved?: boolean } | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const o = raw as Record<string, unknown>
  if (typeof o.hide !== 'boolean') return null
  return typeof o.saved === 'boolean' ? { hide: o.hide, saved: o.saved } : { hide: o.hide }
}

const url = (sessionId: string) => `${HIDE_NAMES_URL}?session=${encodeURIComponent(sessionId)}`

/** The deck's current setting for this chat. Never throws; anything unreadable is { ok: false } (the page then keeps today's Coming-soon tag). */
export async function readHideNames(sessionId: string, fetchImpl: typeof fetch = fetch): Promise<HideNamesRead> {
  try {
    const res = await fetchImpl(url(sessionId), { method: 'GET', cache: 'no-store' })
    if (!res.ok) return { ok: false }
    const a = readHideAnswer(await res.json().catch(() => null))
    return a ? { ok: true, hide: a.hide } : { ok: false }
  } catch { return { ok: false } }
}

/** Ask for the setting and read back what Layout holds. `saved` is true only when the read-back is what was asked for. Never throws. */
export async function saveHideNames(sessionId: string, hide: boolean, fetchImpl: typeof fetch = fetch): Promise<HideNamesSave> {
  try {
    const res = await fetchImpl(HIDE_NAMES_URL, { method: 'PUT', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ session_id: sessionId, hide }) })
    const data: unknown = await res.json().catch(() => null)
    const a = res.ok ? readHideAnswer(data) : null
    if (!a || typeof a.saved !== 'boolean') return { ok: false, error: HIDE_NAMES_NO_ANSWER }
    return { ok: true, hide: a.hide, saved: a.saved && a.hide === hide }
  } catch { return { ok: false, error: HIDE_NAMES_NO_ANSWER } }
}
