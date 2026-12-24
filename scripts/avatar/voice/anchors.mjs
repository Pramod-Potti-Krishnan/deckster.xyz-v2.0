// Alternate-path probes only. Every confidence is rescored with the original
// six-class model. No stock identity or utterance-specific tuning enters here.
import { local } from './load.mjs'

const speech = local('lib/avatar-speech-shapes.ts')
const accepted = fit => fit && fit.confidence < speech.SPEECH_SHAPES_CONF_THRESHOLD && fit.scorePerFrame > -1e12
const contact = phone => ['mbp','fv'].includes(speech.shapeForPhone(phone)[0]?.mouth)

function acousticAnchors(frames) {
  const spans = []
  let at = 0
  for (let index = 0; index <= frames.frameCount; index++) {
    if (index < frames.frameCount && frames.data[index*6] < -35) continue
    if (index-at >= 12 && at > 5 && index < frames.frameCount-5) spans.push({ first: at, last: index })
    at = index + 1
  }
  return spans
}

function phraseFit(line, features, dict) {
  const words = speech.tokenizeSpokenWords(line)
  const phones = speech.wordsToPhones(words,dict)
  const gaps = acousticAnchors(features)
  const duration = phones.reduce((total,entry) => total + (entry.phone === 'SIL' ? 0 : speech.phoneDurationMs(entry.phone)),0)
  let elapsed = 0
  let word = 0
  let frame = 0
  const anchors = []
  for (const [slot, entry] of phones.entries()) {
    if (entry.phone !== 'SIL') elapsed += speech.phoneDurationMs(entry.phone)
    if (entry.wordIndex !== -2 || slot + 1 === phones.length) continue
    const next = phones[slot+1].wordIndex
    if (next-word < 2 || words.length - next < 2) continue
    const expected = Math.round(elapsed / duration * features.frameCount)
    const at = gaps.find(gap => gap.first > frame && expected >= gap.first - 20 && expected <= gap.last + 20)
    if (!at) continue
    const boundary = Math.floor((at.first + at.last) / 2)
    anchors.push({ frame: boundary, word: next })
    word = next
    frame = boundary
  }
  if (!anchors.length) return null
  let firstWord = 0
  let firstFrame = 0
  let worst = 0
  let score = 0
  const segments = []
  for (const edge of [...anchors, { word: words.length, frame: features.frameCount }]) {
    const entries = speech.wordsToPhones(words.slice(firstWord,edge.word),dict)
    const cropped = {
      data: features.data.subarray(6*firstFrame,6*edge.frame),
      frameCount: edge.frame-firstFrame, durationSec: (edge.frame-firstFrame)/100,
    }
    const fit = speech.alignPhonesViterbi(cropped, entries)
    worst = Math.max(worst,fit.confidence)
    score += fit.scorePerFrame * cropped.frameCount
    for (const segment of fit.segments) segments.push({
      ...segment, startSec: firstFrame/100 + segment.startSec, endSec: firstFrame/100 + segment.endSec,
    })
    firstWord = edge.word
    firstFrame = edge.frame
  }
  return { confidence:worst, scorePerFrame:score/features.frameCount, segments }
}

/** Local contact witness. Require a darkened closure and a sharp energy
 * recovery in the audio, independent of Viterbi class and duration priors. */
function burstMarks(pcm, rate) {
  const hop = Math.round(rate * .005)
  const db = []
  for (let start=0; start+hop<=pcm.length; start+=hop) {
    let power = 0
    for (let i=start;i<start+hop;i++) power+=pcm[i]**2
    db.push(10*Math.log10(1e-12+power/hop))
  }
  const witnesses = []
  for (let i=6;i<db.length-4;i++) {
    const floor = Math.max(...db.slice(i-4,i))
    const burst = Math.max(...db.slice(i,i+3))
    if (floor > -32 || burst - floor < 14 || burst < -27) continue
    let begin = i-4
    while (begin>0 && db[begin-1]<=floor+3) begin--
    if (begin===0 || i-begin > 30 || Math.max(...db.slice(Math.max(0,begin-6),begin)) < floor+8) continue
    witnesses.push([begin*5,i*5])
    i += 4
  }
  return witnesses
}

function contrast(features, entries) {
  // Alternate P/B closures with fricatives or sonorants. Retain order of
  // vowels, stops elsewhere and all punctuation. Useful as a harder negative
  // than only comparing two unrelated sentences with different lengths.
  const altered = entries.map(entry => contact(entry.phone)
    ? { ...entry, phone:entry.phone.startsWith('M') ? 'S' : entry.phone.startsWith('P') ? 'L' : 'T' }
    : entry)
  return speech.alignPhonesViterbi(features,altered,undefined,.5)
}


/** Independently force acoustically long gaps at the nearest permissible
 * word boundary in the primary solution; do not force every comma to stop.
 * Model and the 1.3 gap limit stay fixed in both directions. */
function pauseProbe(features, reference, phones) {
  const gaps = acousticAnchors(features)
  const markers = new Set()
  for (const region of gaps) {
    const center = (region.first + region.last) / 2
    let closest = Infinity
    let boundary
    for (let i = 1; i < phones.length - 1; i++) {
      if (phones[i].phone !== 'SIL') continue
      const segment = reference.segments[i]
      const distance = Math.abs((segment.startSec + segment.endSec) * 50 - center)
      if (distance < closest) {
        closest = distance
        boundary = i
      }
    }
    if (closest <= 15) markers.add(boundary)
  }
  if (!markers.size) return
  return speech.alignPhonesViterbi(features,phones.map((entry,i) =>
    markers.has(i) ? { phone: 'SIL', wordIndex:-2 } : entry))
}

