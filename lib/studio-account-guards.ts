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
 * C3-02 (R2): True ONLY for an exact JSON object with the single own key
 * `retryCleanup: true` (strict boolean) before any field filtering.
 * Any other PATCH body, extra own key, non-boolean value, array, or null returns false.
 */
export function isRetryCleanupOnlyPublishPatchBody(body: unknown): boolean {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return false
  const keys = Object.keys(body as Record<string, unknown>)
  return (
    keys.length === 1 &&
    keys[0] === 'retryCleanup' &&
    Object.prototype.hasOwnProperty.call(body, 'retryCleanup') &&
    (body as Record<string, unknown>).retryCleanup === true
  )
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

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function isStringOrNull(value: unknown): value is string | null {
  return typeof value === 'string' || value === null
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function isCellPrimitive(value: unknown): value is string | number | boolean | null {
  return (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean' ||
    (typeof value === 'number' && Number.isFinite(value))
  )
}

function sanitizeStringListOrNull(value: unknown): string[] | null | undefined {
  if (value === null) return null
  if (!Array.isArray(value)) return undefined
  return value.filter((item): item is string => typeof item === 'string')
}

function sanitizeNonEmptyStringList(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined
  const out = value.filter((item): item is string => typeof item === 'string')
  return out.length > 0 ? out : undefined
}

function sanitizeActionLabelsOrNull(value: unknown): string[] | null | undefined {
  if (value === null) return null
  if (!Array.isArray(value)) return undefined
  const labels: string[] = []
  for (const item of value) {
    if (typeof item === 'string') {
      labels.push(item)
    } else if (isPlainRecord(item)) {
      const label = item.label
      if (typeof label === 'string') labels.push(label)
    }
  }
  return labels
}

/**
 * Pure fallback matching `lib/user-message-attachments.ts` (`attachmentsFromPayload`)
 * so standalone callers get the exact same attachment name list while keeping this module import-free.
 */
function fallbackExtractAttachmentNames(payload: unknown): string[] {
  if (!isPlainRecord(payload) || !Array.isArray(payload.attachments)) return []
  const names: string[] = []
  for (const item of payload.attachments) {
    if (!isPlainRecord(item)) continue
    if (typeof item.id === 'string' && item.id && typeof item.name === 'string' && item.name) {
      names.push(item.name)
    }
  }
  return names
}

function isPrivateOrInternalHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, '')
  if (!host) return true
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.railway.internal') ||
    host.endsWith('.cluster.local') ||
    host.endsWith('.corp') ||
    host.endsWith('.lan') ||
    host.endsWith('.home') ||
    host.includes('.internal.')
  ) {
    return true
  }
  // IPv6 literals (loopback, link-local, unique local, or raw bracketed addresses)
  if (host.startsWith('[') || host.includes(':')) {
    return true
  }
  // IPv4 literals — disallow private, loopback, link-local, CGNAT, and 0.0.0.0/8
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host)
  if (ipv4) {
    const [a, b] = [Number(ipv4[1]), Number(ipv4[2])]
    if (a === 0 || a === 10 || a === 127) return true
    if (a === 169 && b === 254) return true
    if (a === 172 && b >= 16 && b <= 31) return true
    if (a === 192 && b === 168) return true
    if (a === 100 && b >= 64 && b <= 127) return true
    return false
  }
  // Single-label hostnames (e.g., "researcher", "layout", "postgres") are internal services
  if (!host.includes('.')) return true
  return false
}

export function isPublicCitationUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false
  const trimmed = value.trim()
  if (!trimmed) return false
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false
    if (parsed.username || parsed.password) return false
    if (isPrivateOrInternalHost(parsed.hostname)) return false
    return true
  } catch {
    return false
  }
}

const INTERNAL_CITATION_KINDS = new Set([
  'internal',
  'upload',
  'gdrive',
  'google_drive',
  'knowledge_graph',
  'file',
  'connector',
  'private',
])

function sanitizePublicCitations(rawList: unknown): Array<Record<string, unknown>> | undefined {
  if (!Array.isArray(rawList)) return undefined
  const out: Array<Record<string, unknown>> = []
  for (const item of rawList) {
    if (!isPlainRecord(item)) continue
    const kind = typeof item.kind === 'string' ? item.kind.trim().toLowerCase() : ''
    const sourceKind = typeof item.source_kind === 'string' ? item.source_kind.trim().toLowerCase() : ''
    if (INTERNAL_CITATION_KINDS.has(kind) || INTERNAL_CITATION_KINDS.has(sourceKind)) {
      continue
    }
    const url = isPublicCitationUrl(item.url) ? item.url.trim() : null
    if (!url) continue
    const clean: Record<string, unknown> = { url }
    if (typeof item.label === 'string' && item.label.trim()) clean.label = item.label
    if (typeof item.title === 'string' && item.title.trim()) clean.title = item.title
    if (typeof item.quoted_text === 'string' && item.quoted_text.trim()) clean.quoted_text = item.quoted_text
    if (typeof item.support_excerpt === 'string' && item.support_excerpt.trim()) {
      clean.support_excerpt = item.support_excerpt
    }
    if (typeof item.published_date === 'string' && item.published_date.trim()) {
      clean.published_date = item.published_date
    }
    if (Array.isArray(item.contributing_urls)) {
      const publicContributing = item.contributing_urls
        .filter((u): u is string => isPublicCitationUrl(u))
        .map((u) => u.trim())
      if (publicContributing.length > 0) clean.contributing_urls = publicContributing
    }
    out.push(clean)
  }
  return out.length > 0 ? out : undefined
}

