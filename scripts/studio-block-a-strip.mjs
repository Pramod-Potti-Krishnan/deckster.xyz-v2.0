// BUILD-LEAD (Block A Studio Join, CA2-2378 §B): exact reverse-hunk strip for joined Block A product changes
// (b2f4f798ab0e168978a02cc2b5c0967971dd86d5..5130fcfd267dac47c148b2146915d5d7dac66cb3).
// Plain node, no imports, nothing read from disk or git here.
//
// Rules enforced per CHIEF CA2-2378 §B:
//   1. Every [after, before] span is copied word-for-word from `git diff b2f4f798..5130fcfd` (or the test-renewal diff for renewed test files pinned by older strips).
//   2. Every active hunk must appear EXACTLY ONCE in the file (duplicate or drifted/partial match throws -> RED, never skipped).
//   3. Unrelated lines are never touched, so mutating any unrelated line in a pinned product file turns its pin check RED.
//   4. Pieces 001 and 012 test files stay untouched; Piece 001's test reads this strip automatically via studio-later-changes.mjs.

import { stripJoinStudio3 } from './studio-join3-strip.mjs' // JOIN3-STRIP: peel 055->054 on presentation-viewer.tsx ahead of Block A hunk #4

export const BLOCK_A_BASE_COMMIT = "b2f4f798ab0e168978a02cc2b5c0967971dd86d5"
export const BLOCK_A_JOIN_COMMIT = "5130fcfd267dac47c148b2146915d5d7dac66cb3"
const REGISTRY = 'scripts/studio-later-changes.mjs'
const APP_TEXT_STRIP = 'scripts/studio-app-text-strip.mjs'

export const BLOCK_A_SCOPE_FILES = new Set([
  "app/admin/layout.tsx",
  "app/api/admin/cleanup-sessions/route.ts",
  "app/api/admin/coupons/[id]/route.ts",
  "app/api/admin/coupons/route.ts",
  "app/api/admin/users/approve/route.ts",
  "app/api/admin/users/route.ts",
  "app/api/composer-library/[...path]/route.ts",
  "app/api/downloads/access-token/route.ts",
  "app/api/narration/manifest/route.ts",
  "app/api/narration/speak/route.ts",
  "app/api/presentations/[id]/duplicate/route.ts",
  "app/api/presentations/[id]/viewer-ticket/route.ts",
  "app/api/publish/[slug]/ask/route.ts",
  "app/api/publish/[slug]/download/[format]/route.ts",
  "app/api/publish/[slug]/qa-corpus/route.ts",
  "app/api/publish/[slug]/qa-sources/route.ts",
  "app/api/publish/[slug]/rotate/route.ts",
  "app/api/publish/[slug]/route.ts",
  "app/api/publish/[slug]/thread/[token]/route.ts",
  "app/api/publish/[slug]/unlock/route.ts",
  "app/api/publish/route.ts",
  "app/api/researcher/session-token/route.ts",
  "app/api/researcher/upload/[step]/route.ts",
  "app/api/sessions/[id]/messages/route.ts",
  "app/api/sessions/[id]/route.ts",
  "app/api/studio/voice/speak/route.ts",
  "app/api/studio/voice/transcribe/route.ts",
  "app/p/[slug]/page.tsx",
  "app/p/[slug]/q/[token]/page.tsx",
  "components/builder/studio-format-inspector.tsx",
  "components/presentation-viewer.tsx",
  "components/presenter-question.tsx",
  "components/publish-passcode-gate.tsx",
  "components/publish-qa-settings.tsx",
  "components/publish-wizard.tsx",
  "components/publish/companion-qa-helper.tsx",
  "components/published-presenter.tsx",
  "components/published-qa-panel.tsx",
  "components/published-viewer.tsx",
  "components/textbox-format-panel/index.tsx",
  "cripts/studio-app-text-strip.mjs",
  "lib/api-hardening.ts",
  "lib/billing/stripe-webhook.ts",
  "lib/publish/layout.ts",
  "lib/publish/qa-corpus.ts",
  "lib/publish/qa-limits.ts",
  "lib/publish/qa-owner.ts",
  "lib/publish/qa-serialize.ts",
  "lib/publish/qa.ts",
  "lib/publish/serialize.ts",
  "lib/studio-shortcuts.ts",
  "lib/studio-templates-live-relay.ts",
  "middleware.ts",
  "scripts/fixtures/qa-researcher-fixture-server.py",
  "scripts/studio-app-text-strip.mjs",
  "scripts/studio-block-a-strip.mjs",
  "scripts/studio-bulk-edit-undo-strip.mjs",
  "scripts/studio-later-changes.mjs",
  "scripts/studio-narration-extra-strip.mjs",
  "scripts/test-admin-email-guard.mjs",
  "scripts/test-composer-ditto.mjs",
  "scripts/test-composer-library.mjs",
  "scripts/test-composer-long-brief.mjs",
  "scripts/test-edit-exit-009.mjs",
  "scripts/test-export-view-only.mjs",
  "scripts/test-fe0-public-viewer.mjs",
  "scripts/test-format-no-mock.mjs",
  "scripts/test-messages-scoped-batch.mjs",
  "scripts/test-narration-voices.mjs",
  "scripts/test-presenter-question.mjs",
  "scripts/test-publish-passcode-gate.mjs",
  "scripts/test-published-slow-download.mjs",
  "scripts/test-qa-ask-gates.mjs",
  "scripts/test-qa-file-consent-acceptance.mjs",
  "scripts/test-qa-limits.mjs",
  "scripts/test-qa-serialize.mjs",
  "scripts/test-route-duration-manifest.mjs",
  "scripts/test-signin-legal-navigation.mjs",
  "scripts/test-studio-api-hardening.mjs",
  "scripts/test-studio-arrange.mjs",
  "scripts/test-studio-billing-security.mjs",
  "scripts/test-studio-director-rest-sign.mjs",
  "scripts/test-studio-first-paint-viewer.mjs",
  "scripts/test-studio-flip-enablers.mjs",
  "scripts/test-studio-p2-account.mjs",
  "scripts/test-studio-p2-admin.mjs",
  "scripts/test-studio-p2-publish.mjs",
  "scripts/test-studio-pl46-edit-scope.mjs",
  "scripts/test-studio-pl70-b1-server-duplicate.mjs",
  "scripts/test-studio-pl70-session-patch-allowlist.mjs",
  "scripts/test-studio-row5-server-auth.mjs",
  "scripts/test-studio-template-admission-report.mjs",
  "scripts/test-studio-templates-live.mjs",
  "scripts/test-studio-textbox-padding-reachable.mjs",
  "scripts/test-studio-upload-session-token.mjs",
  "scripts/test-studio-voice-provider-adapter.mjs",
  "scripts/test-studio-voice-speech-routes.mjs",
  "vercel.json"
])

/**
 * Map of pinned product file -> array of [afterSpan, beforeSpan, distinctiveAddedLineOrNull],
 * word-for-word from `git diff b2f4f798..5130fcfd`, context-collision-free in both forward and reverse strip orders.
 */
