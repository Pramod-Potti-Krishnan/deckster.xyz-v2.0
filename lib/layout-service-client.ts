/**
 * Layout Service Client
 *
 * Client for the Layout Service (v7.5) that handles slide operations.
 * This service manages slide CRUD operations, layout changes, and reordering.
 *
 * Aligned with SLIDE_TYPES.md documentation
 */

import { SlideLayoutType, SLIDE_LAYOUT_DEFAULTS } from '@/types/elements'
import { createLayoutViewerUrlPolicy } from '@/lib/layout-viewer-url-policy'

// Layout Service API Base URL
import { inspectServiceUrl, requireServiceUrl, ServiceUrlConfigError } from '@/lib/service-url'
import { layoutServerAuthHeaders } from '@/lib/layout-server-auth' // ROW5-SERVER-AUTH

const layoutCandidates = () => [{ name: 'NEXT_PUBLIC_LAYOUT_SERVICE_URL', value: process.env.NEXT_PUBLIC_LAYOUT_SERVICE_URL }]
export const getLayoutServiceUrl = (baseUrl?: string) => requireServiceUrl('Layout service', baseUrl === undefined
  ? layoutCandidates() : [{ name: 'baseUrl', value: baseUrl }])
const layoutUrlConfig = inspectServiceUrl('Layout service', layoutCandidates())
// Compatibility introspection only. Requests and viewer URLs use the resolver.
export const LAYOUT_SERVICE_URL = layoutUrlConfig.url ?? ''
export const LAYOUT_URL_CONFIG_ERROR = layoutUrlConfig.error

export const LAYOUT_VIEWER_URL_POLICY = createLayoutViewerUrlPolicy(
  LAYOUT_SERVICE_URL,
  process.env.NEXT_PUBLIC_LAYOUT_VIEWER_ALLOWED_ORIGINS,
)

function cleanLayoutOwnerUserId(ownerUserId?: string | null): string | null {
  if (typeof ownerUserId !== 'string') return null
  const owner = ownerUserId.trim()
  if (!owner || owner.length > 320 || owner.includes(',') || !/^[\x21-\x7e]+$/.test(owner)) {
    return null
  }
  return owner
}

function isConfiguredLayoutOrigin(targetUrl: string): boolean {
  const configured = inspectServiceUrl('Layout service', layoutCandidates()).url
  if (!configured) return false
  try {
    return new URL(targetUrl).origin === new URL(configured).origin
  } catch {
    return false
  }
}

function withVerifiedLayoutClientOwner(
  authHeaders: Record<string, string>,
  targetUrl: string,
  ownerUserId?: string | null,
): Record<string, string> {
  if (typeof window !== 'undefined' || !isConfiguredLayoutOrigin(targetUrl)) {
    return {}
  }
  const owner = cleanLayoutOwnerUserId(ownerUserId)
  if (Object.keys(authHeaders).length > 0 && owner) {
    return { ...authHeaders, 'X-Deckster-User-Id': owner }
  }
  return authHeaders
}

// ============================================================================
// TYPES
// ============================================================================

export interface LayoutServiceResponse {
  success: boolean
  message?: string
  slide_index?: number
  slide?: {
    layout: SlideLayoutType
    content: Record<string, unknown>
  }
  slide_count?: number
  detail?: string
  error?: {
    code: string
    message: string
  }
}

export interface AddSlideOptions {
  position?: number
  content?: Record<string, unknown>
  background_color?: string
  background_image?: string
}

export interface ChangeLayoutOptions {
  preserve_content?: boolean
  content_mapping?: Record<string, string>
}

// Slide-level narration fields (Script | Notes | References panel).
// All live at the slide top level on the Layout Service Slide model.
export interface SlideNarrationFields {
  script?: string
  speaker_notes?: string
  references?: string[]
  /** The shorter variant, for when questions have eaten the clock. Send it
   *  TOGETHER with `script` — Layout drops a compressed variant when `script`
   *  arrives alone, because a compression of replaced words is worse than no
   *  fallback at all. */
  script_compressed?: string
}

