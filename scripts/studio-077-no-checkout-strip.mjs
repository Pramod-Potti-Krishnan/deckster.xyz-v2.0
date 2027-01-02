// Piece 077 (E15-7, E15-8, E19-4, CA2-2597 C3-06): Keep access by invitation and close new payments
// test-only comparison helper: reverses ONLY the exact Piece 077 hunks back to base
// 11002c39fbffee3590b2cbfb71d014607bc2d71f in memory for historical base-commit / saved-baseline comparisons.
import assert from 'node:assert/strict'

export const NO_CHECKOUT_077_BASE_COMMIT = "11002c39fbffee3590b2cbfb71d014607bc2d71f"
const REGISTRY = 'scripts/studio-later-changes.mjs'

export const NO_CHECKOUT_077_FILES = [
  "app/(app)/billing/page.tsx",
  "app/(app)/usage/page.tsx",
  "app/(marketing-v3)/pricing/page.tsx",
  "app/api/stripe/create-checkout-session/route.ts",
  "app/api/stripe/create-topup-session/route.ts",
  "app/api/subscription/route.ts",
  "app/builder/page.tsx",
  "components/billing/builder-quota-refusal.tsx",
  "components/marketing/v3-uat/pages/home.tsx",
  "hooks/use-subscription.ts",
  "lib/marketing/v3-uat-content.ts",
  "lib/studio-billing-usage.ts",
  "lib/studio-blocked-send.ts",
  "next.config.mjs"
]

export const NO_CHECKOUT_077_SCOPE_FILES = [
  ...NO_CHECKOUT_077_FILES,
  'scripts/test-order-no-checkout-077.mjs',
  'scripts/test-studio-payments-open-soon.mjs',
  'scripts/studio-077-no-checkout-strip.mjs',
]

export const NO_CHECKOUT_077_SIGS = {
  "app/(app)/billing/page.tsx": [
    "isStudioInviteOnlyAccessOn",
    "canManageSubscription"
  ],
  "app/(app)/usage/page.tsx": [
    "isStudioInviteOnlyAccessOn"
  ],
  "app/(marketing-v3)/pricing/page.tsx": [
    "STUDIO_INVITE_ONLY_ACCESS",
    "Access by invitation"
  ],
  "app/api/stripe/create-checkout-session/route.ts": [
    "NEXT_PUBLIC_STUDIO_INVITE_ONLY_ACCESS_ENABLED"
  ],
  "app/api/stripe/create-topup-session/route.ts": [
    "NEXT_PUBLIC_STUDIO_INVITE_ONLY_ACCESS_ENABLED"
  ],
  "app/api/subscription/route.ts": [
    "NEXT_PUBLIC_STUDIO_INVITE_ONLY_ACCESS_ENABLED",
    "canManage"
  ],
  "app/builder/page.tsx": [
    "studioInviteOnlyAccessOn",
    "NEXT_PUBLIC_STUDIO_INVITE_ONLY_ACCESS_ENABLED"
  ],
  "components/billing/builder-quota-refusal.tsx": [
    "isStudioInviteOnlyAccessOn"
  ],
  "components/marketing/v3-uat/pages/home.tsx": [
    "NEXT_PUBLIC_STUDIO_INVITE_ONLY_ACCESS_ENABLED"
  ],
  "hooks/use-subscription.ts": [
    "NEXT_PUBLIC_STUDIO_INVITE_ONLY_ACCESS_ENABLED",
    "currentCanManage"
  ],
  "lib/marketing/v3-uat-content.ts": [
    "STUDIO_INVITE_ONLY_ACCESS",
    "toInviteOnlyContent"
  ],
  "lib/studio-billing-usage.ts": [
    "STUDIO_INVITE_ONLY_ACCESS_FLAG",
    "isStudioInviteOnlyAccessOn"
  ],
  "lib/studio-blocked-send.ts": [
    "NEXT_PUBLIC_STUDIO_INVITE_ONLY_ACCESS_ENABLED"
  ],
  "next.config.mjs": [
    "NEXT_PUBLIC_STUDIO_INVITE_ONLY_ACCESS_ENABLED",
    "/compare/:path*"
  ]
}