export const BLOCK_A_HUNKS = {
  "lib/api-hardening.ts": [
    [
      " * requireApprovedUser is unconditional (no off path) and always reads the live DB verdict.\n * The wider owner and admin helpers remain gated by STUDIO_API_HARDENING_V1_ENABLED (exact \"true\", default off).\n",
      " * Every helper is a no-op while STUDIO_API_HARDENING_V1_ENABLED is not exactly \"true\": it returns null (= proceed)\n * before reading the session or the database, so a route that calls it behaves exactly as it did before.\n",
      " * requireApprovedUser is unconditional (no off path) and always reads the live DB verdict.\n"
    ],
    [
      "export async function requireApprovedUser(): Promise<NextResponse | null> {\n  const session = await getServerSession(authOptions)\n",
      "export async function requireApprovedUser(): Promise<NextResponse | null> {\n  if (!isApiHardeningEnabled()) return null\n  const session = await getServerSession(authOptions)\n",
      null
    ],
    [
      "  return verdict.allowed\n    ? null\n    : NextResponse.json({ error: verdict.error }, { status: verdict.status, headers: { 'Cache-Control': 'no-store' } })\n",
      "  return verdict.allowed ? null : NextResponse.json({ error: verdict.error }, { status: verdict.status })\n",
      "  return verdict.allowed\n"
    ]
  ],
  "components/presentation-viewer.tsx": [
    [
      "      let response: any\n      if (isEditMode) {\n        response = await sendCommand(iframeRef.current, 'exitEditMode')\n      } else {\n        response = await sendCommand(iframeRef.current, 'enterEditMode')\n      }\n      if (typeof response?.isEditing === 'boolean') {\n        setIsEditMode(response.isEditing)\n        onEditModeChange?.(response.isEditing)\n        debugLog(`✏️ Edit mode: ${response.isEditing ? 'ON' : 'OFF'}`)\n      } else {\n        setIsEditMode(prev => !prev)\n        onEditModeChange?.(!isEditMode)\n        debugLog(`✏️ Edit mode: ${!isEditMode ? 'ON' : 'OFF'}`)\n      }\n",
      "      if (isEditMode) {\n        await sendCommand(iframeRef.current, 'exitEditMode')\n      } else {\n        await sendCommand(iframeRef.current, 'enterEditMode')\n      }\n      setIsEditMode(prev => !prev)\n      onEditModeChange?.(!isEditMode)\n      debugLog(`✏️ Edit mode: ${!isEditMode ? 'ON' : 'OFF'}`)\n",
      "      let response: any\n"
    ],
    [
      "  const hasOpenEscapeDialogRef = useRef(false)\n  hasOpenEscapeDialogRef.current = Boolean(\n    showDeleteDialog\n    || showTemplateSave\n    || showTemplateIngest\n    || showVersionHistory\n    || versionHistoryV2Open\n    || showPresentationSettings\n    || showThemePanel\n    || toolbarTemplateMenuOpen\n    || toolbarTemplatePickerOpen,\n  )\n\n",
      "",
      "  const hasOpenEscapeDialogRef = useRef(false)\n"
    ],
    [
      "        case 'Escape': {\n          if (e.defaultPrevented || e.isComposing || e.keyCode === 229) break\n          if (isFullscreenRef.current || Boolean(document.fullscreenElement)) break\n          if (hasOpenEscapeDialogRef.current) break\n          const openDialogNodes = document.querySelectorAll(\n            '[role=\"dialog\"], [role=\"alertdialog\"], [aria-modal=\"true\"], [role=\"menu\"][data-state=\"open\"], [role=\"listbox\"][data-state=\"open\"]',\n          )\n          const hasVisibleDomDialog = Array.from(openDialogNodes).some((node) => {\n            const el = node as HTMLElement\n            if (el.hidden || el.hasAttribute?.('hidden')) return false\n            if (el.getAttribute?.('aria-hidden') === 'true') return false\n            if (el.getAttribute?.('data-state') === 'closed') return false\n            if (el.style?.display === 'none' || el.style?.visibility === 'hidden') return false\n            if (el.classList?.contains?.('hidden')) return false\n            return true\n          })\n          if (hasVisibleDomDialog) break\n          if (!isEditMode) break\n          e.preventDefault()\n          void handleToggleEditModeButton(false)\n          break\n        }\n",
      "        case 'Escape':\n          e.preventDefault()\n          handleToggleOverview()\n          break\n",
      "        case 'Escape': {\n"
    ],
    [
      "  }, [handleNextSlide, handlePrevSlide, isEditMode, handleForceSave, handleToggleGrid, handleToggleBorders, handleToggleEditModeButton, isGenerating, studioShell])\n",
      "  }, [handleNextSlide, handlePrevSlide, handleToggleOverview, isEditMode, handleForceSave, handleToggleGrid, handleToggleBorders, handleToggleEditModeButton, isGenerating, studioShell])\n",
      "  }, [handleNextSlide, handlePrevSlide, isEditMode, handleForceSave, handleToggleGrid, handleToggleBorders, handleToggleEditModeButton, isGenerating, studioShell])\n"
    ],
    [
      "  // Listen for edit mode transitions from the active viewer iframe\n  useEffect(() => {\n    const handleMessage = (event: MessageEvent) => {\n      if (!VIEWER_ORIGIN || LAYOUT_URL_CONFIG_ERROR || !isTrustedLayoutViewerMessage(event, iframeRef.current, VIEWER_ORIGIN)) return\n      if (event.data?.type !== 'editModeChanged' || typeof event.data.isEditing !== 'boolean') return\n      const nextEditing = event.data.isEditing\n      setIsEditMode(nextEditing)\n      onEditModeChangeRef.current?.(nextEditing)\n      debugLog(`✏️ Edit mode changed by viewer: ${nextEditing ? 'ON' : 'OFF'}`)\n    }\n\n    window.addEventListener('message', handleMessage)\n    return () => window.removeEventListener('message', handleMessage)\n  }, [])\n\n",
      "",
      "  // Listen for edit mode transitions from the active viewer iframe\n"
    ]
  ],
  "components/publish-wizard.tsx": [
    [
      "    qaAutoAnswer:\n      record?.qaEnabled &&\n      record.qaCorpusStatus !== 'ready' &&\n      record.qaCorpusStatus !== 'partial' &&\n      record.qaCorpusStatus !== 'slides_ready'\n        ? record.qaAutoAnswer === true\n        : false,\n",
      "    qaAutoAnswer: record?.qaAutoAnswer ?? true,\n",
      "    qaAutoAnswer:\n"
    ],
    [
      "              onChange={(v) =>\n                setChoices((prev) => ({\n                  ...prev,\n                  qaEnabled: v,\n                  qaAutoAnswer: false,\n                }))\n              }\n",
      "              onChange={(v) => set('qaEnabled', v)}\n",
      "              onChange={(v) =>\n"
    ]
  ],
  "app/api/sessions/[id]/messages/route.ts": [
    [
      "function isUniqueConstraintError(error: unknown): boolean {\n  return (\n    typeof error === 'object' &&\n    error !== null &&\n    (error as { code?: unknown }).code === 'P2002'\n  );\n}\n\n",
      "",
      "function isUniqueConstraintError(error: unknown): boolean {\n"
    ],
    [
      "    // Log batch count without message text previews\n    console.log(`[API] Saving ${messages.length} messages to session ${sessionId}`);\n\n    // Batch save messages scoped to the verified session\n    const results = await Promise.allSettled(\n      messages.map(async (msg: any) => {\n        if (!msg || typeof msg.id !== 'string' || msg.id.length === 0) {\n          throw new Error('Message save failed');\n        }\n\n        const timestamp = new Date(msg.timestamp);\n        const updateData = {\n          // Only update if content might have changed\n          payload: msg.payload,\n          // Only update userText if new value is provided (don't overwrite with null)\n          ...(msg.userText ? { userText: msg.userText } : {})\n        };\n\n        const updated = await prisma.chatMessage.updateMany({\n          where: { id: msg.id, sessionId },\n          data: updateData\n        });\n\n        if (updated.count > 0) {\n          return timestamp;\n        }\n\n        try {\n          await prisma.chatMessage.create({\n            data: {\n              id: msg.id,\n              sessionId,\n              messageType: msg.messageType,\n              timestamp,\n              payload: msg.payload,\n              userText: msg.userText || null\n            }\n          });\n          return timestamp;\n        } catch (error) {\n          if (isUniqueConstraintError(error)) {\n            const retried = await prisma.chatMessage.updateMany({\n              where: { id: msg.id, sessionId },\n              data: updateData\n            });\n            if (retried.count > 0) {\n              return timestamp;\n            }\n            throw new Error('Message save failed');\n          }\n          throw error;\n        }\n",
      "    // Log received messages for debugging\n    console.log(`[API] Saving ${messages.length} messages to session ${sessionId}`);\n    messages.forEach((msg, i) => {\n      if (msg.userText) {\n        console.log(`[API] Message ${i} (${msg.id}): userText = \"${msg.userText.substring(0, 30)}...\"`);\n      }\n    });\n\n    // Batch insert messages with deduplication (upsert)\n    const results = await Promise.allSettled(\n      messages.map(async (msg: any) => {\n        return prisma.chatMessage.upsert({\n          where: { id: msg.id },\n          update: {\n            // Only update if content might have changed\n            payload: msg.payload,\n            // FIXED: Only update userText if new value is provided (don't overwrite with null)\n            ...(msg.userText ? { userText: msg.userText } : {})\n          },\n          create: {\n            id: msg.id,\n            sessionId: sessionId,\n            messageType: msg.messageType,\n            timestamp: new Date(msg.timestamp),\n            payload: msg.payload,\n            userText: msg.userText || null\n          }\n        });\n",
      "    // Log batch count without message text previews\n"
    ],
    [
      "    const fulfilledTimestamps = results\n      .filter((r): r is PromiseFulfilledResult<Date> => r.status === 'fulfilled')\n      .map(r => r.value);\n    const successful = fulfilledTimestamps.length;\n    const failed = results.length - successful;\n\n    // Advance session lastMessageAt atomically using successful rows only\n    if (successful > 0) {\n      const validTimestamps = fulfilledTimestamps.filter(\n        t => !Number.isNaN(t.getTime())\n      );\n\n      if (validTimestamps.length > 0) {\n        const latestTimestamp = validTimestamps.reduce((latest, msgTime) => {\n          return msgTime > latest ? msgTime : latest;\n        });\n        const now = new Date();\n        const advanced = await prisma.chatSession.updateMany({\n          where: {\n            id: sessionId,\n            userId: user.id,\n            OR: [\n              { lastMessageAt: null },\n              { lastMessageAt: { lt: latestTimestamp } }\n            ]\n          },\n          data: {\n            lastMessageAt: latestTimestamp,\n            updatedAt: now\n          }\n        });\n\n        if (advanced.count === 0) {\n          await prisma.chatSession.updateMany({\n            where: { id: sessionId, userId: user.id },\n            data: { updatedAt: now }\n          });\n        }\n      }\n",
      "    const successful = results.filter(r => r.status === 'fulfilled').length;\n    const failed = results.filter(r => r.status === 'rejected').length;\n\n    // Update session lastMessageAt\n    if (successful > 0 && messages.length > 0) {\n      const latestTimestamp = messages.reduce((latest, msg) => {\n        const msgTime = new Date(msg.timestamp);\n        return msgTime > latest ? msgTime : latest;\n      }, new Date(0));\n\n      await prisma.chatSession.update({\n        where: { id: sessionId },\n        data: {\n          lastMessageAt: latestTimestamp,\n          updatedAt: new Date()\n        }\n      });\n",
      "    const fulfilledTimestamps = results\n"
    ]
  ],
  "app/api/publish/[slug]/download/[format]/route.ts": [
    [
      "const UPSTREAM_TIMEOUT_MS = 280_000;\n\n",
      "",
      "const UPSTREAM_TIMEOUT_MS = 280_000;\n"
    ],
    [
      "function normalizeMediaType(value: string | null | undefined): string {\n  if (!value) return '';\n  return value.split(';')[0]?.trim().toLowerCase() ?? '';\n}\n\nfunction hasZeroContentLength(value: string | null | undefined): boolean {\n  if (!value) return false;\n  return /^0+$/.test(value.trim());\n}\n\nasync function cancelUpstreamBody(body: unknown): Promise<void> {\n  if (body && typeof (body as { cancel?: unknown }).cancel === 'function') {\n    await (body as { cancel: () => Promise<unknown> }).cancel().catch(() => {});\n  }\n}\n\nfunction invalidUpstreamResponse(downloadFormat: DownloadFormat) {\n  return NextResponse.json(\n    { error: `Failed to generate ${downloadFormat.toUpperCase()}. Please try again.` },\n    { status: 502, headers: { 'Cache-Control': 'no-store' } }\n  );\n}\n\n",
      "",
      "function normalizeMediaType(value: string | null | undefined): string {\n"
    ],
    [
      "  let downloadFormat: DownloadFormat | null = null;\n  let timeoutSignal: AbortSignal | undefined;\n",
      "",
      "  let downloadFormat: DownloadFormat | null = null;\n"
    ],
    [
      "    downloadFormat = format as DownloadFormat;\n",
      "    const downloadFormat = format as DownloadFormat;\n",
      "    downloadFormat = format as DownloadFormat;\n"
    ],
    [
      "    if (req?.signal?.aborted) {\n      return NextResponse.json(\n        { error: 'Download cancelled' },\n        { status: 499, headers: { 'Cache-Control': 'no-store' } }\n      );\n    }\n\n    timeoutSignal =\n      typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'\n        ? AbortSignal.timeout(UPSTREAM_TIMEOUT_MS)\n        : undefined;\n    const upstreamSignal =\n      req?.signal && timeoutSignal && typeof AbortSignal.any === 'function'\n        ? AbortSignal.any([req.signal, timeoutSignal])\n        : (timeoutSignal ?? req?.signal);\n\n",
      "",
      "    if (req?.signal?.aborted) {\n"
    ],
    [
      "      ...(upstreamSignal ? { signal: upstreamSignal } : {}),\n    });\n\n    const upstreamContentType = normalizeMediaType(\n      upstream.headers?.get?.('content-type')\n    );\n    const declaredContentLength = upstream.headers?.get?.('content-length');\n\n    if (\n      upstream.status !== 200 ||\n      !upstream.body ||\n      upstreamContentType !== meta.contentType ||\n      hasZeroContentLength(declaredContentLength)\n    ) {\n      await cancelUpstreamBody(upstream.body);\n      console.error(\n        '[Publish] Download proxy rejected upstream response:',\n        downloadFormat,\n        upstream.status,\n        upstreamContentType || '(missing content-type)'\n      );\n      return invalidUpstreamResponse(downloadFormat);\n    }\n\n    let responseBody: BodyInit = upstream.body;\n    const rawBody: unknown = upstream.body;\n\n    if (typeof (rawBody as { getReader?: unknown }).getReader === 'function') {\n      const reader = (rawBody as ReadableStream<Uint8Array>).getReader();\n      let released = false;\n      const release = () => {\n        if (!released) {\n          released = true;\n          reader.releaseLock();\n        }\n      };\n      const onAbort = () => {\n        void reader.cancel(upstreamSignal?.reason).catch(() => {});\n      };\n      if (upstreamSignal?.aborted) {\n        await reader.cancel(upstreamSignal.reason).catch(() => {});\n        release();\n        throw upstreamSignal.reason ?? new Error('Download aborted');\n      }\n      upstreamSignal?.addEventListener('abort', onAbort, { once: true });\n\n      let firstChunk: Uint8Array | null = null;\n      try {\n        while (true) {\n          const { done, value } = await reader.read();\n          if (done) break;\n          if (value && value.byteLength > 0) {\n            firstChunk = value;\n            break;\n          }\n        }\n      } catch (streamError) {\n        await reader.cancel().catch(() => {});\n        release();\n        if (\n          req?.signal?.aborted ||\n          timeoutSignal?.aborted ||\n          (streamError as { name?: string } | null)?.name === 'TimeoutError'\n        ) {\n          throw streamError;\n        }\n        console.error(\n          '[Publish] Download proxy failed reading upstream stream:',\n          downloadFormat,\n          streamError\n        );\n        return invalidUpstreamResponse(downloadFormat);\n      } finally {\n        upstreamSignal?.removeEventListener('abort', onAbort);\n      }\n\n      if (req?.signal?.aborted || timeoutSignal?.aborted) {\n        await reader.cancel(upstreamSignal?.reason).catch(() => {});\n        release();\n        throw upstreamSignal?.reason ?? new Error('Download aborted');\n      }\n\n      if (!firstChunk) {\n        await reader.cancel().catch(() => {});\n        release();\n        console.error(\n          '[Publish] Download proxy rejected empty upstream body:',\n          downloadFormat,\n          upstream.status\n        );\n        return invalidUpstreamResponse(downloadFormat);\n      }\n\n      const initialChunk = firstChunk;\n      responseBody = new ReadableStream<Uint8Array>({\n        start(controller) {\n          controller.enqueue(initialChunk);\n        },\n        async pull(controller) {\n          try {\n            while (true) {\n              const { done, value } = await reader.read();\n              if (done) {\n                release();\n                controller.close();\n                return;\n              }\n              if (value && value.byteLength > 0) {\n                controller.enqueue(value);\n                return;\n              }\n            }\n          } catch (err) {\n            release();\n            controller.error(err);\n          }\n        },\n        async cancel(reason) {\n          await reader.cancel(reason).catch(() => {});\n          release();\n        },\n      });\n    } else if (\n      (ArrayBuffer.isView(rawBody) || rawBody instanceof ArrayBuffer) &&\n      rawBody.byteLength === 0\n    ) {\n      await cancelUpstreamBody(rawBody);\n      console.error(\n        '[Publish] Download proxy rejected empty upstream body:',\n        downloadFormat,\n        upstream.status\n      );\n      return invalidUpstreamResponse(downloadFormat);\n    } else if (typeof rawBody === 'string' && rawBody.length === 0) {\n      await cancelUpstreamBody(rawBody);\n      console.error(\n        '[Publish] Download proxy rejected empty upstream body:',\n        downloadFormat,\n        upstream.status\n      );\n      return invalidUpstreamResponse(downloadFormat);\n    } else if (\n      typeof Blob !== 'undefined' &&\n      rawBody instanceof Blob &&\n      rawBody.size === 0\n    ) {\n      await cancelUpstreamBody(rawBody);\n      console.error(\n        '[Publish] Download proxy rejected empty upstream body:',\n        downloadFormat,\n        upstream.status\n      );\n      return invalidUpstreamResponse(downloadFormat);\n",
      "    });\n\n    if (!upstream.ok || !upstream.body) {\n      const detail = await upstream.text().catch(() => '');\n      console.error(\n        '[Publish] Download proxy failed:',\n        downloadFormat,\n        upstream.status,\n        detail.slice(0, 500)\n      );\n      return NextResponse.json(\n        { error: `Failed to generate ${downloadFormat.toUpperCase()}. Please try again.` },\n        { status: 502 }\n      );\n",
      "      ...(upstreamSignal ? { signal: upstreamSignal } : {}),\n"
    ],
    [
      "    return new NextResponse(responseBody, {\n",
      "    return new NextResponse(upstream.body, {\n",
      "    return new NextResponse(responseBody, {\n"
    ],
    [
      "    if (req?.signal?.aborted) {\n      return NextResponse.json(\n        { error: 'Download cancelled' },\n        { status: 499, headers: { 'Cache-Control': 'no-store' } }\n      );\n    }\n    if (timeoutSignal?.aborted || (error as { name?: string } | null)?.name === 'TimeoutError') {\n      const label = downloadFormat ? downloadFormat.toUpperCase() : 'file';\n      return NextResponse.json(\n        { error: `Timed out generating ${label}. Please try again.` },\n        { status: 504, headers: { 'Cache-Control': 'no-store' } }\n      );\n    }\n",
      "",
      "    if (req?.signal?.aborted) {\n"
    ]
  ],
  "app/api/presentations/[id]/duplicate/route.ts": [
    [
      "import { requireApprovedUser } from '@/lib/api-hardening'\n",
      "",
      "import { requireApprovedUser } from '@/lib/api-hardening'\n"
    ],
    [
      "  const notApproved = await requireApprovedUser()\n  if (notApproved) return notApproved\n",
      "",
      "  const notApproved = await requireApprovedUser()\n"
    ]
  ],
  "app/api/composer-library/[...path]/route.ts": [
    [
      "import { requireApprovedUser } from '@/lib/api-hardening'\n",
      "",
      "import { requireApprovedUser } from '@/lib/api-hardening'\n"
    ],
    [
      "  const notApproved = await requireApprovedUser()\n  if (notApproved) return notApproved\n",
      "",
      "  const notApproved = await requireApprovedUser()\n"
    ]
  ],
  "app/api/narration/speak/route.ts": [
    [
      " * POST /api/narration/speak — closed for this release.\n *\n * Public answer and announcement synthesis is disabled and returns 404 before\n * any request parsing, database lookup, storage access, or vendor TTS work.\n * Reintroduction requires a cost gate and deck opt-in.\n */\n\nimport { NextResponse } from 'next/server';\n\nexport const dynamic = 'force-dynamic';\n\nexport async function POST() {\n  return NextResponse.json({ error: 'Not found' }, { status: 404 });\n",
      " * POST /api/narration/speak — say one line out loud.\n *\n * The security shape matters more than anything else here. A public endpoint\n * that synthesises arbitrary caller-supplied text is a free TTS service on\n * somebody else's wallet, so this one **never accepts text from the caller**.\n *\n *   - `announcement` speaks a constant defined in the codebase\n *   - `answer` speaks the STORED answer of a question this deck already\n *     produced, looked up by id\n *\n * In both cases the words are ours, not the caller's. The most a determined\n * caller can do is make the deck repeat something it already said.\n */\n\nimport { NextRequest, NextResponse } from 'next/server';\nimport { cookies } from 'next/headers';\nimport { prisma } from '@/lib/prisma';\nimport { unlockCookieName, verifyUnlockCookie } from '@/lib/publish/passcode';\nimport { getSessionVoiceId } from '@/lib/narration/voice-store';\nimport {\n  speakAnswer,\n  speakFixedLine,\n  canSpeakAnswers,\n  spokenPrecis,\n  RUNNING_LONG_LINE,\n} from '@/lib/narration/spoken';\nimport { isNarrationConfigured } from '@/lib/narration/tts';\nimport { narrationCallContext } from '@/lib/narration/model-router';\nimport { contentKey, getMedia, putMedia } from '@/lib/narration/media-store';\nimport { getVoice } from '@/lib/narration/voices';\nimport { clientIpFrom, evaluateLimits, hashAskerIp, IP_BURST_WINDOW_MS, startOfUtcDay, startOfUtcMonth } from '@/lib/publish/qa-limits';\nimport {\n  RATE_BUCKET_SPEAK,\n  countRateEvents,\n  isApiHardeningEnabled,\n  recordRateEvent,\n  spokenAnswerCachePath,\n} from '@/lib/api-hardening';\n\nexport const dynamic = 'force-dynamic';\n\nexport async function POST(request: NextRequest) {\n  try {\n    let body: Record<string, unknown>;\n    try {\n      body = await request.json();\n    } catch {\n      return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });\n    }\n\n    const slug = typeof body.slug === 'string' ? body.slug : null;\n    const kind = body.kind === 'answer' ? 'answer' : 'announcement';\n    if (!slug) return NextResponse.json({ error: 'slug is required' }, { status: 400 });\n\n    const deck = await prisma.publishedDeck.findUnique({\n      where: { slug },\n      select: {\n        id: true,\n        userId: true,\n        sessionId: true,\n        revokedAt: true,\n        visibility: true,\n        passcodeHash: true,\n        narrationEnabled: true,\n        qaDailyCap: true,\n        qaMonthlyCap: true,\n        qaVisitorBurstLimit: true,\n        qaVisitorDailyLimit: true,\n      },\n    });\n    if (!deck || deck.revokedAt || !deck.narrationEnabled) {\n      return NextResponse.json({ error: 'Not found' }, { status: 404 });\n    }\n    // The same gate the deck itself uses. Audio is never more reachable than\n    // the slides it belongs to.\n    if (deck.visibility === 'restricted') {\n      const cookieStore = await cookies();\n      const ok = verifyUnlockCookie(\n        slug,\n        deck.passcodeHash ?? '',\n        cookieStore.get(unlockCookieName(slug))?.value\n      );\n      if (!ok) return NextResponse.json({ error: 'Not found' }, { status: 404 });\n    }\n    if (!isNarrationConfigured()) {\n      return NextResponse.json({ error: 'Narration is not available' }, { status: 503 });\n    }\n\n    const { voiceId } = await getSessionVoiceId(deck.sessionId, deck.userId);\n    const voice = voiceId ?? '';\n    // Who the model router bills these lines to: the publisher, over this deck's session. Undefined unless NARRATION_VIA_ROUTER is on.\n    const routed = narrationCallContext({ userId: deck.userId, sessionId: deck.sessionId });\n\n    if (kind === 'announcement') {\n      // Fixed text, one object per voice, shared by every deck in the system.\n      const spoken = await speakFixedLine(RUNNING_LONG_LINE, voice, 'running-long', routed);\n      if (!spoken) return NextResponse.json({ error: 'Could not speak that' }, { status: 502 });\n      return new NextResponse(new Uint8Array(spoken.body), {\n        headers: {\n          'Content-Type': spoken.contentType,\n          'Cache-Control': 'private, max-age=31536000, immutable',\n        },\n      });\n    }\n\n    // --- answer ------------------------------------------------------------\n    // Only voices that start speaking inside the live-answer threshold get\n    // here. A nine-second wait after asking reads as broken, not thoughtful.\n    if (!canSpeakAnswers(voice)) {\n      return NextResponse.json({ error: 'This voice does not speak answers' }, { status: 409 });\n    }\n\n    const questionId = typeof body.questionId === 'string' ? body.questionId : null;\n    if (!questionId) {\n      return NextResponse.json({ error: 'questionId is required' }, { status: 400 });\n    }\n\n    // The words come from OUR record, never from the caller. Scoped to this\n    // deck so a question id from elsewhere cannot be spoken here.\n    const question = await prisma.deckQuestion.findFirst({\n      where: { id: questionId, publishedDeckId: deck.id },\n      select: { aiAnswer: true, ownerAnswer: true, status: true },\n    });\n    const text = (question?.ownerAnswer || question?.aiAnswer || '').trim();\n    if (!text) {\n      // A deferred question has no answer to speak. Silence is correct: the\n      // panel already shows the defer in words.\n      return NextResponse.json({ error: 'That question has no spoken answer' }, { status: 404 });\n    }\n\n    // Said short, and pointed at the written answer for the rest. A minute of\n    // speech to answer one question costs more of the session than the question\n    // was worth, and the full text is already on screen with its citations.\n    const precis = spokenPrecis(text);\n\n    // STUDIO_API_HARDENING_V1_ENABLED (server, default off): a replayed answer is served from storage (one render per\n    // answer text + voice), and a fresh render is bounded by the same per-visitor and per-deck limits as /ask, counted\n    // in fe_api_rate_events. Off, every call renders and bills exactly as before.\n    let cachePath: string | null = null;\n    if (isApiHardeningEnabled()) {\n      const spec = getVoice(voice);\n      cachePath = spokenAnswerCachePath(\n        spec.id,\n        contentKey({ text: precis, model: spec.model, providerVoice: spec.providerVoice }),\n        spec.responseFormat === 'pcm' ? 'wav' : 'mp3'\n      );\n      const stored = await getMedia(cachePath);\n      if (stored) {\n        return new NextResponse(new Uint8Array(stored.body), {\n          headers: { 'Content-Type': stored.contentType, 'Cache-Control': 'no-store' },\n        });\n      }\n      const ipHash = hashAskerIp(clientIpFrom(request.headers));\n      const now = new Date();\n      const [ipInWindow, ipToday, deckToday, deckThisMonth] = await Promise.all([\n        countRateEvents({ bucket: RATE_BUCKET_SPEAK, subject: ipHash, since: new Date(now.getTime() - IP_BURST_WINDOW_MS) }),\n        countRateEvents({ bucket: RATE_BUCKET_SPEAK, subject: ipHash, since: startOfUtcDay(now) }),\n        countRateEvents({ bucket: RATE_BUCKET_SPEAK, scope: deck.id, since: startOfUtcDay(now) }),\n        countRateEvents({ bucket: RATE_BUCKET_SPEAK, scope: deck.id, since: startOfUtcMonth(now) }),\n      ]);\n      const verdict = evaluateLimits({\n        blocked: 0,\n        ipInWindow,\n        ipToday,\n        deckToday,\n        deckThisMonth,\n        deckDailyCap: deck.qaDailyCap,\n        deckMonthlyCap: deck.qaMonthlyCap,\n        visitorBurstLimit: deck.qaVisitorBurstLimit,\n        visitorDailyLimit: deck.qaVisitorDailyLimit,\n      });\n      if (!verdict.allowed) {\n        return NextResponse.json(\n          { error: 'Too many requests' },\n          {\n            status: 429,\n            headers: verdict.reason === 'rate_limited' && verdict.retryAfterSeconds\n              ? { 'Retry-After': String(verdict.retryAfterSeconds) }\n              : undefined,\n          }\n        );\n      }\n      await recordRateEvent(RATE_BUCKET_SPEAK, deck.id, ipHash);\n    }\n\n    const spoken = await speakAnswer(precis, voice, routed);\n    if (!spoken) return NextResponse.json({ error: 'Could not speak that' }, { status: 502 });\n    if (cachePath) {\n      try {\n        await putMedia(cachePath, spoken.body, spoken.contentType);\n      } catch (error) {\n        console.error('[Narration] could not cache a spoken answer:', error);\n      }\n    }\n\n    // Metered against the publisher, like every other model call this deck\n    // makes on a viewer's behalf. Failure to bill must not withhold audio the\n    // viewer is already waiting on — it is logged instead.\n    try {\n      const { debitWallet } = await import('@/lib/wallet');\n      if (spoken.costCents > 0) {\n        await debitWallet({\n          userId: deck.userId,\n          amountCents: spoken.costCents,\n          reason: 'token_usage',\n          sourceRef: `narration:answer:${questionId}`,\n          metadata: { kind: 'spoken_answer', voice },\n        });\n      }\n    } catch (error) {\n      console.error('[Narration] spoken answer billed nothing:', error);\n    }\n\n    return new NextResponse(new Uint8Array(spoken.body), {\n      headers: { 'Content-Type': spoken.contentType, 'Cache-Control': 'no-store' },\n    });\n  } catch (error) {\n    console.error('[Narration] speak failed:', error);\n    return NextResponse.json({ error: 'Could not speak that' }, { status: 500 });\n  }\n",
      " * POST /api/narration/speak — closed for this release.\n"
    ]
  ],
  "lib/publish/layout.ts": [
    [
      "  presentationId: string,\n  timeoutMs: number = PRESENTATION_JSON_TIMEOUT_MS\n",
      "  presentationId: string\n",
      "  timeoutMs: number = PRESENTATION_JSON_TIMEOUT_MS\n"
    ],
    [
      "      { signal: AbortSignal.timeout(timeoutMs), ...(Object.keys(authHeaders).length > 0 ? { headers: authHeaders } : {}) } // ROW5-SERVER-AUTH\n",
      "      { signal: AbortSignal.timeout(PRESENTATION_JSON_TIMEOUT_MS), ...(Object.keys(authHeaders).length > 0 ? { headers: authHeaders } : {}) } // ROW5-SERVER-AUTH\n",
      "      { signal: AbortSignal.timeout(timeoutMs), ...(Object.keys(authHeaders).length > 0 ? { headers: authHeaders } : {}) } // ROW5-SERVER-AUTH\n"
    ]
  ],
  "app/api/studio/voice/speak/route.ts": [
    [
      "import { handleSpeak, voiceSpeechOn } from '@/lib/server/studio-voice-router'\n",
      "import { handleSpeak } from '@/lib/server/studio-voice-router'\n",
      "import { handleSpeak, voiceSpeechOn } from '@/lib/server/studio-voice-router'\n"
    ],
    [
      "  if (!voiceSpeechOn(process.env)) {\n    return new Response(JSON.stringify({ error: 'Not found' }), {\n      status: 404,\n      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },\n    })\n  }\n  const notApproved = await (await import('@/lib/api-hardening')).requireApprovedUser()\n  if (notApproved) return notApproved\n",
      "",
      "  if (!voiceSpeechOn(process.env)) {\n"
    ],
    [
      "    // Approval already verified unconditionally above before reading the request or calling upstream.\n    approveUser: async () => null,\n",
      "    // Imported only when the gate calls this, which is after the voice-call flag is on.\n    approveUser: async () => (await import('@/lib/api-hardening')).requireApprovedUser(),\n",
      "    // Approval already verified unconditionally above before reading the request or calling upstream.\n"
    ]
  ],
  "app/api/studio/voice/transcribe/route.ts": [
    [
      "import { handleTranscribe, voiceSpeechOn } from '@/lib/server/studio-voice-router'\n",
      "import { handleTranscribe } from '@/lib/server/studio-voice-router'\n",
      "import { handleTranscribe, voiceSpeechOn } from '@/lib/server/studio-voice-router'\n"
    ],
    [
      "  if (!voiceSpeechOn(process.env)) {\n    return new Response(JSON.stringify({ error: 'Not found' }), {\n      status: 404,\n      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },\n    })\n  }\n  const notApproved = await (await import('@/lib/api-hardening')).requireApprovedUser()\n  if (notApproved) return notApproved\n",
      "",
      "  if (!voiceSpeechOn(process.env)) {\n"
    ],
    [
      "    // Approval already verified unconditionally above before reading the request or calling upstream.\n    approveUser: async () => null,\n",
      "    // Imported only when the gate calls this, which is after the voice-call flag is on.\n    approveUser: async () => (await import('@/lib/api-hardening')).requireApprovedUser(),\n",
      "    // Approval already verified unconditionally above before reading the request or calling upstream.\n"
    ]
  ],
  "middleware.ts": [
    [
      "import type { NextFetchEvent } from \"next/server\"\nimport { isAdminEmail } from \"@/lib/api-hardening-core\"\n",
      "import type { NextFetchEvent } from \"next/server\"\nimport { studioP2AdminOn } from \"@/lib/studio-p2-admin\"\nimport { isAdminEmail } from \"@/lib/api-hardening-core\"\n",
      null
    ],
    [
      "// Guard /admin/* for both shells (legacy and Studio P2 admin). Nobody signed in goes to sign-in and comes back; a signed-in account that is not an admin\n// (per isAdminEmail: ADMIN_EMAILS when STUDIO_API_HARDENING_V1_ENABLED is \"true\", DEV_BYPASS_EMAIL otherwise) goes to Studio. app/admin/layout.tsx repeats the\n// admin check on the server and requires live DB approval before rendering. The API routes keep their own checks.\n",
      "// PASS2 ADMIN hardening (NEXT_PUBLIC_STUDIO_P2_ADMIN, default off): /admin/* is guarded here too. Nobody signed in goes to sign-in and comes back; a signed-in account that is not the admin\n// (the email in DEV_BYPASS_EMAIL, the same rule the admin API routes apply: this does not change who is admin) goes to Studio, where the pages sent it after a 403 anyway. The API routes keep their\n// own checks. The matcher below is static, so with the flag off /admin/* reaches this file and is handed straight through, as if it were not matched.\n",
      "// Guard /admin/* for both shells (legacy and Studio P2 admin). Nobody signed in goes to sign-in and comes back; a signed-in account that is not an admin\n"
    ],
    [
      "    return adminGuarded(req, event)\n",
      "    return studioP2AdminOn(process.env.NEXT_PUBLIC_STUDIO_P2_ADMIN) ? adminGuarded(req, event) : NextResponse.next()\n",
      "    return adminGuarded(req, event)\n"
    ]
  ],
  "app/api/admin/users/route.ts": [
    [
      "import { requireApprovedUser } from '@/lib/api-hardening';\n",
      "",
      "import { requireApprovedUser } from '@/lib/api-hardening';\n"
    ],
    [
      "    const notApproved = await requireApprovedUser();\n    if (notApproved) return notApproved;\n\n",
      "",
      "    const notApproved = await requireApprovedUser();\n"
    ]
  ],
  "app/api/admin/users/approve/route.ts": [
    [
      "import { requireApprovedUser } from '@/lib/api-hardening';\n",
      "",
      "import { requireApprovedUser } from '@/lib/api-hardening';\n"
    ],
    [
      "    const notApproved = await requireApprovedUser();\n    if (notApproved) return notApproved;\n\n",
      "",
      "    const notApproved = await requireApprovedUser();\n"
    ]
  ],
  "app/api/admin/coupons/route.ts": [
    [
      "import { requireApprovedUser } from \"@/lib/api-hardening\"\n",
      "",
      "import { requireApprovedUser } from \"@/lib/api-hardening\"\n"
    ],
    [
      "    const notApproved = await requireApprovedUser()\n    if (notApproved) return notApproved\n\n    if (hardened()) {\n",
      "    if (hardened()) {\n",
      "    const notApproved = await requireApprovedUser()\n"
    ],
    [
      "    const notApproved = await requireApprovedUser()\n    if (notApproved) return notApproved\n\n    const body = await request.json()\n",
      "    const body = await request.json()\n",
      "    const notApproved = await requireApprovedUser()\n"
    ]
  ],
  "app/api/admin/coupons/[id]/route.ts": [
    [
      "import { requireApprovedUser } from \"@/lib/api-hardening\"\n",
      "",
      "import { requireApprovedUser } from \"@/lib/api-hardening\"\n"
    ],
    [
      "    const notApproved = await requireApprovedUser()\n    if (notApproved) return notApproved\n\n",
      "",
      "    const notApproved = await requireApprovedUser()\n"
    ]
  ],
  "app/api/admin/cleanup-sessions/route.ts": [
    [
      "import { requireApprovedUser } from '@/lib/api-hardening'\n",
      "",
      "import { requireApprovedUser } from '@/lib/api-hardening'\n"
    ],
    [
      "async function canReadDryRun(req: NextRequest): Promise<NextResponse | null> {\n  const cronSecret = process.env.CRON_SECRET\n  if (cronSecret && req.headers.get('authorization') === `Bearer ${cronSecret}`) return null\n  const session = await getServerSession(authOptions).catch(() => null)\n  if (!session?.user || !isAdmin(session.user.email)) {\n    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })\n  }\n  return await requireApprovedUser()\n",
      "async function canReadDryRun(req: NextRequest): Promise<boolean> {\n  const cronSecret = process.env.CRON_SECRET\n  if (cronSecret && req.headers.get('authorization') === `Bearer ${cronSecret}`) return true\n  const session = await getServerSession(authOptions).catch(() => null)\n  return !!session?.user && isAdmin(session.user.email)\n",
      "async function canReadDryRun(req: NextRequest): Promise<NextResponse | null> {\n"
    ],
    [
      "    const denied = await canReadDryRun(req)\n    if (denied) return denied\n",
      "    if (!(await canReadDryRun(req))) {\n      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })\n    }\n",
      "    const denied = await canReadDryRun(req)\n"
    ]
  ],
  "lib/publish/serialize.ts": [
    [
      "  version: number\n",
      "",
      "  version: number\n"
    ],
    [
      "    version: deck.version,\n",
      "",
      "    version: deck.version,\n"
    ]
  ],
  "app/api/publish/route.ts": [
    [
      "import { requireApprovedUser } from '@/lib/api-hardening';\n",
      "",
      "import { requireApprovedUser } from '@/lib/api-hardening';\n"
    ],
    [
      "import { isLegacyCorpusStatus, type QaCorpusBuildClaim } from '@/lib/publish/qa-corpus';\nimport { isQaBackendConfigured } from '@/lib/publish/qa';\n",
      "",
      "import { isLegacyCorpusStatus, type QaCorpusBuildClaim } from '@/lib/publish/qa-corpus';\n"
    ],
    [
      "  const notApproved = await requireApprovedUser();\n  if (notApproved) return notApproved;\n",
      "",
      "  const notApproved = await requireApprovedUser();\n"
    ],
    [
      "    let claimedBuild: QaCorpusBuildClaim | null = null;\n",
      "",
      "    let claimedBuild: QaCorpusBuildClaim | null = null;\n"
    ],
    [
      "      // Atomically clear readiness and old corpus token on snapshot swap.\n      // If Q&A is enabled on a non-legacy, non-paused deck and Q&A is\n      // configured, claim the fresh build token synchronously in the same CAS.\n      const nextVersion = existing.version + 1;\n      const wasLegacy = isLegacyCorpusStatus(existing.qaCorpusStatus);\n      const shouldClaimRebuild =\n        existing.qaEnabled &&\n        !wasLegacy &&\n        existing.qaCorpusStatus !== 'needs_rebuild' &&\n        isQaBackendConfigured();\n",
      "",
      "      // Atomically clear readiness and old corpus token on snapshot swap.\n"
    ],
    [
      "          qaCorpusStatus: shouldClaimRebuild\n            ? 'building'\n            : existing.qaEnabled\n              ? 'needs_rebuild'\n              : 'none',\n          qaCorpusVersion: shouldClaimRebuild ? nextVersion : null,\n          ...(wasLegacy ? { qaAutoAnswer: false } : {}),\n",
      "",
      "          qaCorpusStatus: shouldClaimRebuild\n"
    ],
    [
      "      if (shouldClaimRebuild) {\n        claimedBuild = {\n          corpusVersion: nextVersion,\n          snapshotPresentationId: snapshot.snapshotId,\n          qaAutoAnswer: existing.qaAutoAnswer === true,\n        };\n      }\n",
      "",
      "      if (shouldClaimRebuild) {\n"
    ],
    [
      "            qaEnabled: false,\n            qaAutoAnswer: false,\n            qaCorpusStatus: 'none',\n            qaCorpusVersion: null,\n",
      "",
      "            qaEnabled: false,\n"
    ],
    [
      "    if (claimedBuild) {\n      const claim = claimedBuild;\n      after(() => refreshQaCorpus(record.id, claim));\n",
      "    if (record.qaEnabled) {\n      after(() => refreshQaCorpus(record.id));\n",
      "    if (claimedBuild) {\n"
    ]
  ],
  "app/api/publish/[slug]/route.ts": [
    [
      "import { isLegacyCorpusStatus, refreshQaCorpus, teardownQaCorpus } from '@/lib/publish/qa-corpus';\nimport { clampVisitorBurst, clampVisitorDaily } from '@/lib/publish/qa-limits';\nimport { isQaBackendConfigured } from '@/lib/publish/qa';\nimport type { QaCorpusBuildClaim } from '@/lib/publish/qa-corpus';\n",
      "import { refreshQaCorpus, teardownQaCorpus } from '@/lib/publish/qa-corpus';\nimport { clampVisitorBurst, clampVisitorDaily } from '@/lib/publish/qa-limits';\n",
      "import { isLegacyCorpusStatus, refreshQaCorpus, teardownQaCorpus } from '@/lib/publish/qa-corpus';\n"
    ],
    [
      "    let buildClaim: QaCorpusBuildClaim | null = null;\n",
      "",
      "    let buildClaim: QaCorpusBuildClaim | null = null;\n"
    ],
    [
      "      const attemptData: Record<string, unknown> = { ...data };\n      let attemptClaim: QaCorpusBuildClaim | null = null;\n\n      if (data.qaEnabled === true && !current.qaEnabled) {\n        // Enabling questions: treat omitted qaAutoAnswer as false, and claim\n        // the build token atomically at request time BEFORE scheduling after().\n        const explicitAutoAnswer = body.qaAutoAnswer === true;\n        attemptData.qaAutoAnswer = explicitAutoAnswer;\n        if (!current.revokedAt && isQaBackendConfigured()) {\n          const nextVersion = current.version + 1;\n          attemptData.qaCorpusStatus = 'building';\n          attemptData.qaCorpusVersion = nextVersion;\n          attemptClaim = {\n            corpusVersion: nextVersion,\n            snapshotPresentationId: current.snapshotPresentationId,\n            qaAutoAnswer: explicitAutoAnswer,\n          };\n        } else {\n          attemptData.qaCorpusStatus = 'none';\n          attemptData.qaCorpusVersion = null;\n        }\n      } else if (data.qaEnabled === false) {\n        // Disabling questions: clear automatic-answer consent and corpus\n        // readiness/token atomically.\n        attemptData.qaAutoAnswer = false;\n        attemptData.qaCorpusStatus = 'none';\n        attemptData.qaCorpusVersion = null;\n      }\n\n      const res = await prisma.publishedDeck.updateMany({\n        where: { id: current.id, version: current.version },\n        data: { ...attemptData, version: { increment: 1 } },\n      });\n      if (res.count > 0) {\n        buildClaim = attemptClaim;\n",
      "      const res = await prisma.publishedDeck.updateMany({\n        where: { id: current.id, version: current.version },\n        data: { ...data, version: { increment: 1 } },\n      });\n      if (res.count > 0) {\n",
      "      const attemptData: Record<string, unknown> = { ...data };\n"
    ],
    [
      "    if (buildClaim) {\n      const claim = buildClaim;\n      after(() => refreshQaCorpus(updated.id, claim));\n",
      "    // Q&A is off by default, so a deck's first publish never built a corpus.\n    // Switching it ON is therefore the moment to build one — otherwise the\n    // owner enables the feature and every question defers with 'not_ready'\n    // until they happen to republish.\n    if (data.qaEnabled === true && !existing.qaEnabled) {\n      after(() => refreshQaCorpus(updated.id));\n",
      "    if (buildClaim) {\n"
    ],
    [
      "          qaCorpusStatus: 'none',\n          qaCorpusVersion: null,\n          ...(isLegacyCorpusStatus(current.qaCorpusStatus) ? { qaAutoAnswer: false } : {}),\n",
      "",
      "          qaCorpusStatus: 'none',\n"
    ]
  ],
  "app/api/publish/[slug]/rotate/route.ts": [
    [
      "import { isLegacyCorpusStatus } from '@/lib/publish/qa-corpus';\n",
      "",
      "import { isLegacyCorpusStatus } from '@/lib/publish/qa-corpus';\n"
    ],
    [
      "            qaCorpusStatus: existing.qaEnabled ? 'needs_rebuild' : 'none',\n            qaCorpusVersion: null,\n            ...(isLegacyCorpusStatus(existing.qaCorpusStatus) ? { qaAutoAnswer: false } : {}),\n",
      "",
      "            qaCorpusStatus: existing.qaEnabled ? 'needs_rebuild' : 'none',\n"
    ]
  ],
  "components/presenter-question.tsx": [
    [
      " * Visitor replies render in text mode immediately: answers, citations,\n * provenance, and follow-up controls appear as soon as `/ask` responds\n * (including FAQ and cached hits with no question ID). Nothing is queued\n * for speech and the presentation keeps going.\n",
      " * Two ways to ask, and they are genuinely different experiences rather than one\n * experience with a setting:\n *\n *   **In writing** — the answer appears in this panel and the presenter never\n *   stops. You asked a side question; you get a side answer. Nothing is\n *   interrupted, nothing is spoken, and the deck carries straight on.\n *\n *   **From the presenter** — the presenter finishes the slide they are on,\n *   pauses, and answers out loud. The question is sent the MOMENT you submit it,\n *   so the rest of the slide is spent working on the answer rather than making\n *   you wait for it afterwards.\n *\n * The rule that shapes the second one: **nothing about the answer appears until\n * the presenter has said it.** Putting the written answer on screen while they\n * are still talking asks someone to read and listen at once, and they will do\n * neither. The text arrives when the speaking ends, as the detail behind what\n * was just said.\n",
      " * Visitor replies render in text mode immediately: answers, citations,\n"
    ],
    [
      "function newAskRequestId(): string {\n  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {\n    return crypto.randomUUID()\n  }\n  const bytes = new Uint8Array(16)\n  crypto.getRandomValues(bytes)\n  bytes[6] = (bytes[6] & 0x0f) | 0x40\n  bytes[8] = (bytes[8] & 0x3f) | 0x80\n  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')\n  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`\n}\n\n",
      "",
      "function newAskRequestId(): string {\n"
    ],
    [
      "  followUpUrl?: string | null\n",
      "",
      "  followUpUrl?: string | null\n"
    ],
    [
      "  /** Retained for caller compatibility; answers are never queued for speech. */\n  onQueueForPresenter?: (asked: AskedQuestion) => void\n  onCiteSlide: (slideNumber: number) => void\n  /** Retained for caller compatibility; public presenter Q&A is text-only. */\n  canSpeak?: boolean\n  /** Retained for caller compatibility; replies are shown immediately. */\n  speakingAnswerId?: string | null\n  spokenAnswerIds?: string[]\n  /** The deck has finished and the reserve time is running. */\n  questionTime?: boolean\n}\n\nfunction formatRetryWait(seconds: number): string {\n  if (seconds >= 60) {\n    const minutes = Math.ceil(seconds / 60)\n    return `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`\n  }\n  return `${seconds} ${seconds === 1 ? 'second' : 'seconds'}`\n}\n\n",
      "  /** Handed to the presenter, who says it at the end of the current slide. */\n  onQueueForPresenter: (asked: AskedQuestion) => void\n  onCiteSlide: (slideNumber: number) => void\n  /** False when the deck's voice is too slow to answer aloud — the choice is\n   *  then not offered at all, rather than offered and disappointing. */\n  canSpeak: boolean\n  /** The question the presenter is speaking right now, or has finished. Drives\n   *  when the written detail is allowed to appear. */\n  speakingAnswerId: string | null\n  spokenAnswerIds: string[]\n  /** The deck has finished and the reserve time is running. Questions are\n   *  answered immediately, because there is no slide left to wait for. */\n  questionTime?: boolean\n}\n\n",
      "  /** Retained for caller compatibility; answers are never queued for speech. */\n"
    ],
    [
      "  onCiteSlide,\n  questionTime,\n}: Props) {\n  const [question, setQuestion] = useState('')\n  const [sending, setSending] = useState(false)\n  const [error, setError] = useState<string | null>(null)\n  // ONE question, not a thread. Asking during a presentation is a single act:\n  // you have a question, you ask it, and you read the reply immediately.\n  const [asked, setAsked] = useState<AskedQuestion | null>(null)\n  const inputRef = useRef<HTMLTextAreaElement>(null)\n  const pendingRequestRef = useRef<{ text: string; requestId: string } | null>(null)\n  const sendingRef = useRef(false)\n",
      "  onQueueForPresenter,\n  onCiteSlide,\n  canSpeak,\n  speakingAnswerId,\n  spokenAnswerIds,\n  questionTime,\n}: Props) {\n  const [question, setQuestion] = useState('')\n  const [mode, setMode] = useState<AskMode>('written')\n  const [sending, setSending] = useState(false)\n  const [error, setError] = useState<string | null>(null)\n  // ONE question, not a thread. Asking during a presentation is a single act:\n  // you have a question, you ask it, and you wait for it to be dealt with. A\n  // running chat invites a conversation the presenter is not having.\n  const [asked, setAsked] = useState<AskedQuestion | null>(null)\n  const inputRef = useRef<HTMLTextAreaElement>(null)\n",
      "  // you have a question, you ask it, and you read the reply immediately.\n"
    ],
    [
      "    if (sending || sendingRef.current) return\n    const text = question.trim()\n    if (text.length < 3) return\n    const requestId =\n      pendingRequestRef.current && pendingRequestRef.current.text === text\n        ? pendingRequestRef.current.requestId\n        : newAskRequestId()\n    pendingRequestRef.current = { text, requestId }\n\n    sendingRef.current = true\n    setSending(true)\n    setError(null)\n",
      "    const text = question.trim()\n    if (text.length < 3) return\n    const asking = mode\n    setSending(true)\n    setError(null)\n    setQuestion('')\n",
      "    if (sending || sendingRef.current) return\n"
    ],
    [
      "        body: JSON.stringify({ question: text, requestId }),\n      })\n      const data = await response.json().catch(() => ({}))\n      if (!response.ok) {\n        const baseMessage =\n          typeof data?.error === 'string' && data.error.trim()\n            ? data.error.trim()\n            : 'That question could not be sent.'\n        const retryHeader = response.headers?.get?.('Retry-After')\n        const retrySeconds = retryHeader ? Number.parseInt(retryHeader, 10) : NaN\n        if (response.status === 429 && Number.isFinite(retrySeconds) && retrySeconds > 0) {\n          const cleaned = baseMessage.replace(/\\s*Try again shortly\\.?$/i, '').replace(/\\.$/, '')\n          throw new Error(`${cleaned}. Try again in ${formatRetryWait(retrySeconds)}.`)\n        }\n        throw new Error(baseMessage)\n      }\n      pendingRequestRef.current = null\n      setQuestion('')\n",
      "        body: JSON.stringify({ question: text }),\n      })\n      const data = await response.json().catch(() => ({}))\n      if (!response.ok) throw new Error(data?.error || 'That question could not be sent.')\n",
      "        body: JSON.stringify({ question: text, requestId }),\n"
    ],
    [
      "      const rawFollowUpUrl = typeof data?.followUp?.url === 'string' ? data.followUp.url : null\n      const followUpUrl = rawFollowUpUrl && rawFollowUpUrl.startsWith('/p/') ? rawFollowUpUrl : null\n\n",
      "",
      "      const rawFollowUpUrl = typeof data?.followUp?.url === 'string' ? data.followUp.url : null\n"
    ],
    [
      "        provenanceLine: typeof data.provenanceLine === 'string' ? data.provenanceLine : null,\n        followUpUrl,\n        mode: 'written',\n      }\n\n      setAsked(next)\n    } catch (e) {\n      setError(e instanceof Error ? e.message : 'That question could not be sent.')\n    } finally {\n      sendingRef.current = false\n      setSending(false)\n    }\n  }, [sending, question, slug])\n",
      "        provenanceLine: data.provenanceLine ?? null,\n        mode: asking,\n      }\n\n      setAsked(next)\n      // In question time every answer is spoken: the deck has stopped, the time\n      // was reserved for this, and offering a \"written only\" option would be\n      // offering to stay silent during the one part of the session that exists\n      // for talking.\n      if ((questionTime || asking === 'presenter') && next.answer) onQueueForPresenter(next)\n    } catch (e) {\n      setError(e instanceof Error ? e.message : 'That question could not be sent.')\n    } finally {\n      setSending(false)\n    }\n  }, [question, mode, slug, onQueueForPresenter, questionTime])\n",
      "        provenanceLine: typeof data.provenanceLine === 'string' ? data.provenanceLine : null,\n"
    ],
    [
      "          <p className=\"text-[11px] text-slate-500 dark:text-slate-400\">You asked</p>\n          <p className=\"text-sm font-medium text-slate-800 dark:text-slate-100\">\n            {asked.question}\n          </p>\n\n          {/* Markdown, not raw text. The answer prompt asks for short lists\n              and bold labels, and rendering them literally put ** and - on\n              the screen. */}\n          {asked.answer && (\n            <div className=\"mt-1.5\">\n              <AnswerBody text={asked.answer} />\n            </div>\n          )}\n\n          {asked.deferred && (\n            <p className=\"mt-1.5 text-sm text-slate-600 dark:text-slate-300\">\n              {asked.deferMessage ?? 'That one needs a person — it has been passed on.'}\n            </p>\n          )}\n\n          {asked.citations.length > 0 && (\n            <div className=\"mt-1.5 flex flex-wrap gap-1\">\n              {asked.citations.map((citation, c) => (\n                <button\n                  key={`${citation.label}-${c}`}\n                  onClick={() =>\n                    citation.slideNumber ? onCiteSlide(citation.slideNumber) : undefined\n                  }\n                  disabled={!citation.slideNumber}\n                  className=\"rounded bg-indigo-50 px-1.5 py-0.5 text-[11px] text-indigo-700 disabled:cursor-default dark:bg-indigo-950 dark:text-indigo-300\"\n                >\n                  {citation.label}\n                </button>\n              ))}\n            </div>\n          )}\n          {asked.provenanceLine && (\n            <p className=\"mt-1 text-[11px] italic text-slate-500\">{asked.provenanceLine}</p>\n          )}\n\n          {/* Done with this one. Asking again is a deliberate act, not the\n              next line of a chat. */}\n          <div className=\"mt-2 flex flex-wrap items-center gap-3\">\n            {asked.followUpUrl && (\n              <a\n                href={asked.followUpUrl}\n                target=\"_blank\"\n                rel=\"noopener noreferrer\"\n                className=\"text-xs text-indigo-600 underline dark:text-indigo-400\"\n              >\n                Open follow-up link\n              </a>\n            )}\n            <button\n              onClick={() => setAsked(null)}\n              className=\"text-xs text-indigo-600 underline dark:text-indigo-400\"\n            >\n              Ask something else\n            </button>\n          </div>\n",
      "          {(() => {\n            // A spoken answer reveals nothing until it has been said. Reading and\n            // listening at once means doing neither.\n            const speaking = asked.mode === 'presenter' && speakingAnswerId === asked.questionId\n            const alreadySpoken =\n              asked.mode !== 'presenter' ||\n              (asked.questionId !== null && spokenAnswerIds.includes(asked.questionId))\n            const hidden = asked.mode === 'presenter' && !alreadySpoken\n\n            return (\n              <>\n                <p className=\"text-[11px] text-slate-500 dark:text-slate-400\">You asked</p>\n                <p className=\"text-sm font-medium text-slate-800 dark:text-slate-100\">\n                  {asked.question}\n                </p>\n\n                {asked.mode === 'presenter' && !asked.answer && !asked.deferred && (\n                  <p className=\"mt-1.5 flex items-center gap-1.5 text-xs text-slate-500\">\n                    <Loader2 className=\"h-3 w-3 animate-spin\" /> Working on it…\n                  </p>\n                )}\n                {speaking && (\n                  <p className=\"mt-1.5 text-xs text-indigo-600 dark:text-indigo-400\">\n                    The presenter is answering this now…\n                  </p>\n                )}\n                {hidden && !speaking && asked.answer && (\n                  <p className=\"mt-1.5 text-xs text-slate-500 dark:text-slate-400\">\n                    Ready — the presenter answers at the end of this slide.\n                  </p>\n                )}\n\n                {/* Markdown, not raw text. The answer prompt asks for short lists\n                    and bold labels, and rendering them literally put ** and - on\n                    the screen. */}\n                {asked.answer && !hidden && (\n                  <div className=\"mt-1.5\">\n                    <AnswerBody text={asked.answer} />\n                  </div>\n                )}\n\n                {asked.deferred && (\n                  <p className=\"mt-1.5 text-sm text-slate-600 dark:text-slate-300\">\n                    {asked.deferMessage ?? 'That one needs a person — it has been passed on.'}\n                  </p>\n                )}\n\n                {asked.citations.length > 0 && !hidden && (\n                  <div className=\"mt-1.5 flex flex-wrap gap-1\">\n                    {asked.citations.map((citation, c) => (\n                      <button\n                        key={`${citation.label}-${c}`}\n                        onClick={() =>\n                          citation.slideNumber ? onCiteSlide(citation.slideNumber) : undefined\n                        }\n                        disabled={!citation.slideNumber}\n                        className=\"rounded bg-indigo-50 px-1.5 py-0.5 text-[11px] text-indigo-700 disabled:cursor-default dark:bg-indigo-950 dark:text-indigo-300\"\n                      >\n                        {citation.label}\n                      </button>\n                    ))}\n                  </div>\n                )}\n                {asked.provenanceLine && !hidden && (\n                  <p className=\"mt-1 text-[11px] italic text-slate-500\">{asked.provenanceLine}</p>\n                )}\n\n                {/* Done with this one. Asking again is a deliberate act, not the\n                    next line of a chat. */}\n                {(asked.answer && !hidden) || asked.deferred ? (\n                  <button\n                    onClick={() => setAsked(null)}\n                    className=\"mt-2 text-xs text-indigo-600 underline dark:text-indigo-400\"\n                  >\n                    Ask something else\n                  </button>\n                ) : null}\n              </>\n            )\n          })()}\n",
      "          {asked.answer && (\n"
    ],
    [
      "        <p className=\"text-[11px] text-slate-500 dark:text-slate-400\">\n          {questionTime\n            ? 'The deck is finished — ask anything and it answers straight away.'\n            : 'Answered here. The presentation keeps going.'}\n",
      "        {/* The choice comes BEFORE the question, because it changes what asking\n            means — one interrupts the presentation and one does not. */}\n        {canSpeak && !questionTime && (\n          <div className=\"flex gap-1 rounded-md bg-slate-100 p-0.5 text-xs dark:bg-slate-800\">\n            {(\n              [\n                ['written', 'Answer in writing'],\n                ['presenter', 'Ask the presenter'],\n              ] as [AskMode, string][]\n            ).map(([value, label]) => (\n              <button\n                key={value}\n                onClick={() => setMode(value)}\n                className={`flex-1 rounded px-2 py-1 transition-colors ${\n                  mode === value\n                    ? 'bg-white font-medium text-slate-900 shadow-sm dark:bg-slate-700 dark:text-slate-100'\n                    : 'text-slate-500'\n                }`}\n              >\n                {label}\n              </button>\n            ))}\n          </div>\n        )}\n        <p className=\"text-[11px] text-slate-500 dark:text-slate-400\">\n          {questionTime\n            ? 'The deck is finished — ask anything and it answers straight away.'\n            : mode === 'written' || !canSpeak\n              ? 'Answered here. The presentation keeps going.'\n              : 'The presenter finishes this slide, then answers out loud.'}\n",
      "            : 'Answered here. The presentation keeps going.'}\n"
    ],
    [
      "            onChange={(e) => {\n              const next = e.target.value\n              if (pendingRequestRef.current && pendingRequestRef.current.text !== next.trim()) {\n                pendingRequestRef.current = null\n              }\n              setQuestion(next)\n            }}\n            onKeyDown={(e) => {\n              if (e.key === 'Enter' && !e.shiftKey) {\n                e.preventDefault()\n                if (!sending) void submit()\n",
      "            onChange={(e) => setQuestion(e.target.value)}\n            onKeyDown={(e) => {\n              if (e.key === 'Enter' && !e.shiftKey) {\n                e.preventDefault()\n                void submit()\n",
      "            onChange={(e) => {\n"
    ],
    [
      "            disabled={sending}\n            className=\"flex-1 resize-none rounded-md border border-gray-200 bg-white px-2.5 py-1.5 text-sm outline-none focus:border-indigo-400 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800\"\n",
      "            className=\"flex-1 resize-none rounded-md border border-gray-200 bg-white px-2.5 py-1.5 text-sm outline-none focus:border-indigo-400 dark:border-slate-700 dark:bg-slate-800\"\n",
      "            disabled={sending}\n"
    ]
  ],
  "vercel.json": [
    [
      "    \"app/api/publish/route.ts\": {\n      \"maxDuration\": 300\n    },\n    \"app/api/publish/\\\\[slug\\\\]/route.ts\": {\n      \"maxDuration\": 300\n    },\n    \"app/api/publish/\\\\[slug\\\\]/qa-corpus/route.ts\": {\n      \"maxDuration\": 300\n    },\n    \"app/api/publish/\\\\[slug\\\\]/download/\\\\[format\\\\]/route.ts\": {\n      \"maxDuration\": 300\n    },\n    \"app/api/researcher/upload/\\\\[step\\\\]/route.ts\": {\n      \"maxDuration\": 90\n    },\n",
      "",
      "    \"app/api/publish/route.ts\": {\n"
    ]
  ]
}

