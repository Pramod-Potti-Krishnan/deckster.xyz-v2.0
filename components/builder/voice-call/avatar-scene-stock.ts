import { fetchAvatarAsset, loadCastSource } from '@/lib/avatar-cast'
import { checkedScene, type ScenePack } from '@/lib/avatar-scene'
import { loadCompanionPack, scopedPackRoot, type CompanionPackContext, type CompanionFraming } from '@/lib/studio-voice-call-ui'
import { parseBirdMotionManifest, resolveCompanionClip } from '@/lib/studio/voice/bird-motion'
import type { LoadedPack } from './companion-player'

// Studio owns asset access and cancellation. Painting is shared with other hosts.
export { createStockScene, registeredBody } from '../../../lib/avatar-sdk/avatar-scene-stock'

// The comparison board uses the ordinary level-driven framing and clip path on
// exactly the same retained bytes. It never resolves an unpinned legacy URL.
export async function loadComparisonPack(id: string, framing: CompanionFraming,
  context: CompanionPackContext, signal: AbortSignal): Promise<LoadedPack | null> {
  if (!context.revision || context.entry?.id !== id) return null
  const source = await loadCastSource(context.revision)
  const entry = source.entries.find(row => row.id === id)
  if (!entry || source.service !== context.service) return null
  const catalog = await loadCompanionPack(id, framing, async url => {
    const response = await fetchAvatarAsset(url, signal)
    if (!response.ok) throw new Error('Presenter unavailable.')
    return response.json()
  }, parseBirdMotionManifest, { entry, signal, service: source.service, revision: source.revision })
  if (!catalog || signal.aborted) return null
  return { ...catalog, resolve: name => resolveCompanionClip(catalog.manifest, name) }
}

export async function loadScenePack(selection: ScenePack, signal: AbortSignal): Promise<LoadedPack> {
  const revision = selection.root.split('/').at(-3)
  if (!revision || !/^[a-f0-9]{64}$/.test(revision)) throw new Error('Missing scene revision.')
  const source = await loadCastSource(revision)
  const entry = source.entries.find(row => row.id === selection.id)
  const scope = { entry, revision, service: source.service, signal }
  if (signal.aborted || !entry || entry.rig !== 'frames' || scopedPackRoot(selection.id, scope) + '/' !== selection.root) {
    throw new Error('Invalid scene selection.')
  }
  const result = await loadCompanionPack(entry.id, selection.tier === 'face' ? 'disc' : 'full', async url => {
    const response = await fetchAvatarAsset(url, signal)
    if (!response.ok) throw new Error('Scene unavailable.')
    return response.json()
  }, parseBirdMotionManifest, scope)
  if (!result || signal.aborted) throw new Error('Scene unavailable.')
  const scene = checkedScene(entry.id, revision, selection.tier, result.manifest, result.mask)
  return { ...result, scene, resolve: name => resolveCompanionClip(result.manifest, name) }
}
