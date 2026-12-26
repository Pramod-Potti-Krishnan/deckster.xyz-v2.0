// DECK-1 (25 Dec 2026): microsoft/mai-voice-2-flash ends on 31 Dec 2026. The voices Ava and Andrew run on it, and its successor speaks both under the same names with the same sound
// (OWNER-ROUTER's measurement of 25 Dec). STUDIO_MAI_VOICE_21_ENABLED (exact "true", default off, read on the server at run time) changes ONE thing: the model named in the call. The voice
// table keeps the old name, because the key every stored recording is found by is made with it (lib/narration/segments.ts renderSpecHash, media-store.ts contentKey).
// Every line this change adds or rewrites carries the marker MAI-VOICE-21; the rewritten ones are put back from MAI_VOICE_21_REWRITES before the marked lines come out. What is left is the base's
// file byte for byte (scripts/test-studio-mai-voice-21.mjs proves it). Plain node, no imports, nothing read from disk or git here.

export const MAI_VOICE_21_FLAG = 'STUDIO_MAI_VOICE_21_ENABLED'
/** uat when this change was made (origin/uat 9b1380b5). */
export const MAI_VOICE_21_BASE_COMMIT = '9b1380b534370c4ddb2264d62869edb4e6ec08bd'
const MARKER_RE = /(?<![\w-])MAI-VOICE-21(?![\w-])/
const REGISTRY = 'scripts/studio-later-changes.mjs'

export const MAI_VOICE_21_ENV_BLOCK = `# STUDIO MAI VOICE 2.1 (DECK-1, 25 Dec 2026): microsoft/mai-voice-2-flash ends on 31 Dec 2026, and the voices Ava and Andrew run on it. On for the exact value
# "true"; default off, and then every call names the model it named before. Read on the server at run time. On: a call for Ava or Andrew (recordings, samples,
# spoken answers, live call) names microsoft/mai-voice-2.1-flash, which speaks both under the same names with the same sound. No voice, picker or stored
# recording changes: recordings are still found by the key made with the old name.
STUDIO_MAI_VOICE_21_ENABLED="false"
`

/** Existing files with marked lines -> [the text now, the text before] for each line that was rewritten rather than added. */
export const MAI_VOICE_21_REWRITES = {
  'lib/narration/tts.ts': [
    ['        model: servedSpeechModel(voice.model, process.env), // MAI-VOICE-21\n        input', '        model: voice.model,\n        input'],
    ['      model: servedSpeechModel(voice.model, process.env), // MAI-VOICE-21\n      input', '      model: voice.model,\n      input'],
  ],
  'lib/server/studio-voice-router.ts': [
    ['export function buildSpeakBody(text: string, voiceId: string, env: Env = {}): string { // MAI-VOICE-21', 'export function buildSpeakBody(text: string, voiceId: string): string {'],
    ["  return JSON.stringify({ model: servedSpeechModel(voice.model, env), input: text, voice: voice.providerVoice, response_format: 'mp3' }) // MAI-VOICE-21",
      "  return JSON.stringify({ model: voice.model, input: text, voice: voice.providerVoice, response_format: 'mp3' })"],
    ['buildSpeakBody(text, voice, deps.env), gated.userId) // MAI-VOICE-21', 'buildSpeakBody(text, voice), gated.userId)'],
  ],
  'lib/server/studio-voice-provider-adapter.ts': [
    ["    const body = JSON.stringify({ model: servedSpeechModel(voice.model, deps.env), input: input.text, voice: voice.providerVoice, response_format: 'mp3' }) // MAI-VOICE-21",
      "    const body = JSON.stringify({ model: voice.model, input: input.text, voice: voice.providerVoice, response_format: 'mp3' })"],
  ],
  // the newest strip the older chat proofs read the registry and package.json through: two added lines take this change's lines out of both
  'scripts/studio-app-text-strip.mjs': [],
  // two older proofs that read files above against their own commit: they now take this change's lines out first (the second also lets files of registered later changes into the diff)
  'scripts/test-studio-voice-provider-adapter.mjs': [
    ['  eq(stripVoiceSpeechProvider(rel, stripMaiVoice21(rel, read(rel))), base, `strip restores ${rel}`) // MAI-VOICE-21', '  eq(stripVoiceSpeechProvider(rel, read(rel)), base, `strip restores ${rel}`)'],
  ],
  'scripts/test-studio-app-text.mjs': [
    ['const read = rel => (Object.prototype.hasOwnProperty.call(overlay, rel) ? overlay[rel] : stripMaiVoice21(rel, fs.readFileSync(path.join(root, rel), \'utf8\'))) // MAI-VOICE-21',
      'const read = rel => (Object.prototype.hasOwnProperty.call(overlay, rel) ? overlay[rel] : fs.readFileSync(path.join(root, rel), \'utf8\'))'],
    ['    eq(changed.filter(file => !allowed.has(file) && !registry.LATER_CHANGE_FILES.has(file)), [], \'the committed diff against uat holds this change\\\'s files and registered later ones only\') // MAI-VOICE-21',
      '    eq(changed.filter(file => !allowed.has(file)), [], \'the committed diff against uat holds this change\\\'s files only\')'],
  ],
}
export const MAI_VOICE_21_NEW_FILES = ['scripts/studio-mai-voice-21-strip.mjs', 'scripts/test-studio-mai-voice-21.mjs', 'scripts/fixtures/studio-mai-voice-21-keys.json']
/** Every file this change's commit touches (scripts/studio-later-changes.mjs, LATER_CHANGE_FILES). */
export const MAI_VOICE_21_SCOPE_FILES = new Set([...Object.keys(MAI_VOICE_21_REWRITES), ...MAI_VOICE_21_NEW_FILES, REGISTRY, 'package.json', '.env.example'])

/** The file without this change's lines; any other file is returned as it is. */
export function stripMaiVoice21(rel, text) {
  if (typeof text !== 'string') return text
  if (rel === REGISTRY) return text.replace(/^.*import\('\.\/studio-mai-voice-21-strip\.mjs'\).*\/\/ LATER-CHANGE: DECK-1, Studio MAI voice 2\.1\b.*\n/gm, '')
  if (rel === 'package.json') return text.replace(/^ {4}"test:studio-mai-voice-21": "node scripts\/test-studio-mai-voice-21\.mjs",\n/gm, '')
  if (rel === '.env.example') {
    const at = text.indexOf(MAI_VOICE_21_ENV_BLOCK)
    if (at === -1) return text
    const before = text.slice(0, at), after = text.slice(at + MAI_VOICE_21_ENV_BLOCK.length)
    return (before.endsWith('\n\n') ? before.slice(0, -1) : before) + after
  }
  if (!Object.hasOwn(MAI_VOICE_21_REWRITES, rel)) return text
  let out = text
  for (const [has, was] of MAI_VOICE_21_REWRITES[rel]) out = out.replace(has, () => was)
  return out.split('\n').filter(line => !MARKER_RE.test(line)).join('\n')
}
