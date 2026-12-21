// PK-2012-P slice M (DECK-1, 21 Dec 2026): menus and words of the Studio chat (PK's fixes F5 "Thinking mode" heading, F6 no "Add pictures", F7/F8 the Theme menu is Deckster themes and My themes only, F9 the Template menu is Select and
// Upload only, F11 the welcome heading's face, F2 one history button). Same switch as PK-2012-K: NEXT_PUBLIC_STUDIO_CHAT_V2 (exact "true", default off, build-time; counts only with NEXT_PUBLIC_STUDIO_V4_SHELL). No flag of its own.
// Off, every existing file draws and does exactly what it did: the two menus' short bodies are reached only through a `simple` prop that only the chat's + menu sets; the speed menu, the + menu, the words and the heading rule live
// in files only the switch draws; the one CSS rule that hides the top bar's history button matches only while the chat header is on the page.
// Every line this change adds to an EXISTING app file carries the marker CHAT-V2-FIX-M (matched as a whole token; K's CHAT-V2 matcher and the other slices' matchers do not match it, and this one matches none of theirs) and is a pure
// insertion, with ONE exception: K's own marked line in chat-input.tsx that draws the theme menu gets one more prop, `simple`, so it is a rewrite (CHAT_V2_FIX_M_PIN_REWRITES holds the text now and the text before; put back first, then the
// marked lines come out, and the file is the base byte for byte). The older proofs this change teaches (K's test: four assertions that named the old words; D's test: the heading's face and the one @font-face; B's and C's tests: one
// call each wrapped so that D's test is read past this change's lines) are listed in CHAT_V2_FIX_M_PIN_FILES, with their changed lines in the same table. The new files have no base text.
// K's strip (scripts/studio-chat-v2-strip.mjs) gets one marked line above its registry rule: the registry lines of the PK-2012-P slices (fix-a to fix-z, tagged PK-2012-P slice <letter>) come out there too, in the shape its page rule
// already takes (the prep commit widened the page rule only). Without it K's test, the call tile's proof and every older proof that reads the registry through K's strip would see a PK-2012-P slice's registry line as an extra.
// How the older pins reach it: this change REGISTERS its files and this strip (scripts/studio-later-changes.mjs, two lines). Plain node, no imports, nothing read from disk or git here.

export const CHAT_V2_FIX_M_FLAG = 'NEXT_PUBLIC_STUDIO_CHAT_V2'
export const CHAT_V2_FIX_M_MARKER = 'CHAT-V2-FIX-M'
/** The marker as a WHOLE token: CHAT-V2-FIX-M is this change's; CHAT-V2 (K), CHAT-V2-MID-A to -D, the other PK-2012-P slices (CHAT-V2-FIX-R, -V, -K) and CHAT-V2-FIX-MX are not. */
export const CHAT_V2_FIX_M_MARKER_RE = /(?<![\w-])CHAT-V2-FIX-M(?![\w-])/

/** Existing files that get marked lines (pure insertions, and the one rewritten line of chat-input.tsx): the three app files and K's strip. */
export const CHAT_V2_FIX_M_FILES = [
  'components/builder/chat-input.tsx',
  'components/builder/studio-theme-menu.tsx',
  'components/builder/template-picker.tsx',
  'scripts/studio-chat-v2-strip.mjs',
]

