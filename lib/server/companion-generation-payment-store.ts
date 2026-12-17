// G-PAY-1 (CA2-258): Server-side payment state machine, idempotent ledger, and pluggable
// wallet/Stripe adapters. Never initiates live Stripe charges in UAT/non-prod.

import Stripe from 'stripe'
import {
  assertSafeStripeKeyForEnvironment,
  computeCompanionPaymentQuote,
  isCompanionPaymentServerEnabled,
  isValidGenerationIntentId,
  LiveStripeKeyRefusedError,
  resolveCompanionGenerationPriceCents,
  stripeCheckoutIdempotencyKey,
  stripeRefundIdempotencyKey,
  walletDebitSourceRef,
  walletRefundSourceRef,
  type CompanionPaymentQuote,
} from '@/lib/companion-generation-payment'
import { creditWallet, debitWallet, getBalance } from '@/lib/wallet'

export type CompanionPaymentStatus = 'awaiting_checkout' | 'authorized' | 'refunded'
export type CompanionRefundReason = 'generation_failed' | 'user_cancelled'

export interface CompanionPaymentRecord {
  intentId: string
  userId: string
  status: CompanionPaymentStatus
  priceCents: number
  quotedBalanceCents: number
  plannedWalletDebitCents: number
  shortfallCents: number
  walletDebitedCents: number
  walletDebitTxId: string | null
  walletRefundedCents: number
  walletRefundTxId: string | null
  stripeSessionId: string | null
  stripeCheckoutUrl: string | null
  stripePaymentIntentId: string | null
  stripePaidCents: number
  stripeRefundId: string | null
  stripeRefundedCents: number
  generationAuthorized: boolean
  paymentReceiptId: string | null
  refundReason: CompanionRefundReason | null
  processedWebhookEvents: string[]
}

export interface CompanionWalletAdapter {
  getBalance(userId: string): Promise<number>
  debit(params: {
    userId: string
    amountCents: number
    sourceRef: string
    metadata: Record<string, string | number | boolean | null>
  }): Promise<{ transactionId: string; balanceAfterCents: number }>
  credit(params: {
    userId: string
    amountCents: number
    sourceRef: string
    metadata: Record<string, string | number | boolean | null>
  }): Promise<{ transactionId: string; balanceAfterCents: number }>
}

export interface CompanionStripeWebhookEvent {
  id: string
  type: string
  sessionId?: string
  paymentIntentId?: string | null
  paymentStatus?: string | null
  amountTotalCents?: number | null
  currency?: string | null
  metadata?: Record<string, string | undefined>
}

export interface CompanionStripeAdapter {
  createShortfallCheckoutSession(params: {
    userId: string
    generationIntentId: string
    shortfallCents: number
    priceCents: number
    plannedWalletDebitCents: number
    successUrl: string
    cancelUrl: string
    idempotencyKey: string
  }): Promise<{ sessionId: string; url: string }>
  refundPaymentIntent(params: {
    paymentIntentId: string
    amountCents: number
    idempotencyKey: string
    reason: CompanionRefundReason
  }): Promise<{ refundId: string; amountCents: number }>
  verifyWebhookSignature(rawBody: string, signature: string, webhookSecret: string): CompanionStripeWebhookEvent
}

export interface CompanionPaymentLedger {
  get(intentId: string): CompanionPaymentRecord | undefined
  set(record: CompanionPaymentRecord): void
  hasProcessedEvent(eventId: string): boolean
  markProcessedEvent(eventId: string): void
}

/**
 * In-memory payment ledger for dark-build offline verification and unit tests.
 * BLOCKER-3: Durable Postgres persistence / reconstruction (backed by a unique
 * generationIntentId table + processed webhook event table) is REQUIRED before
 * flipping STUDIO_COMPANION_PAYMENT_ENABLED=true on Vercel serverless, where
 * concurrent and cold-started lambdas do not share process memory.
 */
