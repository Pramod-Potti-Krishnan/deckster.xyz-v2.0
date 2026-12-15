// Pure zero-I/O strip for OWNER-G COMP-1/COMP-2 voice profile & 10 ms timing signal wiring fix.
// Reuses existing default-OFF flags (NEXT_PUBLIC_STUDIO_PROFILE_COMPANIONS_ENABLED,
// NEXT_PUBLIC_STUDIO_VOICE_PRESENTER_PROFILE_ENABLED, NEXT_PUBLIC_STUDIO_VOICE_TIMING_SIGNAL_ENABLED).
// Restores every modified file byte-for-byte to origin/uat base 86cad747bf7b4c0736067e703d7b2043d60bdd2f.

export const STUDIO_COMP12_VOICE_TIMING_WIRING_BASE_COMMIT = '86cad747bf7b4c0736067e703d7b2043d60bdd2f'

export const STUDIO_COMP12_VOICE_TIMING_WIRING_FLAGS = [
  'NEXT_PUBLIC_STUDIO_PROFILE_COMPANIONS_ENABLED',
  'NEXT_PUBLIC_STUDIO_VOICE_PRESENTER_PROFILE_ENABLED',
  'NEXT_PUBLIC_STUDIO_VOICE_TIMING_SIGNAL_ENABLED',
  'NEXT_PUBLIC_STUDIO_AVATAR_CLAY_SETTING_ENABLED',
]

export const STUDIO_COMP12_VOICE_TIMING_WIRING_REGISTRY_LINES = [
  "  ...(await import('./studio-comp12-voice-timing-wiring-strip.mjs')).STUDIO_COMP12_VOICE_TIMING_WIRING_SCOPE_FILES, // LATER-CHANGE: OWNER-G, COMP-1/COMP-2 presenter_profile wire contract, stock voice defaults and 10ms timing signal forwarding to CompanionPlayer (existing COMP-1/COMP-2 flags; no .env.example block)",
  "  (await import('./studio-comp12-voice-timing-wiring-strip.mjs')).stripStudioComp12VoiceTimingWiring, // LATER-CHANGE: OWNER-G, COMP-1/COMP-2 presenter_profile wire contract, stock voice defaults and 10ms timing signal forwarding to CompanionPlayer (existing COMP-1/COMP-2 flags; no .env.example block)",
]

export const STUDIO_COMP12_VOICE_TIMING_WIRING_SCOPE_FILES = [
  'components/builder/voice-call/voice-call-stage.tsx',
  'components/builder/voice-call/voice-call.css',
  'lib/studio-profile-companions.ts',
  'lib/studio-voice-presenter-profile.ts',
  'lib/studio-voice-timing.ts',
  'scripts/studio-later-changes.mjs',
  'scripts/studio-comp12-voice-timing-wiring-strip.mjs',
  'scripts/test-studio-comp12-voice-timing-wiring.mjs',
  'scripts/test-studio-profile-companions.mjs',
  'scripts/test-studio-voice-profile-timing.mjs',
]

