// PK-2012-P slice V (DECK-1, 21 Dec 2026; PK: "all 11 fixes", F1): one "Show canvas" in the Maya header, a "Back to Maya" pill on the canvas, and no "Slides | Director" strip under the new chat.
// Same switch as PK-2012-K: NEXT_PUBLIC_STUDIO_CHAT_V2 (exact "true", default off, build-time; counts only with NEXT_PUBLIC_STUDIO_V4_SHELL), read through studioChatV2On(). No new flag. Off, nothing here is read or drawn.
//
// What PK saw (narrow and phone windows): the pane strip (Slides | Director | Edit) above Maya's header, plus a separate "Show canvas" in the header, and no clear way back from the canvas.
// Now, with the switch on:
//  - the page draws neither pane strip (the popups one, nor the older Stage | Chat | Inspector one);
//  - the Maya header draws ONE "Show canvas" button (left of Call) while the stage is held back (the gate's own latch, unchanged) or, in a narrow window (workspace 880 px or less), whenever the chat is the pane on show;
//  - the canvas draws ONE pill, "Back to Maya", where the strip's band was (narrow windows, while the stage is the pane on show); its name comes from chatV2BackCompanion(), the ONE place slice K swaps for the chosen companion.
// Wide view (two panes) stays as today (PK Q4: no "Hide canvas"). The Element / Slide inspectors still open on selection and have their own Close.
//
// The page and the two draw sites meet in a tiny store (the same shape as lib/studio-stage-open-gate.ts: the page publishes after render, the header and the canvas read), so the page needs no new prop and the header's
// own line is not widened. Pure decisions, then the store, then two hooks. Nothing here sends or fetches.
import { useLayoutEffect, useSyncExternalStore } from 'react'
import { CHAT_V2_MAYA_PHOTO, CHAT_V2_WORDS } from '@/lib/studio-chat-v2'
import { studioCompanionOn, studioCompanionStore } from '@/lib/studio-companion' // CHAT-V2-FIX-K (PK-2012-P slice K, F10; NEXT_PUBLIC_STUDIO_CHAT_V2 with the Studio shell, default off): the pill names the conversation's companion

/** The words of this change. The companion's name is always an argument (never typed into a string here). */
export const CHAT_V2_FIX_V_WORDS = {
  showCanvas: 'Show canvas',
  back: (name: string) => `Back to ${name}`,
  /** The group's name for a screen reader; the button itself is named by its visible words (so "Back to Maya" is both what is seen and what is said). */
  backGroup: (name: string) => `Back to the chat with ${name}`,
} as const

/** The one place the pill takes the companion from. Slice K (the chosen companion) replaces the body of this function and nothing else. */
export function chatV2BackCompanion(): { name: string; photo: string } {
  if (studioCompanionOn()) { const known = studioCompanionStore.get(); if (known.from !== 'default') return { name: known.name, photo: known.photo } } // CHAT-V2-FIX-K: the conversation's companion once one is known (Settings, this device's lock, or Director); until then the line below
  return { name: CHAT_V2_WORDS.companion, photo: CHAT_V2_MAYA_PHOTO }
}

// ---- decisions (pure) ---------------------------------------------------------------------------------------------------------------------------------------------
export interface ChatV2PaneFacts {
  /** The workspace is 880 px wide or less: one pane at a time (the page's studioOverlayWorkspace). */
  overlay: boolean
  chatVisible: boolean
  inspectorVisible: boolean
  /** The page's studioStageSelected (a "Slides" or "Show canvas" pick, or fullscreen). */
  stageSelected: boolean
}

/** The stage is the pane on show: the page's own expression for the old strip's "Slides" pressed state and the parity bus's `showing: 'slides'`. Wide and middle windows never count (the stage is beside the chat there). */
export function chatV2StageShowing(f: ChatV2PaneFacts): boolean {
  return f.overlay && (f.stageSelected || (!f.chatVisible && !f.inspectorVisible))
}