// The verification score is measured on the original unmodified features.
// The alternative path merely uses a measured onset of a voiced island as a
// local prior. A phone that cannot fit remains unsupported.
function phoneticMargin(features, fit) {
  let observed = 0
  let numerator = 0
  let gaps = 0
  let total = 0
  for (const segment of fit.segments) {
    if (segment.phone === 'SIL') continue
    for (let index = Math.round(segment.startSec * 100); index < Math.round(segment.endSec * 100); index++) {
      const scores = Object.entries(speech.SPEECH_SHAPES_CLASSES).map(([key,distribution]) => {
        let value = 0
        for (let f=0; f<6; f++) {
          const scale = distribution.spread[f]
          const residual = (features.data[index*6+f] - distribution.mean[f]) / scale
          value -= Math.log(scale) + .5 * residual**2
        }
        return { key, value }
      })
      const wanted = speech.soundClassOf(segment.phone)
      const assigned = scores.find(row => row.key === wanted).value
      const other = Math.max(...scores.filter(row => row.key !== wanted).map(row=>row.value))
      const gap = Math.min(15,Math.max(-15, assigned - other))
      numerator += gap
      observed += Number(gap > 0)
      gaps += Number(gap < -8)
      total++
    }
  }
  return { perFrame:numerator / total, dominant:observed / total, severe:gaps / total }
}

export class AnchorProbe {
  controls = 0
  splitsWithMatchingPunctuation = 0
  mismatchAccepted = 0
  referenceAccepted = 0
  anchoredAccepted = 0
  phrases = 0
  admitted = 0
  durationOnly = 0
  ambiguous = 0
  drift = 0
  matches = 0
  closures = 0
  independent = 0
  eligible = 0
  splitRecovered = 0
  quietCondition = { attempted:0, rescued:0, controls:0, controlsAligned:0 }
  separation = { references: 0, alternatives: 0, bestRivalWins:0, marginPositive:0, acousticFit:0 }

  run(pcm, line, alternatives, dict) {
    const features = speech.extractSpeechFeatures(pcm,16000)
    const phones = speech.wordsToPhones(speech.tokenizeSpokenWords(line),dict)
    const reference = speech.alignPhonesViterbi(features, phones)
    const split = phraseFit(line,features,dict)
    if (split) {
      this.phrases++
      if (accepted(split)) this.anchoredAccepted++
    }
    if (accepted(reference)) { this.referenceAccepted++; return }
    if (accepted(split)) this.splitRecovered++
    const anchored = pauseProbe(features,reference,phones)
    if (anchored) {
      this.quietCondition.attempted++
      if (accepted(anchored)) this.quietCondition.rescued++
    }
    const evidence = phoneticMargin(features,reference)
    this.separation.references++
    this.separation.marginPositive += Number(evidence.perFrame > 0)
    let topRival = -Infinity
    const alternate = speech.alignPhonesViterbi(features,phones,undefined,.5)
    const control = contrast(features, phones)
    const landmarks = burstMarks(pcm,16000)
    let maximumDrift = 0
    let plosiveCount = 0
    let observed = 0
    for (const [index, phone] of alternate.segments.entries()) {
      if (!contact(phone.phone)) continue
      const original = reference.segments[index]
      maximumDrift = Math.max(maximumDrift,Math.abs(phone.startSec-original.startSec),Math.abs(phone.endSec-original.endSec))
      if (!['B','P'].includes(phone.phone)) continue
      plosiveCount++
      const hit = landmarks.findIndex(([left,right]) =>
        Math.abs(left-phone.startSec*1000)<=30 && Math.abs(right-phone.endSec*1000)<=30)
      if (hit >= 0) { observed++; landmarks.splice(hit,1) }
    }
    this.closures += plosiveCount
    this.matches += observed
    if (plosiveCount && plosiveCount===observed) this.independent++
    if (accepted(alternate)) {
      this.durationOnly++
      if (maximumDrift>.020001) this.drift++
      if (alternate.scorePerFrame-control.scorePerFrame<.05) this.ambiguous++
    }
    let strongestWrong = -Infinity
    for (const negative of alternatives) {
      if (negative === line) continue
      const target = speech.wordsToPhones(speech.tokenizeSpokenWords(negative),dict)
      const wrong = speech.alignPhonesViterbi(features,target)
      const wrongPrior = speech.alignPhonesViterbi(features,target,undefined,.5)
      const splitControl = phraseFit(negative,features,dict)
      if (splitControl) this.splitsWithMatchingPunctuation++
      const wrongAnchors = pauseProbe(features,wrong,target)
      if (wrongAnchors) {
        this.quietCondition.controls++
        if (accepted(wrongAnchors)) this.quietCondition.controlsAligned++
      }
      topRival = Math.max(topRival,wrong.scorePerFrame)
      this.separation.alternatives++
      this.controls++
      this.mismatchAccepted += Number(accepted(wrong))
      strongestWrong = Math.max(strongestWrong,wrongPrior.scorePerFrame)
      if (accepted(splitControl)) this.admitted++
    }
    this.separation.bestRivalWins += Number(reference.scorePerFrame <= topRival)
    this.separation.acousticFit += Number(reference.scorePerFrame > topRival && evidence.perFrame > 0)
    if (accepted(alternate) && maximumDrift <= .020001 && alternate.scorePerFrame-control.scorePerFrame >= .05
      && alternate.scorePerFrame > strongestWrong && plosiveCount && observed===plosiveCount) this.eligible++
  }
}