// ============================================================================
// SLIDE OPERATIONS
// ============================================================================

/**
 * Add a new slide to a presentation
 *
 * @param presentationId - The presentation UUID
 * @param layout - The slide layout type (e.g., 'C1-text', 'H1-structured')
 * @param options - Optional parameters (position, content, background)
 * @returns Promise with the operation result
 *
 * @example
 * await addSlide('abc123', 'C1-text', {
 *   position: 2,
 *   content: { slide_title: 'My Title', body: '<p>Content</p>' }
 * })
 */
export async function addSlide(
  presentationId: string,
  layout: SlideLayoutType,
  options: AddSlideOptions = {},
  baseUrl?: string
): Promise<LayoutServiceResponse> {
  try {
    const response = await fetch(
      `${getLayoutServiceUrl(baseUrl)}/api/presentations/${presentationId}/slides`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          layout,
          position: options.position,
          content: options.content || SLIDE_LAYOUT_DEFAULTS[layout],
          background_color: options.background_color,
          background_image: options.background_image,
        }),
      }
    )

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}))
      return {
        success: false,
        error: {
          code: `HTTP_${response.status}`,
          message: errorData.detail || `Request failed with status ${response.status}`,
        },
      }
    }

    return await response.json()
  } catch (error) {
    console.error('[LayoutService] addSlide failed:', error)
    return {
      success: false,
      error: {
        code: error instanceof ServiceUrlConfigError ? error.code : 'NETWORK_ERROR',
        message: error instanceof Error ? error.message : 'Network request failed',
      },
    }
  }
}

/**
 * Delete a slide from a presentation
 *
 * @param presentationId - The presentation UUID
 * @param slideIndex - The 0-based index of the slide to delete
 * @returns Promise with the operation result
 *
 * @note Cannot delete the last remaining slide
 */
export async function deleteSlide(
  presentationId: string,
  slideIndex: number,
  baseUrl?: string
): Promise<LayoutServiceResponse> {
  try {
    const response = await fetch(
      `${getLayoutServiceUrl(baseUrl)}/api/presentations/${presentationId}/slides/${slideIndex}`,
      {
        method: 'DELETE',
      }
    )

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}))
      return {
        success: false,
        error: {
          code: `HTTP_${response.status}`,
          message: errorData.detail || `Request failed with status ${response.status}`,
        },
      }
    }

    return await response.json()
  } catch (error) {
    console.error('[LayoutService] deleteSlide failed:', error)
    return {
      success: false,
      error: {
        code: error instanceof ServiceUrlConfigError ? error.code : 'NETWORK_ERROR',
        message: error instanceof Error ? error.message : 'Network request failed',
      },
    }
  }
}

/**
 * Duplicate a slide in a presentation
 *
 * @param presentationId - The presentation UUID
 * @param slideIndex - The 0-based index of the slide to duplicate
 * @param insertAfter - Whether to insert after the source slide (default: true)
 * @returns Promise with the operation result
 */
export async function duplicateSlide(
  presentationId: string,
  slideIndex: number,
  insertAfter: boolean = true,
  baseUrl?: string
): Promise<LayoutServiceResponse> {
  try {
    const response = await fetch(
      `${getLayoutServiceUrl(baseUrl)}/api/presentations/${presentationId}/slides/${slideIndex}/duplicate`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ insert_after: insertAfter }),
      }
    )

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}))
      return {
        success: false,
        error: {
          code: `HTTP_${response.status}`,
          message: errorData.detail || `Request failed with status ${response.status}`,
        },
      }
    }

    return await response.json()
  } catch (error) {
    console.error('[LayoutService] duplicateSlide failed:', error)
    return {
      success: false,
      error: {
        code: error instanceof ServiceUrlConfigError ? error.code : 'NETWORK_ERROR',
        message: error instanceof Error ? error.message : 'Network request failed',
      },
    }
  }
}

