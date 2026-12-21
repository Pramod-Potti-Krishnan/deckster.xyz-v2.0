"use client"

/**
 * PK-2012-L slice B (NEXT_PUBLIC_STUDIO_CHAT_V2, default off): the thread's other cards in the v2 frame. Each existing component keeps its hooks, its store and its handlers and, with the switch on,
 * hands what it worked out to one of these; nothing here sends, stores or retries by itself.
 *  U11 the Undo chip: Ready (Undo), Undoing…, Undone, Couldn't undo (with the reason), "A later change replaced this" (only the latest change can be undone; the store decides).
 *  U12 the whole-deck change: neutral, not amber; the slides as chips with a tick, a cross or a dash; the estimate; the main answer first; the counts and the reasons.
 *  U14 a job that failed or ran out of time: red, a clock for a timeout; the existing words ("may still have gone through; check … before you try again"); Retry (plain, no cost) and Dismiss.
 *  U15 the recovery card: the existing words, a line icon per kind; an interrupted build "may not have finished", with Resume pointed to only while a build is held. Words only, no button.
 *  U4/U5 "Message not sent" / "Answers not sent": the same frame, the existing words, Dismiss.
 */
import React from "react"
import { AlertCircle, Check, Clock, Coins, Info, Layers, Loader2, Minus, RefreshCw, Sparkles, Undo2, WifiOff, X } from "lucide-react"
import { BULK_EDIT_COPY, UNDO_COPY, bulkReasonWords, undoReasonWords, type BulkEditConfirm, type BulkEditReceipt } from "@/lib/studio-bulk-edit-wire"
import type { BulkEditUndoStore } from "@/lib/studio-bulk-edit-store"
import type { JobLedgerCard, JobLedgerStore } from "@/lib/studio-job-ledger"
import type { StudioChatRecoveryCard } from "@/lib/studio-chat-recovery"
import type { BlockedSendNotice } from "@/lib/studio-blocked-send"
import { CHAT_V2_CARD_WORDS, chatV2BlockedIcon, chatV2JobIcon, chatV2RecoveryBody, chatV2RecoveryIcon } from "@/lib/studio-chat-v2-cards"
import { useChatV2CardFacts } from "./studio-chat-v2-card-facts"
import { ChatV2ActionRow, ChatV2Button, ChatV2Card, ChatV2Text, CV2_ICON, CV2_SMALL_ICON } from "./studio-chat-v2-card-parts"

// ---- U11 -----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
type UndoRecord = NonNullable<ReturnType<BulkEditUndoStore["changeFor"]>>
export function ChatV2UndoChip({ record, messageId, undo }: { record: UndoRecord; messageId: string; undo: (changeId: string, messageId: string) => Promise<boolean> }) {
  const { change, state } = record
  const name = `Undo: ${change.label}`
  const ids = { "data-cv2-undo-change": change.changeId, "data-cv2-undo": state.phase }
  let chip: React.ReactNode
  if (state.phase === "idle") {
    chip = <ChatV2Button icon={<Undo2 {...CV2_SMALL_ICON} />} attrs={{ ...ids, "aria-label": name, title: name }} onClick={() => { void undo(change.changeId, messageId) }}>{UNDO_COPY.idle}</ChatV2Button>
  } else if (state.phase === "pending") {
    chip = <ChatV2Button busy icon={<Loader2 {...CV2_SMALL_ICON} data-cv2-spin="" />} attrs={{ ...ids, "aria-label": name }}>{UNDO_COPY.pending}</ChatV2Button>
  } else if (state.phase === "restored") {
    chip = <span role="status" data-cv2-status="green" {...ids}><Check {...CV2_SMALL_ICON} /><span>{UNDO_COPY.restored}</span></span>
  } else if (state.phase === "failed") {
    const why = undoReasonWords(state.reason)
    chip = <span role="status" data-cv2-status="red" {...ids}><AlertCircle {...CV2_SMALL_ICON} /><span>{why ? `${UNDO_COPY.failed}: ${why}` : UNDO_COPY.failed}</span></span>
  } else {
    chip = <span role="status" data-cv2-status="muted" aria-label={`${name}. ${UNDO_COPY.superseded}`} {...ids}><Minus {...CV2_SMALL_ICON} /><span>{UNDO_COPY.superseded}</span></span>
  }
  return <div data-cv2-undo-slot="">{chip}</div>
}

