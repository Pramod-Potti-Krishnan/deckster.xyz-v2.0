"use client"
// Templates, revised section: the two things that call Composer's template library through the proxy the Studio already has
// (app/api/composer-library, switched by NEXT_PUBLIC_COMPOSER_LIBRARY_ENABLED).
//   useTemplateJob  upload a deck and read the job's progress (the same steps, the same stored job, the same words as the Template library
//                   dialog: components/builder/composer-library-dialog.tsx and components/builder/composer-template-progress.tsx).
//   useOpenTemplate use a template (as it is, or with a new topic) in a new Studio session (the dialog's `useTemplate`).
// Nothing here talks to a service the repo does not already talk to.
import { useCallback, useEffect, useRef, useState } from 'react'
import { useAuth } from '@/hooks/use-auth'
import { useChatSessions } from '@/hooks/use-chat-sessions'
import { COMPOSER_READY_KEY_PREFIX, composerReadyResult, composerRequest, requireComposerServiceUrl, validateComposerFile, waitForComposerJob, type ComposerJob } from '@/lib/composer-library'
import { composerBriefLengthValid, composerBriefLimitMessage } from '@/lib/composer-long-brief'
import { evaluateLayoutViewerUrl } from '@/lib/layout-viewer-url-policy'
import { LAYOUT_VIEWER_URL_POLICY } from '@/lib/layout-service-client'
import { uploadFileToResearcher } from '@/lib/researcher-upload'
import {
  TEMPLATE_STALLED_LINE, parseTrackedTemplateJob, templateProgressKey, templateProgressView, watchTemplateJob,
  type TemplateProgressJob, type TemplateProgressView, type TrackedTemplateJob,
} from '@/lib/studio-template-progress'
import { isStudioTemplateGuardEnabled, TEMPLATE_GUARD_BLOCKED_GENERATION } from '@/lib/studio-template-guard'

export const COMPOSER_LIBRARY_ON = process.env.NEXT_PUBLIC_COMPOSER_LIBRARY_ENABLED === 'true'
export const COMPOSER_NEW_TOPIC_ON = process.env.NEXT_PUBLIC_COMPOSER_STAGE1B_NEW_TOPIC_ENABLED === 'true'
const LONG_BRIEF_ON = process.env.NEXT_PUBLIC_COMPOSER_LONG_BRIEF_ENABLED === 'true'
// The UAT host names the existing dialog passes to requireComposerServiceUrl (lib/composer-library.ts): the same two arguments, so the same guard.
const LAYOUT_UAT_HOST = 'layout-builder-v75-uat.up.railway.app'
const RESEARCHER_UAT_HOST = 'researcher-v11-uat.up.railway.app'

const pause = (ms: number, signal: AbortSignal) => new Promise<void>((resolve, reject) => {
  const aborted = () => { clearTimeout(timer); reject(new DOMException('Aborted', 'AbortError')) }
  const timer = setTimeout(() => { signal.removeEventListener('abort', aborted); resolve() }, ms)
  signal.addEventListener('abort', aborted, { once: true })
  if (signal.aborted) aborted()
})

const plainError = (reason: unknown, fallback: string) => (reason instanceof Error && reason.message ? reason.message : fallback)

export type JobPhase = 'idle' | 'sending' | 'reading' | 'ended'

export interface TemplateJobState {
  phase: JobPhase
  /** 0 to 100 while the file is being sent. */
  sendPct: number
  file: File | null
  fileName: string
  error: string | null
  job: TemplateProgressJob | null
  view: TemplateProgressView | null
  /** A message when the job cannot be read right now ("Still working…" or "We can't check…"). */
  problem: string | null
  /** The clock: now, in ms, ticking once a second while a job is read. */
  now: number
  startedAt: number
  /** The last read of a job that ended (this page only). */
  ended: { job: TemplateProgressJob; view: TemplateProgressView } | null
  upload: (file: File) => void
  again: () => void
  dismiss: () => void
}