/**
 * Reorder slides in a presentation
 *
 * @param presentationId - The presentation UUID
 * @param fromIndex - The current 0-based index of the slide
 * @param toIndex - The target 0-based index for the slide
 * @returns Promise with the operation result
 */
export async function reorderSlides(
  presentationId: string,
  fromIndex: number,
  toIndex: number,
  baseUrl?: string
): Promise<LayoutServiceResponse> {
  try {
    const response = await fetch(
      `${getLayoutServiceUrl(baseUrl)}/api/presentations/${presentationId}/slides/reorder`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from_index: fromIndex,
          to_index: toIndex,
        }),
      }
    )

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}))
      return {
        success: false,
        error: {
          code: `HTTP_${response.status}`,
          message: errorData.detail || `Request failed with status ${response.status}`,
        },
      }
    }

    return await response.json()
  } catch (error) {
    console.error('[LayoutService] reorderSlides failed:', error)
    return {
      success: false,
      error: {
        code: error instanceof ServiceUrlConfigError ? error.code : 'NETWORK_ERROR',
        message: error instanceof Error ? error.message : 'Network request failed',
      },
    }
  }
}

/**
 * Change the layout of an existing slide
 *
 * @param presentationId - The presentation UUID
 * @param slideIndex - The 0-based index of the slide
 * @param newLayout - The new layout type to apply
 * @param options - Optional parameters (preserve_content, content_mapping)
 * @returns Promise with the operation result
 */
export async function changeSlideLayout(
  presentationId: string,
  slideIndex: number,
  newLayout: SlideLayoutType,
  options: ChangeLayoutOptions = {},
  baseUrl?: string
): Promise<LayoutServiceResponse> {
  try {
    const response = await fetch(
      `${getLayoutServiceUrl(baseUrl)}/api/presentations/${presentationId}/slides/${slideIndex}/layout`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          new_layout: newLayout,
          preserve_content: options.preserve_content ?? true,
          content_mapping: options.content_mapping,
        }),
      }
    )

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}))
      return {
        success: false,
        error: {
          code: `HTTP_${response.status}`,
          message: errorData.detail || `Request failed with status ${response.status}`,
        },
      }
    }

    return await response.json()
  } catch (error) {
    console.error('[LayoutService] changeSlideLayout failed:', error)
    return {
      success: false,
      error: {
        code: error instanceof ServiceUrlConfigError ? error.code : 'NETWORK_ERROR',
        message: error instanceof Error ? error.message : 'Network request failed',
      },
    }
  }
}

/**
 * Update top-level fields of an existing slide (script, speaker notes, references)
 *
 * @param presentationId - The presentation UUID
 * @param slideIndex - The 0-based index of the slide
 * @param fields - Slide-level fields to update (script, speaker_notes, references)
 * @returns Promise with the operation result
 *
 * @note The Layout Service lifts these fields to the slide top level;
 *       anything else in the body would be treated as slide content.
 */
export async function updateSlideFields(
  presentationId: string,
  slideIndex: number,
  fields: SlideNarrationFields,
  baseUrl?: string
): Promise<LayoutServiceResponse> {
  try {
    const response = await fetch(
      `${getLayoutServiceUrl(baseUrl)}/api/presentations/${presentationId}/slides/${slideIndex}`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(fields),
      }
    )

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}))
      return {
        success: false,
        error: {
          code: `HTTP_${response.status}`,
          message: errorData.detail || `Request failed with status ${response.status}`,
        },
      }
    }

    return await response.json()
  } catch (error) {
    console.error('[LayoutService] updateSlideFields failed:', error)
    return {
      success: false,
      error: {
        code: error instanceof ServiceUrlConfigError ? error.code : 'NETWORK_ERROR',
        message: error instanceof Error ? error.message : 'Network request failed',
      },
    }
  }
}

