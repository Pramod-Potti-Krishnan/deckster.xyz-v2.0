/**
 * Server-side client for Researcher's published-deck Q&A API.
 *
 * SERVER ONLY. It reads KNOWLEDGE_API_KEY and must never be imported from a
 * client component — the whole point of the ask route is that the browser
 * never learns how to talk to Researcher directly.
 */

import { randomBytes } from 'node:crypto'
import { getResearcherBaseUrl } from '@/lib/publish/service-urls'
import type { InternalCitation } from '@/lib/publish/qa-citations'

const MR_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,254}$/
const INTERNAL_TOKEN_RE = /^[\x21-\x7e]{1,512}$/

/** Strictly literal `'true'` ONLY, default OFF, bare-VM safe. */
export function isStudioCostOwnerEnabled(
  env: Record<string, string | undefined> | undefined =
    typeof process !== 'undefined' ? process.env : undefined
): boolean {
  return env?.STUDIO_COST_OWNER_ENABLED === 'true'
}

export interface QaCostOwnerContext {
  /** Verified publisher opaque user ID (never email, never visitor). */
  publisherUserId: string
  /** Verified Studio ChatSession ID (never a private file session). */
  studioSessionId: string
  /** Verified published snapshot presentation ID. */
  snapshotPresentationId: string
  /** Request / freeze trace ID for attribution and idempotent metering. */
  traceId?: string | null
}

export interface QaEmbeddingUsageRecord {
  operation: string
  version: number
  batch: number
  request_id: string
  tokens: number
  model?: string | null
  billed_by_router?: boolean
}

export class QaCostOwnerContextError extends Error {
  constructor(message = 'Missing verified cost owner context') {
    super(message)
    this.name = 'QaCostOwnerContextError'
  }
}

function cleanMrId(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return MR_ID_RE.test(trimmed) ? trimmed : null
}

function mintQaTraceId(): string {
  return `trc_${randomBytes(6).toString('hex')}`
}

export function qaEmbeddingUsageKey(record: Partial<QaEmbeddingUsageRecord> | null | undefined): string | null {
  if (!record || typeof record !== 'object') return null
  const op = cleanMrId(record.operation)
  const reqId = cleanMrId(record.request_id)
  if (!op || !reqId) return null
  if (!Number.isSafeInteger(record.version) || (record.version as number) <= 0) return null
  if (!Number.isSafeInteger(record.batch) || (record.batch as number) < 0) return null
  if (!Number.isSafeInteger(record.tokens) || (record.tokens as number) <= 0) return null
  return `qa_embed:${op}:v${record.version}:b${record.batch}:${reqId}`
}

/** Build verified X-MR-* attribution headers for Researcher Q&A calls, or null if incomplete/invalid. */
export function buildQaCostOwnerHeaders(
  costOwner: QaCostOwnerContext | null | undefined,
  env: Record<string, string | undefined> | undefined =
    typeof process !== 'undefined' ? process.env : undefined
): Record<string, string> | null {
  if (!costOwner) return null
  const userId = cleanMrId(costOwner.publisherUserId)
  const sessionId = cleanMrId(costOwner.studioSessionId)
  const presentationId = cleanMrId(costOwner.snapshotPresentationId)
  const internalToken = typeof env?.STUDIO_ROUTER_INTERNAL_TOKEN === 'string' ? env.STUDIO_ROUTER_INTERNAL_TOKEN : ''
  if (!userId || !sessionId || !presentationId || !INTERNAL_TOKEN_RE.test(internalToken)) {
    return null
  }
  const traceId = cleanMrId(costOwner.traceId) ?? mintQaTraceId()
  return {
    'X-MR-User-ID': userId,
    'X-MR-Session-ID': sessionId,
    'X-MR-Presentation-ID': presentationId,
    'X-MR-Trace-ID': traceId,
    'X-MR-Internal-Token': internalToken,
  }
}

export function hasValidQaCostOwnerHeaders(
  costOwner: QaCostOwnerContext | null | undefined,
  env?: Record<string, string | undefined>
): boolean {
  return buildQaCostOwnerHeaders(costOwner, env) !== null
}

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
  /** Actual metered embedding usage (keyed once by operation, version, batch, request_id). */
  embedding_usage?: QaEmbeddingUsageRecord[]
  embedding_tokens?: number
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
  /** Actual metered freeze embedding usage (keyed once by operation, version, batch, request_id). */
  embedding_usage?: QaEmbeddingUsageRecord[]
  embedding_tokens?: number
}

