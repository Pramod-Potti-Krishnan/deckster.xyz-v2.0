/**
 * Template Ingest (C-7): minimal, standalone re-implementation of the
 * Researcher signed-URL upload pipeline used by `hooks/use-file-upload.ts`.
 *
 * Deliberately NOT a refactor of that hook — its behavior must stay
 * byte-identical for the chat paperclip path. This helper runs the same four
 * wire steps (create session → storage-upload-url → signed PUT →
 * process-uploaded) and additionally threads `intent` (e.g. "template_ingest")
 * into process-uploaded so Researcher retains the raw file (contract C-6).
 */

import { getKnowledgeServiceUrl } from '@/lib/config'
import { researcherUploadUrl } from '@/lib/researcher-upload-proxy'
import { requireServiceUrl } from '@/lib/service-url'
import { researcherUploadFetch } from '@/lib/upload-session-token' // UPLOAD-SESSION-TOKEN (NEXT_PUBLIC_STUDIO_UPLOAD_SESSION_TOKEN_ENABLED, default off): the session token on the three Researcher calls below; off, each is the plain fetch it was
import { uploadSessionTokenClient } from '@/lib/upload-session-token' // CA2-064-TEMPLATE-UPLOAD-INTENT
import { buildStorageUploadUrlBody, resolveTemplateUploadPrepareHeaders } from '@/lib/studio-template-upload-intent' // CA2-064-TEMPLATE-UPLOAD-INTENT

export interface ResearcherUploadProgress {
  /** 0–100 coarse progress across the four steps. */
  percent: number
  stage: 'session' | 'prepare' | 'upload' | 'process'
}

export interface ResearcherUploadResult {
  researcherSessionId: string
  storagePath: string
  jobId: string | null
  fileName: string
}

export interface ResearcherUploadOptions {
  /** Frontend session id the researcher session is created under. */
  sessionId: string
  userId: string
  file: File
  /** Threaded into process-uploaded (contract C-6), e.g. "template_ingest". */
  intent?: string
  /** Composer alone stops after the signed PUT; never enqueue Researcher models. */
  storageOnly?: boolean
  onProgress?: (progress: ResearcherUploadProgress) => void
}

