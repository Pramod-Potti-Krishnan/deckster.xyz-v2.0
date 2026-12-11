// OWNER-G (Row 5 / G-S4): browser-side Layout REST API viewer-ticket auth (X-Layout-Viewer-Ticket).
// Default-OFF behind NEXT_PUBLIC_STUDIO_LAYOUT_API_TICKET_ENABLED (exact "true").
// Plain Node, zero disk or git I/O: restores every modified file byte-for-byte to origin/uat (9bb02cdc53e9).

export const STUDIO_ROW5_BROWSER_TICKET_BASE_COMMIT = "9bb02cdc53e9c8c878ceb4ce30c87ce5c7fa54b1"
export const STUDIO_ROW5_BROWSER_TICKET_FLAGS = ["NEXT_PUBLIC_STUDIO_LAYOUT_API_TICKET_ENABLED"]

export const STUDIO_ROW5_BROWSER_TICKET_ENV_BLOCK = [
  "# STUDIO ROW 5 BROWSER LAYOUT API TICKET AUTH (OWNER-G, G-S4). Exact \"true\" enables it; default OFF.",
  "# Off: every browser-side Studio fetch to Layout runs directly via `fetch(url, init)` with zero extra network calls and zero extra headers.",
  "# On: browser-side Studio fetches to Layout (`/slides/inventory`, `/api/presentations/{id}`, `/theme/css-variables`, `/derivative-elements`, `PUT /slides`) mint, cache, and attach `X-Layout-Viewer-Ticket` via `POST /api/presentations/{id}/viewer-ticket?scope=view|edit`, invalidate and retry once on Layout 401, and fail soft when the ticket endpoint returns 404/unavailable.",
  "NEXT_PUBLIC_STUDIO_LAYOUT_API_TICKET_ENABLED=\"false\"",
  ""
].join("\n")

const registryModule = "(await import('./studio-row5-browser-ticket-strip.mjs'))"
const registryMark = " // LATER-CHANGE: OWNER-G, Row 5 browser-side Layout REST API viewer-ticket auth (NEXT_PUBLIC_STUDIO_LAYOUT_API_TICKET_ENABLED)"
export const STUDIO_ROW5_BROWSER_TICKET_REGISTRY_LINES = [
  "  ..." + registryModule + ".STUDIO_ROW5_BROWSER_TICKET_SCOPE_FILES," + registryMark + "\n",
  "  " + registryModule + ".STUDIO_ROW5_BROWSER_TICKET_ENV_BLOCK," + registryMark + "\n",
  "  " + registryModule + ".stripStudioRow5BrowserTicket," + registryMark + "\n",
]

