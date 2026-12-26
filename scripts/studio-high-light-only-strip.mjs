// DECK-1 (26 Dec 2026; CHIEF CA2-1092): at the speeds High and Extra High the Studio offers light themes only, for now. Dark themes and the "Dark" choice are greyed when High or Extra High is chosen, and High and Extra High are greyed
// when a dark theme is chosen, each with the sentence "High and Extra High come in light themes for now."; a finished deck's theme panel greys "Rebuild in dark" for a deck at High or Extra High. Nothing is ever switched by itself.
// This change adds its OWN build flag: NEXT_PUBLIC_STUDIO_HIGH_LEVELS_LIGHT_ONLY_ENABLED (exact "true", default off, build-time). With it off nothing changes: every added line is gated by the flag's constant (or computes what the line it
// sits beside computed before), and the one thing the composer publishes is not published.
// Every line this change adds to an EXISTING app file carries the marker HIGH-LIGHT-ONLY (matched as a whole token). Most are pure insertions. The lines it REWRITES are listed in HIGH_LIGHT_ONLY_REWRITES as [the line as it is now, the line as it
// was]; they are put back first, then every marked line comes out, and what is left is the base's file byte for byte (scripts/test-studio-high-light-only.mjs proves it against BASE_COMMIT).
// How the older pins reach it: this change REGISTERS its files, its strip and its .env.example block (scripts/studio-later-changes.mjs, three lines). Plain node, one import (the Studio simple slide's strip, joined branch only), nothing read from disk or git here.
import { stripSimpleSlide } from './studio-simple-slide-strip.mjs' // JOINED (DECK-1): the Studio simple slide's strip, called by stripHighLightOnly below, after this change's own lines are out


export const HIGH_LIGHT_ONLY_FLAG = 'NEXT_PUBLIC_STUDIO_HIGH_LEVELS_LIGHT_ONLY_ENABLED'
export const HIGH_LIGHT_ONLY_MARKER = 'HIGH-LIGHT-ONLY'
/** The marker as a WHOLE token. */
export const HIGH_LIGHT_ONLY_MARKER_RE = /(?<![\w-])HIGH-LIGHT-ONLY(?![\w-])/
/** uat when this change was made (origin/uat 9b1380b5). */
export const HIGH_LIGHT_ONLY_BASE_COMMIT = '9b1380b5'

export const HIGH_LIGHT_ONLY_ENV_BLOCK = `# STUDIO HIGH LEVELS LIGHT ONLY (DECK-1, CHIEF CA2-1092, 26 Dec 2026). On for the exact value "true"; default off, and then every screen is what it was. Build-time value: change it on Vercel and
# redeploy. On: with High or Extra High chosen as the speed, dark themes and the "Dark" choice are greyed (the dark-only presets corporate_dark, gilded_noir and mission_amber, a saved theme or a custom / brand
# palette whose palette_mode is dark, and the Deck mode control's Dark), and with a dark theme chosen, High and Extra High are greyed, each saying "High and Extra High come in light themes for now."; on a
# finished deck's theme panel "Rebuild in dark" is greyed for a deck at High or Extra High. No theme and no level is ever switched for the person: a dark theme already chosen with High stays, the sentence is shown.
NEXT_PUBLIC_STUDIO_HIGH_LEVELS_LIGHT_ONLY_ENABLED="false"
`

const REGISTRY = 'scripts/studio-later-changes.mjs'

/** Existing app files that get marked lines. */
export const HIGH_LIGHT_ONLY_APP_FILES = [
  'components/builder/chat-input.tsx',
  'components/builder/chat-v2/studio-chat-v2-box.tsx',
  'components/builder/studio-composer-popups-v2.css',
  'components/builder/studio-theme-menu.tsx',
  'components/builder/thinking-levels/level-picker.tsx',
  'components/studio-theme-dropdown.css',
  'components/studio-theme-panel.css',
  'components/theme-deck-mode-control.tsx',
  'components/theme-dropdown-picker.tsx',
  'components/theme-panel.tsx',
]

