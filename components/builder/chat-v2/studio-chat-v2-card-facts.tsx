"use client"

/**
 * PK-2012-L slice B (NEXT_PUBLIC_STUDIO_CHAT_V2, default off): the few page facts the v2 cards need and cannot get from their own props, published by ONE line on the Builder page (a component that
 * draws nothing) and read by the cards. Nothing is sent, stored or fetched.
 *  - the speed of an agent run: agent frames do not carry it and the page puts the level back to Auto after a run, so the level is latched when a message is sent (the page's awaiting-reply goes
 *    from false to true) and handed to the run whose id appears next (U13);
 *  - whether a build is running, and whether it is held (the bar with Resume is showing), for the recovery card's words (U15).
 */
import { useEffect, useRef, useSyncExternalStore } from "react"
import type { ThinkingLevel } from "@/lib/studio-thinking-levels"

export interface ChatV2CardFacts {
  /** The level latched at the last send that no run has taken yet (null: none since the last run). */
  pendingLevel: ThinkingLevel | null
  /** The run whose speed is known, and that speed (as sent). */
  runId: string | null
  runLevel: ThinkingLevel | null
  held: boolean
  building: boolean
}
const EMPTY: ChatV2CardFacts = { pendingLevel: null, runId: null, runLevel: null, held: false, building: false }

export function createChatV2CardFactsStore() {
  let facts = EMPTY
  const listeners = new Set<() => void>()
  return {
    get: () => facts,
    set(next: ChatV2CardFacts) {
      if (next.pendingLevel === facts.pendingLevel && next.runId === facts.runId && next.runLevel === facts.runLevel && next.held === facts.held && next.building === facts.building) return
      facts = next
      listeners.forEach(listener => listener())
    },
    reset() { facts = EMPTY; listeners.forEach(listener => listener()) },
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener) } },
  }
}
export type ChatV2CardFactsStore = ReturnType<typeof createChatV2CardFactsStore>
export const chatV2CardFacts: ChatV2CardFactsStore = createChatV2CardFactsStore()

/** The next facts from the previous ones and what the page shows now: a send (sending false -> true) latches the level; a new run id takes the latched level (or, with none latched, the level
 * showing now: the level cannot change while the agent runs). Pure. */
export function nextChatV2CardFacts(prev: ChatV2CardFacts, wasSending: boolean, now: { level: ThinkingLevel | null; sending: boolean; runId: string | null; held: boolean; building: boolean }): ChatV2CardFacts {
  let { pendingLevel, runId, runLevel } = prev
  if (now.sending && !wasSending) pendingLevel = now.level
  if (now.runId !== null && now.runId !== runId) {
    runId = now.runId
    runLevel = pendingLevel ?? now.level
    pendingLevel = null
  }
  return { pendingLevel, runId, runLevel, held: now.held, building: now.building }
}

/** The page's one line: draws nothing, publishes the facts. */
export function ChatV2CardFacts({ level, sending, runId, held, building, store = chatV2CardFacts }: { level: ThinkingLevel | null; sending: boolean; runId: string | null; held: boolean; building: boolean; store?: ChatV2CardFactsStore }) {
  const wasSending = useRef(false)
  useEffect(() => {
    store.set(nextChatV2CardFacts(store.get(), wasSending.current, { level, sending, runId, held, building }))
    wasSending.current = sending
  }, [level, sending, runId, held, building, store])
  return null
}

export function useChatV2CardFacts(store: ChatV2CardFactsStore = chatV2CardFacts): ChatV2CardFacts {
  return useSyncExternalStore(store.subscribe, store.get, () => EMPTY)
}

/** The level an agent card names for run `runId`: the run's own when the facts already took it, else the level latched at the send (the cards can draw before the facts line's effect runs). */
export const chatV2RunLevel = (facts: ChatV2CardFacts, runId: string | null): ThinkingLevel | null =>
  runId !== null && facts.runId === runId ? facts.runLevel : facts.pendingLevel