export const STUDIO_ROW5_BROWSER_TICKET_REVERSE_HUNKS = {
  "app/builder/page.tsx": [
    [
      "import { isStudioLayoutApiTicketEnabled, layoutApiFetchFor } from '@/lib/studio-layout-api-ticket' // ROW5-BROWSER-TICKET\n",
      ""
    ],
    [
      "      const fetch = layoutApiFetchFor(id, 'view') // ROW5-BROWSER-TICKET\n",
      ""
    ],
    [
      "      const fetch = layoutApiFetchFor(presentationId, 'view') // ROW5-BROWSER-TICKET\n",
      ""
    ],
    [
      "      fetchImpl: layoutApiFetchFor(targetPresentationId, 'view'), // ROW5-BROWSER-TICKET\n",
      ""
    ],
    [
      "        const fetch = layoutApiFetchFor(shownId, 'view') // ROW5-BROWSER-TICKET // CHAT-STALE-VIEWER-GUARD CHAT-ELEMENT-EDIT-2\n",
      ""
    ],
    [
      "        const fetch = layoutApiFetchFor(sigId, 'view') // ROW5-BROWSER-TICKET // CHAT-STALE-VIEWER-GUARD CHAT-ELEMENT-EDIT-2\n",
      ""
    ],
    [
      "    const fetch = layoutApiFetchFor(presentationId, 'view') // ROW5-BROWSER-TICKET // CHAT-ELEMENT-EDIT-2\n",
      ""
    ],
    [
      "  if (process.env.NEXT_PUBLIC_STUDIO_DECK_SYNC_TRUTH === 'true' && !deckSyncRowCountRef.current && isStudioLayoutApiTicketEnabled()) deckSyncRowCountRef.current = createSettledRowCountWriter({ readLayoutCount: async id => { const result = await fetchSlideInventory({ baseUrl: getLayoutServiceUrl(), presentationId: id, fetchImpl: layoutApiFetchFor(id, 'view') }); return result.kind === 'ok' ? result.inventory.slideCount : null }, getDisplayed: () => slideComposerPresentationRef.current, isBuilding: () => deckSyncBuildingRef.current, writeRowCount: count => { if (currentSessionIdRef.current && persistenceRef.current) persistenceRef.current.updateMetadata({ slideCount: count, lastMessageAt: new Date() }, { passive: true }) } }) // ROW5-BROWSER-TICKET // DECK-SYNC-TRUTH\n",
      ""
    ],
    [
      "        const fetch = layoutApiFetchFor(manualSourcePresentationId, 'view') // ROW5-BROWSER-TICKET\n",
      ""
    ]
  ],
  "components/studio-personal/studio-p2-details.tsx": [
    [
      "import { fetchLayoutWithTicket } from \"@/lib/studio-layout-api-ticket\" // ROW5-BROWSER-TICKET\n",
      ""
    ],
    [
      "        const layoutResponse = await fetchLayoutWithTicket(`${getLayoutServiceUrl()}/api/presentations/${encodeURIComponent(target.presentationId)}/derivative-elements`, { signal: controller.signal, cache: \"no-store\" }, target.presentationId, \"view\") // ROW5-BROWSER-TICKET\n",
      "        const layoutResponse = await fetch(`${getLayoutServiceUrl()}/api/presentations/${encodeURIComponent(target.presentationId)}/derivative-elements`, { signal: controller.signal, cache: \"no-store\" })\n"
    ],
    [
      "      const response = await fetchLayoutWithTicket(`${getLayoutServiceUrl()}/api/presentations/${encodeURIComponent(deck.presentationId)}/derivative-elements?${new URLSearchParams({ created_by: \"user\", change_summary: \"Updated from Your details\" })}`, { // ROW5-BROWSER-TICKET\n        method: \"PUT\", headers: { \"Content-Type\": \"application/json\" }, body: JSON.stringify(body),\n      }, deck.presentationId, \"edit\") // ROW5-BROWSER-TICKET\n",
      "      const response = await fetch(`${getLayoutServiceUrl()}/api/presentations/${encodeURIComponent(deck.presentationId)}/derivative-elements?${new URLSearchParams({ created_by: \"user\", change_summary: \"Updated from Your details\" })}`, {\n        method: \"PUT\", headers: { \"Content-Type\": \"application/json\" }, body: JSON.stringify(body),\n      })\n"
    ]
  ],
  "hooks/use-builder-session.ts": [
    [
      "import { fetchLayoutWithTicket } from '@/lib/studio-layout-api-ticket' // ROW5-BROWSER-TICKET\n",
      ""
    ],
    [
      "                const response = await fetchLayoutWithTicket( // ROW5-BROWSER-TICKET\n                  `${getLayoutServiceUrl()}/api/presentations/${encodeURIComponent(presentationId)}`,\n                  { cache: 'no-store' },\n                  presentationId, // ROW5-BROWSER-TICKET\n                  'view', // ROW5-BROWSER-TICKET\n                )\n",
      "                const response = await fetch(\n                  `${getLayoutServiceUrl()}/api/presentations/${encodeURIComponent(presentationId)}`,\n                  { cache: 'no-store' },\n                )\n"
    ]
  ],
  "hooks/use-deck-changed-notice.ts": [
    [
      "import { fetchLayoutWithTicket } from '@/lib/studio-layout-api-ticket' // ROW5-BROWSER-TICKET\n",
      ""
    ],
    [
      "            fetchImpl: (input, init) => fetchLayoutWithTicket(input, init, presentationId, 'view'), // ROW5-BROWSER-TICKET\n",
      "            fetchImpl: (input, init) => fetch(input, init),\n"
    ]
  ],
  "hooks/use-deck-theme-palette.ts": [
    [
      "import { fetchLayoutWithTicket } from '@/lib/studio-layout-api-ticket' // ROW5-BROWSER-TICKET\n",
      ""
    ],
    [
      "    fetchLayoutWithTicket(`${layoutServiceUrl}/api/presentations/${encodeURIComponent(presentationId)}/theme/css-variables`, { // ROW5-BROWSER-TICKET\n      cache: 'no-store',\n    }, presentationId, 'view') // ROW5-BROWSER-TICKET\n",
      "    fetch(`${layoutServiceUrl}/api/presentations/${encodeURIComponent(presentationId)}/theme/css-variables`, {\n      cache: 'no-store',\n    })\n"
    ]
  ],
  "hooks/use-slide-rail-identity.ts": [
    [
      "import { fetchLayoutWithTicket } from '@/lib/studio-layout-api-ticket' // ROW5-BROWSER-TICKET\n",
      ""
    ],
    [
      "      fetchImpl: (input, init) => fetchLayoutWithTicket(input, init, presentationId, 'view'), // ROW5-BROWSER-TICKET\n",
      "      fetchImpl: (input, init) => fetch(input, init),\n"
    ]
  ],
  "hooks/use-studio-deck-card-rehome.ts": [
    [
      "import { fetchLayoutWithTicket } from '@/lib/studio-layout-api-ticket' // ROW5-BROWSER-TICKET\n",
      ""
    ],
    [
      "    void store.request(id, () => readPresentationHere({ getBaseUrl: getLayoutServiceUrl, presentationId: id, fetchImpl: (input, init) => fetchLayoutWithTicket(input, init, id, 'view') })).then(result => { if (live) { if (result === 'unknown') setFailedId(id); refresh() } }) // ROW5-BROWSER-TICKET\n",
      "    void store.request(id, () => readPresentationHere({ getBaseUrl: getLayoutServiceUrl, presentationId: id, fetchImpl: (input, init) => fetch(input, init) })).then(result => { if (live) { if (result === 'unknown') setFailedId(id); refresh() } })\n"
    ]
  ],
  "hooks/use-studio-deck-card-thumbnail.tsx": [
    [
      "import { fetchLayoutWithTicket } from '@/lib/studio-layout-api-ticket' // ROW5-BROWSER-TICKET\n",
      ""
    ],
    [
      "    void store.request(id, () => readDeckCardThumbnail({ getBaseUrl: getLayoutServiceUrl, presentationId: id, fetchImpl: (input, init) => fetchLayoutWithTicket(input, init, id, 'view') })).then(() => { if (live) refresh() }) // ROW5-BROWSER-TICKET\n",
      "    void store.request(id, () => readDeckCardThumbnail({ getBaseUrl: getLayoutServiceUrl, presentationId: id, fetchImpl: (input, init) => fetch(input, init) })).then(() => { if (live) refresh() })\n"
    ]
  ],
  "hooks/use-studio-publish-preview-frame.ts": [
    [
      "import { fetchLayoutWithTicket } from '@/lib/studio-layout-api-ticket' // ROW5-BROWSER-TICKET\n",
      ""
    ],
    [
      "    void readPresentationHere({ getBaseUrl: getLayoutServiceUrl, presentationId, fetchImpl: (input, init) => fetchLayoutWithTicket(input, init, presentationId, 'view') }).then( // ROW5-BROWSER-TICKET\n",
      "    void readPresentationHere({ getBaseUrl: getLayoutServiceUrl, presentationId, fetchImpl: (input, init) => fetch(input, init) }).then(\n"
    ]
  ],
  "hooks/use-studio-publish-preview-inventory.ts": [
    [
      "import { layoutApiFetchFor } from '@/lib/studio-layout-api-ticket' // ROW5-BROWSER-TICKET\n",
      ""
    ],
    [
      "    const fetch = layoutApiFetchFor(presentationId, 'view') // ROW5-BROWSER-TICKET\n",
      ""
    ]
  ],
  "lib/studio-image-pending-runtime.ts": [
    [
      "import { fetchLayoutWithTicket } from '@/lib/studio-layout-api-ticket' // ROW5-BROWSER-TICKET\n",
      ""
    ],
    [
      "    fetchImpl: (url, init) => fetchLayoutWithTicket(url, init, presentationId, init?.method === 'PUT' ? 'edit' : 'view'), // ROW5-BROWSER-TICKET\n",
      "    fetchImpl: (url, init) => fetch(url, init),\n"
    ]
  ],
  "scripts/test-studio-pl60b-publish-preview-ticket.mjs": [
    [
      "import { stripStudioRow5BrowserTicket } from './studio-row5-browser-ticket-strip.mjs' // LATER-CHANGES: registry read (ROW5-BROWSER-TICKET)\n",
      ""
    ],
    [
      "    const now = rel === REGISTRY_FILE ? real(rel) : stripStudioRow5BrowserTicket(rel, real(rel)), out = STRIP.stripPl60bPublishPreviewTicket(rel, now) // LATER-CHANGES: registry read (ROW5-BROWSER-TICKET)\n",
      "    const now = real(rel), out = STRIP.stripPl60bPublishPreviewTicket(rel, now)\n"
    ],
    [
      "    const added = stripStudioRow5BrowserTicket(rel, real(rel)).split('\\n').filter(l => { const n = count.get(l) || 0; if (n > 0) { count.set(l, n - 1); return false } return true }); assert.ok(added.length > 0 && added.every(l => STRIP.PL60B_MARKER_RE.test(l)), `${rel}: unmarked added lines: ${added.filter(l => !STRIP.PL60B_MARKER_RE.test(l)).join(' | ')}`) } // LATER-CHANGES: registry read (ROW5-BROWSER-TICKET)\n",
      "    const added = real(rel).split('\\n').filter(l => { const n = count.get(l) || 0; if (n > 0) { count.set(l, n - 1); return false } return true }); assert.ok(added.length > 0 && added.every(l => STRIP.PL60B_MARKER_RE.test(l)), `${rel}: unmarked added lines: ${added.filter(l => !STRIP.PL60B_MARKER_RE.test(l)).join(' | ')}`) }\n"
    ]
  ],
  "scripts/test-studio-publish-preview-inventory.mjs": [
    [
      "    '@/lib/studio-layout-api-ticket': { layoutApiFetchFor: () => fetch }, // LATER-CHANGES: registry read (ROW5-BROWSER-TICKET): flag off here, pass through to fetch\n",
      ""
    ]
  ],
  "scripts/test-studio-rail-slide-identity.mjs": [
    [
      "    if (name === '@/lib/studio-layout-api-ticket') return { fetchLayoutWithTicket: (input, init) => fetchImpl(input, init) } // LATER-CHANGES: registry read (ROW5-BROWSER-TICKET): flag off here, pass through to fetchImpl\n",
      ""
    ]
  ]
}

