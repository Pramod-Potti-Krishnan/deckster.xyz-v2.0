/** In-memory numerical diagnostic for the authorized stock corpus.
 * Inputs via environment only. No source, transcript, path, clip, feature vector
 * or per-word alignment is ever written. The parent custodian owns the inputs.
 */
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { local } from './load.mjs'
import { guard } from './resources.mjs'
import { AnchorProbe } from './anchors.mjs'

const speech = local('lib/avatar-speech-shapes.ts')
const rolling = local('lib/avatar-stream/rolling.ts')
const dict = speech.parseCompactCmuDict(readFileSync('public/speech-shapes/cmudict/cmudict.compact.txt', 'utf8'))
const grid = [24, 30, 60]

function need(ok) { if (!ok) throw new Error('fixture') }
function score(plan, pcm, rate, fps) {
  const transitions = []
  const supported = new Set()
  let previous = 'closed'
  let finalChange = -Infinity
  let before = ''
  let rapid = 0
  let peak = 0
  let quietProtected = 0
  let quietVowel = 0
  let quietAnticipating = 0
  let heldInQuiet = 0
  let silent = 0
  let closed = 0
  let gap = 0
  let violations = 0
  let edges = 0
  for (let frame = 0; frame * rate < pcm.length * fps; frame++) {
    const at = frame / fps
    const sample = speech.sampleArticulationPlan(plan, at)
    const pose = sample.mouthMix >= .5 ? sample.mouth : sample.previousMouth
    while (edges + 1 < plan.events.length && plan.events[edges + 1].atMs <= at * 1000) edges++
    if (plan.events[edges]?.shape === pose) supported.add(edges)
    if (pose === previous) continue
    if (pose === before && (frame - finalChange) * 1000 < 120 * fps) rapid++
    finalChange = frame
    before = previous
    previous = pose
    transitions.push(frame)
    peak = Math.max(peak, transitions.filter(t => frame - t < fps).length)
  }
  for (let tick = 0; tick * rate < pcm.length * 100; tick++) {
    const first = Math.max(0, Math.floor(tick * rate / 100) - .02 * rate)
    const last = Math.min(pcm.length, Math.floor(tick * rate / 100) + .02 * rate)
    let power = 0
    for (let i = first; i < last; i++) power += pcm[i] ** 2
    if (power >= (last - first) * 10 ** -4.5) { gap = 0; continue }
    silent++
    const sample = speech.sampleArticulationPlan(plan, Math.floor(tick * fps / 100) / fps)
    if ((sample.mouthMix >= .5 ? sample.mouth : sample.previousMouth) === 'closed') closed++
    else {
      const displayedMs = 1000 * Math.floor(tick * fps / 100) / fps
      let index = plan.events.length-1
      while (index > 0 && plan.events[index].atMs > displayedMs) index--
      if (sample.mouthMix < .5 && index > 0) index--
      const cue = plan.events[index]
      if (cue?.kind === 'contact' || cue?.kind === 'release') quietProtected++
      if (cue?.kind === 'vowel') quietVowel++
      if (cue && cue.atMs < 10*tick && tick*10 - cue.atMs <= 50) quietAnticipating++
      if (gap >= 15) violations++
      heldInQuiet += Number(gap >= 10)
    }
    gap++
  }
  let absent = 0
  let contacts = 0
  let releases = 0
  for (const [index, event] of plan.events.entries()) {
    if (event.kind === 'contact' || event.kind === 'release') {
      if (event.kind === 'contact') contacts++
      else releases++
      if (!supported.has(index)) absent++
    }
  }
  const mean = transitions.length * rate / pcm.length
  return { quietProtected, quietVowel, quietAnticipating, heldInQuiet, rapid, peak, changes: transitions.length, mean, silent, closed, violations, absent, contacts, releases,
    cadence: peak <= 6 && mean <= 5 && !rapid, calm: transitions.length <= 5 * pcm.length / rate && peak <= 6 }
}

function aggregate(rows) {
  const sum = key => rows.reduce((n,row) => n + row[key],0)
  return {
    aligned: rows.length, contacts: sum('contacts'), releases: sum('releases'), gridMisses: sum('absent'),
    rapid: sum('rapid'), cadence: sum('cadence'), calm: sum('calm'), worstPeak: Math.max(0,...rows.map(row => row.peak)),
    silent: sum('silent'), closed: sum('closed'), violations: sum('violations'),
    quietProtected: sum('quietProtected'), quietVowel: sum('quietVowel'), quietAnticipating: sum('quietAnticipating'),
    heldInQuiet: sum('heldInQuiet'),
  }
}

