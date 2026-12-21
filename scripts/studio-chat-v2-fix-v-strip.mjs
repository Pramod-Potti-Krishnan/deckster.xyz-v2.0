// PK-2012-P slice V (DECK-1, 21 Dec 2026; PK: "all 11 fixes"): F1, one "Show canvas" in the Maya header, a "Back to Maya" pill on the canvas, and no "Slides | Director" strip under the new chat. Same switch as PK-2012-K:
// NEXT_PUBLIC_STUDIO_CHAT_V2 (exact "true", default off, build-time; counts only with NEXT_PUBLIC_STUDIO_V4_SHELL). No new flag. Off, every file draws and does exactly what it did.
// Every line this change adds to an EXISTING file carries the marker CHAT-V2-FIX-V (matched as a whole token: K's CHAT-V2, the L slices' CHAT-V2-MID-A to -D and the other P slices' CHAT-V2-FIX-R, -M and -K do not match it, and it
// matches none of theirs). In the Builder page every marked line is a pure insertion, so taking the marked lines out gives the base byte for byte. The Maya header (K's file) is the one place a line is REPLACED (its gate
// "Show canvas" line and the import of that line): CHAT_V2_FIX_V_REWRITES holds [the text a line has now, the text it had before], so putting them back and taking out the marked lines gives the base too. Two older files
// are widened too, because they read every slice's lines: slice C's strip (the page lines of the PK-2012-P slices come out there too, as in K's strip; slices B's and C's identity checks read the page through it) and
// PASS3-POLISH-D's page pin (put back by CHAT_V2_FIX_V_REWRITES), and slice R's test reads the registry and package.json through this strip first. The first two are written for every PK-2012-P slice (FIX-A to FIX-Z), so the slices that need the same line can carry the identical one. (K's strip needs the PK-2012-P
// registry lines taken out, slice M's one marked line does that; slice C's identity check counts the PK-2012-P slices' lines as registered, slice R's one line does that: this change carries neither.)
// How the older pins reach it: this change REGISTERS its files and this strip (scripts/studio-later-changes.mjs, two lines). Plain node, no imports, nothing read from disk or git here.

export const CHAT_V2_FIX_V_FLAG = 'NEXT_PUBLIC_STUDIO_CHAT_V2'
export const CHAT_V2_FIX_V_MARKER = 'CHAT-V2-FIX-V'
/** The marker as a WHOLE token: CHAT-V2-FIX-V is this change's; CHAT-V2, CHAT-V2-MID-C, CHAT-V2-FIX-M and CHAT-V2-FIX-VX are not. */
export const CHAT_V2_FIX_V_MARKER_RE = /(?<![\w-])CHAT-V2-FIX-V(?![\w-])/

const PAGE = 'app/builder/page.tsx'
const HEADER = 'components/builder/chat-v2/studio-chat-v2-header.tsx'
const REGISTRY = 'scripts/studio-later-changes.mjs'

/** Existing app files that get marked lines. */
export const CHAT_V2_FIX_V_FILES = [PAGE, HEADER]