// Result of a concurrency-guarded narration PATCH.
export interface SlideNarrationUpdateResult {
  success: boolean
  /** HTTP status (200 on success, 409 on optimistic conflict) */
  status?: number
  /** deck updated_at echoed back on a 200 — thread this into the next save */
  updatedAt?: string
  /** deck updated_at the server currently holds, returned on a 409 */
  currentUpdatedAt?: string
  error?: {
    code: string
    message: string
  }
}

/**
 * Update a slide's narration (script / speaker_notes / references) by STABLE
 * slide_id, guarded by optimistic concurrency.
 *
 * PATCH /api/presentations/{id}/slides/{slide_id}/narration
 * Body: { script?, speaker_notes?, references?, expected_updated_at }
 *   - 200 { ok, updated_at }        — saved; updated_at advances
 *   - 409 { current_updated_at }    — the deck changed since the caller's read;
 *                                     the write was rejected to avoid a clobber
 *
 * `expected_updated_at` is REQUIRED — pass the deck updated_at captured from the
 * last authoritative GET (or the previous save's response).
 */
export async function updateSlideNarration(
  presentationId: string,
  slideId: string,
  fields: SlideNarrationFields,
  expectedUpdatedAt: string,
  baseUrl?: string,
  ownerUserId?: string
): Promise<SlideNarrationUpdateResult> {
  try {
    const targetUrl = getLayoutServiceUrl(baseUrl)
    const requestInit: RequestInit & { headers: Record<string, string> } = {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...layoutServerAuthHeaders() }, // ROW5-SERVER-AUTH
      body: JSON.stringify({ ...fields, expected_updated_at: expectedUpdatedAt }),
    }
    if (typeof window === 'undefined' && isConfiguredLayoutOrigin(targetUrl)) {
      const owner = cleanLayoutOwnerUserId(ownerUserId)
      if (owner && 'X-Layout-Service-Token' in requestInit.headers) {
        requestInit.headers['X-Deckster-User-Id'] = owner
      }
    } else {
      delete requestInit.headers['X-Layout-Service-Token']
    }
    const response = await fetch(
      `${targetUrl}/api/presentations/${presentationId}/slides/${encodeURIComponent(
        slideId
      )}/narration`,
      requestInit
    )

    if (response.status === 409) {
      const data = await response.json().catch(() => ({}))
      return {
        success: false,
        status: 409,
        currentUpdatedAt:
          typeof data?.current_updated_at === 'string' ? data.current_updated_at : undefined,
      }
    }

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}))
      return {
        success: false,
        status: response.status,
        error: {
          code: `HTTP_${response.status}`,
          message: errorData.detail || `Request failed with status ${response.status}`,
        },
      }
    }

    const data = await response.json().catch(() => ({}))
    return {
      success: true,
      status: 200,
      updatedAt: typeof data?.updated_at === 'string' ? data.updated_at : undefined,
    }
  } catch (error) {
    console.error('[LayoutService] updateSlideNarration failed:', error)
    return {
      success: false,
      error: {
        code: error instanceof ServiceUrlConfigError ? error.code : 'NETWORK_ERROR',
        message: error instanceof Error ? error.message : 'Network request failed',
      },
    }
  }
}

// ============================================================================
// PRESENTATION OPERATIONS
// ============================================================================

/**
 * Get the full presentation JSON (title, slides[], theme, …)
 *
 * @param presentationId - The presentation UUID
 * @returns Promise with the presentation JSON, or null on failure
 */
