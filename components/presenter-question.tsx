"use client"

/**
 * Asking during a presentation.
 *
 * Visitor replies render in text mode immediately: answers, citations,
 * provenance, and follow-up controls appear as soon as `/ask` responds
 * (including FAQ and cached hits with no question ID). Nothing is queued
 * for speech and the presentation keeps going.
 *
 * It sits on the RIGHT, narrow, over the deck — not centred. A question is an
 * aside; a modal in the middle of the slide says the presentation has stopped
 * for it, which in the written case is not even true.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { Loader2, MessageCircleQuestion, Send, X } from 'lucide-react'
import { AnswerBody } from '@/components/published-qa-panel'
import { rememberThread } from '@/lib/publish/qa-threads'
import { STUDIO_P2_PUBLISH_ENABLED } from '@/lib/studio-p2-publish'

export type AskMode = 'written' | 'presenter'

function newAskRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

interface Citation {
  label: string
  slideNumber?: number | null
}

export interface AskedQuestion {
  question: string
  questionId: string | null
  answer: string | null
  deferred: boolean
  deferMessage: string | null
  citations: Citation[]
  provenanceLine: string | null
  followUpUrl?: string | null
  mode: AskMode
}

interface Props {
  slug: string
  open: boolean
  onClose: () => void
  /** Retained for caller compatibility; answers are never queued for speech. */
  onQueueForPresenter?: (asked: AskedQuestion) => void
  onCiteSlide: (slideNumber: number) => void
  /** Retained for caller compatibility; public presenter Q&A is text-only. */
  canSpeak?: boolean
  /** Retained for caller compatibility; replies are shown immediately. */
  speakingAnswerId?: string | null
  spokenAnswerIds?: string[]
  /** The deck has finished and the reserve time is running. */
  questionTime?: boolean
}

function formatRetryWait(seconds: number): string {
  if (seconds >= 60) {
    const minutes = Math.ceil(seconds / 60)
    return `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`
  }
  return `${seconds} ${seconds === 1 ? 'second' : 'seconds'}`
}

