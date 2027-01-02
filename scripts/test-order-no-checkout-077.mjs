// Piece 077 (E15-7, E15-8, E19-4, CA2-2597 C3-06): Keep access by invitation and close new payments — Studio 100% offline proof suite.
// Verifies (when NEXT_PUBLIC_STUDIO_INVITE_ONLY_ACCESS_ENABLED === 'true', default OFF; composes with NEXT_PUBLIC_STUDIO_PAYMENTS_OPEN_SOON when ON):
//   1. Strict === 'true' switch discipline across all 7 nonliteral values.
//   2. lib/studio-billing-usage.ts: nextPlanUp returns null for all tiers (incl. Starter, Pro, Max, missing/unknown — 0 lower-plan offers);
//      refusalCopy keeps the reason and shows "View usage" (/usage) & "Contact support" (/help) regardless of tier; announceQuotaRefusal works ON.
//   3. BuilderQuotaRefusal & app/builder/page.tsx: TopUpModal NOT mounted when ON; refusal dialog shows reason + View usage + Contact support.
//   4. CA2-2597 C3-06: /api/subscription returns canManage only for active/trialing subscription whose nonempty stripeCustomerId matches
//      user.stripeCustomerId (zero customer IDs in response); hooks/use-subscription.ts passes canManage with account-keyed race protection
//      (late previous-account response ignored); Billing page shows status + renewal/cancel date for Starter, Pro & Max (no Pro-only gate,
//      tier alone supplies no renewal date), gates all 4 portal controls (:289, :441, :458, :480) on one eligibility check, zero portal call
//      from ineligible views, removes packs/offers/perks/purchase actions, keeps receipt history & existing subscription management.
//   5. app/(app)/usage/page.tsx: removes Top up / upgrade links while preserving usage readouts, refusal reason, View usage & Contact support.
//   6. Stale checkout client (create-checkout-session & create-topup-session): 503 refused before session/customer/Stripe (0 Stripe calls);
//      preserves coupons, portal route, webhook route, and PRICING_TIERS.
//   7. /pricing ("Access by invitation" + Sign in + Check approval, omits price metadata), /compare & /compare/:path* redirects in next.config.mjs,
//      home.tsx omits Pricing & updates section totals (9 / 10), v3-uat-content.ts replaces plan links with "Access", omits price metadata,
//      and removes graph, queue, and team-feature claims.
//   8. CA2-2427 / CA2-2565 OFF parity across all 7 nonliteral values vs base 11002c39 + exact byte-for-byte strip recovery.
// Zero Chrome, zero Playwright, zero next build, zero live/DB/paid calls.
process.env.NODE_ENV = 'production'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import net from 'node:net'
import dns from 'node:dns'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { createEnvironment, installHostNetworkGuard } from './studio-chat-harness/fake-env.mjs'
import { lucideStub } from './studio-chat-harness/esm-packages.mjs'

const cleanGitEnv = () => Object.fromEntries(
  Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')),
)

const require = createRequire(import.meta.url)
const ts = require('typescript')
const React = require('react')
const ReactJsxRuntime = require('react/jsx-runtime')
const { Root, hostNodes, textOf } = await import('./studio-chat-harness/mini-react.mjs')

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const readFile = (rel) => fs.readFileSync(path.join(repo, rel), 'utf8')
const gitShow = (rev, rel) => execFileSync('git', ['show', `${rev}:${rel}`], {
  cwd: repo,
  env: cleanGitEnv(),
  encoding: 'utf8',
  maxBuffer: 1 << 26,
})
const releaseNetwork = installHostNetworkGuard(net, dns)

const BASE_COMMIT = '11002c39fbffee3590b2cbfb71d014607bc2d71f'
const FLAG = 'NEXT_PUBLIC_STUDIO_INVITE_ONLY_ACCESS_ENABLED'
const NONLITERAL_FLAG_VALUES = [undefined, '', 'false', '1', 'TRUE', 'yes', ' true ']

const FILES = {
  billing: 'app/(app)/billing/page.tsx',
  usage: 'app/(app)/usage/page.tsx',
  usageLib: 'lib/studio-billing-usage.ts',
  builder: 'app/builder/page.tsx',
  builderRefusal: 'components/billing/builder-quota-refusal.tsx',
  quotaRefusal: 'components/billing/quota-refusal.tsx',
  pricing: 'app/(marketing-v3)/pricing/page.tsx',
  home: 'components/marketing/v3-uat/pages/home.tsx',
  uatContent: 'lib/marketing/v3-uat-content.ts',
  nextConfig: 'next.config.mjs',
  subRoute: 'app/api/subscription/route.ts',
  subHook: 'hooks/use-subscription.ts',
  checkoutRoute: 'app/api/stripe/create-checkout-session/route.ts',
  topupRoute: 'app/api/stripe/create-topup-session/route.ts',
  portalRoute: 'app/api/stripe/create-portal-session/route.ts',
  webhookRoute: 'app/api/webhooks/stripe/route.ts',
  redeemRoute: 'app/api/coupons/redeem/route.ts',
  pricingData: 'lib/marketing/homepage-v2-pricing.ts',
  billingLib: 'lib/studio-billing.ts',
  paymentsSoonLib: 'lib/studio-payments-open-soon.ts',
  manageBtn: 'components/billing/ManageSubscriptionButton.tsx',
}

let passed = 0
let failed = 0
async function check(label, fn) {
  try {
    await fn()
    passed += 1
    console.log(`  ok   ${label}`)
  } catch (error) {
    failed += 1
    console.log(`  FAIL ${label}\n       ${String(error?.stack ?? error?.message ?? error).split('\n').slice(0, 12).join('\n       ')}`)
  }
}

const settleMicrotasks = async (n = 30) => {
  for (let i = 0; i < n; i += 1) await Promise.resolve()
}
const plain = (v) => JSON.parse(JSON.stringify(v === undefined ? null : v))
const ReactWithSuspense = { ...React, Suspense: ({ children }) => children }

const compileCache = new Map()
function transpileTs(source, fileName) {
  const key = `${fileName}\0${source}`
  if (!compileCache.has(key)) {
    const out = ts.transpileModule(source, {
      fileName,
      reportDiagnostics: true,
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true,
      },
    })
    const errs = (out.diagnostics ?? []).filter((d) => d.category === ts.DiagnosticCategory.Error)
    assert.equal(errs.length, 0, `${fileName} transpile errors: ${errs.map((e) => e.messageText).join('; ')}`)
    compileCache.set(key, out.outputText)
  }
  return compileCache.get(key)
}

