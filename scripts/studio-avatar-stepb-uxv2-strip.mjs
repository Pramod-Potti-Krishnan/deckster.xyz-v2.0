// OWNER-F (CA2-258): Studio Step B UXV-2 / AV-G9 / G-PAY-1 seam (default OFF).
// Plain node, no disk or git reads. Restores modified shared files and .env.example cleanly and idempotently.

export const AVATAR_STEPB_UXV2_SCOPE_FILES = new Set([
  'lib/avatar-spawn-uxv2.ts',
  'components/studio-avatar-spawn/uxv2-flow.tsx',
  'scripts/test-studio-avatar-spawn-uxv2.mjs',
  'scripts/studio-avatar-stepb-uxv2-strip.mjs',
  'scripts/test-studio-avatar-fn1.mjs',
  'scripts/studio-later-changes.mjs',
  '.env.example',
])

export const AVATAR_STEPB_UXV2_ENV_BLOCK =
  '# STUDIO AVATAR SPAWN UXV-2 / AV-G9 / G-PAY-1 (OWNER-F, CA2-258). Exact "true" enables it; default OFF.\n' +
  '# Off: existing avatar creation flow and companion routes stay unchanged.\n' +
  '# On: enables single-credit cost confirmation, generic 3-stage progress with zero intermediate images, finished-only Accept/Redraw review, and payment-first G-PAY-1 state machine.\n' +
  'NEXT_PUBLIC_STUDIO_AVATAR_SPAWN_UXV2_ENABLED="false"\n'

export const AVATAR_STEPB_UXV2_REGISTRY_LINES = [
  "  ...(await import('./studio-avatar-stepb-uxv2-strip.mjs')).AVATAR_STEPB_UXV2_SCOPE_FILES, // LATER-CHANGE: OWNER-F, CA2-258 Studio Step B UXV-2 / AV-G9 / G-PAY-1 seam (NEXT_PUBLIC_STUDIO_AVATAR_SPAWN_UXV2_ENABLED)\n",
  "  (await import('./studio-avatar-stepb-uxv2-strip.mjs')).AVATAR_STEPB_UXV2_ENV_BLOCK, // LATER-CHANGE: OWNER-F, CA2-258 Studio Step B UXV-2 / AV-G9 / G-PAY-1 seam (NEXT_PUBLIC_STUDIO_AVATAR_SPAWN_UXV2_ENABLED)\n",
  "  (await import('./studio-avatar-stepb-uxv2-strip.mjs')).stripAvatarStepbUxv2, // LATER-CHANGE: OWNER-F, CA2-258 Studio Step B UXV-2 / AV-G9 / G-PAY-1 seam (NEXT_PUBLIC_STUDIO_AVATAR_SPAWN_UXV2_ENABLED)\n",
]

const FILE_HUNKS = {
  'scripts/test-studio-avatar-fn1.mjs': [
    [
      "    const nextAuth = stubFile('next-auth.mjs', 'export async function getServerSession() { return globalThis.__fn1Session ?? null }')\n" +
      "    const authOptions = stubFile('auth-options.mjs', 'export const authOptions = {}')\n" +
      "    const spawnProxy = stubFile('avatar-spawn-proxy.mjs', 'export async function listGeneratedSpawnPacks() { return null }')\n" +
      "    const { m: route } = await loadEsm(src.route, {\n" +
      "      'next-auth': nextAuth,\n" +
      "      '@/lib/auth-options': authOptions,\n" +
      "      '@/lib/server/avatar-pack-access': accessUrl,\n" +
      "      '@/lib/server/avatar-spawn-proxy': spawnProxy,\n" +
      "    })\n",
      "    const nextAuth = stubFile('next-auth.mjs', 'export async function getServerSession() { return globalThis.__fn1Session ?? null }')\n" +
      "    const authOptions = stubFile('auth-options.mjs', 'export const authOptions = {}')\n" +
      "    const { m: route } = await loadEsm(src.route, {\n" +
      "      'next-auth': nextAuth,\n" +
      "      '@/lib/auth-options': authOptions,\n" +
      "      '@/lib/server/avatar-pack-access': accessUrl,\n" +
      "    })\n",
    ],
  ],
}

export function stripAvatarStepbUxv2(rel, text) {
  if (typeof text !== 'string') return text
  if (rel === 'scripts/studio-later-changes.mjs') {
    let reg = text
    for (const line of AVATAR_STEPB_UXV2_REGISTRY_LINES) {
      const at = reg.indexOf(line)
      if (at >= 0) reg = reg.slice(0, at) + reg.slice(at + line.length)
    }
    return reg
  }
  if (rel === '.env.example') {
    const needle = '\n' + AVATAR_STEPB_UXV2_ENV_BLOCK
    const at = text.indexOf(needle)
    return at >= 0 ? text.slice(0, at) + text.slice(at + needle.length) : text
  }
  if (!Object.prototype.hasOwnProperty.call(FILE_HUNKS, rel)) return text
  let out = text
  for (const [needle, repl] of FILE_HUNKS[rel]) {
    if (out.includes(needle)) out = out.replace(needle, repl)
  }
  return out
}