export async function getPresentation(
  presentationId: string,
  baseUrl?: string,
  ownerUserId?: string
): Promise<Record<string, any> | null> {
  try {
    const targetUrl = getLayoutServiceUrl(baseUrl)
    const authHeaders = withVerifiedLayoutClientOwner(layoutServerAuthHeaders(), targetUrl, ownerUserId) // ROW5-SERVER-AUTH
    const response = await fetch(
      `${targetUrl}/api/presentations/${presentationId}`,
      {
        method: 'GET',
        ...(Object.keys(authHeaders).length > 0 ? { headers: authHeaders } : {}), // ROW5-SERVER-AUTH
      }
    )

    if (!response.ok) {
      return null
    }

    return await response.json()
  } catch (error) {
    console.error('[LayoutService] getPresentation failed:', error)
    return null
  }
}

// Piece 055 V2 (NEXT_PUBLIC_STUDIO_NOTES_SAVE_V2_ENABLED, default off):
// dedicated narration read/write helpers with 15 s timeout, strict response
// verification (ok === true, matching slide_id, real updated_at), and < 60,000
// UTF-8 byte keepalive ceiling. Existing getPresentation / updateSlideNarration
// and all 020 server callers remain completely untouched.

/** Browser keepalive ceiling: strictly under 60,000 UTF-8 bytes (59,999 ok, 60,000 stays pending). */
export const NARRATION_KEEPALIVE_MAX_BYTES = 60_000

/** Hard read/write timeout for Piece 055 V2 narration requests (15 seconds). */
export const NOTES_V2_REQUEST_TIMEOUT_MS = 15_000

export function narrationPayloadByteLength(
  fields: SlideNarrationFields,
  expectedUpdatedAt: string,
): number {
  return new TextEncoder().encode(
    JSON.stringify({ ...fields, expected_updated_at: expectedUpdatedAt }),
  ).length
}

export type PresentationNotesReadV2Result =
  | { kind: 'ok'; status: number; presentation: Record<string, any> }
  | { kind: 'not_found'; status: 404 }
  | { kind: 'error'; status?: number; timedOut?: boolean; message: string }

export type SlideNarrationUpdateV2Result =
  | { kind: 'ok'; status: number; slideId: string; updatedAt: string }
  | { kind: 'conflict'; status: 409; currentUpdatedAt?: string }
  | { kind: 'not_found'; status: 404; message: string }
  | { kind: 'refused'; status: number; message: string }
  | { kind: 'too_large'; bodyBytes: number; message: string }
  | { kind: 'uncertain'; status?: number; timedOut?: boolean; code: string; message: string }

async function raceWithTimeout<T>(
  work: (signal?: AbortSignal) => Promise<T>,
  timeoutMs: number,
): Promise<{ timedOut: true } | { timedOut: false; value: T }> {
  const controller = typeof AbortController === 'function' ? new AbortController() : null
  let timer: ReturnType<typeof setTimeout> | null = null
  const timeoutPromise = new Promise<{ timedOut: true }>((resolve) => {
    timer = setTimeout(() => {
      try {
        controller?.abort()
      } catch {
        /* ignore abort errors */
      }
      resolve({ timedOut: true })
    }, timeoutMs)
  })
  const workPromise = Promise.resolve().then(() => work(controller?.signal)).then(
    (value) => ({ timedOut: false as const, value }),
  )
  // Prevent unhandled rejection if work rejects after timeout already won.
  workPromise.catch(() => {})
  try {
    return await Promise.race([workPromise, timeoutPromise])
  } finally {
    if (timer !== null) clearTimeout(timer)
  }
}

export function validatePresentationPayloadForNotesV2(
  data: unknown,
  expectedPresentationId: string,
): Record<string, any> | null {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null
  const obj = data as Record<string, unknown>
  if (typeof obj.id !== 'string' || obj.id !== expectedPresentationId) return null
  if (typeof obj.updated_at !== 'string' || obj.updated_at.trim().length === 0) return null
  if (!Array.isArray(obj.slides)) return null
  if (
    Object.prototype.hasOwnProperty.call(obj, 'slide_count')
    && obj.slide_count !== undefined
  ) {
    if (
      typeof obj.slide_count !== 'number'
      || !Number.isSafeInteger(obj.slide_count)
      || obj.slide_count !== obj.slides.length
    ) {
      return null
    }
  }
  const seenSlideIds = new Set<string>()
  for (let i = 0; i < obj.slides.length; i += 1) {
    const raw = obj.slides[i]
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
    const slideId = (raw as Record<string, unknown>).slide_id
    if (typeof slideId !== 'string' || slideId.trim().length === 0) return null
    if (seenSlideIds.has(slideId)) return null
    seenSlideIds.add(slideId)
  }
  return obj as Record<string, any>
}