/** The older proofs this change teaches: K's test (assertions on the old words), D's test (the heading's face, the one @font-face, and the check that K's test is untouched), B's and C's tests (they read D's test against its base) and the theme plain-words test (it counts the menu's own uses of a helper). */
export const CHAT_V2_FIX_M_PIN_FILES = [
  'scripts/test-studio-chat-v2.mjs',
  'scripts/test-studio-chat-v2-mid-b.mjs',
  'scripts/test-studio-chat-v2-mid-c.mjs',
  'scripts/test-studio-chat-v2-mid-d.mjs',
  'scripts/test-studio-theme-plain-words.mjs',
]
/** [the text the file has now, the text it had before] for the lines that are not pure insertions (put back before the marked lines come out). */
export const CHAT_V2_FIX_M_PIN_REWRITES = {
  "components/builder/chat-input.tsx": [
    [
      "    const v2Themes = <>{themePresetsConfigurationError && <p role=\"status\" data-studio-theme-config-error=\"true\" className=\"studio-theme-note\">{themePresetsConfigurationError}</p>}<StudioThemeMenu view={studioThemeView} onView={setStudioThemeView} onClose={() => setThemeOpen(false)} selection={buildTheme} presets={themePresets} presetsLoading={themePresetsLoading} presetsError={!!themePresetsError} themes={visibleSavedThemes} selectedId={selectedSavedThemeId} currentProfile={activeBuildThemeProfile} activeTheme={activeSavedTheme} standardTheme={standardTheme} onPreset={handlePresetChange} onSaved={handleSavedThemeChange} hex={brandHexDraft} onHex={handleBrandHexChange} locked={!user || isLoadingSession || templateSelectionLocked} lockReason={!user ? 'Sign in to choose a build theme.' : isLoadingSession ? 'Loading your conversation…' : templateSelectionLocked ? 'Build theme selection is locked for this deck.' : null} readBusy={studioThemeReadBusy} readFailed={!!studioThemeReadFailed} readEmpty={!!studioThemeReadOwned && studioThemeRead?.phase === 'loaded' && visibleSavedThemes.length === 0} onRefresh={() => void handleStudioThemeRefresh()} requestedTheme={requestedSavedTheme} name={saveThemeName} onName={(name) => { studioThemeDraft.current = { ...studioThemeDraft.current, name, epoch: studioThemeDraft.current.epoch + 1 }; setSaveThemeName(name) }} asStandard={saveAsStandard} onAsStandard={(asStandard) => { studioThemeDraft.current = { ...studioThemeDraft.current, asStandard, epoch: studioThemeDraft.current.epoch + 1 }; setSaveAsStandard(asStandard) }} mutation={ownedStudioThemeMutation} onSave={() => void handleSaveCurrentTheme()} onSetStandard={() => void handleSetStandardTheme()} onClearStandard={() => void handleClearStandardTheme()} onDelete={(id?: unknown) => void (typeof id === 'string' ? runStudioThemeMutation('delete', id) : handleDeleteSavedTheme())} {...(popupsV2 ? { dropdowns: true } : {})} simple /></> // CHAT-V2: the theme menu's own body, with the props the theme dropdown below gives it; CHAT-V2-FIX-M (PK-2012-P F7/F8): and `simple`, the short body (Deckster themes and My themes only)",
      "    const v2Themes = <>{themePresetsConfigurationError && <p role=\"status\" data-studio-theme-config-error=\"true\" className=\"studio-theme-note\">{themePresetsConfigurationError}</p>}<StudioThemeMenu view={studioThemeView} onView={setStudioThemeView} onClose={() => setThemeOpen(false)} selection={buildTheme} presets={themePresets} presetsLoading={themePresetsLoading} presetsError={!!themePresetsError} themes={visibleSavedThemes} selectedId={selectedSavedThemeId} currentProfile={activeBuildThemeProfile} activeTheme={activeSavedTheme} standardTheme={standardTheme} onPreset={handlePresetChange} onSaved={handleSavedThemeChange} hex={brandHexDraft} onHex={handleBrandHexChange} locked={!user || isLoadingSession || templateSelectionLocked} lockReason={!user ? 'Sign in to choose a build theme.' : isLoadingSession ? 'Loading your conversation…' : templateSelectionLocked ? 'Build theme selection is locked for this deck.' : null} readBusy={studioThemeReadBusy} readFailed={!!studioThemeReadFailed} readEmpty={!!studioThemeReadOwned && studioThemeRead?.phase === 'loaded' && visibleSavedThemes.length === 0} onRefresh={() => void handleStudioThemeRefresh()} requestedTheme={requestedSavedTheme} name={saveThemeName} onName={(name) => { studioThemeDraft.current = { ...studioThemeDraft.current, name, epoch: studioThemeDraft.current.epoch + 1 }; setSaveThemeName(name) }} asStandard={saveAsStandard} onAsStandard={(asStandard) => { studioThemeDraft.current = { ...studioThemeDraft.current, asStandard, epoch: studioThemeDraft.current.epoch + 1 }; setSaveAsStandard(asStandard) }} mutation={ownedStudioThemeMutation} onSave={() => void handleSaveCurrentTheme()} onSetStandard={() => void handleSetStandardTheme()} onClearStandard={() => void handleClearStandardTheme()} onDelete={(id?: unknown) => void (typeof id === 'string' ? runStudioThemeMutation('delete', id) : handleDeleteSavedTheme())} {...(popupsV2 ? { dropdowns: true } : {})} /></> // CHAT-V2: the theme menu's own body, with the props the theme dropdown below gives it"
    ]
  ],
  "scripts/test-studio-chat-v2.mjs": [
    [
      "  match(dot, /data-dot=\"true\" aria-label=\"Thinking mode: Medium, 1 off\"/, 'a switch off: the dot, said in the name (the speed menu is \"Thinking mode\": PK-2012-P F5)') // CHAT-V2-FIX-M",
      "  match(dot, /data-dot=\"true\" aria-label=\"Speed: Medium, 1 off\"/, 'a switch off: the dot, said in the name')"
    ],
    [
      "  const plusAt = ['files', 'theme', 'template'].map(id => at(plus, `data-studio-chat-v2-row=\"${id}\"`)) // CHAT-V2-FIX-M\n  deepEq([...plusAt].sort((a, b) => a - b), plusAt, 'Attach files, Theme, Template (no separate Add pictures row: PK-2012-P F6)') // CHAT-V2-FIX-M\n  match(plus, /Attach files<\\/span><span data-studio-chat-v2-row-note=\"true\">PDF, Word, Excel, pictures/, 'Attach files says what it takes, pictures too') // CHAT-V2-FIX-M",
      "  const plusAt = ['files', 'pictures', 'theme', 'template'].map(id => at(plus, `data-studio-chat-v2-row=\"${id}\"`))\n  deepEq([...plusAt].sort((a, b) => a - b), plusAt, 'Attach files, Add pictures, Theme, Template')\n  match(plus, /Attach files<\\/span><span data-studio-chat-v2-row-note=\"true\">PDF, Word, Excel/, 'Attach files says what it takes')"
    ]
  ],
  "scripts/test-studio-chat-v2-mid-b.mjs": [
    [
      "    eq(stripChatV2MidB(rel, stripChatV2L2(rel, stripChatV2FixM(rel, now))), base, `switch off: ${rel} is the base byte for byte once this change's lines come out`) // CHAT-V2-FIX-M (PK-2012-P slice M)",
      "    eq(stripChatV2MidB(rel, stripChatV2L2(rel, now)), base, `switch off: ${rel} is the base byte for byte once this change's lines come out`)"
    ],
    [
      "    let unwrapped = stripChatV2L2(rel, stripChatV2FixM(rel, now)) // CHAT-V2-FIX-M (PK-2012-P slice M)",
      "    let unwrapped = stripChatV2L2(rel, now)"
    ]
  ],
  "scripts/test-studio-chat-v2-mid-c.mjs": [
    [
      "    eq(stripChatV2MidC(rel, stripChatV2FixM(rel, now)), base, `switch off: ${rel} is the base byte for byte once this change's lines come out`) // CHAT-V2-FIX-M (PK-2012-P slice M)\n    let unwrapped = stripChatV2FixM(rel, now) // CHAT-V2-FIX-M (PK-2012-P slice M)",
      "    eq(stripChatV2MidC(rel, now), base, `switch off: ${rel} is the base byte for byte once this change's lines come out`)\n    let unwrapped = now"
    ]
  ],
  "scripts/test-studio-chat-v2-mid-d.mjs": [
    [
      "    const now = stripChatV2FixM(CHAT_V2_MID_D_K_STRIP, kStrip).split('\\n'), was = kBase.split('\\n') // CHAT-V2-FIX-M (PK-2012-P slice M): K's strip read past slice M's one marked line too",
      "    const now = kStrip.split('\\n'), was = kBase.split('\\n')"
    ],
    [
      "  eq(stripChatV2L2(KTEST, stripChatV2FixM(KTEST, read(KTEST))), baseSource(KTEST) ?? read(KTEST), \"K's test is untouched (PK-2012-L2's and slice M's lines put back first)\") // CHAT-V2-FIX-M (PK-2012-P slice M)",
      "  eq(stripChatV2L2(KTEST, read(KTEST)), baseSource(KTEST) ?? read(KTEST), \"K's test is untouched (PK-2012-L2's lines put back first)\")"
    ],
    [
      "  for (const r of rules) for (const s of splitSelectors(r.sel)) ok(/data-studio-chat-v2-/.test(s) || s === '@font-face', `scoped to the switch's markers: ${s}`) // CHAT-V2-FIX-M (PK-2012-P slice M, F11): the one @font-face of the heading's face names no element",
      "  for (const r of rules) for (const s of splitSelectors(r.sel)) ok(/data-studio-chat-v2-/.test(s), `scoped to the switch's markers: ${s}`)"
    ],
    [
      "  match(decl(heading, 'font'), /^400 clamp\\(28px, 6\\.4vw, 34px\\)\\/1\\.12 \"Instrument Serif\", Georgia/, 'the heading: Instrument Serif 400, 28 to 34 px (PK-2012-P F11, which replaces PK-2012-L2\\'s 28 px)') // CHAT-V2-FIX-M (PK-2012-P slice M)",
      "  match(decl(heading, 'font'), /^600 28px\\/1\\.25 \"Source Serif 4\", Georgia/, 'the heading: 28 px, 600, serif (PK-2012-L2)')"
    ],
    [
      "  ['font: 400 clamp(28px, 6.4vw, 34px)/1.12 \"Instrument Serif\"', 'font: 400 16px/1.12 \"Instrument Serif\"', 'a small heading'], // CHAT-V2-FIX-M (PK-2012-P slice M)",
      "  ['font: 600 28px/1.25 \"Source Serif 4\"', 'font: 600 16px/1.25 \"Source Serif 4\"', 'a small heading'],"
    ]
  ],
  "scripts/test-studio-theme-plain-words.mjs": [
    [
      "  const source = stripChatV2FixM(FILES.menu, overrides[FILES.menu] ?? read(FILES.menu)) // CHAT-V2-FIX-M (PK-2012-P slice M): the marked block of the chat's short menu comes out first",
      "  const source = overrides[FILES.menu] ?? read(FILES.menu)"
    ]
  ]
}