async function readResponseBody(response: Response): Promise<any> {
  const text = await response.text()
  if (!text) return null
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

function getErrorMessage(body: any, fallback: string): string {
  if (!body) return fallback
  if (typeof body === 'string') return body
  if (typeof body.error === 'string') return body.error
  if (typeof body.message === 'string') return body.message
  if (typeof body.detail === 'string') return body.detail
  if (body.detail && typeof body.detail.message === 'string') return body.detail.message
  if (body.detail && typeof body.detail.error_code === 'string') return body.detail.error_code
  return fallback
}

/**
 * Runs ensure-session → storage-upload-url → signed PUT → process-uploaded.
 * Throws Error with a human-readable message on any step failure.
 */
export async function uploadFileToResearcher(options: ResearcherUploadOptions): Promise<ResearcherUploadResult> {
  const { sessionId, userId, file, intent, storageOnly = false, onProgress } = options

  if (!sessionId) {
    throw new Error('No session id for upload')
  }

  // Preserve this pipeline's existing single-slash normalization.
  const researcherBaseUrl = getKnowledgeServiceUrl().replace(/\/$/, '')
  const contentType = file.type || 'application/octet-stream'
  // NEXT_PUBLIC_STUDIO_RESEARCHER_PROXY_ENABLED (off): same-origin proxy adds X-API-Key + session token. Off: direct URLs as before.
  const proxyIdentity = { sessionId, userId }
  const _sessionUrl = researcherUploadUrl(researcherBaseUrl, 'sessions/create', proxyIdentity) // FLIP-ENABLERS-PROXY
  const _prepareUrl = researcherUploadUrl(researcherBaseUrl, 'files/storage-upload-url', proxyIdentity) // FLIP-ENABLERS-PROXY
  const _processUrl = researcherUploadUrl(researcherBaseUrl, 'files/process-uploaded', proxyIdentity) // FLIP-ENABLERS-PROXY
  const _proxyMap: Record<string, string> = { [`${researcherBaseUrl}/api/v1/sessions/create`]: _sessionUrl, [`${researcherBaseUrl}/api/v1/files/storage-upload-url`]: _prepareUrl, [`${researcherBaseUrl}/api/v1/files/process-uploaded`]: _processUrl } // FLIP-ENABLERS-PROXY
  const fetch: typeof globalThis.fetch = ((orig) => ((input, init) => orig(typeof input === 'string' && input in _proxyMap ? _proxyMap[input] : input, init)) as typeof globalThis.fetch)(globalThis.fetch) // FLIP-ENABLERS-PROXY

  // 1) Ensure a Researcher session exists for this frontend session.
  onProgress?.({ percent: 5, stage: 'session' })
  const sessionResponse = await researcherUploadFetch(fetch, { sessionId, userId })(`${researcherBaseUrl}/api/v1/sessions/create`, { // UPLOAD-SESSION-TOKEN
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      user_id: userId || 'anonymous',
      session_id: sessionId,
      session_name: `Session_${sessionId.slice(0, 8)}`,
      metadata: {
        frontend_session_id: sessionId,
        upload_path: 'direct_supabase',
        ...(intent ? { intent } : {}),
      },
    }),
  })
  const sessionBody = await readResponseBody(sessionResponse)
  if (!sessionResponse.ok) {
    throw new Error(getErrorMessage(sessionBody, `Failed to create Researcher session (${sessionResponse.status})`))
  }
  const researcherSessionId: string = sessionBody?.session_id || sessionId

  // 2) Ask Researcher for a signed storage upload URL.
  onProgress?.({ percent: 20, stage: 'prepare' })
  const _templatePrepareHeaders = await resolveTemplateUploadPrepareHeaders({ fetchImpl: fetch, sessionId: researcherSessionId, userId, intent, client: uploadSessionTokenClient }) // CA2-064-TEMPLATE-UPLOAD-INTENT
  const _prepareBody = buildStorageUploadUrlBody({ session_id: researcherSessionId, filename: file.name, content_type: contentType }, intent) // CA2-064-TEMPLATE-UPLOAD-INTENT
  const prepareResponse = await researcherUploadFetch(fetch, { sessionId: researcherSessionId, userId })(`${researcherBaseUrl}/api/v1/files/storage-upload-url`, { // UPLOAD-SESSION-TOKEN
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ..._templatePrepareHeaders }, // CA2-064-TEMPLATE-UPLOAD-INTENT
    body: JSON.stringify(_prepareBody), // CA2-064-TEMPLATE-UPLOAD-INTENT
  })
  const prepareBody = await readResponseBody(prepareResponse)
  if (!prepareResponse.ok) {
    throw new Error(getErrorMessage(prepareBody, `Failed to prepare upload (${prepareResponse.status})`))
  }
  if (!prepareBody?.signed_url || !prepareBody?.storage_path) {
    throw new Error('Researcher did not return a signed upload URL')
  }
  const signedUrl = requireServiceUrl('Researcher storage upload', [
    { name: 'signed_url', value: prepareBody.signed_url },
  ], { urlType: 'endpoint' })
  const storagePath: string = prepareBody.storage_path

  // 3) PUT the bytes straight to storage.
  onProgress?.({ percent: 40, stage: 'upload' })
  const putResponse = await fetch(signedUrl, {
    method: 'PUT',
    headers: { 'Content-Type': contentType },
    body: file,
  })
  if (!putResponse.ok) {
    const putBody = await readResponseBody(putResponse)
    throw new Error(getErrorMessage(putBody, `Storage upload failed (${putResponse.status})`))
  }

  // Researcher UAT 67f9d1913fd11de9aeb68432874506fdd760c464 has no
  // template-ingest intent bypass: /process-uploaded queues ordinary model
  // processing. Composer only needs the original object. Existing callers
  // retain the four-step upload path unless they explicitly opt into this.
  if (storageOnly) {
    onProgress?.({ percent: 100, stage: 'upload' })
    return { researcherSessionId, storagePath, jobId: null, fileName: file.name }
  }

  // 4) Tell Researcher to process the uploaded object (with intent).
  onProgress?.({ percent: 75, stage: 'process' })
  const processResponse = await researcherUploadFetch(fetch, { sessionId: researcherSessionId, userId })(`${researcherBaseUrl}/api/v1/files/process-uploaded`, { // UPLOAD-SESSION-TOKEN
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      session_id: researcherSessionId,
      storage_path: storagePath,
      original_filename: file.name,
      content_type: contentType,
      display_name: file.name,
      ...(intent ? { intent } : {}),
    }),
  })
  const processBody = await readResponseBody(processResponse)
  if (!processResponse.ok && processResponse.status !== 202) {
    throw new Error(getErrorMessage(processBody, `Failed to ingest upload (${processResponse.status})`))
  }

  onProgress?.({ percent: 100, stage: 'process' })

  return {
    researcherSessionId,
    storagePath: processBody?.storage_path || storagePath,
    jobId: processBody?.job_id || null,
    fileName: processBody?.file_name || file.name,
  }
}