export class InMemoryCompanionPaymentLedger implements CompanionPaymentLedger {
  private readonly records = new Map<string, CompanionPaymentRecord>()
  private readonly events = new Set<string>()

  get(intentId: string): CompanionPaymentRecord | undefined {
    return this.records.get(intentId)
  }

  set(record: CompanionPaymentRecord): void {
    this.records.set(record.intentId, record)
  }

  hasProcessedEvent(eventId: string): boolean {
    return this.events.has(eventId)
  }

  markProcessedEvent(eventId: string): void {
    this.events.add(eventId)
  }
}

export class CompanionPaymentServiceError extends Error {
  readonly status: number
  readonly code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.name = 'CompanionPaymentServiceError'
    this.status = status
    this.code = code
  }
}

export function createLiveWalletAdapter(): CompanionWalletAdapter {
  return {
    getBalance: userId => getBalance(userId),
    debit: ({ userId, amountCents, sourceRef, metadata }) =>
      debitWallet({
        userId,
        amountCents,
        reason: 'token_usage',
        sourceRef,
        metadata,
      }),
    credit: ({ userId, amountCents, sourceRef, metadata }) =>
      creditWallet({
        userId,
        amountCents,
        reason: 'admin_adjust',
        sourceRef,
        metadata,
      }),
  }
}

export function createSafeStripeAdapter(
  env: Readonly<Record<string, string | undefined>> = process.env,
): CompanionStripeAdapter {
  let client: Stripe | null = null
  const getClient = (): Stripe => {
    const key = env.STRIPE_SECRET_KEY
    assertSafeStripeKeyForEnvironment(key, env)
    if (!client) {
      client = new Stripe(key!, {
        apiVersion: '2024-11-20.acacia',
        typescript: true,
      })
    }
    return client
  }

  return {
    async createShortfallCheckoutSession(params) {
      const session = await getClient().checkout.sessions.create(
        {
          mode: 'payment',
          payment_method_types: ['card'],
          line_items: [
            {
              price_data: {
                currency: 'usd',
                product_data: {
                  name: 'Custom Companion Creation (Credit Shortfall)',
                  description: 'One-off shortfall payment to create your private companion',
                },
                unit_amount: params.shortfallCents,
              },
              quantity: 1,
            },
          ],
          metadata: {
            kind: 'companion_generation_shortfall',
            userId: params.userId,
            generationIntentId: params.generationIntentId,
            priceCents: String(params.priceCents),
            plannedWalletDebitCents: String(params.plannedWalletDebitCents),
            shortfallCents: String(params.shortfallCents),
          },
          success_url: params.successUrl,
          cancel_url: params.cancelUrl,
        },
        { idempotencyKey: params.idempotencyKey },
      )
      if (!session.url) {
        throw new CompanionPaymentServiceError(502, 'checkout_url_missing', 'Stripe did not return a checkout URL')
      }
      return { sessionId: session.id, url: session.url }
    },
    async refundPaymentIntent(params) {
      const refund = await getClient().refunds.create(
        {
          payment_intent: params.paymentIntentId,
          amount: params.amountCents,
          reason: params.reason === 'user_cancelled' ? 'requested_by_customer' : undefined,
          metadata: {
            kind: 'companion_generation_refund',
            reason: params.reason,
          },
        },
        { idempotencyKey: params.idempotencyKey },
      )
      return { refundId: refund.id, amountCents: refund.amount ?? params.amountCents }
    },
    verifyWebhookSignature(rawBody, signature, webhookSecret) {
      const event = getClient().webhooks.constructEvent(rawBody, signature, webhookSecret)
      if (event.type === 'checkout.session.completed') {
        const session = event.data.object as Stripe.Checkout.Session
        return {
          id: event.id,
          type: event.type,
          sessionId: session.id,
          paymentIntentId: typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id ?? null,
          paymentStatus: session.payment_status ?? null,
          amountTotalCents: typeof session.amount_total === 'number' ? session.amount_total : null,
          currency: session.currency ?? null,
          metadata: (session.metadata ?? {}) as Record<string, string | undefined>,
        }
      }
      return { id: event.id, type: event.type }
    },
  }
}