const SLIDE_CONTEXT_TEXT_FIELDS = [
  'headline',
  'subhead',
  'supporting_paragraph',
  'framing',
  'framing_paragraph',
  'caption',
  'title_recommendation',
  'disclosure',
  'methodology',
  'interpretation_paragraph',
  'legend_paragraph',
  'code_snippet',
  'code_language',
  'text',
  'speaker_notes',
  'summary',
] as const

const SLIDE_CONTEXT_STRING_LIST_FIELDS = [
  'body_paragraphs',
  'callout_quotes',
  'assumptions',
  'key_points',
  'bullets',
] as const

function sanitizeMetricList(value: unknown): Array<Record<string, string>> | undefined {
  if (!Array.isArray(value)) return undefined
  const out: Array<Record<string, string>> = []
  for (const item of value) {
    if (!isPlainRecord(item)) continue
    const clean: Record<string, string> = {}
    if (typeof item.value === 'string') clean.value = item.value
    if (typeof item.label === 'string') clean.label = item.label
    if (typeof item.unit === 'string') clean.unit = item.unit
    if (Object.keys(clean).length > 0) out.push(clean)
  }
  return out.length > 0 ? out : undefined
}

function sanitizeSlideContextContent(raw: unknown): Record<string, unknown> | undefined {
  if (!isPlainRecord(raw)) return undefined
  const out: Record<string, unknown> = {}

  for (const field of SLIDE_CONTEXT_TEXT_FIELDS) {
    if (typeof raw[field] === 'string') out[field] = raw[field]
  }
  for (const field of SLIDE_CONTEXT_STRING_LIST_FIELDS) {
    const list = sanitizeNonEmptyStringList(raw[field])
    if (list) out[field] = list
  }

  const metricAnchors = sanitizeMetricList(raw.metric_anchors)
  if (metricAnchors) out.metric_anchors = metricAnchors
  const metrics = sanitizeMetricList(raw.metrics)
  if (metrics) out.metrics = metrics

  if (Array.isArray(raw.grounded_content_units)) {
    const units: Array<{ text: string }> = []
    for (const unit of raw.grounded_content_units) {
      if (isPlainRecord(unit) && typeof unit.text === 'string') {
        units.push({ text: unit.text })
      }
    }
    if (units.length > 0) out.grounded_content_units = units
  }

  if (isPlainRecord(raw.axis_labels)) {
    const axis: Record<string, string> = {}
    if (typeof raw.axis_labels.x === 'string') axis.x = raw.axis_labels.x
    if (typeof raw.axis_labels.y === 'string') axis.y = raw.axis_labels.y
    if (Object.keys(axis).length > 0) out.axis_labels = axis
  }

  if (Array.isArray(raw.series)) {
    const cleanSeries: Array<Record<string, unknown>> = []
    for (const s of raw.series) {
      if (!isPlainRecord(s)) continue
      const item: Record<string, unknown> = {}
      if (typeof s.name === 'string') item.name = s.name
      if (typeof s.unit === 'string') item.unit = s.unit
      if (Array.isArray(s.points)) {
        const pts: Array<Record<string, unknown>> = []
        for (const p of s.points) {
          if (!isPlainRecord(p)) continue
          const pt: Record<string, unknown> = {}
          if (typeof p.x === 'string' || isFiniteNumber(p.x)) pt.x = p.x
          if (p.y === null || typeof p.y === 'string' || isFiniteNumber(p.y)) pt.y = p.y
          if (typeof p.annotation === 'string') pt.annotation = p.annotation
          if (Object.keys(pt).length > 0) pts.push(pt)
        }
        if (pts.length > 0) item.points = pts
      }
      if (Object.keys(item).length > 0) cleanSeries.push(item)
    }
    if (cleanSeries.length > 0) out.series = cleanSeries
  }

  if (Array.isArray(raw.columns)) {
    const cols: Array<string | Record<string, string>> = []
    for (const c of raw.columns) {
      if (typeof c === 'string') {
        cols.push(c)
      } else if (isPlainRecord(c)) {
        const col: Record<string, string> = {}
        if (typeof c.name === 'string') col.name = c.name
        if (typeof c.label === 'string') col.label = c.label
        if (typeof c.unit === 'string') col.unit = c.unit
        if (Object.keys(col).length > 0) cols.push(col)
      }
    }
    if (cols.length > 0) out.columns = cols
  }

  if (Array.isArray(raw.rows)) {
    const rows: Array<Array<string | number | boolean | null>> = []
    for (const r of raw.rows) {
      if (!Array.isArray(r)) continue
      const cells = r.filter(isCellPrimitive)
      if (cells.length > 0) rows.push(cells)
    }
    if (rows.length > 0) out.rows = rows
  }

  if (Array.isArray(raw.totals_row)) {
    const totals = raw.totals_row.filter(isCellPrimitive)
    if (totals.length > 0) out.totals_row = totals
  }

  if (Array.isArray(raw.layers_or_segments)) {
    const layers: Array<Record<string, string>> = []
    for (const l of raw.layers_or_segments) {
      if (!isPlainRecord(l)) continue
      const item: Record<string, string> = {}
      if (typeof l.label === 'string') item.label = l.label
      if (typeof l.description === 'string') item.description = l.description
      if (typeof l.quantitative_anchor === 'string') item.quantitative_anchor = l.quantitative_anchor
      if (Object.keys(item).length > 0) layers.push(item)
    }
    if (layers.length > 0) out.layers_or_segments = layers
  }

  if (Array.isArray(raw.entities)) {
    const entities: Array<Record<string, string>> = []
    for (const e of raw.entities) {
      if (!isPlainRecord(e)) continue
      const item: Record<string, string> = {}
      if (typeof e.label === 'string') item.label = e.label
      if (typeof e.role === 'string') item.role = e.role
      if (typeof e.description === 'string') item.description = e.description
      if (Object.keys(item).length > 0) entities.push(item)
    }
    if (entities.length > 0) out.entities = entities
  }

  if (Array.isArray(raw.relationships)) {
    const rels: Array<Record<string, string>> = []
    for (const rel of raw.relationships) {
      if (!isPlainRecord(rel)) continue
      const item: Record<string, string> = {}
      if (typeof rel.from_entity === 'string') item.from_entity = rel.from_entity
      if (typeof rel.to_entity === 'string') item.to_entity = rel.to_entity
      if (typeof rel.label === 'string') item.label = rel.label
      if (typeof rel.kind === 'string') item.kind = rel.kind
      if (Object.keys(item).length > 0) rels.push(item)
    }
    if (rels.length > 0) out.relationships = rels
  }

  if (typeof raw.speaker_script === 'string') {
    out.speaker_script = raw.speaker_script
  } else if (isPlainRecord(raw.speaker_script)) {
    const script: Record<string, unknown> = {}
    if (typeof raw.speaker_script.text === 'string') script.text = raw.speaker_script.text
    const talking = sanitizeNonEmptyStringList(raw.speaker_script.talking_points)
    if (talking) script.talking_points = talking
    if (Object.keys(script).length > 0) out.speaker_script = script
  }

  const publicCitations =
    sanitizePublicCitations(raw.source_citations) ?? sanitizePublicCitations(raw.citations)
  if (publicCitations) out.source_citations = publicCitations

  return Object.keys(out).length > 0 ? out : undefined
}