function decode(payload, hz=16000) {
  return execFileSync('ffmpeg', ['-nostdin', '-hide_banner', '-loglevel', 'error', '-threads', '1', '-protocol_whitelist', 'pipe',
    '-i','pipe:0', '-vn','-ac','1','-ar',String(hz),'-c:a','pcm_s16le','-f','wav','pipe:1'],
  { input: payload, stdio: ['pipe','pipe','ignore'], maxBuffer: 1_000_000 })
}

function pcmFor(row, expected) {
  need(row && expected && row.text && row.contentType.startsWith('audio/') && row.durationSec > .4 && row.durationSec < 10)
  const bytes = Buffer.from(row.base64, 'base64')
  need(bytes.length === row.bytes && bytes.length <= 2_000_000)
  const wav = decode(bytes)
  const at = wav.indexOf('data')
  need(at > 0)
  wav.writeUInt32LE(wav.length - 8,4)
  wav.writeUInt32LE(wav.length - at - 8, at + 4)
  need(createHash('sha256').update(wav).digest('hex') === expected.sha256)
  return samples(wav, at)
}
function samples(wav, at) {
  return Float32Array.from({ length: (wav.length - at - 8) / 2 }, (_, i) => wav.readInt16LE(at + 8 + 2 * i) / 32768)
}

function simulate(pcm, text, delay, mode) {
  const plan = new rolling.RollingPlan()
  const words = text.match(/\S+\s*/gu)
  let to = 0
  let heard = 0
  let played = 0
  let firstMs = null
  let underruns = 0
  let supportedWindows = 0
  let silentWindows = 0
  let compilerMs = 0
  let buffered = false
  let lastUpdate = -1
  let renderMs = 0
  const size = mode === 'burst' ? 6 : mode === 'early' ? 56 : 1
  const due = index => 20 * (index < 4 ? index : 4 + size * Math.floor((index - 4) / size))
    + (mode === 'jitter' ? [0,40,-40,20,0,-30,30][index % 7] : 0)
    + (mode === 'stall' && index >= 20 ? 250 : 0)
  let next = 0
  let dropped = 0
  let repeated = 0
  const fullMs = pcm.length / 24
  for (let step = 0; step < fullMs + 2000 && heard < pcm.length; step += 10) {
    while (to < pcm.length && due(next) <= step) {
      to = Math.min(pcm.length, to + 480)
      next++
    }
    if (to && (to === pcm.length ? lastUpdate !== to : to - lastUpdate >= 960)) {
      const first = Math.max(0, heard - 7680)
      const prefix = delay === null ? '' : words.filter((_, i) => i * fullMs / words.length + delay <= Math.max(step,to/24 - 20)).join('')
      const started = performance.now()
      const update = rolling.analyzeWindow({ pcm: pcm.subarray(first,to), text: prefix, offsetMs: first/24, final: to === pcm.length && delay !== null && prefix === text },dict)
      const took = performance.now() - started
      renderMs += took
      compilerMs = Math.max(compilerMs, took)
      if (!update.degraded) supportedWindows++
      if (update.degraded && update.events.every(cue => cue.kind === 'rest')) silentWindows++
      plan.merge(update, heard / 24)
      lastUpdate = to
    }
    if (to - heard >= 1920 || to === pcm.length) buffered = true
    if (buffered && to === heard) { underruns++; buffered = false }
    if (!buffered) continue
    if (firstMs === null) firstMs = step
    const advanced = Math.min(240, to - heard)
    if (played < heard) dropped += heard - played
    if (played > heard) repeated += played - heard
    heard += advanced
    played += advanced
  }
  need(heard === pcm.length && played === pcm.length)
  return { dropped, repeated, supportedWindows, silentWindows, compilerMs, plan: plan.snapshot(Math.ceil(fullMs)), firstMs, underruns, renderMs, degradedMs: plan.degradedMs(fullMs) }
}

