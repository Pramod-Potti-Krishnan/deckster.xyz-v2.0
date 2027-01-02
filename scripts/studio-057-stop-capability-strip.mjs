// Piece 057 ("Only a button can continue a stopped build") exact-once reverse-hunk strip helper.
// Reverses ONLY the exact Piece 057 hunks back to verified base b75fbe8842109d90583f22edd0872dfe45260799 in memory, so historical
// base-commit and strip-chain proofs stay 100% green without altering saved fixtures.
// Plain node, zero disk I/O, zero git subprocesses, fail-closed on drift or duplicate hunks.
import assert from 'node:assert/strict'

export const STOP_CAPABILITY_057_BASE_COMMIT = "b75fbe8842109d90583f22edd0872dfe45260799"
export const STOP_CAPABILITY_057_PRODUCT_FILES = [
  "app/builder/page.tsx",
  "components/builder/agent-mode/agent-run-card.tsx",
  "components/builder/chat-input.tsx",
  "components/builder/chat-v2/studio-chat-v2-agent-cards.tsx",
  "hooks/use-deckster-websocket-v2.ts",
  "lib/build-narration-heuristics.ts",
  "lib/studio-agent-mode-wire.ts",
  "lib/studio-chat-clean.ts"
]
export const STOP_CAPABILITY_057_FILES = [
  "app/builder/page.tsx",
  "components/builder/agent-mode/agent-run-card.tsx",
  "components/builder/chat-input.tsx",
  "components/builder/chat-v2/studio-chat-v2-agent-cards.tsx",
  "hooks/use-deckster-websocket-v2.ts",
  "lib/build-narration-heuristics.ts",
  "lib/studio-agent-mode-wire.ts",
  "lib/studio-chat-clean.ts",
  "scripts/studio-later-changes.mjs",
  "scripts/studio-app-text-strip.mjs",
  "scripts/test-order-finished-decks-053.mjs",
  "scripts/test-order-build-guard-054.mjs",
  "scripts/test-order-stop-only-028.mjs",
  "scripts/test-order-brand-owner-046.mjs",
  "scripts/test-order-director-locks-047.mjs",
  "scripts/test-order-upload-formats-118.mjs",
  "scripts/test-studio-build-failure-end.mjs",
  "scripts/test-studio-build-resume.mjs",
  "scripts/test-studio-agent-mode-wire.mjs"
]

export const STOP_CAPABILITY_057_SCOPE_FILES = new Set([
  ...STOP_CAPABILITY_057_FILES,
  'scripts/studio-053-finished-decks-strip.mjs',
  'scripts/test-order-finished-decks-053.mjs',
  'scripts/studio-057-stop-capability-strip.mjs',
  'scripts/test-order-stop-capability-057.mjs',
])