/** Older proofs taught to read the app files without this change's lines (their `read` line and one import line carry the marker). */
export const HIGH_LIGHT_ONLY_TAUGHT_TESTS = [
  'scripts/test-studio-app-text.mjs',
  'scripts/test-studio-chat-v2-fix-f.mjs',
  'scripts/test-studio-chat-v2-fix-k.mjs',
  'scripts/test-studio-chat-v2-fix-m.mjs',
  'scripts/test-studio-chat-v2-fix-s.mjs',
  'scripts/test-studio-chat-v2-fix-v.mjs',
  'scripts/test-studio-chat-v2-fix-w.mjs',
  'scripts/test-studio-chat-v2-mid-a.mjs',
  'scripts/test-studio-chat-v2-mid-c.mjs',
  'scripts/test-studio-chat-v2-mid-d.mjs',
  'scripts/test-studio-chat-v2.mjs',
  'scripts/test-studio-connectors-gdrive-composer.mjs',
  'scripts/test-studio-knowledge-wp7b.mjs',
  'scripts/test-studio-levels-direct-live.mjs',
  'scripts/test-studio-researcher-owner-proof.mjs',
  'scripts/test-studio-theme-blank-note.mjs',
  'scripts/test-studio-theme-brand-link.mjs',
  'scripts/test-studio-theme-dark-toggle.mjs',
  'scripts/test-studio-theme-dropdown.mjs',
  'scripts/test-studio-theme-picker-v2.mjs',
  'scripts/test-studio-theme-saved-chips.mjs',
  'scripts/test-theme-picker-canon.mjs',
]

/** Every existing file that gets marked lines. */
export const HIGH_LIGHT_ONLY_FILES = [...HIGH_LIGHT_ONLY_APP_FILES, ...HIGH_LIGHT_ONLY_TAUGHT_TESTS]

