"use client"

// PK-2012-L slice A (NEXT_PUBLIC_STUDIO_CHAT_V2, default off): the chat thread in the approved design (Studio Chat · The Middle). MessageList draws this instead of its own rows only with the switch on
// (one marked block in components/builder/message-list.tsx); it is handed the SAME rows MessageList sorted and grouped, and the SAME cards and handlers through render slots (the question card, the
// whole-deck card, the outline, the Undo chip, the held-build notes and tail, the recovery card, the welcome and starters), so every ask is answered, every card is live and everything is sent exactly as
// before. What changes is how the rows look and sit (lib/studio-chat-v2-thread.ts holds the rules): your words in a right-hand bubble with the time under it, Maya's replies as plain text with her photo,
// name and time once per turn, day dividers, old asks as one line, one waiting line, folded long answers with Show all and Copy, and after a reload an honest line where live-only things were.
// Nothing here sends or fetches. Storage: one browser-local marker per session that keeps kinds and times only (U24).
import React, { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react"
import ReactMarkdown from "react-markdown"
import remarkGfm from "remark-gfm"
import { ArrowDown, Check, ChevronDown, Copy, Info, Loader2, Minus, Paperclip, PenLine, Play, RefreshCw } from "lucide-react"
import { STUDIO_CHAT_GFM_ENABLED } from "@/lib/studio-chat-gfm"
import { chatCleanStatusLine } from "@/lib/studio-chat-clean"
import {
  CHAT_V2_MAYA_PHOTO, CHAT_V2_THREAD_WORDS as W, CHAT_V2_FOLD_TO, chatV2AskLine, chatV2AutoStarted, chatV2Clock, chatV2Elapsed, chatV2GapPlaces, chatV2GapRead, chatV2GapRecord, chatV2GapWords,
  chatV2HeldNow, chatV2Layout, chatV2NoteEntries, chatV2OffersCopy, chatV2RowTime, chatV2ShouldFold, chatV2SlideTag, chatV2SplitMentions, chatV2WaitingWords,
  type ChatV2AskLine, type ChatV2GapEntry, type ChatV2GapKind, type ChatV2GapStorage, type ChatV2LayoutRow, type ChatV2Speaker,
} from "@/lib/studio-chat-v2-thread"
import "./studio-chat-v2-thread.css"
import { CHAT_V2_THREAD_WORDS } from "@/lib/studio-chat-v2-thread" // CHAT-V2-FIX-K (PK-2012-P slice K, F10; NEXT_PUBLIC_STUDIO_CHAT_V2, default off): the words under their own name, for the companion's below
import { useStudioCompanion } from "@/hooks/use-studio-companion" // CHAT-V2-FIX-K
import { keepRootUnscrolled, scrollViewportToEnd } from "@/components/builder/chat-v2/studio-chat-v2-fix-s" // CHAT-V2-FIX-S (PK-2012-P slice S; NEXT_PUBLIC_STUDIO_CHAT_V2, default off): the thread scrolls its viewport only, never the ScrollArea root above it
import { CHAT_V2_TRAIL_WORDS, chatV2TrailOutlineWords, chatV2TrailSlideCount, studioChatV2Trail, type ChatV2TrailEntry } from "@/lib/studio-chat-v2-trail" // CHAT-V2-FIX-F (PK-2012-P slice F, F3; NEXT_PUBLIC_STUDIO_CHAT_V2, default off): what the reopened deck's saved rows and Director's sync said
import { simpleSlideCardAt, simpleSlideThreadRow } from "@/lib/studio-simple-slide"; import { StudioSimpleSlideCard, useStudioSimpleSlides } from "@/components/builder/chat-v2/studio-simple-slide-card" // STUDIO-SIMPLE-SLIDE (DECK-1, NEXT_PUBLIC_STUDIO_SIMPLE_SLIDE_ENABLED, default off): the card that names the slides simpler than planned, where the deck is reported ready

export { studioChatV2On } from "@/lib/studio-chat-v2-thread"

const ICON = { strokeWidth: 1.8, "aria-hidden": true as const }
const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect

type Row = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any -- the rows are MessageList's own (user turns and Director frames), read here as it reads them

export interface StudioChatV2ThreadProps {
  /** MessageList's rows, already classified, de-duplicated, sorted and grouped (combined_strawman, thinking_stream). */
  rows: readonly Row[]
  sessionId?: string | null
  removedIds: ReadonlySet<string>
  fadingIds: ReadonlySet<string>
  /** Old asks (answered / earlier), after the build lock. */
  historicalActions: ReadonlyMap<string, "answered" | "earlier">
  /** The asks that were still open before the build lock (the policy's own active list). */
  activeBeforeLock?: ReadonlySet<string> | null
  /** A build is running (Stop is the way to give new directions). */
  building?: boolean
  /** The history of this session is still being fetched (the page's restoring state). */
  restoring?: boolean
  /** NEXT_PUBLIC_STUDIO_STRAWMAN_CHAT: an outline frame draws no row (F-08). */
  strawmanChat?: boolean
  welcome?: ReactNode
  starters?: ReactNode
  /** The held-build notes and job card at the end of the thread (chat clean), drawn as before but without their status line (the waiting line says it). */
  tail?: ReactNode
  recovery?: ReactNode
  messagesEndRef: RefObject<HTMLDivElement | null>
  notesBefore?: (index: number) => ReactNode
  notesAfter?: (index: number) => ReactNode
  renderAsk: (ask: Row) => ReactNode
  /** undefined: not a whole-deck ask; null: a whole-deck ask that draws nothing; else the card. */
  renderBulk?: (ask: Row, index: number) => ReactNode | null | undefined
  renderOutline: (update: Row) => ReactNode
  renderUndo?: (messageId: string) => ReactNode
  currentStatus?: { status?: string; text?: string } | null
  /** Chat clean on: whether its narration is active (null when chat clean is off). */
  cleanNarrationActive?: boolean | null
  /** Chat clean off: the base's working pulse would show. */
  pulse?: boolean
  /** The held-build notes the page keeps in memory (stopped, paused, your directions), for the after-reload line. */
  liveNotes?: readonly { kind?: unknown; at?: unknown }[]
  /** The held-build narration now (the page's): a build shown as stopped or paused says so for itself, so the stop and the pause get no "not kept" line. */
  heldNarration?: { phase?: unknown; control?: unknown } | null
  /** The deck loaded but its chat history did not (no such state in the page yet: drawn in a labelled mock only). */
  historyFailed?: { onRetry: () => void } | null
  /** Tests: the clock, the time style and the storage. */
  now?: () => number
  formatClock?: (ms: number) => string
  storage?: ChatV2GapStorage | null
}

// ---- small pieces ----------------------------------------------------------------------------------------------------------------------------------------------------
function useNow(active: boolean, now: () => number): number {
  const [time, setTime] = useState(now)
  useEffect(() => {
    if (!active) return
    setTime(now())
    const id = setInterval(() => setTime(now()), 1000)
    return () => clearInterval(id)
  }, [active, now])
  return time
}

function Photo() {
  const CHAT_V2_MAYA_PHOTO = useStudioCompanion().photo // CHAT-V2-FIX-K: the conversation's companion's photo (shadows the module's Maya photo here only)
  return <img data-studio-chat-v2-photo="" src={CHAT_V2_MAYA_PHOTO} alt="" width={24} height={24} />
}

function Clock({ ms, format }: { ms: number; format?: (ms: number) => string }) {
  const words = chatV2Clock(ms, format)
  return words ? <time data-studio-chat-v2-time="" dateTime={new Date(ms).toISOString()}>{words}</time> : null
}

function CodeBlock({ node, ...props }: React.ComponentProps<"pre"> & { node?: unknown }) { // eslint-disable-line @typescript-eslint/no-unused-vars
  return <pre {...props} data-studio-chat-v2-code="" tabIndex={0} role="region" aria-label={W.codeBlock} />
}
function TableFrame({ node, ...props }: React.ComponentProps<"table"> & { node?: unknown }) { // eslint-disable-line @typescript-eslint/no-unused-vars
  return <div data-studio-chat-v2-table="" tabIndex={0} role="region" aria-label={W.table}><table {...props} /></div>
}
function Link({ node, ...props }: React.ComponentProps<"a"> & { node?: unknown }) { // eslint-disable-line @typescript-eslint/no-unused-vars
  return <a {...props} target="_blank" rel="noopener noreferrer" />
}
// stable renderer identities (ReactMarkdown treats a new function as a new component and remounts it)
const MARKDOWN = { pre: CodeBlock, table: TableFrame, a: Link }
const PLUGINS = STUDIO_CHAT_GFM_ENABLED ? { remarkPlugins: [remarkGfm] } : {}

// ---- your words ------------------------------------------------------------------------------------------------------------------------------------------------------
function UserBubble({ row, format }: { row: Row; format?: (ms: number) => string }) {
  const parts = chatV2SplitMentions(typeof row.text === "string" ? row.text : "")
  const files: { id: string; name: string }[] = Array.isArray(row.attachments) ? row.attachments.filter((f: Row) => f && typeof f.name === "string") : []
  return (
    <div data-studio-chat-v2-me="">
      <div data-studio-chat-v2-bubble="">
        <span className="sr-only">{W.you}: </span>
        {files.length > 0 && (
          <span data-studio-chat-v2-files="" aria-label={`${files.length} attached file${files.length === 1 ? "" : "s"}`}>
            {files.map(file => <span key={file.id} data-studio-chat-v2-file=""><Paperclip size={13} {...ICON} /><span>{file.name}</span></span>)}
          </span>
        )}
        <span data-studio-chat-v2-words="">
          {parts.map((part, i) => part.kind === "slide"
            ? <span key={i} data-studio-chat-v2-tag="" title={part.token}>{chatV2SlideTag(part)}</span>
            : <React.Fragment key={i}>{part.text}</React.Fragment>)}
        </span>
      </div>
      <Clock ms={chatV2RowTime(row)} format={format} />
    </div>
  )
}

// ---- Maya's words ----------------------------------------------------------------------------------------------------------------------------------------------------
function MayaText({ row, fading, undo }: { row: Row; fading: boolean; undo?: ReactNode }) {
  const text: string = typeof row.payload?.text === "string" ? row.payload.text : ""
  const bodyRef = useRef<HTMLDivElement>(null)
  const bodyId = useId()
  const [long, setLong] = useState(false)
  const [open, setOpen] = useState(false)
  const [copy, setCopy] = useState<"idle" | "done" | "failed">("idle")
  useIsoLayoutEffect(() => {
    const body = bodyRef.current
    if (!body || typeof window === "undefined") return
    const measure = () => {
      const lineHeight = parseFloat(window.getComputedStyle(body).lineHeight)
      setLong(chatV2ShouldFold(body.scrollHeight, lineHeight))
    }
    measure()
    if (typeof ResizeObserver === "undefined") return
    const observer = new ResizeObserver(measure)
    observer.observe(body)
    return () => observer.disconnect()
  }, [text])
  useEffect(() => {
    if (copy === "idle") return
    const id = setTimeout(() => setCopy("idle"), 2000)
    return () => clearTimeout(id)
  }, [copy])
  const folded = long && !open
  const offersCopy = chatV2OffersCopy(text, long)
  const onCopy = () => {
    const clip = typeof navigator !== "undefined" ? navigator.clipboard : undefined
    if (!clip?.writeText) { setCopy("failed"); return }
    clip.writeText(text).then(() => setCopy("done"), () => setCopy("failed"))
  }
  const subtitle = typeof row.payload?.sub_title === "string" && row.payload.sub_title ? row.payload.sub_title : null
  const items: string[] = Array.isArray(row.payload?.list_items) ? row.payload.list_items : []
  return (
    <div data-studio-chat-v2-maya-text="" data-fading={fading ? "true" : undefined}>
      <div ref={bodyRef} id={bodyId} tabIndex={-1} data-studio-chat-v2-body="" data-folded={folded ? "true" : undefined} style={{ "--cv2-fold-lines": CHAT_V2_FOLD_TO } as React.CSSProperties}>
        <ReactMarkdown {...PLUGINS} components={MARKDOWN}>{text}</ReactMarkdown>
      </div>
      {subtitle && <p data-studio-chat-v2-subtitle="">{subtitle}</p>}
      {items.length > 0 && <ul data-studio-chat-v2-items="">{items.map((item, i) => <li key={i}>{item}</li>)}</ul>}
      {(folded || offersCopy) && (
        <div data-studio-chat-v2-tools="">
          {folded && <button type="button" data-studio-chat-v2-tool="show-all" aria-expanded={false} aria-controls={bodyId} onClick={() => { setOpen(true); requestAnimationFrame(() => bodyRef.current?.focus({ preventScroll: true })) }}><ChevronDown size={14} {...ICON} />{W.showAll}</button>}
          {offersCopy && <button type="button" data-studio-chat-v2-tool="copy" onClick={onCopy}><Copy size={14} {...ICON} />{W.copy}</button>}
          {copy !== "idle" && <span data-studio-chat-v2-copied={copy} role="status">{copy === "done" ? <Check size={14} {...ICON} /> : <Info size={14} {...ICON} />}{copy === "done" ? W.copied : W.copyFailed}</span>}
        </div>
      )}
      {undo}
    </div>
  )
}

function AskLine({ line, prompt }: { line: ChatV2AskLine; prompt: string }) {
  if (line.kind === "exact") {
    return (
      <p data-studio-chat-v2-answered="exact">
        <Check size={15} {...ICON} /><span>{W.answered}{line.parts.map((part, i) => <React.Fragment key={i}> · <b>{part}</b></React.Fragment>)}</span>
      </p>
    )
  }
  if (line.kind === "own") return <p data-studio-chat-v2-answered="own"><PenLine size={15} {...ICON} /><span>{W.answeredOwn}</span></p>
  if (line.kind === "answered") return <p data-studio-chat-v2-answered="answered"><Check size={15} {...ICON} /><span>{W.answered}</span></p>
  if (line.kind === "auto") return <p data-studio-chat-v2-answered="auto"><Play size={15} {...ICON} /><span>{line.building ? `${W.autoStarted} · ${W.autoStartedStop}` : W.autoStarted}</span></p>
  return <p data-studio-chat-v2-answered="earlier"><Minus size={15} {...ICON} /><span>{prompt ? `${W.earlier} · ${prompt}` : W.earlier}</span></p>
}

/** CHAT-V2-FIX-F: this session's entry in the store (null until a reopened deck is restored; the server's store is never fed). Only useState and useEffect, as slice K's hook (the older proofs' small hook runners have those two). */ // CHAT-V2-FIX-F
function useChatV2FixFTrail(sessionId: string | null | undefined): ChatV2TrailEntry | null { // CHAT-V2-FIX-F
  const [entry, setEntry] = useState<ChatV2TrailEntry | null>(() => studioChatV2Trail.get(sessionId)) // CHAT-V2-FIX-F
  useEffect(() => { const sync = () => setEntry(studioChatV2Trail.get(sessionId)); sync(); return studioChatV2Trail.subscribe(sync) }, [sessionId]) // CHAT-V2-FIX-F
  return entry // CHAT-V2-FIX-F
} // CHAT-V2-FIX-F
/** CHAT-V2-FIX-F: a saved outline or deck-ready frame the thread would draw as nothing, as one quiet line ("Outline · 10 slides", "Deck ready"). */ // CHAT-V2-FIX-F
function ChatV2FixFTrailLine({ kind, words }: { kind: "outline" | "deck"; words: string }) { return <p data-studio-chat-v2-answered="trail" data-studio-chat-v2-trail={kind}>{kind === "deck" ? <Check size={15} {...ICON} /> : <Minus size={15} {...ICON} />}<span>{words}</span></p> } // CHAT-V2-FIX-F
function ThinkingLine({ text, fading }: { text: string; fading: boolean }) {
  return <p data-studio-chat-v2-thinking="" data-fading={fading ? "true" : undefined}><Loader2 size={14} {...ICON} data-studio-chat-v2-thread-spin="" />{text}</p>
}

/** U7: one quiet line while Maya works, with her photo, her status words and the time so far. Replaced by her message when it arrives. */
function WaitingLine({ words, now }: { words: string; now: () => number }) {
  const started = useRef<number | null>(null)
  if (started.current === null) started.current = now()
  const time = useNow(true, now)
  const elapsed = chatV2Elapsed(started.current, time)
  return (
    <div data-studio-chat-v2-waiting="">
      <Photo />
      <p role="status" aria-live="polite"><Loader2 size={14} {...ICON} data-studio-chat-v2-thread-spin="" /><span>{words}</span>{elapsed && <span data-studio-chat-v2-elapsed="" aria-hidden="true">{elapsed}</span>}</p>
    </div>
  )
}

/** U1: the shape of a thread while its history loads. No welcome is drawn then. */
function LoadingRows() {
  return (
    <div data-studio-chat-v2-history-loading="">
      <p role="status" aria-live="polite"><Loader2 size={14} {...ICON} data-studio-chat-v2-thread-spin="" />{W.loading}</p>
      <div data-studio-chat-v2-skeleton="" aria-hidden="true">
        <i data-shape="me" style={{ width: "60%" }} />
        <span data-shape="maya"><b /><span><i style={{ width: "38%" }} /><i style={{ width: "92%" }} /><i style={{ width: "74%" }} /></span></span>
        <i data-shape="me" style={{ width: "45%" }} />
      </div>
    </div>
  )
}

/** U1: the deck loaded but its chat history did not. */
export function StudioChatV2HistoryFailed({ onRetry }: { onRetry: () => void }) {
  return (
    <section data-studio-chat-v2-card="history-failed" role="alert">
      <h3><Info size={15} {...ICON} />{W.historyFailedTitle}</h3>
      <p>{W.historyFailedBody}</p>
      <div data-studio-chat-v2-card-actions=""><button type="button" data-studio-chat-v2-main="" onClick={onRetry}><RefreshCw size={14} {...ICON} />{W.tryAgain}</button></div>
    </section>
  )
}

function GapLine({ kinds }: { kinds: readonly ChatV2GapKind[] }) {
  const words = chatV2GapWords(kinds)
  return words ? <p data-studio-chat-v2-gap=""><Info size={14} {...ICON} /><span>{words}</span></p> : null
}

// ---- the after-reload marker (U24): what this browser saw live in a session, kinds and times only --------------------------------------------------------------------
const seenThisLoad = new Map<string, Set<string>>()
const entryKey = (e: ChatV2GapEntry) => `${e.kind}:${e.at}`
function browserStorage(): ChatV2GapStorage | null {
  try { return typeof window !== "undefined" ? window.localStorage : null } catch { return null }
}
function useGapMarker(session: string | null | undefined, liveNotes: StudioChatV2ThreadProps["liveNotes"], rootRef: RefObject<HTMLDivElement | null>, storage: ChatV2GapStorage | null | undefined, now: () => number, heldNow = false) {
  const [earlier, setEarlier] = useState<ChatV2GapEntry[]>([])
  const [agentNow, setAgentNow] = useState(false)
  const record = (entries: ChatV2GapEntry[]) => {
    if (!session || entries.length === 0) return
    const seen = seenThisLoad.get(session) ?? new Set<string>()
    seenThisLoad.set(session, seen)
    const fresh = entries.filter(e => !seen.has(entryKey(e)))
    if (fresh.length === 0) return
    fresh.forEach(e => seen.add(entryKey(e)))
    chatV2GapRecord(storage === undefined ? browserStorage() : storage, session, fresh)
  }
  // the held-build notes shown now
  const noteEntries = chatV2NoteEntries(liveNotes)
  const noteSignature = noteEntries.map(entryKey).join("|")
  useEffect(() => { record(noteEntries) }, [session, noteSignature]) // eslint-disable-line react-hooks/exhaustive-deps
  // an agent build's card shown now (drawn by the page next to this thread)
  useEffect(() => {
    const scope = rootRef.current?.parentElement
    if (!session || !scope || typeof MutationObserver === "undefined") return
    let done = false
    const look = () => { if (!done && scope.querySelector("[data-studio-agent-card]")) { done = true; setAgentNow(true); record([{ kind: "agent", at: now() }]) } }
    look()
    const observer = new MutationObserver(look)
    observer.observe(scope, { childList: true, subtree: true })
    return () => observer.disconnect()
  }, [session]) // eslint-disable-line react-hooks/exhaustive-deps
  // what an earlier page load saw and this one does not show
  useEffect(() => {
    const seen = session ? seenThisLoad.get(session) : undefined
    setEarlier(chatV2GapRead(storage === undefined ? browserStorage() : storage, session).filter(e => !seen?.has(entryKey(e))))
  }, [session, storage])
  // an agent build's card on screen now says for itself that it was kept; so does a build shown as stopped or paused
  return earlier.filter(e => !(agentNow && e.kind === "agent") && !(heldNow && (e.kind === "stop" || e.kind === "pause")))
}

// ---- New messages (U24): never pull you down while you read higher up ---------------------------------------------------------------------------------------------------
function useStickToBottom(rootRef: RefObject<HTMLDivElement | null>, endRef: RefObject<HTMLDivElement | null>, count: number, lastUser: string) {
  const [show, setShow] = useState(false)
  const stuck = useRef(true)
  const lastCount = useRef(count)
  const lastUserRef = useRef(lastUser)
  // your own new message always takes you down to it (this effect runs before the page's own scroll to the end)
  useEffect(() => {
    if (lastUser && lastUser !== lastUserRef.current) { stuck.current = true; setShow(false) }
    lastUserRef.current = lastUser
  }, [lastUser])
  useEffect(() => {
    const end = endRef.current
    const viewport = rootRef.current?.closest<HTMLElement>("[data-radix-scroll-area-viewport]")
    if (!end || !viewport) return
    const scope = viewport.parentElement ?? viewport
    let intentAt = 0
    const near = () => viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight < 64
    const intent = () => { intentAt = Date.now() }
    const onScroll = () => {
      if (near()) { stuck.current = true; setShow(false) }
      else if (Date.now() - intentAt < 1500) stuck.current = false
    }
    const native = HTMLElement.prototype.scrollIntoView
    // the page and the list scroll to the end anchor when something arrives; while you read higher up, say so instead of moving you
    Object.defineProperty(end, "scrollIntoView", { configurable: true, writable: true, value: (arg?: boolean | ScrollIntoViewOptions) => { if (stuck.current) native.call(end, arg); else setShow(true) } })
    Object.defineProperty(end, "scrollIntoView", { configurable: true, writable: true, value: (arg?: boolean | ScrollIntoViewOptions) => { if (stuck.current) scrollViewportToEnd(viewport, end, arg); else setShow(true) } }) // CHAT-V2-FIX-S: replaces the line above: the same alignment, in the viewport only (the native call also scrolled the overflow-hidden ScrollArea root: a chat opened from Past chats was drawn in a thin strip, white below)
    viewport.addEventListener("scroll", onScroll, { passive: true })
    for (const type of ["wheel", "touchmove", "pointerdown", "keydown"] as const) scope.addEventListener(type, intent, { passive: true })
    const unpinRoot = keepRootUnscrolled(viewport) // CHAT-V2-FIX-S: the ScrollArea root (scope) never stays scrolled: put back now and whenever anything moves it (a card's own scrollIntoView, focus)
    return () => {
      delete (end as unknown as { scrollIntoView?: unknown }).scrollIntoView
      viewport.removeEventListener("scroll", onScroll)
      for (const type of ["wheel", "touchmove", "pointerdown", "keydown"] as const) scope.removeEventListener(type, intent)
      unpinRoot() // CHAT-V2-FIX-S
    }
  }, [rootRef, endRef])
  useEffect(() => {
    if (count > lastCount.current && !stuck.current) setShow(true)
    lastCount.current = count
  }, [count])
  const jump = () => {
    stuck.current = true
    setShow(false)
    const end = endRef.current
    const viewport = rootRef.current?.closest<HTMLElement>("[data-radix-scroll-area-viewport]") // CHAT-V2-FIX-S
    if (end && viewport) { scrollViewportToEnd(viewport, end, { behavior: "smooth", block: "end" }); return } // CHAT-V2-FIX-S: "New messages" scrolls the viewport only (the native call below stays for a thread drawn outside a ScrollArea)
    if (end) HTMLElement.prototype.scrollIntoView.call(end, { behavior: "smooth", block: "end" })
  }
  return { show, jump }
}

// ---- the thread --------------------------------------------------------------------------------------------------------------------------------------------------------
interface Drawn { speaker: ChatV2Speaker; node: ReactNode; key: string }

export function StudioChatV2Thread(props: StudioChatV2ThreadProps) {
  const W = { ...CHAT_V2_THREAD_WORDS, maya: useStudioCompanion().name } // CHAT-V2-FIX-K: the speaker's name is the conversation's companion (shadows the module's W, whose maya is "Maya", in this component only)
  const { rows, sessionId, removedIds, fadingIds, historicalActions, building = false, restoring = false, strawmanChat = false, messagesEndRef, renderAsk, renderBulk, renderOutline, renderUndo } = props
  const now = props.now ?? Date.now
  const chatV2FixF = useChatV2FixFTrail(sessionId) // CHAT-V2-FIX-F: this session's restore (saved row ids) and Director's sync; null until a reopened deck is restored
  const simpleSlides = useStudioSimpleSlides(sessionId) // STUDIO-SIMPLE-SLIDE: this session's slides simpler than planned (Director's list); null with the switch off or when none is listed
  const rootRef = useRef<HTMLDivElement>(null)
  // an outline gate the build moved past stays "started on its own" for this page load after the build (the policy marks it an earlier step once the deck is final)
  const autoSeen = useRef(new Set<string>())
  chatV2AutoStarted(props.activeBeforeLock, historicalActions).forEach(id => autoSeen.current.add(id))
  const autoStarted = new Set([...autoSeen.current].filter(id => historicalActions.get(id) === "earlier"))

  const askNode = (ask: Row, index: number): ReactNode => {
    const status = historicalActions.get(ask.message_id)
    if (!status) return renderAsk(ask)
    const line = chatV2AskLine(rows, index, ask, status, { autoStarted: autoStarted.has(ask.message_id), building })
    return <AskLine line={line} prompt={typeof ask.payload?.prompt_text === "string" ? ask.payload.prompt_text : ""} />
  }
  const chatV2FixFSaved = (frame: Row | undefined): boolean => !!frame && !!chatV2FixF?.restoredIds.has(String(frame.message_id)) // CHAT-V2-FIX-F: a frame from the saved rows (restored rows only)
  const chatV2FixFCombined = (row: Row, ready: string | null, ask: Row | undefined, index: number): ReactNode | null => { // CHAT-V2-FIX-F: a saved outline + deck-ready pair: the outline drawn as nothing (strawman chat) and a deck-ready frame with no words of its own become quiet lines; the rest as before
    const outlineLine = strawmanChat && chatV2FixFSaved(row.slideUpdate), deckLine = !ready && chatV2FixFSaved(row.presentationUrl) // CHAT-V2-FIX-F
    if (!outlineLine && !deckLine) return null // CHAT-V2-FIX-F
    return <>{outlineLine ? <ChatV2FixFTrailLine kind="outline" words={chatV2TrailOutlineWords(chatV2TrailSlideCount(row.slideUpdate))} /> : row.slideUpdate ? renderOutline(row.slideUpdate) : null}{ready ? <p data-studio-chat-v2-ready="">{ready}</p> : deckLine ? <ChatV2FixFTrailLine kind="deck" words={CHAT_V2_TRAIL_WORDS.deckReady} /> : null}{ask ? askNode(ask, index) : null}</> // CHAT-V2-FIX-F
  } // CHAT-V2-FIX-F
  const draw = (row: Row, index: number): Drawn | null => {
    if (row.messageType === "user") return { speaker: "user", key: String(row.id), node: <UserBubble row={row} format={props.formatClock} /> }
    const key = String(row.message_id || row.id)
    if (row.type === "combined_strawman") {
      const ask = row.actionRequest as Row | undefined
      const ready = typeof row.presentationUrl?.payload?.message === "string" && row.presentationUrl.payload.message.trim() ? row.presentationUrl.payload.message.trim() : null
      const chatV2FixFNode = chatV2FixFCombined(row, ready, ask, index); if (chatV2FixFNode) return { speaker: "maya", key, node: chatV2FixFNode } // CHAT-V2-FIX-F
      // no "ready" result card (U10, R7): Maya's own words stay, as plain text; the canvas and the toolbar show the deck
      return { speaker: "maya", key, node: <>{row.slideUpdate ? renderOutline(row.slideUpdate) : null}{ready ? <p data-studio-chat-v2-ready="">{ready}</p> : null}{ask ? askNode(ask, index) : null}</> }
    }
    if (row.type === "thinking_stream") {
      const visible = (Array.isArray(row.messages) ? row.messages : []).filter((m: Row) => !removedIds.has(m.message_id))
      if (visible.length === 0) return null
      return { speaker: "maya", key, node: <ThinkingLine text={String(visible[visible.length - 1].payload?.text ?? "")} fading={visible.some((m: Row) => fadingIds.has(m.message_id))} /> }
    }
    if (row.type === "chat_message") {
      if (removedIds.has(row.message_id)) return null
      return { speaker: "maya", key, node: <MayaText row={row} fading={fadingIds.has(row.message_id)} undo={renderUndo?.(row.message_id)} /> }
    }
    if (row.type === "action_request") {
      const bulk = renderBulk?.(row, index)
      if (bulk === null) return null
      if (bulk !== undefined) return { speaker: "maya", key, node: bulk }
      return { speaker: "maya", key, node: askNode(row, index) }
    }
    if (row.type === "slide_update") {
      if (strawmanChat && row.payload?.is_blank !== true && chatV2FixFSaved(row)) return { speaker: "maya", key, node: <ChatV2FixFTrailLine kind="outline" words={chatV2TrailOutlineWords(chatV2TrailSlideCount(row))} /> } // CHAT-V2-FIX-F: a saved outline the strawman chat draws as nothing
      if (row.payload?.is_blank === true || strawmanChat) return null
      return { speaker: "maya", key, node: renderOutline(row) }
    }
    if (row.type === "presentation_url" && chatV2FixFSaved(row)) return { speaker: "maya", key, node: <ChatV2FixFTrailLine kind="deck" words={CHAT_V2_TRAIL_WORDS.deckReady} /> } // CHAT-V2-FIX-F: a saved deck-ready frame, one quiet line
    return null // presentation_url and anything else: the deck itself is on the canvas
  }

  const drawn = rows.map(draw)
  const simpleSlideAt = simpleSlides ? simpleSlideCardAt(rows.map((row, i) => simpleSlideThreadRow(row, drawn[i] !== null, simpleSlides.anchorId))) : -1 // STUDIO-SIMPLE-SLIDE: after Maya's reply that reported the deck ready (-1: no such row here)
  if (simpleSlideAt >= 0) drawn[simpleSlideAt] = { speaker: "maya", key: drawn[simpleSlideAt]?.key ?? String(rows[simpleSlideAt].message_id || rows[simpleSlideAt].id), node: <>{drawn[simpleSlideAt]?.node}<StudioSimpleSlideCard sessionId={sessionId} /></> } // STUDIO-SIMPLE-SLIDE: the card closes that reply
  const drawnCount = drawn.filter(Boolean).length
  const before = rows.map((_, i) => props.notesBefore?.(i) ?? null)
  const after = rows.map((_, i) => props.notesAfter?.(i) ?? null)
  const times = rows.map((row, i) => drawn[i] ? chatV2RowTime(row) : Number.NaN)

  const earlier = useGapMarker(sessionId, props.liveNotes, rootRef, props.storage, now, chatV2HeldNow(props.heldNarration))
  const gaps = chatV2GapPlaces(earlier, times)
  const firstDrawn = drawn.findIndex(Boolean)
  const gapBefore = (i: number) => (i === firstDrawn ? gaps.get(-1) : undefined)
  const gapAfter = (i: number) => (drawn[i] ? gaps.get(i) : undefined)

  const layoutRows: ChatV2LayoutRow[] = rows.map((_, i) => ({
    speaker: drawn[i]?.speaker ?? null, time: times[i],
    breakBefore: before[i] != null || Boolean(gapBefore(i)), breakAfter: after[i] != null || Boolean(gapAfter(i)),
  }))
  const items = chatV2Layout(layoutRows, now())
  const lastGap = firstDrawn === -1 ? gaps.get(-1) : undefined // nothing drawn yet: the line stands alone

  // one waiting line: the held-build thread's status line when it has one (its own line is not drawn under the switch), else the working pulse's
  const cleanActive = props.cleanNarrationActive
  const cleanWords = cleanActive !== null && cleanActive !== undefined ? chatCleanStatusLine(cleanActive, props.currentStatus) : null
  const waitingWords = cleanWords ?? chatV2WaitingWords(Boolean(props.pulse), props.currentStatus?.text)
  const showLoading = restoring && drawnCount === 0
  let lastUser = ""
  rows.forEach((row, i) => { if (drawn[i]?.speaker === "user") lastUser = String(row.id) })
  const { show: showNew, jump } = useStickToBottom(rootRef, messagesEndRef, drawnCount, lastUser)

  return (
    <div ref={rootRef} data-studio-chat-v2-thread="true">
      {props.historyFailed ? <StudioChatV2HistoryFailed onRetry={props.historyFailed.onRetry} /> : null}
      {chatV2FixF?.notSaved ? <p data-studio-chat-v2-gap="" data-studio-chat-v2-not-saved="" role="note"><Info size={14} {...ICON} /><span>{CHAT_V2_TRAIL_WORDS.notSaved}</span></p> : null}{/* CHAT-V2-FIX-F: neither store has this deck's earlier conversation: one quiet line at the top, in the after-reload line's look */}
      {showLoading ? <LoadingRows /> : props.welcome}
      {lastGap ? <GapLine kinds={lastGap} /> : null}
      {items.map(item => {
        if (item.kind === "day") return <p key={`day-${item.at}`} data-studio-chat-v2-day=""><span>{item.label}</span></p>
        if (item.kind === "before") {
          const gap = gapBefore(item.at)
          return <React.Fragment key={`before-${item.at}`}>{gap ? <GapLine kinds={gap} /> : null}{before[item.at]}</React.Fragment>
        }
        if (item.kind === "after") {
          const gap = gapAfter(item.at)
          return <React.Fragment key={`after-${item.at}`}>{after[item.at]}{gap ? <GapLine kinds={gap} /> : null}</React.Fragment>
        }
        const first = drawn[item.rows[0]] as Drawn
        if (item.speaker === "user") {
          return <div key={`turn-${first.key}`} data-studio-chat-v2-turn="user">{item.rows.map(i => <React.Fragment key={(drawn[i] as Drawn).key}>{(drawn[i] as Drawn).node}</React.Fragment>)}</div>
        }
        return (
          <div key={`turn-${first.key}`} data-studio-chat-v2-turn="maya">
            <Photo />
            <div data-studio-chat-v2-turn-body="">
              <p data-studio-chat-v2-who=""><span>{W.maya}</span><Clock ms={item.time} format={props.formatClock} /></p>
              {item.rows.map(i => <React.Fragment key={(drawn[i] as Drawn).key}>{(drawn[i] as Drawn).node}</React.Fragment>)}
            </div>
          </div>
        )
      })}
      {showLoading ? null : props.starters}
      {simpleSlides && simpleSlideAt < 0 && !showLoading ? <StudioSimpleSlideCard sessionId={sessionId} /> : null}{/* STUDIO-SIMPLE-SLIDE: no deck-ready row in the thread (a reload whose rows hold none): the card at the end */}
      {props.tail}
      {waitingWords ? <WaitingLine words={waitingWords} now={now} /> : null}
      {props.recovery}
      {showNew ? <button type="button" data-studio-chat-v2-new-messages="" onClick={jump}><ArrowDown size={14} {...ICON} />{W.newMessages}</button> : null}
      <div ref={messagesEndRef} />
    </div>
  )
}
