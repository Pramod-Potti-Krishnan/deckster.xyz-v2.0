/**
 * Piece 090 (NEXT_PUBLIC_STUDIO_TEMPLATE_GUARD_V1, exact "true", default off):
 * Closes saving a deck as a template, selecting/applying a saved template to a new deck,
 * and generating new-topic / ditto decks from a template while preserving PowerPoint import,
 * original uploaded slide replay ("Use original" / "Reuse as-is"), existing decks, and management.
 *
 * Pure, import-free helper so every client, server route, and offline Node test shares the
 * exact same switch reader, wording constants, and clear-only state transitions.
 */

export const STUDIO_TEMPLATE_GUARD_FLAG = 'NEXT_PUBLIC_STUDIO_TEMPLATE_GUARD_V1'

export function isStudioTemplateGuardEnabled(): boolean {
  try {
    return process.env.NEXT_PUBLIC_STUDIO_TEMPLATE_GUARD_V1 === 'true'
  } catch {
    return false
  }
}

// Exact PK words (090-template-eligibility.md L24-38)
export const TEMPLATE_GUARD_EMPTY_SAVED = 'No saved templates yet.'
export const TEMPLATE_GUARD_SAVE_UNAVAILABLE = 'Saving a deck as a template is unavailable.'
export const TEMPLATE_GUARD_STALE_SELECTION = "You can't start a new deck from this template. Remove it to continue."
export const TEMPLATE_GUARD_REMOVE_ACTION = 'Remove template'
export const TEMPLATE_GUARD_BLOCKED_GENERATION = "You can't start a new deck from this template."
export const TEMPLATE_GUARD_FAILED_CLEAR = 'The template is still selected. Please try again.'

// Wire contract shared with Director (Piece 090, #1601 / #1603 / CA2-2618 §A)
export const TEMPLATE_GUARD_SAVE_CLOSED_CODE = 'TEMPLATE_SAVE_CLOSED'
export const TEMPLATE_GUARD_REUSE_CLOSED_CODE = 'TEMPLATE_REUSE_CLOSED'
export const TEMPLATE_GUARD_SELECTION_CLOSED_CODE = 'TEMPLATE_SELECTION_CLOSED'
export const TEMPLATE_GUARD_CLEAR_FAILED_CODE = 'TEMPLATE_CLEAR_FAILED'
export const TEMPLATE_GUARD_CLEAR_CONFIRMED_CODE = 'TEMPLATE_CLEAR_CONFIRMED'
export const TEMPLATE_GUARD_CLEAR_VALUE = 'template_guard_clear'
export const TEMPLATE_GUARD_CLEAR_PREFIX = 'template_guard_clear:'
export const TEMPLATE_GUARD_CLEAR_TIMEOUT_MS = 10_000
export const TEMPLATE_GUARD_RESTORED_SESSION_PREFIX = 'deckster_template_guard_restored_v1:'

export function normalizeTemplateGuardId(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed ? trimmed : null
}

/**
 * Always emit `template_guard_clear:<id>` — including the trailing colon (`template_guard_clear:`)
 * when expectedTemplateId is absent — matching Director's `is_remove_action` prefix check.
 */
export function buildTemplateGuardClearActionValue(expectedTemplateId?: string | null): string {
  const trimmed = normalizeTemplateGuardId(expectedTemplateId) ?? ''
  return `${TEMPLATE_GUARD_CLEAR_PREFIX}${trimmed}`
}

export function extractTemplateGuardClearExpectedId(actionValue?: string | null): string | null {
  if (typeof actionValue !== 'string') return null
  if (actionValue === TEMPLATE_GUARD_CLEAR_VALUE) return null
  if (actionValue.startsWith(TEMPLATE_GUARD_CLEAR_PREFIX)) {
    const id = actionValue.slice(TEMPLATE_GUARD_CLEAR_PREFIX.length).trim()
    return id || null
  }
  return null
}