/** [the text the file has now, the text it had before] for the lines that are replaced, not inserted (put back before the marked lines come out). */
export const CHAT_V2_FIX_V_REWRITES = {
  'scripts/test-studio-pass3-polish-d.mjs': [ // PASS3-POLISH-D's page pin: the h1 line is the container's first child and the strip is the next BASE line; the wrapper this change adds between them is a marked line, so the pin skips marked lines (and its h1 mutant moves the h1 past the strips)
    ["  match(lines.slice(h1At + 1).find(line => !/(?<![\\w-])CHAT-V2-FIX-[A-Z](?![\\w-])/.test(line)), /^ {10}\\{studioPopupsV2 && !workspaceLayout\\.dualPane && \\($/, a('and right before the base children')) // CHAT-V2-FIX-V (PK-2012-P slice V): the lines of the PK-2012-P slices (marked CHAT-V2-FIX-A to -Z) that may sit between are not base children\n", "  match(lines[h1At + 1], /^ {10}\\{studioPopupsV2 && !workspaceLayout\\.dualPane && \\($/, a('and right before the base children'))\n"],
    ["await mutant('page: the h1 moved below the base children', [[PAGE, '          ' + H1_LINE + '\\n', ''], [PAGE, '          {studioShell && showStudioInspectorTabs && (', '          ' + H1_LINE + '\\n          {studioShell && showStudioInspectorTabs && (']]) // CHAT-V2-FIX-V (PK-2012-P slice V): the strips are wrapped by a marked line now, so the h1 is moved past them instead of swapped with the first\n", "await mutant('page: the h1 moved below the base children', [[PAGE, '          ' + H1_LINE + '\\n          {studioPopupsV2 && !workspaceLayout.dualPane && (', '          {studioPopupsV2 && !workspaceLayout.dualPane && (\\n          ' + H1_LINE]])\n"],
  ],
  'scripts/test-studio-chat-v2-fix-r.mjs': [ // slice R's test: its switch-off identity of the registry and package.json reads them with this change's lines put aside first (one import line, one rewritten line)
    ["    const base = baseSource(rel), now = stripChatV2FixV(rel, read(rel)) // CHAT-V2-FIX-V (PK-2012-P slice V): slice V's registry and package.json lines are put aside first", "    const base = baseSource(rel), now = read(rel)"],
  ],
  [HEADER]: [
    [
      'import { StudioChatV2ShowCanvas } from "./studio-chat-v2-fix-v" // CHAT-V2-FIX-V (PK-2012-P slice V): the one "Show canvas", in place of the gate\'s own button\n',
      'import { STUDIO_STAGE_OPEN_GATE_ENABLED, StudioStageShowCanvas } from "../chat/studio-stage-show-canvas"\n',
    ],
    [
      '        <StudioChatV2ShowCanvas />{/* CHAT-V2-FIX-V (PK-2012-P slice V, F1): the one "Show canvas": while the stage gate holds the stage back (as the gate\'s own button did) and, in a narrow window, whenever the chat is on show */}\n',
      '        {STUDIO_STAGE_OPEN_GATE_ENABLED ? <StudioStageShowCanvas /> : null}\n',
    ],
  ],
}

/** The older proofs widened (each put back by CHAT_V2_FIX_V_REWRITES): PASS3-POLISH-D's page pin (two lines) and slice R's test (an import and one line: its registry and package.json identity reads them with this change's lines put aside first). Slice C's identity check and slice M's test need nothing from this change: slice R's one line in slice C's check already counts the PK-2012-P slices' lines as registered, and every line this change adds to the page says "PK-2012-P slice V". */
export const CHAT_V2_FIX_V_PIN_FILES = ['scripts/test-studio-pass3-polish-d.mjs', 'scripts/test-studio-chat-v2-fix-r.mjs']
/** The older strip widened by one line: slice C's takes the PK-2012-P slices' page lines out too (K's already did; K's registry rule was widened by slice M's one marked line, which this change relies on and does not repeat). */
export const CHAT_V2_FIX_V_STRIP_FILES = ['scripts/studio-chat-v2-mid-c-strip.mjs']

/** New files (no base text to put back). */
export const CHAT_V2_FIX_V_NEW_FILES = [
  'lib/studio-chat-v2-fix-v.ts',
  'components/builder/chat-v2/studio-chat-v2-fix-v.tsx',
  'components/builder/chat-v2/studio-chat-v2-fix-v.css',
  'scripts/studio-chat-v2-fix-v-strip.mjs',
  'scripts/test-studio-chat-v2-fix-v.mjs',
]

/** Every file this change's commit touches: what the older scope checks skip once the registry names it (scripts/studio-later-changes.mjs, LATER_CHANGE_FILES). */
export const CHAT_V2_FIX_V_SCOPE_FILES = new Set([...CHAT_V2_FIX_V_FILES, ...CHAT_V2_FIX_V_PIN_FILES, ...CHAT_V2_FIX_V_STRIP_FILES, ...CHAT_V2_FIX_V_NEW_FILES, REGISTRY, 'package.json'])

/** The file without this change's lines: a replaced line put back, then every marked line taken out (and this change's two registry lines and one package.json line). Any other file is returned as it is. */
export function stripChatV2FixV(rel, text) {
  if (typeof text !== 'string') return text
  if (rel === REGISTRY) return text.replace(/^.*import\('\.\/studio-chat-v2-fix-v-strip\.mjs'\).*\/\/ LATER-CHANGE: DECK-1, PK-2012-P slice V\b.*\n/gm, '')
  if (rel === 'package.json') return text.replace(/^ {4}"test:studio-chat-v2-fix-v": "node scripts\/test-studio-chat-v2-fix-v\.mjs",\n/gm, '')
  if (!CHAT_V2_FIX_V_FILES.includes(rel) && !(rel in CHAT_V2_FIX_V_REWRITES)) return text
  let out = text
  for (const [has, was] of CHAT_V2_FIX_V_REWRITES[rel] || []) out = out.replace(has, () => was)
  return out.split('\n').filter(line => !CHAT_V2_FIX_V_MARKER_RE.test(line)).join('\n')
}
