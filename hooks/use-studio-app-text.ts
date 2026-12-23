import { useEffect, useRef } from 'react'
import { APP_TEXT_ARRIVAL_CHARS, STUDIO_APP_TEXT_MARK_ENABLED, appTextEmptiedBox, appTextFilledBox, appTextMounted, appTextMovedTo } from '@/lib/studio-app-text'

/**
 * NEXT_PUBLIC_STUDIO_APP_TEXT_MARK_ENABLED (default off; lib/studio-app-text.ts): keeps the memory of the words Studio itself put in the message box (a prefill,
 * a starter, a staged brief, a "/" command's words) in step with the box. The page mounts it once, with the box's text and the session it is on.
 *  - at mount: the memory is read back (a reload, a session reopened); nothing is cleared;
 *  - in the commit where the session changes: nothing is cleared; a box that has words and was not set by Studio's own code goes with the person (its strings
 *    move to the new session);
 *  - in the same session, a box that goes from words to empty hands what it held (the strings, and its own last text) to the past; words that ARRIVE at once
 *    (from empty, or the text grows by APP_TEXT_ARRIVAL_CHARS or more in one commit: an undo, an amend or Resume put-back, a paste) take back the past strings
 *    standing in them or sharing a run of 3 words with them that the box did not have (and copy the same strings still held in another session's box).
 *    Typing key by key never arrives at once.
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
    if (hadText && !hasText) appTextEmptiedBox(session, before.draft)
    else if (hasText && (!hadText || draft.length - before.draft.length >= APP_TEXT_ARRIVAL_CHARS)) appTextFilledBox(session, draft, before.draft)
  }, [session, draft])
}
