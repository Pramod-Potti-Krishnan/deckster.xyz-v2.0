// Pure zero-I/O strip for OWNER-G G-VAR-1 (CA2-259): self-service UAT-only Vercel env var workflow.
// Zero app/config files touched; restores scripts/studio-later-changes.mjs byte-for-byte to e7ceb00e1285000356c3e488c740e3697de2d9fb.

export const STUDIO_SET_VERCEL_UAT_VAR_BASE_COMMIT = 'e7ceb00e1285000356c3e488c740e3697de2d9fb'

export const STUDIO_SET_VERCEL_UAT_VAR_REGISTRY_LINES = [
  "  ...(await import('./studio-set-vercel-uat-var-strip.mjs')).STUDIO_SET_VERCEL_UAT_VAR_SCOPE_FILES, // LATER-CHANGE: OWNER-G, G-VAR-1 self-service UAT-only Vercel env var workflow (CA2-259)",
  "  (await import('./studio-set-vercel-uat-var-strip.mjs')).stripStudioSetVercelUatVar, // LATER-CHANGE: OWNER-G, G-VAR-1 self-service UAT-only Vercel env var workflow (CA2-259)",
]

export const STUDIO_SET_VERCEL_UAT_VAR_SCOPE_FILES = [
  '.github/workflows/set-vercel-uat-var.yml',
  'scripts/set-vercel-uat-var.mjs',
  'scripts/studio-later-changes.mjs',
  'scripts/studio-set-vercel-uat-var-strip.mjs',
  'scripts/test-studio-set-vercel-uat-var.mjs',
]

function takeOut(text, snippet) {
  const at = text.indexOf(snippet)
  return at === -1 ? text : text.slice(0, at) + text.slice(at + snippet.length)
}

export function stripStudioSetVercelUatVar(rel, text) {
  if (typeof text !== 'string') return text
  if (rel === 'scripts/studio-later-changes.mjs') {
    let out = text
    for (const line of STUDIO_SET_VERCEL_UAT_VAR_REGISTRY_LINES) {
      out = takeOut(out, line + '\n')
      out = takeOut(out, line)
    }
    return out
  }
  return text
}