/** New files (no base text to put back). */
export const CHAT_V2_FIX_M_NEW_FILES = [
  'scripts/studio-chat-v2-fix-m-strip.mjs',
  'scripts/test-studio-chat-v2-fix-m.mjs',
]

/** Files of the switch that this change edits in place (not marked: they hold no base text, only the switch draws them). */
export const CHAT_V2_FIX_M_SWITCH_FILES = [
  'lib/studio-chat-v2.ts',
  'components/builder/chat-v2/studio-chat-v2-box.tsx',
  'components/builder/chat-v2/studio-chat-v2-template.tsx',
  'components/builder/chat-v2/studio-chat-v2.css',
  'components/builder/chat-v2/studio-chat-v2-welcome.css',
]

const REGISTRY = 'scripts/studio-later-changes.mjs'
/** Every file this change's commit touches: what the older scope checks skip once the registry names it (scripts/studio-later-changes.mjs, LATER_CHANGE_FILES). */
export const CHAT_V2_FIX_M_SCOPE_FILES = new Set([...CHAT_V2_FIX_M_FILES, ...CHAT_V2_FIX_M_NEW_FILES, ...CHAT_V2_FIX_M_SWITCH_FILES, ...CHAT_V2_FIX_M_PIN_FILES, REGISTRY, 'package.json'])

/** The file without this change's lines: a rewritten line put back, then every marked line taken out (and this change's two registry lines and one package.json line). Any other file is returned as it is. */
export function stripChatV2FixM(rel, text) {
  if (typeof text !== 'string') return text
  if (rel === REGISTRY) return text.replace(/^.*import\('\.\/studio-chat-v2-fix-m-strip\.mjs'\).*\/\/ LATER-CHANGE: DECK-1, PK-2012-P slice M\b.*\n/gm, '')
  if (rel === 'package.json') return text.replace(/^ {4}"test:studio-chat-v2-fix-m": "node scripts\/test-studio-chat-v2-fix-m\.mjs",\n/gm, '')
  if (!CHAT_V2_FIX_M_FILES.includes(rel) && !CHAT_V2_FIX_M_PIN_FILES.includes(rel)) return text
  let out = text
  for (const [has, was] of CHAT_V2_FIX_M_PIN_REWRITES[rel] || []) out = out.replace(has, () => was)
  return out.split('\n').filter(line => !CHAT_V2_FIX_M_MARKER_RE.test(line)).join('\n')
}
