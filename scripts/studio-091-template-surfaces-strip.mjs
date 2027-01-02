// Piece 091 (Close template entry points — CA2-2601 §E, NEXT_PUBLIC_STUDIO_TEMPLATE_GUARD_V1)
// test-only comparison helper: reverses ONLY the exact Piece 091 hunks back to base
// 4c8fbfc7d9a21335d3eac813fa5f1b486c04c37b in memory for historical base-commit / saved-baseline comparisons.
import assert from 'node:assert/strict'

export const TEMPLATE_SURFACES_091_BASE_COMMIT = "4c8fbfc7d9a21335d3eac813fa5f1b486c04c37b"
const REGISTRY = 'scripts/studio-later-changes.mjs'

export const TEMPLATE_SURFACES_091_FILES = [
  "app/(app)/studio/templates/layout.tsx",
  "app/(app)/studio/templates/page.tsx",
  "app/(marketing-v3)/bring/page.tsx",
  "app/builder/page.tsx",
  "app/help/page.tsx",
  "app/templates/page.tsx",
  "components/builder/chat-input.tsx",
  "components/builder/chat/studio-chat-parity-more.tsx",
  "components/builder/chat/studio-chat-parity-workspace.tsx",
  "components/builder/studio-first-run-actions.tsx",
  "components/builder/studio-welcome-stage.tsx",
  "components/layout/studio-phone-tab-bar.tsx",
  "components/layout/studio-rail.tsx",
  "components/marketing/v3-uat/pages/bring.tsx",
  "components/marketing/v4/pages/bring.tsx",
  "components/presentation-viewer.tsx",
  "components/studio-template-workspace/header.tsx",
  "components/studio-template-workspace/picker.tsx",
  "content/docs.ts",
  "content/studio-p2-docs-facts.ts",
  "lib/studio-chat-commands.ts",
  "lib/studio-chat-parity-more.ts",
  "lib/studio-chat-parity-workspace.ts",
  "lib/studio-template-guard.ts",
  "next.config.mjs"
]

export const TEMPLATE_SURFACES_091_SCOPE_FILES = new Set([
  ...TEMPLATE_SURFACES_091_FILES,
  'scripts/studio-091-template-surfaces-strip.mjs',
  'scripts/test-order-template-surfaces-091.mjs',
  'scripts/test-order-template-guard-090-studio.mjs',
  'scripts/test-studio-rail-add-slide.mjs',
  'scripts/test-order-safe-slide-menu-063-studio.mjs',
  'scripts/test-order-safe-refine-062-studio.mjs',
  'scripts/test-order-safe-slide-error-toast.mjs',
  'scripts/test-order-version-check-060.mjs',
  'scripts/test-order-notes-save-v2-055.mjs',
  'scripts/test-order-build-guard-054.mjs',
  'scripts/test-studio-template-workspace.mjs',
  'scripts/studio-060-version-check-strip.mjs',
  'scripts/studio-join3-strip.mjs',
  REGISTRY,
])

export const TEMPLATE_SURFACES_091_SIGS = {
  "app/(app)/studio/templates/layout.tsx": [
    "import { redirect } from 'next/navigation'",
    "import { shouldHideStudioTemplatesSurface } from '@/lib/studio-template-guard'"
  ],
  "app/(app)/studio/templates/page.tsx": [
    "import { redirect } from 'next/navigation'",
    "import { shouldHideStudioTemplatesSurface } from '@/lib/studio-template-guard'"
  ],
  "app/(marketing-v3)/bring/page.tsx": [
    "import { isStudioTemplateGuardEnabled } from \"@/lib/studio-template-guard\"",
    "function BringHero({ total = 6 }: { total?: number }) {"
  ],
  "app/builder/page.tsx": [
    "import { applyAcknowledgedTemplateClear, buildTemplateGuardClearActionValue, extractTemplateGuardClearExpectedId, isBlockedTemplateSlashCommand, isStudioTemplateGuardEnabled, isTemplateGuardClearActionValue, parseTemplateGuardActionRequest, parseTemplateGuardClearConfirmed, TEMPLATE_GUARD_BLOCKED_GENERATION, TEMPLATE_GUARD_COMMAND_UNAVAILABLE, TEMPLATE_GUARD_REMOVE_ACTION, type TemplateGuardHoldState } from \"@/lib/studio-template-guard\" // TEMPLATE-GUARD-090",
    "if (templateGuardEnabled && isBlockedTemplateSlashCommand(messageText)) {"
  ],
  "app/help/page.tsx": [
    "import { isStudioTemplateGuardEnabled } from \"@/lib/studio-template-guard\"",
    "...(!isStudioTemplateGuardEnabled() ? [{"
  ],
  "app/templates/page.tsx": [
    "import { redirect } from 'next/navigation';",
    "if (isStudioTemplateGuardEnabled()) {"
  ],
  "components/builder/chat-input.tsx": [
    "isBlockedTemplateSlashCommand,",
    "const [templateSlashNotice, setTemplateSlashNotice] = useState<string | null>(null)"
  ],
  "components/builder/chat/studio-chat-parity-more.tsx": [
    "const askTemplates = !",
    "() && open && name === 'delete-template'"
  ],
  "components/builder/chat/studio-chat-parity-workspace.tsx": [
    "import { isStudioTemplateGuardEnabled } from '@/lib/studio-template-guard'",
    "const templates = useWorkspaceTemplates(Boolean(!isStudioTemplateGuardEnabled() && trigger && input.menuOpen && trigger.name.toLowerCase() === 'template' && trigger.arg !== null), !isStudioTemplateGuardEnabled() && input.template.saved, input.listTemplates)"
  ],
  "components/builder/studio-first-run-actions.tsx": [
    "import { isStudioTemplateGuardEnabled } from \"@/lib/studio-template-guard\"",
    "{!isStudioTemplateGuardEnabled() && <Link href=\"/studio/templates\" className=\"studio-first-run-link\"><LayoutTemplate size={13} aria-hidden=\"true\" />Explore templates</Link>}"
  ],
  "components/builder/studio-welcome-stage.tsx": [
    "import { isStudioTemplateGuardEnabled } from '@/lib/studio-template-guard'",
    "<div className=\"studio-welcome-caption\"><span><Sparkles size={14} aria-hidden=\"true\" /> Start with a conversation</span>{studioIntroReplay ?? <StudioIntroReplay />}{!isStudioTemplateGuardEnabled() && <Link href=\"/studio/templates\"><LayoutTemplate size={14} aria-hidden=\"true\" />Explore templates</Link>}{process.env.NEXT_PUBLIC_STUDIO_DECK_IMPORT === 'true' && <Link href=\"/dashboard?import=pptx\" data-studio-deck-import-builder=\"true\"><FileUp size={14} aria-hidden=\"true\" />Import a PowerPoint</Link>}</div>"
  ],
  "components/layout/studio-phone-tab-bar.tsx": [
    "import { shouldHideStudioTemplatesSurface } from \"@/lib/studio-template-guard\"",
    "{!shouldHideStudioTemplatesSurface() && <Link href=\"/studio/templates\" data-studio-phone-tab=\"templates\" aria-current={current(\"templates\")}><LayoutTemplate aria-hidden=\"true\" /><span>Templates</span></Link>}"
  ],
  "components/layout/studio-rail.tsx": [
    "import { shouldHideStudioTemplatesSurface } from \"@/lib/studio-template-guard\"",
    "{[{label:'Templates',href:'/studio/templates',Icon:LayoutTemplate},{label:'Themes & brand',href:'/studio/themes',Icon:Palette}].filter(({href}) => !(href === '/studio/templates' && shouldHideStudioTemplatesSurface())).map(({label,href,Icon}) => <StudioNavigationHint key={label} enabled label={label}><Link href={href} aria-label={label} aria-current={pathname===href ? 'page' : undefined}><Icon className=\"h-5 w-5\" /></Link></StudioNavigationHint>)}"
  ],
  "components/marketing/v3-uat/pages/bring.tsx": [
    "import { isStudioTemplateGuardEnabled } from \"@/lib/studio-template-guard\"",
    "function BringHero({ total = 6 }: { total?: number }) {"
  ],
  "components/marketing/v4/pages/bring.tsx": [
    "import { isStudioTemplateGuardEnabled } from \"@/lib/studio-template-guard\"",
    "{!hideLibrary && <section className=\"slide slide--paper\" id=\"library\" data-snap=\"slide\" data-label=\"Library\" data-slide-label=\"Library\">"
  ],
  "components/presentation-viewer.tsx": [
    "{studioShell && process.env.NEXT_PUBLIC_STUDIO_TEMPLATE_WORKSPACE === 'true' ? null : templateBuilderEnabled && !templateGuardToolbarEnabled ? (",
    "{studioShell && process.env.NEXT_PUBLIC_STUDIO_TEMPLATE_WORKSPACE === 'true' && !templateGuardToolbarEnabled ? <>"
  ],
  "components/studio-template-workspace/header.tsx": [
    "import { isStudioTemplateGuardEnabled, shouldHideStudioTemplatesSurface, TEMPLATE_GUARD_BLOCKED_GENERATION } from '@/lib/studio-template-guard'",
    "{shouldHideStudioTemplatesSurface() ? <span>Templates</span> : <Link href=\"/studio/templates\" prefetch={false}>Templates</Link>}"
  ],
  "components/studio-template-workspace/picker.tsx": [
    "const composerList = useComposerTemplates(Boolean(!templateGuardEnabled && onComposerTemplateAction && open && userKey))",
    "if (templateGuardEnabled) return null"
  ],
  "content/docs.ts": [
    "import { isStudioTemplateGuardEnabled } from '@/lib/studio-template-guard';",
    "${TEMPLATE_GUARD_ON ? '' : '- Explore our [template gallery](/templates)\\n'}- Learn about [each AI agent](/docs/agent-reference)"
  ],
  "content/studio-p2-docs-facts.ts": [
    "import { isStudioTemplateGuardEnabled } from \"@/lib/studio-template-guard\"",
    "from: DIRECTOR_PLAN_FROM,"
  ],
  "lib/studio-chat-commands.ts": [
    "if (isStudioTemplateGuardEnabled()",
    "|| !ctx.template.available)"
  ],
  "lib/studio-chat-parity-more.ts": [
    "? MORE_COMMANDS.filter(def => def.name !== 'switch-template' && def.name !== 'delete-template')",
    "if (isStudioTemplateGuardEnabled() && (what.name === 'switch-template' || what.name === 'delete-template')) return failed(W.templateOff)"
  ],
  "lib/studio-chat-parity-workspace.ts": [
    "? WORKSPACE_COMMANDS.filter(def => def.name !== 'template-mode' && def.name !== 'template')"
  ],
  "lib/studio-template-guard.ts": [
    "TEMPLATE_GUARD_COMMAND_UNAVAILABLE",
    "shouldHideStudioTemplatesSurface",
    "isBlockedTemplateSlashCommand"
  ],
  "next.config.mjs": [
    "NEXT_PUBLIC_STUDIO_TEMPLATE_GUARD_V1 === 'true' ? '/dashboard'",
    "NEXT_PUBLIC_STUDIO_TEMPLATE_GUARD_V1 === 'true' ? '/bring'"
  ]
}