export async function getPresentationForNotesV2(
  presentationId: string,
  options?: { baseUrl?: string; timeoutMs?: number },
): Promise<PresentationNotesReadV2Result> {
  const timeoutMs = options?.timeoutMs ?? NOTES_V2_REQUEST_TIMEOUT_MS
  let targetUrl: string
  try {
    targetUrl = getLayoutServiceUrl(options?.baseUrl)
  } catch (error) {
    return {
      kind: 'error',
      message: error instanceof Error ? error.message : 'Layout service URL unavailable',
    }
  }

  try {
    const raced = await raceWithTimeout(async (signal) => {
      const response = await fetch(
        `${targetUrl}/api/presentations/${encodeURIComponent(presentationId)}`,
        {
          method: 'GET',
          ...(signal ? { signal } : {}),
        },
      )
      if (response.status === 404) {
        return { kind: 'not_found' as const, status: 404 as const }
      }
      if (!response.ok) {
        return {
          kind: 'error' as const,
          status: response.status,
          message: `Request failed with status ${response.status}`,
        }
      }
      if (response.status !== 200) {
        return {
          kind: 'error' as const,
          status: response.status,
          message: 'Incomplete presentation payload',
        }
      }
      let data: unknown = null
      try {
        data = await response.json()
      } catch {
        return {
          kind: 'error' as const,
          status: response.status,
          message: 'Incomplete presentation payload',
        }
      }
      const validated = validatePresentationPayloadForNotesV2(data, presentationId)
      if (!validated) {
        return {
          kind: 'error' as const,
          status: response.status,
          message: 'Incomplete presentation payload',
        }
      }
      return {
        kind: 'ok' as const,
        status: 200 as const,
        presentation: validated,
      }
    }, timeoutMs)

    if (raced.timedOut) {
      return { kind: 'error', timedOut: true, message: 'Timed out loading presentation notes' }
    }
    return raced.value
  } catch (error) {
    return {
      kind: 'error',
      message: error instanceof Error ? error.message : 'Network request failed',
    }
  }
}

