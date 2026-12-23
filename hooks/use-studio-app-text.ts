import { useEffect } from 'react'
import { STUDIO_APP_TEXT_MARK_ENABLED, appTextSessionIs, clearAppText } from '@/lib/studio-app-text'

/**
 * NEXT_PUBLIC_STUDIO_APP_TEXT_MARK_ENABLED (default off; lib/studio-app-text.ts): keeps the page's memory of the words Studio itself put in the message box
 * (a prefill, a starter, a staged brief, a "/" command's words) in step with the box. The page mounts it once, with the box's text and the session it is on.
 * The memory is forgotten when the box is emptied (nothing Studio placed is left in it) and when the session changes; a send clears it by itself, with the
 * strings that went (the page's typed send). With the flag off the three effects below do nothing.
 */
export function useStudioAppText(draft: string, session: string | null): void {
  useEffect(() => { appTextSessionIs(session) }, [session])
  useEffect(() => { if (STUDIO_APP_TEXT_MARK_ENABLED && !draft.trim()) clearAppText() }, [draft])
  useEffect(() => () => clearAppText(), [])
}
