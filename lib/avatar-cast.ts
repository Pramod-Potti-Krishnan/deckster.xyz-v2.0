import { assetRoot, castReleaseRoot, isCastRevision } from './studio-voice-call-ui'
import type { MyCompanion } from './studio-my-companions'

export { assetRoot }

const groupedIds = {
  birds: ['bob', 'sage', 'ember', 'rook', 'penny', 'vera', 'juno'],
  animals: ['felix', 'tao', 'ollie', 'clover', 'ziggy'],
  people: ['maya', 'arjun', 'gabe', 'kofi', 'hana', 'noor', 'lucia', 'dottie'],
} as const

export type CastGroup = keyof typeof groupedIds

export interface Entry {
  readonly id: string
  readonly displayName: string
  readonly group: CastGroup
  readonly style: 'clay' | 'illustrated'
  readonly rig: 'frames' | 'layers'
  readonly motion: 'motion/manifest.json'
  readonly face: 'motion/face/manifest.json' | 'face/manifest.json'
  readonly portrait: 'portrait-256.webp'
  readonly mask: 'mouth-map.json' | null
  readonly clips: 61 | 62
}

const expectedEntries = (Object.keys(groupedIds) as CastGroup[]).flatMap(group =>
  groupedIds[group].map((id): Entry => Object.freeze({
    id,
    group,
    displayName: id[0].toUpperCase() + id.slice(1),
    style: 'clay',
    rig: group === 'people' ? 'layers' : 'frames',
    motion: 'motion/manifest.json',
    face: group === 'people' ? 'face/manifest.json' : 'motion/face/manifest.json',
    portrait: 'portrait-256.webp',
    mask: group === 'people' ? null : 'mouth-map.json',
    clips: group === 'animals' ? 62 : 61,
  })),
)

const legacyIds = ['felix', 'bob', 'maya'] as const
export const legacyPickerEntries: readonly Entry[] = Object.freeze(
  legacyIds.map(id => expectedEntries.find(entry => entry.id === id)!),
)

/** Server code can use this list to validate stock IDs when the cast switch is on. */
export const CAST_STOCK_IDS: readonly string[] = Object.freeze(expectedEntries.map(entry => entry.id))

export const STUDIO_AVATAR_CAST_REVISION =
  process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' &&
  process.env.NEXT_PUBLIC_STUDIO_VOICE_CALL === 'true' &&
  process.env.NEXT_PUBLIC_STUDIO_AVATAR_CAST_ENABLED === 'true' &&
  isCastRevision(process.env.NEXT_PUBLIC_STUDIO_AVATAR_CAST_REVISION)
    ? process.env.NEXT_PUBLIC_STUDIO_AVATAR_CAST_REVISION
    : null

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function matchesEntries(entries: unknown): entries is Entry[] {
  return Array.isArray(entries) && entries.length === expectedEntries.length &&
    expectedEntries.every((expected, index) => {
      const item: unknown = entries[index]
      return isRecord(item) && Object.keys(item).length === Object.keys(expected).length &&
        Object.entries(expected).every(([key, value]) =>
          Object.prototype.hasOwnProperty.call(item, key) && item[key] === value)
    })
}

export function parseCast(raw: unknown, revision: string): Entry[] {
  if (!isCastRevision(revision) || !isRecord(raw) || Object.keys(raw).length !== 3 ||
      raw.schema !== 1 || raw.revision !== revision || !matchesEntries(raw.entries)) {
    throw new Error('Presenter catalog is invalid.')
  }
  return [...expectedEntries]
}

const pageLoads = new Map<string, Promise<Entry[]>>()

/** The cast and dictionary are public assets. Owner pack bytes may follow their scoped mint. */
export function fetchAvatarAsset(url: string, signal?: AbortSignal): Promise<Response> {
  const privatePack = url.startsWith('/api/avatar/pack/')
  return fetch(url, {
    signal,
    credentials: privatePack ? 'same-origin' : 'omit',
    redirect: privatePack ? 'follow' : 'error',
  })
}

export async function fetchCastJson(url: string): Promise<unknown> {
  const response = await fetchAvatarAsset(url)
  if (!response.ok) throw new Error('Presenter catalog is unavailable.')
  return response.json()
}

export async function loadCast(
  revision: string,
  fetchJson: (url: string) => Promise<unknown>,
  service = false,
): Promise<Entry[]> {
  if (!isCastRevision(revision)) return []
  const url = castReleaseRoot(revision, service) + '/catalog.json'
  let loading = pageLoads.get(url)
  if (!loading) {
    loading = Promise.resolve().then(() => fetchJson(url)).then(raw => parseCast(raw, revision))
    pageLoads.set(url, loading)
  }
  return [...await loading]
}

export interface PresenterSelection {
  active?: unknown
  primary?: unknown
  saved?: unknown
  configured?: unknown
  entries?: readonly Entry[] | null
  mine?: readonly Pick<MyCompanion, 'id' | 'packBaseUrl'>[] | null
}

export function resolvePresenter({
  active, primary, saved, configured, entries, mine,
}: PresenterSelection): string {
  const stock: readonly string[] = matchesEntries(entries) ? CAST_STOCK_IDS : legacyIds
  const available = (id: unknown): id is string => typeof id === 'string' &&
    (stock.includes(id) || (/^u-[a-z0-9]{26}$/.test(id) && Array.isArray(mine) &&
      mine.some(entry => entry?.id === id && entry.packBaseUrl === '/api/avatar/pack/' + id)))

  if (available(active)) return active
  if (primary != null) return available(primary) ? primary : 'felix'
  if (typeof saved === 'string' && stock.includes(saved)) return saved
  if (typeof configured === 'string' && stock.includes(configured)) return configured
  return 'felix'
}

export interface CastSource {
  revision: string
  service: boolean
  entries: Entry[]
}

const sourceLoads = new Map<string, Promise<CastSource>>()

/** Profile and call use the same origin and revision for the lifetime of the page. */
export function loadCastSource(revision: string): Promise<CastSource> {
  if (!isCastRevision(revision)) return Promise.reject(new Error('Presenter catalog revision is invalid.'))
  let loading = sourceLoads.get(revision)
  if (!loading) {
    loading = (async () => {
      let service = false
      try {
        const status = await fetchCastJson('/api/avatar/cast/status')
        service = isRecord(status) && status.service === true
      } catch { /* The staged release is the default source. */ }
      return { revision, service, entries: await loadCast(revision, fetchCastJson, service) }
    })()
    sourceLoads.set(revision, loading)
  }
  return loading
}
