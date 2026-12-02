// Exact reverse of the narration router-only adapter (NARRATION_ROUTER_ONLY_ENABLED).
export const SCOPE_FILES = [
  'lib/narration/provider-adapter.ts',
  'lib/narration/model-router.ts',
  'lib/narration/tts.ts',
  'lib/narration/draft.ts',
  '.env.example',
  'scripts/studio-voice-router-only-strip.mjs',
  'scripts/studio-later-changes.mjs',
  'scripts/test-studio-narration-router-only.mjs',
]

export const ENV_BLOCK = [
  '# Only the string "true" fail-closes narration onto the model router, with no OpenRouter fallback.',
  'NARRATION_ROUTER_ONLY_ENABLED="false"',
].join('\n')

const entry = "(await import('./studio-voice-router-only-strip.mjs'))"
const note = ' // LATER-CHANGE: LEAD-VOICE-GROK, narration router-only adapter (NARRATION_ROUTER_ONLY_ENABLED)\n'
export const REGISTRY_LINES = [
  '  ...' + entry + '.SCOPE_FILES,' + note,
  '  ' + entry + '.ENV_BLOCK,' + note,
  '  ' + entry + '.stripVoiceRouterOnly,' + note,
]

const cutFrom = (text, marker) => {
  const at = text.indexOf(marker)
  return at === -1 ? text : text.slice(0, at).replace(/\n+$/, '\n')
}

const drop = (text, block) => text.split(block).join('')

export function stripVoiceRouterOnly(rel, text) {
  if (typeof text !== 'string') return text
  if (rel === '.env.example') return drop(text, '\n' + ENV_BLOCK + '\n')
  if (rel === 'scripts/studio-later-changes.mjs') return REGISTRY_LINES.reduce((out, line) => drop(out, line), text)
  if (rel === 'lib/narration/model-router.ts') {
    const start = text.indexOf('\n/** Exactly the string "true". Default off. Fail-closed router-only narration. */')
    const end = text.indexOf('\n/**\n * The router to use')
    let out = start !== -1 && end > start ? text.slice(0, start) + text.slice(end) : text
    out = out.replace(
      `    if (!isNarrationRouterOnlyEnabled()) logOnce(
      'router-unconfigured',
      'NARRATION_VIA_ROUTER is on, but MODEL_ROUTER_URL or MODEL_ROUTER_STUDIO_KEY is missing or unusable; narration calls go straight to OpenRouter.'
    )`,
      `    logOnce(
      'router-unconfigured',
      'NARRATION_VIA_ROUTER is on, but MODEL_ROUTER_URL or MODEL_ROUTER_STUDIO_KEY is missing or unusable; narration calls go straight to OpenRouter.'
    )`
    )
    out = out.replace(
      `  // Router-only mints a trace while NARRATION_VIA_ROUTER is off. The next two lines stay the via-router path.\n  if (!narrationViaRouterOn() && isNarrationRouterOnlyEnabled()) {\n    return { ...ids, traceId: mintNarrationTraceId() }\n  }\n`,
      ''
    )
    return out.replace('export function routerHeaders(', 'function routerHeaders(')
  }
  if (rel === 'lib/narration/tts.ts') {
    let out = text
    out = out.replace('  callModel,\n  isNarrationRouterOnlyEnabled,\n  routerSettings,', '  callModel,\n  routerSettings,')
    out = drop(out, 'declare function require(id: string): any\n\n')
    out = drop(out, '  if (isNarrationRouterOnlyEnabled()) {\n    return loadNarrationProviderAdapter().isConfigured()\n  }\n')
    out = drop(out, '    if (isNarrationRouterOnlyEnabled()) {\n      return synthesizeRouterOnly(text, voice, context)\n    }\n')
    out = drop(out, '  if (isNarrationRouterOnlyEnabled()) {\n    return billedCostRouterOnly(generationId)\n  }\n')
    return cutFrom(out, '\nfunction loadNarrationProviderAdapter()')
  }
  if (rel === 'lib/narration/draft.ts') {
    let out = text.replace(
      'import { callModel, isNarrationRouterOnlyEnabled, routerSettings, ROUTER_DRAFT_TIMEOUT_MS, type NarrationCallContext } from \'./model-router\'',
      'import { callModel, routerSettings, ROUTER_DRAFT_TIMEOUT_MS, type NarrationCallContext } from \'./model-router\''
    )
    out = drop(out, '  if (isNarrationRouterOnlyEnabled()) {\n    return draftSlideScriptRouterOnly(slide, words, compressedWords, context)\n  }\n')
    return cutFrom(out, '\nimport { isNarrationRouterOnlyEnabled } from \'./model-router\'')
  }
  return text
}
