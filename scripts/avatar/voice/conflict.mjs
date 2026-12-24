/** Aggregate QA only. Keep one shortest local witness for each definition.
 * Times are media times in ms. The signal probe has no text or alignment input.
 */
import { createHmac } from 'node:crypto'
import { local } from './load.mjs'

const speech = local('lib/avatar-speech-shapes.ts')
const grids = [24,30,60]
const round = n => Math.round(n*1000)/1000

// Independent of words, phone classes and the alignment path. Keep only
// time spans of local energy maxima with at least 6 dB both sides.
function energyEdges(pcm, rate) {
  const hop = Math.round(rate/200)
  const levels = []
  for (let start = 0; start + hop <= pcm.length; start += hop) {
    let power = 0
    for (let i=start; i<start+hop; i++) power += pcm[i]**2
    levels.push(10*Math.log10(1e-12+power/hop))
  }
  const marks = []
  for (let i=10;i<levels.length-10;i++) {
    const peak = levels[i]
    if (peak < -32 || peak < Math.max(...levels.slice(i-4,i+5))) continue
    let before = i-1
    let after = i+1
    while (before > i-10 && levels[before] > peak-6) before--
    while (after < i+10 && levels[after] > peak-6) after++
    if (levels[before] > peak-6 || levels[after] > peak-6 || after-before < 4) continue
    marks.push([(before+1)*5,i*5,after*5])
  }
  return marks
}

function islands(pcm, rate) {
  const hop = Math.round(rate/200)
  const active = []
  let start = null
  for (let first = 0; first + hop <= pcm.length; first += hop) {
    let energy = 0
    for (let j=first; j<first+hop; j++) energy += pcm[j]**2
    const loud = energy >= hop*10**-4.5
    if (loud && start === null) start = first
    if (!loud && start !== null) {
      if (first-start >= rate*.02) active.push([start*1000/rate,first*1000/rate])
      start = null
    }
  }
  return active
}

function triplets(plan) {
  const result = []
  for (const [index, middle] of plan.events.entries()) {
    if (middle.kind !== 'release') continue
    const left = plan.events[index-1]
    const right = plan.events[index+1]
    if (left?.kind !== 'contact' || right?.kind !== 'contact' || left.shape !== right.shape) continue
    if (left.soundToMs !== middle.soundToMs || left.soundFromMs !== middle.soundFromMs) continue
    if (right.soundFromMs <= left.soundToMs) continue
    result.push({left,middle,right})
  }
  return result
}

function trace(plan, sequence, fps) {
  const {left,middle,right} = sequence
  const after = plan.events[plan.events.indexOf(right)+1]
  const end = after?.atMs ?? plan.durationMs
  const firstFrame = Math.max(0,Math.floor((left.atMs-50)*fps/1000))
  const times = []
  const labels = []
  const attributed = []
  const indices = []
  const shown = [null,null,null]
  const cues = [left,middle,right]
  let rest = null
  let frame = firstFrame
  while (frame < Math.ceil(plan.durationMs*fps/1000)+1) {
    const at = frame/fps
    const ms = at*1000
    const point = speech.sampleArticulationPlan(plan,at)
    const shape = point.mouthMix >= .5 ? point.mouth : point.previousMouth
    if (ms >= end && shape === 'closed') { rest = round(ms); break }
    if (ms < end) {
      times.push(round(ms))
      labels.push(shape === left.shape ? 'A' : shape === middle.shape ? 'B' : shape === 'closed' ? '-' : '.')
      const active = plan.events.findLast(entry=>entry.atMs<=ms)
      const index = cues.indexOf(active)
      attributed.push(index>=0 && shape === active.shape ? String(index+1) : '-')
      indices.push(frame)
      for (let i=0; i<cues.length; i++) {
        const entry = cues[i]
        if (shown[i] !== null || ms < entry.atMs || ms >= (cues[i+1]?.atMs ?? end) || entry.shape !== shape) continue
        shown[i] = frame
      }
    }
    frame++
  }
  const [a,b,c] = shown
  const delta = a !== null && b !== null && c !== null ? c-b : null
  const hold = delta === null ? null : round(delta*1000/fps)
  return {
    fps, times, sequence:labels.join(''), scorerOwnership:attributed.join(''), firstFrames:shown,
    firstVisibleMs:shown.map(n=>n===null?null:round(n*1000/fps)), firstLaterClosedFrameMs:rest,
    openFrames:delta, openDurationMs:hold,
    lost:shown.filter(n=>n===null).length,
    rapid:delta!==null && delta*1000 < 120*fps,
  }
}

