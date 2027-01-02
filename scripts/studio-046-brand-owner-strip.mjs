// Piece 046 · Use only the chosen theme's brand (E07-5 / E07-15, CA2-2481 §C).
// Exact-once reverse-hunk strip helper for Studio historical pin comparisons.
// Plain node, zero imports, zero disk I/O, zero Git.

export const PIECE_046_BASE_COMMIT = 'e3b918cf5fc26acd66b5efd8baeff7a604bec53a'

export const PIECE_046_HUNKS = {
  'lib/theme-builder.ts': [
    [
      "\n/** Piece 046: outgoing build theme payload carrying optional saved ThemeProfile ID lookup metadata (never stored in BuildThemeSelection or model input). */\n" +
      "export interface BuildThemeSelectionWithProfileId extends BuildThemeSelection {\n" +
      "  profile_id?: string\n" +
      "}\n",
      '',
      'export interface BuildThemeSelectionWithProfileId extends BuildThemeSelection {',
    ],
    [
      "export function normalizeThemeProfileId(id: unknown): string | undefined {\n" +
      "  if (typeof id !== 'string') return undefined\n" +
      "  const trimmed = id.trim()\n" +
      "  if (!trimmed || trimmed.length > 128) return undefined\n" +
      "  if (/[\\u0000-\\u001f\\u007f\\s/\\\\]/.test(trimmed) || trimmed.includes('..')) return undefined\n" +
      "  return trimmed\n" +
      "}\n\n" +
      "export function attachThemeProfileId(\n" +
      "  selection: BuildThemeSelection,\n" +
      "  profileId: string | null | undefined,\n" +
      "): BuildThemeSelectionWithProfileId {\n" +
      "  const { profile_id: _droppedSnake, profileId: _droppedCamel, ...copy } =\n" +
      "    selection as BuildThemeSelectionWithProfileId & { profileId?: unknown }\n" +
      "  const normalized = selection.mode === 'auto' ? undefined : normalizeThemeProfileId(profileId)\n" +
      "  return normalized ? { ...copy, profile_id: normalized } : copy\n" +
      "}\n\n",
      '',
      'export function attachThemeProfileId(',
    ],
  ],
  'app/builder/page.tsx': [
    [
      "import {\n" +
      "  attachThemeProfileId,\n" +
      "  normalizeThemeProfileId,\n" +
      "  themeSelectionFingerprint,\n" +
      "  type BuildThemeSelection,\n" +
      "} from '@/lib/theme-builder'\n",
      "import {\n" +
      "  themeSelectionFingerprint,\n" +
      "  type BuildThemeSelection,\n" +
      "} from '@/lib/theme-builder'\n",
      '  attachThemeProfileId,\n  normalizeThemeProfileId,',
    ],
    [
      "  const { getStandardTheme, listThemes } = useThemeProfiles()\n",
      "  const { getStandardTheme } = useThemeProfiles()\n",
      'const { getStandardTheme, listThemes } = useThemeProfiles()',
    ],
    [
      "  const buildSendOptions = useMemo(\n" +
      "    () => ({\n" +
      "      ...templateSendOptions,\n" +
      "      theme: attachThemeProfileId(buildThemeSelection, activeBuildThemeProfileForSelection?.id),\n" +
      "      ...(deckIdentity ? { deckIdentity } : {}),\n" +
      "    }),\n" +
      "    [templateSendOptions, buildThemeSelection, activeBuildThemeProfileForSelection?.id, deckIdentity],\n" +
      "  )\n",
      "  const buildSendOptions = useMemo(\n" +
      "    () => ({\n" +
      "      ...templateSendOptions,\n" +
      "      theme: buildThemeSelection,\n" +
      "      ...(deckIdentity ? { deckIdentity } : {}),\n" +
      "    }),\n" +
      "    [templateSendOptions, buildThemeSelection, deckIdentity],\n" +
      "  )\n",
      '[templateSendOptions, buildThemeSelection, activeBuildThemeProfileForSelection?.id, deckIdentity]',
    ],
    [
      "\n  // Piece 046 (CA2-2481 §C.3 / CA2-2491 / CA2-2492 / REPAIR-GEMINI-C): when Director's `restored` theme carries profile_id\n" +
      "  // (e.g. another browser), match it against the user's saved themes and set that saved theme as the active profile ONLY if\n" +
      "  // its payload matches the adopted selection (including preset color_overrides after Director-equivalent cleanup; never infer\n" +
      "  // another saved theme from colours alone; ignore late lookup after local choice, session change, or newer restore).\n" +
      "  const normalizePresetColorOverrides = (\n" +
      "    overrides: Record<string, string> | undefined,\n" +
      "  ): Record<string, string> => {\n" +
      "    const cleaned: Record<string, string> = {}\n" +
      "    if (!overrides || typeof overrides !== 'object') return cleaned\n" +
      "    for (const [slot, value] of Object.entries(overrides)) {\n" +
      "      if (typeof value !== 'string') continue\n" +
      "      const trimmed = value.trim()\n" +
      "      if (!trimmed) continue\n" +
      "      const normalized = trimmed.startsWith('#') ? trimmed : `#${trimmed}`\n" +
      "      if (/^#[0-9a-fA-F]{6}$/.test(normalized)) {\n" +
      "        cleaned[slot] = normalized.toLowerCase()\n" +
      "      }\n" +
      "    }\n" +
      "    return cleaned\n" +
      "  }\n" +
      "  const restoredThemeSelectionsMatch = (\n" +
      "    a: BuildThemeSelection,\n" +
      "    b: BuildThemeSelection,\n" +
      "  ): boolean => {\n" +
      "    if (!buildThemeSelectionsEqual(a, b)) return false\n" +
      "    if (a.mode !== 'preset') return true\n" +
      "    const aOverrides = normalizePresetColorOverrides(a.color_overrides)\n" +
      "    const bOverrides = normalizePresetColorOverrides(b.color_overrides)\n" +
      "    const aKeys = Object.keys(aOverrides)\n" +
      "    const bKeys = Object.keys(bOverrides)\n" +
      "    if (aKeys.length !== bKeys.length) return false\n" +
      "    return aKeys.every(\n" +
      "      (slot) => Object.prototype.hasOwnProperty.call(bOverrides, slot) && bOverrides[slot] === aOverrides[slot],\n" +
      "    )\n" +
      "  }\n" +
      "  const restoredThemeProfileSeqRef = useRef(0)\n" +
      "  const standardReloadGuardSeqRef = useRef(0)\n" +
      "  const pendingRestoredThemeProfileRef = useRef<{\n" +
      "    seq: number\n" +
      "    profileId: string | null\n" +
      "    hasInvalidProfileId: boolean\n" +
      "    selection: BuildThemeSelection\n" +
      "    sessionId: string | null\n" +
      "  } | null>(null)\n" +
      "  useEffect(() => {\n" +
      "    if (themeSelectionChangedLocallyRef.current) {\n" +
      "      standardReloadGuardSeqRef.current += 1\n" +
      "    }\n" +
      "  }, [buildThemeSelection])\n" +
      "  const captureRestoredThemeProfile = useCallback((message: DirectorMessage) => {\n" +
      "    if (String(process.env.NEXT_PUBLIC_STUDIO_THEME_RESTORE) !== 'true') return\n" +
      "    if (themeSelectionChangedLocallyRef.current) return\n" +
      "    const step = advanceThemeRestoreGate(themeRestoreGateRef.current, themeRestoreSessionRef.current, message)\n" +
      "    const restore = step.restore\n" +
      "    if (!restore) return\n" +
      "    const seq = ++restoredThemeProfileSeqRef.current\n" +
      "    const selection = restoredAdoptedSelection(restore)\n" +
      "    if (!selection || selection.mode === 'auto') {\n" +
      "      standardReloadGuardSeqRef.current += 1\n" +
      "      pendingRestoredThemeProfileRef.current = null\n" +
      "      return\n" +
      "    }\n" +
      "    const rawTheme = restore.theme && typeof restore.theme === 'object'\n" +
      "      ? (restore.theme as { profile_id?: unknown })\n" +
      "      : null\n" +
      "    const profileId = normalizeThemeProfileId(rawTheme?.profile_id)\n" +
      "    const hasInvalidProfileId = Boolean(rawTheme && rawTheme.profile_id != null && !profileId)\n" +
      "    if (\n" +
      "      profileId ||\n" +
      "      hasInvalidProfileId ||\n" +
      "      !restoredThemeSelectionsMatch(selection, buildThemeSelectionRef.current)\n" +
      "    ) {\n" +
      "      standardReloadGuardSeqRef.current += 1\n" +
      "    }\n" +
      "    pendingRestoredThemeProfileRef.current = {\n" +
      "      seq,\n" +
      "      profileId: profileId ?? null,\n" +
      "      hasInvalidProfileId,\n" +
      "      selection,\n" +
      "      sessionId: themeRestoreSessionRef.current,\n" +
      "    }\n" +
      "  }, [])\n" +
      "  useEffect(() => {\n" +
      "    const pending = pendingRestoredThemeProfileRef.current\n" +
      "    if (!pending || themeRestoreGate.phase !== 'restored' || !user || isAuthLoading) return\n" +
      "    if (\n" +
      "      restoredThemeProfileSeqRef.current !== pending.seq ||\n" +
      "      themeSelectionChangedLocallyRef.current ||\n" +
      "      themeRestoreSessionRef.current !== pending.sessionId ||\n" +
      "      !restoredThemeSelectionsMatch(buildThemeSelectionRef.current, pending.selection)\n" +
      "    ) {\n" +
      "      if (pendingRestoredThemeProfileRef.current === pending) {\n" +
      "        pendingRestoredThemeProfileRef.current = null\n" +
      "      }\n" +
      "      return\n" +
      "    }\n" +
      "    if (pending.profileId === null) {\n" +
      "      if (pendingRestoredThemeProfileRef.current === pending) {\n" +
      "        pendingRestoredThemeProfileRef.current = null\n" +
      "      }\n" +
      "      if (pending.hasInvalidProfileId) {\n" +
      "        setActiveBuildThemeProfile(null)\n" +
      "      } else {\n" +
      "        setActiveBuildThemeProfile(current => (\n" +
      "          current && restoredThemeSelectionsMatch(current.theme_payload, pending.selection)\n" +
      "            ? current\n" +
      "            : null\n" +
      "        ))\n" +
      "      }\n" +
      "      return\n" +
      "    }\n" +
      "    setActiveBuildThemeProfile(current => (\n" +
      "      current?.id === pending.profileId && restoredThemeSelectionsMatch(current.theme_payload, pending.selection)\n" +
      "        ? current\n" +
      "        : null\n" +
      "    ))\n" +
      "    let cancelled = false\n" +
      "    void (async () => {\n" +
      "      try {\n" +
      "        const result = await listThemes()\n" +
      "        if (cancelled) return\n" +
      "        if (pendingRestoredThemeProfileRef.current === pending) {\n" +
      "          pendingRestoredThemeProfileRef.current = null\n" +
      "        }\n" +
      "        if (\n" +
      "          restoredThemeProfileSeqRef.current !== pending.seq ||\n" +
      "          themeSelectionChangedLocallyRef.current ||\n" +
      "          themeRestoreSessionRef.current !== pending.sessionId ||\n" +
      "          !restoredThemeSelectionsMatch(buildThemeSelectionRef.current, pending.selection)\n" +
      "        ) {\n" +
      "          return\n" +
      "        }\n" +
      "        const matched = result?.themes.find((theme) => theme.id === pending.profileId)\n" +
      "        if (\n" +
      "          matched?.theme_payload &&\n" +
      "          matched.theme_payload.mode !== 'auto' &&\n" +
      "          restoredThemeSelectionsMatch(matched.theme_payload, pending.selection)\n" +
      "        ) {\n" +
      "          setActiveBuildThemeProfile({\n" +
      "            id: matched.id,\n" +
      "            name: matched.name,\n" +
      "            theme_payload: matched.theme_payload,\n" +
      "          })\n" +
      "        } else {\n" +
      "          setActiveBuildThemeProfile(null)\n" +
      "        }\n" +
      "      } catch {\n" +
      "        if (cancelled) return\n" +
      "        if (pendingRestoredThemeProfileRef.current === pending) {\n" +
      "          pendingRestoredThemeProfileRef.current = null\n" +
      "        }\n" +
      "        if (\n" +
      "          restoredThemeProfileSeqRef.current !== pending.seq ||\n" +
      "          themeSelectionChangedLocallyRef.current ||\n" +
      "          themeRestoreSessionRef.current !== pending.sessionId ||\n" +
      "          !restoredThemeSelectionsMatch(buildThemeSelectionRef.current, pending.selection)\n" +
      "        ) {\n" +
      "          return\n" +
      "        }\n" +
      "        setActiveBuildThemeProfile(null)\n" +
      "      }\n" +
      "    })()\n" +
      "    return () => {\n" +
      "      cancelled = true\n" +
      "    }\n" +
      "  }, [themeRestoreGate, buildThemeSelection, user, isAuthLoading, listThemes])\n",
      '',
      'pendingRestoredThemeProfileRef',
    ],
    [
      "      const reloadGuardSeq = standardReloadGuardSeqRef.current\n" +
      "      void (async () => {\n" +
      "        try {\n" +
      "          const profile = await getStandardTheme()\n" +
      "          if (\n" +
      "            !cancelled &&\n" +
      "            standardReloadGuardSeqRef.current === reloadGuardSeq &&\n" +
      "            !themeSelectionChangedLocallyRef.current &&\n" +
      "            profile?.theme_payload &&\n" +
      "            profile.theme_payload.mode !== 'auto' &&\n" +
      "            restoredThemeSelectionsMatch(profile.theme_payload, stored.buildThemeSelection)\n" +
      "          ) {\n" +
      "            setActiveBuildThemeProfile((current) => current ?? {\n" +
      "              id: profile.id,\n" +
      "              name: profile.name,\n" +
      "              theme_payload: profile.theme_payload,\n" +
      "            })\n" +
      "          }\n" +
      "        } catch {\n" +
      "          // Standard-theme reload lookup is best-effort.\n" +
      "        }\n" +
      "      })()\n",
      "      void (async () => {\n" +
      "        const profile = await getStandardTheme()\n" +
      "        if (\n" +
      "          !cancelled &&\n" +
      "          profile?.theme_payload &&\n" +
      "          profile.theme_payload.mode !== 'auto' &&\n" +
      "          buildThemeSelectionsEqual(profile.theme_payload, stored.buildThemeSelection)\n" +
      "        ) {\n" +
      "          setActiveBuildThemeProfile({\n" +
      "            id: profile.id,\n" +
      "            name: profile.name,\n" +
      "            theme_payload: profile.theme_payload,\n" +
      "          })\n" +
      "        }\n" +
      "      })()\n",
      'const reloadGuardSeq = standardReloadGuardSeqRef.current',
    ],
    [
      "    // Choosing a saved theme is an action; clearing the profile (also sent on every keystroke of the brand-colour field) is not.\n" +
      "    if (profile) saveSessionOnFirstAction()\n" +
      "    restoredThemeProfileSeqRef.current += 1\n" +
      "    standardReloadGuardSeqRef.current += 1\n" +
      "    pendingRestoredThemeProfileRef.current = null\n" +
      "    setActiveBuildThemeProfile(profile)\n",
      "    // Choosing a saved theme is an action; clearing the profile (also sent on every keystroke of the brand-colour field) is not.\n" +
      "    if (profile) saveSessionOnFirstAction()\n" +
      "    setActiveBuildThemeProfile(profile)\n",
      "    if (profile) saveSessionOnFirstAction()\n    restoredThemeProfileSeqRef.current += 1\n",
    ],
    [
      "    onMessage: (message) => {\n" +
      "      if (String(process.env.NEXT_PUBLIC_STUDIO_THEME_RESTORE) === 'true' && message.type === 'theme_sync' && message.payload.status === 'restored') captureRestoredThemeProfile(message)\n" +
      "      // THEME-RESET-ON-RECONNECT-P1: the flag is read inline so every harness that runs this handler needs nothing new\n",
      "    onMessage: (message) => {\n" +
      "      // THEME-RESET-ON-RECONNECT-P1: the flag is read inline so every harness that runs this handler needs nothing new\n",
      'captureRestoredThemeProfile(message)',
    ],
    [
      "  const themeSyncTargetRef = useRef({\n" +
      "    isReady,\n" +
      "    presentationId: effectivePresentationId,\n" +
      "    templateModeOn,\n" +
      "    composerThemeBlocked,\n" +
      "    composerThemeFrozen,\n" +
      "    selection: buildThemeSelection,\n" +
      "    profileId: activeBuildThemeProfileForSelection?.id,\n" +
      "  })\n" +
      "  themeSyncTargetRef.current = {\n" +
      "    isReady,\n" +
      "    presentationId: effectivePresentationId,\n" +
      "    templateModeOn,\n" +
      "    composerThemeBlocked,\n" +
      "    composerThemeFrozen,\n" +
      "    selection: buildThemeSelection,\n" +
      "    profileId: activeBuildThemeProfileForSelection?.id,\n" +
      "  }\n",
      "  const themeSyncTargetRef = useRef({\n" +
      "    isReady,\n" +
      "    presentationId: effectivePresentationId,\n" +
      "    templateModeOn,\n" +
      "    composerThemeBlocked,\n" +
      "    composerThemeFrozen,\n" +
      "    selection: buildThemeSelection,\n" +
      "  })\n" +
      "  themeSyncTargetRef.current = {\n" +
      "    isReady,\n" +
      "    presentationId: effectivePresentationId,\n" +
      "    templateModeOn,\n" +
      "    composerThemeBlocked,\n" +
      "    composerThemeFrozen,\n" +
      "    selection: buildThemeSelection,\n" +
      "  }\n",
      'profileId: activeBuildThemeProfileForSelection?.id,',
    ],
    [
      "    if (!sendThemeSelection(attachThemeProfileId(target.selection, target.profileId), requestId, targetPresentationId)) {\n",
      "    if (!sendThemeSelection(target.selection, requestId, targetPresentationId)) {\n",
      'sendThemeSelection(attachThemeProfileId(target.selection, target.profileId)',
    ],
    [
      "    return carried\n" +
      "  }\n" +
      "  const clearAndApplyChatThemeSelection = (next: BuildThemeSelection): BuildThemeSelection => {\n" +
      "    restoredThemeProfileSeqRef.current += 1\n" +
      "    standardReloadGuardSeqRef.current += 1\n" +
      "    pendingRestoredThemeProfileRef.current = null\n" +
      "    setActiveBuildThemeProfile(null)\n" +
      "    return applyChatThemeSelection(next)\n" +
      "  }\n" +
      "  themeExportDirectiveRunnerRef.current =",
      "    return carried\n" +
      "  }\n" +
      "  themeExportDirectiveRunnerRef.current =",
      'const clearAndApplyChatThemeSelection =',
    ],
    [
      "    chatThemeExportInFlightRef.current[kind] = true\n" +
      "    const applyChatThemeSelection = clearAndApplyChatThemeSelection\n" +
      "    const run = message.type === 'theme_directive'\n",
      "    chatThemeExportInFlightRef.current[kind] = true\n" +
      "    const run = message.type === 'theme_directive'\n",
      'const applyChatThemeSelection = clearAndApplyChatThemeSelection',
    ],
    [
      "        pendingRequest: pending.messageText,\n" +
      "        theme: attachThemeProfileId(buildThemeSelection, activeBuildThemeProfileForSelection?.id),\n" +
      "        templateMode: Boolean(activeTemplate),\n",
      "        pendingRequest: pending.messageText,\n" +
      "        theme: buildThemeSelection,\n" +
      "        templateMode: Boolean(activeTemplate),\n",
      "        pendingRequest: pending.messageText,\n        theme: attachThemeProfileId(",
    ],
    [
      "        use_knowledge_graph: showKnowledgeGraphToggle && knowledgeGraphEnabled,\n" +
      "        theme: attachThemeProfileId(buildThemeSelection, activeBuildThemeProfileForSelection?.id),\n" +
      "        template_mode: Boolean(activeTemplate),\n",
      "        use_knowledge_graph: showKnowledgeGraphToggle && knowledgeGraphEnabled,\n" +
      "        theme: buildThemeSelection,\n" +
      "        template_mode: Boolean(activeTemplate),\n",
      "        use_knowledge_graph: showKnowledgeGraphToggle && knowledgeGraphEnabled,\n        theme: attachThemeProfileId(",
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
  'scripts/test-order-stop-only-028.mjs': [
    [
      "import { stripBuildGuard054 } from './studio-054-build-guard-strip.mjs'\n" +
      "import { undo046BrandOwner } from './studio-046-brand-owner-strip.mjs'\n",
      "import { stripBuildGuard054 } from './studio-054-build-guard-strip.mjs'\n",
      "import { undo046BrandOwner } from './studio-046-brand-owner-strip.mjs'",
    ],
    [
      "    const after028 = stripBuildGuard054(rel, undo046BrandOwner(rel, readFile(rel)))\n",
      "    const after028 = stripBuildGuard054(rel, readFile(rel))\n",
      'stripBuildGuard054(rel, undo046BrandOwner(rel, readFile(rel)))',
    ],
    [
      "    const current = stripBuildGuard054(rel, undo046BrandOwner(rel, readFile(rel)))\n",
      "    const current = stripBuildGuard054(rel, readFile(rel))\n",
      'const current = stripBuildGuard054(rel, undo046BrandOwner(rel, readFile(rel)))',
    ],
  ],
  'scripts/test-order-build-guard-054.mjs': [
    [
      "import { stripVersionCheck060 } from './studio-060-version-check-strip.mjs'\n" +
      "import { undo046BrandOwner } from './studio-046-brand-owner-strip.mjs'\n",
      "import { stripVersionCheck060 } from './studio-060-version-check-strip.mjs'\n",
      "import { undo046BrandOwner } from './studio-046-brand-owner-strip.mjs'",
    ],
    [
      "    const after054 = stripVersionCheck060(rel, undo046BrandOwner(rel, readFile(rel)))\n",
      "    const after054 = stripVersionCheck060(rel, readFile(rel))\n",
      'const after054 = stripVersionCheck060(rel, undo046BrandOwner(rel, readFile(rel)))',
    ],
    [
      "  const composedPeeled = stripStopOnly028(BUILD_GUARD_054_PAGE, stripBuildGuard054(BUILD_GUARD_054_PAGE, undo046BrandOwner(BUILD_GUARD_054_PAGE, readFile(BUILD_GUARD_054_PAGE))))\n",
      "  const composedPeeled = stripStopOnly028(BUILD_GUARD_054_PAGE, stripBuildGuard054(BUILD_GUARD_054_PAGE, readFile(BUILD_GUARD_054_PAGE)))\n",
      'undo046BrandOwner(BUILD_GUARD_054_PAGE, readFile(BUILD_GUARD_054_PAGE))',
    ],
    [
      "await check('every hunk in BUILD_GUARD_054_PAIRS throws ERR_ASSERTION on 0-match drift and on 2-match duplication', () => {\n" +
      "  for (const [rel, pairs] of Object.entries(BUILD_GUARD_054_PAIRS)) {\n" +
      "    const current = stripVersionCheck060(rel, undo046BrandOwner(rel, readFile(rel)))\n",
      "await check('every hunk in BUILD_GUARD_054_PAIRS throws ERR_ASSERTION on 0-match drift and on 2-match duplication', () => {\n" +
      "  for (const [rel, pairs] of Object.entries(BUILD_GUARD_054_PAIRS)) {\n" +
      "    const current = stripVersionCheck060(rel, readFile(rel))\n",
      "  for (const [rel, pairs] of Object.entries(BUILD_GUARD_054_PAIRS)) {\n    const current = stripVersionCheck060(rel, undo046BrandOwner(rel, readFile(rel)))",
    ],
    [
      "  for (const rel of BUILD_GUARD_054_FILES) {\n" +
      "    const current = stripVersionCheck060(rel, undo046BrandOwner(rel, readFile(rel)))\n",
      "  for (const rel of BUILD_GUARD_054_FILES) {\n" +
      "    const current = stripVersionCheck060(rel, readFile(rel))\n",
      "  for (const rel of BUILD_GUARD_054_FILES) {\n    const current = stripVersionCheck060(rel, undo046BrandOwner(rel, readFile(rel)))",
    ],
  ],
  'scripts/test-studio-theme-own-choice.mjs': [
    [
      "const registry = await import('./studio-later-changes.mjs')\n" +
      "const { undo046BrandOwner } = await import('./studio-046-brand-owner-strip.mjs')\n",
      "const registry = await import('./studio-later-changes.mjs')\n",
      "await import('./studio-046-brand-owner-strip.mjs')",
    ],
    [
      "  assert.ok(count(undo046BrandOwner(PAGE, page), '        theme: buildThemeSelection,') >= 1, 'the send still carries the page\\'s selection: Auto kept means Auto sent')\n",
      "  assert.ok(count(page, '        theme: buildThemeSelection,') >= 1, 'the send still carries the page\\'s selection: Auto kept means Auto sent')\n",
      'count(undo046BrandOwner(PAGE, page),',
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

  // If 055/053 also wrapped scripts/test-order-build-guard-054.mjs ahead of 046, peel 055/053 wrappers before running 046's exact-once hunks.
  if (
    rel === 'scripts/test-order-build-guard-054.mjs'
    && (text.includes('stripNotesSaveV2055') || text.includes('stripFinishedDecks053'))
    && text.includes('undo046BrandOwner')
  ) {
    text = text
      .replace("import { stripNotesSaveV2055 } from './studio-055-notes-save-v2-strip.mjs'\n", '')
      .replace("import { stripFinishedDecks053 } from './studio-053-finished-decks-strip.mjs'\n", '')
      .replaceAll('stripFinishedDecks053(rel, stripNotesSaveV2055(rel, undo046BrandOwner(rel, readFile(rel))))', 'undo046BrandOwner(rel, readFile(rel))')
      .replaceAll('stripNotesSaveV2055(BUILD_GUARD_054_VIEWER, readFile(BUILD_GUARD_054_VIEWER))', 'readFile(BUILD_GUARD_054_VIEWER)')
  }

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
