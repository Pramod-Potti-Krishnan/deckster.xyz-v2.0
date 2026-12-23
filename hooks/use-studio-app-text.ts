import { useEffect, useRef } from 'react'
import { STUDIO_APP_TEXT_MARK_ENABLED, appTextEmptiedBox, appTextFilledBox, appTextMounted, appTextMovedTo } from '@/lib/studio-app-text'

/**
 * NEXT_PUBLIC_STUDIO_APP_TEXT_MARK_ENABLED (default off; lib/studio-app-text.ts): keeps the memory of the words Studio itself put in the message box (a prefill,
 * a starter, a staged brief, a "/" command's words) in step with the box. The page mounts it once, with the box's text and the session it is on.
 *  - at mount: the memory is read back (a reload, a session reopened); nothing is cleared;
 *  - in the commit where the session changes: nothing is cleared; a box that has words and was not set by Studio's own code goes with the person (its strings
 *    move to the new session);
 *  - in the same session, a box that goes from words to empty hands what it held to the past; one that goes from empty to words takes back the past strings
 *    standing in it (an undo, an amend restore).
 * A send spends its strings by itself (the page's typed send). With the flag off the effect does nothing.
 */
export function useStudioAppText(draft: string, session: string | null): void {
  const seen = useRef<{ session: string | null; draft: string } | null>(null)
  useEffect(() => {
    if (!STUDIO_APP_TEXT_MARK_ENABLED) return
    const before = seen.current
    seen.current = { session, draft }
    const hasText = draft.trim().length > 0
    if (!before) { appTextMounted(session); return }
    if (before.session !== session) { appTextMovedTo(session, hasText); return }
    const hadText = before.draft.trim().length > 0
    if (hadText && !hasText) appTextEmptiedBox(session)
    else if (!hadText && hasText) appTextFilledBox(session, draft)
  }, [session, draft])
}
