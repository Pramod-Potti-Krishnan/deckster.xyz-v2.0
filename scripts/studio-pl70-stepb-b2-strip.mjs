// The B2 schema and registry additions are removed for older byte-for-byte proofs.
const SCHEMA = 'prisma/schema.prisma'
const REGISTRY = 'scripts/studio-later-changes.mjs'
const ROUTES = [
  'app/api/director/sessions/[sourceSessionId]/handoff/route.ts',
  'app/api/sessions/[id]/route.ts',
]
const B1_PROOF = 'scripts/test-studio-pl70-b1-server-duplicate.mjs'
const TAUGHT_PROOFS = [
  'scripts/test-studio-deck-sync-truth.mjs',
  'scripts/test-studio-brand-kit.mjs',
  B1_PROOF,
]

export const PL70_B2_SCOPE_FILES = new Set([
  '.env.example',
  SCHEMA,
  REGISTRY,
  ...ROUTES,
  ...TAUGHT_PROOFS,
  'lib/studio-deck-bindings.ts',
  'lib/studio-deck-bindings-sync.ts',
  'scripts/studio-pl70-stepb-b2-strip.mjs',
  'scripts/test-studio-pl70-b2-deck-bindings.mjs',
])

export const PL70_B2_ENV_BLOCK = [
  '# STUDIO DECK BINDINGS (PL-70 Step B Slice B2, server-side). Exact "true" enables the binding helpers; default off.',
  '# Apply the schema only through the approved operator workflow before enabling this flag.',
  'STUDIO_DECK_BINDINGS_WRITE_V1_ENABLED="false"',
  '',
].join('\n')

const registryModule = "(await import('./studio-pl70-stepb-b2-strip.mjs'))"
const registryMark = ' // LATER-CHANGE: PLATFORM (LEAD-STUDIO-CODEX), PL-70 Step B Slice B2 deck bindings'
export const PL70_B2_REGISTRY_LINES = [
  '  ...' + registryModule + '.PL70_B2_SCOPE_FILES,' + registryMark + '\n',
  '  ' + registryModule + '.PL70_B2_ENV_BLOCK,' + registryMark + '\n',
  '  ' + registryModule + '.stripPl70B2,' + registryMark + '\n',
]

const RELATION = '  deckBindings           DeckBinding[]       // PL-70 STEP B2\n'
const MODEL = /^\/\/ PL-70 STEP B2: durable server-origin deck pointers\.\nmodel DeckBinding \{\n[^}]*\n\}\n\n/m
const ROUTE_BLOCK = /^[ \t]*\/\/ PL-70 STEP B2 START\n[\s\S]*?^[ \t]*\/\/ PL-70 STEP B2 END\n/gm
const ROUTE_LINE = /^.*\/\/ PL-70 STEP B2\n/gm
const B1_PROOF_PUT_BACKS = [
  [
    "  const strippedReg = stripPl70B1(registry, stripPeers(registry, read(registry)))\n  assert.equal(strippedReg, stripPeers(registry, baseReg))\n",
    "  const strippedReg = stripPl70B1('scripts/studio-later-changes.mjs', read('scripts/studio-later-changes.mjs'))\n  assert.equal(strippedReg, baseReg)\n",
  ],
  [
    "  assert.equal(stripPeers('.env.example', read('.env.example')).replace(`\\n\\n${PL70_B1_ENV_BLOCK.trimEnd()}`, ''), stripPeers('.env.example', baseEnv))\n",
    "  assert.equal(read('.env.example').replace(`\\n\\n${PL70_B1_ENV_BLOCK.trimEnd()}`, ''), baseEnv)\n",
  ],
  [
    "  for (const untouched of ['app/builder/page.tsx', 'app/(app)/dashboard/page.tsx']) {\n",
    "  for (const untouched of ['app/builder/page.tsx', 'app/(app)/dashboard/page.tsx', 'prisma/schema.prisma']) {\n",
  ],
]

export function stripPl70B2(rel, text) {
  if (typeof text !== 'string') return text
  if (rel === SCHEMA) return text.replace(RELATION, '').replace(MODEL, '')
  if (ROUTES.includes(rel)) return text.replace(ROUTE_BLOCK, '').replace(ROUTE_LINE, '')
  if (rel === B1_PROOF) {
    return B1_PROOF_PUT_BACKS.reduce((out, [taught, original]) => out.replace(taught, original), text.replace(ROUTE_LINE, ''))
  }
  if (TAUGHT_PROOFS.includes(rel)) return text.replace(ROUTE_LINE, '')
  if (rel === REGISTRY) return PL70_B2_REGISTRY_LINES.reduce((out, line) => out.replace(line, ''), text)
  if (rel === '.env.example') return text.replace(PL70_B2_ENV_BLOCK + '\n', '')
  return text
}

// The older deck-sync scope proof classifies a commit only when both the
// subject and every changed path identify this slice.
stripPl70B2.ownsCommit = function ownsPl70B2Commit(git, sha) {
  if (!/^PL-70 B2:/.test(git('log', '-1', '--format=%s', sha))) return false
  const files = git('diff-tree', '--no-commit-id', '--name-only', '-r', sha).trim().split('\n')
  return files.every(file => PL70_B2_SCOPE_FILES.has(file))
}
