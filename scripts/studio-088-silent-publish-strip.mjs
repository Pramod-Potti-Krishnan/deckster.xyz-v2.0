// Exact reverse-hunk strip for Piece 088 (silent publish) + Piece 081 (dialog) on current publish files.
// Pure zero-I/O test-only helper: operates on the current text of app/api/publish/route.ts,
// app/api/publish/[slug]/route.ts, and components/publish-dialog.tsx.
// Reverses strictly the exact 088 edits from b842a39f -> 9814f110 with unique matches,
// then the two existing 081 changes in components/publish-dialog.tsx (e3b918cf -> b842a39f),
// so historical 081 and 052 byte-pin comparisons against e3b918cf and b326b86e stay exact
// and fail closed on any changed cleanup branch, extra edit, or missing expected hunk.

export const PIECE_088_BASE_COMMIT = 'b842a39ff1a404a6bfcfcb4f09cbda0a808dfecd'
export const PIECE_088_COMMIT = '9814f1105fcca21d14574296223ad05691dbb503'

export const PIECE_088_PUBLISH_FILES = new Set([
  'app/api/publish/route.ts',
  'app/api/publish/[slug]/route.ts',
  'components/publish-dialog.tsx',
])

const HUNKS_088 = {
  'app/api/publish/route.ts': [
    [
      "import { resolveAuthoritativeSlotPresentationId } from '@/lib/studio-deck-bindings'; // PL-70 B3a\n\nfunction isStudioSilentPublishEnabled(): boolean {\n  try {\n    return process.env.NEXT_PUBLIC_STUDIO_SILENT_PUBLISH_ENABLED === 'true';\n  } catch {\n    return false;\n  }\n}\n\n/**\n * POST /api/publish\n",
      "import { resolveAuthoritativeSlotPresentationId } from '@/lib/studio-deck-bindings'; // PL-70 B3a\n\n/**\n * POST /api/publish\n",
    ],
    [
      "    const title = chatSession.title || 'Untitled presentation';\n    const passcodeHash =\n      passcode === undefined ? undefined : passcode.length > 0 ? hashPasscode(passcode) : null;\n    const silentPublish = isStudioSilentPublishEnabled();\n\n    let record: PublishedDeck | null = null;\n",
      "    const title = chatSession.title || 'Untitled presentation';\n    const passcodeHash =\n      passcode === undefined ? undefined : passcode.length > 0 ? hashPasscode(passcode) : null;\n\n    let record: PublishedDeck | null = null;\n",
    ],
    [
      "          ...(passcodeHash !== undefined ? { passcodeHash } : {}),\n          ...(allowPdf !== undefined ? { allowPdf } : {}),\n          ...(allowPptx !== undefined ? { allowPptx } : {}),\n          ...(silentPublish ? { narrationEnabled: false } : {}),\n        },\n      });\n      if (swap.count === 0) {\n",
      "          ...(passcodeHash !== undefined ? { passcodeHash } : {}),\n          ...(allowPdf !== undefined ? { allowPdf } : {}),\n          ...(allowPptx !== undefined ? { allowPptx } : {}),\n        },\n      });\n      if (swap.count === 0) {\n",
    ],
    [
      "            qaCorpusVersion: null,\n            ...(allowPdf !== undefined ? { allowPdf } : {}),\n            ...(allowPptx !== undefined ? { allowPptx } : {}),\n            ...(silentPublish ? { narrationEnabled: false } : {}),\n          },\n        });\n      } catch (error: any) {\n",
      "            qaCorpusVersion: null,\n            ...(allowPdf !== undefined ? { allowPdf } : {}),\n            ...(allowPptx !== undefined ? { allowPptx } : {}),\n          },\n        });\n      } catch (error: any) {\n",
    ],
  ],
  'app/api/publish/[slug]/route.ts': [
    [
      "import { isQaBackendConfigured } from '@/lib/publish/qa';\nimport type { QaCorpusBuildClaim } from '@/lib/publish/qa-corpus';\n\nfunction isStudioSilentPublishEnabled(): boolean {\n  try {\n    return process.env.NEXT_PUBLIC_STUDIO_SILENT_PUBLISH_ENABLED === 'true';\n  } catch {\n    return false;\n  }\n}\n\n/**\n * PATCH /api/publish/[slug]\n",
      "import { isQaBackendConfigured } from '@/lib/publish/qa';\nimport type { QaCorpusBuildClaim } from '@/lib/publish/qa-corpus';\n\n/**\n * PATCH /api/publish/[slug]\n",
    ],
    [
      "    // --- Narration -------------------------------------------------------\n    const silentPublish = isStudioSilentPublishEnabled();\n    if (typeof body.narrationEnabled === 'boolean') {\n      data.narrationEnabled = silentPublish ? false : body.narrationEnabled;\n    }\n",
      "    // --- Narration -------------------------------------------------------\n    if (typeof body.narrationEnabled === 'boolean') {\n      data.narrationEnabled = body.narrationEnabled;\n    }\n",
    ],
    [
      "        { status: 400 }\n      );\n    }\n\n    if (silentPublish) {\n      data.narrationEnabled = false;\n    }\n\n    // STUDIO_FROZEN_ROTATION_ENABLED (Piece 052, default OFF): changes to\n",
      "        { status: 400 }\n      );\n    }\n\n    // STUDIO_FROZEN_ROTATION_ENABLED (Piece 052, default OFF): changes to\n",
    ],
  ],
  'components/publish-dialog.tsx': [
    [
      "const STUDIO_PUBLISH = process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true'\nconst STUDIO_STOCK_ONLY_ENABLED = process.env.NEXT_PUBLIC_STUDIO_STOCK_ONLY_ENABLED === 'true'\nconst STUDIO_SILENT_PUBLISH_ENABLED = (() => {\n  try {\n    return process.env.NEXT_PUBLIC_STUDIO_SILENT_PUBLISH_ENABLED === 'true'\n  } catch {\n    return false\n  }\n})()\n// PASS2-PK-FOUR #1 (NEXT_PUBLIC_STUDIO_TOP_BAR_V2, default off): the Publish trigger carries the mockup's globe icon. Off: as before.\n",
      "const STUDIO_PUBLISH = process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true'\nconst STUDIO_STOCK_ONLY_ENABLED = process.env.NEXT_PUBLIC_STUDIO_STOCK_ONLY_ENABLED === 'true'\n// PASS2-PK-FOUR #1 (NEXT_PUBLIC_STUDIO_TOP_BAR_V2, default off): the Publish trigger carries the mockup's globe icon. Off: as before.\n",
    ],
    [
      "  const managementEligibilityRef = React.useRef({\n    owner: managementOwner,\n    qa: { available: record?.qaEnabled === true, occurrence: {} },\n    voice: { available: !STUDIO_SILENT_PUBLISH_ENABLED && record?.narrationEnabled === true, occurrence: {} },\n  })\n  if (managementEligibilityRef.current.owner !== managementOwner) {\n    managementEligibilityRef.current = {\n      owner: managementOwner,\n      qa: { available: record?.qaEnabled === true, occurrence: {} },\n      voice: { available: !STUDIO_SILENT_PUBLISH_ENABLED && record?.narrationEnabled === true, occurrence: {} },\n    }\n  } else {\n    if (managementEligibilityRef.current.qa.available !== (record?.qaEnabled === true)) {\n      managementEligibilityRef.current.qa = { available: record?.qaEnabled === true, occurrence: {} }\n    }\n    if (managementEligibilityRef.current.voice.available !== (!STUDIO_SILENT_PUBLISH_ENABLED && record?.narrationEnabled === true)) {\n      managementEligibilityRef.current.voice = { available: !STUDIO_SILENT_PUBLISH_ENABLED && record?.narrationEnabled === true, occurrence: {} }\n    }\n  }\n",
      "  const managementEligibilityRef = React.useRef({\n    owner: managementOwner,\n    qa: { available: record?.qaEnabled === true, occurrence: {} },\n    voice: { available: record?.narrationEnabled === true, occurrence: {} },\n  })\n  if (managementEligibilityRef.current.owner !== managementOwner) {\n    managementEligibilityRef.current = {\n      owner: managementOwner,\n      qa: { available: record?.qaEnabled === true, occurrence: {} },\n      voice: { available: record?.narrationEnabled === true, occurrence: {} },\n    }\n  } else {\n    if (managementEligibilityRef.current.qa.available !== (record?.qaEnabled === true)) {\n      managementEligibilityRef.current.qa = { available: record?.qaEnabled === true, occurrence: {} }\n    }\n    if (managementEligibilityRef.current.voice.available !== (record?.narrationEnabled === true)) {\n      managementEligibilityRef.current.voice = { available: record?.narrationEnabled === true, occurrence: {} }\n    }\n  }\n",
    ],
    [
      "  const handleManagementTabChange = useCallback((value: string) => {\n    const targetOccurrence = value === 'qa' ? qaOccurrence : value === 'voice' ? voiceOccurrence : null\n    if (!STUDIO_PUBLISH || !open || managementOwnerRef.current !== managementOwner\n      || !(STUDIO_SILENT_PUBLISH_ENABLED ? ['sharing', 'qa', 'viewer'] : ['sharing', 'qa', 'voice', 'viewer']).includes(value)\n      || !isManagementToolCurrent(managementTab.lastSettings, managementTab.toolOccurrence)\n      || !isManagementToolCurrent(value, targetOccurrence)) return\n",
      "  const handleManagementTabChange = useCallback((value: string) => {\n    const targetOccurrence = value === 'qa' ? qaOccurrence : value === 'voice' ? voiceOccurrence : null\n    if (!STUDIO_PUBLISH || !open || managementOwnerRef.current !== managementOwner\n      || !['sharing', 'qa', 'voice', 'viewer'].includes(value)\n      || !isManagementToolCurrent(managementTab.lastSettings, managementTab.toolOccurrence)\n      || !isManagementToolCurrent(value, targetOccurrence)) return\n",
    ],
    [
      "  const runWizard = useCallback(async (choices: WizardChoices) => {\n    const steps: WizardStepResult[] = STUDIO_SILENT_PUBLISH_ENABLED\n      ? [\n          { label: 'Publishing the deck', status: 'running' },\n          { label: 'Applying your settings', status: 'pending' },\n        ]\n      : [\n          { label: 'Publishing the deck', status: 'running' },\n          { label: 'Applying your settings', status: 'pending' },\n          {\n            label: 'Writing the script',\n            status: choices.narrationEnabled && choices.writeScript ? 'pending' : 'skipped',\n          },\n          {\n            label: 'Recording the narration',\n            status: choices.narrationEnabled && choices.recordNarration ? 'pending' : 'skipped',\n          },\n        ]\n    const update = (i: number, patch: Partial<WizardStepResult>) => {\n",
      "  const runWizard = useCallback(async (choices: WizardChoices) => {\n    const steps: WizardStepResult[] = [\n      { label: 'Publishing the deck', status: 'running' },\n      { label: 'Applying your settings', status: 'pending' },\n      {\n        label: 'Writing the script',\n        status: choices.narrationEnabled && choices.writeScript ? 'pending' : 'skipped',\n      },\n      {\n        label: 'Recording the narration',\n        status: choices.narrationEnabled && choices.recordNarration ? 'pending' : 'skipped',\n      },\n    ]\n    const update = (i: number, patch: Partial<WizardStepResult>) => {\n",
    ],
    [
      "      const settings = await fetch(`/api/publish/${deck.slug}`, {\n        method: 'PATCH',\n        headers: { 'Content-Type': 'application/json' },\n        body: JSON.stringify(\n          STUDIO_SILENT_PUBLISH_ENABLED\n            ? {\n                qaEnabled: choices.qaEnabled,\n                qaAutoAnswer: choices.qaAutoAnswer,\n                narrationEnabled: false,\n              }\n            : {\n                qaEnabled: choices.qaEnabled,\n                qaAutoAnswer: choices.qaAutoAnswer,\n                narrationEnabled: choices.narrationEnabled,\n                narrationBudgetMinutes: choices.narrationBudgetMinutes,\n                qaReserveMinutes: choices.qaReserveMinutes,\n              }\n        ),\n      })\n",
      "      const settings = await fetch(`/api/publish/${deck.slug}`, {\n        method: 'PATCH',\n        headers: { 'Content-Type': 'application/json' },\n        body: JSON.stringify({\n          qaEnabled: choices.qaEnabled,\n          qaAutoAnswer: choices.qaAutoAnswer,\n          narrationEnabled: choices.narrationEnabled,\n          narrationBudgetMinutes: choices.narrationBudgetMinutes,\n          qaReserveMinutes: choices.qaReserveMinutes,\n        }),\n      })\n",
    ],
    [
      "      if (!STUDIO_SILENT_PUBLISH_ENABLED && steps[2]?.status === 'pending') {\n        update(2, { status: 'running' })\n        const script = await fetch('/api/narration/script', {\n",
      "      if (steps[2].status === 'pending') {\n        update(2, { status: 'running' })\n        const script = await fetch('/api/narration/script', {\n",
    ],
    [
      "      if (!STUDIO_SILENT_PUBLISH_ENABLED && STUDIO_P2_PUBLISH && steps[3]?.status === 'pending') {\n        // NEXT_PUBLIC_STUDIO_P2_PUBLISH: recording starts only if the price, checked against the script just written, is not above what was ticked.\n",
      "      if (STUDIO_P2_PUBLISH && steps[3].status === 'pending') {\n        // NEXT_PUBLIC_STUDIO_P2_PUBLISH: recording starts only if the price, checked against the script just written, is not above what was ticked.\n",
    ],
    [
      "      if (!STUDIO_SILENT_PUBLISH_ENABLED && steps[3]?.status === 'pending') {\n        update(3, { status: 'running' })\n        const render = await fetch('/api/narration/render', {\n",
      "      if (steps[3].status === 'pending') {\n        update(3, { status: 'running' })\n        const render = await fetch('/api/narration/render', {\n",
    ],
    [
      "  const liveSettingsTabs = record ? (\n    <Tabs defaultValue=\"sharing\" className=\"w-full studio-publish-management\"\n      {...(STUDIO_PUBLISH ? { value: managementTab.active, onValueChange: handleManagementTabChange } : {})}>\n      <TabsList className={STUDIO_SILENT_PUBLISH_ENABLED ? 'grid w-full grid-cols-2' : 'grid w-full grid-cols-3'} aria-label=\"Published deck settings\">\n        <TabsTrigger value=\"sharing\">Sharing</TabsTrigger>\n",
      "  const liveSettingsTabs = record ? (\n    <Tabs defaultValue=\"sharing\" className=\"w-full studio-publish-management\"\n      {...(STUDIO_PUBLISH ? { value: managementTab.active, onValueChange: handleManagementTabChange } : {})}>\n      <TabsList className=\"grid w-full grid-cols-3\" aria-label=\"Published deck settings\">\n        <TabsTrigger value=\"sharing\">Sharing</TabsTrigger>\n",
    ],
    [
      "        {!STUDIO_SILENT_PUBLISH_ENABLED && (\n          <TabsTrigger value=\"voice\" aria-describedby={STUDIO_PUBLISH && !record.narrationEnabled ? 'publish-feature-help' : undefined} disabled={!record.narrationEnabled} title={!record.narrationEnabled ? 'Turn on narration in Sharing to choose a voice' : undefined}>\n            Voice\n            {STUDIO_PUBLISH && !record.narrationEnabled && <span className=\"studio-publish-off\">Off</span>}\n            {record.narrationEnabled && (\n              <span\n                aria-label=\"on\"\n                className=\"ml-1.5 h-1.5 w-1.5 rounded-full bg-emerald-500\"\n              />\n            )}\n          </TabsTrigger>\n        )}\n        {STUDIO_PUBLISH && <TabsTrigger value=\"viewer\" data-studio-publish-viewer-tab=\"true\">Viewer page</TabsTrigger>}\n      </TabsList>\n      {STUDIO_PUBLISH && (STUDIO_SILENT_PUBLISH_ENABLED ? !record.qaEnabled : (!record.qaEnabled || !record.narrationEnabled)) && (\n        <p id=\"publish-feature-help\" className=\"studio-publish-tab-hint\">Turn on {STUDIO_SILENT_PUBLISH_ENABLED ? 'questions' : (!record.qaEnabled && !record.narrationEnabled ? 'questions or narration' : !record.qaEnabled ? 'questions' : 'narration')} in Sharing to open its settings.</p>\n      )}\n",
      "        <TabsTrigger value=\"voice\" aria-describedby={STUDIO_PUBLISH && !record.narrationEnabled ? 'publish-feature-help' : undefined} disabled={!record.narrationEnabled} title={!record.narrationEnabled ? 'Turn on narration in Sharing to choose a voice' : undefined}>\n          Voice\n          {STUDIO_PUBLISH && !record.narrationEnabled && <span className=\"studio-publish-off\">Off</span>}\n          {record.narrationEnabled && (\n            <span\n              aria-label=\"on\"\n              className=\"ml-1.5 h-1.5 w-1.5 rounded-full bg-emerald-500\"\n            />\n          )}\n        </TabsTrigger>\n        {STUDIO_PUBLISH && <TabsTrigger value=\"viewer\" data-studio-publish-viewer-tab=\"true\">Viewer page</TabsTrigger>}\n      </TabsList>\n      {STUDIO_PUBLISH && (!record.qaEnabled || !record.narrationEnabled) && (\n        <p id=\"publish-feature-help\" className=\"studio-publish-tab-hint\">Turn on {!record.qaEnabled && !record.narrationEnabled ? 'questions or narration' : !record.qaEnabled ? 'questions' : 'narration'} in Sharing to open its settings.</p>\n      )}\n",
    ],
    [
      "      {!STUDIO_SILENT_PUBLISH_ENABLED && (\n        <TabsContent value=\"voice\" className=\"mt-4 studio-publish-voice\">\n          <NarrationVoicePicker\n            sessionId={sessionId}\n            slideCount={slideCount ?? null}\n            slug={record.slug}\n            hasBudget={Boolean(record.narrationBudgetMinutes)}\n          />\n          {!STUDIO_STOCK_ONLY_ENABLED && STUDIO_COMP3_FLOATING_TILE_ENABLED && (\n            <PublishCompanionOptInSwitches\n              deckKey={record.slug || sessionId}\n              disabled={busy}\n            />\n          )}\n        </TabsContent>\n      )}\n",
      "      <TabsContent value=\"voice\" className=\"mt-4 studio-publish-voice\">\n        <NarrationVoicePicker\n          sessionId={sessionId}\n          slideCount={slideCount ?? null}\n          slug={record.slug}\n          hasBudget={Boolean(record.narrationBudgetMinutes)}\n        />\n        {!STUDIO_STOCK_ONLY_ENABLED && STUDIO_COMP3_FLOATING_TILE_ENABLED && (\n          <PublishCompanionOptInSwitches\n            deckKey={record.slug || sessionId}\n            disabled={busy}\n          />\n        )}\n      </TabsContent>\n",
    ],
    [
      "                {STUDIO_P2_PUBLISH ? <span>{questionsFact(record!.qaEnabled, p2Facts.questions)}</span> : <span>Questions: {record!.qaEnabled ? 'on' : 'off'}</span>}\n                {!STUDIO_SILENT_PUBLISH_ENABLED && (STUDIO_P2_PUBLISH ? <span>{narrationFact(record!.narrationEnabled, p2Facts.narration)}</span> : <span>Narration: {record!.narrationEnabled ? 'on' : 'off'}</span>)}\n              </div>\n",
      "                {STUDIO_P2_PUBLISH ? <span>{questionsFact(record!.qaEnabled, p2Facts.questions)}</span> : <span>Questions: {record!.qaEnabled ? 'on' : 'off'}</span>}\n                {STUDIO_P2_PUBLISH ? <span>{narrationFact(record!.narrationEnabled, p2Facts.narration)}</span> : <span>Narration: {record!.narrationEnabled ? 'on' : 'off'}</span>}\n              </div>\n",
    ],
  ],
}

