export const STUDIO_CALL_TILE_BASE = 'ceb79c4ba752238ed63c4d5d27efb9515ce35580'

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
  return source
}
