/**
 * Knowledge on live data (WP-7, switch NEXT_PUBLIC_STUDIO_KNOWLEDGE_LIVE): the pieces both the /api/knowledge/** relays and the Knowledge page share.
 * Client-safe: no node: imports, no env reads. The wire shapes are Researcher's contract v1 (contracts/knowledge-live/v1: sources.json, folders.json, usage.json, common.json).
 * Every reader answers null for anything that is not that shape, so a bad answer is a "could not load" page (KN-27), never a guess.
 * Nothing here ever holds a token, a code or a document: only provider keys, states, folder names the person chose and counts.
 */
import type { Conns, SrcKey, Status, Usage } from '@/components/studio-sections-v2/knowledge/model'

export const KN_PROVIDERS = ['gdrive', 'ms', 'box', 'dbx'] as const
export type KnProvider = (typeof KN_PROVIDERS)[number]
export const isKnProvider = (x: unknown): x is KnProvider => typeof x === 'string' && (KN_PROVIDERS as readonly string[]).includes(x)

/** The page's source keys (Google Drive is "drive") and Researcher's provider keys (it is "gdrive"). "pc" (this computer) has no relay: it is the browser's (WP-8). */
export const SRC_OF: Record<KnProvider, Exclude<SrcKey, 'pc'>> = { gdrive: 'drive', ms: 'ms', box: 'box', dbx: 'dbx' }
export const PROVIDER_OF = (k: SrcKey): KnProvider | null => (k === 'pc' ? null : (Object.keys(SRC_OF) as KnProvider[]).find(p => SRC_OF[p] === k) ?? null)

export const KN_STATUSES = ['on', 'pause', 'ended', 'admin'] as const
const isStatus = (x: unknown): x is Status => typeof x === 'string' && (KN_STATUSES as readonly string[]).includes(x)

/** Where the callback relay sends the browser back to (the Knowledge page), and what it says in `kn`. */
export const KN_PAGE_PATH = '/knowledge'
export const KN_LANDINGS = ['connected', 'admin', 'cancelled', 'failed', 'invalid'] as const
export type KnLanding = (typeof KN_LANDINGS)[number]
export const knLandingUrl = (landing: KnLanding, provider: KnProvider) => `${KN_PAGE_PATH}?kn=${landing}&p=${provider}`
export function readLanding(search: string): { landing: KnLanding; provider: KnProvider } | null {
  const q = new URLSearchParams(search)
  const landing = q.get('kn'), provider = q.get('p')
  return (KN_LANDINGS as readonly string[]).includes(landing ?? '') && isKnProvider(provider) ? { landing: landing as KnLanding, provider } : null
}

/**
 * The OAuth redirect that carries an error and no code. An administrator-consent error (Microsoft AADSTS65001 "no consent", AADSTS90094 "needs admin permission";
 * Box and others: `unauthorized_client` / `admin_required`) never reaches the provider exchange, so the callback maps it to the "waiting for your company" state itself.
 * Everything else that carries an error (the person pressed Cancel: `access_denied`, AADSTS65004) is a cancel.
 */
const ADMIN_ERRORS = new Set(['unauthorized_client', 'admin_required'])
export function isAdminConsentRedirect(error: string | null | undefined, description: string | null | undefined): boolean {
  if (!error) return false
  if (ADMIN_ERRORS.has(error.toLowerCase())) return true
  return /AADSTS(65001|90094)(?!\d)/.test(description ?? '')
}

// ---- wire readers (Researcher contract v1)
export interface SourceWire { provider: KnProvider; status: Status; scope: { kind: 'all' } | { kind: 'folders'; folders: { id: string; name: string }[] }; account_label: string | null }
export interface SourcesWire { docs_on: boolean; web: true; sources: SourceWire[] }

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const str = (v: unknown, max = 512): string | null => (typeof v === 'string' && v.length <= max ? v : null)

export function readSourceView(v: unknown): SourceWire | null {
  if (!isObj(v) || !isKnProvider(v.provider) || !isStatus(v.status) || !isObj(v.scope)) return null
  let scope: SourceWire['scope']
  if (v.scope.kind === 'all') scope = { kind: 'all' }
  else if (v.scope.kind === 'folders' && Array.isArray(v.scope.folders) && v.scope.folders.length <= 50) {
    const folders: { id: string; name: string }[] = []
    for (const f of v.scope.folders) {
      const id = isObj(f) ? str(f.id, 256) : null, name = isObj(f) ? str(f.name, 256) : null
      if (id === null || name === null) return null
      folders.push({ id, name })
    }
    scope = { kind: 'folders', folders }
  } else return null
  return { provider: v.provider, status: v.status, scope, account_label: str(v.account_label, 320) }
}

