// This proof-only change edits historical tests that other tests read as source.
// Reverse its exact hunks so those readers can still compare their pinned files.
const proofEdits = new Map([
  ["scripts/studio-later-changes.mjs", [
    [
      [
        "  ...(await import('./studio-my-companions-proof-pins-strip.mjs')).MY_COMPANIONS_PROOF_PIN_SCOPE_FILES, // LATER-CHANGE: OWNER-G, restore older Studio proof pins after My Companions registry repair\n",
      ].join(''),
      "",
    ],
    [
      [
        "  (await import('./studio-my-companions-proof-pins-strip.mjs')).stripMyCompanionsProofPins, // LATER-CHANGE: OWNER-G, restore older Studio proof pins after My Companions registry repair\n",
      ].join(''),
      "",
    ],
  ]],
  ["scripts/studio-my-companions-session-strip.mjs", [
    [
      [
        "const scopeRow = '  ...' + moduleRef + '.MY_COMPANIONS_SESSION_SCOPE_FILES,' + marker\n",
        "const stripRow = '  ' + moduleRef + '.stripMyCompanionsSession,' + marker\n",
        "\n",
        "function stripRows(rel, text, rows) {\n",
      ].join(''),
      [
        "const rows = [\n",
        "  '  ' + moduleRef + '.stripMyCompanionsSession,' + marker,\n",
        "]\n",
        "\n",
        "export function stripMyCompanionsSession(rel, text) {\n",
      ].join(''),
    ],
    [
      [
        "\n",
        "export function stripMyCompanionsSession(rel, text) {\n",
        "  return stripRows(rel, text, [scopeRow, stripRow])\n",
        "}\n",
        "\n",
        "// The scope row landed before the strip row. Proofs pinned between those\n",
        "// commits must preserve the owner scope they actually had on their base.\n",
        "export function stripMyCompanionsSessionForBase(rel, text, baseRegistry) {\n",
        "  const keepsScope = baseRegistry?.includes('\\n' + scopeRow + '\\n')\n",
        "  return stripRows(rel, text, keepsScope ? [stripRow] : [scopeRow, stripRow])\n",
        "}\n",
      ].join(''),
      "",
    ],
  ]],
  ["scripts/test-studio-avatar-comp34.mjs", [
    [
      "import { stripMyCompanionsSession, stripMyCompanionsSessionForBase } from './studio-my-companions-session-strip.mjs'\n",
      "",
    ],
    [
      [
        "  const peelLaterPeers = (rel, text, baseRegistry) => {\n",
        "    const at = laterRegistry.LATER_STRIPS.indexOf(stripModule.stripAvatarComp34)\n",
        "    const later = at === -1 ? [] : laterRegistry.LATER_STRIPS.slice(at + 1).reverse()\n",
        "    return later.reduce((out, fn) => {\n",
        "      if (fn === stripMyCompanionsSession) return stripMyCompanionsSessionForBase(rel, out, baseRegistry)\n",
      ].join(''),
      [
        "  const peelLaterPeers = (rel, text) => {\n",
        "    const at = laterRegistry.LATER_STRIPS.indexOf(stripModule.stripAvatarComp34)\n",
        "    const later = at === -1 ? [] : laterRegistry.LATER_STRIPS.slice(at + 1).reverse()\n",
        "    return later.reduce((out, fn) => {\n",
      ].join(''),
    ],
    [
      "  const peeledRegistrySource = peelLaterPeers(REGISTRY_REL, REGISTRY_SOURCE, baseRegistry)\n",
      "  const peeledRegistrySource = peelLaterPeers(REGISTRY_REL, REGISTRY_SOURCE)\n",
    ],
  ]],
  ["scripts/test-studio-avatar-fn5.mjs", [
    [
      "import { stripMyCompanionsSession, stripMyCompanionsSessionForBase } from './studio-my-companions-session-strip.mjs'\n",
      "",
    ],
    [
      [
        "    const peelLaterPeers = (rel, text, baseRegistry) => {\n",
        "      const at = LATER_STRIPS.indexOf(stripAvatarComp2)\n",
        "      const later = at === -1 ? [] : LATER_STRIPS.slice(at + 1).reverse()\n",
        "      return later.reduce((out, fn) => {\n",
        "        if (fn === stripMyCompanionsSession) return stripMyCompanionsSessionForBase(rel, out, baseRegistry)\n",
      ].join(''),
      [
        "    const peelLaterPeers = (rel, text) => {\n",
        "      const at = LATER_STRIPS.indexOf(stripAvatarComp2)\n",
        "      const later = at === -1 ? [] : LATER_STRIPS.slice(at + 1).reverse()\n",
        "      return later.reduce((out, fn) => {\n",
      ].join(''),
    ],
    [
      "    const regPeeled = peelLaterPeers('scripts/studio-later-changes.mjs', regCur, regUat)\n",
      "    const regPeeled = peelLaterPeers('scripts/studio-later-changes.mjs', regCur)\n",
    ],
  ]],
  ["scripts/test-studio-avatar-spawn-uxv2.mjs", [
    [
      "import { stripMyCompanionsSessionForBase } from './studio-my-companions-session-strip.mjs'\n",
      "import { stripMyCompanionsSession } from './studio-my-companions-session-strip.mjs'\n",
    ],
    [
      "    const regBackToUat = stripMyCompanionsSessionForBase(REGISTRY_REL, regStepStripped, regUat)\n",
      "    const regBackToUat = stripMyCompanionsSession(REGISTRY_REL, regStepStripped)\n",
    ],
  ]],
  ["scripts/test-studio-comp12-voice-timing-wiring.mjs", [
    [
      "import { stripMyCompanionsSession, stripMyCompanionsSessionForBase } from './studio-my-companions-session-strip.mjs'\n",
      "",
    ],
    [
      [
        "  if (idx === -1) return text\n",
        "  return LATER_STRIPS.slice(idx + 1).reduceRight((out, strip) => {\n",
        "    if (strip === stripMyCompanionsSession) return stripMyCompanionsSessionForBase(rel, out, baseLaterChangesSrc)\n",
        "    return strip(rel, out) ?? out\n",
        "  }, text)\n",
      ].join(''),
      "  return idx === -1 ? text : LATER_STRIPS.slice(idx + 1).reduceRight((out, s) => s(rel, out) ?? out, text)\n",
    ],
  ]],
  ["scripts/test-studio-deck-sync-truth.mjs", [
    [
      "import { MY_COMPANIONS_PROOF_PIN_SCOPE_FILES } from './studio-my-companions-proof-pins-strip.mjs'\n",
      "",
    ],
    [
      [
        "  // The My Companions registry repair and its pin updates touch proof files only.\n",
        "  // The subject and exact path set identify the follow-up before it has a commit hash.\n",
        "  const registryRepairPaths = [...MY_COMPANIONS_PROOF_PIN_SCOPE_FILES].sort().join('\\n')\n",
        "  shas.splice(0, shas.length, ...shas.filter(sha => {\n",
        "    if (sha === '8c84404b9f64c0f203d833f8a71e8ce6bed1e3a1') return false\n",
        "    if (git('log', '-1', '--format=%s', sha).trim() !== 'Studio proof pins: preserve the My Companions scope row') return true\n",
        "    const paths = git('diff-tree', '--no-commit-id', '--name-only', '-r', sha).trim().split('\\n').sort().join('\\n')\n",
        "    return paths !== registryRepairPaths\n",
        "  }))\n",
      ].join(''),
      "",
    ],
  ]],
  ["scripts/test-studio-profile-companions.mjs", [
    [
      "import { stripMyCompanionsSession, stripMyCompanionsSessionForBase } from './studio-my-companions-session-strip.mjs'\n",
      "",
    ],
    [
      [
        "function peelLaterPeers(rel, text, baseRegistry) {\n",
        "  const at = LATER_STRIPS.indexOf(stripStudioProfileCompanions)\n",
        "  const later = at === -1 ? [] : LATER_STRIPS.slice(at + 1).reverse()\n",
        "  return later.reduce((out, strip) => {\n",
        "    if (strip === stripMyCompanionsSession) return stripMyCompanionsSessionForBase(rel, out, baseRegistry)\n",
      ].join(''),
      [
        "function peelLaterPeers(rel, text) {\n",
        "  const at = LATER_STRIPS.indexOf(stripStudioProfileCompanions)\n",
        "  const later = at === -1 ? [] : LATER_STRIPS.slice(at + 1).reverse()\n",
        "  return later.reduce((out, strip) => {\n",
      ].join(''),
    ],
    [
      [
        "    const base = gitShow(rel)\n",
        "    const peeled = peelLaterPeers(rel, read(rel), base)\n",
        "    const stripped = stripStudioProfileCompanions(rel, peeled)\n",
      ].join(''),
      [
        "    const peeled = peelLaterPeers(rel, read(rel))\n",
        "    const stripped = stripStudioProfileCompanions(rel, peeled)\n",
        "    const base = gitShow(rel)\n",
      ].join(''),
    ],
  ]],
  ["scripts/test-studio-theme-auto-palette-mode-reload.mjs", [
    [
      "import { stripMyCompanionsSession, stripMyCompanionsSessionForBase } from './studio-my-companions-session-strip.mjs'\n",
      "",
    ],
    [
      [
        "function peelLaterPeers(rel, text, baseRegistry) {\n",
        "  const at = LATER_STRIPS.indexOf(stripStudioThemeAutoPaletteModeReload)\n",
        "  const later = at === -1 ? [] : LATER_STRIPS.slice(at + 1).reverse()\n",
        "  return later.reduce((out, strip) => {\n",
        "    if (strip === stripMyCompanionsSession) return stripMyCompanionsSessionForBase(rel, out, baseRegistry)\n",
      ].join(''),
      [
        "function peelLaterPeers(rel, text) {\n",
        "  const at = LATER_STRIPS.indexOf(stripStudioThemeAutoPaletteModeReload)\n",
        "  const later = at === -1 ? [] : LATER_STRIPS.slice(at + 1).reverse()\n",
        "  return later.reduce((out, strip) => {\n",
      ].join(''),
    ],
    [
      [
        "    const base = gitShow(rel)\n",
        "    const peeled = peelLaterPeers(rel, read(rel), base)\n",
        "    const stripped = stripStudioThemeAutoPaletteModeReload(rel, peeled)\n",
        "    assert.equal(stripped, base, `${rel} restores byte-for-byte to ${STUDIO_THEME_AUTO_PALETTE_MODE_RELOAD_BASE_COMMIT}`)\n",
      ].join(''),
      [
        "    const peeled = peelLaterPeers(rel, read(rel))\n",
        "    const stripped = stripStudioThemeAutoPaletteModeReload(rel, peeled)\n",
        "    assert.equal(stripped, gitShow(rel), `${rel} restores byte-for-byte to ${STUDIO_THEME_AUTO_PALETTE_MODE_RELOAD_BASE_COMMIT}`)\n",
      ].join(''),
    ],
  ]],
])

export const MY_COMPANIONS_PROOF_PIN_SCOPE_FILES = new Set([
  ...proofEdits.keys(),
  'scripts/studio-my-companions-proof-pins-strip.mjs',
])

export function stripMyCompanionsProofPins(rel, text) {
  const edits = proofEdits.get(rel)
  if (!edits || typeof text !== 'string') return text
  for (const [current, previous] of edits) {
    const first = text.indexOf(current)
    if (first >= 0 && first === text.lastIndexOf(current)) {
      text = text.slice(0, first) + previous + text.slice(first + current.length)
    }
  }
  return text
}
