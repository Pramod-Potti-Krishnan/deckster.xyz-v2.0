"use client"

import { Suspense, useEffect, useState } from "react"
import { useAuth } from "@/hooks/use-auth"
import { useRouter, useSearchParams } from "next/navigation"
import { Button } from "@/components/ui/button"
import { useSubscription } from "@/hooks/use-subscription"
import { ManageSubscriptionButton } from "@/components/billing/ManageSubscriptionButton"
import { UpgradeButton } from "@/components/billing/UpgradeButton"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { CreditCard, Calendar, Crown, Sparkles, Shield, Check, X, AlertCircle, Download, Wallet, Plus, Loader2 } from "lucide-react"
import { useWallet } from "@/hooks/use-wallet"
import { features } from "@/lib/config"
import { requestBqClaimRefresh } from "@/lib/ws-bq-refresh"
import { PRICING_TIERS, TOPUP_PACKS } from "@/lib/marketing/homepage-v2-pricing" // BILLING-F4F6
import { studioBillingPriceLine, studioNextPlan, studioPlanForTier, studioPlanLines, type StudioBillingQuota } from "@/lib/studio-billing"
import {
  formatCreditsWithUnit,
  isStudioInviteOnlyAccessOn,
  isStudioUsagePageOn,
  refusalCopy,
  spendableCreditsView,
  type SpendableQuotaInput,
} from "@/lib/studio-billing-usage"
import { StudioBillingCapacity } from "@/components/billing/studio-billing-capacity"
import "@/components/billing/studio-billing.css"
import "@/components/settings/studio-p2-account.css"

interface Invoice {
  id: string
  date: string
  amount: number
  status: string
  downloadUrl?: string | null
}

interface Usage {
  presentationCount: number
  storageBytes: number
}

// PASS2 ACC-04/12/13/14 (NEXT_PUBLIC_STUDIO_P2_ACCOUNT, default off, Studio shell only): the plan words come from the shared plan list (PRICING_TIERS, the list Landing
// reads with the flag on), the usage card shows the real daily / weekly meters instead of the "Planned" row, and the plan buttons are ink. Off: the page as before.
const STUDIO_P2_ACCOUNT = process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === "true" && process.env.NEXT_PUBLIC_STUDIO_P2_ACCOUNT === "true"

// NEXT_PUBLIC_STUDIO_LAUNCH_WORDING (default off): launched wording instead of promises and developer-speak; off, this file is exactly as before.
const LAUNCH_WORDING = process.env.NEXT_PUBLIC_STUDIO_LAUNCH_WORDING === "true"

function formatBytes(bytes: number): string {
  if (!bytes) return "0 B"
  const units = ["B", "KB", "MB", "GB", "TB"]
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1)
  const value = bytes / Math.pow(1024, i)
  return `${value.toFixed(i === 0 ? 0 : 1)} ${units[i]}`
}

export default function BillingPage() {
  return (
    <Suspense fallback={<div className="py-12 text-center text-sm text-muted-foreground" data-studio-billing-loading={process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === "true" ? "true" : undefined}>Loading…</div>}>
      <BillingPageContent />
    </Suspense>
  )
}

