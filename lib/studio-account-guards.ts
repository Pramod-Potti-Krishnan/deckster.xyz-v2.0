/**
 * Piece 167 (CHECK-3: C3-01, C3-02, C3-03) — server-only account guards.
 *
 * Switch: STUDIO_ACCOUNT_GUARDS_ENABLED === 'true' (exact string 'true', default OFF).
 * No client switch, no migration, no new copy. Pure, import-free helpers.
 */

export function isStudioAccountGuardsEnabled(): boolean {
  try {
    return process.env.STUDIO_ACCOUNT_GUARDS_ENABLED === 'true'
  } catch {
    return false
  }
}

/**
 * C3-03: Mark ONLY the signed-in administrator's own row with `isSelf: true`,
 * leaving every other row, pagination metadata, and counts untouched.
 */
export function markSelfAdminUsers<T extends { id: string }>(
  rows: readonly T[],
  actorUserId: string | null | undefined,
): Array<T & { isSelf?: boolean }> {
  const actor = typeof actorUserId === 'string' && actorUserId.trim() ? actorUserId : null
  if (!actor) return rows.slice()
  return rows.map((row) => (row.id === actor ? { ...row, isSelf: true } : row))
}

/**
 * C3-01: Fixed allowlist Prisma `select` for GET /api/account/export chat sessions.
 * Excludes geminiStoreName, geminiStoreId, all three Layout URL columns, and any future columns.
 */
export const ACCOUNT_EXPORT_SESSION_SELECT = {
  id: true,
  userId: true,
  title: true,
  createdAt: true,
  updatedAt: true,
  firstMessageAt: true,
  lastMessageAt: true,
  currentStage: true,
  blankPresentationId: true,
  strawmanPresentationId: true,
  finalPresentationId: true,
  slideCount: true,
  status: true,
  isFavorite: true,
  messages: {
    orderBy: { timestamp: 'asc' as const },
    select: {
      id: true,
      messageType: true,
      timestamp: true,
      userText: true,
      payload: true,
    },
  },
} as const

function isStringOrNull(value: unknown): value is string | null {
  return typeof value === 'string' || value === null
}

function sanitizeStringListOrNull(value: unknown): string[] | null | undefined {
  if (value === null) return null
  if (!Array.isArray(value)) return undefined
  return value.filter((item): item is string => typeof item === 'string')
}

function sanitizeActionLabelsOrNull(value: unknown): string[] | null | undefined {
  if (value === null) return null
  if (!Array.isArray(value)) return undefined
  const labels: string[] = []
  for (const item of value) {
    if (typeof item === 'string') {
      labels.push(item)
    } else if (item && typeof item === 'object' && !Array.isArray(item)) {
      const label = (item as Record<string, unknown>).label
      if (typeof label === 'string') labels.push(label)
    }
  }
  return labels
}

/**
 * C3-01: Emit a fresh payload object with ONLY allowlisted display fields of the stated
 * primitive types (strings, string lists, nulls, and numeric slide counts). Never spreads
 * the original JSON. Technical payloads become `{}`.
 */
export function sanitizeAccountExportMessagePayload(
  messageType: unknown,
  payload: unknown,
): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return out
  }
  const src = payload as Record<string, unknown>
  switch (messageType) {
    case 'chat_message': {
      if ('text' in src && isStringOrNull(src.text)) out.text = src.text
      if ('sub_title' in src && isStringOrNull(src.sub_title)) out.sub_title = src.sub_title
      if ('list_items' in src) {
        const items = sanitizeStringListOrNull(src.list_items)
        if (items !== undefined) out.list_items = items
      }
      if ('format' in src && isStringOrNull(src.format)) out.format = src.format
      return out
    }
    case 'action_request': {
      if ('prompt_text' in src && isStringOrNull(src.prompt_text)) out.prompt_text = src.prompt_text
      if ('actions' in src) {
        const labels = sanitizeActionLabelsOrNull(src.actions)
        if (labels !== undefined) out.actions = labels
      }
      return out
    }
    case 'status_update': {
      if ('status' in src && isStringOrNull(src.status)) out.status = src.status
      if ('text' in src && isStringOrNull(src.text)) out.text = src.text
      return out
    }
    case 'presentation_url': {
      if ('message' in src && isStringOrNull(src.message)) out.message = src.message
      if (
        'slide_count' in src &&
        (src.slide_count === null || (typeof src.slide_count === 'number' && Number.isFinite(src.slide_count)))
      ) {
        out.slide_count = src.slide_count
      }
      return out
    }
    default:
      return out
  }
}

export interface ExportChatMessageRow {
  id: string
  messageType: string
  timestamp: unknown
  userText: string | null
  payload: unknown
}

export interface ExportChatSessionRow {
  id: string
  userId: string
  title: string | null
  createdAt: unknown
  updatedAt: unknown
  firstMessageAt: unknown
  lastMessageAt: unknown
  currentStage: number
  blankPresentationId: string | null
  strawmanPresentationId: string | null
  finalPresentationId: string | null
  slideCount: number | null
  status: string
  isFavorite: boolean
  messages: ExportChatMessageRow[]
}

/**
 * C3-01: Explicitly project each exported session and sanitize its message payloads.
 * Preserves userText verbatim (including any URLs typed in user prose).
 */
export function sanitizeAccountExportSessions(
  sessions: readonly ExportChatSessionRow[],
): ExportChatSessionRow[] {
  return sessions.map((s) => ({
    id: s.id,
    userId: s.userId,
    title: s.title,
    createdAt: s.createdAt,
    updatedAt: s.updatedAt,
    firstMessageAt: s.firstMessageAt,
    lastMessageAt: s.lastMessageAt,
    currentStage: s.currentStage,
    blankPresentationId: s.blankPresentationId,
    strawmanPresentationId: s.strawmanPresentationId,
    finalPresentationId: s.finalPresentationId,
    slideCount: s.slideCount,
    status: s.status,
    isFavorite: s.isFavorite,
    messages: Array.isArray(s.messages)
      ? s.messages.map((m) => ({
          id: m.id,
          messageType: m.messageType,
          timestamp: m.timestamp,
          userText: m.userText,
          payload: sanitizeAccountExportMessagePayload(m.messageType, m.payload),
        }))
      : [],
  }))
}
