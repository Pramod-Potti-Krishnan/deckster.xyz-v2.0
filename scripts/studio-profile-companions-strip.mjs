// OWNER-G (CA2-231 / COMP-2, AV-G5 + AV-G9): Profile page Companions grid, primary selection, and /studio/companions redirect.
// Default-OFF (NEXT_PUBLIC_STUDIO_PROFILE_COMPANIONS_ENABLED === "true").
// Plain Node, zero disk or git I/O: restores every modified file byte-for-byte to origin/uat (e7ceb00e1285000356c3e488c740e3697de2d9fb).

export const STUDIO_PROFILE_COMPANIONS_BASE_COMMIT = "e7ceb00e1285000356c3e488c740e3697de2d9fb"
export const STUDIO_PROFILE_COMPANIONS_FLAGS = [
  "NEXT_PUBLIC_STUDIO_PROFILE_COMPANIONS_ENABLED",
]

export const STUDIO_PROFILE_COMPANIONS_ENV_BLOCK = [
  '# STUDIO PROFILE COMPANIONS (OWNER-G, CA2-231 / COMP-2, AV-G5 + AV-G9). Exact "true" enables it; default OFF.',
  "# Off: profile page renders identically to baseline with zero companion requests, and /studio/companions keeps its existing routing.",
  '# On: adds the "Companions" grid to /settings/profile (stock + owner\'s private companions, exactly one PRIMARY first in DOM, Make primary & private Edit profile via /api/avatar/companions, pre-rendered voice sample preview <= 4s) and redirects /studio/companions to /settings/profile#companions.',
  'NEXT_PUBLIC_STUDIO_PROFILE_COMPANIONS_ENABLED="false"',
  "",
].join("\n")

const registryModule = "(await import('./studio-profile-companions-strip.mjs'))"
const registryMark =
  " // LATER-CHANGE: OWNER-G, CA2-231 COMP-2 profile page companions grid, primary selection and /studio/companions redirect (NEXT_PUBLIC_STUDIO_PROFILE_COMPANIONS_ENABLED)"

export const STUDIO_PROFILE_COMPANIONS_REGISTRY_LINES = [
  "  ..." + registryModule + ".STUDIO_PROFILE_COMPANIONS_SCOPE_FILES," + registryMark + "\n",
  "  " + registryModule + ".STUDIO_PROFILE_COMPANIONS_ENV_BLOCK," + registryMark + "\n",
  "  " + registryModule + ".stripStudioProfileCompanions," + registryMark + "\n",
]

export const STUDIO_PROFILE_COMPANIONS_SCOPE_FILES = [
  "lib/studio-profile-companions.ts",
  "components/settings/profile-companions-section.tsx",
  "components/settings/studio-p2-profile-page.tsx",
  "app/(app)/settings/profile/page.tsx",
  "app/(app)/studio/companions/page.tsx",
  ".env.example",
  "scripts/studio-later-changes.mjs",
  "scripts/studio-profile-companions-strip.mjs",
  "scripts/test-studio-profile-companions.mjs",
  "scripts/test-studio-p2-profile-page.mjs",
]

const MARKED_LINE_RE = /^.*(?:\/\/ PROFILE-COMPANIONS|\{\/\* PROFILE-COMPANIONS \*\/\})[ \t]*\r?\n/gm

const P2_PROFILE_TEST_REVERSE_HUNKS = [
  [
    "import { stripStudioProfileCompanions } from './studio-profile-companions-strip.mjs' // LATER-CHANGES: registry read (PROFILE-COMPANIONS): peel COMP-2 profile companion insertions before older strips\n",
    "",
  ],
  [
    "const read = rel => stripVoiceCore(rel, stripStudioCard4FirmLogo(rel, stripStudioProfileCompanions(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8')))) // LATER-CHANGES: registry read (PROFILE-COMPANIONS): innermost, so older strips see the file as it was before this change\n",
    "const read = rel => stripVoiceCore(rel, stripStudioCard4FirmLogo(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8'))) // LATER-CHANGES: registry read (CARD4-FIRM-LOGO): innermost, so older strips see the file as it was before this change\n",
  ],
]

export function stripStudioProfileCompanions(rel, text) {
  if (typeof text !== "string") return text
  if (rel === "scripts/studio-later-changes.mjs") {
    let out = text
    for (const line of STUDIO_PROFILE_COMPANIONS_REGISTRY_LINES) {
      out = out.split(line).join("")
    }
    return out
  }
  if (rel === ".env.example") {
    const withSep = "\n" + STUDIO_PROFILE_COMPANIONS_ENV_BLOCK
    if (text.includes(withSep)) return text.replace(withSep, () => "")
    if (text.includes(STUDIO_PROFILE_COMPANIONS_ENV_BLOCK)) {
      return text.replace(STUDIO_PROFILE_COMPANIONS_ENV_BLOCK, () => "")
    }
    return text
  }
  if (
    rel === "components/settings/studio-p2-profile-page.tsx" ||
    rel === "app/(app)/settings/profile/page.tsx" ||
    rel === "app/(app)/studio/companions/page.tsx"
  ) {
    return text.replace(MARKED_LINE_RE, "")
  }
  if (rel === "scripts/test-studio-p2-profile-page.mjs") {
    let out = text
    for (const [added, orig] of P2_PROFILE_TEST_REVERSE_HUNKS) {
      const at = out.indexOf(added)
      if (at !== -1) out = out.slice(0, at) + orig + out.slice(at + added.length)
    }
    return out
  }
  return text
}
