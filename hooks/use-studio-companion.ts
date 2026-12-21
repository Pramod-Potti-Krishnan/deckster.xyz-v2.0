"use client"

// PK-2012-P slice K (DECK-1, 21 Dec 2026; F10): the conversation's companion for every part of the Studio chat (header, thread, welcome, notes, box, call). Behind NEXT_PUBLIC_STUDIO_CHAT_V2 (inside the Studio
// shell, exact "true", default off): off, useStudioCompanion() is Maya and useStudioCompanionSession() is null, and nothing is read, written or asked for.
// The rules are lib/studio-companion.ts. Only useState and useEffect here (the older proofs mount the chat's parts with small hook runners that have those two).
import { useEffect, useState } from "react"
import { MAYA, studioCompanionOn, studioCompanionStore, type CompanionFetch, type StudioCompanion } from "@/lib/studio-companion"

export { COMPANION_TIP, companionLine, companionWords, type StudioCompanion } from "@/lib/studio-companion"

function pageFetch(): CompanionFetch | null {
  return typeof window !== "undefined" && typeof window.fetch === "function" ? (window.fetch.bind(window) as unknown as CompanionFetch) : null
}

// The account's companion is asked for as soon as the Builder's code loads, before the socket's first connect, so the first handshake of a new conversation can already carry it. Switch off: nothing.
if (typeof window !== "undefined" && studioCompanionOn()) void studioCompanionStore.readAccount(pageFetch())

/** After the first effect anywhere, the page is hydrated: a part drawn later starts from the store at once (no frame of Maya); during hydration every part starts as Maya, as the server drew it. */
let hydrated = false

/** The companion of the conversation on screen: Maya until something else is known (and always Maya with the switch off). */
export function useStudioCompanion(): StudioCompanion {
  const [companion, setCompanion] = useState<StudioCompanion>(() => (hydrated && studioCompanionOn() ? studioCompanionStore.get() : MAYA))
  useEffect(() => {
    hydrated = true
    if (!studioCompanionOn()) return
    const sync = () => setCompanion(studioCompanionStore.get())
    sync()
    return studioCompanionStore.subscribe(sync)
  }, [])
  return companion
}

/**
 * The one place that feeds the store (the call hook mounts it, once per Builder page): the conversation on screen, and a fresh read of the account's companion when the Builder comes back (Settings may have
 * changed it: new conversations use the new one). Also marks the page root with the companion (data-studio-chat-v2-companion and --cv2-companion-photo), which the chat's stylesheet reads: the 26 px photo
 * beside older Director messages, and no character switch during a call. Returns the conversation's companion with the switch on, null with it off.
 */
export function useStudioCompanionSession(sessionKey: string | null | undefined): StudioCompanion | null {
  const companion = useStudioCompanion()
  const on = studioCompanionOn()
  useEffect(() => { if (on) studioCompanionStore.setSession(sessionKey ?? null) }, [on, sessionKey])
  useEffect(() => { if (on) void studioCompanionStore.readAccount(pageFetch(), true) }, [on])
  useEffect(() => {
    if (!on || typeof document === "undefined") return
    const root = document.documentElement
    root.setAttribute("data-studio-chat-v2-companion", companion.id)
    root.style.setProperty("--cv2-companion-photo", `url("${companion.photoSmall}")`)
    return () => { root.removeAttribute("data-studio-chat-v2-companion"); root.style.removeProperty("--cv2-companion-photo") }
  }, [on, companion.id, companion.photoSmall])
  return on ? companion : null
}