const REGISTRY = "scripts/studio-later-changes.mjs"
const takeOut = (text, part) => {
  const at = text.indexOf(part)
  return at === -1 ? text : text.slice(0, at) + text.slice(at + part.length)
}

/** Pure strip: restores every modified file byte-for-byte to base; leaves untouched files unchanged. */
export function stripStudioRow5BrowserTicket(rel, text) {
  if (typeof text !== "string") return text
  if (rel === REGISTRY) return STUDIO_ROW5_BROWSER_TICKET_REGISTRY_LINES.reduce(takeOut, text)
  if (rel === ".env.example") return takeOut(text, "\n" + STUDIO_ROW5_BROWSER_TICKET_ENV_BLOCK)
  const hunks = STUDIO_ROW5_BROWSER_TICKET_REVERSE_HUNKS[rel]
  if (!hunks) return text
  let out = text
  for (const [now, before] of hunks) {
    const at = out.indexOf(now)
    if (at >= 0) out = out.slice(0, at) + before + out.slice(at + now.length)
  }
  return out
}

export const STUDIO_ROW5_BROWSER_TICKET_SCOPE_FILES = new Set([
  ".env.example",
  "app/builder/page.tsx",
  "components/studio-personal/studio-p2-details.tsx",
  "hooks/use-builder-session.ts",
  "hooks/use-deck-changed-notice.ts",
  "hooks/use-deck-theme-palette.ts",
  "hooks/use-slide-rail-identity.ts",
  "hooks/use-studio-deck-card-rehome.ts",
  "hooks/use-studio-deck-card-thumbnail.tsx",
  "hooks/use-studio-publish-preview-frame.ts",
  "hooks/use-studio-publish-preview-inventory.ts",
  "lib/studio-image-pending-runtime.ts",
  "lib/studio-layout-api-ticket.ts",
  "scripts/studio-later-changes.mjs",
  "scripts/studio-row5-browser-ticket-strip.mjs",
  "scripts/test-studio-pl60b-publish-preview-ticket.mjs",
  "scripts/test-studio-publish-preview-inventory.mjs",
  "scripts/test-studio-rail-slide-identity.mjs",
  "scripts/test-studio-row5-browser-ticket.mjs",
])
