"use client"
// "This computer" on the Knowledge sources page (KN-2, KN-3, KN-7, KN-21; WP-7b). The folder is the browser's own (lib/knowledge-local.ts, WP-8): the person chooses one with the browser's picker
// (Chrome and Edge), its handle stays in this browser's IndexedDB, and nothing is uploaded or sent anywhere from this page. Pause and "stop using it" change only that handle.
// `enabled` false: nothing is read and the page is exactly as it was (the hook still runs, and does nothing).
import { useCallback, useEffect, useState } from "react"
import { chooseLocalFolder, forgetLocalFolder, getLocalFolder, localFolderSupported, setLocalFolderPaused } from "@/lib/knowledge-local"

export interface LocalFolderState { supported: boolean; folder: { name: string; paused: boolean } | null }

export function useLocalFolder(enabled: boolean) {
  const [state, setState] = useState<LocalFolderState>({ supported: false, folder: null })
  const reread = useCallback(async () => {
    if (!enabled) return
    const folder = await getLocalFolder()
    setState({ supported: localFolderSupported(), folder })
  }, [enabled])
  useEffect(() => { void reread() }, [reread])
  return {
    ...state,
    /** Ask the browser for one folder. Call it straight from a click (the picker needs the person's gesture): nothing is awaited before it. true = a folder was chosen. */
    choose: async (): Promise<boolean> => { const r = await chooseLocalFolder(); await reread(); return r !== null },
    pause: async (paused: boolean) => { await setLocalFolderPaused(paused); await reread() },
    forget: async () => { await forgetLocalFolder(); await reread() },
  }
}