export function isTemplateGuardClearActionValue(actionValue?: string | null): boolean {
  return (
    actionValue === TEMPLATE_GUARD_CLEAR_VALUE ||
    (typeof actionValue === 'string' && actionValue.startsWith(TEMPLATE_GUARD_CLEAR_PREFIX))
  )
}

export interface TemplateGuardHoldState {
  expectedTemplateId: string | null
  failed: boolean
  source: 'local' | 'server'
}

export interface PendingTemplateGuardClear {
  userId: string | null
  sessionId: string | null
  connectionGeneration: number
  expectedTemplateId: string | null
  holdSource: 'local' | 'server'
}

function normalizeApostrophe(text: string): string {
  return text.replace(/[\u2018\u2019]/g, "'").trim()
}

export function parseTemplateGuardActionRequest(
  message: unknown,
): { kind: 'hold'; expectedTemplateId: string | null; failed: boolean } | null {
  if (!message || typeof message !== 'object') return null
  const msg = message as { type?: unknown; payload?: Record<string, unknown> | null }
  if (msg.type !== 'action_request' || !msg.payload || typeof msg.payload !== 'object') return null
  const payload = msg.payload
  const code = typeof payload.code === 'string' ? payload.code : ''
  const promptText = typeof payload.prompt_text === 'string' ? normalizeApostrophe(payload.prompt_text) : ''
  const actions = Array.isArray(payload.actions) ? (payload.actions as Array<{ value?: unknown; label?: unknown }>) : []
  const clearAction = actions.find((a) => typeof a?.value === 'string' && isTemplateGuardClearActionValue(a.value))
  const isSelectionClosed =
    code === TEMPLATE_GUARD_SELECTION_CLOSED_CODE ||
    promptText === normalizeApostrophe(TEMPLATE_GUARD_STALE_SELECTION)
  const isClearFailed =
    code === TEMPLATE_GUARD_CLEAR_FAILED_CODE ||
    promptText === normalizeApostrophe(TEMPLATE_GUARD_FAILED_CLEAR)
  if (!isSelectionClosed && !isClearFailed && !clearAction) return null
  const explicitExpected = normalizeTemplateGuardId(payload.expected_template_id)
  const actionExpected = clearAction ? extractTemplateGuardClearExpectedId(clearAction.value as string) : null
  return {
    kind: 'hold',
    expectedTemplateId: explicitExpected ?? actionExpected ?? null,
    failed: isClearFailed,
  }
}

export interface ParsedTemplateGuardClearConfirmed {
  confirmed: true
  clearedTemplateId: string | null
  hasClearedTemplateIdField: boolean
}

export function parseTemplateGuardClearConfirmed(
  message: unknown,
): ParsedTemplateGuardClearConfirmed | null {
  if (!message || typeof message !== 'object') return null
  const msg = message as { type?: unknown; payload?: Record<string, unknown> | null }
  if (msg.type !== 'status_update' || !msg.payload || typeof msg.payload !== 'object') return null
  const payload = msg.payload
  if (payload.code !== TEMPLATE_GUARD_CLEAR_CONFIRMED_CODE && payload.template_guard_cleared !== true) {
    return null
  }
  const hasField = Object.prototype.hasOwnProperty.call(payload, 'cleared_template_id')
  const clearedId = normalizeTemplateGuardId(payload.cleared_template_id)
  return { confirmed: true, clearedTemplateId: clearedId, hasClearedTemplateIdField: hasField }
}

/**
 * Evaluate whether a TEMPLATE_CLEAR_CONFIRMED frame answers the exact currently outstanding
 * removal request in the same user/session/connection scope.
 * Never substitutes the requested ID for a missing acknowledgement ID; matches both-null for ID-less clears.
 */
