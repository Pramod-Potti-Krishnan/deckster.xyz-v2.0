// Piece 076 ("Show one spendable balance in credits", E15-3, E15-11) exact-once reverse-hunk strip helper.
// Reverses ONLY the exact Piece 076 Studio hunks back to verified base a733f5c9effa21fbdae2d381e0f3cf9d54964341 in memory, so historical
// base-commit and strip-chain proofs stay 100% green without altering saved fixtures.
// Plain node, zero disk I/O, zero git subprocesses, fail-closed on drift or duplicate hunks.
import assert from "node:assert/strict"

export const SPENDABLE_CREDITS_076_BASE_COMMIT = "a733f5c9effa21fbdae2d381e0f3cf9d54964341"
export const SPENDABLE_CREDITS_076_PRODUCT_FILES = [
  "app/(app)/billing/page.tsx",
  "app/(app)/usage/page.tsx",
  "app/api/account/usage/route.ts",
  "components/builder/token-usage-strip.tsx",
  "components/user-profile-menu-p2.tsx",
  "components/user-profile-menu.tsx",
  "hooks/use-quota.ts",
  "lib/studio-billing-usage.ts",
  "middleware.ts"
]
export const SPENDABLE_CREDITS_076_FILES = [
  "app/(app)/billing/page.tsx",
  "app/(app)/usage/page.tsx",
  "app/api/account/usage/route.ts",
  "components/builder/token-usage-strip.tsx",
  "components/user-profile-menu-p2.tsx",
  "components/user-profile-menu.tsx",
  "hooks/use-quota.ts",
  "lib/studio-billing-usage.ts",
  "middleware.ts",
  "scripts/studio-app-text-strip.mjs",
  "scripts/studio-later-changes.mjs",
  "scripts/test-order-real-limit-051-studio.mjs",
  "scripts/test-order-stop-capability-057.mjs"
]

export const SPENDABLE_CREDITS_076_SCOPE_FILES = new Set([
  ...SPENDABLE_CREDITS_076_FILES,
  "scripts/studio-076-spendable-credits-strip.mjs",
  "scripts/test-studio-billing-f5-usage.mjs",
])

