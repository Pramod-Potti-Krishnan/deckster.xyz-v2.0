// Pure zero-I/O strip for OWNER-G CA2-228 G-N1 (Companion Voice Profile) + G-N2 (Utterance Timing Signal) (default-OFF).
// Restores every modified file byte-for-byte to origin/uat base e7ceb00e1285000356c3e488c740e3697de2d9fb.

export const STUDIO_VOICE_PROFILE_TIMING_BASE_COMMIT = 'e7ceb00e1285000356c3e488c740e3697de2d9fb'

export const STUDIO_VOICE_PROFILE_TIMING_FLAGS = [
  'NEXT_PUBLIC_STUDIO_VOICE_PRESENTER_PROFILE_ENABLED',
  'NEXT_PUBLIC_STUDIO_VOICE_TIMING_SIGNAL_ENABLED',
]

export const STUDIO_VOICE_PROFILE_TIMING_ENV_BLOCK = [
  '# STUDIO VOICE PRESENTER PROFILE & UTTERANCE TIMING SIGNAL (OWNER-G, CA2-228 G-N1 / G-N2). Both client flags take the exact string "true" and default OFF.',
  '# Off: /api/studio/voice/speak request body, voice-call UI, and audio playback remain 100% identical to baseline.',
  '# On: NEXT_PUBLIC_STUDIO_VOICE_PRESENTER_PROFILE_ENABLED enables explicit companion voice selection (ava, andrew, alloy) with voice-keyed TTS caching; NEXT_PUBLIC_STUDIO_VOICE_TIMING_SIGNAL_ENABLED extracts a 10 ms RMS amplitude envelope anchored to HTMLAudioElement.currentTime and publishes UtteranceTimingSignal for F-N2 lip-sync consumers.',
  'NEXT_PUBLIC_STUDIO_VOICE_PRESENTER_PROFILE_ENABLED="false"',
  'NEXT_PUBLIC_STUDIO_VOICE_TIMING_SIGNAL_ENABLED="false"',
  '',
].join('\n')

export const STUDIO_VOICE_PROFILE_TIMING_REGISTRY_LINES = [
  "  ...(await import('./studio-voice-profile-timing-strip.mjs')).STUDIO_VOICE_PROFILE_TIMING_SCOPE_FILES, // LATER-CHANGE: OWNER-G, CA2-228 G-N1 companion voice profile selection and G-N2 utterance timing signal (NEXT_PUBLIC_STUDIO_VOICE_PRESENTER_PROFILE_ENABLED / NEXT_PUBLIC_STUDIO_VOICE_TIMING_SIGNAL_ENABLED)",
  "  (await import('./studio-voice-profile-timing-strip.mjs')).STUDIO_VOICE_PROFILE_TIMING_ENV_BLOCK, // LATER-CHANGE: OWNER-G, CA2-228 G-N1 companion voice profile selection and G-N2 utterance timing signal (NEXT_PUBLIC_STUDIO_VOICE_PRESENTER_PROFILE_ENABLED / NEXT_PUBLIC_STUDIO_VOICE_TIMING_SIGNAL_ENABLED)",
  "  (await import('./studio-voice-profile-timing-strip.mjs')).stripStudioVoiceProfileTiming, // LATER-CHANGE: OWNER-G, CA2-228 G-N1 companion voice profile selection and G-N2 utterance timing signal (NEXT_PUBLIC_STUDIO_VOICE_PRESENTER_PROFILE_ENABLED / NEXT_PUBLIC_STUDIO_VOICE_TIMING_SIGNAL_ENABLED)",
]

export const STUDIO_VOICE_PROFILE_TIMING_SCOPE_FILES = [
  '.env.example',
  'components/builder/voice-call/voice-call-stage.tsx',
  'hooks/use-studio-voice-call.ts',
  'lib/studio-voice-call-browser.ts',
  'lib/studio-voice-call-controller.ts',
  'lib/studio-voice-call-router.ts',
  'lib/studio-voice-presenter-profile.ts',
  'lib/studio-voice-timing.ts',
  'scripts/studio-later-changes.mjs',
  'scripts/studio-voice-profile-timing-strip.mjs',
  'scripts/test-studio-voice-profile-timing.mjs',
]

