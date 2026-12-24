// AV-B3 (Studio W5 Step B): real same-origin HttpSpawnClient implementing SpawnClient over /api/avatar/spawn/**.
// Browser-safe: calls ONLY Studio's own same-origin routes, never contacts the spawn service directly, never names
// any server secret/variable, never logs via console.*, and NEVER sends the user's display name to the spawn service.
import {
  CONSENT_VERSION_LIVE,
  PACK_ID_PATTERN,
  REFUSAL_CODES,
  STAGE_PROGRESS,
  cleanDisplayName,
  consentComplete,
  newJobId,
  readRegistry,
  safePackBaseUrl,
  writeRegistry,
  type ConsentRecord,
  type EraseReceipt,
  type MockStorage,
  type PhotoLike,
  type RefusalCode,
  type SpawnCandidate,
  type SpawnClient,
  type SpawnJob,
  type SpawnStage,
  type StoredCompanionEntry,
} from './studio-avatar-spawn'

/** Inlined by Next.js client build: all three public flags must be the exact string "true". */
export const STUDIO_AVATAR_SPAWN_LIVE_ENABLED =
  process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' &&
  process.env.NEXT_PUBLIC_STUDIO_AVATAR_SPAWN === 'true' &&
  process.env.NEXT_PUBLIC_STUDIO_AVATAR_SPAWN_LIVE === 'true'

export interface HttpSpawnClientOptions {
  userId: string
  tenantId?: string
  fetch?: typeof globalThis.fetch
  storage?: MockStorage | null
  now?: () => number
  random?: () => number
  baseUrl?: string
  staged?: boolean
}

function browserStorage(): MockStorage | null {
  try {
    const storage = (globalThis as { localStorage?: MockStorage }).localStorage
    return storage ?? null
  } catch {
    return null
  }
}

function asRefusalCode(value: unknown): RefusalCode | null {
  return typeof value === 'string' && (REFUSAL_CODES as readonly string[]).includes(value)
    ? (value as RefusalCode)
    : null
}

function mapBuildingProgress(rawProgress: unknown): number {
  if (typeof rawProgress !== 'number' || !Number.isFinite(rawProgress) || rawProgress <= 0) {
    return STAGE_PROGRESS.building
  }
  const bounded = Math.min(157, Math.max(0, Math.floor(rawProgress)))
  return Math.min(99, Math.max(56, 55 + Math.round((bounded / 157) * 44)))
}