// ---- U12 -----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
export function ChatV2BulkEditRow({ ask, model, rowProps, state, choice, locked, pick, receipts, nameOf, reported, summary }: {
  ask: { message_id: string }
  model: BulkEditConfirm
  rowProps?: Record<string, string>
  state: "answered" | "earlier" | "sending" | "ask"
  choice: "confirm" | "cancel" | null
  locked: boolean
  pick: (which: "confirm" | "cancel") => void
  receipts: (BulkEditReceipt | null)[]
  nameOf: (at: number) => { number: number; title: string | null }
  reported: number
  summary: { state: string; parts: string[] } | null
}) {
  const count = CHAT_V2_CARD_WORDS.slides(model.slideCount)
  const chosen = choice ? `${BULK_EDIT_COPY.chose}${choice === "confirm" ? model.confirm.label : model.cancel.label}` : null
  return (
    <div data-studio-director-message="director" className="flex gap-3 animate-in fade-in duration-200" {...rowProps}>
      <div data-studio-director-part="avatar" className="flex-shrink-0 w-6 h-6 rounded-full bg-purple-600 flex items-center justify-center">
        <Sparkles className="h-3 w-3 text-white" />
      </div>
      <div className="flex-1 min-w-0">
        <p data-studio-director-part="speaker" className="text-[11px] font-medium text-gray-500 dark:text-slate-400 mb-0.5">Director</p>
        <ChatV2Card icon={<Layers {...CV2_ICON} />} heading={BULK_EDIT_COPY.heading} label={`${BULK_EDIT_COPY.heading}: ${count}`} aside={state === "answered" && chosen ? chosen : count}
          attrs={{ "data-cv2-bulk": state, "data-cv2-bulk-id": model.bulkId, "data-director-action-id": ask.message_id }}>
          {model.promptText ? <ChatV2Text>{model.promptText}</ChatV2Text> : null}
          <ChatV2Text>&ldquo;{model.instruction}&rdquo;</ChatV2Text>
          <ul data-cv2-slide-chips="" aria-label="Slides this changes">
            {model.slideIndexes.map((_index, at) => {
              const { number, title } = nameOf(at)
              const receipt = receipts[at]
              const Mark = receipt?.status === "done" ? Check : receipt?.status === "failed" ? X : receipt?.status === "skipped" ? Minus : null
              return (
                <li key={at} data-cv2-slide-chip={receipt?.status ?? "waiting"} title={title ?? undefined}>
                  {Mark ? <Mark {...{ ...CV2_SMALL_ICON, size: 12 }} /> : null}
                  <span>{number}</span>
                  {receipt ? <span className="sr-only">{`: ${BULK_EDIT_COPY.receipt[receipt.status]}`}</span> : null}
                </li>
              )
            })}
          </ul>
          {model.estimateLabel ? <p data-cv2-card-text="estimate"><Coins {...CV2_SMALL_ICON} /><span>{BULK_EDIT_COPY.estimate}: {model.estimateLabel}</span></p> : null}
          {state === "answered" || state === "earlier" ? null : (
            <ChatV2ActionRow items={[
              { key: "confirm", label: model.confirm.label, main: true, disabled: locked, pressed: choice === "confirm" ? true : undefined, attrs: { "data-cv2-bulk-option": "confirm" }, onSelect: () => pick("confirm") },
              { key: "cancel", label: model.cancel.label, disabled: locked, pressed: choice === "cancel" ? true : undefined, attrs: { "data-cv2-bulk-option": "cancel" }, onSelect: () => pick("cancel") },
            ]} />
          )}
          {state === "sending" ? <p data-cv2-card-text="muted" role="status">{BULK_EDIT_COPY.sending}</p> : null}
          {state === "earlier" ? <p data-cv2-card-text="muted">{BULK_EDIT_COPY.earlier}</p> : null}
          {reported > 0 && !summary ? <p data-cv2-card-text="muted" aria-live="polite">{BULK_EDIT_COPY.progress(reported, model.slideCount)}</p> : null}
          {summary ? <p data-cv2-card-text="counts" data-summary-state={summary.state} role="status">{summary.state === "all-changed" ? <Check {...CV2_SMALL_ICON} /> : <AlertCircle {...CV2_SMALL_ICON} />}<span>{summary.parts.join(" · ")}</span></p> : null}
          {receipts.some(receipt => receipt && receipt.status !== "done") ? (
            <ul data-cv2-reasons="" aria-label="Slides that did not change">
              {receipts.map((receipt, at) => {
                if (!receipt || receipt.status === "done") return null
                const { number, title } = nameOf(at)
                const why = bulkReasonWords(receipt.reason)
                return <li key={at} data-state={receipt.status}>{`Slide ${number}${title ? ` · ${title}` : ""}: ${BULK_EDIT_COPY.receipt[receipt.status]}${why ? ` — ${why}` : ""}`}</li>
              })}
            </ul>
          ) : null}
        </ChatV2Card>
      </div>
    </div>
  )
}

