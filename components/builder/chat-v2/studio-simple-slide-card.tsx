"use client"

/**
 * DECK-1 (26 Dec 2026; CHIEF CA2-1309.6, CA2-1312.4, CA2-1314.3), switch NEXT_PUBLIC_STUDIO_SIMPLE_SLIDE_ENABLED (exact "true", default off): the one card in the chat, where the deck is reported ready, that says
 * which slides came out simpler than planned, with "Rebuild this slide" for each. Built only from the v2 card parts (studio-chat-v2-card-parts.tsx) and their stylesheet (loaded by the Builder page through
 * studio-chat-v2-card-host.tsx): the frame, the button, the busy button, the green and the muted status lines, the action row. No style of its own. The words and the rules are in lib/studio-simple-slide.ts;
 * the card only draws a row's state and calls the store. Off: useStudioSimpleSlides returns null at once and nothing is drawn. Slide numbers are the strip's live ones (the store's get); the heading
 * names the slides still simpler than planned, or that they were rebuilt (CHIEF CA2-1328.2d). The question after `edited` is read out (role alert) and keyboard focus goes to "Keep my slide" when it was in the
 * card or lost with the control that held it, never away from where the person is (CA2-1328.2e).
 */
import React, { useEffect, useRef, useState } from "react"
import { Check, Info, Loader2, Minus, RefreshCw } from "lucide-react"
import { SIMPLE_SLIDE_WORDS as W, STUDIO_SIMPLE_SLIDE_ENABLED, simpleSlideCanRebuild, simpleSlideFocusTo, simpleSlideHeading, simpleSlideNoteWords, studioSimpleSlides, type SimpleSlideEntry, type SimpleSlideRow, type SimpleSlideState, type SimpleSlideStore } from "@/lib/studio-simple-slide"
import { ChatV2ActionRow, ChatV2Button, ChatV2Card, CV2_ICON, CV2_SMALL_ICON } from "./studio-chat-v2-card-parts"

/** This session's list (null with the switch off, or when no slide is listed). */
export function useStudioSimpleSlides(sessionId: string | null | undefined, store: SimpleSlideStore = studioSimpleSlides): SimpleSlideEntry | null {
  const [entry, setEntry] = useState<SimpleSlideEntry | null>(() => (STUDIO_SIMPLE_SLIDE_ENABLED ? store.get(sessionId) : null))
  useEffect(() => {
    if (!STUDIO_SIMPLE_SLIDE_ENABLED) return
    const sync = () => setEntry(store.get(sessionId))
    sync()
    return store.subscribe(sync)
  }, [sessionId, store])
  return STUDIO_SIMPLE_SLIDE_ENABLED ? entry : null
}

/** Keyboard focus after a row changes (see simpleSlideFocusTo): only while it is in this card or was lost with the control that held it. */
function useRowFocus(row: SimpleSlideRow) {
  const was = useRef<SimpleSlideState>(row.state)
  useEffect(() => {
    const before = was.current
    was.current = row.state
    const target = simpleSlideFocusTo(before, row.state)
    if (!target || typeof document === "undefined") return
    const active = document.activeElement as HTMLElement | null
    if (active && active !== document.body && !active.closest?.("[data-cv2-simple-slides]")) return // the person is elsewhere (the chat box): the focus stays there
    const controls = Array.from(document.querySelectorAll<HTMLElement>(`[data-cv2-simple-slide-part="${target}"]`))
    controls.find(control => control.getAttribute("data-cv2-simple-slide-row") === row.slideId)?.focus()
  }, [row.state, row.slideId])
}

