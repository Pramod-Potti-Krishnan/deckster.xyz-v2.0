// Exact reverse of the voice speech provider adapter (STUDIO_VOICE_PROVIDER_ADAPTER_V1_ENABLED).
export const SCOPE_FILES = [
  'lib/server/studio-voice-provider-adapter.ts',
  'lib/server/studio-voice-router.ts',
  'app/api/studio/voice/speak/route.ts',
  'app/api/studio/voice/transcribe/route.ts',
  '.env.example',
  'scripts/studio-voice-provider-adapter-strip.mjs',
  'scripts/studio-later-changes.mjs',
  'scripts/test-studio-voice-provider-adapter.mjs',
]

export const ENV_BLOCK = [
  '# Only the string "true" sends voice speech through the provider adapter, with no direct vendor call. Anything else leaves the voice routes unchanged.',
  'STUDIO_VOICE_PROVIDER_ADAPTER_V1_ENABLED="false"',
].join('\n')

const entry = "(await import('./studio-voice-provider-adapter-strip.mjs'))"
const note = ' // LATER-CHANGE: LEAD-VOICE-GROK, voice speech provider adapter (STUDIO_VOICE_PROVIDER_ADAPTER_V1_ENABLED)\n'
export const REGISTRY_LINES = [
  '  ...' + entry + '.SCOPE_FILES,' + note,
  '  ' + entry + '.ENV_BLOCK,' + note,
  '  ' + entry + '.stripVoiceSpeechProvider,' + note,
]

const drop = (text, block) => text.split(block).join('')

const ROUTE_PRELUDE = `  // Loaded only when the adapter flag is exactly "true", so the voice-route proof never resolves this module while the flag is off.
  const approveUser = process.env.STUDIO_VOICE_PROVIDER_ADAPTER_V1_ENABLED === 'true'
    ? (await import('@/lib/api-hardening')).requireApprovedUser
    : undefined
`

const DEPS_FIELDS = `  /** Ignored unless the provider-adapter flag is exactly "true". A returned response is the route's answer. */
  approveUser?: () => Promise<Response | null>
  /** Ignored unless the provider-adapter flag is exactly "true". Tests inject one; otherwise the router adapter is used. */
  provider?: {
    isConfigured(env: Env): boolean
    transcribe(input: { wav: Uint8Array; userId: string; traceId: string | null }, call: { env: Env; fetch: FetchLike; log?: (line: string) => void; timeoutMs?: number }): Promise<Response>
    speak(input: { text: string; voiceId: string; userId: string; traceId: string | null }, call: { env: Env; fetch: FetchLike; log?: (line: string) => void; timeoutMs?: number }): Promise<Response>
  }
`

const ADAPTER_FN = `/** Exactly the string "true". Default off. Voice speech then uses the provider adapter. */
export function voiceProviderAdapterOn(env: Env): boolean {
  return env.STUDIO_VOICE_PROVIDER_ADAPTER_V1_ENABLED === 'true'
}

`

const ADAPTER_FOR = `async function adapterFor(deps: SpeechDeps): Promise<NonNullable<SpeechDeps['provider']>> {
  if (deps.provider) return deps.provider
  const { getVoiceSpeechProviderAdapter } = await import('./studio-voice-provider-adapter')
  return getVoiceSpeechProviderAdapter()
}

`

const GATE_APPROVE = `  if (voiceProviderAdapterOn(deps.env)) {
    const refused = await deps.approveUser?.()
    if (refused) return { error: refused }
  }
`

const GATE_CONFIGURED = `  if (voiceProviderAdapterOn(deps.env)) {
    const adapter = await adapterFor(deps)
    if (!adapter.isConfigured(deps.env)) return { error: json(503, 'Speech is not connected') }
    return { userId, viaAdapter: true }
  }
`

const TRANSCRIBE_BRANCH = `  if ('viaAdapter' in gated) {
    const adapter = await adapterFor(deps)
    return adapter.transcribe({ wav, userId: gated.userId, traceId: deps.traceId?.() ?? null }, { env: deps.env, fetch: deps.fetch, log: deps.log, timeoutMs: deps.timeoutMs })
  }
`

const SPEAK_BRANCH = `  if ('viaAdapter' in gated) {
    const adapter = await adapterFor(deps)
    return adapter.speak({ text, voiceId: voice, userId: gated.userId, traceId: deps.traceId?.() ?? null }, { env: deps.env, fetch: deps.fetch, log: deps.log, timeoutMs: deps.timeoutMs })
  }
`

export function stripVoiceSpeechProvider(rel, text) {
  if (typeof text !== 'string') return text
  if (rel === '.env.example') return drop(text, '\n' + ENV_BLOCK + '\n')
  if (rel === 'scripts/studio-later-changes.mjs') return REGISTRY_LINES.reduce((out, line) => drop(out, line), text)
  if (rel === 'app/api/studio/voice/speak/route.ts' || rel === 'app/api/studio/voice/transcribe/route.ts') {
    return drop(drop(text, ROUTE_PRELUDE), '    approveUser,\n')
  }
  if (rel === 'lib/server/studio-voice-router.ts') {
    let out = drop(text, DEPS_FIELDS)
    out = drop(out, ADAPTER_FN)
    out = drop(out, ADAPTER_FOR)
    out = drop(out, GATE_APPROVE)
    out = drop(out, GATE_CONFIGURED)
    out = drop(out, TRANSCRIBE_BRANCH)
    out = drop(out, SPEAK_BRANCH)
    out = out.replace(
      'Promise<{ error: Response } | { userId: string; address: RouterAddress } | { userId: string; viaAdapter: true }>',
      'Promise<{ error: Response } | { userId: string; address: RouterAddress }>'
    )
    return out
  }
  return text
}