export interface CompanionPaymentServiceDeps {
  wallet: CompanionWalletAdapter
  stripe: CompanionStripeAdapter
  ledger: CompanionPaymentLedger
  env?: Readonly<Record<string, string | undefined>>
}

export interface ConfirmPaymentResult {
  generationIntentId: string
  status: CompanionPaymentStatus
  generationAuthorized: boolean
  paymentReceiptId: string | null
  checkoutUrl: string | null
  stripeSessionId: string | null
  walletDebitedCents: number
  shortfallCents: number
  quote: CompanionPaymentQuote
  idempotentReplay: boolean
}

export interface RefundPaymentResult {
  generationIntentId: string
  status: CompanionPaymentStatus
  refunded: boolean
  alreadyRefunded: boolean
  walletRefundedCents: number
  stripeRefundedCents: number
  walletRefundTxId: string | null
  stripeRefundId: string | null
  reason: CompanionRefundReason
}

export interface WebhookPaymentResult {
  received: boolean
  ignored?: boolean
  duplicate?: boolean
  generationIntentId?: string
  status?: CompanionPaymentStatus
  generationAuthorized?: boolean
  paymentReceiptId?: string | null
  walletDebitedCents?: number
  stripePaidCents?: number
}

export function isInsufficientFundsError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false
  return (err as { name?: unknown }).name === 'InsufficientFundsError'
}

export class CompanionGenerationPaymentService {
  private readonly wallet: CompanionWalletAdapter
  private readonly stripe: CompanionStripeAdapter
  private readonly ledger: CompanionPaymentLedger
  private readonly env: Readonly<Record<string, string | undefined>>
  private readonly intentLocks = new Map<string, Promise<unknown>>()

  constructor(deps: CompanionPaymentServiceDeps) {
    this.wallet = deps.wallet
    this.stripe = deps.stripe
    this.ledger = deps.ledger
    this.env = deps.env ?? process.env
  }

  /** Serializes concurrent confirm/webhook/refund calls for the same generationIntentId. */
  private async withIntentLock<T>(intentId: string, fn: () => Promise<T>): Promise<T> {
    const prior = this.intentLocks.get(intentId) ?? Promise.resolve()
    const next = prior.then(() => fn(), () => fn())
    const sentinel = next.then(
      () => undefined,
      () => undefined,
    )
    this.intentLocks.set(intentId, sentinel)
    try {
      return await next
    } finally {
      if (this.intentLocks.get(intentId) === sentinel) {
        this.intentLocks.delete(intentId)
      }
    }
  }

  async getQuote(userId: string): Promise<CompanionPaymentQuote> {
    const priceCents = resolveCompanionGenerationPriceCents(this.env.STUDIO_COMPANION_GENERATION_PRICE_CENTS)
    const balanceCents = await this.wallet.getBalance(userId)
    return computeCompanionPaymentQuote({ priceCents, balanceCents })
  }

