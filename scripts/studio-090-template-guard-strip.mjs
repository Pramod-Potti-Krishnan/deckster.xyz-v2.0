// Piece 090 (Close Save and new decks from a template — Studio half, NEXT_PUBLIC_STUDIO_TEMPLATE_GUARD_V1)
// test-only comparison helper: reverses ONLY the exact Piece 090 hunks back to base
// e3d44c5ce32b6e9c08d87bbdeddb650f71669353 in memory for historical base-commit / saved-baseline comparisons.
import assert from 'node:assert/strict'

export const TEMPLATE_GUARD_090_BASE_COMMIT = "e3d44c5ce32b6e9c08d87bbdeddb650f71669353"
const REGISTRY = 'scripts/studio-later-changes.mjs'

export const TEMPLATE_GUARD_090_FILES = [
  "app/api/composer-library/[...path]/route.ts",
  "app/builder/page.tsx",
  "components/builder/chat-input.tsx",
  "components/builder/chat/studio-chat-commands.tsx",
  "components/builder/chat/studio-chat-parity-more.tsx",
  "components/builder/composer-library-dialog.tsx",
  "components/builder/template-picker.tsx",
  "components/presentation-viewer.tsx",
  "components/studio-libraries/library-controls.tsx",
  "components/studio-libraries/templates-workspace.tsx",
  "components/studio-template-workspace/header.tsx",
  "components/studio-template-workspace/picker.tsx",
  "components/studio-template-workspace/workspace.tsx",
  "components/template-save-dialog.tsx",
  "hooks/use-deckster-websocket-v2.ts",
  "hooks/use-templates.ts",
  "lib/studio-chat-commands.ts",
  "lib/studio-chat-parity-more.ts",
  "lib/studio-chat-parity-templates.ts",
  "lib/studio-chat-parity-workspace.ts",
  "lib/studio-composer-popups.ts",
  "lib/studio-template-progress.ts",
  "lib/template-save-gate.ts"
]

export const TEMPLATE_GUARD_090_SCOPE_FILES = new Set([
  ...TEMPLATE_GUARD_090_FILES,
  'lib/studio-template-guard.ts',
  'scripts/studio-090-template-guard-strip.mjs',
  'scripts/test-order-template-guard-090-studio.mjs',
  'scripts/test-template-save-gate.mjs',
  'scripts/studio-join3-strip.mjs',
  'scripts/studio-060-version-check-strip.mjs',
  'scripts/test-studio-rail-add-slide.mjs',
  'scripts/test-studio-template-progress.mjs',
  'scripts/test-order-safe-slide-menu-063-studio.mjs',
  'scripts/test-order-safe-refine-062-studio.mjs',
  'scripts/test-order-version-check-060.mjs',
  'scripts/test-order-notes-save-v2-055.mjs',
  'scripts/test-order-build-guard-054.mjs',
  'scripts/test-atlas-template-watch.mjs',
  REGISTRY,
])

export const TEMPLATE_GUARD_090_SIGS = {
  "app/api/composer-library/[...path]/route.ts": [
    "NEXT_PUBLIC_STUDIO_TEMPLATE_GUARD_V1"
  ],
  "app/builder/page.tsx": [
    "studio-template-guard",
    "isStudioTemplateGuardEnabled"
  ],
  "components/builder/chat-input.tsx": [
    "studio-template-guard",
    "isStudioTemplateGuardEnabled"
  ],
  "components/builder/chat/studio-chat-commands.tsx": [
    "studio-template-guard",
    "isStudioTemplateGuardEnabled"
  ],
  "components/builder/chat/studio-chat-parity-more.tsx": [
    "studio-template-guard",
    "isStudioTemplateGuardEnabled"
  ],
  "components/builder/composer-library-dialog.tsx": [
    "NEXT_PUBLIC_STUDIO_TEMPLATE_GUARD_V1",
    "templateGuardEnabled"
  ],
  "components/builder/template-picker.tsx": [
    "studio-template-guard",
    "isStudioTemplateGuardEnabled"
  ],
  "components/presentation-viewer.tsx": [
    "studio-template-guard",
    "NEXT_PUBLIC_STUDIO_TEMPLATE_GUARD_V1"
  ],
  "components/studio-libraries/library-controls.tsx": [
    "hideCreate"
  ],
  "components/studio-libraries/templates-workspace.tsx": [
    "studio-template-guard",
    "isStudioTemplateGuardEnabled"
  ],
  "components/studio-template-workspace/header.tsx": [
    "studio-template-guard",
    "isStudioTemplateGuardEnabled"
  ],
  "components/studio-template-workspace/picker.tsx": [
    "studio-template-guard",
    "isStudioTemplateGuardEnabled"
  ],
  "components/studio-template-workspace/workspace.tsx": [
    "studio-template-guard",
    "isStudioTemplateGuardEnabled"
  ],
  "components/template-save-dialog.tsx": [
    "studio-template-guard",
    "isStudioTemplateGuardEnabled"
  ],
  "hooks/use-deckster-websocket-v2.ts": [
    "studio-template-guard",
    "isStudioTemplateGuardEnabled"
  ],
  "hooks/use-templates.ts": [
    "studio-template-guard",
    "templateSaveRefusalMessage"
  ],
  "lib/studio-chat-commands.ts": [
    "studio-template-guard",
    "isStudioTemplateGuardEnabled"
  ],
  "lib/studio-chat-parity-more.ts": [
    "studio-template-guard",
    "isStudioTemplateGuardEnabled"
  ],
  "lib/studio-chat-parity-templates.ts": [
    "NEXT_PUBLIC_STUDIO_TEMPLATE_GUARD_V1"
  ],
  "lib/studio-chat-parity-workspace.ts": [
    "studio-template-guard",
    "isStudioTemplateGuardEnabled"
  ],
  "lib/studio-composer-popups.ts": [
    "studio-template-guard",
    "isStudioTemplateGuardEnabled"
  ],
  "lib/studio-template-progress.ts": [
    "studio-template-guard",
    "isStudioTemplateGuardEnabled"
  ],
  "lib/template-save-gate.ts": [
    "NEXT_PUBLIC_STUDIO_TEMPLATE_GUARD_V1",
    "templateGuardEnabled"
  ]
}