/** Map a sanitized /api/avatar/spawn/[id] response into the UI's SpawnJob shape. */
export function mapProxyStatusToSpawnJob(raw: unknown, staged = false): SpawnJob {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('invalid_spawn_response')
  }
  const obj = raw as Record<string, unknown>
  const id = typeof obj.id === 'string' && obj.id.length > 0 ? obj.id : null
  const status = typeof obj.status === 'string' ? obj.status : null
  if (!id || !status || (staged && !/^[A-Za-z0-9_-]{1,128}$/.test(id))) throw new Error('invalid_spawn_response')

  if (status === 'failed') {
    const failureObj = obj.failure as { code?: unknown } | null | undefined
    const code = typeof failureObj?.code === 'string' && failureObj.code ? failureObj.code : 'spawn_failed'
    if (staged) return { id, stage: 'failed', progress: 0, candidates: [], refusal: null, packId: null, packBaseUrl: null, failure: code }
    throw new Error(code)
  }

  if (status === 'refused') {
    const refusalObj = obj.refusal as { code?: unknown } | null | undefined
    const code = asRefusalCode(refusalObj?.code)
    if (!code) throw new Error('spawn_refused')
    return { id, stage: 'refused', progress: 0, candidates: [], refusal: code, packId: null, packBaseUrl: null }
  }

  if (staged && status === 'awaiting_review') {
    if (typeof obj.reviewToken !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(obj.reviewToken)) throw new Error('invalid_spawn_response')
    return { id, stage: 'review', progress: 95, candidates: [], refusal: null, packId: null, packBaseUrl: null, reviewToken: obj.reviewToken }
  }
  let stage: SpawnStage
  let progress: number
  if (status === 'intake') {
    stage = 'intake'
    progress = STAGE_PROGRESS.intake
  } else if (status === 'master') {
    stage = 'masters'
    progress = STAGE_PROGRESS.masters
  } else if (status === 'awaiting_pick') {
    stage = 'pick'
    progress = STAGE_PROGRESS.pick
  } else if (status === 'body' || status === 'face' || status === 'pictures_done' || status === 'pack') {
    stage = 'building'
    progress = staged ? Math.floor(95 * Math.max(0, Math.min(157, Number(obj.progress) || 0)) / 157) : mapBuildingProgress(obj.progress)
  } else if (status === 'ready') {
    stage = 'ready'
    progress = STAGE_PROGRESS.ready
  } else {
    throw new Error('unknown_spawn_status')
  }

  const candidates: SpawnCandidate[] = []
  if (stage === 'pick' && Array.isArray(obj.candidates)) {
    obj.candidates.forEach((item, index) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) return
      const c = item as Record<string, unknown>
      if (typeof c.id === 'string' && c.id && typeof c.previewUrl === 'string' && c.previewUrl) {
        if (staged && !/^[A-Za-z0-9_-]{1,64}$/.test(c.id)) return
        const previewUrl = staged ? `/api/avatar/spawn/${id}/candidates/${c.id}` : c.previewUrl
        candidates.push({ id: c.id, previewUrl, label: `Option ${index + 1}` })
      }
    })
  }

  let packId: string | null = null
  let packBaseUrl: string | null = null
  if (stage === 'ready') {
    const candidatePackId = typeof obj.packId === 'string' ? obj.packId : typeof obj.pack_id === 'string' ? obj.pack_id : null
    if (candidatePackId && PACK_ID_PATTERN.test(candidatePackId)) {
      const expectedBase = `/api/avatar/pack/${candidatePackId}`
      const suppliedBase = typeof obj.packBaseUrl === 'string' ? safePackBaseUrl(obj.packBaseUrl) : null
      packId = candidatePackId
      packBaseUrl = suppliedBase === expectedBase ? suppliedBase : expectedBase
    }
  }

  if (staged && ((stage === 'pick' && (candidates.length !== 3 || new Set(candidates.map(choice => choice.id)).size !== 3)) ||
      (stage === 'ready' && !packId))) throw new Error('invalid_spawn_response')
  return { id, stage, progress, candidates, refusal: null, packId, packBaseUrl,
    ...(staged && (status === 'pictures_done' || status === 'pack') ? { finishing: true } : {}),
  }
}

export class HttpSpawnClient implements SpawnClient {
  private readonly userId: string
  private readonly tenantId: string
  private readonly fetchImpl: typeof globalThis.fetch
  private readonly storage: MockStorage | null
  private readonly now: () => number
  private readonly random: (() => number) | undefined
  private readonly baseUrl: string
  private readonly staged: boolean
  private readonly pendingConsents = new Map<string, ConsentRecord>()
  private readonly readyJobs = new Map<string, SpawnJob>()
  private readonly jobIdByPackId = new Map<string, string>()
  private memory: StoredCompanionEntry[] = []
  private memoryOnly = false

  constructor(options: HttpSpawnClientOptions) {
    if (typeof options.userId !== 'string' || options.userId === '') throw new Error('user_required')
    this.userId = options.userId
    this.tenantId = options.tenantId ?? 'deckster'
    this.fetchImpl = options.fetch ?? globalThis.fetch.bind(globalThis)
    this.staged = options.staged === true
    this.storage = this.staged ? null : options.storage === undefined ? browserStorage() : options.storage
    this.now = options.now ?? (() => Date.now())
    this.random = options.random
    this.baseUrl = (options.baseUrl ?? '').replace(/\/+$/, '')
  }

  private localEntries(): StoredCompanionEntry[] {
    if (this.memoryOnly) return this.memory
    const stored = readRegistry(this.storage, this.userId)
    return stored === null ? this.memory : stored
  }

  private saveLocalEntries(entries: StoredCompanionEntry[]): void {
    this.memory = entries
    if (!writeRegistry(this.storage, this.userId, entries)) this.memoryOnly = true
  }

  private trackJob(job: SpawnJob): SpawnJob {
    if (job.stage === 'ready' && job.packId && job.packBaseUrl) {
      this.readyJobs.set(job.id, job)
      this.jobIdByPackId.set(job.packId, job.id)
    }
    return job
  }