export const STUDIO_VOICE_PROFILE_TIMING_REVERSE_HUNKS = {
  'lib/studio-voice-call-router.ts': [
    [
      "  speak(text: string, opts?: { signal?: AbortSignal; voice?: string }): Promise<{ audio: Blob; costUsd: number | null }> // VOICE-PRESENTER-PROFILE\n",
      "  speak(text: string, opts?: { signal?: AbortSignal }): Promise<{ audio: Blob; costUsd: number | null }>\n",
    ],
    [
      "          method: 'POST', body: JSON.stringify(typeof opts?.voice === 'string' && opts.voice ? { text, label: VOICE_ROUTER_LABELS.tts, voice: opts.voice } : { text, label: VOICE_ROUTER_LABELS.tts }), headers: { 'Content-Type': 'application/json' }, signal: opts?.signal, credentials: 'same-origin', // VOICE-PRESENTER-PROFILE\n",
      "          method: 'POST', body: JSON.stringify({ text, label: VOICE_ROUTER_LABELS.tts }), headers: { 'Content-Type': 'application/json' }, signal: opts?.signal, credentials: 'same-origin',\n",
    ],
  ],
  'lib/studio-voice-call-controller.ts': [
    [
      "import { voiceTtsCacheKey } from '@/lib/studio-voice-presenter-profile' // VOICE-PRESENTER-PROFILE\nimport type { UtteranceTimingSignal } from '@/lib/studio-voice-timing' // VOICE-TIMING-SIGNAL\n",
      '',
    ],
    [
      "  /** Current utterance timing/amplitude signal when NEXT_PUBLIC_STUDIO_VOICE_TIMING_SIGNAL_ENABLED is on. */ // VOICE-TIMING-SIGNAL\n  timingSignal?(): UtteranceTimingSignal | null // VOICE-TIMING-SIGNAL\n",
      '',
    ],
    [
      "  /** Selected stock voice id when NEXT_PUBLIC_STUDIO_VOICE_PRESENTER_PROFILE_ENABLED is on. */ // VOICE-PRESENTER-PROFILE\n  getVoiceId?: () => string | undefined // VOICE-PRESENTER-PROFILE\n",
      '',
    ],
    [
      "  private readonly getVoiceId?: () => string | undefined // VOICE-PRESENTER-PROFILE\n",
      '',
    ],
    [
      "    this.getVoiceId = options.getVoiceId // VOICE-PRESENTER-PROFILE\n",
      '',
    ],
    [
      "\n  /** Current utterance timing signal while speaking, or null when idle or flag off. */ // VOICE-TIMING-SIGNAL\n  getTimingSignal = (): UtteranceTimingSignal | null => (this.speakingNow && this.player.timingSignal ? this.player.timingSignal() : null) // VOICE-TIMING-SIGNAL\n",
      '',
    ],
    [
      [
        '    const voice = this.getVoiceId?.() // VOICE-PRESENTER-PROFILE',
        '    const cacheKey = voiceTtsCacheKey(text, voice) // VOICE-PRESENTER-PROFILE',
        "    const cached = kind === 'filler' ? this.fillerCache.get(cacheKey) : undefined // VOICE-PRESENTER-PROFILE",
        '    const ctl = (this.speechCtl ??= new AbortController())',
        '    const speakOpts = voice ? { signal: ctl.signal, voice } : { signal: ctl.signal } // VOICE-PRESENTER-PROFILE',
        '    const audio = cached ? Promise.resolve<Blob | null>(cached) : this.port.speak(text, speakOpts).then(spoken => { // VOICE-PRESENTER-PROFILE',
        '      this.meter.add(spoken.costUsd)',
        "      if (kind === 'filler') this.fillerCache.set(cacheKey, spoken.audio) // VOICE-PRESENTER-PROFILE",
        '',
      ].join('\n'),
      [
        "    const cached = kind === 'filler' ? this.fillerCache.get(text) : undefined",
        '    const ctl = (this.speechCtl ??= new AbortController())',
        '    const audio = cached ? Promise.resolve<Blob | null>(cached) : this.port.speak(text, { signal: ctl.signal }).then(spoken => {',
        '      this.meter.add(spoken.costUsd)',
        "      if (kind === 'filler') this.fillerCache.set(text, spoken.audio)",
        '',
      ].join('\n'),
    ],
    [
      "        const phrase = pickFiller('calm', { turn: awaiting.turn, last: this.lastFiller, isCached: p => this.fillerCache.has(voiceTtsCacheKey(p, this.getVoiceId?.())) }) // VOICE-PRESENTER-PROFILE\n",
      "        const phrase = pickFiller('calm', { turn: awaiting.turn, last: this.lastFiller, isCached: p => this.fillerCache.has(p) })\n",
    ],
  ],
  'lib/studio-voice-call-browser.ts': [
    [
      "import { DEFAULT_TIMING_SAMPLE_INTERVAL_MS, STUDIO_VOICE_TIMING_SIGNAL_ENABLED, createUtteranceTimingSignal, extractAmplitudeEnvelope, mixChannelsToMono, publishUtteranceTimingSignal, type UtteranceTimingSignal } from '@/lib/studio-voice-timing' // VOICE-TIMING-SIGNAL\n",
      '',
    ],
    [
      [
        '  let timingSignalState: UtteranceTimingSignal | null = null // VOICE-TIMING-SIGNAL',
        '  let timingActive = false // VOICE-TIMING-SIGNAL',
        '  let timingPlayToken = 0 // VOICE-TIMING-SIGNAL',
        '  let timingUtteranceSeq = 0 // VOICE-TIMING-SIGNAL',
        '  const readLevel = () => { if (!analyser || !bytes) return 0; analyser.getByteTimeDomainData(bytes as Uint8Array<ArrayBuffer>); return rmsByteTimeDomain(bytes) } // VOICE-TIMING-SIGNAL',
        '  const clearTimingSignal = () => { if (!STUDIO_VOICE_TIMING_SIGNAL_ENABLED) return; timingPlayToken++; timingActive = false; if (timingSignalState) { timingSignalState = null; publishUtteranceTimingSignal(null) } } // VOICE-TIMING-SIGNAL',
        '  const startTimingSignal = (blob: Blob, el: HTMLAudioElement) => { // VOICE-TIMING-SIGNAL',
        '    if (!STUDIO_VOICE_TIMING_SIGNAL_ENABLED) return // VOICE-TIMING-SIGNAL',
        '    const token = ++timingPlayToken // VOICE-TIMING-SIGNAL',
        '    const utteranceId = `utt-${++timingUtteranceSeq}` // VOICE-TIMING-SIGNAL',
        '    timingActive = false // VOICE-TIMING-SIGNAL',
        '    const readAudioTimeMs = () => (Number.isFinite(el.currentTime) && el.currentTime >= 0 ? el.currentTime * 1000 : 0) // VOICE-TIMING-SIGNAL',
        '    const isSignalActive = () => timingActive && timingPlayToken === token // VOICE-TIMING-SIGNAL',
        '    timingSignalState = createUtteranceTimingSignal({ utteranceId, frames: [], durationMs: 0, sampleIntervalMs: DEFAULT_TIMING_SAMPLE_INTERVAL_MS, getAudioTimeMs: readAudioTimeMs, fallbackLevel: readLevel, isActive: isSignalActive }) // VOICE-TIMING-SIGNAL',
        '    const decode = async () => { // VOICE-TIMING-SIGNAL',
        '      const Ctx = audioContextCtor() // VOICE-TIMING-SIGNAL',
        '      const decoder = audioContext ?? (Ctx ? new Ctx() : null) // VOICE-TIMING-SIGNAL',
        "      if (!decoder || typeof blob.arrayBuffer !== 'function') return // VOICE-TIMING-SIGNAL",
        '      try { // VOICE-TIMING-SIGNAL',
        '        const ab = await blob.arrayBuffer() // VOICE-TIMING-SIGNAL',
        '        if (token !== timingPlayToken) return // VOICE-TIMING-SIGNAL',
        '        const decoded = await decoder.decodeAudioData(ab.slice(0)) // VOICE-TIMING-SIGNAL',
        '        if (token !== timingPlayToken) return // VOICE-TIMING-SIGNAL',
        '        const channels: Float32Array[] = [] // VOICE-TIMING-SIGNAL',
        '        for (let i = 0; i < decoded.numberOfChannels; i++) channels.push(decoded.getChannelData(i)) // VOICE-TIMING-SIGNAL',
        '        const env = extractAmplitudeEnvelope(mixChannelsToMono(channels), decoded.sampleRate, DEFAULT_TIMING_SAMPLE_INTERVAL_MS) // VOICE-TIMING-SIGNAL',
        '        if (token !== timingPlayToken) return // VOICE-TIMING-SIGNAL',
        '        timingSignalState = createUtteranceTimingSignal({ utteranceId, frames: env.frames, durationMs: env.durationMs, sampleIntervalMs: env.sampleIntervalMs, getAudioTimeMs: readAudioTimeMs, fallbackLevel: readLevel, isActive: isSignalActive }) // VOICE-TIMING-SIGNAL',
        '        if (timingActive) publishUtteranceTimingSignal(timingSignalState) // VOICE-TIMING-SIGNAL',
        '      } catch { /* best-effort decode; fallbackLevel remains active without stalling playback */ } finally { // VOICE-TIMING-SIGNAL',
        '        if (!audioContext) void decoder.close().catch(() => {}) // VOICE-TIMING-SIGNAL',
        '      } // VOICE-TIMING-SIGNAL',
        '    } // VOICE-TIMING-SIGNAL',
        '    void decode() // VOICE-TIMING-SIGNAL',
        '  } // VOICE-TIMING-SIGNAL',
        '',
      ].join('\n'),
      '',
    ],
    [
      [
        '      startTimingSignal(blob, el) // VOICE-TIMING-SIGNAL',
        '      const done = (fn: () => void) => () => { el.onplaying = el.onended = el.onerror = null; clearTimingSignal(); release(); fn() } // VOICE-TIMING-SIGNAL',
        '      el.onplaying = () => { el.onplaying = null; if (STUDIO_VOICE_TIMING_SIGNAL_ENABLED) { timingActive = true; if (timingSignalState) publishUtteranceTimingSignal(timingSignalState) }; hooks.onStart() } // VOICE-TIMING-SIGNAL',
        '      el.onended = done(hooks.onEnd)',
        '      el.onerror = done(hooks.onError)',
        '      el.src = url',
        '      void el.play().catch(() => { el.onplaying = el.onended = el.onerror = null; clearTimingSignal(); release(); hooks.onError() }) // VOICE-TIMING-SIGNAL',
        '',
      ].join('\n'),
      [
        '      const done = (fn: () => void) => () => { el.onplaying = el.onended = el.onerror = null; release(); fn() }',
        '      el.onplaying = () => { el.onplaying = null; hooks.onStart() }',
        '      el.onended = done(hooks.onEnd)',
        '      el.onerror = done(hooks.onError)',
        '      el.src = url',
        '      void el.play().catch(() => { el.onplaying = el.onended = el.onerror = null; release(); hooks.onError() })',
        '',
      ].join('\n'),
    ],
    [
      '      clearTimingSignal() // VOICE-TIMING-SIGNAL\n',
      '',
    ],
    [
      [
        '    timingSignal() { // VOICE-TIMING-SIGNAL',
        '      return STUDIO_VOICE_TIMING_SIGNAL_ENABLED ? timingSignalState : null // VOICE-TIMING-SIGNAL',
        '    }, // VOICE-TIMING-SIGNAL',
        '',
      ].join('\n'),
      '',
    ],
  ],
  'hooks/use-studio-voice-call.ts': [
    [
      "import { STUDIO_VOICE_PRESENTER_PROFILE_ENABLED, VOICE_PROFILE_CHOICES, isValidStockVoiceId, readCompanionPresenterProfile, readStoredCompanionVoice, resolveCompanionVoiceId, setVoiceStageProfileBinding, writeStoredCompanionVoice, type StockVoiceId } from '@/lib/studio-voice-presenter-profile' // VOICE-PRESENTER-PROFILE\nimport { STUDIO_VOICE_TIMING_SIGNAL_ENABLED } from '@/lib/studio-voice-timing' // VOICE-TIMING-SIGNAL\n",
      '',
    ],
    [
      [
        '  const [voiceOverrides, setVoiceOverrides] = useState<Readonly<Record<string, StockVoiceId>>>({}) // VOICE-PRESENTER-PROFILE',
        '  const activeCompanionEntry = STUDIO_VOICE_PRESENTER_PROFILE_ENABLED ? mine.find(entry => entry.id === companion) : undefined // VOICE-PRESENTER-PROFILE',
        '  const resolvedVoiceId = resolveCompanionVoiceId({ enabled: STUDIO_VOICE_PRESENTER_PROFILE_ENABLED, companionId: companion, companionPresenterProfile: readCompanionPresenterProfile(activeCompanionEntry), userPickedVoiceId: STUDIO_VOICE_PRESENTER_PROFILE_ENABLED ? (voiceOverrides[companion] ?? readStoredCompanionVoice(deviceStorage(), companion)) : null }) // VOICE-PRESENTER-PROFILE',
        '  const voiceIdRef = useRef<string | undefined>(resolvedVoiceId) // VOICE-PRESENTER-PROFILE',
        '  voiceIdRef.current = resolvedVoiceId // VOICE-PRESENTER-PROFILE',
        '  const onSelectVoice = (nextVoice: string) => { if (!STUDIO_VOICE_PRESENTER_PROFILE_ENABLED || !isValidStockVoiceId(nextVoice)) return; writeStoredCompanionVoice(deviceStorage(), companion, nextVoice); voiceIdRef.current = nextVoice; setVoiceOverrides(prev => ({ ...prev, [companion]: nextVoice })) } // VOICE-PRESENTER-PROFILE',
        '',
      ].join('\n'),
      '',
    ],
    [
      "      made = new core.VoiceCallController({ env: browser.browserVoiceEnv(), port: browser.browserVoicePort(), sendTurn: text => live.current.sendTurn(text), sendAction: (action, messageId, answerKey) => live.current.sendAction(action, messageId, answerKey), isConnected: () => live.current.connected, ...(STUDIO_VOICE_PRESENTER_PROFILE_ENABLED ? { getVoiceId: () => voiceIdRef.current } : {}) }) // VOICE-PRESENTER-PROFILE\n",
      "      made = new core.VoiceCallController({ env: browser.browserVoiceEnv(), port: browser.browserVoicePort(), sendTurn: text => live.current.sendTurn(text), sendAction: (action, messageId, answerKey) => live.current.sendAction(action, messageId, answerKey), isConnected: () => live.current.connected })\n",
    ],
    [
      [
        '  useEffect(() => { // VOICE-PRESENTER-PROFILE',
        '    if (!enabled || !STUDIO_VOICE_PRESENTER_PROFILE_ENABLED || !resolvedVoiceId) { setVoiceStageProfileBinding(null); return } // VOICE-PRESENTER-PROFILE',
        '    setVoiceStageProfileBinding({ companionId: companion, voiceId: resolvedVoiceId, voiceChoices: VOICE_PROFILE_CHOICES, onSelectVoice: (nextVoice: string) => { if (!isValidStockVoiceId(nextVoice)) return; writeStoredCompanionVoice(deviceStorage(), companion, nextVoice); voiceIdRef.current = nextVoice; setVoiceOverrides(prev => ({ ...prev, [companion]: nextVoice })) } }) // VOICE-PRESENTER-PROFILE',
        '    return () => { setVoiceStageProfileBinding(null) } // VOICE-PRESENTER-PROFILE',
        '  }, [enabled, companion, resolvedVoiceId]) // VOICE-PRESENTER-PROFILE',
        '',
      ].join('\n'),
      '',
    ],
    [
      [
        '        ...(STUDIO_VOICE_PRESENTER_PROFILE_ENABLED && resolvedVoiceId ? { voiceId: resolvedVoiceId, voiceChoices: VOICE_PROFILE_CHOICES, onSelectVoice } : {}), // VOICE-PRESENTER-PROFILE',
        '        ...(STUDIO_VOICE_TIMING_SIGNAL_ENABLED ? { getTimingSignal: controller.getTimingSignal } : {}), // VOICE-TIMING-SIGNAL',
        '',
      ].join('\n'),
      '',
    ],
  ],
  'components/builder/voice-call/voice-call-stage.tsx': [
    [
      "import { STUDIO_VOICE_PRESENTER_PROFILE_ENABLED, getVoiceStageProfileBinding, subscribeVoiceStageProfileBinding, type VoiceProfileChoice } from '@/lib/studio-voice-presenter-profile' // VOICE-PRESENTER-PROFILE\nimport type { UtteranceTimingSignal } from '@/lib/studio-voice-timing' // VOICE-TIMING-SIGNAL\n",
      '',
    ],
    [
      "const noopVoiceProfileSubscribe = () => () => {} // VOICE-PRESENTER-PROFILE\n",
      '',
    ],
    [
      [
        '  voiceId?: string // VOICE-PRESENTER-PROFILE',
        '  voiceChoices?: readonly VoiceProfileChoice[] // VOICE-PRESENTER-PROFILE',
        '  onSelectVoice?: (voiceId: string) => void // VOICE-PRESENTER-PROFILE',
        '  getTimingSignal?: () => UtteranceTimingSignal | null // VOICE-TIMING-SIGNAL',
        '',
      ].join('\n'),
      '',
    ],
    [
      "  const voiceProfile = React.useSyncExternalStore(STUDIO_VOICE_PRESENTER_PROFILE_ENABLED ? subscribeVoiceStageProfileBinding : noopVoiceProfileSubscribe, () => (STUDIO_VOICE_PRESENTER_PROFILE_ENABLED ? getVoiceStageProfileBinding() : null), () => (STUDIO_VOICE_PRESENTER_PROFILE_ENABLED ? getVoiceStageProfileBinding() : null)) // VOICE-PRESENTER-PROFILE\n",
      '',
    ],
    [
      [
        '            {STUDIO_VOICE_PRESENTER_PROFILE_ENABLED && voiceProfile && voiceProfile.voiceChoices.length > 0 ? ( // VOICE-PRESENTER-PROFILE',
        '              <select className="studio-voice-pack" data-studio-voice-profile-select="true" aria-label="Companion voice" value={voiceProfile.voiceId} onChange={event => voiceProfile.onSelectVoice(event.target.value)}>',
        '                {voiceProfile.voiceChoices.map(choice => <option key={choice.id} value={choice.id}>{choice.label}</option>)}',
        '              </select>',
        '            ) : null}',
        '',
      ].join('\n'),
      '',
    ],
  ],
}