/** How long we wait on Researcher before giving the asker a defer instead. */
const ANSWER_TIMEOUT_MS = 25_000
const FREEZE_TIMEOUT_MS = 120_000
const DOCUMENTS_TIMEOUT_MS = 15_000

function qaHeaders(
  costOwner?: QaCostOwnerContext | null,
  opts?: { requireCostOwner?: boolean }
): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  const apiKey = process.env.KNOWLEDGE_API_KEY
  if (apiKey) headers['X-API-Key'] = apiKey
  if (isStudioCostOwnerEnabled()) {
    const ownerHeaders = buildQaCostOwnerHeaders(costOwner)
    if (ownerHeaders) {
      Object.assign(headers, ownerHeaders)
    } else if (opts?.requireCostOwner) {
      throw new QaCostOwnerContextError('Missing verified cost owner attribution context for Researcher Q&A call')
    }
  }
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

async function post<T>(
  path: string,
  body: unknown,
  timeoutMs: number,
  costOwner?: QaCostOwnerContext | null,
  opts?: { requireCostOwner?: boolean }
): Promise<T> {
  const headers = qaHeaders(costOwner, opts)
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(`${getResearcherBaseUrl()}${path}`, {
      method: 'POST',
      headers,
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
  costOwner?: QaCostOwnerContext | null
}): Promise<ResearcherQaDocumentsResult> {
  const data = await post<Partial<ResearcherQaDocumentsResult>>(
    '/api/v1/qa/documents',
    {
      session_ids: params.sessionIds,
      owner_user_id: params.ownerUserId,
      owner_email: params.ownerEmail ?? null,
    },
    DOCUMENTS_TIMEOUT_MS,
    params.costOwner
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
  /** Server-verified publisher attribution context (required when STUDIO_COST_OWNER_ENABLED === 'true'). */
  costOwner?: QaCostOwnerContext | null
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
    ANSWER_TIMEOUT_MS,
    params.costOwner,
    { requireCostOwner: true }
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
  /** Server-verified publisher attribution context (sent strictly via X-MR-* headers, never in freeze body). */
  costOwner?: QaCostOwnerContext | null
}): Promise<FreezeQaCorpusResult> {
  const payload = {
    qa_corpus_id: params.qaCorpusId,
    corpus_version: params.corpusVersion,
    presentation: params.presentation,
    selected_documents: params.selectedDocuments,
    owner_user_id: params.ownerUserId,
    owner_email: params.ownerEmail ?? null,
    excluded_source_refs: params.excludedSourceRefs ?? [],
  }
  if (!isStudioCostOwnerEnabled()) {
    return post<FreezeQaCorpusResult>(
      '/api/v1/qa/corpus/freeze',
      payload,
      FREEZE_TIMEOUT_MS,
      params.costOwner,
      { requireCostOwner: true }
    )
  }
  const headers = qaHeaders(params.costOwner, { requireCostOwner: true })
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), FREEZE_TIMEOUT_MS)
  try {
    const response = await fetch(`${getResearcherBaseUrl()}/api/v1/qa/corpus/freeze`, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal,
      cache: 'no-store',
    })
    if (!response.ok) {
      const detail = await response.text().catch(() => '')
      try {
        const parsed = JSON.parse(detail) as Partial<FreezeQaCorpusResult> | null
        if (parsed && Array.isArray(parsed.embedding_usage) && parsed.embedding_usage.length > 0) {
          return {
            status: 'failed',
            chunk_counts_by_kind: {},
            total: 0,
            embedding_usage: parsed.embedding_usage,
            embedding_tokens: typeof parsed.embedding_tokens === 'number' ? parsed.embedding_tokens : undefined,
          }
        }
      } catch {
        // Not JSON with embedding_usage — fall through to normal error throw.
      }
      throw new Error(`Researcher /api/v1/qa/corpus/freeze failed: ${response.status} ${detail.slice(0, 300)}`)
    }
    return (await response.json()) as FreezeQaCorpusResult
  } finally {
    clearTimeout(timer)
  }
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