export function readSources(data: unknown): SourcesWire | null {
  if (!isObj(data) || typeof data.docs_on !== 'boolean' || !Array.isArray(data.sources)) return null
  const sources: SourceWire[] = []
  for (const s of data.sources) {
    const view = readSourceView(s)
    if (!view) return null
    if (!sources.some(x => x.provider === view.provider)) sources.push(view)
  }
  return { docs_on: data.docs_on, web: true, sources: sources.sort((a, b) => KN_PROVIDERS.indexOf(a.provider) - KN_PROVIDERS.indexOf(b.provider)) }
}

/** The page's own connection model (model.ts Conns) from the wire. Names and ids only; no label, no token. */
export function connsOf(sources: readonly SourceWire[]): Conns {
  const conns: Conns = {}
  for (const s of sources) {
    conns[SRC_OF[s.provider]] = {
      st: s.status,
      scope: s.scope.kind === 'all' ? { kind: 'all' } : { kind: 'folders', names: s.scope.folders.map(f => f.name), ids: s.scope.folders.map(f => f.id) },
    }
  }
  return conns
}

export interface FolderWire { id: string; name: string; has_children: boolean }
export function readFolders(data: unknown): FolderWire[] | null {
  if (!isObj(data) || !Array.isArray(data.folders) || data.folders.length > 500) return null
  const out: FolderWire[] = []
  for (const f of data.folders) {
    const id = isObj(f) ? str(f.id, 256) : null, name = isObj(f) ? str(f.name, 256) : null
    if (!id || name === null || !isObj(f) || typeof f.has_children !== 'boolean') return null
    out.push({ id, name, has_children: f.has_children })
  }
  return out
}

export interface UsageWire {
  month: string; decks_total: number; decks_searched: number; searches: number; docs_opened: number; facts_total: number; facts_from_docs: number
  by: Record<'gdrive' | 'ms' | 'box' | 'dbx' | 'pc', [number, number, number]>
}
const count = (v: unknown): number | null => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 1e9 ? v : null)
export function readUsageWire(data: unknown): UsageWire | null {
  if (!isObj(data) || typeof data.month !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(data.month)) return null
  const n = ['decks_total', 'decks_searched', 'searches', 'docs_opened', 'facts_total', 'facts_from_docs'].map(k => count(data[k]))
  if (n.some(x => x === null) || !isObj(data.by)) return null
  const by = {} as UsageWire['by']
  for (const k of ['gdrive', 'ms', 'box', 'dbx', 'pc'] as const) {
    const row = data.by[k]
    if (row === undefined) { by[k] = [0, 0, 0]; continue }
    const c = Array.isArray(row) && row.length === 3 ? row.map(count) : null
    if (!c || c.some(x => x === null)) return null
    by[k] = c as [number, number, number]
  }
  const [decks_total, decks_searched, searches, docs_opened, facts_total, facts_from_docs] = n as number[]
  return { month: data.month, decks_total, decks_searched, searches, docs_opened, facts_total, facts_from_docs, by }
}

/** KN-16 and KN-7: the page's Usage from the wire. The share is facts from documents / all facts, whole percent; no facts yet = no share (0 and 0, and the page leaves the web line out). */
export function usageOf(w: UsageWire): Usage {
  const pct = w.facts_total > 0 ? Math.min(100, Math.round((w.facts_from_docs * 100) / w.facts_total)) : 0
  return {
    decks: w.decks_total, mine: w.decks_searched, search: w.searches, open: w.docs_opened,
    facts: w.facts_total > 0 ? [pct, 100 - pct] : [0, 0],
    by: { drive: w.by.gdrive, ms: w.by.ms, box: w.by.box, dbx: w.by.dbx, pc: w.by.pc },
  }
}

/** Researcher's error codes the relays may pass on (contracts/knowledge-live/v1/errors.json). Any other detail is never forwarded. */
export const KN_ERROR_CODES = [
  'CONNECTOR_IDENTITY_INVALID', 'CONNECTOR_IDENTITY_NOT_CONFIGURED', 'CONNECTOR_IDENTITY_REQUIRED', 'CONNECTOR_OWNER_MISMATCH', 'KNOWLEDGE_CRYPTO_UNAVAILABLE', 'KNOWLEDGE_EXCHANGE_FAILED',
  'KNOWLEDGE_GRANT_ENDED', 'KNOWLEDGE_MONTH_INVALID', 'KNOWLEDGE_NO_REFRESH_TOKEN', 'KNOWLEDGE_PROVIDER_UNAVAILABLE', 'KNOWLEDGE_PROVIDER_UNKNOWN', 'KNOWLEDGE_REDIRECT_INVALID',
  'KNOWLEDGE_SCOPE_INVALID', 'KNOWLEDGE_SESSION_INVALID', 'KNOWLEDGE_SOURCE_NOT_ACTIVE', 'KNOWLEDGE_SOURCE_NOT_CONNECTED', 'KNOWLEDGE_STATE_INVALID', 'KNOWLEDGE_STORE_UNAVAILABLE', 'KNOWLEDGE_UPSTREAM_ERROR',
] as const
export const knErrorCode = (detail: unknown): string | null => (typeof detail === 'string' && (KN_ERROR_CODES as readonly string[]).includes(detail) ? detail : null)
