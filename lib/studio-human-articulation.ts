import type { ArticulationPlanV2 } from './avatar-speech-shapes'

const MAX_CLIP_SECONDS = 18
const MAX_CLIP_CHARACTERS = 420

/** The worker exists only while the authorized Maya video call is using articulation. */
export function createHumanArticulationClient() {
  let worker: Worker | undefined
  let unavailable = false
  let sequence = 0
  const pending = new Map<number, (plan: ArticulationPlanV2 | null) => void>()

  function stop() {
    worker?.terminate()
    worker = undefined
    for (const finish of pending.values()) finish(null)
    pending.clear()
  }

  function getWorker() {
    if (worker || unavailable) return worker
    try {
      const current = new Worker(new URL('./studio-human-articulation.worker.ts', import.meta.url))
      worker = current
      current.onmessage = ({ data }: MessageEvent<{ id: number; plan: ArticulationPlanV2 | null }>) => {
        const finish = pending.get(data.id)
        pending.delete(data.id)
        finish?.(data.plan)
      }
      current.onerror = () => { if (worker === current) { unavailable = true; stop() } }
    } catch {
      unavailable = true
    }
    return worker
  }

  return {
    warm() {
      try { getWorker()?.postMessage('warm') } catch { stop() }
    },
    stop,
    plan(text: string, pcm: Float32Array, sampleRate: number, signal: AbortSignal) {
      if (signal.aborted || !text.trim() || text.length > MAX_CLIP_CHARACTERS ||
          !Number.isFinite(sampleRate) || sampleRate <= 0 || pcm.length / sampleRate > MAX_CLIP_SECONDS) {
        return Promise.resolve(null)
      }
      const destination = getWorker()
      if (!destination) return Promise.resolve(null)
      const id = ++sequence
      return new Promise<ArticulationPlanV2 | null>(resolve => {
        const abort = () => {
          pending.delete(id)
          resolve(null)
        }
        pending.set(id, plan => {
          signal.removeEventListener('abort', abort)
          resolve(plan)
        })
        signal.addEventListener('abort', abort, { once: true })
        try {
          const samples = pcm.slice()
          destination.postMessage({ id, text, pcm: samples, sampleRate }, [samples.buffer])
        } catch {
          signal.removeEventListener('abort', abort)
          abort()
        }
      })
    },
  }
}
