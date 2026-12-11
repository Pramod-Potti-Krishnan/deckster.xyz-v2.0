// OWNER-G (Card 4C + 4D: CA-364 / CA-365 / CA-366 / CA-367): Firm logo upload, 3-state deck identity resolution, and One Way In own-storage URL allowlist.
// Default-OFF behind STUDIO_FIRM_LOGO_UPLOAD_ENABLED and NEXT_PUBLIC_STUDIO_FIRM_LOGO_UPLOAD_ENABLED (exact "true").
// Plain Node, zero disk or git I/O: restores every modified file byte-for-byte to M358 (edb2e3ea53ad).

export const STUDIO_CARD4_FIRM_LOGO_BASE_COMMIT = "edb2e3ea53ad"
export const STUDIO_CARD4_FIRM_LOGO_FLAGS = [
  "STUDIO_FIRM_LOGO_UPLOAD_ENABLED",
  "NEXT_PUBLIC_STUDIO_FIRM_LOGO_UPLOAD_ENABLED",
]

export const STUDIO_CARD4_FIRM_LOGO_ENV_BLOCK = [
  "# STUDIO FIRM LOGO UPLOAD (OWNER-G, Card 4C + 4D: CA-364 / CA-365 / CA-366 / CA-367). Both flags take the exact string \"true\" and default off.",
  "# Off: GET/POST/DELETE /api/profile/firm-logo return 404 before touching session, DB or storage; profile UI, deck identity, Brand Kit, Presentation Settings and account routes behave identically to baseline.",
  "# On: users can upload, preview, replace and remove a PNG/JPEG firm logo (<= 2 MiB, <= 2048x2048) stored in Supabase bucket `firm-logos`, defaulting into decks via 3-state precedence (explicit choice/clear > Brand Kit > profile default > absent), and all logo URL inputs enforce the own-storage origin/prefix allowlist.",
  "# Apply `prisma/migrations/20261210_add_user_firm_logo_url/migration.sql` and create bucket `firm-logos` ONLY after PK's explicit written approval before enabling.",
  "STUDIO_FIRM_LOGO_UPLOAD_ENABLED=\"false\"",
  "NEXT_PUBLIC_STUDIO_FIRM_LOGO_UPLOAD_ENABLED=\"false\"",
  "DECKSTER_LOGO_STORAGE_ORIGIN=\"\"",
  ""
].join("\n")

const registryModule = "(await import('./studio-card4-firm-logo-strip.mjs'))"
const registryMark = " // LATER-CHANGE: OWNER-G, Card 4C + 4D firm logo upload and own-storage allowlist (STUDIO_FIRM_LOGO_UPLOAD_ENABLED / NEXT_PUBLIC_STUDIO_FIRM_LOGO_UPLOAD_ENABLED)"
export const STUDIO_CARD4_FIRM_LOGO_REGISTRY_LINES = [
  "  ..." + registryModule + ".STUDIO_CARD4_FIRM_LOGO_SCOPE_FILES," + registryMark + "\n",
  "  " + registryModule + ".STUDIO_CARD4_FIRM_LOGO_ENV_BLOCK," + registryMark + "\n",
  "  " + registryModule + ".stripStudioCard4FirmLogo," + registryMark + "\n",
]