function takeOut(text, snippet) {
  const at = text.indexOf(snippet)
  return at === -1 ? text : text.slice(0, at) + text.slice(at + snippet.length)
}

export function stripStudioVoiceProfileTiming(rel, text) {
  if (typeof text !== 'string') return text
  if (rel === '.env.example') {
    let out = takeOut(text, '\n' + STUDIO_VOICE_PROFILE_TIMING_ENV_BLOCK)
    out = takeOut(out, STUDIO_VOICE_PROFILE_TIMING_ENV_BLOCK + '\n')
    out = takeOut(out, STUDIO_VOICE_PROFILE_TIMING_ENV_BLOCK)
    return out
  }
  if (rel === 'scripts/studio-later-changes.mjs') {
    let out = text
    for (const line of STUDIO_VOICE_PROFILE_TIMING_REGISTRY_LINES) {
      out = takeOut(out, line + '\n')
      out = takeOut(out, line)
    }
    return out
  }
  const hunks = STUDIO_VOICE_PROFILE_TIMING_REVERSE_HUNKS[rel]
  if (!hunks) return text
  let out = text
  for (const [added, orig] of hunks) {
    const at = out.indexOf(added)
    if (at !== -1) out = out.slice(0, at) + orig + out.slice(at + added.length)
  }
  return out
}