export const SPENDABLE_CREDITS_076_PAIRS = {
  "app/(app)/billing/page.tsx": [
    [
      "import {\n  formatCreditsWithUnit,\n  isStudioUsagePageOn,\n  refusalCopy,\n  spendableCreditsView,\n  type SpendableQuotaInput,\n} from \"@/lib/studio-billing-usage\"\n",
      "",
      "page.tsx:076-hunk-1"
    ],
    [
      "  const usagePageOn = isStudioUsagePageOn()\n",
      "",
      "page.tsx:076-hunk-2"
    ],
    [
      "  const [quota, setQuota] = useState<(StudioBillingQuota & SpendableQuotaInput) | null | undefined>(undefined) // ACC-12: undefined while the read is in flight, null when it failed\n",
      "  const [quota, setQuota] = useState<StudioBillingQuota | null | undefined>(undefined) // ACC-12: undefined while the read is in flight, null when it failed\n",
      "page.tsx:076-hunk-3"
    ],
    [
      "  // ACC-12 / Piece 076: the same quota read the account menu and /usage make (read-only).\n  useEffect(() => {\n    if (!STUDIO_P2_ACCOUNT && !usagePageOn) return\n    let cancelled = false\n    const req = usagePageOn ? fetch(\"/api/usage/quota\", { cache: \"no-store\" }) : fetch(\"/api/usage/quota\")\n    req\n",
      "  // ACC-12: the same quota read the account menu makes (read-only).\n  useEffect(() => {\n    if (!STUDIO_P2_ACCOUNT) return\n    let cancelled = false\n    fetch(\"/api/usage/quota\")\n",
      "page.tsx:076-hunk-4"
    ],
    [
      "  }, [usagePageOn])\n\n  const retryQuota = () => {\n    setQuota(undefined)\n    fetch(\"/api/usage/quota\", { cache: \"no-store\" })\n      .then((r) => (r.ok ? r.json() : null))\n      .then((d) => setQuota(d))\n      .catch(() => setQuota(null))\n  }\n",
      "  }, [])\n",
      "page.tsx:076-hunk-5"
    ],
    [
      "  const creditView = usagePageOn && quota !== undefined ? spendableCreditsView(quota) : null\n",
      "",
      "page.tsx:076-hunk-6"
    ],
    [
      "                {usagePageOn ? (\n                  quota === undefined ? (\n                    <div>\n                      <p className=\"text-sm text-muted-foreground\">Top-up credits</p>\n                      <p className=\"text-3xl font-bold\">\u2026</p>\n                    </div>\n                  ) : !creditView ? (\n                    <div className=\"flex w-full items-center justify-between gap-2\" role=\"status\" data-testid=\"billing-balance-unavailable\">\n                      <p className=\"text-sm font-medium\">Usage unavailable</p>\n                      <button\n                        type=\"button\"\n                        onClick={retryQuota}\n                        className=\"rounded-md border px-2.5 py-1 text-xs font-medium hover:bg-accent\"\n                      >\n                        Retry\n                      </button>\n                    </div>\n                  ) : (\n                    <div className=\"w-full space-y-2\">\n                      <div>\n                        <p className=\"text-sm text-muted-foreground\">Top-up credits</p>\n                        <p className=\"text-3xl font-bold\" data-testid=\"billing-wallet-credits\">\n                          {formatCreditsWithUnit(creditView.walletCents)}\n                        </p>\n                      </div>\n                      {creditView.hasAllowanceCap && (\n                        <div className=\"flex items-center justify-between text-sm text-muted-foreground\">\n                          <span>Plan credits left</span>\n                          <span className=\"font-medium text-foreground\" data-testid=\"billing-plan-credits\">\n                            {formatCreditsWithUnit(creditView.allowanceRemainingCents)}\n                          </span>\n                        </div>\n                      )}\n                      {creditView.hasAllowanceCap && creditView.resetLabel && (\n                        <p className=\"text-xs text-muted-foreground\">{creditView.resetLabel}</p>\n                      )}\n                    </div>\n                  )\n                ) : (\n                  <div>\n                    <p className=\"text-sm text-muted-foreground\">Available Balance</p>\n                    <p className=\"text-3xl font-bold\">\n                      {wallet.isLoading ? \"\u2026\" : `$${(wallet.balanceCents / 100).toFixed(2)}`}\n                    </p>\n                  </div>\n                )}\n",
      "                <div>\n                  <p className=\"text-sm text-muted-foreground\">Available Balance</p>\n                  <p className=\"text-3xl font-bold\">\n                    {wallet.isLoading ? \"\u2026\" : `$${(wallet.balanceCents / 100).toFixed(2)}`}\n                  </p>\n                </div>\n",
      "page.tsx:076-hunk-7"
    ],
    [
      "                        {usagePageOn ? (\n                          <span\n                            className={\n                              txn.type === \"credit\"\n                                ? \"text-green-600 font-medium\"\n                                : \"text-red-600 font-medium\"\n                            }\n                          >\n                            {txn.type === \"credit\" ? \"+\" : \"-\"}{formatCreditsWithUnit(txn.amountCents)}\n                          </span>\n                        ) : (\n                          <span\n                            className={\n                              txn.type === \"credit\"\n                                ? \"text-green-600 font-medium\"\n                                : \"text-red-600 font-medium\"\n                            }\n                          >\n                            {txn.type === \"credit\" ? \"+\" : \"-\"}${(txn.amountCents / 100).toFixed(2)}\n                          </span>\n                        )}\n",
      "                        <span\n                          className={\n                            txn.type === \"credit\"\n                              ? \"text-green-600 font-medium\"\n                              : \"text-red-600 font-medium\"\n                          }\n                        >\n                          {txn.type === \"credit\" ? \"+\" : \"-\"}${(txn.amountCents / 100).toFixed(2)}\n                        </span>\n",
      "page.tsx:076-hunk-8"
    ],
    [
      "            {usagePageOn && (\n              <a href=\"/usage\" data-testid=\"billing-usage-link\" className=\"text-sm underline underline-offset-2\">\n                View usage\n              </a>\n            )}\n",
      "",
      "page.tsx:076-hunk-9"
    ],
    [
      "                    {usagePageOn\n                      ? usage\n                        ? `${usage.presentationCount}`\n                        : \"\u2026\"\n                      : usage\n                        ? user.tier === \"free\"\n                          ? `${usage.presentationCount} / 3`\n                          : `${usage.presentationCount} / Unlimited`\n                        : \"\u2026\"}\n",
      "                    {usage\n                      ? user.tier === \"free\"\n                        ? `${usage.presentationCount} / 3`\n                        : `${usage.presentationCount} / Unlimited`\n                      : \"\u2026\"}\n",
      "page.tsx:076-hunk-10"
    ],
    [
      "              {usagePageOn ? (\n                <div className=\"space-y-2\" data-testid=\"billing-credits-summary\">\n                  {quota === undefined ? (\n                    <p className=\"text-sm text-muted-foreground\">\u2026</p>\n                  ) : !creditView ? (\n                    <div className=\"flex items-center justify-between gap-2 text-sm\" role=\"status\" data-testid=\"billing-usage-unavailable\">\n                      <span>Usage unavailable</span>\n                      <button\n                        type=\"button\"\n                        onClick={retryQuota}\n                        className=\"rounded-md border px-2.5 py-1 text-xs font-medium hover:bg-accent\"\n                      >\n                        Retry\n                      </button>\n                    </div>\n                  ) : (\n                    <>\n                      {creditView.hasAllowanceCap && (\n                        <div>\n                          <div className=\"mb-1 flex justify-between text-sm\">\n                            <span>Plan credits left</span>\n                            <span className=\"font-medium\">\n                              {formatCreditsWithUnit(creditView.allowanceRemainingCents)}\n                            </span>\n                          </div>\n                          <div\n                            className=\"h-2 rounded bg-muted overflow-hidden\"\n                            role=\"progressbar\"\n                            aria-label=\"Plan credits left\"\n                            aria-valuemin={0}\n                            aria-valuemax={100}\n                            aria-valuenow={Math.round((creditView.allowanceRemainingFraction ?? 0) * 100)}\n                          >\n                            <div\n                              className=\"h-full bg-primary\"\n                              style={{ width: `${Math.round((creditView.allowanceRemainingFraction ?? 0) * 100)}%` }}\n                            />\n                          </div>\n                          {creditView.resetLabel && (\n                            <p className=\"mt-1 text-xs text-muted-foreground\">{creditView.resetLabel}</p>\n                          )}\n                        </div>\n                      )}\n                      <div className=\"flex justify-between text-sm\">\n                        <span>Top-up credits</span>\n                        <span className=\"font-medium\">{formatCreditsWithUnit(creditView.walletCents)}</span>\n                      </div>\n                      {creditView.blocked && creditView.refusalKind && (\n                        <p className=\"text-xs text-destructive\" data-refusal-reason={creditView.refusalReason ?? undefined}>\n                          {refusalCopy(creditView.refusalKind, creditView.tier).title}\n                        </p>\n                      )}\n                    </>\n                  )}\n                </div>\n              ) : STUDIO_P2_ACCOUNT ? (\n",
      "              {STUDIO_P2_ACCOUNT ? (\n",
      "page.tsx:076-hunk-11"
    ]
  ],
  "app/(app)/usage/page.tsx": [
    [
      "\"use client\"\n// FRONTEND-1 (L-BILLING F5 + Usage page) & Piece 076 (one spendable balance in credits).\n// Off (NEXT_PUBLIC_STUDIO_USAGE_PAGE not \"true\"): 404, as before this change.\n// Reads ONLY Studio GET /api/usage/quota (the exact same source of truth as admission). No separate wallet call, no Router card, no Stripe call. Credits only.\nimport { useCallback, useEffect, useRef, useState } from \"react\"\nimport { notFound } from \"next/navigation\"\nimport Link from \"next/link\"\nimport {\n  formatCreditsWithUnit,\n  isStudioQuotaScreensOn,\n  isStudioUsagePageOn,\n  refusalCopy,\n  spendableCreditsView,\n  utcMonthPeriod,\n  type SpendableCreditsView,\n  type SpendableQuotaInput,\n} from \"@/lib/studio-billing-usage\"\n\nexport default function UsagePage() {\n  if (!isStudioUsagePageOn()) notFound()\n  return <UsageBody />\n}\n\nfunction UsageBody() {\n  const [view, setView] = useState<SpendableCreditsView | null>(null)\n  const [loading, setLoading] = useState(true)\n  const [failed, setFailed] = useState(false)\n  const mountedRef = useRef(true)\n\n  const loadQuota = useCallback(async () => {\n    setLoading(true)\n    setFailed(false)\n    try {\n      const res = await fetch(\"/api/usage/quota\", { cache: \"no-store\" })\n      if (!mountedRef.current) return\n      if (!res.ok) {\n        setView(null)\n        setFailed(true)\n        setLoading(false)\n        return\n      }\n      const quota = (await res.json()) as SpendableQuotaInput | null\n      if (!mountedRef.current) return\n      const next = spendableCreditsView(quota)\n      if (!next) {\n        setView(null)\n        setFailed(true)\n        setLoading(false)\n        return\n      }\n      setView(next)\n      setFailed(false)\n      setLoading(false)\n    } catch {\n      if (!mountedRef.current) return\n      setView(null)\n      setFailed(true)\n      setLoading(false)\n    }\n  }, [])\n\n  useEffect(() => {\n    mountedRef.current = true\n    void loadQuota()\n    return () => {\n      mountedRef.current = false\n    }\n  }, [loadQuota])\n\n  if (failed) {\n    return (\n      <main className=\"mx-auto max-w-2xl p-6\" data-testid=\"usage-unavailable\">\n        <h1 className=\"text-2xl font-semibold\">Usage</h1>\n        <p className=\"mt-4 text-sm font-medium\">Usage unavailable</p>\n        <button\n          type=\"button\"\n          data-testid=\"usage-retry\"\n          onClick={() => void loadQuota()}\n          className=\"mt-3 rounded-md border px-3 py-1.5 text-sm font-medium hover:bg-accent\"\n        >\n          Retry\n        </button>\n      </main>\n    )\n  }\n\n  if (loading || !view) {\n    return (\n      <main className=\"mx-auto max-w-2xl p-6\">\n        <h1 className=\"text-2xl font-semibold\">Usage</h1>\n        <p className=\"mt-4 text-sm text-muted-foreground\">Loading\u2026</p>\n      </main>\n    )\n  }\n\n  const out = isStudioQuotaScreensOn() && view.blocked && view.refusalKind ? refusalCopy(view.refusalKind, view.tier) : null\n  const usedPct = Math.round((view.allowanceUsedFraction ?? 0) * 100)\n\n  return (\n    <main className=\"mx-auto max-w-2xl p-6\" data-testid=\"studio-usage-page\">\n      <h1 className=\"text-2xl font-semibold\">Usage</h1>\n      <p className=\"mt-1 text-sm text-muted-foreground\">\n        {view.planLabel} plan\n        {view.hasAllowanceCap ? (\n          <>\n            {\" \"}\n            \u00b7 this period: <span data-testid=\"usage-period\">{utcMonthPeriod().label}</span>\n          </>\n        ) : null}\n      </p>\n      <section className=\"mt-6 rounded-lg border p-5\">\n        {view.hasAllowanceCap ? (\n          <>\n            <div className=\"flex justify-between text-sm\">\n              <span>Plan credits used</span>\n              <span data-testid=\"usage-used\">\n                {view.allowanceUsedText} of {view.allowanceCapText}\n              </span>\n            </div>\n            <div\n              className=\"mt-2 h-2 rounded bg-muted\"\n              role=\"progressbar\"\n              aria-valuemin={0}\n              aria-valuemax={100}\n              aria-valuenow={usedPct}\n            >\n              <div className=\"h-2 rounded bg-primary\" style={{ width: `${usedPct}%` }} />\n            </div>\n            <div className=\"mt-4 flex justify-between text-sm\">\n              <span>Plan credits left</span>\n              <span data-testid=\"usage-left\">{formatCreditsWithUnit(view.allowanceRemainingCents)}</span>\n            </div>\n            {view.resetLabel ? (\n              <p className=\"mt-1 text-xs text-muted-foreground\" data-testid=\"usage-reset\">\n                {view.resetLabel}\n              </p>\n            ) : null}\n          </>\n        ) : null}\n        <div className={view.hasAllowanceCap ? \"mt-2 flex justify-between text-sm\" : \"flex justify-between text-sm\"}>\n          <span>Top-up credits (never expire)</span>\n          <span data-testid=\"usage-topup\">{formatCreditsWithUnit(view.walletCents)}</span>\n        </div>\n      </section>\n      {out ? (\n        <section className=\"mt-6 rounded-lg border p-5\" data-testid=\"quota-refusal\" data-refusal-reason={view.refusalReason ?? undefined}>\n          <h2 className=\"font-semibold\">{out.title}</h2>\n          <p className=\"mt-2 text-sm text-muted-foreground\">{out.body}</p>\n          <div className=\"mt-4 flex flex-wrap gap-2\">\n            <Link href={out.primary.href} className=\"rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground\">\n              {out.primary.label}\n            </Link>\n            {out.secondary && (\n              <Link href={out.secondary.href} className=\"rounded-md border px-3 py-2 text-sm font-medium\">\n                {out.secondary.label}\n              </Link>\n            )}\n          </div>\n        </section>\n      ) : isStudioQuotaScreensOn() && view.runningOnWallet && view.hasAllowanceCap ? (\n        <p className=\"mt-4 text-sm text-muted-foreground\" data-testid=\"usage-running-on-wallet\">\n          Using top-up credits{view.resetLabel ? ` \u00b7 ${view.resetLabel}` : \"\"}.\n        </p>\n      ) : isStudioQuotaScreensOn() && view.state === \"low\" ? (\n        <p className=\"mt-4 text-sm\">\n          You&apos;re running low on plan credits. <Link href=\"/billing#top-up\" className=\"underline\">Top up</Link> or{\" \"}\n          <Link href=\"/billing\" className=\"underline\">upgrade</Link>.\n        </p>\n      ) : null}\n    </main>\n  )\n}\n",
      "\"use client\"\n// FRONTEND-1 (L-BILLING F5 + Usage page). Off (NEXT_PUBLIC_STUDIO_USAGE_PAGE not \"true\"): 404, as before this change.\n// \"This period\" is the UTC calendar month, computed here (utcMonthPeriod); the refusal box and the low line show only with NEXT_PUBLIC_STUDIO_QUOTA_SCREENS on.\n// Reads only GET /api/usage/quota and GET /api/wallet/balance. No Stripe call. Credits only.\nimport { useEffect, useState } from \"react\"\nimport { notFound } from \"next/navigation\"\nimport Link from \"next/link\"\nimport { formatCredits, isStudioQuotaScreensOn, isStudioUsagePageOn, refusalCopy, usageView, utcMonthPeriod, type UsageView } from \"@/lib/studio-billing-usage\"\nimport { StudioUsageCredits } from \"@/components/studio-usage-credits\" // USAGE-CREDITS\n\nexport default function UsagePage() {\n  if (!isStudioUsagePageOn()) notFound()\n  return <UsageBody />\n}\n\nfunction UsageBody() {\n  const [view, setView] = useState<UsageView | null>(null)\n  const [tier, setTier] = useState<string | undefined>()\n  const [failed, setFailed] = useState(false)\n  useEffect(() => {\n    let live = true\n    Promise.all([\n      fetch(\"/api/usage/quota\").then(r => (r.ok ? r.json() : null)),\n      fetch(\"/api/wallet/balance\").then(r => (r.ok ? r.json() : null)),\n    ]).then(([quota, wallet]) => {\n      if (!live) return\n      if (!quota) { setFailed(true); return }\n      setTier(quota.tier)\n      setView(usageView(quota, wallet?.balanceCents ?? quota.walletBalanceCents))\n    }).catch(() => live && setFailed(true))\n    return () => { live = false }\n  }, [])\n\n  if (failed) return <main className=\"mx-auto max-w-2xl p-6\"><h1 className=\"text-2xl font-semibold\">Usage</h1><p className=\"mt-4 text-sm text-muted-foreground\">We couldn't load your usage just now. Please try again in a moment.</p></main>\n  if (!view) return <main className=\"mx-auto max-w-2xl p-6\"><h1 className=\"text-2xl font-semibold\">Usage</h1><p className=\"mt-4 text-sm text-muted-foreground\">Loading\u2026</p></main>\n\n  const out = isStudioQuotaScreensOn() && view.state === \"exhausted\" ? refusalCopy(\"credits_exhausted\", tier) : null\n  return (\n    <main className=\"mx-auto max-w-2xl p-6\" data-testid=\"studio-usage-page\">\n      <h1 className=\"text-2xl font-semibold\">Usage</h1>\n      <p className=\"mt-1 text-sm text-muted-foreground\">{view.planLabel} plan \u00b7 this period: <span data-testid=\"usage-period\">{utcMonthPeriod().label}</span></p>\n      <section className=\"mt-6 rounded-lg border p-5\">\n        <div className=\"flex justify-between text-sm\"><span>Plan credits used</span><span data-testid=\"usage-used\">{formatCredits(view.usedCredits)} of {formatCredits(view.planCredits)}</span></div>\n        <div className=\"mt-2 h-2 rounded bg-muted\" role=\"progressbar\" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(view.usedFraction * 100)}>\n          <div className=\"h-2 rounded bg-primary\" style={{ width: `${Math.round(view.usedFraction * 100)}%` }} />\n        </div>\n        <div className=\"mt-4 flex justify-between text-sm\"><span>Plan credits left</span><span data-testid=\"usage-left\">{formatCredits(view.leftCredits)}</span></div>\n        <div className=\"mt-2 flex justify-between text-sm\"><span>Top-up credits (never expire)</span><span data-testid=\"usage-topup\">{formatCredits(view.topUpCredits)}</span></div>\n      </section>\n      {out ? (\n        <section className=\"mt-6 rounded-lg border p-5\" data-testid=\"quota-refusal\">\n          <h2 className=\"font-semibold\">{out.title}</h2>\n          <p className=\"mt-2 text-sm text-muted-foreground\">{out.body}</p>\n          <div className=\"mt-4 flex flex-wrap gap-2\">\n            <Link href={out.primary.href} className=\"rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground\">{out.primary.label}</Link>\n            {out.secondary && <Link href={out.secondary.href} className=\"rounded-md border px-3 py-2 text-sm font-medium\">{out.secondary.label}</Link>}\n          </div>\n        </section>\n      ) : isStudioQuotaScreensOn() && view.state === \"low\" ? (\n        <p className=\"mt-4 text-sm\">You're running low on plan credits. <Link href=\"/billing#top-up\" className=\"underline\">Top up</Link> or <Link href=\"/billing\" className=\"underline\">upgrade</Link>.</p>\n      ) : null}\n      <StudioUsageCredits className=\"mt-6\" />{/* USAGE-CREDITS */}\n    </main>\n  )\n}\n",
      "page.tsx:076-hunk-1"
    ]
  ],
  "app/api/account/usage/route.ts": [
    [
      "    const usagePageEnabled =\n      typeof process !== \"undefined\" && process.env.NEXT_PUBLIC_STUDIO_USAGE_PAGE === \"true\"\n\n    const presentationWhere = usagePageEnabled\n      ? {\n          userId,\n          status: { not: \"deleted\" },\n          currentStage: { gte: 4 },\n          AND: [\n            { finalPresentationId: { not: null } },\n            { finalPresentationId: { not: \"\" } },\n          ],\n        }\n      : { userId }\n\n    const [presentationCount, storageAgg] = await Promise.all([\n      prisma.chatSession.count({ where: presentationWhere }),\n",
      "    const [presentationCount, storageAgg] = await Promise.all([\n      prisma.chatSession.count({ where: { userId } }),\n",
      "route.ts:076-hunk-1"
    ]
  ],
  "components/builder/token-usage-strip.tsx": [
    [
      "import { useCallback, useEffect, useRef, useState } from \"react\"\n",
      "import { useEffect, useRef, useState } from \"react\"\n",
      "token-usage-strip.tsx:076-hunk-1"
    ],
    [
      "import {\n  formatCreditsWithUnit,\n  isStudioUsagePageOn,\n  spendableCreditsView,\n  spendableRefusalHeadline,\n  type SpendableQuotaInput,\n} from \"@/lib/studio-billing-usage\"\n",
      "",
      "token-usage-strip.tsx:076-hunk-2"
    ],
    [
      "  const usagePageOn = isStudioUsagePageOn()\n",
      "",
      "token-usage-strip.tsx:076-hunk-3"
    ],
    [
      "  const [fetchedQuota, setFetchedQuota] = useState<SpendableQuotaInput | null>(null)\n  const [fetchedLoading, setFetchedLoading] = useState(false)\n  const [fetchedFailed, setFetchedFailed] = useState(false)\n",
      "",
      "token-usage-strip.tsx:076-hunk-4"
    ],
    [
      "  const mountedRef = useRef(true)\n\n  const loadQuotaFallback = useCallback(async () => {\n    setFetchedLoading(true)\n    setFetchedFailed(false)\n    try {\n      const res = await fetch(\"/api/usage/quota\", { cache: \"no-store\" })\n      if (!mountedRef.current) return\n      if (!res.ok) {\n        setFetchedQuota(null)\n        setFetchedFailed(true)\n        setFetchedLoading(false)\n        return\n      }\n      const data = (await res.json()) as SpendableQuotaInput | null\n      if (!mountedRef.current) return\n      setFetchedQuota(data)\n      setFetchedFailed(!spendableCreditsView(data))\n      setFetchedLoading(false)\n    } catch {\n      if (!mountedRef.current) return\n      setFetchedQuota(null)\n      setFetchedFailed(true)\n      setFetchedLoading(false)\n    }\n  }, [])\n\n  useEffect(() => {\n    mountedRef.current = true\n    if (usagePageOn && quota === undefined) {\n      void loadQuotaFallback()\n    }\n    return () => {\n      mountedRef.current = false\n    }\n  }, [usagePageOn, quota, loadQuotaFallback])\n",
      "",
      "token-usage-strip.tsx:076-hunk-5"
    ],
    [
      "\n  if (usagePageOn) {\n    const effectiveStatus = quota !== undefined ? quota.status : fetchedQuota\n    const effectiveLoading =\n      quota !== undefined ? quota.isLoading : fetchedLoading || (!fetchedQuota && !fetchedFailed)\n    const missingReceipt = Boolean(quota?.missingReceipt)\n    const creditView = !effectiveLoading && !(quota === undefined && fetchedFailed)\n      ? spendableCreditsView(effectiveStatus, { missingReceipt })\n      : null\n    const isUnavailable = !effectiveLoading && (!creditView || missingReceipt)\n    if (effectiveLoading) return null\n    const handleRetry = () => {\n      if (quota !== undefined) {\n        if (missingReceipt && typeof quota.recheckMissingReceipt === \"function\") {\n          void quota.recheckMissingReceipt()\n        } else {\n          void quota.refetch()\n        }\n      } else {\n        void loadQuotaFallback()\n      }\n    }\n\n    const showCreditWarning = Boolean(\n      creditView && (creditView.blocked || (creditView.runningOnWallet && creditView.hasAllowanceCap) || creditView.nearLimit),\n    )\n\n    if (studioShell && displayMode === \"warning\") {\n      if (!isUnavailable && !showCreditWarning) return null\n    }\n\n    return (\n      <div\n        className=\"border-b border-gray-100 bg-white dark:border-slate-800 dark:bg-slate-900\"\n        data-studio-token-usage={studioShell ? \"true\" : undefined}\n        data-studio-token-mode={studioShell ? displayMode : undefined}\n        data-studio-credits-strip=\"true\"\n      >\n        {isUnavailable ? (\n          <div\n            className=\"flex items-center justify-between gap-2 px-3 py-1.5 text-[11px] font-medium bg-amber-50 text-amber-700 dark:bg-amber-950/30 dark:text-amber-400\"\n            role=\"status\"\n            data-testid=\"builder-usage-unavailable\"\n          >\n            <div className=\"flex items-center gap-1.5 min-w-0\">\n              <AlertTriangle className=\"h-3 w-3 shrink-0\" />\n              <span>Usage unavailable</span>\n            </div>\n            <button\n              type=\"button\"\n              onClick={handleRetry}\n              className=\"shrink-0 rounded border border-current px-2 py-0.5 text-[10px] font-semibold hover:opacity-80\"\n            >\n              Retry\n            </button>\n          </div>\n        ) : (\n          <>\n            {(!studioShell || displayMode !== \"warning\") && creditView && (\n              <div\n                className=\"flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 text-[11px]\"\n                data-studio-token-counter={studioShell ? \"true\" : undefined}\n              >\n                <div className=\"flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0\">\n                  <Coins className=\"h-3 w-3 shrink-0 text-gray-400 dark:text-slate-500\" />\n                  {creditView.hasAllowanceCap && (\n                    <span className=\"tabular-nums text-gray-600 dark:text-slate-300\" data-testid=\"builder-plan-credits\">\n                      Plan credits left: {formatCreditsWithUnit(creditView.allowanceRemainingCents)}\n                    </span>\n                  )}\n                  <span className=\"tabular-nums text-gray-600 dark:text-slate-300\" data-testid=\"builder-wallet-credits\">\n                    Top-up credits: {formatCreditsWithUnit(creditView.walletCents)}\n                  </span>\n                </div>\n                {creditView.hasAllowanceCap && creditView.resetLabel && (\n                  <span className=\"text-[10px] text-gray-400 dark:text-slate-500\" data-testid=\"builder-credits-reset\">\n                    {creditView.resetLabel}\n                  </span>\n                )}\n              </div>\n            )}\n\n            {showCreditWarning && creditView && (!studioShell || displayMode !== \"counter\") && (\n              <div\n                data-studio-token-warning={studioShell ? (creditView.blocked ? \"hard\" : \"near-or-reserve\") : undefined}\n                data-refusal-reason={creditView.refusalReason ?? undefined}\n                role=\"status\"\n                className={cn(\n                  \"flex items-center justify-between gap-2 px-3 py-1.5 text-[11px] font-medium\",\n                  creditView.blocked\n                    ? \"bg-red-50 text-red-700 dark:bg-red-950/30 dark:text-red-400\"\n                    : \"bg-amber-50 text-amber-700 dark:bg-amber-950/30 dark:text-amber-400\",\n                )}\n              >\n                <div className=\"flex items-center gap-1.5 min-w-0\">\n                  <AlertTriangle className=\"h-3 w-3 shrink-0\" />\n                  <span className=\"truncate\">\n                    {creditView.blocked\n                      ? spendableRefusalHeadline(creditView)\n                      : creditView.runningOnWallet && creditView.hasAllowanceCap\n                        ? `Using top-up credits (${formatCreditsWithUnit(creditView.walletCents)} left)${creditView.resetLabel ? ` \u2014 ${creditView.resetLabel}` : \"\"}`\n                        : `Approaching plan limit \u2014 ${formatCreditsWithUnit(creditView.allowanceRemainingCents)} left${creditView.resetLabel ? ` (${creditView.resetLabel})` : \"\"}`}\n                  </span>\n                </div>\n                {onTopUp && !creditView.runningOnWallet && (\n                  <button\n                    type=\"button\"\n                    onClick={onTopUp}\n                    className=\"flex shrink-0 items-center gap-1 rounded-full bg-purple-600 px-2 py-0.5 text-[10px] font-semibold text-white transition-colors hover:bg-purple-700\"\n                  >\n                    <Plus className=\"h-3 w-3\" />\n                    Top up\n                  </button>\n                )}\n              </div>\n            )}\n          </>\n        )}\n      </div>\n    )\n  }\n",
      "",
      "token-usage-strip.tsx:076-hunk-6"
    ]
  ],
  "components/user-profile-menu-p2.tsx": [
    [
      "import {\n  formatCreditsWithUnit,\n  isStudioUsagePageOn,\n  refusalCopy,\n  spendableCreditsView,\n  type SpendableQuotaInput,\n} from \"@/lib/studio-billing-usage\"\n",
      "",
      "user-profile-menu-p2.tsx:076-hunk-1"
    ],
    [
      "  quota?: (StudioQuotaForMeters & SpendableQuotaInput) | null\n  /** Optional retry handler when NEXT_PUBLIC_STUDIO_USAGE_PAGE is \"true\". */\n  onRetryQuota?: () => void | Promise<void>\n",
      "  quota?: StudioQuotaForMeters | null\n",
      "user-profile-menu-p2.tsx:076-hunk-2"
    ],
    [
      "function usageCard(\n  quota: (StudioQuotaForMeters & SpendableQuotaInput) | null | undefined,\n  onNavigate: (path: string) => void,\n  failed?: boolean,\n  onRetryQuota?: () => void | Promise<void>,\n) {\n  if (isStudioUsagePageOn()) {\n    const creditView = !failed && quota ? spendableCreditsView(quota) : null\n    if (failed || (quota && !creditView)) {\n      return (\n        <div\n          data-studio-p2-usage=\"true\"\n          data-studio-p2-usage-unavailable=\"true\"\n          {...(STUDIO_P2_POLISH_ENABLED ? { [STUDIO_P2_POLISH_ATTR]: \"true\" } : {})}\n          role=\"group\"\n          aria-label={STUDIO_USAGE_WORDS.title}\n        >\n          <p data-studio-p2-usage-title=\"true\">{STUDIO_USAGE_WORDS.title}</p>\n          <div data-studio-p2-usage-unavailable-line=\"true\" role=\"status\">\n            <strong>Usage unavailable</strong>\n            <button\n              type=\"button\"\n              onClick={(e) => {\n                e.preventDefault()\n                e.stopPropagation()\n                void onRetryQuota?.()\n              }}\n              className=\"mt-1 inline-flex w-fit rounded border px-2 py-0.5 text-[10px] font-medium hover:bg-accent\"\n            >\n              Retry\n            </button>\n          </div>\n        </div>\n      )\n    }\n    if (!creditView) return null\n    const remainingPct = creditView.allowanceRemainingFraction !== null ? Math.round(creditView.allowanceRemainingFraction * 100) : 0\n    return (\n      <div data-studio-p2-usage=\"true\" role=\"group\" aria-label={STUDIO_USAGE_WORDS.title}>\n        <p data-studio-p2-usage-title=\"true\">{STUDIO_USAGE_WORDS.title}</p>\n        {creditView.hasAllowanceCap && (\n          <div data-studio-p2-meter=\"allowance\">\n            <div data-studio-p2-meter-head=\"true\">\n              <span>Plan credits left</span>\n              <span>{formatCreditsWithUnit(creditView.allowanceRemainingCents)}</span>\n            </div>\n            <div\n              data-studio-p2-meter-bar=\"true\"\n              role=\"progressbar\"\n              aria-label=\"Plan credits left\"\n              aria-valuemin={0}\n              aria-valuemax={100}\n              aria-valuenow={remainingPct}\n            >\n              <i style={{ width: `${remainingPct}%` }} />\n            </div>\n            {creditView.resetLabel && <small>{creditView.resetLabel}</small>}\n          </div>\n        )}\n        <div data-studio-p2-meter=\"wallet\">\n          <div data-studio-p2-meter-head=\"true\">\n            <span>Top-up credits</span>\n            <span>{formatCreditsWithUnit(creditView.walletCents)}</span>\n          </div>\n        </div>\n        {creditView.blocked && creditView.refusalKind && (\n          <small data-refusal-reason={creditView.refusalReason ?? undefined}>\n            {refusalCopy(creditView.refusalKind, creditView.tier).title}\n          </small>\n        )}\n        <DropdownMenuItem data-studio-v4-profile-role=\"item\" data-studio-p2-row=\"usage\" data-studio-p2-upgrade=\"true\" onClick={() => onNavigate(\"/usage\")}>\n          <span>View usage</span>\n          <ChevronRight data-studio-p2-chevron=\"true\" />\n        </DropdownMenuItem>\n        <DropdownMenuItem data-studio-v4-profile-role=\"upgrade\" data-studio-p2-upgrade=\"true\" onClick={() => onNavigate(STUDIO_USAGE_WORDS.upgradeHref)}>\n          <span>{STUDIO_USAGE_WORDS.upgrade}</span>\n          <ChevronRight data-studio-p2-chevron=\"true\" />\n        </DropdownMenuItem>\n      </div>\n    )\n  }\n",
      "function usageCard(quota: StudioQuotaForMeters | null | undefined, onNavigate: (path: string) => void, failed?: boolean) {\n",
      "user-profile-menu-p2.tsx:076-hunk-3"
    ],
    [
      "export function StudioProfileMenuP2({ name, email, image, initials, tierLabel, sessionTier, quotaFailed, sessionUsage, quota, onRetryQuota, theme, onTheme, onNavigate, onAbout, onLogout, versionHistoryRow, onCloseAutoFocus /* PHONE-POLISH */ }: StudioProfileMenuP2Props) { // VERSION-HISTORY-V2\n  const usagePageOn = isStudioUsagePageOn()\n",
      "export function StudioProfileMenuP2({ name, email, image, initials, tierLabel, sessionTier, quotaFailed, sessionUsage, quota, theme, onTheme, onNavigate, onAbout, onLogout, versionHistoryRow, onCloseAutoFocus /* PHONE-POLISH */ }: StudioProfileMenuP2Props) { // VERSION-HISTORY-V2\n",
      "user-profile-menu-p2.tsx:076-hunk-4"
    ],
    [
      "      {usageCard(quota, onNavigate, quotaFailed, onRetryQuota)}\n",
      "      {usageCard(quota, onNavigate, quotaFailed)}\n",
      "user-profile-menu-p2.tsx:076-hunk-5"
    ],
    [
      "        if (entry.id === \"billing\" && usagePageOn) {\n          return [\n            row,\n            <DropdownMenuItem key=\"usage-nav\" data-studio-v4-profile-role=\"item\" data-studio-p2-row=\"usage-nav\" onClick={() => onNavigate(\"/usage\")}>\n              <CreditCard className=\"mr-2 h-4 w-4\" />\n              <span>Usage</span>\n              <ChevronRight data-studio-p2-chevron=\"true\" />\n            </DropdownMenuItem>,\n          ]\n        }\n",
      "",
      "user-profile-menu-p2.tsx:076-hunk-6"
    ]
  ],
  "components/user-profile-menu.tsx": [
    [
      "import {\n  formatCreditsWithUnit,\n  isStudioUsagePageOn,\n  refusalCopy,\n  spendableCreditsView,\n  type SpendableQuotaInput,\n} from \"@/lib/studio-billing-usage\"\n",
      "",
      "user-profile-menu.tsx:076-hunk-1"
    ],
    [
      "interface QuotaSnapshot extends SpendableQuotaInput {\n  tier?: string\n  tierLabel: string\n  remainingPct: { daily: number; weekly: number; monthly?: number }\n  flags: { dailyNear: boolean; dailyAt: boolean; weeklyNear: boolean; weeklyAt: boolean; monthlyNear?: boolean; monthlyAt?: boolean }\n  walletBalanceCents?: number\n  resetAt?: { daily: string; weekly: string; monthly?: string }\n  caps?: { dailyCents: number; weeklyCents: number; monthlyCents?: number }\n  spent?: { dailyCents: number; weeklyCents: number; monthlyCents?: number }\n",
      "interface QuotaSnapshot {\n  tierLabel: string\n  remainingPct: { daily: number; weekly: number }\n  flags: { dailyNear: boolean; dailyAt: boolean; weeklyNear: boolean; weeklyAt: boolean }\n  resetAt?: { daily: string; weekly: string }\n  caps?: { dailyCents: number; weeklyCents: number }\n  spent?: { dailyCents: number; weeklyCents: number }\n",
      "user-profile-menu.tsx:076-hunk-2"
    ],
    [
      "function UsageRemainingCredits({\n  data,\n  failed,\n  isExpanded,\n  onToggle,\n  onRetry,\n  onNavigate,\n}: {\n  data: QuotaSnapshot | null\n  failed: boolean\n  isExpanded: boolean\n  onToggle: () => void\n  onRetry: () => void\n  onNavigate: (path: string) => void\n}) {\n  const creditView = !failed && data ? spendableCreditsView(data) : null\n  if (failed || (data && !creditView)) {\n    return (\n      <div className=\"px-2 py-1.5 text-sm\" data-testid=\"account-menu-usage-unavailable\" role=\"status\">\n        <div className=\"flex items-center justify-between gap-2\">\n          <span className=\"text-muted-foreground\">Usage unavailable</span>\n          <button\n            type=\"button\"\n            onClick={(e) => {\n              e.preventDefault()\n              e.stopPropagation()\n              onRetry()\n            }}\n            className=\"rounded border px-2 py-0.5 text-xs font-medium hover:bg-accent\"\n          >\n            Retry\n          </button>\n        </div>\n      </div>\n    )\n  }\n  if (!creditView) return null\n  const remainingPct = creditView.allowanceRemainingFraction !== null ? Math.round(creditView.allowanceRemainingFraction * 100) : 0\n  return (\n    <div>\n      <button\n        data-studio-v4-profile-role=\"usage\"\n        onClick={(e) => {\n          e.preventDefault()\n          e.stopPropagation()\n          onToggle()\n        }}\n        className=\"flex w-full items-center gap-2 px-2 py-1.5 text-sm hover:bg-accent hover:text-accent-foreground rounded-sm cursor-pointer\"\n      >\n        <Clock className=\"h-4 w-4 text-muted-foreground\" />\n        <span>Usage remaining</span>\n        <span className=\"ml-auto\">\n          {isExpanded ? <ChevronDown className=\"h-4 w-4 text-muted-foreground\" /> : <ChevronRight className=\"h-4 w-4 text-muted-foreground\" />}\n        </span>\n      </button>\n      {isExpanded && (\n        <div className=\"pl-8 pr-3 pb-1 space-y-1.5\">\n          {creditView.hasAllowanceCap && (\n            <div>\n              <div className=\"flex items-center justify-between py-1 text-xs\">\n                <span className=\"text-muted-foreground\">Plan credits left</span>\n                <span className=\"tabular-nums font-medium\">{formatCreditsWithUnit(creditView.allowanceRemainingCents)}</span>\n              </div>\n              <div\n                className=\"h-1.5 rounded bg-muted overflow-hidden\"\n                role=\"progressbar\"\n                aria-label=\"Plan credits left\"\n                aria-valuemin={0}\n                aria-valuemax={100}\n                aria-valuenow={remainingPct}\n              >\n                <div className=\"h-full bg-primary\" style={{ width: `${remainingPct}%` }} />\n              </div>\n              {creditView.resetLabel && <p className=\"mt-0.5 text-[11px] text-muted-foreground\">{creditView.resetLabel}</p>}\n            </div>\n          )}\n          <div className=\"flex items-center justify-between py-1 text-xs\">\n            <span className=\"text-muted-foreground\">Top-up credits</span>\n            <span className=\"tabular-nums font-medium\">{formatCreditsWithUnit(creditView.walletCents)}</span>\n          </div>\n          {creditView.blocked && creditView.refusalKind && (\n            <p className=\"text-xs text-destructive\" data-refusal-reason={creditView.refusalReason ?? undefined}>\n              {refusalCopy(creditView.refusalKind, creditView.tier).title}\n            </p>\n          )}\n          <a\n            href=\"/usage\"\n            onClick={(e) => {\n              e.preventDefault()\n              onNavigate(\"/usage\")\n            }}\n            className=\"flex items-center justify-between py-1 text-xs text-muted-foreground hover:text-foreground transition-colors\"\n          >\n            <span>View usage</span>\n            <ExternalLink className=\"h-3.5 w-3.5\" />\n          </a>\n          <a\n            data-studio-v4-profile-role=\"upgrade\"\n            href=\"/billing\"\n            className=\"flex items-center justify-between py-1 text-xs text-muted-foreground hover:text-foreground transition-colors\"\n          >\n            <span>Upgrade for more usage</span>\n            <ExternalLink className=\"h-3.5 w-3.5\" />\n          </a>\n        </div>\n      )}\n    </div>\n  )\n}\n\n",
      "",
      "user-profile-menu.tsx:076-hunk-3"
    ],
    [
      "  const usagePageOn = isStudioUsagePageOn()\n",
      "",
      "user-profile-menu.tsx:076-hunk-4"
    ],
    [
      "      const res = usagePageOn ? await fetch(\"/api/usage/quota\", { cache: \"no-store\" }) : await fetch(\"/api/usage/quota\")\n      if (res.ok) {\n        const data = await res.json()\n        if (usagePageOn) {\n          setQuota({\n            tier: data.tier,\n            tierLabel: data.tierLabel,\n            remainingPct: data.remainingPct,\n            flags: data.flags,\n            walletBalanceCents: data.walletBalanceCents,\n            resetAt: data.resetAt,\n            caps: data.caps,\n            spent: data.spent,\n          })\n          setQuotaFailed(false)\n        } else {\n          setQuota({\n            tierLabel: data.tierLabel,\n            remainingPct: data.remainingPct,\n            flags: data.flags,\n            resetAt: data.resetAt,\n            caps: data.caps,\n            spent: data.spent,\n          })\n          if (STUDIO_P2_POLISH_ENABLED) setQuotaFailed(false)\n        }\n      } else if (usagePageOn) {\n        setQuota(null)\n        setQuotaFailed(true)\n",
      "      const res = await fetch(\"/api/usage/quota\")\n      if (res.ok) {\n        const data = await res.json()\n        setQuota({\n          tierLabel: data.tierLabel,\n          remainingPct: data.remainingPct,\n          flags: data.flags,\n          resetAt: data.resetAt,\n          caps: data.caps,\n          spent: data.spent,\n        })\n        if (STUDIO_P2_POLISH_ENABLED) setQuotaFailed(false)\n",
      "user-profile-menu.tsx:076-hunk-5"
    ],
    [
      "      if (usagePageOn) {\n        setQuota(null)\n        setQuotaFailed(true)\n      } else if (STUDIO_P2_POLISH_ENABLED) setQuotaFailed(true)\n    }\n  }, [usagePageOn])\n",
      "      if (STUDIO_P2_POLISH_ENABLED) setQuotaFailed(true)\n    }\n  }, [])\n",
      "user-profile-menu.tsx:076-hunk-6"
    ],
    [
      "      {p2Menu ? <StudioProfileMenuP2 name={user.name} email={user.email} image={user.image} initials={userInitials} tierLabel={quota?.tierLabel} sessionTier={user.tier} quotaFailed={quotaFailed} sessionUsage={sessionUsage} quota={quota} theme={theme} onTheme={setTheme} onNavigate={handleNavigation} onAbout={() => { setIsOpen(false); setAboutOpen(true) }} onLogout={handleLogout} {...(usagePageOn ? { onRetryQuota: fetchQuota } : {})} {...(versionHistoryRow ? { versionHistoryRow /* VERSION-HISTORY-V2 */ } : {})} {...(menuCloseFocus ? { onCloseAutoFocus: menuCloseFocus } : {}) /* PHONE-POLISH */} /> : (\n",
      "      {p2Menu ? <StudioProfileMenuP2 name={user.name} email={user.email} image={user.image} initials={userInitials} tierLabel={quota?.tierLabel} sessionTier={user.tier} quotaFailed={quotaFailed} sessionUsage={sessionUsage} quota={quota} theme={theme} onTheme={setTheme} onNavigate={handleNavigation} onAbout={() => { setIsOpen(false); setAboutOpen(true) }} onLogout={handleLogout} {...(versionHistoryRow ? { versionHistoryRow /* VERSION-HISTORY-V2 */ } : {})} {...(menuCloseFocus ? { onCloseAutoFocus: menuCloseFocus } : {}) /* PHONE-POLISH */} /> : (\n",
      "user-profile-menu.tsx:076-hunk-7"
    ],
    [
      "        {usagePageOn && (\n          <DropdownMenuItem data-studio-v4-profile-role=\"item\" data-testid=\"account-menu-usage-link\" onClick={() => handleNavigation(\"/usage\")}>\n            <Clock className=\"mr-2 h-4 w-4\" />\n            <span>Usage</span>\n          </DropdownMenuItem>\n        )}\n",
      "",
      "user-profile-menu.tsx:076-hunk-8"
    ],
    [
      "        {usagePageOn ? (\n          (quota || quotaFailed) && (\n            <>\n              <DropdownMenuSeparator data-studio-v4-profile-role=\"separator\" />\n              <UsageRemainingCredits\n                data={quota}\n                failed={quotaFailed}\n                isExpanded={isUsageExpanded}\n                onToggle={() => setIsUsageExpanded(v => !v)}\n                onRetry={() => {\n                  setIsUsageExpanded(true)\n                  void fetchQuota()\n                }}\n                onNavigate={handleNavigation}\n              />\n            </>\n          )\n        ) : (\n          quota && (\n            <>\n              <DropdownMenuSeparator data-studio-v4-profile-role=\"separator\" />\n              <UsageRemaining data={quota} isExpanded={isUsageExpanded} onToggle={() => setIsUsageExpanded(v => !v)} />\n            </>\n          )\n",
      "        {quota && (\n          <>\n            <DropdownMenuSeparator data-studio-v4-profile-role=\"separator\" />\n            <UsageRemaining data={quota} isExpanded={isUsageExpanded} onToggle={() => setIsUsageExpanded(v => !v)} />\n          </>\n",
      "user-profile-menu.tsx:076-hunk-9"
    ]
  ],
  "hooks/use-quota.ts": [
    [
      "const WIDE_TOKEN_USAGE_MESSAGE_ID_RE = /^msg_[0-9a-f]{32}$/\n\nfunction isStudioServerTurnReceiptsClientOn(): boolean {\n",
      "function isStudioServerTurnReceiptsClientOn(): boolean {\n",
      "use-quota.ts:076-hunk-1"
    ],
    [
      "  /** Piece 051 (NEXT_PUBLIC_STUDIO_SERVER_TURN_RECEIPTS_ENABLED): true when a turn receipt was missing on server refresh. */\n  missingReceipt?: boolean\n  /** Piece 051 / 076 (CA2-2525 §D.2, CA2-2527 §B.2): re-ask precheck/quota for a missing receipt; clears missingReceipt if receipt arrived. */\n  recheckMissingReceipt?: () => Promise<{ ok: boolean; code?: string }>\n  refetch: () => Promise<void>\n",
      "  /** Piece 051 (NEXT_PUBLIC_STUDIO_SERVER_TURN_RECEIPTS_ENABLED): true when a turn receipt was missing on server refresh. */\n  missingReceipt?: boolean\n  refetch: () => Promise<void>\n",
      "use-quota.ts:076-hunk-2"
    ],
    [
      "  const processedRef = useRef<Set<string>>(new Set())\n  const lastPayloadRef = useRef<string | null>(null)\n  const missingReceiptRef = useRef(false)\n  const missingReceiptMessageIdRef = useRef<string | null>(null)\n  const recheckInFlightRef = useRef<Promise<{ ok: boolean; code?: string }> | null>(null)\n",
      "  const processedRef = useRef<Set<string>>(new Set())\n  const lastPayloadRef = useRef<string | null>(null)\n  const missingReceiptRef = useRef(false)\n",
      "use-quota.ts:076-hunk-3"
    ],
    [
      "          if (!res.ok || data?.receiptFound !== true || data?.blocked === true) {\n            processedRef.current.delete(msgId)\n            missingReceiptRef.current = true\n            missingReceiptMessageIdRef.current = msgId\n            setMissingReceipt(true)\n            setCapped(true)\n            if (!data?.quota) void refetch()\n            return\n          }\n          missingReceiptRef.current = false\n          missingReceiptMessageIdRef.current = null\n          setMissingReceipt(false)\n",
      "          if (!res.ok || data?.receiptFound !== true || data?.blocked === true) {\n            processedRef.current.delete(msgId)\n            missingReceiptRef.current = true\n            setMissingReceipt(true)\n            setCapped(true)\n            if (!data?.quota) void refetch()\n            return\n          }\n          missingReceiptRef.current = false\n          setMissingReceipt(false)\n",
      "use-quota.ts:076-hunk-4"
    ],
    [
      "        } catch {\n          processedRef.current.delete(msgId)\n          missingReceiptRef.current = true\n          missingReceiptMessageIdRef.current = msgId\n          setMissingReceipt(true)\n          setCapped(true)\n        }\n",
      "        } catch {\n          processedRef.current.delete(msgId)\n          missingReceiptRef.current = true\n          setMissingReceipt(true)\n          setCapped(true)\n        }\n",
      "use-quota.ts:076-hunk-5"
    ],
    [
      "  const recheckMissingReceipt = useCallback(async (): Promise<{ ok: boolean; code?: string }> => {\n    if (!isStudioServerTurnReceiptsClientOn() || !missingReceiptRef.current) return { ok: true }\n    if (recheckInFlightRef.current) return recheckInFlightRef.current\n    const run = (async (): Promise<{ ok: boolean; code?: string }> => {\n      const requestedMessageId = missingReceiptMessageIdRef.current\n      const strictOn = isStudioBuildQuotaStrictClientOn()\n      try {\n        const url =\n          requestedMessageId && WIDE_TOKEN_USAGE_MESSAGE_ID_RE.test(requestedMessageId)\n            ? `/api/wallet/precheck?messageId=${encodeURIComponent(requestedMessageId)}`\n            : \"/api/wallet/precheck\"\n        const res = await fetch(url, { method: \"GET\", cache: \"no-store\" })\n        const body = await res.json().catch(() => null)\n        const precheckOk = strictOn\n          ? res.status === 200 &&\n            Boolean(body && typeof body === \"object\" && (body as { checked?: unknown }).checked === true && (body as { ok?: unknown }).ok === true)\n          : res.status === 200 && Boolean(body && typeof body === \"object\" && (body as { ok?: unknown }).ok === true)\n        if (precheckOk) {\n          if (missingReceiptMessageIdRef.current !== requestedMessageId) {\n            return { ok: false, code: \"missing_turn_receipt\" }\n          }\n          missingReceiptRef.current = false\n          missingReceiptMessageIdRef.current = null\n          setMissingReceipt(false)\n          setCapped(false)\n          await refetch()\n          if (missingReceiptRef.current) {\n            return { ok: false, code: \"missing_turn_receipt\" }\n          }\n          return { ok: true }\n        }\n        const code =\n          body && typeof body === \"object\" && typeof (body as { code?: unknown }).code === \"string\"\n            ? ((body as { code: string }).code || undefined)\n            : undefined\n        if (res.status === 402 && body && typeof body === \"object\" && (body as { quota?: unknown }).quota) {\n          setStatus((body as { quota: QuotaStatus }).quota)\n          setCapped(true)\n          if (missingReceiptMessageIdRef.current !== requestedMessageId) {\n            return { ok: false, code: \"missing_turn_receipt\" }\n          }\n          missingReceiptRef.current = false\n          missingReceiptMessageIdRef.current = null\n          setMissingReceipt(false)\n          return { ok: false, code: code ?? \"wallet_capped\" }\n        }\n        missingReceiptRef.current = true\n        setMissingReceipt(true)\n        setCapped(true)\n        return { ok: false, code: code ?? \"usage_unavailable\" }\n      } catch {\n        missingReceiptRef.current = true\n        setMissingReceipt(true)\n        setCapped(true)\n        return { ok: false, code: \"usage_unavailable\" }\n      } finally {\n        recheckInFlightRef.current = null\n      }\n    })()\n    recheckInFlightRef.current = run\n    return run\n  }, [refetch])\n\n  return {\n    status,\n    isLoading,\n    lastCostCents,\n    overflow,\n    capped: isStudioServerTurnReceiptsClientOn() ? capped || missingReceipt : capped,\n    ...(isStudioServerTurnReceiptsClientOn() ? { missingReceipt, recheckMissingReceipt } : {}),\n    refetch,\n  }\n",
      "  return {\n    status,\n    isLoading,\n    lastCostCents,\n    overflow,\n    capped: isStudioServerTurnReceiptsClientOn() ? capped || missingReceipt : capped,\n    ...(isStudioServerTurnReceiptsClientOn() ? { missingReceipt } : {}),\n    refetch,\n  }\n",
      "use-quota.ts:076-hunk-6"
    ]
  ],
  "lib/studio-billing-usage.ts": [
    [
      "/** Labelled credit count using formatCredits (1 credit = $0.01). */\nexport function formatCreditsWithUnit(cents: unknown): string {\n  const text = formatCredits(cents)\n  return text === \"1\" || text === \"under 1\" ? `${text} credit` : `${text} credits`\n}\n\n/** Format an enforced-period ISO reset timestamp in UTC (never shifts across local timezones). */\nexport function formatEnforcedReset(resetAtIso: unknown, now: Date = new Date()): string {\n  if (typeof resetAtIso !== \"string\" || !resetAtIso.trim()) return \"\"\n  const at = new Date(resetAtIso)\n  const ms = at.getTime() - now.getTime()\n  if (!Number.isFinite(ms)) return \"\"\n  if (ms <= 0) return \"Resets now\"\n  const hours = Math.floor(ms / 3_600_000)\n  if (hours < 1) return \"Resets in under 1h\"\n  if (hours < 24) return `Resets in ${hours}h`\n  const dateLabel = at.toLocaleDateString(\"en-US\", { month: \"short\", day: \"numeric\", timeZone: \"UTC\" })\n  return `Resets ${dateLabel} (UTC)`\n}\n\n",
      "",
      "studio-billing-usage.ts:076-hunk-1"
    ],
    [
      "}\n\nexport interface SpendableQuotaInput {\n  tier?: string\n  tierLabel?: string\n  caps?: { monthlyCents?: unknown; weeklyCents?: unknown; dailyCents?: unknown } | null\n  spent?: { monthlyCents?: unknown; weeklyCents?: unknown; dailyCents?: unknown } | null\n  remainingPct?: { monthly?: unknown; weekly?: unknown; daily?: unknown } | null\n  flags?: {\n    dailyNear?: unknown\n    dailyAt?: unknown\n    weeklyNear?: unknown\n    weeklyAt?: unknown\n    monthlyNear?: unknown\n    monthlyAt?: unknown\n  } | null\n  walletBalanceCents?: unknown\n  resetAt?: { daily?: unknown; weekly?: unknown; monthly?: unknown } | null\n}\n\nexport type EnforcedQuotaPeriod = \"monthly\" | \"weekly\" | \"daily\" | \"none\"\n\nexport type QuotaRefusalReason =\n  | \"plan_required\"\n  | \"monthly_limit\"\n  | \"weekly_limit\"\n  | \"daily_limit\"\n  | \"wallet_capped\"\n  | \"image_cap_reached\"\n  | \"missing_turn_receipt\"\n  | null\n\nexport interface SpendableCreditsView {\n  tier: string\n  planLabel: string\n  enforcedPeriod: EnforcedQuotaPeriod\n  hasAllowanceCap: boolean\n  allowanceCapCents: number\n  allowanceUsedCents: number\n  allowanceRemainingCents: number\n  allowanceRemainingFraction: number | null\n  allowanceUsedFraction: number | null\n  walletCents: number\n  allowanceCapText: string\n  allowanceUsedText: string\n  allowanceRemainingText: string\n  walletText: string\n  resetAtIso: string | null\n  resetLabel: string\n  blocked: boolean\n  runningOnWallet: boolean\n  nearLimit: boolean\n  refusalReason: QuotaRefusalReason\n  refusalKind: RefusalKind | null\n  state: \"ok\" | \"low\" | \"exhausted\"\n}\n\nfunction positiveFinite(v: unknown): number {\n  return typeof v === \"number\" && Number.isFinite(v) && v > 0 ? v : 0\n}\n\nfunction normalizeExplicitRefusal(code: unknown): QuotaRefusalReason {\n  switch (code) {\n    case \"plan_required\":\n    case \"PLAN_REQUIRED\":\n    case \"model_not_in_plan\":\n    case \"feature_not_in_plan\":\n      return \"plan_required\"\n    case \"monthly_limit\":\n    case \"credits_exhausted\":\n    case \"QUOTA_EXCEEDED\":\n      return \"monthly_limit\"\n    case \"weekly_limit\":\n      return \"weekly_limit\"\n    case \"daily_limit\":\n      return \"daily_limit\"\n    case \"wallet_capped\":\n      return \"wallet_capped\"\n    case \"image_cap_reached\":\n      return \"image_cap_reached\"\n    case \"missing_turn_receipt\":\n      return \"missing_turn_receipt\"\n    default:\n      return null\n  }\n}\n\nfunction reasonToRefusalKind(reason: QuotaRefusalReason): RefusalKind | null {\n  switch (reason) {\n    case \"plan_required\":\n      return \"plan_required\"\n    case \"wallet_capped\":\n      return \"wallet_capped\"\n    case \"image_cap_reached\":\n      return \"image_cap_reached\"\n    case \"monthly_limit\":\n    case \"weekly_limit\":\n    case \"daily_limit\":\n      return \"credits_exhausted\"\n    default:\n      return null\n  }\n}\n\n/**\n * Piece 076 single-source-of-truth view over GET /api/usage/quota.\n * Keeps period allowance and wallet strictly separate, hides allowance when cap is 0,\n * formats all cents via formatCredits, uses the enforced period reset only, and matches\n * admission without ever inferring permission by adding two balances.\n */\nexport function spendableCreditsView(\n  quota: SpendableQuotaInput | null | undefined,\n  options?: { now?: Date; refusalCode?: unknown; missingReceipt?: boolean },\n): SpendableCreditsView | null {\n  if (!quota || typeof quota !== \"object\") return null\n  const hasCapsObject = Boolean(quota.caps && typeof quota.caps === \"object\")\n  const hasWalletField = typeof quota.walletBalanceCents === \"number\" && Number.isFinite(quota.walletBalanceCents)\n  if (!hasCapsObject && !hasWalletField) return null\n\n  const now = options?.now ?? new Date()\n  const tier = typeof quota.tier === \"string\" && quota.tier.trim() ? quota.tier.trim() : \"free\"\n  const planLabel = typeof quota.tierLabel === \"string\" && quota.tierLabel.trim() ? quota.tierLabel.trim() : \"Free\"\n  const walletCents = positiveFinite(quota.walletBalanceCents)\n  const hasWallet = walletCents > 0\n  const monthlyCap = positiveFinite(quota.caps?.monthlyCents)\n  const monthlySpent = positiveFinite(quota.spent?.monthlyCents)\n  const missingReceipt = options?.missingReceipt === true\n  const explicitReason = normalizeExplicitRefusal(options?.refusalCode)\n\n  if (monthlyCap <= 0) {\n    const blocked = !hasWallet || missingReceipt\n    const refusalReason: QuotaRefusalReason = missingReceipt\n      ? \"missing_turn_receipt\"\n      : explicitReason ?? (blocked ? \"plan_required\" : null)\n    const kind = reasonToRefusalKind(refusalReason)\n    return {\n      tier,\n      planLabel,\n      enforcedPeriod: \"none\",\n      hasAllowanceCap: false,\n      allowanceCapCents: 0,\n      allowanceUsedCents: 0,\n      allowanceRemainingCents: 0,\n      allowanceRemainingFraction: null,\n      allowanceUsedFraction: null,\n      walletCents,\n      allowanceCapText: formatCredits(0),\n      allowanceUsedText: formatCredits(0),\n      allowanceRemainingText: formatCredits(0),\n      walletText: formatCredits(walletCents),\n      resetAtIso: null,\n      resetLabel: \"\",\n      blocked,\n      runningOnWallet: !blocked && hasWallet,\n      nearLimit: false,\n      refusalReason,\n      refusalKind: kind,\n      state: blocked ? \"exhausted\" : \"ok\",\n    }\n  }\n\n  const isMonthlyStrict =\n    typeof quota.flags?.monthlyAt === \"boolean\" || typeof quota.resetAt?.monthly === \"string\"\n  const dailyBlocked = !isMonthlyStrict && quota.flags?.dailyAt === true\n  const weeklyBlocked = !isMonthlyStrict && !dailyBlocked && quota.flags?.weeklyAt === true\n  const dailyNear = !isMonthlyStrict && !dailyBlocked && !weeklyBlocked && quota.flags?.dailyNear === true\n  const weeklyNear = !isMonthlyStrict && !dailyBlocked && !weeklyBlocked && !dailyNear && quota.flags?.weeklyNear === true\n\n  let enforcedPeriod: EnforcedQuotaPeriod = \"monthly\"\n  let capCents = monthlyCap\n  let spentCents = Math.min(monthlySpent, capCents)\n  let resetAtIso: string | null =\n    typeof quota.resetAt?.monthly === \"string\" && quota.resetAt.monthly.trim()\n      ? quota.resetAt.monthly\n      : utcMonthPeriod(now).end.toISOString()\n  let planFits = quota.flags?.monthlyAt !== true && monthlySpent + 1 <= monthlyCap\n\n  if (dailyBlocked) {\n    enforcedPeriod = \"daily\"\n    capCents = positiveFinite(quota.caps?.dailyCents) || monthlyCap\n    spentCents = Math.min(positiveFinite(quota.spent?.dailyCents), capCents)\n    resetAtIso = typeof quota.resetAt?.daily === \"string\" && quota.resetAt.daily.trim() ? quota.resetAt.daily : null\n    planFits = false\n  } else if (weeklyBlocked) {\n    enforcedPeriod = \"weekly\"\n    capCents = positiveFinite(quota.caps?.weeklyCents) || monthlyCap\n    spentCents = Math.min(positiveFinite(quota.spent?.weeklyCents), capCents)\n    resetAtIso = typeof quota.resetAt?.weekly === \"string\" && quota.resetAt.weekly.trim() ? quota.resetAt.weekly : null\n    planFits = false\n  }\n\n  const remainingCents = Math.max(0, capCents - spentCents)\n  const usedFraction = capCents > 0 ? Math.min(1, spentCents / capCents) : 0\n  const remainingFraction = capCents > 0 ? Math.max(0, Math.min(1, remainingCents / capCents)) : 0\n  const blocked = (!planFits && !hasWallet) || missingReceipt\n  const runningOnWallet = !missingReceipt && !planFits && hasWallet\n  const nearLimit =\n    !blocked &&\n    !runningOnWallet &&\n    (quota.flags?.monthlyNear === true || dailyNear || weeklyNear || (capCents > 0 && remainingCents / capCents < 0.2))\n\n  const refusalReason: QuotaRefusalReason = missingReceipt\n    ? \"missing_turn_receipt\"\n    : explicitReason ??\n      (blocked\n        ? enforcedPeriod === \"daily\"\n          ? \"daily_limit\"\n          : enforcedPeriod === \"weekly\"\n            ? \"weekly_limit\"\n            : \"monthly_limit\"\n        : null)\n  const kind = reasonToRefusalKind(refusalReason)\n  const resetLabel = formatEnforcedReset(resetAtIso, now)\n\n  return {\n    tier,\n    planLabel,\n    enforcedPeriod,\n    hasAllowanceCap: true,\n    allowanceCapCents: capCents,\n    allowanceUsedCents: spentCents,\n    allowanceRemainingCents: remainingCents,\n    allowanceRemainingFraction: remainingFraction,\n    allowanceUsedFraction: usedFraction,\n    walletCents,\n    allowanceCapText: formatCredits(capCents),\n    allowanceUsedText: formatCredits(spentCents),\n    allowanceRemainingText: formatCredits(remainingCents),\n    walletText: formatCredits(walletCents),\n    resetAtIso,\n    resetLabel,\n    blocked,\n    runningOnWallet,\n    nearLimit,\n    refusalReason,\n    refusalKind: kind,\n    state: blocked ? \"exhausted\" : nearLimit ? \"low\" : \"ok\",\n  }\n}\n\n/** Short single-line refusal banner text derived from the actual admission refusal reason. */\nexport function spendableRefusalHeadline(view: SpendableCreditsView): string {\n  switch (view.refusalReason) {\n    case \"missing_turn_receipt\":\n      return \"Usage unavailable\"\n    case \"plan_required\":\n      return refusalCopy(\"plan_required\", view.tier).title\n    case \"wallet_capped\":\n      return refusalCopy(\"wallet_capped\", view.tier).title\n    case \"image_cap_reached\":\n      return refusalCopy(\"image_cap_reached\", view.tier).title\n    case \"monthly_limit\":\n      return view.resetLabel ? `Monthly limit reached \u2014 ${view.resetLabel}` : \"Monthly limit reached\"\n    case \"weekly_limit\":\n      return view.resetLabel ? `Weekly limit reached \u2014 ${view.resetLabel}` : \"Weekly limit reached\"\n    case \"daily_limit\":\n      return view.resetLabel ? `Daily limit reached \u2014 ${view.resetLabel}` : \"Daily limit reached\"\n    default:\n      return refusalCopy(\"credits_exhausted\", view.tier).title\n  }\n",
      "",
      "studio-billing-usage.ts:076-hunk-2"
    ],
    [
      "  if (isStudioUsagePageOn()) {\n    const planFits = planCredits > 0 && usedCredits + 1 <= planCredits\n    const hasWallet = topUpCredits > 0\n    const state = !planFits && !hasWallet ? \"exhausted\" : planCredits > 0 && leftCredits / planCredits < 0.2 ? \"low\" : \"ok\"\n    return { planLabel: quota?.tierLabel || \"Free\", planCredits, usedCredits, leftCredits, topUpCredits, usedFraction, state }\n  }\n",
      "",
      "studio-billing-usage.ts:076-hunk-3"
    ]
  ],
  "middleware.ts": [
    [
      "  if (pathname === \"/usage\" || pathname.startsWith(\"/usage/\")) {\n    return typeof process !== \"undefined\" && process.env.NEXT_PUBLIC_STUDIO_USAGE_PAGE === \"true\"\n      ? guarded(req, event)\n      : NextResponse.next()\n  }\n",
      "",
      "middleware.ts:076-hunk-1"
    ],
    [
      "    \"/usage/:path*\",\n",
      "",
      "middleware.ts:076-hunk-2"
    ]
  ],
  "scripts/studio-app-text-strip.mjs": [
    [
      "import { stripSpendableCredits076Later } from './studio-076-spendable-credits-strip.mjs' // PIECE-076-SPENDABLE-CREDITS\n",
      "",
      "studio-app-text-strip.mjs:076-hunk-1"
    ],
    [
      "  if (rel === REGISTRY) text = text.replace(/^.*import\\('\\.\\/studio-076-spendable-credits-strip\\.mjs'\\).*\\n/gm, '') // PIECE-076-SPENDABLE-CREDITS\n  if (rel === REGISTRY) text = text.replace(/^  const pre = LATER_STRIPS\\.filter\\(s => typeof s === 'function' && s\\.stripFirst === true\\)\\n  for \\(const strip of pre\\) \\{ const p = strip\\(rel, text\\); if \\(typeof p === 'string'\\) text = p \\}\\n/gm, '').replace(/^    if \\(pre\\.includes\\(strip\\)\\) continue\\n/gm, '') // JOIN3-STRIP\n  text = stripSpendableCredits076Later(rel, text) // PIECE-076-SPENDABLE-CREDITS\n",
      "  if (rel === REGISTRY) text = text.replace(/^  const pre = LATER_STRIPS\\.filter\\(s => typeof s === 'function' && s\\.stripFirst === true\\)\\n  for \\(const strip of pre\\) \\{ const p = strip\\(rel, text\\); if \\(typeof p === 'string'\\) text = p \\}\\n/gm, '').replace(/^    if \\(pre\\.includes\\(strip\\)\\) continue\\n/gm, '') // JOIN3-STRIP\n",
      "studio-app-text-strip.mjs:076-hunk-2"
    ]
  ],
  "scripts/studio-later-changes.mjs": [
    [
      "  ...(await import('./studio-076-spendable-credits-strip.mjs')).SPENDABLE_CREDITS_076_SCOPE_FILES, // LATER-CHANGE: BUILD-LEAD, Piece 076 spendable credits (NEXT_PUBLIC_STUDIO_USAGE_PAGE)\n",
      "",
      "studio-later-changes.mjs:076-hunk-1"
    ],
    [
      "  (await import('./studio-076-spendable-credits-strip.mjs')).stripSpendableCredits076Later, // LATER-CHANGE: BUILD-LEAD, Piece 076 spendable credits (NEXT_PUBLIC_STUDIO_USAGE_PAGE)\n",
      "",
      "studio-later-changes.mjs:076-hunk-2"
    ]
  ],
  "scripts/test-order-real-limit-051-studio.mjs": [
    [
      "  const mod076 = fs.existsSync(path.join(ROOT, 'scripts/studio-076-spendable-credits-strip.mjs'))\n    ? await import('./studio-076-spendable-credits-strip.mjs')\n    : null\n",
      "",
      "test-order-real-limit-051-studio.mjs:076-hunk-1"
    ],
    [
      "    const headRaw = readHead(rel)\n    const head = mod076 ? mod076.stripSpendableCredits076Later(rel, headRaw) : headRaw\n",
      "    const head = readHead(rel)\n",
      "test-order-real-limit-051-studio.mjs:076-hunk-2"
    ]
  ],
  "scripts/test-order-stop-capability-057.mjs": [
    [
      "import { stripSpendableCredits076Later } from './studio-076-spendable-credits-strip.mjs'\n",
      "",
      "test-order-stop-capability-057.mjs:076-hunk-1"
    ],
    [
      "    const cur = stripRealLimit051Later(rel, stripSpendableCredits076Later(rel, readFile(rel)))\n",
      "    const cur = stripRealLimit051Later(rel, readFile(rel))\n",
      "test-order-stop-capability-057.mjs:076-hunk-2"
    ]
  ]
}