export const STUDIO_CARD4_FIRM_LOGO_REVERSE_HUNKS = {
  "app/(app)/settings/profile/page.tsx": [
    [
      "import { FirmLogoUploadField } from \"@/components/settings/firm-logo-upload-field\" // CARD4-FIRM-LOGO\n",
      ""
    ],
    [
      "const FIRM_LOGO_UPLOAD_ENABLED = process.env.NEXT_PUBLIC_STUDIO_FIRM_LOGO_UPLOAD_ENABLED === \"true\" // CARD4-FIRM-LOGO\n",
      ""
    ],
    [
      "        {FIRM_LOGO_UPLOAD_ENABLED && ( // CARD4-FIRM-LOGO\n          <>\n            <FirmLogoUploadField variant=\"legacy\" />\n            <Separator />\n          </>\n        )}\n\n",
      ""
    ]
  ],
  "app/api/account/export/route.ts": [
    [
      "import { isFirmLogoUploadServerEnabled } from \"@/lib/firm-logo\" // CARD4-FIRM-LOGO\nimport { getUserFirmLogoUrl } from \"@/lib/firm-logo-db\" // CARD4-FIRM-LOGO\n",
      ""
    ],
    [
      "    const firmLogoUrl = isFirmLogoUploadServerEnabled() ? await getUserFirmLogoUrl(userId) : undefined // CARD4-FIRM-LOGO\n\n",
      ""
    ],
    [
      "      profile: user && firmLogoUrl !== undefined ? { ...user, firmLogoUrl } : user, // CARD4-FIRM-LOGO\n",
      "      profile: user,\n"
    ]
  ],
  "app/api/account/route.ts": [
    [
      "import { isFirmLogoUploadServerEnabled } from \"@/lib/firm-logo\" // CARD4-FIRM-LOGO\nimport { deleteAllFirmLogosForUser } from \"@/lib/supabase-storage\" // CARD4-FIRM-LOGO\n",
      ""
    ],
    [
      "    // CARD4-FIRM-LOGO: Best-effort firm-logo storage erasure when enabled (log counts/booleans only, never paths/URLs).\n    if (isFirmLogoUploadServerEnabled()) { // CARD4-FIRM-LOGO\n      const logoCleanup = await deleteAllFirmLogosForUser(userId) // CARD4-FIRM-LOGO\n      console.info(\"[api/account] firm logo cleanup\", { ok: logoCleanup.ok, deletedCount: logoCleanup.deletedCount }) // CARD4-FIRM-LOGO\n    } // CARD4-FIRM-LOGO\n\n",
      ""
    ]
  ],
  "app/api/themes/[id]/brand/route.ts": [
    [
      "import { isAllowedFirmLogoUrl, isFirmLogoUploadServerEnabled } from '@/lib/firm-logo' // CARD4-FIRM-LOGO\n",
      ""
    ],
    [
      "  if (isFirmLogoUploadServerEnabled() && checked.record.logo_url && !isAllowedFirmLogoUrl(checked.record.logo_url)) return refuse(422, 'invalid_brand', { field: 'logo_url' }) // CARD4-FIRM-LOGO\n",
      ""
    ]
  ],
  "components/builder/deck-identity-dialog.tsx": [
    [
      "import { FIRM_LOGO_MAX_URL_CHARS, isAllowedFirmLogoUrl, isFirmLogoUploadClientEnabled } from \"@/lib/firm-logo\" // CARD4-FIRM-LOGO\n",
      ""
    ],
    [
      "  const firmLogoEnabled = isFirmLogoUploadClientEnabled() // CARD4-FIRM-LOGO\n",
      ""
    ],
    [
      "  const logoMode = draft.logoMode ?? (logoUrl.length > 0 ? \"explicit\" : \"inherit\") // CARD4-FIRM-LOGO\n  const logoLooksWrong = firmLogoEnabled // CARD4-FIRM-LOGO\n    ? logoMode !== \"clear\" && logoUrl.length > 0 && !isAllowedFirmLogoUrl(logoUrl) // CARD4-FIRM-LOGO\n    : logoUrl.length > 0 && !/^https:\\/\\//i.test(logoUrl) // CARD4-FIRM-LOGO\n",
      "  const logoLooksWrong = logoUrl.length > 0 && !/^https:\\/\\//i.test(logoUrl)\n"
    ],
    [
      "    if (firmLogoEnabled && logoLooksWrong) return // CARD4-FIRM-LOGO\n",
      ""
    ],
    [
      "              {firmLogoEnabled && ( // CARD4-FIRM-LOGO\n                <div className=\"flex flex-wrap items-center gap-2 pb-1 text-xs\" data-studio-deck-identity-logo-mode={logoMode}>\n                  <label className=\"inline-flex items-center gap-1.5 cursor-pointer\">\n                    <input\n                      type=\"checkbox\"\n                      checked={logoMode === \"clear\"}\n                      onChange={(event) =>\n                        setDraft((prev) =>\n                          event.target.checked\n                            ? { ...prev, logoMode: \"clear\", logoUrl: \"\" }\n                            : { ...prev, logoMode: \"inherit\", logoUrl: \"\" }\n                        )\n                      }\n                    />\n                    <span>No logo for this deck</span>\n                  </label>\n                  <Link href=\"/settings/profile\" className=\"underline underline-offset-2 hover:no-underline\">\n                    Manage firm logo in profile\n                  </Link>\n                </div>\n              )}\n",
      ""
    ],
    [
      "                aria-invalid={studioShell || firmLogoEnabled ? logoLooksWrong : undefined}\n                aria-describedby={(studioShell || firmLogoEnabled) && logoLooksWrong ? \"deck-identity-logo-warning\" : undefined}\n                maxLength={firmLogoEnabled ? FIRM_LOGO_MAX_URL_CHARS : DECK_IDENTITY_MAX_LENGTH}\n                disabled={firmLogoEnabled && logoMode === \"clear\"}\n                value={firmLogoEnabled && logoMode === \"clear\" ? \"\" : (draft.logoUrl ?? \"\")}\n                placeholder={firmLogoEnabled ? \"Default from Brand Kit or profile\" : \"Optional — https://…\"}\n",
      "                aria-invalid={studioShell ? logoLooksWrong : undefined}\n                aria-describedby={studioShell && logoLooksWrong ? \"deck-identity-logo-warning\" : undefined}\n                maxLength={DECK_IDENTITY_MAX_LENGTH}\n                value={draft.logoUrl ?? \"\"}\n                placeholder=\"Optional — https://…\"\n"
    ],
    [
      "                  setDraft((prev) =>\n                    firmLogoEnabled\n                      ? { ...prev, logoUrl: event.target.value, logoMode: event.target.value.trim() ? \"explicit\" : \"inherit\" }\n                      : { ...prev, logoUrl: event.target.value }\n                  )\n",
      "                  setDraft((prev) => ({ ...prev, logoUrl: event.target.value }))\n"
    ],
    [
      "                <p data-studio-deck-identity-warning={studioShell ? \"true\" : undefined} id={studioShell || firmLogoEnabled ? \"deck-identity-logo-warning\" : undefined} role={studioShell || firmLogoEnabled ? \"alert\" : undefined} className=\"text-xs text-amber-600 dark:text-amber-400\">\n                  {firmLogoEnabled\n                    ? \"Only uploaded Deckster firm logo URLs are allowed. Upload your logo in Profile settings.\"\n                    : \"Must start with https:// — anything else is ignored.\"}\n",
      "                <p data-studio-deck-identity-warning={studioShell ? \"true\" : undefined} id={studioShell ? \"deck-identity-logo-warning\" : undefined} role={studioShell ? \"alert\" : undefined} className=\"text-xs text-amber-600 dark:text-amber-400\">\n                  Must start with https:// — anything else is ignored.\n"
    ],
    [
      "            <Button data-studio-deck-identity-action={studioShell ? \"save\" : undefined} disabled={firmLogoEnabled && logoLooksWrong} onClick={onSave}>Save</Button>\n",
      "            <Button data-studio-deck-identity-action={studioShell ? \"save\" : undefined} onClick={onSave}>Save</Button>\n"
    ]
  ],
  "components/presentation-settings-panel.tsx": [
    [
      " * that appear consistently across all slides.\n */\n// CARD4-FIRM-LOGO START\nconst CARD4_MASTER_LOGO_PREFIX = '/storage/v1/object/public/firm-logos/'\nconst CARD4_MASTER_LOGO_OBJECT_RE = /^[A-Za-z0-9_-]{1,128}\\/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\\.(png|jpg)$/\nconst CARD4_MASTER_LOGO_FORBIDDEN_RE = /\\.\\.|%2f|%5c|\\\\/i\nconst CARD4_MASTER_LOGO_CTRL_WS_RE = /[\\u0000-\\u001f\\u007f\\s]/\n\nfunction isCard4MasterFirmLogoEnabled(): boolean {\n  try {\n    return process.env.NEXT_PUBLIC_STUDIO_FIRM_LOGO_UPLOAD_ENABLED === 'true'\n  } catch {\n    return false\n  }\n}\n\nfunction isAllowedCard4MasterLogoUrl(raw: unknown): boolean {\n  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 2048) return false\n  if (CARD4_MASTER_LOGO_CTRL_WS_RE.test(raw) || CARD4_MASTER_LOGO_FORBIDDEN_RE.test(raw)) return false\n  if (raw.includes('?') || raw.includes('#')) return false\n  const envOrigin = process.env.DECKSTER_LOGO_STORAGE_ORIGIN || process.env.NEXT_PUBLIC_SUPABASE_URL || ''\n  let expectedOrigin = ''\n  try {\n    const o = new URL(envOrigin.trim())\n    if (o.protocol !== 'https:' || !o.hostname || o.username || o.password) return false\n    expectedOrigin = o.origin\n  } catch {\n    return false\n  }\n  try {\n    const parsed = new URL(raw)\n    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return false\n    if (parsed.origin !== expectedOrigin || parsed.search !== '' || parsed.hash !== '') return false\n    if (!parsed.pathname.startsWith(CARD4_MASTER_LOGO_PREFIX)) return false\n    const objectPath = parsed.pathname.slice(CARD4_MASTER_LOGO_PREFIX.length)\n    if (!CARD4_MASTER_LOGO_OBJECT_RE.test(objectPath)) return false\n    return raw === `${expectedOrigin}${CARD4_MASTER_LOGO_PREFIX}${objectPath}`\n  } catch {\n    return false\n  }\n}\n// CARD4-FIRM-LOGO END\n\nexport function PresentationSettingsPanel({\n  isOpen,\n",
      " * that appear consistently across all slides.\n */\nexport function PresentationSettingsPanel({\n  isOpen,\n"
    ],
    [
      "   */\n  const handleLogoUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {\n    if (isCard4MasterFirmLogoEnabled()) { // CARD4-FIRM-LOGO: retire broken /api/upload logo stub when firm-logo upload is enabled\n      toast({\n        title: 'Manage logo in Profile settings',\n        description: 'Upload or replace your firm logo in Profile settings (/settings/profile).',\n        variant: 'destructive'\n      })\n      return\n    } // CARD4-FIRM-LOGO\n    if (studio && !studioIsCurrent()) return\n    const studioVersion = studioDraft.current.version\n",
      "   */\n  const handleLogoUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {\n    if (studio && !studioIsCurrent()) return\n    const studioVersion = studioDraft.current.version\n"
    ],
    [
      "        : null\n\n      if (isCard4MasterFirmLogoEnabled() && logo && !isAllowedCard4MasterLogoUrl(logo.image_url)) { // CARD4-FIRM-LOGO: enforce own-storage allowlist\n        toast({\n          title: 'Invalid logo URL',\n          description: 'Only uploaded Deckster firm logo URLs are allowed.',\n          variant: 'destructive'\n        })\n        return\n      } // CARD4-FIRM-LOGO\n\n      await sendOwnedCommand('updateDerivativeElements', {\n        presentationId,\n",
      "        : null\n\n      await sendOwnedCommand('updateDerivativeElements', {\n        presentationId,\n"
    ],
    [
      "\n              {/* Logo Actions */}\n              {isCard4MasterFirmLogoEnabled() && (\n                <p data-studio-master-firm-logo-note=\"true\" className=\"text-[11px] text-gray-500 dark:text-slate-400\">\n                  Upload or change your firm logo in Profile settings (/settings/profile).\n                </p>\n              )}\n              {!isCard4MasterFirmLogoEnabled() && (\n              <div data-studio-master-part={studio ? 'logo-actions' : undefined} className=\"flex gap-2\">\n                <Button\n",
      "\n              {/* Logo Actions */}\n              <div data-studio-master-part={studio ? 'logo-actions' : undefined} className=\"flex gap-2\">\n                <Button\n"
    ],
    [
      "                />\n              </div>\n              )}\n\n              {/* AI Generation Prompt */}\n              {!isCard4MasterFirmLogoEnabled() && showLogoPrompt && (\n                <div className=\"space-y-1.5 p-2.5 bg-purple-50 rounded-lg border border-purple-200\">\n                  <Label htmlFor=\"logo-prompt\" className=\"text-[10px] text-purple-700\">\n",
      "                />\n              </div>\n\n              {/* AI Generation Prompt */}\n              {showLogoPrompt && (\n                <div className=\"space-y-1.5 p-2.5 bg-purple-50 rounded-lg border border-purple-200\">\n                  <Label htmlFor=\"logo-prompt\" className=\"text-[10px] text-purple-700\">\n"
    ],
    [
      "\n              {/* Direct URL Input */}\n              {!isCard4MasterFirmLogoEnabled() && (\n              <div className=\"space-y-1.5\">\n                <Label htmlFor=\"logo-url\" className=\"text-[10px] text-gray-600 dark:text-slate-300\">\n",
      "\n              {/* Direct URL Input */}\n              <div className=\"space-y-1.5\">\n                <Label htmlFor=\"logo-url\" className=\"text-[10px] text-gray-600 dark:text-slate-300\">\n"
    ],
    [
      "                />\n              </div>\n              )}\n\n              {/* Alt Text */}\n",
      "                />\n              </div>\n\n              {/* Alt Text */}\n"
    ]
  ],
  "components/settings/studio-p2-profile-page.tsx": [
    [
      "import { FirmLogoUploadField } from \"@/components/settings/firm-logo-upload-field\" // CARD4-FIRM-LOGO\n\nconst FIRM_LOGO_UPLOAD_ENABLED = process.env.NEXT_PUBLIC_STUDIO_FIRM_LOGO_UPLOAD_ENABLED === \"true\" // CARD4-FIRM-LOGO\n",
      ""
    ],
    [
      "        {FIRM_LOGO_UPLOAD_ENABLED && <FirmLogoUploadField variant=\"studio\" />}\n",
      ""
    ]
  ],
  "components/studio-libraries/brand-kit-panel.tsx": [
    [
      "import { isAllowedFirmLogoUrl, isFirmLogoUploadClientEnabled } from '@/lib/firm-logo' // CARD4-FIRM-LOGO\n",
      ""
    ],
    [
      "    blocksSave: enabled && (brandFormBlocksSave(state.form) || (isFirmLogoUploadClientEnabled() && Boolean(state.form.logoUrl.trim()) && !isAllowedFirmLogoUrl(state.form.logoUrl.trim()))), // CARD4-FIRM-LOGO\n",
      "    blocksSave: enabled && brandFormBlocksSave(state.form),\n"
    ],
    [
      "  const logo = isFirmLogoUploadClientEnabled() ? (isAllowedFirmLogoUrl(logoUrl.trim()) ? logoUrl.trim() : undefined) : cleanBrandLogoUrl(logoUrl) // CARD4-FIRM-LOGO\n",
      "  const logo = cleanBrandLogoUrl(logoUrl)\n"
    ],
    [
      "  const firmLogoStrict = isFirmLogoUploadClientEnabled() // CARD4-FIRM-LOGO\n  if (firmLogoStrict && state.form.logoUrl.trim() && !isAllowedFirmLogoUrl(state.form.logoUrl.trim())) problems.logoUrl = 'Logo link must be an uploaded Deckster firm logo URL.' // CARD4-FIRM-LOGO\n",
      ""
    ]
  ],
  "components/studio-personal/account-profile-editor.tsx": [
    [
      "import { keepStudioScrollFocusVisible } from \"@/lib/studio-inspector-focus\"\nimport { FirmLogoUploadField } from \"@/components/settings/firm-logo-upload-field\" // CARD4-FIRM-LOGO\n\nconst FIRM_LOGO_UPLOAD_ENABLED = process.env.NEXT_PUBLIC_STUDIO_FIRM_LOGO_UPLOAD_ENABLED === \"true\" // CARD4-FIRM-LOGO\n\n",
      "import { keepStudioScrollFocusVisible } from \"@/lib/studio-inspector-focus\"\n\n"
    ],
    [
      "        <div className=\"sp-account-readonly\"><span>Email address</span><strong>{user.email}</strong><p>Your email is linked to your Google account.</p></div>\n        {FIRM_LOGO_UPLOAD_ENABLED && <FirmLogoUploadField variant=\"details\" />}\n        <div className=\"sp-account-links\"><div><strong>Your plan</strong><p>Plan, payment method, and invoices</p></div><Link className=\"sp-button\" href=\"/billing\">Manage plan</Link></div>\n",
      "        <div className=\"sp-account-readonly\"><span>Email address</span><strong>{user.email}</strong><p>Your email is linked to your Google account.</p></div>\n        <div className=\"sp-account-links\"><div><strong>Your plan</strong><p>Plan, payment method, and invoices</p></div><Link className=\"sp-button\" href=\"/billing\">Manage plan</Link></div>\n"
    ],
    [
      "    <div className=\"sp-account-readonly\"><span>Email address</span><strong>{user.email}</strong><p>Your email is linked to your Google account.</p></div>\n    {FIRM_LOGO_UPLOAD_ENABLED && <FirmLogoUploadField variant=\"details\" />}\n    <div className=\"sp-account-links\"><div><strong>Your plan</strong><p>Plan, payment method, and invoices</p></div><Link className=\"sp-button\" href=\"/billing\">Manage plan</Link></div>\n",
      "    <div className=\"sp-account-readonly\"><span>Email address</span><strong>{user.email}</strong><p>Your email is linked to your Google account.</p></div>\n    <div className=\"sp-account-links\"><div><strong>Your plan</strong><p>Plan, payment method, and invoices</p></div><Link className=\"sp-button\" href=\"/billing\">Manage plan</Link></div>\n"
    ]
  ],
  "hooks/use-deck-identity.ts": [
    [
      "import { FIRM_LOGO_CHANGED_EVENT, isAllowedFirmLogoUrl, isFirmLogoUploadClientEnabled } from '@/lib/firm-logo' // CARD4-FIRM-LOGO\n",
      ""
    ],
    [
      "  const firmLogoEnabled = enabled && isFirmLogoUploadClientEnabled() // CARD4-FIRM-LOGO\n  const [profileFirmLogoUrl, setProfileFirmLogoUrl] = useState<string | null>(null) // CARD4-FIRM-LOGO\n  const sessionUserId = (session?.user as { id?: string } | undefined)?.id ?? null // CARD4-FIRM-LOGO\n\n  useEffect(() => { // CARD4-FIRM-LOGO\n    if (!firmLogoEnabled || typeof window === 'undefined') { setProfileFirmLogoUrl(null); return } // CARD4-FIRM-LOGO\n    let active = true // CARD4-FIRM-LOGO\n    let controller: AbortController | null = null // CARD4-FIRM-LOGO\n    const loadProfileLogo = () => { // CARD4-FIRM-LOGO\n      controller?.abort() // CARD4-FIRM-LOGO\n      controller = new AbortController() // CARD4-FIRM-LOGO\n      fetch('/api/profile/firm-logo', { cache: 'no-store', signal: controller.signal }) // CARD4-FIRM-LOGO\n        .then(async (res) => { // CARD4-FIRM-LOGO\n          if (!active) return // CARD4-FIRM-LOGO\n          if (!res.ok) { setProfileFirmLogoUrl(null); return } // CARD4-FIRM-LOGO\n          const data = await res.json().catch(() => ({})) // CARD4-FIRM-LOGO\n          const next = typeof data?.firmLogoUrl === 'string' && isAllowedFirmLogoUrl(data.firmLogoUrl) ? data.firmLogoUrl : null // CARD4-FIRM-LOGO\n          setProfileFirmLogoUrl(next) // CARD4-FIRM-LOGO\n        }) // CARD4-FIRM-LOGO\n        .catch(() => { if (active) setProfileFirmLogoUrl(null) }) // CARD4-FIRM-LOGO\n    } // CARD4-FIRM-LOGO\n    loadProfileLogo() // CARD4-FIRM-LOGO\n    window.addEventListener(FIRM_LOGO_CHANGED_EVENT, loadProfileLogo) // CARD4-FIRM-LOGO\n    return () => { // CARD4-FIRM-LOGO\n      active = false // CARD4-FIRM-LOGO\n      controller?.abort() // CARD4-FIRM-LOGO\n      window.removeEventListener(FIRM_LOGO_CHANGED_EVENT, loadProfileLogo) // CARD4-FIRM-LOGO\n    } // CARD4-FIRM-LOGO\n  }, [firmLogoEnabled, sessionUserId]) // CARD4-FIRM-LOGO\n",
      ""
    ],
    [
      "  const card4Identity = useMemo(() => { // CARD4-FIRM-LOGO\n    if (!firmLogoEnabled) return null // CARD4-FIRM-LOGO\n    return buildDeckIdentity({ sessionName, form, brandKit, profileFirmLogoUrl, now: new Date() }) // CARD4-FIRM-LOGO\n  }, [firmLogoEnabled, sessionName, form, brandKit, profileFirmLogoUrl]) // CARD4-FIRM-LOGO\n\n  const baseIdentity = useMemo(() => { // CARD4-FIRM-LOGO\n",
      "  return useMemo(() => {\n"
    ],
    [
      "  return firmLogoEnabled ? card4Identity : baseIdentity // CARD4-FIRM-LOGO\n",
      ""
    ]
  ],
  "lib/deck-identity.ts": [
    [
      "  logo_source?: 'profile' | 'explicit'; // CARD4-FIRM-LOGO\n",
      ""
    ],
    [
      "/** Three-state per-deck logo choice (Card 4C): inherit from Brand Kit/Profile, explicit own-storage asset, or explicit clear. */ // CARD4-FIRM-LOGO\nexport type DeckIdentityLogoMode = 'inherit' | 'explicit' | 'clear'; // CARD4-FIRM-LOGO\n\n",
      ""
    ],
    [
      "  logoMode?: DeckIdentityLogoMode; // CARD4-FIRM-LOGO\n",
      ""
    ],
    [
      "// CARD4-FIRM-LOGO START\nconst CARD4_FIRM_LOGO_PREFIX = '/storage/v1/object/public/firm-logos/';\nconst CARD4_FIRM_LOGO_OBJECT_RE = /^[A-Za-z0-9_-]{1,128}\\/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\\.(png|jpg)$/;\nconst CARD4_FIRM_LOGO_FORBIDDEN_RE = /\\.\\.|%2f|%5c|\\\\/i;\nconst CARD4_FIRM_LOGO_CTRL_WS_RE = /[\\u0000-\\u001f\\u007f\\s]/;\nconst CARD4_FIRM_LOGO_MAX_URL = 2048;\n\nfunction isCard4FirmLogoEnabled(): boolean {\n  try {\n    return process.env.NEXT_PUBLIC_STUDIO_FIRM_LOGO_UPLOAD_ENABLED === 'true';\n  } catch {\n    return false;\n  }\n}\n\nfunction normalizeCard4HttpsOrigin(raw: unknown): string | null {\n  if (typeof raw !== 'string') return null;\n  const trimmed = raw.trim();\n  if (!trimmed || CARD4_FIRM_LOGO_CTRL_WS_RE.test(trimmed)) return null;\n  try {\n    const parsed = new URL(trimmed);\n    if (parsed.protocol !== 'https:' || !parsed.hostname || parsed.username || parsed.password) return null;\n    return parsed.origin;\n  } catch {\n    return null;\n  }\n}\n\nfunction resolveCard4LogoOrigin(configuredOrigin?: string | null): string | null {\n  if (configuredOrigin !== undefined) return normalizeCard4HttpsOrigin(configuredOrigin);\n  try {\n    const serverOverride = typeof process !== 'undefined' ? process.env.DECKSTER_LOGO_STORAGE_ORIGIN : undefined;\n    const publicSupabase = typeof process !== 'undefined' ? process.env.NEXT_PUBLIC_SUPABASE_URL : undefined;\n    return normalizeCard4HttpsOrigin(serverOverride) ?? normalizeCard4HttpsOrigin(publicSupabase);\n  } catch {\n    return null;\n  }\n}\n\nfunction isAllowedCard4FirmLogoUrl(value: unknown, configuredOrigin?: string | null): value is string {\n  if (typeof value !== 'string') return false;\n  if (value.length === 0 || value.length > CARD4_FIRM_LOGO_MAX_URL) return false;\n  if (CARD4_FIRM_LOGO_CTRL_WS_RE.test(value) || CARD4_FIRM_LOGO_FORBIDDEN_RE.test(value)) return false;\n  if (value.includes('?') || value.includes('#')) return false;\n  const expectedOrigin = resolveCard4LogoOrigin(configuredOrigin);\n  if (!expectedOrigin) return false;\n  try {\n    const parsed = new URL(value);\n    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return false;\n    if (parsed.origin !== expectedOrigin || parsed.search !== '' || parsed.hash !== '') return false;\n    if (!parsed.pathname.startsWith(CARD4_FIRM_LOGO_PREFIX)) return false;\n    const objectPath = parsed.pathname.slice(CARD4_FIRM_LOGO_PREFIX.length);\n    if (!CARD4_FIRM_LOGO_OBJECT_RE.test(objectPath)) return false;\n    return value === `${expectedOrigin}${CARD4_FIRM_LOGO_PREFIX}${objectPath}`;\n  } catch {\n    return false;\n  }\n}\n// CARD4-FIRM-LOGO END\n\n",
      ""
    ],
    [
      "  if (isCard4FirmLogoEnabled()) return isAllowedCard4FirmLogoUrl(cleaned) ? cleaned : undefined; // CARD4-FIRM-LOGO\n",
      ""
    ],
    [
      "  /** Selected theme Brand Kit (used by 3-state resolution when Card 4 flag is enabled). */ // CARD4-FIRM-LOGO\n  brandKit?: BrandKitIdentityInput | null; // CARD4-FIRM-LOGO\n  /** Account profile default firm logo URL (used when Card 4 flag is enabled). */ // CARD4-FIRM-LOGO\n  profileFirmLogoUrl?: string | null; // CARD4-FIRM-LOGO\n  /** Optional explicit storage origin override for tests/validation. */ // CARD4-FIRM-LOGO\n  configuredOrigin?: string | null; // CARD4-FIRM-LOGO\n",
      ""
    ],
    [
      "// CARD4-FIRM-LOGO START\nexport interface ResolveDeckLogoInput {\n  form?: DeckIdentityForm | null;\n  brandKit?: BrandKitIdentityInput | null;\n  profileFirmLogoUrl?: string | null;\n  configuredOrigin?: string | null;\n}\n\nexport type ResolvedDeckLogo =\n  | { state: 'clear'; logoUrl: undefined }\n  | { state: 'explicit'; logoUrl: string }\n  | { state: 'brand_kit'; logoUrl: string }\n  | { state: 'profile'; logoUrl: string }\n  | { state: 'absent'; logoUrl: undefined };\n\n/**\n * Card 4C 3-state logo resolution before flattening to wire `logo_url`:\n *  1. Explicit per-deck choice (own-storage asset OR explicit clear — clear suppresses BOTH Brand Kit & profile default)\n *  2. Selected theme Brand Kit `logo_url` (validated against own-storage origin)\n *  3. Account profile `firmLogoUrl` default (validated against own-storage origin)\n *  4. Absent -> no `logo_url` emitted, zero placeholder.\n */\nexport function resolveDeckIdentityLogo(input: ResolveDeckLogoInput = {}): ResolvedDeckLogo {\n  const form = input.form || {};\n  if (form.logoMode === 'clear') {\n    return { state: 'clear', logoUrl: undefined };\n  }\n  const explicitRaw = cleanIdentityValue(form.logoUrl);\n  if (explicitRaw && (form.logoMode === 'explicit' || form.logoMode === undefined)) {\n    if (isAllowedCard4FirmLogoUrl(explicitRaw, input.configuredOrigin)) {\n      return { state: 'explicit', logoUrl: explicitRaw };\n    }\n  }\n  const kitRaw = cleanIdentityValue(input.brandKit?.logo_url);\n  if (kitRaw && isAllowedCard4FirmLogoUrl(kitRaw, input.configuredOrigin)) {\n    return { state: 'brand_kit', logoUrl: kitRaw };\n  }\n  const profileRaw = cleanIdentityValue(input.profileFirmLogoUrl);\n  if (profileRaw && isAllowedCard4FirmLogoUrl(profileRaw, input.configuredOrigin)) {\n    return { state: 'profile', logoUrl: profileRaw };\n  }\n  return { state: 'absent', logoUrl: undefined };\n}\n// CARD4-FIRM-LOGO END\n\n",
      ""
    ],
    [
      "  // CARD4-FIRM-LOGO START\n  if (\n    isCard4FirmLogoEnabled() &&\n    (input.brandKit !== undefined ||\n      input.profileFirmLogoUrl !== undefined ||\n      form.logoMode !== undefined ||\n      input.configuredOrigin !== undefined)\n  ) {\n    const kitOverride = brandKitIdentityOverride(input.brandKit);\n    const company = cleanIdentityValue(kitOverride ? kitOverride.company : form.company);\n    const confidentiality = cleanIdentityValue(kitOverride ? kitOverride.confidentiality : form.confidentiality);\n    const resolvedLogo = resolveDeckIdentityLogo({\n      form,\n      brandKit: input.brandKit,\n      profileFirmLogoUrl: input.profileFirmLogoUrl,\n      configuredOrigin: input.configuredOrigin,\n    });\n    const hasFormValue = Boolean(\n      company ||\n        confidentiality ||\n        resolvedLogo.state === 'explicit' ||\n        resolvedLogo.state === 'clear' ||\n        resolvedLogo.state === 'brand_kit'\n    );\n    const hasProfileValue = Boolean(presenter || resolvedLogo.state === 'profile');\n    if (!hasProfileValue && !hasFormValue) return null;\n    const logoFields: Pick<DeckIdentity, 'logo_url' | 'logo_source'> =\n      resolvedLogo.state === 'clear'\n        ? { logo_url: '' }\n        : resolvedLogo.state === 'profile' || resolvedLogo.state === 'brand_kit'\n          ? { logo_url: resolvedLogo.logoUrl, logo_source: 'profile' }\n          : resolvedLogo.state === 'explicit'\n            ? { logo_url: resolvedLogo.logoUrl }\n            : {};\n    return {\n      ...(presenter ? { presenter } : {}),\n      ...(company ? { company } : {}),\n      date: formatDeckIdentityDate(input.now),\n      ...(confidentiality ? { confidentiality } : {}),\n      ...logoFields,\n      source: hasFormValue ? 'form' : 'profile',\n    };\n  }\n  // CARD4-FIRM-LOGO END\n",
      ""
    ],
    [
      "  // CARD4-FIRM-LOGO START\n  if (isCard4FirmLogoEnabled()) {\n    if (source.logoMode === 'clear') {\n      return {\n        ...(company ? { company } : {}),\n        ...(confidentiality ? { confidentiality } : {}),\n        logoMode: 'clear',\n      };\n    }\n    if (source.logoMode === 'inherit') {\n      return {\n        ...(company ? { company } : {}),\n        ...(confidentiality ? { confidentiality } : {}),\n      };\n    }\n    if (source.logoMode === 'explicit') {\n      return {\n        ...(company ? { company } : {}),\n        ...(confidentiality ? { confidentiality } : {}),\n        ...(logoUrl ? { logoUrl, logoMode: 'explicit' as const } : {}),\n      };\n    }\n  }\n  // CARD4-FIRM-LOGO END\n",
      ""
    ]
  ],
  "lib/studio-chat-parity-identity.ts": [
    [
      "// CARD4-FIRM-LOGO START\nconst CARD4_CHAT_LOGO_PREFIX = '/storage/v1/object/public/firm-logos/'\nconst CARD4_CHAT_LOGO_OBJECT_RE = /^[A-Za-z0-9_-]{1,128}\\/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\\.(png|jpg)$/\nconst CARD4_CHAT_LOGO_FORBIDDEN_RE = /\\.\\.|%2f|%5c|\\\\/i\nconst CARD4_CHAT_LOGO_CTRL_WS_RE = /[\\u0000-\\u001f\\u007f\\s]/\n\nfunction isAllowedCard4ChatLogoUrl(raw: unknown): boolean {\n  if (typeof raw !== 'string') return false\n  const text = raw.trim()\n  if (text.length === 0 || text.length > 2048) return false\n  if (CARD4_CHAT_LOGO_CTRL_WS_RE.test(text) || CARD4_CHAT_LOGO_FORBIDDEN_RE.test(text)) return false\n  if (text.includes('?') || text.includes('#')) return false\n  const envOrigin = process.env.DECKSTER_LOGO_STORAGE_ORIGIN || process.env.NEXT_PUBLIC_SUPABASE_URL || ''\n  let expectedOrigin = ''\n  try {\n    const o = new URL(envOrigin.trim())\n    if (o.protocol !== 'https:' || !o.hostname || o.username || o.password) return false\n    expectedOrigin = o.origin\n  } catch {\n    return false\n  }\n  try {\n    const parsed = new URL(text)\n    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return false\n    if (parsed.origin !== expectedOrigin || parsed.search !== '' || parsed.hash !== '') return false\n    if (!parsed.pathname.startsWith(CARD4_CHAT_LOGO_PREFIX)) return false\n    const objectPath = parsed.pathname.slice(CARD4_CHAT_LOGO_PREFIX.length)\n    if (!CARD4_CHAT_LOGO_OBJECT_RE.test(objectPath)) return false\n    return text === `${expectedOrigin}${CARD4_CHAT_LOGO_PREFIX}${objectPath}`\n  } catch {\n    return false\n  }\n}\n// CARD4-FIRM-LOGO END\n\n",
      ""
    ],
    [
      "      if (process.env.NEXT_PUBLIC_STUDIO_FIRM_LOGO_UPLOAD_ENABLED === 'true' && !isAllowedCard4ChatLogoUrl(request.args[key])) return fail(id, 'invalid_url') // CARD4-FIRM-LOGO\n",
      ""
    ]
  ],
  "lib/supabase-storage.ts": [
    [
      "import { randomUUID } from \"crypto\" // CARD4-FIRM-LOGO\n",
      ""
    ],
    [
      "import { // CARD4-FIRM-LOGO\n  FIRM_LOGO_BUCKET as CARD4_FIRM_LOGO_BUCKET, // CARD4-FIRM-LOGO\n  FIRM_LOGO_MIME_TO_EXT, // CARD4-FIRM-LOGO\n  isAllowedFirmLogoUrl, // CARD4-FIRM-LOGO\n  isSafeFirmLogoUserId, // CARD4-FIRM-LOGO\n  isValidFirmLogoObjectPath, // CARD4-FIRM-LOGO\n  type FirmLogoMime, // CARD4-FIRM-LOGO\n} from \"@/lib/firm-logo\" // CARD4-FIRM-LOGO\n",
      ""
    ],
    [
      "\n// CARD4-FIRM-LOGO START\nexport const FIRM_LOGO_BUCKET = CARD4_FIRM_LOGO_BUCKET\n\n/**\n * Upload a user's firm logo to Supabase Storage (`firm-logos/{userId}/{uuid}.{png|jpg}`).\n * Uses an opaque UUID key with `upsert: false` so prior logo objects are retained on replace\n * and previously published decks never break.\n */\nexport async function uploadFirmLogo(\n  userId: string,\n  bytes: Uint8Array | Buffer,\n  mime: FirmLogoMime\n): Promise<{ objectPath: string; publicUrl: string }> {\n  if (!isSafeFirmLogoUserId(userId)) {\n    throw new Error(\"[supabase-storage] Invalid user id for firm logo upload\")\n  }\n  const ext = FIRM_LOGO_MIME_TO_EXT[mime]\n  if (!ext) {\n    throw new Error(\"[supabase-storage] Unsupported firm logo MIME type\")\n  }\n\n  const supabase = getSupabaseAdmin()\n  const objectPath = `${userId}/${randomUUID()}.${ext}`\n\n  const { error } = await supabase.storage\n    .from(FIRM_LOGO_BUCKET)\n    .upload(objectPath, Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength), {\n      contentType: mime,\n      upsert: false,\n      cacheControl: \"31536000\",\n    })\n\n  if (error) {\n    throw new Error(\"[supabase-storage] Firm logo upload failed\")\n  }\n\n  const {\n    data: { publicUrl },\n  } = supabase.storage.from(FIRM_LOGO_BUCKET).getPublicUrl(objectPath)\n\n  if (!isAllowedFirmLogoUrl(publicUrl)) {\n    // Clean up best-effort if the generated URL does not match our own-storage allowlist.\n    await deleteFirmLogoObject(objectPath)\n    throw new Error(\"[supabase-storage] Generated firm logo URL failed allowlist\")\n  }\n\n  return { objectPath, publicUrl }\n}\n\n/**\n * Best-effort deletion of a single newly uploaded unreferenced object key (used ONLY when\n * the subsequent DB write fails). Never throws; logs booleans/counts only.\n */\nexport async function deleteFirmLogoObject(objectPath: string): Promise<boolean> {\n  if (!isValidFirmLogoObjectPath(objectPath)) return false\n  try {\n    const supabase = getSupabaseAdmin()\n    const { error } = await supabase.storage.from(FIRM_LOGO_BUCKET).remove([objectPath])\n    return !error\n  } catch {\n    return false\n  }\n}\n\n/**\n * Deletes all stored objects under `{userId}/` in the `firm-logos` bucket (called on `DELETE /api/account`).\n * Logs counts/booleans only; never logs paths, URLs, or user identifiers.\n */\nexport async function deleteAllFirmLogosForUser(\n  userId: string\n): Promise<{ deletedCount: number; ok: boolean }> {\n  if (!isSafeFirmLogoUserId(userId)) {\n    return { deletedCount: 0, ok: false }\n  }\n  try {\n    const supabase = getSupabaseAdmin()\n    const bucket = supabase.storage.from(FIRM_LOGO_BUCKET)\n    let deletedCount = 0\n    const batchSize = 100\n\n    for (let page = 0; page < 100; page++) {\n      const { data: items, error: listError } = await bucket.list(userId, {\n        limit: batchSize,\n        offset: 0,\n      })\n      if (listError) {\n        return { deletedCount, ok: false }\n      }\n      if (!items || items.length === 0) {\n        break\n      }\n\n      const paths: string[] = []\n      for (const item of items) {\n        if (!item?.name) continue\n        const candidate = `${userId}/${item.name}`\n        if (isValidFirmLogoObjectPath(candidate)) {\n          paths.push(candidate)\n        }\n      }\n\n      if (paths.length === 0) {\n        break\n      }\n\n      const { error: removeError } = await bucket.remove(paths)\n      if (removeError) {\n        return { deletedCount, ok: false }\n      }\n      deletedCount += paths.length\n      if (items.length < batchSize) {\n        break\n      }\n    }\n\n    return { deletedCount, ok: true }\n  } catch {\n    return { deletedCount: 0, ok: false }\n  }\n}\n// CARD4-FIRM-LOGO END\n",
      ""
    ]
  ],
  "scripts/test-atlas-details-harness.mjs": [
    [
      "import { stripStudioCard4FirmLogo } from './studio-card4-firm-logo-strip.mjs' // LATER-CHANGES: registry read (CARD4-FIRM-LOGO): this harness reads studio-personal leaves through the strip of the change registered after it\n",
      ""
    ],
    [
      "    const rel = `components/studio-personal/${name}.tsx`\n    const path = new URL(`../${rel}`, import.meta.url)\n    const compiled = ts.transpileModule(stripStudioCard4FirmLogo(rel, fs.readFileSync(path, 'utf8')), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX }, reportDiagnostics: true }) // LATER-CHANGES: registry read (CARD4-FIRM-LOGO)\n",
      "    const path = new URL(`../components/studio-personal/${name}.tsx`, import.meta.url)\n    const compiled = ts.transpileModule(fs.readFileSync(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX }, reportDiagnostics: true })\n"
    ]
  ],
  "scripts/test-studio-brand-kit.mjs": [
    [
      "  net.splice(0, net.length, ...net.filter(rel => rel !== 'lib/supabase-storage.ts' && rel !== 'prisma/migrations/20261210_add_user_firm_logo_url/migration.sql')) // LATER-CHANGES: registry read (CARD4-FIRM-LOGO): lib/supabase-storage.ts and the additive migration SQL are Card 4's registered files; Brand Kit's own commits are still held to its scope above\n",
      ""
    ]
  ],
  "scripts/test-studio-p2-profile-page.mjs": [
    [
      "import { stripStudioCard4FirmLogo } from './studio-card4-firm-logo-strip.mjs' // LATER-CHANGES: registry read (CARD4-FIRM-LOGO): this test reads profile files through the strip of the change registered after it\n",
      ""
    ],
    [
      "const read = rel => stripVoiceCore(rel, stripStudioCard4FirmLogo(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8'))) // LATER-CHANGES: registry read (CARD4-FIRM-LOGO): innermost, so older strips see the file as it was before this change\n",
      "const read = rel => stripVoiceCore(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8'))\n"
    ]
  ],
  "scripts/test-studio-pl70-b3a-consumer-cutover.mjs": [
    [
      "import { stripStudioCard4FirmLogo } from './studio-card4-firm-logo-strip.mjs' // LATER-CHANGES: registry read (CARD4-FIRM-LOGO): this test reads .env.example and the registry through the strip of the change registered after it\n",
      ""
    ],
    [
      "const read = (rel) => stripStudioCard4FirmLogo(rel, fs.readFileSync(path.join(root, rel), 'utf8')) // LATER-CHANGES: registry read (CARD4-FIRM-LOGO)\n",
      "const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8')\n"
    ]
  ]
}

