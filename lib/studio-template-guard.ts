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
export const TEMPLATE_GUARD_COMMAND_UNAVAILABLE = "Templates aren't available right now."

// Piece 091 (CA2-2601 §E): Deckster's own future template catalogue (currently empty).
// Saved user items NEVER count as a Deckster catalogue.
export const DECKSTER_TEMPLATE_CATALOGUE_ITEMS: readonly { id: string; name: string }[] = Object.freeze([])

export function hasDecksterTemplateCatalogue(): boolean {
  return DECKSTER_TEMPLATE_CATALOGUE_ITEMS.length > 0
}

export function shouldHideStudioTemplatesSurface(): boolean {
  return isStudioTemplateGuardEnabled() && !hasDecksterTemplateCatalogue()
}

const BLOCKED_TEMPLATE_SLASH_RE = /(?:^|\s)\/(?:template|template-mode|switch-template|delete-template)(?=$|\s)/i

export function isBlockedTemplateSlashCommand(text: string): boolean {
  if (typeof text !== 'string') return false
  return BLOCKED_TEMPLATE_SLASH_RE.test(text.trim())
}

// Wire contract shared with Director (Piece 090, #1601 / #1603)
export const TEMPLATE_GUARD_SAVE_CLOSED_CODE = 'TEMPLATE_SAVE_CLOSED'
export const TEMPLATE_GUARD_REUSE_CLOSED_CODE = 'TEMPLATE_REUSE_CLOSED'
export const TEMPLATE_GUARD_SELECTION_CLOSED_CODE = 'TEMPLATE_SELECTION_CLOSED'
export const TEMPLATE_GUARD_CLEAR_FAILED_CODE = 'TEMPLATE_CLEAR_FAILED'
export const TEMPLATE_GUARD_CLEAR_CONFIRMED_CODE = 'TEMPLATE_CLEAR_CONFIRMED'
export const TEMPLATE_GUARD_CLEAR_VALUE = 'template_guard_clear'
export const TEMPLATE_GUARD_CLEAR_PREFIX = 'template_guard_clear:'

export function buildTemplateGuardClearActionValue(expectedTemplateId?: string | null): string {
  const trimmed = typeof expectedTemplateId === 'string' ? expectedTemplateId.trim() : ''
  return trimmed ? `${TEMPLATE_GUARD_CLEAR_PREFIX}${trimmed}` : TEMPLATE_GUARD_CLEAR_VALUE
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
  const explicitExpected =
    typeof payload.expected_template_id === 'string' && payload.expected_template_id.trim()
      ? payload.expected_template_id.trim()
      : null
  const actionExpected = clearAction ? extractTemplateGuardClearExpectedId(clearAction.value as string) : null
  return {
    kind: 'hold',
    expectedTemplateId: explicitExpected ?? actionExpected ?? null,
    failed: isClearFailed,
  }
}

export function parseTemplateGuardClearConfirmed(
  message: unknown,
): { confirmed: true; clearedTemplateId: string | null } | null {
  if (!message || typeof message !== 'object') return null
  const msg = message as { type?: unknown; payload?: Record<string, unknown> | null }
  if (msg.type !== 'status_update' || !msg.payload || typeof msg.payload !== 'object') return null
  const payload = msg.payload
  if (payload.code !== TEMPLATE_GUARD_CLEAR_CONFIRMED_CODE && payload.template_guard_cleared !== true) {
    return null
  }
  const clearedId =
    typeof payload.cleared_template_id === 'string' && payload.cleared_template_id.trim()
      ? payload.cleared_template_id.trim()
      : null
  return { confirmed: true, clearedTemplateId: clearedId }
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
}): {
  cleared: boolean
  activeTemplate: TTemplate | null
  templateOverrides: Record<string, unknown>
  pendingHandoff: THandoff
} {
  const { activeTemplate, templateOverrides, pendingHandoff, clearedTemplateId } = input
  if (clearedTemplateId && activeTemplate && activeTemplate.id !== clearedTemplateId) {
    return { cleared: false, activeTemplate, templateOverrides, pendingHandoff }
  }
  if (
    clearedTemplateId &&
    pendingHandoff &&
    typeof pendingHandoff.template_id === 'string' &&
    pendingHandoff.template_id &&
    pendingHandoff.template_id !== clearedTemplateId
  ) {
    return { cleared: false, activeTemplate, templateOverrides, pendingHandoff }
  }
  let nextPending = pendingHandoff
  if (pendingHandoff) {
    const matchesPending = !clearedTemplateId || !pendingHandoff.template_id || pendingHandoff.template_id === clearedTemplateId
    if (matchesPending) {
      const clone = { ...pendingHandoff, template_mode: false, template_id: null } as Record<string, unknown>
      delete clone.element_overrides
      nextPending = clone as THandoff
    }
  }
  return {
    cleared: true,
    activeTemplate: null,
    templateOverrides: {},
    pendingHandoff: nextPending,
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
