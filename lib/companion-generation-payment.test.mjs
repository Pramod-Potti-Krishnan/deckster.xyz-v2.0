// Offline end-to-end proof + mutation suite for G-PAY-1 (CA2-258) Own-Companion Generation Payment Gate.
// Plain node, $0.00 spent, ZERO real Stripe API calls, ZERO network, ZERO disk mutations.

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import React from 'react'
import * as jsxRuntime from 'react/jsx-runtime'
import { renderToStaticMarkup } from 'react-dom/server'
import ts from 'typescript'

import {
  STUDIO_G_PAY_1_BASE_COMMIT,
  STUDIO_G_PAY_1_ENV_BLOCK,
  STUDIO_G_PAY_1_REGISTRY_LINES,
  STUDIO_G_PAY_1_SCOPE_FILES,
  stripStudioGPay1,
} from '../scripts/studio-g-pay-1-strip.mjs'
import {
  LATER_CHANGE_FILES,
  LATER_ENV_BLOCKS,
  LATER_STRIPS,
  stripLaterChanges,
} from '../scripts/studio-later-changes.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8')
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 })
const plain = v => JSON.parse(JSON.stringify(v))

function compileTs(source, fileName) {
  const out = ts.transpileModule(source, {
    fileName,
    reportDiagnostics: true,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
      isolatedModules: true,
    },
  })
  const errors = (out.diagnostics ?? []).filter(d => d.category === ts.DiagnosticCategory.Error)
  assert.equal(errors.length, 0, `${fileName} transpile errors: ${errors.map(e => e.messageText).join('; ')}`)
  return out.outputText
}

