"use client"

/**
 * PK-2012-L slice C (NEXT_PUBLIC_STUDIO_CHAT_V2, default off): the page's own lines in the chat thread, in the approved design (Studio Chat · The Middle).
 *   useChatV2MidC        state for the three lines below; the Builder page calls it once and reaches its three handlers only with the switch on
 *   ChatV2MidCLines      at the end of the thread: U4 "Not sent" under the bubble that could not go (the speed echo's own bubble, failed), the U17 Maya line
 *                        "Your template is saved…" (instead of the toast), U22 "Opening a new chat…" in the new chat until its connection is open
 *   ChatV2ImportedSlides U17: the review card, "Imported slides · match with the original"
 *   ChatV2CancelIcon     U17: the line icon of "Cancel import"
 * The page imports this module always; its stylesheet only reaches markup the switch draws (K's chat header is its scope). Nothing here sends or stores anything.
 */
import React, { useCallback, useEffect, useRef, useState } from "react"
import { AlertTriangle, LayoutTemplate, LoaderCircle, Lock, X } from "lucide-react"
import { StudioSpeedEcho } from "@/components/builder/studio-speed-echo"
import type { SpeedEchoView } from "@/lib/studio-speed-perceived"
import type { TemplateIngestSlideFidelity } from "@/hooks/use-deckster-websocket-v2"
import { CHAT_V2_MAYA_PHOTO } from "@/lib/studio-chat-v2"
import { useStudioCompanion } from "@/hooks/use-studio-companion" // CHAT-V2-FIX-K (PK-2012-P slice K, F10; NEXT_PUBLIC_STUDIO_CHAT_V2, default off): the conversation's companion
import {
  CHAT_V2_MID_C_WORDS as W,
  CHAT_V2_OPENING_MAX_MS,
  chatV2MatchWords,
  chatV2NotSentShows,
  chatV2OpeningShows,
  type ChatV2NotSent,
  type ChatV2Opening,
} from "@/lib/studio-chat-v2-mid-c"
import "./studio-chat-v2-mid-c.css"

const ICON = { size: 15, strokeWidth: 1.8, "aria-hidden": true } as const
const SMALL = { size: 13, strokeWidth: 1.8, "aria-hidden": true } as const

export interface ChatV2MidCInput {
  /** The session the chat shows (currentSessionId || wsSessionId). */
  scopeKey: string | null | undefined
  /** The composer's text. */
  draft: string
  /** The socket is open (the page's isReady) and the session it is open for. */
  ready: boolean
  socketSessionId: string | null | undefined
  /** The session id right after the page opened a new chat (session.currentSessionIdRef.current). */
  readSessionId: () => string | null | undefined
}

export interface ChatV2MidCView {
  notSent: ChatV2NotSent | null
  templateSavedAt: number | null
  opening: boolean
}

export interface ChatV2MidC {
  view: ChatV2MidCView
  /** U4: the not-connected branch of the send: the words stay in the box, the thread says so. */
  notSent: (text: string, attachments: SpeedEchoView["attachments"]) => void
  /** U17: a template import finished (instead of the "Template saved" toasts). */
  templateSaved: () => void
  /** U22: the page's new-chat handler, wrapped so the new chat says it is opening. */
  wrapNewChat: (open: () => void) => () => void
}

export function useChatV2MidC(input: ChatV2MidCInput): ChatV2MidC {
  const latest = useRef(input)
  latest.current = input
  const counter = useRef(0)
  const [notSent, setNotSent] = useState<ChatV2NotSent | null>(null)
  const [saved, setSaved] = useState<{ scopeKey: string | null; at: number } | null>(null)
  const [opening, setOpening] = useState<ChatV2Opening | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const scopeKey = input.scopeKey ?? null

  const notSentShows = chatV2NotSentShows(notSent, { scopeKey, draft: input.draft })
  useEffect(() => { if (notSent && !notSentShows) setNotSent(null) }, [notSent, notSentShows])
  const savedShows = saved !== null && saved.scopeKey === scopeKey
  useEffect(() => { if (saved && !savedShows) setSaved(null) }, [saved, savedShows])
  const openingShows = chatV2OpeningShows(opening, { scopeKey, ready: input.ready, socketSessionId: input.socketSessionId, now })
  useEffect(() => {
    if (!opening) return
    const left = opening.at + CHAT_V2_OPENING_MAX_MS - Date.now()
    if (left <= 0) return
    const timer = setTimeout(() => setNow(Date.now()), left + 50)
    return () => clearTimeout(timer)
  }, [opening])

  const markNotSent = useCallback((text: string, attachments: SpeedEchoView["attachments"]) => {
    const clean = text.trim()
    if (!clean) return
    counter.current += 1
    setNotSent({ text: clean, scopeKey: latest.current.scopeKey ?? null, attachments: Array.isArray(attachments) ? attachments : [], token: counter.current })
  }, [])
  const templateSaved = useCallback(() => { setSaved({ scopeKey: latest.current.scopeKey ?? null, at: Date.now() }) }, [])
  const wrapNewChat = useCallback((open: () => void) => () => {
    open()
    const at = Date.now()
    setNow(at)
    setOpening({ sessionId: latest.current.readSessionId() ?? null, at })
  }, [])

  return {
    view: { notSent: notSentShows ? notSent : null, templateSavedAt: savedShows ? saved.at : null, opening: openingShows },
    notSent: markNotSent,
    templateSaved,
    wrapNewChat,
  }
}