const REGISTRY = "scripts/studio-later-changes.mjs"
const takeOut = (text, part) => {
  const at = text.indexOf(part)
  return at === -1 ? text : text.slice(0, at) + text.slice(at + part.length)
}

/** Pure strip: restores every modified file byte-for-byte to M358; leaves untouched files unchanged. */
export function stripStudioCard4FirmLogo(rel, text) {
  if (typeof text !== "string") return text
  if (rel === REGISTRY) return STUDIO_CARD4_FIRM_LOGO_REGISTRY_LINES.reduce(takeOut, text)
  if (rel === ".env.example") return takeOut(text, "\n" + STUDIO_CARD4_FIRM_LOGO_ENV_BLOCK)
  const hunks = STUDIO_CARD4_FIRM_LOGO_REVERSE_HUNKS[rel]
  if (!hunks) return text
  let out = text
  for (const [now, before] of hunks) {
    const at = out.indexOf(now)
    if (at >= 0) out = out.slice(0, at) + before + out.slice(at + now.length)
  }
  return out
}

export const STUDIO_CARD4_FIRM_LOGO_SCOPE_FILES = new Set([
  ".env.example",
  "app/(app)/settings/profile/page.tsx",
  "app/api/account/export/route.ts",
  "app/api/account/route.ts",
  "app/api/profile/firm-logo/route.ts",
  "app/api/themes/[id]/brand/route.ts",
  "components/builder/deck-identity-dialog.tsx",
  "components/presentation-settings-panel.tsx",
  "components/settings/firm-logo-upload-field.tsx",
  "components/settings/studio-p2-profile-page.tsx",
  "components/studio-libraries/brand-kit-panel.tsx",
  "components/studio-personal/account-profile-editor.tsx",
  "hooks/use-deck-identity.ts",
  "lib/deck-identity.ts",
  "lib/firm-logo-db.ts",
  "lib/firm-logo.ts",
  "lib/studio-chat-parity-identity.ts",
  "lib/supabase-storage.ts",
  "prisma/migrations/20261210_add_user_firm_logo_url/migration.sql",
  "scripts/studio-card4-firm-logo-strip.mjs",
  "scripts/studio-later-changes.mjs",
  "scripts/test-atlas-details-harness.mjs",
  "scripts/test-studio-brand-kit.mjs",
  "scripts/test-studio-card4-firm-logo.mjs",
  "scripts/test-studio-p2-profile-page.mjs",
  "scripts/test-studio-pl70-b3a-consumer-cutover.mjs"
])
