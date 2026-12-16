"use client"

import React from 'react'
import { Mic, MicOff, Square, Volume2 } from 'lucide-react'
import { QuestionCard } from '@/components/builder/chat/question-card'
import { TALK_HINT, talkLabel, type VoiceAction } from '@/lib/studio-voice-call-ui'
import type { ActiveCallQuestion } from '@/lib/studio-voice-call-cc'

export interface VoiceCallQuestionSheetProps {
  question: ActiveCallQuestion
  readingAloud: boolean
  holding: boolean
  latched: boolean
  muted: boolean
  canTalk: boolean
  onReadAloud: () => void
  onStopReading: () => void
  onInterruptReading: () => void
  onSubmitAnswers: (text: string, displayText?: string) => void
  onActionClick: (action: VoiceAction, messageId: string, answerKey: string) => void
  onTalkPress: () => void
  onTalkRelease: () => void
}

export function VoiceCallQuestionSheet({
  question,
  readingAloud,
  holding,
  latched,
  muted,
  canTalk,
  onReadAloud,
  onStopReading,
  onInterruptReading,
  onSubmitAnswers,
  onActionClick,
  onTalkPress,
  onTalkRelease,
}: VoiceCallQuestionSheetProps) {
  const readAloudButton = (
    <button
      type="button"
      className="studio-voice-cc-read-btn"
      data-studio-voice-read-aloud="true"
      aria-pressed={readingAloud}
      onClick={() => (readingAloud ? onStopReading() : onReadAloud())}
    >
      {readingAloud ? (
        <>
          <Square aria-hidden="true" className="h-3 w-3 fill-current" />
          <span>Stop reading</span>
        </>
      ) : (
        <>
          <Volume2 aria-hidden="true" className="h-3.5 w-3.5" />
          <span>Read aloud</span>
        </>
      )}
    </button>
  )

  const holdToTalkButton = (
    <button
      type="button"
      className="studio-voice-cc-talk-inline"
      data-studio-voice-cc-inline-talk="true"
      data-holding={holding ? 'true' : 'false'}
      data-latched={latched ? 'true' : 'false'}
      disabled={!canTalk}
      aria-pressed={holding}
      aria-label="Hold to talk"
      title={TALK_HINT}
      onPointerDown={event => {
        event.preventDefault()
        event.currentTarget.setPointerCapture?.(event.pointerId)
        onInterruptReading()
        onTalkPress()
      }}
      onPointerUp={event => {
        event.currentTarget.releasePointerCapture?.(event.pointerId)
        onTalkRelease()
      }}
      onPointerCancel={onTalkRelease}
      onContextMenu={event => event.preventDefault()}
      onKeyDown={event => {
        if (event.key === ' ') event.preventDefault()
      }}
    >
      {muted ? <MicOff aria-hidden="true" className="h-4 w-4" /> : <Mic aria-hidden="true" className="h-4 w-4" />}
      <span>{talkLabel({ holding, latched, muted })}</span>
    </button>
  )

  return (
    <div
      className="studio-voice-cc-sheet studio-voice-cc-questions"
      data-studio-voice-cc-questions="true"
      role="region"
      aria-label="Quick questions"
    >
      <QuestionCard
        promptText={question.promptText}
        actions={question.actions}
        messageId={question.messageId}
        questionSet={question.questionSet}
        structuredEnabled
        studio
        hidePrompt
        hideAlternatives
        hintText="More questions appear as you answer. Click, type or say your answer."
        onInteract={onInterruptReading}
        headerRight={readAloudButton}
        secondaryAction={holdToTalkButton}
        onActionClick={(action, mid) => {
          onInterruptReading()
          onActionClick(action, mid, question.answerKey)
        }}
        onSubmitAnswers={(text, displayText) => {
          onInterruptReading()
          onSubmitAnswers(text, displayText)
        }}
      />
    </div>
  )
}
