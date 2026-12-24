/** In-memory numerical diagnostic for the authorized stock corpus.
 * Inputs via environment only. No source, transcript, path, clip, feature vector
 * or per-word alignment is ever written. The parent custodian owns the inputs.
 */
import { readFileSync, fstatSync, writeSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { local } from './load.mjs'
import { guard } from './resources.mjs'
import { AnchorProbe } from './anchors.mjs'
import { prefixCompiler } from './tracker.mjs'
import { ConflictProof } from './conflict.mjs'

const speech = local('lib/avatar-speech-shapes.ts')
const rolling = local('lib/avatar-stream/rolling.ts')
const dict = speech.parseCompactCmuDict(readFileSync('public/speech-shapes/cmudict/cmudict.compact.txt', 'utf8'))
const grid = [24, 30, 60]
const { MediaPart, mediaFrame } = local('lib/avatar-stream/protocol.ts')
const { AudibleClock } = local('lib/avatar-stream/clock.ts')
const processorCode = readFileSync('public/avatar-stream/pcm.js','utf8')
const taskOrigin = performance.now()
const clockStart = Date.now()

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

/**
 * Compare once by shape and timing. In a tie the earlier still-available
 * event wins. Count the same timing tolerances for contacts and openings.
 */
function compareEvents(baseline, rolling, kind) {
  const expected = baseline.status === 'aligned' ? baseline.events.filter(event => event.kind === kind) : []
  const observed = rolling.events.filter(event => event.kind === kind)
  const differences = []
  let followed = 0
  for (const cue of expected) {
    const index = observed.findIndex(event =>
      event.shape === cue.shape && Math.abs(event.atMs-cue.atMs) <= 80)
    if (index < 0) continue
    const [actual] = observed.splice(index,1)
    differences.push(actual.atMs-cue.atMs)
    if (kind === 'contact' && rolling.events.some(event =>
      event.kind === 'release' && event.atMs > actual.atMs && event.atMs <= actual.atMs+180)) followed++
  }
  return {
    total:expected.length, matched:differences.length, near:differences.filter(value=>Math.abs(value) <= 40).length,
    delay:differences.reduce((sum,value)=>sum+value,0), absolute:differences.reduce((sum,value)=>sum+Math.abs(value),0),
    extra:observed.length, followed,
  }
}

function mustReject(receiver, frame) {
  const before = receiver.samples
  let rejected = false
  try { receiver.push(frame) } catch (error) { rejected = error.message === 'protocol' }
  need(rejected && receiver.samples === before)
}

// Stop after output has begun, while the worklet still owns future samples.
// Inject a packet and final control that were already queued before the stop.
// A separate clock retains only the frame watermark delivered at cancellation.
function stopProbe(pcm) {
  const scope = { epoch:1, turn:2, part:1 }
  const receiver = new MediaPart(scope)
  const clock = new AudibleClock(24_000)
  let Processor
  let messages = 0
  const device = {
    currentFrame:0, sampleRate:24_000,
    AudioWorkletProcessor:class {
      port = { postMessage(span) { messages++; clock.add(span) }, close(){} }
    },
    registerProcessor(_id, ctor) { Processor = ctor },
  }
  runInNewContext(processorCode,device)
  const output = new Processor({processorOptions:{ target:1920 }})
  const send = data => output.port.onmessage({data})
  const mono = new Float32Array(128)
  const channels = [[mono]]
  const source = Int16Array.from(pcm,n=>Math.round(n*32768))
  const queue = Math.min(15,Math.floor(source.length/480)-1)
  need(queue >= 6)
  for (let index = 0; index < queue; index++) {
    const first = index*480
    send(receiver.push(mediaFrame(scope,index,first,source.subarray(first,first+480))))
  }
  const deadline = Math.min(1920,Math.floor(receiver.samples/2))
  while (device.currentFrame < deadline) {
    need(output.process([],channels))
    device.currentFrame += mono.length
  }
  const heard = clock.at(device.currentFrame).heard
  need(heard === device.currentFrame && heard > 0 && heard < receiver.samples)
  const messagesAtCut = messages
  send('stop')
  receiver.invalidate()
  const remaining = source.subarray(receiver.samples, receiver.samples+480)
  mustReject(receiver,mediaFrame(scope,queue,receiver.samples,remaining))
  let rejectedControl = false
  try {
    receiver.control({ ...scope, type:'part_end', totalSamples:receiver.samples })
  } catch (error) {
    rejectedControl = error.message === 'protocol'
  }
  need(rejectedControl)
  mono.fill(0)
  need(!output.process([],channels) && mono.every(value => value === 0))
  need(messages === messagesAtCut && clock.at(device.currentFrame+4800).heard === heard)
  return {cuts:1, latePackets:1, lateEnds:1, verifiedWatermarks:1}
}

function simulate(pcm, text, delay, mode, track = false) {
  const compile = track ? prefixCompiler() : rolling.analyzeWindow
  const control = mode === 'paced' && delay === 0
  let rejectedDuplicates = 0
  let rejectedLateFrames = 0
  let verifiedEndStops = 0
  let firstPart
  let speechMarkers = 0
  let supportedSpeechMarkers = 0
  let arrivingContacts = 0
  let arrivingReleases = 0
  let passedContacts = 0
  let transientContacts = 0
  const plan = new rolling.RollingPlan()
  const source = Int16Array.from(pcm, n => Math.max(-32768, Math.min(32767,Math.round(n * 32768))))
  const receiver = new MediaPart({ epoch:1, turn:1, part:1 })
  const clock = new AudibleClock(24000)
  let Processor, span
  const device = {
    currentFrame:0, sampleRate:24000,
    AudioWorkletProcessor: class {
      port = { postMessage(event){span=event; clock.add(event)}, close(){} }
    },
    registerProcessor(_id, ctor){Processor=ctor},
  }
  runInNewContext(processorCode,device)
  const output = new Processor({ processorOptions: { target:1920 } })
  const send = data => output.port.onmessage({data})
  const quantum = new Float32Array(128)
  const buffers = [[quantum]]
  let seenGap = false
  let onset = null
  let firstContent = null
  let count = 0
  let byteErrors = 0
  let lateMs = 0
  let highestBacklog = 0
  const words = text.match(/\S+\s*/gu)
  let to = 0
  let heard = 0
  let played = 0
  let firstMs = null
  let underruns = 0
  let supportedWindows = 0
  let silentWindows = 0
  let compilerMs = 0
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
  let open = true
  let readyAt = 0
  let pending
  for (let frame = 0; frame < pcm.length + 48_000 && open; frame += 128) {
    const step = frame / 24
    device.currentFrame = frame
    if (pending && readyAt <= step) {
      const cutoff = heard ? Math.ceil(heard/24)+20 : 0
      for (const event of pending.events) {
        if (event.kind === 'contact') {
          arrivingContacts++
          if (event.soundToMs < cutoff) passedContacts++
          else if (event.atMs < cutoff) transientContacts++
        }
        if (event.kind === 'release') arrivingReleases++
      }
      plan.merge(pending, heard / 24)
      pending = undefined
    }
    while (to < pcm.length && due(next) <= step) {
      const batch = source.subarray(to, to + 480)
      const packet = mediaFrame(receiver.scope,next,to,batch)
      send(receiver.push(packet))
      if (control && next === 0) firstPart = packet
      if (control && next === 4) {
        mustReject(receiver,packet)
        rejectedDuplicates++
      }
      to = receiver.samples
      if (to === pcm.length) send('end')
      next++
    }
    highestBacklog = Math.max(highestBacklog, to - heard)
    if (!pending && to && (to === pcm.length ? lastUpdate !== to : to - lastUpdate >= 960)) {
      const first = Math.max(0, Math.floor(heard / 240)*240-7680)
      const prefix = delay === null ? '' : words.filter((_, i) => i * fullMs / words.length + delay <= Math.max(step,to/24 - 20)).join('')
      const started = performance.now()
      const input = { pcm: pcm.subarray(first,to), text:prefix, offsetMs:first/24,
        final:to === pcm.length && delay !== null && prefix === text }
      const update = compile(input, dict, rolling.analyzeWindow) ?? rolling.analyzeWindow({ ...input, text:'' },dict)
      const took = performance.now() - started
      renderMs += took
      compilerMs = Math.max(compilerMs, took)
      if (!update.degraded) supportedWindows++
      if (update.degraded && update.events.every(cue => cue.kind === 'rest')) silentWindows++
      pending = update
      readyAt = step + took
      lastUpdate = to
    }
    span = null
    quantum.fill(0)
    open = output.process([],buffers)
    if (!span) continue
    if (span.starved && !seenGap) underruns++
    seenGap = span.starved
    if (span.written && firstMs === null) firstMs = step
    const cursor = clock.at(frame + quantum.length)
    const first = span.first / 24_000
    if (first > played) dropped += first - played
    if (first < played) repeated += played-first
    for (let i=0; i<span.written; i++) {
      if (quantum[i] * 32768 !== source[first+i]) byteErrors++
      if (firstContent === null && Math.abs(quantum[i]) >= .0057) {
        firstContent = first + i
        onset = (frame+i)/24
      }
    }
    // Independent of the dynamic plan, compare only at samples that have
    // reached the device. Absolute power uses the same threshold as quiet QA.
    for (let i=first; i<first+span.written; i++) {
      if (i % 240) continue
      let power = 0
      const start = Math.max(0,i-480)
      const end = Math.min(i+480,pcm.length)
      for (let sample=start;sample<end;sample++) power += pcm[sample]**2
      if (power >= (end-start)*10**-4.5) {
        speechMarkers++
        if (plan.supports(i/24)) supportedSpeechMarkers++
      }
    }
    heard = cursor.heard
    played += span.written
    count++
    if (heard < first + span.written) lateMs += (first + span.written - heard)/24
  }
  need(heard === pcm.length && played === pcm.length && !open && !byteErrors)
  if (control) {
    const watermark = heard
    receiver.control({ ...receiver.scope, type:'part_end', totalSamples:heard })
    receiver.invalidate()
    mustReject(receiver,firstPart)
    rejectedLateFrames++
    send('stop')
    quantum.fill(0)
    need(!output.process([],buffers) && quantum.every(value => value === 0))
    need(clock.at(device.currentFrame+quantum.length*2).heard === watermark)
    verifiedEndStops++
  }
  need(firstContent !== null && firstMs !== null)
  const silenceAdjusted = onset - firstContent/24
  need(Math.abs(silenceAdjusted - firstMs) <= 0.01 || underruns>0)
  return { dropped, repeated, byteErrors, count, rejectedDuplicates, rejectedLateFrames, verifiedEndStops,
    speechMarkers, supportedSpeechMarkers, arrivingContacts, arrivingReleases, passedContacts, transientContacts, onsetMs:onset, contentMs:firstContent/24, extraMs: silenceAdjusted, highestBacklog, totalInput:source.length, lateMs, supportedWindows, silentWindows, compilerMs, plan: plan.snapshot(Math.ceil(fullMs)), firstMs, underruns, renderMs, degradedMs: plan.degradedMs(fullMs) }
}

function localApproved() {
  const capture = JSON.parse(readFileSync(process.env.STOCK_BANK, 'utf8'))
  const manifest = readFileSync(process.env.STOCK_DIGESTS)
  need(createHash('sha256').update(manifest).digest('hex') === '34145ebfa413b8219dd4420f7b5ff0ca4d1aaf27c0564abbc7c138d070e9080f')
  const approved = JSON.parse(manifest)
  const lines = readFileSync(process.env.STOCK_LINES,'utf8').trim().split(/\r?\n/u)
  need(lines.length === 12 && capture.items.length === 36 && approved.items.length === 36 && capture.failedCount === 0)
  return { capture, approved, lines }
}

function readBank() {
  need(fstatSync(0).isFIFO() || fstatSync(0).isSocket())
  const bytes = readFileSync(0)
  need(bytes.length > 0 && bytes.length < 64*1024*1024)
  const rows = JSON.parse(bytes.toString('utf8'))
  need(Array.isArray(rows) && rows.length === 36)
  bytes.fill(0)
  const inputs = new Set()
  const profiles = [0,0,0]
  for (const row of rows) {
    need(Number.isInteger(row.group) && row.group >= 0 && row.group < 3)
    profiles[row.group]++
    need(!inputs.has(row.digest))
    inputs.add(row.digest)
    const wave = Buffer.from(row.validated, 'base64')
    const native = Buffer.from(row.native,'base64')
    need(native.readUInt32LE(24) === 24000)
    need(createHash('sha256').update(native).digest('hex') === row.rateDigest)
    need(wave.readUInt32LE(24) === 16000)
    need(createHash('sha256').update(wave).digest('hex') === row.digest)
  }
  need(profiles.every(count => count === 12) && new Set(rows.map(row => row.text)).size === 12)
  return { capture:{ items:rows }, approved:{items:[]}, lines:rows.map(row => row.text) }
}

async function main() {
  guard()
  const piped = process.env.VOICE_MINI_LICENSED_STDIN === 'true'
  const noMedia = process.argv.includes('--emulated-clock')
  if (noMedia) {
    const sampleCounters = new Float32Array(24005)
    sampleCounters[160] = 1
    const cue = { atMs:80, kind:'contact', shape:'mbp' }
    const reference = { status:'aligned',events:[cue,{...cue,atMs:160},{...cue,shape:'fv',atMs:330}] }
    const trial = compareEvents(reference,{events:[{...cue,atMs:120},{...cue,shape:'fv',atMs:411}]},'contact')
    need(trial.matched===1 && trial.total===3 && trial.near===1 && trial.extra===1)
    const protectedTimeline = { schema:2,status:'aligned',confidence:0,durationMs:500,events:[
      {kind:'rest',atMs:0,shape:'closed',blendMs:0},
      {kind:'contact',atMs:100,shape:'mbp',blendMs:10,soundFromMs:150,soundToMs:230},
      {kind:'release',atMs:210,shape:'slight',blendMs:40,soundFromMs:150,soundToMs:230},
      {kind:'contact',atMs:260,shape:'mbp',blendMs:20,soundFromMs:310,soundToMs:380},
      {kind:'rest',atMs:380,shape:'closed',blendMs:0},
    ] }
    const proof = new ConflictProof()
    proof.add(sampleCounters,24000,protectedTimeline,protectedTimeline)
    need(proof.toJSON().visibleBothAndRapid===1)
    const interrupted = stopProbe(sampleCounters)
    const results = []
    const checker = prefixCompiler()
    const noEnergy = checker({pcm:new Float32Array(24000),text:'Pause. ',offsetMs:0,final:false},dict,rolling.analyzeWindow)
    need(noEnergy === null)
    // An arbitrary unsigned device counter exercises the open-boundary branch.
    for (let i = 0; i < sampleCounters.length; i++) sampleCounters[i] = i%127 / 128
    const input = {pcm:sampleCounters, text:'A synthetic counter. ',offsetMs:0,final:false}
    const initial = checker(input,dict,rolling.analyzeWindow)
    const continuation = checker({...input,offsetMs:100},dict,rolling.analyzeWindow)
    need([initial,continuation].every(update => !update || update.confidence < speech.SPEECH_SHAPES_CONF_THRESHOLD))
    sampleCounters.fill(0)
    sampleCounters[160] = 1
    for (const mode of ['paced','jitter','burst','stall','early']) {
      const run = simulate(sampleCounters, 'Synthetic fixture only.', 0, mode,process.argv.includes('--probe'))
      results.push({ mode, count:run.count, frames: run.totalInput, dropped:run.dropped,
        repeated:run.repeated, rejectedDuplicates:run.rejectedDuplicates, rejectedLateFrames:run.rejectedLateFrames, verifiedEndStops:run.verifiedEndStops, duplicatePower:run.byteErrors, underruns:run.underruns, firstMs:run.firstMs })
    }
    guard()
    process.stdout.write(JSON.stringify({ schema:2, synthetic:true, interrupted, results })+'\n')
    return
  }
  need(!process.env.VOICE_MINI_SOURCE_ONLY)
  const stock = piped ? readBank() : localApproved()
  const { capture, approved, lines } = stock
  const seen = new Set()
  const results = grid.map(() => [])
  const streaming = []
  const stops = []
  const warm = []
  const anchors = new AnchorProbe()
  const conflicts = new ConflictProof()
  const priors = [.05,.1,.2,.25,.375,.5,.6,.75,1].map(weight => ({ weight, recovered: 0, controlsAligned: 0, boundaryDriftOver20: 0, protected: 0 }))
  const run = process.argv.includes('--stream')
  const probe = process.argv.includes('--probe')
  const paired = process.argv.includes('--paired')
  const controls = process.argv.includes('--mismatch')
  need(!paired || (piped && !probe && controls))
  need(!controls || piped)
  const alternatives = [...new Set(lines)]
  const first = Number(process.env.VOICE_FIRST ?? 0)
  if (process.argv.includes('--push-bank')) {
    need(!piped && process.env.VOICE_TRANSIENT_PIPE === 'approved-local-session' && process.stdout.isTTY === undefined
      && (fstatSync(3).isFIFO() || fstatSync(3).isSocket()))
    const rows = []
    for (const row of capture.items) {
      if (seen.size % 6 === 0) guard()
      const id = row.voice + '-' + String(row.lineIndex + 1).padStart(2,'0')
      const label = approved.items.find(entry => entry.id === id)
      need(label && !seen.has(id) && row.text === lines[row.lineIndex])
      seen.add(id)
      const bytes = Buffer.from(row.base64,'base64')
      const wav = decode(bytes)
      const at = wav.indexOf('data')
      need(at > 0)
      wav.writeUInt32LE(wav.length-8,4)
      wav.writeUInt32LE(wav.length-at-8,at+4)
      need(createHash('sha256').update(wav).digest('hex')===label.sha256)
      const native = decode(bytes, 24000)
      const group = capture.voices.indexOf(row.voice)
      need(group >= 0 && group < 3)
      rows.push({
        group, lineIndex: rows.length, text:row.text,
        validated:wav.toString('base64'), native:native.toString('base64'),
        digest:label.sha256, rateDigest:createHash('sha256').update(native).digest('hex'),
      })
    }
    guard()
    // Descriptor three must be a dedicated pipe/socket supplied by the QA
    // operator. This branch refuses regular files and terminal destinations.
    need(rows.length === 36 && seen.size === 36)
    const payload = Buffer.from(JSON.stringify(rows))
    let sent = 0
    while (sent < payload.length) sent += writeSync(3, payload, sent, payload.length-sent)
    payload.fill(0)
    return
  }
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
    const id = piped ? seen.size + 1 : row.voice + '-' + String(row.lineIndex + 1).padStart(2,'0')
    need(!seen.has(id) && row.text === lines[row.lineIndex])
    seen.add(id)
    const verified = piped ? Buffer.from(row.validated,'base64') : null
    const pcm = piped ? samples(verified,verified.indexOf('data')) : pcmFor(row, approved.items.find(entry => entry.id === id))
    const started = performance.now()
    const full = speech.buildArticulationPlan(row.text, pcm, 16_000, dict, { humanDetail: true })
    warm.push(performance.now() - started)
    if (!piped && process.argv.includes('--anchors')) anchors.run(pcm,row.text,lines,dict)
    if (!piped && process.argv.includes('--duration-prior') && full.status !== 'aligned') {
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
      const numericDigest = piped ? row.digest : approved.items.find(entry=>entry.id===id).sha256
      conflicts.add(pcm,16000,referencePlan,full,numericDigest)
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
    // Convert only after the source passes its pinned native-rate verification.
    const native = piped ? Buffer.from(row.native,'base64') : decode(Buffer.from(row.base64, 'base64'), 24_000)
    const at = native.indexOf('data')
    need(at > 0 && native.readUInt32LE(24) === 24_000)
    const converted = samples(native, at)
    stops.push(stopProbe(converted))
    const baseline = speech.buildArticulationPlan(row.text, converted, 24_000, dict, { humanDetail: true })
    const scenarios = [[-100,'paced'],[0,'paced'],[300,'paced'],[null,'paced'],
      [0,'jitter'],[0,'burst'],[0,'stall'],[0,'early']]
    if (controls) scenarios.push([0,'wrong'])
    const compilers = paired ? [false,true] : [probe]
    for (const [delay, mode] of scenarios) {
      if (mode === 'paced' && delay === -100) guard()
      if (subset && (mode !== 'paced' || delay !== 0)) continue
      const script = mode === 'wrong' ? alternatives[(alternatives.indexOf(row.text)+1)%alternatives.length] : row.text
      if (mode === 'wrong') need(script && script !== row.text)
      for (const track of compilers) {
        const play = simulate(converted, script, delay, mode, track)
        const rowScore = score(play.plan, converted, 24_000, 60)
        const contacts = compareEvents(baseline,play.plan,'contact')
        const releases = compareEvents(baseline,play.plan,'release')
        streaming.push({
          method: track ? 'prefix':'live',
          group: piped ? row.group : capture.voices.indexOf(row.voice),
          ...rowScore, delay, mode, firstMs:play.firstMs, underruns:play.underruns,
          byteErrors: play.byteErrors, totalInput:play.totalInput, count:play.count, extraMs:play.extraMs,
          supportedWindows: play.supportedWindows, silentWindows: play.silentWindows, compilerMs: play.compilerMs,
          dropped: play.dropped, duplicated: play.repeated,
          degradedMs: Math.round(play.degradedMs), heardMs: Math.round(converted.length / 24),
          reference:contacts.total, matched:contacts.matched, near:contacts.near, releases:contacts.followed,
          plannedOnUnsupported:baseline.status === 'aligned' ? 0 : contacts.extra,
          planContactMisses:contacts.total-contacts.matched, onsetMs:play.onsetMs, contentMs:play.contentMs,
          zeroPlanHits:Number(contacts.total>0 && !contacts.matched),
          contactSignedMs:contacts.delay, contactErrorMs:contacts.absolute,
          releaseCount:releases.total, releaseHits:releases.matched, releaseNear:releases.near,
          releaseSignedMs:releases.delay, releaseErrorMs:releases.absolute, releaseExtras:releases.extra,
          rejectedDuplicates:play.rejectedDuplicates, rejectedLateFrames:play.rejectedLateFrames, verifiedEndStops:play.verifiedEndStops,
          speechMarkers:play.speechMarkers, supportedSpeechMarkers:play.supportedSpeechMarkers,
          arrivingContacts:play.arrivingContacts, arrivingReleases:play.arrivingReleases,
          passedContacts:play.passedContacts, transientContacts:play.transientContacts,
          unmatched:contacts.extra, baselineAligned: baseline.status === 'aligned' ? 1 : 0,
        })
      }
    }
  }
  guard()
  const stats = (rows) => Object.fromEntries([
    'dropped','duplicated','underruns','degradedMs','heardMs','matched','unmatched','reference','baselineAligned','supportedWindows','silentWindows','totalInput','byteErrors','count',
    'contactSignedMs','contactErrorMs','releaseCount','releaseHits','releaseNear','releaseSignedMs','releaseErrorMs','releaseExtras',
    'near','releases','plannedOnUnsupported','planContactMisses','zeroPlanHits','speechMarkers','supportedSpeechMarkers','arrivingContacts','arrivingReleases',
    'passedContacts','transientContacts','rejectedDuplicates','rejectedLateFrames','verifiedEndStops',
  ].map(key => [key,rows.reduce((n,r) => n+r[key],0)]))
  const percentile = (array, p) => array.toSorted((a,b) => a-b)[Math.max(0,Math.ceil(array.length*p)-1)]
  process.stdout.write(JSON.stringify({
    recordings: seen.size, fallback: seen.size-results[0].length,
    scope:'compiled timing and virtual-device worklet; renderer and hardware excluded',
    measurement: { timestampUtc:new Date(clockStart).toISOString(), monotonicElapsedMs:Math.round(performance.now()-taskOrigin),
      timeOrigin:'performance.now',deviceHz:24000,deviceQuantum:128,headphoneDelayMeasured:false,
      liveVoiceApproved:false,connectedTurns:0,castPixelReplays:0,licensedLines:12,voices:3 },
    provisional: 'plan-only', timingMs: { cold: warm[0], p50: percentile(warm.slice(1),.5), p95: percentile(warm.slice(1),.95), worst: Math.max(...warm.slice(1)) },
    priors, layers, margin, anchors, conflicts,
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
    streaming: streaming.length ? { candidate:paired ? 'paired' : probe ? 'open prefix, overlap prior' : 'production window',
      cases: streaming.length, firstP95Ms: percentile(streaming.map(row => row.firstMs),.95),
      ...stats(streaming),
      cancellation: Object.fromEntries(['cuts','latePackets','lateEnds','verifiedWatermarks'].map(key =>
        [key,stops.reduce((sum,row)=>sum+row[key],0)])),
      deviceCounters: {
        detectorDbFS:-45, detectorHopMs:10, detectorWindowMs:40, pacedBufferMs:80, stallDurationMs:250,
        jitterMs:[0,40,-40,20,0,-30,30], firstContentMinimumAmplitude:.0057,
        baselineContactComparisonMs:80, nearContactComparisonMs:40, checkedDelayedTextAtMs:[-100,0,300,null],
        acousticWitnessesVerified:false, speechLabelsIndependentlyVerified:false,
      },
      normalized: {
        source: '24k verified stock PCM',
        observedDevice: false,
        provider: false,
        forcedControlOnly: true,
      },
      stockProfiles: [0,1,2].map(group => {
        const rows = streaming.filter(row=>row.group===group && row.mode==='paced' && row.delay===0 && row.method===(probe?'prefix':'live'))
        return { group, cases:rows.length,...stats(rows) }
      }),
      scenarios: [...new Set(streaming.map(row => row.method+'/'+row.mode + '/' + row.delay))].map(key => {
        const rows = streaming.filter(row => row.method+'/'+row.mode + '/' + row.delay === key)
        return { key, cases:rows.length, ...stats(rows),
          firstMeanMs:rows.reduce((n,r) => n+r.firstMs,0)/rows.length,
          overloadCases:rows.filter(row=>row.extraMs>150).length,
          contentLocalP50Ms:percentile(rows.map(row=>row.extraMs),.5),
          contentLocalWorstMs:Math.max(...rows.map(row=>row.extraMs)),
          contentP50Ms:percentile(rows.map(row=>row.onsetMs),.5),
          contentP95Ms:percentile(rows.map(row=>row.onsetMs),.95),
          contentWorstMs:Math.max(...rows.map(row=>row.onsetMs)),
          firstP50Ms:percentile(rows.map(row=>row.firstMs),.5),
          audibleLocalP95Ms:percentile(rows.map(row=>row.extraMs),.95), p95Ms: percentile(rows.map(r => r.firstMs),.95), maxWorkerComputeMs: Math.max(...rows.map(r => r.compilerMs)), worstMs: Math.max(...rows.map(r=>r.firstMs)) }
      }) } : null,
  }) + '\n')
}
try { await main() } catch (failure) {
  const failureAt = failure.stack?.match(/replay\.mjs:(\d+)/u)?.[1]
  if (failureAt) process.stderr.write('Offline replay check at line ' + failureAt + '\n')
   process.stderr.write('Offline replay held: verify pinned stock access and resource floors.\n'); process.exitCode = 1 }
