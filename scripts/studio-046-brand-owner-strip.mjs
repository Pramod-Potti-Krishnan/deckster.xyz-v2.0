// Piece 046 · Use only the chosen theme's brand (E07-5 / E07-15).
// Exact-once reverse-hunk strip helper for Studio historical pin comparisons.
// Plain node, zero imports, zero disk I/O, zero Git.

export const PIECE_046_BASE_COMMIT = 'e3b918cf5fc26acd66b5efd8baeff7a604bec53a'

export const PIECE_046_HUNKS = {
  'lib/theme-builder.ts': [
    [
      "  /** Piece 046: chosen saved ThemeProfile ID carried as lookup metadata (never model input). */\n" +
      "  profile_id?: string\n",
      '',
      "  /** Piece 046: chosen saved ThemeProfile ID carried as lookup metadata (never model input). */\n",
    ],
    [
      "export function normalizeThemeProfileId(id: string | null | undefined): string | undefined {\n" +
      "  if (typeof id !== 'string') return undefined\n" +
      "  const trimmed = id.trim()\n" +
      "  if (!trimmed || trimmed.length > 128) return undefined\n" +
      "  if (/[\\u0000-\\u001f\\u007f\\s/\\\\]/.test(trimmed) || trimmed.includes('..')) return undefined\n" +
      "  return trimmed\n" +
      "}\n\n" +
      "export function clearThemeProfileId(selection: BuildThemeSelection): BuildThemeSelection {\n" +
      "  if (!('profile_id' in selection)) return selection\n" +
      "  const { profile_id: _dropped, ...rest } = selection\n" +
      "  return rest\n" +
      "}\n\n" +
      "export function withThemeProfileId(\n" +
      "  selection: BuildThemeSelection,\n" +
      "  profileId: string | null | undefined,\n" +
      "): BuildThemeSelection {\n" +
      "  if (selection.mode === 'auto') return clearThemeProfileId(selection)\n" +
      "  const normalized = normalizeThemeProfileId(profileId)\n" +
      "  if (!normalized) return clearThemeProfileId(selection)\n" +
      "  return {\n" +
      "    ...selection,\n" +
      "    profile_id: normalized,\n" +
      "  }\n" +
      "}\n\n",
      '',
      'export function normalizeThemeProfileId(',
    ],
    [
      "  const profileId = selection.mode === 'auto'\n" +
      "    ? undefined\n" +
      "    : normalizeThemeProfileId(selection.profile_id)\n" +
      "  const base = 'profile_id' in selection ? clearThemeProfileId(selection) : selection\n" +
      "  const profileField = profileId !== undefined ? { profile_id: profileId } : {}\n\n" +
      "  if (selection.mode !== 'preset') {\n" +
      "    return {\n" +
      "      ...base,\n" +
      "      ...profileField,\n" +
      "      color_overrides: colorOverrides,\n" +
      "    }\n" +
      "  }\n\n" +
      "  const normalizedPreset = normalizeThemePresetId(selection.preset_id)\n" +
      "  return {\n" +
      "    ...base,\n" +
      "    ...profileField,\n",
      "\n  if (selection.mode !== 'preset') {\n" +
      "    return {\n" +
      "      ...selection,\n" +
      "      color_overrides: colorOverrides,\n" +
      "    }\n" +
      "  }\n\n" +
      "  const normalizedPreset = normalizeThemePresetId(selection.preset_id)\n" +
      "  return {\n" +
      "    ...selection,\n",
      "  const profileId = selection.mode === 'auto'",
    ],
  ],
  'components/builder/chat-input.tsx': [
    [
      "import {\n" +
      "  clearThemeProfileId,\n" +
      "  FALLBACK_THEME_PRESETS,\n" +
      "  isValidThemeHex,\n" +
      "  normalizeThemePresetId,\n" +
      "  withThemeProfileId,\n" +
      "  type BuildThemeSelection,\n" +
      "  type ThemePresetSummary,\n" +
      "} from '@/lib/theme-builder'\n",
      "import {\n" +
      "  FALLBACK_THEME_PRESETS,\n" +
      "  isValidThemeHex,\n" +
      "  normalizeThemePresetId,\n" +
      "  type BuildThemeSelection,\n" +
      "  type ThemePresetSummary,\n" +
      "} from '@/lib/theme-builder'\n",
      'clearThemeProfileId,',
    ],
    [
      "    const nextSelection: BuildThemeSelection = isValidThemeHex(normalized)\n" +
      "      ? { mode: 'custom', primary_hex: normalized.toLowerCase() }\n" +
      "      : clearThemeProfileId(buildTheme)\n" +
      "    recordStudioThemeSelection(null, nextSelection, false)\n" +
      "    if (isValidThemeHex(normalized) || nextSelection !== buildTheme) {\n" +
      "      onBuildThemeChange(nextSelection)\n" +
      "    }\n",
      "    recordStudioThemeSelection(null, isValidThemeHex(normalized) ? { mode: 'custom', primary_hex: normalized.toLowerCase() } : buildTheme, false)\n" +
      "    if (isValidThemeHex(normalized)) {\n" +
      "      onBuildThemeChange({ mode: 'custom', primary_hex: normalized.toLowerCase() })\n" +
      "    }\n",
      'const nextSelection: BuildThemeSelection = isValidThemeHex(normalized)',
    ],
    [
      "      const cleared = clearThemeProfileId(buildTheme)\n" +
      "      recordStudioThemeSelection(null, cleared, false)\n" +
      "      setSelectedSavedThemeId(null)\n" +
      "      onActiveBuildThemeProfileChange?.(null)\n" +
      "      if (cleared !== buildTheme) onBuildThemeChange(cleared)\n" +
      "      return\n" +
      "    }\n" +
      "    const profile = visibleSavedThemes.find((theme) => theme.id === themeId)\n" +
      "    if (!profile?.theme_payload) return\n" +
      "    const selection = withThemeProfileId(profile.theme_payload, profile.id)\n" +
      "    recordStudioThemeSelection(profile.id, selection, false)\n" +
      "    setRequestedSavedThemeId(null)\n" +
      "    if (studioSavedThemeRequest?.id === profile.id) setDismissedSavedThemeRequestKey(studioSavedThemeRequest.key)\n" +
      "    setSelectedSavedThemeId(profile.id)\n" +
      "    onActiveBuildThemeProfileChange?.({\n" +
      "      id: profile.id,\n" +
      "      name: profile.name,\n" +
      "      theme_payload: profile.theme_payload,\n" +
      "    })\n" +
      "    onBuildThemeChange(selection)\n",
      "      recordStudioThemeSelection(null, buildTheme, false)\n" +
      "      setSelectedSavedThemeId(null)\n" +
      "      onActiveBuildThemeProfileChange?.(null)\n" +
      "      return\n" +
      "    }\n" +
      "    const profile = visibleSavedThemes.find((theme) => theme.id === themeId)\n" +
      "    if (!profile?.theme_payload) return\n" +
      "    recordStudioThemeSelection(profile.id, profile.theme_payload, false)\n" +
      "    setRequestedSavedThemeId(null)\n" +
      "    if (studioSavedThemeRequest?.id === profile.id) setDismissedSavedThemeRequestKey(studioSavedThemeRequest.key)\n" +
      "    setSelectedSavedThemeId(profile.id)\n" +
      "    onActiveBuildThemeProfileChange?.({\n" +
      "      id: profile.id,\n" +
      "      name: profile.name,\n" +
      "      theme_payload: profile.theme_payload,\n" +
      "    })\n" +
      "    onBuildThemeChange(profile.theme_payload)\n",
      'const selection = withThemeProfileId(profile.theme_payload, profile.id)',
    ],
    [
      "    const saved = await saveTheme({\n" +
      "      name,\n" +
      "      theme: clearThemeProfileId(buildTheme),\n" +
      "      setStandard: saveAsStandard,\n" +
      "    })\n" +
      "    if (saved) {\n" +
      "      setSaveThemeName('')\n" +
      "      setSaveAsStandard(false)\n" +
      "      onBuildThemeChange(withThemeProfileId(saved.theme_payload, saved.id))\n",
      "    const saved = await saveTheme({\n" +
      "      name,\n" +
      "      theme: buildTheme,\n" +
      "      setStandard: saveAsStandard,\n" +
      "    })\n" +
      "    if (saved) {\n" +
      "      setSaveThemeName('')\n" +
      "      setSaveAsStandard(false)\n" +
      "      onBuildThemeChange(saved.theme_payload)\n",
      'theme: clearThemeProfileId(buildTheme),',
    ],
    [
      "      setSelectedSavedThemeId(null)\n" +
      "      onActiveBuildThemeProfileChange?.(null)\n" +
      "      const cleared = clearThemeProfileId(buildTheme)\n" +
      "      if (cleared !== buildTheme) onBuildThemeChange(cleared)\n" +
      "      await refreshSavedThemes()\n",
      "      setSelectedSavedThemeId(null)\n" +
      "      onActiveBuildThemeProfileChange?.(null)\n" +
      "      await refreshSavedThemes()\n",
      'if (cleared !== buildTheme) onBuildThemeChange(cleared)\n      await refreshSavedThemes()',
    ],
    [
      "      ? await saveTheme({ name, theme: clearThemeProfileId(selection), setStandard: draft.asStandard })\n",
      "      ? await saveTheme({ name, theme: selection, setStandard: draft.asStandard })\n",
      'theme: clearThemeProfileId(selection),',
    ],
    [
      "      if (choiceUnchanged && stillReady) {\n" +
      "        const savedSelection = withThemeProfileId(saved.theme_payload, saved.id)\n" +
      "        recordStudioThemeSelection(saved.id, savedSelection)\n" +
      "        setSelectedSavedThemeId(saved.id)\n" +
      "        onBuildThemeChange(savedSelection)\n",
      "      if (choiceUnchanged && stillReady) {\n" +
      "        recordStudioThemeSelection(saved.id, saved.theme_payload)\n" +
      "        setSelectedSavedThemeId(saved.id)\n" +
      "        onBuildThemeChange(saved.theme_payload)\n",
      'const savedSelection = withThemeProfileId(saved.theme_payload, saved.id)',
    ],
    [
      "      if (choiceUnchanged && stillReady && profile!.id === profileId) {\n" +
      "        const cleared = clearThemeProfileId(selection)\n" +
      "        recordStudioThemeSelection(null, cleared)\n" +
      "        setSelectedSavedThemeId(null)\n" +
      "        onActiveBuildThemeProfileChange?.(null)\n" +
      "        if (cleared !== selection) onBuildThemeChange(cleared)\n" +
      "      }\n",
      "      if (choiceUnchanged && stillReady && profile!.id === profileId) {\n" +
      "        recordStudioThemeSelection(null)\n" +
      "        setSelectedSavedThemeId(null)\n" +
      "        onActiveBuildThemeProfileChange?.(null)\n" +
      "      }\n",
      'if (cleared !== selection) onBuildThemeChange(cleared)',
    ],
  ],
  'app/api/themes/[id]/brand/route.ts': [
    [
      "import { directorRestSignHeaders, isStudioDirectorRestSignAllEnabled, resolveDirectorUserId } from '@/lib/studio-director-rest-sign'\n" +
      "import { directorEmailFallbackRead, missOnNotFound } from '@/lib/studio-director-email-fallback'\n",
      '',
      "from '@/lib/studio-director-rest-sign'\nimport { directorEmailFallbackRead, missOnNotFound } from '@/lib/studio-director-email-fallback'",
    ],
    [
      "async function resolveUserId(): Promise<string | null> {\n" +
      "  const session = await getServerSession(authOptions)\n" +
      "  const uid = (session?.user as { id?: string } | undefined)?.id || session?.user?.email\n" +
      "  return resolveDirectorUserId(uid)\n" +
      "}\n\n" +
      "function directorBrandPath(userId: string, id: string): string {\n" +
      "  return `/api/users/${encodeURIComponent(userId)}/themes/${encodeURIComponent(id)}/brand`\n" +
      "}\n\n" +
      "async function directorBrandAuthHeaders(\n" +
      "  userId: string,\n" +
      "  method: 'GET' | 'PUT',\n" +
      "  path: string,\n" +
      "): Promise<Record<string, string>> {\n" +
      "  if (isStudioDirectorRestSignAllEnabled()) {\n" +
      "    return directorRestSignHeaders(userId, method, { path })\n" +
      "  }\n" +
      "  return restEntitlementHeaders(userId, method)\n" +
      "}\n",
      "async function resolveUserId(): Promise<string | null> {\n" +
      "  const session = await getServerSession(authOptions)\n" +
      "  const uid = (session?.user as { id?: string } | undefined)?.id || session?.user?.email\n" +
      "  return uid ?? null\n" +
      "}\n",
      'async function directorBrandAuthHeaders(',
    ],
    [
      "    const path = directorBrandPath(userId, id)\n" +
      "    const r = await fetch(\n" +
      "      `${directorBaseUrl()}${path}`,\n" +
      "      { cache: 'no-store', headers: await directorBrandAuthHeaders(userId, 'GET', path) },\n" +
      "    )\n" +
      "    const legacy = await directorEmailFallbackRead(\n" +
      "      r,\n" +
      "      userId,\n" +
      "      (uid, headers) => fetch(`${directorBaseUrl()}${directorBrandPath(uid, id)}`, { cache: 'no-store', headers }),\n" +
      "      missOnNotFound,\n" +
      "    )\n" +
      "    return await answer(legacy ?? r)\n",
      "    const r = await fetch(\n" +
      "      `${directorBaseUrl()}/api/users/${encodeURIComponent(userId)}/themes/${encodeURIComponent(id)}/brand`,\n" +
      "      { cache: 'no-store', headers: restEntitlementHeaders(userId, 'GET') },\n" +
      "    )\n" +
      "    return await answer(r)\n",
      'const legacy = await directorEmailFallbackRead(',
    ],
    [
      "    const path = directorBrandPath(userId, id)\n" +
      "    const r = await fetch(\n" +
      "      `${directorBaseUrl()}${path}`,\n" +
      "      {\n" +
      "        method: 'PUT',\n" +
      "        headers: { 'Content-Type': 'application/json', ...(await directorBrandAuthHeaders(userId, 'PUT', path)) },\n" +
      "        body: JSON.stringify(checked.record),\n" +
      "      },\n" +
      "    )\n",
      "    const r = await fetch(\n" +
      "      `${directorBaseUrl()}/api/users/${encodeURIComponent(userId)}/themes/${encodeURIComponent(id)}/brand`,\n" +
      "      {\n" +
      "        method: 'PUT',\n" +
      "        headers: { 'Content-Type': 'application/json', ...restEntitlementHeaders(userId, 'PUT') },\n" +
      "        body: JSON.stringify(checked.record),\n" +
      "      },\n" +
      "    )\n",
      "await directorBrandAuthHeaders(userId, 'PUT', path)",
    ],
  ],
  'scripts/test-order-upload-formats-118.mjs': [
    [
      "    const stripMod = await import('./studio-118-upload-formats-strip.mjs')\n" +
      "    const { undo046BrandOwner } = await import('./studio-046-brand-owner-strip.mjs')\n" +
      "    const { stripChatV2 } = await import('./studio-chat-v2-strip.mjs')\n" +
      "    const { PIECE_118_BASE_COMMIT, PIECE_118_STRIP_FILES, undo118UploadFormats } = stripMod\n" +
      "    assert.equal(PIECE_118_BASE_COMMIT, 'e4938f6b7091a06ad99a1bacec2de95a9f21d956')\n" +
      "    assert.ok(PIECE_118_STRIP_FILES.includes(CHAT), 'strip helper covers components/builder/chat-input.tsx')\n" +
      "    for (const rel of PIECE_118_STRIP_FILES) {\n" +
      "      const current = undo046BrandOwner(rel, readRaw(rel))\n",
      "    const stripMod = await import('./studio-118-upload-formats-strip.mjs')\n" +
      "    const { stripChatV2 } = await import('./studio-chat-v2-strip.mjs')\n" +
      "    const { PIECE_118_BASE_COMMIT, PIECE_118_STRIP_FILES, undo118UploadFormats } = stripMod\n" +
      "    assert.equal(PIECE_118_BASE_COMMIT, 'e4938f6b7091a06ad99a1bacec2de95a9f21d956')\n" +
      "    assert.ok(PIECE_118_STRIP_FILES.includes(CHAT), 'strip helper covers components/builder/chat-input.tsx')\n" +
      "    for (const rel of PIECE_118_STRIP_FILES) {\n" +
      "      const current = readRaw(rel)\n",
      "import('./studio-046-brand-owner-strip.mjs')",
    ],
    [
      "    const rawChat = undo046BrandOwner(CHAT, readRaw(CHAT))\n",
      "    const rawChat = readRaw(CHAT)\n",
      'undo046BrandOwner(CHAT, readRaw(CHAT))',
    ],
  ],
}

