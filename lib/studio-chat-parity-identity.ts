/**
 * CHAT-PARITY, IDENTITY group (rows 62-64; NEXT_PUBLIC_STUDIO_CHAT_PARITY_IDENTITY): the executors of Director's footer, logo and presenter
 * requests. Each calls the click path's own function:
 *  - footer and logo (rows 62 / 63) go through the Master panel's own path (components/presentation-settings-panel.tsx): the viewer opens
 *    the panel (the Show menu's own "Master…"), the panel's own read fills the fields, the requested fields are set as if typed, and the
 *    Save button's own handler writes updateDerivativeElements to the viewer and closes the panel. A logo generation (paid, row 63) runs
 *    the panel's own generate handler; the Director's cost card confirms it first, and the sub-flag NEXT_PUBLIC_STUDIO_CHAT_PARITY_PAID_LOGO is a kill switch (off until PK rules).
 *    Clear footer and remove logo need no confirm (DIRECTOR-2, 27 Oct: chat undo restores them).
 *  - presenter details (row 64) go through the identity dialog's own writer (lib/deck-identity.ts writeDeckIdentityForm): localStorage plus
 *    the form event the Builder listens for, so the next user_message carries them as deck_identity. Values are the user's own words.
 */

import { cleanLogoUrl, isDeckIdentityEnabled, readDeckIdentityForm, writeDeckIdentityForm } from '@/lib/deck-identity'
import {
  chatParityBus, chatParityIdentityArgs, chatParityMasterOp, chatParityPaidBlocked, chatParityResult,
  type ChatParityMasterResult, type ChatParityRequest, type ChatParityResultData,
} from '@/lib/studio-chat-parity'

/** What the page hands the identity executors. */
export interface ChatParityIdentityDeps {
  now: () => number
  /** How long the Master panel may take for one op (the runner's wait is longer). */
  masterTimeoutMs: number
}

type Result = ChatParityResultData
const fail = (id: string, code: Parameters<typeof chatParityResult>[2]) => chatParityResult(id, 'failed', code)

// CARD4-FIRM-LOGO START
const CARD4_CHAT_LOGO_PREFIX = '/storage/v1/object/public/firm-logos/'
const CARD4_CHAT_LOGO_OBJECT_RE = /^[A-Za-z0-9_-]{1,128}\/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\.(png|jpg)$/
const CARD4_CHAT_LOGO_FORBIDDEN_RE = /\.\.|%2f|%5c|\\/i
const CARD4_CHAT_LOGO_CTRL_WS_RE = /[\u0000-\u001f\u007f\s]/

function isAllowedCard4ChatLogoUrl(raw: unknown): boolean {
  if (typeof raw !== 'string') return false
  const text = raw.trim()
  if (text.length === 0 || text.length > 2048) return false
  if (CARD4_CHAT_LOGO_CTRL_WS_RE.test(text) || CARD4_CHAT_LOGO_FORBIDDEN_RE.test(text)) return false
  if (text.includes('?') || text.includes('#')) return false
  const envOrigin = process.env.DECKSTER_LOGO_STORAGE_ORIGIN || process.env.NEXT_PUBLIC_SUPABASE_URL || ''
  let expectedOrigin = ''
  try {
    const o = new URL(envOrigin.trim())
    if (o.protocol !== 'https:' || !o.hostname || o.username || o.password) return false
    expectedOrigin = o.origin
  } catch {
    return false
  }
  try {
    const parsed = new URL(text)
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return false
    if (parsed.origin !== expectedOrigin || parsed.search !== '' || parsed.hash !== '') return false
    if (!parsed.pathname.startsWith(CARD4_CHAT_LOGO_PREFIX)) return false
    const objectPath = parsed.pathname.slice(CARD4_CHAT_LOGO_PREFIX.length)
    if (!CARD4_CHAT_LOGO_OBJECT_RE.test(objectPath)) return false
    return text === `${expectedOrigin}${CARD4_CHAT_LOGO_PREFIX}${objectPath}`
  } catch {
    return false
  }
}
// CARD4-FIRM-LOGO END

/** Runs one identity request (the action is one of CHAT_PARITY_ACTIONS.identity) to a known status. */
export async function runChatParityIdentityAction(request: ChatParityRequest, presentationId: string | null, deps: ChatParityIdentityDeps): Promise<Result> {
  const id = request.requestId
  // A logo URL is judged by the identity dialog's own rule (cleanLogoUrl: https only, no embedded credentials, a parseable URL), and a bad one is
  // `invalid_url` (DIRECTOR-2's recorded frame 28), before the generic args read.
  for (const key of ['image_url', 'logo_url'] as const) {
    if ((request.action === 'set_logo' && key === 'image_url') || (request.action === 'set_deck_identity' && key === 'logo_url' && request.args[key] !== undefined && request.args[key] !== null)) {
      if (!cleanLogoUrl(request.args[key])) return fail(id, 'invalid_url')
      if (process.env.NEXT_PUBLIC_STUDIO_FIRM_LOGO_UPLOAD_ENABLED === 'true' && !isAllowedCard4ChatLogoUrl(request.args[key])) return fail(id, 'invalid_url') // CARD4-FIRM-LOGO
    }
  }
  const args = chatParityIdentityArgs(request.action, request.args)
  if (!args) return fail(id, 'invalid_args')
  if (args.action === 'set_logo') args.image_url = cleanLogoUrl(args.image_url) ?? args.image_url
  if (args.action === 'set_deck_identity' && args.logo_url) args.logo_url = cleanLogoUrl(args.logo_url) ?? args.logo_url
  if (args.action === 'set_deck_identity') {
    if (!isDeckIdentityEnabled()) return fail(id, 'flag_off')
    const { action: _action, logo_url, ...rest } = args
    const next = writeDeckIdentityForm({ ...readDeckIdentityForm(), ...rest, ...(logo_url ? { logoUrl: logo_url } : {}) })
    return chatParityResult(id, 'done', null, { company: next.company ?? null, confidentiality: next.confidentiality ?? null, logo_url: next.logoUrl ?? null })
  }
  // A paid action (generate_logo): the Director's cost card confirmed it before the frame was sent (DIRECTOR-2, 27 Oct 07:29Z), so no second confirm here; the sub-flag is a kill switch.
  if (chatParityPaidBlocked(args.action)) return fail(id, 'flag_off')
  const op = chatParityMasterOp(args)
  if (!op) return fail(id, 'unsupported')
  if (!presentationId || !chatParityBus.master || !chatParityBus.openMaster) return fail(id, 'viewer_unavailable')
  let result: ChatParityMasterResult
  try {
    result = await chatParityBus.master(op, deps.now() + deps.masterTimeoutMs)
  } catch {
    return fail(id, 'write_failed')
  }
  if (result.ok) return chatParityResult(id, 'done', null, { kind: op.kind })
  return fail(id, result.error ?? 'write_failed')
}