export const TEMPLATE_GUARD_090_PAIRS = {
  "app/api/composer-library/[...path]/route.ts": [
    [
      "      const payload = JSON.parse(Buffer.concat(chunks).toString('utf8'))\n      if (use && process.env.NEXT_PUBLIC_STUDIO_TEMPLATE_GUARD_V1 === 'true' && payload && typeof payload === 'object' && !Array.isArray(payload) && (payload.brief !== undefined || payload.mode !== undefined)) {\n        return NextResponse.json(\n          {\n            error: \"You can't start a new deck from this template.\",\n            code: 'TEMPLATE_REUSE_CLOSED',\n            detail: { code: 'TEMPLATE_REUSE_CLOSED', message: \"You can't start a new deck from this template.\" },\n          },\n          { status: 403, headers: { 'Cache-Control': 'no-store' } },\n        )\n      }\n      const dittoEnabled = process.env.NEXT_PUBLIC_COMPOSER_STAGE1B_DITTO_ENABLED === 'true'",
      "      const payload = JSON.parse(Buffer.concat(chunks).toString('utf8'))\n      const dittoEnabled = process.env.NEXT_PUBLIC_COMPOSER_STAGE1B_DITTO_ENABLED === 'true'",
      "route.ts:090-hunk-1"
    ]
  ],
  "app/builder/page.tsx": [
    [
      "import { TemplatePickerContent } from \"@/components/builder/template-picker\"\nimport { applyAcknowledgedTemplateClear, buildTemplateGuardClearActionValue, extractTemplateGuardClearExpectedId, isStudioTemplateGuardEnabled, isTemplateGuardClearActionValue, parseTemplateGuardActionRequest, parseTemplateGuardClearConfirmed, TEMPLATE_GUARD_BLOCKED_GENERATION, TEMPLATE_GUARD_REMOVE_ACTION, type TemplateGuardHoldState } from \"@/lib/studio-template-guard\" // TEMPLATE-GUARD-090\nimport { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from \"@/components/ui/dialog\"",
      "import { TemplatePickerContent } from \"@/components/builder/template-picker\"\nimport { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from \"@/components/ui/dialog\"",
      "page.tsx:090-hunk-1"
    ],
    [
      "  const [activeTemplate, setActiveTemplate] = useState<BuilderTemplateSelection | null>(null)\n  const templateGuardEnabled = isStudioTemplateGuardEnabled() // TEMPLATE-GUARD-090\n  const [templateGuardHold, setTemplateGuardHold] = useState<TemplateGuardHoldState | null>(null) // TEMPLATE-GUARD-090\n  const [templateGuardClearing, setTemplateGuardClearing] = useState(false) // TEMPLATE-GUARD-090\n  const templateGuardPendingClearIdRef = useRef<string | null>(null) // TEMPLATE-GUARD-090\n  const activeTemplateRef = useRef<BuilderTemplateSelection | null>(null) // TEMPLATE-GUARD-090\n  activeTemplateRef.current = activeTemplate // TEMPLATE-GUARD-090\n  const lastSubmittedDraftRef = useRef<string>('') // TEMPLATE-GUARD-090\n  const removeGuardedTemplateRef = useRef<((expectedIdOverride?: string | null) => Promise<void>) | null>(null) // TEMPLATE-GUARD-090\n  const builderCacheOwnerRef = useRef<string | null>(null) // TEMPLATE-GUARD-090\n  builderCacheOwnerRef.current = builderCacheOwner // TEMPLATE-GUARD-090\n  // MDC P4: late-bound handle so the WS hook options (declared earlier) can",
      "  const [activeTemplate, setActiveTemplate] = useState<BuilderTemplateSelection | null>(null)\n  // MDC P4: late-bound handle so the WS hook options (declared earlier) can",
      "page.tsx:090-hunk-2"
    ],
    [
      "  const [templateOverrides, setTemplateOverrides] = useState<TemplateOverrides>({})\n  const templateOverridesRef = useRef<TemplateOverrides>({}) // TEMPLATE-GUARD-090\n  templateOverridesRef.current = templateOverrides // TEMPLATE-GUARD-090\n  const [selectedTemplateElementId, setSelectedTemplateElementId] = useState<string | null>(null)",
      "  const [templateOverrides, setTemplateOverrides] = useState<TemplateOverrides>({})\n  const [selectedTemplateElementId, setSelectedTemplateElementId] = useState<string | null>(null)",
      "page.tsx:090-hunk-3"
    ],
    [
      "  const [activeBuildThemeProfile, setActiveBuildThemeProfile] = useState<ActiveBuildThemeProfile | null>(null)\n  const activeBuildThemeProfileRef = useRef<ActiveBuildThemeProfile | null>(null) // TEMPLATE-GUARD-090\n  activeBuildThemeProfileRef.current = activeBuildThemeProfile // TEMPLATE-GUARD-090\n  const [themeSync, setThemeSync] = useState<ThemeSyncState>(IDLE_THEME_SYNC)",
      "  const [activeBuildThemeProfile, setActiveBuildThemeProfile] = useState<ActiveBuildThemeProfile | null>(null)\n  const [themeSync, setThemeSync] = useState<ThemeSyncState>(IDLE_THEME_SYNC)",
      "page.tsx:090-hunk-4"
    ],
    [
      "  const studioTemplateWorkspace = studioShell && process.env.NEXT_PUBLIC_STUDIO_TEMPLATE_WORKSPACE === 'true'\n  const runComposerTemplateAction = (request: ComposerLibraryRequest) => {\n    if (templateGuardEnabled && request.action !== 'use') {\n      toast({ title: TEMPLATE_GUARD_BLOCKED_GENERATION })\n      return\n    }\n    setComposerLibraryRequest(request); setShowComposerLibrary(true)\n  }\n  const workspaceRef = useRef<HTMLDivElement>(null)",
      "  const studioTemplateWorkspace = studioShell && process.env.NEXT_PUBLIC_STUDIO_TEMPLATE_WORKSPACE === 'true'\n  const runComposerTemplateAction = (request: ComposerLibraryRequest) => { setComposerLibraryRequest(request); setShowComposerLibrary(true) }\n  const workspaceRef = useRef<HTMLDivElement>(null)",
      "page.tsx:090-hunk-5"
    ],
    [
      "    setTemplateSourceSlideIndex(0)\n    if (templateGuardEnabled) {\n      setTemplateGuardHold(null)\n      setTemplateGuardClearing(false)\n      templateGuardPendingClearIdRef.current = null\n      lastSubmittedDraftRef.current = ''\n    }\n  }, [clearSlideComposerWork, currentSessionId])",
      "    setTemplateSourceSlideIndex(0)\n  }, [clearSlideComposerWork, currentSessionId])",
      "page.tsx:090-hunk-6"
    ],
    [
      "  const handleSelectTemplate = useCallback((template: BuilderTemplateSelection) => {\n    if (templateGuardEnabled) {\n      toast({ title: TEMPLATE_GUARD_BLOCKED_GENERATION })\n      return\n    }\n    if (isBuildMutatingRef.current) {",
      "  const handleSelectTemplate = useCallback((template: BuilderTemplateSelection) => {\n    if (isBuildMutatingRef.current) {",
      "page.tsx:090-hunk-7"
    ],
    [
      "  const handleClearTemplate = useCallback(() => {\n    if (templateGuardEnabled && activeTemplateRef.current) {\n      void removeGuardedTemplateRef.current?.(activeTemplateRef.current.id)\n      return\n    }\n    if (isBuildMutatingRef.current) {",
      "  const handleClearTemplate = useCallback(() => {\n    if (isBuildMutatingRef.current) {",
      "page.tsx:090-hunk-8"
    ],
    [
      "  const handleTemplateModeChange = useCallback(async (enabled: boolean) => {\n    if (enabled && templateGuardEnabled) {\n      toast({ title: TEMPLATE_GUARD_BLOCKED_GENERATION })\n      return\n    }\n    if (enabled && isBuildMutatingRef.current) {",
      "  const handleTemplateModeChange = useCallback(async (enabled: boolean) => {\n    if (enabled && isBuildMutatingRef.current) {",
      "page.tsx:090-hunk-9"
    ],
    [
      "\n      if (templateGuardEnabled) {\n        const guardAction = parseTemplateGuardActionRequest(message)\n        if (guardAction) {\n          setIsGeneratingFinal(false)\n          setIsGeneratingStrawman(false)\n          setTemplateReuseAwaitingInput(false)\n          setTemplateGuardClearing(false)\n          templateGuardPendingClearIdRef.current = null\n          setTemplateGuardHold({\n            expectedTemplateId: guardAction.expectedTemplateId ?? activeTemplateRef.current?.id ?? null,\n            failed: guardAction.failed,\n            source: 'server',\n          })\n          if (!guardAction.failed && lastSubmittedDraftRef.current) {\n            const restoredDraft = lastSubmittedDraftRef.current\n            setInputMessage((current) => current.trim() ? current : restoredDraft)\n          }\n          return\n        }\n        const guardCleared = parseTemplateGuardClearConfirmed(message)\n        if (guardCleared) {\n          const sid = currentSessionIdRef.current ?? ''\n          const pending =\n            pendingHandoffMemoryRef.current?.new_session_id === sid\n              ? pendingHandoffMemoryRef.current\n              : (typeof window !== 'undefined' && sid ? readPendingHandoff(window.sessionStorage, sid) : null)\n          const clearResult = applyAcknowledgedTemplateClear({\n            activeTemplate: activeTemplateRef.current,\n            templateOverrides: templateOverridesRef.current,\n            pendingHandoff: pending,\n            clearedTemplateId: guardCleared.clearedTemplateId ?? templateGuardPendingClearIdRef.current,\n          })\n          setTemplateGuardClearing(false)\n          templateGuardPendingClearIdRef.current = null\n          if (clearResult.cleared) {\n            setActiveTemplate(null)\n            setTemplateModeOn(false)\n            setTemplateSnapshot(null)\n            setTemplateSnapshotLoading(false)\n            setTemplateBlueprintDirty(false)\n            setTemplateBlueprintSaving(false)\n            setTemplateParamsCollapsed(false)\n            setTemplateOverrides({})\n            setSelectedTemplateElementId(null)\n            setTemplateSourceSlideIndex(0)\n            setTemplateReuseAwaitingInput(false)\n            if (pending && (pending.template_mode || pending.template_id)) {\n              if (pending.text) {\n                const preservedText = pending.text\n                setInputMessage((current) => current.trim() ? current : preservedText)\n              }\n              pendingHandoffMemoryRef.current = null\n              if (typeof window !== 'undefined' && sid) {\n                try { clearPendingHandoff(window.sessionStorage, sid) } catch {}\n              }\n            }\n            if (builderCacheOwnerRef.current && sid) {\n              writeBuilderSessionOptions(\n                builderCacheOwnerRef.current,\n                sid,\n                null,\n                buildThemeSelectionRef.current,\n                activeBuildThemeProfileRef.current,\n              )\n            }\n            setTemplateGuardHold(null)\n          } else {\n            setTemplateGuardHold({\n              expectedTemplateId: activeTemplateRef.current?.id ?? null,\n              failed: true,\n              source: 'server',\n            })\n          }\n          return\n        }\n      }\n\n      const isTemplateActionRequest = message.type === 'action_request'",
      "\n      const isTemplateActionRequest = message.type === 'action_request'",
      "page.tsx:090-hunk-10"
    ],
    [
      "\n    if (templateGuardEnabled && activeTemplate && !templateSelectionLockedRef.current) {\n      setTemplateGuardHold({ expectedTemplateId: activeTemplate.id, failed: false, source: 'local' })\n      return false\n    }\n\n    if (activeTemplate && !isTemplateGenerationReady(activeTemplate)) {",
      "\n    if (activeTemplate && !isTemplateGenerationReady(activeTemplate)) {",
      "page.tsx:090-hunk-11"
    ],
    [
      "      const sendTypedTurn = async (options: Parameters<typeof sendMessageWhenConnected>[3]) => {\n        if (templateGuardEnabled) lastSubmittedDraftRef.current = submittedDraft.trim() === messageText ? submittedDraft : messageText\n        if (gdriveLinkedIdsRef.current) options = { ...options, linkedItemIds: gdriveLinkedIdsRef.current } // GDRIVE-COMPOSER: linked_item_ids on handleSendMessage's three typed build sends, added here so their option literals stay the base's (#608 hook; dropped there with the session-links flag off)",
      "      const sendTypedTurn = async (options: Parameters<typeof sendMessageWhenConnected>[3]) => {\n        if (gdriveLinkedIdsRef.current) options = { ...options, linkedItemIds: gdriveLinkedIdsRef.current } // GDRIVE-COMPOSER: linked_item_ids on handleSendMessage's three typed build sends, added here so their option literals stay the base's (#608 hook; dropped there with the session-links flag off)",
      "page.tsx:090-hunk-12"
    ],
    [
      "    if (!pending || !sourceSessionId || !userId || manualDeckHandoffBusy) return\n    if (templateGuardEnabled && activeTemplate && !templateSelectionLockedRef.current) {\n      if (pending.messageText) setInputMessage((current) => current.trim() ? current : pending.messageText)\n      setPendingManualDeckBuild(null)\n      setTemplateGuardHold({ expectedTemplateId: activeTemplate.id, failed: false, source: 'local' })\n      return\n    }\n",
      "    if (!pending || !sourceSessionId || !userId || manualDeckHandoffBusy) return\n",
      "page.tsx:090-hunk-13"
    ],
    [
      "    if (!pending) return\n    if (templateGuardEnabled && (pending.template_mode || pending.template_id)) {\n      if (pending.text) {\n        const preservedText = pending.text\n        setInputMessage((current) => current.trim() ? current : preservedText)\n      }\n      setTemplateGuardHold({\n        expectedTemplateId: pending.template_id ?? activeTemplateRef.current?.id ?? null,\n        failed: false,\n        source: 'local',\n      })\n      return\n    }\n    if (studioShell && !canAutomaticallySubmitStudioHandoff(pending, {",
      "    if (!pending) return\n    if (studioShell && !canAutomaticallySubmitStudioHandoff(pending, {",
      "page.tsx:090-hunk-14"
    ],
    [
      "\n  const handleRemoveGuardedTemplate = useCallback(async (expectedIdOverride?: string | null) => {\n    if (!templateGuardEnabled || templateGuardClearing) return\n    const expectedId = expectedIdOverride ?? templateGuardHold?.expectedTemplateId ?? activeTemplateRef.current?.id ?? null\n    const holdSource = templateGuardHold?.source ?? 'local'\n    setTemplateGuardClearing(true)\n    templateGuardPendingClearIdRef.current = expectedId\n    let sent = false\n    try {\n      sent = await sendMessageWhenConnected(TEMPLATE_GUARD_REMOVE_ACTION, undefined, undefined, {\n        actionValue: buildTemplateGuardClearActionValue(expectedId),\n        actionLabel: TEMPLATE_GUARD_REMOVE_ACTION,\n        templateClearExpectedId: expectedId,\n      })\n    } catch {\n      sent = false\n    }\n    if (!sent) {\n      setTemplateGuardClearing(false)\n      templateGuardPendingClearIdRef.current = null\n      setTemplateGuardHold({ expectedTemplateId: expectedId, failed: true, source: holdSource })\n    }\n  }, [sendMessageWhenConnected, templateGuardClearing, templateGuardEnabled, templateGuardHold])\n  removeGuardedTemplateRef.current = handleRemoveGuardedTemplate\n\n  // Handle action button clicks\n  const handleActionClick = useCallback(async (action: ActionRequest['payload']['actions'][0], actionRequestMessageId: string, answerKey: string = actionRequestMessageId) => {\n    if (templateGuardEnabled && isTemplateGuardClearActionValue(action.value)) {\n      void handleRemoveGuardedTemplate(extractTemplateGuardClearExpectedId(action.value))\n      return\n    }\n    const agentModeRef = STUDIO_AGENT_MODE_ENABLED && voiceOriginatedSend(action.label) ? agentVoiceModeRef : agentBuildModeRef // AGENT-MODE-WIRE: the same for a card's button: a spoken \"yes\" is this click with the call's words armed, and it sends \"standard\", not the picker's Agent",
      "\n  // Handle action button clicks\n  const handleActionClick = useCallback(async (action: ActionRequest['payload']['actions'][0], actionRequestMessageId: string, answerKey: string = actionRequestMessageId) => {\n    const agentModeRef = STUDIO_AGENT_MODE_ENABLED && voiceOriginatedSend(action.label) ? agentVoiceModeRef : agentBuildModeRef // AGENT-MODE-WIRE: the same for a card's button: a spoken \"yes\" is this click with the call's words armed, and it sends \"standard\", not the picker's Agent",
      "page.tsx:090-hunk-15"
    ],
    [
      "                    onOpenComposerLibrary={composerLibraryEnabled ? () => setShowComposerLibrary(true) : undefined}\n                    {...(studioPopupsV2 && composerLibraryEnabled ? { onComposerTemplateAction: templateGuardEnabled ? runComposerTemplateAction : (request: ComposerLibraryRequest) => { setComposerLibraryRequest(request); setShowComposerLibrary(true) } } : {})}\n                    onClearTemplate={handleClearTemplate}\n                    templateGuardHold={templateGuardEnabled ? templateGuardHold : null}\n                    templateGuardClearing={templateGuardEnabled ? templateGuardClearing : false}\n                    onRemoveGuardedTemplate={templateGuardEnabled ? () => { void handleRemoveGuardedTemplate() } : undefined}\n                    templateSelectionLocked={generationSelectionsLocked}",
      "                    onOpenComposerLibrary={composerLibraryEnabled ? () => setShowComposerLibrary(true) : undefined}\n                    {...(studioPopupsV2 && composerLibraryEnabled ? { onComposerTemplateAction: (request: ComposerLibraryRequest) => { setComposerLibraryRequest(request); setShowComposerLibrary(true) } } : {})}\n                    onClearTemplate={handleClearTemplate}\n                    templateSelectionLocked={generationSelectionsLocked}",
      "page.tsx:090-hunk-16"
    ]
  ],
  "components/builder/chat-input.tsx": [
    [
      "import { ChatV2TemplateBody, chatV2TemplateContentProps } from './chat-v2/studio-chat-v2-template' // CHAT-V2\nimport {\n  isStudioTemplateGuardEnabled,\n  TEMPLATE_GUARD_FAILED_CLEAR,\n  TEMPLATE_GUARD_REMOVE_ACTION,\n  TEMPLATE_GUARD_STALE_SELECTION,\n  type TemplateGuardHoldState,\n} from '@/lib/studio-template-guard'\nimport { CHAT_V2_WORDS, chatV2ThemeColor, studioChatV2On } from '@/lib/studio-chat-v2' // CHAT-V2",
      "import { ChatV2TemplateBody, chatV2TemplateContentProps } from './chat-v2/studio-chat-v2-template' // CHAT-V2\nimport { CHAT_V2_WORDS, chatV2ThemeColor, studioChatV2On } from '@/lib/studio-chat-v2' // CHAT-V2",
      "chat-input.tsx:090-hunk-1"
    ],
    [
      "  onClearTemplate?: () => void\n  templateGuardHold?: TemplateGuardHoldState | null\n  templateGuardClearing?: boolean\n  onRemoveGuardedTemplate?: () => void\n  templateSelectionLocked?: boolean",
      "  onClearTemplate?: () => void\n  templateSelectionLocked?: boolean",
      "chat-input.tsx:090-hunk-2"
    ],
    [
      "  onClearTemplate,\n  templateGuardHold = null,\n  templateGuardClearing = false,\n  onRemoveGuardedTemplate,\n  templateSelectionLocked = false,",
      "  onClearTemplate,\n  templateSelectionLocked = false,",
      "chat-input.tsx:090-hunk-3"
    ],
    [
      "  if (voiceCall?.active) return null // VOICE-CALL (NEXT_PUBLIC_STUDIO_VOICE_CALL): while a call is on you are only talking; the composer (and its draft, which stays in the page) comes back when it ends\n  const templateGuardEnabled = isStudioTemplateGuardEnabled()\n  const templateGuardNotice = templateGuardEnabled && templateGuardHold ? (\n    <div\n      data-studio-template-guard-hold=\"true\"\n      role=\"alert\"\n      className=\"mb-2 flex items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200\"\n    >\n      <span>{templateGuardHold.failed ? TEMPLATE_GUARD_FAILED_CLEAR : TEMPLATE_GUARD_STALE_SELECTION}</span>\n      <Button\n        type=\"button\"\n        size=\"sm\"\n        variant=\"outline\"\n        data-studio-template-guard-remove=\"true\"\n        disabled={templateGuardClearing}\n        onClick={() => onRemoveGuardedTemplate?.()}\n        className=\"h-6 shrink-0 px-2 text-xs\"\n      >\n        {TEMPLATE_GUARD_REMOVE_ACTION}\n      </Button>\n    </div>\n  ) : null\n  if (studioChatV2On()) { // CHAT-V2 (NEXT_PUBLIC_STUDIO_CHAT_V2, default off; PK-2012-K): the chat panel's new bottom box in place of the return below, fed by this composer's own state and handlers; off, this block never runs",
      "  if (voiceCall?.active) return null // VOICE-CALL (NEXT_PUBLIC_STUDIO_VOICE_CALL): while a call is on you are only talking; the composer (and its draft, which stays in the page) comes back when it ends\n  if (studioChatV2On()) { // CHAT-V2 (NEXT_PUBLIC_STUDIO_CHAT_V2, default off; PK-2012-K): the chat panel's new bottom box in place of the return below, fed by this composer's own state and handlers; off, this block never runs",
      "chat-input.tsx:090-hunk-4"
    ],
    [
      "    const v2ThemeMenuProps = { onKeyDownCapture: (event: React.KeyboardEvent) => { if (event.key === 'Tab') event.stopPropagation() }, 'data-studio-composer-menu': 'theme', 'data-studio-v4-chrome': process.env.NEXT_PUBLIC_STUDIO_V4_TOKENS === 'true' ? 'true' : undefined, 'data-studio-v4-type': process.env.NEXT_PUBLIC_STUDIO_V4_TYPE === 'true' ? 'true' : undefined, 'data-studio-v4-menu': 'theme', className: 'studio-theme-popover', ...(popupsV2 ? { 'data-studio-composer-dd': 'true', onEscapeKeyDown: keepPopupOpenForDropdownList } : {}) } // CHAT-V2: the theme dropdown's own attributes, as below\n    const v2HasTemplates = templateGuardEnabled ? Boolean(onOpenComposerLibrary) : Boolean((templateBuilderEnabled && onSelectTemplate) || onOpenComposerLibrary) // CHAT-V2: the template picker is offered when the toolbar offers it\n    const v2TemplateOpen = popupsV2 ? { open: composerPopup === 'template', onOpenChange: popupSetter('template') } : chatCommands.templatePicker.open !== undefined ? { open: chatCommands.templatePicker.open, onOpenChange: chatCommands.templatePicker.onOpenChange } : {} // CHAT-V2: the template picker's open state, as the toolbar's picker gets it (else the box keeps it)",
      "    const v2ThemeMenuProps = { onKeyDownCapture: (event: React.KeyboardEvent) => { if (event.key === 'Tab') event.stopPropagation() }, 'data-studio-composer-menu': 'theme', 'data-studio-v4-chrome': process.env.NEXT_PUBLIC_STUDIO_V4_TOKENS === 'true' ? 'true' : undefined, 'data-studio-v4-type': process.env.NEXT_PUBLIC_STUDIO_V4_TYPE === 'true' ? 'true' : undefined, 'data-studio-v4-menu': 'theme', className: 'studio-theme-popover', ...(popupsV2 ? { 'data-studio-composer-dd': 'true', onEscapeKeyDown: keepPopupOpenForDropdownList } : {}) } // CHAT-V2: the theme dropdown's own attributes, as below\n    const v2HasTemplates = Boolean((templateBuilderEnabled && onSelectTemplate) || onOpenComposerLibrary) // CHAT-V2: the template picker is offered when the toolbar offers it\n    const v2TemplateOpen = popupsV2 ? { open: composerPopup === 'template', onOpenChange: popupSetter('template') } : chatCommands.templatePicker.open !== undefined ? { open: chatCommands.templatePicker.open, onOpenChange: chatCommands.templatePicker.onOpenChange } : {} // CHAT-V2: the template picker's open state, as the toolbar's picker gets it (else the box keeps it)",
      "chat-input.tsx:090-hunk-5"
    ],
    [
      "    return <StudioChatV2Box rootProps={{ 'data-studio-v4-chrome': process.env.NEXT_PUBLIC_STUDIO_V4_TOKENS === 'true' ? 'true' : undefined, 'data-studio-v4-composer': 'true', 'data-studio-v4-type': process.env.NEXT_PUBLIC_STUDIO_V4_TYPE === 'true' ? 'true' : undefined, ...(popupsV2 ? { 'data-studio-composer-popups-v2': 'true' } : {}), ...(chatClean ? { 'data-studio-chat-clean-composer': chatClean.composer.mode, 'data-studio-chat-clean-research-on': researchEnabled || webSearchEnabled || knowledgeGraphEnabled ? 'true' : 'false' } : {}) }} // CHAT-V2\n      above={<>{templateGuardNotice}{savedThemeRequestNotice && activeSavedThemeRequest ? <div data-studio-v4-saved-theme-notice={templateSelectionLocked ? \"locked\" : \"unavailable\"} role=\"status\"><p>{savedThemeRequestNotice}</p><button type=\"button\" aria-label=\"Dismiss saved theme notice\" onClick={() => { setDismissedSavedThemeRequestKey(activeSavedThemeRequest.key); openedSavedThemeRequestRef.current = activeSavedThemeRequest.key; setRequestedSavedThemeId(null); setUnavailableSavedThemeRequest(null) }}>Dismiss</button></div> : null}{chatClean?.composer.context ? <div data-studio-chat-context=\"true\" data-studio-chat-clean-context=\"true\"><span>{chatClean.composer.context}</span></div> : null}{chatContextLabel ? <div data-studio-chat-context=\"true\"><span aria-hidden=\"true\" data-studio-chat-context-dot=\"true\" /><span>{chatContextLabel}</span></div> : null}{pendingActionInput ? <div data-studio-composer-pending-action=\"true\" className=\"mb-2 p-2 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-lg flex items-center justify-between\"><div data-studio-v4-type-role=\"action-content\" tabIndex={0} role=\"region\" aria-label=\"Pending Director action\" className=\"flex items-center gap-2\"><span data-studio-v4-type-role=\"action-label\" className=\"text-gray-700 dark:text-slate-200 font-medium text-xs\">{pendingActionInput.action.label}</span><span data-studio-v4-type-role=\"action-helper\" className=\"text-gray-500 dark:text-slate-400 text-[11px]\">Type your input and press Enter</span></div><Button size=\"sm\" variant=\"ghost\" data-studio-v4-type-role=\"action-cancel\" onClick={onCancelAction} className=\"h-5 text-[11px] text-gray-500 dark:text-slate-400 hover:text-gray-700 dark:text-slate-200 hover:bg-gray-100 dark:hover:bg-slate-800 dark:bg-slate-700 px-1.5\">Cancel</Button></div> : null}{isTemplateReuseRunning ? <div data-studio-v4-type-role=\"working-status\" className=\"mb-2 inline-flex items-center gap-2 rounded-full border border-purple-200 bg-purple-50 px-2.5 py-1 text-[11px] font-medium text-purple-700 dark:border-purple-800 dark:bg-purple-950/30 dark:text-purple-300\"><Loader2 className=\"h-3 w-3 animate-spin\" />Director is working from your template</div> : null}{uploadBlockReason ? <div data-studio-v4-type-role=\"upload-status\" role=\"status\" aria-live=\"polite\" className=\"mb-2 inline-flex items-center gap-2 rounded-full border px-2.5 py-1 text-[11px] font-medium\">{pendingUpload ? <Loader2 className=\"h-3 w-3 animate-spin\" /> : <AlertCircle className=\"h-3 w-3\" />}{uploadBlockReason}</div> : null}{dropRefusalNotice}{StudioKnowledgeSearch ? <StudioKnowledgeSearch /> : null}{gdrive ? <GdriveChipsBar gdrive={gdrive} /> : null}</>} // CHAT-V2: what sits above the box today (the notices, the context lines, the pending action, the template and upload status, the search moment, the Drive chips)\n      text={inputMessage} onText={onInputChange} textareaRef={studio && composerTextareaRef ? attachStudioTextarea : (element) => { textareaRef.current = element }} placeholder={v2Placeholder} textareaDisabled={!user || isLoadingSession || isTemplateReuseRunning} textareaProps={chatCommands.textareaProps} onKeyDown={v2KeyDown} // CHAT-V2",
      "    return <StudioChatV2Box rootProps={{ 'data-studio-v4-chrome': process.env.NEXT_PUBLIC_STUDIO_V4_TOKENS === 'true' ? 'true' : undefined, 'data-studio-v4-composer': 'true', 'data-studio-v4-type': process.env.NEXT_PUBLIC_STUDIO_V4_TYPE === 'true' ? 'true' : undefined, ...(popupsV2 ? { 'data-studio-composer-popups-v2': 'true' } : {}), ...(chatClean ? { 'data-studio-chat-clean-composer': chatClean.composer.mode, 'data-studio-chat-clean-research-on': researchEnabled || webSearchEnabled || knowledgeGraphEnabled ? 'true' : 'false' } : {}) }} // CHAT-V2\n      above={<>{savedThemeRequestNotice && activeSavedThemeRequest ? <div data-studio-v4-saved-theme-notice={templateSelectionLocked ? \"locked\" : \"unavailable\"} role=\"status\"><p>{savedThemeRequestNotice}</p><button type=\"button\" aria-label=\"Dismiss saved theme notice\" onClick={() => { setDismissedSavedThemeRequestKey(activeSavedThemeRequest.key); openedSavedThemeRequestRef.current = activeSavedThemeRequest.key; setRequestedSavedThemeId(null); setUnavailableSavedThemeRequest(null) }}>Dismiss</button></div> : null}{chatClean?.composer.context ? <div data-studio-chat-context=\"true\" data-studio-chat-clean-context=\"true\"><span>{chatClean.composer.context}</span></div> : null}{chatContextLabel ? <div data-studio-chat-context=\"true\"><span aria-hidden=\"true\" data-studio-chat-context-dot=\"true\" /><span>{chatContextLabel}</span></div> : null}{pendingActionInput ? <div data-studio-composer-pending-action=\"true\" className=\"mb-2 p-2 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-lg flex items-center justify-between\"><div data-studio-v4-type-role=\"action-content\" tabIndex={0} role=\"region\" aria-label=\"Pending Director action\" className=\"flex items-center gap-2\"><span data-studio-v4-type-role=\"action-label\" className=\"text-gray-700 dark:text-slate-200 font-medium text-xs\">{pendingActionInput.action.label}</span><span data-studio-v4-type-role=\"action-helper\" className=\"text-gray-500 dark:text-slate-400 text-[11px]\">Type your input and press Enter</span></div><Button size=\"sm\" variant=\"ghost\" data-studio-v4-type-role=\"action-cancel\" onClick={onCancelAction} className=\"h-5 text-[11px] text-gray-500 dark:text-slate-400 hover:text-gray-700 dark:text-slate-200 hover:bg-gray-100 dark:hover:bg-slate-800 dark:bg-slate-700 px-1.5\">Cancel</Button></div> : null}{isTemplateReuseRunning ? <div data-studio-v4-type-role=\"working-status\" className=\"mb-2 inline-flex items-center gap-2 rounded-full border border-purple-200 bg-purple-50 px-2.5 py-1 text-[11px] font-medium text-purple-700 dark:border-purple-800 dark:bg-purple-950/30 dark:text-purple-300\"><Loader2 className=\"h-3 w-3 animate-spin\" />Director is working from your template</div> : null}{uploadBlockReason ? <div data-studio-v4-type-role=\"upload-status\" role=\"status\" aria-live=\"polite\" className=\"mb-2 inline-flex items-center gap-2 rounded-full border px-2.5 py-1 text-[11px] font-medium\">{pendingUpload ? <Loader2 className=\"h-3 w-3 animate-spin\" /> : <AlertCircle className=\"h-3 w-3\" />}{uploadBlockReason}</div> : null}{dropRefusalNotice}{StudioKnowledgeSearch ? <StudioKnowledgeSearch /> : null}{gdrive ? <GdriveChipsBar gdrive={gdrive} /> : null}</>} // CHAT-V2: what sits above the box today (the notices, the context lines, the pending action, the template and upload status, the search moment, the Drive chips)\n      text={inputMessage} onText={onInputChange} textareaRef={studio && composerTextareaRef ? attachStudioTextarea : (element) => { textareaRef.current = element }} placeholder={v2Placeholder} textareaDisabled={!user || isLoadingSession || isTemplateReuseRunning} textareaProps={chatCommands.textareaProps} onKeyDown={v2KeyDown} // CHAT-V2",
      "chat-input.tsx:090-hunk-6"
    ],
    [
      "      theme={buildTheme.mode !== 'auto' ? { label: activeThemeLabel, color: chatV2ThemeColor(buildTheme, activeSavedTheme?.theme_payload), locked: templateSelectionLocked, sync: themeSyncStatus ?? 'idle', syncError: themeSyncError, onClear: () => { onActiveBuildThemeProfileChange?.(null); onBuildThemeChange({ mode: 'auto' }) } } : null} // CHAT-V2\n      template={activeTemplate ? { name: activeTemplate.name, ready: activeTemplateReady, reason: activeTemplateReady ? null : templateGenerationUnavailableReason(activeTemplate), locked: templateSelectionLocked, onClear: () => (templateGuardEnabled ? onRemoveGuardedTemplate?.() : onClearTemplate?.()) } : null} // CHAT-V2\n      files={features.enableFileUploads ? uploadedFiles : []} onRemoveFile={onRemoveFile} hiddenInputs={hiddenFileInput} // CHAT-V2",
      "      theme={buildTheme.mode !== 'auto' ? { label: activeThemeLabel, color: chatV2ThemeColor(buildTheme, activeSavedTheme?.theme_payload), locked: templateSelectionLocked, sync: themeSyncStatus ?? 'idle', syncError: themeSyncError, onClear: () => { onActiveBuildThemeProfileChange?.(null); onBuildThemeChange({ mode: 'auto' }) } } : null} // CHAT-V2\n      template={activeTemplate ? { name: activeTemplate.name, ready: activeTemplateReady, reason: activeTemplateReady ? null : templateGenerationUnavailableReason(activeTemplate), locked: templateSelectionLocked, onClear: () => onClearTemplate?.() } : null} // CHAT-V2\n      files={features.enableFileUploads ? uploadedFiles : []} onRemoveFile={onRemoveFile} hiddenInputs={hiddenFileInput} // CHAT-V2",
      "chat-input.tsx:090-hunk-7"
    ],
    [
      "      themePicker={{ label: buildTheme.mode === 'auto' ? 'Auto' : activeThemeLabel, open: themeOpen, onOpenChange: (open) => { setThemeOpen(open); if (open) void refreshSavedThemes() }, disabled: !user || isLoadingSession || templateSelectionLocked, reason: !user ? 'Sign in to choose a build theme.' : isLoadingSession ? 'Loading your conversation…' : templateSelectionLocked ? 'Build theme selection is locked for this deck.' : null, body: v2Themes, contentProps: v2ThemeMenuProps }} // CHAT-V2\n      templatePicker={v2HasTemplates ? { label: activeTemplate?.name ?? CHAT_V2_WORDS.none, ...v2TemplateOpen, disabled: !user || isLoadingSession || (templateSelectionLocked && !onOpenComposerLibrary), reason: templateSelectionLocked ? 'Template selection is locked for this deck.' : null, contentProps: chatV2TemplateContentProps(popupsV2), body: ({ open, close }) => <ChatV2TemplateBody dropdowns={popupsV2} onSelect={onSelectTemplate || (() => {})} selectionLocked={templateSelectionLocked} showSavedTemplates={!templateGuardEnabled && !!(templateBuilderEnabled && onSelectTemplate)} selectedTemplateId={activeTemplate?.id ?? null} onOpenLibrary={onOpenComposerLibrary} onComposerAction={onComposerTemplateAction} composerUserId={onComposerTemplateAction ? user?.id || user?.email || null : null} open={open} close={close} /> } : null} // CHAT-V2\n      {...(studioThinkingLevels ? { levels: studioThinkingLevels } : {})} sources={{ web: webSearchEnabled, deep: researchEnabled, knowledge: knowledgeGraphEnabled, onWeb: onWebSearchEnabledChange, onDeep: onResearchEnabledChange, onKnowledge: onKnowledgeGraphEnabledChange, locked: researchSettingsLocked, showKnowledge: showKnowledgeGraphToggle, knowledgeAccess: knowledgeGraphAccess, onKnowledgeAccess: () => onKnowledgeGraphAccessClick?.() }} sourcesOpen={researchOpen} onSourcesOpenChange={setResearchOpen} // CHAT-V2: the speed is the level picker's value, plan and handler; the three switches are the research options' own props",
      "      themePicker={{ label: buildTheme.mode === 'auto' ? 'Auto' : activeThemeLabel, open: themeOpen, onOpenChange: (open) => { setThemeOpen(open); if (open) void refreshSavedThemes() }, disabled: !user || isLoadingSession || templateSelectionLocked, reason: !user ? 'Sign in to choose a build theme.' : isLoadingSession ? 'Loading your conversation…' : templateSelectionLocked ? 'Build theme selection is locked for this deck.' : null, body: v2Themes, contentProps: v2ThemeMenuProps }} // CHAT-V2\n      templatePicker={v2HasTemplates ? { label: activeTemplate?.name ?? CHAT_V2_WORDS.none, ...v2TemplateOpen, disabled: !user || isLoadingSession || (templateSelectionLocked && !onOpenComposerLibrary), reason: templateSelectionLocked ? 'Template selection is locked for this deck.' : null, contentProps: chatV2TemplateContentProps(popupsV2), body: ({ open, close }) => <ChatV2TemplateBody dropdowns={popupsV2} onSelect={onSelectTemplate || (() => {})} selectionLocked={templateSelectionLocked} showSavedTemplates={!!(templateBuilderEnabled && onSelectTemplate)} selectedTemplateId={activeTemplate?.id ?? null} onOpenLibrary={onOpenComposerLibrary} onComposerAction={onComposerTemplateAction} composerUserId={onComposerTemplateAction ? user?.id || user?.email || null : null} open={open} close={close} /> } : null} // CHAT-V2\n      {...(studioThinkingLevels ? { levels: studioThinkingLevels } : {})} sources={{ web: webSearchEnabled, deep: researchEnabled, knowledge: knowledgeGraphEnabled, onWeb: onWebSearchEnabledChange, onDeep: onResearchEnabledChange, onKnowledge: onKnowledgeGraphEnabledChange, locked: researchSettingsLocked, showKnowledge: showKnowledgeGraphToggle, knowledgeAccess: knowledgeGraphAccess, onKnowledgeAccess: () => onKnowledgeGraphAccessClick?.() }} sourcesOpen={researchOpen} onSourcesOpenChange={setResearchOpen} // CHAT-V2: the speed is the level picker's value, plan and handler; the three switches are the research options' own props",
      "chat-input.tsx:090-hunk-8"
    ],
    [
      "      )}\n      {templateGuardNotice}\n      {/* Template Builder: locked-in template indicator */}",
      "      )}\n      {/* Template Builder: locked-in template indicator */}",
      "chat-input.tsx:090-hunk-9"
    ],
    [
      "              type=\"button\"\n              onClick={() => (templateGuardEnabled ? onRemoveGuardedTemplate?.() : onClearTemplate?.())}\n              className=\"ml-2 shrink-0 text-purple-500 hover:text-purple-700 dark:hover:text-purple-200\"\n              title={templateGuardEnabled ? TEMPLATE_GUARD_REMOVE_ACTION : \"Clear template\"}\n              aria-label={templateGuardEnabled ? TEMPLATE_GUARD_REMOVE_ACTION : \"Clear template\"}\n            >",
      "              type=\"button\"\n              onClick={() => onClearTemplate?.()}\n              className=\"ml-2 shrink-0 text-purple-500 hover:text-purple-700 dark:hover:text-purple-200\"\n              title=\"Clear template\"\n              aria-label=\"Clear template\"\n            >",
      "chat-input.tsx:090-hunk-10"
    ],
    [
      "              {/* Template Builder: reuse a saved template (sibling of attach) */}\n              {((!templateGuardEnabled && templateBuilderEnabled && onSelectTemplate) || onOpenComposerLibrary) && (\n                <TemplatePicker onSelect={onSelectTemplate || (() => {})} disabled={!user || isLoadingSession}\n                  selectionLocked={templateSelectionLocked} onOpenLibrary={onOpenComposerLibrary}\n                  showSavedTemplates={!templateGuardEnabled && !!(templateBuilderEnabled && onSelectTemplate)}\n                  {...chatCommands.templatePicker /* CHAT-COMMANDS: /template opens this popup through its own open prop (with the flag on and PASS2-COMPOSER-POPUPS off); else nothing */}",
      "              {/* Template Builder: reuse a saved template (sibling of attach) */}\n              {((templateBuilderEnabled && onSelectTemplate) || onOpenComposerLibrary) && (\n                <TemplatePicker onSelect={onSelectTemplate || (() => {})} disabled={!user || isLoadingSession}\n                  selectionLocked={templateSelectionLocked} onOpenLibrary={onOpenComposerLibrary}\n                  showSavedTemplates={!!(templateBuilderEnabled && onSelectTemplate)}\n                  {...chatCommands.templatePicker /* CHAT-COMMANDS: /template opens this popup through its own open prop (with the flag on and PASS2-COMPOSER-POPUPS off); else nothing */}",
      "chat-input.tsx:090-hunk-11"
    ]
  ],
  "components/builder/chat/studio-chat-commands.tsx": [
    [
      "import { useChatParityMore } from '@/components/builder/chat/studio-chat-parity-more' // CHAT-PARITY-MORE\nimport { isStudioTemplateGuardEnabled } from '@/lib/studio-template-guard'\nimport '../studio-chat-commands.css'",
      "import { useChatParityMore } from '@/components/builder/chat/studio-chat-parity-more' // CHAT-PARITY-MORE\nimport '../studio-chat-commands.css'",
      "studio-chat-commands.tsx:090-hunk-1"
    ],
    [
      "  const enabled = STUDIO_CHAT_COMMANDS_ENABLED && input.page !== null && !input.disabled\n  const templateGuardOn = isStudioTemplateGuardEnabled()\n  const parityOn = enabled && process.env.NEXT_PUBLIC_STUDIO_CHAT_PARITY_COMMANDS === 'true' // CHAT-PARITY-VIEWER (NEXT_PUBLIC_STUDIO_CHAT_PARITY_COMMANDS, default off): the chat parity commands (the viewer's, and those stacked on them) and their triggers act only with this flag on top of the commands flag; off, this hook is the commands flag's own",
      "  const enabled = STUDIO_CHAT_COMMANDS_ENABLED && input.page !== null && !input.disabled\n  const parityOn = enabled && process.env.NEXT_PUBLIC_STUDIO_CHAT_PARITY_COMMANDS === 'true' // CHAT-PARITY-VIEWER (NEXT_PUBLIC_STUDIO_CHAT_PARITY_COMMANDS, default off): the chat parity commands (the viewer's, and those stacked on them) and their triggers act only with this flag on top of the commands flag; off, this hook is the commands flag's own",
      "studio-chat-commands.tsx:090-hunk-2"
    ],
    [
      "    if (!mentionOpen) { templatesAsked.current = false; savedAsked.current = false; return }\n    if (input.template.saved && !templateGuardOn && templates.status !== 'ready' && !templatesAsked.current) {\n      templatesAsked.current = true",
      "    if (!mentionOpen) { templatesAsked.current = false; savedAsked.current = false; return }\n    if (input.template.saved && templates.status !== 'ready' && !templatesAsked.current) {\n      templatesAsked.current = true",
      "studio-chat-commands.tsx:090-hunk-3"
    ],
    [
      "    files: input.files.filter(file => file.status !== 'uploading' && file.status !== 'error').map(file => ({ id: file.id, name: file.name, source: 'upload' as const })),\n    templates: { status: input.template.saved && !templateGuardOn ? templates.status : 'off', items: templateGuardOn ? [] : templates.items },\n    presets: input.presets,",
      "    files: input.files.filter(file => file.status !== 'uploading' && file.status !== 'error').map(file => ({ id: file.id, name: file.name, source: 'upload' as const })),\n    templates: { status: input.template.saved ? templates.status : 'off', items: templates.items },\n    presets: input.presets,",
      "studio-chat-commands.tsx:090-hunk-4"
    ]
  ],
  "components/builder/chat/studio-chat-parity-more.tsx": [
    [
      "} from '@/lib/studio-chat-parity-more'\nimport { isStudioTemplateGuardEnabled, TEMPLATE_GUARD_BLOCKED_GENERATION } from '@/lib/studio-template-guard'\n",
      "} from '@/lib/studio-chat-parity-more'\n",
      "studio-chat-parity-more.tsx:090-hunk-1"
    ],
    [
      "    template: async id => {\n      if (isStudioTemplateGuardEnabled()) return { ok: false, note: TEMPLATE_GUARD_BLOCKED_GENERATION }\n      const state = await loadWorkspaceTemplates(() => listRef.current(), MENTION_RULES) // the toolbar reads the list when its picker opens; the full record is what handleSelectTemplate takes",
      "    template: async id => {\n      const state = await loadWorkspaceTemplates(() => listRef.current(), MENTION_RULES) // the toolbar reads the list when its picker opens; the full record is what handleSelectTemplate takes",
      "studio-chat-parity-more.tsx:090-hunk-2"
    ]
  ],
  "components/builder/composer-library-dialog.tsx": [
    [
      "  const [newTopicTemplateId, setNewTopicTemplateId] = useState<string | null>(null)\n  const templateGuardEnabled = process.env.NEXT_PUBLIC_STUDIO_TEMPLATE_GUARD_V1 === 'true'\n  const templateGuardBlockedMsg = \"You can't start a new deck from this template.\"\n  const longBriefEnabled = process.env.NEXT_PUBLIC_COMPOSER_LONG_BRIEF_ENABLED === 'true'\n  const newTopicEnabled = !templateGuardEnabled && process.env.NEXT_PUBLIC_COMPOSER_STAGE1B_NEW_TOPIC_ENABLED === 'true'\n  const dittoEnabled = !templateGuardEnabled && process.env.NEXT_PUBLIC_COMPOSER_STAGE1B_DITTO_ENABLED === 'true'\n  // NEXT_PUBLIC_STUDIO_COMPOSER_JOB_RECOVERY (exact \"true\", default off). Off: `recovery` stays null, no record gains `retry`, nothing below runs.",
      "  const [newTopicTemplateId, setNewTopicTemplateId] = useState<string | null>(null)\n  const longBriefEnabled = process.env.NEXT_PUBLIC_COMPOSER_LONG_BRIEF_ENABLED === 'true'\n  const newTopicEnabled = process.env.NEXT_PUBLIC_COMPOSER_STAGE1B_NEW_TOPIC_ENABLED === 'true'\n  const dittoEnabled = process.env.NEXT_PUBLIC_COMPOSER_STAGE1B_DITTO_ENABLED === 'true'\n  // NEXT_PUBLIC_STUDIO_COMPOSER_JOB_RECOVERY (exact \"true\", default off). Off: `recovery` stays null, no record gains `retry`, nothing below runs.",
      "composer-library-dialog.tsx:090-hunk-1"
    ],
    [
      "  const useTemplate = (template: ComposerTemplate, brief?: string) => {\n    if (templateGuardEnabled && brief !== undefined) {\n      setError(templateGuardBlockedMsg)\n      return\n    }\n    if (!userId || busy) return",
      "  const useTemplate = (template: ComposerTemplate, brief?: string) => {\n    if (!userId || busy) return",
      "composer-library-dialog.tsx:090-hunk-2"
    ],
    [
      "  const rebuildTemplate = (template: ComposerTemplate) => {\n    if (templateGuardEnabled) {\n      setError(templateGuardBlockedMsg)\n      return\n    }\n    if (!userId || busy) return",
      "  const rebuildTemplate = (template: ComposerTemplate) => {\n    if (!userId || busy) return",
      "composer-library-dialog.tsx:090-hunk-3"
    ],
    [
      "    const { action, template } = pickedRequest\n    if (templateGuardEnabled && action !== 'use') {\n      setError(templateGuardBlockedMsg)\n      return\n    }\n    if (action === 'use') useTemplate(template)",
      "    const { action, template } = pickedRequest\n    if (action === 'use') useTemplate(template)",
      "composer-library-dialog.tsx:090-hunk-4"
    ],
    [
      "  const retryJob = (retry: ComposerRetryAction) => {\n    if (templateGuardEnabled && (retry.action === 'ditto' || retry.action === 'new-topic')) {\n      setError(templateGuardBlockedMsg)\n      return\n    }\n    if (retry.action === 'upload') upload()",
      "  const retryJob = (retry: ComposerRetryAction) => {\n    if (retry.action === 'upload') upload()",
      "composer-library-dialog.tsx:090-hunk-5"
    ]
  ],
  "components/builder/template-picker.tsx": [
    [
      "import { StudioTemplateAutoApplyCheck } from '@/components/builder/studio-template-auto-apply-check' // STUDIO-TEMPLATE-MATCH\nimport { isStudioTemplateGuardEnabled, TEMPLATE_GUARD_BLOCKED_GENERATION, TEMPLATE_GUARD_EMPTY_SAVED } from '@/lib/studio-template-guard'\n",
      "import { StudioTemplateAutoApplyCheck } from '@/components/builder/studio-template-auto-apply-check' // STUDIO-TEMPLATE-MATCH\n",
      "template-picker.tsx:090-hunk-1"
    ],
    [
      "  const { toast } = useToast()\n  const templateGuardEnabled = isStudioTemplateGuardEnabled()\n  const { listTemplates, loading, reoptimizeTemplate, watchTemplateStatus } = useTemplates()",
      "  const { toast } = useToast()\n  const { listTemplates, loading, reoptimizeTemplate, watchTemplateStatus } = useTemplates()",
      "template-picker.tsx:090-hunk-2"
    ],
    [
      "  const handleTemplateClick = (template: SavedTemplate) => {\n    if (templateGuardEnabled && mode === 'generation') {\n      toast({\n        title: 'Template unavailable',\n        description: TEMPLATE_GUARD_BLOCKED_GENERATION,\n      })\n      return\n    }\n    const ready = isTemplateGenerationReady(template)",
      "  const handleTemplateClick = (template: SavedTemplate) => {\n    const ready = isTemplateGenerationReady(template)",
      "template-picker.tsx:090-hunk-3"
    ],
    [
      "    // A locked deck still offers the composer templates (each one opens a new deck, as in the library dialog), but no saved ones.\n    const savedOptions = !templateGuardEnabled && dropdowns.savedTemplates && !(composer && dropdowns.locked) ? mine : []\n    const myOptions = composer ? [...composerOptions, ...savedOptions] : savedOptions\n    const chosen = composer?.templates?.find(template => template.id === composer.chosenId) ?? null",
      "    // A locked deck still offers the composer templates (each one opens a new deck, as in the library dialog), but no saved ones.\n    const savedOptions = dropdowns.savedTemplates && !(composer && dropdowns.locked) ? mine : []\n    const myOptions = composer ? [...composerOptions, ...savedOptions] : mine\n    const chosen = composer?.templates?.find(template => template.id === composer.chosenId) ?? null",
      "template-picker.tsx:090-hunk-4"
    ],
    [
      "    // Why \"My templates\" is empty, if it is. With the composer library: signed out, failed, still loading, or nothing uploaded yet.\n    const savedPending = !templateGuardEnabled && dropdowns.savedTemplates && !dropdowns.locked && templates === null && !listError\n    const composerState = !composer || myOptions.length > 0 ? null : !composer.userId ? 'signed-out' as const\n      : composer.templates === null && composer.error ? 'failed' as const : composer.templates === null || savedPending ? 'loading' as const : 'empty' as const\n    const emptySavedMessage = templateGuardEnabled ? TEMPLATE_GUARD_EMPTY_SAVED : SAVED_TEMPLATES_EMPTY\n    const myEmpty = !composer ? (dropdowns.savedTemplates && templates !== null && templates.length === 0 && !listError ? emptySavedMessage : null)\n      : composerState === 'signed-out' ? 'Sign in to see your templates.'",
      "    // Why \"My templates\" is empty, if it is. With the composer library: signed out, failed, still loading, or nothing uploaded yet.\n    const savedPending = dropdowns.savedTemplates && !dropdowns.locked && templates === null && !listError\n    const composerState = !composer || myOptions.length > 0 ? null : !composer.userId ? 'signed-out' as const\n      : composer.templates === null && composer.error ? 'failed' as const : composer.templates === null || savedPending ? 'loading' as const : 'empty' as const\n    const myEmpty = !composer ? (dropdowns.savedTemplates && templates !== null && templates.length === 0 && !listError ? SAVED_TEMPLATES_EMPTY : null)\n      : composerState === 'signed-out' ? 'Sign in to see your templates.'",
      "template-picker.tsx:090-hunk-5"
    ],
    [
      "      </div>\n      {STUDIO_TEMPLATE_MATCH_ENABLED && !templateGuardEnabled && <StudioTemplateAutoApplyCheck />}{/* STUDIO-TEMPLATE-MATCH (NEXT_PUBLIC_STUDIO_TEMPLATE_MATCH, default off): the one check at the top of the pop-up, \"Use my best-matching template\", ticked by default; off, never drawn */}\n      {!composer && dropdowns.savedTemplates && <>",
      "      </div>\n      {STUDIO_TEMPLATE_MATCH_ENABLED && <StudioTemplateAutoApplyCheck />}{/* STUDIO-TEMPLATE-MATCH (NEXT_PUBLIC_STUDIO_TEMPLATE_MATCH, default off): the one check at the top of the pop-up, \"Use my best-matching template\", ticked by default; off, never drawn */}\n      {!composer && dropdowns.savedTemplates && <>",
      "template-picker.tsx:090-hunk-6"
    ],
    [
      "      </div>}\n      {dropdowns.savedTemplates && !templateGuardEnabled && <p className=\"stcd-hint\">{mode === 'review' ? 'Review does not start generation.' : 'Readiness and build locks still apply.'}</p>}\n      <div className=\"stcd-footer\">",
      "      </div>}\n      {dropdowns.savedTemplates && <p className=\"stcd-hint\">{mode === 'review' ? 'Review does not start generation.' : 'Readiness and build locks still apply.'}</p>}\n      <div className=\"stcd-footer\">",
      "template-picker.tsx:090-hunk-7"
    ],
    [
      "        return <div key={template.id} className=\"stp-card\" data-preferred={template.id === preferredTemplateId ? 'true' : undefined}>{content}{(status === 'failed' || status === 'needs_cleanup') && <div className=\"stp-recovery\">{standalone ? <button type=\"button\" className=\"stp-retry\" disabled={Boolean(retryingId)} onClick={() => void retryNative(template)}>{retry}</button> : <DropdownMenuItem className=\"stp-retry\" disabled={Boolean(retryingId)} onSelect={event => { event.preventDefault(); void retryNative(template) }}>{retry}</DropdownMenuItem>}</div>}</div>\n      }) : <div className=\"stp-empty\"><LayoutTemplate size={22} /><strong>{query ? 'No matching templates' : templateGuardEnabled ? TEMPLATE_GUARD_EMPTY_SAVED : 'Your best stories belong here.'}</strong>{query ? <p>Try another name or description, or clear the search above.</p> : templateGuardEnabled ? null : <p>Build a deck and use Save as Template to create a reusable story.</p>}</div>}</div>\n      <div className=\"stp-footer\">{!templateGuardEnabled && <span>{mode === 'review' ? 'Review does not start generation.' : 'Readiness and build locks still apply.'}</span>}<Link href=\"/studio/templates\">Open full library</Link></div>\n    </section>",
      "        return <div key={template.id} className=\"stp-card\" data-preferred={template.id === preferredTemplateId ? 'true' : undefined}>{content}{(status === 'failed' || status === 'needs_cleanup') && <div className=\"stp-recovery\">{standalone ? <button type=\"button\" className=\"stp-retry\" disabled={Boolean(retryingId)} onClick={() => void retryNative(template)}>{retry}</button> : <DropdownMenuItem className=\"stp-retry\" disabled={Boolean(retryingId)} onSelect={event => { event.preventDefault(); void retryNative(template) }}>{retry}</DropdownMenuItem>}</div>}</div>\n      }) : <div className=\"stp-empty\"><LayoutTemplate size={22} /><strong>{query ? 'No matching templates' : 'Your best stories belong here.'}</strong><p>{query ? 'Try another name or description, or clear the search above.' : 'Build a deck and use Save as Template to create a reusable story.'}</p></div>}</div>\n      <div className=\"stp-footer\"><span>{mode === 'review' ? 'Review does not start generation.' : 'Readiness and build locks still apply.'}</span><Link href=\"/studio/templates\">Open full library</Link></div>\n    </section>",
      "template-picker.tsx:090-hunk-8"
    ],
    [
      "        <div className=\"px-2 py-3 text-sm text-gray-500\">\n          {templateGuardEnabled ? TEMPLATE_GUARD_EMPTY_SAVED : 'No saved templates yet. Build a deck and use “Save as Template”.'}\n        </div>",
      "        <div className=\"px-2 py-3 text-sm text-gray-500\">\n          No saved templates yet. Build a deck and use “Save as Template”.\n        </div>",
      "template-picker.tsx:090-hunk-9"
    ],
    [
      "  const setOpen = controlledOpen === undefined ? setOwnOpen : (next: boolean) => onOpenChange?.(next)\n  const templateGuardEnabled = isStudioTemplateGuardEnabled()\n  if (templateGuardEnabled && !onOpenLibrary && !onComposerAction) return null\n  const effectiveShowSavedTemplates = templateGuardEnabled ? false : showSavedTemplates\n",
      "  const setOpen = controlledOpen === undefined ? setOwnOpen : (next: boolean) => onOpenChange?.(next)\n",
      "template-picker.tsx:090-hunk-10"
    ],
    [
      "          }}>\n          <ComposerTemplatePopupBody onSelect={onSelect} open={open} mode={mode} showSavedTemplates={effectiveShowSavedTemplates} selectionLocked={selectionLocked}\n            selectedTemplateId={selectedTemplateId} onClose={() => setOpen(false)} onOpenLibrary={onOpenLibrary} onComposerAction={onComposerAction} composerUserId={composerUserId} />",
      "          }}>\n          <ComposerTemplatePopupBody onSelect={onSelect} open={open} mode={mode} showSavedTemplates={showSavedTemplates} selectionLocked={selectionLocked}\n            selectedTemplateId={selectedTemplateId} onClose={() => setOpen(false)} onOpenLibrary={onOpenLibrary} onComposerAction={onComposerAction} composerUserId={composerUserId} />",
      "template-picker.tsx:090-hunk-11"
    ],
    [
      "        </DropdownMenuItem>}\n        {onOpenLibrary && effectiveShowSavedTemplates && <DropdownMenuSeparator />}\n        {effectiveShowSavedTemplates && (selectionLocked && onOpenLibrary\n          ? <DropdownMenuItem disabled>Template selection is locked for this deck</DropdownMenuItem>",
      "        </DropdownMenuItem>}\n        {onOpenLibrary && showSavedTemplates && <DropdownMenuSeparator />}\n        {showSavedTemplates && (selectionLocked && onOpenLibrary\n          ? <DropdownMenuItem disabled>Template selection is locked for this deck</DropdownMenuItem>",
      "template-picker.tsx:090-hunk-12"
    ]
  ],
  "components/presentation-viewer.tsx": [
    [
      "import { getTemplateSaveGate } from '@/lib/template-save-gate'\nimport { isStudioTemplateGuardEnabled } from '@/lib/studio-template-guard'\nimport {",
      "import { getTemplateSaveGate } from '@/lib/template-save-gate'\nimport {",
      "presentation-viewer.tsx:090-hunk-1"
    ],
    [
      "    : null\n  const templateGuardEnabled = isStudioTemplateGuardEnabled()\n  const templateSaveGate = getTemplateSaveGate({",
      "    : null\n  const templateSaveGate = getTemplateSaveGate({",
      "presentation-viewer.tsx:090-hunk-2"
    ],
    [
      "        const safeSlideMenuToolbarEnabled = process.env.NEXT_PUBLIC_STUDIO_SAFE_SLIDE_MENU_ENABLED === 'true'\n        const templateGuardToolbarEnabled = process.env.NEXT_PUBLIC_STUDIO_TEMPLATE_GUARD_V1 === 'true'\n        // PASS2 #5: with the flag on (normal Studio viewer) Present closes the authoring strip instead of sitting in the slide footer.",
      "        const safeSlideMenuToolbarEnabled = process.env.NEXT_PUBLIC_STUDIO_SAFE_SLIDE_MENU_ENABLED === 'true'\n        // PASS2 #5: with the flag on (normal Studio viewer) Present closes the authoring strip instead of sitting in the slide footer.",
      "presentation-viewer.tsx:090-hunk-3"
    ],
    [
      "              {/* PASS2-PK-FOUR item 4 (NEXT_PUBLIC_STUDIO_TEMPLATE_WORKSPACE, default off): Template ▾ moves next to Theme, below. */}\n              {studioShell && process.env.NEXT_PUBLIC_STUDIO_TEMPLATE_WORKSPACE === 'true' ? null : templateBuilderEnabled && (!templateGuardToolbarEnabled || templateIngestEnabled) ? (\n                reasonWrap(<DropdownMenu",
      "              {/* PASS2-PK-FOUR item 4 (NEXT_PUBLIC_STUDIO_TEMPLATE_WORKSPACE, default off): Template ▾ moves next to Theme, below. */}\n              {studioShell && process.env.NEXT_PUBLIC_STUDIO_TEMPLATE_WORKSPACE === 'true' ? null : templateBuilderEnabled ? (\n                reasonWrap(<DropdownMenu",
      "presentation-viewer.tsx:090-hunk-4"
    ],
    [
      "                    <DropdownMenuContent data-studio-authoring-menu={studioShell && !isFullscreen ? \"template\" : undefined} data-studio-v4-shell={studioShell && isFullscreen ? \"true\" : undefined} data-studio-presentation-popup={studioShell && isFullscreen ? \"true\" : undefined} align=\"center\" sideOffset={8} className=\"w-56 p-1\">\n                      {!templateGuardToolbarEnabled && studioShell && studioWorkflowRequest?.action === 'templates' && studioWorkflowRequest.itemId && templateSelectionLocked && <p className=\"px-2 py-2 text-xs leading-relaxed text-muted-foreground\" role=\"status\">The library selection has not been applied. Template selection is locked for this deck.</p>}\n                      {!templateGuardToolbarEnabled && <DropdownMenuItem\n                        disabled={!canSaveTemplate}",
      "                    <DropdownMenuContent data-studio-authoring-menu={studioShell && !isFullscreen ? \"template\" : undefined} data-studio-v4-shell={studioShell && isFullscreen ? \"true\" : undefined} data-studio-presentation-popup={studioShell && isFullscreen ? \"true\" : undefined} align=\"center\" sideOffset={8} className=\"w-56 p-1\">\n                      {studioShell && studioWorkflowRequest?.action === 'templates' && studioWorkflowRequest.itemId && templateSelectionLocked && <p className=\"px-2 py-2 text-xs leading-relaxed text-muted-foreground\" role=\"status\">The library selection has not been applied. Template selection is locked for this deck.</p>}\n                      <DropdownMenuItem\n                        disabled={!canSaveTemplate}",
      "presentation-viewer.tsx:090-hunk-5"
    ],
    [
      "                        className=\"cursor-pointer gap-2\"\n                        onClick={() => { if (isBuildMutatingRef.current || templateGuardToolbarEnabled) return; setShowTemplateSave(true) }}\n                      >",
      "                        className=\"cursor-pointer gap-2\"\n                        onClick={() => { if (isBuildMutatingRef.current) return; setShowTemplateSave(true) }}\n                      >",
      "presentation-viewer.tsx:090-hunk-6"
    ],
    [
      "                        <span>Save Template</span>\n                      </DropdownMenuItem>}\n                      {!templateGuardToolbarEnabled && <DropdownMenuItem\n                        disabled={(!templateModeAvailable && !templateModeOn) || (buildMutating && !templateModeOn)}",
      "                        <span>Save Template</span>\n                      </DropdownMenuItem>\n                      <DropdownMenuItem\n                        disabled={(!templateModeAvailable && !templateModeOn) || (buildMutating && !templateModeOn)}",
      "presentation-viewer.tsx:090-hunk-7"
    ],
    [
      "                        )}\n                      </DropdownMenuItem>}\n                      {!templateGuardToolbarEnabled && <DropdownMenuSeparator />}\n                      {!templateGuardToolbarEnabled && <DropdownMenuSub\n                        open={toolbarTemplatePickerOpen && !buildMutating}",
      "                        )}\n                      </DropdownMenuItem>\n                      <DropdownMenuSeparator />\n                      <DropdownMenuSub\n                        open={toolbarTemplatePickerOpen && !buildMutating}",
      "presentation-viewer.tsx:090-hunk-8"
    ],
    [
      "                        </DropdownMenuSubContent>\n                      </DropdownMenuSub>}\n                      {templateIngestEnabled && (\n                        <>\n                          {!templateGuardToolbarEnabled && <DropdownMenuSeparator />}\n                          {/* Template Ingest (C-7): convert an uploaded deck into a template */}",
      "                        </DropdownMenuSubContent>\n                      </DropdownMenuSub>\n                      {templateIngestEnabled && (\n                        <>\n                          <DropdownMenuSeparator />\n                          {/* Template Ingest (C-7): convert an uploaded deck into a template */}",
      "presentation-viewer.tsx:090-hunk-9"
    ],
    [
      "                </DropdownMenu>, 'template', 'Template')\n              ) : templateGuardToolbarEnabled || studioToolbarCleanup ? null : (\n                <button",
      "                </DropdownMenu>, 'template', 'Template')\n              ) : studioToolbarCleanup ? null : (\n                <button",
      "presentation-viewer.tsx:090-hunk-10"
    ],
    [
      "                  onUploadTemplate={templateIngestEnabled ? () => { if (isBuildMutatingRef.current) return; setShowTemplateIngest(true) } : undefined}\n                  onSaveTemplate={!templateGuardToolbarEnabled && templateBuilderEnabled ? (canSaveTemplate ? () => { if (isBuildMutatingRef.current) return; setShowTemplateSave(true) } : null) : undefined}\n                  templateMode={!templateGuardToolbarEnabled && templateBuilderEnabled ? { on: templateModeOn, available: templateModeAvailable, toggle: () => { if (!templateModeOn && isBuildMutatingRef.current) return; viewerInteractionIntentRef.current += 1; onTemplateModeChange?.(!templateModeOn) } } : null}\n                  onComposerTemplateAction={onComposerTemplateAction ? (request) => { if (isBuildMutatingRef.current) return; onComposerTemplateAction(request) } : undefined}",
      "                  onUploadTemplate={templateIngestEnabled ? () => { if (isBuildMutatingRef.current) return; setShowTemplateIngest(true) } : undefined}\n                  onSaveTemplate={templateBuilderEnabled ? (canSaveTemplate ? () => { if (isBuildMutatingRef.current) return; setShowTemplateSave(true) } : null) : undefined}\n                  templateMode={templateBuilderEnabled ? { on: templateModeOn, available: templateModeAvailable, toggle: () => { if (!templateModeOn && isBuildMutatingRef.current) return; viewerInteractionIntentRef.current += 1; onTemplateModeChange?.(!templateModeOn) } } : null}\n                  onComposerTemplateAction={onComposerTemplateAction ? (request) => { if (isBuildMutatingRef.current) return; onComposerTemplateAction(request) } : undefined}",
      "presentation-viewer.tsx:090-hunk-11"
    ],
    [
      "      {/* Save as Template (Template Builder) */}\n      {!templateGuardEnabled && <TemplateSaveDialog\n        open={showTemplateSave && !buildMutating}",
      "      {/* Save as Template (Template Builder) */}\n      <TemplateSaveDialog\n        open={showTemplateSave && !buildMutating}",
      "presentation-viewer.tsx:090-hunk-12"
    ],
    [
      "        onTemplateOptimizationFailed={onTemplateOptimizationFailed}\n      />}\n",
      "        onTemplateOptimizationFailed={onTemplateOptimizationFailed}\n      />\n",
      "presentation-viewer.tsx:090-hunk-13"
    ]
  ],
  "components/studio-libraries/library-controls.tsx": [
    [
      "\nexport function LibraryWorkspace({ title, description, mode, onModeChange, children, actions, workspaceId, introScreen, introAutoStart, introEnabled = true, hideCreate = false }: {\n  title: string; description: string; mode: LibraryMode\n  onModeChange: (mode: LibraryMode) => void; children: ReactNode; actions?: ReactNode; workspaceId?: string\n  introScreen?: WorkspaceIntroScreen; introAutoStart?: boolean; introEnabled?: boolean; hideCreate?: boolean\n}) {",
      "\nexport function LibraryWorkspace({ title, description, mode, onModeChange, children, actions, workspaceId, introScreen, introAutoStart, introEnabled = true }: {\n  title: string; description: string; mode: LibraryMode\n  onModeChange: (mode: LibraryMode) => void; children: ReactNode; actions?: ReactNode; workspaceId?: string\n  introScreen?: WorkspaceIntroScreen; introAutoStart?: boolean; introEnabled?: boolean\n}) {",
      "library-controls.tsx:090-hunk-1"
    ],
    [
      "      <div className=\"sl-heading-actions\">{!introScreen && <StudioIntroReplay />}{actions}<div className=\"sl-mode\" aria-label={`${title} workspace`}>\n        {!hideCreate && <button type=\"button\" aria-pressed={mode === 'create'} onClick={() => onModeChange('create')}><Plus size={15} />Create</button>}\n        <button type=\"button\" aria-pressed={mode === 'library'} onClick={() => onModeChange('library')}><FolderOpen size={15} />Library</button>",
      "      <div className=\"sl-heading-actions\">{!introScreen && <StudioIntroReplay />}{actions}<div className=\"sl-mode\" aria-label={`${title} workspace`}>\n        <button type=\"button\" aria-pressed={mode === 'create'} onClick={() => onModeChange('create')}><Plus size={15} />Create</button>\n        <button type=\"button\" aria-pressed={mode === 'library'} onClick={() => onModeChange('library')}><FolderOpen size={15} />Library</button>",
      "library-controls.tsx:090-hunk-2"
    ]
  ],
  "components/studio-libraries/templates-workspace.tsx": [
    [
      "import { takeBrowserHandoff } from '@/lib/studio-chat-parity-more-handoff' // CHAT-PARITY-MORE\nimport { isStudioTemplateGuardEnabled, TEMPLATE_GUARD_EMPTY_SAVED } from '@/lib/studio-template-guard'\n",
      "import { takeBrowserHandoff } from '@/lib/studio-chat-parity-more-handoff' // CHAT-PARITY-MORE\n",
      "templates-workspace.tsx:090-hunk-1"
    ],
    [
      "export function TemplatesWorkspace() {\n  const templateGuardEnabled = isStudioTemplateGuardEnabled()\n  const account = useStudioLibraryAccount()",
      "export function TemplatesWorkspace() {\n  const account = useStudioLibraryAccount()",
      "templates-workspace.tsx:090-hunk-2"
    ],
    [
      "  const { listTemplates, getTemplate, reoptimizeTemplate, watchTemplateStatus, deleteTemplate, renameTemplate } = useTemplates()\n  const [mode, setMode] = useState<LibraryMode>(templateGuardEnabled ? 'library' : 'create')\n  const effectiveMode: LibraryMode = templateGuardEnabled ? 'library' : mode\n  const [templates, setTemplates] = useState<SavedTemplate[] | null>(null)",
      "  const { listTemplates, getTemplate, reoptimizeTemplate, watchTemplateStatus, deleteTemplate, renameTemplate } = useTemplates()\n  const [mode, setMode] = useState<LibraryMode>('create')\n  const [templates, setTemplates] = useState<SavedTemplate[] | null>(null)",
      "templates-workspace.tsx:090-hunk-3"
    ],
    [
      "\n  return <LibraryWorkspace introScreen={standaloneStudio ? \"templates\" : undefined} introAutoStart={standaloneStudio} introEnabled={accountReady && !importOpen} title=\"Templates\" description={standaloneStudio ? 'Reusable story structure, slide roles, and content slots.' : 'Start with the shape of a story. Bring fresh content, evidence, and your own theme.'} mode={effectiveMode} onModeChange={next => { if (!templateGuardEnabled || next === 'library') setMode(next) }} hideCreate={templateGuardEnabled} actions={INGEST_ENABLED ? <button ref={standaloneStudio ? importTrigger : undefined} type=\"button\" className=\"sl-button\" disabled={!accountReady} onClick={() => { if (canStartAccountAction()) setImportOpen(true) }} title=\"Import PowerPoint or PDF into a new Studio session\"><FileUp size={15} />Import presentation</button> : undefined}>\n    <div className=\"sl-context\" data-studio-templates-fidelity={standaloneStudio ? 'true' : undefined}><Layers size={15} /><span>Reusable structure, intent, and content roles</span><span>{effectiveMode === 'create' ? 'Local planning draft' : 'Your saved library'}</span></div>\n    {!accountReady && <LibraryNotice>Verifying your account… Your current library and local draft are still here. Connected actions resume after verification.</LibraryNotice>}",
      "\n  return <LibraryWorkspace introScreen={standaloneStudio ? \"templates\" : undefined} introAutoStart={standaloneStudio} introEnabled={accountReady && !importOpen} title=\"Templates\" description={standaloneStudio ? 'Reusable story structure, slide roles, and content slots.' : 'Start with the shape of a story. Bring fresh content, evidence, and your own theme.'} mode={mode} onModeChange={setMode} actions={INGEST_ENABLED ? <button ref={standaloneStudio ? importTrigger : undefined} type=\"button\" className=\"sl-button\" disabled={!accountReady} onClick={() => { if (canStartAccountAction()) setImportOpen(true) }} title=\"Import PowerPoint or PDF into a new Studio session\"><FileUp size={15} />Import presentation</button> : undefined}>\n    <div className=\"sl-context\" data-studio-templates-fidelity={standaloneStudio ? 'true' : undefined}><Layers size={15} /><span>Reusable structure, intent, and content roles</span><span>{mode === 'create' ? 'Local planning draft' : 'Your saved library'}</span></div>\n    {!accountReady && <LibraryNotice>Verifying your account… Your current library and local draft are still here. Connected actions resume after verification.</LibraryNotice>}",
      "templates-workspace.tsx:090-hunk-4"
    ],
    [
      "    <div className=\"sl-split\">\n      <aside className=\"sl-side\" style={standaloneStudio && effectiveMode === 'create' ? { order: -2 } : undefined}>\n        {effectiveMode === 'create' ? <>\n          <div className=\"sl-side-heading\"><p className=\"sl-eyebrow\">DESIGN THE STORY</p><h2>Give every slide a purpose.</h2><p>Sketch the narrative you want to reuse, with a clear role and fresh inputs for each slide.</p></div>",
      "    <div className=\"sl-split\">\n      <aside className=\"sl-side\" style={standaloneStudio && mode === 'create' ? { order: -2 } : undefined}>\n        {mode === 'create' ? <>\n          <div className=\"sl-side-heading\"><p className=\"sl-eyebrow\">DESIGN THE STORY</p><h2>Give every slide a purpose.</h2><p>Sketch the narrative you want to reuse, with a clear role and fresh inputs for each slide.</p></div>",
      "templates-workspace.tsx:090-hunk-5"
    ],
    [
      "        </> : <>\n          <div className=\"sl-side-heading\"><div className=\"sl-section-line\"><h2>Your templates</h2><button className=\"sl-icon-button\" type=\"button\" onClick={() => { void refresh(); if (selectedId && !isComposerCarrier) void loadPreview(selectedId) }} disabled={loading || previewLoading || Boolean(optimizingId) || !TEMPLATES_ENABLED || !accountReady} aria-label=\"Refresh templates\"><RefreshCw size={15} /></button></div><LibrarySearch label=\"Search saved templates\" value={query} onChange={setQuery} />{!templateGuardEnabled && <label className=\"sl-field sl-filter\">Readiness<select value={statusFilter} onChange={event => setStatusFilter(event.target.value)}><option value=\"all\">All templates</option><option value=\"ready\">Ready</option><option value=\"optimizing\">Optimizing</option><option value=\"needs_optimization\">Needs optimization</option><option value=\"needs_cleanup\">Needs cleanup</option><option value=\"failed\">Failed</option></select></label>}</div>\n          {listError && <LibraryNotice error>{listError}{templates && <p>Showing the last loaded library. Refresh to check for updates.</p>}</LibraryNotice>}\n          <div className=\"sl-library-list\">{loading && templates === null ? <LibraryLoading /> : filtered.length ? filtered.map(template => manageRow(template, <button type=\"button\" key={template.id} className=\"sl-record sl-template-record\" aria-pressed={template.id === selectedId} disabled={!accountReady} onClick={() => { if (canStartAccountAction()) setSelectedId(template.id) }}><div className=\"sl-mini-blueprint\" aria-hidden=\"true\"><i /><i /><i /></div><span><strong>{template.name}</strong><small>{template.slide_count != null ? `${template.slide_count} slides` : 'Saved template'}{template.description ? ` · ${template.description}` : ''}</small>{'stage_template_summary' in template ? <span className=\"sl-badge\">Composer template</span> : !templateGuardEnabled ? <TemplateStatus template={template} /> : null}</span></button>)) : <div className=\"sl-empty\"><LayoutTemplate size={26} /><h3>{listError && templates === null ? 'Library unavailable' : query || statusFilter !== 'all' ? 'No matching templates' : listError ? 'Library unavailable' : templateGuardEnabled ? TEMPLATE_GUARD_EMPTY_SAVED : 'Your best stories belong here.'}</h3>{!(templateGuardEnabled && !listError && !query && statusFilter === 'all' && TEMPLATES_ENABLED) && <p>{listError && templates === null ? 'Refresh to load your templates.' : query || statusFilter !== 'all' ? 'Try another search or readiness filter.' : listError ? 'Refresh to try again.' : TEMPLATES_ENABLED ? 'Build a deck in Studio, then use Save as Template to create your first reusable story.' : (LAUNCH_WORDING ? \"Saved templates aren't available right now.\" : 'The connected template library is not enabled.')}</p>}{listError && <button type=\"button\" className=\"sl-button\" disabled={!accountReady || loading || Boolean(optimizingId)} onClick={() => void refresh()}>Retry library</button>}{(query || statusFilter !== 'all') && <button type=\"button\" className=\"sl-button\" onClick={() => { setQuery(''); setStatusFilter('all') }}>Clear filters</button>}</div>}</div>\n          <div className=\"sl-side-footer\"><p className=\"sl-result-count\" role=\"status\">{loading ? templates === null ? 'Loading library…' : 'Refreshing library…' : templates === null ? 'Library not loaded' : `${filtered.length} ${filtered.length === 1 ? 'template' : 'templates'}${query || statusFilter !== 'all' ? ' match' : ' in your library'}`}</p>{!templateGuardEnabled && <p className=\"sl-helper\">A template is ready for generation only after optimization completes and source cleanup is verified.</p>}</div>\n        </>}",
      "        </> : <>\n          <div className=\"sl-side-heading\"><div className=\"sl-section-line\"><h2>Your templates</h2><button className=\"sl-icon-button\" type=\"button\" onClick={() => { void refresh(); if (selectedId && !isComposerCarrier) void loadPreview(selectedId) }} disabled={loading || previewLoading || Boolean(optimizingId) || !TEMPLATES_ENABLED || !accountReady} aria-label=\"Refresh templates\"><RefreshCw size={15} /></button></div><LibrarySearch label=\"Search saved templates\" value={query} onChange={setQuery} /><label className=\"sl-field sl-filter\">Readiness<select value={statusFilter} onChange={event => setStatusFilter(event.target.value)}><option value=\"all\">All templates</option><option value=\"ready\">Ready</option><option value=\"optimizing\">Optimizing</option><option value=\"needs_optimization\">Needs optimization</option><option value=\"needs_cleanup\">Needs cleanup</option><option value=\"failed\">Failed</option></select></label></div>\n          {listError && <LibraryNotice error>{listError}{templates && <p>Showing the last loaded library. Refresh to check for updates.</p>}</LibraryNotice>}\n          <div className=\"sl-library-list\">{loading && templates === null ? <LibraryLoading /> : filtered.length ? filtered.map(template => manageRow(template, <button type=\"button\" key={template.id} className=\"sl-record sl-template-record\" aria-pressed={template.id === selectedId} disabled={!accountReady} onClick={() => { if (canStartAccountAction()) setSelectedId(template.id) }}><div className=\"sl-mini-blueprint\" aria-hidden=\"true\"><i /><i /><i /></div><span><strong>{template.name}</strong><small>{template.slide_count != null ? `${template.slide_count} slides` : 'Saved template'}{template.description ? ` · ${template.description}` : ''}</small>{'stage_template_summary' in template ? <span className=\"sl-badge\">Composer template</span> : <TemplateStatus template={template} />}</span></button>)) : <div className=\"sl-empty\"><LayoutTemplate size={26} /><h3>{listError && templates === null ? 'Library unavailable' : query || statusFilter !== 'all' ? 'No matching templates' : listError ? 'Library unavailable' : 'Your best stories belong here.'}</h3><p>{listError && templates === null ? 'Refresh to load your templates.' : query || statusFilter !== 'all' ? 'Try another search or readiness filter.' : listError ? 'Refresh to try again.' : TEMPLATES_ENABLED ? 'Build a deck in Studio, then use Save as Template to create your first reusable story.' : (LAUNCH_WORDING ? \"Saved templates aren't available right now.\" : 'The connected template library is not enabled.')}</p>{listError && <button type=\"button\" className=\"sl-button\" disabled={!accountReady || loading || Boolean(optimizingId)} onClick={() => void refresh()}>Retry library</button>}{(query || statusFilter !== 'all') && <button type=\"button\" className=\"sl-button\" onClick={() => { setQuery(''); setStatusFilter('all') }}>Clear filters</button>}</div>}</div>\n          <div className=\"sl-side-footer\"><p className=\"sl-result-count\" role=\"status\">{loading ? templates === null ? 'Loading library…' : 'Refreshing library…' : templates === null ? 'Library not loaded' : `${filtered.length} ${filtered.length === 1 ? 'template' : 'templates'}${query || statusFilter !== 'all' ? ' match' : ' in your library'}`}</p><p className=\"sl-helper\">A template is ready for generation only after optimization completes and source cleanup is verified.</p></div>\n        </>}",
      "templates-workspace.tsx:090-hunk-6"
    ],
    [
      "      <section className=\"sl-preview-panel\" aria-label=\"Template preview\">\n        <div className=\"sl-preview-heading\"><div><p className=\"sl-eyebrow\">{effectiveMode === 'create' ? 'YOUR STORY BLUEPRINT' : 'SAVED BLUEPRINT'}</p><h2>{effectiveMode === 'create' ? draftName || 'Your reusable story' : selected?.name || 'Explore a reusable story'}</h2></div>{effectiveMode === 'library' && selected && !isComposerCarrier && !templateGuardEnabled ? <TemplateStatus template={snapshot || selected} /> : <span className=\"sl-badge\">{effectiveMode === 'create' ? 'Local draft' : 'Preview'}</span>}</div>\n        {effectiveMode === 'create' ? <>\n          <div className=\"sl-slide-strip\" aria-label=\"Draft slide sequence\">{draftSlides.map((item, index) => <button key={index} type=\"button\" aria-pressed={draftIndex === index} onClick={() => setDraftIndex(index)}><span>{String(index + 1).padStart(2, '0')}</span>{item.title || `Slide ${index + 1}`}</button>)}</div>",
      "      <section className=\"sl-preview-panel\" aria-label=\"Template preview\">\n        <div className=\"sl-preview-heading\"><div><p className=\"sl-eyebrow\">{mode === 'create' ? 'YOUR STORY BLUEPRINT' : 'SAVED BLUEPRINT'}</p><h2>{mode === 'create' ? draftName || 'Your reusable story' : selected?.name || 'Explore a reusable story'}</h2></div>{mode === 'library' && selected && !isComposerCarrier ? <TemplateStatus template={snapshot || selected} /> : <span className=\"sl-badge\">{mode === 'create' ? 'Local draft' : 'Preview'}</span>}</div>\n        {mode === 'create' ? <>\n          <div className=\"sl-slide-strip\" aria-label=\"Draft slide sequence\">{draftSlides.map((item, index) => <button key={index} type=\"button\" aria-pressed={draftIndex === index} onClick={() => setDraftIndex(index)}><span>{String(index + 1).padStart(2, '0')}</span>{item.title || `Slide ${index + 1}`}</button>)}</div>",
      "templates-workspace.tsx:090-hunk-7"
    ],
    [
      "          {slide ? <><div className=\"sl-slide-strip\" aria-label=\"Saved slide sequence\">{slides.map((item, index) => <button key={`${item.slide_index}-${index}`} type=\"button\" aria-pressed={slideIndex === index} onClick={() => setSlideIndex(index)}><span>{String(index + 1).padStart(2, '0')}</span>{item.slide_title || `Slide ${index + 1}`}</button>)}</div><FittedLibraryStage><BlueprintPreview title={slide.slide_title || slide.title_intent || `Slide ${slideIndex + 1}`} purpose={slide.purpose} role={slide.narrative_role} elements={slide.elements} index={slideIndex} total={slides.length} /></FittedLibraryStage><div className=\"sl-preview-caption\"><span>Blueprint structure · original styling is available in Studio</span><div className=\"sl-pagination\"><button type=\"button\" disabled={slideIndex === 0} aria-label=\"Previous template slide\" onClick={() => setSlideIndex(value => value - 1)}><ArrowLeft size={15} /></button><span>{slideIndex + 1} / {slides.length}</span><button type=\"button\" disabled={slideIndex >= slides.length - 1} aria-label=\"Next template slide\" onClick={() => setSlideIndex(value => value + 1)}><ArrowRight size={15} /></button></div></div></> : <div className=\"sl-preview-empty\"><FileText size={32} /><h3>Saved structure available for review.</h3><p>{snapshot.description || snapshot.presentation_brief || 'This record has no semantic slide blueprint. Inspect its original saved slots and metadata below.'}</p></div>}\n          {!templateGuardEnabled && !isTemplateGenerationReady(snapshot) && <LibraryNotice readingLabel=\"Template generation readiness\" error={['failed', 'needs_cleanup'].includes(templateGenerationStatus(snapshot))}>{templateGenerationUnavailableReason(snapshot)}{snapshot.blueprint_enrichment_error && <p>{templateGenerationStatus(snapshot) === 'optimizing' ? 'Last recorded optimization:' : 'Optimization:'} {snapshot.blueprint_enrichment_error}</p>}{snapshot.template_purity_error && <p>{templateGenerationStatus(snapshot) === 'optimizing' ? 'Last recorded cleanup:' : 'Cleanup:'} {snapshot.template_purity_error}</p>}</LibraryNotice>}\n          {!templateGuardEnabled && watchExpired && <LibraryNotice>Automatic status checks have paused. Refresh to check whether optimization has completed.</LibraryNotice>}\n          {!templateGuardEnabled && <div className=\"sl-actions\"><StudioWorkflowAction canStart={account === null ? undefined : canStartAccountAction} action=\"templates\" itemId={snapshot.id} className=\"sl-primary\" disabled={!accountReady}>{isTemplateGenerationReady(snapshot) ? 'Choose this template in Studio' : 'Review this template in Studio'} <ArrowRight size={14} /></StudioWorkflowAction>{!isTemplateGenerationReady(snapshot) && templateGenerationStatus(snapshot) !== 'optimizing' && <button type=\"button\" className=\"sl-button\" disabled={!accountReady || Boolean(optimizingId)} onClick={() => void optimize()}>{optimizingId === snapshot.id ? <Loader2 size={14} className=\"sl-spin\" /> : <RefreshCw size={14} />}{optimizingId === snapshot.id ? 'Requesting…' : ['failed', 'needs_cleanup'].includes(templateGenerationStatus(snapshot)) ? 'Retry optimization' : 'Optimize template'}</button>}</div>}\n          <TemplateInspector key={snapshot.id} snapshot={snapshot} slide={slide} />\n        </> : <div className=\"sl-preview-empty\"><LayoutTemplate size={34} /><h3>A strong story has a clear shape.</h3><p>Select a saved template to explore its slide sequence, content roles, and reuse instructions.</p></div>}\n        {!templateGuardEnabled && <div className=\"sl-preview-bottom\">{account === null ? <StudioWorkflowLink disclosure>{effectiveMode === 'create' ? (LAUNCH_WORDING ? 'Create a deck, then use Save as Template. Import and template chat continue in Studio.' : 'Create a deck, then use Save as Template. Import and template chat continue through their existing Studio workflows when enabled.') : isComposerCarrier ? 'Use the Composer library in Studio for this template’s dedicated preparation and review flow.' : 'Choose this template in Studio’s template picker to review or edit it. Generation remains subject to its readiness and session locks.'}</StudioWorkflowLink>: <div className=\"sl-workflow-link\"><div><details className=\"sl-disclosure\"><summary>Continue in Studio</summary><p>{effectiveMode === 'create' ? (LAUNCH_WORDING ? 'Create a deck, then use Save as Template. Import and template chat continue in Studio.' : 'Create a deck, then use Save as Template. Import and template chat continue through their existing Studio workflows when enabled.') : isComposerCarrier ? 'Use the Composer library in Studio for this template’s dedicated preparation and review flow.' : 'Choose this template in Studio’s template picker to review or edit it. Generation remains subject to its readiness and session locks.'}</p></details></div><StudioWorkflowAction action=\"templates\" canStart={canStartAccountAction} disabled={!accountReady}>Back to {process.env.NEXT_PUBLIC_STUDIO_V4_LABELS === 'true' ? 'Studio' : 'builder'}</StudioWorkflowAction><ArrowRight size={14} aria-hidden=\"true\" /></div>}</div>}\n      </section>",
      "          {slide ? <><div className=\"sl-slide-strip\" aria-label=\"Saved slide sequence\">{slides.map((item, index) => <button key={`${item.slide_index}-${index}`} type=\"button\" aria-pressed={slideIndex === index} onClick={() => setSlideIndex(index)}><span>{String(index + 1).padStart(2, '0')}</span>{item.slide_title || `Slide ${index + 1}`}</button>)}</div><FittedLibraryStage><BlueprintPreview title={slide.slide_title || slide.title_intent || `Slide ${slideIndex + 1}`} purpose={slide.purpose} role={slide.narrative_role} elements={slide.elements} index={slideIndex} total={slides.length} /></FittedLibraryStage><div className=\"sl-preview-caption\"><span>Blueprint structure · original styling is available in Studio</span><div className=\"sl-pagination\"><button type=\"button\" disabled={slideIndex === 0} aria-label=\"Previous template slide\" onClick={() => setSlideIndex(value => value - 1)}><ArrowLeft size={15} /></button><span>{slideIndex + 1} / {slides.length}</span><button type=\"button\" disabled={slideIndex >= slides.length - 1} aria-label=\"Next template slide\" onClick={() => setSlideIndex(value => value + 1)}><ArrowRight size={15} /></button></div></div></> : <div className=\"sl-preview-empty\"><FileText size={32} /><h3>Saved structure available for review.</h3><p>{snapshot.description || snapshot.presentation_brief || 'This record has no semantic slide blueprint. Inspect its original saved slots and metadata below.'}</p></div>}\n          {!isTemplateGenerationReady(snapshot) && <LibraryNotice readingLabel=\"Template generation readiness\" error={['failed', 'needs_cleanup'].includes(templateGenerationStatus(snapshot))}>{templateGenerationUnavailableReason(snapshot)}{snapshot.blueprint_enrichment_error && <p>{templateGenerationStatus(snapshot) === 'optimizing' ? 'Last recorded optimization:' : 'Optimization:'} {snapshot.blueprint_enrichment_error}</p>}{snapshot.template_purity_error && <p>{templateGenerationStatus(snapshot) === 'optimizing' ? 'Last recorded cleanup:' : 'Cleanup:'} {snapshot.template_purity_error}</p>}</LibraryNotice>}\n          {watchExpired && <LibraryNotice>Automatic status checks have paused. Refresh to check whether optimization has completed.</LibraryNotice>}\n          <div className=\"sl-actions\"><StudioWorkflowAction canStart={account === null ? undefined : canStartAccountAction} action=\"templates\" itemId={snapshot.id} className=\"sl-primary\" disabled={!accountReady}>{isTemplateGenerationReady(snapshot) ? 'Choose this template in Studio' : 'Review this template in Studio'} <ArrowRight size={14} /></StudioWorkflowAction>{!isTemplateGenerationReady(snapshot) && templateGenerationStatus(snapshot) !== 'optimizing' && <button type=\"button\" className=\"sl-button\" disabled={!accountReady || Boolean(optimizingId)} onClick={() => void optimize()}>{optimizingId === snapshot.id ? <Loader2 size={14} className=\"sl-spin\" /> : <RefreshCw size={14} />}{optimizingId === snapshot.id ? 'Requesting…' : ['failed', 'needs_cleanup'].includes(templateGenerationStatus(snapshot)) ? 'Retry optimization' : 'Optimize template'}</button>}</div>\n          <TemplateInspector key={snapshot.id} snapshot={snapshot} slide={slide} />\n        </> : <div className=\"sl-preview-empty\"><LayoutTemplate size={34} /><h3>A strong story has a clear shape.</h3><p>Select a saved template to explore its slide sequence, content roles, and reuse instructions.</p></div>}\n        <div className=\"sl-preview-bottom\">{account === null ? <StudioWorkflowLink disclosure>{mode === 'create' ? (LAUNCH_WORDING ? 'Create a deck, then use Save as Template. Import and template chat continue in Studio.' : 'Create a deck, then use Save as Template. Import and template chat continue through their existing Studio workflows when enabled.') : isComposerCarrier ? 'Use the Composer library in Studio for this template’s dedicated preparation and review flow.' : 'Choose this template in Studio’s template picker to review or edit it. Generation remains subject to its readiness and session locks.'}</StudioWorkflowLink>: <div className=\"sl-workflow-link\"><div><details className=\"sl-disclosure\"><summary>Continue in Studio</summary><p>{mode === 'create' ? (LAUNCH_WORDING ? 'Create a deck, then use Save as Template. Import and template chat continue in Studio.' : 'Create a deck, then use Save as Template. Import and template chat continue through their existing Studio workflows when enabled.') : isComposerCarrier ? 'Use the Composer library in Studio for this template’s dedicated preparation and review flow.' : 'Choose this template in Studio’s template picker to review or edit it. Generation remains subject to its readiness and session locks.'}</p></details></div><StudioWorkflowAction action=\"templates\" canStart={canStartAccountAction} disabled={!accountReady}>Back to {process.env.NEXT_PUBLIC_STUDIO_V4_LABELS === 'true' ? 'Studio' : 'builder'}</StudioWorkflowAction><ArrowRight size={14} aria-hidden=\"true\" /></div>}</div>\n      </section>",
      "templates-workspace.tsx:090-hunk-8"
    ]
  ],
  "components/studio-template-workspace/header.tsx": [
    [
      "import { StudioTemplateWorkspaceHost } from './workspace'\nimport { isStudioTemplateGuardEnabled, TEMPLATE_GUARD_BLOCKED_GENERATION } from '@/lib/studio-template-guard'\n",
      "import { StudioTemplateWorkspaceHost } from './workspace'\n",
      "header.tsx:090-hunk-1"
    ],
    [
      "function WorkspaceHeaderActions() {\n  const templateGuardEnabled = isStudioTemplateGuardEnabled()\n  const { model, record, snapshot, store } = useActiveWorkspace()",
      "function WorkspaceHeaderActions() {\n  const { model, record, snapshot, store } = useActiveWorkspace()",
      "header.tsx:090-hunk-2"
    ],
    [
      "  const startDeck = store?.commands.startDeck\n  const start = async (mode: 'new_topic' | 'as_is') => {\n    if (templateGuardEnabled && mode !== 'as_is') { setMessage(TEMPLATE_GUARD_BLOCKED_GENERATION); return }\n    if (startDeck) setMessage(await startDeck(mode))\n  }\n  const showUseMenu = !templateGuardEnabled || caps.reuseAsIs\n  const icon = pill.tone === 'ok' ? <Lock aria-hidden=\"true\" /> : pill.tone === 'warn' ? <AlertTriangle aria-hidden=\"true\" /> : <LoaderCircle aria-hidden=\"true\" className={pill.spinning ? 'stw-spin' : undefined} />",
      "  const startDeck = store?.commands.startDeck\n  const start = async (mode: 'new_topic' | 'as_is') => { if (startDeck) setMessage(await startDeck(mode)) }\n  const icon = pill.tone === 'ok' ? <Lock aria-hidden=\"true\" /> : pill.tone === 'warn' ? <AlertTriangle aria-hidden=\"true\" /> : <LoaderCircle aria-hidden=\"true\" className={pill.spinning ? 'stw-spin' : undefined} />",
      "header.tsx:090-hunk-3"
    ],
    [
      "      <button type=\"button\" className=\"stw-btn quiet stw-back\" onClick={model.onLeave}><ArrowLeft /><span>Back to Studio</span></button>\n      {showUseMenu && <DropdownMenu onOpenChange={open => { if (!open) setMessage(null) }}>\n        <DropdownMenuTrigger asChild>",
      "      <button type=\"button\" className=\"stw-btn quiet stw-back\" onClick={model.onLeave}><ArrowLeft /><span>Back to Studio</span></button>\n      <DropdownMenu onOpenChange={open => { if (!open) setMessage(null) }}>\n        <DropdownMenuTrigger asChild>",
      "header.tsx:090-hunk-4"
    ],
    [
      "        <DropdownMenuContent align=\"end\" sideOffset={6} data-studio-v4-shell=\"true\" className=\"stw-menu stw-tokens\">\n          {!templateGuardEnabled && <DropdownMenuItem disabled={!caps.newTopic || !startDeck} onSelect={event => { event.preventDefault(); void start('new_topic') }}>\n            <Sparkles /><span><b>New topic</b><small>{caps.newTopic ? 'A new deck; Director writes into these layouts' : 'Opens when every slide is locked'}</small></span>\n          </DropdownMenuItem>}\n          <DropdownMenuItem disabled={!caps.reuseAsIs || !startDeck} onSelect={event => { event.preventDefault(); void start('as_is') }}>",
      "        <DropdownMenuContent align=\"end\" sideOffset={6} data-studio-v4-shell=\"true\" className=\"stw-menu stw-tokens\">\n          <DropdownMenuItem disabled={!caps.newTopic || !startDeck} onSelect={event => { event.preventDefault(); void start('new_topic') }}>\n            <Sparkles /><span><b>New topic</b><small>{caps.newTopic ? 'A new deck; Director writes into these layouts' : 'Opens when every slide is locked'}</small></span>\n          </DropdownMenuItem>\n          <DropdownMenuItem disabled={!caps.reuseAsIs || !startDeck} onSelect={event => { event.preventDefault(); void start('as_is') }}>",
      "header.tsx:090-hunk-5"
    ],
    [
      "        </DropdownMenuContent>\n      </DropdownMenu>}\n    </span>",
      "        </DropdownMenuContent>\n      </DropdownMenu>\n    </span>",
      "header.tsx:090-hunk-6"
    ]
  ],
  "components/studio-template-workspace/picker.tsx": [
    [
      "import { StudioTemplateMatchGroup } from '@/components/builder/studio-template-match-group' // STUDIO-TEMPLATE-MATCH\nimport { isStudioTemplateGuardEnabled, TEMPLATE_GUARD_BLOCKED_GENERATION } from '@/lib/studio-template-guard'\n",
      "import { StudioTemplateMatchGroup } from '@/components/builder/studio-template-match-group' // STUDIO-TEMPLATE-MATCH\n",
      "picker.tsx:090-hunk-1"
    ],
    [
      "export function StudioTemplatePicker({ disabled, triggerClassName, labelClassName, portalContainer, onUploadTemplate, onSaveTemplate, saveTemplateDisabled, templateMode, onComposerTemplateAction, onOpenComposerLibrary }: StudioTemplatePickerProps) {\n  const templateGuardEnabled = isStudioTemplateGuardEnabled()\n  const uid = useId()",
      "export function StudioTemplatePicker({ disabled, triggerClassName, labelClassName, portalContainer, onUploadTemplate, onSaveTemplate, saveTemplateDisabled, templateMode, onComposerTemplateAction, onOpenComposerLibrary }: StudioTemplatePickerProps) {\n  const uid = useId()",
      "picker.tsx:090-hunk-2"
    ],
    [
      "  const caps = selected ? templateCapabilities(selected.snapshot.state) : { reuseAsIs: false, newTopic: false }\n  const effectiveMode = templateGuardEnabled ? 'as_is' : (mode === 'new_topic' && !caps.newTopic && caps.reuseAsIs ? 'as_is' : mode)\n  const canStart = Boolean(selected?.start) && (effectiveMode === 'new_topic' ? !templateGuardEnabled && caps.newTopic : caps.reuseAsIs)\n  const composerActions = composerTemplateActions({ ditto: COMPOSER_DITTO_ENABLED, newTopic: COMPOSER_NEW_TOPIC_ENABLED })",
      "  const caps = selected ? templateCapabilities(selected.snapshot.state) : { reuseAsIs: false, newTopic: false }\n  const effectiveMode = mode === 'new_topic' && !caps.newTopic && caps.reuseAsIs ? 'as_is' : mode\n  const canStart = Boolean(selected?.start) && (effectiveMode === 'new_topic' ? caps.newTopic : caps.reuseAsIs)\n  const composerActions = composerTemplateActions({ ditto: COMPOSER_DITTO_ENABLED, newTopic: COMPOSER_NEW_TOPIC_ENABLED })",
      "picker.tsx:090-hunk-3"
    ],
    [
      "  const start = async () => {\n    if (templateGuardEnabled && effectiveMode !== 'as_is') { setMessage(TEMPLATE_GUARD_BLOCKED_GENERATION); return }\n    if (!selected?.start || !canStart) return",
      "  const start = async () => {\n    if (!selected?.start || !canStart) return",
      "picker.tsx:090-hunk-4"
    ],
    [
      "        <div className=\"stw-picker-main\">\n          {STUDIO_TEMPLATE_MATCH_ENABLED && !templateGuardEnabled && <StudioTemplateMatchGroup onDone={() => setOpen(false)} />}{/* STUDIO-TEMPLATE-MATCH: \"Use with this deck\" on top of today's list; off, or with no match, never drawn */}\n          <div className=\"stw-picker-head\">",
      "        <div className=\"stw-picker-main\">\n          {STUDIO_TEMPLATE_MATCH_ENABLED && <StudioTemplateMatchGroup onDone={() => setOpen(false)} />}{/* STUDIO-TEMPLATE-MATCH: \"Use with this deck\" on top of today's list; off, or with no match, never drawn */}\n          <div className=\"stw-picker-head\">",
      "picker.tsx:090-hunk-5"
    ],
    [
      "            </div>\n            {!templateGuardEnabled && (onSaveTemplate !== undefined || templateMode) && (\n              <div className=\"stw-picker-links\">",
      "            </div>\n            {(onSaveTemplate !== undefined || templateMode) && (\n              <div className=\"stw-picker-links\">",
      "picker.tsx:090-hunk-6"
    ],
    [
      "function Preview({ entry, mode, onMode }: { entry: Entry; mode: 'new_topic' | 'as_is'; onMode: (mode: 'new_topic' | 'as_is') => void }) {\n  const templateGuardEnabled = isStudioTemplateGuardEnabled()\n  const { state, fixture } = entry.snapshot",
      "function Preview({ entry, mode, onMode }: { entry: Entry; mode: 'new_topic' | 'as_is'; onMode: (mode: 'new_topic' | 'as_is') => void }) {\n  const { state, fixture } = entry.snapshot",
      "picker.tsx:090-hunk-7"
    ],
    [
      "    ? `Your uploaded deck, locked into ${state.ready?.layoutCount ?? 0} layouts. Fonts, colours and logo stay exactly as designed.${counts.kept ? ` ${counts.kept} slide${counts.kept === 1 ? ' is' : 's are'} kept as-is.` : ''}`\n    : state.deck ? (templateGuardEnabled ? `Locking ${counts.done} of ${counts.total} slides. Reuse as-is works now.` : `Locking ${counts.done} of ${counts.total} slides. Reuse as-is works now; New topic opens when every slide is locked.`)\n      : 'Still converting. It appears here as soon as the as-is deck is ready.'",
      "    ? `Your uploaded deck, locked into ${state.ready?.layoutCount ?? 0} layouts. Fonts, colours and logo stay exactly as designed.${counts.kept ? ` ${counts.kept} slide${counts.kept === 1 ? ' is' : 's are'} kept as-is.` : ''}`\n    : state.deck ? `Locking ${counts.done} of ${counts.total} slides. Reuse as-is works now; New topic opens when every slide is locked.`\n      : 'Still converting. It appears here as soon as the as-is deck is ready.'",
      "picker.tsx:090-hunk-8"
    ],
    [
      "      <div role=\"radiogroup\" aria-label=\"How to use it\" style={{ display: 'grid', gap: 6 }}>\n        {!templateGuardEnabled && <button type=\"button\" role=\"radio\" className=\"stw-radio\" aria-checked={mode === 'new_topic' && caps.newTopic} disabled={!caps.newTopic} onClick={() => onMode('new_topic')}>\n          <span className=\"ring\" /><span><b>New topic</b>{caps.newTopic ? 'Tell Director what the deck is about; it writes into these layouts.' : 'Opens when every slide is locked.'}</span>\n        </button>}\n        <button type=\"button\" role=\"radio\" className=\"stw-radio\" aria-checked={mode === 'as_is' && caps.reuseAsIs} disabled={!caps.reuseAsIs} onClick={() => onMode('as_is')}>",
      "      <div role=\"radiogroup\" aria-label=\"How to use it\" style={{ display: 'grid', gap: 6 }}>\n        <button type=\"button\" role=\"radio\" className=\"stw-radio\" aria-checked={mode === 'new_topic' && caps.newTopic} disabled={!caps.newTopic} onClick={() => onMode('new_topic')}>\n          <span className=\"ring\" /><span><b>New topic</b>{caps.newTopic ? 'Tell Director what the deck is about; it writes into these layouts.' : 'Opens when every slide is locked.'}</span>\n        </button>\n        <button type=\"button\" role=\"radio\" className=\"stw-radio\" aria-checked={mode === 'as_is' && caps.reuseAsIs} disabled={!caps.reuseAsIs} onClick={() => onMode('as_is')}>",
      "picker.tsx:090-hunk-9"
    ]
  ],
  "components/studio-template-workspace/workspace.tsx": [
    [
      "import { SlideStateLabel, SlideView, formatFileSize, useTemplateWorkspaceRecords, useTemplateWorkspaceUserKey } from './shared'\nimport { isStudioTemplateGuardEnabled, TEMPLATE_GUARD_BLOCKED_GENERATION } from '@/lib/studio-template-guard'\n",
      "import { SlideStateLabel, SlideView, formatFileSize, useTemplateWorkspaceRecords, useTemplateWorkspaceUserKey } from './shared'\n",
      "workspace.tsx:090-hunk-1"
    ],
    [
      "  const startDeck = async (mode: 'new_topic' | 'as_is') => {\n    if (isStudioTemplateGuardEnabled() && mode !== 'as_is') { setToast(TEMPLATE_GUARD_BLOCKED_GENERATION); return }\n    const run = store?.commands.startDeck",
      "  const startDeck = async (mode: 'new_topic' | 'as_is') => {\n    const run = store?.commands.startDeck",
      "workspace.tsx:090-hunk-2"
    ],
    [
      "function ReadyCard({ snapshot, name, onStart, onDone }: { snapshot: TemplateWorkspaceSnapshot; name: string; onStart: (() => void) | null; onDone: () => void }) {\n  const templateGuardEnabled = isStudioTemplateGuardEnabled()\n  const { state, fixture } = snapshot",
      "function ReadyCard({ snapshot, name, onStart, onDone }: { snapshot: TemplateWorkspaceSnapshot; name: string; onStart: (() => void) | null; onDone: () => void }) {\n  const { state, fixture } = snapshot",
      "workspace.tsx:090-hunk-3"
    ],
    [
      "        <div className=\"stw-cap\"><Check /><span><b>Reuse as-is</b>Copy the deck exactly</span></div>\n        {!templateGuardEnabled && <div className={cn('stw-cap', !caps.newTopic && 'wait')}>{caps.newTopic ? <Check /> : <LoaderCircle />}<span><b>New topics</b>{caps.newTopic ? 'Director writes into these layouts' : 'Not available for this template yet'}</span></div>}\n      </div>\n      <div className=\"stw-ready-acts\">\n        {!templateGuardEnabled && <button type=\"button\" className=\"stw-btn ink\" disabled={!onStart || !caps.newTopic} onClick={onStart ?? undefined}><Plus />Start a deck with it</button>}\n        <button type=\"button\" className=\"stw-btn\" onClick={onDone}>Done</button>",
      "        <div className=\"stw-cap\"><Check /><span><b>Reuse as-is</b>Copy the deck exactly</span></div>\n        <div className={cn('stw-cap', !caps.newTopic && 'wait')}>{caps.newTopic ? <Check /> : <LoaderCircle />}<span><b>New topics</b>{caps.newTopic ? 'Director writes into these layouts' : 'Not available for this template yet'}</span></div>\n      </div>\n      <div className=\"stw-ready-acts\">\n        <button type=\"button\" className=\"stw-btn ink\" disabled={!onStart || !caps.newTopic} onClick={onStart ?? undefined}><Plus />Start a deck with it</button>\n        <button type=\"button\" className=\"stw-btn\" onClick={onDone}>Done</button>",
      "workspace.tsx:090-hunk-4"
    ]
  ],
  "components/template-save-dialog.tsx": [
    [
      "import { templateSaveReason } from '@/lib/studio-template-save-reasons'\nimport {\n  isStudioTemplateGuardEnabled,\n  TEMPLATE_GUARD_SAVE_CLOSED_CODE,\n  TEMPLATE_GUARD_SAVE_UNAVAILABLE,\n} from '@/lib/studio-template-guard'\nimport {",
      "import { templateSaveReason } from '@/lib/studio-template-save-reasons'\nimport {",
      "template-save-dialog.tsx:090-hunk-1"
    ],
    [
      "  const { toast } = useToast()\n  const { reoptimizeTemplate, saveTemplate, getTemplate, loading, watchTemplateStatus, lastErrorRef } = useTemplates()\n  const templateGuardEnabled = isStudioTemplateGuardEnabled()\n  const [name, setName] = useState('')",
      "  const { toast } = useToast()\n  const { reoptimizeTemplate, saveTemplate, getTemplate, loading, watchTemplateStatus } = useTemplates()\n  const [name, setName] = useState('')",
      "template-save-dialog.tsx:090-hunk-2"
    ],
    [
      "  const handleSave = async () => {\n    if (isStudioTemplateGuardEnabled()) return\n    if (STUDIO_TEMPLATE_FLOW && (!studioMountedRef.current || studioOwnerRef.current !== studioOwner)) return",
      "  const handleSave = async () => {\n    if (STUDIO_TEMPLATE_FLOW && (!studioMountedRef.current || studioOwnerRef.current !== studioOwner)) return",
      "template-save-dialog.tsx:090-hunk-3"
    ],
    [
      "    } else {\n      const lastErr = lastErrorRef?.current\n      const isSaveClosed =\n        lastErr?.code === TEMPLATE_GUARD_SAVE_CLOSED_CODE ||\n        lastErr?.message === TEMPLATE_GUARD_SAVE_UNAVAILABLE\n      ;(STUDIO_TEMPLATE_FLOW ? studioCallbacksRef.current.toast : toast)({\n        title: 'Could not save template',\n        description: isSaveClosed\n          ? TEMPLATE_GUARD_SAVE_UNAVAILABLE\n          : 'The deck may not be finished yet, or the service is unreachable.',\n        variant: 'destructive',",
      "    } else {\n      ;(STUDIO_TEMPLATE_FLOW ? studioCallbacksRef.current.toast : toast)({\n        title: 'Could not save template',\n        description: 'The deck may not be finished yet, or the service is unreachable.',\n        variant: 'destructive',",
      "template-save-dialog.tsx:090-hunk-4"
    ],
    [
      "\n  if (templateGuardEnabled) return null\n\n  return (",
      "\n  return (",
      "template-save-dialog.tsx:090-hunk-5"
    ]
  ],
  "hooks/use-deckster-websocket-v2.ts": [
    [
      "import { STUDIO_TEMPLATE_MATCH_ENABLED, isTemplateMatchMessage } from '@/lib/studio-template-match'; // STUDIO-TEMPLATE-MATCH (NEXT_PUBLIC_STUDIO_TEMPLATE_MATCH, default off): the matched template's capability, the two sends and Director's template_match frame\nimport { isStudioTemplateGuardEnabled } from '@/lib/studio-template-guard';\nimport { addTemplateMatchCap, templateMatchBaseCaps } from '@/lib/studio-template-match-wire'; // STUDIO-TEMPLATE-MATCH",
      "import { STUDIO_TEMPLATE_MATCH_ENABLED, isTemplateMatchMessage } from '@/lib/studio-template-match'; // STUDIO-TEMPLATE-MATCH (NEXT_PUBLIC_STUDIO_TEMPLATE_MATCH, default off): the matched template's capability, the two sends and Director's template_match frame\nimport { addTemplateMatchCap, templateMatchBaseCaps } from '@/lib/studio-template-match-wire'; // STUDIO-TEMPLATE-MATCH",
      "use-deckster-websocket-v2.ts:090-hunk-1"
    ],
    [
      "    template_mode?: boolean;\n    template_id?: string | null;\n    template_clear_expected_id?: string | null;\n    element_overrides?: TemplateOverrides;",
      "    template_mode?: boolean;\n    template_id?: string;\n    element_overrides?: TemplateOverrides;",
      "use-deckster-websocket-v2.ts:090-hunk-2"
    ],
    [
      "  templateId?: string | null;\n  templateClearExpectedId?: string | null;\n  elementOverrides?: TemplateOverrides;",
      "  templateId?: string | null;\n  elementOverrides?: TemplateOverrides;",
      "use-deckster-websocket-v2.ts:090-hunk-3"
    ],
    [
      "          startHeartbeat(ws);\n          if (STUDIO_TEMPLATE_MATCH_ENABLED && !isStudioTemplateGuardEnabled()) templateMatchSocketOpened({ sessionId: socketSessionId, userId: userIdRef.current || null, socket: { send: message => { if (wsRef.current !== ws || ws.readyState !== WebSocket.OPEN) return false; try { ws.send(JSON.stringify(message)); return true } catch { return false } }, caps: templateMatchBaseCaps } }); // STUDIO-TEMPLATE-MATCH: the user's auto-apply preference goes out on every connect, here, before any user_message can be sent on this socket. Off: nothing.\n",
      "          startHeartbeat(ws);\n          if (STUDIO_TEMPLATE_MATCH_ENABLED) templateMatchSocketOpened({ sessionId: socketSessionId, userId: userIdRef.current || null, socket: { send: message => { if (wsRef.current !== ws || ws.readyState !== WebSocket.OPEN) return false; try { ws.send(JSON.stringify(message)); return true } catch { return false } }, caps: templateMatchBaseCaps } }); // STUDIO-TEMPLATE-MATCH: the user's auto-apply preference goes out on every connect, here, before any user_message can be sent on this socket. Off: nothing.\n",
      "use-deckster-websocket-v2.ts:090-hunk-4"
    ],
    [
      "            if (CHAT_ELEMENT_EDIT_ENABLED && routeElementEditFrame(parsedMessage, { sessionId: socketSessionId, isCurrent: isCurrentSocket, unlockTurn: clearAwaitReply, onDirective: transportCallbacksRef.current.onElementEditDirective })) return; // CHAT-ELEMENT-EDIT\n            if (STUDIO_TEMPLATE_MATCH_ENABLED && !isStudioTemplateGuardEnabled() && isTemplateMatchMessage(parsedMessage)) { if (parsedMessage.session_id === socketSessionId) templateMatchFrameReceived(parsedMessage, socketSessionId); return } // STUDIO-TEMPLATE-MATCH: Director's template_match is a state tick (it does not unlock the turn): it goes to the store, here, ahead of the allowlist, never to the reducer, the transcript or the cache. Off: unknown, dropped below as before.\n            if (STUDIO_KNOWLEDGE_SEARCH_ON && (parsedMessage.type as unknown) === 'knowledge_search') { if (isCurrentSocket()) knowledgeSearchFrame(parsedMessage, socketSessionId); return } // KNOWLEDGE-SEARCH: Director's search frames go to this tab's store, here, ahead of the allowlist, so they never reach the reducer, the transcript or the cache; they do not unlock the turn. Off: unknown, dropped below as before.",
      "            if (CHAT_ELEMENT_EDIT_ENABLED && routeElementEditFrame(parsedMessage, { sessionId: socketSessionId, isCurrent: isCurrentSocket, unlockTurn: clearAwaitReply, onDirective: transportCallbacksRef.current.onElementEditDirective })) return; // CHAT-ELEMENT-EDIT\n            if (STUDIO_TEMPLATE_MATCH_ENABLED && isTemplateMatchMessage(parsedMessage)) { if (parsedMessage.session_id === socketSessionId) templateMatchFrameReceived(parsedMessage, socketSessionId); return } // STUDIO-TEMPLATE-MATCH: Director's template_match is a state tick (it does not unlock the turn): it goes to the store, here, ahead of the allowlist, never to the reducer, the transcript or the cache. Off: unknown, dropped below as before.\n            if (STUDIO_KNOWLEDGE_SEARCH_ON && (parsedMessage.type as unknown) === 'knowledge_search') { if (isCurrentSocket()) knowledgeSearchFrame(parsedMessage, socketSessionId); return } // KNOWLEDGE-SEARCH: Director's search frames go to this tab's store, here, ahead of the allowlist, so they never reach the reducer, the transcript or the cache; they do not unlock the turn. Off: unknown, dropped below as before.",
      "use-deckster-websocket-v2.ts:090-hunk-5"
    ],
    [
      "          ...(options?.theme && { theme: options.theme }),\n          ...(isStudioTemplateGuardEnabled() && options?.templateClearExpectedId !== undefined\n            ? {\n                template_mode: false,\n                template_id: null,\n                template_clear_expected_id: options.templateClearExpectedId,\n              }\n            : {\n                ...(options?.templateMode && { template_mode: true }),\n                ...(options?.templateId && { template_id: options.templateId }),\n              }),\n          ...(options?.elementOverrides && { element_overrides: options.elementOverrides }),",
      "          ...(options?.theme && { theme: options.theme }),\n          ...(options?.templateMode && { template_mode: true }),\n          ...(options?.templateId && { template_id: options.templateId }),\n          ...(options?.elementOverrides && { element_overrides: options.elementOverrides }),",
      "use-deckster-websocket-v2.ts:090-hunk-6"
    ],
    [
      "      const message = buildUserMessage();\n      if (STUDIO_TEMPLATE_MATCH_ENABLED && !isStudioTemplateGuardEnabled()) addTemplateMatchCap(message.data as unknown as Record<string, unknown>); // STUDIO-TEMPLATE-MATCH: template_match1, LAST in client_caps (after every other cap, on the built message). Off: nothing.\n      const effectiveStoreName = message.data.store_name;",
      "      const message = buildUserMessage();\n      if (STUDIO_TEMPLATE_MATCH_ENABLED) addTemplateMatchCap(message.data as unknown as Record<string, unknown>); // STUDIO-TEMPLATE-MATCH: template_match1, LAST in client_caps (after every other cap, on the built message). Off: nothing.\n      const effectiveStoreName = message.data.store_name;",
      "use-deckster-websocket-v2.ts:090-hunk-7"
    ]
  ],
  "hooks/use-templates.ts": [
    [
      "import { useState, useCallback, useRef } from 'react';\nimport { extractTemplateSaveRefusalMessage, TEMPLATE_GUARD_SAVE_CLOSED_CODE } from '@/lib/studio-template-guard';\n\nexport function templateSaveRefusalMessage(status: number, body: unknown): string | null {\n  return extractTemplateSaveRefusalMessage(status, body);\n}\n",
      "import { useState, useCallback } from 'react';\n",
      "use-templates.ts:090-hunk-1"
    ],
    [
      "  const [error, setError] = useState<Error | null>(null);\n  const lastErrorRef = useRef<(Error & { code?: string }) | null>(null);\n",
      "  const [error, setError] = useState<Error | null>(null);\n",
      "use-templates.ts:090-hunk-2"
    ],
    [
      "    setError(null);\n    lastErrorRef.current = null;\n    try {",
      "    setError(null);\n    try {",
      "use-templates.ts:090-hunk-3"
    ],
    [
      "      if (!res.ok) {\n        const refusalMessage = templateSaveRefusalMessage(res.status, data);\n        if (refusalMessage) {\n          const err = new Error(refusalMessage) as Error & { code?: string };\n          err.code = TEMPLATE_GUARD_SAVE_CLOSED_CODE;\n          throw err;\n        }\n        const detailText = typeof data?.detail === 'string'\n          ? data.detail\n          : typeof data?.detail?.message === 'string'\n            ? data.detail.message\n            : data?.error;\n        throw new Error(detailText || `save failed: HTTP ${res.status}`);\n      }",
      "      if (!res.ok) {\n        throw new Error(data?.detail || data?.error || `save failed: HTTP ${res.status}`);\n      }",
      "use-templates.ts:090-hunk-4"
    ],
    [
      "    } catch (e) {\n      const err = (e instanceof Error ? e : new Error(String(e))) as Error & { code?: string };\n      lastErrorRef.current = err;\n      setError(err);\n      return null;",
      "    } catch (e) {\n      setError(e instanceof Error ? e : new Error(String(e)));\n      return null;",
      "use-templates.ts:090-hunk-5"
    ],
    [
      "    error,\n    lastErrorRef,\n    listTemplates,",
      "    error,\n    listTemplates,",
      "use-templates.ts:090-hunk-6"
    ]
  ],
  "lib/studio-chat-commands.ts": [
    [
      "} from '@/lib/studio-chat-commands-wire'\nimport { isStudioTemplateGuardEnabled } from '@/lib/studio-template-guard'\n",
      "} from '@/lib/studio-chat-commands-wire'\n",
      "studio-chat-commands.ts:090-hunk-1"
    ],
    [
      "  const name = trigger.name.toLowerCase()\n  const guardOn = isStudioTemplateGuardEnabled()\n  const available = guardOn ? CHAT_COMMANDS.filter(command => command.id !== 'template') : CHAT_COMMANDS\n  const starts = available.filter(command => command.id.startsWith(name))\n  const contains = name ? available.filter(command => !command.id.startsWith(name) && command.id.includes(name)) : []\n  return [...starts, ...contains].map(command => ({ key: command.id, id: command.id, label: command.name, blurb: command.blurb, arg: null, fill: Boolean(command.args) }))",
      "  const name = trigger.name.toLowerCase()\n  const starts = CHAT_COMMANDS.filter(command => command.id.startsWith(name))\n  const contains = name ? CHAT_COMMANDS.filter(command => !command.id.startsWith(name) && command.id.includes(name)) : []\n  return [...starts, ...contains].map(command => ({ key: command.id, id: command.id, label: command.name, blurb: command.blurb, arg: null, fill: Boolean(command.args) }))",
      "studio-chat-commands.ts:090-hunk-2"
    ],
    [
      "  }\n  if (want('template') && !isStudioTemplateGuardEnabled()) {\n    for (const template of source.templates.items.filter(item => contains(item.name, rest)).slice(0, limit('template'))) {",
      "  }\n  if (want('template')) {\n    for (const template of source.templates.items.filter(item => contains(item.name, rest)).slice(0, limit('template'))) {",
      "studio-chat-commands.ts:090-hunk-3"
    ]
  ],
  "lib/studio-chat-parity-more.ts": [
    [
      "import type { MoreHandoffKind, MoreHandoffRequest } from '@/lib/studio-chat-parity-more-handoff'\nimport { isStudioTemplateGuardEnabled } from '@/lib/studio-template-guard'\n",
      "import type { MoreHandoffKind, MoreHandoffRequest } from '@/lib/studio-chat-parity-more-handoff'\n",
      "studio-chat-parity-more.ts:090-hunk-1"
    ],
    [
      "  const name = trigger.name.toLowerCase()\n  const available = isStudioTemplateGuardEnabled()\n    ? MORE_COMMANDS.filter(def => def.name !== 'switch-template')\n    : MORE_COMMANDS\n  if (trigger.arg === null) {\n    const starts = available.filter(def => def.name.startsWith(name))\n    const contains = name ? available.filter(def => !def.name.startsWith(name) && def.name.includes(name)) : []\n    return [...starts, ...contains].map(def => fillRow(def, moreGeneral(def.name, env)))\n  }\n  const def = available.find(item => item.name === name)\n  if (!def) return []",
      "  const name = trigger.name.toLowerCase()\n  if (trigger.arg === null) {\n    const starts = MORE_COMMANDS.filter(def => def.name.startsWith(name))\n    const contains = name ? MORE_COMMANDS.filter(def => !def.name.startsWith(name) && def.name.includes(name)) : []\n    return [...starts, ...contains].map(def => fillRow(def, moreGeneral(def.name, env)))\n  }\n  const def = MORE_COMMANDS.find(item => item.name === name)\n  if (!def) return []",
      "studio-chat-parity-more.ts:090-hunk-2"
    ]
  ],
  "lib/studio-chat-parity-templates.ts": [
    [
      "  if (!args) return fail(id, 'invalid_args')\n  // Piece 090 (NEXT_PUBLIC_STUDIO_TEMPLATE_GUARD_V1): return flag_off before lookup or action for save_template, select_template, and generated composer_template_action.\n  if (process.env.NEXT_PUBLIC_STUDIO_TEMPLATE_GUARD_V1 === 'true') {\n    if (args.action === 'save_template' || args.action === 'select_template') {\n      return fail(id, 'flag_off')\n    }\n    if (args.action === 'composer_template_action' && args.composer_action !== 'use') {\n      return fail(id, 'flag_off')\n    }\n  }\n  // A paid action (save_template, optimize_template): the Director's cost card confirmed it before the frame was sent (DIRECTOR-2, 27 Oct 07:29Z); the sub-flags are kill switches.",
      "  if (!args) return fail(id, 'invalid_args')\n  // A paid action (save_template, optimize_template): the Director's cost card confirmed it before the frame was sent (DIRECTOR-2, 27 Oct 07:29Z); the sub-flags are kill switches.",
      "studio-chat-parity-templates.ts:090-hunk-1"
    ]
  ],
  "lib/studio-chat-parity-workspace.ts": [
    [
      "import type { ParityDeps, ParityResult, ParityRow, ParityRun } from '@/lib/studio-chat-parity-viewer'\nimport { isStudioTemplateGuardEnabled, TEMPLATE_GUARD_BLOCKED_GENERATION } from '@/lib/studio-template-guard'\n",
      "import type { ParityDeps, ParityResult, ParityRow, ParityRun } from '@/lib/studio-chat-parity-viewer'\n",
      "studio-chat-parity-workspace.ts:090-hunk-1"
    ],
    [
      "      if (run.op === 'clear') return !template.active ? W.noTemplateChosen : template.locked ? W.templateLocked : null\n      if (isStudioTemplateGuardEnabled()) return TEMPLATE_GUARD_BLOCKED_GENERATION\n      if (template.locked) return W.templateLocked",
      "      if (run.op === 'clear') return !template.active ? W.noTemplateChosen : template.locked ? W.templateLocked : null\n      if (template.locked) return W.templateLocked",
      "studio-chat-parity-workspace.ts:090-hunk-2"
    ],
    [
      "    case 'template-mode': {\n      if (isStudioTemplateGuardEnabled() && run.on) return TEMPLATE_GUARD_BLOCKED_GENERATION\n      const held = modeGeneral(state)",
      "    case 'template-mode': {\n      const held = modeGeneral(state)",
      "studio-chat-parity-workspace.ts:090-hunk-3"
    ],
    [
      "  const name = trigger.name.toLowerCase()\n  const guardOn = isStudioTemplateGuardEnabled()\n  const available = guardOn\n    ? WORKSPACE_COMMANDS.filter(def => def.name !== 'template-mode' && (def.name !== 'template' || Boolean(env.state.template?.active)))\n    : WORKSPACE_COMMANDS\n  if (trigger.arg === null) {\n    const starts = available.filter(def => def.name.startsWith(name))\n    const contains = name ? available.filter(def => !def.name.startsWith(name) && def.name.includes(name)) : []\n    return [...starts, ...contains].map(def => firstLevel(def, env))",
      "  const name = trigger.name.toLowerCase()\n  if (trigger.arg === null) {\n    const starts = WORKSPACE_COMMANDS.filter(def => def.name.startsWith(name))\n    const contains = name ? WORKSPACE_COMMANDS.filter(def => !def.name.startsWith(name) && def.name.includes(name)) : []\n    return [...starts, ...contains].map(def => firstLevel(def, env))",
      "studio-chat-parity-workspace.ts:090-hunk-4"
    ],
    [
      "  const arg = trigger.arg.trim()\n  const def = available.find(item => item.name === name)\n  if (!def) return []",
      "  const arg = trigger.arg.trim()\n  const def = WORKSPACE_COMMANDS.find(item => item.name === name)\n  if (!def) return []",
      "studio-chat-parity-workspace.ts:090-hunk-5"
    ]
  ],
  "lib/studio-composer-popups.ts": [
    [
      "import { composerRequest, type ComposerTemplate } from './composer-library'\nimport { isStudioTemplateGuardEnabled } from './studio-template-guard'\n",
      "import { composerRequest, type ComposerTemplate } from './composer-library'\n",
      "studio-composer-popups.ts:090-hunk-1"
    ],
    [
      "export function composerTemplateActions(enabled: { ditto: boolean; newTopic: boolean }): { action: ComposerTemplateAction; label: string }[] {\n  if (isStudioTemplateGuardEnabled()) {\n    return [{ action: 'use', label: 'Use original' }]\n  }\n  return [",
      "export function composerTemplateActions(enabled: { ditto: boolean; newTopic: boolean }): { action: ComposerTemplateAction; label: string }[] {\n  return [",
      "studio-composer-popups.ts:090-hunk-2"
    ]
  ],
  "lib/studio-template-progress.ts": [
    [
      "import type { ComposerJob } from '@/lib/composer-library'\nimport { isStudioTemplateGuardEnabled } from '@/lib/studio-template-guard'\n",
      "import type { ComposerJob } from '@/lib/composer-library'\n",
      "studio-template-progress.ts:090-hunk-1"
    ],
    [
      "  const dismissible = terminal ? failed || (detailed && newTopic !== null && newTopic !== 'available') : stalled\n  const guardOn = isStudioTemplateGuardEnabled()\n  const newTopicLine = guardOn || !detailed || newTopic === null || failed ? null\n    : newTopic === 'processing' ? TEMPLATE_NEW_TOPIC_PROCESSING",
      "  const dismissible = terminal ? failed || (detailed && newTopic !== null && newTopic !== 'available') : stalled\n  const newTopicLine = !detailed || newTopic === null || failed ? null\n    : newTopic === 'processing' ? TEMPLATE_NEW_TOPIC_PROCESSING",
      "studio-template-progress.ts:090-hunk-2"
    ],
    [
      "export function templateToastsDue(shown: readonly string[], view: TemplateProgressView): { toasts: TemplateToast[]; shown: string[] } {\n  const guardOn = isStudioTemplateGuardEnabled()\n  const next = [...shown]\n  const toasts: TemplateToast[] = []\n  const newTopicDue = !guardOn && view.detailed && view.newTopic === 'available' && !next.includes('new_topic')\n  const asIsDue = view.asIsReady && !next.includes('as_is') && !next.includes('new_topic')",
      "export function templateToastsDue(shown: readonly string[], view: TemplateProgressView): { toasts: TemplateToast[]; shown: string[] } {\n  const next = [...shown]\n  const toasts: TemplateToast[] = []\n  const newTopicDue = view.detailed && view.newTopic === 'available' && !next.includes('new_topic')\n  const asIsDue = view.asIsReady && !next.includes('as_is') && !next.includes('new_topic')",
      "studio-template-progress.ts:090-hunk-3"
    ],
    [
      "  } else if (asIsDue) {\n    toasts.push({ kind: 'as_is', title: 'Ready to use as-is', description: guardOn ? 'You can use the original now.' : 'You can use the original now. Preparing for new topics continues.' })\n    next.push('as_is')",
      "  } else if (asIsDue) {\n    toasts.push({ kind: 'as_is', title: 'Ready to use as-is', description: 'You can use the original now. Preparing for new topics continues.' })\n    next.push('as_is')",
      "studio-template-progress.ts:090-hunk-4"
    ]
  ],
  "lib/template-save-gate.ts": [
    [
      "export type TemplateSaveDisabledReason =\n  | 'template_save_closed'\n  | 'template_builder_disabled'",
      "export type TemplateSaveDisabledReason =\n  | 'template_builder_disabled'",
      "template-save-gate.ts:090-hunk-1"
    ],
    [
      "\n  const templateGuardEnabled = (() => {\n    try {\n      return typeof process !== 'undefined' && process.env?.NEXT_PUBLIC_STUDIO_TEMPLATE_GUARD_V1 === 'true';\n    } catch {\n      return false;\n    }\n  })();\n\n  if (templateGuardEnabled) {\n    return { canSave: false, sourcePresentationId, disabledReason: 'template_save_closed' };\n  }\n\n  if (!input.templateBuilderEnabled) {",
      "\n  if (!input.templateBuilderEnabled) {",
      "template-save-gate.ts:090-hunk-2"
    ]
  ]
}

