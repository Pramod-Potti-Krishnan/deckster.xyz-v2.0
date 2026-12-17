export const STUDIO_CALL_TILE_BASE = 'ceb79c4ba752238ed63c4d5d27efb9515ce35580'
const DECK_SYNC_TRUTH_PROOF = 'scripts/test-studio-deck-sync-truth.mjs'
const CALL_TILE_COMMITS = new Set([
  'eab8929d8d40e6d5d0ef4a4b16a70909414adb71',
  '4a104c79a5e8b7121e67ed17c7132c6a415bfeaa',
  '203daf65bdc1b9459289acba750b705cd0ddc271',
])
const PROOF_COMMIT_SUBJECT = 'Studio call tile proof: keep later commits out of deck sync scope'
const VIEWER_PROOF_COMMIT_SUBJECT = 'Studio call tile proof: preserve historical viewer checks'
const PHONE_PROOF_COMMIT_SUBJECT = 'Studio call tile proof: preserve phone viewer checks'
const VIEWER_PROOF_MARKER = ' // LATER-CHANGES: registry read (STUDIO-COMP3-CALL-TILE): project the legacy viewer.'
const VIEWER_PROOF_INSERTION = ' // LATER-CHANGES: registry read (STUDIO-COMP3-CALL-TILE): use the legacy viewer projection.'
const VIEWER_PROOF_IMPORTS = new Set([
  'stripStudioCallTile',
  'stripStudioCallTile, stripStudioCallTileViewerDiff',
  'stripStudioCallTileViewerDiff',
].map(names => `import { ${names} } from './studio-call-tile-strip.mjs'${VIEWER_PROOF_MARKER}`))
const CHAT_VIEWER_READ = [
  "stripStudioCallTile('components/presentation-viewer.tsx', read('components/presentation-viewer.tsx'))",
  "read('components/presentation-viewer.tsx')",
]
const LEGACY_VIEWER_EDITS = new Map([
  ['scripts/test-studio-arrange.mjs', []],
  ['scripts/test-studio-first-paint-viewer.mjs', []],
  ['scripts/test-studio-chat-element-text-set.mjs', [CHAT_VIEWER_READ]],
  ['scripts/test-studio-chat-text-set-keep-look.mjs', [CHAT_VIEWER_READ]],
  ['scripts/test-studio-deck-save-refused-notice.mjs', []],
  ['scripts/test-studio-rail-add-slide.mjs', []],
])
const VIEWER_PROOF_FILES = new Set([
  'scripts/studio-call-tile-strip.mjs',
  ...LEGACY_VIEWER_EDITS.keys(),
])
const PHONE_VIEWER_PROOFS = [
  'scripts/test-studio-phone-hints.mjs',
  'scripts/test-studio-phone-landscape.mjs',
]
const PHONE_PROOF_FILES = new Set(['scripts/studio-call-tile-strip.mjs', ...PHONE_VIEWER_PROOFS])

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
  ...LEGACY_VIEWER_EDITS.keys(),
  ...PHONE_VIEWER_PROOFS,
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
  const viewerEdits = LEGACY_VIEWER_EDITS.get(relative) ?? (PHONE_VIEWER_PROOFS.includes(relative) ? [] : undefined)
  if (viewerEdits) {
    return source.split('\n')
      .filter(line => !VIEWER_PROOF_IMPORTS.has(line) && !line.endsWith(VIEWER_PROOF_INSERTION))
      .map(line => line.endsWith(VIEWER_PROOF_MARKER)
        ? viewerEdits.reduce((text, [added, original]) => text.replace(added, original), line.slice(0, -VIEWER_PROOF_MARKER.length))
        : line)
      .join('\n')
  }
  return source
}

// The older raw-diff proofs count lines. Subtract only the occurrences
// exchanged by the call-tile strip, including repeated viewer statements.
export function stripStudioCallTileViewerDiff(relative, source, lines) {
  if (relative !== 'components/presentation-viewer.tsx') return lines
  const counts = new Map()
  for (const line of source.split('\n')) counts.set(line, (counts.get(line) ?? 0) + 1)
  for (const line of stripStudioCallTile(relative, source).split('\n')) {
    counts.set(line, (counts.get(line) ?? 0) - 1)
  }
  return lines.filter(entry => {
    if (!/^[+-](?![+-])/.test(entry)) return true
    const line = entry.slice(1)
    const amount = counts.get(line) ?? 0
    const direction = entry[0] === '+' ? 1 : -1
    if (amount * direction <= 0) return true
    counts.set(line, amount - direction)
    return false
  })
}

// The history proof may skip these later commits only within their registered paths.
stripStudioCallTile.ownsCommit = function ownsStudioCallTileCommit(git, sha) {
  const knownCommit = CALL_TILE_COMMITS.has(sha)
  const subject = knownCommit ? null : git('log', '-1', '--format=%s', sha).trim()
  if (!knownCommit && subject !== PROOF_COMMIT_SUBJECT &&
      subject !== VIEWER_PROOF_COMMIT_SUBJECT && subject !== PHONE_PROOF_COMMIT_SUBJECT) return false
  const files = git('diff-tree', '--no-commit-id', '--name-only', '-r', sha).trim().split('\n')
  if (knownCommit) return files.every(file => STUDIO_CALL_TILE_SCOPE.includes(file))
  if (subject === VIEWER_PROOF_COMMIT_SUBJECT) {
    return files.length === VIEWER_PROOF_FILES.size && files.every(file => VIEWER_PROOF_FILES.has(file))
  }
  if (subject === PHONE_PROOF_COMMIT_SUBJECT) {
    return files.length === PHONE_PROOF_FILES.size && files.every(file => PHONE_PROOF_FILES.has(file))
  }
  return files.length === 2 &&
    files.includes(DECK_SYNC_TRUTH_PROOF) &&
    files.includes('scripts/studio-call-tile-strip.mjs')
}