const REVERSE_HUNKS = {
  'components/builder/voice-call/voice-call-stage.tsx': [
    [
      [
        "import { STUDIO_VOICE_TIMING_SIGNAL_ENABLED } from '@/lib/studio-voice-timing' // COMP12-VOICE-TIMING-WIRING",
        "const AVATAR_CLAY_SETTING_ENABLED = process.env.NEXT_PUBLIC_STUDIO_AVATAR_CLAY_SETTING_ENABLED === 'true' // COMP12-VOICE-TIMING-WIRING",
        'type FullBleedCompanionPlayerProps = React.ComponentProps<typeof CompanionPlayer> & { panelWidth?: number; panelHeight?: number; centerOffsetRatio?: number } // COMP12-VOICE-TIMING-WIRING',
        'const StageCompanionPlayer = CompanionPlayer as React.ComponentType<FullBleedCompanionPlayerProps> // COMP12-VOICE-TIMING-WIRING',
        "export function fullBleedCenterOffsetRatio(opts: { phone: boolean; transcriptOpen: boolean; transcriptSide?: 'left' | 'right' | 'bottom' }): number { // COMP12-VOICE-TIMING-WIRING",
        '  if (opts.phone || !opts.transcriptOpen) return 0 // COMP12-VOICE-TIMING-WIRING',
        "  if (opts.transcriptSide === 'right') return -0.08 // COMP12-VOICE-TIMING-WIRING",
        "  if (opts.transcriptSide === 'left') return 0.08 // COMP12-VOICE-TIMING-WIRING",
        '  return 0 // COMP12-VOICE-TIMING-WIRING',
        '} // COMP12-VOICE-TIMING-WIRING',
        '',
      ].join('\n'),
      '',
    ],
    [
      "  // eslint-disable-next-line prefer-rest-params -- keep MY-COMPANIONS signature line intact for forward strip commutativity // COMP12-VOICE-TIMING-WIRING\n  const { getTimingSignal } = (arguments[0] ?? {}) as VoiceCallStageProps // COMP12-VOICE-TIMING-WIRING\n",
      '',
    ],
    [
      '  const canvasRef = useRef<HTMLDivElement | null>(null) // COMP12-VOICE-TIMING-WIRING\n  const [canvasSize, setCanvasSize] = useState<{ width: number; height: number }>({ width: 0, height: 0 }) // COMP12-VOICE-TIMING-WIRING\n',
      '',
    ],
    [
      [
        '',
        '  useEffect(() => { // COMP12-VOICE-TIMING-WIRING',
        '    if (!AVATAR_CLAY_SETTING_ENABLED || !live) return // COMP12-VOICE-TIMING-WIRING',
        '    const canvas = canvasRef.current // COMP12-VOICE-TIMING-WIRING',
        '    if (!canvas) return // COMP12-VOICE-TIMING-WIRING',
        '    const readCanvas = () => { // COMP12-VOICE-TIMING-WIRING',
        '      const nextW = canvas.clientWidth // COMP12-VOICE-TIMING-WIRING',
        '      const nextH = canvas.clientHeight // COMP12-VOICE-TIMING-WIRING',
        '      setCanvasSize(prev => (prev.width === nextW && prev.height === nextH ? prev : { width: nextW, height: nextH })) // COMP12-VOICE-TIMING-WIRING',
        '    } // COMP12-VOICE-TIMING-WIRING',
        '    readCanvas() // COMP12-VOICE-TIMING-WIRING',
        "    if (typeof ResizeObserver === 'undefined') return // COMP12-VOICE-TIMING-WIRING",
        '    const watchCanvas = new ResizeObserver(readCanvas) // COMP12-VOICE-TIMING-WIRING',
        '    watchCanvas.observe(canvas) // COMP12-VOICE-TIMING-WIRING',
        '    return () => watchCanvas.disconnect() // COMP12-VOICE-TIMING-WIRING',
        '  }, [live, mode, collapsed]) // COMP12-VOICE-TIMING-WIRING',
        '',
      ].join('\n'),
      '',
    ],
    [
      [
        "  const fullBleedVideo = AVATAR_CLAY_SETTING_ENABLED && mode === 'video' // COMP12-VOICE-TIMING-WIRING",
        '  const panelWidth = canvasSize.width > 0 ? canvasSize.width : stageWidth // COMP12-VOICE-TIMING-WIRING',
        '  const panelHeight = canvasSize.height > 0 ? canvasSize.height : height // COMP12-VOICE-TIMING-WIRING',
        "  const centerOffsetRatio = fullBleedCenterOffsetRatio({ phone, transcriptOpen: !collapsed, transcriptSide: 'bottom' }) // COMP12-VOICE-TIMING-WIRING",
        '',
      ].join('\n'),
      '',
    ],
    [
      "      {...(fullBleedVideo ? { 'data-studio-voice-fullbleed': 'true' } : {}) /* COMP12-VOICE-TIMING-WIRING */}\n",
      '',
    ],
    [
      '      <div ref={AVATAR_CLAY_SETTING_ENABLED ? canvasRef : undefined} className="studio-voice-canvas">\n',
      '      <div className="studio-voice-canvas">\n',
    ],
    [
      '              <StageCompanionPlayer pack={pack} scene={snapshot.scene} dance={snapshot.dance} framing={videoFraming} tight={phone} size={videoCharacterPx(height)} maxWidth={stageWidth > 0 ? stageWidth - 16 : undefined} reducedMotion={snapshot.reducedMotion} getLevel={getLevel} {...(STUDIO_VOICE_TIMING_SIGNAL_ENABLED && getTimingSignal ? { getTimingSignal } : {}) /* COMP12-VOICE-TIMING-WIRING */} {...(fullBleedVideo ? { panelWidth, panelHeight, centerOffsetRatio } : {}) /* COMP12-VOICE-TIMING-WIRING */} />\n',
      '              <CompanionPlayer pack={pack} scene={snapshot.scene} dance={snapshot.dance} framing={videoFraming} tight={phone} size={videoCharacterPx(height)} maxWidth={stageWidth > 0 ? stageWidth - 16 : undefined} reducedMotion={snapshot.reducedMotion} getLevel={getLevel} />\n',
    ],
    [
      '                <CompanionPlayer pack={pack} scene={snapshot.scene} dance={snapshot.dance} framing="disc" size={discPx} reducedMotion={snapshot.reducedMotion} getLevel={getLevel} {...(STUDIO_VOICE_TIMING_SIGNAL_ENABLED && getTimingSignal ? { getTimingSignal } : {}) /* COMP12-VOICE-TIMING-WIRING */} />\n',
      '                <CompanionPlayer pack={pack} scene={snapshot.scene} dance={snapshot.dance} framing="disc" size={discPx} reducedMotion={snapshot.reducedMotion} getLevel={getLevel} />\n',
    ],
  ],
  'components/builder/voice-call/voice-call.css': [
    [
      [
        '',
        '',
        '/* COMP12-FULLBLEED (NEXT_PUBLIC_STUDIO_AVATAR_CLAY_SETTING_ENABLED): edge-to-edge full-panel companion scene with translucent top/bottom scrims and >=4.5:1 overlay contrast in light and dark */',
        '[data-studio-voice-call="stage"][data-studio-voice-fullbleed="true"] .studio-voice-canvas { overflow: hidden; }',
        '[data-studio-voice-call="stage"][data-studio-voice-fullbleed="true"] .studio-voice-figure { align-items: stretch; justify-content: stretch; padding: 0; }',
        '[data-studio-voice-call="stage"][data-studio-voice-fullbleed="true"] .studio-voice-actor { width: 100%; height: 100%; filter: none; border-radius: 0; box-shadow: none; }',
        '[data-studio-voice-call="stage"][data-studio-voice-fullbleed="true"] .studio-voice-companion { width: 100% !important; height: 100% !important; max-width: none !important; border-radius: 0; box-shadow: none; }',
        '[data-studio-voice-call="stage"][data-studio-voice-fullbleed="true"] .studio-voice-companion canvas { width: 100%; height: 100%; border-radius: 0; box-shadow: none; }',
        '[data-studio-voice-call="stage"][data-studio-voice-fullbleed="true"] .studio-voice-canvas::before { content: ""; position: absolute; z-index: 2; top: 0; left: 0; right: 0; height: 96px; pointer-events: none; background: linear-gradient(180deg, rgb(15 23 42 / 0.42) 0%, rgb(15 23 42 / 0.16) 58%, transparent 100%); }',
        '[data-studio-voice-call="stage"][data-studio-voice-fullbleed="true"] .studio-voice-canvas::after { content: ""; position: absolute; z-index: 2; left: 0; right: 0; bottom: 0; height: 136px; pointer-events: none; background: linear-gradient(0deg, rgb(15 23 42 / 0.52) 0%, rgb(15 23 42 / 0.22) 55%, transparent 100%); }',
        '[data-studio-voice-call="stage"][data-studio-voice-fullbleed="true"] .studio-voice-top { z-index: 4; }',
        '[data-studio-voice-call="stage"][data-studio-voice-fullbleed="true"] .studio-voice-lines { z-index: 3; }',
        '[data-studio-voice-call="stage"][data-studio-voice-fullbleed="true"] .studio-voice-talk-row, [data-studio-voice-call="stage"][data-studio-voice-fullbleed="true"] .studio-voice-framing { z-index: 4; }',
        '[data-studio-voice-call="stage"][data-studio-voice-fullbleed="true"] .studio-voice-chip, [data-studio-voice-call="stage"][data-studio-voice-fullbleed="true"] .studio-voice-icon, [data-studio-voice-call="stage"][data-studio-voice-fullbleed="true"] .studio-voice-pack, [data-studio-voice-call="stage"][data-studio-voice-fullbleed="true"] .studio-voice-lines p { background: color-mix(in srgb, var(--ss-panel, #ffffff) 92%, transparent); color: var(--ss-text, #0f172a); border: 1px solid color-mix(in srgb, var(--ss-line, #cbd5e1) 88%, transparent); box-shadow: 0 2px 10px rgb(15 23 42 / 0.14); }',
        '[data-studio-voice-call="stage"][data-studio-voice-fullbleed="true"] .studio-voice-hint, [data-studio-voice-call="stage"][data-studio-voice-fullbleed="true"] .studio-voice-progress { color: var(--ss-text, #0f172a); }',
        '.dark [data-studio-voice-call="stage"][data-studio-voice-fullbleed="true"] .studio-voice-chip, .dark [data-studio-voice-call="stage"][data-studio-voice-fullbleed="true"] .studio-voice-icon, .dark [data-studio-voice-call="stage"][data-studio-voice-fullbleed="true"] .studio-voice-pack, .dark [data-studio-voice-call="stage"][data-studio-voice-fullbleed="true"] .studio-voice-lines p { background: color-mix(in srgb, var(--ss-panel, #0f172a) 90%, #020617); color: var(--ss-text, #f8fafc); border-color: rgb(255 255 255 / 0.22); box-shadow: 0 2px 12px rgb(0 0 0 / 0.36); }',
        '.dark [data-studio-voice-call="stage"][data-studio-voice-fullbleed="true"] .studio-voice-hint, .dark [data-studio-voice-call="stage"][data-studio-voice-fullbleed="true"] .studio-voice-progress { color: var(--ss-text, #f8fafc); }',
        '.dark [data-studio-voice-call="stage"][data-studio-voice-fullbleed="true"] .studio-voice-end, .dark [data-studio-voice-call="stage"][data-studio-voice-fullbleed="true"] .studio-voice-icon[aria-pressed="true"] { color: #fca5a5; }',
      ].join('\n'),
      '',
    ],
  ],
  'lib/studio-profile-companions.ts': [
    [
      [
        "const VOICE_PROFILE_STORAGE_PREFIX = 'deckster:studio:voice-profile:v1:' // COMP12-VOICE-TIMING-WIRING",
        '',
        'function normalizeServerPresenterType(raw: unknown): PresenterType | null { // COMP12-VOICE-TIMING-WIRING',
        "  if (raw === 'man' || raw === 'woman' || raw === 'neutral') return raw // COMP12-VOICE-TIMING-WIRING",
        "  if (raw === 'boy') return 'man' // COMP12-VOICE-TIMING-WIRING",
        "  if (raw === 'girl') return 'woman' // COMP12-VOICE-TIMING-WIRING",
        '  return null // COMP12-VOICE-TIMING-WIRING',
        '} // COMP12-VOICE-TIMING-WIRING',
        '',
        'export function sanitizePresenterProfile(raw: unknown): CompanionPresenterProfile | null {',
        "  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null",
        '  const rec = raw as Record<string, unknown>',
        '  const rawType = normalizeServerPresenterType(rec.label ?? rec.presenter_type ?? rec.presenterType) // COMP12-VOICE-TIMING-WIRING',
        '  const rawVoice = rec.voice_id ?? rec.voiceId',
        "  const rawPace = rec.pace ?? rec.speaking_pace ?? 'normal'",
        '  if (!rawType || !isProfileVoiceId(rawVoice)) return null // COMP12-VOICE-TIMING-WIRING',
        '',
      ].join('\n'),
      [
        'export function sanitizePresenterProfile(raw: unknown): CompanionPresenterProfile | null {',
        "  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null",
        '  const rec = raw as Record<string, unknown>',
        '  const rawType = rec.presenter_type ?? rec.presenterType',
        '  const rawVoice = rec.voice_id ?? rec.voiceId',
        "  const rawPace = rec.pace ?? rec.speaking_pace ?? 'normal'",
        '  if (!isPresenterType(rawType) || !isProfileVoiceId(rawVoice)) return null',
        '',
      ].join('\n'),
    ],
    [
      [
        '  if (!profile || !isPresenterType(profile.presenterType) || !isProfileVoiceId(profile.voiceId)) { // COMP12-VOICE-TIMING-WIRING',
        "    return { ok: false, error: 'Choose both a presenter type and a voice before saving.' } // COMP12-VOICE-TIMING-WIRING",
        '  } // COMP12-VOICE-TIMING-WIRING',
        '',
      ].join('\n'),
      '',
    ],
    [
      [
        '  const wireProfile: { label: PresenterType; voice_id: ProfileVoiceId } = { // COMP12-VOICE-TIMING-WIRING',
        '    label: clean.presenterType, // COMP12-VOICE-TIMING-WIRING',
        '    voice_id: clean.voiceId, // COMP12-VOICE-TIMING-WIRING',
        '  } // COMP12-VOICE-TIMING-WIRING',
        '',
      ].join('\n'),
      [
        '  const wireProfile: Record<string, string> = {',
        '    presenter_type: clean.presenterType,',
        '    voice_id: clean.voiceId,',
        '    pace: clean.pace,',
        '  }',
        '  if (clean.displayName) wireProfile.display_name = clean.displayName',
        '',
      ].join('\n'),
    ],
    [
      "    try { (globalThis as { localStorage?: { removeItem?: (key: string) => void } }).localStorage?.removeItem?.(`${VOICE_PROFILE_STORAGE_PREFIX}${companionId}`) } catch {} // COMP12-VOICE-TIMING-WIRING\n",
      '',
    ],
  ],
  'lib/studio-voice-presenter-profile.ts': [
    [
      [
        'export const STOCK_COMPANION_DEFAULT_VOICES: Readonly<Record<string, StockVoiceId>> = { // COMP12-VOICE-TIMING-WIRING',
        "  felix: 'andrew', // COMP12-VOICE-TIMING-WIRING",
        "  bob: 'alloy', // COMP12-VOICE-TIMING-WIRING",
        "  maya: 'ava', // COMP12-VOICE-TIMING-WIRING",
        '} // COMP12-VOICE-TIMING-WIRING',
        '',
        'export function stockCompanionDefaultVoiceId(companionId: string | null | undefined): StockVoiceId | null { // COMP12-VOICE-TIMING-WIRING',
        "  if (typeof companionId !== 'string') return null // COMP12-VOICE-TIMING-WIRING",
        '  return Object.prototype.hasOwnProperty.call(STOCK_COMPANION_DEFAULT_VOICES, companionId) ? STOCK_COMPANION_DEFAULT_VOICES[companionId]! : null // COMP12-VOICE-TIMING-WIRING',
        '} // COMP12-VOICE-TIMING-WIRING',
        '',
        '',
      ].join('\n'),
      '',
    ],
    [
      [
        '  const stockVoice = stockCompanionDefaultVoiceId(input.companionId) // COMP12-VOICE-TIMING-WIRING',
        '  if (stockVoice) return stockVoice // COMP12-VOICE-TIMING-WIRING',
        '',
      ].join('\n'),
      '',
    ],
  ],
  'lib/studio-voice-timing.ts': [
    [
      [
        "  if (STUDIO_VOICE_TIMING_SIGNAL_ENABLED && typeof globalThis !== 'undefined') { // COMP12-VOICE-TIMING-WIRING",
        '    ;(globalThis as unknown as { __decksterGetUtteranceTimingSignal?: () => UtteranceTimingSignal | null }).__decksterGetUtteranceTimingSignal = getActiveUtteranceTimingSignal // COMP12-VOICE-TIMING-WIRING',
        '  } // COMP12-VOICE-TIMING-WIRING',
        '',
      ].join('\n'),
      '',
    ],
  ],
  'scripts/test-studio-profile-companions.mjs': [
    [
      "  assert.deepEqual(JSON.parse(profCalls[0].init.body), {\n    id: U_OWNED,\n    presenter_profile: { label: 'man', voice_id: 'andrew' },\n  })\n",
      "  assert.deepEqual(JSON.parse(profCalls[0].init.body), {\n    id: U_OWNED,\n    presenter_profile: { presenter_type: 'man', voice_id: 'andrew', pace: 'brisk', display_name: 'Alex' },\n  })\n",
    ],
  ],
  'scripts/test-studio-voice-profile-timing.mjs': [
    [
      [
        '  // Stock companion catalog defaults (felix -> andrew, bob -> alloy, maya -> ava)',
        "  assert.equal(profileOn.resolveCompanionVoiceId({ companionId: 'felix' }), 'andrew', 'stock felix -> andrew')",
        "  assert.equal(profileOn.resolveCompanionVoiceId({ companionId: 'bob' }), 'alloy', 'stock bob -> alloy')",
        "  assert.equal(profileOn.resolveCompanionVoiceId({ companionId: 'maya' }), 'ava', 'stock maya -> ava')",
        '  // Zero image/face/name-derived voice guessing for non-stock companions',
        "  for (const name of ['u-male-beard', 'u-female-photo', 'dr-sarah', 'mr-john']) {",
        '',
      ].join('\n'),
      [
        '  // Zero image/face/name-derived voice guessing',
        "  for (const name of ['felix', 'bob', 'maya', 'u-male-beard', 'u-female-photo', 'dr-sarah', 'mr-john']) {",
        '',
      ].join('\n'),
    ],
    [
      '    to: "return input.companionId === \'mr-john\' ? \'andrew\' : DEFAULT_STOCK_VOICE_ID",\n',
      '    to: "return input.companionId === \'bob\' ? \'andrew\' : DEFAULT_STOCK_VOICE_ID",\n',
    ],
  ],
}

function replaceOnce(text, from, to) {
  const at = text.indexOf(from)
  return at === -1 ? text : text.slice(0, at) + to + text.slice(at + from.length)
}

export function stripStudioComp12VoiceTimingWiring(rel, text) {
  if (typeof text !== 'string') return text
  if (rel === 'scripts/studio-later-changes.mjs') {
    let out = text
    for (const line of STUDIO_COMP12_VOICE_TIMING_WIRING_REGISTRY_LINES) {
      out = replaceOnce(out, line + '\n', '')
      out = replaceOnce(out, line, '')
    }
    return out
  }
  const hunks = REVERSE_HUNKS[rel]
  if (!hunks) return text
  let out = text
  for (const [now, prev] of hunks) {
    out = replaceOnce(out, now, prev)
  }
  return out
}
