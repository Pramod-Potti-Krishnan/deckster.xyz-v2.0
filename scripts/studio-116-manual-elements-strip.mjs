// Test-only comparison helper for Piece 116 (E02-7 E02-8 E02-15, NEXT_PUBLIC_STUDIO_SIMPLE_ELEMENT_FORMS_ENABLED):
// reverses ONLY the exact Piece 116 hunks in lib/studio-replace-picture.ts,
// components/builder/replace-picture/replace-picture-control.tsx, and the 2 wiring lines in
// scripts/test-studio-replace-picture.mjs, in memory, for historical source-pin checks
// (scripts/test-studio-replace-picture.mjs and scripts/test-studio-replace-picture-hero-only.mjs).
//
// Each entry is [label, current116Text, pre116Text], matched strictly ONCE per hunk:
// - Drift (0 matches) or duplication (>1 matches) inside any 116 hunk throws immediately.
// - Every unrelated edit outside the exact 116 hunks is preserved verbatim so downstream
//   historical pin checks still fail red on unexpected edits.
// Plain Node, zero I/O, zero Git calls.

const LIB = 'lib/studio-replace-picture.ts'
const CONTROL = 'components/builder/replace-picture/replace-picture-control.tsx'
const REPLACE_PROOF = 'scripts/test-studio-replace-picture.mjs'

export const MANUAL_ELEMENTS_116_REPLACE_FILES = [LIB, CONTROL]
export const MANUAL_ELEMENTS_116_STRIP_FILES = [LIB, CONTROL, REPLACE_PROOF]

