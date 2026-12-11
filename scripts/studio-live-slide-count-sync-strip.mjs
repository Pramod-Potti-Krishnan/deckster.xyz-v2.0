// OWNER-G (PR #678): live slide count sync for @ mentions and chat element directives.
// Default-OFF (NEXT_PUBLIC_STUDIO_LIVE_SLIDE_COUNT_SYNC_ENABLED === "true").
// Plain Node, zero disk or git I/O: restores every modified file byte-for-byte to origin/uat (0db0c6ec2bad0dcec9233631abd97af67e69af42).

export const STUDIO_LIVE_SLIDE_COUNT_SYNC_BASE_COMMIT = "0db0c6ec2bad0dcec9233631abd97af67e69af42"
export const STUDIO_LIVE_SLIDE_COUNT_SYNC_FLAGS = [
  "NEXT_PUBLIC_STUDIO_LIVE_SLIDE_COUNT_SYNC_ENABLED",
]

export const STUDIO_LIVE_SLIDE_COUNT_SYNC_ENV_BLOCK = [
  "# STUDIO LIVE SLIDE COUNT SYNC FOR MENTIONS & DIRECTIVES (OWNER-G, PR #678). Exact \"true\" enables it; default OFF.",
  "# Off: @ mention slide lists and chat elementAdd/elementRefine slide-range checks read slideStructure.slides directly, identical to baseline.",
  "# On: keeps @ mention slide pickers and elementAdd/elementRefine slide bounds synced to live effectiveSlideCount (fixing 0-slide @ menus on duplicated/blank decks and stale indices after add/delete).",
  'NEXT_PUBLIC_STUDIO_LIVE_SLIDE_COUNT_SYNC_ENABLED="false"',
  ""
].join("\n")

const registryModule = "(await import('./studio-live-slide-count-sync-strip.mjs'))"
const registryMark = " // LATER-CHANGE: OWNER-G, live slide count sync for @ mentions and chat element directives (NEXT_PUBLIC_STUDIO_LIVE_SLIDE_COUNT_SYNC_ENABLED)"
export const STUDIO_LIVE_SLIDE_COUNT_SYNC_REGISTRY_LINES = [
  "  ..." + registryModule + ".STUDIO_LIVE_SLIDE_COUNT_SYNC_SCOPE_FILES," + registryMark + "\n",
  "  " + registryModule + ".STUDIO_LIVE_SLIDE_COUNT_SYNC_ENV_BLOCK," + registryMark + "\n",
  "  " + registryModule + ".stripStudioLiveSlideCountSync," + registryMark + "\n",
]

export const STUDIO_LIVE_SLIDE_COUNT_SYNC_SCOPE_FILES = [
  "app/builder/page.tsx",
  "lib/studio-live-slide-list.ts",
  ".env.example",
  "scripts/studio-live-slide-count-sync-strip.mjs",
  "scripts/test-studio-live-slide-list.mjs",
  "scripts/test-studio-kg-consent-me-twins.mjs",
  "scripts/test-studio-row5-browser-ticket.mjs",
  "scripts/studio-later-changes.mjs",
]

const LIVE_SLIDE_COUNT_SYNC_LINE_RE = /^.*(?:\/\/ LIVE-SLIDE-COUNT-SYNC|\/\* LIVE-SLIDE-COUNT-SYNC \*\/\}?)[ \t]*\r?\n/gm

const KG_CONSENT_REVERSE_HUNKS = [
  [
    "import { stripStudioLiveSlideCountSync } from './studio-live-slide-count-sync-strip.mjs' // LIVE-SLIDE-COUNT-SYNC\n",
    "",
  ],
  [
    "  return stripStudioLiveSlideCountSync(rel, readFileSync(new URL('../' + rel, import.meta.url), 'utf8')) // LIVE-SLIDE-COUNT-SYNC\n",
    "  return readFileSync(new URL('../' + rel, import.meta.url), 'utf8')\n",
  ],
]

export function stripStudioLiveSlideCountSync(rel, text) {
  if (typeof text !== "string") return text
  if (rel === "scripts/studio-later-changes.mjs") {
    let out = text
    for (const line of STUDIO_LIVE_SLIDE_COUNT_SYNC_REGISTRY_LINES) {
      out = out.split(line).join("")
    }
    return out
  }
  if (rel === ".env.example") {
    const withSep = "\n" + STUDIO_LIVE_SLIDE_COUNT_SYNC_ENV_BLOCK
    if (text.includes(withSep)) return text.replace(withSep, () => "")
    if (text.includes(STUDIO_LIVE_SLIDE_COUNT_SYNC_ENV_BLOCK)) return text.replace(STUDIO_LIVE_SLIDE_COUNT_SYNC_ENV_BLOCK, () => "")
    return text
  }
  if (rel === "app/builder/page.tsx") {
    return text.replace(LIVE_SLIDE_COUNT_SYNC_LINE_RE, "")
  }
  if (rel === "scripts/test-studio-kg-consent-me-twins.mjs") {
    let out = text
    for (const [added, orig] of KG_CONSENT_REVERSE_HUNKS) {
      const at = out.indexOf(added)
      if (at !== -1) out = out.slice(0, at) + orig + out.slice(at + added.length)
    }
    return out
  }
  return text
}