export function evaluateTemplateGuardClearAck(input: {
  pendingClear: PendingTemplateGuardClear | null
  inFlight: boolean
  currentUserId: string | null
  currentSessionId: string | null
  currentConnectionGeneration: number
  messageSessionId?: string | null
  ack: ParsedTemplateGuardClearConfirmed
}): 'ignore' | 'mismatch' | 'match' {
  const { pendingClear, inFlight, currentUserId, currentSessionId, currentConnectionGeneration, messageSessionId, ack } = input
  if (!pendingClear || !inFlight) return 'ignore'
  if (pendingClear.userId !== currentUserId) return 'ignore'
  if (pendingClear.sessionId !== currentSessionId) return 'ignore'
  if (pendingClear.connectionGeneration !== currentConnectionGeneration) return 'ignore'
  const msgSid = normalizeTemplateGuardId(messageSessionId)
  if (msgSid && pendingClear.sessionId && msgSid !== pendingClear.sessionId) return 'ignore'

  const expectedId = normalizeTemplateGuardId(pendingClear.expectedTemplateId)
  const ackId = normalizeTemplateGuardId(ack.clearedTemplateId)
  if (expectedId !== ackId) return 'mismatch'
  return 'match'
}

export function applyAcknowledgedTemplateClear<
  TTemplate extends { id: string } | null,
  THandoff extends {
    template_mode?: boolean
    template_id?: string | null
    element_overrides?: unknown
  } | null,
>(input: {
  activeTemplate: TTemplate
  templateOverrides: Record<string, unknown>
  pendingHandoff: THandoff
  clearedTemplateId: string | null
  expectedTemplateId?: string | null
}): {
  cleared: boolean
  activeTemplate: TTemplate | null
  templateOverrides: Record<string, unknown>
  pendingHandoff: THandoff
} {
  const { activeTemplate, templateOverrides, pendingHandoff } = input
  const clearedId = normalizeTemplateGuardId(input.clearedTemplateId)
  if (input.expectedTemplateId !== undefined) {
    const expectedId = normalizeTemplateGuardId(input.expectedTemplateId)
    if (expectedId !== clearedId) {
      return { cleared: false, activeTemplate, templateOverrides, pendingHandoff }
    }
  }

  const activeId = activeTemplate ? normalizeTemplateGuardId(activeTemplate.id) : null
  if (activeTemplate) {
    // Both must agree (never clear a real local selection on an ID-less null ack, nor on a different ID).
    if (activeId !== clearedId) {
      return { cleared: false, activeTemplate, templateOverrides, pendingHandoff }
    }
  }

  const hasTemplateHandoff = Boolean(
    pendingHandoff && (pendingHandoff.template_mode === true || normalizeTemplateGuardId(pendingHandoff.template_id)),
  )
  let nextPending = pendingHandoff
  if (hasTemplateHandoff && pendingHandoff) {
    const pendingId = normalizeTemplateGuardId(pendingHandoff.template_id)
    if (pendingId !== null && pendingId !== clearedId) {
      return { cleared: false, activeTemplate, templateOverrides, pendingHandoff }
    }
    if (pendingId === null && clearedId !== null && !activeTemplate) {
      return { cleared: false, activeTemplate, templateOverrides, pendingHandoff }
    }
    const clone = { ...pendingHandoff, template_mode: false, template_id: null } as Record<string, unknown>
    delete clone.element_overrides
    nextPending = clone as THandoff
  }
  return {
    cleared: true,
    activeTemplate: null,
    templateOverrides: {},
    pendingHandoff: nextPending,
  }
}

/**
 * True when this session already owns a deck with content (matching Director's has_existing_deck:
 * built deck even with 1 slide, partial built slides, or manual deck content, NOT merely a blank
 * canvas or unbuilt strawman preview).
 */
export function hasExistingDeckContentForTemplateGuard(input: {
  templateSelectionLocked?: boolean
  finalPresentationUrl?: string | null
  finalPresentationId?: string | null
  presentationId?: string | null
  blankPresentationId?: string | null
  strawmanPresentationId?: string | null
  isBlankPresentation?: boolean
  activeVersion?: string | null
  hasPartialSlides?: boolean
  hasManualDeckContext?: boolean
}): boolean {
  if (input.templateSelectionLocked) return true
  if (normalizeTemplateGuardId(input.finalPresentationUrl)) return true
  if (normalizeTemplateGuardId(input.finalPresentationId)) return true
  if (input.hasPartialSlides) return true
  if (input.hasManualDeckContext) return true
  const presId = normalizeTemplateGuardId(input.presentationId)
  if (!presId) return false
  if (input.isBlankPresentation) return false
  const blankId = normalizeTemplateGuardId(input.blankPresentationId)
  if (blankId && presId === blankId) return false
  const strawId = normalizeTemplateGuardId(input.strawmanPresentationId)
  if (strawId && presId === strawId) return false
  if (input.activeVersion === 'strawman' || input.activeVersion === 'blank') return false
  return true
}