export const MANUAL_ELEMENTS_116_HUNKS = {
  [LIB]: [
    [
      'lib:flag-export',
      "export const STUDIO_REPLACE_SLIDE_PICTURE_ENABLED = replacePictureFlagOn(process.env.NEXT_PUBLIC_STUDIO_REPLACE_SLIDE_PICTURE)\nexport const STUDIO_SIMPLE_ELEMENT_FORMS_ENABLED = replacePictureFlagOn(process.env.NEXT_PUBLIC_STUDIO_SIMPLE_ELEMENT_FORMS_ENABLED)\n",
      "export const STUDIO_REPLACE_SLIDE_PICTURE_ENABLED = replacePictureFlagOn(process.env.NEXT_PUBLIC_STUDIO_REPLACE_SLIDE_PICTURE)\n",
    ],
    [
      'lib:words-decl',
      "const REPLACE_PICTURE_WORDS_BASE: Record<ReplacePictureCode, string> = {\n",
      "export const REPLACE_PICTURE_WORDS: Record<ReplacePictureCode, string> = {\n",
    ],
    [
      'lib:words-switch-block',
      "\nexport const REPLACE_PICTURE_WORDS: Record<ReplacePictureCode, string> = STUDIO_SIMPLE_ELEMENT_FORMS_ENABLED\n"
        + "  ? {\n"
        + "      ...REPLACE_PICTURE_WORDS_BASE,\n"
        + "      VIEW_ONLY_PAGE: 'This deck is open to view only, so its slide picture cannot be changed here.',\n"
        + "      NETWORK_ERROR: 'The connection dropped before the slide picture was saved. Nothing changed. Check your connection and try again.',\n"
        + "      READ_ONLY_SNAPSHOT: 'This is a published copy, which cannot be changed. Open the editable deck to replace its slide picture.',\n"
        + "      ROUTE_UNAVAILABLE: 'Replace slide picture is not available on this server right now. Nothing changed.',\n"
        + "      WRITE_FAILED: 'The slide picture could not be saved. Nothing changed. Try again in a moment.',\n"
        + "      REPAINT_FAILED: 'The new slide picture is saved, but the slide could not redraw it. Reload the deck to see it.',\n"
        + "      NO_BACKGROUND_PICTURE: 'This slide comes from a saved template, which has no slide picture to replace. Nothing changed.',\n"
        + "      PICTURE_DECLINED: 'This slide was designed without a slide picture, so a new one would not show. Choose another design for it to use a slide picture.',\n"
        + "      TIMED_OUT: 'The slide view did not answer in 20 seconds. The slide picture may or may not have been saved. Reload the deck to check, then try again if it is not there.',\n"
        + "      LAYOUT_SWITCH_OFF: 'Replace slide picture is not turned on for this server yet. Nothing changed.',\n"
        + "      NOT_AVAILABLE: 'Replace slide picture is not available for this slide right now. Nothing changed.',\n"
        + "      UNKNOWN: 'The slide picture could not be replaced. Try again in a moment, and reload the deck if it keeps happening.',\n"
        + "    }\n"
        + "  : REPLACE_PICTURE_WORDS_BASE\n",
      "",
    ],
    [
      'lib:url-problem-empty',
      "  empty: STUDIO_SIMPLE_ELEMENT_FORMS_ENABLED ? 'Paste the link to a slide picture.' : 'Paste the link to a picture.',\n",
      "  empty: 'Paste the link to a picture.',\n",
    ],
    [
      'lib:done-words',
      "export const REPLACE_PICTURE_DONE_WORDS = STUDIO_SIMPLE_ELEMENT_FORMS_ENABLED ? 'Slide picture replaced.' : 'Picture replaced.'\n",
      "export const REPLACE_PICTURE_DONE_WORDS = 'Picture replaced.'\n",
    ],
    [
      'lib:target-words-decl',
      "const REPLACE_PICTURE_TARGET_WORDS_BASE: Record<PictureTarget | 'unknown', string> = {\n",
      "export const REPLACE_PICTURE_TARGET_WORDS: Record<PictureTarget | 'unknown', string> = {\n",
    ],
    [
      'lib:target-and-control-words',
      "\nexport const REPLACE_PICTURE_TARGET_WORDS: Record<PictureTarget | 'unknown', string> = STUDIO_SIMPLE_ELEMENT_FORMS_ENABLED\n"
        + "  ? {\n"
        + "      hero_slot: 'This replaces the slide picture in the slide\\'s own picture area. A picture that covers the whole slide is hidden, never deleted. To change an inserted image, select it and use Refine.',\n"
        + "      slide_background: 'This replaces the slide picture used as this slide\\'s background. Pictures already on the slide stay as they are. To change an inserted image, select it and use Refine.',\n"
        + "      unknown: 'This replaces the slide picture in the slide\\'s own picture area. To change an inserted image, select it and use Refine.',\n"
        + "    }\n"
        + "  : REPLACE_PICTURE_TARGET_WORDS_BASE\n"
        + "\nexport const REPLACE_PICTURE_CONTROL_WORDS = STUDIO_SIMPLE_ELEMENT_FORMS_ENABLED\n"
        + "  ? {\n"
        + "      actionLabel: 'Replace slide picture',\n"
        + "      triggerTitle: 'Replace the slide picture on this slide (inserted images use Refine)',\n"
        + "      dialogTitle: 'Replace slide picture',\n"
        + "      urlLabel: 'Slide picture link',\n"
        + "      urlHelp: 'A public https:// link to a slide picture, such as a .jpg, .png or .webp.',\n"
        + "      altPlaceholder: 'What the slide picture shows',\n"
        + "      runningFallback: 'Replacing the slide picture.',\n"
        + "      submitLabel: 'Replace slide picture',\n"
        + "    } as const\n"
        + "  : {\n"
        + "      actionLabel: 'Replace picture',\n"
        + "      triggerTitle: 'Replace the picture on this slide',\n"
        + "      dialogTitle: 'Replace picture',\n"
        + "      urlLabel: 'Picture link',\n"
        + "      urlHelp: 'A public https:// link to a picture, such as a .jpg, .png or .webp.',\n"
        + "      altPlaceholder: 'What the picture shows',\n"
        + "      runningFallback: 'Replacing the picture.',\n"
        + "      submitLabel: 'Replace picture',\n"
        + "    } as const\n",
      "",
    ],
    [
      'lib:stage-writing',
      "  writing: STUDIO_SIMPLE_ELEMENT_FORMS_ENABLED ? 'Saving the slide picture\\u2026' : 'Saving the picture\\u2026',\n",
      "  writing: 'Saving the picture\\u2026',\n",
    ],
    [
      'lib:reasons-decl',
      "const REPLACE_PICTURE_REASONS_BASE = {\n",
      "export const REPLACE_PICTURE_REASONS = {\n",
    ],
    [
      'lib:reasons-switch-block',
      "\nexport const REPLACE_PICTURE_REASONS = STUDIO_SIMPLE_ELEMENT_FORMS_ENABLED\n"
        + "  ? {\n"
        + "      ...REPLACE_PICTURE_REASONS_BASE,\n"
        + "      viewOnly: 'This deck is open to view only, so its slide picture cannot be replaced.',\n"
        + "      preview: 'This is the outline preview. Replace slide picture works on the built deck.',\n"
        + "      template: 'Turn off Template Mode to replace a slide picture.',\n"
        + "      building: 'A build is running. Replace slide picture is available when it finishes.',\n"
        + "      regenerating: 'This slide is being regenerated. Replace slide picture is available when it finishes.',\n"
        + "      busy: 'Studio is busy with another change. Replace slide picture is available when it finishes.',\n"
        + "      mutating: 'Another slide change is in progress. Replace slide picture is available when it finishes.',\n"
        + "      placeholder: 'This slide has not been built yet. Replace slide picture works on a finished slide.',\n"
        + "      notEligible: 'Replace slide picture is not available for this slide.',\n"
        + "    } as const\n"
        + "  : REPLACE_PICTURE_REASONS_BASE\n",
      "",
    ],
  ],
  [CONTROL]: [
    [
      'control:import-control-words',
      "  REPLACE_PICTURE_ALT_MAX,\n  REPLACE_PICTURE_CONTROL_WORDS,\n  REPLACE_PICTURE_STAGE_WORDS,\n",
      "  REPLACE_PICTURE_ALT_MAX,\n  REPLACE_PICTURE_STAGE_WORDS,\n",
    ],
    [
      'control:disabled-reason-label',
      '      <StudioDisabledReason reason={reason} label={REPLACE_PICTURE_CONTROL_WORDS.actionLabel} portalContainer={tooltipContainer}>\n',
      '      <StudioDisabledReason reason={reason} label="Replace picture" portalContainer={tooltipContainer}>\n',
    ],
    [
      'control:trigger-title',
      '          title={blocked ? undefined : REPLACE_PICTURE_CONTROL_WORDS.triggerTitle}\n',
      '          title={blocked ? undefined : "Replace the picture on this slide"}\n',
    ],
    [
      'control:trigger-label',
      '          <span className={labelClassName}>{REPLACE_PICTURE_CONTROL_WORDS.actionLabel}</span>\n',
      '          <span className={labelClassName}>Replace picture</span>\n',
    ],
    [
      'control:dialog-title',
      '            <DialogTitle>{REPLACE_PICTURE_CONTROL_WORDS.dialogTitle}</DialogTitle>\n',
      '            <DialogTitle>Replace picture</DialogTitle>\n',
    ],
    [
      'control:url-label',
      '              <label htmlFor="replace-picture-url">{REPLACE_PICTURE_CONTROL_WORDS.urlLabel}</label>\n',
      '              <label htmlFor="replace-picture-url">Picture link</label>\n',
    ],
    [
      'control:url-help',
      '                : <p id="replace-picture-url-help" data-studio-replace-picture="help">{REPLACE_PICTURE_CONTROL_WORDS.urlHelp}</p>}\n',
      '                : <p id="replace-picture-url-help" data-studio-replace-picture="help">A public https:// link to a picture, such as a .jpg, .png or .webp.</p>}\n',
    ],
    [
      'control:alt-placeholder',
      '                placeholder={REPLACE_PICTURE_CONTROL_WORDS.altPlaceholder}\n',
      '                placeholder="What the picture shows"\n',
    ],
    [
      'control:stage-fallback',
      '                <p data-studio-replace-picture="stage" data-stage={stage ?? "starting"}>{stage ? REPLACE_PICTURE_STAGE_WORDS[stage] : REPLACE_PICTURE_CONTROL_WORDS.runningFallback} {seconds} s</p>\n',
      '                <p data-studio-replace-picture="stage" data-stage={stage ?? "starting"}>{stage ? REPLACE_PICTURE_STAGE_WORDS[stage] : "Replacing the picture."} {seconds} s</p>\n',
    ],
    [
      'control:submit-label',
      '                  {running ? "Replacing..." : REPLACE_PICTURE_CONTROL_WORDS.submitLabel}\n',
      '                  {running ? "Replacing..." : "Replace picture"}\n',
    ],
  ],
  [REPLACE_PROOF]: [
    [
      'proof:import-116-strip',
      "import { undo116ManualElements, MANUAL_ELEMENTS_116_REPLACE_FILES } from './studio-116-manual-elements-strip.mjs'\n",
      "",
    ],
    [
      'proof:read-hook-116-strip',
      "{ const realRead = fs.readFileSync; fs.readFileSync = function (file, ...rest) { const out = realRead.call(this, file, ...rest); const rel = typeof file === 'string' ? path.relative(root, file) : ''; return typeof out === 'string' && MANUAL_ELEMENTS_116_REPLACE_FILES.includes(rel) ? undo116ManualElements(rel, out) : out } }\n",
      "",
    ],
  ],
}

export function undo116ManualElements(rel, source) {
  if (typeof source !== 'string') {
    throw new TypeError('undo116ManualElements expected a string source')
  }
  const hunks = MANUAL_ELEMENTS_116_HUNKS[rel]
  if (!hunks) return source
  let out = source
  for (let i = 0; i < hunks.length; i += 1) {
    const [label, currentText, baseText] = hunks[i]
    const parts = out.split(currentText)
    if (parts.length !== 2) {
      throw new Error(
        `undo116ManualElements drift on ${rel} hunk #${i + 1} (${label}): expected 1 match, found ${parts.length - 1}`,
      )
    }
    out = `${parts[0]}${baseText}${parts[1]}`
  }
  return out
}