function loadTs(rel, { source = readFile(rel), env = {}, deps = {}, globals = {} } = {}) {
  const procEnv = { ...env }
  for (const [k, v] of Object.entries(procEnv)) {
    if (v === undefined) delete procEnv[k]
  }
  const mod = { exports: {} }
  const code = transpileTs(source, rel)
  vm.runInNewContext(code, {
    module: mod,
    exports: mod.exports,
    process: { env: procEnv },
    console: { log() {}, info() {}, warn() {}, error() {} },
    URL,
    URLSearchParams,
    Date,
    AbortController,
    CustomEvent: typeof CustomEvent !== 'undefined' ? CustomEvent : class CustomEvent { constructor(type, init) { this.type = type; this.detail = init?.detail } },
    setTimeout,
    clearTimeout,
    ...globals,
    require: (spec) => {
      if (spec in deps) return deps[spec]
      if (spec === 'react') return ReactWithSuspense
      if (spec === 'react/jsx-runtime') return ReactJsxRuntime
      if (spec.endsWith('.css')) return {}
      throw new Error(`Unexpected import ${spec} in ${rel}`)
    },
  })
  return mod.exports
}

const pricingDataMod = loadTs(FILES.pricingData)
const billingLibMod = loadTs(FILES.billingLib)
const ICONS = lucideStub(React)
const LinkStub = ({ href, children, ...rest }) => React.createElement('a', { href, ...rest }, children)
const NextLinkStub = { __esModule: true, default: LinkStub }

function loadUsageLib(env = {}, source = readFile(FILES.usageLib)) {
  return loadTs(FILES.usageLib, {
    source,
    env,
    deps: { '@/lib/marketing/homepage-v2-pricing': pricingDataMod },
  })
}