export const TEMPLATE_SURFACES_091_PAIRS = {
  "app/(app)/studio/templates/layout.tsx": [
    [
      "import type { ReactNode } from 'react'\nimport { redirect } from 'next/navigation'\nimport { requireStudioLibraryAccess } from '@/components/studio-libraries/access'",
      "import type { ReactNode } from 'react'\nimport { requireStudioLibraryAccess } from '@/components/studio-libraries/access'",
      "layout.tsx:091-hunk-1"
    ],
    [
      "import { studioSv2On } from '@/lib/studio-sections-v2'\nimport { shouldHideStudioTemplatesSurface } from '@/lib/studio-template-guard'\nimport { Sv2TemplatesEntry } from '@/components/studio-sections-v2/templates/entry'",
      "import { studioSv2On } from '@/lib/studio-sections-v2'\nimport { Sv2TemplatesEntry } from '@/components/studio-sections-v2/templates/entry'",
      "layout.tsx:091-hunk-2"
    ],
    [
      "export default function StudioTemplatesLayout({ children }: { children: ReactNode }) {\n  if (shouldHideStudioTemplatesSurface()) redirect('/dashboard')\n  if (studioSv2On('templates')) {",
      "export default function StudioTemplatesLayout({ children }: { children: ReactNode }) {\n  if (studioSv2On('templates')) {",
      "layout.tsx:091-hunk-3"
    ]
  ],
  "app/(app)/studio/templates/page.tsx": [
    [
      "import { redirect } from 'next/navigation'\nimport { requireStudioLibraryAccess } from '@/components/studio-libraries/access'",
      "import { requireStudioLibraryAccess } from '@/components/studio-libraries/access'",
      "page.tsx:091-hunk-1"
    ],
    [
      "import { StudioTemplateWorkspaceLibrary } from '@/components/studio-template-workspace/entry'\nimport { shouldHideStudioTemplatesSurface } from '@/lib/studio-template-guard'\n\nexport default async function StudioTemplatesPage() {\n  if (shouldHideStudioTemplatesSurface()) redirect('/dashboard')\n  requireStudioLibraryAccess()",
      "import { StudioTemplateWorkspaceLibrary } from '@/components/studio-template-workspace/entry'\n\nexport default async function StudioTemplatesPage() {\n  requireStudioLibraryAccess()",
      "page.tsx:091-hunk-2"
    ]
  ],
  "app/(marketing-v3)/bring/page.tsx": [
    [
      "import { uatMarketingMetadata } from \"@/components/marketing/v3-uat/pages/metadata\"\nimport { isStudioTemplateGuardEnabled } from \"@/lib/studio-template-guard\"\n",
      "import { uatMarketingMetadata } from \"@/components/marketing/v3-uat/pages/metadata\"\n",
      "page.tsx:091-hunk-1"
    ],
    [
      "\nfunction BringHero({ total = 6 }: { total?: number }) {\n  const c = copy.hero",
      "\nfunction BringHero() {\n  const c = copy.hero",
      "page.tsx:091-hunk-2"
    ],
    [
      "    <a className=\"cue\" href=\"#how\" data-next>{c.cue}<i /></a>\n    <SlideChip number={1} total={total} label={c.label} />\n  </section>",
      "    <a className=\"cue\" href=\"#how\" data-next>{c.cue}<i /></a>\n    <SlideChip number={1} total={6} label={c.label} />\n  </section>",
      "page.tsx:091-hunk-3"
    ],
    [
      "\nfunction Template({ total = 6 }: { total?: number }) {\n  const c = copy.template",
      "\nfunction Template() {\n  const c = copy.template",
      "page.tsx:091-hunk-4"
    ],
    [
      "      </div>\n    </div><SlideChip number={2} total={total} label={c.label} />\n  </section>",
      "      </div>\n    </div><SlideChip number={2} total={6} label={c.label} />\n  </section>",
      "page.tsx:091-hunk-5"
    ],
    [
      "\nfunction Knowledge({ number = 4, total = 6 }: { number?: number; total?: number }) {\n  const c = copy.knowledge",
      "\nfunction Knowledge() {\n  const c = copy.knowledge",
      "page.tsx:091-hunk-6"
    ],
    [
      "      </div>\n    </div></div><SlideChip number={number} total={total} label={c.label} />\n  </section>",
      "      </div>\n    </div></div><SlideChip number={4} total={6} label={c.label} />\n  </section>",
      "page.tsx:091-hunk-7"
    ],
    [
      "\nfunction InOut({ number = 5, total = 6 }: { number?: number; total?: number }) {\n  const c = copy.inout",
      "\nfunction InOut() {\n  const c = copy.inout",
      "page.tsx:091-hunk-8"
    ],
    [
      "      <div className=\"io\" data-reveal style={reveal(3)}><div><h4>{c.in}</h4>{renderList(c.inputs)}</div><div><h4 style={{ color: \"var(--mint)\" }}>{c.out}</h4>{renderList(c.outputs)}</div></div>\n    </div><SlideChip number={number} total={total} label={c.label} />\n  </section>",
      "      <div className=\"io\" data-reveal style={reveal(3)}><div><h4>{c.in}</h4>{renderList(c.inputs)}</div><div><h4 style={{ color: \"var(--mint)\" }}>{c.out}</h4>{renderList(c.outputs)}</div></div>\n    </div><SlideChip number={5} total={6} label={c.label} />\n  </section>",
      "page.tsx:091-hunk-9"
    ],
    [
      "\nfunction Close({ number = 6, total = 6 }: { number?: number; total?: number }) {\n  const c = copy.close",
      "\nfunction Close() {\n  const c = copy.close",
      "page.tsx:091-hunk-10"
    ],
    [
      "      <BuildCta className=\"drop\" location=\"v3_close_drop\"><div className=\"drop__ic\">{c.fileKinds[0]}<br />{c.fileKinds[1]}</div><div><b>{c.drop}</b><span>{c.hint}</span></div></BuildCta>\n    </div><FooterV3 /><SlideChip number={number} total={total} label={c.label} />\n  </section>",
      "      <BuildCta className=\"drop\" location=\"v3_close_drop\"><div className=\"drop__ic\">{c.fileKinds[0]}<br />{c.fileKinds[1]}</div><div><b>{c.drop}</b><span>{c.hint}</span></div></BuildCta>\n    </div><FooterV3 /><SlideChip number={6} total={6} label={c.label} />\n  </section>",
      "page.tsx:091-hunk-11"
    ],
    [
      "  }\n  if (isStudioTemplateGuardEnabled()) {\n    return <main><BringHero total={5} /><Template total={5} /><Knowledge number={3} total={5} /><InOut number={4} total={5} /><Close number={5} total={5} /></main>\n  }\n  return <main><BringHero /><Template /><Library /><Knowledge /><InOut /><Close /></main> }",
      "  }\n  return <main><BringHero /><Template /><Library /><Knowledge /><InOut /><Close /></main> }",
      "page.tsx:091-hunk-12"
    ]
  ],
  "app/builder/page.tsx": [
    [
      "import { TemplatePickerContent } from \"@/components/builder/template-picker\"\nimport { applyAcknowledgedTemplateClear, buildTemplateGuardClearActionValue, extractTemplateGuardClearExpectedId, isBlockedTemplateSlashCommand, isStudioTemplateGuardEnabled, isTemplateGuardClearActionValue, parseTemplateGuardActionRequest, parseTemplateGuardClearConfirmed, TEMPLATE_GUARD_BLOCKED_GENERATION, TEMPLATE_GUARD_COMMAND_UNAVAILABLE, TEMPLATE_GUARD_REMOVE_ACTION, type TemplateGuardHoldState } from \"@/lib/studio-template-guard\" // TEMPLATE-GUARD-090\nimport { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from \"@/components/ui/dialog\"",
      "import { TemplatePickerContent } from \"@/components/builder/template-picker\"\nimport { applyAcknowledgedTemplateClear, buildTemplateGuardClearActionValue, extractTemplateGuardClearExpectedId, isStudioTemplateGuardEnabled, isTemplateGuardClearActionValue, parseTemplateGuardActionRequest, parseTemplateGuardClearConfirmed, TEMPLATE_GUARD_BLOCKED_GENERATION, TEMPLATE_GUARD_REMOVE_ACTION, type TemplateGuardHoldState } from \"@/lib/studio-template-guard\" // TEMPLATE-GUARD-090\nimport { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from \"@/components/ui/dialog\"",
      "page.tsx:091-hunk-1"
    ],
    [
      "    if (!messageText) return\n    if (templateGuardEnabled && isBlockedTemplateSlashCommand(messageText)) {\n      toast({ title: TEMPLATE_GUARD_COMMAND_UNAVAILABLE })\n      return\n    }\n    const agentModeRef = STUDIO_AGENT_MODE_ENABLED && voiceOriginatedSend(messageText) ? agentVoiceModeRef : agentBuildModeRef // AGENT-MODE-WIRE: PK ruling, a voice turn never starts Agent: asked here, before any await, whether these are the words the voice call armed; the sends below read the mode from this ref",
      "    if (!messageText) return\n    const agentModeRef = STUDIO_AGENT_MODE_ENABLED && voiceOriginatedSend(messageText) ? agentVoiceModeRef : agentBuildModeRef // AGENT-MODE-WIRE: PK ruling, a voice turn never starts Agent: asked here, before any await, whether these are the words the voice call armed; the sends below read the mode from this ref",
      "page.tsx:091-hunk-2"
    ],
    [
      "    modalOpen: showOnboarding || topUpOpen || showComposerLibrary || !!pendingManualDeckBuild\n      || (!effectivePresentationUrl && workflowKey !== dismissedWorkflowKey && !!workflowAction && (!templateGuardEnabled || workflowAction !== 'templates')),\n    dirtyDraft: !!inputMessage.trim() || uploadedFiles.length > 0 || !!workflowBrief || templateBlueprintDirty",
      "    modalOpen: showOnboarding || topUpOpen || showComposerLibrary || !!pendingManualDeckBuild\n      || (!effectivePresentationUrl && workflowKey !== dismissedWorkflowKey && !!workflowAction),\n    dirtyDraft: !!inputMessage.trim() || uploadedFiles.length > 0 || !!workflowBrief || templateBlueprintDirty",
      "page.tsx:091-hunk-3"
    ],
    [
      "        <ThemePanel isOpen={workflowAction === 'theme' && !savedThemeWorkflowId && !isBuildMutating} onClose={() => setDismissedWorkflowKey(workflowKey)} presentationId={null} buildThemeSelection={buildThemeSelection} themeSync={themeSync} selectionLocked={generationSelectionsLocked || isBuildMutating} onBuildThemeChange={handleBuildThemeChange} />\n        <Dialog open={(!templateGuardEnabled && workflowAction === 'templates') || workflowAction === 'master'} onOpenChange={open => { if (!open) setDismissedWorkflowKey(workflowKey) }}>\n          <DialogContent data-studio-v4-dialog=\"workflow\"><DialogHeader><DialogTitle>{workflowAction === 'master' ? 'Open a deck to edit its footer and logo' : 'Choose a template'}</DialogTitle><DialogDescription>{workflowAction === 'master' ? 'Footer and logo belong to a presentation. Open an existing deck or build one with Director first.' : 'Choose the saved structure you want to reuse. Your message is sent only when you press Send.'}</DialogDescription></DialogHeader>",
      "        <ThemePanel isOpen={workflowAction === 'theme' && !savedThemeWorkflowId && !isBuildMutating} onClose={() => setDismissedWorkflowKey(workflowKey)} presentationId={null} buildThemeSelection={buildThemeSelection} themeSync={themeSync} selectionLocked={generationSelectionsLocked || isBuildMutating} onBuildThemeChange={handleBuildThemeChange} />\n        <Dialog open={workflowAction === 'templates' || workflowAction === 'master'} onOpenChange={open => { if (!open) setDismissedWorkflowKey(workflowKey) }}>\n          <DialogContent data-studio-v4-dialog=\"workflow\"><DialogHeader><DialogTitle>{workflowAction === 'master' ? 'Open a deck to edit its footer and logo' : 'Choose a template'}</DialogTitle><DialogDescription>{workflowAction === 'master' ? 'Footer and logo belong to a presentation. Open an existing deck or build one with Director first.' : 'Choose the saved structure you want to reuse. Your message is sent only when you press Send.'}</DialogDescription></DialogHeader>",
      "page.tsx:091-hunk-4"
    ]
  ],
  "app/help/page.tsx": [
    [
      "import { StudioHelpFrame, StudioSupportDraft, supportEmailDraftHref, supportEmailDraftText } from \"@/components/help/studio-help\"\nimport { isStudioTemplateGuardEnabled } from \"@/lib/studio-template-guard\"\nimport { useState } from \"react\"",
      "import { StudioHelpFrame, StudioSupportDraft, supportEmailDraftHref, supportEmailDraftText } from \"@/components/help/studio-help\"\nimport { useState } from \"react\"",
      "page.tsx:091-hunk-1"
    ],
    [
      "    },\n    ...(!isStudioTemplateGuardEnabled() ? [{\n      category: \"Getting Started\",",
      "    },\n    {\n      category: \"Getting Started\",",
      "page.tsx:091-hunk-2"
    ],
    [
      "      answer: LAUNCH_WORDING ? \"Yes. Upload a PowerPoint to turn it into a template, or save a finished deck as a template, then reuse it from the Templates page.\" : \"Absolutely! Visit the Templates page to browse professional starting points, then let the agents shape one into your deck.\"\n    }] : []),\n    {",
      "      answer: LAUNCH_WORDING ? \"Yes. Upload a PowerPoint to turn it into a template, or save a finished deck as a template, then reuse it from the Templates page.\" : \"Absolutely! Visit the Templates page to browse professional starting points, then let the agents shape one into your deck.\"\n    },\n    {",
      "page.tsx:091-hunk-3"
    ]
  ],
  "app/templates/page.tsx": [
    [
      "import { useState, useMemo } from 'react';\nimport { redirect } from 'next/navigation';\nimport { isStudioTemplateGuardEnabled } from '@/lib/studio-template-guard';\nimport { TemplateFilters as TFilters } from '@/types/template';",
      "import { useState, useMemo } from 'react';\nimport { TemplateFilters as TFilters } from '@/types/template';",
      "page.tsx:091-hunk-1"
    ],
    [
      "export default function TemplatesPage() {\n  if (isStudioTemplateGuardEnabled()) {\n    redirect('/dashboard');\n  }\n  const allTemplates = getAllTemplates();",
      "export default function TemplatesPage() {\n  const allTemplates = getAllTemplates();",
      "page.tsx:091-hunk-2"
    ]
  ],
  "components/builder/chat-input.tsx": [
    [
      "import {\n  isBlockedTemplateSlashCommand,\n  isStudioTemplateGuardEnabled,\n  TEMPLATE_GUARD_COMMAND_UNAVAILABLE,\n  TEMPLATE_GUARD_FAILED_CLEAR,",
      "import {\n  isStudioTemplateGuardEnabled,\n  TEMPLATE_GUARD_FAILED_CLEAR,",
      "chat-input.tsx:091-hunk-1"
    ],
    [
      "\n  const [templateSlashNotice, setTemplateSlashNotice] = useState<string | null>(null)\n  useEffect(() => {\n    if (templateSlashNotice) setTemplateSlashNotice(null)\n  }, [inputMessage]) // eslint-disable-line react-hooks/exhaustive-deps\n\n  const guardedSubmit = (e?: React.FormEvent) => {\n    if (isStudioTemplateGuardEnabled() && isBlockedTemplateSlashCommand(inputMessage)) {\n      e?.preventDefault()\n      setTemplateSlashNotice(TEMPLATE_GUARD_COMMAND_UNAVAILABLE)\n      return\n    }\n",
      "\n  const guardedSubmit = (e?: React.FormEvent) => {\n",
      "chat-input.tsx:091-hunk-2"
    ],
    [
      "    openTheme: () => { setThemeOpen(true); void refreshSavedThemes() }, themeBlocked: !user ? 'Sign in to choose a build theme.' : isLoadingSession ? 'Loading your conversation…' : templateSelectionLocked ? 'Build theme selection is locked for this deck.' : null, // CHAT-COMMANDS: /theme opens the theme popup as its button does (the same open state and the same saved-themes read), blocked for the same reasons\n    openTemplatePopup: () => popupSetter('template')(true), template: { available: !isStudioTemplateGuardEnabled() && Boolean((templateBuilderEnabled && onSelectTemplate) || onOpenComposerLibrary), saved: !isStudioTemplateGuardEnabled() && Boolean(templateBuilderEnabled && onSelectTemplate), blocked: !user || isLoadingSession ? 'Templates open once your conversation has loaded.' : templateSelectionLocked && !onOpenComposerLibrary ? 'Template selection is locked for this deck.' : null }, // CHAT-COMMANDS: /template opens the template popup (the picker's own open state), blocked as the picker's button is\n    research: { deep: researchEnabled, web: webSearchEnabled, locked: researchSettingsLocked, onDeep: onResearchEnabledChange, onWeb: onWebSearchEnabledChange, openOptions: () => setResearchOpen(true) }, // CHAT-COMMANDS: /research and /web are the options menu's switches: the same props, the same lock",
      "    openTheme: () => { setThemeOpen(true); void refreshSavedThemes() }, themeBlocked: !user ? 'Sign in to choose a build theme.' : isLoadingSession ? 'Loading your conversation…' : templateSelectionLocked ? 'Build theme selection is locked for this deck.' : null, // CHAT-COMMANDS: /theme opens the theme popup as its button does (the same open state and the same saved-themes read), blocked for the same reasons\n    openTemplatePopup: () => popupSetter('template')(true), template: { available: Boolean((templateBuilderEnabled && onSelectTemplate) || onOpenComposerLibrary), saved: Boolean(templateBuilderEnabled && onSelectTemplate), blocked: !user || isLoadingSession ? 'Templates open once your conversation has loaded.' : templateSelectionLocked && !onOpenComposerLibrary ? 'Template selection is locked for this deck.' : null }, // CHAT-COMMANDS: /template opens the template popup (the picker's own open state), blocked as the picker's button is\n    research: { deep: researchEnabled, web: webSearchEnabled, locked: researchSettingsLocked, onDeep: onResearchEnabledChange, onWeb: onWebSearchEnabledChange, openOptions: () => setResearchOpen(true) }, // CHAT-COMMANDS: /research and /web are the options menu's switches: the same props, the same lock",
      "chat-input.tsx:091-hunk-3"
    ],
    [
      "  ) : null\n  const templateSlashAlert = templateGuardEnabled && templateSlashNotice ? (\n    <div\n      data-studio-template-guard-slash=\"true\"\n      role=\"status\"\n      aria-live=\"polite\"\n      className=\"mb-2 flex items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200\"\n    >\n      <span>{templateSlashNotice}</span>\n      <button\n        type=\"button\"\n        aria-label=\"Dismiss template notice\"\n        onClick={() => setTemplateSlashNotice(null)}\n        className=\"shrink-0 text-amber-700 hover:text-amber-900 dark:text-amber-300\"\n      >\n        <X className=\"h-3 w-3\" />\n      </button>\n    </div>\n  ) : null\n  if (studioChatV2On()) { // CHAT-V2 (NEXT_PUBLIC_STUDIO_CHAT_V2, default off; PK-2012-K): the chat panel's new bottom box in place of the return below, fed by this composer's own state and handlers; off, this block never runs",
      "  ) : null\n  if (studioChatV2On()) { // CHAT-V2 (NEXT_PUBLIC_STUDIO_CHAT_V2, default off; PK-2012-K): the chat panel's new bottom box in place of the return below, fed by this composer's own state and handlers; off, this block never runs",
      "chat-input.tsx:091-hunk-4"
    ],
    [
      "    const v2HasTemplates = templateGuardEnabled ? false : Boolean((templateBuilderEnabled && onSelectTemplate) || onOpenComposerLibrary) // CHAT-V2: the template picker is offered when the toolbar offers it",
      "    const v2HasTemplates = templateGuardEnabled ? Boolean(onOpenComposerLibrary) : Boolean((templateBuilderEnabled && onSelectTemplate) || onOpenComposerLibrary) // CHAT-V2: the template picker is offered when the toolbar offers it",
      "chat-input.tsx:091-hunk-5"
    ],
    [
      "      above={<>{templateGuardNotice}{templateSlashAlert}{savedThemeRequestNotice && activeSavedThemeRequest ?",
      "      above={<>{templateGuardNotice}{savedThemeRequestNotice && activeSavedThemeRequest ?",
      "chat-input.tsx:091-hunk-6"
    ],
    [
      "      {templateGuardNotice}\n      {templateSlashAlert}\n      {/* Template Builder: locked-in template indicator */}",
      "      {templateGuardNotice}\n      {/* Template Builder: locked-in template indicator */}",
      "chat-input.tsx:091-hunk-7"
    ],
    [
      "              {/* Template Builder: reuse a saved template (sibling of attach) */}\n              {!templateGuardEnabled && ((templateBuilderEnabled && onSelectTemplate) || onOpenComposerLibrary) && (\n                <TemplatePicker onSelect={onSelectTemplate || (() => {})} disabled={!user || isLoadingSession}",
      "              {/* Template Builder: reuse a saved template (sibling of attach) */}\n              {((!templateGuardEnabled && templateBuilderEnabled && onSelectTemplate) || onOpenComposerLibrary) && (\n                <TemplatePicker onSelect={onSelectTemplate || (() => {})} disabled={!user || isLoadingSession}",
      "chat-input.tsx:091-hunk-8"
    ]
  ],
  "components/builder/chat/studio-chat-parity-more.tsx": [
    [
      "  listRef.current = input.listTemplates\n  const askTemplates = !isStudioTemplateGuardEnabled() && open && name === 'delete-template' && input.templateSaved\n  useEffect(() => {",
      "  listRef.current = input.listTemplates\n  const askTemplates = open && name === 'delete-template' && input.templateSaved\n  useEffect(() => {",
      "studio-chat-parity-more.tsx:091-hunk-1"
    ]
  ],
  "components/builder/chat/studio-chat-parity-workspace.tsx": [
    [
      "import type { CommandTrigger } from '@/lib/studio-chat-commands'\nimport { isStudioTemplateGuardEnabled } from '@/lib/studio-template-guard'\n",
      "import type { CommandTrigger } from '@/lib/studio-chat-commands'\n",
      "studio-chat-parity-workspace.tsx:091-hunk-1"
    ],
    [
      "  const trigger = input.enabled ? input.trigger : null\n  const templates = useWorkspaceTemplates(Boolean(!isStudioTemplateGuardEnabled() && trigger && input.menuOpen && trigger.name.toLowerCase() === 'template' && trigger.arg !== null), !isStudioTemplateGuardEnabled() && input.template.saved, input.listTemplates)\n",
      "  const trigger = input.enabled ? input.trigger : null\n  const templates = useWorkspaceTemplates(Boolean(trigger && input.menuOpen && trigger.name.toLowerCase() === 'template' && trigger.arg !== null), input.template.saved, input.listTemplates)\n",
      "studio-chat-parity-workspace.tsx:091-hunk-2"
    ]
  ],
  "components/builder/studio-first-run-actions.tsx": [
    [
      "import { StudioIntroductionButton } from \"@/components/builder/studio-introduction\"\nimport { isStudioTemplateGuardEnabled } from \"@/lib/studio-template-guard\"\nimport \"./studio-first-run.css\"",
      "import { StudioIntroductionButton } from \"@/components/builder/studio-introduction\"\nimport \"./studio-first-run.css\"",
      "studio-first-run-actions.tsx:091-hunk-1"
    ],
    [
      "      <StudioIntroductionButton className=\"studio-first-run-link\" />\n      {!isStudioTemplateGuardEnabled() && <Link href=\"/studio/templates\" className=\"studio-first-run-link\"><LayoutTemplate size={13} aria-hidden=\"true\" />Explore templates</Link>}\n      {process.env.NEXT_PUBLIC_STUDIO_DECK_IMPORT === \"true\" && <Link href=\"/dashboard?import=pptx\" className=\"studio-first-run-link\" data-studio-deck-import-builder=\"true\"><FileUp size={13} aria-hidden=\"true\" />Import a PowerPoint</Link>}",
      "      <StudioIntroductionButton className=\"studio-first-run-link\" />\n      <Link href=\"/studio/templates\" className=\"studio-first-run-link\"><LayoutTemplate size={13} aria-hidden=\"true\" />Explore templates</Link>\n      {process.env.NEXT_PUBLIC_STUDIO_DECK_IMPORT === \"true\" && <Link href=\"/dashboard?import=pptx\" className=\"studio-first-run-link\" data-studio-deck-import-builder=\"true\"><FileUp size={13} aria-hidden=\"true\" />Import a PowerPoint</Link>}",
      "studio-first-run-actions.tsx:091-hunk-2"
    ]
  ],
  "components/builder/studio-welcome-stage.tsx": [
    [
      "import { StudioIntroReplay } from '@/components/studio-intro-replay'\nimport { isStudioTemplateGuardEnabled } from '@/lib/studio-template-guard'\n",
      "import { StudioIntroReplay } from '@/components/studio-intro-replay'\n",
      "studio-welcome-stage.tsx:091-hunk-1"
    ],
    [
      "    </div>\n    <div className=\"studio-welcome-caption\"><span><Sparkles size={14} aria-hidden=\"true\" /> Start with a conversation</span>{studioIntroReplay ?? <StudioIntroReplay />}{!isStudioTemplateGuardEnabled() && <Link href=\"/studio/templates\"><LayoutTemplate size={14} aria-hidden=\"true\" />Explore templates</Link>}{process.env.NEXT_PUBLIC_STUDIO_DECK_IMPORT === 'true' && <Link href=\"/dashboard?import=pptx\" data-studio-deck-import-builder=\"true\"><FileUp size={14} aria-hidden=\"true\" />Import a PowerPoint</Link>}</div>\n  </div>",
      "    </div>\n    <div className=\"studio-welcome-caption\"><span><Sparkles size={14} aria-hidden=\"true\" /> Start with a conversation</span>{studioIntroReplay ?? <StudioIntroReplay />}<Link href=\"/studio/templates\"><LayoutTemplate size={14} aria-hidden=\"true\" />Explore templates</Link>{process.env.NEXT_PUBLIC_STUDIO_DECK_IMPORT === 'true' && <Link href=\"/dashboard?import=pptx\" data-studio-deck-import-builder=\"true\"><FileUp size={14} aria-hidden=\"true\" />Import a PowerPoint</Link>}</div>\n  </div>",
      "studio-welcome-stage.tsx:091-hunk-2"
    ]
  ],
  "components/layout/studio-phone-tab-bar.tsx": [
    [
      "import \"./studio-phone-polish.css\" // PHONE-POLISH\nimport { shouldHideStudioTemplatesSurface } from \"@/lib/studio-template-guard\"\n",
      "import \"./studio-phone-polish.css\" // PHONE-POLISH\n",
      "studio-phone-tab-bar.tsx:091-hunk-1"
    ],
    [
      "      <Link href=\"/dashboard\" data-studio-phone-tab=\"decks\" aria-current={current(\"decks\")}><FolderOpen aria-hidden=\"true\" /><span>{navLabels.decks}</span></Link>\n      {!shouldHideStudioTemplatesSurface() && <Link href=\"/studio/templates\" data-studio-phone-tab=\"templates\" aria-current={current(\"templates\")}><LayoutTemplate aria-hidden=\"true\" /><span>Templates</span></Link>}\n      <Link href=\"/studio/themes\" data-studio-phone-tab=\"themes\" aria-label=\"Themes & brand\" aria-current={current(\"themes\")}><Palette aria-hidden=\"true\" /><span>Themes</span></Link>",
      "      <Link href=\"/dashboard\" data-studio-phone-tab=\"decks\" aria-current={current(\"decks\")}><FolderOpen aria-hidden=\"true\" /><span>{navLabels.decks}</span></Link>\n      <Link href=\"/studio/templates\" data-studio-phone-tab=\"templates\" aria-current={current(\"templates\")}><LayoutTemplate aria-hidden=\"true\" /><span>Templates</span></Link>\n      <Link href=\"/studio/themes\" data-studio-phone-tab=\"themes\" aria-label=\"Themes & brand\" aria-current={current(\"themes\")}><Palette aria-hidden=\"true\" /><span>Themes</span></Link>",
      "studio-phone-tab-bar.tsx:091-hunk-2"
    ]
  ],
  "components/layout/studio-rail.tsx": [
    [
      "import { STUDIO_PAGE_CONSISTENCY_ENABLED, studioRailDetailsCurrent } from \"@/lib/studio-page-consistency\" // PAGE-CONSISTENCY (UX-10, NEXT_PUBLIC_STUDIO_PAGE_CONSISTENCY, default off)\nimport { shouldHideStudioTemplatesSurface } from \"@/lib/studio-template-guard\"\n",
      "import { STUDIO_PAGE_CONSISTENCY_ENABLED, studioRailDetailsCurrent } from \"@/lib/studio-page-consistency\" // PAGE-CONSISTENCY (UX-10, NEXT_PUBLIC_STUDIO_PAGE_CONSISTENCY, default off)\n",
      "studio-rail.tsx:091-hunk-1"
    ],
    [
      "        <StudioNavigationHint enabled label={navLabels.decks}><Link href=\"/dashboard\" aria-label={navLabels.decks} aria-current={pathname==='/dashboard' ? 'page' : undefined}><FolderOpen className=\"h-5 w-5\" /></Link></StudioNavigationHint>\n        {[{label:'Templates',href:'/studio/templates',Icon:LayoutTemplate},{label:'Themes & brand',href:'/studio/themes',Icon:Palette}].filter(({href}) => !(href === '/studio/templates' && shouldHideStudioTemplatesSurface())).map(({label,href,Icon}) => <StudioNavigationHint key={label} enabled label={label}><Link href={href} aria-label={label} aria-current={pathname===href ? 'page' : undefined}><Icon className=\"h-5 w-5\" /></Link></StudioNavigationHint>)}\n        <StudioNavigationHint enabled label={navLabels.knowledge}><Link href=\"/knowledge\" aria-label={navLabels.knowledge} aria-current={pathname==='/knowledge' ? 'page' : undefined}><Brain className=\"h-5 w-5\" /></Link></StudioNavigationHint>",
      "        <StudioNavigationHint enabled label={navLabels.decks}><Link href=\"/dashboard\" aria-label={navLabels.decks} aria-current={pathname==='/dashboard' ? 'page' : undefined}><FolderOpen className=\"h-5 w-5\" /></Link></StudioNavigationHint>\n        {[{label:'Templates',href:'/studio/templates',Icon:LayoutTemplate},{label:'Themes & brand',href:'/studio/themes',Icon:Palette}].map(({label,href,Icon}) => <StudioNavigationHint key={label} enabled label={label}><Link href={href} aria-label={label} aria-current={pathname===href ? 'page' : undefined}><Icon className=\"h-5 w-5\" /></Link></StudioNavigationHint>)}\n        <StudioNavigationHint enabled label={navLabels.knowledge}><Link href=\"/knowledge\" aria-label={navLabels.knowledge} aria-current={pathname==='/knowledge' ? 'page' : undefined}><Brain className=\"h-5 w-5\" /></Link></StudioNavigationHint>",
      "studio-rail.tsx:091-hunk-2"
    ]
  ],
  "components/marketing/v3-uat/pages/bring.tsx": [
    [
      "import { V3_CONTENT, showcaseAlt } from \"@/lib/marketing/v3-uat-view\"\nimport { isStudioTemplateGuardEnabled } from \"@/lib/studio-template-guard\"\n",
      "import { V3_CONTENT, showcaseAlt } from \"@/lib/marketing/v3-uat-view\"\n",
      "bring.tsx:091-hunk-1"
    ],
    [
      "\nfunction BringHero({ total = 6 }: { total?: number }) {\n  const c = copy.hero",
      "\nfunction BringHero() {\n  const c = copy.hero",
      "bring.tsx:091-hunk-2"
    ],
    [
      "    <a className=\"cue\" href=\"#how\" data-next>{c.cue}<i /></a>\n    <SlideChip number={1} total={total} label={c.label} />\n  </section>",
      "    <a className=\"cue\" href=\"#how\" data-next>{c.cue}<i /></a>\n    <SlideChip number={1} total={6} label={c.label} />\n  </section>",
      "bring.tsx:091-hunk-3"
    ],
    [
      "\nfunction Template({ total = 6 }: { total?: number }) {\n  const c = copy.template",
      "\nfunction Template() {\n  const c = copy.template",
      "bring.tsx:091-hunk-4"
    ],
    [
      "      </div>\n    </div><SlideChip number={2} total={total} label={c.label} />\n  </section>",
      "      </div>\n    </div><SlideChip number={2} total={6} label={c.label} />\n  </section>",
      "bring.tsx:091-hunk-5"
    ],
    [
      "\nfunction Knowledge({ number = 4, total = 6 }: { number?: number; total?: number }) {\n  const c = copy.knowledge",
      "\nfunction Knowledge() {\n  const c = copy.knowledge",
      "bring.tsx:091-hunk-6"
    ],
    [
      "      </div>\n    </div></div><SlideChip number={number} total={total} label={c.label} />\n  </section>",
      "      </div>\n    </div></div><SlideChip number={4} total={6} label={c.label} />\n  </section>",
      "bring.tsx:091-hunk-7"
    ],
    [
      "\nfunction InOut({ number = 5, total = 6 }: { number?: number; total?: number }) {\n  const c = copy.inout",
      "\nfunction InOut() {\n  const c = copy.inout",
      "bring.tsx:091-hunk-8"
    ],
    [
      "      <div className=\"io\" data-reveal style={reveal(3)}><div><h4>{c.in}</h4>{renderList(c.inputs)}</div><div><h4 style={{ color: \"var(--mint)\" }}>{c.out}</h4>{renderList(c.outputs)}</div></div>\n    </div><SlideChip number={number} total={total} label={c.label} />\n  </section>",
      "      <div className=\"io\" data-reveal style={reveal(3)}><div><h4>{c.in}</h4>{renderList(c.inputs)}</div><div><h4 style={{ color: \"var(--mint)\" }}>{c.out}</h4>{renderList(c.outputs)}</div></div>\n    </div><SlideChip number={5} total={6} label={c.label} />\n  </section>",
      "bring.tsx:091-hunk-9"
    ],
    [
      "\nfunction Close({ number = 6, total = 6 }: { number?: number; total?: number }) {\n  const c = copy.close",
      "\nfunction Close() {\n  const c = copy.close",
      "bring.tsx:091-hunk-10"
    ],
    [
      "      <p className=\"truthline\" data-reveal style={reveal(4)}><Link href=\"/auth/signin\">{c.code}</Link></p>\n    </div><FooterV3 /><SlideChip number={number} total={total} label={c.label} />\n  </section>",
      "      <p className=\"truthline\" data-reveal style={reveal(4)}><Link href=\"/auth/signin\">{c.code}</Link></p>\n    </div><FooterV3 /><SlideChip number={6} total={6} label={c.label} />\n  </section>",
      "bring.tsx:091-hunk-11"
    ],
    [
      "\nexport function UatBringPage() {\n  if (isStudioTemplateGuardEnabled()) {\n    return <main><BringHero total={5} /><Template total={5} /><Knowledge number={3} total={5} /><InOut number={4} total={5} /><Close number={5} total={5} /></main>\n  }\n  return <main><BringHero /><Template /><Library /><Knowledge /><InOut /><Close /></main>\n}",
      "\nexport function UatBringPage() { return <main><BringHero /><Template /><Library /><Knowledge /><InOut /><Close /></main> }",
      "bring.tsx:091-hunk-12"
    ]
  ],
  "components/marketing/v4/pages/bring.tsx": [
    [
      "import { BuildCta } from \"@/components/marketing/v3-uat/BuildCta\"\nimport { isStudioTemplateGuardEnabled } from \"@/lib/studio-template-guard\"\n\nexport function V4BringPage() {\n  const hideLibrary = isStudioTemplateGuardEnabled()\n  return (",
      "import { BuildCta } from \"@/components/marketing/v3-uat/BuildCta\"\n\nexport function V4BringPage() {\n  return (",
      "bring.tsx:091-hunk-1"
    ],
    [
      "      </section>\n      {!hideLibrary && <section className=\"slide slide--paper\" id=\"library\" data-snap=\"slide\" data-label=\"Library\" data-slide-label=\"Library\">\n        <div className=\"grain\" />",
      "      </section>\n      <section className=\"slide slide--paper\" id=\"library\" data-snap=\"slide\" data-label=\"Library\" data-slide-label=\"Library\">\n        <div className=\"grain\" />",
      "bring.tsx:091-hunk-2"
    ],
    [
      "        </div>\n      </section>}\n      <section className=\"slide slide--night tight\" id=\"any\" data-snap=\"slide\" data-slide-label=\"Any design\" data-label=\"Any design\">",
      "        </div>\n      </section>\n      <section className=\"slide slide--night tight\" id=\"any\" data-snap=\"slide\" data-slide-label=\"Any design\" data-label=\"Any design\">",
      "bring.tsx:091-hunk-3"
    ]
  ],
  "components/presentation-viewer.tsx": [
    [
      "              {/* PASS2-PK-FOUR item 4 (NEXT_PUBLIC_STUDIO_TEMPLATE_WORKSPACE, default off): Template ▾ moves next to Theme, below. */}\n              {studioShell && process.env.NEXT_PUBLIC_STUDIO_TEMPLATE_WORKSPACE === 'true' ? null : templateBuilderEnabled && !templateGuardToolbarEnabled ? (\n                reasonWrap(<DropdownMenu",
      "              {/* PASS2-PK-FOUR item 4 (NEXT_PUBLIC_STUDIO_TEMPLATE_WORKSPACE, default off): Template ▾ moves next to Theme, below. */}\n              {studioShell && process.env.NEXT_PUBLIC_STUDIO_TEMPLATE_WORKSPACE === 'true' ? null : templateBuilderEnabled && (!templateGuardToolbarEnabled || templateIngestEnabled) ? (\n                reasonWrap(<DropdownMenu",
      "presentation-viewer.tsx:091-hunk-1"
    ],
    [
      "                  Mode stay in its footer. It shares the divider's slot, so with the flag off every element keeps its place (and its ids). */}\n              {studioShell && process.env.NEXT_PUBLIC_STUDIO_TEMPLATE_WORKSPACE === 'true' && !templateGuardToolbarEnabled ? <>\n                {tabPausedWrap(<StudioTemplatePicker",
      "                  Mode stay in its footer. It shares the divider's slot, so with the flag off every element keeps its place (and its ids). */}\n              {studioShell && process.env.NEXT_PUBLIC_STUDIO_TEMPLATE_WORKSPACE === 'true' ? <>\n                {tabPausedWrap(<StudioTemplatePicker",
      "presentation-viewer.tsx:091-hunk-2"
    ]
  ],
  "components/studio-template-workspace/header.tsx": [
    [
      "import { StudioTemplateWorkspaceHost } from './workspace'\nimport { isStudioTemplateGuardEnabled, shouldHideStudioTemplatesSurface, TEMPLATE_GUARD_BLOCKED_GENERATION } from '@/lib/studio-template-guard'\n",
      "import { StudioTemplateWorkspaceHost } from './workspace'\nimport { isStudioTemplateGuardEnabled, TEMPLATE_GUARD_BLOCKED_GENERATION } from '@/lib/studio-template-guard'\n",
      "header.tsx:091-hunk-1"
    ],
    [
      "      <span className=\"div\" aria-hidden=\"true\" />\n      {shouldHideStudioTemplatesSurface() ? <span>Templates</span> : <Link href=\"/studio/templates\" prefetch={false}>Templates</Link>}\n      <span className=\"sep\" aria-hidden=\"true\">/</span>",
      "      <span className=\"div\" aria-hidden=\"true\" />\n      <Link href=\"/studio/templates\" prefetch={false}>Templates</Link>\n      <span className=\"sep\" aria-hidden=\"true\">/</span>",
      "header.tsx:091-hunk-2"
    ]
  ],
  "components/studio-template-workspace/picker.tsx": [
    [
      "  const [message, setMessage] = useState<string | null>(null)\n  const composerList = useComposerTemplates(Boolean(!templateGuardEnabled && onComposerTemplateAction && open && userKey))\n  useStudioTemplatePickerRequest(() => { if (!templateGuardEnabled) setOpen(true) }) // STUDIO-TEMPLATE-MATCH: Change on the badge opens this popover (flag off, nothing is requested)\n  const studioTemplateGroupShown = useStudioTemplateGroupShown() // STUDIO-TEMPLATE-MATCH: the \"Use with this deck\" group is on top, so today's list is the start of a new presentation",
      "  const [message, setMessage] = useState<string | null>(null)\n  const composerList = useComposerTemplates(Boolean(onComposerTemplateAction && open && userKey))\n  useStudioTemplatePickerRequest(() => setOpen(true)) // STUDIO-TEMPLATE-MATCH: Change on the badge opens this popover (flag off, nothing is requested)\n  const studioTemplateGroupShown = useStudioTemplateGroupShown() // STUDIO-TEMPLATE-MATCH: the \"Use with this deck\" group is on top, so today's list is the start of a new presentation",
      "picker.tsx:091-hunk-1"
    ],
    [
      "\n  if (templateGuardEnabled) return null\n\n  return (",
      "\n  return (",
      "picker.tsx:091-hunk-2"
    ]
  ],
  "content/docs.ts": [
    [
      "import { DocSection } from '@/types/docs';\nimport { isStudioTemplateGuardEnabled } from '@/lib/studio-template-guard';\n\nconst TEMPLATE_GUARD_ON = isStudioTemplateGuardEnabled();\n",
      "import { DocSection } from '@/types/docs';\n",
      "docs.ts:091-hunk-1"
    ],
    [
      "\n${TEMPLATE_GUARD_ON ? '' : '- Explore our [template gallery](/templates)\\n'}- Learn about [each AI agent](/docs/agent-reference)\n- Read [best practices](/docs/features) for better results",
      "\n- Explore our [template gallery](/templates)\n- Learn about [each AI agent](/docs/agent-reference)\n- Read [best practices](/docs/features) for better results",
      "docs.ts:091-hunk-2"
    ],
    [
      "\n${TEMPLATE_GUARD_ON ? `You have two options:\n\n### 1. Start from Scratch\nBest for: Unique presentations with specific requirements\n\nClick \"New deck\" and describe your needs in detail to the AI agents.\n\n### 2. Import Existing Content` : `You have three options:\n",
      "\nYou have three options:\n",
      "docs.ts:091-hunk-3"
    ],
    [
      "\n### 3. Import Existing Content`}\nBest for: Updating or redesigning existing presentations",
      "\n### 3. Import Existing Content\nBest for: Updating or redesigning existing presentations",
      "docs.ts:091-hunk-4"
    ],
    [
      "The Graphic Artist handles visual design. This agent:\n- ${TEMPLATE_GUARD_ON ? 'Selects slide layouts' : 'Selects layouts and templates'}\n- Chooses color schemes",
      "The Graphic Artist handles visual design. This agent:\n- Selects layouts and templates\n- Chooses color schemes",
      "docs.ts:091-hunk-5"
    ],
    [
      "3. Apply to all selected\n${TEMPLATE_GUARD_ON ? '' : `\n### Custom Templates",
      "3. Apply to all selected\n\n### Custom Templates",
      "docs.ts:091-hunk-6"
    ],
    [
      "3. Use in future presentations\n`}\nNeed help with editing? [Contact support →](/help)",
      "3. Use in future presentations\n\nNeed help with editing? [Contact support →](/help)",
      "docs.ts:091-hunk-7"
    ],
    [
      "- Essential decision making\n- Works with Scripter only${TEMPLATE_GUARD_ON ? '' : '\\n- Standard templates'}\n",
      "- Essential decision making\n- Works with Scripter only\n- Standard templates\n",
      "docs.ts:091-hunk-8"
    ],
    [
      "- Coordinates all 4 agents\n- Custom structures${TEMPLATE_GUARD_ON ? '' : '\\n- Industry-specific templates'}\n",
      "- Coordinates all 4 agents\n- Custom structures\n- Industry-specific templates\n",
      "docs.ts:091-hunk-9"
    ],
    [
      "\\`\\`\\`\n${TEMPLATE_GUARD_ON ? '' : `\n### Template Blending",
      "\\`\\`\\`\n\n### Template Blending",
      "docs.ts:091-hunk-10"
    ],
    [
      "\\`\\`\\`\n`}\n## Troubleshooting",
      "\\`\\`\\`\n\n## Troubleshooting",
      "docs.ts:091-hunk-11"
    ]
  ],
  "content/studio-p2-docs-facts.ts": [
    [
      "import type { StudioDocRule } from \"@/lib/studio-p2-docs\"\nimport { isStudioTemplateGuardEnabled } from \"@/lib/studio-template-guard\"\n\nconst DIRECTOR_PLAN_FROM = isStudioTemplateGuardEnabled()\n  ? `## Free vs. Pro Director\n\n### Free Tier\n- Basic structure planning\n- Essential decision making\n- Works with Content Generator only\n\n### Pro Tier\n- Advanced strategic planning\n- Complex multi-section presentations\n- Coordinates all 8 agents\n- Custom structures`\n  : `## Free vs. Pro Director\n\n### Free Tier\n- Basic structure planning\n- Essential decision making\n- Works with Content Generator only\n- Standard templates\n\n### Pro Tier\n- Advanced strategic planning\n- Complex multi-section presentations\n- Coordinates all 8 agents\n- Custom structures\n- Industry-specific templates`\n",
      "import type { StudioDocRule } from \"@/lib/studio-p2-docs\"\n",
      "studio-p2-docs-facts.ts:091-hunk-1"
    ],
    [
      "    doc: \"agent-reference/director-agent\",\n    from: DIRECTOR_PLAN_FROM,\n    to: `## The Director on Every Plan",
      "    doc: \"agent-reference/director-agent\",\n    from: `## Free vs. Pro Director\n\n### Free Tier\n- Basic structure planning\n- Essential decision making\n- Works with Content Generator only\n- Standard templates\n\n### Pro Tier\n- Advanced strategic planning\n- Complex multi-section presentations\n- Coordinates all 8 agents\n- Custom structures\n- Industry-specific templates`,\n    to: `## The Director on Every Plan",
      "studio-p2-docs-facts.ts:091-hunk-2"
    ]
  ],
  "lib/studio-chat-commands.ts": [
    [
      "    case 'template':\n      if (isStudioTemplateGuardEnabled() || !ctx.template.available) return cantYet(W.templateOffBody, 'template')\n      return ctx.template.blocked ? decline('notice', W.templateLockedTitle, ctx.template.blocked, 'template') : { kind: 'run', action: 'template' }",
      "    case 'template':\n      if (!ctx.template.available) return cantYet(W.templateOffBody, 'template')\n      return ctx.template.blocked ? decline('notice', W.templateLockedTitle, ctx.template.blocked, 'template') : { kind: 'run', action: 'template' }",
      "studio-chat-commands.ts:091-hunk-1"
    ]
  ],
  "lib/studio-chat-parity-more.ts": [
    [
      "  const available = isStudioTemplateGuardEnabled()\n    ? MORE_COMMANDS.filter(def => def.name !== 'switch-template' && def.name !== 'delete-template')\n    : MORE_COMMANDS",
      "  const available = isStudioTemplateGuardEnabled()\n    ? MORE_COMMANDS.filter(def => def.name !== 'switch-template')\n    : MORE_COMMANDS",
      "studio-chat-parity-more.ts:091-hunk-1"
    ],
    [
      "export async function emitMoreCommand(what: MoreRun, options: { scale?: number } = {}): Promise<ParityResult> {\n  if (isStudioTemplateGuardEnabled() && (what.name === 'switch-template' || what.name === 'delete-template')) return failed(W.templateOff)\n  const page = live",
      "export async function emitMoreCommand(what: MoreRun, options: { scale?: number } = {}): Promise<ParityResult> {\n  const page = live",
      "studio-chat-parity-more.ts:091-hunk-2"
    ]
  ],
  "lib/studio-chat-parity-workspace.ts": [
    [
      "    case 'template': {\n      if (isStudioTemplateGuardEnabled()) return TEMPLATE_GUARD_BLOCKED_GENERATION\n      const held = templateGeneral(state)",
      "    case 'template': {\n      const held = templateGeneral(state)",
      "studio-chat-parity-workspace.ts:091-hunk-1"
    ],
    [
      "      if (run.op === 'clear') return !template.active ? W.noTemplateChosen : template.locked ? W.templateLocked : null\n      if (template.locked) return W.templateLocked",
      "      if (run.op === 'clear') return !template.active ? W.noTemplateChosen : template.locked ? W.templateLocked : null\n      if (isStudioTemplateGuardEnabled()) return TEMPLATE_GUARD_BLOCKED_GENERATION\n      if (template.locked) return W.templateLocked",
      "studio-chat-parity-workspace.ts:091-hunk-2"
    ],
    [
      "    case 'template-mode': {\n      if (isStudioTemplateGuardEnabled()) return TEMPLATE_GUARD_BLOCKED_GENERATION\n      const held = modeGeneral(state)",
      "    case 'template-mode': {\n      if (isStudioTemplateGuardEnabled() && run.on) return TEMPLATE_GUARD_BLOCKED_GENERATION\n      const held = modeGeneral(state)",
      "studio-chat-parity-workspace.ts:091-hunk-3"
    ],
    [
      "  const available = guardOn\n    ? WORKSPACE_COMMANDS.filter(def => def.name !== 'template-mode' && def.name !== 'template')\n    : WORKSPACE_COMMANDS",
      "  const available = guardOn\n    ? WORKSPACE_COMMANDS.filter(def => def.name !== 'template-mode' && (def.name !== 'template' || Boolean(env.state.template?.active)))\n    : WORKSPACE_COMMANDS",
      "studio-chat-parity-workspace.ts:091-hunk-4"
    ]
  ],
  "lib/studio-template-guard.ts": [
    [
      "export const TEMPLATE_GUARD_FAILED_CLEAR = 'The template is still selected. Please try again.'\nexport const TEMPLATE_GUARD_COMMAND_UNAVAILABLE = \"Templates aren't available right now.\"\n\n// Piece 091 (CA2-2601 §E): Deckster's own future template catalogue (currently empty).\n// Saved user items NEVER count as a Deckster catalogue.\nexport const DECKSTER_TEMPLATE_CATALOGUE_ITEMS: readonly { id: string; name: string }[] = Object.freeze([])\n\nexport function hasDecksterTemplateCatalogue(): boolean {\n  return DECKSTER_TEMPLATE_CATALOGUE_ITEMS.length > 0\n}\n\nexport function shouldHideStudioTemplatesSurface(): boolean {\n  return isStudioTemplateGuardEnabled() && !hasDecksterTemplateCatalogue()\n}\n\nconst BLOCKED_TEMPLATE_SLASH_RE = /(?:^|\\s)\\/(?:template|template-mode|switch-template|delete-template)(?=$|\\s)/i\n\nexport function isBlockedTemplateSlashCommand(text: string): boolean {\n  if (typeof text !== 'string') return false\n  return BLOCKED_TEMPLATE_SLASH_RE.test(text.trim())\n}\n",
      "export const TEMPLATE_GUARD_FAILED_CLEAR = 'The template is still selected. Please try again.'\n",
      "studio-template-guard.ts:091-hunk-1"
    ]
  ],
  "next.config.mjs": [
    [
      "      { source: '/v3', destination: '/', permanent: false },\n      { source: '/templates', destination: process.env.NEXT_PUBLIC_STUDIO_TEMPLATE_GUARD_V1 === 'true' ? '/dashboard' : '/bring#library', permanent: false },\n      { source: '/examples', destination: process.env.NEXT_PUBLIC_STUDIO_TEMPLATE_GUARD_V1 === 'true' ? '/bring' : '/bring#library', permanent: false },\n      { source: '/integrations', destination: '/bring#inout', permanent: false },",
      "      { source: '/v3', destination: '/', permanent: false },\n      { source: '/templates', destination: '/bring#library', permanent: false },\n      { source: '/examples', destination: '/bring#library', permanent: false },\n      { source: '/integrations', destination: '/bring#inout', permanent: false },",
      "next.config.mjs:091-hunk-1"
    ]
  ]
}