  async confirmPayment(input: {
    userId: string
    generationIntentId: string
    confirmed: boolean
    originUrl?: string
  }): Promise<ConfirmPaymentResult> {
    if (input.confirmed !== true) {
      throw new CompanionPaymentServiceError(
        400,
        'confirmation_required',
        'Explicit user confirmation is required before charging credits or starting checkout.',
      )
    }
    if (!isValidGenerationIntentId(input.generationIntentId)) {
      throw new CompanionPaymentServiceError(
        400,
        'invalid_intent_id',
        'generationIntentId must be 8-96 alphanumeric, underscore, or hyphen characters.',
      )
    }

    return this.withIntentLock(input.generationIntentId, async () => {
      const existing = this.ledger.get(input.generationIntentId)
      if (existing) {
        if (existing.userId !== input.userId) {
          throw new CompanionPaymentServiceError(403, 'forbidden_intent', 'Payment intent belongs to another account.')
        }
        const quote = computeCompanionPaymentQuote({
          priceCents: existing.priceCents,
          balanceCents: existing.quotedBalanceCents,
        })
        return {
          generationIntentId: existing.intentId,
          status: existing.status,
          generationAuthorized: existing.generationAuthorized,
          paymentReceiptId: existing.paymentReceiptId,
          checkoutUrl: existing.stripeCheckoutUrl,
          stripeSessionId: existing.stripeSessionId,
          walletDebitedCents: existing.walletDebitedCents,
          shortfallCents: existing.shortfallCents,
          quote,
          idempotentReplay: true,
        }
      }

      const quote = await this.getQuote(input.userId)

      // Case 1: Enough credits — debit wallet ONCE, zero Stripe session, authorize generation immediately.
      if (quote.mode === 'wallet_only') {
        const debit = await this.wallet.debit({
          userId: input.userId,
          amountCents: quote.priceCents,
          sourceRef: walletDebitSourceRef(input.generationIntentId),
          metadata: {
            kind: 'companion_generation',
            generationIntentId: input.generationIntentId,
            priceCents: quote.priceCents,
          },
        })
        const record: CompanionPaymentRecord = {
          intentId: input.generationIntentId,
          userId: input.userId,
          status: 'authorized',
          priceCents: quote.priceCents,
          quotedBalanceCents: quote.balanceCents,
          plannedWalletDebitCents: quote.creditsToDebitCents,
          shortfallCents: 0,
          walletDebitedCents: quote.priceCents,
          walletDebitTxId: debit.transactionId,
          walletRefundedCents: 0,
          walletRefundTxId: null,
          stripeSessionId: null,
          stripeCheckoutUrl: null,
          stripePaymentIntentId: null,
          stripePaidCents: 0,
          stripeRefundId: null,
          stripeRefundedCents: 0,
          generationAuthorized: true,
          paymentReceiptId: `rcpt_${input.generationIntentId}`,
          refundReason: null,
          processedWebhookEvents: [],
        }
        this.ledger.set(record)
        return {
          generationIntentId: record.intentId,
          status: record.status,
          generationAuthorized: true,
          paymentReceiptId: record.paymentReceiptId,
          checkoutUrl: null,
          stripeSessionId: null,
          walletDebitedCents: record.walletDebitedCents,
          shortfallCents: 0,
          quote,
          idempotentReplay: false,
        }
      }

      // Case 2: Shortfall — create one-off Stripe Checkout Session for EXACTLY shortfallCents;
      // do NOT authorize generation and do NOT debit wallet until verified webhook completes.
      const baseUrl = (input.originUrl || this.env.NEXT_PUBLIC_APP_URL || this.env.NEXTAUTH_URL || 'http://localhost:3000').replace(/\/+$/, '')
      const checkout = await this.stripe.createShortfallCheckoutSession({
        userId: input.userId,
        generationIntentId: input.generationIntentId,
        shortfallCents: quote.shortfallCents,
        priceCents: quote.priceCents,
        plannedWalletDebitCents: quote.creditsToDebitCents,
        successUrl: `${baseUrl}/studio/companions/create?payment=success&intent=${encodeURIComponent(input.generationIntentId)}`,
        cancelUrl: `${baseUrl}/studio/companions/create?payment=cancelled&intent=${encodeURIComponent(input.generationIntentId)}`,
        idempotencyKey: stripeCheckoutIdempotencyKey(input.generationIntentId),
      })

      const record: CompanionPaymentRecord = {
        intentId: input.generationIntentId,
        userId: input.userId,
        status: 'awaiting_checkout',
        priceCents: quote.priceCents,
        quotedBalanceCents: quote.balanceCents,
        plannedWalletDebitCents: quote.creditsToDebitCents,
        shortfallCents: quote.shortfallCents,
        walletDebitedCents: 0,
        walletDebitTxId: null,
        walletRefundedCents: 0,
        walletRefundTxId: null,
        stripeSessionId: checkout.sessionId,
        stripeCheckoutUrl: checkout.url,
        stripePaymentIntentId: null,
        stripePaidCents: 0,
        stripeRefundId: null,
        stripeRefundedCents: 0,
        generationAuthorized: false,
        paymentReceiptId: null,
        refundReason: null,
        processedWebhookEvents: [],
      }
      this.ledger.set(record)
      return {
        generationIntentId: record.intentId,
        status: record.status,
        generationAuthorized: false,
        paymentReceiptId: null,
        checkoutUrl: record.stripeCheckoutUrl,
        stripeSessionId: record.stripeSessionId,
        walletDebitedCents: 0,
        shortfallCents: record.shortfallCents,
        quote,
        idempotentReplay: false,
      }
    })
  }

