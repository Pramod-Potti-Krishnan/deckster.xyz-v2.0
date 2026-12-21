"use client"

/**
 * PK-2012-L slice B, U6 + R1 + R2 + U10 (NEXT_PUBLIC_STUDIO_CHAT_V2, default off): Director's ask in the v2 card. QuestionCard (components/builder/chat/question-card.tsx) hands over here only in the
 * Studio chat with the switch on, and never for the call's question sheet (that one passes its own props and keeps its look). Same behaviour as the card it replaces: the same actions call the same
 * onActionClick, "Send answers" composes the same reply through onSubmitAnswers, questions show one at a time as they are answered. What changes is the look and the order: the main action first, three
 * then "More"; pills with "Recommended" as a line star and the word; no "Change" link.
 * The root keeps data-director-action-id and data-studio-director-ask (the call and the page find the open ask by them) on a wrapper that draws nothing (display: contents), so the older ask styles do
 * not reach the card.
 */
import React, { useEffect, useMemo, useRef, useState } from "react"
import { Check, CheckCircle2, HelpCircle, ListChecks, PenLine, Star } from "lucide-react"
import type { QuestionSet } from "@/types/mdc"
import { CHAT_V2_CARD_WORDS, chatV2MainFirst } from "@/lib/studio-chat-v2-cards"
import { ChatV2ActionRow, ChatV2Button, ChatV2Card, CV2_ICON, CV2_SMALL_ICON } from "./studio-chat-v2-card-parts"

interface ActionShape { label: string; value: string; primary: boolean; requires_input: boolean }

export function ChatV2QuestionCard({ promptText, actions, messageId, onActionClick, questionSet, onSubmitAnswers, structured, outline, plan, approvalHint }: {
  promptText: string
  actions: ActionShape[]
  messageId: string
  onActionClick: (action: ActionShape, messageId: string) => void
  questionSet?: QuestionSet | null
  onSubmitAnswers?: (text: string, displayText?: string) => void
  /** What QuestionCard already worked out: a question set, the outline gate, the plan gate (its own flag), the approval hint (its own flag). */
  structured: boolean
  outline: boolean
  plan: boolean
  approvalHint: boolean
}) {
  const [selected, setSelected] = useState<Record<string, string>>({})
  const [freeText, setFreeText] = useState<Record<string, string>>({})
  const cardRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    const id = requestAnimationFrame(() => { cardRef.current?.scrollIntoView({ block: "nearest" }) })
    return () => cancelAnimationFrame(id)
  }, [])
  const set = structured && questionSet ? questionSet : null
  const answered = (qid: string) => Boolean(selected[qid] || (freeText[qid] || "").trim())
  const firstOpen = set ? set.questions.findIndex(q => !answered(q.id)) : -1
  const visible = set ? (firstOpen === -1 ? set.questions.length : firstOpen + 1) : 0
  const answeredCount = useMemo(() => (set ? set.questions.filter(q => selected[q.id] || (freeText[q.id] || "").trim()).length : 0), [set, selected, freeText])
  const submit = () => {
    if (!set || !onSubmitAnswers) return
    const parts = set.questions.map(q => {
      const answer = (freeText[q.id] || "").trim() || selected[q.id]
      return answer ? `${q.text.replace(/\?+$/, "")}: ${answer}` : null
    }).filter(Boolean)
    if (parts.length === 0) return
    const answersOnly = set.questions.map(q => (freeText[q.id] || "").trim() || selected[q.id]).filter(Boolean)
    onSubmitAnswers(parts.join("\n"), `Answers: ${answersOnly.join(" · ")}`)
  }
  const kind = structured ? "questions" : outline ? "approval" : "choice"
  const words = CHAT_V2_CARD_WORDS.askHeading
  const heading = structured ? words.questions : outline ? words.approval : plan ? words.plan : words.choice
  const Icon = structured ? ListChecks : outline || plan ? CheckCircle2 : HelpCircle
  const items = chatV2MainFirst(actions).map((action, at) => ({
    key: `${at}:${action.value}`,
    label: action.label,
    main: action.primary,
    icon: action.requires_input ? <PenLine {...CV2_SMALL_ICON} /> : undefined,
    attrs: { "data-cv2-action": action.value, "data-requires-input": action.requires_input ? "true" : undefined },
    onSelect: () => onActionClick(action, messageId),
  }))

  return (
    <div data-director-action-id={messageId} data-studio-director-ask={kind} data-cv2-ask-host="" style={{ display: "contents" }}>
      <ChatV2Card cardRef={cardRef} icon={<Icon {...CV2_ICON} />} heading={heading} label={heading}
        aside={set ? CHAT_V2_CARD_WORDS.answeredCount(answeredCount, set.questions.length) : undefined}
        attrs={{ "data-cv2-ask": kind }}>
        {set ? null : <p data-cv2-card-text="body">{promptText}</p>}
        {set ? (
          <div data-cv2-questions="">
            {set.intro ? <p data-cv2-card-text="body">{set.intro}</p> : null}
            {set.questions.slice(0, visible).map((q, index) => {
              const own = (freeText[q.id] || "").trim()
              return (
                <div key={q.id} data-cv2-question="" role="group" aria-label={q.text}>
                  <p data-cv2-question-title=""><span data-cv2-question-number="" aria-hidden="true">{index + 1}</span><span>{q.text}</span></p>
                  <div data-cv2-pills="">
                    {q.suggestions.map(sug => {
                      const isSelected = selected[q.id] === sug.label
                      const on = isSelected && !own
                      return (
                        <button key={sug.label} type="button" data-cv2-pill={on ? "selected" : sug.recommended ? "recommended" : ""} aria-pressed={on}
                          onClick={() => setSelected(prev => ({ ...prev, [q.id]: isSelected ? "" : sug.label }))}>
                          {on ? <Check {...CV2_SMALL_ICON} /> : null}
                          <span>{sug.label}</span>
                          {sug.recommended && !on ? <span data-cv2-recommended=""><Star {...{ ...CV2_SMALL_ICON, size: 12 }} /><span>{CHAT_V2_CARD_WORDS.recommended}</span></span> : null}
                        </button>
                      )
                    })}
                  </div>
                  {q.allow_free_text ? (
                    <input type="text" data-cv2-own-answer="" aria-label={CHAT_V2_CARD_WORDS.ownAnswerLabel(q.text)} value={freeText[q.id] || ""}
                      onChange={event => { const value = event.target.value; setFreeText(prev => ({ ...prev, [q.id]: value })) }} placeholder={CHAT_V2_CARD_WORDS.ownAnswer} />
                  ) : null}
                </div>
              )
            })}
            {visible < set.questions.length ? <p data-cv2-card-text="muted">{CHAT_V2_CARD_WORDS.moreQuestions}</p> : null}
            <div data-cv2-card-actions="">
              <ChatV2Button main disabled={answeredCount === 0} onClick={submit} attrs={{ "data-cv2-send-answers": "" }}>{CHAT_V2_CARD_WORDS.sendAnswers(answeredCount, set.questions.length)}</ChatV2Button>
            </div>
          </div>
        ) : null}
        {items.length > 0 ? (
          <>
            {set ? <p data-cv2-card-text="muted">{CHAT_V2_CARD_WORDS.orAction}</p> : null}
            <ChatV2ActionRow items={set ? items.map(item => ({ ...item, main: false })) : items} />
          </>
        ) : null}
        {approvalHint ? <p data-cv2-card-text="muted">{CHAT_V2_CARD_WORDS.approvalHint}</p> : null}
      </ChatV2Card>
    </div>
  )
}