function makeHost({ env = {}, stubs = {}, over = {} } = {}) {
  const cache = new Map()
  const resolveFile = (from, spec) => {
    const base = spec.startsWith('@/') ? path.join(root, spec.slice(2)) : path.resolve(path.dirname(from), spec)
    for (const c of [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts')]) {
      if (fs.existsSync(c) && fs.statSync(c).isFile()) return c
    }
    throw new Error(`Cannot resolve ${spec} from ${path.relative(root, from)}`)
  }
  const defaultStubs = {
    react: React,
    'react/jsx-runtime': jsxRuntime,
    stripe: { __esModule: true, default: class FakeStripe {} },
    '@/lib/wallet': {
      getBalance: async () => 0,
      debitWallet: async () => ({ balanceAfterCents: 0, transactionId: 'tx_noop' }),
      creditWallet: async () => ({ balanceAfterCents: 0, transactionId: 'tx_noop' }),
    },
    ...stubs,
  }
  const load = abs => {
    if (cache.has(abs)) return cache.get(abs).exports
    const mod = { exports: {} }
    cache.set(abs, mod)
    const rel = path.relative(root, abs)
    const src = rel in over ? over[rel] : fs.readFileSync(abs, 'utf8')
    const req = spec => {
      if (spec in defaultStubs) return defaultStubs[spec]
      if (spec.startsWith('@/') || spec.startsWith('.')) return load(resolveFile(abs, spec))
      throw new Error(`Unexpected external import ${spec} in ${rel}`)
    }
    const sandbox = {
      module: mod,
      exports: mod.exports,
      require: req,
      process: { env: { ...env } },
      Math, Number, String, Object, Array, Set, Map, Date, RegExp, Error, JSON, Promise,
      encodeURIComponent, decodeURIComponent, console,
    }
    sandbox.globalThis = sandbox
    vm.runInNewContext(compileTs(src, rel), sandbox, { filename: rel })
    return mod.exports
  }
  return { load: rel => load(path.join(root, rel)) }
}

function createMockAdapters(initialBalances = { 'user-1': 1200 }) {
  const balances = new Map(Object.entries(initialBalances))
  const seenSourceRefs = new Map()
  const walletDebits = []
  const walletCredits = []
  const checkoutSessions = []
  const stripeRefunds = []
  let txSeq = 0

  const wallet = {
    async getBalance(userId) {
      return balances.get(userId) ?? 0
    },
    async debit({ userId, amountCents, sourceRef }) {
      if (seenSourceRefs.has(sourceRef)) {
        return seenSourceRefs.get(sourceRef)
      }
      const cur = balances.get(userId) ?? 0
      if (cur < amountCents) throw new Error('InsufficientFundsError')
      const next = cur - amountCents
      balances.set(userId, next)
      const res = { transactionId: `wtx_d_${++txSeq}`, balanceAfterCents: next }
      seenSourceRefs.set(sourceRef, res)
      walletDebits.push({ userId, amountCents, sourceRef, ...res })
      return res
    },
    async credit({ userId, amountCents, sourceRef }) {
      if (seenSourceRefs.has(sourceRef)) {
        return seenSourceRefs.get(sourceRef)
      }
      const cur = balances.get(userId) ?? 0
      const next = cur + amountCents
      balances.set(userId, next)
      const res = { transactionId: `wtx_c_${++txSeq}`, balanceAfterCents: next }
      seenSourceRefs.set(sourceRef, res)
      walletCredits.push({ userId, amountCents, sourceRef, ...res })
      return res
    },
  }

  const stripe = {
    async createShortfallCheckoutSession(params) {
      const sessionId = `cs_test_${checkoutSessions.length + 1}`
      const url = `https://checkout.stripe.test/pay/${sessionId}`
      checkoutSessions.push({ ...params, sessionId, url })
      return { sessionId, url }
    },
    async refundPaymentIntent(params) {
      const refundId = `re_test_${stripeRefunds.length + 1}`
      stripeRefunds.push({ ...params, refundId })
      return { refundId, amountCents: params.amountCents }
    },
    verifyWebhookSignature(rawBody, signature, webhookSecret) {
      if (!signature || signature !== `t=1,v1=valid:${webhookSecret}`) {
        throw new Error('Bad signature')
      }
      return JSON.parse(rawBody)
    },
  }

  return { balances, wallet, stripe, walletDebits, walletCredits, checkoutSessions, stripeRefunds }
}

async function runPureLibSuite(over = {}) {
  for (const [val, want] of [[undefined, false], ['', false], ['false', false], ['1', false], ['TRUE', false], ['true', true]]) {
    const env = val === undefined ? {} : {
      NEXT_PUBLIC_STUDIO_COMPANION_PAYMENT_ENABLED: val,
      STUDIO_COMPANION_PAYMENT_ENABLED: val,
    }
    const mod = makeHost({ env, over }).load('lib/companion-generation-payment.ts')
    assert.equal(mod.STUDIO_COMPANION_PAYMENT_CLIENT_ENABLED, want, `client flag ${String(val)}`)
    assert.equal(mod.STUDIO_COMPANION_PAYMENT_SERVER_ENABLED, want, `server flag ${String(val)}`)
  }

  const mod = makeHost({ env: {}, over }).load('lib/companion-generation-payment.ts')
  // Price resolution & integer formatting
  assert.equal(mod.resolveCompanionGenerationPriceCents(undefined), 500)
  assert.equal(mod.resolveCompanionGenerationPriceCents('750'), 750)
  assert.equal(mod.resolveCompanionGenerationPriceCents('-10'), 500)
  assert.equal(mod.resolveCompanionGenerationPriceCents('12.50'), 500)
  assert.equal(mod.formatUsdCents(500), '$5.00')
  assert.equal(mod.formatUsdCents(275), '$2.75')
  assert.equal(mod.formatUsdCents(5), '$0.05')
  assert.equal(mod.formatUsdCents(0), '$0.00')

  // Exact integer quote math
  assert.deepEqual(plain(mod.computeCompanionPaymentQuote({ priceCents: 500, balanceCents: 1200 })), {
    priceCents: 500,
    balanceCents: 1200,
    creditsToDebitCents: 500,
    shortfallCents: 0,
    remainingBalanceAfterCents: 700,
    mode: 'wallet_only',
  })
  assert.deepEqual(plain(mod.computeCompanionPaymentQuote({ priceCents: 500, balanceCents: 200 })), {
    priceCents: 500,
    balanceCents: 200,
    creditsToDebitCents: 200,
    shortfallCents: 300,
    remainingBalanceAfterCents: 0,
    mode: 'shortfall_checkout',
  })
  assert.deepEqual(plain(mod.computeCompanionPaymentQuote({ priceCents: 500, balanceCents: 0 })), {
    priceCents: 500,
    balanceCents: 0,
    creditsToDebitCents: 0,
    shortfallCents: 500,
    remainingBalanceAfterCents: 0,
    mode: 'shortfall_checkout',
  })

  // CRITICAL UAT SAFETY GUARD: hard-refuse sk_live_ / pk_live_ / rk_live_ outside prod+allow_live
  for (const liveKey of ['sk_live_abc123456', 'pk_live_abc123456', 'rk_live_abc123456']) {
    assert.throws(
      () => mod.assertSafeStripeKeyForEnvironment(liveKey, { VERCEL_ENV: 'preview' }),
      /Live Stripe keys are refused/,
      `UAT preview refuses ${liveKey}`,
    )
    assert.throws(
      () => mod.assertSafeStripeKeyForEnvironment(liveKey, { VERCEL_ENV: 'production' }),
      /Live Stripe keys are refused/,
      `prod without explicit ALLOW_LIVE still refuses ${liveKey}`,
    )
    assert.doesNotThrow(
      () => mod.assertSafeStripeKeyForEnvironment(liveKey, { VERCEL_ENV: 'production', STUDIO_COMPANION_PAYMENT_ALLOW_LIVE: 'true' }),
      'only non-UAT production + ALLOW_LIVE allows live key',
    )
    // Note A: UAT hostname refuses live Stripe key EVEN when VERCEL_ENV=production + ALLOW_LIVE=true
    for (const uatEnv of [
      { VERCEL_ENV: 'production', STUDIO_COMPANION_PAYMENT_ALLOW_LIVE: 'true', VERCEL_PROJECT_PRODUCTION_URL: 'deckster-xyz-uat.vercel.app' },
      { VERCEL_ENV: 'production', STUDIO_COMPANION_PAYMENT_ALLOW_LIVE: 'true', NEXT_PUBLIC_APP_URL: 'https://uat.deckster.xyz' },
      { VERCEL_ENV: 'production', STUDIO_COMPANION_PAYMENT_ALLOW_LIVE: 'true', VERCEL_URL: 'deckster-UAT-preview.vercel.app' },
    ]) {
      assert.throws(
        () => mod.assertSafeStripeKeyForEnvironment(liveKey, uatEnv),
        /Live Stripe keys are refused/,
        `UAT hostname must refuse ${liveKey} even with VERCEL_ENV=production + ALLOW_LIVE=true`,
      )
    }
  }
  assert.doesNotThrow(
    () => mod.assertSafeStripeKeyForEnvironment('sk_test_mock_only_123', { VERCEL_ENV: 'preview' }),
    'test-mode key permitted on UAT',
  )
}

async function runFourMandatoryCasesAndRoutesSuite(over = {}) {
  const serverEnvOn = {
    STUDIO_COMPANION_PAYMENT_ENABLED: 'true',
    STUDIO_COMPANION_GENERATION_PRICE_CENTS: '500',
    STRIPE_COMPANION_WEBHOOK_SECRET: 'whsec_test_local',
  }
  const storeMod = makeHost({ env: serverEnvOn, over }).load('lib/server/companion-generation-payment-store.ts')

  // 0. Switch OFF -> 404 on GET, POST, and Webhook; Signed-out -> 401 on GET & POST
  {
    const offEnv = { STUDIO_COMPANION_PAYMENT_ENABLED: 'false' }
    assert.equal((await storeMod.handleCompanionPaymentGet({ env: offEnv, getUserId: async () => 'user-1' })).status, 404, 'GET flag OFF -> 404')
    assert.equal((await storeMod.handleCompanionPaymentPost({ action: 'confirm' }, { env: offEnv, getUserId: async () => 'user-1' })).status, 404, 'POST flag OFF -> 404')
    assert.equal((await storeMod.handleCompanionPaymentWebhookPost({ rawBody: '{}', signature: 'x' }, { env: offEnv })).status, 404, 'Webhook flag OFF -> 404')

    assert.equal((await storeMod.handleCompanionPaymentGet({ env: serverEnvOn, getUserId: async () => null })).status, 401, 'GET signed-out -> 401')
    assert.equal((await storeMod.handleCompanionPaymentPost({ action: 'confirm' }, { env: serverEnvOn, getUserId: async () => null })).status, 401, 'POST signed-out -> 401')
  }

  // CASE 1: Enough credits (balance $12.00 >= price $5.00) -> 1 wallet debit ($5.00), 0 Stripe checkout, generationAuthorized: true
  {
    const mocks = createMockAdapters({ 'user-1': 1200 })
    const ledger = new storeMod.InMemoryCompanionPaymentLedger()
    const svc = new storeMod.CompanionGenerationPaymentService({ wallet: mocks.wallet, stripe: mocks.stripe, ledger, env: serverEnvOn })

    // Quote charges $0.00
    const quoteRes = await storeMod.handleCompanionPaymentGet({ env: serverEnvOn, getUserId: async () => 'user-1', getService: () => svc })
    assert.equal(quoteRes.status, 200)
    assert.equal(quoteRes.body.quote.mode, 'wallet_only')
    assert.equal(mocks.walletDebits.length, 0, 'quote must NEVER debit wallet')
    assert.equal(mocks.checkoutSessions.length, 0, 'quote must NEVER call Stripe')

    // Missing explicit confirmation -> 400 (nothing spent!)
    const unconfirmed = await storeMod.handleCompanionPaymentPost(
      { action: 'confirm', generationIntentId: 'intent_case1_ok', confirmed: false },
      { env: serverEnvOn, getUserId: async () => 'user-1', getService: () => svc },
    )
    assert.equal(unconfirmed.status, 400)
    assert.equal(mocks.walletDebits.length, 0, 'unconfirmed POST must NEVER debit wallet')

    // Explicit confirm -> 1 wallet debit of 500c, 0 Stripe sessions, authorized!
    const confirm1 = await storeMod.handleCompanionPaymentPost(
      { action: 'confirm', generationIntentId: 'intent_case1_ok', confirmed: true },
      { env: serverEnvOn, getUserId: async () => 'user-1', getService: () => svc },
    )
    assert.equal(confirm1.status, 200)
    assert.equal(confirm1.body.generationAuthorized, true)
    assert.equal(confirm1.body.walletDebitedCents, 500)
    assert.equal(confirm1.body.shortfallCents, 0)
    assert.equal(confirm1.body.paymentReceiptId, 'rcpt_intent_case1_ok')
    assert.equal(mocks.walletDebits.length, 1, 'Case 1: exactly 1 wallet debit')
    assert.equal(mocks.checkoutSessions.length, 0, 'Case 1: 0 Stripe sessions')
    assert.equal(mocks.balances.get('user-1'), 700, 'Case 1: balance dropped 1200 -> 700')

    // Retried confirm with same intentId -> idempotent replay, ZERO double debit!
    const confirmReplay = await storeMod.handleCompanionPaymentPost(
      { action: 'confirm', generationIntentId: 'intent_case1_ok', confirmed: true },
      { env: serverEnvOn, getUserId: async () => 'user-1', getService: () => svc },
    )
    assert.equal(confirmReplay.status, 200)
    assert.equal(confirmReplay.body.idempotentReplay, true)
    assert.equal(mocks.walletDebits.length, 1, 'Case 1 replay: still exactly 1 wallet debit')
    assert.equal(mocks.balances.get('user-1'), 700)

    // Cross-user access to another user's intent -> 403!
    const crossUser = await storeMod.handleCompanionPaymentPost(
      { action: 'confirm', generationIntentId: 'intent_case1_ok', confirmed: true },
      { env: serverEnvOn, getUserId: async () => 'user-other', getService: () => svc },
    )
    assert.equal(crossUser.status, 403, 'cross-user intent access refused with 403')
  }

  // CASE 2 + CASE 4 + CASE 3: Too few credits (balance $2.00 < price $5.00) ->
  //   Stripe Checkout for exact $3.00 shortfall, NOT authorized yet;
  //   Webhook delivered 3x -> debits remaining $2.00 ONCE and authorizes ONCE;
  //   Refund on generation failure called 3x -> credits $2.00 ONCE and refunds Stripe $3.00 ONCE!
  {
    const mocks = createMockAdapters({ 'user-2': 200 })
    const ledger = new storeMod.InMemoryCompanionPaymentLedger()
    const svc = new storeMod.CompanionGenerationPaymentService({ wallet: mocks.wallet, stripe: mocks.stripe, ledger, env: serverEnvOn })

    const confirm = await storeMod.handleCompanionPaymentPost(
      { action: 'confirm', generationIntentId: 'intent_case2_short', confirmed: true },
      { env: serverEnvOn, getUserId: async () => 'user-2', getService: () => svc, originUrl: 'https://uat.deckster.xyz' },
    )
    assert.equal(confirm.status, 200)
    assert.equal(confirm.body.generationAuthorized, false, 'Case 2: generation MUST NOT start before shortfall paid')
    assert.equal(confirm.body.status, 'awaiting_checkout')
    assert.equal(confirm.body.shortfallCents, 300, 'Case 2: exact shortfall 500 - 200 = 300')
    assert.ok(String(confirm.body.checkoutUrl).startsWith('https://checkout.stripe.test/pay/'))
    assert.equal(mocks.checkoutSessions.length, 1)
    assert.equal(mocks.checkoutSessions[0].shortfallCents, 300)
    assert.equal(mocks.walletDebits.length, 0, 'Case 2: wallet not debited until checkout webhook arrives')
    assert.equal(mocks.balances.get('user-2'), 200)

    const webhookEvent = JSON.stringify({
      id: 'evt_test_shortfall_1',
      type: 'checkout.session.completed',
      sessionId: confirm.body.stripeSessionId,
      paymentIntentId: 'pi_test_shortfall_1',
      paymentStatus: 'paid',
      amountTotalCents: 300,
      currency: 'usd',
      metadata: {
        kind: 'companion_generation_shortfall',
        userId: 'user-2',
        generationIntentId: 'intent_case2_short',
        priceCents: '500',
        plannedWalletDebitCents: '200',
        shortfallCents: '300',
      },
    })

    // Invalid / missing webhook signature -> 400 fail-closed!
    assert.equal((await storeMod.handleCompanionPaymentWebhookPost({ rawBody: webhookEvent, signature: null }, { env: serverEnvOn, getService: () => svc })).status, 400, 'missing signature -> 400')
    assert.equal((await storeMod.handleCompanionPaymentWebhookPost({ rawBody: webhookEvent, signature: 't=1,v1=forged' }, { env: serverEnvOn, getService: () => svc })).status, 400, 'bad signature -> 400')
    assert.equal(mocks.walletDebits.length, 0, 'failed signature must not debit wallet')

    // Valid webhook 1st delivery -> debits remaining 200c ONCE & authorizes generation!
    const validSig = `t=1,v1=valid:${serverEnvOn.STRIPE_COMPANION_WEBHOOK_SECRET}`
    const paidEvent = JSON.parse(webhookEvent)
    const invalidEvents = [
      [{ sessionId: undefined }, 'checkout_mismatch'],
      [{ sessionId: 'cs_fixture_unrelated' }, 'checkout_mismatch'],
      [{ metadata: { ...paidEvent.metadata, userId: 'different-user' } }, 'checkout_mismatch'],
      [{ metadata: { ...paidEvent.metadata, plannedWalletDebitCents: '201' } }, 'checkout_mismatch'],
      [{ amountTotalCents: null }, 'amount_mismatch'],
      [{ amountTotalCents: 299 }, 'amount_mismatch'],
      [{ currency: undefined }, 'currency_mismatch'],
      [{ currency: 'eur' }, 'currency_mismatch'],
      [{ paymentIntentId: '' }, 'payment_intent_mismatch'],
    ]
    for (const [change, code] of invalidEvents) {
      const invalid = await storeMod.handleCompanionPaymentWebhookPost(
        { rawBody: JSON.stringify({ ...paidEvent, ...change }), signature: validSig },
        { env: serverEnvOn, getService: () => svc },
      )
      assert.equal(invalid.status, 400)
      assert.equal(invalid.body.code, code)
      assert.equal(mocks.walletDebits.length, 0)
      assert.equal(mocks.stripeRefunds.length, 0)
      assert.equal(ledger.get('intent_case2_short').generationAuthorized, false)
      assert.equal(ledger.get('intent_case2_short').paymentReceiptId, null)
      assert.equal(ledger.hasProcessedEvent(paidEvent.id), false)
    }

    const wh1 = await storeMod.handleCompanionPaymentWebhookPost({ rawBody: webhookEvent, signature: validSig }, { env: serverEnvOn, getService: () => svc })
    assert.equal(wh1.status, 200)
    assert.equal(wh1.body.duplicate, false)
    assert.equal(wh1.body.generationAuthorized, true, 'Case 2: webhook authorizes generation')
    assert.equal(wh1.body.walletDebitedCents, 200)
    assert.equal(wh1.body.stripePaidCents, 300)
    assert.equal(mocks.walletDebits.length, 1, 'Case 2: wallet debited once for remaining 200c')
    assert.equal(mocks.balances.get('user-2'), 0)

    // Case 4: Retried webhook (2nd & 3rd delivery, same event AND different eventId for same intent) -> ZERO double-debit!
    const wh2 = await storeMod.handleCompanionPaymentWebhookPost({ rawBody: webhookEvent, signature: validSig }, { env: serverEnvOn, getService: () => svc })
    assert.equal(wh2.status, 200)
    assert.equal(wh2.body.duplicate, true)
    const wh3 = await storeMod.handleCompanionPaymentWebhookPost({ rawBody: webhookEvent.replace('evt_test_shortfall_1', 'evt_test_shortfall_dup2'), signature: validSig }, { env: serverEnvOn, getService: () => svc })
    assert.equal(wh3.status, 200)
    assert.equal(wh3.body.duplicate, true)
    assert.equal(mocks.walletDebits.length, 1, 'Case 4: retried webhooks NEVER double-debit')
    assert.equal(mocks.balances.get('user-2'), 0)

    // Case 3: Generation failure -> restores EXACT wallet 200c AND refunds EXACT Stripe 300c ONCE; 2nd & 3rd refund calls are strict no-ops!
    const ref1 = await storeMod.handleCompanionPaymentPost(
      { action: 'refund', generationIntentId: 'intent_case2_short', reason: 'generation_failed' },
      { env: serverEnvOn, getUserId: async () => 'user-2', getService: () => svc },
    )
    assert.equal(ref1.status, 200)
    assert.equal(ref1.body.refunded, true)
    assert.equal(ref1.body.alreadyRefunded, false)
    assert.equal(ref1.body.walletRefundedCents, 200)
    assert.equal(ref1.body.stripeRefundedCents, 300)
    assert.equal(mocks.walletCredits.length, 1, 'Case 3: exactly 1 wallet refund')
    assert.equal(mocks.stripeRefunds.length, 1, 'Case 3: exactly 1 Stripe refund')
    assert.equal(mocks.stripeRefunds[0].amountCents, 300)
    assert.equal(mocks.balances.get('user-2'), 200, 'Case 3: wallet balance restored to exact 200c')

    const ref2 = await storeMod.handleCompanionPaymentPost(
      { action: 'refund', generationIntentId: 'intent_case2_short', reason: 'generation_failed' },
      { env: serverEnvOn, getUserId: async () => 'user-2', getService: () => svc },
    )
    const ref3 = await storeMod.handleCompanionPaymentPost(
      { action: 'refund', generationIntentId: 'intent_case2_short', reason: 'user_cancelled' },
      { env: serverEnvOn, getUserId: async () => 'user-2', getService: () => svc },
    )
    assert.equal(ref2.body.alreadyRefunded, true)
    assert.equal(ref3.body.alreadyRefunded, true)
    assert.equal(mocks.walletCredits.length, 1, 'Case 3 replay: NEVER double-refunds wallet')
    assert.equal(mocks.stripeRefunds.length, 1, 'Case 3 replay: NEVER double-refunds Stripe')
    assert.equal(mocks.balances.get('user-2'), 200)
  }
}

async function runUiComponentSuite(over = {}) {
  // OFF -> renders null (0 markup!)
  const GateOff = makeHost({ env: {}, over }).load('components/studio-companion-payment/companion-payment-gate.tsx').CompanionPaymentGate
  assert.equal(renderToStaticMarkup(React.createElement(GateOff, {
    initialQuote: { priceCents: 500, balanceCents: 1200, creditsToDebitCents: 500, shortfallCents: 0, remainingBalanceAfterCents: 700, mode: 'wallet_only' },
  })), '', 'UI flag OFF renders empty')

  // ON wallet_only -> shows price, balance, "Use credits ($5.00)", disabled before confirm, refund assurance
  const GateOn = makeHost({ env: { NEXT_PUBLIC_STUDIO_COMPANION_PAYMENT_ENABLED: 'true' }, over }).load('components/studio-companion-payment/companion-payment-gate.tsx').CompanionPaymentGate
  const walletHtml = renderToStaticMarkup(React.createElement(GateOn, {
    initialQuote: { priceCents: 500, balanceCents: 1200, creditsToDebitCents: 500, shortfallCents: 0, remainingBalanceAfterCents: 700, mode: 'wallet_only' },
  }))
  assert.ok(walletHtml.includes('Use credits ($5.00)'), 'wallet_only button label')
  assert.ok(walletHtml.includes('$12.00') && walletHtml.includes('$7.00'), 'displays balance & remaining balance')
  assert.ok(walletHtml.includes('disabled=""'), 'confirm button disabled until checkbox explicitly ticked')
  assert.ok(walletHtml.includes('automatically refunded in full'), 'clear refund assurance')

  // ON shortfall_checkout -> shows "Pay shortfall ($3.00)"
  const shortHtml = renderToStaticMarkup(React.createElement(GateOn, {
    initialQuote: { priceCents: 500, balanceCents: 200, creditsToDebitCents: 200, shortfallCents: 300, remainingBalanceAfterCents: 0, mode: 'shortfall_checkout' },
  }))
  assert.ok(shortHtml.includes('Pay shortfall ($3.00)'), 'shortfall button label')
  assert.ok(shortHtml.includes('$2.00') && shortHtml.includes('$3.00'), 'displays applied credits & shortfall')
}

const baseLaterChangesSrc = git('show', `${STUDIO_G_PAY_1_BASE_COMMIT}:scripts/studio-later-changes.mjs`)
const baseStripsStart = baseLaterChangesSrc.indexOf('export const LATER_STRIPS = [')
const baseStripsEnd = baseLaterChangesSrc.indexOf('// one line per later change, above this comment', baseStripsStart)
const BASE_STRIP_COUNT = (baseLaterChangesSrc.slice(baseStripsStart, baseStripsEnd).match(/await import\(/g) ?? []).length

function stripPeersAfter(rel, text) {
  const idx = LATER_STRIPS.indexOf(stripStudioGPay1)
  return idx === -1 ? text : LATER_STRIPS.slice(idx + 1).reduceRight((out, s) => s(rel, out) ?? out, text)
}
function stripPeersBetweenBaseAndSelf(rel, text) {
  const idx = LATER_STRIPS.indexOf(stripStudioGPay1)
  if (idx <= BASE_STRIP_COUNT) return text
  return LATER_STRIPS.slice(BASE_STRIP_COUNT, idx).reduceRight((out, s) => s(rel, out) ?? out, text)
}
function stripAllPeersSinceBase(rel, text) {
  const idx = LATER_STRIPS.indexOf(stripStudioGPay1)
  const peers = LATER_STRIPS.slice(BASE_STRIP_COUNT).filter((_s, offset) => BASE_STRIP_COUNT + offset !== idx)
  return peers.reduceRight((out, s) => s(rel, out) ?? out, text)
}

function runStripAndOwnershipSuite() {
  const base = STUDIO_G_PAY_1_BASE_COMMIT
  assert.equal(base, '106aa70819ba771f628a219508b4b26e410bfbdc')
  assert.ok(LATER_STRIPS.includes(stripStudioGPay1))
  assert.ok(LATER_ENV_BLOCKS.includes(STUDIO_G_PAY_1_ENV_BLOCK))
  assert.equal(STUDIO_G_PAY_1_REGISTRY_LINES.length, 3)

  for (const rel of STUDIO_G_PAY_1_SCOPE_FILES) {
    assert.ok(LATER_CHANGE_FILES.has(rel), `${rel} registered in LATER_CHANGE_FILES`)
    assert.ok(!rel.startsWith('components/studio-avatar-spawn/'), '0 edits to OWNER-F components/studio-avatar-spawn/*')
    assert.ok(!rel.startsWith('components/builder/voice-call/'), '0 overlap with voice-call / PR #702')
    assert.ok(rel !== 'app/api/avatar/companions/route.ts', '0 edits to OWNER-F companions/route.ts')
  }

  for (const modFile of ['app/(app)/studio/companions/create/page.tsx', 'scripts/studio-later-changes.mjs', '.env.example']) {
    const cur = stripPeersAfter(modFile, read(modFile))
    const stripped = stripStudioGPay1(modFile, cur)
    assert.equal(stripStudioGPay1(modFile, stripped), stripped, `${modFile} strip idempotent`)
    assert.equal(
      stripPeersBetweenBaseAndSelf(modFile, stripped),
      stripPeersBetweenBaseAndSelf(modFile, git('show', `${base}:${modFile}`)),
      `${modFile} strip restores base byte-for-byte`,
    )
    assert.equal(stripLaterChanges(modFile, read(modFile)), stripLaterChanges(modFile, git('show', `${base}:${modFile}`)), `${modFile} forward stripLaterChanges parity`)
  }

  for (const untouched of [
    'app/api/avatar/companions/route.ts',
    'components/builder/voice-call/companion-player.tsx',
    'components/builder/voice-call/voice-call-stage.tsx',
    'lib/studio-voice-call-controller.ts',
    'prisma/schema.prisma',
    'package.json',
  ]) {
    assert.equal(stripAllPeersSinceBase(untouched, read(untouched)), stripAllPeersSinceBase(untouched, git('show', `${base}:${untouched}`)), `${untouched} untouched`)
  }
}

let passed = 0
async function check(label, fn) {
  await fn()
  passed++
  console.log(`PASS [${passed}]: ${label}`)
}

await check('1. Pure lib: default-OFF flags, integer-cent quote math, USD formatting, strict UAT live-Stripe-key refusal', () => runPureLibSuite())
await check('2. All 4 mandatory CA2-258 cases + auth/404/signature: Case 1 wallet-only, Case 2 exact shortfall checkout, Case 3 exact-once refund, Case 4 retried webhook/confirm idempotency', () => runFourMandatoryCasesAndRoutesSuite())
await check('3. UXV-2 CompanionPaymentGate UI: flag-OFF empty, wallet_only "Use credits ($5.00)", shortfall "Pay shortfall ($3.00)", explicit confirm required, refund assurance', () => runUiComponentSuite())
await check('4. Stack-safe strip identity, registry registration, and strict OWNER-F / #702 ownership fence', () => runStripAndOwnershipSuite())

async function runConcurrencyAndHardeningSuite(over = {}) {
  const serverEnvOn = {
    STUDIO_COMPANION_PAYMENT_ENABLED: 'true',
    STUDIO_COMPANION_GENERATION_PRICE_CENTS: '500',
    STRIPE_COMPANION_WEBHOOK_SECRET: 'whsec_test_local',
  }
  const host = makeHost({ env: serverEnvOn, over })
  const payMod = host.load('lib/companion-generation-payment.ts')
  const storeMod = host.load('lib/server/companion-generation-payment-store.ts')

  // (a) DEFECT-1: webhook rethrows LiveStripeKeyRefusedError -> HTTP 503 live_stripe_key_refused
  {
    const mocks = createMockAdapters({ 'user-live': 100 })
    const ledger = new storeMod.InMemoryCompanionPaymentLedger()
    const svc = new storeMod.CompanionGenerationPaymentService({
      wallet: mocks.wallet,
      stripe: {
        ...mocks.stripe,
        verifyWebhookSignature() {
          throw new payMod.LiveStripeKeyRefusedError()
        },
      },
      ledger,
      env: serverEnvOn,
    })
    const res = await storeMod.handleCompanionPaymentWebhookPost(
      { rawBody: '{}', signature: 'sig_live_test' },
      { env: serverEnvOn, getService: () => svc },
    )
    assert.equal(res.status, 503, 'webhook LiveStripeKeyRefusedError must return 503 (not 400)')
    assert.equal(res.body.code, 'live_stripe_key_refused')
  }

  // (b1) DEFECT-2: concurrent confirmPayment calls for the same intentId serialize with ZERO double-debit
  {
    let balance = 1200
    let debitCalls = 0
    const slowWallet = {
      async getBalance() {
        await new Promise((r) => setTimeout(r, 15))
        return balance
      },
      async debit({ amountCents }) {
        await new Promise((r) => setTimeout(r, 15))
        debitCalls++
        balance -= amountCents
        return { transactionId: `tx_${debitCalls}`, balanceAfterCents: balance }
      },
      async credit({ amountCents }) {
        balance += amountCents
        return { transactionId: 'tx_credit', balanceAfterCents: balance }
      },
    }
    const mocks = createMockAdapters({ 'user-race': 1200 })
    const ledger = new storeMod.InMemoryCompanionPaymentLedger()
    const svc = new storeMod.CompanionGenerationPaymentService({
      wallet: slowWallet,
      stripe: mocks.stripe,
      ledger,
      env: serverEnvOn,
    })
    const [r1, r2] = await Promise.all([
      svc.confirmPayment({ userId: 'user-race', generationIntentId: 'intent_race_confirm_01', confirmed: true }),
      svc.confirmPayment({ userId: 'user-race', generationIntentId: 'intent_race_confirm_01', confirmed: true }),
    ])
    assert.equal(debitCalls, 1, 'concurrent confirmPayment must debit wallet ONCE')
    assert.equal(balance, 700, 'balance must decrease once by $5.00')
    assert.equal(r1.generationAuthorized, true)
    assert.equal(r2.generationAuthorized, true)
    assert.equal(r1.idempotentReplay || r2.idempotentReplay, true)
  }

  // (b2) DEFECT-2: concurrent webhook deliveries for the same intentId serialize with ZERO double-debit
  {
    let balance = 200
    let debitCalls = 0
    const slowWallet = {
      async getBalance() {
        return balance
      },
      async debit({ amountCents }) {
        await new Promise((r) => setTimeout(r, 20))
        debitCalls++
        balance -= amountCents
        return { transactionId: `tx_wh_${debitCalls}`, balanceAfterCents: balance }
      },
      async credit({ amountCents }) {
        balance += amountCents
        return { transactionId: 'tx_wh_credit', balanceAfterCents: balance }
      },
    }
    const mocks = createMockAdapters({ 'user-wh-race': 200 })
    const ledger = new storeMod.InMemoryCompanionPaymentLedger()
    const svc = new storeMod.CompanionGenerationPaymentService({
      wallet: slowWallet,
      stripe: mocks.stripe,
      ledger,
      env: serverEnvOn,
    })
    const confirm = await svc.confirmPayment({
      userId: 'user-wh-race',
      generationIntentId: 'intent_race_webhook_01',
      confirmed: true,
    })
    assert.equal(confirm.status, 'awaiting_checkout')

    const payload = JSON.stringify({
      id: 'evt_race_01',
      type: 'checkout.session.completed',
      sessionId: confirm.stripeSessionId,
      paymentIntentId: 'pi_test_race_01',
      paymentStatus: 'paid',
      amountTotalCents: 300,
      currency: 'usd',
      metadata: {
        kind: 'companion_generation_shortfall',
        generationIntentId: 'intent_race_webhook_01',
        userId: 'user-wh-race',
        priceCents: '500',
        plannedWalletDebitCents: '200',
        shortfallCents: '300',
      },
    })
    const [w1, w2] = await Promise.all([
      svc.handleCheckoutCompletedWebhook({ rawBody: payload, signature: 't=1,v1=valid:whsec_test_local', webhookSecret: 'whsec_test_local' }),
      svc.handleCheckoutCompletedWebhook({ rawBody: payload, signature: 't=1,v1=valid:whsec_test_local', webhookSecret: 'whsec_test_local' }),
    ])
    assert.equal(debitCalls, 1, 'concurrent webhook must debit wallet ONCE')
    assert.equal(balance, 0)
    assert.equal(w1.duplicate !== w2.duplicate, true, 'exactly one delivery is primary and one is duplicate')
  }

  // (c) DEFECT-2: partial refund failure (wallet.credit succeeds, stripe.refund fails once then succeeds on retry)
  // -> wallet credited ONCE, Stripe refunded ONCE!
  {
    const mocks = createMockAdapters({ 'user-partial-ref': 200 })
    let rawWalletCreditCalls = 0
    const countingWallet = {
      ...mocks.wallet,
      async credit(params) {
        rawWalletCreditCalls++
        return mocks.wallet.credit(params)
      },
    }
    let stripeRefundAttempts = 0
    const flakyStripe = {
      ...mocks.stripe,
      async refundPaymentIntent(params) {
        stripeRefundAttempts++
        if (stripeRefundAttempts === 1) {
          throw new Error('transient_stripe_503')
        }
        return mocks.stripe.refundPaymentIntent(params)
      },
    }
    const ledger = new storeMod.InMemoryCompanionPaymentLedger()
    const svc = new storeMod.CompanionGenerationPaymentService({
      wallet: countingWallet,
      stripe: flakyStripe,
      ledger,
      env: serverEnvOn,
    })
    const confirm = await svc.confirmPayment({
      userId: 'user-partial-ref',
      generationIntentId: 'intent_partial_refund_01',
      confirmed: true,
    })
    await svc.handleCheckoutCompletedWebhook({
      rawBody: JSON.stringify({
        id: 'evt_partial_ref_01',
        type: 'checkout.session.completed',
        sessionId: confirm.stripeSessionId,
        paymentIntentId: 'pi_test_partial_ref_01',
        paymentStatus: 'paid',
        amountTotalCents: 300,
        currency: 'usd',
        metadata: {
          kind: 'companion_generation_shortfall',
          generationIntentId: 'intent_partial_refund_01',
          userId: 'user-partial-ref',
          priceCents: '500',
          plannedWalletDebitCents: '200',
          shortfallCents: '300',
        },
      }),
      signature: 't=1,v1=valid:whsec_test_local',
      webhookSecret: 'whsec_test_local',
    })
    // First refund attempt: wallet credit succeeds, Stripe refund fails transiently
    await assert.rejects(
      () => svc.refundGeneration({
        userId: 'user-partial-ref',
        generationIntentId: 'intent_partial_refund_01',
        reason: 'generation_failed',
      }),
      /transient_stripe_503/,
    )
    assert.equal(rawWalletCreditCalls, 1, 'wallet.credit called once on first attempt')
    assert.equal(mocks.walletCredits.length, 1, 'wallet credit persisted after first attempt')
    assert.equal(mocks.stripeRefunds.length, 0, 'stripe refund did not complete on first attempt')

    // Retry refund: wallet must NOT be credited a 2nd time; Stripe refunds ONCE!
    const retryRes = await svc.refundGeneration({
      userId: 'user-partial-ref',
      generationIntentId: 'intent_partial_refund_01',
      reason: 'generation_failed',
    })
    assert.equal(retryRes.status, 'refunded')
    assert.equal(retryRes.walletRefundedCents, 200)
    assert.equal(retryRes.stripeRefundedCents, 300)
    assert.equal(rawWalletCreditCalls, 1, 'retry MUST NOT invoke wallet.credit a second time')
    assert.equal(mocks.walletCredits.length, 1, 'retry MUST NOT double-credit wallet')
    assert.equal(mocks.stripeRefunds.length, 1, 'retry refunds Stripe exactly once')
    assert.equal(await mocks.wallet.getBalance('user-partial-ref'), 200)
  }

  // (e) Note B: InsufficientFundsError during confirm debit maps to HTTP 409 insufficient_funds
  {
    const mocks = createMockAdapters({ 'user-drop': 600 })
    const raceDropWallet = {
      ...mocks.wallet,
      async debit() {
        const err = new Error('Insufficient wallet balance')
        err.name = 'InsufficientFundsError'
        throw err
      },
    }
    const ledger = new storeMod.InMemoryCompanionPaymentLedger()
    const svc = new storeMod.CompanionGenerationPaymentService({
      wallet: raceDropWallet,
      stripe: mocks.stripe,
      ledger,
      env: serverEnvOn,
    })
    const res = await storeMod.handleCompanionPaymentPost(
      { action: 'confirm', generationIntentId: 'intent_insufficient_409', confirmed: true },
      { env: serverEnvOn, getUserId: async () => 'user-drop', getService: () => svc },
    )
    assert.equal(res.status, 409, 'InsufficientFundsError must map to HTTP 409')
    assert.equal(res.body.error, 'insufficient_funds')
  }
}

await check('5. Hardening: webhook LiveStripeKeyRefusedError -> 503, per-intent concurrency mutex, partial-refund retry safety, InsufficientFundsError -> 409', () => runConcurrencyAndHardeningSuite())

const libSrc = read('lib/companion-generation-payment.ts')
const storeSrc = read('lib/server/companion-generation-payment-store.ts')
const gateSrc = read('components/studio-companion-payment/companion-payment-gate.tsx')
const mutateOnce = (src, from, to, name) => {
  assert.equal(src.split(from).length - 1, 1, `mutant anchor (${name}) must appear once`)
  return src.replace(from, to)
}

const MUTANTS = [
  ['M1: client/server flag defaults ON', () => runPureLibSuite({ 'lib/companion-generation-payment.ts': mutateOnce(libSrc, "export function isCompanionPaymentClientEnabled(\n  raw: unknown = process.env.NEXT_PUBLIC_STUDIO_COMPANION_PAYMENT_ENABLED,\n): boolean {\n  return raw === 'true'\n}", "export function isCompanionPaymentClientEnabled(\n  raw: unknown = process.env.NEXT_PUBLIC_STUDIO_COMPANION_PAYMENT_ENABLED,\n): boolean {\n  return raw !== 'false'\n}", 'M1') })],
  ['M2: UAT accepts sk_live_ key', () => runPureLibSuite({ 'lib/companion-generation-payment.ts': mutateOnce(libSrc, 'if (!liveExplicitlyAllowed) {\n      throw new LiveStripeKeyRefusedError()\n    }', '', 'M2') })],
  ['M3: route does not return 404 when server flag OFF', () => runFourMandatoryCasesAndRoutesSuite({ 'lib/server/companion-generation-payment-store.ts': mutateOnce(storeSrc, "if (!isCompanionPaymentServerEnabled(env.STUDIO_COMPANION_PAYMENT_ENABLED)) {\n    return { status: 404, body: { error: 'Not found' } }\n  }", '', 'M3') })],
  ['M4: route allows signed-out GET (skips 401)', () => runFourMandatoryCasesAndRoutesSuite({ 'lib/server/companion-generation-payment-store.ts': mutateOnce(storeSrc, "const userId = await deps.getUserId()\n  if (!userId) {\n    return { status: 401, body: { error: 'Unauthorized' } }\n  }", "const userId = (await deps.getUserId()) ?? 'anon'", 'M4') })],
  ['M5: confirmPayment allows confirmed: false without explicit confirmation', () => runFourMandatoryCasesAndRoutesSuite({ 'lib/server/companion-generation-payment-store.ts': mutateOnce(storeSrc, 'if (input.confirmed !== true) {', 'if (false) {', 'M5') })],
  ['M6: Case 2 shortfall authorizes generation BEFORE webhook arrives', () => runFourMandatoryCasesAndRoutesSuite({ 'lib/server/companion-generation-payment-store.ts': mutateOnce(storeSrc, '        status: record.status,\n        generationAuthorized: false,\n        paymentReceiptId: null,\n        checkoutUrl: record.stripeCheckoutUrl,', '        status: record.status,\n        generationAuthorized: true,\n        paymentReceiptId: null,\n        checkoutUrl: record.stripeCheckoutUrl,', 'M6') })],
  ['M7: Case 2 charges full priceCents instead of shortfallCents on Stripe checkout', () => runFourMandatoryCasesAndRoutesSuite({ 'lib/server/companion-generation-payment-store.ts': mutateOnce(storeSrc, '        shortfallCents: quote.shortfallCents,\n        priceCents: quote.priceCents,', '        shortfallCents: quote.priceCents,\n        priceCents: quote.priceCents,', 'M7') })],
  ['M8: Case 4 retried webhook skips idempotency check and double-debits', () => runFourMandatoryCasesAndRoutesSuite({ 'lib/server/companion-generation-payment-store.ts': mutateOnce(storeSrc, "if (this.ledger.hasProcessedEvent(event.id) || record.processedWebhookEvents.includes(event.id) || record.status !== 'awaiting_checkout') {", 'if (false) {', 'M8') })],
  ['M9: Case 3 refund skips idempotency check and double-refunds', () => runFourMandatoryCasesAndRoutesSuite({ 'lib/server/companion-generation-payment-store.ts': mutateOnce(storeSrc, "if (record.status === 'refunded') {", 'if (false) {', 'M9') })],
  ['M10: webhook skips Stripe signature verification', () => runFourMandatoryCasesAndRoutesSuite({ 'lib/server/companion-generation-payment-store.ts': mutateOnce(storeSrc, 'event = this.stripe.verifyWebhookSignature(input.rawBody, input.signature, input.webhookSecret)', 'event = JSON.parse(input.rawBody)', 'M10') })],
  ['M11: UI renders payment gate even when client flag OFF', () => runUiComponentSuite({ 'components/studio-companion-payment/companion-payment-gate.tsx': mutateOnce(gateSrc, 'if (!STUDIO_COMPANION_PAYMENT_CLIENT_ENABLED) return null', '', 'M11') })],
  ['M12: UI enables confirm button before checkbox checked', () => runUiComponentSuite({ 'components/studio-companion-payment/companion-payment-gate.tsx': mutateOnce(gateSrc, 'disabled={!confirmed || submitting}', 'disabled={submitting}', 'M12') })],
  ['M13: webhook swallows LiveStripeKeyRefusedError as 400', () => runConcurrencyAndHardeningSuite({ 'lib/server/companion-generation-payment-store.ts': mutateOnce(storeSrc, 'if (err instanceof LiveStripeKeyRefusedError) throw err', '', 'M13') })],
  ['M14: UAT hostname permits live Stripe key with VERCEL_ENV=production + ALLOW_LIVE', () => runPureLibSuite({ 'lib/companion-generation-payment.ts': mutateOnce(libSrc, 'if (isUatEnvironmentUrl(env)) {', 'if (false) {', 'M14') })],
  ['M15: partial refund retry skips !record.walletRefundTxId guard', () => runConcurrencyAndHardeningSuite({ 'lib/server/companion-generation-payment-store.ts': mutateOnce(storeSrc, 'if (record.walletDebitedCents > 0 && !record.walletRefundTxId) {', 'if (record.walletDebitedCents > 0) {', 'M15') })],
  ["M16: checkout session is not matched to the saved quote", () => runFourMandatoryCasesAndRoutesSuite({ 'lib/server/companion-generation-payment-store.ts': mutateOnce(storeSrc, "!record.stripeSessionId || event.sessionId !== record.stripeSessionId ||", "false ||", 'M16') })],
  ["M17: missing or wrong paid amount is accepted", () => runFourMandatoryCasesAndRoutesSuite({ 'lib/server/companion-generation-payment-store.ts': mutateOnce(storeSrc, "if (event.amountTotalCents !== record.shortfallCents) {", "if (false) {", 'M17') })],
  ["M18: wrong checkout currency is accepted", () => runFourMandatoryCasesAndRoutesSuite({ 'lib/server/companion-generation-payment-store.ts': mutateOnce(storeSrc, "if (event.currency !== 'usd') {", "if (false) {", 'M18') })],
  ["M19: missing payment intent can authorize", () => runFourMandatoryCasesAndRoutesSuite({ 'lib/server/companion-generation-payment-store.ts': mutateOnce(storeSrc, "typeof paymentIntentId !== 'string' || !paymentIntentId.trim() ||", "false ||", 'M19') })],
  ["M20: checkout owner is not matched to the saved quote", () => runFourMandatoryCasesAndRoutesSuite({ 'lib/server/companion-generation-payment-store.ts': mutateOnce(storeSrc, "meta.userId !== record.userId ||", "false ||", 'M20') })],
]

for (const [name, fn] of MUTANTS) {
  await check(`Mutant caught — ${name}`, async () => {
    let caught = false
    try {
      await fn()
    } catch {
      caught = true
    }
    assert.equal(caught, true, `MUTANT SURVIVED: ${name}`)
  })
}

console.log(`\nALL ${passed} CHECKS PASSED (including ${MUTANTS.length}/${MUTANTS.length} mutants caught).`)