function countOccurrences(text, needle) {
  if (!needle) return 0
  return text.split(needle).length - 1
}

export function stripTemplateSurfaces091Later(rel, text) {
  if (typeof text !== 'string') return text
  if (rel === REGISTRY) {
    return text.replace(/^.*import\('\.\/studio-091-template-surfaces-strip\.mjs'\).*\n/gm, '')
  }
  const filePairs = TEMPLATE_SURFACES_091_PAIRS[rel]
  if (!filePairs) return text
  let matched = 0
  for (const [after, , label] of filePairs) {
    const n = countOccurrences(text, after)
    assert.ok(n <= 1, `stripTemplateSurfaces091Later (${rel} :: ${label}): duplicate match (count=${n})`)
    if (n === 1) matched += 1
  }
  if (matched === 0) {
    for (const sig of TEMPLATE_SURFACES_091_SIGS[rel] || []) {
      assert.equal(text.includes(sig), false, `stripTemplateSurfaces091Later (${rel}): drifted (signature ${JSON.stringify(sig)} present)`)
    }
    return text
  }
  assert.equal(matched, filePairs.length, `stripTemplateSurfaces091Later (${rel}): partial match (${matched}/${filePairs.length})`)
  let out = text
  for (const [after, before, label] of filePairs) {
    const n = countOccurrences(out, after)
    assert.equal(n, 1, `stripTemplateSurfaces091Later (${rel} :: ${label}): expected exact 1 match, found ${n}`)
    out = out.replace(after, () => before)
  }
  return out
}
stripTemplateSurfaces091Later.stripFirst = true

/** Subtract ONLY the exact line-multiplicity delta of Piece 091 hunks from a raw -U0 git diff. */
export function stripTemplateSurfaces091Diff(rel, source, lines) {
  if (typeof source !== 'string' || !Object.hasOwn(TEMPLATE_SURFACES_091_PAIRS, rel)) return lines
  const stripped = stripTemplateSurfaces091Later(rel, source)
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
