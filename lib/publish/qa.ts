/**
 * Server-side client for Researcher's published-deck Q&A API.
 *
 * SERVER ONLY. It reads KNOWLEDGE_API_KEY and must never be imported from a
 * client component — the whole point of the ask route is that the browser
 * never learns how to talk to Researcher directly.
 */

import { getResearcherBaseUrl } from '@/lib/publish/service-urls'
import type { InternalCitation } from '@/lib/publish/qa-citations'

/** Matches Researcher's `AnswerResponse` (backend/researcher routers/qa.py). */
export interface QaAnswerResult {
  outcome: 'answered' | 'deferred'
  gate_reason: string
  answer: string | null
  citations: InternalCitation[]
  defer_message: string | null
  confidence: number | null
  retrieval_top: number | null
  /** Metered, not estimated. Non-zero on defers decided after the model call. */
  tokens_in: number
  tokens_out: number
  model_used: string | null
}

export interface QaCorpusSource {
  source_ref: string
  source_kind: string
  source_label: string | null
  chunk_count: number
}

/** Server-only eligible upload metadata returned by Researcher POST /api/v1/qa/documents. */
export interface ResearcherEligibleDocument {
  /** Internal Researcher session ID — SERVER ONLY, NEVER send to the browser. */
  session_id: string
  document_id: string
  source_ref: string
  display_name: string
  uploaded_at: string | null
  chunk_count: number
}

export interface ResearcherUnavailableDocument {
  display_name: string
  uploaded_at: string | null
  reason: string
}

export interface ResearcherQaDocumentsResult {
  documents: ResearcherEligibleDocument[]
  unavailable: ResearcherUnavailableDocument[]
}

export interface SelectedDocumentGroup {
  session_id: string
  document_ids: string[]
}

export interface FreezeQaCorpusResult {
  status: string
  policy?: string
  copied_document_refs?: string[]
  total: number
  written?: number
  chunk_counts_by_kind?: Record<string, number>
}

/** How long we wait on Researcher before giving the asker a defer instead. */
const ANSWER_TIMEOUT_MS = 25_000
const FREEZE_TIMEOUT_MS = 120_000
const DOCUMENTS_TIMEOUT_MS = 15_000

function qaHeaders(): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  const apiKey = process.env.KNOWLEDGE_API_KEY
  if (apiKey) headers['X-API-Key'] = apiKey
  return headers
}

/** Is the Q&A backend configured at all? Checked before anything is offered. */
export function isQaBackendConfigured(): boolean {
  if (process.env.PUBLIC_QA_ENABLED !== 'true') return false
  try {
    getResearcherBaseUrl()
    return true
  } catch {
    return false
  }
}

async function post<T>(path: string, body: unknown, timeoutMs: number): Promise<T> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(`${getResearcherBaseUrl()}${path}`, {
      method: 'POST',
      headers: qaHeaders(),
      body: JSON.stringify(body),
      signal: controller.signal,
      cache: 'no-store',
    })
    if (!response.ok) {
      const detail = await response.text().catch(() => '')
      throw new Error(`Researcher ${path} failed: ${response.status} ${detail.slice(0, 300)}`)
    }
    return (await response.json()) as T
  } finally {
    clearTimeout(timer)
  }
}

/**
 * List eligible supporting uploads for verified server-derived sessions
 * without copying any file content. SERVER ONLY — never expose `session_id`
 * from the result to the browser.
 */
export async function listResearcherQaDocuments(params: {
  sessionIds: string[]
  ownerUserId: string
  ownerEmail?: string | null
}): Promise<ResearcherQaDocumentsResult> {
  const data = await post<Partial<ResearcherQaDocumentsResult>>(
    '/api/v1/qa/documents',
    {
      session_ids: params.sessionIds,
      owner_user_id: params.ownerUserId,
      owner_email: params.ownerEmail ?? null,
    },
    DOCUMENTS_TIMEOUT_MS
  )
  return {
    documents: Array.isArray(data?.documents) ? data.documents : [],
    unavailable: Array.isArray(data?.unavailable) ? data.unavailable : [],
  }
}