function clock(ms: number): string {
  return new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(new Date(ms))
}

/** The page's lines at the end of the thread (the switch is on whenever this is drawn). */
export function ChatV2MidCLines({ view, studio }: { view: ChatV2MidCView; studio: boolean }) {
  const companion = useStudioCompanion(), CHAT_V2_MAYA_PHOTO = companion.photo // CHAT-V2-FIX-K: the companion's photo and name on the U17 line (the photo shadows the module's Maya photo here only)
  // The thread scrolls itself only for messages: a line drawn here is brought into view when it appears (on a phone the welcome can fill the panel).
  const shown = `${view.templateSavedAt ?? ""}|${view.notSent?.token ?? ""}|${view.opening ? 1 : 0}`
  useEffect(() => {
    if (shown === "||0") return
    const lines = document.querySelectorAll<HTMLElement>("[data-cv2m-maya], [data-cv2m-not-sent], [data-cv2m-line]")
    lines[lines.length - 1]?.scrollIntoView({ block: "nearest" })
  }, [shown])
  return (
    <>
      {view.templateSavedAt !== null && (
        <div data-cv2m-maya="" role="status">
          <img data-cv2m-photo="" src={CHAT_V2_MAYA_PHOTO} alt="" width={24} height={24} />
          <div data-cv2m-maya-body="">
            <p data-cv2m-who=""><span>{companion.name}</span><time dateTime={new Date(view.templateSavedAt).toISOString()}>{clock(view.templateSavedAt)}</time></p>{/* CHAT-V2-FIX-K: the companion's name */}
            <p data-cv2m-text="">{W.templateSaved}</p>
          </div>
        </div>
      )}
      {view.notSent && (
        <StudioSpeedEcho
          key={`cv2m-not-sent-${view.notSent.token}`}
          echo={{ key: `cv2m-not-sent-${view.notSent.token}`, text: view.notSent.text, attachments: view.notSent.attachments as SpeedEchoView["attachments"], status: "failed" }}
          studio={studio}
          rootProps={{ "data-cv2m-not-sent": "" }}
        />
      )}
      {view.opening && (
        <p data-cv2m-line="opening" role="status" aria-live="polite"><LoaderCircle {...SMALL} data-cv2m-spin="" />{W.openingNewChat}</p>
      )}
    </>
  )
}

/** U17: the review card. The picture of each original slide, "Slide N", "96% match"; a slide kept as a picture keeps its words (and the lock); a warning stays amber. */
export function ChatV2ImportedSlides({ slides }: { slides: TemplateIngestSlideFidelity[] }) {
  return (
    <section data-cv2m-import="" aria-label={W.importedTitle}>
      <h3 data-cv2m-import-head=""><LayoutTemplate {...ICON} />{W.importedTitle}</h3>
      <ul data-cv2m-import-slides="">
        {slides.map(slide => {
          const match = chatV2MatchWords(slide.fidelity)
          const warnings = Array.isArray(slide.warnings) ? slide.warnings.filter(w => typeof w === "string" && w) : []
          return (
            <li key={slide.slide_index} data-cv2m-import-slide="">
              {slide.png_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={slide.png_url} alt={`Original slide ${slide.slide_index + 1}`} loading="lazy" />
              ) : (
                <span data-cv2m-import-blank="" aria-hidden="true">Slide {slide.slide_index + 1}</span>
              )}
              <p data-cv2m-import-words=""><b>Slide {slide.slide_index + 1}</b>{match ? <span>{match}</span> : null}</p>
              {slide.raster_locked === true && (
                <p data-cv2m-import-note="raster"><Lock {...SMALL} />original artwork kept as image — same-subject reuse only</p>
              )}
              {warnings.length > 0 && (
                <p data-cv2m-import-note="warning"><AlertTriangle {...SMALL} />{warnings.join(" · ")}</p>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

/** U17: "Cancel import" as an outlined button with a line icon. */
export function ChatV2CancelIcon() {
  return <X {...SMALL} />
}
