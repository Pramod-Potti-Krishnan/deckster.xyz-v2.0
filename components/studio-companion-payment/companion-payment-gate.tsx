"use client"

import React, { useEffect, useState } from 'react'
import {
  STUDIO_COMPANION_PAYMENT_CLIENT_ENABLED,
  formatUsdCents,
  type CompanionPaymentQuote,
} from '@/lib/companion-generation-payment'

export interface CompanionPaymentConfirmResponse {
  generationIntentId: string
  status: 'awaiting_checkout' | 'authorized' | 'refunded'
  generationAuthorized: boolean
  paymentReceiptId: string | null
  checkoutUrl: string | null
  stripeSessionId: string | null
  walletDebitedCents: number
  shortfallCents: number
  quote: CompanionPaymentQuote
}

export interface CompanionPaymentGateProps {
  /** Optional preloaded quote (for deterministic tests or server hydration). */
  initialQuote?: CompanionPaymentQuote | null
  /** Optional deterministic intent id generator (defaults to crypto.randomUUID). */
  generationIntentId?: string
  /** Called once payment is authorized (either wallet_only immediately or after checkout). */
  onAuthorized?: (result: CompanionPaymentConfirmResponse) => void
  /** Optional fetch override for offline testing. */
  fetchImpl?: typeof fetch
}

function makeIntentId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `cg_${crypto.randomUUID().replace(/-/g, '')}`
  }
  return `cg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`
}

