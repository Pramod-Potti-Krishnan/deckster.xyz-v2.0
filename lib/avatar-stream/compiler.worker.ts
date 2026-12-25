import { CMUDICT_COMPACT_URL, parseCompactCmuDict, type CompactCmuDict } from '../avatar-speech-shapes'
import { analyzeWindow, type WindowInput } from './rolling'

// Never hold audio waiting for the dictionary. Late hydration affects future
// windows only. Credentials and redirects are forbidden even in the local build.
let dictionary: CompactCmuDict | undefined
void fetch(CMUDICT_COMPACT_URL, { credentials: 'omit', redirect: 'error' })
  .then(response => {
    if (!response.ok) throw new Error('dictionary')
    return response.text()
  }).then(text => { dictionary = parseCompactCmuDict(text) }).catch(() => {})

self.addEventListener('message', ({ data }: MessageEvent<WindowInput>) => {
  self.postMessage(analyzeWindow(data, dictionary))
})
