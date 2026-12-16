// OWNER-F (COMP-1 third look): Thinking & working upward gaze rhythm (default OFF).
// Plain node, zero disk/git reads, zero console.*. Restores modified files cleanly and idempotently.
import { stripAvatarComp1Scene } from './studio-avatar-comp1-scene-strip.mjs'

export const AVATAR_THINKING_GAZE_SCOPE_FILES = new Set([
  'lib/avatar-thinking-gaze.ts',
  'lib/studio/voice-v2/companion-compositor.ts',
  'components/builder/voice-call/layered-face.ts',
  'components/builder/voice-call/companion-player.tsx',
  'scripts/test-avatar-thinking-gaze.mjs',
  'scripts/studio-avatar-thinking-gaze-strip.mjs',
  'scripts/studio-later-changes.mjs',
  '.env.example',
])

export const AVATAR_THINKING_GAZE_ENV_BLOCK =
  '# STUDIO AVATAR COMP-1 THINKING GAZE (OWNER-F, COMP-1 third look). Exact "true" enables it; default OFF.\n' +
  '# Off: thinking and working gaze in companion-compositor, layered-face, and companion-player stay 100% identical to baseline.\n' +
  '# On: Maya, Bob, Felix, and all private v2 layered packs use short ~1.4 s upward glances with ~2.5 s warm return to the user and normal blinking (never sideways look_left and never an endless hold).\n' +
  'NEXT_PUBLIC_STUDIO_AVATAR_THINKING_GAZE_ENABLED="false"\n'

export const AVATAR_THINKING_GAZE_REGISTRY_LINES = [
  "  ...(await import('./studio-avatar-thinking-gaze-strip.mjs')).AVATAR_THINKING_GAZE_SCOPE_FILES, // LATER-CHANGE: OWNER-F, COMP-1 third look thinking gaze upward glance rhythm (NEXT_PUBLIC_STUDIO_AVATAR_THINKING_GAZE_ENABLED)\n",
  "  (await import('./studio-avatar-thinking-gaze-strip.mjs')).AVATAR_THINKING_GAZE_ENV_BLOCK, // LATER-CHANGE: OWNER-F, COMP-1 third look thinking gaze upward glance rhythm (NEXT_PUBLIC_STUDIO_AVATAR_THINKING_GAZE_ENABLED)\n",
  "  (await import('./studio-avatar-thinking-gaze-strip.mjs')).stripAvatarThinkingGaze, // LATER-CHANGE: OWNER-F, COMP-1 third look thinking gaze upward glance rhythm (NEXT_PUBLIC_STUDIO_AVATAR_THINKING_GAZE_ENABLED)\n",
]