  async handleCheckoutCompletedWebhook(input: {
    rawBody: string
    signature: string | null
    webhookSecret: string | undefined
  }): Promise<WebhookPaymentResult> {
    if (!input.signature || !input.signature.trim()) {
      throw new CompanionPaymentServiceError(400, 'missing_signature', 'Missing stripe-signature header.')
    }
    if (!input.webhookSecret || !input.webhookSecret.trim()) {
      throw new CompanionPaymentServiceError(500, 'webhook_secret_missing', 'Stripe webhook secret is not configured.')
    }

    let event: CompanionStripeWebhookEvent
    try {
      event = this.stripe.verifyWebhookSignature(input.rawBody, input.signature, input.webhookSecret)
    } catch (err) {
      if (err instanceof LiveStripeKeyRefusedError) throw err
      throw new CompanionPaymentServiceError(400, 'invalid_signature', 'Invalid Stripe webhook signature.')
    }

    if (event.type !== 'checkout.session.completed') {
      return { received: true, ignored: true }
    }
    const meta = event.metadata ?? {}
    if (meta.kind !== 'companion_generation_shortfall') {
      return { received: true, ignored: true }
    }
    const intentId = meta.generationIntentId
    if (!isValidGenerationIntentId(intentId)) {
      throw new CompanionPaymentServiceError(400, 'invalid_intent_metadata', 'Invalid generationIntentId in webhook metadata.')
    }

    return this.withIntentLock(intentId, async () => {
      const record = this.ledger.get(intentId)
      if (!record) {
        throw new CompanionPaymentServiceError(404, 'unknown_intent', 'Payment intent not found.')
      }

      if (event.paymentStatus !== 'paid') {
        return { received: true, ignored: true, generationIntentId: record.intentId, status: record.status, generationAuthorized: false }
      }
      if (!record.stripeSessionId || event.sessionId !== record.stripeSessionId ||
          meta.userId !== record.userId || meta.priceCents !== String(record.priceCents) ||
          meta.plannedWalletDebitCents !== String(record.plannedWalletDebitCents) ||
          meta.shortfallCents !== String(record.shortfallCents)) {
        throw new CompanionPaymentServiceError(400, 'checkout_mismatch', 'Checkout does not match the saved generation quote.')
      }
      if (event.amountTotalCents !== record.shortfallCents) {
        throw new CompanionPaymentServiceError(400, 'amount_mismatch', 'Paid shortfall amount does not match quoted shortfall.')
      }
      if (event.currency !== 'usd') {
        throw new CompanionPaymentServiceError(400, 'currency_mismatch', 'Checkout currency does not match the quote.')
      }

      const paymentIntentId = event.paymentIntentId
      if (typeof paymentIntentId !== 'string' || !paymentIntentId.trim() ||
          (record.stripePaymentIntentId && record.stripePaymentIntentId !== paymentIntentId)) {
        throw new CompanionPaymentServiceError(400, 'payment_intent_mismatch', 'Checkout payment does not match the saved generation.')
      }

      // Case 4: Exact-once webhook idempotency — retried webhook event NEVER double-debits or re-authorizes.
      if (this.ledger.hasProcessedEvent(event.id) || record.processedWebhookEvents.includes(event.id) || record.status !== 'awaiting_checkout') {
        return {
          received: true,
          duplicate: true,
          generationIntentId: record.intentId,
          status: record.status,
          generationAuthorized: record.generationAuthorized,
          paymentReceiptId: record.paymentReceiptId,
          walletDebitedCents: record.walletDebitedCents,
          stripePaidCents: record.stripePaidCents,
        }
      }

      let walletDebitTxId: string | null = null
      let walletDebitedCents = 0

      if (record.plannedWalletDebitCents > 0) {
        try {
          const debit = await this.wallet.debit({
            userId: record.userId,
            amountCents: record.plannedWalletDebitCents,
            sourceRef: walletDebitSourceRef(record.intentId),
            metadata: {
              kind: 'companion_generation_partial_wallet',
              generationIntentId: record.intentId,
              shortfallCents: record.shortfallCents,
            },
          })
          walletDebitTxId = debit.transactionId
          walletDebitedCents = record.plannedWalletDebitCents
        } catch {
          // Refund the verified shortfall if the wallet debit can no longer land.
          const refund = await this.stripe.refundPaymentIntent({
            paymentIntentId,
            amountCents: record.shortfallCents,
            idempotencyKey: stripeRefundIdempotencyKey(record.intentId),
            reason: 'generation_failed',
          })
          record.stripePaymentIntentId = paymentIntentId
          record.stripePaidCents = record.shortfallCents
          record.stripeRefundId = refund.refundId
          record.stripeRefundedCents = refund.amountCents
          record.status = 'refunded'
          record.refundReason = 'generation_failed'
          record.generationAuthorized = false
          record.processedWebhookEvents = [...record.processedWebhookEvents, event.id]
          this.ledger.markProcessedEvent(event.id)
          this.ledger.set(record)
          return {
            received: true,
            generationIntentId: record.intentId,
            status: 'refunded',
            generationAuthorized: false,
            paymentReceiptId: null,
            walletDebitedCents: 0,
            stripePaidCents: record.stripePaidCents,
          }
        }
      }

      record.walletDebitedCents = walletDebitedCents
      record.walletDebitTxId = walletDebitTxId
      record.stripePaymentIntentId = paymentIntentId
      record.stripePaidCents = record.shortfallCents
      record.status = 'authorized'
      record.generationAuthorized = true
      record.paymentReceiptId = `rcpt_${record.intentId}`
      record.processedWebhookEvents = [...record.processedWebhookEvents, event.id]
      this.ledger.markProcessedEvent(event.id)
      this.ledger.set(record)

      return {
        received: true,
        duplicate: false,
        generationIntentId: record.intentId,
        status: record.status,
        generationAuthorized: true,
        paymentReceiptId: record.paymentReceiptId,
        walletDebitedCents: record.walletDebitedCents,
        stripePaidCents: record.stripePaidCents,
      }
    })
  }