// ---- U14 -----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
export function ChatV2JobLedgerCards({ cards, sessionId, store, sendJobRetry }: { cards: JobLedgerCard[]; sessionId: string; store: JobLedgerStore; sendJobRetry: (jobId: string) => boolean }) {
  return (
    <div data-cv2-list="">
      {cards.map(card => {
        const Icon = chatV2JobIcon(card.state) === "clock" ? Clock : AlertCircle
        return (
          <ChatV2Card key={card.jobId} tone="red" role="note" icon={<Icon {...CV2_ICON} />} heading={card.title} label={card.title}
            attrs={{ "data-cv2-job": card.state, "data-cv2-job-kind": card.kind, "data-cv2-job-id": card.jobId }}>
            {card.body ? <ChatV2Text>{card.body}</ChatV2Text> : null}
            <ChatV2ActionRow items={[
              ...(card.retry !== "none" ? [{ key: "retry", label: card.retry === "waiting" ? CHAT_V2_CARD_WORDS.retrying : CHAT_V2_CARD_WORDS.retry, disabled: card.retry === "waiting",
                icon: card.retry === "waiting" ? <Loader2 {...CV2_SMALL_ICON} data-cv2-spin="" /> : <RefreshCw {...CV2_SMALL_ICON} />,
                attrs: { "data-cv2-job-part": "retry", "aria-busy": card.retry === "waiting" }, onSelect: () => { store.retry(sessionId, card.jobId, sendJobRetry) } }] : []),
              { key: "dismiss", label: CHAT_V2_CARD_WORDS.dismiss, attrs: { "data-cv2-job-part": "dismiss", "data-cv2-button": "quiet" }, onSelect: () => store.dismiss(sessionId, card.jobId) },
            ]} />
          </ChatV2Card>
        )
      })}
    </div>
  )
}

// ---- U15 -----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
export function ChatV2RecoveryCard({ card }: { card: StudioChatRecoveryCard }) {
  const facts = useChatV2CardFacts()
  const kind = chatV2RecoveryIcon(card.kind)
  const Icon = kind === "offline" ? WifiOff : kind === "info" ? Info : AlertCircle
  return (
    <ChatV2Card role="note" icon={<Icon {...CV2_ICON} />} heading={card.title} label="Director was interrupted" attrs={{ "data-cv2-recovery": card.kind }}>
      <ChatV2Text>{chatV2RecoveryBody(card, facts)}</ChatV2Text>
    </ChatV2Card>
  )
}

// ---- U4 / U5 -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
export function ChatV2BlockedSendNotice({ notice, onDismiss }: { notice: BlockedSendNotice; onDismiss?: () => void }) {
  const icon = chatV2BlockedIcon(notice.kind)
  const Icon = icon === "clock" ? Clock : icon === "credits" ? Coins : AlertCircle
  return (
    <div key={notice.id} role="alert" aria-atomic="true" data-cv2-blocked={notice.kind} style={{ display: "contents" }}>
      <ChatV2Card role="group" icon={<Icon {...CV2_ICON} />} heading={notice.title} label={notice.title}>
        <ChatV2Text>{notice.text}</ChatV2Text>
        {onDismiss ? <ChatV2ActionRow items={[{ key: "dismiss", label: CHAT_V2_CARD_WORDS.dismiss, attrs: { "data-cv2-blocked-part": "dismiss" }, onSelect: onDismiss }]} /> : null}
      </ChatV2Card>
    </div>
  )
}