/**
 * Exact reverse hunks for renewed test files whose older peer strips (row5-server-auth, mai-voice-21, billing-security, narration-extra)
 * byte-pin those test files via stripLaterChanges / LATER_STRIPS.
 */
export const BLOCK_A_TEST_HUNKS = {
  "scripts/test-export-view-only.mjs": [
    [
      "    Headers,\n    ReadableStream,\n    Uint8Array,\n    AbortSignal,\n",
      "",
      "    ReadableStream,\n"
    ],
    [
      "let upstreamOverride = null\nfunction makeStream(bytes) {\n  let sent = false\n  return new ReadableStream({\n    pull(controller) {\n      if (!sent) { sent = true; controller.enqueue(bytes); }\n      else controller.close()\n    },\n  })\n}\nconst fetchStub = (url, init) => {\n  captured.push({ url, init })\n  if (upstreamOverride) return Promise.resolve(upstreamOverride(url, init))\n  const isPdf = String(url).endsWith('/pdf')\n  const contentType = isPdf\n    ? 'application/pdf'\n    : 'application/vnd.openxmlformats-officedocument.presentationml.presentation'\n  return Promise.resolve({\n    ok: true,\n    status: 200,\n    headers: new Headers({ 'Content-Type': contentType }),\n    body: makeStream(new Uint8Array([0x25, 0x50, 0x44, 0x46])),\n",
      "const fetchStub = (url, init) => {\n  captured.push({ url, init })\n  return Promise.resolve({\n    ok: true,\n    body: {},\n",
      "let upstreamOverride = null\n"
    ],
    [
      "  // Piece 013 (CA2-2359 §B.5): invalid upstream status or wrong Content-Type is rejected with 502\n  try {\n    upstreamOverride = () => ({\n      ok: true,\n      status: 200,\n      headers: new Headers({ 'Content-Type': 'text/html; charset=utf-8' }),\n      body: makeStream(new Uint8Array([60, 104, 116, 109, 108, 62])),\n      text: () => Promise.resolve('<html>error</html>'),\n    })\n    const wrongMime = await mod.GET({}, { params: Promise.resolve({ slug: 's', format: 'pdf' }) })\n    assert.equal(wrongMime.status, 502)\n\n    upstreamOverride = () => ({\n      ok: true,\n      status: 206,\n      headers: new Headers({ 'Content-Type': 'application/pdf' }),\n      body: makeStream(new Uint8Array([1, 2, 3])),\n      text: () => Promise.resolve(''),\n    })\n    const partial = await mod.GET({}, { params: Promise.resolve({ slug: 's', format: 'pdf' }) })\n    assert.equal(partial.status, 502)\n  } finally {\n    upstreamOverride = null\n  }\n",
      "",
      "  // Piece 013 (CA2-2359 §B.5): invalid upstream status or wrong Content-Type is rejected with 502\n"
    ]
  ],
  "scripts/test-studio-pl70-b1-server-duplicate.mjs": [
    [
      "  const approvalState = { approved: true }\n",
      "",
      "  const approvalState = { approved: true }\n"
    ],
    [
      "      '@/lib/api-hardening': {\n        requireApprovedUser: async () =>\n          approvalState.approved\n            ? null\n            : { status: 403, headers: { 'Cache-Control': 'no-store' }, body: { error: 'account_pending_approval' } },\n      },\n",
      "",
      "      '@/lib/api-hardening': {\n"
    ],
    [
      "  return { post, rows, caches, stats, approvalState }\n}\n\nawait check('18. compiled route.ts + in-memory Prisma double: delayed finalize NEVER resurrects owner-deleted completed deck (409, 0 writes) & handles competing active completion (200) + tombstone recovery + creator-error overlap', async () => {\n  // Piece 002 (CA2-2359 §B.2): unapproved user is refused 403 before any Prisma or Layout work\n  {\n    const h = makeInMemoryRouteHarness()\n    h.approvalState.approved = false\n    const denied = await h.post({ sourceSessionId: SRC_SESSION, operationId: OP_ID })\n    assert.equal(denied.status, 403)\n    assert.equal(denied.body.error, 'account_pending_approval')\n    assert.equal(h.stats.chatSessionWrites, 0)\n  }\n",
      "  return { post, rows, caches, stats }\n}\n\nawait check('18. compiled route.ts + in-memory Prisma double: delayed finalize NEVER resurrects owner-deleted completed deck (409, 0 writes) & handles competing active completion (200) + tombstone recovery + creator-error overlap', async () => {\n",
      "  return { post, rows, caches, stats, approvalState }\n"
    ]
  ],
  "scripts/test-studio-voice-provider-adapter.mjs": [
    [
      "import { stripBlockA } from './studio-block-a-strip.mjs' // BLOCK-A-JOIN (CA2-2378 §B): exact Block A reverse-hunk strip innermost before older byte pins\n",
      "",
      "import { stripBlockA } from './studio-block-a-strip.mjs' // BLOCK-A-JOIN (CA2-2378 §B): exact Block A reverse-hunk strip innermost before older byte pins\n"
    ],
    [
      "{\n  const read = rel => stripBlockA(rel, fs.readFileSync(path.join(root, rel), 'utf8'))\n",
      "",
      "  const read = rel => stripBlockA(rel, fs.readFileSync(path.join(root, rel), 'utf8'))\n"
    ],
    [
      "}\n}\n",
      "}\n",
      null
    ],
    [
      "  // Piece 002 (CA2-2359 §B.2): approval runs unconditionally after voiceSpeechOn 404 gate (lazy dynamic import).\n  ok(\n    text.includes('if (!voiceSpeechOn(process.env))') &&\n      text.includes(\"await (await import('@/lib/api-hardening')).requireApprovedUser()\") &&\n      text.indexOf('if (!voiceSpeechOn(process.env))') < text.indexOf(\"import('@/lib/api-hardening')\") &&\n      text.includes(\"from '@/lib/server/studio-voice-router'\"),\n    `${rel} checks voiceSpeechOn before lazily loading requireApprovedUser`\n  )\n",
      "  ok(text.includes(\"approveUser: async () => (await import('@/lib/api-hardening')).requireApprovedUser()\") && text.includes(\"from '@/lib/server/studio-voice-router'\"), `${rel} loads requireApprovedUser only inside the thunk`)\n",
      "  // Piece 002 (CA2-2359 §B.2): approval runs unconditionally after voiceSpeechOn 404 gate (lazy dynamic import).\n"
    ],
    [
      "  globalThis.__voiceApproved = false\n  const dir = path.join(tmp, `route-${rel.replace(/\\W/g, '-')}`)\n  fs.mkdirSync(dir, { recursive: true })\n  const js = source => ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText\n  fs.writeFileSync(path.join(dir, 'na.mjs'), 'export async function getServerSession() { return { user: { id: \"u1\", email: \"a@b.c\" } } }')\n  fs.writeFileSync(path.join(dir, 'ao.mjs'), 'export const authOptions = {}')\n  fs.writeFileSync(\n    path.join(dir, 'hard.mjs'),\n    'globalThis.__voiceHardeningLoads = (globalThis.__voiceHardeningLoads || 0) + 1\\nexport async function requireApprovedUser() { return globalThis.__voiceApproved ? null : new Response(JSON.stringify({ error: \"account_pending_approval\" }), { status: 403, headers: { \"Cache-Control\": \"no-store\" } }) }\\n'\n  )\n",
      "  const dir = path.join(tmp, `route-${rel.replace(/\\W/g, '-')}`)\n  fs.mkdirSync(dir, { recursive: true })\n  const js = source => ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText\n  fs.writeFileSync(path.join(dir, 'na.mjs'), 'export async function getServerSession() { return null }')\n  fs.writeFileSync(path.join(dir, 'ao.mjs'), 'export const authOptions = {}')\n  fs.writeFileSync(path.join(dir, 'hard.mjs'), 'globalThis.__voiceHardeningLoads = (globalThis.__voiceHardeningLoads || 0) + 1\\nexport async function requireApprovedUser() { return null }\\n')\n",
      "  globalThis.__voiceApproved = false\n"
    ],
    [
      "  // When voice call is ON, unapproved user is refused 403 via requireApprovedUser\n  process.env.NEXT_PUBLIC_STUDIO_VOICE_CALL = 'true'\n  const denied = await route.POST(rel.includes('speak') ? ttsRequest({ text: 'Hi.' }) : sttRequest())\n  eq(denied.status, 403, `${rel} unapproved user gets 403`)\n  eq(globalThis.__voiceHardeningLoads, 1, `${rel} loads api-hardening once when voice call is ON`)\n",
      "",
      "  // When voice call is ON, unapproved user is refused 403 via requireApprovedUser\n"
    ]
  ],
  "scripts/test-studio-p2-admin.mjs": [
    [
      "import { stripBlockA } from './studio-block-a-strip.mjs' // LATER-CHANGE: BUILD-LEAD Block A join (CA2-2378 §B): exact Block A hunks come out innermost before older byte pins\n",
      "",
      "import { stripBlockA } from './studio-block-a-strip.mjs' // LATER-CHANGE: BUILD-LEAD Block A join (CA2-2378 §B): exact Block A hunks come out innermost before older byte pins\n"
    ],
    [
      "const read = rel => stripApiHardening(rel, stripBlockA(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8')))\n",
      "const read = rel => stripApiHardening(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8'))\n",
      "const read = rel => stripApiHardening(rel, stripBlockA(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8')))\n"
    ],
    [
      "function loadRoute(rel, source, { flag, db, session, libSource = SOURCES[LIB], adminEmail = ADMIN_EMAIL, approved = true }) {\n  const env = { ...(adminEmail === null ? {} : { DEV_BYPASS_EMAIL: adminEmail }), ...(flag === undefined ? {} : { [FLAG]: flag }) }\n  const NextResponse = { json: (body, init) => ({ status: init?.status ?? 200, body: JSON.parse(JSON.stringify(body)) }) } // the body as it crosses the wire\n  return load(source, rel, {\n    env,\n    globals: { console: { error() {}, log() {} } },\n    deps: {\n      'next/server': { NextResponse, NextRequest: class {} },\n      'next-auth': { getServerSession: async () => session.value },\n      '@/lib/auth-options': { authOptions: {} },\n      '@/lib/prisma': { prisma: db },\n      '@/lib/studio-p2-admin': load(libSource, LIB),\n      '@/lib/api-hardening-core': { isAdminEmail: (email) => Boolean(email && adminEmail && email === adminEmail) },\n      '@/lib/api-hardening': {\n        requireApprovedUser: async () => {\n          if (!session.value?.user?.email) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })\n          if (!approved) return NextResponse.json({ error: 'account_pending_approval' }, { status: 403 })\n          return null\n        },\n      },\n    },\n  })\n",
      "function loadRoute(rel, source, { flag, db, session, libSource = SOURCES[LIB], adminEmail = ADMIN_EMAIL }) {\n  const env = { ...(adminEmail === null ? {} : { DEV_BYPASS_EMAIL: adminEmail }), ...(flag === undefined ? {} : { [FLAG]: flag }) }\n  const NextResponse = { json: (body, init) => ({ status: init?.status ?? 200, body: JSON.parse(JSON.stringify(body)) }) } // the body as it crosses the wire\n  return load(source, rel, { env, globals: { console: { error() {}, log() {} } }, deps: { 'next/server': { NextResponse, NextRequest: class {} }, 'next-auth': { getServerSession: async () => session.value }, '@/lib/auth-options': { authOptions: {} }, '@/lib/prisma': { prisma: db }, '@/lib/studio-p2-admin': load(libSource, LIB) } })\n",
      "function loadRoute(rel, source, { flag, db, session, libSource = SOURCES[LIB], adminEmail = ADMIN_EMAIL, approved = true }) {\n"
    ],
    [
      "  deepEq(fs.readdirSync(path.join(repoRoot, 'app/admin')).sort(), ['coupons', 'layout.tsx', 'users'], `${label}: app/admin holds coupons, users, and Piece 002 approval layout.tsx`)\n",
      "  deepEq(fs.readdirSync(path.join(repoRoot, 'app/admin')).sort(), ['coupons', 'users'], `${label}: and there is no admin layout above them`)\n",
      "  deepEq(fs.readdirSync(path.join(repoRoot, 'app/admin')).sort(), ['coupons', 'layout.tsx', 'users'], `${label}: app/admin holds coupons, users, and Piece 002 approval layout.tsx`)\n"
    ],
    [
      "// Piece 002 (CA2-2359 §B.2): raw unstripped admin routes enforce live requireApprovedUser() before any admin DB read\n{\n  const rawRead = rel => fs.readFileSync(path.join(repoRoot, rel), 'utf8')\n  for (const [rel, reqArg] of [[ROUTE_USERS, asRequest()], [ROUTE_COUPONS, asRequest()]]) {\n    const dbLog = []\n    const db = fakeDb({ users: clone(USERS), coupons: clone(COUPONS) }, { log: dbLog })\n    const deniedMod = loadRoute(rel, rawRead(rel), { flag: 'true', db, session: { value: ADMIN }, approved: false })\n    const denied = await deniedMod.GET(reqArg)\n    eq(denied.status, 403, `002 live approval (${rel}): unapproved admin gets 403`)\n    eq(denied.body.error, 'account_pending_approval', `002 live approval (${rel}): exact error code`)\n    eq(dbLog.length, 0, `002 live approval (${rel}): zero admin DB reads on denial`)\n    const okMod = loadRoute(rel, rawRead(rel), { flag: 'true', db, session: { value: ADMIN }, approved: true })\n    const okRes = await okMod.GET(reqArg)\n    eq(okRes.status, 200, `002 live approval (${rel}): approved admin gets 200`)\n  }\n}\n\n",
      "",
      "// Piece 002 (CA2-2359 §B.2): raw unstripped admin routes enforce live requireApprovedUser() before any admin DB read\n"
    ]
  ]
}