/** [the line as it is now, the line as it was] for each line this change REWRITES (put back before the marked lines come out). */
export const HIGH_LIGHT_ONLY_REWRITES = {
  "components/builder/chat-v2/studio-chat-v2-box.tsx": [
    ["  const rows = lightOnly ? speedRowsWithLightOnly(chatV2SpeedRows(level, p.levels?.plan ?? null), lightOnly.theme, level) : chatV2SpeedRows(level, p.levels?.plan ?? null) // HIGH-LIGHT-ONLY",
      "  const rows = chatV2SpeedRows(level, p.levels?.plan ?? null)"],
  ],
  "components/builder/studio-theme-menu.tsx": [
    ["  const noticesAndUndo = lightOnly && isHighLevel(lightOnly.level) ? <>{deleteUndoNotice ? <>{notices}{deleteUndoNotice}</> : notices}<p role=\"status\" data-studio-theme-high-light-only=\"true\" className=\"studio-theme-note\">{HIGH_LIGHT_ONLY_REASON}</p></> : deleteUndoNotice ? <>{notices}{deleteUndoNotice}</> : notices // HIGH-LIGHT-ONLY",
      "  const noticesAndUndo = deleteUndoNotice ? <>{notices}{deleteUndoNotice}</> : notices"],
    ["  const row = (id: string, name: string, chosen: boolean, choose: () => void, description?: string, auto = false, disabled = p.locked, color?: string) => <button type=\"button\" key={id} data-studio-theme-choice={id} data-studio-theme-selected={chosen ? 'true' : 'false'} aria-pressed={chosen} aria-label={auto ? 'Auto / default' : `Choose ${name}`} title={heldRow(id) ?? description} disabled={disabled || Boolean(heldRow(id))} onClick={choose} className=\"studio-theme-choice\">{/* HIGH-LIGHT-ONLY */}",
      "  const row = (id: string, name: string, chosen: boolean, choose: () => void, description?: string, auto = false, disabled = p.locked, color?: string) => <button type=\"button\" key={id} data-studio-theme-choice={id} data-studio-theme-selected={chosen ? 'true' : 'false'} aria-pressed={chosen} aria-label={auto ? 'Auto / default' : `Choose ${name}`} title={description} disabled={disabled} onClick={choose} className=\"studio-theme-choice\">"],
    ["      <ThemeDropdownPicker options={lightOnly ? optionsWithLightOnly(decksterOptions, presetHeldNow) : decksterOptions} selectedId={decksterSelected} locked={presetsLocked} onSelect={p.onPreset} copy={DECKSTER_THEMES_COPY} />{/* HIGH-LIGHT-ONLY */}",
      "      <ThemeDropdownPicker options={decksterOptions} selectedId={decksterSelected} locked={presetsLocked} onSelect={p.onPreset} copy={DECKSTER_THEMES_COPY} />"],
    ["      {STUDIO_THEME_SAVED_CHIPS_ENABLED ? <SavedThemePicker themes={p.themes} options={lightOnly ? optionsWithLightOnly(myThemeOptions, savedHeldNow) : myThemeOptions} selectedId={p.selectedId} locked={p.locked} onSelect={p.onSaved} copy={MY_THEMES_COPY} labelAccessory={refreshButton} /> : <ThemeDropdownPicker options={lightOnly ? optionsWithLightOnly(myThemeOptions, savedHeldNow) : myThemeOptions} selectedId={p.selectedId} locked={p.locked} onSelect={p.onSaved} copy={MY_THEMES_COPY} labelAccessory={refreshButton} />}{/* HIGH-LIGHT-ONLY */}",
      "      {STUDIO_THEME_SAVED_CHIPS_ENABLED ? <SavedThemePicker themes={p.themes} options={myThemeOptions} selectedId={p.selectedId} locked={p.locked} onSelect={p.onSaved} copy={MY_THEMES_COPY} labelAccessory={refreshButton} /> : <ThemeDropdownPicker options={myThemeOptions} selectedId={p.selectedId} locked={p.locked} onSelect={p.onSaved} copy={MY_THEMES_COPY} labelAccessory={refreshButton} />}"],
  ],
  "components/builder/thinking-levels/level-picker.tsx": [
    ["  const view = lightOnly ? viewWithLightOnly(thinkingView(value, plan), value, lightOnly.theme) : thinkingView(value, plan) // HIGH-LIGHT-ONLY",
      "  const view = thinkingView(value, plan)"],
    ["  const shown: ThinkingView = dragged ? { ...view, title: dragged.label, line: stopReason(dragged) ?? stopLine(dragged.id, plan), valueText: `${dragged.label}. ${stopReason(dragged) ?? stopLine(dragged.id, plan)}` } : view // while the thumb moves the title and the line follow it; only a commit chooses // HIGH-LIGHT-ONLY: a held stop says why",
      "  const shown: ThinkingView = dragged ? { ...view, title: dragged.label, line: stopLine(dragged.id, plan), valueText: `${dragged.label}. ${stopLine(dragged.id, plan)}` } : view // while the thumb moves the title and the line follow it; only a commit chooses"],
  ],
  "components/theme-deck-mode-control.tsx": [
    ["    const rebuildBlocked = (lightDisabled && otherPaletteMode(mode) === 'light') || darkHeld // HIGH-LIGHT-ONLY",
      "    const rebuildBlocked = lightDisabled && otherPaletteMode(mode) === 'light'"],
    ["          title={rebuildBlocked ? (darkHeld ? HIGH_LIGHT_ONLY_REASON : DARK_ONLY_REASON) : undefined} // HIGH-LIGHT-ONLY",
      "          title={rebuildBlocked ? DARK_ONLY_REASON : undefined}"],
    ["        <p role=\"status\" className={styles.note}>{existingDeckNote(mode, staged) + (lightDisabled ? ` ${DARK_ONLY_REASON}.` : '') + (highNote ? ` ${highNote}` : '')}</p>{/* HIGH-LIGHT-ONLY */}",
      "        <p role=\"status\" className={styles.note}>{existingDeckNote(mode, staged) + (lightDisabled ? ` ${DARK_ONLY_REASON}.` : '')}</p>"],
    ["          const blocked = (lightDisabled && value === 'light') || (darkHeld && value === 'dark') // HIGH-LIGHT-ONLY",
      "          const blocked = lightDisabled && value === 'light'"],
    ["              title={blocked ? (darkHeld && value === 'dark' ? HIGH_LIGHT_ONLY_REASON : DARK_ONLY_REASON) : undefined} // HIGH-LIGHT-ONLY",
      "              title={blocked ? DARK_ONLY_REASON : undefined}"],
    ["      <p className={styles.note}>{'Chosen before the build. Switching a built deck later means a rebuild.' + (lightDisabled ? ` ${DARK_ONLY_REASON}.` : '') + (highNote ? ` ${highNote}` : '')}</p>{/* HIGH-LIGHT-ONLY */}",
      "      <p className={styles.note}>{'Chosen before the build. Switching a built deck later means a rebuild.' + (lightDisabled ? ` ${DARK_ONLY_REASON}.` : '')}</p>"],
  ],
  "components/theme-dropdown-picker.tsx": [
    ["      title={option.blocked ?? option.hint} // HIGH-LIGHT-ONLY",
      "      title={option.hint}"],
  ],
  "components/theme-panel.tsx": [
    ["                  disabled={locked || Boolean(card.held)} // HIGH-LIGHT-ONLY",
      "                  disabled={locked}"],
    ["                  title={card.held ?? card.description} // HIGH-LIGHT-ONLY",
      "                  title={card.description}"],
    ["                  <span className=\"sr-only\">{card.description + (card.held ? ` ${card.held}` : '')}</span>{/* HIGH-LIGHT-ONLY */}",
      "                  <span className=\"sr-only\">{card.description}</span>"],
    ["        modeControl={deckModeControlFor('picker') ?? lightOnlyNote('stpv2-caption')} // HIGH-LIGHT-ONLY",
      "        modeControl={deckModeControlFor('picker')}"],
    ["      {deckModeControl ? <>{lockedNotice}{deckModeControl}</> : lightOnlyNote('border-b border-gray-200 px-3 py-2 text-[10px] leading-4 text-gray-500') ? <>{lockedNotice}{lightOnlyNote('border-b border-gray-200 px-3 py-2 text-[10px] leading-4 text-gray-500')}</> : lockedNotice}{/* HIGH-LIGHT-ONLY */}",
      "      {deckModeControl ? <>{lockedNotice}{deckModeControl}</> : lockedNotice}"],
    ["                    disabled={selectionLocked || Boolean(held)} // HIGH-LIGHT-ONLY",
      "                    disabled={selectionLocked}"],
  ],
  "scripts/test-studio-app-text.mjs": [
    ["const read = rel => (Object.prototype.hasOwnProperty.call(overlay, rel) ? overlay[rel] : stripSimpleSlide(rel, stripHighLightOnly(rel, fs.readFileSync(path.join(root, rel), 'utf8')))) // STUDIO-SIMPLE-SLIDE (DECK-1, Studio simple slide): files are read without its lines first // HIGH-LIGHT-ONLY (DECK-1, Studio high levels light only): its lines come out of every file this proof reads, before any other change's",
      "const read = rel => (Object.prototype.hasOwnProperty.call(overlay, rel) ? overlay[rel] : stripSimpleSlide(rel, fs.readFileSync(path.join(root, rel), 'utf8'))) // STUDIO-SIMPLE-SLIDE (DECK-1, Studio simple slide): files are read without its lines first"],
    ["    const changed = git('diff', '--name-only', `${strip.APP_TEXT_BASE_COMMIT}`, 'HEAD').split('\\n').filter(Boolean).filter(file => !(SIMPLE_SLIDE_SCOPE_FILES.has(file) || HIGH_LIGHT_ONLY_SCOPE_FILES.has(file)) || strip.APP_TEXT_SCOPE_FILES.has(file)) // STUDIO-SIMPLE-SLIDE (DECK-1, Studio simple slide): its own files are a later change's, not this one's // HIGH-LIGHT-ONLY (DECK-1, Studio high levels light only): so are this change's",
      "    const changed = git('diff', '--name-only', `${strip.APP_TEXT_BASE_COMMIT}`, 'HEAD').split('\\n').filter(Boolean).filter(file => !SIMPLE_SLIDE_SCOPE_FILES.has(file) || strip.APP_TEXT_SCOPE_FILES.has(file)) // STUDIO-SIMPLE-SLIDE (DECK-1, Studio simple slide): its own files are a later change's, not this one's"],
    ["  overlay[rel] = edit(stripSimpleSlide(rel, stripHighLightOnly(rel, fs.readFileSync(path.join(root, rel), 'utf8')))) // STUDIO-SIMPLE-SLIDE (DECK-1, Studio simple slide): the mutants start from the files without its lines // HIGH-LIGHT-ONLY (DECK-1, Studio high levels light only): the mutants start from the files without its lines",
      "  overlay[rel] = edit(stripSimpleSlide(rel, fs.readFileSync(path.join(root, rel), 'utf8'))) // STUDIO-SIMPLE-SLIDE (DECK-1, Studio simple slide): the mutants start from the files without its lines"],
  ],
  "scripts/test-studio-chat-v2-fix-f.mjs": [
    ["const read = rel => stripAppText(rel, stripSimpleSlide(rel, stripHighLightOnly(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8')))) // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above // STUDIO-SIMPLE-SLIDE (DECK-1, Studio simple slide): files are read without its lines first // HIGH-LIGHT-ONLY (DECK-1, Studio high levels light only): its lines come out of every file this proof reads, before any other change's",
      "const read = rel => stripAppText(rel, stripSimpleSlide(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8'))) // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above // STUDIO-SIMPLE-SLIDE (DECK-1, Studio simple slide): files are read without its lines first"],
  ],
  "scripts/test-studio-chat-v2-fix-k.mjs": [
    ["const read = rel => stripChatV2FixK2(rel, stripChatV2FixS(rel, stripChatV2FixF(rel, stripAppText(rel, stripSimpleSlide(rel, stripHighLightOnly(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8'))))))) // CHAT-V2-FIX-K2 (PK-2012-P slice K2): files are read without slice K2's lines (its registry and package.json lines, and its marked lines in the strips it widened) // CHAT-V2-FIX-S (PK-2012-P slice S): and without slice S's before them // CHAT-V2-FIX-F (PK-2012-P slice F): and slice F's before those // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above // STUDIO-SIMPLE-SLIDE (DECK-1, Studio simple slide): files are read without its lines first // HIGH-LIGHT-ONLY (DECK-1, Studio high levels light only): its lines come out of every file this proof reads, before any other change's",
      "const read = rel => stripChatV2FixK2(rel, stripChatV2FixS(rel, stripChatV2FixF(rel, stripAppText(rel, stripSimpleSlide(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8')))))) // CHAT-V2-FIX-K2 (PK-2012-P slice K2): files are read without slice K2's lines (its registry and package.json lines, and its marked lines in the strips it widened) // CHAT-V2-FIX-S (PK-2012-P slice S): and without slice S's before them // CHAT-V2-FIX-F (PK-2012-P slice F): and slice F's before those // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above // STUDIO-SIMPLE-SLIDE (DECK-1, Studio simple slide): files are read without its lines first"],
  ],
  "scripts/test-studio-chat-v2-fix-m.mjs": [
    ["const read = rel => stripChatV2FixK2(rel, stripAppText(rel, stripHighLightOnly(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8')))) // CHAT-V2-FIX-K2 (PK-2012-P slice K2): files are read without slice K2's lines (its registry and package.json lines, and its marked lines in the strips it widened) // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above // HIGH-LIGHT-ONLY (DECK-1, Studio high levels light only): its lines come out of every file this proof reads, before any other change's",
      "const read = rel => stripChatV2FixK2(rel, stripAppText(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8'))) // CHAT-V2-FIX-K2 (PK-2012-P slice K2): files are read without slice K2's lines (its registry and package.json lines, and its marked lines in the strips it widened) // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above"],
  ],
  "scripts/test-studio-chat-v2-fix-s.mjs": [
    ["const read = rel => stripChatV2FixF(rel, stripAppText(rel, stripSimpleSlide(rel, stripHighLightOnly(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8'))))) // CHAT-V2-FIX-F (PK-2012-P slice F): files are read without slice F's lines (its registry and package.json lines, its thread lines, and its lines in the older proofs it taught) // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above // STUDIO-SIMPLE-SLIDE (DECK-1, Studio simple slide): files are read without its lines first // HIGH-LIGHT-ONLY (DECK-1, Studio high levels light only): its lines come out of every file this proof reads, before any other change's",
      "const read = rel => stripChatV2FixF(rel, stripAppText(rel, stripSimpleSlide(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8')))) // CHAT-V2-FIX-F (PK-2012-P slice F): files are read without slice F's lines (its registry and package.json lines, its thread lines, and its lines in the older proofs it taught) // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above // STUDIO-SIMPLE-SLIDE (DECK-1, Studio simple slide): files are read without its lines first"],
  ],
  "scripts/test-studio-chat-v2-fix-v.mjs": [
    ["const read = rel => stripChatV2FixK2(rel, stripChatV2FixS(rel, stripChatV2FixF(rel, stripAppText(rel, stripHighLightOnly(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8')))))) // CHAT-V2-FIX-K2 (PK-2012-P slice K2): files are read without slice K2's lines (its registry and package.json lines, and its marked lines in the strips it widened) // CHAT-V2-FIX-S (PK-2012-P slice S): and without slice S's before them // CHAT-V2-FIX-F (PK-2012-P slice F): and slice F's before those // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above // HIGH-LIGHT-ONLY (DECK-1, Studio high levels light only): its lines come out of every file this proof reads, before any other change's",
      "const read = rel => stripChatV2FixK2(rel, stripChatV2FixS(rel, stripChatV2FixF(rel, stripAppText(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8'))))) // CHAT-V2-FIX-K2 (PK-2012-P slice K2): files are read without slice K2's lines (its registry and package.json lines, and its marked lines in the strips it widened) // CHAT-V2-FIX-S (PK-2012-P slice S): and without slice S's before them // CHAT-V2-FIX-F (PK-2012-P slice F): and slice F's before those // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above"],
  ],
  "scripts/test-studio-chat-v2-fix-w.mjs": [
    ["const read = rel => stripChatV2FixF(rel, stripAppText(rel, stripHighLightOnly(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8')))) // CHAT-V2-FIX-F (PK-2012-P slice F): files are read without slice F's lines (its registry and package.json lines, and its lines in the older proofs it taught, slice K2's among them) // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above // HIGH-LIGHT-ONLY (DECK-1, Studio high levels light only): its lines come out of every file this proof reads, before any other change's",
      "const read = rel => stripChatV2FixF(rel, stripAppText(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8'))) // CHAT-V2-FIX-F (PK-2012-P slice F): files are read without slice F's lines (its registry and package.json lines, and its lines in the older proofs it taught, slice K2's among them) // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above"],
  ],
  "scripts/test-studio-chat-v2-mid-a.mjs": [
    ["const read = rel => stripAppText(rel, stripSimpleSlide(rel, stripHighLightOnly(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8')))) // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above // STUDIO-SIMPLE-SLIDE (DECK-1, Studio simple slide): files are read without its lines first // HIGH-LIGHT-ONLY (DECK-1, Studio high levels light only): its lines come out of every file this proof reads, before any other change's",
      "const read = rel => stripAppText(rel, stripSimpleSlide(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8'))) // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above // STUDIO-SIMPLE-SLIDE (DECK-1, Studio simple slide): files are read without its lines first"],
  ],
  "scripts/test-studio-chat-v2-mid-c.mjs": [
    ["const read = rel => stripChatV2FixK2(rel, stripAppText(rel, stripHighLightOnly(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8')))) // CHAT-V2-FIX-K2 (PK-2012-P slice K2): files are read without slice K2's lines (its registry and package.json lines, and its marked lines in the strips it widened) // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above // HIGH-LIGHT-ONLY (DECK-1, Studio high levels light only): its lines come out of every file this proof reads, before any other change's",
      "const read = rel => stripChatV2FixK2(rel, stripAppText(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8'))) // CHAT-V2-FIX-K2 (PK-2012-P slice K2): files are read without slice K2's lines (its registry and package.json lines, and its marked lines in the strips it widened) // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above"],
  ],
  "scripts/test-studio-chat-v2-mid-d.mjs": [
    ["const read = rel => stripChatV2FixK2(rel, stripAppText(rel, stripHighLightOnly(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8')))) // CHAT-V2-FIX-K2 (PK-2012-P slice K2): files are read without slice K2's lines (its registry and package.json lines, and its marked lines in the strips it widened) // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above // HIGH-LIGHT-ONLY (DECK-1, Studio high levels light only): its lines come out of every file this proof reads, before any other change's",
      "const read = rel => stripChatV2FixK2(rel, stripAppText(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8'))) // CHAT-V2-FIX-K2 (PK-2012-P slice K2): files are read without slice K2's lines (its registry and package.json lines, and its marked lines in the strips it widened) // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above"],
  ],
  "scripts/test-studio-chat-v2.mjs": [
    ["const read = rel => stripAppText(rel, stripHighLightOnly(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8'))) // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above // HIGH-LIGHT-ONLY (DECK-1, Studio high levels light only): its lines come out of every file this proof reads, before any other change's",
      "const read = rel => stripAppText(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8')) // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above"],
  ],
  "scripts/test-studio-connectors-gdrive-composer.mjs": [
  ],
  "scripts/test-studio-knowledge-wp7b.mjs": [
    ["const read = rel => stripAppText(rel, stripHighLightOnly(rel, fs.readFileSync(path.join(root, rel), 'utf8'))) // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above // HIGH-LIGHT-ONLY (DECK-1, Studio high levels light only): its lines come out of every file this proof reads, before any other change's",
      "const read = rel => stripAppText(rel, fs.readFileSync(path.join(root, rel), 'utf8')) // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above"],
  ],
  "scripts/test-studio-levels-direct-live.mjs": [
    ["const read = rel => stripHighLightOnly(rel, fs.readFileSync(path.join(root, rel), 'utf8')) // HIGH-LIGHT-ONLY (DECK-1, Studio high levels light only): its lines come out of every file this proof reads, before any other change's",
      "const read = rel => fs.readFileSync(path.join(root, rel), 'utf8')"],
  ],
  "scripts/test-studio-researcher-owner-proof.mjs": [
    ["    const source = stripAppText(file, stripHighLightOnly(file, readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'))).split('\\n').filter(line => !/(?<![\\w-])CHAT-V2-FIX-[A-Z](?![\\w-])/.test(line)).join('\\n') // CHAT-V2-FIX-R (PK-2012-P slice R): the hook's lines of the PK-2012-P slices (marked CHAT-V2-FIX-<letter>, pure insertions) come out first // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above // HIGH-LIGHT-ONLY (DECK-1, Studio high levels light only): its lines come out of every file this proof reads, before any other change's",
      "    const source = stripAppText(file, readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')).split('\\n').filter(line => !/(?<![\\w-])CHAT-V2-FIX-[A-Z](?![\\w-])/.test(line)).join('\\n') // CHAT-V2-FIX-R (PK-2012-P slice R): the hook's lines of the PK-2012-P slices (marked CHAT-V2-FIX-<letter>, pure insertions) come out first // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above"],
  ],
  "scripts/test-studio-theme-blank-note.mjs": [
    ["const read = file => stripHighLightOnly(file, fs.readFileSync(path.join(treeRoot, file), 'utf8')) // HIGH-LIGHT-ONLY (DECK-1, Studio high levels light only): its lines come out of every file this proof reads, before any other change's",
      "const read = file => fs.readFileSync(path.join(treeRoot, file), 'utf8')"],
  ],
  "scripts/test-studio-theme-brand-link.mjs": [
    ["const read = rel => stripHighLightOnly(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8')) // HIGH-LIGHT-ONLY (DECK-1, Studio high levels light only): its lines come out of every file this proof reads, before any other change's",
      "const read = rel => fs.readFileSync(path.join(repoRoot, rel), 'utf8')"],
  ],
  "scripts/test-studio-theme-dark-toggle.mjs": [
    ["const read = rel => stripStudioThemeAutoPaletteMode(rel, stripStudioThemeAutoPaletteModeReload(rel, stripHighLightOnly(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8')))) // LATER-CHANGES: registry read (STUDIO-THEME-AUTO-PALETTE-MODE-RELOAD) // HIGH-LIGHT-ONLY (DECK-1, Studio high levels light only): its lines come out of every file this proof reads, before any other change's",
      "const read = rel => stripStudioThemeAutoPaletteMode(rel, stripStudioThemeAutoPaletteModeReload(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8'))) // LATER-CHANGES: registry read (STUDIO-THEME-AUTO-PALETTE-MODE-RELOAD)"],
  ],
  "scripts/test-studio-theme-dropdown.mjs": [
    ["const read = file => stripHighLightOnly(file, fs.readFileSync(path.join(treeRoot, file), 'utf8')) // HIGH-LIGHT-ONLY (DECK-1, Studio high levels light only): its lines come out of every file this proof reads, before any other change's",
      "const read = file => fs.readFileSync(path.join(treeRoot, file), 'utf8')"],
  ],
  "scripts/test-studio-theme-picker-v2.mjs": [
    ["const read = file => stripHighLightOnly(file, fs.readFileSync(path.join(treeRoot, file), 'utf8')) // HIGH-LIGHT-ONLY (DECK-1, Studio high levels light only): its lines come out of every file this proof reads, before any other change's",
      "const read = file => fs.readFileSync(path.join(treeRoot, file), 'utf8')"],
  ],
  "scripts/test-studio-theme-saved-chips.mjs": [
    ["const read = file => stripHighLightOnly(file, fs.readFileSync(path.join(treeRoot, file), 'utf8')) // HIGH-LIGHT-ONLY (DECK-1, Studio high levels light only): its lines come out of every file this proof reads, before any other change's",
      "const read = file => fs.readFileSync(path.join(treeRoot, file), 'utf8')"],
  ],
  "scripts/test-theme-picker-canon.mjs": [
  ],
}

