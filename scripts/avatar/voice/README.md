# Offline voice checks

The stock replay uses the call's ordinary controller, sentence queue and player. A caller must explicitly inject a simulated microphone and speech port. The prepared experiment and simulated PCM path are independent. With both omitted the original reply lead applies. `browserVoiceEnv(getPace?)` looks up the current pace immediately before each prepared item starts. It reads media time for articulation, including when the speed changes.

`offlineStream` selects the local PCM path. The recording adapter decodes the existing response blob outside the rolling compiler and delivers a paced mono 24 kHz PCM16 sequence. It sends the first four packets normally, then simulates server bursts with lookahead for a gesture. Set `offlineBurst: 1` for uniform 20 ms delivery, or supply `offlineSource` to bypass recorded speech and feed an asynchronous source directly. The player receives no duration forecast. Keep the same-origin worklet at `/avatar-stream/pcm.js`, compile the module worker relative to the player and serve the local CMU dictionary. No microphone, provider session, WebSocket, grant endpoint or service credentials are needed for the following checks.

## Run inside the isolated Studio checkout

Use the pinned Node runtime and observe the workspace slot and resource rules. Recheck free disk and swap before and between runs.

```sh
node scripts/avatar/voice/suite.mjs
```

- The check runner uses the actual state machine and a deterministic environment. It compares reply and handoff timing with simulated readiness at 50, 300 and 800 ms. It also checks capture-to-transcript, cancellation, timing revisions, missing text, wire controls, replay protection, scope, accounting, tool authorization, idempotency, and interrupted history.
- The browser-player runner uses the standard browser player and a controlled decoder and worker. It checks on-time, duplicate, late and superseded results, a paused media clock, rates and stale callbacks.
- The player runner runs the production streaming player and actual worklet code against a virtual output device, including 30 interruption trials, starvation and an uneven tail. The measurements stop at the local processing boundary. Hardware output latency and actual painted pixels require separate review.
- `lib/avatar-stream/rehearsal.ts` contains an isolated service double. The two supported input modes are hold and hands-free. The host supplies synthetic input and drives commit explicitly. Session and turn limits, authorization, usage and Director tests exercise only that in-process double. The normal browser controller remains push-to-talk. No production service route or provider transport is enabled here.

## Numerical timing

The authorized custodian supplies three local inputs via the process environment, `STOCK_BANK`, `STOCK_LINES` and `STOCK_DIGESTS`. The runner refuses altered native PCM digests or unapproved numerical baselines. It decodes in memory through a single local ffmpeg process per input, allowing only pipes. It prints aggregate counts, percentages and timing. Do not print the environment or attach any fixture bytes. The memory-only transcription buffer and acoustic analysis history expire with their playback generation.

```sh
node scripts/avatar/voice/replay.mjs --duration-prior --anchors
node scripts/avatar/voice/replay.mjs --stream
```

The duration experiment compares the original display policy, a lead-preserving release policy and a protected-window fit at 24, 30 and 60 Hz. A duration-prior sweep also compares mismatched controls and contact drift. None of those sweeps promotes a failed sentence or changes the confidence threshold. `--stream` replays early, on-time, delayed, absent, jittered, burst and stalled packet schedules plus an initial-lookahead scenario. Source time freezes in a gap. A numerical match is a same-shaped planned contact within 80 ms of the full-sentence reference on the same 24 kHz samples, counted once. Silent windows, unsupported runs, missing text and held reviews must remain visible. The plan diagnostic does not replace the historical scorer, an independent listener, a browser render or an observed device run.

Streaming remains experimental. Disable streaming and start a new call for the standard path. Set ready playback off to restore the normal lead. All service doubles can be omitted independently.

## Rejected and competing policies

The aggregate runner keeps the unmodified reference alignment and a separate density diagnostic. The protected-window fit may spend unused anticipation when an immediately following contact would hide the release. It never delays that contact beyond its aligned onset. The retain-lead arm changes release blends only. A dense case is still a defect if the required contact or opening is absent on the sampled display. The two policies preserve the same contact and release counts. With the original 1.3 confidence rule and original timing thresholds, the first comparison reduced observed gaps but increased rapid reversals.

The acoustic alternative searches for sustained low-level regions at speech-marked phrase breaks, aligns clauses separately and evaluates the worst clause at the fixed gate. The secondary probe uses the closest supported pause between two words in the unmodified path. Independent checks look for a closure followed by a burst. Director and hold controls do not provide time labels to the visual compiler. Every mismatch trial and unsupported boundary is retained in the aggregate result. No forced pronunciation map, fixture delay, threshold change or auxiliary agreement rule is used in the shipped V2 aligner.

A dense synthetic example uses an M closure from 200 to 250 ms, a slight opening through 290 ms and P closure from 290 to 360 ms. A visible return inside the second closure limits the slight hold to less than 110 ms even at zero anticipation. The 120 ms reversal and 180 ms slight opening limits cannot both hold on this sound sequence. Retaining the contacts and counting any reversal is the current policy. A timing review must decide whether a dense protected sequence warrants a future exception.