function RowState({ row, sessionId, store, busy, canSend }: { row: SimpleSlideRow; sessionId: string; store: SimpleSlideStore; busy: boolean; canSend: boolean }) {
  const part = (name: string) => ({ "data-cv2-simple-slide-part": name })
  if (row.state === "rebuilding") {
    return <ChatV2Button busy icon={<Loader2 {...CV2_SMALL_ICON} data-cv2-spin="" />} attrs={{ ...part("rebuilding"), "aria-label": `${W.rebuildLabel(row.n)}: ${W.rebuilding}` }}>{W.rebuilding}</ChatV2Button>
  }
  if (row.state === "rebuilt") return <span role="status" data-cv2-status="green" {...part("rebuilt")}><Check {...CV2_SMALL_ICON} /><span>{W.rebuilt}</span></span>
  if (row.state === "ask") return null // drawn under the row: the question and its two buttons
  if (!simpleSlideCanRebuild(row) || !canSend) return null // tried: Director counted the one free try (a failed try is not counted: the button stays)
  return (
    <ChatV2Button icon={<RefreshCw {...CV2_SMALL_ICON} />} disabled={busy} attrs={{ ...part("rebuild"), "data-cv2-simple-slide-row": row.slideId, "aria-label": W.rebuildLabel(row.n) }} onClick={() => { store.press(sessionId, row.slideId) }}>
      {W.rebuild}
    </ChatV2Button>
  )
}

function Row({ row, named, sessionId, store, busy, canSend }: { row: SimpleSlideRow; named: boolean; sessionId: string; store: SimpleSlideStore; busy: boolean; canSend: boolean }) {
  useRowFocus(row)
  const state = <RowState row={row} sessionId={sessionId} store={store} busy={busy} canSend={canSend} />
  const head = named
    ? <div data-cv2-card-actions=""><span data-cv2-simple-slide-name="">{W.row(row.n)}</span>{state}</div>
    : row.state === "ask" || (row.state === "idle" && (!simpleSlideCanRebuild(row) || !canSend)) ? null : <div data-cv2-card-actions="">{state}</div>
  return (
    <>
      {head}
      {row.state === "ask" ? (
        <>
          <p data-cv2-card-text="body" role="alert" data-cv2-simple-slide-part="ask">{W.editedAsk}</p>
          <ChatV2ActionRow label={W.editedAsk} items={[
            { key: "yes", label: W.editedYes, main: true, disabled: busy, attrs: { "data-cv2-simple-slide-part": "yes", "data-cv2-simple-slide-row": row.slideId, "aria-label": `${W.editedYes}: ${W.row(row.n)}` }, onSelect: () => { store.confirm(sessionId, row.slideId, true) } },
            { key: "no", label: W.editedNo, attrs: { "data-cv2-simple-slide-part": "no", "data-cv2-simple-slide-row": row.slideId, "aria-label": `${W.editedNo}: ${W.row(row.n)}` }, onSelect: () => { store.confirm(sessionId, row.slideId, false) } },
          ]} />
        </>
      ) : null}
      {row.note && row.state === "idle" ? <p role="status" data-cv2-status="muted" data-cv2-simple-slide-part={`note-${row.note}`}><Minus {...CV2_SMALL_ICON} /><span>{simpleSlideNoteWords(row.note)}</span></p> : null}
      {row.unsent ? <p data-cv2-card-text="muted" role="status" data-cv2-simple-slide-part="unsent">{W.notSent}</p> : null}
    </>
  )
}

/** The card: one slide, the sentence and its button; several, one sentence and one row with its own button each. */
export function StudioSimpleSlideCard({ sessionId, store = studioSimpleSlides }: { sessionId: string | null | undefined; store?: SimpleSlideStore }) {
  const entry = useStudioSimpleSlides(sessionId, store)
  if (!entry || !sessionId || entry.rows.length === 0) return null
  const rows = entry.rows
  const heading = simpleSlideHeading(rows)
  const busy = rows.some(row => row.state === "rebuilding")
  const canSend = Boolean(entry.presentationId)
  const common = { sessionId, store, busy, canSend }
  return (
    <ChatV2Card icon={<Info {...CV2_ICON} />} heading={heading} label={heading} attrs={{ "data-cv2-simple-slides": String(rows.length) }}>
      {rows.length === 1 ? <Row row={rows[0]} named={false} {...common} /> : (
        <ul data-cv2-list="" aria-label={W.list}>
          {rows.map(row => <li key={row.slideId} data-cv2-list="" data-cv2-simple-slide={row.state}><Row row={row} named {...common} /></li>)}
        </ul>
      )}
    </ChatV2Card>
  )
}