export const PIECE_046_STRIP_FILES = Object.keys(PIECE_046_HUNKS)

export const PIECE_046_BRAND_OWNER_SCOPE_FILES = new Set([
  ...PIECE_046_STRIP_FILES,
  'scripts/studio-046-brand-owner-strip.mjs',
  'scripts/studio-app-text-strip.mjs',
  'scripts/studio-later-changes.mjs',
  'scripts/test-order-brand-owner-046.mjs',
])

function countOccurrences(text, needle) {
  let count = 0
  let pos = 0
  while (true) {
    const idx = text.indexOf(needle, pos)
    if (idx === -1) return count
    count += 1
    pos = idx + needle.length
  }
}

export function undo046BrandOwner(rel, text) {
  if (typeof text !== 'string') return text
  const hunks = PIECE_046_HUNKS[rel]
  if (!hunks) return text

  const matchCounts = hunks.map(([after]) => countOccurrences(text, after))
  const totalMatches = matchCounts.reduce((a, b) => a + b, 0)
  const sigPresent = hunks.some(([, , sig]) => text.includes(sig))

  if (totalMatches === 0 && !sigPresent) return text

  let out = text
  for (let i = 0; i < hunks.length; i++) {
    const [after, before] = hunks[i]
    const n = countOccurrences(out, after)
    if (n !== 1) {
      throw new Error(
        `studio-046-brand-owner-strip: ${rel} hunk #${i + 1} expected exact 1 match (drifted or partial match: appeared ${n} times)`,
      )
    }
    out = out.replace(after, () => before)
  }

  for (let i = 0; i < hunks.length; i++) {
    const [, , sig] = hunks[i]
    if (out.includes(sig)) {
      throw new Error(
        `studio-046-brand-owner-strip: ${rel} hunk #${i + 1} signature remained after strip (duplicate or drifted hunk)`,
      )
    }
  }
  return out
}

undo046BrandOwner.stripFirst = true
