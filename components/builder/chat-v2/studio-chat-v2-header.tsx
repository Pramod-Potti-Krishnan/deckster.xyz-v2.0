"use client"

// PK-2012-K (NEXT_PUBLIC_STUDIO_CHAT_V2, default off): the chat panel's top bar (T3). Presentation only: every fact is one the page already holds (the socket's state, the deck's
// name and slide count, the viewer's save state through the top bar's own store, the call's start handler, the past-chats panel and the new-chat handler) and every button calls the
// page's existing handler. The page draws it only with the switch on; the old header is then hidden by the stylesheet (studio-chat-v2.css), so nothing of it is lost while it stays mounted.
import React, { useSyncExternalStore, type ReactNode } from "react"
import { PanelLeftOpen, Phone, SquarePen, Video } from "lucide-react"
import { CHAT_V2_MAYA_PHOTO, CHAT_V2_WORDS, chatV2Connection, chatV2Header } from "@/lib/studio-chat-v2"
import { getStudioDeckSaveState, subscribeStudioDeckSaveState, type StudioDeckSaveState } from "@/lib/studio-top-bar-v2"
import type { VoiceCallComposerProps } from "@/lib/studio-voice-call-ui"
import type { DirectorReconnectStatus } from "@/lib/director-reconnect-policy"
import type { StudioDirectorConnectionState } from "../chat/studio-welcome"
import { StudioChatV2ShowCanvas } from "./studio-chat-v2-fix-v" // CHAT-V2-FIX-V (PK-2012-P slice V): the one "Show canvas", in place of the gate's own button
import "./studio-chat-v2.css"
import { CHAT_V2_WORDS as CHAT_V2_MAYA_WORDS, chatV2Header as chatV2MayaHeader, type ChatV2HeaderInput } from "@/lib/studio-chat-v2" // CHAT-V2-FIX-K (PK-2012-P slice K, F10; NEXT_PUBLIC_STUDIO_CHAT_V2, default off): the Maya words under their own names, for the companion's words below
import { companionLine, companionWords, useStudioCompanion } from "@/hooks/use-studio-companion" // CHAT-V2-FIX-K
import "./studio-chat-v2-companion.css" // CHAT-V2-FIX-K: the companion's rules (they match only once the switch has marked the page root)

const noState = (): StudioDeckSaveState => null

export interface StudioChatV2HeaderProps {
  connectionState: StudioDirectorConnectionState
  reconnectStatus?: DirectorReconnectStatus
  isLoadingSession?: boolean
  /** The page's own connect(), drawn as "Reconnect" only once the retries are used up (as the old header did with NEXT_PUBLIC_STUDIO_CHAT_RECONNECT). */
  onReconnect?: () => void
  hasDeck: boolean
  deckName?: string | null
  slideCount?: number | null
  /** The hygiene flag's unsaved session (no history row yet): "saved" is not said. */
  sessionUnsaved?: boolean
  /** The call's start handler and state (NEXT_PUBLIC_STUDIO_VOICE_CALL); absent, Call and Video are not drawn. */
  voiceCall?: VoiceCallComposerProps | null
  onHistory: () => void
  historyOpen?: boolean
  onNewChat: () => void
  /** Anything the old header drew in its actions slot (the interactive Director call entry). */
  actions?: ReactNode
}

const ICON = { size: 18, strokeWidth: 1.8, "aria-hidden": true as const }

export function StudioChatV2Header({ connectionState, reconnectStatus, isLoadingSession = false, onReconnect, hasDeck, deckName, slideCount, sessionUnsaved = false,
  voiceCall, onHistory, historyOpen = false, onNewChat, actions }: StudioChatV2HeaderProps) {
  const saveState = useSyncExternalStore(subscribeStudioDeckSaveState, getStudioDeckSaveState, noState)
  const companion = useStudioCompanion() // CHAT-V2-FIX-K: the conversation's companion (Maya until another is known; always Maya with the switch off)
  const CHAT_V2_WORDS = { ...CHAT_V2_MAYA_WORDS, ...companionWords(companion.name) }, CHAT_V2_MAYA_PHOTO = companion.photo, chatV2Header = (input: ChatV2HeaderInput) => { const head = chatV2MayaHeader(input); return { ...head, line: companionLine(head.line, CHAT_V2_MAYA_WORDS.withCompanion, companion.name) } } // CHAT-V2-FIX-K: these three shadow the module's Maya names in this component only, so every line below draws the companion
  const head = chatV2Header({ hasDeck, deckName, slideCount, saveState, sessionUnsaved })
  const link = chatV2Connection(connectionState, reconnectStatus, isLoadingSession)
  const line = link.words ? `${CHAT_V2_WORDS.withCompanion} · ${link.words}` : head.line
  const reconnect = onReconnect && !isLoadingSession && (connectionState === "disconnected" || connectionState === "error") && reconnectStatus === "exhausted"
  const callBlocked = !voiceCall || voiceCall.disabled || voiceCall.busy
  return (
    <header data-studio-chat-v2-header="true" role="group" aria-label={CHAT_V2_WORDS.headerLabel}>
      <span data-studio-chat-v2-avatar="header" data-online={link.dot} title={CHAT_V2_WORDS.tip}>{/* CHAT-V2-FIX-K: the one-line tooltip, "Change your companion in Settings" */}
        <img src={CHAT_V2_MAYA_PHOTO} alt={CHAT_V2_WORDS.companion} width={38} height={38} draggable={false} />
        <span data-studio-chat-v2-dot={link.dot} role="img" aria-label={link.dot === "online" ? CHAT_V2_WORDS.online : CHAT_V2_WORDS.offline} />
      </span>
      <span data-studio-chat-v2-heading="true">
        <strong data-studio-chat-v2-title="true" title={head.title}>{head.title}</strong>
        <span data-studio-chat-v2-line="true" role="status" aria-live="polite">{line}</span>
      </span>
      <span data-studio-chat-v2-actions="true">
        {reconnect ? <button type="button" data-studio-chat-reconnect="true" data-studio-chat-v2-text-button="true" aria-label="Reconnect to Director" onClick={() => onReconnect?.()}>Reconnect</button> : null}
        <StudioChatV2ShowCanvas />{/* CHAT-V2-FIX-V (PK-2012-P slice V, F1): the one "Show canvas": while the stage gate holds the stage back (as the gate's own button did) and, in a narrow window, whenever the chat is on show */}
        {actions}
        {voiceCall ? <>
          <button type="button" data-studio-chat-v2-icon-button="call" aria-label={CHAT_V2_WORDS.call} title={CHAT_V2_WORDS.call} disabled={callBlocked} onMouseDown={event => event.preventDefault()} onClick={() => voiceCall.onStart("audio")}><Phone {...ICON} /></button>
          <button type="button" data-studio-chat-v2-icon-button="video" aria-label={CHAT_V2_WORDS.video} title={CHAT_V2_WORDS.video} disabled={callBlocked} onMouseDown={event => event.preventDefault()} onClick={() => voiceCall.onStart("video")}><Video {...ICON} /></button>
        </> : null}
        <button type="button" data-studio-chat-v2-icon-button="history" aria-label={CHAT_V2_WORDS.history} title={CHAT_V2_WORDS.history} aria-expanded={historyOpen} onClick={() => onHistory()}><PanelLeftOpen {...ICON} /></button>
        <button type="button" data-studio-chat-v2-icon-button="new" aria-label={CHAT_V2_WORDS.newChat} title={CHAT_V2_WORDS.newChat} onClick={() => onNewChat()}><SquarePen {...ICON} /></button>
      </span>
    </header>
  )
}