function countOccurrences(haystack, needle) {
  let count = 0
  let pos = 0
  while (true) {
    const idx = haystack.indexOf(needle, pos)
    if (idx === -1) return count
    count += 1
    pos = idx + needle.length
  }
}

function replaceExactOnce(text, target, replacement, label) {
  const first = text.indexOf(target)
  assert.notEqual(first, -1, `stripTemplateGuard090: expected hunk not found (${label})`)
  const second = text.indexOf(target, first + 1)
  assert.equal(second, -1, `stripTemplateGuard090: expected hunk matched more than once (${label})`)
  return text.slice(0, first) + replacement + text.slice(first + target.length)
}

export function stripTemplateGuard090(rel, text) {
  if (typeof text !== 'string') return text
  const pairs = TEMPLATE_GUARD_090_PAIRS[rel]
  if (!pairs) return text
  let out = text
  for (const [after, before, label] of pairs) {
    out = replaceExactOnce(out, after, before, `${rel} :: ${label}`)
  }
  return out
}

export function stripTemplateGuard090Later(rel, text) {
  if (typeof text !== 'string') return text
  if (rel === REGISTRY) {
    return text.replace(/^.*import\('\.\/studio-090-template-guard-strip\.mjs'\).*\/\/ LATER-CHANGE:.*\n/gm, '')
  }
  const pairs = TEMPLATE_GUARD_090_PAIRS[rel]
  if (!pairs) return text
  let matched = 0
  for (const [after, , label] of pairs) {
    const n = countOccurrences(text, after)
    assert.ok(n <= 1, `stripTemplateGuard090Later (${rel} :: ${label}): expected <=1 match, found ${n}`)
    if (n === 1) matched += 1
  }
  if (matched === pairs.length) {
    return stripTemplateGuard090(rel, text)
  }
  if (matched === 0) {
    for (const sig of TEMPLATE_GUARD_090_SIGS[rel] ?? []) {
      assert.equal(
        text.includes(sig),
        false,
        `stripTemplateGuard090Later (${rel}): drifted (signature ${JSON.stringify(sig)} present but exact hunks missing)`,
      )
    }
    return text
  }
  assert.equal(
    matched,
    pairs.length,
    `stripTemplateGuard090Later (${rel}): partial match (${matched}/${pairs.length} hunks) — refusing to skip`,
  )
  return text
}

stripTemplateGuard090Later.stripFirst = true

/** Subtract ONLY the exact line-multiplicity delta of Piece 090 hunks from a raw -U0 git diff. */
export function stripTemplateGuard090Diff(rel, source, lines) {
  if (typeof source !== 'string' || !Object.hasOwn(TEMPLATE_GUARD_090_PAIRS, rel)) return lines
  const stripped = stripTemplateGuard090Later(rel, source)
  if (stripped === source) return lines
  const counts = new Map()
  for (const line of source.split('\n')) counts.set(line, (counts.get(line) ?? 0) + 1)
  for (const line of stripped.split('\n')) counts.set(line, (counts.get(line) ?? 0) - 1)
  const out = []
  for (const entry of lines) {
    if (!/^[+-](?![+-])/.test(entry)) { out.push(entry); continue }
    const line = entry.slice(1)
    const amount = counts.get(line) ?? 0
    const direction = entry[0] === '+' ? 1 : -1
    if (amount * direction <= 0) { out.push(entry); continue }
    counts.set(line, amount - direction)
  }
  return out
}
