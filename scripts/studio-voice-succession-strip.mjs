// DECK-1 (25 Dec 2026; the architect's ruling on the end of microsoft/mai-voice-2-flash on 31 Dec): the voices Ava and Andrew run on that model. This change adds its OWN build flag,
// NEXT_PUBLIC_STUDIO_VOICE_SUCCESSION_ENABLED (exact "true", default off, build-time). Off: nothing changes; every added line is behind the flag, and the server's speech routes read it from the environment they are handed.
// On: Ava and Andrew stay in the narration table as they are (what was recorded in them is still found), no picker offers them, nothing new is recorded or spoken in them, and the
// whole deck moves to the successor in one step (lib/studio-voice-succession.ts holds the pair, the only place it is written).
// Every line this change adds to an EXISTING app file carries the marker VOICE-SUCCESSION (matched as a whole token). Most are pure insertions; the few that are not are lines of display code
// that pick between the base's list and the shown one, put back by exact text from VOICE_SUCCESSION_REWRITES before the marked lines come out. Taking the marked lines out gives the base's file
// byte for byte; scripts/test-studio-voice-succession.mjs proves it against VOICE_SUCCESSION_BASE_COMMIT.
// How the older pins reach it: this change REGISTERS its files, its strip and its .env.example block (scripts/studio-later-changes.mjs, three lines). Plain node, no imports, nothing read from disk or git here.

export const VOICE_SUCCESSION_FLAG = 'NEXT_PUBLIC_STUDIO_VOICE_SUCCESSION_ENABLED'
export const VOICE_SUCCESSION_MARKER = 'VOICE-SUCCESSION'
/** The marker as a WHOLE token. */
export const VOICE_SUCCESSION_MARKER_RE = /(?<![\w-])VOICE-SUCCESSION(?![\w-])/
/** uat when this change was made (origin/uat 9b1380b5). */
export const VOICE_SUCCESSION_BASE_COMMIT = '9b1380b534370c4ddb2264d62869edb4e6ec08bd'

export const VOICE_SUCCESSION_ENV_BLOCK = `# STUDIO VOICE SUCCESSION (DECK-1, 25 Dec 2026: microsoft/mai-voice-2-flash ends on 31 Dec, and the voices Ava and Andrew run on it). On for the exact value
# "true"; default off, and then every voice, list, recording and call is what it was. Build-time value: change it on Vercel and redeploy (the server's live-call
# routes read the same name at run time). On: Ava and Andrew stay only to PLAY what was already recorded in them (no recording is rewritten, nothing is moved).
# No picker offers them; their successors (lib/studio-voice-succession.ts, the one place the pair is written; provisional, cost and start-up time not yet
# measured) are voices of their own. A deck still on Ava or Andrew says so and offers one button that switches the whole deck to the successor; nothing new is
# recorded, sampled or spoken in a retired voice, and no deck mixes the two. The live call has no recordings: an old id speaks as its successor.
NEXT_PUBLIC_STUDIO_VOICE_SUCCESSION_ENABLED="false"
`

const REGISTRY = 'scripts/studio-later-changes.mjs'

/** Existing files that get marked lines. */
export const VOICE_SUCCESSION_FILES = [
  'lib/narration/voices.ts',
  'lib/narration/tts.ts',
  'app/api/narration/voice/route.ts',
  'app/api/narration/voice/sample/[voiceId]/route.ts',
  'app/api/narration/render/route.ts',
  'app/api/narration/speak/route.ts',
  'lib/server/studio-voice-router.ts',
  'lib/server/studio-voice-provider-adapter.ts',
  'components/narration-voice-picker.tsx',
  'components/builder/voice-call/voice-call-stage.tsx',
  'components/builder/voice-call/companion-call-menu.tsx',
  'components/settings/profile-companions-section.tsx',
  'components/studio-personal/intelligence-p2.tsx',
]

