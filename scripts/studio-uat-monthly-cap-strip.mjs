// OWNER-G (HQ 16:47Z): UAT-only monthly wallet cap override (STUDIO_UAT_MONTHLY_CAP_CENTS).
// Default-OFF (unset/empty/invalid -> byte-identical to TIER_MONTHLY_CAP_CENTS).
// Plain Node, zero disk or git I/O: restores every modified file byte-for-byte to origin/uat (0f254d780ab4).

export const STUDIO_UAT_MONTHLY_CAP_BASE_COMMIT = "0f254d780ab428f3a35b3acf881ee7324fe14097"
export const STUDIO_UAT_MONTHLY_CAP_FLAGS = ["STUDIO_UAT_MONTHLY_CAP_CENTS"]

export const STUDIO_UAT_MONTHLY_CAP_ENV_BLOCK = [
  "# STUDIO UAT MONTHLY WALLET CAP OVERRIDE (OWNER-G, HQ 16:47Z). Server-only positive integer in cents; UAT ONLY (NEVER set on production).",
  "# Unset / empty / invalid: byte-identical to TIER_MONTHLY_CAP_CENTS (default OFF).",
  "# Positive integer (e.g. 15000): overrides only the monthly cap check in lib/quota/quota.ts for paid tiers without altering PRICING_TIERS or weekly/daily caps.",
  'STUDIO_UAT_MONTHLY_CAP_CENTS=""',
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
        '/** Optional UAT-only monthly cap override in cents (positive integer); unset/garbage -> null (constant wins). */ // UAT-MONTHLY-CAP',
        'export function parseUatMonthlyCapCents(raw: string | undefined = process.env.STUDIO_UAT_MONTHLY_CAP_CENTS): number | null { // UAT-MONTHLY-CAP',
        '  if (typeof raw !== "string") return null // UAT-MONTHLY-CAP',
        '  const trimmed = raw.trim() // UAT-MONTHLY-CAP',
        '  if (!/^[1-9]\\d*$/.test(trimmed)) return null // UAT-MONTHLY-CAP',
        '  const parsed = Number(trimmed) // UAT-MONTHLY-CAP',
        '  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null // UAT-MONTHLY-CAP',
        '} // UAT-MONTHLY-CAP',
        '',
        '/** Weekly = monthly / 4, daily = weekly / 2 (= monthly / 8). */',
        'export function getQuotaCaps(tier: Tier): QuotaCaps {',
        '  const baseMonthlyCents = TIER_MONTHLY_CAP_CENTS[tier] ?? 0 // UAT-MONTHLY-CAP',
        '  const weeklyCents = Math.round(baseMonthlyCents / 4) // UAT-MONTHLY-CAP',
        '  const dailyCents = Math.round(weeklyCents / 2) // UAT-MONTHLY-CAP',
        '  const uatMonthlyCents = baseMonthlyCents > 0 ? parseUatMonthlyCapCents() : null // UAT-MONTHLY-CAP',
        '  const monthlyCents = uatMonthlyCents ?? baseMonthlyCents // UAT-MONTHLY-CAP',
        '  return { monthlyCents, weeklyCents, dailyCents }',
        '}',
      ].join("\n"),
      [
        '/** Weekly = monthly / 4, daily = weekly / 2 (= monthly / 8). */',
        'export function getQuotaCaps(tier: Tier): QuotaCaps {',
        '  const monthlyCents = TIER_MONTHLY_CAP_CENTS[tier] ?? 0',
        '  const weeklyCents = Math.round(monthlyCents / 4)',
        '  const dailyCents = Math.round(weeklyCents / 2)',
        '  return { monthlyCents, weeklyCents, dailyCents }',
        '}',
      ].join("\n"),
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