/** Exact 8 lines of components/presentation-viewer.tsx replaced by Piece 009 (b2f4f798..b41a9143). */
export const BLOCK_A_VIEWER_REPLACED_LINES = [
  "-        await sendCommand(iframeRef.current, 'exitEditMode')",
  "-        await sendCommand(iframeRef.current, 'enterEditMode')",
  "-      setIsEditMode(prev => !prev)",
  "-      onEditModeChange?.(!isEditMode)",
  "-      debugLog(`✏️ Edit mode: ${!isEditMode ? 'ON' : 'OFF'}`)",
  "-        case 'Escape':",
  "-          handleToggleOverview()",
  "-  }, [handleNextSlide, handlePrevSlide, handleToggleOverview, isEditMode, handleForceSave, handleToggleGrid, handleToggleBorders, handleToggleEditModeButton, isGenerating, studioShell])",
]

/** Exact reverse hunks for Piece 001 (b2f4f798..86e4e5f2) on app/api/sessions/[id]/route.ts.
 * Kept separate from LATER_STRIPS stripBlockA so Piece 001's own untouched test (test-studio-pl70-session-patch-allowlist.mjs)
 * runs against live Piece 001 code, while older pre-001 byte pins (via stripBulkEditUndo) strip 001 cleanly.
 */
