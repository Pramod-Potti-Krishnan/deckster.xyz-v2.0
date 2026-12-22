import { createHumanBehaviorPlaybackSampler, HUMAN_HEAD_KINDS, type HumanTierCapabilities, type HumanBehaviorPlaybackSample } from '@/lib/avatar-human-behavior'
import { humanCallTierRoot, type HumanCallId, type HumanCallTier } from '@/lib/studio-human-call'
import { compatCatalog, type DrawPlan, type PackCatalog } from '@/lib/studio-voice-call-ui'
import { parseBirdMotionManifest, resolveCompanionClip, type BirdMotionManifest } from '@/lib/studio/voice/bird-motion'
import { parseCompanionFace } from '@/lib/studio/voice/companion-face'
import { createHumanStockFaceWarp } from './human-stock-call-face-warp'

type Size = { width: number; height: number }
type Desk = { deskTopY: number; panelCenterX: number }
type StockBehavior = {
  rest: 'rest.webp'
  deskContactY?: number
  head: Partial<Record<typeof HUMAN_HEAD_KINDS[number], readonly string[]>>
  hands: { present?: readonly string[] }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

function validateSequence(value: unknown, prefix: string, lengths: readonly number[]): value is string[] {
  return Array.isArray(value) && lengths.includes(value.length) &&
    value.every((file, i) => file === prefix + String(i + 1).padStart(2, '0') + '.webp')
}

function parseStockBehavior(raw: unknown, id: HumanCallId, tier: HumanCallTier, size: Size): StockBehavior {
  if (!isRecord(raw) || raw.schema !== 1 || raw.id !== id || raw.tier !== tier || raw.anchor !== 'neutral'
    || raw.rest !== 'rest.webp' || !isRecord(raw.head) || !isRecord(raw.hands)) throw new Error('Invalid stock human behavior.')
  const head: StockBehavior['head'] = {}
  for (const kind of HUMAN_HEAD_KINDS) {
    const row = raw.head[kind]
    if (row === undefined) continue
    if (!validateSequence(row, 'head-' + kind + '-', [10])) throw new Error('Invalid stock human head sequence.')
    head[kind] = row
  }
  if (!head.greeting || Object.keys(head).length !== Object.keys(raw.head).length) throw new Error('Invalid stock human head lanes.')
  if (tier === 'face') {
    if (Object.keys(raw.hands).length !== 0 || raw.deskContactY !== undefined) throw new Error('Unexpected desk art in face tier.')
    return { rest: raw.rest, head, hands: {} }
  }
  const contact = raw.deskContactY
  if (typeof contact !== 'number' || !Number.isFinite(contact) || contact < size.height * .8 || contact >= size.height
    || Object.keys(raw.hands).length !== 1 || !validateSequence(raw.hands.present, 'hand-present-', [3, 5])) {
    throw new Error('Invalid stock human desk registration.')
  }
  return { rest: raw.rest, deskContactY: contact, head, hands: { present: raw.hands.present } }
}

async function getCallJson(url: string, signal: AbortSignal): Promise<unknown> {
  const response = await fetch(url, { credentials: 'same-origin', redirect: 'error', signal })
  if (!response.ok) throw new Error('Stock human call artwork unavailable.')
  return response.json()
}

export async function loadHumanStockCallCatalog(id: HumanCallId, tier: HumanCallTier, signal: AbortSignal):
  Promise<PackCatalog<BirdMotionManifest> & { resolve: (name: string) => string; stockBehavior: StockBehavior }> {
  const base = humanCallTierRoot(id, tier)
  const [raw, behavior] = await Promise.all([
    getCallJson(base + 'manifest.json', signal), getCallJson(base + 'behavior/manifest.json', signal),
  ])
  if (!isRecord(raw) || raw.bird !== id || raw.neutral !== 'neutral'
    || raw.variant !== (tier === 'face' ? 'face' : undefined) || raw.packBudgetMiB !== 8
    || typeof raw.totalBytes !== 'number' || raw.totalBytes > 8 * 1024 * 1024) throw new Error('Invalid stock human call manifest.')
  const { catalog, layered } = compatCatalog(raw)
  const manifest = parseBirdMotionManifest(catalog)
  const face = parseCompanionFace(layered, Object.keys(manifest.frames))
  if (manifest.uniqueFrames !== 1 || manifest.frames.neutral?.src !== 'behavior/rest.webp' || face.angles.length !== 1
    || face.angles[0] !== 'front' || face.heads.neutral?.angle !== 'front') throw new Error('Invalid stock human front anchor.')
  const stockBehavior = parseStockBehavior(behavior, id, tier, manifest.size)
  return { manifest, base, layered, stockBehavior, resolve: name => resolveCompanionClip(manifest, name) }
}

export type HumanStockCallArt = NonNullable<Awaited<ReturnType<typeof loadHumanStockCallArt>>>

export async function loadHumanStockCallArt(
  base: string, size: Size, behavior: StockBehavior, face: ReturnType<typeof parseCompanionFace>, signal: AbortSignal,
) {
  const patch = face.patch.front, anchor = face.heads.neutral
  if (signal.aborted || !patch || anchor?.angle !== 'front') return null
  const warps = createHumanStockFaceWarp(patch, anchor)
  const images = new Map<string, ImageBitmap>()
  let disposed = false
  function dispose() {
    disposed = true
    for (const image of images.values()) image.close()
    images.clear()
  }
  async function load(name: string) {
    signal.throwIfAborted()
    if (disposed) throw new Error('Stock human art no longer in use.')
    const response = await fetch(base + 'behavior/' + name, { credentials: 'same-origin', redirect: 'error', signal })
    if (!response.ok) throw new Error('Stock human art frame unavailable.')
    const bitmap = await createImageBitmap(await response.blob())
    if (disposed || signal.aborted || bitmap.width !== size.width || bitmap.height !== size.height) {
      bitmap.close()
      throw new Error('Invalid stock human art frame.')
    }
    images.set(name, bitmap)
  }
  try { await load(behavior.rest) } catch { dispose(); return null }
  const rest = images.get(behavior.rest)!
  const loaded = new Set<string>()
  const sequences = [
    ...Object.entries(behavior.hands), ...Object.entries(behavior.head),
  ]
  const ready = (async () => {
    for (const [kind, frames] of sequences) {
      if (disposed || signal.aborted) return false
      let completed = true
      for (let start = 0; start < frames.length; start += 4) {
        const results = await Promise.allSettled(frames.slice(start, start + 4).map(load))
        if (results.some(result => result.status === 'rejected')) { completed = false; break }
      }
      if (completed) loaded.add(kind)
    }
    return loaded.size === sequences.length
  })()
  const sample = createHumanBehaviorPlaybackSampler()
  let epoch = -1
  let capabilities: HumanTierCapabilities = { head: [], brows: [] }
  const contactY = behavior.deskContactY
  return {
    rest, ready, dispose, warps,
    deskPlan(width: number, { deskTopY, panelCenterX }: Desk, full: boolean): DrawPlan {
      const contact = contactY ?? size.height
      const span = Math.max(1, Math.min(panelCenterX, width - panelCenterX) * 2)
      // Source contact is the approved desk cut; reserve the same headroom as the live Maya call.
      const k = Math.min(span / size.width, deskTopY / contact) * (full ? .9 : 1)
      const ox = panelCenterX - size.width * k / 2, oy = deskTopY - contact * k
      return { k, ox, oy, src: { sx: 0, sy: 0, sw: size.width, sh: size.height },
        dst: { x: ox, y: oy, w: size.width * k, h: size.height * k } }
    },
    frame(playback: HumanBehaviorPlaybackSample | null, speaking: boolean, audible: boolean, reducedMotion: boolean) {
      if (playback && playback.identity.epoch > epoch) {
        epoch = playback.identity.epoch
        capabilities = { head: HUMAN_HEAD_KINDS.filter(kind => loaded.has(kind)),
          brows: ['lift'], deskRest: contactY !== undefined, hands: loaded.has('present') ? ['present'] : [] }
      }
      const pose = sample(playback, capabilities, { audible: speaking || audible, reducedMotion })
      const head = pose.head
      const hand = speaking ? pose.hands : null
      const frames = head ? behavior.head[head.kind] : hand ? behavior.hands.present : undefined
      const weight = head ? Math.sin(Math.PI * head.progress) ** 2 : hand?.progress ?? 0
      const index = frames ? Math.round(weight * frames.length) : 0
      const cel = frames && index ? images.get(frames[index - 1]!) : undefined
      return { kind: cel ? (head ?? hand)!.kind : 'rest', bitmap: cel ?? rest,
        baked: Boolean(head && cel), brow: speaking ? pose.brows?.progress ?? 0 : 0 }
    },
  }
}
