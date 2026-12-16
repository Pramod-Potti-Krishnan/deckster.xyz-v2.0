// OWNER-G (CA2-231 / COMP-3 / AV-G8 & AV-G10):
// CF-S8 reversible strip for COMP-3 Floating Presenter Tile & per-deck opt-in switches.
// Default-OFF flag: NEXT_PUBLIC_STUDIO_COMP3_FLOATING_TILE_ENABLED.

export const STUDIO_COMP3_TILE_BASE_COMMIT = '2af79b1d072e5ff57aea96dcecdbb1361f7dcbf0'

export const STUDIO_COMP3_TILE_SCOPE_FILES = [
  '.env.example',
  'components/publish-dialog.tsx',
  'components/publish/floating-presenter-tile.css',
  'components/publish/floating-presenter-tile.tsx',
  'components/published-viewer.tsx',
  'lib/studio-comp3-floating-tile.test.mjs',
  'lib/studio-comp3-floating-tile.ts',
  'scripts/studio-comp3-tile-strip.mjs',
  'scripts/studio-later-changes.mjs',
]

export const STUDIO_COMP3_TILE_ENV_BLOCK = [
  '# STUDIO COMP-3 FLOATING PRESENTER TILE & PER-DECK OPT-IN (OWNER-G, CA2-231 / AV-G8 & AV-G10). Exact "true" enables it; default OFF.',
  '# Off: PublishedViewer and PublishDialog render and behave identically to baseline with zero presenter tile or companion opt-in switches.',
  '# On: adds Teams-sized floating presenter tile (12.5% default, 160x90..480x270, 24px corner inset, smart emptiest-corner & chat-avoidance placement, auto-chip when no free corner, drag-snap, 16:9 resize, room match) and per-deck OFF-by-default companion opt-in switches in PublishDialog.',
  'NEXT_PUBLIC_STUDIO_COMP3_FLOATING_TILE_ENABLED="false"',
  '',
].join('\n')

const REGISTRY_LINES = [
  "  ...(await import('./studio-comp3-tile-strip.mjs')).STUDIO_COMP3_TILE_SCOPE_FILES, // LATER-CHANGE: OWNER-G, CA2-231 COMP-3 floating presenter tile and per-deck opt-in switches (NEXT_PUBLIC_STUDIO_COMP3_FLOATING_TILE_ENABLED)\n",
  "  (await import('./studio-comp3-tile-strip.mjs')).STUDIO_COMP3_TILE_ENV_BLOCK, // LATER-CHANGE: OWNER-G, CA2-231 COMP-3 floating presenter tile and per-deck opt-in switches (NEXT_PUBLIC_STUDIO_COMP3_FLOATING_TILE_ENABLED)\n",
  "  (await import('./studio-comp3-tile-strip.mjs')).stripStudioComp3Tile, // LATER-CHANGE: OWNER-G, CA2-231 COMP-3 floating presenter tile and per-deck opt-in switches (NEXT_PUBLIC_STUDIO_COMP3_FLOATING_TILE_ENABLED)\n",
]

const PUBLISHED_VIEWER_IMPORT_ADD =
  "import { STUDIO_COMP3_FLOATING_TILE_ENABLED } from '@/lib/studio-comp3-floating-tile'\n" +
  "import { FloatingPresenterTile } from '@/components/publish/floating-presenter-tile'\n"

const PUBLISHED_VIEWER_JSX_ADD =
  '          {STUDIO_COMP3_FLOATING_TILE_ENABLED && (\n' +
  '            <FloatingPresenterTile\n' +
  '              deckKey={slug}\n' +
  '              qaOpen={qaOpen}\n' +
  '              caption={title}\n' +
  '            />\n' +
  '          )}\n'

const PUBLISH_DIALOG_IMPORT_ADD =
  "import { STUDIO_COMP3_FLOATING_TILE_ENABLED } from '@/lib/studio-comp3-floating-tile'\n" +
  "import { PublishCompanionOptInSwitches } from '@/components/publish/floating-presenter-tile'\n"

const PUBLISH_DIALOG_JSX_ADD =
  '        {STUDIO_COMP3_FLOATING_TILE_ENABLED && (\n' +
  '          <PublishCompanionOptInSwitches\n' +
  '            deckKey={record.slug || sessionId}\n' +
  '            disabled={busy}\n' +
  '          />\n' +
  '        )}\n'

function stripEnvBlock(text) {
  const block = STUDIO_COMP3_TILE_ENV_BLOCK.replace(/^\n+/, '').replace(/\n+$/, '')
  const at = text.indexOf(block)
  if (at === -1) return text
  const before = text.slice(0, at)
  const after = text.slice(at + block.length)
  if (/^\n*$/.test(after)) {
    return before.endsWith('\n\n') ? before.slice(0, -1) : before
  }
  if (after.startsWith('\n\n')) return before + after.slice(2)
  if (after.startsWith('\n')) return before + after.slice(1)
  return before + after
}

export function stripStudioComp3Tile(rel, text) {
  if (typeof text !== 'string') return text
  if (rel === 'components/published-viewer.tsx') {
    return text
      .replace(PUBLISHED_VIEWER_IMPORT_ADD, '')
      .replace(PUBLISHED_VIEWER_JSX_ADD, '')
  }
  if (rel === 'components/publish-dialog.tsx') {
    return text
      .replace(PUBLISH_DIALOG_IMPORT_ADD, '')
      .replace(PUBLISH_DIALOG_JSX_ADD, '')
  }
  if (rel === '.env.example') {
    return stripEnvBlock(text)
  }
  if (rel === 'scripts/studio-later-changes.mjs') {
    let out = text
    for (const line of REGISTRY_LINES) {
      out = out.replace(line, '')
    }
    return out
  }
  return text
}
