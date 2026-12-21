"use client"

// PK-2012-P slice V (NEXT_PUBLIC_STUDIO_CHAT_V2, default off; F1): the header's one "Show canvas" and the canvas's one "Back to Maya" pill, in place of the Slides | Director strip. The page draws the pill only with the switch on
// (and the header only exists with it on), so with the switch off neither is ever mounted. Presentation only: both buttons call handlers the page already had (the stage gate's own ask, revealStudioStage, and the strip's old
// Director handler); nothing is sent or fetched. The decisions and the store they read are in lib/studio-chat-v2-fix-v.ts.
import React from "react"
import { useStudioStageShowCanvas } from "@/lib/studio-stage-open-gate"
import { CHAT_V2_FIX_V_WORDS, chatV2BackCompanion, chatV2BackPill, chatV2PaneStore, chatV2ShowCanvasButton, chatV2ShowCanvasClick, useChatV2PaneSnapshot } from "@/lib/studio-chat-v2-fix-v"
import "./studio-chat-v2-fix-v.css"

/** After a click the control that was clicked is gone (the chat and the canvas swap places), so keyboard focus goes to its twin on the other side, once the page has drawn it; nothing if there is none (a wide window). */
function handFocusTo(selector: string): void {
  if (typeof window === "undefined" || typeof window.requestAnimationFrame !== "function") return
  window.requestAnimationFrame(() => { window.requestAnimationFrame(() => { document.querySelector<HTMLElement>(selector)?.focus() }) })
}

/** The Maya header's "Show canvas" (the text button of the header's own "Reconnect" look), left of Call. Nothing while the stage is already beside the chat or on show. */
export function StudioChatV2ShowCanvas() {
  const pane = useChatV2PaneSnapshot()
  const askGate = useStudioStageShowCanvas() // non-null only while the stage gate holds the stage back (its own latch, unchanged)
  if (!chatV2ShowCanvasButton({ on: pane.on, gateClosed: askGate !== null, overlay: pane.overlay, chatVisible: pane.chatVisible })) return null
  return <button type="button" data-studio-chat-v2-text-button="true" data-studio-chat-v2-show-canvas="true" onClick={() => { chatV2ShowCanvasClick(askGate, chatV2PaneStore); handFocusTo("[data-studio-chat-v2-back-pill]") }}>{CHAT_V2_FIX_V_WORDS.showCanvas}</button>
}

/**
 * The canvas's pill, where the pane strip's 36 px band was (a direct child of the workspace, so the stylesheet keys the band to it). It carries the strip's own marker, data-studio-workspace-switch, so every rule that already
 * knows that bar (the sideways phone stage and the phone full screen hide it, a click on it counts as steering by hand for the build-follow, shortcuts leave it alone) treats the pill the same way. While the pill is not shown
 * it draws a hidden marker instead, so the stylesheet can take the band away from the chat view for as long as the switch is on.
 */
export function StudioChatV2Back() {
  const pane = useChatV2PaneSnapshot()
  const companion = chatV2BackCompanion()
  if (!chatV2BackPill({ on: pane.on, stageShowing: pane.stageShowing })) return <span data-studio-chat-v2-pane="none" hidden />
  return (
    <div data-studio-workspace-switch="true" data-studio-chat-v2-pane="back" role="group" aria-label={CHAT_V2_FIX_V_WORDS.backGroup(companion.name)}>
      <button type="button" data-studio-chat-v2-back-pill="true" onClick={() => { chatV2PaneStore.showChat(); handFocusTo("[data-studio-chat-v2-show-canvas]") }}>
        <img src={companion.photo} alt="" width={20} height={20} draggable={false} />
        <span>{CHAT_V2_FIX_V_WORDS.back(companion.name)}</span>
      </button>
    </div>
  )
}
