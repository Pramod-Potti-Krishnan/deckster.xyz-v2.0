/**
 * CA2-064 Doc D T2 Template-Upload Custody Sender Seam (OWNER-G).
 *
 * Flag: NEXT_PUBLIC_STUDIO_TEMPLATE_UPLOAD_INTENT_ENABLED (exact string "true", default OFF).
 *   - Off: storage-upload-url body and auth path are 100% unchanged.
 *   - On + ordinary/non-template uploads: storage-upload-url body and auth path are 100% unchanged.
 *   - On + template_ingest upload:
 *       1. Augments `/api/v1/files/storage-upload-url` JSON body with `intent: "template_ingest"`.
 *       2. Fails closed BEFORE sending `/api/v1/files/storage-upload-url` unless a non-empty,
 *          freshly minted `X-Deckster-Session-Token` is obtained (or the same-origin upload proxy
 *          is enabled, which mints and enforces `X-Deckster-Session-Token` server-side).
 */
import { isStudioResearcherProxyEnabled } from '@/lib/researcher-upload-proxy'

export interface TemplateUploadTokenCredential {
  header: string
  token: string
}

export type TemplateUploadFetch = (input: string, init?: RequestInit) => Promise<Response>

export interface TemplateUploadTokenClient {
  getCredential(
    fetchImpl: TemplateUploadFetch,
    sessionId: string,
    owner: string,
    options?: { forceRefresh?: boolean },
  ): Promise<TemplateUploadTokenCredential | null>
}

export const STUDIO_TEMPLATE_UPLOAD_INTENT_FLAG = 'NEXT_PUBLIC_STUDIO_TEMPLATE_UPLOAD_INTENT_ENABLED'
export const TEMPLATE_UPLOAD_INTENT = 'template_ingest' as const
export const TEMPLATE_UPLOAD_SESSION_TOKEN_HEADER = 'X-Deckster-Session-Token' as const

export const STUDIO_TEMPLATE_UPLOAD_INTENT_ENABLED =
  process.env.NEXT_PUBLIC_STUDIO_TEMPLATE_UPLOAD_INTENT_ENABLED === 'true'

export function isStudioTemplateUploadIntentEnabled(
  env: Record<string, string | undefined> | null | undefined = process.env,
): boolean {
  return Boolean(env && env.NEXT_PUBLIC_STUDIO_TEMPLATE_UPLOAD_INTENT_ENABLED === 'true')
}

/** True ONLY for the exact template-ingest custody intent. Ordinary uploads return false. */
export function isTemplateIngestIntent(intent: unknown): intent is typeof TEMPLATE_UPLOAD_INTENT {
  return intent === TEMPLATE_UPLOAD_INTENT
}

export class TemplateUploadAuthError extends Error {
  readonly code: string
  constructor(message: string, code = 'template_upload_session_token_required') {
    super(message)
    this.name = 'TemplateUploadAuthError'
    this.code = code
  }
}

export interface StorageUploadUrlBaseBody {
  session_id: string
  filename: string
  content_type: string
}

export type StorageUploadUrlBody = StorageUploadUrlBaseBody & {
  intent?: typeof TEMPLATE_UPLOAD_INTENT
}

/**
 * Augments the `/api/v1/files/storage-upload-url` JSON payload with `intent: "template_ingest"`
 * ONLY when `enabled` is true AND `intent === "template_ingest"`. Ordinary uploads return `base` unchanged.
 */
export function buildStorageUploadUrlBody(
  base: StorageUploadUrlBaseBody,
  intent?: string,
  enabled: boolean = isStudioTemplateUploadIntentEnabled(),
): StorageUploadUrlBody {
  if (!enabled || !isTemplateIngestIntent(intent)) return base
  return {
    ...base,
    intent: TEMPLATE_UPLOAD_INTENT,
  }
}

/**
 * Fail-closed validator for a minted session token credential before sending a template_ingest
 * `/api/v1/files/storage-upload-url` request. Never falls back to an unauthenticated request.
 */
export function assertTemplateUploadSessionToken(
  credential: TemplateUploadTokenCredential | null | undefined,
): Record<string, string> {
  const token = typeof credential?.token === 'string' ? credential.token.trim() : ''
  const header = typeof credential?.header === 'string' ? credential.header.trim() : ''
  if (!token || header.toLowerCase() !== TEMPLATE_UPLOAD_SESSION_TOKEN_HEADER.toLowerCase()) {
    throw new TemplateUploadAuthError(
      'Template upload requires a freshly minted X-Deckster-Session-Token before requesting an upload URL.',
    )
  }
  return { [TEMPLATE_UPLOAD_SESSION_TOKEN_HEADER]: token }
}

export interface ResolveTemplateUploadPrepareHeadersInput {
  fetchImpl: TemplateUploadFetch
  sessionId: string | null | undefined
  userId: string | null | undefined
  intent?: string
  enabled?: boolean
  proxyEnabled?: boolean
  client?: TemplateUploadTokenClient
}

/**
 * Resolves the auth headers for `/api/v1/files/storage-upload-url`.
 * - Flag OFF or non-`template_ingest` intent: returns `{}` (zero change to existing uploads).
 * - Proxy ON: returns `{}` (the server proxy `/api/researcher/upload/storage-upload-url` enforces
 *   session ownership and mints `X-Deckster-Session-Token` server-side before forwarding).
 * - Flag ON + `template_ingest` + direct mode: freshly mints (`forceRefresh: true`) and validates
 *   a non-empty `X-Deckster-Session-Token`, failing closed with `TemplateUploadAuthError` (or
 *   `UploadSessionRefusedError`) BEFORE any upload-url request is sent.
 */
export async function resolveTemplateUploadPrepareHeaders(
  input: ResolveTemplateUploadPrepareHeadersInput,
): Promise<Record<string, string>> {
  const enabled = input.enabled ?? isStudioTemplateUploadIntentEnabled()
  if (!enabled || !isTemplateIngestIntent(input.intent)) return {}

  const proxyEnabled = input.proxyEnabled ?? isStudioResearcherProxyEnabled()
  if (proxyEnabled) return {}

  const sessionId = typeof input.sessionId === 'string' ? input.sessionId.trim() : ''
  const userId = typeof input.userId === 'string' ? input.userId.trim() : ''
  if (!sessionId || !userId || userId === 'anonymous') {
    throw new TemplateUploadAuthError(
      'Template upload requires a signed-in user and session id to mint X-Deckster-Session-Token.',
    )
  }

  const client = input.client
  if (!client) {
    throw new TemplateUploadAuthError(
      'Template upload requires a session token client to mint X-Deckster-Session-Token.',
    )
  }
  let credential: TemplateUploadTokenCredential | null
  try {
    credential = await client.getCredential(input.fetchImpl, sessionId, userId, { forceRefresh: true })
  } catch (error) {
    if (error instanceof Error && error.name === 'UploadSessionRefusedError') throw error
    throw new TemplateUploadAuthError(
      'Template upload failed to mint a required X-Deckster-Session-Token.',
    )
  }
  return assertTemplateUploadSessionToken(credential)
}