async function main() {
  guard()
  const capture = JSON.parse(readFileSync(process.env.STOCK_BANK, 'utf8'))
  const manifest = readFileSync(process.env.STOCK_DIGESTS)
  need(createHash('sha256').update(manifest).digest('hex') === '34145ebfa413b8219dd4420f7b5ff0ca4d1aaf27c0564abbc7c138d070e9080f')
  const approved = JSON.parse(manifest)
  const lines = readFileSync(process.env.STOCK_LINES,'utf8').trim().split(/\r?\n/u)
  need(lines.length === 12 && capture.items.length === 36 && approved.items.length === 36 && capture.failedCount === 0)
  const seen = new Set()
  const results = grid.map(() => [])
  const streaming = []
  const warm = []
  const anchors = new AnchorProbe()
  const priors = [.05,.1,.2,.25,.375,.5,.6,.75,1].map(weight => ({ weight, recovered: 0, controlsAligned: 0, boundaryDriftOver20: 0, protected: 0 }))
  const run = process.argv.includes('--stream')
  const first = Number(process.env.VOICE_FIRST ?? 0)
  const limit = Number(process.env.VOICE_COUNT ?? 36)
  const subset = process.argv.includes('--paced-only')
  need(Number.isSafeInteger(first) && Number.isSafeInteger(limit) && first >= 0 && limit > 0 && first + limit <= 36)
  const prior = []
  const margin = []
  const bounds = []
  const mandatory = []
  const layers = []
  const referenceScores = grid.map(() => [])
  const anticipatedScores = grid.map(() => [])
  const shortGaps = []
  const fastObligations = []
  const variant = []
  const reference = []
  for (const row of capture.items.slice(first, first + limit)) {
    if (run ? seen.size % 3 === 0 : seen.size % 6 === 0) guard()
    const id = row.voice + '-' + String(row.lineIndex + 1).padStart(2,'0')
    need(!seen.has(id) && row.text === lines[row.lineIndex])
    seen.add(id)
    const pcm = pcmFor(row, approved.items.find(entry => entry.id === id))
    const started = performance.now()
    const full = speech.buildArticulationPlan(row.text, pcm, 16_000, dict, { humanDetail: true })
    warm.push(performance.now() - started)
    if (process.argv.includes('--anchors')) anchors.run(pcm,row.text,lines,dict)
    if (process.argv.includes('--duration-prior') && full.status !== 'aligned') {
      const features = speech.extractSpeechFeatures(pcm, 16000)
      const entries = speech.wordsToPhones(speech.tokenizeSpokenWords(row.text), dict)
      const negative = speech.wordsToPhones(speech.tokenizeSpokenWords(lines[(row.lineIndex + 1) % lines.length]), dict)
      const primary = speech.alignPhonesViterbi(features, entries)
      for (const prior of priors) {
        const fit = speech.alignPhonesViterbi(features, entries, undefined, prior.weight)
        const wrong = speech.alignPhonesViterbi(features, negative, undefined, prior.weight)
        if (fit.confidence < speech.SPEECH_SHAPES_CONF_THRESHOLD) prior.recovered++
        if (prior.weight === 1 || prior.weight === .5 || prior.weight === .1)
          layers.push([prior.weight, fit.confidence, wrong.confidence, fit.scorePerFrame - wrong.scorePerFrame].map(n => Number(n.toFixed(3))))
        if (wrong.confidence < speech.SPEECH_SHAPES_CONF_THRESHOLD) prior.controlsAligned++
        let drift = 0
        for (const [slot, event] of primary.segments.entries()) {
          if (!['mbp', 'fv'].includes(speech.shapeForPhone(event.phone)[0]?.mouth)) continue
          const revised = fit.segments[slot]
          prior.protected++
          drift = Math.max(drift, Math.abs(revised.startSec - event.startSec), Math.abs(revised.endSec - event.endSec))
          if (Math.abs(revised.startSec - event.startSec) > .020001 || Math.abs(revised.endSec - event.endSec) > .020001) prior.boundaryDriftOver20++
        }
        if (prior.weight === .5 && fit.confidence < speech.SPEECH_SHAPES_CONF_THRESHOLD) {
          const contrast = speech.alignPhonesViterbi(features, entries.map(entry => {
            if (entry.phone === 'SIL') return entry
            if (speech.shapeForPhone(entry.phone)[0]?.mouth === 'mbp') return { ...entry,phone:'TH' }
            return entry
          }), undefined,.5)
          margin.push({ contrastDelta:Number((fit.scorePerFrame - contrast.scorePerFrame).toFixed(3)),
            maxContactDriftMs:Math.round(drift*1000) })
        }
      }
    }
    if (full.status === 'aligned') {
      const notes = full.events
      const referencePlan = speech.buildArticulationPlan(row.text, pcm, 16_000, dict, { humanDetail:true, preserveReference:true })
      const anticipation = speech.buildArticulationPlan(row.text, pcm, 16_000, dict, { humanDetail:true, retainLead:true })
      for (const [i,fps] of grid.entries()) {
        referenceScores[i].push(score(referencePlan, pcm,16000,fps))
        anticipatedScores[i].push(score(anticipation, pcm,16000,fps))
      }
      need(referencePlan.events.filter(e => ['contact','release'].includes(e.kind)).length ===
        notes.filter(e => ['contact','release'].includes(e.kind)).length)

      const protectedOnly = notes.filter(event => event.kind !== 'vowel')
      const constraints = notes.filter(event => ['contact','release'].includes(event.kind))
      for (let i=0; i<constraints.length; i++) {
        const cue = constraints[i]
        const next = constraints[i+1]
        if (cue.kind !== 'release' || next?.kind !== 'contact' || notes.indexOf(next) !== notes.indexOf(cue)+1) continue
        if (cue.soundFromMs >= next.soundFromMs) continue
        const left = constraints[i-1]
        const nextEvent = notes[notes.indexOf(next) + 1]
        const latestBeforeFrame = Math.min(next.soundToMs, nextEvent?.atMs ?? full.durationMs) - 42
        if (left && next.shape === left.shape) {
          const openAt = cue.soundToMs
          mandatory.push({
            verifiedHeadroom: next.soundFromMs - openAt,
            permittedLeadHold: next.soundFromMs - openAt - 50,
            limitAt24: latestBeforeFrame - openAt,
            limitAt30: latestBeforeFrame + 8 - openAt,
            limitAt60: latestBeforeFrame + 25 - openAt,
            anchor: next.soundToMs- openAt,
            peakShape: cue.shape,
          })
        }
        bounds.push({
          width: next.soundFromMs - cue.soundToMs,
          headroom: next.soundFromMs - cue.atMs,
          earliest: cue.atMs, latest:next.soundToMs,
          identical: constraints[i-1]?.shape === next.shape,
          window: next.soundToMs-cue.soundToMs,
        })
      }
      const minimum = score({ ...full, events: protectedOnly }, pcm, 16000, 60)
      if (!minimum.calm) fastObligations.push(minimum)
      for (let i = 0; i < notes.length; i++) {
        const event = notes[i]
        if (event.kind !== 'contact' && event.kind !== 'release') continue
        const next = notes[i+1]
        const gap = (next?.atMs ?? full.durationMs) - event.atMs
        if (gap - event.blendMs / 2 < 42 || event.shape === notes[i-1]?.shape) shortGaps.push({
          type: event.kind, gap, before: notes[i-1]?.kind, after: next?.kind ?? 'tail', sameShape: event.shape === notes[i-1]?.shape,
          acoustic: event.soundToMs - event.soundFromMs, budget: (next?.soundFromMs ?? next?.atMs ?? full.durationMs) - event.atMs,
        })
      }
      const shorter = notes.map(event => event.kind === 'contact' || event.kind === 'release' ? { ...event, blendMs: 0 } : event)
      variant.push(score({ ...full, events: shorter }, pcm, 16000, 60))
      const changes = protectedOnly.filter((event,i) => i && event.shape !== protectedOnly[i-1]?.shape)
      const durations = changes.slice(1).map((cue, i) => ({ gap: cue.atMs - changes[i].atMs, protected: cue.kind === 'release' }))
      reference.push({ mandatory: changes.length, overMean: 1000 * changes.length > full.durationMs * 5,
        short: durations.filter(sample => sample.gap < 120 && sample.protected).length })

      grid.forEach((fps,i) => results[i].push(score(full,pcm,16000,fps)))
      for (let i = 1; i < full.events.length; i++) {
        const event = full.events[i]
        if (event.kind !== 'release') continue
        const contact = full.events[i-1]
        const opening = full.events[i+1]
        if (contact?.kind !== 'contact' || opening?.shape !== contact.shape) continue
        const headroom = opening.atMs - event.atMs
        const settled = opening.atMs - event.atMs - event.blendMs/2
        prior.push({ headroom, settled })
      }
    }
    if (!run) continue
    // Re-decode only after the source passes its pinned native-rate verification.
    const native = decode(Buffer.from(row.base64, 'base64'), 24_000)
    const at = native.indexOf('data')
    need(at > 0 && native.readUInt32LE(24) === 24_000)
    const converted = samples(native, at)
    const baseline = speech.buildArticulationPlan(row.text, converted, 24_000, dict, { humanDetail: true })
    for (const [delay, mode] of [[-100, 'paced'],[0, 'paced'],[300, 'paced'],[null, 'paced'],[0,'jitter'],[0,'burst'],[0,'stall'],[0,'early']]) {
      if (subset && (mode !== 'paced' || delay !== 0)) continue
      const play = simulate(converted, row.text, delay, mode)
      const rowScore = score(play.plan, converted, 24_000, 60)
      const reference = baseline.status === 'aligned' ? baseline.events.filter(event => event.kind === 'contact') : []
      const available = play.plan.events.filter(event => event.kind === 'contact')
      let hits = 0
      for (const referenceCue of reference) {
        const index = available.findIndex(cue => cue.shape === referenceCue.shape && Math.abs(cue.atMs - referenceCue.atMs) <= 80)
        if (index < 0) continue
        available.splice(index,1)
        hits++
      }
      streaming.push({
        ...rowScore, delay, mode, firstMs:play.firstMs, underruns:play.underruns,
        supportedWindows: play.supportedWindows, silentWindows: play.silentWindows, compilerMs: play.compilerMs,
        dropped: play.dropped, duplicated: play.repeated,
        degradedMs: Math.round(play.degradedMs), heardMs: Math.round(converted.length / 24),
        reference: reference.length, matched: hits,
        unmatched: available.length, baselineAligned: baseline.status === 'aligned' ? 1 : 0,
      })
    }
  }
  guard()
  const stats = (rows) => Object.fromEntries([
    'dropped','duplicated','underruns','degradedMs','heardMs','matched','unmatched','reference','baselineAligned','supportedWindows','silentWindows',
  ].map(key => [key,rows.reduce((n,r) => n+r[key],0)]))
  const percentile = (array, p) => array.toSorted((a,b) => a-b)[Math.max(0,Math.ceil(array.length*p)-1)]
  process.stdout.write(JSON.stringify({
    recordings: seen.size, fallback: seen.size-results[0].length,
    provisional: 'plan-only', timingMs: { cold: warm[0], p50: percentile(warm.slice(1),.5), p95: percentile(warm.slice(1),.95), worst: Math.max(...warm.slice(1)) },
    priors, layers, margin, anchors,
    original: referenceScores.map(rows => aggregate(rows)),
    preserveLead: anticipatedScores.map(rows => aggregate(rows)),
    shortGaps: shortGaps.length,
    minimum: { protectedOverMean: reference.filter(v => v.overMean).length, protectedOverPeakOrMean: fastObligations.length },
    settled: aggregate(variant),
    grids: grid.map((fps,i) => ({ fps, ...aggregate(results[i]) })),
    conflictModel: {
      triple: 'contact / release / same contact',
      count: mandatory.length,
      openingAtFirstAcousticRelease: mandatory.length ? Math.min(...mandatory.map(r=>r.verifiedHeadroom)) : null,
      impossible120WithFullLead: mandatory.filter(r=>r.permittedLeadHold < 120).length,
      impossible120BetweenSounds: mandatory.filter(r=>r.verifiedHeadroom < 120).length,
      minimumAcousticHoldMs: mandatory.length ? Math.min(...mandatory.map(r => r.verifiedHeadroom)) : null,
      minimumSpareThroughFinalContact24Hz: mandatory.length ? Math.min(...mandatory.map(r => r.limitAt24)) : null,
      fixedRules: {
        releaseAtAcousticBoundary: true,
        contactPresentByAlignedOnset: true,
        minimumVisibleContactFrames: 1,
        rapidCutoffMs: 120,
      },
    },
    mandatoryReturns: bounds.filter(pair=>pair.identical).length,
    obligationsUnder120: bounds.filter(pair=>pair.identical && pair.window < 120).length,
    minimumSeparationMs: bounds.length ? Math.min(...bounds.map(pair => pair.width)) : null,
    minimumReversalBoundMs: bounds.length ? Math.min(...bounds.filter(pair=>pair.identical).map(pair => pair.window)) : null,
    shortestObligationMs: prior.length ? Math.min(...prior.map(row => row.headroom)) : null,
    streaming: streaming.length ? { cases: streaming.length, firstP95Ms: percentile(streaming.map(row => row.firstMs),.95),
      ...stats(streaming),
      scenarios: [...new Set(streaming.map(row => row.mode + '/' + row.delay))].map(key => {
        const rows = streaming.filter(row => row.mode + '/' + row.delay === key)
        return { key, ...stats(rows), p95Ms: percentile(rows.map(r => r.firstMs),.95), maxWorkerComputeMs: Math.max(...rows.map(r => r.compilerMs)), worstMs: Math.max(...rows.map(r=>r.firstMs)) }
      }) } : null,
  }) + '\n')
}
try { await main() } catch (failure) {
  const failureAt = failure.stack?.match(/replay\.mjs:(\d+)/u)?.[1]
  if (failureAt) process.stderr.write('Offline replay check at line ' + failureAt + '\n')
   process.stderr.write('Offline replay held: verify pinned stock access and resource floors.\n'); process.exitCode = 1 }
