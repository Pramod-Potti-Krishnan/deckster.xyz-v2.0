// Pure zero-I/O strip for OWNER-G COMP-1 Companion Call Menu (CC-2), In-Call Clickable QuestionCard (CC-3), and /settings/account link.
// Default-OFF flag: NEXT_PUBLIC_STUDIO_VOICE_CALL_CC_ENABLED.
// Restores every modified file byte-for-byte to origin/uat base 2af79b1d072e5ff57aea96dcecdbb1361f7dcbf0.

export const STUDIO_VOICE_CALL_CC_BASE_COMMIT = "2af79b1d072e5ff57aea96dcecdbb1361f7dcbf0"

export const STUDIO_VOICE_CALL_CC_ENV_BLOCK = "# STUDIO COMP-1 COMPANION CALL MENU (CC-2), IN-CALL QUESTION CARD (CC-3) & ACCOUNT COMPANIONS LINK (OWNER-G). Exact \"true\" enables it; default OFF.\n# Off: voice call top bar, controller, question card, and /settings/account redirect behave identically to baseline.\n# On: enables unified \"Change companion\" sheet (companion, voice + sample preview, 4 rooms persisted in localStorage), in-call clickable QuestionCard with short spoken prompt & read-aloud on request, and /settings/account pointer to /settings/profile#companions.\nNEXT_PUBLIC_STUDIO_VOICE_CALL_CC_ENABLED=\"false\"\n"

export const STUDIO_VOICE_CALL_CC_REGISTRY_LINES = [
  "  ...(await import('./studio-voice-call-cc-strip.mjs')).STUDIO_VOICE_CALL_CC_SCOPE_FILES, // LATER-CHANGE: OWNER-G, COMP-1 Companion Call Menu (CC-2), In-Call Clickable QuestionCard (CC-3), and /settings/account link (NEXT_PUBLIC_STUDIO_VOICE_CALL_CC_ENABLED)",
  "  (await import('./studio-voice-call-cc-strip.mjs')).STUDIO_VOICE_CALL_CC_ENV_BLOCK, // LATER-CHANGE: OWNER-G, COMP-1 Companion Call Menu (CC-2), In-Call Clickable QuestionCard (CC-3), and /settings/account link (NEXT_PUBLIC_STUDIO_VOICE_CALL_CC_ENABLED)",
  "  (await import('./studio-voice-call-cc-strip.mjs')).stripStudioVoiceCallCc, // LATER-CHANGE: OWNER-G, COMP-1 Companion Call Menu (CC-2), In-Call Clickable QuestionCard (CC-3), and /settings/account link (NEXT_PUBLIC_STUDIO_VOICE_CALL_CC_ENABLED)"
]

export const STUDIO_VOICE_CALL_CC_SCOPE_FILES = [
  ".env.example",
  "app/(app)/settings/account/page.tsx",
  "app/builder/page.tsx",
  "components/builder/chat/question-card.tsx",
  "components/builder/voice-call/voice-call-stage.tsx",
  "components/builder/voice-call/voice-call.css",
  "hooks/use-studio-voice-call.ts",
  "lib/studio-voice-call-controller.ts",
  "lib/studio-voice-call-cc.ts",
  "lib/studio-voice-call-cc.test.mjs",
  "components/builder/voice-call/companion-call-menu.tsx",
  "components/builder/voice-call/voice-call-question-sheet.tsx",
  "scripts/studio-later-changes.mjs",
  "scripts/studio-voice-call-cc-strip.mjs"
]