const BLOCK_A_SESSION_PATCH_001_HUNKS = [
  [
    "import { guardSessionPatch, sessionPatchRefusal } from '@/lib/studio-session-patch-guard';\n",
    "import { guardSessionPatch } from '@/lib/studio-session-patch-guard'; // PL-70 STEP A: the named allowlist (shadow and enforce flags, both default off); off, the route is exactly what it was\n",
    "import { guardSessionPatch, sessionPatchRefusal } from '@/lib/studio-session-patch-guard';\n"
  ],
  [
    "    const guarded = await guardSessionPatch({ mode: 'enforce', prisma, userId: user.id, sessionId: id, existing, body });\n    return guarded ?? sessionPatchRefusal();\n",
    "    const guarded = await guardSessionPatch({ prisma, userId: user.id, sessionId: id, existing, body }); // PL-70 STEP A: flags off, returns null before it reads anything; shadow logs refused key names only; enforce refuses a body with any other key\n    if (guarded) return guarded; // PL-70 STEP A: the one uniform 400, or the enforced write's answer\n    const { stateCache, ...sessionUpdates } = body;\n    const stateCacheUpdate = stateCache && typeof stateCache === 'object'\n      ? {\n          stateCache: {\n            upsert: {\n              create: {\n                currentStatus: stateCache.currentStatus,\n                slideStructure: stateCache.slideStructure,\n                activeVersion: stateCache.activeVersion,\n              },\n              update: {\n                currentStatus: stateCache.currentStatus,\n                slideStructure: stateCache.slideStructure,\n                activeVersion: stateCache.activeVersion,\n              },\n            },\n          },\n        }\n      : {};\n\n    // Update session\n    const updated = await prisma.chatSession.update({\n      where: { id },\n      data: {\n        ...sessionUpdates,\n        ...stateCacheUpdate,\n        updatedAt: new Date()\n      }\n    });\n\n    return NextResponse.json({ session: updated });\n",
    "    const guarded = await guardSessionPatch({ mode: 'enforce', prisma, userId: user.id, sessionId: id, existing, body });\n"
  ]
]