const HUNKS_081_DIALOG = [
  [
    "const STUDIO_PUBLISH = process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true'\nconst STUDIO_STOCK_ONLY_ENABLED = process.env.NEXT_PUBLIC_STUDIO_STOCK_ONLY_ENABLED === 'true'\n// PASS2-PK-FOUR #1 (NEXT_PUBLIC_STUDIO_TOP_BAR_V2, default off): the Publish trigger carries the mockup's globe icon. Off: as before.\n",
    "const STUDIO_PUBLISH = process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true'\n// PASS2-PK-FOUR #1 (NEXT_PUBLIC_STUDIO_TOP_BAR_V2, default off): the Publish trigger carries the mockup's globe icon. Off: as before.\n",
  ],
  [
    "        {!STUDIO_STOCK_ONLY_ENABLED && STUDIO_COMP3_FLOATING_TILE_ENABLED && (\n          <PublishCompanionOptInSwitches\n            deckKey={record.slug || sessionId}\n            disabled={busy}\n          />\n        )}\n",
    "        {STUDIO_COMP3_FLOATING_TILE_ENABLED && (\n          <PublishCompanionOptInSwitches\n            deckKey={record.slug || sessionId}\n            disabled={busy}\n          />\n        )}\n",
  ],
]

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

function applyExactUniqueHunks(label, text, hunks) {
  let out = text
  for (let i = 0; i < hunks.length; i += 1) {
    const [after, before] = hunks[i]
    const n = countOccurrences(out, after)
    if (n !== 1) {
      throw new Error(`${label}: expected hunk #${i} exactly once, found ${n}`)
    }
    out = out.replace(after, () => before)
  }
  return out
}

export function strip088SilentPublish(rel, text) {
  if (typeof text !== 'string' || !Object.hasOwn(HUNKS_088, rel)) return text
  let out = applyExactUniqueHunks(`strip088SilentPublish(${rel}) [088]`, text, HUNKS_088[rel])
  if (rel === 'components/publish-dialog.tsx') {
    out = applyExactUniqueHunks(`strip088SilentPublish(${rel}) [081]`, out, HUNKS_081_DIALOG)
  }
  return out
}