async function loadNextRedirects(env = {}, source = readFile(FILES.nextConfig)) {
  const procEnv = { ...env }
  for (const [k, v] of Object.entries(procEnv)) {
    if (v === undefined) delete procEnv[k]
  }
  const stripped = source
    .replace(/^import\s+\{\s*execFileSync\s*\}\s+from\s+['"]node:child_process['"]\s*$/m, '')
    .replace(/export\s+default\s+nextConfig\s*$/, 'module.exports = nextConfig')
  const mod = { exports: {} }
  vm.runInNewContext(stripped, {
    module: mod,
    exports: mod.exports,
    process: { env: procEnv, cwd: () => repo },
    execFileSync: () => 'deadbeef',
  })
  return await mod.exports.redirects()
}

function mountTree(element) {
  const root = new Root()
  root.setElement(element)
  root.flush()
  return root
}

function collectLinks(root) {
  return hostNodes(root.tree).filter((n) => n.type === 'a').map((n) => ({
    href: String(n.props.href ?? ''),
    text: textOf(n).replace(/\s+/g, ' ').trim(),
  }))
}

function collectButtons(root) {
  return hostNodes(root.tree).filter((n) => n.type === 'button').map((n) => ({
    text: textOf(n).replace(/\s+/g, ' ').trim(),
    disabled: Boolean(n.props.disabled),
    onClick: n.props.onClick,
  }))
}

function renderBillingPage({
  source = readFile(FILES.billing),
  usageLibSource = readFile(FILES.usageLib),
  env = {},
  user = { id: 'u1', name: 'Ada', email: 'ada@example.invalid', tier: 'pro' },
  subscription = null,
  canManage = false,
  isLoadingSubscription = false,
  isActive = Boolean(subscription && (subscription.status === 'active' || subscription.status === 'trialing')),
  invoices = [],
  quota = {
    tier: user.tier,
    tierLabel: user.tier === 'premium' ? 'Max' : user.tier.charAt(0).toUpperCase() + user.tier.slice(1),
    caps: { monthlyCents: 2000 },
    spent: { monthlyCents: 500 },
    walletBalanceCents: 1200,
    resetAt: { monthly: '2027-02-01T00:00:00.000Z' },
    flags: { monthlyAt: false, monthlyNear: false },
  },
  transactions = [{ id: 'tx1', type: 'credit', amountCents: 1000, reason: 'coupon_redemption', createdAt: '2027-01-01T00:00:00.000Z' }],
} = {}) {
  const fetchCalls = []
  const routerPushes = []
  const usageLib = loadUsageLib(env, usageLibSource)
  const fakeFetch = async (url, init) => {
    fetchCalls.push({ url: String(url), method: init?.method ?? 'GET' })
    if (String(url).includes('/api/account/usage')) return { ok: true, json: async () => ({ presentationCount: 3, storageBytes: 4096 }) }
    if (String(url).includes('/api/usage/quota')) return { ok: true, json: async () => quota }
    if (String(url).includes('/api/billing/invoices')) return { ok: true, json: async () => ({ invoices }) }
    return { ok: false, json: async () => ({ error: 'unexpected' }) }
  }
  const ManageStub = () => React.createElement('button', {
    type: 'button',
    'data-testid': 'manage-subscription-button',
    onClick: () => { void fakeFetch('/api/stripe/create-portal-session', { method: 'POST' }) },
  }, 'Manage Subscription')
  const UpgradeStub = ({ label = 'Upgrade Now' }) => React.createElement('button', {
    type: 'button',
    'data-testid': 'upgrade-button',
  }, label)
  const envObj = createEnvironment({ processEnv: env })
  const mod = loadTs(FILES.billing, {
    source,
    env,
    globals: {
      ...envObj.globals,
      fetch: fakeFetch,
      window: { ...envObj.globals.window, location: { href: '' } },
    },
    deps: {
      '@/hooks/use-auth': { useAuth: () => ({ user, isLoading: false }) },
      'next/navigation': {
        useRouter: () => ({ push: (href) => routerPushes.push(href) }),
        useSearchParams: () => ({ get: () => null }),
      },
      '@/components/ui/button': {
        Button: ({ children, asChild, ...props }) => (asChild ? children : React.createElement('button', props, children)),
      },
      '@/hooks/use-subscription': {
        useSubscription: () => ({
          subscription,
          isLoading: isLoadingSubscription,
          isActive,
          isPro: subscription?.tier === 'pro',
          canManage,
          accountKey: `user:${user.id}`,
          resolvedAccountKey: isLoadingSubscription ? null : `user:${user.id}`,
        }),
      },
      '@/components/billing/ManageSubscriptionButton': { ManageSubscriptionButton: ManageStub },
      '@/components/billing/UpgradeButton': { UpgradeButton: UpgradeStub },
      '@/components/ui/card': {
        Card: ({ children, ...p }) => React.createElement('section', p, children),
        CardContent: ({ children, ...p }) => React.createElement('div', p, children),
        CardDescription: ({ children, ...p }) => React.createElement('p', p, children),
        CardHeader: ({ children, ...p }) => React.createElement('div', p, children),
        CardTitle: ({ children, ...p }) => React.createElement('h3', p, children),
      },
      '@/components/ui/badge': { Badge: ({ children, ...p }) => React.createElement('span', p, children) },
      '@/components/ui/alert': {
        Alert: ({ children, ...p }) => React.createElement('div', { role: 'alert', ...p }, children),
        AlertDescription: ({ children, ...p }) => React.createElement('div', p, children),
      },
      'lucide-react': ICONS,
      '@/hooks/use-wallet': {
        useWallet: () => ({ isLoading: false, balanceCents: 1200, transactions }),
      },
      '@/lib/config': { features: { couponAuthEnabled: true } },
      '@/lib/ws-bq-refresh': { requestBqClaimRefresh: () => undefined },
      '@/lib/marketing/homepage-v2-pricing': pricingDataMod,
      '@/lib/studio-billing': billingLibMod,
      '@/lib/studio-billing-usage': usageLib,
      '@/components/billing/studio-billing-capacity': {
        StudioBillingCapacity: () => React.createElement('div', { 'data-studio-billing-capacity': 'true' }),
      },
    },
  })
  const root = new Root()
  const Page = mod.default
  root.setElement(React.createElement(Page, {}))
  root.flush()
  return { root, fetchCalls, routerPushes }
}

const INVITE_ON = { [FLAG]: 'true' }

try {
  console.log('Piece 077 (Keep access by invitation and close new payments + C3-06):')

  await check('1. Strict NEXT_PUBLIC_STUDIO_INVITE_ONLY_ACCESS_ENABLED === "true" switch discipline', async () => {
    const src = readFile(FILES.usageLib)
    assert.match(src, /NEXT_PUBLIC_STUDIO_INVITE_ONLY_ACCESS_ENABLED/, 'lib/studio-billing-usage.ts reads the dedicated OFF flag')
    for (const val of NONLITERAL_FLAG_VALUES) {
      const env = val === undefined ? {} : { [FLAG]: val }
      const lib = loadUsageLib(env)
      assert.equal(typeof lib.isStudioInviteOnlyAccessOn, 'function', 'exports isStudioInviteOnlyAccessOn')
      assert.equal(lib.isStudioInviteOnlyAccessOn(), false, `${JSON.stringify(val)} must be OFF`)
    }
    assert.equal(loadUsageLib(INVITE_ON).isStudioInviteOnlyAccessOn(), true, '"true" must be ON')
  })

  await check('2. nextPlanUp (no missing-tier/lower-plan offer) & refusalCopy (View usage + Contact support across all tiers)', async () => {
    const lib = loadUsageLib(INVITE_ON)
    const tiers = [undefined, null, '', 'free', 'starter', 'pro', 'premium', 'max', 'enterprise', 'unknown']
    for (const tier of tiers) {
      assert.equal(lib.nextPlanUp(tier), null, `nextPlanUp(${JSON.stringify(tier)}) returns null when invite-only ON`)
    }
    const kinds = ['credits_exhausted', 'image_cap_reached', 'plan_required', 'wallet_capped', 'usage_unavailable']
    for (const kind of kinds) {
      for (const tier of tiers) {
        const copy = lib.refusalCopy(kind, tier)
        assert.ok(copy.title.length > 0 && copy.body.length > 0, `${kind}/${String(tier)} keeps refusal reason`)
        assert.deepEqual(plain(copy.primary), { label: 'View usage', href: '/usage' }, `${kind}/${String(tier)} primary is View usage`)
        assert.deepEqual(plain(copy.secondary), { label: 'Contact support', href: '/help' }, `${kind}/${String(tier)} secondary is Contact support`)
        const combined = `${copy.title} ${copy.body} ${copy.primary.label} ${copy.secondary?.label ?? ''}`
        assert.doesNotMatch(combined, /Upgrade to|Top up|See plans|\$20|\$50|\$100/i, `${kind}/${String(tier)} contains zero purchase/upgrade offers`)
      }
    }
    // announceQuotaRefusal works when invite-only ON even with QUOTA_SCREENS OFF
    const events = []
    const envObj = createEnvironment({ processEnv: INVITE_ON })
    const libWithWin = loadTs(FILES.usageLib, {
      env: INVITE_ON,
      deps: { '@/lib/marketing/homepage-v2-pricing': pricingDataMod },
      globals: {
        window: { dispatchEvent: (e) => { events.push(e); return true } },
      },
    })
    assert.equal(libWithWin.announceQuotaRefusal('QUOTA_EXCEEDED'), true, 'announceQuotaRefusal announces when invite-only ON')
    assert.equal(events.length, 1)
    assert.equal(events[0].detail.code, 'QUOTA_EXCEEDED')
    void envObj
  })

  await check('3. BuilderQuotaRefusal renders reason + View usage + Contact support & Builder does not mount TopUpModal when ON', async () => {
    for (const quotaScreens of [undefined, 'true']) {
      const env = quotaScreens ? { ...INVITE_ON, NEXT_PUBLIC_STUDIO_QUOTA_SCREENS: quotaScreens } : { ...INVITE_ON }
      const usageLib = loadUsageLib(env)
      const listeners = new Map()
      const fakeWindow = {
        addEventListener: (type, fn) => { listeners.set(type, fn) },
        removeEventListener: (type, fn) => { if (listeners.get(type) === fn) listeners.delete(type) },
      }
      const envObj = createEnvironment({ processEnv: env })
      const quotaRefusalMod = loadTs(FILES.quotaRefusal, {
        env,
        deps: { 'next/link': NextLinkStub, '@/lib/studio-billing-usage': usageLib },
      })
      const mod = loadTs(FILES.builderRefusal, {
        env,
        globals: { ...envObj.globals, window: fakeWindow },
        deps: {
          'next/link': NextLinkStub,
          '@/components/billing/quota-refusal': quotaRefusalMod,
          '@/lib/studio-billing-usage': usageLib,
        },
      })
      for (const tier of [undefined, 'starter', 'pro', 'premium']) {
        const root = mountTree(React.createElement(mod.BuilderQuotaRefusal, { tier }))
        const handler = listeners.get('studio-quota-refusal')
        assert.equal(typeof handler, 'function', `listener attached (quotaScreens=${String(quotaScreens)}, tier=${String(tier)})`)
        handler({ detail: { code: 'QUOTA_EXCEEDED' } })
        root.flush()
        const txt = textOf(root.tree)
        const links = collectLinks(root)
        assert.match(txt, /out of credits/i, 'shows refusal reason')
        assert.ok(links.some((l) => l.text === 'View usage' && l.href === '/usage'), 'shows View usage -> /usage')
        assert.ok(links.some((l) => l.text === 'Contact support' && l.href === '/help'), 'shows Contact support -> /help')
        assert.doesNotMatch(txt, /Top up|Upgrade to|See plans/i, 'zero sales offers in BuilderQuotaRefusal')
        root.unmount()
      }
    }
    const builderSrc = readFile(FILES.builder)
    assert.match(builderSrc, /NEXT_PUBLIC_STUDIO_INVITE_ONLY_ACCESS_ENABLED === ['"]true['"]/, 'app/builder/page.tsx reads dedicated OFF switch')
    assert.match(builderSrc, /!studioInviteOnlyAccessOn\s*&&\s*<TopUpModal\b/, 'Builder does not mount TopUpModal when ON')
    assert.match(builderSrc, /<BuilderQuotaRefusal\s+tier=\{studioInviteOnlyAccessOn/, 'Builder passes tier to BuilderQuotaRefusal when ON')

    // Defect #5 cure: blocked-send feedback notice (V4_SHELL + BLOCKED_SEND_FEEDBACK + 077 ON) emits ZERO purchase/top-up offers
    const blockedOn = loadTs('lib/studio-blocked-send.ts', {
      env: { ...INVITE_ON, NEXT_PUBLIC_STUDIO_V4_SHELL: 'true', NEXT_PUBLIC_STUDIO_BLOCKED_SEND_FEEDBACK_ENABLED: 'true' },
    })
    assert.equal(blockedOn.STUDIO_BLOCKED_SEND_FEEDBACK_ENABLED, true)
    for (const source of ['typed', 'answers']) {
      const noAllow = blockedOn.quotaBlockedSendNotice({ which: 'daily', resetLabel: 'Mon 12:00 PM', caps: { monthlyCents: 0 } }, source)
      assert.doesNotMatch(noAllow.text, /Add reserve credits|reserve credits|Top up|upgrade/i, `ON (${source}, no_allowance): zero purchase copy`)
      assert.match(noAllow.text, /no build quota/, `ON (${source}, no_allowance): keeps reason`)
      const quotaLeft = blockedOn.quotaBlockedSendNotice({ which: 'weekly', resetLabel: 'Mon 12:00 PM', caps: { monthlyCents: 2000 } }, source)
      assert.doesNotMatch(quotaLeft.text, /Add reserve credits|reserve credits|Top up|upgrade/i, `ON (${source}, quota): zero purchase copy`)
      assert.match(quotaLeft.text, /Your weekly budget resets Mon 12:00 PM\./, `ON (${source}, quota): keeps reset date`)
    }
    const blockedOff = loadTs('lib/studio-blocked-send.ts', {
      env: { NEXT_PUBLIC_STUDIO_V4_SHELL: 'true', NEXT_PUBLIC_STUDIO_BLOCKED_SEND_FEEDBACK_ENABLED: 'true' },
    })
    assert.match(
      blockedOff.quotaBlockedSendNotice({ which: 'daily', resetLabel: 'Mon 12:00 PM', caps: { monthlyCents: 0 } }, 'typed').text,
      /Add reserve credits to build\./,
      'OFF parity: no_allowance preserves reserve credits sentence',
    )
    assert.match(
      blockedOff.quotaBlockedSendNotice({ which: 'weekly', resetLabel: 'Mon 12:00 PM', caps: { monthlyCents: 2000 } }, 'typed').text,
      /reserve credits keep you building now\./,
      'OFF parity: quota preserves reserve credits sentence',
    )
  })

  await check('4. CA2-2597 C3-06: /api/subscription canManage, useSubscription race protection, and Billing page across all tiers', async () => {
    // 4a. Server route /api/subscription when ON
    async function callSubRoute({ env, session, subscription, userRow }) {
      const mod = loadTs(FILES.subRoute, {
        env,
        deps: {
          'next/server': { NextResponse: { json: (body, init) => ({ status: init?.status ?? 200, body }) } },
          'next-auth': { getServerSession: async () => session },
          '@/lib/auth-options': { authOptions: {} },
          '@/lib/stripe/stripe-utils': { getUserSubscription: async () => subscription },
          '@/lib/prisma': { prisma: { user: { findUnique: async () => userRow } } },
        },
      })
      return await mod.GET()
    }
    const subOf = (tier, status = 'active', stripeCustomerId = 'cus_match_123', cancelAtPeriodEnd = false) => ({
      id: 'sub_row_1',
      userId: 'u1',
      stripeSubscriptionId: 'sub_stripe_secret_123',
      stripeCustomerId,
      stripePriceId: 'price_123',
      stripeProductId: 'prod_123',
      status,
      tier,
      billingCycle: 'monthly',
      currentPeriodEnd: new Date('2027-02-15T12:00:00.000Z'),
      cancelAtPeriodEnd,
    })

    // Signed out -> 401
    const unauth = await callSubRoute({ env: INVITE_ON, session: null, subscription: null, userRow: null })
    assert.equal(unauth.status, 401)

    // Matching active & trialing across Starter, Pro, Max -> canManage: true, zero customer IDs in payload
    for (const [tier, status] of [['starter', 'active'], ['pro', 'active'], ['premium', 'trialing']]) {
      const res = await callSubRoute({
        env: INVITE_ON,
        session: { user: { id: 'u1' } },
        subscription: subOf(tier, status, 'cus_match_123'),
        userRow: { stripeCustomerId: 'cus_match_123' },
      })
      assert.equal(res.status, 200)
      assert.equal(res.body.canManage, true, `${tier}/${status} matching customer -> canManage: true`)
      assert.equal(res.body.subscription.tier, tier)
      assert.equal(res.body.subscription.status, status)
      const jsonStr = JSON.stringify(res.body)
      assert.doesNotMatch(jsonStr, /cus_match_123|stripeCustomerId|stripeSubscriptionId/, 'no Stripe customer IDs in /api/subscription response')
    }

    // Missing user customer, empty customer, mismatched customer, canceled status, no subscription -> canManage: false
    const ineligibleCases = [
      ['missing user customer', subOf('pro', 'active', 'cus_match_123'), { stripeCustomerId: null }],
      ['empty user customer', subOf('pro', 'active', 'cus_match_123'), { stripeCustomerId: '   ' }],
      ['missing sub customer', subOf('pro', 'active', ''), { stripeCustomerId: 'cus_match_123' }],
      ['mismatched customer', subOf('pro', 'active', 'cus_other_999'), { stripeCustomerId: 'cus_match_123' }],
      ['canceled status', subOf('pro', 'canceled', 'cus_match_123'), { stripeCustomerId: 'cus_match_123' }],
      ['no subscription', null, { stripeCustomerId: 'cus_match_123' }],
    ]
    for (const [name, sub, userRow] of ineligibleCases) {
      const res = await callSubRoute({ env: INVITE_ON, session: { user: { id: 'u1' } }, subscription: sub, userRow })
      assert.equal(res.status, 200)
      assert.equal(res.body.canManage, false, `${name} -> canManage: false`)
      assert.doesNotMatch(JSON.stringify(res.body), /cus_match_123|cus_other_999|stripeCustomerId/, `${name}: zero customer IDs leaked`)
    }

    // 4b. hooks/use-subscription.ts: account-keyed canManage + late previous-account response race
    let sessionState = { data: { user: { id: 'acct-A', email: 'a@example.invalid' } }, status: 'authenticated' }
    const pendingFetches = []
    const envObjHook = createEnvironment({ processEnv: INVITE_ON })
    const hookMod = loadTs(FILES.subHook, {
      env: INVITE_ON,
      globals: {
        ...envObjHook.globals,
        fetch: (_url, init) => new Promise((resolve) => {
          pendingFetches.push({ signal: init?.signal, resolve })
        }),
      },
      deps: {
        'next-auth/react': { useSession: () => sessionState },
      },
    })
    let latestHook = null
    function HookHarness() {
      latestHook = hookMod.useSubscription()
      return React.createElement('div', null, String(latestHook.canManage))
    }
    const hookRoot = mountTree(React.createElement(HookHarness, {}))
    // While loading Account A: canManage must be false
    assert.equal(latestHook.isLoading, true)
    assert.equal(latestHook.canManage, false, 'loading -> canManage: false')
    assert.equal(pendingFetches.length, 1)
    const fetchA = pendingFetches[0]

    // Switch to Account B BEFORE Account A responds
    sessionState = { data: { user: { id: 'acct-B', email: 'b@example.invalid' } }, status: 'authenticated' }
    hookRoot.setElement(React.createElement(HookHarness, {}))
    hookRoot.flush()
    assert.equal(latestHook.canManage, false, 'account change immediately hides canManage')
    assert.equal(pendingFetches.length, 2)
    assert.equal(fetchA.signal.aborted, true, 'previous account fetch aborted on account switch')

    // Late Account A response arrives with canManage: true -> MUST be ignored!
    fetchA.resolve({
      ok: true,
      json: async () => ({ subscription: { status: 'active', tier: 'pro', billingCycle: 'monthly', currentPeriodEnd: '2027-02-01T00:00:00Z', cancelAtPeriodEnd: false }, canManage: true }),
    })
    await settleMicrotasks()
    hookRoot.flush()
    assert.equal(latestHook.canManage, false, 'late previous-account response must NEVER grant canManage to Account B')
    assert.equal(latestHook.subscription, null, 'late previous-account response must NEVER populate Account B subscription')

    // Now Account B resolves with canManage: false (no subscription)
    pendingFetches[1].resolve({ ok: true, json: async () => ({ subscription: null, canManage: false }) })
    await settleMicrotasks()
    hookRoot.flush()
    assert.equal(latestHook.isLoading, false)
    assert.equal(latestHook.canManage, false)

    // Switch to Account C with eligible active subscription
    sessionState = { data: { user: { id: 'acct-C', email: 'c@example.invalid' } }, status: 'authenticated' }
    hookRoot.setElement(React.createElement(HookHarness, {}))
    hookRoot.flush()
    pendingFetches[2].resolve({
      ok: true,
      json: async () => ({
        subscription: { status: 'active', tier: 'starter', billingCycle: 'monthly', currentPeriodEnd: '2027-03-01T00:00:00Z', cancelAtPeriodEnd: false },
        canManage: true,
      }),
    })
    await settleMicrotasks()
    hookRoot.flush()
    assert.equal(latestHook.isLoading, false)
    assert.equal(latestHook.canManage, true, 'resolved eligible Account C gets canManage: true')

    // Switch to Account D where /api/subscription returns 500 error -> canManage: false
    sessionState = { data: { user: { id: 'acct-D', email: 'd@example.invalid' } }, status: 'authenticated' }
    hookRoot.setElement(React.createElement(HookHarness, {}))
    hookRoot.flush()
    pendingFetches[3].resolve({ ok: false, status: 500, json: async () => ({ error: 'boom' }) })
    await settleMicrotasks()
    hookRoot.flush()
    assert.equal(latestHook.canManage, false, 'error response -> canManage: false')
    hookRoot.unmount()

    // 4c. Billing page UI across all tiers with/without subscription, cancellation, missing customer
    const billingEnv = { ...INVITE_ON, NEXT_PUBLIC_STUDIO_USAGE_PAGE: 'true' }
    const activeDate = '2027-02-15T12:00:00.000Z'
    const expectedDateStr = new Date(activeDate).toLocaleDateString()

    // Starter, Pro, Max WITH active/trialing subscription & canManage=true (and cancellation case!)
    for (const [tier, status, cancelAtPeriodEnd] of [
      ['starter', 'active', false],
      ['pro', 'active', true],
      ['premium', 'trialing', false],
    ]) {
      const sub = { tier, status, billingCycle: 'monthly', currentPeriodEnd: activeDate, cancelAtPeriodEnd }
      const { root, fetchCalls } = renderBillingPage({
        env: billingEnv,
        user: { id: `u-${tier}`, name: 'Ada', email: 'ada@example.invalid', tier },
        subscription: sub,
        canManage: true,
        isActive: true,
      })
      await settleMicrotasks()
      root.flush()
      const txt = textOf(root.tree)
      const manageBtns = hostNodes(root.tree).filter((n) => n.props['data-testid'] === 'manage-subscription-button')
      assert.equal(manageBtns.length, 2, `${tier} eligible: both ManageSubscriptionButton locations shown`)
      assert.match(txt, /Payment Method/, `${tier} eligible: Payment Method card shown`)
      assert.match(txt, /Stripe customer portal/, `${tier} eligible: portal instructions shown`)
      assert.match(txt, new RegExp(status === 'active' ? 'Active' : 'trialing'), `${tier} eligible: status badge shown`)
      assert.match(
        txt,
        new RegExp(`${cancelAtPeriodEnd ? 'Cancels' : 'Renews'} ${expectedDateStr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`),
        `${tier} eligible: renewal/cancellation date shown`,
      )
      // No packs, offers, perks, or purchase actions
      assert.doesNotMatch(txt, /Add Credits|\$10|\$25|\$50|\$100|Upgrade Now|Upgrade to|Unlock all features|View Plans|Included in your plan/i, `${tier}: no packs, offers, or perks`)
      // Keeps receipt history (Recent Transactions + Invoice History) & View usage link
      assert.match(txt, /Recent Transactions/, `${tier}: receipt history (transactions) kept`)
      assert.match(txt, /Invoice History/, `${tier}: invoice history kept`)
      assert.ok(collectLinks(root).some((l) => l.text === 'View usage' && l.href === '/usage'), `${tier}: View usage reachable`)
      assert.equal(fetchCalls.filter((c) => c.url.includes('create-portal-session')).length, 0, 'no unsolicited portal call')
      root.unmount()
    }

    // Free, Starter, Pro, Max WITHOUT subscription OR WITH missing customer (canManage=false)
    for (const [label, tier, sub, canManage] of [
      ['free no sub', 'free', null, false],
      ['starter tier alone (no sub)', 'starter', null, false],
      ['pro tier alone (no sub)', 'pro', null, false],
      ['max tier alone (no sub)', 'premium', null, false],
      ['pro sub missing customer (canManage=false)', 'pro', { tier: 'pro', status: 'active', billingCycle: 'monthly', currentPeriodEnd: activeDate, cancelAtPeriodEnd: false }, false],
      ['max sub missing customer (canManage=false)', 'premium', { tier: 'premium', status: 'active', billingCycle: 'monthly', currentPeriodEnd: activeDate, cancelAtPeriodEnd: false }, false],
    ]) {
      const { root, fetchCalls } = renderBillingPage({
        env: billingEnv,
        user: { id: `u-${label}`, name: 'Ada', email: 'ada@example.invalid', tier },
        subscription: sub,
        canManage,
        isActive: Boolean(sub),
      })
      await settleMicrotasks()
      root.flush()
      const txt = textOf(root.tree)
      const manageBtns = hostNodes(root.tree).filter((n) => n.props['data-testid'] === 'manage-subscription-button')
      assert.equal(manageBtns.length, 0, `${label}: 0 ManageSubscriptionButton controls rendered`)
      assert.doesNotMatch(txt, /Payment Method/, `${label}: Payment Method card hidden`)
      assert.doesNotMatch(txt, /Stripe customer portal/, `${label}: portal instructions hidden`)
      assert.doesNotMatch(txt, /Upgrade Now|Upgrade to|Unlock all features|View Plans|Add Credits|\$10|\$25|\$50|\$100|Included in your plan/i, `${label}: no purchase/offer/perk controls`)
      if (!sub) {
        assert.doesNotMatch(txt, /Renews |Cancels /, `${label}: tier alone supplies no renewal date`)
      } else {
        assert.match(txt, /Renews /, `${label}: active sub still shows status/renewal date even without portal eligibility`)
      }
      assert.equal(fetchCalls.filter((c) => c.url.includes('create-portal-session')).length, 0, `${label}: 0 portal calls`)
      root.unmount()
    }
  })

  await check('5. app/(app)/usage/page.tsx removes Top up / upgrade links and shows View usage & Contact support on refusal', async () => {
    const env = { ...INVITE_ON, NEXT_PUBLIC_STUDIO_USAGE_PAGE: 'true', NEXT_PUBLIC_STUDIO_QUOTA_SCREENS: 'true' }
    const usageLib = loadUsageLib(env)
    const envObj = createEnvironment({ processEnv: env })
    async function renderUsage(quotaBody) {
      const mod = loadTs(FILES.usage, {
        env,
        globals: {
          ...envObj.globals,
          fetch: async () => ({ ok: true, json: async () => quotaBody }),
        },
        deps: {
          'next/navigation': { notFound: () => { throw new Error('NOT_FOUND') } },
          'next/link': NextLinkStub,
          '@/lib/studio-billing-usage': usageLib,
        },
      })
      const root = mountTree(React.createElement(mod.default, {}))
      await settleMicrotasks()
      root.flush()
      return root
    }

    // Low credits state: no Top up / upgrade links to /billing
    const lowRoot = await renderUsage({
      tier: 'pro',
      tierLabel: 'Pro',
      caps: { monthlyCents: 1000 },
      spent: { monthlyCents: 900 },
      walletBalanceCents: 0,
      resetAt: { monthly: '2027-02-01T00:00:00.000Z' },
      flags: { monthlyAt: false, monthlyNear: true },
    })
    const lowText = textOf(lowRoot.tree)
    const lowLinks = collectLinks(lowRoot)
    assert.doesNotMatch(lowText, /Top up|upgrade/i, 'low usage omits Top up and upgrade offers')
    assert.ok(lowLinks.every((l) => !l.href.includes('/billing')), 'low usage has zero /billing links')
    assert.ok(lowLinks.some((l) => l.text === 'Contact support' && l.href === '/help'), 'low usage links to Contact support')
    lowRoot.unmount()

    // Exhausted refusal state: keeps reason + View usage + Contact support
    const blockedRoot = await renderUsage({
      tier: 'starter',
      tierLabel: 'Starter',
      caps: { monthlyCents: 1000 },
      spent: { monthlyCents: 1000 },
      walletBalanceCents: 0,
      resetAt: { monthly: '2027-02-01T00:00:00.000Z' },
      flags: { monthlyAt: true, monthlyNear: false },
    })
    const blockedText = textOf(blockedRoot.tree)
    const blockedLinks = collectLinks(blockedRoot)
    assert.match(blockedText, /out of credits/i, 'blocked usage keeps refusal reason')
    assert.ok(blockedLinks.some((l) => l.text === 'View usage' && l.href === '/usage'), 'blocked usage has View usage')
    assert.ok(blockedLinks.some((l) => l.text === 'Contact support' && l.href === '/help'), 'blocked usage has Contact support')
    assert.doesNotMatch(blockedText, /Top up credits|Upgrade to/i, 'blocked usage has zero purchase offers')
    blockedRoot.unmount()
  })

  await check('6. Stale checkout client refused (503, 0 Stripe calls); coupons, portal, webhook & PRICING_TIERS preserved', async () => {
    for (const extraEnv of [INVITE_ON, { ...INVITE_ON, NEXT_PUBLIC_STUDIO_PAYMENTS_OPEN_SOON: 'true' }]) {
      for (const routeFile of [FILES.checkoutRoute, FILES.topupRoute]) {
        const calls = []
        const mod = loadTs(routeFile, {
          env: extraEnv,
          deps: {
            'next/server': { NextResponse: { json: (body, init) => ({ status: init?.status ?? 200, body, headers: init?.headers ?? {} }) } },
            'next-auth': { getServerSession: async () => { calls.push('session'); return { user: { id: 'u1', email: 'a@b.test' } } } },
            '@/lib/auth-options': { authOptions: {} },
            '@/lib/stripe/stripe': { getStripe: () => { calls.push('stripe'); return {} } },
            '@/lib/stripe/stripe-utils': { getOrCreateStripeCustomer: async () => { calls.push('customer'); return 'cus_1' } },
            '@/lib/billing/security': { billingCycleForPrice: () => 'monthly' },
            '@/lib/marketing/homepage-v2-pricing': pricingDataMod,
            '@/lib/studio-payments-open-soon': loadTs(FILES.paymentsSoonLib, { env: extraEnv }),
          },
        })
        const res = await mod.POST({ json: async () => ({ priceId: 'price_1', packId: 'pack_10' }) })
        assert.equal(res.status, 503, `${routeFile} refuses stale client with 503`)
        assert.equal(res.body.code, 'payments_open_soon')
        assert.equal(res.headers['Cache-Control'], 'no-store')
        assert.deepEqual(calls, [], `${routeFile}: zero session/customer/Stripe calls`)
      }
    }
    // Preserved untouched files
    for (const rel of [FILES.portalRoute, FILES.webhookRoute, FILES.redeemRoute, FILES.pricingData]) {
      assert.equal(readFile(rel), gitShow(BASE_COMMIT, rel), `${rel} preserved byte-for-byte`)
    }
  })

  await check('7. /pricing invitation page, /compare redirects, Home without Pricing & updated totals, v3-uat-content clean', async () => {
    // 7a. /pricing page ON (even when UAT marketing and V4 marketing flags are ON)
    const pricingEnv = { ...INVITE_ON, NEXT_PUBLIC_STUDIO_UAT_MARKETING: 'true', NEXT_PUBLIC_MARKETING_V4: 'true' }
    const pricingMod = loadTs(FILES.pricing, {
      env: pricingEnv,
      deps: {
        '@/components/marketing/v4/pages/pricing': { V4PricingPage: () => React.createElement('div', null, 'V4_PRICING_LEAK') },
        '@/lib/marketing/v3-content': { V3_CONTENT: { pages: { pricing: { metadata: { title: 'Pricing — Deckster' }, start: {}, matrix: {}, faq: {}, close: {} } } } },
        '@/components/marketing/v3/FooterV3': { FooterV3: () => React.createElement('footer', null, 'V3_FOOTER') },
        '@/components/marketing/v3/SlideChip': { SlideChip: () => null },
        '@/components/marketing/v3/BuildCta': { TrackedLink: LinkStub },
        '@/lib/marketing/homepage-v2-pricing': pricingDataMod,
        '@/lib/studio-billing': billingLibMod,
        '@/components/marketing/v3-uat/flag': { studioUatMarketing: { on: true } },
        '@/components/marketing/v3-uat/pages/metadata': { uatMarketingMetadata: { pricing: { title: 'Pricing — Deckster', description: '$20 $50 $100' } } },
        '@/components/marketing/v3-uat/pages/pricing': { UatPricingPage: () => React.createElement('div', null, 'UAT_PRICING_LEAK') },
      },
    })
    const metaStr = JSON.stringify(pricingMod.metadata)
    assert.doesNotMatch(metaStr, /\$20|\$50|\$100|Launch pricing|top-up/i, '/pricing metadata omits price info')
    const pRoot = mountTree(React.createElement(pricingMod.default, {}))
    const pText = textOf(pRoot.tree)
    const pLinks = collectLinks(pRoot)
    assert.match(pText, /Access by invitation/, '/pricing shows "Access by invitation"')
    assert.ok(pLinks.some((l) => l.text === 'Sign in' && l.href === '/auth/signin'), '/pricing has Sign in -> /auth/signin')
    assert.ok(pLinks.some((l) => l.text === 'Check approval' && l.href === '/auth/pending'), '/pricing has Check approval -> /auth/pending')
    assert.doesNotMatch(pText, /V4_PRICING_LEAK|UAT_PRICING_LEAK|\$20|\$50|\$100|\b(?:Starter|Pro|Max)\b/i, '/pricing shows no tiers or prices')
    pRoot.unmount()

    // 7b. next.config.mjs redirects ON
    const redirectsOn = await loadNextRedirects(INVITE_ON)
    assert.ok(redirectsOn.some((r) => r.source === '/compare' && r.destination === '/pricing'), '/compare redirects to /pricing')
    assert.ok(redirectsOn.some((r) => r.source === '/compare/:path*' && r.destination === '/pricing'), '/compare/:path* redirects to /pricing')

    // 7c. v3-uat-content.ts ON
    const uatContentMod = loadTs(FILES.uatContent, {
      env: INVITE_ON,
      deps: { '@/lib/marketing/homepage-v2-content': { AGENT_TEAM: { find: () => ({ color: '#000000' }) } } },
    })
    const C = uatContentMod.V3_CONTENT
    assert.ok(C.nav.every((item) => item.label !== 'Pricing'), 'nav replaces Pricing')
    assert.ok(C.nav.some((item) => item.label === 'Access' && item.href === '/pricing'), 'nav uses "Access" for /pricing')
    assert.ok(C.footer.links.every((item) => item.label !== 'Pricing'), 'footer replaces Pricing')
    assert.ok(C.footer.links.some((item) => item.label === 'Access' && item.href === '/pricing'), 'footer uses "Access" for /pricing')
    assert.equal(C.pages.present.close.pricing, 'Access', 'present close plan link replaced with "Access"')
    assert.equal(C.pricingHome.fullLink, 'Access', 'pricingHome fullLink replaced with "Access"')
    const pMeta = JSON.stringify(C.pages.pricing.metadata)
    assert.doesNotMatch(pMeta, /\$20|\$50|\$100|Pricing|top-up/i, 'v3-uat-content pricing metadata omits prices')
    // Remove claims about graph, queues, or team features
    const serializedAll = JSON.stringify(C)
    assert.doesNotMatch(serializedAll, /knowledge graph/i, 'zero knowledge graph claims in v3-uat-content')
    assert.doesNotMatch(serializedAll, /join a graph/i, 'zero graph claims in v3-uat-content')
    assert.doesNotMatch(serializedAll, /early-access queue|priority generation queue|\bqueue\b/i, 'zero queue claims in v3-uat-content')
    assert.doesNotMatch(serializedAll, /Team workspaces and shared templates|Can my team share templates/i, 'zero team-feature claims in v3-uat-content')

    // 7d. home.tsx ON: Pricing removed, section totals updated (9 without realDeck, 10 with realDeck)
    for (const realDeckUrl of ['', 'https://deckster.xyz/p/demo']) {
      const seenSections = []
      const mkSection = (name) => (props) => {
        seenSections.push({ name, n: props.n, total: props.total })
        return React.createElement('section', { 'data-section': name, 'data-n': props.n, 'data-total': props.total })
      }
      const homeMod = loadTs(FILES.home, {
        env: INVITE_ON,
        deps: {
          '@/components/marketing/v3-uat/home/Start': { Start: mkSection('Start') },
          '@/components/marketing/v3-uat/ZoomBuild': { ZoomBuild: mkSection('ZoomBuild') },
          '@/components/marketing/v3-uat/home/Bring': { Bring: mkSection('Bring') },
          '@/components/marketing/v3-uat/home/Knowledge': { Knowledge: mkSection('Knowledge') },
          '@/components/marketing/v3-uat/home/Experts': { Experts: mkSection('Experts') },
          '@/components/marketing/v3-uat/home/Themes': { Themes: mkSection('Themes') },
          '@/components/marketing/v3-uat/home/Present': { Present: mkSection('Present') },
          '@/components/marketing/v3-uat/home/RealDeck': { RealDeck: mkSection('RealDeck') },
          '@/components/marketing/v3-uat/home/Gallery': { Gallery: mkSection('Gallery') },
          '@/components/marketing/v3-uat/home/Pricing': { Pricing: mkSection('Pricing') },
          '@/components/marketing/v3-uat/home/Begin': { Begin: mkSection('Begin') },
          '@/components/marketing/v3-uat/StatusPill': { statusOf: () => 'beta' },
          '@/lib/marketing/v3-uat-view': {
            V3_CONTENT: { ...C, realDeck: { ...C.realDeck, url: realDeckUrl } },
            showcaseAlt: () => 'alt',
          },
        },
      })
      const hRoot = mountTree(React.createElement(homeMod.UatHomePage, {}))
      const expectedTotal = realDeckUrl ? 10 : 9
      assert.equal(seenSections.some((s) => s.name === 'Pricing'), false, `Pricing removed from home (realDeck=${Boolean(realDeckUrl)})`)
      assert.equal(seenSections.length, expectedTotal, `section count equals ${expectedTotal}`)
      seenSections.forEach((s, i) => {
        assert.equal(s.n, i + 1, `${s.name} index is ${i + 1}`)
        assert.equal(s.total, expectedTotal, `${s.name} total is ${expectedTotal}`)
      })
      hRoot.unmount()
    }
  })

  await check('8. CA2-2427 / CA2-2565 OFF parity across all 7 nonliteral values vs 11002c39 + exact strip recovery', async () => {
    const baseUsageLib = loadUsageLib({}, gitShow(BASE_COMMIT, FILES.usageLib))
    const baseRedirects = await loadNextRedirects({}, gitShow(BASE_COMMIT, FILES.nextConfig))
    const baseUatContent = loadTs(FILES.uatContent, {
      source: gitShow(BASE_COMMIT, FILES.uatContent),
      env: {},
      deps: { '@/lib/marketing/homepage-v2-content': { AGENT_TEAM: { find: () => ({ color: '#000000' }) } } },
    }).V3_CONTENT

    for (const val of NONLITERAL_FLAG_VALUES) {
      const env = val === undefined ? {} : { [FLAG]: val }
      const lib = loadUsageLib(env)
      assert.deepEqual(plain(lib.nextPlanUp('free')), plain(baseUsageLib.nextPlanUp('free')), `OFF (${JSON.stringify(val)}): nextPlanUp('free') parity`)
      assert.deepEqual(plain(lib.nextPlanUp(undefined)), plain(baseUsageLib.nextPlanUp(undefined)), `OFF (${JSON.stringify(val)}): nextPlanUp(undefined) parity`)
      assert.deepEqual(plain(lib.refusalCopy('credits_exhausted', 'pro')), plain(baseUsageLib.refusalCopy('credits_exhausted', 'pro')), `OFF (${JSON.stringify(val)}): refusalCopy parity`)
      const redirs = await loadNextRedirects(env)
      assert.deepEqual(plain(redirs), plain(baseRedirects), `OFF (${JSON.stringify(val)}): next.config.mjs redirects parity`)
      const content = loadTs(FILES.uatContent, {
        env,
        deps: { '@/lib/marketing/homepage-v2-content': { AGENT_TEAM: { find: () => ({ color: '#000000' }) } } },
      }).V3_CONTENT
      assert.deepEqual(plain(content), plain(baseUatContent), `OFF (${JSON.stringify(val)}): v3-uat-content parity`)
    }

    // Billing page OFF parity (pro + free)
    for (const [tier, sub] of [['free', null], ['pro', { tier: 'pro', status: 'active', billingCycle: 'monthly', currentPeriodEnd: '2027-02-15T12:00:00.000Z', cancelAtPeriodEnd: false }]]) {
      const headRes = renderBillingPage({ env: {}, user: { id: 'u1', name: 'Ada', email: 'a@b.test', tier }, subscription: sub, canManage: false })
      const baseRes = renderBillingPage({ source: gitShow(BASE_COMMIT, FILES.billing), usageLibSource: gitShow(BASE_COMMIT, FILES.usageLib), env: {}, user: { id: 'u1', name: 'Ada', email: 'a@b.test', tier }, subscription: sub, canManage: false })
      await settleMicrotasks()
      headRes.root.flush(); baseRes.root.flush()
      assert.equal(textOf(headRes.root.tree), textOf(baseRes.root.tree), `OFF Billing (${tier}) matches 11002c39`)
      headRes.root.unmount(); baseRes.root.unmount()
    }

    // Exact strip recovery to BASE_COMMIT
    const { stripNoCheckout077, NO_CHECKOUT_077_FILES } = await import('./studio-077-no-checkout-strip.mjs')
    const { stripCostAlerts080Later } = await import('./studio-080-cost-alerts-strip.mjs')
    const { stripErrorPage079Later } = await import('./studio-079-error-page-strip.mjs')
    const { stripDraftWhileBusy078Later } = await import('./studio-078-draft-while-busy-strip.mjs')
    assert.ok(NO_CHECKOUT_077_FILES.length >= 11, 'strip lists all modified Piece 077 product files')
    for (const rel of NO_CHECKOUT_077_FILES) {
      const headText = stripDraftWhileBusy078Later(rel, stripErrorPage079Later(rel, stripCostAlerts080Later(rel, readFile(rel))))
      const baseText = gitShow(BASE_COMMIT, rel)
      const stripped = stripNoCheckout077(rel, headText)
      assert.equal(stripped, baseText, `stripNoCheckout077(${rel}) recovers 11002c39 byte-for-byte`)
    }
  })
} finally {
  releaseNetwork()
}

console.log(`Piece 077 summary: ${passed} passed, ${failed} failed`)
if (failed > 0) process.exitCode = 1