export function CompanionPaymentGate({
  initialQuote = null,
  generationIntentId,
  onAuthorized,
  fetchImpl,
}: CompanionPaymentGateProps) {
  const [quote, setQuote] = useState<CompanionPaymentQuote | null>(initialQuote)
  const [loading, setLoading] = useState(!initialQuote)
  const [confirmed, setConfirmed] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<CompanionPaymentConfirmResponse | null>(null)
  const [intentId] = useState(() => generationIntentId ?? makeIntentId())

  useEffect(() => {
    if (!STUDIO_COMPANION_PAYMENT_CLIENT_ENABLED || initialQuote) return
    let cancelled = false
    const doFetch = fetchImpl ?? (typeof window !== 'undefined' ? window.fetch.bind(window) : null)
    if (!doFetch) {
      setLoading(false)
      return
    }
    void doFetch('/api/avatar/companions/payment', {
      method: 'GET',
      credentials: 'same-origin',
    })
      .then(async res => {
        if (!res.ok) throw new Error('Could not load pricing details.')
        const data = (await res.json()) as { quote?: CompanionPaymentQuote }
        if (!cancelled && data.quote) setQuote(data.quote)
      })
      .catch(err => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load pricing details.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [initialQuote, fetchImpl])

  if (!STUDIO_COMPANION_PAYMENT_CLIENT_ENABLED) return null

  const handleConfirm = async () => {
    if (!quote || !confirmed || submitting) return
    const doFetch = fetchImpl ?? (typeof window !== 'undefined' ? window.fetch.bind(window) : null)
    if (!doFetch) return
    setSubmitting(true)
    setError(null)
    try {
      const res = await doFetch('/api/avatar/companions/payment', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'confirm',
          generationIntentId: intentId,
          confirmed: true,
        }),
      })
      const data = (await res.json()) as CompanionPaymentConfirmResponse & { error?: string }
      if (!res.ok) {
        setError(data.error || 'Could not confirm payment.')
        return
      }
      setResult(data)
      if (data.generationAuthorized) {
        onAuthorized?.(data)
      }
    } catch {
      setError('Could not confirm payment. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section
      data-studio-companion-payment-gate="true"
      aria-label="Companion creation cost confirmation"
      className="mx-auto max-w-2xl px-6 pt-4"
    >
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 shadow-sm space-y-4">
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Confirm before creating your companion
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            Nothing is charged until you explicitly confirm below.
          </p>
        </div>

        {loading ? (
          <p className="text-sm text-slate-600 dark:text-slate-300" role="status">
            Checking your credit balance…
          </p>
        ) : quote ? (
          <>
            <dl className="grid grid-cols-2 gap-3 rounded-lg bg-slate-50 dark:bg-slate-800/70 p-3 text-sm">
              <div>
                <dt className="text-xs text-slate-600 dark:text-slate-300">Companion creation</dt>
                <dd className="font-semibold text-slate-900 dark:text-slate-100" data-payment-field="price">
                  {formatUsdCents(quote.priceCents)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-600 dark:text-slate-300">Your credit balance</dt>
                <dd className="font-semibold text-slate-900 dark:text-slate-100" data-payment-field="balance">
                  {formatUsdCents(quote.balanceCents)}
                </dd>
              </div>
              {quote.mode === 'wallet_only' ? (
                <div className="col-span-2 border-t border-slate-200 dark:border-slate-700 pt-2">
                  <dt className="text-xs text-slate-600 dark:text-slate-300">Balance after creation</dt>
                  <dd className="font-semibold text-slate-900 dark:text-slate-100" data-payment-field="remaining">
                    {formatUsdCents(quote.remainingBalanceAfterCents)}
                  </dd>
                </div>
              ) : (
                <div className="col-span-2 border-t border-slate-200 dark:border-slate-700 pt-2 flex items-center justify-between">
                  <span className="text-xs text-slate-600 dark:text-slate-300">
                    Credits applied ({formatUsdCents(quote.creditsToDebitCents)}) + one-off shortfall
                  </span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100" data-payment-field="shortfall">
                    {formatUsdCents(quote.shortfallCents)}
                  </span>
                </div>
              )}
            </dl>

            <label className="flex items-start gap-2.5 text-sm text-slate-800 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                data-payment-confirm-checkbox="true"
                checked={confirmed}
                onChange={e => setConfirmed(e.target.checked)}
                disabled={submitting || Boolean(result?.generationAuthorized)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300"
              />
              <span>
                {quote.mode === 'wallet_only'
                  ? `I confirm spending ${formatUsdCents(quote.priceCents)} from my credits to create this companion.`
                  : `I confirm using ${formatUsdCents(quote.creditsToDebitCents)} in credits and paying the ${formatUsdCents(quote.shortfallCents)} shortfall before creation starts.`}
              </span>
            </label>

            {result?.generationAuthorized ? (
              <div
                role="status"
                data-payment-state="authorized"
                className="rounded-lg border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-2 text-sm text-emerald-900 dark:text-emerald-100"
              >
                Payment confirmed ({result.paymentReceiptId}). You can now create your companion below.
              </div>
            ) : result?.checkoutUrl ? (
              <div
                role="status"
                data-payment-state="awaiting_checkout"
                className="rounded-lg border border-indigo-300 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950/40 px-3 py-2.5 text-sm text-indigo-950 dark:text-indigo-100 flex items-center justify-between gap-3"
              >
                <span>Complete the {formatUsdCents(result.shortfallCents)} shortfall payment to begin.</span>
                <a
                  href={result.checkoutUrl}
                  data-payment-checkout-link="true"
                  className="inline-flex items-center rounded-md bg-slate-900 dark:bg-slate-100 px-3 py-1.5 text-xs font-semibold text-white dark:text-slate-900 whitespace-nowrap"
                >
                  Continue to checkout
                </a>
              </div>
            ) : (
              <button
                type="button"
                data-payment-submit="true"
                disabled={!confirmed || submitting}
                onClick={() => {
                  void handleConfirm()
                }}
                className="inline-flex items-center justify-center rounded-lg bg-slate-900 dark:bg-slate-100 px-4 py-2 text-sm font-semibold text-white dark:text-slate-900 disabled:opacity-45 disabled:cursor-not-allowed"
              >
                {submitting
                  ? 'Confirming…'
                  : quote.mode === 'wallet_only'
                    ? `Use credits (${formatUsdCents(quote.priceCents)})`
                    : `Pay shortfall (${formatUsdCents(quote.shortfallCents)})`}
              </button>
            )}

            <p className="text-xs text-slate-600 dark:text-slate-300" data-payment-refund-assurance="true">
              If creation fails or is cancelled, your credits and any shortfall payment are automatically refunded in full.
            </p>
          </>
        ) : null}

        {error ? (
          <p role="alert" className="text-xs font-medium text-red-700 dark:text-red-300">
            {error}
          </p>
        ) : null}
      </div>
    </section>
  )
}