function policy(plan, sequence) {
  return {
    startMs:[sequence.left,sequence.middle,sequence.right].map(cue=>cue.atMs),
    blendMs:[sequence.left,sequence.middle,sequence.right].map(cue=>cue.blendMs),
    grids:grids.map(fps=>trace(plan,sequence,fps)),
  }
}

export class ConflictProof {
  rows = []

  add(pcm, rate, original, fitted, digest = '0'.repeat(64)) {
    const activity = energyEdges(pcm,rate)
    const regions = islands(pcm,rate)
    const baseline = triplets(original)
    for (const current of triplets(fitted)) {
      const {left,right} = current
      const reference = baseline.find(entry =>
        entry.left.soundFromMs === left.soundFromMs && entry.left.soundToMs === left.soundToMs &&
        entry.right.soundFromMs === right.soundFromMs && entry.right.soundToMs === right.soundToMs)
      if (!reference) continue
      const distinct = regions.filter(([on,off]) => on >= left.soundToMs-20 && off <= right.soundFromMs+20 &&
        Math.min(off,right.soundFromMs)-Math.max(on,left.soundToMs) >= 20)
      const localPeaks = activity.filter(([on,peak,off]) =>
        peak >= left.soundToMs && peak < right.soundFromMs &&
        on >= left.soundToMs-20 && off <= right.soundFromMs+20)
      const fixed = policy(fitted,current)
      const old = policy(original,reference)
      const span = right.soundFromMs-left.soundToMs
      this.rows.push({
        referenceKey:createHmac('sha256',Buffer.from(digest,'hex'))
          .update('a04-local-v1/'+left.soundFromMs+'/'+right.soundToMs).digest('hex'),
        durationMs:span, contactBoundsMs:[left.soundFromMs,left.soundToMs,right.soundFromMs,right.soundToMs],
        activityWindowsMs:distinct, localPowerEdgesMs:localPeaks, original:old, protected:fixed,
        reversalAll:fixed.grids.every(grid=>grid.rapid),
        bothVisible:fixed.grids.every(grid=>!grid.lost) && old.grids.every(grid=>!grid.lost),
      })
    }
  }

  toJSON() {
    const rows = this.rows.toSorted((a,b) => a.durationMs-b.durationMs)
    const strict = rows.filter(row=>row.durationMs<120)
    const visible = strict.filter(row=>row.bothVisible && row.reversalAll)
    const energetic = visible.filter(row=>row.activityWindowsMs.length)
    const edged = visible.filter(row=>row.localPowerEdgesMs.length)
    const score = key => grids.map((fps,i) => ({
      fps, examples:rows.length,
      missed:rows.reduce((n,row)=>n+row[key].grids[i].lost,0),
      reversals:rows.filter(row=>row[key].grids[i].rapid).length,
    }))
    return {
      timingOrigin:'media_ms', pixelsMeasured:false, independentListener:false,
      activityDbFS:-45, hopMs:5, minimumIslandMs:20,
      localPower:{peakDbFs:-32, prominenceDb:6, searchRadiusMs:50, peakRadiusMs:20,
        minimumSpanMs:20, matchSlopMs:20, witnessed:edged.length, shortest:edged[0]},
      witnessKey:'HMAC-SHA256(key=approved native PCM digest bytes, message=a04-local-v1/firstStartMs/secondEndMs)',
      fixedRapidMs:120, cases:rows.length, under120:strict.length, visibleBothAndRapid:visible.length,
      visibleWithSignalIsland:energetic.length, shortest:rows[0], shortestVisible:visible[0],
      shortestSupported:energetic[0], original:score('original'), protected:score('protected'),
    }
  }
}