export async function updateSlideNarrationV2(
  presentationId: string,
  slideId: string,
  fields: SlideNarrationFields,
  expectedUpdatedAt: string,
  options?: { baseUrl?: string; keepalive?: boolean; timeoutMs?: number },
): Promise<SlideNarrationUpdateV2Result> {
  const keepalive = options?.keepalive === true
  const timeoutMs = options?.timeoutMs ?? NOTES_V2_REQUEST_TIMEOUT_MS
  const body = JSON.stringify({ ...fields, expected_updated_at: expectedUpdatedAt })

  if (keepalive) {
    const bodyBytes = new TextEncoder().encode(body).length
    if (bodyBytes >= NARRATION_KEEPALIVE_MAX_BYTES) {
      return {
        kind: 'too_large',
        bodyBytes,
        message: `Narration keepalive body (${bodyBytes} bytes) reaches ${NARRATION_KEEPALIVE_MAX_BYTES} byte limit`,
      }
    }
  }

  let targetUrl: string
  try {
    targetUrl = getLayoutServiceUrl(options?.baseUrl)
  } catch (error) {
    return {
      kind: 'uncertain',
      code: error instanceof ServiceUrlConfigError ? error.code : 'CONFIG_ERROR',
      message: error instanceof Error ? error.message : 'Layout service URL unavailable',
    }
  }

  try {
    const raced = await raceWithTimeout(async (signal) => {
      const requestInit: RequestInit = {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body,
        ...(keepalive ? { keepalive: true } : {}),
        ...(signal ? { signal } : {}),
      }
      const response = await fetch(
        `${targetUrl}/api/presentations/${encodeURIComponent(presentationId)}/slides/${encodeURIComponent(
          slideId,
        )}/narration`,
        requestInit,
      )

      if (response.status === 409) {
        const data = await response.json().catch(() => ({}))
        const currentUpdatedAt =
          data && typeof data === 'object' && typeof (data as Record<string, unknown>).current_updated_at === 'string'
            && ((data as Record<string, unknown>).current_updated_at as string).trim().length > 0
            ? ((data as Record<string, unknown>).current_updated_at as string)
            : undefined
        return { kind: 'conflict' as const, status: 409 as const, currentUpdatedAt }
      }

      if (response.status === 404) {
        const errorData = await response.json().catch(() => ({}))
        const detail = errorData && typeof errorData === 'object' && typeof (errorData as Record<string, unknown>).detail === 'string'
          ? ((errorData as Record<string, unknown>).detail as string)
          : 'Slide not found'
        return { kind: 'not_found' as const, status: 404 as const, message: detail }
      }

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}))
        const detail = errorData && typeof errorData === 'object' && typeof (errorData as Record<string, unknown>).detail === 'string'
          ? ((errorData as Record<string, unknown>).detail as string)
          : `Request failed with status ${response.status}`
        if (response.status === 400 || response.status === 401 || response.status === 403 || response.status === 405 || response.status === 422) {
          return { kind: 'refused' as const, status: response.status, message: detail }
        }
        return {
          kind: 'uncertain' as const,
          status: response.status,
          code: `HTTP_${response.status}`,
          message: detail,
        }
      }

      let data: Record<string, unknown> | null = null
      try {
        const parsed = await response.json()
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          data = parsed as Record<string, unknown>
        }
      } catch {
        data = null
      }

      const returnedOk = data?.ok === true
      const returnedSlideId = typeof data?.slide_id === 'string' ? data.slide_id : null
      const returnedUpdatedAt =
        typeof data?.updated_at === 'string' && data.updated_at.trim().length > 0
          ? data.updated_at
          : null

      if (!returnedOk || returnedSlideId !== slideId || !returnedUpdatedAt) {
        return {
          kind: 'uncertain' as const,
          status: response.status,
          code: 'UNACKNOWLEDGED_RESPONSE',
          message: 'Narration save was not acknowledged by the server',
        }
      }

      return {
        kind: 'ok' as const,
        status: response.status,
        slideId: returnedSlideId,
        updatedAt: returnedUpdatedAt,
      }
    }, timeoutMs)

    if (raced.timedOut) {
      return {
        kind: 'uncertain',
        timedOut: true,
        code: 'TIMEOUT',
        message: 'Timed out saving presentation notes',
      }
    }
    return raced.value
  } catch (error) {
    return {
      kind: 'uncertain',
      code: error instanceof ServiceUrlConfigError ? error.code : 'NETWORK_ERROR',
      message: error instanceof Error ? error.message : 'Network request failed',
    }
  }
}

/**
 * Get the presentation viewer URL
 *
 * @param presentationId - The presentation UUID
 * @returns The URL to view the presentation
 */
export function getPresentationViewerUrl(presentationId: string, baseUrl?: string): string {
  return `${getLayoutServiceUrl(baseUrl)}/p/${presentationId}`
}

/**
 * List version history for a presentation
 *
 * @param presentationId - The presentation UUID
 * @returns Promise with version list
 */