const FILE_HUNKS = {
  'lib/studio/voice-v2/companion-compositor.ts': [
    [
      'import { isCompanionFace, type CompanionFace, type FaceBrow, type FaceExpression, type FaceEye, type FaceHead, type FaceMouth, type FacePatch, type FaceRecipe, type SpeechTimeline } from "../voice/companion-face";',
      'import { isCompanionFace, type CompanionFace, type FaceExpression, type FaceHead, type FaceMouth, type FacePatch, type FaceRecipe, type SpeechTimeline } from "../voice/companion-face";',
    ],
    [
      '  /** Explicit cue overrides the latest eligible timeline cue. */\n  gesture?: CompanionGesture;\n  reduced?: boolean;\n  /** Optional eye override; omitted preserves default expression recipe behavior. */\n  eyeOverride?: FaceEye;\n  /** Optional brow override; omitted preserves default expression recipe behavior. */\n  browOverride?: FaceBrow;\n}',
      '  /** Explicit cue overrides the latest eligible timeline cue. */\n  gesture?: CompanionGesture;\n  reduced?: boolean;\n}',
    ],
    [
      '  const baseRecipe = recipe(face, input), blink = input.reduced ? "open" : companionBlink(life);\n  const r = input.eyeOverride || input.browOverride ? { ...baseRecipe, eyes: input.eyeOverride ?? baseRecipe.eyes, brows: input.browOverride ?? baseRecipe.brows } : baseRecipe;\n  const eyes = r.eyes === "closed" || blink === "open" ? r.eyes : blink;',
      '  const r = recipe(face, input), blink = input.reduced ? "open" : companionBlink(life);\n  const eyes = r.eyes === "closed" || blink === "open" ? r.eyes : blink;',
    ],
  ],
  'components/builder/voice-call/layered-face.ts': [
    [
      "import { AVATAR_THINKING_GAZE_ENABLED, resolveThinkingGaze } from '@/lib/avatar-thinking-gaze' // AVATAR-THINKING-GAZE\n",
      '',
    ],
    [
      "      const thinkingGaze = AVATAR_THINKING_GAZE_ENABLED ? resolveThinkingGaze({ scene: input.scene, timeSec: input.timeSec, reducedMotion: input.reduced }) : null // AVATAR-THINKING-GAZE\n" +
      "      const plan = composeCompanionFace({ manifest, bodyFrame: input.frame, time: input.timeSec, motionTime: life, expression: sceneExpression(input.scene), mouth: mouth.sample, reduced: input.reduced, ...(thinkingGaze ? { eyeOverride: thinkingGaze.eyes, browOverride: thinkingGaze.brows } : {}) }) // AVATAR-THINKING-GAZE",
      '      const plan = composeCompanionFace({ manifest, bodyFrame: input.frame, time: input.timeSec, motionTime: life, expression: sceneExpression(input.scene), mouth: mouth.sample, reduced: input.reduced })',
    ],
    [
      "    const thinkingGaze = AVATAR_THINKING_GAZE_ENABLED ? resolveThinkingGaze({ scene: input.scene, timeSec: input.timeSec, reducedMotion: input.reduced }) : null // AVATAR-THINKING-GAZE\n" +
      "    const plan = composeCompanionFace({ manifest, bodyFrame: input.frame, time: input.timeSec, motionTime: life, expression: sceneExpression(input.scene), mouth: mouthSample, reduced: (input.reduced && !AVATAR_LIP_SYNC_ENABLED) || (thinkingGaze !== null && !thinkingGaze.allowBlink), ...(thinkingGaze ? { eyeOverride: thinkingGaze.eyes, browOverride: thinkingGaze.brows } : {}) }) // AVATAR-THINKING-GAZE",
      '    const plan = composeCompanionFace({ manifest, bodyFrame: input.frame, time: input.timeSec, motionTime: life, expression: sceneExpression(input.scene), mouth: mouthSample, reduced: input.reduced && !AVATAR_LIP_SYNC_ENABLED }) // AVATAR-FN14',
    ],
  ],
  'components/builder/voice-call/companion-player.tsx': [
    [
      "import { AVATAR_THINKING_GAZE_ENABLED, resolveThinkingGaze, resolveV1ThinkingClip } from '@/lib/avatar-thinking-gaze' // AVATAR-THINKING-GAZE\n",
      '',
    ],
    [
      "    const ask = (name: CompanionScene) => { for (const clip of clipsForScene(name)) store.ensureClip(clip); store.ensureClip('idle_breathe'); if (AVATAR_THINKING_GAZE_ENABLED && (name === 'thinking' || name === 'working')) { store.ensureClip('expr_thinking_front'); store.ensureClip('look_up'); store.ensureClip('blink') } } // AVATAR-THINKING-GAZE",
      "    const ask = (name: CompanionScene) => { for (const clip of clipsForScene(name)) store.ensureClip(clip); store.ensureClip('idle_breathe') }",
    ],
    [
      "    const pickV1Thinking = (now: number, reduced: boolean): { id: string; clip: string } | null => { // AVATAR-THINKING-GAZE\n" +
      "      if (!AVATAR_THINKING_GAZE_ENABLED || painter || currentScene !== 'thinking') return null // AVATAR-THINKING-GAZE\n" +
      "      const elapsedSec = (now - sceneStart) / 1000 // AVATAR-THINKING-GAZE\n" +
      "      const gaze = resolveThinkingGaze({ scene: currentScene, timeSec: elapsedSec, reducedMotion: reduced }) // AVATAR-THINKING-GAZE\n" +
      "      if (!gaze) return null // AVATAR-THINKING-GAZE\n" +
      "      if (reduced) { // AVATAR-THINKING-GAZE\n" +
      "        const stillClipName = resolveV1ThinkingClip(loaded.manifest.clips, 0) // AVATAR-THINKING-GAZE\n" +
      "        const stillClip = clipOf(stillClipName) // AVATAR-THINKING-GAZE\n" +
      "        const holdIdx = stillClip.hold ?? stillClip.frames.length - 1 // AVATAR-THINKING-GAZE\n" +
      "        return { id: stillClip.frames[Math.max(0, Math.min(holdIdx, stillClip.frames.length - 1))] ?? loaded.manifest.neutral, clip: clipName(stillClipName) } // AVATAR-THINKING-GAZE\n" +
      "      } // AVATAR-THINKING-GAZE\n" +
      "      if (gaze.phase === 'glance_up') { // AVATAR-THINKING-GAZE\n" +
      "        overlay = null // AVATAR-THINKING-GAZE\n" +
      "        const glanceClipName = resolveV1ThinkingClip(loaded.manifest.clips, gaze.glanceIndex) // AVATAR-THINKING-GAZE\n" +
      "        const glanceClip = clipOf(glanceClipName) // AVATAR-THINKING-GAZE\n" +
      "        const holdIdx = glanceClip.hold ?? glanceClip.frames.length - 1 // AVATAR-THINKING-GAZE\n" +
      "        return { id: glanceClip.frames[Math.max(0, Math.min(holdIdx, glanceClip.frames.length - 1))] ?? loaded.manifest.neutral, clip: clipName(glanceClipName) } // AVATAR-THINKING-GAZE\n" +
      "      } // AVATAR-THINKING-GAZE\n" +
      "      if (overlay) { // AVATAR-THINKING-GAZE\n" +
      "        const clip = clipOf(overlay.clip), elapsed = (now - overlay.start) / 1000 // AVATAR-THINKING-GAZE\n" +
      "        if (elapsed < clipDurationSec(clip)) { // AVATAR-THINKING-GAZE\n" +
      "          const index = stepFrameIndex(clip, 'once', elapsed) // AVATAR-THINKING-GAZE\n" +
      "          return { id: clip.frames[overlay.reverse ? clip.frames.length - 1 - index : index]!, clip: clipName(overlay.clip) } // AVATAR-THINKING-GAZE\n" +
      "        } // AVATAR-THINKING-GAZE\n" +
      "        overlay = null // AVATAR-THINKING-GAZE\n" +
      "      } // AVATAR-THINKING-GAZE\n" +
      "      if (gaze.allowBlink) { // AVATAR-THINKING-GAZE\n" +
      "        if (nextBlink === null) nextBlink = now + nextDelayMs(BLINK_EVERY_MS, Math.random()) // AVATAR-THINKING-GAZE\n" +
      "        else if (now >= nextBlink && !overlay) { overlay = { clip: 'blink', reverse: false, start: now }; nextBlink = now + nextDelayMs(BLINK_EVERY_MS, Math.random()) } // AVATAR-THINKING-GAZE\n" +
      "      } // AVATAR-THINKING-GAZE\n" +
      "      const baseClip = clipOf('idle_breathe') // AVATAR-THINKING-GAZE\n" +
      "      const idx = stepFrameIndex(baseClip, 'loop', elapsedSec) // AVATAR-THINKING-GAZE\n" +
      "      return { id: baseClip.frames[idx] ?? loaded.manifest.neutral, clip: clipName('idle_breathe') } // AVATAR-THINKING-GAZE\n" +
      "    } // AVATAR-THINKING-GAZE\n",
      '',
    ],
    [
      "      const v1Thinking = pickV1Thinking(now, reduced) // AVATAR-THINKING-GAZE\n      if (v1Thinking) return v1Thinking // AVATAR-THINKING-GAZE\n",
      '',
    ],
    [
      "      const v1Thinking = pickV1Thinking(now, reduced) // AVATAR-THINKING-GAZE\n      if (v1Thinking) return v1Thinking // AVATAR-THINKING-GAZE\n",
      '',
    ],
  ],
}

export function stripAvatarThinkingGaze(rel, text) {
  if (typeof text !== 'string') return text
  if (rel === 'scripts/studio-later-changes.mjs') {
    let reg = text
    for (const line of AVATAR_THINKING_GAZE_REGISTRY_LINES) {
      const at = reg.indexOf(line)
      if (at >= 0) reg = reg.slice(0, at) + reg.slice(at + line.length)
    }
    return reg
  }
  if (rel === '.env.example') {
    const needle = '\n' + AVATAR_THINKING_GAZE_ENV_BLOCK
    const at = text.indexOf(needle)
    return at >= 0 ? text.slice(0, at) + text.slice(at + needle.length) : text
  }
  if (!Object.prototype.hasOwnProperty.call(FILE_HUNKS, rel)) return text
  let out = text
  for (const [needle, repl] of FILE_HUNKS[rel]) {
    if (out.includes(needle)) out = out.replace(needle, repl)
  }
  if (out !== text && (rel === 'components/builder/voice-call/companion-player.tsx' || rel === 'components/builder/voice-call/layered-face.ts')) {
    return stripAvatarComp1Scene(rel, out)
  }
  return out
}