## Licensed numerical session

The two-host adapter must use an approved isolated session with core dumps disabled.
The source host authenticates all approved PCM hashes and paired stock lines before transmission.
It writes only to a dedicated FIFO or socket on inherited descriptor 3. The receiver
consumes a pipe and checks the native hashes again. No media, sub-item timestamps,
ambient input, machine names, paths or response text belong in the receipt.
A failed check or resource floor invalidates the affected replay.
The synthetic clock control can run independently with `--emulated-clock`.

The rolling study uses complete native recordings only in the sender. It gives
the same compiler a moving 320 ms history, the arrived forward buffer and the
arrived prefix, then models compiler latency using measured elapsed work. The
production worklet processes 128-device-frame quanta in a local JS realm at 24 kHz.
The harness compares each rendered sample to the next authorized input sample,
plus a separate source watermark check. The observed arrival time includes the
initial media buffer and packet schedule. Actual wall-clock startup, acoustic
output, jitter, module loading and raster fidelity require separate measurement.

## Prefix experiment

Keep the evaluator in the QA checkout. `--stream --mismatch --paired` expects a licensed
pipe with all 36 approved rows. Both arms use the same 320 ms history, text arrival
schedule, freeze horizon, quiet envelope, confidence cutoff, source clock and playback
worklet. The worker simulation accounts for each observed compiler duration before
letting an update change the plan. A frame budget overrun can cause an update to miss
its chance. This models the compute boundary only.

- `live` calls the shipped rolling compiler. `prefix` runs an experiment in
  `tracker.mjs`. It uses open phone boundaries for unfinished speech, checks
  agreement with its previous overlapping phones and admits an unfinished
  closure only after at least 20 ms of acoustic evidence. The normal worker
  has no import path to the experiment.
- Each recording is also tested against the next distinct approved stock
  text in input order. Track supported signal time and resulting contacts on
  that mismatch. A contact that happens to coincide with the full plan in a
  wrong-text row is a negative control.
- Check every scheduled output sample, plus a separate cut with queued samples.
  Count duplicate packet rejections, late packets, late part-end controls, and
  watermark preservation. The stop check observes the worklet boundary.
- `near` is the subset of one-use 80 ms contact matches within 40 ms. A
  `releases` count means a later release within 180 ms exists. It cannot
  establish release quality. `speechMarkers` uses 10 ms samples of 40 ms RMS
  windows at −45 dBFS. Each support decision is read at playout. Totals
  include quiet time in the separate degradation metric.
- A whole-sentence fallback has no confident reference. Keep its attempted
  contacts in `plannedOnUnsupported`. The added-buffer timer starts at the
  first packet. `contentP95Ms` includes the recording's leading quiet.
  `audibleLocalP95Ms` subtracts that leading interval.

## Fixed-grid conflict receipt

The native replay emits `conflicts` from the approved 16 kHz inputs. It retains the
shortest same-contact return, the shortest return with all three events supported
under both policies at 24, 30 and 60 Hz, and the shortest such return supported
by a local two-sided power excursion. The numerical scorer keeps its original
event-ownership rule. Print the pose sequence separately so that previous-side
blends are visible in the diagnosis. The absolute acoustic energy probe never
changes an alignment or an eligibility decision.

Each reference key is HMAC-SHA256 using the 32 approved digest bytes and the
ASCII string `a04-local-v1/firstStartMs/secondEndMs` with integer endpoints
inserted. The diagnostic receipt keeps only aggregate counts, reference keys
and timestamp grids. A listener must label audible events independently.

## Interruption and gate fixture

Run `node scripts/avatar/voice/cuts.mjs` as a single, low-priority guarded
source check. It writes one JSON object to standard output. No media inputs or
dictionary are required. Use the authorized Mini source flag only on that host.
The script exercises the real streaming player and worklet against an in-process
session double and an explicit virtual output queue.

Thirty distinct interruption positions cover onset, an in-word marker, a gesture
peak marker, the part ending and fully generated queued tails. The 48 kHz virtual
device uses integer counters. Each cut verifies one final heard sample mark,
bounded truncation, cancellation scope, late packet rejection, plan clearing,
idempotent tool review and caption safety. Preserve the stale watchdog callback
in the onset trial. Its manual invocation found a start-after-stop race.

The fixture varies queue depth and stop-message delay across the six trials per
stage. Local playback values include the modeled queue and the scheduled gain
ramp. The virtual signal and output clock provide no physical speaker reading,
onset detection, painted lip closure or hand-return measurement. Check periodic
mark spacing separately from final stop dispatch. The controls also exercise
grant binding and replay, ten turns, credit limits, mute recovery, verified
handoff, hidden-page cancellation, idle and absolute cutoff.