  async createJob(consent: ConsentRecord): Promise<SpawnJob> {
    if (!consentComplete(consent)) throw new Error('consent_incomplete')
    if (consent.version !== CONSENT_VERSION_LIVE) throw new Error('consent_version_unsupported')
    const pendingId = newJobId(this.random)
    this.pendingConsents.set(pendingId, {
      version: consent.version,
      acceptedAt: consent.acceptedAt,
      items: [...consent.items],
    })
    return {
      id: pendingId,
      stage: 'upload',
      progress: STAGE_PROGRESS.upload,
      candidates: [],
      refusal: null,
      packId: null,
      packBaseUrl: null,
    }
  }

  async submitPhoto(jobId: string, file: PhotoLike): Promise<SpawnJob> {
    const consent = this.pendingConsents.get(jobId)
    if (!consent) throw new Error('unknown_job')
    this.pendingConsents.delete(jobId)
    const blob = file as PhotoLike & Blob
    const form = new FormData()
    form.set('consent', JSON.stringify(consent))
    form.set('photo', blob, 'upload')

    const res = await this.fetchImpl(`${this.baseUrl}/api/avatar/spawn`, {
      method: 'POST',
      ...(this.staged ? { headers: { 'Idempotency-Key': globalThis.crypto.randomUUID() }, credentials: 'same-origin' as const, redirect: 'error' as const } : {}),
      body: form,
    })
    if (!res.ok) throw new Error(`spawn_create_failed_${res.status}`)
    const data = (await res.json()) as Record<string, unknown>
    return this.trackJob(mapProxyStatusToSpawnJob(data, this.staged))
  }

  async getCurrentJob(): Promise<SpawnJob | null> {
    const response = await this.fetchImpl(`${this.baseUrl}/api/avatar/spawn/current`, {
      method: 'GET', cache: 'no-store', redirect: 'error', credentials: 'same-origin',
    })
    if (response.status === 404) return null
    if (!response.ok) throw new Error(`spawn_status_failed_${response.status}`)
    return this.trackJob(mapProxyStatusToSpawnJob(await response.json(), true))
  }

