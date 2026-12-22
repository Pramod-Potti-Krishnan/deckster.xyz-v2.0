import { buildArticulationPlan, CMUDICT_COMPACT_URL, parseCompactCmuDict } from './avatar-speech-shapes'

type Job = { id: number; text: string; pcm: Float32Array; sampleRate: number }
let dictionary: Promise<ReturnType<typeof parseCompactCmuDict>> | undefined

function loadDictionary() {
  dictionary ??= fetch(CMUDICT_COMPACT_URL, { credentials: 'omit', redirect: 'error' })
    .then(response => {
      if (!response.ok) throw new Error('Speech dictionary unavailable')
      return response.text()
    })
    .then(parseCompactCmuDict)
    .catch(error => {
      dictionary = undefined
      throw error
    })
  return dictionary
}

self.addEventListener('message', ({ data }: MessageEvent<Job | 'warm'>) => {
  if (data === 'warm') {
    void loadDictionary().catch(() => {})
    return
  }
  const { id, text, pcm, sampleRate } = data
  void loadDictionary().then(dict => {
    const candidate = buildArticulationPlan(text, pcm, sampleRate, dict, { humanDetail: true })
    const plan = candidate.status === 'aligned' && candidate.events.some(event => event.kind !== 'rest') ? candidate : null
    self.postMessage({ id, plan })
  }).catch(() => { self.postMessage({ id, plan: null }) })
})