function sanitizeSlideUpdatePayload(src: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  if (isPlainRecord(src.metadata) && 'main_title' in src.metadata && isStringOrNull(src.metadata.main_title)) {
    out.metadata = { main_title: src.metadata.main_title }
  }
  if (Array.isArray(src.slides)) {
    const slides: Array<Record<string, unknown>> = []
    for (const rawSlide of src.slides) {
      if (!isPlainRecord(rawSlide)) continue
      const slide: Record<string, unknown> = {}
      if (isFiniteNumber(rawSlide.slide_number)) slide.slide_number = rawSlide.slide_number
      if (isFiniteNumber(rawSlide.slide_index)) slide.slide_index = rawSlide.slide_index
      if ('title' in rawSlide && isStringOrNull(rawSlide.title)) slide.title = rawSlide.title
      if ('subtitle' in rawSlide && isStringOrNull(rawSlide.subtitle)) slide.subtitle = rawSlide.subtitle
      if ('narrative' in rawSlide && isStringOrNull(rawSlide.narrative)) slide.narrative = rawSlide.narrative
      if ('key_points' in rawSlide) {
        const points = sanitizeStringListOrNull(rawSlide.key_points)
        if (points !== undefined) slide.key_points = points
      }
      if ('speaker_notes' in rawSlide && isStringOrNull(rawSlide.speaker_notes)) {
        slide.speaker_notes = rawSlide.speaker_notes
      }
      if ('key_message' in rawSlide && isStringOrNull(rawSlide.key_message)) {
        slide.key_message = rawSlide.key_message
      }
      if ('narrative_role' in rawSlide && isStringOrNull(rawSlide.narrative_role)) {
        slide.narrative_role = rawSlide.narrative_role
      }
      if (Object.keys(slide).length > 0) slides.push(slide)
    }
    if (slides.length > 0) out.slides = slides
  }
  return out
}

