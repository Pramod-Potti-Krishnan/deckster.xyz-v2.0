// Account transitions change only the My companions page and its own proof.
// Earlier proofs check their paths in the committed range, never their contents.
export const MY_COMPANIONS_SESSION_SCOPE_FILES = new Set([
  'components/studio-avatar-spawn/my-companions-page.tsx',
  'scripts/test-studio-my-companions.mjs',
  'scripts/studio-my-companions-session-strip.mjs',
  'scripts/studio-later-changes.mjs',
])