export const NO_CHECKOUT_077_PAIRS = {
  "app/(app)/billing/page.tsx": [
    [
      "import { studioBillingPriceLine, studioNextPlan, studioPlanForTier, studioPlanLines, type StudioBillingQuota } from \"@/lib/studio-billing\"\nimport {\n  formatCreditsWithUnit,\n  isStudioInviteOnlyAccessOn,\n  isStudioUsagePageOn,\n  refusalCopy,\n  spendableCreditsView,",
      "import { studioBillingPriceLine, studioNextPlan, studioPlanForTier, studioPlanLines, type StudioBillingQuota } from \"@/lib/studio-billing\"\nimport {\n  formatCreditsWithUnit,\n  isStudioUsagePageOn,\n  refusalCopy,\n  spendableCreditsView,",
      "page.tsx:077-hunk-1"
    ],
    [
      "function BillingPageContent() {\n  const studioShell = process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === \"true\"\n  const usagePageOn = isStudioUsagePageOn()\n  const inviteOnly = isStudioInviteOnlyAccessOn()\n  const { user, isLoading } = useAuth()\n  const router = useRouter()\n  const searchParams = useSearchParams()\n  const { subscription, isLoading: isLoadingSubscription, isActive, isPro, canManage } = useSubscription()\n\n  const [invoices, setInvoices] = useState<Invoice[]>([])\n  const [usage, setUsage] = useState<Usage | null>(null)",
      "function BillingPageContent() {\n  const studioShell = process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === \"true\"\n  const usagePageOn = isStudioUsagePageOn()\n  const { user, isLoading } = useAuth()\n  const router = useRouter()\n  const searchParams = useSearchParams()\n  const { subscription, isLoading: isLoadingSubscription, isActive, isPro } = useSubscription()\n\n  const [invoices, setInvoices] = useState<Invoice[]>([])\n  const [usage, setUsage] = useState<Usage | null>(null)",
      "page.tsx:077-hunk-2"
    ],
    [
      "  const plan = studioPlanForTier(PRICING_TIERS, user.tier)\n  const nextPlan = studioNextPlan(PRICING_TIERS, plan)\n  const creditView = usagePageOn && quota !== undefined ? spendableCreditsView(quota) : null\n  const hasActiveSubscription = Boolean(isActive && subscription)\n  const canManageSubscription = inviteOnly ? Boolean(canManage && hasActiveSubscription) : false\n\n  const handleTopUp = async (packId: string) => {\n    if (inviteOnly) return\n    setTopUpLoading(packId)\n    try {\n      const res = await fetch(\"/api/stripe/create-topup-session\", {",
      "  const plan = studioPlanForTier(PRICING_TIERS, user.tier)\n  const nextPlan = studioNextPlan(PRICING_TIERS, plan)\n  const creditView = usagePageOn && quota !== undefined ? spendableCreditsView(quota) : null\n\n  const handleTopUp = async (packId: string) => {\n    setTopUpLoading(packId)\n    try {\n      const res = await fetch(\"/api/stripe/create-topup-session\", {",
      "page.tsx:077-hunk-3"
    ],
    [
      "                        : \"Free Plan\"}\n                  </h3>\n                  <p className=\"text-sm text-muted-foreground\">\n                    {inviteOnly\n                      ? hasActiveSubscription && subscription\n                        ? subscription.billingCycle === \"yearly\"\n                          ? \"Billed yearly\"\n                          : \"Billed monthly\"\n                        : \"Access by invitation\"\n                      : studioBillingPriceLine(PRICING_TIERS, user.tier, subscription?.billingCycle)}\n                  </p>\n                </div>\n              </div>\n              <div className=\"text-right\">\n                {subscription && (inviteOnly ? isActive : isPro) ? (\n                  <>\n                    <Badge\n                      data-studio-billing-plan-status={studioShell ? subscription.status : undefined}",
      "                        : \"Free Plan\"}\n                  </h3>\n                  <p className=\"text-sm text-muted-foreground\">\n                    {studioBillingPriceLine(PRICING_TIERS, user.tier, subscription?.billingCycle)}\n                  </p>\n                </div>\n              </div>\n              <div className=\"text-right\">\n                {isPro && subscription ? (\n                  <>\n                    <Badge\n                      data-studio-billing-plan-status={studioShell ? subscription.status : undefined}",
      "page.tsx:077-hunk-4"
    ],
    [
      "                        : `Renews ${new Date(subscription.currentPeriodEnd).toLocaleDateString()}`}\n                    </p>\n                  </>\n                ) : !inviteOnly && user.tier === \"free\" ? (\n                  <UpgradeButton\n                    priceId={process.env.NEXT_PUBLIC_STRIPE_PRO_MONTHLY_PRICE_ID!}\n                    billingCycle=\"monthly\"",
      "                        : `Renews ${new Date(subscription.currentPeriodEnd).toLocaleDateString()}`}\n                    </p>\n                  </>\n                ) : user.tier === \"free\" ? (\n                  <UpgradeButton\n                    priceId={process.env.NEXT_PUBLIC_STRIPE_PRO_MONTHLY_PRICE_ID!}\n                    billingCycle=\"monthly\"",
      "page.tsx:077-hunk-5"
    ],
    [
      "            </div>\n\n            {/* Plan Features */}\n            {!inviteOnly && (\n              <div className=\"space-y-2\">\n                <h4 className=\"text-sm font-medium\">Included in your plan:</h4>\n                <div className=\"grid gap-2\" data-studio-billing-features={studioShell ? \"true\" : undefined}>\n                  {plan ? (\n                    studioPlanLines(plan).map((line) =>\n                      line.lead ? (\n                        <p key={line.text} data-studio-billing-feature-lead=\"true\" className=\"text-sm text-muted-foreground\">{line.text}</p>\n                      ) : (\n                        <Feature key={line.text} included text={line.text} />\n                      ),\n                    )\n                  ) : (\n                    <p data-studio-billing-free-plan=\"true\" className=\"text-sm text-muted-foreground\">\n                      No paid plan yet. The plans and what each includes are on the{\" \"}\n                      <a href=\"/pricing\" className=\"underline underline-offset-2\">pricing page</a>.\n                    </p>\n                  )}\n                </div>\n              </div>\n            )}\n\n            {(inviteOnly ? canManageSubscription : isPro && subscription) && (\n              <div className=\"flex gap-2 pt-2\" data-studio-billing-plan-actions={studioShell ? \"true\" : undefined}>\n                <ManageSubscriptionButton />\n                {!inviteOnly && user.tier === \"pro\" && nextPlan && (\n                  <Button variant=\"outline\" onClick={handleUpgrade}>\n                    {`Upgrade to ${nextPlan.name}`}\n                  </Button>",
      "            </div>\n\n            {/* Plan Features */}\n            <div className=\"space-y-2\">\n              <h4 className=\"text-sm font-medium\">Included in your plan:</h4>\n              <div className=\"grid gap-2\" data-studio-billing-features={studioShell ? \"true\" : undefined}>\n                {plan ? (\n                  studioPlanLines(plan).map((line) =>\n                    line.lead ? (\n                      <p key={line.text} data-studio-billing-feature-lead=\"true\" className=\"text-sm text-muted-foreground\">{line.text}</p>\n                    ) : (\n                      <Feature key={line.text} included text={line.text} />\n                    ),\n                  )\n                ) : (\n                  <p data-studio-billing-free-plan=\"true\" className=\"text-sm text-muted-foreground\">\n                    No paid plan yet. The plans and what each includes are on the{\" \"}\n                    <a href=\"/pricing\" className=\"underline underline-offset-2\">pricing page</a>.\n                  </p>\n                )}\n              </div>\n            </div>\n\n            {isPro && subscription && (\n              <div className=\"flex gap-2 pt-2\" data-studio-billing-plan-actions={studioShell ? \"true\" : undefined}>\n                <ManageSubscriptionButton />\n                {user.tier === \"pro\" && nextPlan && (\n                  <Button variant=\"outline\" onClick={handleUpgrade}>\n                    {`Upgrade to ${nextPlan.name}`}\n                  </Button>",
      "page.tsx:077-hunk-6"
    ],
    [
      "                )}\n              </div>\n\n              {!inviteOnly && (\n                <div>\n                  <h4 className=\"text-sm font-medium mb-2\">Add Credits</h4>\n                  <div className=\"grid grid-cols-2 sm:grid-cols-4 gap-2\" data-studio-billing-packs={studioShell ? \"true\" : undefined}>\n                    {TOPUP_PACKS.map((pack) => ( // BILLING-F4F6\n                      <Button\n                        key={pack.id}\n                        variant=\"outline\"\n                        className=\"h-auto py-3 flex flex-col gap-1\"\n                        onClick={() => handleTopUp(pack.id)}\n                        disabled={topUpLoading !== null}\n                      >\n                        {topUpLoading === pack.id ? (\n                          <Loader2 className=\"h-4 w-4 animate-spin\" />\n                        ) : (\n                          <>\n                            <Plus className=\"h-4 w-4\" />\n                            <span className=\"font-semibold\">{pack.label}</span>\n                          </>\n                        )}\n                      </Button>\n                    ))}\n                  </div>\n                </div>\n              )}\n\n              {!wallet.isLoading && wallet.transactions.length > 0 && (\n                <div>",
      "                )}\n              </div>\n\n              <div>\n                <h4 className=\"text-sm font-medium mb-2\">Add Credits</h4>\n                <div className=\"grid grid-cols-2 sm:grid-cols-4 gap-2\" data-studio-billing-packs={studioShell ? \"true\" : undefined}>\n                  {TOPUP_PACKS.map((pack) => ( // BILLING-F4F6\n                    <Button\n                      key={pack.id}\n                      variant=\"outline\"\n                      className=\"h-auto py-3 flex flex-col gap-1\"\n                      onClick={() => handleTopUp(pack.id)}\n                      disabled={topUpLoading !== null}\n                    >\n                      {topUpLoading === pack.id ? (\n                        <Loader2 className=\"h-4 w-4 animate-spin\" />\n                      ) : (\n                        <>\n                          <Plus className=\"h-4 w-4\" />\n                          <span className=\"font-semibold\">{pack.label}</span>\n                        </>\n                      )}\n                    </Button>\n                  ))}\n                </div>\n              </div>\n\n              {!wallet.isLoading && wallet.transactions.length > 0 && (\n                <div>",
      "page.tsx:077-hunk-7"
    ],
    [
      "        )}\n\n        {/* Payment Method Card */}\n        {(inviteOnly ? canManageSubscription : user.tier !== \"free\") && (\n          <Card data-studio-billing-card={studioShell ? \"payment\" : undefined}>\n            <CardHeader data-studio-billing-header={studioShell ? \"true\" : undefined}>\n              <CardTitle>Payment Method</CardTitle>",
      "        )}\n\n        {/* Payment Method Card */}\n        {user.tier !== \"free\" && (\n          <Card data-studio-billing-card={studioShell ? \"payment\" : undefined}>\n            <CardHeader data-studio-billing-header={studioShell ? \"true\" : undefined}>\n              <CardTitle>Payment Method</CardTitle>",
      "page.tsx:077-hunk-8"
    ],
    [
      "                    No invoices yet. Your invoices will appear here after your first\n                    billing cycle.\n                  </p>\n                  {(!inviteOnly || canManageSubscription) && (\n                    <p className=\"text-xs text-muted-foreground\">\n                      You can also view invoices in the Stripe customer portal.\n                    </p>\n                  )}\n                </div>\n              ) : (\n                <div className=\"space-y-2\" data-studio-billing-invoices={studioShell ? \"true\" : undefined} role={studioShell ? \"list\" : undefined} aria-labelledby={studioShell ? \"billing-invoice-heading\" : undefined}>",
      "                    No invoices yet. Your invoices will appear here after your first\n                    billing cycle.\n                  </p>\n                  <p className=\"text-xs text-muted-foreground\">\n                    You can also view invoices in the Stripe customer portal.\n                  </p>\n                </div>\n              ) : (\n                <div className=\"space-y-2\" data-studio-billing-invoices={studioShell ? \"true\" : undefined} role={studioShell ? \"list\" : undefined} aria-labelledby={studioShell ? \"billing-invoice-heading\" : undefined}>",
      "page.tsx:077-hunk-9"
    ],
    [
      "        </Card>\n\n        {/* Upgrade CTA for Free Users */}\n        {!inviteOnly && user.tier === \"free\" && (\n          <Alert className=\"border-purple-200 bg-purple-50 dark:border-purple-900/50 dark:bg-purple-950/30\" data-studio-billing-upgrade={studioShell ? \"true\" : undefined}>\n            <AlertCircle className=\"h-4 w-4 text-purple-600\" />\n            <AlertDescription className=\"flex items-center justify-between\">",
      "        </Card>\n\n        {/* Upgrade CTA for Free Users */}\n        {user.tier === \"free\" && (\n          <Alert className=\"border-purple-200 bg-purple-50 dark:border-purple-900/50 dark:bg-purple-950/30\" data-studio-billing-upgrade={studioShell ? \"true\" : undefined}>\n            <AlertCircle className=\"h-4 w-4 text-purple-600\" />\n            <AlertDescription className=\"flex items-center justify-between\">",
      "page.tsx:077-hunk-10"
    ]
  ],
  "app/(app)/usage/page.tsx": [
    [
      "import Link from \"next/link\"\nimport {\n  formatCreditsWithUnit,\n  isStudioInviteOnlyAccessOn,\n  isStudioQuotaScreensOn,\n  isStudioUsagePageOn,\n  refusalCopy,",
      "import Link from \"next/link\"\nimport {\n  formatCreditsWithUnit,\n  isStudioQuotaScreensOn,\n  isStudioUsagePageOn,\n  refusalCopy,",
      "page.tsx:077-hunk-1"
    ],
    [
      "    )\n  }\n\n  const inviteOnly = isStudioInviteOnlyAccessOn()\n  const out = isStudioQuotaScreensOn() && view.blocked && view.refusalKind ? refusalCopy(view.refusalKind, view.tier) : null\n  const refusalOut = out ?? (inviteOnly && view.blocked && view.refusalKind ? refusalCopy(view.refusalKind, view.tier) : null)\n  const usedPct = Math.round((view.allowanceUsedFraction ?? 0) * 100)\n\n  return (",
      "    )\n  }\n\n  const out = isStudioQuotaScreensOn() && view.blocked && view.refusalKind ? refusalCopy(view.refusalKind, view.tier) : null\n  const usedPct = Math.round((view.allowanceUsedFraction ?? 0) * 100)\n\n  return (",
      "page.tsx:077-hunk-2"
    ],
    [
      "          <span data-testid=\"usage-topup\">{formatCreditsWithUnit(view.walletCents)}</span>\n        </div>\n      </section>\n      {refusalOut ? (\n        <section className=\"mt-6 rounded-lg border p-5\" data-testid=\"quota-refusal\" data-refusal-reason={view.refusalReason ?? undefined}>\n          <h2 className=\"font-semibold\">{refusalOut.title}</h2>\n          <p className=\"mt-2 text-sm text-muted-foreground\">{refusalOut.body}</p>\n          <div className=\"mt-4 flex flex-wrap gap-2\">\n            <Link href={refusalOut.primary.href} className=\"rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground\">\n              {refusalOut.primary.label}\n            </Link>\n            {refusalOut.secondary && (\n              <Link href={refusalOut.secondary.href} className=\"rounded-md border px-3 py-2 text-sm font-medium\">\n                {refusalOut.secondary.label}\n              </Link>\n            )}\n          </div>",
      "          <span data-testid=\"usage-topup\">{formatCreditsWithUnit(view.walletCents)}</span>\n        </div>\n      </section>\n      {out ? (\n        <section className=\"mt-6 rounded-lg border p-5\" data-testid=\"quota-refusal\" data-refusal-reason={view.refusalReason ?? undefined}>\n          <h2 className=\"font-semibold\">{out.title}</h2>\n          <p className=\"mt-2 text-sm text-muted-foreground\">{out.body}</p>\n          <div className=\"mt-4 flex flex-wrap gap-2\">\n            <Link href={out.primary.href} className=\"rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground\">\n              {out.primary.label}\n            </Link>\n            {out.secondary && (\n              <Link href={out.secondary.href} className=\"rounded-md border px-3 py-2 text-sm font-medium\">\n                {out.secondary.label}\n              </Link>\n            )}\n          </div>",
      "page.tsx:077-hunk-3"
    ],
    [
      "        <p className=\"mt-4 text-sm text-muted-foreground\" data-testid=\"usage-running-on-wallet\">\n          Using top-up credits{view.resetLabel ? ` · ${view.resetLabel}` : \"\"}.\n        </p>\n      ) : (isStudioQuotaScreensOn() || inviteOnly) && view.state === \"low\" ? (\n        inviteOnly ? (\n          <p className=\"mt-4 text-sm\">\n            You&apos;re running low on plan credits. <Link href=\"/help\" className=\"underline\">Contact support</Link>.\n          </p>\n        ) : (\n          <p className=\"mt-4 text-sm\">\n            You&apos;re running low on plan credits. <Link href=\"/billing#top-up\" className=\"underline\">Top up</Link> or{\" \"}\n            <Link href=\"/billing\" className=\"underline\">upgrade</Link>.\n          </p>\n        )\n      ) : null}\n    </main>\n  )",
      "        <p className=\"mt-4 text-sm text-muted-foreground\" data-testid=\"usage-running-on-wallet\">\n          Using top-up credits{view.resetLabel ? ` · ${view.resetLabel}` : \"\"}.\n        </p>\n      ) : isStudioQuotaScreensOn() && view.state === \"low\" ? (\n        <p className=\"mt-4 text-sm\">\n          You&apos;re running low on plan credits. <Link href=\"/billing#top-up\" className=\"underline\">Top up</Link> or{\" \"}\n          <Link href=\"/billing\" className=\"underline\">upgrade</Link>.\n        </p>\n      ) : null}\n    </main>\n  )",
      "page.tsx:077-hunk-4"
    ]
  ],
  "app/(marketing-v3)/pricing/page.tsx": [
    [
      "const copy = V3_CONTENT.pages.pricing\n// PASS2 ACC-14 (NEXT_PUBLIC_STUDIO_P2_ACCOUNT, default off): the plan words come from the shared plan list (PRICING_TIERS), the list Billing reads too. Off: the copy as written.\nconst STUDIO_P2_ACCOUNT = process.env.NEXT_PUBLIC_STUDIO_P2_ACCOUNT === \"true\"\nconst STUDIO_INVITE_ONLY_ACCESS = process.env.NEXT_PUBLIC_STUDIO_INVITE_ONLY_ACCESS_ENABLED === \"true\"\n\n// UAT marketing flag (default off; components/marketing/v3-uat/flag.ts): with it on this page is the UAT design (components/marketing/v3-uat). Off: the page below, as it was.\nexport const metadata: Metadata = STUDIO_INVITE_ONLY_ACCESS\n  ? {\n      title: { absolute: \"Access — Deckster\" },\n      description: \"Access by invitation.\",\n      alternates: { canonical: \"/pricing\" },\n    }\n  : studioUatMarketing.on ? uatMarketingMetadata.pricing : {\n      title: { absolute: copy.metadata.title },\n      alternates: { canonical: \"/pricing\" },\n    }\n\nconst tierEvent = {\n  starter: \"v3_pricing_starter\",",
      "const copy = V3_CONTENT.pages.pricing\n// PASS2 ACC-14 (NEXT_PUBLIC_STUDIO_P2_ACCOUNT, default off): the plan words come from the shared plan list (PRICING_TIERS), the list Billing reads too. Off: the copy as written.\nconst STUDIO_P2_ACCOUNT = process.env.NEXT_PUBLIC_STUDIO_P2_ACCOUNT === \"true\"\n\n// UAT marketing flag (default off; components/marketing/v3-uat/flag.ts): with it on this page is the UAT design (components/marketing/v3-uat). Off: the page below, as it was.\nexport const metadata: Metadata = studioUatMarketing.on ? uatMarketingMetadata.pricing : {\n  title: { absolute: copy.metadata.title },\n  alternates: { canonical: \"/pricing\" },\n}\n\nconst tierEvent = {\n  starter: \"v3_pricing_starter\",",
      "page.tsx:077-hunk-1"
    ],
    [
      "} as const\n\nexport default function PricingV3Page() {\n  if (STUDIO_INVITE_ONLY_ACCESS) {\n    return (\n      <main data-studio-invite-only=\"true\">\n        <section className=\"slide slide--paper is-in\" id=\"start\" data-snap=\"slide\" data-slide-label=\"Access\" data-label=\"Access\">\n          <div className=\"grain\" />\n          <div className=\"slide__inner center\">\n            <span className=\"eyebrow\" data-reveal>Access</span>\n            <h1 className=\"h1 balance\" data-reveal style={{ \"--d\": 1 } as CSSProperties}>Access by invitation</h1>\n            <div className=\"ctas\" style={{ justifyContent: \"center\", \"--d\": 2 } as CSSProperties} data-reveal>\n              <a className=\"btn btn--primary\" href=\"/auth/signin\">Sign in</a>\n              <a className=\"btn btn--ghost\" href=\"/auth/pending\">Check approval</a>\n            </div>\n          </div>\n        </section>\n      </main>\n    )\n  }\n  // NEXT_PUBLIC_MARKETING_V4 (default off): with the flag on this page is the v4 design (components/marketing/v4). Off: the page below, as it was.\n  if (process.env.NEXT_PUBLIC_MARKETING_V4 === \"true\") return <V4PricingPage />\n  if (studioUatMarketing.on) return <UatPricingPage />",
      "} as const\n\nexport default function PricingV3Page() {\n  // NEXT_PUBLIC_MARKETING_V4 (default off): with the flag on this page is the v4 design (components/marketing/v4). Off: the page below, as it was.\n  if (process.env.NEXT_PUBLIC_MARKETING_V4 === \"true\") return <V4PricingPage />\n  if (studioUatMarketing.on) return <UatPricingPage />",
      "page.tsx:077-hunk-2"
    ]
  ],
  "app/api/stripe/create-checkout-session/route.ts": [
    [
      "\nexport async function POST(req: NextRequest) {\n  // NEXT_PUBLIC_STUDIO_PAYMENTS_OPEN_SOON (default off): no payment can start. Refused before the session, the Stripe customer or Stripe is touched, so a stale page cannot open a checkout.\n  if (STUDIO_PAYMENTS_OPEN_SOON_ENABLED || process.env.NEXT_PUBLIC_STUDIO_INVITE_ONLY_ACCESS_ENABLED === 'true') return NextResponse.json({ ...PAYMENTS_OPEN_SOON_BODY }, { status: PAYMENTS_OPEN_SOON_STATUS, headers: { 'Cache-Control': 'no-store' } })\n  try {\n    const session = await getServerSession(authOptions)\n",
      "\nexport async function POST(req: NextRequest) {\n  // NEXT_PUBLIC_STUDIO_PAYMENTS_OPEN_SOON (default off): no payment can start. Refused before the session, the Stripe customer or Stripe is touched, so a stale page cannot open a checkout.\n  if (STUDIO_PAYMENTS_OPEN_SOON_ENABLED) return NextResponse.json({ ...PAYMENTS_OPEN_SOON_BODY }, { status: PAYMENTS_OPEN_SOON_STATUS, headers: { 'Cache-Control': 'no-store' } })\n  try {\n    const session = await getServerSession(authOptions)\n",
      "route.ts:077-hunk-1"
    ]
  ],
  "app/api/stripe/create-topup-session/route.ts": [
    [
      "\nexport async function POST(req: NextRequest) {\n  // NEXT_PUBLIC_STUDIO_PAYMENTS_OPEN_SOON (default off): no payment can start. Refused before the session, the Stripe customer or Stripe is touched, so a stale page cannot open a checkout.\n  if (STUDIO_PAYMENTS_OPEN_SOON_ENABLED || process.env.NEXT_PUBLIC_STUDIO_INVITE_ONLY_ACCESS_ENABLED === \"true\") return NextResponse.json({ ...PAYMENTS_OPEN_SOON_BODY }, { status: PAYMENTS_OPEN_SOON_STATUS, headers: { \"Cache-Control\": \"no-store\" } })\n  try {\n    const session = await getServerSession(authOptions)\n    if (!session?.user?.email) {",
      "\nexport async function POST(req: NextRequest) {\n  // NEXT_PUBLIC_STUDIO_PAYMENTS_OPEN_SOON (default off): no payment can start. Refused before the session, the Stripe customer or Stripe is touched, so a stale page cannot open a checkout.\n  if (STUDIO_PAYMENTS_OPEN_SOON_ENABLED) return NextResponse.json({ ...PAYMENTS_OPEN_SOON_BODY }, { status: PAYMENTS_OPEN_SOON_STATUS, headers: { \"Cache-Control\": \"no-store\" } })\n  try {\n    const session = await getServerSession(authOptions)\n    if (!session?.user?.email) {",
      "route.ts:077-hunk-1"
    ]
  ],
  "app/api/subscription/route.ts": [
    [
      "import { getServerSession } from 'next-auth'\nimport { authOptions } from '@/lib/auth-options'\nimport { getUserSubscription } from '@/lib/stripe/stripe-utils'\nimport { prisma } from '@/lib/prisma'\n\nexport async function GET() {\n  const session = await getServerSession(authOptions)",
      "import { getServerSession } from 'next-auth'\nimport { authOptions } from '@/lib/auth-options'\nimport { getUserSubscription } from '@/lib/stripe/stripe-utils'\n\nexport async function GET() {\n  const session = await getServerSession(authOptions)",
      "route.ts:077-hunk-1"
    ],
    [
      "\n  const subscription = await getUserSubscription(session.user.id)\n\n  if (process.env.NEXT_PUBLIC_STUDIO_INVITE_ONLY_ACCESS_ENABLED === 'true') {\n    const user = await prisma.user.findUnique({\n      where: { id: session.user.id },\n      select: { stripeCustomerId: true },\n    })\n    const userCustomerId = typeof user?.stripeCustomerId === 'string' ? user.stripeCustomerId.trim() : ''\n    const subCustomerId = typeof subscription?.stripeCustomerId === 'string' ? subscription.stripeCustomerId.trim() : ''\n    const hasActiveStatus = subscription?.status === 'active' || subscription?.status === 'trialing'\n    const canManage = Boolean(\n      subscription &&\n      hasActiveStatus &&\n      userCustomerId.length > 0 &&\n      subCustomerId.length > 0 &&\n      subCustomerId === userCustomerId,\n    )\n    const safeSubscription = subscription\n      ? {\n          status: subscription.status,\n          tier: subscription.tier,\n          billingCycle: subscription.billingCycle,\n          currentPeriodEnd: subscription.currentPeriodEnd,\n          cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,\n        }\n      : null\n    return NextResponse.json({ subscription: safeSubscription, canManage })\n  }\n\n  return NextResponse.json({ subscription })\n}",
      "\n  const subscription = await getUserSubscription(session.user.id)\n\n  return NextResponse.json({ subscription })\n}",
      "route.ts:077-hunk-2"
    ]
  ],
  "app/builder/page.tsx": [
    [
      "  const quota = useQuota(tokenUsage, tokenUsageMessageId ?? undefined)\n  const [topUpOpen, setTopUpOpen] = useState(false)\n  const [topUpReason, setTopUpReason] = useState<string | undefined>(undefined)\n  const studioInviteOnlyAccessOn = process.env.NEXT_PUBLIC_STUDIO_INVITE_ONLY_ACCESS_ENABLED === 'true'\n  // Blocked-send feedback (flag NEXT_PUBLIC_STUDIO_BLOCKED_SEND_FEEDBACK_ENABLED,\n  // default off): a send refused before it leaves also posts ONE client-only\n  // notice at the end of the chat. Never sent to the Director, never persisted;",
      "  const quota = useQuota(tokenUsage, tokenUsageMessageId ?? undefined)\n  const [topUpOpen, setTopUpOpen] = useState(false)\n  const [topUpReason, setTopUpReason] = useState<string | undefined>(undefined)\n  // Blocked-send feedback (flag NEXT_PUBLIC_STUDIO_BLOCKED_SEND_FEEDBACK_ENABLED,\n  // default off): a send refused before it leaves also posts ONE client-only\n  // notice at the end of the chat. Never sent to the Director, never persisted;",
      "page.tsx:077-hunk-1"
    ],
    [
      "            hour: 'numeric',\n            minute: '2-digit',\n          })\n      if (studioInviteOnlyAccessOn) {\n        announceQuotaRefusal(isMonthly ? 'credits_exhausted' : 'QUOTA_EXCEEDED')\n      } else {\n        setTopUpReason(`You've reached your ${which} limit.`)\n        setTopUpOpen(true)\n      }\n      toast({\n        title: `${isMonthly ? 'Monthly' : isDaily ? 'Daily' : 'Weekly'} limit reached`,\n        description: studioInviteOnlyAccessOn\n          ? `Your ${which} budget resets ${resetLabel}.`\n          : `Your ${which} budget resets ${resetLabel}. Top up reserve credits to keep generating now.`,\n        variant: 'destructive',\n      })\n      if (STUDIO_BLOCKED_SEND_FEEDBACK_ENABLED) {",
      "            hour: 'numeric',\n            minute: '2-digit',\n          })\n      setTopUpReason(`You've reached your ${which} limit.`)\n      setTopUpOpen(true)\n      toast({\n        title: `${isMonthly ? 'Monthly' : isDaily ? 'Daily' : 'Weekly'} limit reached`,\n        description: `Your ${which} budget resets ${resetLabel}. Top up reserve credits to keep generating now.`,\n        variant: 'destructive',\n      })\n      if (STUDIO_BLOCKED_SEND_FEEDBACK_ENABLED) {",
      "page.tsx:077-hunk-2"
    ],
    [
      "      || !!pendingActionInput || !!pendingManualDeckBuild || questionSubmissionPendingRef.current,\n    errorPresent: !!wsError || currentStatus?.status === 'error' || buildNarration.phase === 'error'\n      || themeSync.status === 'failed' || !!generationPanel.error || !!manualDeckHandoffError || !!studioViewerSafety?.error,\n    modalOpen: showOnboarding || (!studioInviteOnlyAccessOn && topUpOpen) || showComposerLibrary || !!pendingManualDeckBuild\n      || (!effectivePresentationUrl && workflowKey !== dismissedWorkflowKey && !!workflowAction),\n    dirtyDraft: !!inputMessage.trim() || uploadedFiles.length > 0 || !!workflowBrief || templateBlueprintDirty\n      || !!generationPanel.currentDraft || studioViewerEditing || !!selectedElementId || !!selectedTextBoxId",
      "      || !!pendingActionInput || !!pendingManualDeckBuild || questionSubmissionPendingRef.current,\n    errorPresent: !!wsError || currentStatus?.status === 'error' || buildNarration.phase === 'error'\n      || themeSync.status === 'failed' || !!generationPanel.error || !!manualDeckHandoffError || !!studioViewerSafety?.error,\n    modalOpen: showOnboarding || topUpOpen || showComposerLibrary || !!pendingManualDeckBuild\n      || (!effectivePresentationUrl && workflowKey !== dismissedWorkflowKey && !!workflowAction),\n    dirtyDraft: !!inputMessage.trim() || uploadedFiles.length > 0 || !!workflowBrief || templateBlueprintDirty\n      || !!generationPanel.currentDraft || studioViewerEditing || !!selectedElementId || !!selectedTextBoxId",
      "page.tsx:077-hunk-3"
    ],
    [
      "                    displayMode={studioShell ? \"warning\" : \"all\"}\n                    tokenUsage={tokenUsage}\n                    quota={quota}\n                    onTopUp={studioInviteOnlyAccessOn ? undefined : () => {\n                      setTopUpReason(undefined)\n                      setTopUpOpen(true)\n                    }}",
      "                    displayMode={studioShell ? \"warning\" : \"all\"}\n                    tokenUsage={tokenUsage}\n                    quota={quota}\n                    onTopUp={() => {\n                      setTopUpReason(undefined)\n                      setTopUpOpen(true)\n                    }}",
      "page.tsx:077-hunk-4"
    ],
    [
      "                    ) // STRAWMAN-CHAT\n                  )}\n                  {studioStopCapabilityOn && (studioTerminalStop || buildNarration.phase === 'stopped' || buildNarration.control === 'stopped') ? null : flowControl.bar}{/* FLOW-CONTROL (NEXT_PUBLIC_STUDIO_FLOW_AMEND): the calm line and Resume / Rebuild while the build is held; off, null */}\n                  <BuilderQuotaRefusal tier={studioInviteOnlyAccessOn ? user?.tier : undefined} />{/* BILLING-F5-USAGE (NEXT_PUBLIC_STUDIO_QUOTA_SCREENS): out of credits / plan refusal screen; off, null */}\n                  {voiceCall.dock}{/* VOICE-CALL (NEXT_PUBLIC_STUDIO_VOICE_CALL): the call, a stage over the chat column while it is on (the composer is hidden then), the microphone notice above the composer otherwise; off, null */}\n\n                  {studioTerminalStop ? (",
      "                    ) // STRAWMAN-CHAT\n                  )}\n                  {studioStopCapabilityOn && (studioTerminalStop || buildNarration.phase === 'stopped' || buildNarration.control === 'stopped') ? null : flowControl.bar}{/* FLOW-CONTROL (NEXT_PUBLIC_STUDIO_FLOW_AMEND): the calm line and Resume / Rebuild while the build is held; off, null */}\n                  <BuilderQuotaRefusal />{/* BILLING-F5-USAGE (NEXT_PUBLIC_STUDIO_QUOTA_SCREENS): out of credits / plan refusal screen; off, null */}\n                  {voiceCall.dock}{/* VOICE-CALL (NEXT_PUBLIC_STUDIO_VOICE_CALL): the call, a stage over the chat column while it is on (the composer is hidden then), the microphone notice above the composer otherwise; off, null */}\n\n                  {studioTerminalStop ? (",
      "page.tsx:077-hunk-5"
    ],
    [
      "      />\n\n      {/* Reserve credit top-up */}\n      {!studioInviteOnlyAccessOn && <TopUpModal open={topUpOpen} onOpenChange={setTopUpOpen} reason={topUpReason} />}\n\n    </div>\n    </StudioCallTileProvider>{/* STUDIO-COMP3-CALL-TILE */}",
      "      />\n\n      {/* Reserve credit top-up */}\n      <TopUpModal open={topUpOpen} onOpenChange={setTopUpOpen} reason={topUpReason} />\n\n    </div>\n    </StudioCallTileProvider>{/* STUDIO-COMP3-CALL-TILE */}",
      "page.tsx:077-hunk-6"
    ]
  ],
  "components/billing/builder-quota-refusal.tsx": [
    [
      "// FRONTEND-1 (L-BILLING F5). The Builder's refusal overlay: listens for QUOTA_REFUSAL_EVENT (Director QUOTA_EXCEEDED / PLAN_REQUIRED frames, or a\n// wallet precheck refusal) and shows QuotaRefusal. Off (NEXT_PUBLIC_STUDIO_QUOTA_SCREENS not \"true\"): no listener, renders null.\nimport { useEffect, useState } from \"react\"\nimport Link from \"next/link\"\nimport { QuotaRefusal } from \"@/components/billing/quota-refusal\"\nimport { isStudioInviteOnlyAccessOn, isStudioQuotaScreensOn, QUOTA_REFUSAL_EVENT, refusalCopy, refusalKind } from \"@/lib/studio-billing-usage\"\n\nexport function BuilderQuotaRefusal({ tier }: { tier?: string }) {\n  const inviteOnly = isStudioInviteOnlyAccessOn()\n  const active = isStudioQuotaScreensOn() || inviteOnly\n  const [code, setCode] = useState<string | null>(null)\n  useEffect(() => {\n    if (!active) return\n    const on = (e: Event) => setCode(String((e as CustomEvent).detail?.code ?? \"\"))\n    window.addEventListener(QUOTA_REFUSAL_EVENT, on)\n    return () => window.removeEventListener(QUOTA_REFUSAL_EVENT, on)\n  }, [active])\n  if (!active || !code) return null\n  if (inviteOnly) {\n    const kind = refusalKind(code)\n    if (!kind) return null\n    const copy = refusalCopy(kind, tier)\n    return (\n      <div className=\"fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4\" data-testid=\"builder-quota-refusal\">\n        <div className=\"w-full max-w-md\">\n          <div role=\"alertdialog\" aria-labelledby=\"quota-refusal-title\" data-testid=\"quota-refusal\" className=\"rounded-lg border bg-background p-5 shadow-sm\">\n            <h2 id=\"quota-refusal-title\" className=\"text-base font-semibold\">{copy.title}</h2>\n            <p className=\"mt-2 text-sm text-muted-foreground\">{copy.body}</p>\n            <div className=\"mt-4 flex flex-wrap gap-2\">\n              <Link href={copy.primary.href} className=\"rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground\">{copy.primary.label}</Link>\n              {copy.secondary && <Link href={copy.secondary.href} className=\"rounded-md border px-3 py-2 text-sm font-medium\">{copy.secondary.label}</Link>}\n              <button type=\"button\" onClick={() => setCode(null)} className=\"px-3 py-2 text-sm text-muted-foreground\">Not now</button>\n            </div>\n          </div>\n        </div>\n      </div>\n    )\n  }\n  return (\n    <div className=\"fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4\" data-testid=\"builder-quota-refusal\">\n      <div className=\"w-full max-w-md\"><QuotaRefusal code={code} tier={tier} onDismiss={() => setCode(null)} /></div>",
      "// FRONTEND-1 (L-BILLING F5). The Builder's refusal overlay: listens for QUOTA_REFUSAL_EVENT (Director QUOTA_EXCEEDED / PLAN_REQUIRED frames, or a\n// wallet precheck refusal) and shows QuotaRefusal. Off (NEXT_PUBLIC_STUDIO_QUOTA_SCREENS not \"true\"): no listener, renders null.\nimport { useEffect, useState } from \"react\"\nimport { QuotaRefusal } from \"@/components/billing/quota-refusal\"\nimport { isStudioQuotaScreensOn, QUOTA_REFUSAL_EVENT } from \"@/lib/studio-billing-usage\"\n\nexport function BuilderQuotaRefusal({ tier }: { tier?: string }) {\n  const [code, setCode] = useState<string | null>(null)\n  useEffect(() => {\n    if (!isStudioQuotaScreensOn()) return\n    const on = (e: Event) => setCode(String((e as CustomEvent).detail?.code ?? \"\"))\n    window.addEventListener(QUOTA_REFUSAL_EVENT, on)\n    return () => window.removeEventListener(QUOTA_REFUSAL_EVENT, on)\n  }, [])\n  if (!isStudioQuotaScreensOn() || !code) return null\n  return (\n    <div className=\"fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4\" data-testid=\"builder-quota-refusal\">\n      <div className=\"w-full max-w-md\"><QuotaRefusal code={code} tier={tier} onDismiss={() => setCode(null)} /></div>",
      "builder-quota-refusal.tsx:077-hunk-1"
    ]
  ],
  "components/marketing/v3-uat/pages/home.tsx": [
    [
      "export function UatHomePage() {\n  const c = V3_CONTENT\n  const hasRealDeck = c.realDeck.url.length > 0\n  const inviteOnly = process.env.NEXT_PUBLIC_STUDIO_INVITE_ONLY_ACCESS_ENABLED === \"true\"\n  // Order follows the spine (M-19): Build first (live today), then Bring, Present, plans.\n  const total = (hasRealDeck ? 11 : 10) - (inviteOnly ? 1 : 0)\n  let n = 0\n  const next = () => ++n\n  return (",
      "export function UatHomePage() {\n  const c = V3_CONTENT\n  const hasRealDeck = c.realDeck.url.length > 0\n  // Order follows the spine (M-19): Build first (live today), then Bring, Present, plans.\n  const total = hasRealDeck ? 11 : 10\n  let n = 0\n  const next = () => ++n\n  return (",
      "home.tsx:077-hunk-1"
    ],
    [
      "      <Themes copy={c.themes} n={next()} total={total} />\n      <Present copy={c.present} n={next()} total={total} />\n      {hasRealDeck && <RealDeck copy={c.realDeck} n={next()} total={total} />}\n      {!inviteOnly && <Pricing copy={c.pricingHome} n={next()} total={total} />}\n      <Begin copy={c.begin} n={next()} total={total} hasRealDeck={hasRealDeck} />\n    </main>\n  )",
      "      <Themes copy={c.themes} n={next()} total={total} />\n      <Present copy={c.present} n={next()} total={total} />\n      {hasRealDeck && <RealDeck copy={c.realDeck} n={next()} total={total} />}\n      <Pricing copy={c.pricingHome} n={next()} total={total} />\n      <Begin copy={c.begin} n={next()} total={total} hasRealDeck={hasRealDeck} />\n    </main>\n  )",
      "home.tsx:077-hunk-2"
    ]
  ],
  "hooks/use-subscription.ts": [
    [
      "export function useSubscription() {\n  const { data: session, status: sessionStatus } = useSession()\n  const [subscription, setSubscription] = useState<Subscription | null>(null)\n  const [canManage, setCanManage] = useState(false)\n  const [isLoading, setIsLoading] = useState(true)\n  const [resolvedAccountKey, setResolvedAccountKey] = useState<string | null>(null)\n  const requestGenerationRef = useRef(0)",
      "export function useSubscription() {\n  const { data: session, status: sessionStatus } = useSession()\n  const [subscription, setSubscription] = useState<Subscription | null>(null)\n  const [isLoading, setIsLoading] = useState(true)\n  const [resolvedAccountKey, setResolvedAccountKey] = useState<string | null>(null)\n  const requestGenerationRef = useRef(0)",
      "use-subscription.ts:077-hunk-1"
    ],
    [
      "    // subscription is hidden immediately, before this effect gets a chance to\n    // clear the backing state.\n    setSubscription(null)\n    setCanManage(false)\n    setResolvedAccountKey(null)\n\n    if (sessionStatus === 'loading') {",
      "    // subscription is hidden immediately, before this effect gets a chance to\n    // clear the backing state.\n    setSubscription(null)\n    setResolvedAccountKey(null)\n\n    if (sessionStatus === 'loading') {",
      "use-subscription.ts:077-hunk-2"
    ],
    [
      "        const response = await fetch('/api/subscription', { signal: controller.signal })\n        if (response.ok) {\n          const data = await response.json()\n          if (isCurrent()) {\n            setSubscription(data.subscription ?? null)\n            setCanManage(data.canManage === true)\n          }\n        } else if (isCurrent()) {\n          setSubscription(null)\n          setCanManage(false)\n        }\n      } catch (error) {\n        if (!controller.signal.aborted) {\n          console.error('Error fetching subscription:', error)\n          if (isCurrent()) {\n            setSubscription(null)\n            setCanManage(false)\n          }\n        }\n      } finally {\n        if (isCurrent()) {",
      "        const response = await fetch('/api/subscription', { signal: controller.signal })\n        if (response.ok) {\n          const data = await response.json()\n          if (isCurrent()) setSubscription(data.subscription ?? null)\n        } else if (isCurrent()) {\n          setSubscription(null)\n        }\n      } catch (error) {\n        if (!controller.signal.aborted) {\n          console.error('Error fetching subscription:', error)\n          if (isCurrent()) setSubscription(null)\n        }\n      } finally {\n        if (isCurrent()) {",
      "use-subscription.ts:077-hunk-3"
    ],
    [
      "\n  const accountResolved = resolvedAccountKey === accountKey\n  const currentSubscription = accountResolved ? subscription : null\n  const currentIsLoading = sessionStatus === 'loading' || isLoading || !accountResolved\n  const currentIsActive = currentSubscription?.status === 'active' || currentSubscription?.status === 'trialing'\n  const currentCanManage =\n    process.env.NEXT_PUBLIC_STUDIO_INVITE_ONLY_ACCESS_ENABLED === 'true' &&\n    accountResolved &&\n    !currentIsLoading &&\n    hasAuthenticatedUser &&\n    currentIsActive &&\n    canManage === true\n\n  return {\n    subscription: currentSubscription,\n    isLoading: currentIsLoading,\n    isActive: currentIsActive,\n    isPro: currentSubscription?.tier === 'pro',\n    canManage: currentCanManage,\n    accountKey,\n    resolvedAccountKey,\n  }",
      "\n  const accountResolved = resolvedAccountKey === accountKey\n  const currentSubscription = accountResolved ? subscription : null\n\n  return {\n    subscription: currentSubscription,\n    isLoading: sessionStatus === 'loading' || isLoading || !accountResolved,\n    isActive: currentSubscription?.status === 'active' || currentSubscription?.status === 'trialing',\n    isPro: currentSubscription?.tier === 'pro',\n    accountKey,\n    resolvedAccountKey,\n  }",
      "use-subscription.ts:077-hunk-4"
    ]
  ],
  "lib/marketing/v3-uat-content.ts": [
    [
      "\nexport type V3Feature = keyof typeof V3_FEATURES\n\nconst V3_CONTENT_BASE = {\n  metadata: {\n    title: \"Deckster — Your knowledge. Your decks. Your voice.\",\n    description:",
      "\nexport type V3Feature = keyof typeof V3_FEATURES\n\nexport const V3_CONTENT = {\n  metadata: {\n    title: \"Deckster — Your knowledge. Your decks. Your voice.\",\n    description:",
      "v3-uat-content.ts:077-hunk-1"
    ],
    [
      "  },\n} as const\n\nconst STUDIO_INVITE_ONLY_ACCESS = process.env.NEXT_PUBLIC_STUDIO_INVITE_ONLY_ACCESS_ENABLED === \"true\"\n\nfunction toInviteOnlyContent<T extends typeof V3_CONTENT_BASE>(base: T): T {\n  if (!STUDIO_INVITE_ONLY_ACCESS) return base\n  const stripTierGraph = <U extends { features: readonly string[]; betaFeature?: string }>(tier: U) => {\n    const next: Record<string, unknown> = { ...tier, features: tier.features.filter((f) => !/knowledge graph/i.test(f)) }\n    delete next.betaFeature\n    return next\n  }\n  return {\n    ...base,\n    nav: base.nav.map((item) => (item.href === \"/pricing\" ? { ...item, label: \"Access\" } : item)),\n    footer: {\n      ...base.footer,\n      links: base.footer.links.map((item) => (item.href === \"/pricing\" ? { ...item, label: \"Access\" } : item)),\n    },\n    knowledge: {\n      ...base.knowledge,\n      eyebrow: \"Knowledge\",\n      lede: \"Your documents and research stay in your account for each deck you make.\",\n    },\n    pricingHome: {\n      ...base.pricingHome,\n      label: \"Access\",\n      eyebrow: \"Access\",\n      title: \"Access by invitation\",\n      lede: \"Sign in with Google or check your approval status.\",\n      tiers: base.pricingHome.tiers.map(stripTierGraph),\n      more: \"Access by invitation.\",\n      fullLink: \"Access\",\n    },\n    pages: {\n      ...base.pages,\n      bring: {\n        ...base.pages.bring,\n        knowledge: {\n          ...base.pages.bring.knowledge,\n          lede: \"Attach PDFs, Word files, spreadsheets or decks to a brief. Their figures and claims are used first-hand; charts made from them say where their numbers came from.\",\n          rows: base.pages.bring.knowledge.rows\n            .filter((row) => row.feature !== \"knowledgeGraph\")\n            .map((row) =>\n              row.title.includes(\"Knowledge graph\")\n                ? { ...row, title: \"Web search · Deep research\" }\n                : row,\n            ),\n        },\n      },\n      present: {\n        ...base.pages.present,\n        close: {\n          ...base.pages.present.close,\n          pricing: \"Access\",\n        },\n      },\n      pricing: {\n        ...base.pages.pricing,\n        metadata: {\n          title: \"Access — Deckster\",\n          description: \"Access by invitation.\",\n        },\n        start: {\n          ...base.pages.pricing.start,\n          label: \"Access\",\n          eyebrow: \"Access\",\n          title: \"Access by \",\n          titleAccent: \"invitation\",\n          lede: \"Sign in with Google or check your approval status.\",\n          tiers: base.pages.pricing.start.tiers.map(stripTierGraph),\n        },\n        matrix: {\n          ...base.pages.pricing.matrix,\n          rows: base.pages.pricing.matrix.rows.filter((row) => !(\"feature\" in row && row.feature === \"knowledgeGraph\")),\n        },\n        faq: {\n          ...base.pages.pricing.faq,\n          lede: \"Access by invitation.\",\n          questions: base.pages.pricing.faq.questions\n            .filter((q) => !/Can my team share templates/i.test(q.question))\n            .map((q) => {\n              if (q.question === \"How do I get in?\") {\n                return { ...q, answer: \"Sign in with Google. Access is by invitation.\" }\n              }\n              if (q.question === \"Where do my files go?\") {\n                return {\n                  ...q,\n                  answer: \"They are stored in your account and read by the AI models that build your deck (Google and OpenRouter-hosted models). They are never shown to your audience by name. Deleting a file removes it from your list.\",\n                }\n              }\n              if (q.question === \"What's in beta?\") {\n                return {\n                  ...q,\n                  answer: \"Audience questions, narration and templates from your own decks. Beta features may change.\",\n                }\n              }\n              return q\n            }),\n        },\n      },\n      about: {\n        ...base.pages.about,\n        story: {\n          ...base.pages.about.story,\n          columns: base.pages.about.story.columns.map((col) => ({\n            ...col,\n            items: col.items.filter(\n              (item) => !/knowledge graph/i.test(item) && !/team workspaces/i.test(item),\n            ),\n          })),\n        },\n      },\n      learn: {\n        ...base.pages.learn,\n        first: {\n          ...base.pages.learn.first,\n          steps: base.pages.learn.first.steps.map((step) =>\n            step.body.includes(\"knowledge graph\")\n              ? { ...step, body: \"One sentence or a full brief. Choose web search or deep research.\" }\n              : step,\n          ),\n        },\n        guides: {\n          ...base.pages.learn.guides,\n          cards: base.pages.learn.guides.cards.map((card) =>\n            card.title.includes(\"Knowledge graph\")\n              ? { ...card, title: \"Templates\" }\n              : card,\n          ),\n        },\n      },\n    },\n  } as unknown as T\n}\n\nexport const V3_CONTENT = toInviteOnlyContent(V3_CONTENT_BASE)\n\n/** Public image names are design slots; some contain a different source-deck slide. */\nexport const SHOWCASE_SLOTS = {\n  1: { slide: 1, title: \"A new operating model moves\" },",
      "  },\n} as const\n\n/** Public image names are design slots; some contain a different source-deck slide. */\nexport const SHOWCASE_SLOTS = {\n  1: { slide: 1, title: \"A new operating model moves\" },",
      "v3-uat-content.ts:077-hunk-2"
    ]
  ],
  "lib/studio-billing-usage.ts": [
    [
      "export const STUDIO_QUOTA_SCREENS_FLAG = \"NEXT_PUBLIC_STUDIO_QUOTA_SCREENS\"\nexport const STUDIO_BUILD_QUOTA_STRICT_CLIENT_FLAG = \"NEXT_PUBLIC_STUDIO_BUILD_QUOTA_STRICT_ENABLED\"\nexport const STUDIO_SERVER_TURN_RECEIPTS_CLIENT_FLAG = \"NEXT_PUBLIC_STUDIO_SERVER_TURN_RECEIPTS_ENABLED\"\nexport const STUDIO_INVITE_ONLY_ACCESS_FLAG = \"NEXT_PUBLIC_STUDIO_INVITE_ONLY_ACCESS_ENABLED\"\nexport const USAGE_UNAVAILABLE_SENTENCE = \"We could not read your usage just now.\"\nconst WIDE_RECEIPT_MESSAGE_ID_RE = /^msg_[0-9a-f]{32}$/\n",
      "export const STUDIO_QUOTA_SCREENS_FLAG = \"NEXT_PUBLIC_STUDIO_QUOTA_SCREENS\"\nexport const STUDIO_BUILD_QUOTA_STRICT_CLIENT_FLAG = \"NEXT_PUBLIC_STUDIO_BUILD_QUOTA_STRICT_ENABLED\"\nexport const STUDIO_SERVER_TURN_RECEIPTS_CLIENT_FLAG = \"NEXT_PUBLIC_STUDIO_SERVER_TURN_RECEIPTS_ENABLED\"\nexport const USAGE_UNAVAILABLE_SENTENCE = \"We could not read your usage just now.\"\nconst WIDE_RECEIPT_MESSAGE_ID_RE = /^msg_[0-9a-f]{32}$/\n",
      "studio-billing-usage.ts:077-hunk-1"
    ],
    [
      "  return value === \"true\"\n}\n\n/** Piece 077 invite-only access / no-checkout (client & server): on only for the exact string \"true\". */\nexport function isStudioInviteOnlyAccessOn(value: unknown = (() => { try { return typeof process !== \"undefined\" ? process.env.NEXT_PUBLIC_STUDIO_INVITE_ONLY_ACCESS_ENABLED : undefined } catch { return undefined } })()): boolean {\n  return value === \"true\"\n}\n\n/** \"This period\" = the UTC calendar month holding `now` (PK ruling 4 Nov): start inclusive, end exclusive, both UTC. */\nexport function utcMonthPeriod(now: Date = new Date()): { start: Date; end: Date; label: string } {\n  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))",
      "  return value === \"true\"\n}\n\n/** \"This period\" = the UTC calendar month holding `now` (PK ruling 4 Nov): start inclusive, end exclusive, both UTC. */\nexport function utcMonthPeriod(now: Date = new Date()): { start: Date; end: Date; label: string } {\n  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))",
      "studio-billing-usage.ts:077-hunk-2"
    ],
    [
      "\n/** The cheapest plan above the current tier, from PRICING_TIERS (name + price only). */\nexport function nextPlanUp(tier: unknown): { name: string; price: string } | null {\n  if (isStudioInviteOnlyAccessOn()) return null\n  const order = [\"free\", \"starter\", \"pro\", \"premium\"]\n  const at = order.indexOf(typeof tier === \"string\" ? tier : \"free\")\n  for (const id of order.slice(Math.max(0, at) + 1)) {",
      "\n/** The cheapest plan above the current tier, from PRICING_TIERS (name + price only). */\nexport function nextPlanUp(tier: unknown): { name: string; price: string } | null {\n  const order = [\"free\", \"starter\", \"pro\", \"premium\"]\n  const at = order.indexOf(typeof tier === \"string\" ? tier : \"free\")\n  for (const id of order.slice(Math.max(0, at) + 1)) {",
      "studio-billing-usage.ts:077-hunk-3"
    ],
    [
      "\n/** Plain words and one clear next step. No cost, tokens or model names. */\nexport function refusalCopy(kind: RefusalKind, tier?: unknown): RefusalCopy {\n  if (isStudioInviteOnlyAccessOn()) {\n    const primary = { label: \"View usage\", href: \"/usage\" }\n    const secondary = { label: \"Contact support\", href: \"/help\" }\n    switch (kind) {\n      case \"credits_exhausted\":\n        return { title: \"You're out of credits\", body: \"You've used all the credits on your plan this period. A build already running will finish.\", primary, secondary }\n      case \"image_cap_reached\":\n        return { title: \"You've reached your image limit\", body: \"Your plan's images for this period are used up. Text and charts still work.\", primary, secondary }\n      case \"plan_required\":\n        return { title: \"This needs a higher plan\", body: \"This feature isn't included in your current plan.\", primary, secondary }\n      case \"wallet_capped\":\n        return { title: \"Not enough credits to start\", body: \"You don't have enough credits left to start this.\", primary, secondary }\n      case \"usage_unavailable\":\n        return { title: \"Usage unavailable\", body: USAGE_UNAVAILABLE_SENTENCE, primary, secondary }\n    }\n  }\n  const up = nextPlanUp(tier)\n  const upgrade = up ? { label: `Upgrade to ${up.name} (${up.price}/month)`, href: \"/billing\" } : null\n  const topUp = { label: \"Top up credits\", href: \"/billing#top-up\" }",
      "\n/** Plain words and one clear next step. No cost, tokens or model names. */\nexport function refusalCopy(kind: RefusalKind, tier?: unknown): RefusalCopy {\n  const up = nextPlanUp(tier)\n  const upgrade = up ? { label: `Upgrade to ${up.name} (${up.price}/month)`, href: \"/billing\" } : null\n  const topUp = { label: \"Top up credits\", href: \"/billing#top-up\" }",
      "studio-billing-usage.ts:077-hunk-4"
    ],
    [
      "/** Flag on and a billing refusal code: tell the Builder (a window event; nothing else). Returns whether it announced. */\nexport function announceQuotaRefusal(code: unknown): boolean {\n  if (!isStudioQuotaScreensOn()) {\n    if ((!isStudioBuildQuotaStrictOn() && !isStudioServerTurnReceiptsOn() && !isStudioInviteOnlyAccessOn()) || !refusalKind(code) || typeof window === \"undefined\") return false\n    window.dispatchEvent(new CustomEvent(QUOTA_REFUSAL_EVENT, { detail: { code } }))\n    return true\n  }",
      "/** Flag on and a billing refusal code: tell the Builder (a window event; nothing else). Returns whether it announced. */\nexport function announceQuotaRefusal(code: unknown): boolean {\n  if (!isStudioQuotaScreensOn()) {\n    if ((!isStudioBuildQuotaStrictOn() && !isStudioServerTurnReceiptsOn()) || !refusalKind(code) || typeof window === \"undefined\") return false\n    window.dispatchEvent(new CustomEvent(QUOTA_REFUSAL_EVENT, { detail: { code } }))\n    return true\n  }",
      "studio-billing-usage.ts:077-hunk-5"
    ]
  ],
  "lib/studio-blocked-send.ts": [
    [
      "export function quotaBlockedSendNotice(input: QuotaBlockedSendInput, source: BlockedSendSource = 'typed'): BlockedSendNoticeContent {\n  const w = wording(source)\n  const noAllowance = typeof input.caps?.monthlyCents === 'number' && input.caps.monthlyCents <= 0\n  const inviteOnly = (() => {\n    try { return process.env.NEXT_PUBLIC_STUDIO_INVITE_ONLY_ACCESS_ENABLED === 'true' } catch { return false }\n  })()\n  return noAllowance\n    ? {\n        kind: 'no_allowance',\n        title: w.title,\n        text: inviteOnly\n          ? `This account's plan includes no build quota, so ${w.notSent}. ${w.kept}`\n          : `This account's plan includes no build quota, so ${w.notSent}. ${w.kept} Add reserve credits to build.`,\n      }\n    : {\n        kind: 'quota',\n        title: w.title,\n        text: inviteOnly\n          ? `This account has no build quota left on its plan, so ${w.notSent}. ${w.kept} Your ${input.which} budget resets ${input.resetLabel}.`\n          : `This account has no build quota left on its plan, so ${w.notSent}. ${w.kept} Your ${input.which} budget resets ${input.resetLabel}; reserve credits keep you building now.`,\n      }\n}",
      "export function quotaBlockedSendNotice(input: QuotaBlockedSendInput, source: BlockedSendSource = 'typed'): BlockedSendNoticeContent {\n  const w = wording(source)\n  const noAllowance = typeof input.caps?.monthlyCents === 'number' && input.caps.monthlyCents <= 0\n  return noAllowance\n    ? {\n        kind: 'no_allowance',\n        title: w.title,\n        text: `This account's plan includes no build quota, so ${w.notSent}. ${w.kept} Add reserve credits to build.`,\n      }\n    : {\n        kind: 'quota',\n        title: w.title,\n        text: `This account has no build quota left on its plan, so ${w.notSent}. ${w.kept} Your ${input.which} budget resets ${input.resetLabel}; reserve credits keep you building now.`,\n      }\n}",
      "studio-blocked-send.ts:077-hunk-1"
    ]
  ],
  "next.config.mjs": [
    [
      "  productionBrowserSourceMaps: true,\n  // Redirects — preserve inbound links to renamed routes.\n  async redirects() {\n    const baseRedirects = [\n      { source: '/resources', destination: '/learn', permanent: true },\n      { source: '/resources/:slug', destination: '/learn/:slug', permanent: true },\n      { source: '/v3', destination: '/', permanent: false },",
      "  productionBrowserSourceMaps: true,\n  // Redirects — preserve inbound links to renamed routes.\n  async redirects() {\n    return [\n      { source: '/resources', destination: '/learn', permanent: true },\n      { source: '/resources/:slug', destination: '/learn/:slug', permanent: true },\n      { source: '/v3', destination: '/', permanent: false },",
      "next.config.mjs:077-hunk-1"
    ],
    [
      "      { source: '/integrations', destination: '/bring#inout', permanent: false },\n      { source: '/agents', destination: '/experts', permanent: false },\n    ];\n    if (process.env.NEXT_PUBLIC_STUDIO_INVITE_ONLY_ACCESS_ENABLED === 'true') {\n      return [\n        ...baseRedirects,\n        { source: '/compare', destination: '/pricing', permanent: false },\n        { source: '/compare/:path*', destination: '/pricing', permanent: false },\n      ];\n    }\n    return baseRedirects;\n  },\n  // Headers for security\n  async headers() {",
      "      { source: '/integrations', destination: '/bring#inout', permanent: false },\n      { source: '/agents', destination: '/experts', permanent: false },\n    ];\n  },\n  // Headers for security\n  async headers() {",
      "next.config.mjs:077-hunk-2"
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

function replaceExactOnce(text, target, replacement, label) {
  const first = text.indexOf(target)
  assert.notEqual(first, -1, `stripNoCheckout077: expected hunk not found (${label})`)
  const second = text.indexOf(target, first + 1)
  assert.equal(second, -1, `stripNoCheckout077: expected hunk matched more than once (${label})`)
  return text.slice(0, first) + replacement + text.slice(first + target.length)
}

export function stripNoCheckout077(rel, text) {
  if (typeof text !== 'string') return text
  const pairs = NO_CHECKOUT_077_PAIRS[rel]
  if (!pairs) return text
  let out = text
  for (const [after, before, label] of pairs) {
    out = replaceExactOnce(out, after, before, `${rel} :: ${label}`)
  }
  return out
}

export function stripNoCheckout077Later(rel, text) {
  if (typeof text !== 'string') return text
  if (rel === REGISTRY) {
    return text.replace(/^.*import\('\.\/studio-077-no-checkout-strip\.mjs'\).*\/\/ LATER-CHANGE:.*\n/gm, '')
  }
  const pairs = NO_CHECKOUT_077_PAIRS[rel]
  if (!pairs) return text
  let matched = 0
  for (const [after, , label] of pairs) {
    const n = countOccurrences(text, after)
    assert.ok(n <= 1, `stripNoCheckout077Later (${rel} :: ${label}): expected <=1 match, found ${n}`)
    if (n === 1) matched += 1
  }
  if (matched === pairs.length) {
    return stripNoCheckout077(rel, text)
  }
  if (matched === 0) {
    for (const sig of NO_CHECKOUT_077_SIGS[rel] ?? []) {
      assert.equal(
        text.includes(sig),
        false,
        `stripNoCheckout077Later (${rel}): drifted (signature ${JSON.stringify(sig)} present but exact hunks missing)`,
      )
    }
    return text
  }
  assert.equal(
    matched,
    pairs.length,
    `stripNoCheckout077Later (${rel}): partial match (${matched}/${pairs.length} hunks) — refusing to skip`,
  )
  return text
}
stripNoCheckout077Later.stripFirst = true