function countOccurrences(haystack, needle) {
  if (!needle) return 0
  let count = 0
  let pos = 0
  while (true) {
    const idx = haystack.indexOf(needle, pos)
    if (idx === -1) return count
    count += 1
    pos = idx + needle.length
  }
}

function replaceAllExactOnce(rel, text, hunks) {
  let matched = 0
  for (let i = 0; i < hunks.length; i += 1) {
    const [after] = hunks[i]
    const n = countOccurrences(text, after)
    if (n > 1) {
      throw new Error(`stripBlockA(${rel}): hunk #${i} appeared ${n} times (expected exact 1)`)
    }
    if (n === 1) matched += 1
  }
  if (matched === 0) {
    // Only allow pass-through when none of the Block A distinctive added lines remain (i.e. pre-Block-A base or idempotent 2nd pass).
    for (let i = 0; i < hunks.length; i += 1) {
      const [, , sig] = hunks[i]
      if (sig && text.includes(sig)) {
        throw new Error(`stripBlockA(${rel}): hunk #${i} drifted (signature present but exact hunk missing)`)
      }
    }
    return text
  }
  if (matched !== hunks.length) {
    throw new Error(`stripBlockA(${rel}): partial match (${matched}/${hunks.length} hunks present) — refusing to skip`)
  }
  let out = text
  for (let i = 0; i < hunks.length; i += 1) {
    const [after, before] = hunks[i]
    const n = countOccurrences(out, after)
    if (n !== 1) {
      throw new Error(`stripBlockA(${rel}): hunk #${i} count=${n} during replacement (expected 1)`)
    }
    out = out.replace(after, () => before)
  }
  return out
}

