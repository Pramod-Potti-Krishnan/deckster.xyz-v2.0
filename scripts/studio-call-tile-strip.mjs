export const STUDIO_CALL_TILE_BASE = 'ceb79c4ba752238ed63c4d5d27efb9515ce35580'
const DECK_SYNC_TRUTH_PROOF = 'scripts/test-studio-deck-sync-truth.mjs'
const CALL_TILE_COMMITS = new Set([
  'eab8929d8d40e6d5d0ef4a4b16a70909414adb71',
  '4a104c79a5e8b7121e67ed17c7132c6a415bfeaa',
  '203daf65bdc1b9459289acba750b705cd0ddc271',
])
const PROOF_COMMIT_SUBJECT = 'Studio call tile proof: keep later commits out of deck sync scope'

export const STUDIO_CALL_TILE_SCOPE = [
  'app/builder/page.tsx',
  'components/presentation-viewer.tsx',
  'components/builder/voice-call/voice-call-stage.tsx',
  'components/builder/voice-call/studio-call-tile.tsx',
  'components/builder/voice-call/studio-call-tile.css',
  'lib/studio-call-painted-boxes.ts',
  'scripts/test-studio-call-painted-boxes.mjs',
  'scripts/studio-call-tile-strip.mjs',
  'scripts/studio-later-changes.mjs',
  DECK_SYNC_TRUTH_PROOF,
]

function stripStage(source) {
  const actorRegion = /^  \/\/ STUDIO-COMP3-CALL-TILE: actor begins\n[\s\S]*?^  \/\/ STUDIO-COMP3-CALL-TILE: actor ends\n/m
  const renderRegion = /^            \/\* STUDIO-COMP3-CALL-TILE: render begins \*\/\n[\s\S]*?^            \/\* STUDIO-COMP3-CALL-TILE: render ends \*\/\n/m
  const actor = source.match(actorRegion)?.[0].match(/^            <div ref=\{ringRef\}[\s\S]*?^            <\/div>\n/m)?.[0]
  if (!actor) return source
  return source.replace(actorRegion, '').replace(renderRegion, () => actor)
}

export function stripStudioCallTile(relative, source) {
  if (typeof source !== 'string') return source
  if (relative === STUDIO_CALL_TILE_SCOPE[0]) {
    return source.replace(/^.*(?:\/\/ STUDIO-COMP3-CALL-TILE|\{\/\* STUDIO-COMP3-CALL-TILE \*\/\})\n/gm, '')
  }
  if (relative === STUDIO_CALL_TILE_SCOPE[1]) {
    return source
      .replace(/^ *\/\/ STUDIO-COMP3-CALL-TILE: (\w+) begins\n[\s\S]*?^ *\/\/ STUDIO-COMP3-CALL-TILE: \1 ends\n/gm, '')
      .replace(/, (?:studioCallCanvas, )?retireStudioCallFrame(\]\)) \/\/ STUDIO-COMP3-CALL-TILE: \w+ deps$/gm, '$1')
      .replace(/^.*\/\/ STUDIO-COMP3-CALL-TILE\n/gm, '')
  }
  if (relative === STUDIO_CALL_TILE_SCOPE[2]) {
    return stripStage(source).replace(/^.*\/\/ STUDIO-COMP3-CALL-TILE\n/gm, '')
  }
  if (relative === 'scripts/studio-later-changes.mjs') {
    return source.replace(/^.*import\('\.\/studio-call-tile-strip\.mjs'\).*\/\/ LATER-CHANGE: OWNER-F, CA2-434 Studio call tile \(NEXT_PUBLIC_STUDIO_COMP3_CALL_TILE_ENABLED\)\n/gm, '')
  }
  if (relative === DECK_SYNC_TRUTH_PROOF) {
    return source.replace(/^.*\/\/ LATER-CHANGES: registry read \(STUDIO-COMP3-CALL-TILE\): .*\n/gm, '')
  }
  return source
}

// The history proof may skip these later commits only within their registered paths.
stripStudioCallTile.ownsCommit = function ownsStudioCallTileCommit(git, sha) {
  const knownCommit = CALL_TILE_COMMITS.has(sha)
  if (!knownCommit && git('log', '-1', '--format=%s', sha).trim() !== PROOF_COMMIT_SUBJECT) return false
  const files = git('diff-tree', '--no-commit-id', '--name-only', '-r', sha).trim().split('\n')
  if (knownCommit) return files.every(file => STUDIO_CALL_TILE_SCOPE.includes(file))
  return files.length === 2 &&
    files.includes(DECK_SYNC_TRUTH_PROOF) &&
    files.includes('scripts/studio-call-tile-strip.mjs')
}