/** The header's "Show canvas": while the gate holds the stage back (as today, in any width), and in a narrow window while the chat is the pane on show (the strip's "Slides" button, now here). */
export function chatV2ShowCanvasButton(input: { on: boolean; gateClosed: boolean; overlay: boolean; chatVisible: boolean }): boolean {
  return input.on === true && (input.gateClosed === true || (input.overlay === true && input.chatVisible === true))
}

/** The canvas's "Back to Maya" pill: a narrow window, the stage on show. */
export function chatV2BackPill(input: { on: boolean; stageShowing: boolean }): boolean {
  return input.on === true && input.stageShowing === true
}

// ---- the store the page, the header and the canvas share -----------------------------------------------------------------------------------------------------------
export interface ChatV2PaneInput extends ChatV2PaneFacts {
  /** studioChatV2On() at the page. */
  on: boolean
  /** The page's revealStudioStage (opens the stage in a narrow window; nothing in a wide one). */
  openStage: () => void
  /** The strip's old "Director" handler: the chat pane, and the chat panel open. */
  openChat: () => void
}
export interface ChatV2PaneSnapshot {
  on: boolean
  overlay: boolean
  chatVisible: boolean
  stageShowing: boolean
}

const OFF: ChatV2PaneSnapshot = Object.freeze({ on: false, overlay: false, chatVisible: false, stageShowing: false })
const nothing = () => {}

export function createChatV2PaneStore() {
  let snapshot: ChatV2PaneSnapshot = OFF
  let openStage: () => void = nothing
  let openChat: () => void = nothing
  const listeners = new Set<() => void>()
  const same = (a: ChatV2PaneSnapshot, b: ChatV2PaneSnapshot) => a.on === b.on && a.overlay === b.overlay && a.chatVisible === b.chatVisible && a.stageShowing === b.stageShowing
  const set = (next: ChatV2PaneSnapshot) => {
    if (same(next, snapshot)) return
    snapshot = next
    for (const listener of [...listeners]) listener()
  }
  return {
    getSnapshot: (): ChatV2PaneSnapshot => snapshot,
    subscribe(listener: () => void): () => void { listeners.add(listener); return () => { listeners.delete(listener) } },
    /** The page, after each render. The handlers are kept as the latest ones without telling anyone; only a change of what is shown does. */
    publish(input: ChatV2PaneInput) {
      openStage = typeof input.openStage === 'function' ? input.openStage : nothing
      openChat = typeof input.openChat === 'function' ? input.openChat : nothing
      set({ on: input.on === true, overlay: input.overlay === true, chatVisible: input.chatVisible === true, stageShowing: input.on === true && chatV2StageShowing(input) })
    },
    /** The page goes: back to nothing. */
    reset() { openStage = nothing; openChat = nothing; set(OFF) },
    /** The header's click, and the pill's click: the page's own handlers. */
    showStage() { openStage() },
    showChat() { openChat() },
  }
}

export const chatV2PaneStore = createChatV2PaneStore()

/** The header's "Show canvas" click: the gate's own ask first (when it holds the stage back; the gate then opens and latches for the session, as it always did), then the page's own "open the stage" (narrow windows). */
export function chatV2ShowCanvasClick(askGate: (() => void) | null | undefined, store: Pick<ReturnType<typeof createChatV2PaneStore>, 'showStage'> = chatV2PaneStore): void {
  if (typeof askGate === 'function') askGate()
  store.showStage()
}

/** One read of the store (the server and the first client render see the same snapshot: the store only changes in the browser, after the page has rendered). */
export function useChatV2PaneSnapshot(): ChatV2PaneSnapshot {
  return useSyncExternalStore(chatV2PaneStore.subscribe, chatV2PaneStore.getSnapshot, chatV2PaneStore.getSnapshot)
}

/** The page: publishes this render's panes after the render (before paint) while the switch is on, and clears them when the page goes. With the switch off the first effect does nothing at all. */
export function useChatV2PanePublish(input: ChatV2PaneInput): void {
  useLayoutEffect(() => { if (input.on) chatV2PaneStore.publish(input) })
  useLayoutEffect(() => () => { chatV2PaneStore.reset() }, [])
}