function sanitizeSlideContextPayload(src: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  if (isPlainRecord(src.deck)) {
    const deck: Record<string, unknown> = {}
    if ('deck_arc' in src.deck && isStringOrNull(src.deck.deck_arc)) deck.deck_arc = src.deck.deck_arc
    if ('presentation_brief' in src.deck && isStringOrNull(src.deck.presentation_brief)) {
      deck.presentation_brief = src.deck.presentation_brief
    }
    if (Array.isArray(src.deck.deck_outline)) {
      const outline: Array<{ slide_index?: number; slide_title?: string }> = []
      for (const entry of src.deck.deck_outline) {
        if (!isPlainRecord(entry)) continue
        const item: { slide_index?: number; slide_title?: string } = {}
        if (isFiniteNumber(entry.slide_index)) item.slide_index = entry.slide_index
        if (typeof entry.slide_title === 'string') item.slide_title = entry.slide_title
        if (Object.keys(item).length > 0) outline.push(item)
      }
      if (outline.length > 0) deck.deck_outline = outline
    }
    if (Object.keys(deck).length > 0) out.deck = deck
  }
  if (Array.isArray(src.slides)) {
    const slides: Array<Record<string, unknown>> = []
    for (const rawSlide of src.slides) {
      if (!isPlainRecord(rawSlide)) continue
      const slide: Record<string, unknown> = {}
      if (isFiniteNumber(rawSlide.slide_index)) slide.slide_index = rawSlide.slide_index
      if (isFiniteNumber(rawSlide.slide_number)) slide.slide_number = rawSlide.slide_number
      if ('title' in rawSlide && isStringOrNull(rawSlide.title)) slide.title = rawSlide.title
      if ('subtitle' in rawSlide && isStringOrNull(rawSlide.subtitle)) slide.subtitle = rawSlide.subtitle
      if ('narrative_role' in rawSlide && isStringOrNull(rawSlide.narrative_role)) {
        slide.narrative_role = rawSlide.narrative_role
      }
      if ('key_message' in rawSlide && isStringOrNull(rawSlide.key_message)) {
        slide.key_message = rawSlide.key_message
      }
      if ('speaker_notes' in rawSlide && isStringOrNull(rawSlide.speaker_notes)) {
        slide.speaker_notes = rawSlide.speaker_notes
      }
      const content = sanitizeSlideContextContent(rawSlide.content)
      if (content) slide.content = content
      if (Object.keys(slide).length > 0) slides.push(slide)
    }
    if (slides.length > 0) out.slides = slides
  }
  return out
}

export interface SanitizeAccountExportOptions {
  extractAttachmentNames?: (payload: unknown) => string[]
}

/**
 * C3-01: Emit a fresh payload object with ONLY allowlisted display fields.
 * Never spreads the original JSON or copies whole research `content` blobs.
 * Unknown/technical message kinds become `{}`.
 */
export function sanitizeAccountExportMessagePayload(
  messageType: unknown,
  payload: unknown,
  options?: SanitizeAccountExportOptions,
): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  if (!isPlainRecord(payload)) {
    return out
  }
  const src = payload
  switch (messageType) {
    case 'chat_message': {
      if ('text' in src && isStringOrNull(src.text)) out.text = src.text
      if ('sub_title' in src && isStringOrNull(src.sub_title)) out.sub_title = src.sub_title
      if ('list_items' in src) {
        const items = sanitizeStringListOrNull(src.list_items)
        if (items !== undefined) out.list_items = items
      }
      if ('format' in src && isStringOrNull(src.format)) out.format = src.format
      const extractor = options?.extractAttachmentNames ?? fallbackExtractAttachmentNames
      const attachmentNames = extractor(src).filter((name): name is string => typeof name === 'string' && name.length > 0)
      if (attachmentNames.length > 0) out.attachments = attachmentNames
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
        (src.slide_count === null || isFiniteNumber(src.slide_count))
      ) {
        out.slide_count = src.slide_count
      }
      return out
    }
    case 'slide_update':
      return sanitizeSlideUpdatePayload(src)
    case 'slide_context':
      return sanitizeSlideContextPayload(src)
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
  options?: SanitizeAccountExportOptions,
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
          payload: sanitizeAccountExportMessagePayload(m.messageType, m.payload, options),
        }))
      : [],
  }))
}