  async refundGeneration(input: {
    userId: string
    generationIntentId: string
    reason: CompanionRefundReason
  }): Promise<RefundPaymentResult> {
    if (!isValidGenerationIntentId(input.generationIntentId)) {
      throw new CompanionPaymentServiceError(400, 'invalid_intent_id', 'Invalid generationIntentId.')
    }
    if (input.reason !== 'generation_failed' && input.reason !== 'user_cancelled') {
      throw new CompanionPaymentServiceError(400, 'invalid_reason', 'Refund reason must be generation_failed or user_cancelled.')
    }
    return this.withIntentLock(input.generationIntentId, async () => {
      const record = this.ledger.get(input.generationIntentId)
      if (!record) {
        throw new CompanionPaymentServiceError(404, 'unknown_intent', 'Payment intent not found.')
      }
      if (record.userId !== input.userId) {
        throw new CompanionPaymentServiceError(403, 'forbidden_intent', 'Payment intent belongs to another account.')
      }

      // Case 3: Exact-once refund idempotency — 2nd/3rd call is a strict no-op.
      if (record.status === 'refunded') {
        return {
          generationIntentId: record.intentId,
          status: 'refunded',
          refunded: true,
          alreadyRefunded: true,
          walletRefundedCents: record.walletRefundedCents,
          stripeRefundedCents: record.stripeRefundedCents,
          walletRefundTxId: record.walletRefundTxId,
          stripeRefundId: record.stripeRefundId,
          reason: record.refundReason ?? input.reason,
        }
      }

      // Persist wallet refund immediately after wallet.credit() succeeds and BEFORE awaiting
      // Stripe refund so a transient Stripe failure + retry NEVER double-credits the wallet.
      if (record.walletDebitedCents > 0 && !record.walletRefundTxId) {
        const credit = await this.wallet.credit({
          userId: record.userId,
          amountCents: record.walletDebitedCents,
          sourceRef: walletRefundSourceRef(record.intentId),
          metadata: {
            kind: 'companion_generation_refund',
            generationIntentId: record.intentId,
            reason: input.reason,
          },
        })
        record.walletRefundedCents = record.walletDebitedCents
        record.walletRefundTxId = credit.transactionId
        this.ledger.set(record)
      }

      if (record.stripePaidCents > 0 && record.stripePaymentIntentId && !record.stripeRefundId) {
        const refund = await this.stripe.refundPaymentIntent({
          paymentIntentId: record.stripePaymentIntentId,
          amountCents: record.stripePaidCents,
          idempotencyKey: stripeRefundIdempotencyKey(record.intentId),
          reason: input.reason,
        })
        record.stripeRefundedCents = refund.amountCents
        record.stripeRefundId = refund.refundId
        this.ledger.set(record)
      }

      record.status = 'refunded'
      record.generationAuthorized = false
      record.refundReason = input.reason
      this.ledger.set(record)

      return {
        generationIntentId: record.intentId,
        status: 'refunded',
        refunded: true,
        alreadyRefunded: false,
        walletRefundedCents: record.walletRefundedCents,
        stripeRefundedCents: record.stripeRefundedCents,
        walletRefundTxId: record.walletRefundTxId,
        stripeRefundId: record.stripeRefundId,
        reason: input.reason,
      }
    })
  }
}

