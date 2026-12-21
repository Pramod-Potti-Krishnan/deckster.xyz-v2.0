import { PILOT_ENTRIES, PILOT_REVISION, pilotAssetRoot } from './avatar-pilot'
import { compatCatalog, type CompanionFraming, type PackCatalog } from './studio-voice-call-ui'
import type { BirdMotionManifest } from './studio/voice/bird-motion'
import { parseCompanionFace } from './studio/voice/companion-face'

type PilotEntry = typeof PILOT_ENTRIES[number]
export interface PilotPackContext {
  entry: PilotEntry
  revision: string
  service: false
  pilot: true
}

export function checkedPilotEntry(id: string, context?: PilotPackContext): PilotEntry | undefined {
  if (context?.pilot !== true || context.service !== false || context.revision !== PILOT_REVISION) return
  return PILOT_ENTRIES.find(entry => entry.id === id && sameJson(entry, context.entry))
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

export interface MouthMaskTarget {
  angle: 'neutral' | 'left' | 'right'
  cx: number
  cy: number
  rx: number
  ry: number
  rotation: number
}

export type MouthMaskMap = Record<string, MouthMaskTarget>

function sameJson(first: unknown, second: unknown): boolean {
  if (first === second) return true
  if (Array.isArray(first) && Array.isArray(second)) {
    return first.length === second.length && first.every((value, index) => sameJson(value, second[index]))
  }
  return isRecord(first) && isRecord(second) &&
    Object.keys(first).length === Object.keys(second).length &&
    Object.entries(first).every(([key, value]) =>
      Object.prototype.hasOwnProperty.call(second, key) && sameJson(value, second[key]))
}

const castVisemes = ['closed', 'slight', 'ah', 'ee', 'oh', 'oo', 'fv', 'mbp', 'smile']
const maxTransferBytes = 8 * 1024 * 1024

function isPackTransfer(raw: unknown, id: string, tier: 'motion' | 'face'): raw is Record<string, unknown> {
  return isRecord(raw) && raw.bird === id && raw.version === 1 && raw.packBudgetMiB === 8 &&
    (tier === 'face' ? raw.variant === 'face' : raw.variant === undefined) &&
    Number.isSafeInteger(raw.totalBytes) && Number(raw.totalBytes) > 0 && Number(raw.totalBytes) <= maxTransferBytes &&
    isRecord(raw.frames) && raw.uniqueFrames === Object.keys(raw.frames).length &&
    isRecord(raw.clips) && sameJson(raw.visemes, castVisemes)
}

function compatibleRecords(
  base: Record<string, unknown>,
  sidecar: Record<string, unknown>,
  required: readonly string[],
): boolean {
  return Object.entries(sidecar).every(([key, extra]) => {
    if (!Object.prototype.hasOwnProperty.call(base, key)) return true
    const known = base[key]
    return isRecord(known) && isRecord(extra) &&
      required.every(field => Object.prototype.hasOwnProperty.call(extra, field) && sameJson(known[field], extra[field])) &&
      Object.entries(extra).every(([field, value]) => Object.prototype.hasOwnProperty.call(known, field)
        ? sameJson(known[field], value) : true)
  })
}

function joinCastTier(
  base: Record<string, unknown>,
  sidecar: unknown,
  id: string,
  tier: 'motion' | 'face',
  transferBytes: unknown,
): Record<string, unknown> {
  if (!isPackTransfer(sidecar, id, tier) || sidecar.totalBytes !== transferBytes ||
      sidecar.companion !== undefined ||
      !['size', 'anchor', 'neutral', 'visemes', 'talking', 'crop', 'nativeCanvas']
        .every(key => sameJson(base[key], sidecar[key]))) throw new Error('Companion catalog has a different tier.')
  const { frames, clips } = base as { frames: Record<string, unknown>; clips: Record<string, unknown> }
  const extraFrames = sidecar.frames as Record<string, unknown>
  const extraClips = sidecar.clips as Record<string, unknown>
  if (!compatibleRecords(frames, extraFrames, ['src', 'bbox', 'sourceHash']) ||
      !compatibleRecords(clips, extraClips, ['frames', 'fps'])) {
    throw new Error('Companion catalog conflicts with its base.')
  }
  const mergedFrames = { ...extraFrames, ...frames }
  return { ...base, frames: mergedFrames, clips: { ...extraClips, ...clips }, uniqueFrames: Object.keys(mergedFrames).length }
}

function readMouthMask(raw: unknown, tier: 'motion' | 'face', frameKeys: readonly string[]): MouthMaskMap | undefined {
  if (!isRecord(raw) || raw.schema !== 1 || !isRecord(raw.tiers)) return
  const entries = raw.tiers[tier]
  if (!isRecord(entries) || Object.keys(entries).length !== frameKeys.length) return
  const result: MouthMaskMap = Object.create(null)
  for (const key of frameKeys) {
    const value = entries[key]
    if (!isRecord(value)) return
    const { angle, cx, cy, rx, ry, rotation } = value
    if (angle !== 'neutral' && angle !== 'left' && angle !== 'right') return
    const finite = (item: unknown): item is number => typeof item === 'number' && Number.isFinite(item)
    if (!finite(cx) || !finite(cy) || !finite(rx) || !finite(ry) || !finite(rotation) || rx <= 0 || ry <= 0) return
    result[key] = { angle, cx, cy, rx, ry, rotation }
  }
  return result
}

export async function loadPilotPack(
  id: string, framing: CompanionFraming, entry: PilotEntry, signal: AbortSignal,
): Promise<PackCatalog<BirdMotionManifest> & { mask?: MouthMaskMap; resolve: (name: string) => string }> {
  const root = pilotAssetRoot(id)
  if (!root || !PILOT_ENTRIES.some(row => row === entry && row.id === id)) throw new Error('Unknown pilot pack.')
  const read = async (url: string): Promise<unknown> => {
    signal.throwIfAborted()
    const response = await fetch(url, { credentials: 'same-origin', redirect: 'error', signal })
    if (!response.ok) throw new Error('Pilot catalog unavailable.')
    const data: unknown = await response.json()
    signal.throwIfAborted()
    return data
  }

  // A missing native tier or registration is a failed pilot, never a substitute pack.
  const tier = framing === 'disc' ? 'face' : 'motion'
  const url = root + '/' + entry[tier]
  const base = url.slice(0, url.lastIndexOf('/') + 1)
  const raw = await read(url)
  if (!isPackTransfer(raw, id, tier)) throw new Error('Invalid pilot manifest.')
  const { parseBirdMotionManifest, resolveCompanionClip } = await import('./studio/voice/bird-motion')
  const { catalog, layered } = compatCatalog(raw)
  let manifest = parseBirdMotionManifest(catalog)
  let mask: MouthMaskMap | undefined
  if (entry.rig === 'frames') {
    const pointer = raw.companion
    if (layered || !isRecord(pointer) || pointer.manifest !== 'companion.json' ||
        (tier === 'motion' && (!isRecord(raw.face) || raw.face.manifest !== 'face/manifest.json'))) {
      throw new Error('Invalid pilot frame tier.')
    }
    const joined = joinCastTier(raw, await read(base + pointer.manifest), id, tier, pointer.totalBytes)
    manifest = parseBirdMotionManifest(joined)
    mask = readMouthMask(await read(root + '/' + entry.mask), tier, Object.keys(manifest.frames))
    if (!mask) throw new Error('Incomplete pilot mouth registration.')
  } else {
    if (!layered) throw new Error('Missing pilot layers.')
    parseCompanionFace(layered, Object.keys(manifest.frames))
  }
  const cache = new Map<string, string>()
  const resolve = (name: string) => {
    const hit = cache.get(name) ?? resolveCompanionClip(manifest, name)
    cache.set(name, hit)
    return hit
  }
  return { manifest, base, layered, mask, resolve }
}