export function PresenterQuestion({
  slug,
  open,
  onClose,
  onCiteSlide,
  questionTime,
}: Props) {
  const [question, setQuestion] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // ONE question, not a thread. Asking during a presentation is a single act:
  // you have a question, you ask it, and you read the reply immediately.
  const [asked, setAsked] = useState<AskedQuestion | null>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const pendingRequestRef = useRef<{ text: string; requestId: string } | null>(null)
  const sendingRef = useRef(false)

  useEffect(() => {
    if (open) inputRef.current?.focus()
  }, [open])

  const submit = useCallback(async () => {
    if (sending || sendingRef.current) return
    const text = question.trim()
    if (text.length < 3) return
    const requestId =
      pendingRequestRef.current && pendingRequestRef.current.text === text
        ? pendingRequestRef.current.requestId
        : newAskRequestId()
    pendingRequestRef.current = { text, requestId }

    sendingRef.current = true
    setSending(true)
    setError(null)
    try {
      const response = await fetch(`/api/publish/${slug}/ask`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: text, requestId }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        const baseMessage =
          typeof data?.error === 'string' && data.error.trim()
            ? data.error.trim()
            : 'That question could not be sent.'
        const retryHeader = response.headers?.get?.('Retry-After')
        const retrySeconds = retryHeader ? Number.parseInt(retryHeader, 10) : NaN
        if (response.status === 429 && Number.isFinite(retrySeconds) && retrySeconds > 0) {
          const cleaned = baseMessage.replace(/\s*Try again shortly\.?$/i, '').replace(/\.$/, '')
          throw new Error(`${cleaned}. Try again in ${formatRetryWait(retrySeconds)}.`)
        }
        throw new Error(baseMessage)
      }
      pendingRequestRef.current = null
      setQuestion('')

      // The same browser-side thread the written panel reads, so a question
      // asked mid-presentation is still in the record afterwards — and for a
      // deferred one it is the only route back to the owner's eventual reply.
      if (data?.followUp?.token) {
        rememberThread(slug, {
          token: data.followUp.token,
          questionId: data.followUp.questionId,
          askedAt: new Date().toISOString(),
        })
      }

      const rawFollowUpUrl = typeof data?.followUp?.url === 'string' ? data.followUp.url : null
      const followUpUrl = rawFollowUpUrl && rawFollowUpUrl.startsWith('/p/') ? rawFollowUpUrl : null

      const next: AskedQuestion = {
        question: text,
        questionId: typeof data?.followUp?.questionId === 'string' ? data.followUp.questionId : null,
        answer: typeof data.answer === 'string' ? data.answer : null,
        deferred: data.status === 'deferred',
        deferMessage: typeof data.message === 'string' ? data.message : null,
        citations: Array.isArray(data.citations) ? data.citations : [],
        provenanceLine: typeof data.provenanceLine === 'string' ? data.provenanceLine : null,
        followUpUrl,
        mode: 'written',
      }

      setAsked(next)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That question could not be sent.')
    } finally {
      sendingRef.current = false
      setSending(false)
    }
  }, [sending, question, slug])

  if (!open) return null

  return (
    <aside
      data-studio-v4-shell={STUDIO_P2_PUBLISH_ENABLED ? 'true' : undefined}
      data-studio-published-ask={STUDIO_P2_PUBLISH_ENABLED ? 'true' : undefined}
      className="pointer-events-auto absolute right-3 top-3 flex w-full max-w-sm flex-col overflow-hidden rounded-lg border border-gray-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
      style={{ maxHeight: 'calc(100% - 1.5rem)' }}
    >
      <header className="flex flex-shrink-0 items-center justify-between gap-2 border-b border-gray-200 px-3 py-2 dark:border-slate-700">
        <p className="flex items-center gap-1.5 text-sm font-medium text-slate-900 dark:text-slate-100">
          <MessageCircleQuestion className="h-4 w-4 text-slate-400" />
          {questionTime ? 'Questions' : 'Ask a question'}
        </p>
        <button
          onClick={onClose}
          aria-label="Close"
          className="rounded p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
        >
          <X className="h-4 w-4" />
        </button>
      </header>

      {asked && (
        <div className="min-h-0 overflow-y-auto px-3 py-2.5">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">You asked</p>
          <p className="text-sm font-medium text-slate-800 dark:text-slate-100">
            {asked.question}
          </p>

          {/* Markdown, not raw text. The answer prompt asks for short lists
              and bold labels, and rendering them literally put ** and - on
              the screen. */}
          {asked.answer && (
            <div className="mt-1.5">
              <AnswerBody text={asked.answer} />
            </div>
          )}

          {asked.deferred && (
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300">
              {asked.deferMessage ?? 'That one needs a person — it has been passed on.'}
            </p>
          )}

          {asked.citations.length > 0 && (
            <div className="mt-1.5 flex flex-wrap gap-1">
              {asked.citations.map((citation, c) => (
                <button
                  key={`${citation.label}-${c}`}
                  onClick={() =>
                    citation.slideNumber ? onCiteSlide(citation.slideNumber) : undefined
                  }
                  disabled={!citation.slideNumber}
                  className="rounded bg-indigo-50 px-1.5 py-0.5 text-[11px] text-indigo-700 disabled:cursor-default dark:bg-indigo-950 dark:text-indigo-300"
                >
                  {citation.label}
                </button>
              ))}
            </div>
          )}
          {asked.provenanceLine && (
            <p className="mt-1 text-[11px] italic text-slate-500">{asked.provenanceLine}</p>
          )}

          {/* Done with this one. Asking again is a deliberate act, not the
              next line of a chat. */}
          <div className="mt-2 flex flex-wrap items-center gap-3">
            {asked.followUpUrl && (
              <a
                href={asked.followUpUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-indigo-600 underline dark:text-indigo-400"
              >
                Open follow-up link
              </a>
            )}
            <button
              onClick={() => setAsked(null)}
              className="text-xs text-indigo-600 underline dark:text-indigo-400"
            >
              Ask something else
            </button>
          </div>
        </div>
      )}

      {!asked && (
      <div className="flex-shrink-0 space-y-2 border-t border-gray-200 px-3 py-2.5 dark:border-slate-700">
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          {questionTime
            ? 'The deck is finished — ask anything and it answers straight away.'
            : 'Answered here. The presentation keeps going.'}
        </p>

        <div className="flex items-end gap-1.5">
          <textarea
            ref={inputRef}
            value={question}
            onChange={(e) => {
              const next = e.target.value
              if (pendingRequestRef.current && pendingRequestRef.current.text !== next.trim()) {
                pendingRequestRef.current = null
              }
              setQuestion(next)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                if (!sending) void submit()
              }
            }}
            rows={2}
            maxLength={500}
            placeholder="Type your question…"
            disabled={sending}
            className="flex-1 resize-none rounded-md border border-gray-200 bg-white px-2.5 py-1.5 text-sm outline-none focus:border-indigo-400 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800"
          />
          <button
            onClick={() => void submit()}
            disabled={sending || question.trim().length < 3}
            className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-md bg-indigo-600 text-white disabled:opacity-40"
            aria-label="Send"
          >
            {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          </button>
        </div>
        {error && <p className="text-xs text-red-600">{error}</p>}
      </div>
      )}
    </aside>
  )
}
