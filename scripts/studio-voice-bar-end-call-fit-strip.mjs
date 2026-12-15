// Pure zero-I/O strip for OWNER-G voice call top-row 420px End call overflow fix.
// CSS-only fix scoped to [data-studio-voice-call="stage"] .studio-voice-top:has([data-studio-voice-profile-select="true"]).
// Restores every modified file byte-for-byte to origin/uat base 6e0cd082eb45a2881ae63321c85976a2c7c5c1e2.

export const STUDIO_VOICE_BAR_END_CALL_FIT_BASE_COMMIT = '6e0cd082eb45a2881ae63321c85976a2c7c5c1e2'

export const STUDIO_VOICE_BAR_END_CALL_FIT_REGISTRY_LINES = [
  "  ...(await import('./studio-voice-bar-end-call-fit-strip.mjs')).STUDIO_VOICE_BAR_END_CALL_FIT_SCOPE_FILES, // LATER-CHANGE: OWNER-G, keep voice call End call button visible on 420px and narrow columns when voice picker is shown (CSS-only; no new flag; no .env.example block)",
  "  (await import('./studio-voice-bar-end-call-fit-strip.mjs')).stripStudioVoiceBarEndCallFit, // LATER-CHANGE: OWNER-G, keep voice call End call button visible on 420px and narrow columns when voice picker is shown (CSS-only; no new flag; no .env.example block)",
]

export const STUDIO_VOICE_BAR_END_CALL_FIT_SCOPE_FILES = [
  'components/builder/voice-call/voice-call.css',
  'scripts/studio-later-changes.mjs',
  'scripts/studio-voice-bar-end-call-fit-strip.mjs',
  'scripts/test-studio-voice-bar-end-call-fit.mjs',
]

const VOICE_BAR_CSS_BLOCK = [
  '',
  '',
  '/* VOICE-BAR-END-CALL-FIT: keep End call fully visible on 420px and narrower call columns when the voice picker is present (tighten + graceful wrap, 0px horizontal overflow; unchanged when voice picker is absent) */',
  '[data-studio-voice-call="stage"] .studio-voice-top:has([data-studio-voice-profile-select="true"]) { flex-wrap: wrap; row-gap: 6px; column-gap: 6px; padding: 10px 10px; box-sizing: border-box; max-width: 100%; }',
  '[data-studio-voice-call="stage"] .studio-voice-top:has([data-studio-voice-profile-select="true"]) .studio-voice-tools { flex: 1 1 auto; min-width: 0; max-width: 100%; flex-wrap: wrap; justify-content: flex-end; gap: 4px; }',
  '[data-studio-voice-call="stage"] .studio-voice-top:has([data-studio-voice-profile-select="true"]) .studio-voice-chip { padding: 3px 9px 3px 7px; font-size: 12px; }',
  '[data-studio-voice-call="stage"] .studio-voice-top:has([data-studio-voice-profile-select="true"]) .studio-voice-pack { height: 32px; padding: 0 8px; gap: 4px; font-size: 12px; min-width: 0; max-width: 100%; box-sizing: border-box; }',
  '[data-studio-voice-call="stage"] .studio-voice-top:has([data-studio-voice-profile-select="true"]) [data-studio-voice-character] { max-width: 124px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
  '[data-studio-voice-call="stage"] .studio-voice-top:has([data-studio-voice-profile-select="true"]) [data-studio-voice-profile-select="true"] { max-width: 96px; padding: 0 6px; }',
  '[data-studio-voice-call="stage"] .studio-voice-top:has([data-studio-voice-profile-select="true"]) .studio-voice-icon { width: 32px; height: 32px; flex: 0 0 auto; }',
  '@media (max-width: 767px) {',
  '  [data-studio-voice-call="stage"] .studio-voice-top:has([data-studio-voice-profile-select="true"]) .studio-voice-icon { width: 36px; height: 36px; }',
  '  [data-studio-voice-call="stage"] .studio-voice-top:has([data-studio-voice-profile-select="true"]) .studio-voice-pack { height: 36px; }',
  '}',
].join('\n')

function replaceOnce(text, from, to) {
  const at = text.indexOf(from)
  return at === -1 ? text : text.slice(0, at) + to + text.slice(at + from.length)
}

export function stripStudioVoiceBarEndCallFit(rel, text) {
  if (typeof text !== 'string') return text
  if (rel === 'scripts/studio-later-changes.mjs') {
    let out = text
    for (const line of STUDIO_VOICE_BAR_END_CALL_FIT_REGISTRY_LINES) {
      out = replaceOnce(out, line + '\n', '')
      out = replaceOnce(out, line, '')
    }
    return out
  }
  if (rel === 'components/builder/voice-call/voice-call.css') {
    return replaceOnce(text, VOICE_BAR_CSS_BLOCK, '')
  }
  return text
}