const defaultLedger = new InMemoryCompanionPaymentLedger()

export function createDefaultCompanionPaymentService(
  env: Readonly<Record<string, string | undefined>> = process.env,
): CompanionGenerationPaymentService {
  return new CompanionGenerationPaymentService({
    wallet: createLiveWalletAdapter(),
    stripe: createSafeStripeAdapter(env),
    ledger: defaultLedger,
    env,
  })
}

export interface CompanionPaymentHttpResult {
  status: number
  body: Record<string, unknown>
}

export interface CompanionPaymentRouteDeps {
  env?: Readonly<Record<string, string | undefined>>
  getUserId: () => Promise<string | null>
  getService?: () => CompanionGenerationPaymentService
}

export async function handleCompanionPaymentGet(
  deps: CompanionPaymentRouteDeps,
): Promise<CompanionPaymentHttpResult> {
  const env = deps.env ?? process.env
  if (!isCompanionPaymentServerEnabled(env.STUDIO_COMPANION_PAYMENT_ENABLED)) {
    return { status: 404, body: { error: 'Not found' } }
  }
  const userId = await deps.getUserId()
  if (!userId) {
    return { status: 401, body: { error: 'Unauthorized' } }
  }
  try {
    const service = deps.getService ? deps.getService() : createDefaultCompanionPaymentService(env)
    const quote = await service.getQuote(userId)
    return { status: 200, body: { quote } }
  } catch (err) {
    if (err instanceof LiveStripeKeyRefusedError) {
      return { status: 503, body: { error: err.message, code: 'live_stripe_key_refused' } }
    }
    if (isInsufficientFundsError(err)) {
      return { status: 409, body: { error: 'insufficient_funds', code: 'insufficient_funds' } }
    }
    if (err instanceof CompanionPaymentServiceError) {
      return { status: err.status, body: { error: err.message, code: err.code } }
    }
    return { status: 500, body: { error: 'Internal server error' } }
  }
}