/** New files (no base text to put back). */
export const HIGH_LIGHT_ONLY_NEW_FILES = [
  'lib/studio-high-light-only.ts',
  'scripts/studio-high-light-only-strip.mjs',
  'scripts/test-studio-high-light-only.mjs',
]

/** Every file this change's commit touches: what the older scope checks skip once the registry names it (scripts/studio-later-changes.mjs, LATER_CHANGE_FILES). */
export const HIGH_LIGHT_ONLY_SCOPE_FILES = new Set([...HIGH_LIGHT_ONLY_FILES, ...HIGH_LIGHT_ONLY_NEW_FILES, REGISTRY, 'package.json', '.env.example'])

/** The file without this change's lines: the put-backs of the rewritten lines, then every marked line (and this change's registry lines, package.json line and .env.example block). Any other file is returned as it is. */
export function stripHighLightOnlyOwn(rel, text) {
  if (typeof text !== 'string') return text
  if (rel === REGISTRY) return text.replace(/^.*import\('\.\/studio-high-light-only-strip\.mjs'\).*\/\/ LATER-CHANGE: DECK-1, Studio high levels light only\b.*\n/gm, '')
  if (rel === 'package.json') return text.replace(/^ {4}"test:studio-high-light-only": "node scripts\/test-studio-high-light-only\.mjs",\n/gm, '')
  if (rel === '.env.example') {
    const at = text.indexOf(HIGH_LIGHT_ONLY_ENV_BLOCK)
    if (at === -1) return text
    const before = text.slice(0, at), after = text.slice(at + HIGH_LIGHT_ONLY_ENV_BLOCK.length)
    if (/^\n*$/.test(after)) return (before.endsWith('\n\n') ? before.slice(0, -1) : before) + after // last in the file: the blank line before it goes
    return after.startsWith('\n') ? before + after.slice(1) : before + after // anywhere else: the blank line after it goes with it
  }
  if (!HIGH_LIGHT_ONLY_FILES.includes(rel)) return text
  let out = text
  for (const [has, was] of HIGH_LIGHT_ONLY_REWRITES[rel] || []) out = out.replace(has, () => was)
  return out.split('\n').filter(line => !HIGH_LIGHT_ONLY_MARKER_RE.test(line)).join('\n')
}

/** JOINED with the Studio simple slide (DECK-1, one branch, 26 Dec 2026): the older proofs this change taught read their files with this strip and no other, so on the joined branch it takes that change's lines out as well
 *  (its own strip, called after this change's own lines are out; it returns any file it does not own as it is). A proof that reads a file one of the two changes touched then sees uat's file, as before either. */
export function stripHighLightOnly(rel, text) {
  return stripSimpleSlide(rel, stripHighLightOnlyOwn(rel, text))
}