/** [the text a line has now, the text it had before] for each line this change rewrote rather than added (put back before the marked lines come out). */
export const VOICE_SUCCESSION_REWRITES = {
  "components/builder/voice-call/companion-call-menu.tsx": [
    ["      const audio = new Audio((STUDIO_VOICE_SUCCESSION_ENABLED && successorSampleUrl(id)) || voiceSampleUrl(id)) // VOICE-SUCCESSION",
      "      const audio = new Audio(voiceSampleUrl(id))"],
    ["            {(STUDIO_VOICE_SUCCESSION_ENABLED ? liveCallVoiceEntries(VOICE_CALL_MENU_VOICES, successor => ({ name: successor.name, trait: successor.trait })) : VOICE_CALL_MENU_VOICES).map(voice => { // VOICE-SUCCESSION",
      "            {VOICE_CALL_MENU_VOICES.map(voice => {"],
  ],
  "components/builder/voice-call/voice-call-stage.tsx": [
    ["                {(STUDIO_VOICE_SUCCESSION_ENABLED ? liveCallVoiceEntries(voiceProfile.voiceChoices, successor => ({ label: successor.name, description: successor.short })) : voiceProfile.voiceChoices).map(choice => <option key={choice.id} value={choice.id}>{choice.label}</option>) /* VOICE-SUCCESSION */}",
      "                {voiceProfile.voiceChoices.map(choice => <option key={choice.id} value={choice.id}>{choice.label}</option>)}"],
  ],
  "components/narration-voice-picker.tsx": [
    ["            ? `Narrated by ${voices.find((v) => v.id === effective)?.name ?? (STUDIO_VOICE_SUCCESSION_ENABLED && retiredVoice?.id === effective ? retiredVoice.name : effective)}` // VOICE-SUCCESSION: a retired voice is no longer in the list, its name comes from the voice answer",
      "            ? `Narrated by ${voices.find((v) => v.id === effective)?.name ?? effective}`"],
  ],
  "components/settings/profile-companions-section.tsx": [
    ["      const url = (STUDIO_VOICE_SUCCESSION_ENABLED && successorSampleUrl(card.voiceId)) || voiceSampleUrl(card.voiceId) // VOICE-SUCCESSION",
      "      const url = voiceSampleUrl(card.voiceId)"],
    ["                    {STUDIO_VOICE_SUCCESSION_ENABLED ? liveCallVoiceLabel(card.voiceId, card.voiceLabel) : card.voiceLabel /* VOICE-SUCCESSION */}",
      "                    {card.voiceLabel}"],
    ["                      {(STUDIO_VOICE_SUCCESSION_ENABLED ? liveCallVoiceEntries(PROFILE_VOICE_OPTIONS, (successor) => ({ name: successor.name, label: `${successor.name} — ${successor.short}` })) : PROFILE_VOICE_OPTIONS).map((voice) => { // VOICE-SUCCESSION",
      "                      {PROFILE_VOICE_OPTIONS.map((voice) => {"],
  ],
  "components/studio-personal/intelligence-p2.tsx": [
    ["    <ul>{(STUDIO_VOICE_SUCCESSION_ENABLED ? P2_VOICE_MODELS.map(model => ({ ...model, voices: offeredVoices(model.voices) })).filter(model => model.voices.length > 0) : P2_VOICE_MODELS).map(model => <li key={model.id}><strong>{model.name}</strong><span>{model.provider} · {model.voices.map(voice => voice.name).join(\", \")}</span></li>) /* VOICE-SUCCESSION */}</ul>",
      "    <ul>{P2_VOICE_MODELS.map(model => <li key={model.id}><strong>{model.name}</strong><span>{model.provider} · {model.voices.map(voice => voice.name).join(\", \")}</span></li>)}</ul>"],
  ],
}

/** The older proofs this change teaches (their read line rewritten to read files without this change's lines first). */
export const VOICE_SUCCESSION_PIN_FILES = []

/** New files (no base text to put back). */
export const VOICE_SUCCESSION_NEW_FILES = [
  'lib/studio-voice-succession.ts',
  'components/narration-voice-retired-note.tsx',
  'scripts/studio-voice-succession-strip.mjs',
  'scripts/test-studio-voice-succession.mjs',
]

/** Every file this change's commit touches: what the older scope checks skip once the registry names it (scripts/studio-later-changes.mjs, LATER_CHANGE_FILES). */
export const VOICE_SUCCESSION_SCOPE_FILES = new Set([...VOICE_SUCCESSION_FILES, ...VOICE_SUCCESSION_PIN_FILES, ...VOICE_SUCCESSION_NEW_FILES, REGISTRY, 'package.json', '.env.example'])

/** The file without this change's lines: the put-backs of its rewritten lines, then every marked line (and this change's registry lines, package.json line and .env.example block). Any other file is returned as it is. */
export function stripVoiceSuccession(rel, text) {
  if (typeof text !== 'string') return text
  if (rel === REGISTRY) return text.replace(/^.*import\('\.\/studio-voice-succession-strip\.mjs'\).*\/\/ LATER-CHANGE: DECK-1, Studio voice succession\b.*\n/gm, '')
  if (rel === 'package.json') return text.replace(/^ {4}"test:studio-voice-succession": "node scripts\/test-studio-voice-succession\.mjs",\n/gm, '')
  if (rel === '.env.example') {
    const at = text.indexOf(VOICE_SUCCESSION_ENV_BLOCK)
    if (at === -1) return text
    const before = text.slice(0, at), after = text.slice(at + VOICE_SUCCESSION_ENV_BLOCK.length)
    return (before.endsWith('\n\n') ? before.slice(0, -1) : before) + after
  }
  if (!VOICE_SUCCESSION_FILES.includes(rel) && !VOICE_SUCCESSION_PIN_FILES.includes(rel)) return text
  let out = text
  for (const [has, was] of VOICE_SUCCESSION_REWRITES[rel] || []) out = out.replace(has, () => was)
  return out.split('\n').filter(line => !VOICE_SUCCESSION_MARKER_RE.test(line)).join('\n')
}
