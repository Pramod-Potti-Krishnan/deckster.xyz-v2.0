/**
 * Alternative compiler used by the numerical replay only. It receives the
 * same bounded history and transcript as the production worker. A new
 * instance belongs to one part. Keep even negative results for comparison.
 */
import { local } from './load.mjs'

const speech = local('lib/avatar-speech-shapes.ts')
const rate = 24_000
const silence = { phone:'SIL', wordIndex:-1 }
const threshold = speech.SPEECH_SHAPES_CONF_THRESHOLD

function overlapPenalty(previous, start, candidate, offsetMs) {
  let mismatches = 0
  let count = 0
  for (const [index, segment] of candidate.segments.entries()) {
    if (segment.phone === 'SIL') continue
    const time = offsetMs + 500 * (segment.startSec + segment.endSec)
    if (time >= previous.until - 20 || time < offsetMs + 20) continue
    const mark = previous.marks.find(mark => time >= mark.from && time < mark.to)
    if (!mark) continue
    count++
    if (mark.index !== start+index-1) mismatches++
  }
  return count ? .25 * mismatches/count : 0
}

function search(features, phones, offsetMs, final, previous) {
  let voiced = 0
  for (let i = 0; i < features.frameCount; i++) {
    if (features.data[i*6] > -36) voiced += 10
  }
  if (!phones.length || voiced < 40 || features.frameCount < 7) return null
  const through = offsetMs + features.frameCount*10
  const lastPacketQuiet = features.data[(features.frameCount-1)*6] <= -36
  const starts = []
  let elapsed = 0
  for (const entry of phones) {
    starts.push(elapsed)
    elapsed += speech.phoneDurationMs(entry.phone)
  }
  // A prefix has no phone timestamps. The incoming delta gives an upper
  // bound. Prior positions in the overlapping 320 ms give a second anchor.
  const maxCount = Math.min(Math.ceil(voiced/30), Math.floor(features.frameCount/2))
  const minCount = Math.max(1, Math.ceil(voiced/180))
  const usual = Math.max(1, Math.round(voiced/83))
  const known = previous?.marks.find(mark => mark.to > offsetMs)
  const low = Math.max(0, (known?.index ?? phones.length-usual) - 1)
  const high = Math.min(phones.length - minCount, (known?.index ?? phones.length-usual) + 1)
  const startsToTry = offsetMs ? new Set([low, high, Math.max(0,phones.length-usual)]) : new Set([0])
  let best = null
  let maximum = -Infinity
  for (let end = phones.length; end >= Math.max(minCount, phones.length-4); end--) {
    if (starts[end-1] > through*1.7 + 180) continue
    for (const start of startsToTry) {
      if (start < 0 || end-start < minCount || end-start > maxCount) continue
      const entries = [silence,...phones.slice(start,end)]
      // An ordinary packet boundary is open. Inserting forced silence here
      // lengthens the last syllable even when a vowel has only just begun.
      if (final || lastPacketQuiet) entries.push(silence)
      const fit = speech.alignPhonesViterbi(features,entries)
      if (fit.scorePerFrame < -1e12) continue
      const penalty = previous ? overlapPenalty(previous,start,fit,offsetMs) : 0
      const score = fit.scorePerFrame - penalty - .04*(phones.length-end)
      if (score <= maximum) continue
      maximum = score
      best = { start, fit }
    }
  }
  return best
}

export function prefixCompiler() {
  let previous
  return function analyze(input, dict, fallback) {
    const { pcm, offsetMs, text, final } = input
    const delivered = final ? text : text.replace(/\S+$/u, '')
    if (!delivered) return fallback(input,dict)
    const phones = speech.wordsToPhones(speech.tokenizeSpokenWords(delivered),dict).filter(entry => entry.phone !== 'SIL')
    const features = speech.extractSpeechFeatures(pcm,rate)
    const duration = features.frameCount*10
    const to = offsetMs + duration
    const best = search(features,phones,offsetMs,final,previous)
    // The original confidence comparison is mandatory. Do not promote
    // envelope-only windows without an aligned, verified phone sequence.
    if (!best || best.fit.confidence >= threshold) return null
    const { fit, start } = best
    const plan = speech.compileArticulationPlan(fit.segments,features,fit.confidence,pcm,rate,{humanDetail:true})
    if (plan.status !== 'aligned' || plan.events.every(cue => cue.kind === 'rest')) return null
    const marks = []
    for (const [index, segment] of fit.segments.entries()) {
      if (segment.phone === 'SIL') continue
      marks.push({ index:start+index-1, from:offsetMs+segment.startSec*1000, to:offsetMs+segment.endSec*1000 })
    }
    previous = { until:to, marks }
    const events = []
    for (const cue of plan.events) {
      const atMs = offsetMs+cue.atMs
      if (cue.kind === 'contact' || cue.kind === 'release') {
        // In an open window release needs actual following evidence. A
        // contact can start on an evidenced onset while the end is unknown.
        if (!final && cue.kind === 'release' && cue.soundToMs > duration-10) continue
        if (!final && cue.kind === 'contact' && cue.soundFromMs > duration-20) continue
        events.push({ ...cue, atMs, soundFromMs:offsetMs+cue.soundFromMs, soundToMs:offsetMs+cue.soundToMs })
      } else events.push({ ...cue, atMs })
    }
    return { from:offsetMs, to, events, degraded:false, confidence:fit.confidence }
  }
}