/**
 * True when Studio must block ordinary Director turns while Piece 090 is ON:
 * stops on local cached selection, server-only hold, staged template handoff, or an outstanding
 * removal in flight — even when activeTemplate is null.
 * Existing-content decks do NOT hold (unless a server hold or in-flight clear is active);
 * Studio drops the stale selection locally without sending it.
 */
export function isTemplateGuardTurnHeld(input: {
  guardEnabled: boolean
  hasExistingDeckContent: boolean
  activeTemplate: { id: string } | null
  templateGuardHold: TemplateGuardHoldState | null
  clearInFlight: boolean
  stagedPendingHandoff: {
    template_mode?: boolean
    template_id?: string | null
    submission_state?: string | null
  } | null
}): boolean {
  if (!input.guardEnabled) return false
  if (input.clearInFlight) return true
  if (input.templateGuardHold?.source === 'server') return true
  if (input.hasExistingDeckContent) return false
  if (input.activeTemplate) return true
  if (input.templateGuardHold) return true
  if (
    input.stagedPendingHandoff &&
    input.stagedPendingHandoff.submission_state !== 'submitted' &&
    input.stagedPendingHandoff.submission_state !== 'acknowledged' &&
    (input.stagedPendingHandoff.template_mode === true || normalizeTemplateGuardId(input.stagedPendingHandoff.template_id))
  ) {
    return true
  }
  return false
}

export interface TemplateGuardRestoredAttachment {
  id: string
  name: string
  size: number
  type: string
}

export interface TemplateGuardRestoredSession {
  version: 1
  owner_user_id: string
  session_id: string
  text: string
  store_name: string | null
  file_count: number
  attachments: TemplateGuardRestoredAttachment[]
  deep_research: boolean
  web_search: boolean
  extended_generation: boolean
  use_knowledge_graph: boolean
  theme: Record<string, unknown> | null
  thinking_level: string | null
}

export function templateGuardRestoredSessionKey(userId: string, sessionId: string): string {
  return `${TEMPLATE_GUARD_RESTORED_SESSION_PREFIX}${encodeURIComponent(userId)}:${encodeURIComponent(sessionId)}`
}

export function buildTemplateGuardRestoredSession(
  editedHandoff: {
    text?: unknown
    store_name?: unknown
    file_count?: unknown
    attachments?: unknown
    deep_research?: unknown
    web_search?: unknown
    extended_generation?: unknown
    use_knowledge_graph?: unknown
    theme?: unknown
  },
  scope: { userId: string; sessionId: string; thinkingLevel?: string | null },
): TemplateGuardRestoredSession {
  const attachments: TemplateGuardRestoredAttachment[] = Array.isArray(editedHandoff.attachments)
    ? editedHandoff.attachments
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object' && !Array.isArray(item)))
        .map((item) => ({
          id: typeof item.id === 'string' ? item.id : '',
          name: typeof item.name === 'string' ? item.name : '',
          size: typeof item.size === 'number' && Number.isFinite(item.size) ? Math.max(0, item.size) : 0,
          type: typeof item.type === 'string' && item.type ? item.type : 'application/octet-stream',
        }))
        .filter((item) => item.id.length > 0 && item.name.length > 0)
    : []
  const storeName = typeof editedHandoff.store_name === 'string' && editedHandoff.store_name.trim()
    ? editedHandoff.store_name.trim()
    : null
  const theme =
    editedHandoff.theme && typeof editedHandoff.theme === 'object' && !Array.isArray(editedHandoff.theme)
      ? { ...(editedHandoff.theme as Record<string, unknown>) }
      : null
  return {
    version: 1,
    owner_user_id: scope.userId,
    session_id: scope.sessionId,
    text: typeof editedHandoff.text === 'string' ? editedHandoff.text : '',
    store_name: storeName,
    file_count:
      typeof editedHandoff.file_count === 'number' && Number.isFinite(editedHandoff.file_count)
        ? Math.max(0, Math.trunc(editedHandoff.file_count))
        : attachments.length,
    attachments,
    deep_research: Boolean(editedHandoff.deep_research),
    web_search: Boolean(editedHandoff.web_search || editedHandoff.deep_research),
    extended_generation: editedHandoff.extended_generation !== undefined ? Boolean(editedHandoff.extended_generation) : true,
    use_knowledge_graph: Boolean(editedHandoff.use_knowledge_graph),
    theme,
    thinking_level: typeof scope.thinkingLevel === 'string' && scope.thinkingLevel.trim() ? scope.thinkingLevel.trim() : null,
  }
}

