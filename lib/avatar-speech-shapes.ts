// COMP-1 Speech Shapes Lip Movement (CA2-327, OWNER-F, CHIEF-ARCHITECT DESIGN.md).
// Pure, import-free, zero DOM/React, zero console.*: safe to run in a bare vm or browser animation frame.
// Feature flag: NEXT_PUBLIC_STUDIO_AVATAR_SPEECH_SHAPES_ENABLED (exact "true", default OFF).
// Ports reference/al.py, reference/last.py, reference/mouth.py, and reference/classes.json.

export const AVATAR_SPEECH_SHAPES_FLAG = 'NEXT_PUBLIC_STUDIO_AVATAR_SPEECH_SHAPES_ENABLED'
/** Read as a literal so Next.js can inline it into client bundles; safe when `process` is absent. */
export const AVATAR_SPEECH_SHAPES_ENABLED =
  typeof process !== 'undefined' && process.env.NEXT_PUBLIC_STUDIO_AVATAR_SPEECH_SHAPES_ENABLED === 'true'

/** Strict flag check: exact string "true" only. */
export function avatarSpeechShapesOn(env: Readonly<Record<string, string | undefined>> | null | undefined): boolean {
  return Boolean(env && env[AVATAR_SPEECH_SHAPES_FLAG] === 'true')
}

export const CMUDICT_COMPACT_URL = '/speech-shapes/cmudict/cmudict.compact.txt'

export * from './avatar-sdk/avatar-speech-shapes'