function countOccurrences(haystack, needle) {
  let n = 0
  let i = 0
  while ((i = haystack.indexOf(needle, i)) !== -1) {
    n += 1
    i += needle.length
  }
  return n
}

export function stripSpendableCredits076(rel, text) {
  const pairs = SPENDABLE_CREDITS_076_PAIRS[rel]
  if (!pairs) return text
  let out = text
  for (const [after, before, label] of pairs) {
    const matches = countOccurrences(out, after)
    assert.equal(
      matches,
      1,
      `studio-076-spendable-credits-strip (${rel} :: ${label}): expected exact 1 match, found ${matches}`,
    )
    out = out.replace(after, () => before)
  }
  return out
}

export function stripSpendableCredits076Later(rel, text) {
  const pairs = SPENDABLE_CREDITS_076_PAIRS[rel]
  if (!pairs) return text
  const counts = pairs.map(([after]) => countOccurrences(text, after))
  if (counts.every(c => c === 0)) return text
  for (let i = 0; i < pairs.length; i += 1) {
    const [, , label] = pairs[i]
    const c = counts[i]
    assert.equal(c, 1, `stripSpendableCredits076Later (${rel} :: ${label}): expected exact 1 match, found ${c}`)
  }
  return stripSpendableCredits076(rel, text)
}

stripSpendableCredits076Later.stripFirst = true