  async decideReview(job: SpawnJob, decision: 'approve' | 'reject'): Promise<SpawnJob> {
    if (job.stage !== 'review' || !job.reviewToken) throw new Error('wrong_stage')
    const response = await this.fetchImpl(`${this.baseUrl}/api/avatar/spawn/${encodeURIComponent(job.id)}/review`, {
      method: 'POST', cache: 'no-store', redirect: 'error', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reviewToken: job.reviewToken, decision }),
    })
    if (!response.ok) throw new Error(`spawn_review_failed_${response.status}`)
    return this.trackJob(mapProxyStatusToSpawnJob(await response.json(), true))
  }

  async getJob(jobId: string): Promise<SpawnJob | null> {
    const res = await this.fetchImpl(`${this.baseUrl}/api/avatar/spawn/${encodeURIComponent(jobId)}`, {
      method: 'GET',
      cache: 'no-store',
    })
    if (res.status === 404) return null
    if (!res.ok) throw new Error(`spawn_status_failed_${res.status}`)
    return this.trackJob(mapProxyStatusToSpawnJob(await res.json(), this.staged))
  }

  async pickMaster(jobId: string, candidateId: string): Promise<SpawnJob> {
    const res = await this.fetchImpl(`${this.baseUrl}/api/avatar/spawn/${encodeURIComponent(jobId)}/pick`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ candidate: candidateId }),
    })
    if (!res.ok) throw new Error(`spawn_pick_failed_${res.status}`)
    return this.trackJob(mapProxyStatusToSpawnJob(await res.json(), this.staged))
  }

  async cancelJob(jobId: string): Promise<boolean> {
    const res = await this.fetchImpl(`${this.baseUrl}/api/avatar/spawn/${encodeURIComponent(jobId)}/cancel`, {
      method: 'POST',
    })
    if (res.status === 404) return false
    if (!res.ok) throw new Error(`spawn_cancel_failed_${res.status}`)
    try {
      const receipt = (await res.json()) as { id?: unknown; status?: unknown; failure?: { code?: unknown } } | null
      return receipt?.id === jobId && receipt.status === 'failed' && receipt.failure?.code === 'cancelled'
    } catch {
      return false
    }
  }

  async listPacks({ confirmErased }: { confirmErased?: string } = {}): Promise<StoredCompanionEntry[]> {
    const local = this.localEntries()
    const byId = new Map<string, StoredCompanionEntry>()
    for (const entry of local) byId.set(entry.id, { ...entry, owner: { ...entry.owner } })

    try {
      const res = await this.fetchImpl(`${this.baseUrl}/api/avatar/companions`, {
        method: 'GET',
        cache: 'no-store',
        ...(confirmErased === undefined ? {} : { headers: { 'X-Avatar-Confirm-Erase': confirmErased } }),
      })
      if (!res.ok && confirmErased !== undefined) throw new Error('spawn_erase_unconfirmed')
      if (res.ok) {
        const data = (await res.json()) as { companions?: unknown }
        if (confirmErased !== undefined) {
          if (res.headers.get('X-Avatar-Generated-Packs') !== 'absent' || !Array.isArray(data?.companions) ||
              data.companions.some(entry => entry?.id === confirmErased)) throw new Error('spawn_erase_unconfirmed')
          this.forgetErased(confirmErased)
          byId.delete(confirmErased)
        }
        if (Array.isArray(data?.companions)) {
          for (const item of data.companions) {
            if (!item || typeof item !== 'object' || Array.isArray(item)) continue
            const row = item as Record<string, unknown>
            const id = typeof row.id === 'string' && PACK_ID_PATTERN.test(row.id) ? row.id : null
            const base = safePackBaseUrl(row.packBaseUrl)
            const name = cleanDisplayName(row.displayName)
            if (!id || !base || !name) continue
            const existing = byId.get(id)
            byId.set(id, {
              id,
              displayName: existing?.displayName ?? name,
              packBaseUrl: base,
              owner: { app: 'deckster', tenantId: this.tenantId, userId: this.userId },
              createdAt: existing?.createdAt ?? new Date(this.now()).toISOString(),
            })
          }
        }
      }
    } catch (error) {
      if (confirmErased !== undefined) throw error
      // Keep local entries when companions listing is unavailable.
    }

    return [...byId.values()]
  }

  private forgetErased(id: string, jobId = this.jobIdByPackId.get(id)): void {
    const entries = this.localEntries()
    const kept = entries.filter(entry => entry.id !== id && (jobId === undefined || this.jobIdByPackId.get(entry.id) !== jobId))
    if (kept.length !== entries.length) this.saveLocalEntries(kept)
    this.jobIdByPackId.delete(id)
    if (jobId !== undefined) this.readyJobs.delete(jobId)
  }

  async deletePack(packIdOrJobId: string): Promise<EraseReceipt> {
    const pack = PACK_ID_PATTERN.test(packIdOrJobId)
    const path = (pack ? '/packs/' : '/') + encodeURIComponent(packIdOrJobId)
    const res = await this.fetchImpl(`${this.baseUrl}/api/avatar/spawn${path}`, { method: 'DELETE' })
    if (res.status === 404) return { id: packIdOrJobId, erased: false }
    if (!res.ok) throw new Error(`spawn_delete_failed_${res.status}`)

    const data = (await res.json()) as { id?: unknown; erased?: unknown } | null
    const erased = data?.id === packIdOrJobId && data.erased === true
    if (erased && !pack) this.forgetErased(packIdOrJobId, packIdOrJobId)
    return { id: packIdOrJobId, erased }
  }

  /** App's own local display-name record: NEVER sends displayName to the spawn service. */
  async saveDisplayName(jobId: string, displayName: string): Promise<StoredCompanionEntry> {
    const job = this.readyJobs.get(jobId)
    if (!job || job.stage !== 'ready' || !job.packId || !job.packBaseUrl) throw new Error('wrong_stage')
    const name = cleanDisplayName(displayName)
    if (name === null) throw new Error('invalid_name')
    const entries = this.localEntries()
    const at = entries.findIndex(e => e.id === job.packId)
    const entry: StoredCompanionEntry = {
      id: job.packId,
      displayName: name,
      packBaseUrl: job.packBaseUrl,
      owner: { app: 'deckster', tenantId: this.tenantId, userId: this.userId },
      createdAt: at >= 0 ? entries[at].createdAt : new Date(this.now()).toISOString(),
    }
    this.saveLocalEntries(at >= 0 ? entries.map((e, i) => (i === at ? entry : e)) : [...entries, entry])
    return { ...entry, owner: { ...entry.owner } }
  }
}