function BillingPageContent() {
  const studioShell = process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === "true"
  const usagePageOn = isStudioUsagePageOn()
  const inviteOnly = isStudioInviteOnlyAccessOn()
  const { user, isLoading } = useAuth()
  const router = useRouter()
  const searchParams = useSearchParams()
  const { subscription, isLoading: isLoadingSubscription, isActive, isPro, canManage } = useSubscription()

  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [usage, setUsage] = useState<Usage | null>(null)
  const [quota, setQuota] = useState<(StudioBillingQuota & SpendableQuotaInput) | null | undefined>(undefined) // ACC-12: undefined while the read is in flight, null when it failed
  const wallet = useWallet()
  const [topUpLoading, setTopUpLoading] = useState<string | null>(null)

  // Back from Stripe after a top-up or a plan checkout: the wallet or tier just
  // changed, so any open builder re-mints its Director token (build-quota claim)
  // now, and once more shortly after because the Stripe webhook can land late.
  const topUpResult = searchParams?.get("topup")
  const checkoutResult = searchParams?.get("success")
  useEffect(() => {
    if (topUpResult === "success") return requestBqClaimRefresh("topup")
    if (checkoutResult === "true") return requestBqClaimRefresh("checkout")
    return undefined
  }, [topUpResult, checkoutResult])

  // Real usage (deck count + storage) for every signed-in user.
  useEffect(() => {
    let cancelled = false
    fetch("/api/account/usage")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled && d) setUsage(d)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

  // ACC-12 / Piece 076: the same quota read the account menu and /usage make (read-only).
  useEffect(() => {
    if (!STUDIO_P2_ACCOUNT && !usagePageOn) return
    let cancelled = false
    const req = usagePageOn ? fetch("/api/usage/quota", { cache: "no-store" }) : fetch("/api/usage/quota")
    req
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled) setQuota(d)
      })
      .catch(() => {
        if (!cancelled) setQuota(null)
      })
    return () => {
      cancelled = true
    }
  }, [usagePageOn])

  const retryQuota = () => {
    setQuota(undefined)
    fetch("/api/usage/quota", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setQuota(d))
      .catch(() => setQuota(null))
  }

  // Real invoice history (from Payment rows) for paying users only.
  useEffect(() => {
    if (!user || user.tier === "free") return
    let cancelled = false
    fetch("/api/billing/invoices")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled && d?.invoices) setInvoices(d.invoices)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [user])

  if (isLoading || isLoadingSubscription) {
    return (
      <div className="py-12 text-center text-sm text-muted-foreground" data-studio-billing-loading={studioShell ? "true" : undefined}>Loading…</div>
    )
  }

  if (!user) {
    router.push("/auth/signin")
    return null
  }

  const handleUpgrade = () => {
    router.push("/pricing")
  }

  // ACC-13/14: the plan for the account's tier from the shared list (null: free, or a tier no plan carries) and the plan after it.
  // UX-06 (honesty, no flag): the plan words always come from the shared plan list (PRICING_TIERS, pricing v2), so Billing never states a plan fact that list does not.
  const plan = studioPlanForTier(PRICING_TIERS, user.tier)
  const nextPlan = studioNextPlan(PRICING_TIERS, plan)
  const creditView = usagePageOn && quota !== undefined ? spendableCreditsView(quota) : null
  const hasActiveSubscription = Boolean(isActive && subscription)
  const canManageSubscription = inviteOnly ? Boolean(canManage && hasActiveSubscription) : false

  const handleTopUp = async (packId: string) => {
    if (inviteOnly) return
    setTopUpLoading(packId)
    try {
      const res = await fetch("/api/stripe/create-topup-session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ packId }),
      })
      const data = await res.json()
      if (data.url) {
        window.location.href = data.url
      }
    } catch {
      console.error("Failed to create top-up session")
    } finally {
      setTopUpLoading(null)
    }
  }

  return (
    <main className="container mx-auto max-w-4xl px-4 py-8" data-studio-billing={studioShell ? "true" : undefined} data-studio-p2-account={STUDIO_P2_ACCOUNT ? "true" : undefined}>
      <div className="mb-8" data-studio-billing-heading={studioShell ? "true" : undefined}>
        <h1 className="text-3xl font-bold mb-2">Billing & Subscription</h1>
        <p className="text-muted-foreground">Manage your subscription and billing information</p>
      </div>

      <div className="grid gap-6" data-studio-billing-grid={studioShell ? "true" : undefined}>
        {/* Current Plan Card */}
        <Card data-studio-billing-card={studioShell ? "plan" : undefined}>
          <CardHeader data-studio-billing-header={studioShell ? "true" : undefined}>
            <CardTitle>Current Plan</CardTitle>
            <CardDescription>Your subscription details</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4" data-studio-billing-body={studioShell ? "true" : undefined}>
            <div className="flex items-center justify-between rounded-lg bg-slate-50 p-4 dark:bg-slate-900" data-studio-billing-plan-summary={studioShell ? "true" : undefined}>
              <div className="flex items-center space-x-4">
                <div
                  data-studio-billing-plan-icon={studioShell ? "true" : undefined}
                  className={`rounded-lg p-3 ${
                    user.tier === "premium"
                      ? "bg-purple-100 dark:bg-purple-900/30"
                      : user.tier === "pro"
                        ? "bg-blue-100 dark:bg-blue-900/30"
                        : "bg-gray-100 dark:bg-gray-800"
                  }`}
                >
                  {user.tier === "premium" ? (
                    <Sparkles className="h-6 w-6 text-purple-700 dark:text-purple-400" />
                  ) : user.tier === "pro" ? (
                    <Crown className="h-6 w-6 text-blue-700 dark:text-blue-400" />
                  ) : (
                    <Shield className="h-6 w-6 text-gray-700 dark:text-gray-400" />
                  )}
                </div>
                <div>
                  <h3 className="text-lg font-semibold">
                    {plan
                      ? `${plan.name} Plan`
                      : user.tier === "premium"
                      ? "Max Plan"
                      : user.tier && user.tier !== "free"
                        ? `${user.tier.charAt(0).toUpperCase() + user.tier.slice(1)} Plan`
                        : "Free Plan"}
                  </h3>
                  <p className="text-sm text-muted-foreground">
                    {inviteOnly
                      ? hasActiveSubscription && subscription
                        ? subscription.billingCycle === "yearly"
                          ? "Billed yearly"
                          : "Billed monthly"
                        : "Access by invitation"
                      : studioBillingPriceLine(PRICING_TIERS, user.tier, subscription?.billingCycle)}
                  </p>
                </div>
              </div>
              <div className="text-right">
                {subscription && (inviteOnly ? isActive : isPro) ? (
                  <>
                    <Badge
                      data-studio-billing-plan-status={studioShell ? subscription.status : undefined}
                      variant="outline"
                      className={
                        subscription.status === "active"
                          ? "text-green-700"
                          : "text-orange-700"
                      }
                    >
                      {subscription.status === "active" ? "Active" : subscription.status}
                    </Badge>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {subscription.cancelAtPeriodEnd
                        ? `Cancels ${new Date(subscription.currentPeriodEnd).toLocaleDateString()}`
                        : `Renews ${new Date(subscription.currentPeriodEnd).toLocaleDateString()}`}
                    </p>
                  </>
                ) : !inviteOnly && user.tier === "free" ? (
                  <UpgradeButton
                    priceId={process.env.NEXT_PUBLIC_STRIPE_PRO_MONTHLY_PRICE_ID!}
                    billingCycle="monthly"
                    label="Upgrade Now"
                  />
                ) : null}
              </div>
            </div>

            {/* Plan Features */}
            {!inviteOnly && (
              <div className="space-y-2">
                <h4 className="text-sm font-medium">Included in your plan:</h4>
                <div className="grid gap-2" data-studio-billing-features={studioShell ? "true" : undefined}>
                  {plan ? (
                    studioPlanLines(plan).map((line) =>
                      line.lead ? (
                        <p key={line.text} data-studio-billing-feature-lead="true" className="text-sm text-muted-foreground">{line.text}</p>
                      ) : (
                        <Feature key={line.text} included text={line.text} />
                      ),
                    )
                  ) : (
                    <p data-studio-billing-free-plan="true" className="text-sm text-muted-foreground">
                      No paid plan yet. The plans and what each includes are on the{" "}
                      <a href="/pricing" className="underline underline-offset-2">pricing page</a>.
                    </p>
                  )}
                </div>
              </div>
            )}

            {(inviteOnly ? canManageSubscription : isPro && subscription) && (
              <div className="flex gap-2 pt-2" data-studio-billing-plan-actions={studioShell ? "true" : undefined}>
                <ManageSubscriptionButton />
                {!inviteOnly && user.tier === "pro" && nextPlan && (
                  <Button variant="outline" onClick={handleUpgrade}>
                    {`Upgrade to ${nextPlan.name}`}
                  </Button>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Credit Balance Card */}
        {features.couponAuthEnabled && (
          <Card data-studio-billing-card={studioShell ? "wallet" : undefined}>
            <CardHeader data-studio-billing-header={studioShell ? "true" : undefined}>
              <CardTitle className="flex items-center gap-2">
                <Wallet className="h-5 w-5" />
                Credit Balance
              </CardTitle>
              <CardDescription>Your available credits for AI generation</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4" data-studio-billing-body={studioShell ? "true" : undefined}>
              {searchParams?.get("topup") === "success" && (
                <Alert className="border-green-200 bg-green-50 dark:border-green-900/50 dark:bg-green-950/30">
                  <Check className="h-4 w-4 text-green-600" />
                  <AlertDescription className="text-green-900 dark:text-green-300">
                    Top-up successful! Your credits have been added.
                  </AlertDescription>
                </Alert>
              )}

              <div className="flex items-center justify-between rounded-lg bg-gradient-to-r from-purple-50 to-blue-50 dark:from-purple-950/30 dark:to-blue-950/30 p-4" data-studio-billing-balance={studioShell ? "true" : undefined}>
                {usagePageOn ? (
                  quota === undefined ? (
                    <div>
                      <p className="text-sm text-muted-foreground">Top-up credits</p>
                      <p className="text-3xl font-bold">…</p>
                    </div>
                  ) : !creditView ? (
                    <div className="flex w-full items-center justify-between gap-2" role="status" data-testid="billing-balance-unavailable">
                      <p className="text-sm font-medium">Usage unavailable</p>
                      <button
                        type="button"
                        onClick={retryQuota}
                        className="rounded-md border px-2.5 py-1 text-xs font-medium hover:bg-accent"
                      >
                        Retry
                      </button>
                    </div>
                  ) : (
                    <div className="w-full space-y-2">
                      <div>
                        <p className="text-sm text-muted-foreground">Top-up credits</p>
                        <p className="text-3xl font-bold" data-testid="billing-wallet-credits">
                          {formatCreditsWithUnit(creditView.walletCents)}
                        </p>
                      </div>
                      {creditView.hasAllowanceCap && (
                        <div className="flex items-center justify-between text-sm text-muted-foreground">
                          <span>Plan credits left</span>
                          <span className="font-medium text-foreground" data-testid="billing-plan-credits">
                            {formatCreditsWithUnit(creditView.allowanceRemainingCents)}
                          </span>
                        </div>
                      )}
                      {creditView.hasAllowanceCap && creditView.resetLabel && (
                        <p className="text-xs text-muted-foreground">{creditView.resetLabel}</p>
                      )}
                    </div>
                  )
                ) : (
                  <div>
                    <p className="text-sm text-muted-foreground">Available Balance</p>
                    <p className="text-3xl font-bold">
                      {wallet.isLoading ? "…" : `$${(wallet.balanceCents / 100).toFixed(2)}`}
                    </p>
                  </div>
                )}
              </div>

              {!inviteOnly && (
                <div>
                  <h4 className="text-sm font-medium mb-2">Add Credits</h4>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2" data-studio-billing-packs={studioShell ? "true" : undefined}>
                    {TOPUP_PACKS.map((pack) => ( // BILLING-F4F6
                      <Button
                        key={pack.id}
                        variant="outline"
                        className="h-auto py-3 flex flex-col gap-1"
                        onClick={() => handleTopUp(pack.id)}
                        disabled={topUpLoading !== null}
                      >
                        {topUpLoading === pack.id ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <>
                            <Plus className="h-4 w-4" />
                            <span className="font-semibold">{pack.label}</span>
                          </>
                        )}
                      </Button>
                    ))}
                  </div>
                </div>
              )}

              {!wallet.isLoading && wallet.transactions.length > 0 && (
                <div>
                  <h4 className="text-sm font-medium mb-2">Recent Transactions</h4>
                  <div className="space-y-2" data-studio-billing-transactions={studioShell ? "true" : undefined}>
                    {wallet.transactions.slice(0, 5).map((txn) => (
                      <div
                        key={txn.id}
                        className="flex items-center justify-between text-sm py-1.5 border-b last:border-0"
                      >
                        <div>
                          <span className="capitalize">
                            {txn.reason.replace(/_/g, " ")}
                          </span>
                          <span className="text-xs text-muted-foreground ml-2">
                            {new Date(txn.createdAt).toLocaleDateString()}
                          </span>
                        </div>
                        {usagePageOn ? (
                          <span
                            className={
                              txn.type === "credit"
                                ? "text-green-600 font-medium"
                                : "text-red-600 font-medium"
                            }
                          >
                            {txn.type === "credit" ? "+" : "-"}{formatCreditsWithUnit(txn.amountCents)}
                          </span>
                        ) : (
                          <span
                            className={
                              txn.type === "credit"
                                ? "text-green-600 font-medium"
                                : "text-red-600 font-medium"
                            }
                          >
                            {txn.type === "credit" ? "+" : "-"}${(txn.amountCents / 100).toFixed(2)}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {/* Payment Method Card */}
        {(inviteOnly ? canManageSubscription : user.tier !== "free") && (
          <Card data-studio-billing-card={studioShell ? "payment" : undefined}>
            <CardHeader data-studio-billing-header={studioShell ? "true" : undefined}>
              <CardTitle>Payment Method</CardTitle>
              <CardDescription>Manage your payment information</CardDescription>
            </CardHeader>
            <CardContent data-studio-billing-body={studioShell ? "true" : undefined}>
              <div className="flex items-center justify-between rounded-lg border p-4" data-studio-billing-payment-row={studioShell ? "true" : undefined}>
                <div className="flex items-center gap-3">
                  <CreditCard className="h-5 w-5 text-muted-foreground" />
                  <div>
                    <p className="font-medium">Managed via Stripe</p>
                    <p className="text-sm text-muted-foreground">
                      View and update your payment method in the customer portal
                    </p>
                  </div>
                </div>
                <ManageSubscriptionButton />
              </div>
            </CardContent>
          </Card>
        )}

        {/* Invoice History */}
        {user.tier !== "free" && (
          <Card data-studio-billing-card={studioShell ? "invoices" : undefined}>
            <CardHeader data-studio-billing-header={studioShell ? "true" : undefined}>
              <CardTitle id={studioShell ? "billing-invoice-heading" : undefined}>Invoice History</CardTitle>
              <CardDescription>Download your past invoices</CardDescription>
            </CardHeader>
            <CardContent data-studio-billing-body={studioShell ? "true" : undefined}>
              {invoices.length === 0 ? (
                <div className="flex flex-col items-center gap-2 py-8 text-center" data-studio-billing-invoice-empty={studioShell ? "true" : undefined}>
                  <Calendar className="h-8 w-8 text-muted-foreground" />
                  <p className="text-sm text-muted-foreground">
                    No invoices yet. Your invoices will appear here after your first
                    billing cycle.
                  </p>
                  {(!inviteOnly || canManageSubscription) && (
                    <p className="text-xs text-muted-foreground">
                      You can also view invoices in the Stripe customer portal.
                    </p>
                  )}
                </div>
              ) : (
                <div className="space-y-2" data-studio-billing-invoices={studioShell ? "true" : undefined} role={studioShell ? "list" : undefined} aria-labelledby={studioShell ? "billing-invoice-heading" : undefined}>
                  {invoices.map((invoice) => (
                    <div
                      key={invoice.id}
                      className="flex items-center justify-between rounded-lg p-3 hover:bg-slate-50 dark:hover:bg-slate-900"
                      data-studio-billing-invoice={studioShell ? "true" : undefined}
                      role={studioShell ? "listitem" : undefined}
                    >
                      <div className="flex items-center gap-3">
                        <Calendar className="h-4 w-4 text-muted-foreground" />
                        <div>
                          <p className="text-sm font-medium">
                            {new Date(invoice.date).toLocaleDateString("en-US", {
                              month: "long",
                              day: "numeric",
                              year: "numeric",
                            })}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            ${invoice.amount.toFixed(2)}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge variant="outline" className="text-xs text-green-700" data-studio-billing-invoice-status={studioShell ? "true" : undefined}>
                          {invoice.status}
                        </Badge>
                        {invoice.downloadUrl && (
                          <Button variant="ghost" size="sm" asChild>
                            <a
                              href={invoice.downloadUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label="Download invoice"
                            >
                              <Download className="h-4 w-4" />
                            </a>
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {/* Usage Statistics */}
        <Card data-studio-billing-card={studioShell ? "usage" : undefined}>
          <CardHeader data-studio-billing-header={studioShell ? "true" : undefined}>
            <CardTitle>Usage</CardTitle>
            <CardDescription>Your usage this billing period</CardDescription>
            {usagePageOn && (
              <a href="/usage" data-testid="billing-usage-link" className="text-sm underline underline-offset-2">
                View usage
              </a>
            )}
          </CardHeader>
          <CardContent data-studio-billing-body={studioShell ? "true" : undefined}>
            <div className="space-y-4" data-studio-billing-usage={studioShell ? "true" : undefined}>
              <div>
                <div className="mb-1 flex justify-between text-sm">
                  <span>Presentations</span>
                  <span className="font-medium">
                    {usagePageOn
                      ? usage
                        ? `${usage.presentationCount}`
                        : "…"
                      : usage
                        ? user.tier === "free"
                          ? `${usage.presentationCount} / 3`
                          : `${usage.presentationCount} / Unlimited`
                        : "…"}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">
                  View your presentations on the{" "}
                  <a href="/dashboard" className="underline underline-offset-2">
                    Dashboard
                  </a>
                </p>
              </div>

              {usagePageOn ? (
                <div className="space-y-2" data-testid="billing-credits-summary">
                  {quota === undefined ? (
                    <p className="text-sm text-muted-foreground">…</p>
                  ) : !creditView ? (
                    <div className="flex items-center justify-between gap-2 text-sm" role="status" data-testid="billing-usage-unavailable">
                      <span>Usage unavailable</span>
                      <button
                        type="button"
                        onClick={retryQuota}
                        className="rounded-md border px-2.5 py-1 text-xs font-medium hover:bg-accent"
                      >
                        Retry
                      </button>
                    </div>
                  ) : (
                    <>
                      {creditView.hasAllowanceCap && (
                        <div>
                          <div className="mb-1 flex justify-between text-sm">
                            <span>Plan credits left</span>
                            <span className="font-medium">
                              {formatCreditsWithUnit(creditView.allowanceRemainingCents)}
                            </span>
                          </div>
                          <div
                            className="h-2 rounded bg-muted overflow-hidden"
                            role="progressbar"
                            aria-label="Plan credits left"
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-valuenow={Math.round((creditView.allowanceRemainingFraction ?? 0) * 100)}
                          >
                            <div
                              className="h-full bg-primary"
                              style={{ width: `${Math.round((creditView.allowanceRemainingFraction ?? 0) * 100)}%` }}
                            />
                          </div>
                          {creditView.resetLabel && (
                            <p className="mt-1 text-xs text-muted-foreground">{creditView.resetLabel}</p>
                          )}
                        </div>
                      )}
                      <div className="flex justify-between text-sm">
                        <span>Top-up credits</span>
                        <span className="font-medium">{formatCreditsWithUnit(creditView.walletCents)}</span>
                      </div>
                      {creditView.blocked && creditView.refusalKind && (
                        <p className="text-xs text-destructive" data-refusal-reason={creditView.refusalReason ?? undefined}>
                          {refusalCopy(creditView.refusalKind, creditView.tier).title}
                        </p>
                      )}
                    </>
                  )}
                </div>
              ) : STUDIO_P2_ACCOUNT ? (
                <StudioBillingCapacity quota={quota} />
              ) : LAUNCH_WORDING ? null : (
                <div className="flex justify-between text-sm">
                  <span>AI Agent Interactions</span>
                  <Badge variant="outline" className="text-muted-foreground text-xs">
                    Planned
                  </Badge>
                </div>
              )}

              <div className="flex justify-between text-sm">
                <span>Storage Used</span>
                <span className="font-medium">
                  {usage ? formatBytes(usage.storageBytes) : "…"}
                </span>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Upgrade CTA for Free Users */}
        {!inviteOnly && user.tier === "free" && (
          <Alert className="border-purple-200 bg-purple-50 dark:border-purple-900/50 dark:bg-purple-950/30" data-studio-billing-upgrade={studioShell ? "true" : undefined}>
            <AlertCircle className="h-4 w-4 text-purple-600" />
            <AlertDescription className="flex items-center justify-between">
              <div>
                <p className="font-medium text-purple-900 dark:text-purple-300">
                  Unlock all features
                </p>
                <p className="mt-1 text-sm text-purple-700 dark:text-purple-400">
                  Compare the plans and what each includes on the pricing page
                </p>
              </div>
              <Button className="ml-4" onClick={handleUpgrade}>
                View Plans
              </Button>
            </AlertDescription>
          </Alert>
        )}
      </div>
    </main>
  )
}

function Feature({ included, text }: { included?: boolean; text: string }) {
  return (
    <div
      className={`flex items-center gap-2 text-sm ${!included ? "text-muted-foreground" : ""}`}
    >
      {included ? (
        <Check className="h-4 w-4 text-green-600" />
      ) : (
        <X className="h-4 w-4" />
      )}
      <span>{text}</span>
    </div>
  )
}