const REVERSE_HUNKS = {
  "app/(app)/settings/account/page.tsx": [
    [
      "import Link from \"next/link\"\n",
      ""
    ],
    [
      "import { STUDIO_VOICE_CALL_CC_ENABLED } from \"@/lib/studio-voice-call-cc\"\n",
      ""
    ],
    [
      "  if (!STUDIO_VOICE_CALL_CC_ENABLED) {\n    redirect(\"/settings/profile\")\n  }\n  return (\n    <div className=\"mx-auto max-w-2xl space-y-6 py-8 px-4\">\n      <div>\n        <h1 className=\"text-2xl font-semibold tracking-tight\">Account</h1>\n        <p className=\"mt-1 text-sm text-muted-foreground\">\n          Manage your account profile and companion preferences.\n        </p>\n      </div>\n      <div className=\"divide-y rounded-lg border bg-card text-card-foreground\">\n        <Link\n          href=\"/settings/profile\"\n          className=\"flex items-center justify-between gap-4 px-4 py-3.5 text-sm hover:bg-muted/50 transition-colors\"\n        >\n          <span className=\"font-medium\">Profile &amp; display name</span>\n          <span className=\"text-muted-foreground\">Open Profile →</span>\n        </Link>\n        <Link\n          href=\"/settings/profile#companions\"\n          data-studio-account-companions-link=\"true\"\n          className=\"flex items-center justify-between gap-4 px-4 py-3.5 text-sm hover:bg-muted/50 transition-colors\"\n        >\n          <span className=\"font-medium\">Companions &amp; voice</span>\n          <span className=\"text-muted-foreground\">\n            Manage your companions, voices, and custom presenter settings in Profile →\n          </span>\n        </Link>\n      </div>\n    </div>\n  )",
      "  redirect(\"/settings/profile\")"
    ]
  ],
  "app/builder/page.tsx": [
    [
      "  const voiceCallAnswerSubmitRef = useRef<((text: string, displayText?: string, answerKey?: string) => Promise<boolean>) | null>(null) // VOICE-CALL-CC\n  voiceCallAnswerSubmitRef.current = async (text: string, displayText?: string, answerKey?: string) => { // VOICE-CALL-CC\n    const origin = { ...questionSubmissionScopeRef.current } // VOICE-CALL-CC\n    const isCurrentSubmission = () => ( // VOICE-CALL-CC\n      questionSubmissionScopeRef.current.active && // VOICE-CALL-CC\n      questionSubmissionScopeRef.current.generation === origin.generation && // VOICE-CALL-CC\n      questionSubmissionScopeRef.current.sessionId === origin.sessionId && // VOICE-CALL-CC\n      questionSubmissionScopeRef.current.userId === origin.userId // VOICE-CALL-CC\n    ) // VOICE-CALL-CC\n    if (!origin.active || origin.sessionId !== (currentSessionId || wsSessionId) || !text.trim() || !preflightDirectorTurn('answers')) return false // VOICE-CALL-CC\n    if (answerKey && session.answeredActionsRef.current.has(answerKey)) return true // VOICE-CALL-CC\n    session.markStudioUserIntent() // VOICE-CALL-CC\n    questionSubmissionPendingRef.current = true // VOICE-CALL-CC\n    try { // VOICE-CALL-CC\n      let success = false // VOICE-CALL-CC\n      try { // VOICE-CALL-CC\n        success = await sendMessageWhenConnected(text, undefined, undefined, { // VOICE-CALL-CC\n          displayText, // VOICE-CALL-CC\n          deepResearch: researchEnabled, // VOICE-CALL-CC\n          webSearch: webSearchEnabled, // VOICE-CALL-CC\n          extendedGeneration: extendedGenerationEnabled, // VOICE-CALL-CC\n          useKnowledgeGraph: showKnowledgeGraphToggle && knowledgeGraphEnabled, // VOICE-CALL-CC\n          fileUpload: !!sessionStoreName, // VOICE-CALL-CC\n          storeName: sessionStoreName, // VOICE-CALL-CC\n          ...(deckIdentity ? { deckIdentity } : {}), // VOICE-CALL-CC\n        }, undefined, isCurrentSubmission) // VOICE-CALL-CC\n      } catch (error) { // VOICE-CALL-CC\n        console.warn('Could not send Director answers:', error) // VOICE-CALL-CC\n      } // VOICE-CALL-CC\n      if (!isCurrentSubmission()) return false // VOICE-CALL-CC\n      if (success !== true) { // VOICE-CALL-CC\n        toast({ title: \"Couldn't reach the Director\", description: 'Your answers were not sent. They are still in the question card; check your connection and try again.', variant: 'destructive' }) // VOICE-CALL-CC\n        return false // VOICE-CALL-CC\n      } // VOICE-CALL-CC\n      if (answerKey) session.answeredActionsRef.current.add(answerKey) // VOICE-CALL-CC\n      const echo = displayText || text // VOICE-CALL-CC\n      const ts = Date.now() // VOICE-CALL-CC\n      const mid = `user-qa-${ts}` // VOICE-CALL-CC\n      session.setUserMessages(prev => [...prev, { id: mid, text: echo, timestamp: ts }]) // VOICE-CALL-CC\n      if (currentSessionId && persistence) { // VOICE-CALL-CC\n        persistence.queueMessage({ message_id: mid, session_id: currentSessionId, timestamp: new Date(ts).toISOString(), type: 'chat_message', payload: { text: echo } } as unknown as DirectorMessage, echo) // VOICE-CALL-CC\n      } // VOICE-CALL-CC\n      return true // VOICE-CALL-CC\n    } finally { // VOICE-CALL-CC\n      questionSubmissionPendingRef.current = false // VOICE-CALL-CC\n    } // VOICE-CALL-CC\n  } // VOICE-CALL-CC\n  useEffect(() => { // VOICE-CALL-CC\n    if (!STUDIO_VOICE_CALL_CC_ENABLED || !studioShell) return // VOICE-CALL-CC\n    setVoiceCallAnswerSubmitter((text, displayText, answerKey) => voiceCallAnswerSubmitRef.current ? voiceCallAnswerSubmitRef.current(text, displayText, answerKey) : false) // VOICE-CALL-CC\n    return () => { setVoiceCallAnswerSubmitter(null) } // VOICE-CALL-CC\n  }, [studioShell]) // VOICE-CALL-CC\n",
      ""
    ],
    [
      "import { STUDIO_VOICE_CALL_CC_ENABLED, setVoiceCallAnswerSubmitter } from '@/lib/studio-voice-call-cc' // VOICE-CALL-CC\n",
      ""
    ]
  ],
  "components/builder/chat/question-card.tsx": [
    [
      "  onSubmitAnswers?: (text: string, displayText?: string) => void\n  onInteract?: () => void // VOICE-CALL-CC\n  headerRight?: React.ReactNode // VOICE-CALL-CC\n  secondaryAction?: React.ReactNode // VOICE-CALL-CC\n  hidePrompt?: boolean // VOICE-CALL-CC\n  hideAlternatives?: boolean // VOICE-CALL-CC\n  hintText?: string // VOICE-CALL-CC\n}",
      "  onSubmitAnswers?: (text: string, displayText?: string) => void\n}"
    ],
    [
      "  onSubmitAnswers,\n  onInteract, // VOICE-CALL-CC\n  headerRight, // VOICE-CALL-CC\n  secondaryAction, // VOICE-CALL-CC\n  hidePrompt = false, // VOICE-CALL-CC\n  hideAlternatives = false, // VOICE-CALL-CC\n  hintText, // VOICE-CALL-CC\n}: QuestionCardProps) {",
      "  onSubmitAnswers,\n}: QuestionCardProps) {"
    ],
    [
      "        {studio && structured && questionSet && <span data-studio-director-part=\"count\">{answeredCount} of {questionSet.questions.length} answered</span>}\n        {headerRight ? <div data-studio-director-part=\"header-right\" className=\"ml-auto\">{headerRight}</div> : null}\n      </div>\n      {!hidePrompt && (\n        <p data-studio-director-part=\"prompt\" className=\"text-xs text-gray-700 dark:text-slate-200 mb-2 whitespace-pre-wrap\">\n          {structured ? (questionSet?.intro || \"A few quick questions:\") : promptText}\n        </p>\n      )}\n",
      "        {studio && structured && questionSet && <span data-studio-director-part=\"count\">{answeredCount} of {questionSet.questions.length} answered</span>}\n      </div>\n      <p data-studio-director-part=\"prompt\" className=\"text-xs text-gray-700 dark:text-slate-200 mb-2 whitespace-pre-wrap\">\n        {structured ? (questionSet?.intro || \"A few quick questions:\") : promptText}\n      </p>\n"
    ],
    [
      "                      aria-pressed={studio ? isSelected && !(freeText[q.id] || \"\").trim() : undefined}\n                      onClick={() => {\n                        onInteract?.()\n                        setSelected((prev) => ({",
      "                      aria-pressed={studio ? isSelected && !(freeText[q.id] || \"\").trim() : undefined}\n                      onClick={() =>\n                        setSelected((prev) => ({"
    ],
    [
      "                        }))\n                      }}\n                      className={[",
      "                        }))\n                      }\n                      className={["
    ],
    [
      "                  value={freeText[q.id] || \"\"}\n                  onFocus={() => onInteract?.()}\n                  onChange={(e) => {\n                    onInteract?.()\n                    setFreeText((prev) => ({ ...prev, [q.id]: e.target.value }))\n                  }}\n                  placeholder=\"Or type your own…\"",
      "                  value={freeText[q.id] || \"\"}\n                  onChange={(e) =>\n                    setFreeText((prev) => ({ ...prev, [q.id]: e.target.value }))\n                  }\n                  placeholder=\"Or type your own…\""
    ],
    [
      "          ))}\n          {secondaryAction ? (\n            <div data-studio-director-part=\"submit-row\" className=\"grid grid-cols-2 gap-2\">\n              <Button\n                size=\"sm\"\n                data-studio-director-part=\"send\"\n                onClick={submit}\n                disabled={answeredCount === 0}\n                className=\"text-xs h-auto min-h-9 py-2 max-w-full bg-gray-900 dark:bg-slate-600 hover:bg-gray-800 dark:hover:bg-slate-700\"\n              >\n                {studio ? `Send answers${answeredCount > 0 ? ` (${answeredCount}/${questionSet.questions.length})` : \"\"}` : visibleCount < questionSet.questions.length\n                  ? `Send answers (${answeredCount}/${questionSet.questions.length} — more coming as you answer)`\n                  : `Send answers${answeredCount > 0 ? ` (${answeredCount}/${questionSet.questions.length})` : \"\"}`}\n              </Button>\n              {secondaryAction}\n            </div>\n          ) : (\n            <Button\n              size=\"sm\"\n              data-studio-director-part=\"send\"\n              onClick={submit}\n              disabled={answeredCount === 0}\n              className=\"text-xs h-7 max-w-full bg-gray-900 dark:bg-slate-600 hover:bg-gray-800 dark:hover:bg-slate-700\"\n            >\n              {studio ? `Send answers${answeredCount > 0 ? ` (${answeredCount}/${questionSet.questions.length})` : \"\"}` : visibleCount < questionSet.questions.length\n                ? `Send answers (${answeredCount}/${questionSet.questions.length} — more coming as you answer)`\n                : `Send answers${answeredCount > 0 ? ` (${answeredCount}/${questionSet.questions.length})` : \"\"}`}\n            </Button>\n          )}\n          {studio && (hintText || visibleCount < questionSet.questions.length) && <p data-studio-director-part=\"hint\">{hintText ?? \"More questions appear as you answer. You can send the answers you have.\"}</p>}\n        </div>",
      "          ))}\n          <Button\n            size=\"sm\"\n            data-studio-director-part=\"send\"\n            onClick={submit}\n            disabled={answeredCount === 0}\n            className=\"text-xs h-7 max-w-full bg-gray-900 dark:bg-slate-600 hover:bg-gray-800 dark:hover:bg-slate-700\"\n          >\n            {studio ? `Send answers${answeredCount > 0 ? ` (${answeredCount}/${questionSet.questions.length})` : \"\"}` : visibleCount < questionSet.questions.length\n              ? `Send answers (${answeredCount}/${questionSet.questions.length} — more coming as you answer)`\n              : `Send answers${answeredCount > 0 ? ` (${answeredCount}/${questionSet.questions.length})` : \"\"}`}\n          </Button>\n          {studio && visibleCount < questionSet.questions.length && <p data-studio-director-part=\"hint\">More questions appear as you answer. You can send the answers you have.</p>}\n        </div>"
    ],
    [
      "\n      {!hideAlternatives && actions.length > 0 && (\n        <div data-studio-director-part=\"actions\" className=\"flex flex-wrap gap-1.5\">",
      "\n      {actions.length > 0 && (\n        <div data-studio-director-part=\"actions\" className=\"flex flex-wrap gap-1.5\">"
    ]
  ],
  "components/builder/voice-call/voice-call-stage.tsx": [
    [
      "  VOICE_PHONE_MEDIA, companionName, initialsFor, nextCompanion, portraitUrl, ringLevel, sceneFileFrom, sceneUrl, talkLabel, videoCharacterPx,\n  type VideoFraming, type VoiceAction,",
      "  VOICE_PHONE_MEDIA, companionName, nextCompanion, ringLevel, sceneFileFrom, sceneUrl, talkLabel, videoCharacterPx,\n  type VideoFraming,"
    ],
    [
      "import type { ActiveCallQuestion, VoiceCallRoom } from '@/lib/studio-voice-call-cc' // VOICE-CALL-CC\nimport type { CompanionCallMenuProps } from './companion-call-menu' // VOICE-CALL-CC\nimport type { VoiceCallQuestionSheetProps } from './voice-call-question-sheet' // VOICE-CALL-CC\nconst STUDIO_VOICE_CALL_CC_ENABLED = process.env.NEXT_PUBLIC_STUDIO_VOICE_CALL_CC_ENABLED === 'true' // VOICE-CALL-CC\ntype CcCompanionPlayerProps = FullBleedCompanionPlayerProps & { backgroundRoom?: VoiceCallRoom; darkTheme?: boolean; sheetOpen?: boolean } // VOICE-CALL-CC\nconst CcCompanionPlayer = CompanionPlayer as React.ComponentType<CcCompanionPlayerProps> // VOICE-CALL-CC\nexport interface VoiceCallStageCcProps { // VOICE-CALL-CC\n  room: VoiceCallRoom // VOICE-CALL-CC\n  onSelectRoom: (room: VoiceCallRoom) => void // VOICE-CALL-CC\n  onSelectCompanion: (packId: string) => void // VOICE-CALL-CC\n  voiceId: string // VOICE-CALL-CC\n  onSelectVoice: (voiceId: string) => void // VOICE-CALL-CC\n  question: ActiveCallQuestion | null // VOICE-CALL-CC\n  readingQuestions: boolean // VOICE-CALL-CC\n  onReadQuestionsAloud: () => void // VOICE-CALL-CC\n  onStopReadingQuestions: () => void // VOICE-CALL-CC\n  onSubmitAnswers: (text: string, displayText?: string) => Promise<void> | void // VOICE-CALL-CC\n  onActionClick: (action: VoiceAction, messageId: string, answerKey: string) => Promise<void> | void // VOICE-CALL-CC\n  MenuComponent: React.ComponentType<CompanionCallMenuProps> | null // VOICE-CALL-CC\n  QuestionSheetComponent: React.ComponentType<VoiceCallQuestionSheetProps> | null // VOICE-CALL-CC\n} // VOICE-CALL-CC\n",
      ""
    ],
    [
      "  cc?: VoiceCallStageCcProps // VOICE-CALL-CC\n",
      ""
    ],
    [
      "  // eslint-disable-next-line prefer-rest-params -- keep MY-COMPANIONS signature line intact for forward strip commutativity // VOICE-CALL-CC\n  const { cc } = (arguments[0] ?? {}) as VoiceCallStageProps // VOICE-CALL-CC\n",
      ""
    ],
    [
      "  const [menuOpen, setMenuOpen] = useState(false) // VOICE-CALL-CC\n  const [pillImgFailed, setPillImgFailed] = useState<string | null>(null) // VOICE-CALL-CC\n  const [darkTheme, setDarkTheme] = useState(() => (STUDIO_VOICE_CALL_CC_ENABLED && typeof document !== 'undefined' ? document.documentElement.classList.contains('dark') : false)) // VOICE-CALL-CC\n",
      ""
    ],
    [
      "  useEffect(() => { // VOICE-CALL-CC\n    if (!STUDIO_VOICE_CALL_CC_ENABLED || !live || typeof document === 'undefined') return // VOICE-CALL-CC\n    const syncDark = () => setDarkTheme(document.documentElement.classList.contains('dark')) // VOICE-CALL-CC\n    syncDark() // VOICE-CALL-CC\n    if (typeof MutationObserver === 'undefined') return // VOICE-CALL-CC\n    const obs = new MutationObserver(syncDark) // VOICE-CALL-CC\n    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] }) // VOICE-CALL-CC\n    return () => obs.disconnect() // VOICE-CALL-CC\n  }, [live]) // VOICE-CALL-CC\n\n  useEffect(() => { // VOICE-CALL-CC\n    if (!live) setMenuOpen(false) // VOICE-CALL-CC\n  }, [live]) // VOICE-CALL-CC\n\n",
      ""
    ],
    [
      "  const ccActive = Boolean(STUDIO_VOICE_CALL_CC_ENABLED && cc) // VOICE-CALL-CC\n  const questionOpen = Boolean(ccActive && cc?.question && !menuOpen) // VOICE-CALL-CC\n  const sheetOpen = Boolean(ccActive && (menuOpen || questionOpen)) // VOICE-CALL-CC\n  const ccSheetKind: 'menu' | 'questions' | 'none' = menuOpen ? 'menu' : questionOpen ? 'questions' : 'none' // VOICE-CALL-CC\n",
      ""
    ],
    [
      "      {...(ccActive && cc ? { 'data-voice-cc': 'true', 'data-voice-room': cc.room, 'data-voice-sheet': ccSheetKind } : {}) /* VOICE-CALL-CC */}\n",
      ""
    ],
    [
      "          {ccActive && cc ? (\n            <button\n              type=\"button\"\n              className=\"studio-voice-cc-pill\"\n              data-studio-voice-cc-pill=\"true\"\n              data-open={menuOpen ? 'true' : 'false'}\n              aria-expanded={menuOpen}\n              aria-haspopup=\"dialog\"\n              aria-label={`Companion: ${name}. Change companion, voice, or background`}\n              onClick={() => setMenuOpen(prev => !prev)}\n            >\n              <span className=\"studio-voice-cc-pill-avatar\" aria-hidden=\"true\">\n                {pillImgFailed !== pack ? (\n                  <img src={portraitUrl(pack)} alt=\"\" onError={() => setPillImgFailed(pack)} />\n                ) : (\n                  <span>{initialsFor(name)}</span>\n                )}\n              </span>\n              <span className=\"studio-voice-cc-pill-name\">{name}</span>\n              <ChevronDown aria-hidden=\"true\" className=\"h-3.5 w-3.5\" />\n            </button>\n          ) : null}\n",
      ""
    ],
    [
      "            {!ccActive && choices.length > 1 ? (",
      "            {choices.length > 1 ? ("
    ],
    [
      "            {!ccActive ? (<>\n",
      ""
    ],
    [
      "            </>) : null}\n",
      ""
    ],
    [
      "        {mode === 'video' && !sheetOpen ? (",
      "        {mode === 'video' ? ("
    ],
    [
      "              {ccActive && cc ? (\n                <CcCompanionPlayer pack={pack} scene={snapshot.scene} dance={snapshot.dance} framing={videoFraming} tight={phone} size={videoCharacterPx(height)} maxWidth={stageWidth > 0 ? stageWidth - 16 : undefined} reducedMotion={snapshot.reducedMotion} getLevel={getLevel} {...(STUDIO_VOICE_TIMING_SIGNAL_ENABLED && getTimingSignal ? { getTimingSignal } : {})} {...(fullBleedVideo ? { panelWidth, panelHeight, centerOffsetRatio } : {})} backgroundRoom={cc.room} darkTheme={darkTheme} sheetOpen={sheetOpen} />\n              ) : (\n",
      ""
    ],
    [
      "              <StageCompanionPlayer pack={pack} scene={snapshot.scene} dance={snapshot.dance} framing={videoFraming} tight={phone} size={videoCharacterPx(height)} maxWidth={stageWidth > 0 ? stageWidth - 16 : undefined} reducedMotion={snapshot.reducedMotion} getLevel={getLevel} {...(STUDIO_VOICE_TIMING_SIGNAL_ENABLED && getTimingSignal ? { getTimingSignal } : {}) /* COMP12-VOICE-TIMING-WIRING */} {...(fullBleedVideo ? { panelWidth, panelHeight, centerOffsetRatio } : {}) /* COMP12-VOICE-TIMING-WIRING */} />\n              )}\n",
      "              <StageCompanionPlayer pack={pack} scene={snapshot.scene} dance={snapshot.dance} framing={videoFraming} tight={phone} size={videoCharacterPx(height)} maxWidth={stageWidth > 0 ? stageWidth - 16 : undefined} reducedMotion={snapshot.reducedMotion} getLevel={getLevel} {...(STUDIO_VOICE_TIMING_SIGNAL_ENABLED && getTimingSignal ? { getTimingSignal } : {}) /* COMP12-VOICE-TIMING-WIRING */} {...(fullBleedVideo ? { panelWidth, panelHeight, centerOffsetRatio } : {}) /* COMP12-VOICE-TIMING-WIRING */} />\n"
    ],
    [
      "              <CompanionPlayer pack={pack} scene={snapshot.scene} dance={snapshot.dance} framing={videoFraming} tight={phone} size={videoCharacterPx(height)} maxWidth={stageWidth > 0 ? stageWidth - 16 : undefined} reducedMotion={snapshot.reducedMotion} getLevel={getLevel} />\n              )}\n",
      "              <CompanionPlayer pack={pack} scene={snapshot.scene} dance={snapshot.dance} framing={videoFraming} tight={phone} size={videoCharacterPx(height)} maxWidth={stageWidth > 0 ? stageWidth - 16 : undefined} reducedMotion={snapshot.reducedMotion} getLevel={getLevel} />\n"
    ],
    [
      "        {!sheetOpen ? (\n        <div className=\"studio-voice-lines\">",
      "        <div className=\"studio-voice-lines\">"
    ],
    [
      "        ) : questionOpen && snapshot.caption ? (\n        <div className=\"studio-voice-cc-question-caption\">\n          <p className=\"studio-voice-caption\" data-studio-voice-caption=\"line\" aria-live=\"off\">{snapshot.caption}</p>\n        </div>\n        ) : null}\n        {!sheetOpen ? (\n",
      ""
    ],
    [
      "        ) : null}\n        {ccActive && cc && menuOpen && cc.MenuComponent ? (\n          <cc.MenuComponent\n            open={menuOpen}\n            pack={pack}\n            choices={choices}\n            names={names}\n            voiceId={cc.voiceId}\n            room={cc.room}\n            darkTheme={darkTheme}\n            onSelectCompanion={cc.onSelectCompanion}\n            onSelectVoice={cc.onSelectVoice}\n            onSelectRoom={cc.onSelectRoom}\n            onClose={() => setMenuOpen(false)}\n          />\n        ) : null}\n        {ccActive && cc && questionOpen && cc.question && cc.QuestionSheetComponent ? (\n          <cc.QuestionSheetComponent\n            question={cc.question}\n            readingAloud={cc.readingQuestions}\n            holding={snapshot.holding}\n            latched={snapshot.latched}\n            muted={muted}\n            canTalk={controls.talk}\n            onReadAloud={cc.onReadQuestionsAloud}\n            onStopReading={cc.onStopReadingQuestions}\n            onInterruptReading={cc.onStopReadingQuestions}\n            onSubmitAnswers={cc.onSubmitAnswers}\n            onActionClick={cc.onActionClick}\n            onTalkPress={onTalkPress}\n            onTalkRelease={onTalkRelease}\n          />\n        ) : null}\n",
      ""
    ],
    [
      "      {!sheetOpen ? <Transcript snapshot={snapshot} name={name} collapsed={collapsed} onToggle={() => setCollapsed(value => !value)} /> : null}",
      "      <Transcript snapshot={snapshot} name={name} collapsed={collapsed} onToggle={() => setCollapsed(value => !value)} />"
    ]
  ],
  "components/builder/voice-call/voice-call.css": [
    [
      "\n\n/* VOICE-CALL-CC (NEXT_PUBLIC_STUDIO_VOICE_CALL_CC_ENABLED): CC-2 unified companion call menu & CC-3 in-call clickable QuestionCard sheet, >=4.5:1 light & dark contrast */\n[data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-top { justify-content: flex-start; gap: 8px; padding: 12px 14px; }\n[data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-tools { margin-left: auto; gap: 8px; }\n[data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-pill { display: inline-flex; align-items: center; gap: 7px; height: 36px; padding: 3px 12px 3px 4px; border-radius: 9999px; border: 1.5px solid color-mix(in srgb, var(--ss-line, #cbd5e1) 90%, transparent); background: color-mix(in srgb, var(--ss-panel, #ffffff) 94%, transparent); color: var(--ss-text, #0f172a); font-size: 13.5px; font-weight: 600; cursor: pointer; box-shadow: 0 2px 10px rgb(15 23 42 / 0.12); max-width: 170px; min-width: 0; }\n[data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-pill[data-open=\"true\"] { border-color: #6d4aff; box-shadow: 0 0 0 2px rgb(109 74 255 / 0.18), 0 2px 10px rgb(15 23 42 / 0.14); }\n[data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-pill-avatar { width: 26px; height: 26px; border-radius: 9999px; overflow: hidden; flex: 0 0 auto; display: inline-flex; align-items: center; justify-content: center; background: #ede9fe; color: #4c1d95; font-size: 11px; font-weight: 700; }\n[data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-pill-avatar img { width: 100%; height: 100%; object-fit: contain; display: block; }\n[data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-pill-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }\n[data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-end { background: #c92a37; color: #ffffff; border-color: transparent; }\n[data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-end:hover:not(:disabled) { background: #b0222e; color: #ffffff; }\n[data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-figure { transition: height 220ms ease, transform 220ms ease; }\n[data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"][data-voice-sheet=\"menu\"] .studio-voice-figure { bottom: auto; height: 47%; padding-bottom: 0; align-items: flex-end; }\n[data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"][data-voice-sheet=\"questions\"] .studio-voice-figure { bottom: auto; height: 46%; padding-bottom: 0; align-items: flex-end; }\n[data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"][data-voice-sheet=\"menu\"] .studio-voice-actor, [data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"][data-voice-sheet=\"questions\"] .studio-voice-actor { transform: scale(0.92); transform-origin: center top; transition: transform 220ms ease; }\n[data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-backdrop { position: absolute; inset: 0; z-index: 5; background: transparent; border: 0; padding: 0; cursor: default; }\n[data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-sheet { position: absolute; left: 0; right: 0; bottom: 0; z-index: 6; border-radius: 20px 20px 0 0; background: #ffffff; color: #111827; border-top: 1px solid #e5e7eb; box-shadow: 0 -10px 30px rgb(15 23 42 / 0.18); padding: 16px 16px 14px; max-height: 58%; overflow-y: auto; overscroll-behavior: contain; }\n[data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-sheet-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; }\n[data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-sheet-title { margin: 0; font-size: 16px; font-weight: 700; line-height: 1.25; color: #111827; }\n[data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-close { display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px; border-radius: 9999px; border: 0; background: transparent; color: #374151; cursor: pointer; }\n[data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-close:hover { background: #f3f4f6; }\n[data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-companions { display: grid; grid-template-columns: repeat(auto-fit, minmax(64px, 1fr)); gap: 10px; margin-bottom: 14px; }\n[data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-companion-btn { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 2px; border: 0; background: transparent; color: #111827; cursor: pointer; }\n[data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-avatar-ring { width: 58px; height: 58px; border-radius: 9999px; overflow: hidden; display: inline-flex; align-items: center; justify-content: center; border: 2px solid transparent; background: #ede9fe; transition: border-color 140ms ease; }\n[data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-companion-btn[data-active=\"true\"] .studio-voice-cc-avatar-ring { border-color: #6d4aff; box-shadow: 0 0 0 2px rgb(109 74 255 / 0.16); }\n[data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-avatar-img { width: 100%; height: 100%; object-fit: contain; display: block; }\n[data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-avatar-fallback { font-size: 14px; font-weight: 700; color: #4c1d95; }\n[data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-companion-label { font-size: 13px; font-weight: 500; color: #1f2937; max-width: 78px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }\n[data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-companion-btn[data-active=\"true\"] .studio-voice-cc-companion-label { font-weight: 700; color: #111827; }\n[data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-section { margin-bottom: 12px; }\n[data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-section-label { margin: 0 0 8px; font-size: 12.5px; font-weight: 600; color: #4b5563; }\n[data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-voices { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }\n[data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-voice-card { display: flex; align-items: center; gap: 8px; padding: 8px 9px; border-radius: 12px; border: 1.5px solid #e5e7eb; background: #ffffff; color: #111827; cursor: pointer; min-width: 0; }\n[data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-voice-card[data-active=\"true\"] { border-color: #6d4aff; background: #faf8ff; }\n[data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-voice-play { width: 28px; height: 28px; border-radius: 9999px; border: 0; flex: 0 0 auto; display: inline-flex; align-items: center; justify-content: center; background: #ede9fe; color: #4c1d95; cursor: pointer; }\n[data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-voice-play:hover { background: #ddd6fe; }\n[data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-voice-meta { display: flex; flex-direction: column; min-width: 0; flex: 1 1 auto; }\n[data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-voice-name { font-size: 13px; font-weight: 700; line-height: 1.2; color: #111827; }\n[data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-voice-trait { font-size: 11.5px; line-height: 1.2; color: #4b5563; }\n[data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-voice-check { flex: 0 0 auto; color: #4c1d95; }\n[data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-rooms { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }\n[data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-room-btn { display: flex; flex-direction: column; align-items: center; gap: 5px; padding: 0; border: 0; background: transparent; color: #1f2937; cursor: pointer; }\n[data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-room-frame { width: 100%; aspect-ratio: 120 / 68; border-radius: 10px; overflow: hidden; border: 2px solid #e5e7eb; display: block; }\n[data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-room-btn[data-active=\"true\"] .studio-voice-cc-room-frame { border-color: #6d4aff; box-shadow: 0 0 0 1px #6d4aff; }\n[data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-room-svg { width: 100%; height: 100%; display: block; }\n[data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-room-label { font-size: 12.5px; font-weight: 500; color: #374151; }\n[data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-room-btn[data-active=\"true\"] .studio-voice-cc-room-label { font-weight: 700; color: #111827; }\n[data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-footer { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding-top: 8px; border-top: 1px solid #f1f5f9; font-size: 12px; }\n[data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-footer-note { color: #4b5563; }\n[data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-footer-link { color: #4c1d95; font-weight: 700; text-decoration: none; white-space: nowrap; }\n[data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-footer-link:hover { text-decoration: underline; }\n[data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-question-caption { position: absolute; left: 16px; right: 16px; bottom: 58.5%; z-index: 4; display: flex; justify-content: center; pointer-events: none; }\n[data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-question-caption p { margin: 0; padding: 7px 16px; border-radius: 9999px; background: color-mix(in srgb, #ffffff 95%, transparent); color: #111827; font-size: 13.5px; font-weight: 600; box-shadow: 0 4px 16px rgb(15 23 42 / 0.14); border: 1px solid #e5e7eb; }\n[data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-questions { padding: 14px 16px 14px; }\n[data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-questions [data-studio-director-ask] { border: 0; background: transparent; padding: 0; }\n[data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-read-btn { display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 12px; border-radius: 9999px; border: 1px solid #d1d5db; background: #ffffff; color: #111827; font-size: 12.5px; font-weight: 600; cursor: pointer; }\n[data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-read-btn[aria-pressed=\"true\"] { border-color: #6d4aff; background: #ede9fe; color: #4c1d95; }\n[data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-talk-inline { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 36px; padding: 6px 12px; border-radius: 8px; border: 1px solid #d1d5db; background: #ffffff; color: #111827; font-size: 12.5px; font-weight: 600; cursor: pointer; touch-action: none; user-select: none; -webkit-user-select: none; }\n[data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-talk-inline[data-holding=\"true\"], [data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-talk-inline[data-latched=\"true\"] { background: #6d4aff; color: #ffffff; border-color: #6d4aff; }\n.dark [data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-pill { background: color-mix(in srgb, #141c24 92%, #020617); color: #f8fafc; border-color: rgb(255 255 255 / 0.22); }\n.dark [data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-pill[data-open=\"true\"] { border-color: #8b6eff; }\n.dark [data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-end { background: #dc2626; color: #ffffff; border-color: transparent; }\n.dark [data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-sheet { background: #141c24; color: #f8fafc; border-top-color: #263240; box-shadow: 0 -10px 32px rgb(0 0 0 / 0.55); }\n.dark [data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-sheet-title, .dark [data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-companion-label, .dark [data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-voice-name, .dark [data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-room-label { color: #f8fafc; }\n.dark [data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-close { color: #e2e8f0; }\n.dark [data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-close:hover { background: #1f2a36; }\n.dark [data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-section-label, .dark [data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-voice-trait, .dark [data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-footer-note { color: #cbd5e1; }\n.dark [data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-voice-card { background: #1a242f; border-color: #2f3e4f; color: #f8fafc; }\n.dark [data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-voice-card[data-active=\"true\"] { border-color: #8b6eff; background: #21223d; }\n.dark [data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-voice-play { background: #273244; color: #f8fafc; }\n.dark [data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-voice-check, .dark [data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-footer-link { color: #c4b5fd; }\n.dark [data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-room-frame { border-color: #2f3e4f; }\n.dark [data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-room-btn[data-active=\"true\"] .studio-voice-cc-room-frame { border-color: #8b6eff; }\n.dark [data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-footer { border-top-color: #263240; }\n.dark [data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-question-caption p { background: color-mix(in srgb, #141c24 94%, #020617); color: #f8fafc; border-color: #2f3e4f; }\n.dark [data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-read-btn, .dark [data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-talk-inline { background: #1a242f; color: #f8fafc; border-color: #3b4c61; }\n.dark [data-studio-voice-call=\"stage\"][data-voice-cc=\"true\"] .studio-voice-cc-read-btn[aria-pressed=\"true\"] { background: #2e2459; border-color: #8b6eff; color: #f8fafc; }\n",
      ""
    ]
  ],
  "hooks/use-studio-voice-call.ts": [
    [
      "import { STUDIO_VOICE_CALL_CC_ENABLED, getVoiceCallAnswerSubmitter, readVoiceCallRoom, writeVoiceCallRoom, type VoiceCallRoom } from '@/lib/studio-voice-call-cc' // VOICE-CALL-CC\nimport type { CompanionCallMenuProps } from '@/components/builder/voice-call/companion-call-menu' // VOICE-CALL-CC\nimport type { VoiceCallQuestionSheetProps } from '@/components/builder/voice-call/voice-call-question-sheet' // VOICE-CALL-CC\n",
      ""
    ],
    [
      "  const [ccRoom, setCcRoom] = useState<VoiceCallRoom>(() => (STUDIO_VOICE_CALL_CC_ENABLED ? readVoiceCallRoom(deviceStorage()) : 'studio')) // VOICE-CALL-CC\n  const [ccComponents, setCcComponents] = useState<{ Menu: ComponentType<CompanionCallMenuProps>; QuestionSheet: ComponentType<VoiceCallQuestionSheetProps> } | null>(null) // VOICE-CALL-CC\n  const ccActiveCompanionEntry = STUDIO_VOICE_CALL_CC_ENABLED ? mine.find(entry => entry.id === companion) : undefined // VOICE-CALL-CC\n  const ccResolvedVoiceId = STUDIO_VOICE_CALL_CC_ENABLED ? (resolvedVoiceId ?? resolveCompanionVoiceId({ enabled: true, companionId: companion, companionPresenterProfile: readCompanionPresenterProfile(ccActiveCompanionEntry), userPickedVoiceId: voiceOverrides[companion] ?? readStoredCompanionVoice(deviceStorage(), companion) })) : undefined // VOICE-CALL-CC\n  if (STUDIO_VOICE_CALL_CC_ENABLED) voiceIdRef.current = ccResolvedVoiceId // VOICE-CALL-CC\n  const onSelectRoom = (nextRoom: VoiceCallRoom) => { if (!STUDIO_VOICE_CALL_CC_ENABLED) return; writeVoiceCallRoom(deviceStorage(), nextRoom); setCcRoom(nextRoom) } // VOICE-CALL-CC\n  const onSelectCompanion = (nextPack: string) => { if (!STUDIO_VOICE_CALL_CC_ENABLED || !choices.includes(nextPack)) return; writeCompanionChoice(deviceStorage(), nextPack, STUDIO_VOICE_COMPANION); rememberMyCompanion(deviceStorage(), COMPANION_STORAGE_KEY, nextPack, mine); setCompanion(nextPack) } // VOICE-CALL-CC\n",
      ""
    ],
    [
      "      if (STUDIO_VOICE_CALL_CC_ENABLED && !STUDIO_VOICE_PRESENTER_PROFILE_ENABLED) made.setVoiceIdProvider?.(() => voiceIdRef.current) // VOICE-CALL-CC\n",
      ""
    ],
    [
      "  useEffect(() => { // VOICE-CALL-CC\n    if (!enabled || !STUDIO_VOICE_CALL_CC_ENABLED) return // VOICE-CALL-CC\n    let cancelled = false // VOICE-CALL-CC\n    void Promise.all([import('@/components/builder/voice-call/companion-call-menu'), import('@/components/builder/voice-call/voice-call-question-sheet')]).then(([menuMod, questionMod]) => { // VOICE-CALL-CC\n      if (!cancelled) setCcComponents({ Menu: menuMod.CompanionCallMenu, QuestionSheet: questionMod.VoiceCallQuestionSheet }) // VOICE-CALL-CC\n    }) // VOICE-CALL-CC\n    return () => { cancelled = true; setCcComponents(null) } // VOICE-CALL-CC\n  }, [enabled]) // VOICE-CALL-CC\n  useEffect(() => { // VOICE-CALL-CC\n    if (!enabled || !STUDIO_VOICE_CALL_CC_ENABLED) return // VOICE-CALL-CC\n    setVoiceStageProfileBinding(null) // VOICE-CALL-CC\n  }, [enabled, companion, resolvedVoiceId]) // VOICE-CALL-CC\n",
      ""
    ],
    [
      "        ...(STUDIO_VOICE_CALL_CC_ENABLED ? { cc: { room: ccRoom, onSelectRoom, onSelectCompanion, voiceId: ccResolvedVoiceId ?? 'ava', onSelectVoice: (nextVoice: string) => { if (!isValidStockVoiceId(nextVoice)) return; writeStoredCompanionVoice(deviceStorage(), companion, nextVoice); voiceIdRef.current = nextVoice; setVoiceOverrides(prev => ({ ...prev, [companion]: nextVoice })) }, question: snapshot.activeQuestion ?? null, readingQuestions: Boolean(snapshot.readingQuestions), onReadQuestionsAloud: () => controller.readQuestionSetAloud(), onStopReadingQuestions: () => controller.stopReadingQuestions(), onSubmitAnswers: async (text: string, displayText?: string) => { const submitter = getVoiceCallAnswerSubmitter(); const activeQ = controller.getSnapshot().activeQuestion; controller.stopReadingQuestions(); if (submitter) { const result = await submitter(text, displayText, activeQ?.answerKey); if (result !== false) controller.dismissActiveQuestion() } else { await live.current.sendTurn(text); controller.dismissActiveQuestion() } }, onActionClick: async (action: VoiceAction, messageId: string, answerKey: string) => { controller.stopReadingQuestions(); await live.current.sendAction(action, messageId, answerKey); controller.dismissActiveQuestion() }, MenuComponent: ccComponents?.Menu ?? null, QuestionSheetComponent: ccComponents?.QuestionSheet ?? null } } : {}), // VOICE-CALL-CC\n",
      ""
    ]
  ],
  "lib/studio-voice-call-controller.ts": [
    [
      "import { QUESTION_CARD_SHORT_PROMPT, STUDIO_VOICE_CALL_CC_ENABLED, extractQuestionSetFromFrame, formatQuestionSetForSpeech, isReadQuestionsAloudCommand, type ActiveCallQuestion } from '@/lib/studio-voice-call-cc' // VOICE-CALL-CC\n",
      ""
    ],
    [
      "  play(audio: Blob, hooks: { onStart(): void; onEnd(): void; onError(): void; text?: string }): void",
      "  play(audio: Blob, hooks: { onStart(): void; onEnd(): void; onError(): void }): void"
    ],
    [
      "  /** Optional lip-sync pre-warm hook (CA2-327): notified non-blockingly when a spoken sentence Blob resolves. */ // VOICE-CALL-CC\n  prepareSpeech?: (blob: Blob, text: string) => void | Promise<void> // VOICE-CALL-CC\n",
      ""
    ],
    [
      "  activeQuestion?: ActiveCallQuestion | null // VOICE-CALL-CC\n  readingQuestions?: boolean // VOICE-CALL-CC\n",
      ""
    ],
    [
      "  private activeQuestion: ActiveCallQuestion | null = null // VOICE-CALL-CC\n  private readingQuestions = false // VOICE-CALL-CC\n",
      ""
    ],
    [
      "  /** CC-2: Allow voice selection to work standalone when STUDIO_VOICE_CALL_CC_ENABLED is on without STUDIO_VOICE_PRESENTER_PROFILE_ENABLED. */ // VOICE-CALL-CC\n  setVoiceIdProvider(fn: (() => string | undefined) | undefined): void { if (STUDIO_VOICE_CALL_CC_ENABLED) (this as unknown as { getVoiceId?: () => string | undefined }).getVoiceId = fn } // VOICE-CALL-CC\n\n",
      ""
    ],
    [
      "      ...(STUDIO_VOICE_CALL_CC_ENABLED ? { activeQuestion: this.activeQuestion, readingQuestions: this.readingQuestions } : {}), // VOICE-CALL-CC\n",
      ""
    ],
    [
      "    this.activeQuestion = null // VOICE-CALL-CC\n    this.readingQuestions = false // VOICE-CALL-CC\n",
      ""
    ],
    [
      "    this.activeQuestion = null // VOICE-CALL-CC\n    this.readingQuestions = false // VOICE-CALL-CC\n",
      ""
    ],
    [
      "    if (STUDIO_VOICE_CALL_CC_ENABLED) this.readingQuestions = false // VOICE-CALL-CC\n",
      ""
    ],
    [
      "  /** CC-3: Read the currently open question set aloud on explicit request (never sends a chat message). */ // VOICE-CALL-CC\n  readQuestionSetAloud(text?: string): void { // VOICE-CALL-CC\n    if (!STUDIO_VOICE_CALL_CC_ENABLED || !this.active || this.disposed || this.speechOff) return // VOICE-CALL-CC\n    const spoken = (typeof text === 'string' && text.trim()) ? text.trim() : (this.activeQuestion ? formatQuestionSetForSpeech(this.activeQuestion.questionSet) : '') // VOICE-CALL-CC\n    const sentences = spoken ? splitSentences(cleanForSpeech(spoken)) : [] // VOICE-CALL-CC\n    if (!sentences.length) return // VOICE-CALL-CC\n    this.stopSpeech() // VOICE-CALL-CC\n    this.readingQuestions = true // VOICE-CALL-CC\n    this.quietSince = this.env.now() // VOICE-CALL-CC\n    const turn = this.openSpeechTurn() // VOICE-CALL-CC\n    this.replyLeadUntil = this.env.now() // VOICE-CALL-CC\n    for (const sentence of sentences) this.enqueue(sentence, 'reply', turn, true) // VOICE-CALL-CC\n    this.dispatch({ type: 'reply_done', turn }) // VOICE-CALL-CC\n    this.pump() // VOICE-CALL-CC\n    this.emit() // VOICE-CALL-CC\n  } // VOICE-CALL-CC\n\n  /** CC-3: Interrupt read-aloud speech cleanly when the user clicks an option, types, or presses Stop reading. */ // VOICE-CALL-CC\n  stopReadingQuestions(): void { // VOICE-CALL-CC\n    if (!STUDIO_VOICE_CALL_CC_ENABLED || !this.active) return // VOICE-CALL-CC\n    if (!this.readingQuestions && !this.speakingNow && !this.playing && !this.queue.length) return // VOICE-CALL-CC\n    this.readingQuestions = false // VOICE-CALL-CC\n    this.stopSpeech() // VOICE-CALL-CC\n    if (this.cs.phase === 'speaking' || (this.cs.phase === 'thinking' && !this.awaiting)) this.dispatch({ type: 'skip' }) // VOICE-CALL-CC\n    if (this.activeQuestion) this.caption = QUESTION_CARD_SHORT_PROMPT // VOICE-CALL-CC\n    this.emit() // VOICE-CALL-CC\n  } // VOICE-CALL-CC\n\n  /** CC-3: Close the in-call question sheet after the user submits answers from the card. */ // VOICE-CALL-CC\n  dismissActiveQuestion(): void { // VOICE-CALL-CC\n    if (!STUDIO_VOICE_CALL_CC_ENABLED) return // VOICE-CALL-CC\n    if (!this.activeQuestion && !this.readingQuestions) return // VOICE-CALL-CC\n    this.activeQuestion = null // VOICE-CALL-CC\n    this.openAction = null // VOICE-CALL-CC\n    if (this.readingQuestions) { // VOICE-CALL-CC\n      this.readingQuestions = false // VOICE-CALL-CC\n      this.stopSpeech() // VOICE-CALL-CC\n      if (this.cs.phase === 'speaking') this.dispatch({ type: 'skip' }) // VOICE-CALL-CC\n    } // VOICE-CALL-CC\n    this.emit() // VOICE-CALL-CC\n  } // VOICE-CALL-CC\n\n",
      ""
    ],
    [
      "    if (STUDIO_VOICE_CALL_CC_ENABLED && this.activeQuestion && isReadQuestionsAloudCommand(text)) { // VOICE-CALL-CC\n      this.awaiting = null // VOICE-CALL-CC\n      this.dispatch({ type: 'reply_done', turn }) // VOICE-CALL-CC\n      this.dispatch({ type: 'audio_drained', turn }) // VOICE-CALL-CC\n      this.readQuestionSetAloud() // VOICE-CALL-CC\n      return // VOICE-CALL-CC\n    } // VOICE-CALL-CC\n",
      ""
    ],
    [
      "    if (STUDIO_VOICE_CALL_CC_ENABLED && closesOpenAction(frame)) { this.activeQuestion = null; this.readingQuestions = false } // VOICE-CALL-CC\n    if (STUDIO_VOICE_CALL_CC_ENABLED) { const q = extractQuestionSetFromFrame(frame, askAnswerKey); if (q) { this.activeQuestion = q; this.readingQuestions = false } } // VOICE-CALL-CC\n",
      ""
    ],
    [
      "    if (STUDIO_VOICE_CALL_CC_ENABLED && this.activeQuestion && typeof frame === 'object' && frame !== null && (frame as { message_id?: unknown }).message_id === this.activeQuestion.messageId) { // VOICE-CALL-CC\n      this.speakCcQuestionPrompt(awaiting) // VOICE-CALL-CC\n      return // VOICE-CALL-CC\n    } // VOICE-CALL-CC\n",
      ""
    ],
    [
      "  private speakCcQuestionPrompt(awaiting: Awaiting | null): void { // VOICE-CALL-CC\n    const sentences = splitSentences(cleanForSpeech(QUESTION_CARD_SHORT_PROMPT)) // VOICE-CALL-CC\n    this.showCaption(QUESTION_CARD_SHORT_PROMPT) // VOICE-CALL-CC\n    if (awaiting && (!sentences.length || this.speechOff)) { // VOICE-CALL-CC\n      this.awaiting = null // VOICE-CALL-CC\n      this.dispatch({ type: 'reply_done', turn: this.cs.turn }) // VOICE-CALL-CC\n      this.dispatch({ type: 'audio_drained', turn: this.cs.turn }) // VOICE-CALL-CC\n      return // VOICE-CALL-CC\n    } // VOICE-CALL-CC\n    if (!sentences.length || this.speechOff) return // VOICE-CALL-CC\n    const turn = this.openSpeechTurn() // VOICE-CALL-CC\n    this.replyLeadUntil = this.env.now() + REPLY_LEAD_MS // VOICE-CALL-CC\n    for (const sentence of sentences) this.enqueue(sentence, 'reply', turn, true) // VOICE-CALL-CC\n    this.awaiting = null // VOICE-CALL-CC\n    this.dispatch({ type: 'reply_done', turn }) // VOICE-CALL-CC\n    this.pump() // VOICE-CALL-CC\n  } // VOICE-CALL-CC\n\n",
      ""
    ],
    [
      "    if (this.env.prepareSpeech) { // VOICE-CALL-CC\n      void audio.then(blob => { // VOICE-CALL-CC\n        if (!blob) return // VOICE-CALL-CC\n        try { void Promise.resolve(this.env.prepareSpeech?.(blob, text)).catch(() => {}) } catch {} // VOICE-CALL-CC\n      }) // VOICE-CALL-CC\n    } // VOICE-CALL-CC\n",
      ""
    ],
    [
      "        text: item.text, // VOICE-CALL-CC\n",
      ""
    ],
    [
      "    if (STUDIO_VOICE_CALL_CC_ENABLED && this.readingQuestions) { this.readingQuestions = false; if (this.activeQuestion) this.caption = QUESTION_CARD_SHORT_PROMPT } // VOICE-CALL-CC\n",
      ""
    ],
    [
      "    if (STUDIO_VOICE_CALL_CC_ENABLED && this.activeQuestion && !this.speakingNow && !this.playing && now >= this.captionUntil) this.captionUntil = now + CAPTION_HOLD_MS // VOICE-CALL-CC\n",
      ""
    ]
  ]
}

function replaceOnce(text, from, to) {
  const at = text.indexOf(from)
  return at === -1 ? text : text.slice(0, at) + to + text.slice(at + from.length)
}

export function stripStudioVoiceCallCc(rel, text) {
  if (typeof text !== 'string') return text
  if (rel === 'scripts/studio-later-changes.mjs') {
    let out = text
    for (const line of STUDIO_VOICE_CALL_CC_REGISTRY_LINES) {
      out = replaceOnce(out, line + '\n', '')
      out = replaceOnce(out, line, '')
    }
    return out
  }
  if (rel === '.env.example') {
    let out = replaceOnce(text, '\n' + STUDIO_VOICE_CALL_CC_ENV_BLOCK, '')
    out = replaceOnce(out, STUDIO_VOICE_CALL_CC_ENV_BLOCK + '\n', '')
    out = replaceOnce(out, STUDIO_VOICE_CALL_CC_ENV_BLOCK, '')
    return out
  }
  const hunks = REVERSE_HUNKS[rel]
  if (!hunks) return text
  let out = text
  for (const [now, prev] of hunks) {
    out = replaceOnce(out, now, prev)
  }
  return out
}