export function useTemplateJob({ enabled, onTemplate, onEnd }: {
  enabled: boolean
  /** The as-is template is saved: its row is in the list now. */
  onTemplate: (templateId: string) => void
  /** The job being read has finished. */
  onEnd: (view: TemplateProgressView, job: TemplateProgressJob) => void
}): TemplateJobState {
  const { user } = useAuth()
  const { createSession } = useChatSessions()
  const userId: string | undefined = user?.id || user?.email || undefined
  const key = templateProgressKey(userId)
  const [phase, setPhase] = useState<JobPhase>('idle')
  const [sendPct, setSendPct] = useState(0)
  const [file, setFile] = useState<File | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [tracked, setTracked] = useState<TrackedTemplateJob | null>(null)
  const [job, setJob] = useState<TemplateProgressJob | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [ended, setEnded] = useState<{ job: TemplateProgressJob; view: TemplateProgressView } | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [now, setNow] = useState(() => Date.now())
  const startedAt = useRef(Date.now())
  const uploadController = useRef<AbortController | null>(null)
  const callbacks = useRef({ onTemplate, onEnd })
  callbacks.current = { onTemplate, onEnd }
  const jobId = tracked?.job_id ?? null

  // Leave and come back: a job stored in this tab is read again from where it is. Nothing restarts.
  useEffect(() => {
    if (!enabled || !userId) return
    let stored: TrackedTemplateJob | null = null
    try { stored = parseTrackedTemplateJob(sessionStorage.getItem(key)) } catch { /* no stored job */ }
    if (stored) { setTracked(current => current ?? stored); setPhase(current => (current === 'idle' ? 'reading' : current)) }
  }, [enabled, userId, key])

  // Read the job at the pace the service asks for, until it ends.
  useEffect(() => {
    if (!enabled || !jobId) return
    const controller = new AbortController()
    let savedTemplate: string | null = null
    let finished = false
    const forget = () => { try { sessionStorage.removeItem(key) } catch { /* storage unavailable */ } }
    setProblem(null)
    void watchTemplateJob({
      jobId, signal: controller.signal, sleep: pause, now: Date.now,
      read: (id, signal) => composerRequest<TemplateProgressJob>(`jobs/${encodeURIComponent(id)}`, undefined, signal),
      onProblem: message => { if (!controller.signal.aborted) setProblem(message) },
      onJob: next => {
        setJob(next)
        const view = templateProgressView(next)
        if (view.templateId && view.templateId !== savedTemplate) { savedTemplate = view.templateId; callbacks.current.onTemplate(view.templateId) }
        if (view.terminal && !finished) {
          finished = true
          forget()
          setEnded({ job: next, view })
          setPhase('ended')
          callbacks.current.onEnd(view, next)
        }
      },
    }).then(outcome => { if (outcome === 'limit' && !controller.signal.aborted) setProblem(TEMPLATE_STALLED_LINE) })
    return () => controller.abort()
  }, [enabled, jobId, attempt, key])

  // The clock.
  useEffect(() => {
    if (phase !== 'reading' && phase !== 'sending') return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [phase])

  useEffect(() => () => uploadController.current?.abort(), [])

  const upload = useCallback((chosen: File) => {
    if (!enabled || !userId) return
    const invalid = validateComposerFile(chosen)
    if (invalid) { setError(invalid); return }
    uploadController.current?.abort()
    const controller = new AbortController()
    uploadController.current = controller
    setFile(chosen); setError(null); setEnded(null); setJob(null); setProblem(null); setSendPct(0)
    startedAt.current = Date.now(); setNow(Date.now()); setPhase('sending')
    void (async () => {
      try {
        requireComposerServiceUrl(process.env.NEXT_PUBLIC_KNOWLEDGE_SERVICE_URL, RESEARCHER_UAT_HOST)
        const sessionId = crypto.randomUUID()
        if (!await createSession(sessionId, `Template upload: ${chosen.name}`)) throw new Error('Could not create the upload session.')
        if (controller.signal.aborted) return
        const uploaded = await uploadFileToResearcher({
          sessionId, userId, file: chosen, intent: 'composer_template', storageOnly: true,
          onProgress: ({ percent }) => { if (!controller.signal.aborted) setSendPct(Math.min(100, Math.max(0, Math.round(percent)))) },
        })
        if (controller.signal.aborted) return
        const started = await composerRequest<ComposerJob>('upload-reference', {
          session_id: sessionId, researcher_session_id: uploaded.researcherSessionId, storage_path: uploaded.storagePath, file_name: chosen.name, kind: 'pptx',
        }, controller.signal)
        if (controller.signal.aborted) return
        const record: TrackedTemplateJob = { job_id: started.job_id, session_id: sessionId, file_name: chosen.name, shown: [] }
        try { sessionStorage.setItem(key, JSON.stringify(record)) } catch { /* storage unavailable: the page still reads the job */ }
        setTracked(record); setPhase('reading')
      } catch (reason) {
        if (controller.signal.aborted) return
        setPhase('idle')
        setError(plainError(reason, 'The file could not be sent. Try again.'))
      }
    })()
  }, [enabled, userId, createSession, key])

  const again = useCallback(() => {
    if (file) { upload(file); return }
    setAttempt(count => count + 1)
  }, [file, upload])

  const dismiss = useCallback(() => {
    try { sessionStorage.removeItem(key) } catch { /* storage unavailable */ }
    uploadController.current?.abort()
    setTracked(null); setJob(null); setProblem(null); setEnded(null); setError(null); setFile(null); setPhase('idle')
  }, [key])

  const live = job ? templateProgressView(job) : null
  return {
    phase, sendPct, file, fileName: tracked?.file_name || file?.name || '', error, job, view: live, problem,
    now, startedAt: startedAt.current, ended, upload, again, dismiss,
  }
}

export type OpenResult = { ok: true } | { ok: false; message: string }

/** "Use the original" and "Use with a new topic" of a Composer template: a new session, a `use` job, then the Studio opens on its deck. */
export function useOpenTemplate() {
  const { user } = useAuth()
  const { createSession } = useChatSessions()
  const userId: string | undefined = user?.id || user?.email || undefined
  const [busy, setBusy] = useState<string | null>(null)
  const controller = useRef<AbortController | null>(null)
  useEffect(() => () => controller.current?.abort(), [])

  const open = useCallback(async (template: { id: string; name: string }, brief?: string): Promise<OpenResult> => {
    if (isStudioTemplateGuardEnabled() && brief !== undefined) return { ok: false, message: TEMPLATE_GUARD_BLOCKED_GENERATION }
    if (!userId || busy) return { ok: false, message: 'Another template is still opening. Try again in a moment.' }
    if (brief !== undefined && !composerBriefLengthValid(brief, LONG_BRIEF_ON)) return { ok: false, message: composerBriefLimitMessage(LONG_BRIEF_ON) }
    controller.current?.abort()
    const own = new AbortController()
    controller.current = own
    setBusy(template.id)
    try {
      requireComposerServiceUrl(process.env.NEXT_PUBLIC_LAYOUT_SERVICE_URL, LAYOUT_UAT_HOST)
      const sessionId = crypto.randomUUID()
      if (!await createSession(sessionId, brief ? `New topic: ${brief.trim().slice(0, 80)}` : `Template: ${template.name}`)) throw new Error('Could not create the deck session.')
      if (own.signal.aborted) return { ok: false, message: '' }
      const started = await composerRequest<ComposerJob>(`templates/${encodeURIComponent(template.id)}/use`, { session_id: sessionId, ...(brief ? { brief: brief.trim() } : {}) }, own.signal)
      const done = await waitForComposerJob(started.job_id, own.signal, () => {})
      const ready = composerReadyResult(done, sessionId)
      if (!ready) throw new Error('The completed job did not return a deck.')
      requireComposerServiceUrl(new URL(ready.viewer_url).origin, LAYOUT_UAT_HOST)
      if (evaluateLayoutViewerUrl(ready.viewer_url, LAYOUT_VIEWER_URL_POLICY).status !== 'allowed') throw new Error('The new deck returned an unapproved viewer address.')
      sessionStorage.setItem(`${COMPOSER_READY_KEY_PREFIX}${sessionId}`, JSON.stringify({ user_id: userId, result: ready }))
      // A fresh page owns one session and one socket, as the Template library dialog does.
      window.location.assign(`/builder?session_id=${encodeURIComponent(sessionId)}`)
      return { ok: true }
    } catch (reason) {
      if (own.signal.aborted) return { ok: false, message: '' }
      setBusy(null)
      return { ok: false, message: plainError(reason, 'The deck could not be started. Try again.') }
    }
  }, [userId, busy, createSession])

  return { busy, open }
}