export async function listVersions(
  presentationId: string,
  baseUrl?: string
): Promise<LayoutServiceResponse & { versions?: Array<{ id: string; timestamp: string }> }> {
  try {
    const response = await fetch(
      `${getLayoutServiceUrl(baseUrl)}/api/presentations/${presentationId}/versions`,
      {
        method: 'GET',
      }
    )

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}))
      return {
        success: false,
        error: {
          code: `HTTP_${response.status}`,
          message: errorData.detail || `Request failed with status ${response.status}`,
        },
      }
    }

    return await response.json()
  } catch (error) {
    console.error('[LayoutService] listVersions failed:', error)
    return {
      success: false,
      error: {
        code: error instanceof ServiceUrlConfigError ? error.code : 'NETWORK_ERROR',
        message: error instanceof Error ? error.message : 'Network request failed',
      },
    }
  }
}

/**
 * Restore a specific version of a presentation
 *
 * @param presentationId - The presentation UUID
 * @param versionId - The version ID to restore
 * @returns Promise with the operation result
 */
export async function restoreVersion(
  presentationId: string,
  versionId: string,
  baseUrl?: string
): Promise<LayoutServiceResponse> {
  try {
    const response = await fetch(
      `${getLayoutServiceUrl(baseUrl)}/api/presentations/${presentationId}/restore/${versionId}`,
      {
        method: 'POST',
      }
    )

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}))
      return {
        success: false,
        error: {
          code: `HTTP_${response.status}`,
          message: errorData.detail || `Request failed with status ${response.status}`,
        },
      }
    }

    return await response.json()
  } catch (error) {
    console.error('[LayoutService] restoreVersion failed:', error)
    return {
      success: false,
      error: {
        code: error instanceof ServiceUrlConfigError ? error.code : 'NETWORK_ERROR',
        message: error instanceof Error ? error.message : 'Network request failed',
      },
    }
  }
}

// ============================================================================
// UTILITY CLASS
// ============================================================================

/**
 * SlideManager class for managing slides in a presentation
 *
 * @example
 * const manager = new SlideManager('https://layout-service.com')
 * await manager.addSlide('presentation-uuid', 'C1-text', { position: 2 })
 */
export class SlideManager {
  private baseUrl: string | undefined

  constructor(baseUrl?: string) {
    this.baseUrl = baseUrl
  }

  async addSlide(
    presentationId: string,
    layout: SlideLayoutType,
    options: AddSlideOptions = {}
  ): Promise<LayoutServiceResponse> {
    return addSlide(presentationId, layout, options, this.baseUrl)
  }

  async deleteSlide(
    presentationId: string,
    slideIndex: number
  ): Promise<LayoutServiceResponse> {
    return deleteSlide(presentationId, slideIndex, this.baseUrl)
  }

  async duplicateSlide(
    presentationId: string,
    slideIndex: number,
    insertAfter: boolean = true
  ): Promise<LayoutServiceResponse> {
    return duplicateSlide(presentationId, slideIndex, insertAfter, this.baseUrl)
  }

  async reorderSlides(
    presentationId: string,
    fromIndex: number,
    toIndex: number
  ): Promise<LayoutServiceResponse> {
    return reorderSlides(presentationId, fromIndex, toIndex, this.baseUrl)
  }

  async changeLayout(
    presentationId: string,
    slideIndex: number,
    newLayout: SlideLayoutType,
    options: ChangeLayoutOptions = {}
  ): Promise<LayoutServiceResponse> {
    return changeSlideLayout(presentationId, slideIndex, newLayout, options, this.baseUrl)
  }

  async updateSlideFields(
    presentationId: string,
    slideIndex: number,
    fields: SlideNarrationFields
  ): Promise<LayoutServiceResponse> {
    return updateSlideFields(presentationId, slideIndex, fields, this.baseUrl)
  }

  getViewerUrl(presentationId: string): string {
    return getPresentationViewerUrl(presentationId, this.baseUrl)
  }
}

// Export a default instance
export const slideManager = new SlideManager()