export async function handleCompanionPaymentPost(
  rawBody: unknown,
  deps: CompanionPaymentRouteDeps & { originUrl?: string },
): Promise<CompanionPaymentHttpResult> {
  const env = deps.env ?? process.env
  if (!isCompanionPaymentServerEnabled(env.STUDIO_COMPANION_PAYMENT_ENABLED)) {
    return { status: 404, body: { error: 'Not found' } }
  }
  const userId = await deps.getUserId()
  if (!userId) {
    return { status: 401, body: { error: 'Unauthorized' } }
  }
  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    return { status: 400, body: { error: 'Invalid JSON request body', code: 'invalid_body' } }
  }
  const body = rawBody as Record<string, unknown>
  const action = typeof body.action === 'string' ? body.action : 'confirm'

  try {
    const service = deps.getService ? deps.getService() : createDefaultCompanionPaymentService(env)
    if (action === 'confirm') {
      const result = await service.confirmPayment({
        userId,
        generationIntentId: String(body.generationIntentId ?? ''),
        confirmed: body.confirmed === true,
        originUrl: deps.originUrl,
      })
      return { status: 200, body: { ...result } }
    }
    if (action === 'refund') {
      const reason = body.reason === 'user_cancelled' ? 'user_cancelled' : body.reason === 'generation_failed' ? 'generation_failed' : ('' as CompanionRefundReason)
      const result = await service.refundGeneration({
        userId,
        generationIntentId: String(body.generationIntentId ?? ''),
        reason,
      })
      return { status: 200, body: { ...result } }
    }
    return { status: 400, body: { error: 'Unsupported action', code: 'unsupported_action' } }
  } catch (err) {
    if (err instanceof LiveStripeKeyRefusedError) {
      return { status: 503, body: { error: err.message, code: 'live_stripe_key_refused' } }
    }
    if (isInsufficientFundsError(err)) {
      return { status: 409, body: { error: 'insufficient_funds', code: 'insufficient_funds' } }
    }
    if (err instanceof CompanionPaymentServiceError) {
      return { status: err.status, body: { error: err.message, code: err.code } }
    }
    return { status: 500, body: { error: 'Internal server error' } }
  }
}

export async function handleCompanionPaymentWebhookPost(
  input: { rawBody: string; signature: string | null },
  deps: { env?: Readonly<Record<string, string | undefined>>; getService?: () => CompanionGenerationPaymentService },
): Promise<CompanionPaymentHttpResult> {
  const env = deps.env ?? process.env
  if (!isCompanionPaymentServerEnabled(env.STUDIO_COMPANION_PAYMENT_ENABLED)) {
    return { status: 404, body: { error: 'Not found' } }
  }
  try {
    const service = deps.getService ? deps.getService() : createDefaultCompanionPaymentService(env)
    const result = await service.handleCheckoutCompletedWebhook({
      rawBody: input.rawBody,
      signature: input.signature,
      webhookSecret: env.STRIPE_COMPANION_WEBHOOK_SECRET || env.STRIPE_WEBHOOK_SECRET,
    })
    return { status: 200, body: { ...result } }
  } catch (err) {
    if (err instanceof LiveStripeKeyRefusedError) {
      return { status: 503, body: { error: err.message, code: 'live_stripe_key_refused' } }
    }
    if (isInsufficientFundsError(err)) {
      return { status: 409, body: { error: 'insufficient_funds', code: 'insufficient_funds' } }
    }
    if (err instanceof CompanionPaymentServiceError) {
      return { status: err.status, body: { error: err.message, code: err.code } }
    }
    return { status: 500, body: { error: 'Internal server error' } }
  }
}