/**
 * Ask a question against a frozen corpus.
 *
 * `allowedDocumentRefs` (explicit canonical `file-v1:<uuid>` grants) travels
 * separately from `excludedSourceRefs` (slide denials). Never retries on timeout.
 *
 * Returns the FULL, tier-blind citation set — Researcher's gates verify against
 * all the evidence, so filtering happens later, at the serialization boundary
 * (`citationsForViewer`). Never hand this result to a viewer unfiltered.
 */
export async function askResearcher(params: {
  qaCorpusId: string
  corpusVersion: number
  question: string
  deckTitle?: string | null
  ownerName: string
  tonePreset: string
  toneInstruction?: string | null
  allowedSourceRefs?: string[] | null
  /** Explicit per-file `file-v1:<uuid>` grants. Empty array allows NO documents. */
  allowedDocumentRefs: string[]
  /** The publisher's slide DENIALS. Absence of a slide decision means allowed. */
  excludedSourceRefs?: string[] | null
}): Promise<QaAnswerResult> {
  return post<QaAnswerResult>(
    '/api/v1/qa/answer',
    {
      qa_corpus_id: params.qaCorpusId,
      corpus_version: params.corpusVersion,
      question: params.question,
      deck_title: params.deckTitle ?? null,
      owner_name: params.ownerName,
      tone_preset: params.tonePreset,
      tone_instruction: params.toneInstruction ?? null,
      allowed_source_refs: params.allowedSourceRefs ?? null,
      allowed_document_refs: params.allowedDocumentRefs,
      excluded_source_refs: params.excludedSourceRefs ?? [],
    },
    ANSWER_TIMEOUT_MS
  )
}

/**
 * Freeze a published deck's Q&A corpus.
 *
 * Sends ONLY grouped `{session_id, document_ids}` of explicitly approved
 * uploads plus the verified owner identity, alongside excluded slide refs.
 * Empty `selectedDocuments` means ZERO files are copied.
 */
export async function freezeQaCorpus(params: {
  qaCorpusId: string
  corpusVersion: number
  presentation: unknown
  selectedDocuments: SelectedDocumentGroup[]
  ownerUserId: string
  ownerEmail?: string | null
  excludedSourceRefs?: string[]
}): Promise<FreezeQaCorpusResult> {
  return post<FreezeQaCorpusResult>(
    '/api/v1/qa/corpus/freeze',
    {
      qa_corpus_id: params.qaCorpusId,
      corpus_version: params.corpusVersion,
      presentation: params.presentation,
      selected_documents: params.selectedDocuments,
      owner_user_id: params.ownerUserId,
      owner_email: params.ownerEmail ?? null,
      excluded_source_refs: params.excludedSourceRefs ?? [],
    },
    FREEZE_TIMEOUT_MS
  )
}

export async function listQaCorpusSources(
  qaCorpusId: string,
  corpusVersion: number
): Promise<QaCorpusSource[]> {
  if (!Number.isSafeInteger(corpusVersion) || corpusVersion <= 0) {
    return []
  }
  const response = await fetch(
    `${getResearcherBaseUrl()}/api/v1/qa/corpus/${encodeURIComponent(qaCorpusId)}/sources?corpus_version=${corpusVersion}`,
    { headers: qaHeaders(), cache: 'no-store' }
  )
  if (!response.ok) {
    throw new Error(`Researcher corpus/sources failed: ${response.status}`)
  }
  const data = await response.json()
  return (data?.sources ?? []) as QaCorpusSource[]
}

/**
 * Delete a frozen corpus. Called on unpublish.
 *
 * Never throws: failing to tear down a corpus must not block the unpublish
 * itself, because unpublish is the user's revocation path and it has to work.
 * The corpus is unreachable regardless once the deck row is revoked.
 */
export async function deleteQaCorpus(qaCorpusId: string): Promise<boolean> {
  try {
    const response = await fetch(
      `${getResearcherBaseUrl()}/api/v1/qa/corpus/${encodeURIComponent(qaCorpusId)}`,
      { method: 'DELETE', headers: qaHeaders(), cache: 'no-store' }
    )
    return response.ok
  } catch (error) {
    console.error('[Publish QA] corpus delete failed:', error)
    return false
  }
}
