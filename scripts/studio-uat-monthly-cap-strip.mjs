// OWNER-G (HQ 16:47Z / OWNER-H 16:54Z): UAT-only monthly wallet cap override scoped to one exact authenticated premium user ID.
// Default-OFF (fails closed whenever STUDIO_UAT_MONTHLY_CAP_CENTS or STUDIO_UAT_MONTHLY_CAP_USER_ID is unset/empty/invalid/mismatched or tier !== "premium").
// Plain Node, zero disk or git I/O: restores every modified file byte-for-byte to origin/uat (0f254d780ab4).

export const STUDIO_UAT_MONTHLY_CAP_BASE_COMMIT = "0f254d780ab428f3a35b3acf881ee7324fe14097"
export const STUDIO_UAT_MONTHLY_CAP_FLAGS = [
  "STUDIO_UAT_MONTHLY_CAP_CENTS",
  "STUDIO_UAT_MONTHLY_CAP_USER_ID",
]

export const STUDIO_UAT_MONTHLY_CAP_ENV_BLOCK = [
  "# STUDIO UAT MONTHLY WALLET CAP OVERRIDE (OWNER-G, HQ 16:47Z / OWNER-H 16:54Z). Server-only; UAT Vercel project ONLY (NEVER set on production).",
  "# Both fields are required and fail closed when either is unset, empty, invalid, non-premium, or mismatched to the authenticated DB user ID.",
  "# Overrides only monthlyCents in getQuotaStatus(userId, tier) for that one exact UAT premium account; TIER_MONTHLY_CAP_CENTS, PRICING_TIERS, weekly/daily caps, and all other users stay untouched.",
  'STUDIO_UAT_MONTHLY_CAP_CENTS=""',
  'STUDIO_UAT_MONTHLY_CAP_USER_ID=""',
  ""
].join("\n")

const registryModule = "(await import('./studio-uat-monthly-cap-strip.mjs'))"
const registryMark = " // LATER-CHANGE: OWNER-G, UAT-only monthly wallet cap override (STUDIO_UAT_MONTHLY_CAP_CENTS)"
export const STUDIO_UAT_MONTHLY_CAP_REGISTRY_LINES = [
  "  ..." + registryModule + ".STUDIO_UAT_MONTHLY_CAP_SCOPE_FILES," + registryMark + "\n",
  "  " + registryModule + ".STUDIO_UAT_MONTHLY_CAP_ENV_BLOCK," + registryMark + "\n",
  "  " + registryModule + ".stripStudioUatMonthlyCap," + registryMark + "\n",
]

export const STUDIO_UAT_MONTHLY_CAP_REVERSE_HUNKS = {
  "lib/quota/quota.ts": [
    [
      [
        '/** Optional UAT-only monthly cap override (cents) scoped to one exact authenticated premium user ID; fails closed. */ // UAT-MONTHLY-CAP',
        'export function resolveUatMonthlyCapCents(userId: string | undefined, tier: Tier, env: Record<string, string | undefined> = process.env): number | null { // UAT-MONTHLY-CAP',
        '  if (tier !== "premium") return null // UAT-MONTHLY-CAP',
        '  const allowedUserId = typeof env.STUDIO_UAT_MONTHLY_CAP_USER_ID === "string" ? env.STUDIO_UAT_MONTHLY_CAP_USER_ID.trim() : "" // UAT-MONTHLY-CAP',
        '  if (!allowedUserId || typeof userId !== "string" || userId !== allowedUserId) return null // UAT-MONTHLY-CAP',
        '  const raw = env.STUDIO_UAT_MONTHLY_CAP_CENTS // UAT-MONTHLY-CAP',
        '  if (typeof raw !== "string") return null // UAT-MONTHLY-CAP',
        '  const trimmed = raw.trim() // UAT-MONTHLY-CAP',
        '  if (!/^[1-9]\\d*$/.test(trimmed)) return null // UAT-MONTHLY-CAP',
        '  const parsed = Number(trimmed) // UAT-MONTHLY-CAP',
        '  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null // UAT-MONTHLY-CAP',
        '} // UAT-MONTHLY-CAP',
        '',
        '',
      ].join("\n"),
      "",
    ],
    [
      [
        '  const baseCaps = getQuotaCaps(tier) // UAT-MONTHLY-CAP',
        '  const uatMonthlyCents = resolveUatMonthlyCapCents(userId, tier) // UAT-MONTHLY-CAP',
        '  const caps = uatMonthlyCents !== null ? { ...baseCaps, monthlyCents: uatMonthlyCents } : baseCaps // UAT-MONTHLY-CAP',
      ].join("\n"),
      '  const caps = getQuotaCaps(tier)',
    ],
  ],
}

export const STUDIO_UAT_MONTHLY_CAP_SCOPE_FILES = [
  "lib/quota/quota.ts",
  ".env.example",
  "scripts/studio-uat-monthly-cap-strip.mjs",
  "scripts/test-studio-uat-monthly-cap.mjs",
  "scripts/studio-later-changes.mjs",
]

export function stripStudioUatMonthlyCap(rel, text) {
  if (typeof text !== "string") return text
  if (rel === "scripts/studio-later-changes.mjs") {
    let out = text
    for (const line of STUDIO_UAT_MONTHLY_CAP_REGISTRY_LINES) {
      out = out.split(line).join("")
    }
    return out
  }
  if (rel === ".env.example") {
    const withSep = "\n" + STUDIO_UAT_MONTHLY_CAP_ENV_BLOCK
    if (text.includes(withSep)) return text.replace(withSep, () => "")
    if (text.includes(STUDIO_UAT_MONTHLY_CAP_ENV_BLOCK)) return text.replace(STUDIO_UAT_MONTHLY_CAP_ENV_BLOCK, () => "")
    return text
  }
  const hunks = STUDIO_UAT_MONTHLY_CAP_REVERSE_HUNKS[rel]
  if (!hunks) return text
  let out = text
  for (const [added, orig] of hunks) {
    if (out.includes(added)) {
      out = out.replace(added, () => orig)
    }
  }
  return out
}
