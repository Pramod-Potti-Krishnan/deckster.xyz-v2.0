// PK-2012-L slice D (DECK-1, 21 Dec 2026, PK approved PROGRAM-HEART's "Studio Chat · The Middle"): the welcome states of the Studio chat thread. Behind PK-2012-K's switch, NEXT_PUBLIC_STUDIO_CHAT_V2
// (studioChatV2On(): exact "true", build time, Studio shell only, default off). Off, nothing here is reached: every line this slice adds to an existing file carries the marker CHAT-V2-MID-D.
//
// U2  first visit, a new deck: Maya's photo (44 px, teal ring), "What are we making?", one line of help, the three starters (each a label and a line under it), one line under the starters
//     ("A starter puts an editable draft in the box. Nothing is sent until you press Send."), and, while Maya is busy, the starters wait ("Maya is working. Starters will be available when this step finishes.").
// U3  an open deck with no history: "Your current presentation · N slides", "What would you like to change?", one line of help and the three change starters. The "Copied from..." and "Imported from
//     PowerPoint" strips stay where they are, above the thread (the page draws them; this slice does not touch them).
// U16 calls default to Maya: lib/studio-voice-call-ui.ts reads chatV2CompanionDefault() from its own marked line (that file is import-free by design, so the switch is read there with literal env reads).
//
// The starters' labels, lines and drafts are the welcome's own (studio-welcome.tsx passes STARTERS and CONTINUATION_STARTERS in, so a starter puts the same editable draft in the box as before and nothing is sent).
// Only NEW words and the speaker name say Maya (PK's confirmed default 4); the existing strings that say Director wait for the separate copy item.
// Pure: no React, no clock, no network.

/** The words the design page draws, exactly. */
export const MID_D_WORDS = {
  heading: 'What are we making?',
  help: "Tell me the topic, who it's for and what they should take away.",
  idleHint: 'A starter puts an editable draft in the box. Nothing is sent until you press Send.',
  busyHint: 'Maya is working. Starters will be available when this step finishes.',
  continuingHeading: 'What would you like to change?',
  continuingHelp: 'Name the slide or section, and the message you want to improve.',
  presentation: 'Your current presentation',
  startersLabel: 'Starting points',
  firstRunLabel: 'Getting started with your presentation',
  continuingLabel: 'Continue with your presentation',
} as const

/** "Your current presentation · 10 slides"; without a usable count, just "Your current presentation". */
export function midDEyebrow(slideCount: number | null | undefined): string {
  const count = typeof slideCount === 'number' && Number.isInteger(slideCount) && slideCount > 0 ? slideCount : null
  return count === null ? MID_D_WORDS.presentation : `${MID_D_WORDS.presentation} · ${count} ${count === 1 ? 'slide' : 'slides'}`
}

export type MidDWelcomeKind = 'first-run' | 'new' | 'continuing'
/** Which welcome: an open deck (continuing) wins; else the first-run head (STUDIO_FIRST_RUN_V2, starters drawn apart after it); else the one-block welcome. */
export function midDWelcomeKind(input: { firstRun?: boolean; continuing?: boolean }): MidDWelcomeKind {
  if (input.continuing) return 'continuing'
  return input.firstRun ? 'first-run' : 'new'
}

/**
 * The line under the starters. Busy: the status line, on every welcome (starters are disabled, and the line says why). Idle: only the first visit says what a starter does; an open deck's welcome has no line there.
 */
export function midDHint(input: { busy: boolean; kind: MidDWelcomeKind }): string | null {
  if (input.busy) return MID_D_WORDS.busyHint
  return input.kind === 'continuing' ? null : MID_D_WORDS.idleHint
}

/** The line icon of each starter (lucide names; one weight). An id this slice does not know gets none. */
export const MID_D_STARTER_ICONS: Readonly<Record<string, 'Lightbulb' | 'ListChecks' | 'AlignLeft' | 'PenLine' | 'RotateCw'>> = {
  pitch: 'Lightbulb',
  update: 'ListChecks',
  explain: 'AlignLeft',
  'refine-message': 'PenLine',
  'review-story': 'AlignLeft',
  'update-content': 'RotateCw',
}

/** U16: the companion a build defaults to when nothing is set. Maya with the switch on; the old default (Felix) is lib/studio-voice-call-ui.ts DEFAULT_COMPANION and stays. */
export const MID_D_CALL_DEFAULT = 'maya'