/** Strip ONLY exact Block A joined hunks; any file not owned comes back untouched. */
export function stripBlockA(rel, text) {
  if (typeof text !== 'string') return text
  if (rel === REGISTRY) {
    return text.replace(/^.*import\('\.\/studio-block-a-strip\.mjs'\).*\/\/ LATER-CHANGE: BUILD-LEAD, Block A Studio join\b.*\n/gm, '')
  }
  if (rel === APP_TEXT_STRIP) {
    return text.replace(/^  if \(rel === REGISTRY\) text = text\.replace\(\/\^\.\*import\\\('\\\.\\\/studio-block-a-strip\\\.mjs'\\\)\.\*\\n\/gm, ''\) \/\/ BLOCK-A-JOIN\n/gm, '')
  }
  if (rel === 'components/presentation-viewer.tsx') text = stripJoinStudio3(rel, text)
  if (Object.hasOwn(BLOCK_A_HUNKS, rel)) return replaceAllExactOnce(rel, text, BLOCK_A_HUNKS[rel])
  if (Object.hasOwn(BLOCK_A_TEST_HUNKS, rel)) return replaceAllExactOnce(rel, text, BLOCK_A_TEST_HUNKS[rel])
  return text
}

/** Strict variant for raw-reading pins: requires EVERY Block A hunk to match exactly once on the current file. */
export function stripBlockAExact(rel, text) {
  if (typeof text !== 'string' || !Object.hasOwn(BLOCK_A_HUNKS, rel)) return text
  if (rel === 'components/presentation-viewer.tsx') text = stripJoinStudio3(rel, text)
  const hunks = BLOCK_A_HUNKS[rel]
  for (let i = 0; i < hunks.length; i += 1) {
    const n = countOccurrences(text, hunks[i][0])
    if (n !== 1) {
      throw new Error(`stripBlockAExact(${rel}): hunk #${i} appeared ${n} times (expected exact 1)`)
    }
  }
  return replaceAllExactOnce(rel, text, hunks)
}