export function writeTemplateGuardRestoredSession(
  storage: { setItem: (key: string, value: string) => void } | null | undefined,
  record: TemplateGuardRestoredSession,
): void {
  if (!storage || !record.owner_user_id || !record.session_id) return
  try {
    storage.setItem(templateGuardRestoredSessionKey(record.owner_user_id, record.session_id), JSON.stringify(record))
  } catch {
    // Storage unavailable; in-memory editable state still holds the restored draft/options.
  }
}

export function readTemplateGuardRestoredSession(
  storage: { getItem: (key: string) => string | null } | null | undefined,
  userId: string | null | undefined,
  sessionId: string | null | undefined,
): TemplateGuardRestoredSession | null {
  if (!storage || !userId || !sessionId) return null
  try {
    const raw = storage.getItem(templateGuardRestoredSessionKey(userId, sessionId))
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<TemplateGuardRestoredSession> | null
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      parsed.version !== 1 ||
      parsed.owner_user_id !== userId ||
      parsed.session_id !== sessionId
    ) {
      return null
    }
    return buildTemplateGuardRestoredSession(parsed, {
      userId,
      sessionId,
      thinkingLevel: typeof parsed.thinking_level === 'string' ? parsed.thinking_level : null,
    })
  } catch {
    return null
  }
}

export function clearTemplateGuardRestoredSession(
  storage: { removeItem: (key: string) => void } | null | undefined,
  userId: string | null | undefined,
  sessionId: string | null | undefined,
): void {
  if (!storage || !userId || !sessionId) return
  try {
    storage.removeItem(templateGuardRestoredSessionKey(userId, sessionId))
  } catch {
    // Ignore storage failures.
  }
}

export function extractTemplateSaveRefusalMessage(status: number, body: unknown): string | null {
  if (status !== 403) return null
  if (!body || typeof body !== 'object') return null
  const record = body as Record<string, unknown>
  const detail = record.detail
  const detailObj = detail && typeof detail === 'object' ? (detail as Record<string, unknown>) : null
  const code =
    (typeof record.code === 'string' ? record.code : null) ??
    (typeof detailObj?.code === 'string' ? detailObj.code : null)
  if (code === TEMPLATE_GUARD_SAVE_CLOSED_CODE) {
    return TEMPLATE_GUARD_SAVE_UNAVAILABLE
  }
  const detailStr =
    typeof detail === 'string'
      ? detail
      : typeof detailObj?.message === 'string'
        ? detailObj.message
        : typeof record.error === 'string'
          ? record.error
          : ''
  if (
    detailStr.includes(TEMPLATE_GUARD_SAVE_CLOSED_CODE) ||
    normalizeApostrophe(detailStr) === normalizeApostrophe(TEMPLATE_GUARD_SAVE_UNAVAILABLE)
  ) {
    return TEMPLATE_GUARD_SAVE_UNAVAILABLE
  }
  return null
}