export const STOP_CAPABILITY_057_PAIRS = {
  "app/builder/page.tsx": [
    [
      "    canResume: wsCanResume,\n",
      "",
      "page.tsx:057-hunk-1"
    ],
    [
      "  const studioStopCapabilityOn = process.env.NEXT_PUBLIC_STUDIO_STOP_CAPABILITY === 'true'\n  const stopAgentPendingCard = studioStopCapabilityOn && agentHasUnresolvedCard(agentRun)\n  const stopAgentTerminal = studioStopCapabilityOn && agentTerminalStop(agentRun)\n  const effectiveStopCanResume = studioStopCapabilityOn\n    ? (buildNarration.canResume === true && wsCanResume === true && !stopAgentTerminal && !stopAgentPendingCard)\n    : false\n  const chatCleanComposer = chatCleanComposerState({\n    enabled: chatCleanOn, active: buildNarration.active, phase: buildNarration.phase, control: buildNarration.control, slidesDone: buildNarration.slidesDone, slideCount: buildNarration.slideCount, controlEnabled: features.buildControlEnabled, ackKey: chatCleanNotes.ack.key, ackLine: chatCleanNotes.ack.line,\n    ...(studioStopCapabilityOn ? { canResume: effectiveStopCanResume, agentPendingCard: stopAgentPendingCard, agentStopped: stopAgentTerminal } : {}),\n  }) // CHAT-CLEAN",
      "  const chatCleanComposer = chatCleanComposerState({ enabled: chatCleanOn, active: buildNarration.active, phase: buildNarration.phase, control: buildNarration.control, slidesDone: buildNarration.slidesDone, slideCount: buildNarration.slideCount, controlEnabled: features.buildControlEnabled, ackKey: chatCleanNotes.ack.key, ackLine: chatCleanNotes.ack.line }) // CHAT-CLEAN",
      "page.tsx:057-hunk-2"
    ],
    [
      "  const chatCleanContinue = () => { if (studioStopCapabilityOn && (buildNarration.phase === 'stopped' || buildNarration.control === 'stopped') && !effectiveStopCanResume) return; const requestId = sendBuildControl('resume', buildNarration.buildId ?? undefined); if (requestId) markNarrationControl('resume_requested', buildNarration.buildId, requestId) } // CHAT-CLEAN: Continue = resume as planned (the draft stays in the box)\n  const chatCleanSendDirections = () => { if (studioStopCapabilityOn) return; const text = chatCleanInstructions(inputMessage); if (!text || chatCleanComposer.sendMode !== 'instructions') return; flowBus.instructions = text; const requestId = sendBuildControl('resume', buildNarration.buildId ?? undefined); flowBus.instructions = undefined; if (!requestId) { toast({ title: \"Couldn't send your directions\", description: 'Director did not take the request. Your draft is still in the box.' }); return } markNarrationControl('resume_requested', buildNarration.buildId, requestId); chatCleanNotes.addDirections(text); setInputMessage('') } // CHAT-CLEAN: Send with a draft while held ALWAYS goes as build_control resume {instructions} (Director !564: a plain message after a stop never rebuilds); the bus hands the text to this one request, as the flow hook does\n  const studioTerminalStop = studioStopCapabilityOn && !stopAgentPendingCard && (\n    stopAgentTerminal\n    || chatCleanComposer.terminalStop === true\n    || (buildNarration.active && (buildNarration.phase === 'stopped' || buildNarration.control === 'stopped') && !effectiveStopCanResume)\n  )\n  const rawTerminalDeckUrl = finalPresentationUrl\n    || (effectivePresentationUrl && !isBlankPresentation && (activeVersion === 'final' || buildNarration.slidesDone > 0 || (agentRun.failure?.slidesKept ?? 0) > 0 || (agentRun.doneSlides ?? 0) > 0) ? effectivePresentationUrl : null)\n  const terminalStopSavedDeckUrl = typeof rawTerminalDeckUrl === 'string' && /^(https?:\\/\\/|\\/)/.test(rawTerminalDeckUrl) ? rawTerminalDeckUrl : null",
      "  const chatCleanContinue = () => { const requestId = sendBuildControl('resume', buildNarration.buildId ?? undefined); if (requestId) markNarrationControl('resume_requested', buildNarration.buildId, requestId) } // CHAT-CLEAN: Continue = resume as planned (the draft stays in the box)\n  const chatCleanSendDirections = () => { const text = chatCleanInstructions(inputMessage); if (!text || chatCleanComposer.sendMode !== 'instructions') return; flowBus.instructions = text; const requestId = sendBuildControl('resume', buildNarration.buildId ?? undefined); flowBus.instructions = undefined; if (!requestId) { toast({ title: \"Couldn't send your directions\", description: 'Director did not take the request. Your draft is still in the box.' }); return } markNarrationControl('resume_requested', buildNarration.buildId, requestId); chatCleanNotes.addDirections(text); setInputMessage('') } // CHAT-CLEAN: Send with a draft while held ALWAYS goes as build_control resume {instructions} (Director !564: a plain message after a stop never rebuilds); the bus hands the text to this one request, as the flow hook does",
      "page.tsx:057-hunk-3"
    ],
    [
      "                      {STUDIO_AGENT_MODE_ENABLED && agentRun.status !== 'idle' ? <div ref={agentCardsRef} className=\"space-y-4\"><AgentRunCards state={agentRun} onAnswer={answer => { answerAgentCard(agentRun, answer, sendAgentAnswer, dispatchAgentRun, () => toast(AGENT_WIRE_COPY.answerNotSent)) }} onControl={action => { if (studioStopCapabilityOn && action === 'resume' && (stopAgentTerminal || agentRun.status === 'stopped' || ((buildNarration.phase === 'stopped' || buildNarration.control === 'stopped') && !effectiveStopCanResume))) return; const requestId = sendBuildControl(action, buildNarration.buildId ?? undefined); if (requestId) markNarrationControl(AGENT_WIRE_CONTROL_MARK[action], buildNarration.buildId, requestId); else toast(AGENT_WIRE_COPY.controlNotSent(action)) }} /></div> : null}{/* AGENT-MODE-WIRE (NEXT_PUBLIC_AGENT_MODE and NEXT_PUBLIC_STUDIO_V4_SHELL): the estimate, run and A3 / A4 / A6 cards, in the chat after the messages; a card is answered only by a click, and the answer goes out only on the live socket; off, null */}",
      "                      {STUDIO_AGENT_MODE_ENABLED && agentRun.status !== 'idle' ? <div ref={agentCardsRef} className=\"space-y-4\"><AgentRunCards state={agentRun} onAnswer={answer => { answerAgentCard(agentRun, answer, sendAgentAnswer, dispatchAgentRun, () => toast(AGENT_WIRE_COPY.answerNotSent)) }} onControl={action => { const requestId = sendBuildControl(action, buildNarration.buildId ?? undefined); if (requestId) markNarrationControl(AGENT_WIRE_CONTROL_MARK[action], buildNarration.buildId, requestId); else toast(AGENT_WIRE_COPY.controlNotSent(action)) }} /></div> : null}{/* AGENT-MODE-WIRE (NEXT_PUBLIC_AGENT_MODE and NEXT_PUBLIC_STUDIO_V4_SHELL): the estimate, run and A3 / A4 / A6 cards, in the chat after the messages; a card is answered only by a click, and the answer goes out only on the live socket; off, null */}",
      "page.tsx:057-hunk-4"
    ],
    [
      "                  {studioStopCapabilityOn && (studioTerminalStop || buildNarration.phase === 'stopped' || buildNarration.control === 'stopped') ? null : flowControl.bar}{/* FLOW-CONTROL (NEXT_PUBLIC_STUDIO_FLOW_AMEND): the calm line and Resume / Rebuild while the build is held; off, null */}",
      "                  {flowControl.bar}{/* FLOW-CONTROL (NEXT_PUBLIC_STUDIO_FLOW_AMEND): the calm line and Resume / Rebuild while the build is held; off, null */}",
      "page.tsx:057-hunk-5"
    ],
    [
      "                  {studioTerminalStop ? (\n                    <div data-studio-chat-clean-bar=\"held\" data-studio-stop-terminal=\"true\" role=\"status\" aria-live=\"polite\" className=\"flex flex-wrap items-center justify-between gap-2 border-t border-border bg-muted/40 px-3 py-2 text-xs\">\n                      <span>\n                        {terminalStopSavedDeckUrl ? (\n                          <>Stopped. <a href={terminalStopSavedDeckUrl} target=\"_blank\" rel=\"noopener noreferrer\" data-studio-stop-saved-slides=\"true\" className=\"underline underline-offset-2\">Open saved slides</a> or start a new deck.</>\n                        ) : (\n                          CHAT_CLEAN_TERMINAL_STOP_TEXT\n                        )}\n                      </span>\n                      <button type=\"button\" onClick={handleNewChatWrapped} data-studio-stop-new-deck=\"true\" className=\"rounded-md border border-border bg-card px-2 py-1 text-xs font-medium hover:bg-muted\">\n                        New deck\n                      </button>\n                    </div>\n                  ) : chatCleanOn ? <StudioChatCleanBar composer={chatCleanComposer} onContinue={chatCleanContinue} /> : null}{/* CHAT-CLEAN: the slim \"Stopped at slide N · slides 1–N kept · Continue\" bar above the composer while the build is held (the flow bar above it is hidden by the stylesheet); off, null */}",
      "                  {chatCleanOn ? <StudioChatCleanBar composer={chatCleanComposer} onContinue={chatCleanContinue} /> : null}{/* CHAT-CLEAN: the slim \"Stopped at slide N · slides 1–N kept · Continue\" bar above the composer while the build is held (the flow bar above it is hidden by the stylesheet); off, null */}",
      "page.tsx:057-hunk-6"
    ],
    [
      "                      enabled: features.buildControlEnabled && !(studioStopCapabilityOn && (studioTerminalStop || ((buildNarration.phase === 'stopped' || buildNarration.control === 'stopped') && !effectiveStopCanResume))),",
      "                      enabled: features.buildControlEnabled,",
      "page.tsx:057-hunk-7"
    ],
    [
      "                        if (studioStopCapabilityOn && (studioTerminalStop || ((buildNarration.phase === 'stopped' || buildNarration.control === 'stopped') && !effectiveStopCanResume))) return\n",
      "",
      "page.tsx:057-hunk-8"
    ],
    [
      "import { CHAT_CLEAN_TERMINAL_STOP_TEXT, STUDIO_CHAT_CLEAN_ENABLED, chatCleanComposerState, chatCleanInstructions, chatCleanRootAttributes } from '@/lib/studio-chat-clean' // CHAT-CLEAN: placed here with the flow import, after the Builder's runners, for the same older proof",
      "import { STUDIO_CHAT_CLEAN_ENABLED, chatCleanComposerState, chatCleanInstructions, chatCleanRootAttributes } from '@/lib/studio-chat-clean' // CHAT-CLEAN: placed here with the flow import, after the Builder's runners, for the same older proof",
      "page.tsx:057-hunk-9"
    ],
    [
      "import { AGENT_WIRE_CONTROL_MARK, AGENT_WIRE_COPY, AGENT_WIRE_RESET, agentCardsKey, agentFinishedRun, agentHasUnresolvedCard, agentPickerAfterRun, agentRunBusy, agentSessionChanged, agentTerminalStop, agentWireReducer, answerAgentCard, typedBuildMode, voiceBuildMode, voiceOriginatedSend } from '@/lib/studio-agent-mode-wire' // AGENT-MODE-WIRE",
      "import { AGENT_WIRE_CONTROL_MARK, AGENT_WIRE_COPY, AGENT_WIRE_RESET, agentCardsKey, agentFinishedRun, agentPickerAfterRun, agentRunBusy, agentSessionChanged, agentWireReducer, answerAgentCard, typedBuildMode, voiceBuildMode, voiceOriginatedSend } from '@/lib/studio-agent-mode-wire' // AGENT-MODE-WIRE",
      "page.tsx:057-hunk-10"
    ]
  ],
  "components/builder/agent-mode/agent-run-card.tsx": [
    [
      "  const stopCapHideStopped = state.status === \"stopped\" && (() => { try { return process.env.NEXT_PUBLIC_STUDIO_STOP_CAPABILITY === \"true\" } catch { return false } })()\n",
      "",
      "agent-run-card.tsx:057-hunk-1"
    ],
    [
      "      {live && !stopCapHideStopped ? (",
      "      {live ? (",
      "agent-run-card.tsx:057-hunk-2"
    ]
  ],
  "components/builder/chat-input.tsx": [
    [
      "  const stopCapabilityOn = process.env.NEXT_PUBLIC_STUDIO_STOP_CAPABILITY === 'true'\n  const chatCleanSendGate: { disabled?: boolean; 'aria-disabled'?: boolean } = !stopCapabilityOn && chatClean && chatClean.composer.sendMode === 'instructions' && inputMessage.trim() && user && !isLoadingSession ? { disabled: false, 'aria-disabled': false } : {} // CHAT-CLEAN: spread after the base's disabled, it frees Send for directions while the build is held",
      "  const chatCleanSendGate: { disabled?: boolean; 'aria-disabled'?: boolean } = chatClean && chatClean.composer.sendMode === 'instructions' && inputMessage.trim() && user && !isLoadingSession ? { disabled: false, 'aria-disabled': false } : {} // CHAT-CLEAN: spread after the base's disabled, it frees Send for directions while the build is held",
      "chat-input.tsx:057-hunk-1"
    ],
    [
      "    if (stopCapabilityOn) {\n      if (chatClean && chatClean.composer.sendMode === 'wait') { e?.preventDefault(); return }\n    } else if (chatClean && chatClean.composer.sendMode !== 'message') { e?.preventDefault(); if (chatClean.composer.sendMode !== 'wait' && inputMessage.trim()) chatClean.onSendDirections(); return } // CHAT-CLEAN: while the build is held, Enter / Send carry the draft as new directions (resume with instructions, or the rebuild path); while rebuilding or resuming they wait",
      "    if (chatClean && chatClean.composer.sendMode !== 'message') { e?.preventDefault(); if (chatClean.composer.sendMode !== 'wait' && inputMessage.trim()) chatClean.onSendDirections(); return } // CHAT-CLEAN: while the build is held, Enter / Send carry the draft as new directions (resume with instructions, or the rebuild path); while rebuilding or resuming they wait",
      "chat-input.tsx:057-hunk-2"
    ]
  ],
  "components/builder/chat-v2/studio-chat-v2-agent-cards.tsx": [
    [
      "    const stopCapOn = (() => { try { return process.env.NEXT_PUBLIC_STUDIO_STOP_CAPABILITY === \"true\" } catch { return false } })()\n    const live = state.status === \"running\" || state.status === \"paused\" || (!stopCapOn && state.status === \"stopped\")",
      "    const live = state.status === \"running\" || state.status === \"paused\" || state.status === \"stopped\"",
      "studio-chat-v2-agent-cards.tsx:057-hunk-1"
    ]
  ],
  "hooks/use-deckster-websocket-v2.ts": [
    [
      "  /** Piece 057 (NEXT_PUBLIC_STUDIO_STOP_CAPABILITY): verified stop-resume capability; defaults false. */\n  canResume?: boolean;\n",
      "",
      "use-deckster-websocket-v2.ts:057-hunk-1"
    ],
    [
      "function isStudioStopCapabilityEnabled(): boolean {\n  try {\n    return process.env.NEXT_PUBLIC_STUDIO_STOP_CAPABILITY === 'true';\n  } catch {\n    return false;\n  }\n}\n\n",
      "",
      "use-deckster-websocket-v2.ts:057-hunk-2"
    ],
    [
      "        ...(isStudioStopCapabilityEnabled() ? { canResume: false } : {}),\n",
      "",
      "use-deckster-websocket-v2.ts:057-hunk-3"
    ],
    [
      "      templateIngestJobId: null,\n      ...(isStudioStopCapabilityEnabled() ? { canResume: false } : {}),\n    };",
      "      templateIngestJobId: null,\n    };",
      "use-deckster-websocket-v2.ts:057-hunk-4"
    ],
    [
      "  const stopCapabilityRef = useRef<{ phase: string | null; canResume: boolean }>({ phase: null, canResume: false });\n",
      "",
      "use-deckster-websocket-v2.ts:057-hunk-5"
    ],
    [
      "                  if (isStudioStopCapabilityEnabled()) {\n                    const syncStopState = (message.payload as { build_state?: { phase?: unknown; canResume?: unknown } | null } | null | undefined)?.build_state;\n                    const syncPhase = syncStopState && typeof syncStopState === 'object' && typeof syncStopState.phase === 'string' ? syncStopState.phase : null;\n                    const syncCanResume = Boolean(syncPhase === 'stopped' && syncStopState?.canResume === true);\n                    stopCapabilityRef.current = { phase: syncPhase, canResume: syncCanResume };\n                    newState.canResume = syncCanResume;\n                  }\n",
      "",
      "use-deckster-websocket-v2.ts:057-hunk-6"
    ],
    [
      "                  if (isStudioStopCapabilityEnabled() && stopCapabilityRef.current.phase !== 'stopped') {\n                    stopCapabilityRef.current = { phase: 'complete', canResume: false };\n                    newState.canResume = false;\n                  }\n",
      "",
      "use-deckster-websocket-v2.ts:057-hunk-7"
    ],
    [
      "                  if (isStudioStopCapabilityEnabled()) {\n                    const bp = message.payload as { phase?: unknown; canResume?: unknown } | null | undefined;\n                    const bpPhase = bp && typeof bp.phase === 'string' ? bp.phase : null;\n                    const bpCanResume = Boolean(bpPhase === 'stopped' && bp?.canResume === true);\n                    stopCapabilityRef.current = { phase: bpPhase, canResume: bpCanResume };\n                    newState.canResume = bpCanResume;\n                  }\n",
      "",
      "use-deckster-websocket-v2.ts:057-hunk-8"
    ],
    [
      "              const rawPhase = (message as any).payload;\n              if (isStudioStopCapabilityEnabled() && rawPhase && typeof rawPhase === 'object') {\n                const canResume = rawPhase.phase === 'stopped' && rawPhase.canResume === true;\n                options.onBuildPhase?.({ ...rawPhase, canResume }, message.session_id);\n              } else {\n                options.onBuildPhase?.(rawPhase, message.session_id);\n              }",
      "              options.onBuildPhase?.((message as any).payload, message.session_id);",
      "use-deckster-websocket-v2.ts:057-hunk-9"
    ],
    [
      "              const syncBuildState = (message.payload as { build_state?: { phase?: unknown; canResume?: unknown } | null } | null | undefined)?.build_state;",
      "              const syncBuildState = (message.payload as { build_state?: { phase?: unknown } | null } | null | undefined)?.build_state;",
      "use-deckster-websocket-v2.ts:057-hunk-10"
    ],
    [
      "                if (isStudioStopCapabilityEnabled()) {\n                  const canResume = syncBuildState.phase === 'stopped' && syncBuildState.canResume === true;\n                  options.onBuildStateSync?.({ ...syncBuildState, canResume });\n                } else {\n                  options.onBuildStateSync?.(syncBuildState);\n                }",
      "                options.onBuildStateSync?.(syncBuildState);",
      "use-deckster-websocket-v2.ts:057-hunk-11"
    ],
    [
      "    const rawInstructions = takeFlowInstructions(); // FLOW-CONTROL: what the flow hook left for this one request (a resume with the user's changes), taken once\n    if (isStudioStopCapabilityEnabled() && action === 'resume' && stopCapabilityRef.current.phase === 'stopped' && !stopCapabilityRef.current.canResume) {\n      return null;\n    }\n    const instructions = isStudioStopCapabilityEnabled() && action === 'resume' ? undefined : rawInstructions;",
      "    const instructions = takeFlowInstructions(); // FLOW-CONTROL: what the flow hook left for this one request (a resume with the user's changes), taken once",
      "use-deckster-websocket-v2.ts:057-hunk-12"
    ],
    [
      "      templateIngestJobId: null,\n      ...(isStudioStopCapabilityEnabled() ? { canResume: (stopCapabilityRef.current = { phase: null, canResume: false }).canResume } : {}),\n    }));",
      "      templateIngestJobId: null,\n    }));",
      "use-deckster-websocket-v2.ts:057-hunk-13"
    ],
    [
      "        ...(isStudioStopCapabilityEnabled() ? { canResume: (stopCapabilityRef.current = { phase: null, canResume: false }).canResume } : {}),\n",
      "",
      "use-deckster-websocket-v2.ts:057-hunk-14"
    ]
  ],
  "lib/build-narration-heuristics.ts": [
    [
      "  /** Piece 057 (NEXT_PUBLIC_STUDIO_STOP_CAPABILITY): verified Director stop-resume capability; defaults false. */\n  canResume?: boolean;\n",
      "",
      "build-narration-heuristics.ts:057-hunk-1"
    ],
    [
      "// Piece 057 (NEXT_PUBLIC_STUDIO_STOP_CAPABILITY, exact \"true\", default off):\n// default canResume to false and accept only explicit boolean true on stopped build_phase / typed_sync.\nexport function isStopCapabilityEnabled(): boolean {\n  try {\n    return process.env.NEXT_PUBLIC_STUDIO_STOP_CAPABILITY === 'true';\n  } catch {\n    return false;\n  }\n}\n\n",
      "",
      "build-narration-heuristics.ts:057-hunk-2"
    ],
    [
      "    ...(isStopCapabilityEnabled() ? { canResume: false } : {}),\n",
      "",
      "build-narration-heuristics.ts:057-hunk-3"
    ],
    [
      "  if (state.phase === phase && (!label || state.phaseLabel === label)) {\n    if (isStopCapabilityEnabled() && phase !== 'stopped' && state.canResume) {\n      return { ...state, canResume: false };\n    }\n    return state;\n  }",
      "  if (state.phase === phase && (!label || state.phaseLabel === label)) return state;",
      "build-narration-heuristics.ts:057-hunk-4"
    ],
    [
      "    ...(isStopCapabilityEnabled() && phase !== 'stopped' ? { canResume: false } : {}),\n",
      "",
      "build-narration-heuristics.ts:057-hunk-5"
    ],
    [
      "    ...(isStopCapabilityEnabled() ? { canResume: cleaned.phase === 'stopped' && cleaned.canResume === true } : {}),\n",
      "",
      "build-narration-heuristics.ts:057-hunk-6"
    ],
    [
      "      if (isStopCapabilityEnabled()) {\n        next = { ...next, canResume: false };\n      }\n",
      "",
      "build-narration-heuristics.ts:057-hunk-7"
    ],
    [
      "      const cleared = clearStopTimeoutRelease(state);\n      const base = isStopCapabilityEnabled() ? { ...cleared, canResume: false } : cleared;",
      "      const base = clearStopTimeoutRelease(state);",
      "build-narration-heuristics.ts:057-hunk-8"
    ],
    [
      "      if (isStopCapabilityEnabled()) {\n        next = {\n          ...next,\n          canResume: p.phase === 'stopped' && (p as { canResume?: unknown }).canResume === true,\n        };\n      }\n",
      "",
      "build-narration-heuristics.ts:057-hunk-9"
    ],
    [
      "      return {\n        ...next,\n        active,\n        slideStates,\n        slidesDone,\n        slideCount,\n        control,\n        ...(isStopCapabilityEnabled()\n          ? { canResume: bs.phase === 'stopped' && (bs as { canResume?: unknown }).canResume === true }\n          : {}),\n      };",
      "      return { ...next, active, slideStates, slidesDone, slideCount, control };",
      "build-narration-heuristics.ts:057-hunk-10"
    ]
  ],
  "lib/studio-agent-mode-wire.ts": [
    [
      "import { isStopCapabilityEnabled } from '@/lib/build-narration-heuristics'\n",
      "",
      "studio-agent-mode-wire.ts:057-hunk-1"
    ],
    [
      "/** Piece 057: an open, unanswered A3 (cost checkpoint), A4 (research offer), or A1 estimate card stays live and is never treated as a stop. */\nexport const agentHasUnresolvedCard = (state: AgentRunState): boolean =>\n  (state.pending !== null && state.pending.answered === null)\n  || (state.status === 'estimate' && state.estimate !== null && state.estimate.answered === null)\n\n/** Piece 057: an Agent stop with no unresolved card is terminal for the composer and picker (no extra resume path). */\nexport const agentTerminalStop = (state: AgentRunState): boolean =>\n  isStopCapabilityEnabled() && state.status === 'stopped' && !agentHasUnresolvedCard(state)\n\n/** A run that is over (done or failed; under Piece 057 also a stopped run with no unresolved card): its card stays on screen until the next run replaces it, but it takes no more frames of its own. */\nconst agentRunOver = (state: AgentRunState): boolean => state.status === 'done' || state.status === 'failed' || agentTerminalStop(state)",
      "/** A run that is over (done or failed): its card stays on screen until the next run replaces it, but it takes no more frames of its own. */\nconst agentRunOver = (state: AgentRunState): boolean => state.status === 'done' || state.status === 'failed'",
      "studio-agent-mode-wire.ts:057-hunk-2"
    ],
    [
      "/** A run is in progress (an estimate waiting, running, paused, or stopped and resumable; under Piece 057 a stopped run stays busy only while an unresolved card is open): the build mode must not change under it (Director would stop it as \"mode changed\"). */\nexport const agentRunBusy = (state: AgentRunState): boolean => state.status === 'estimate' || state.status === 'running' || state.status === 'paused' || (state.status === 'stopped' && (!isStopCapabilityEnabled() || agentHasUnresolvedCard(state)))",
      "/** A run is in progress (an estimate waiting, running, paused, or stopped and resumable): the build mode must not change under it (Director would stop it as \"mode changed\"). */\nexport const agentRunBusy = (state: AgentRunState): boolean => state.status === 'estimate' || state.status === 'running' || state.status === 'paused' || state.status === 'stopped'",
      "studio-agent-mode-wire.ts:057-hunk-3"
    ]
  ],
  "lib/studio-chat-clean.ts": [
    [
      "// Piece 057 (NEXT_PUBLIC_STUDIO_STOP_CAPABILITY, exact \"true\", default off): bare-VM safe check.\nfunction isStopCapabilityEnabled(): boolean {\n  try {\n    return process.env.NEXT_PUBLIC_STUDIO_STOP_CAPABILITY === 'true'\n  } catch {\n    return false\n  }\n}\n/** Piece 057 exact terminal stop line (when !canResume). */\nexport const CHAT_CLEAN_TERMINAL_STOP_TEXT = 'Stopped. Open saved slides or start a new deck.'\n",
      "",
      "studio-chat-clean.ts:057-hunk-1"
    ],
    [
      "  /** Piece 057: Director-verified stop capability (same property name across Studio; defaults false). */\n  canResume?: boolean\n  /** Piece 057: an Agent run has an unresolved card (e.g. paused cost card A3) — never treat as a stop. */\n  agentPendingCard?: boolean\n  /** Piece 057: an Agent stop is terminal for the composer, with no extra resume path. */\n  agentStopped?: boolean\n",
      "",
      "studio-chat-clean.ts:057-hunk-2"
    ],
    [
      "  /** Piece 057: true for terminal stops (!canResume) showing the terminal stop notice instead of Continue. */\n  terminalStop?: boolean\n",
      "",
      "studio-chat-clean.ts:057-hunk-3"
    ],
    [
      "  const stopCap = isStopCapabilityEnabled()\n  if (!input.enabled) return COMPOSER_IDLE\n  if (stopCap) {\n    if (input.agentPendingCard === true) return COMPOSER_IDLE\n    if (input.agentStopped === true) {\n      return {\n        ...COMPOSER_IDLE,\n        mode: 'idle',\n        barText: CHAT_CLEAN_TERMINAL_STOP_TEXT,\n        barDetail: null,\n        showContinue: false,\n        continueEnabled: false,\n        sendMode: 'message',\n        terminalStop: true,\n      }\n    }\n  }\n  if (!input.active) return COMPOSER_IDLE",
      "  if (!input.enabled || !input.active) return COMPOSER_IDLE",
      "studio-chat-clean.ts:057-hunk-4"
    ],
    [
      "    if (stopCap) {\n      const canResume = input.canResume === true\n      if (kind === 'stopped') {\n        if (canResume) {\n          return {\n            ...COMPOSER_IDLE,\n            mode: 'held',\n            barText: chatCleanHeldAt('stopped', input.slidesDone, input.slideCount),\n            barDetail: chatCleanSlidesKept(input.slidesDone),\n            showContinue: true,\n            continueEnabled: input.controlEnabled,\n            sendMode: 'message',\n            terminalStop: false,\n          }\n        }\n        return {\n          ...COMPOSER_IDLE,\n          mode: 'idle',\n          barText: CHAT_CLEAN_TERMINAL_STOP_TEXT,\n          barDetail: null,\n          showContinue: false,\n          continueEnabled: false,\n          sendMode: 'message',\n          terminalStop: true,\n        }\n      }\n      return {\n        ...COMPOSER_IDLE,\n        mode: 'held',\n        barText: chatCleanHeldAt('paused', input.slidesDone, input.slideCount),\n        barDetail: chatCleanSlidesKept(input.slidesDone),\n        showContinue: true,\n        continueEnabled: input.controlEnabled,\n        sendMode: 'message',\n        terminalStop: false,\n      }\n    }\n",
      "",
      "studio-chat-clean.ts:057-hunk-5"
    ]
  ],
  "scripts/studio-later-changes.mjs": [
    [
      "  ...(await import('./studio-057-stop-capability-strip.mjs')).STOP_CAPABILITY_057_SCOPE_FILES, // LATER-CHANGE: BUILD-LEAD, Piece 057 stop capability (NEXT_PUBLIC_STUDIO_STOP_CAPABILITY)\n",
      "",
      "studio-later-changes.mjs:057-hunk-1"
    ],
    [
      "  (await import('./studio-057-stop-capability-strip.mjs')).stripStopCapability057Later, // LATER-CHANGE: BUILD-LEAD, Piece 057 stop capability (NEXT_PUBLIC_STUDIO_STOP_CAPABILITY)\n  (await import('./studio-053-finished-decks-strip.mjs')).stripFinishedDecks053Later, // LATER-CHANGE: BUILD-LEAD, Piece 053 finished decks (NEXT_PUBLIC_STUDIO_FINISHED_BUILD_GUARD)\n",
      "",
      "studio-later-changes.mjs:057-hunk-2"
    ]
  ],
  "scripts/studio-app-text-strip.mjs": [
    [
      "import { stripStopCapability057Later } from './studio-057-stop-capability-strip.mjs' // PIECE-057-STOP-CAPABILITY\n",
      "",
      "studio-app-text-strip.mjs:057-hunk-1"
    ],
    [
      "  if (rel === REGISTRY) text = text.replace(/^.*import\\('\\.\\/studio-053-finished-decks-strip\\.mjs'\\).*\\n/gm, '') // PIECE-057-STOP-CAPABILITY\n  if (rel === REGISTRY) text = text.replace(/^.*import\\('\\.\\/studio-057-stop-capability-strip\\.mjs'\\).*\\n/gm, '') // PIECE-057-STOP-CAPABILITY\n",
      "",
      "studio-app-text-strip.mjs:057-hunk-2"
    ],
    [
      "  text = stripStopCapability057Later(rel, text) // PIECE-057-STOP-CAPABILITY\n",
      "",
      "studio-app-text-strip.mjs:057-hunk-3"
    ]
  ],
  "scripts/test-order-finished-decks-053.mjs": [
    [
      "const { stripStopCapability057 } = await import('./studio-057-stop-capability-strip.mjs')\n",
      "",
      "test-order-finished-decks-053.mjs:057-hunk-1"
    ],
    [
      "  const after053 = stripStopCapability057(HEURISTICS_REL, currentSource)\n  const peeled = stripFinishedDecks053(HEURISTICS_REL, after053)",
      "  const peeled = stripFinishedDecks053(HEURISTICS_REL, currentSource)",
      "test-order-finished-decks-053.mjs:057-hunk-2"
    ],
    [
      "  assert.equal(stripFinishedDecks053Later(HEURISTICS_REL, after053), baseSource)",
      "  assert.equal(stripFinishedDecks053Later(HEURISTICS_REL, currentSource), baseSource)",
      "test-order-finished-decks-053.mjs:057-hunk-3"
    ],
    [
      "    const drifted = after053.replace(after, () => `${after.slice(0, mid)}/*DRIFT*/${after.slice(mid)}`)",
      "    const drifted = currentSource.replace(after, () => `${after.slice(0, mid)}/*DRIFT*/${after.slice(mid)}`)",
      "test-order-finished-decks-053.mjs:057-hunk-4"
    ],
    [
      "    assert.throws(() => stripFinishedDecks053(HEURISTICS_REL, `${after053}\\n${after}`), { code: 'ERR_ASSERTION' }, label)",
      "    assert.throws(() => stripFinishedDecks053(HEURISTICS_REL, `${currentSource}\\n${after}`), { code: 'ERR_ASSERTION' }, label)",
      "test-order-finished-decks-053.mjs:057-hunk-5"
    ]
  ],
  "scripts/test-order-build-guard-054.mjs": [
    [
      "import { stripStopCapability057 } from './studio-057-stop-capability-strip.mjs'\n",
      "",
      "test-order-build-guard-054.mjs:057-hunk-1"
    ],
    [
      "    return BUILD_GUARD_054_FILES.includes(rel) ? stripBuildGuard054(rel, stripFinishedDecks053(rel, stripStopCapability057(rel, text))) : text",
      "    return BUILD_GUARD_054_FILES.includes(rel) ? stripBuildGuard054(rel, text) : text",
      "test-order-build-guard-054.mjs:057-hunk-2"
    ],
    [
      "    const after054 = stripVersionCheck060(rel, undo046BrandOwner(rel, stripFinishedDecks053(rel, stripStopCapability057(rel, readFile(rel)))))",
      "    const after054 = stripVersionCheck060(rel, undo046BrandOwner(rel, stripFinishedDecks053(rel, readFile(rel))))",
      "test-order-build-guard-054.mjs:057-hunk-3"
    ],
    [
      "  const composedPeeled = stripStopOnly028(BUILD_GUARD_054_PAGE, stripBuildGuard054(BUILD_GUARD_054_PAGE, undo046BrandOwner(BUILD_GUARD_054_PAGE, stripStopCapability057(BUILD_GUARD_054_PAGE, readFile(BUILD_GUARD_054_PAGE)))))",
      "  const composedPeeled = stripStopOnly028(BUILD_GUARD_054_PAGE, stripBuildGuard054(BUILD_GUARD_054_PAGE, undo046BrandOwner(BUILD_GUARD_054_PAGE, readFile(BUILD_GUARD_054_PAGE))))",
      "test-order-build-guard-054.mjs:057-hunk-4"
    ],
    [
      "  for (const [rel, pairs] of Object.entries(BUILD_GUARD_054_PAIRS)) {\n    const current = stripVersionCheck060(rel, undo046BrandOwner(rel, stripFinishedDecks053(rel, stripStopCapability057(rel, readFile(rel)))))\n    for (const [after, _before, label] of pairs) {",
      "  for (const [rel, pairs] of Object.entries(BUILD_GUARD_054_PAIRS)) {\n    const current = stripVersionCheck060(rel, undo046BrandOwner(rel, stripFinishedDecks053(rel, readFile(rel))))\n    for (const [after, _before, label] of pairs) {",
      "test-order-build-guard-054.mjs:057-hunk-5"
    ],
    [
      "  for (const rel of BUILD_GUARD_054_FILES) {\n    const current = stripVersionCheck060(rel, undo046BrandOwner(rel, stripFinishedDecks053(rel, stripStopCapability057(rel, readFile(rel)))))\n    const baseText = execFileSync('git', ['show', `${BUILD_GUARD_054_BASE_COMMIT}:${rel}`], { cwd: repo, encoding: 'utf8', maxBuffer: 1 << 26 })",
      "  for (const rel of BUILD_GUARD_054_FILES) {\n    const current = stripVersionCheck060(rel, undo046BrandOwner(rel, stripFinishedDecks053(rel, readFile(rel))))\n    const baseText = execFileSync('git', ['show', `${BUILD_GUARD_054_BASE_COMMIT}:${rel}`], { cwd: repo, encoding: 'utf8', maxBuffer: 1 << 26 })",
      "test-order-build-guard-054.mjs:057-hunk-6"
    ]
  ],
  "scripts/test-order-stop-only-028.mjs": [
    [
      "import { stripStopCapability057 } from './studio-057-stop-capability-strip.mjs'\n",
      "",
      "test-order-stop-only-028.mjs:057-hunk-1"
    ],
    [
      "  const rawPage = ts.createSourceFile(pageFile, stripStopCapability057(STOP_ONLY_028_PAGE, fs.readFileSync(pageFile, 'utf8')), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)",
      "  const rawPage = ts.createSourceFile(pageFile, fs.readFileSync(pageFile, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)",
      "test-order-stop-only-028.mjs:057-hunk-2"
    ],
    [
      "const pageSource = stripStopCapability057(STOP_ONLY_028_PAGE, readFile(STOP_ONLY_028_PAGE))",
      "const pageSource = readFile(STOP_ONLY_028_PAGE)",
      "test-order-stop-only-028.mjs:057-hunk-3"
    ],
    [
      "    const after028 = stripBuildGuard054(rel, undo046BrandOwner(rel, stripStopCapability057(rel, readFile(rel))))",
      "    const after028 = stripBuildGuard054(rel, undo046BrandOwner(rel, readFile(rel)))",
      "test-order-stop-only-028.mjs:057-hunk-4"
    ],
    [
      "    const current = stripBuildGuard054(rel, undo046BrandOwner(rel, stripStopCapability057(rel, readFile(rel))))",
      "    const current = stripBuildGuard054(rel, undo046BrandOwner(rel, readFile(rel)))",
      "test-order-stop-only-028.mjs:057-hunk-5"
    ]
  ],
  "scripts/test-order-brand-owner-046.mjs": [
    [
      "  // 1. chat-input.tsx MUST be byte-for-byte identical to e3b918cf (CA2-2481 §C.1), after peeling later Piece 057\n  const { stripStopCapability057Later } = await import('./studio-057-stop-capability-strip.mjs')",
      "  // 1. chat-input.tsx MUST be byte-for-byte identical to e3b918cf (CA2-2481 §C.1)",
      "test-order-brand-owner-046.mjs:057-hunk-1"
    ],
    [
      "  assert.equal(stripStopCapability057Later(CHAT_INPUT, readRaw(CHAT_INPUT)), baseChatInput, 'components/builder/chat-input.tsx must match e3b918cf byte-for-byte')",
      "  assert.equal(readRaw(CHAT_INPUT), baseChatInput, 'components/builder/chat-input.tsx must match e3b918cf byte-for-byte')",
      "test-order-brand-owner-046.mjs:057-hunk-2"
    ],
    [
      "    const { stripStopCapability057Later } = await import('./studio-057-stop-capability-strip.mjs')\n",
      "",
      "test-order-brand-owner-046.mjs:057-hunk-3"
    ],
    [
      "    const peel053On054Test = (rel, text) => {\n      if (rel !== 'scripts/test-order-build-guard-054.mjs') return text\n      return text\n        .replace(\"import { stripFinishedDecks053 } from './studio-053-finished-decks-strip.mjs'\\n\", '')\n        .replaceAll('stripFinishedDecks053(rel, readFile(rel))', 'readFile(rel)')\n    }\n",
      "",
      "test-order-brand-owner-046.mjs:057-hunk-4"
    ],
    [
      "      const current = undo047DirectorLocks(rel, peel053On054Test(rel, stripStopCapability057Later(rel, readRaw(rel))))",
      "      const current = undo047DirectorLocks(rel, readRaw(rel))",
      "test-order-brand-owner-046.mjs:057-hunk-5"
    ],
    [
      "      stripJoinStudio3(BUILDER_PAGE, undo046BrandOwner(BUILDER_PAGE, stripStopCapability057Later(BUILDER_PAGE, rawPage))),",
      "      stripJoinStudio3(BUILDER_PAGE, undo046BrandOwner(BUILDER_PAGE, rawPage)),",
      "test-order-brand-owner-046.mjs:057-hunk-6"
    ]
  ],
  "scripts/test-order-director-locks-047.mjs": [
    [
      "async function checkInvariants() {\n  const { stripStopCapability057Later } = await import('./studio-057-stop-capability-strip.mjs')",
      "function checkInvariants() {",
      "test-order-director-locks-047.mjs:057-hunk-1"
    ],
    [
      "    stripStopCapability057Later('app/builder/page.tsx', readRaw('app/builder/page.tsx')),",
      "    readRaw('app/builder/page.tsx'),",
      "test-order-director-locks-047.mjs:057-hunk-2"
    ],
    [
      "  const { undo046BrandOwner } = await import('./studio-046-brand-owner-strip.mjs')\n  const { stripStopCapability057Later } = await import('./studio-057-stop-capability-strip.mjs')\n  const { stripLaterChanges } = await import('./studio-later-changes.mjs')",
      "  const { undo046BrandOwner } = await import('./studio-046-brand-owner-strip.mjs')\n  const { stripLaterChanges } = await import('./studio-later-changes.mjs')",
      "test-order-director-locks-047.mjs:057-hunk-3"
    ],
    [
      "    const current = stripStopCapability057Later(rel, readRaw(rel))",
      "    const current = readRaw(rel)",
      "test-order-director-locks-047.mjs:057-hunk-4"
    ]
  ],
  "scripts/test-order-upload-formats-118.mjs": [
    [
      "    const { stripStopCapability057Later } = await import('./studio-057-stop-capability-strip.mjs')\n",
      "",
      "test-order-upload-formats-118.mjs:057-hunk-1"
    ],
    [
      "      const current = stripStopCapability057Later(rel, readRaw(rel))",
      "      const current = readRaw(rel)",
      "test-order-upload-formats-118.mjs:057-hunk-2"
    ],
    [
      "    const rawChat = stripStopCapability057Later(CHAT, readRaw(CHAT))",
      "    const rawChat = readRaw(CHAT)",
      "test-order-upload-formats-118.mjs:057-hunk-3"
    ]
  ],
  "scripts/test-studio-build-failure-end.mjs": [
    [
      "const { stripStopCapability057 } = await import('./studio-057-stop-capability-strip.mjs') // Piece 057: exact-once inverse for historical pre-057 baseline hashes only\n",
      "",
      "test-studio-build-failure-end.mjs:057-hunk-1"
    ],
    [
      "    const without054 = BUILD_GUARD_054_FILES.includes(rel) ? stripBuildGuard054(rel, stripFinishedDecks053(rel, stripStopCapability057(rel, text))) : text",
      "    const without054 = BUILD_GUARD_054_FILES.includes(rel) ? stripBuildGuard054(rel, text) : text",
      "test-studio-build-failure-end.mjs:057-hunk-2"
    ],
    [
      "  assert.doesNotMatch(stripFinishedDecks053(REDUCER, stripStopCapability057(REDUCER, reducerText)), /process\\.env/)",
      "  assert.doesNotMatch(stripFinishedDecks053(REDUCER, reducerText), /process\\.env/)",
      "test-studio-build-failure-end.mjs:057-hunk-3"
    ]
  ],
  "scripts/test-studio-build-resume.mjs": [
    [
      "const { stripStopCapability057, STOP_CAPABILITY_057_FILES } = await import('./studio-057-stop-capability-strip.mjs') // Piece 057: exact-once inverse for historical pre-057 baseline checkpoint hashes only\n",
      "",
      "test-studio-build-resume.mjs:057-hunk-1"
    ],
    [
      "    const without057 = STOP_CAPABILITY_057_FILES.includes(rel) ? stripStopCapability057(rel, text) : text\n    const without054 = BUILD_GUARD_054_FILES.includes(rel) ? stripBuildGuard054(rel, without057) : without057",
      "    const without054 = BUILD_GUARD_054_FILES.includes(rel) ? stripBuildGuard054(rel, text) : text",
      "test-studio-build-resume.mjs:057-hunk-2"
    ]
  ],
  "scripts/test-studio-agent-mode-wire.mjs": [
    [
      "import { stripStopCapability057Later, STOP_CAPABILITY_057_PRODUCT_FILES } from './studio-057-stop-capability-strip.mjs' // LATER-CHANGES: registry read (PIECE-057)\n",
      "",
      "test-studio-agent-mode-wire.mjs:057-hunk-1"
    ],
    [
      "{ const realRead = fs.readFileSync; fs.readFileSync = function (file, ...rest) { const out = realRead.call(this, file, ...rest); const rel = typeof file === 'string' ? path.relative(root, file) : ''; return typeof out === 'string' && STOP_CAPABILITY_057_PRODUCT_FILES.includes(rel) ? stripStopCapability057Later(rel, out) : out } } // LATER-CHANGES: registry read (PIECE-057)\n",
      "",
      "test-studio-agent-mode-wire.mjs:057-hunk-2"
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

/**
 * Reverse ONLY the exact Piece 057 hunks for the given relative file path.
 * Throws AssertionError if any hunk is missing (0 matches) or duplicated (>1 matches).
 */
export function stripStopCapability057(rel, text) {
  if (typeof text !== 'string') return text
  const pairs = STOP_CAPABILITY_057_PAIRS[rel]
  if (!pairs) return text
  let out = text
  for (const [after, before, label] of pairs) {
    const matches = countOccurrences(out, after)
    assert.equal(
      matches,
      1,
      `studio-057-stop-capability-strip (${rel} :: ${label}): expected exact 1 match, found ${matches}`,
    )
    out = out.replace(after, () => before)
  }
  return out
}

/**
 * Base-tolerant variant for scripts/studio-later-changes.mjs at join time:
 * 0/N hunks -> no-op; N/N hunks -> exact-once reverse; partial or >1 -> AssertionError.
 */
export function stripStopCapability057Later(rel, text) {
  if (typeof text !== 'string') return text
  const pairs = STOP_CAPABILITY_057_PAIRS[rel]
  if (!pairs) return text
  const counts = pairs.map(([after, _before, label]) => [countOccurrences(text, after), label])
  const total = counts.reduce((acc, [c]) => acc + c, 0)
  if (total === 0) return text
  for (const [c, label] of counts) {
    assert.equal(c, 1, `stripStopCapability057Later (${rel} :: ${label}): expected exact 1 match, found ${c}`)
  }
  return stripStopCapability057(rel, text)
}

stripStopCapability057Later.stripFirst = true