export function stripBlockASessionPatch001(rel, text) {
  if (typeof text !== 'string' || rel !== 'app/api/sessions/[id]/route.ts') return text
  return replaceAllExactOnce(rel, text, BLOCK_A_SESSION_PATCH_001_HUNKS)
}

/** Subtract ONLY the exact line-multiplicity delta of Block A's Piece 009 hunks from a raw git diff of components/presentation-viewer.tsx. */
export function stripBlockAViewerDiff(relative, source, lines) {
  if (relative !== 'components/presentation-viewer.tsx') return lines
  const stripped = stripBlockAExact(relative, source)
  const counts = new Map()
  for (const line of source.split('\n')) counts.set(line, (counts.get(line) ?? 0) + 1)
  for (const line of stripped.split('\n')) counts.set(line, (counts.get(line) ?? 0) - 1)
  const dropIdx = new Set()
  for (let i = 0; i + 1 < lines.length; i += 1) {
    if (lines[i] === '-    ].includes(action)) viewerInteractionIntentRef.current += 1' && lines[i + 1] === '-') {
      const plusIdx = lines.indexOf('+    if (studioShell && !isReadOnlyElementCommand) viewerInteractionIntentRef.current += 1', i + 2)
      if (plusIdx !== -1 && plusIdx + 1 < lines.length && lines[plusIdx + 1] === '+') {
        dropIdx.add(i + 1)
        dropIdx.add(plusIdx + 1)
      }
    }
  }
  const restoreInPlace = new Map([
    [
      '+    building: buildMutating,',
      '+    building: Boolean(isGenerating),',
    ],
    [
      '+  const railAddSlide = railAddSlideGate && addSlideV2Settings',
      '+  const railAddSlide = railAddSlideGate && addSlideV2Settings ? { ...railAddSlideGate, onOpen: () => addSlideV2Settings.onPanelOpenChange(true) } : undefined',
    ],
  ])
  const out = []
  for (let idx = 0; idx < lines.length; idx += 1) {
    if (dropIdx.has(idx)) continue
    const entry = lines[idx]
    if (restoreInPlace.has(entry)) {
      const prev = restoreInPlace.get(entry)
      const afterLine = entry.slice(1)
      const beforeLine = prev.slice(1)
      if ((counts.get(afterLine) ?? 0) > 0 && (counts.get(beforeLine) ?? 0) < 0) {
        counts.set(afterLine, counts.get(afterLine) - 1)
        counts.set(beforeLine, counts.get(beforeLine) + 1)
        out.push(prev)
        continue
      }
    }
    if (!/^[+-](?![+-])/.test(entry)) { out.push(entry); continue }
    const line = entry.slice(1)
    const amount = counts.get(line) ?? 0
    const direction = entry[0] === '+' ? 1 : -1
    if (amount * direction <= 0) { out.push(entry); continue }
    counts.set(line, amount - direction)
  }
  return out
}
