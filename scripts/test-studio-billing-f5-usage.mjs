// Proof for L-BILLING F5 + Usage page + Piece 076 ("Show one spendable balance in credits", E15-3, E15-11).
// Run: node scripts/test-studio-billing-f5-usage.mjs
//
// Historical L-BILLING F5 checks (A-K) preserved + Piece 076 behavioral `creditParity` suite (L):
//   A  flag-off scope & .env.example defaults
//   B  no leakage (tokens, provider cost, margin, model ids, Stripe) + single /api/usage/quota read (no separate wallet fetch / Router card)
//   C  refusal copy present with next steps
//   D  flag is exact "true"
//   E  mutants caught
//   F  Builder wiring strip identity
//   G  code -> screen refusalKind mapping
//   H  legacy precheck 404 allowed
//   I  two independent flags (NEXT_PUBLIC_STUDIO_USAGE_PAGE vs NEXT_PUBLIC_STUDIO_QUOTA_SCREENS)
//   J  UTC month boundaries
//   K  monthly-only refusal copy/mapping
//   L  Piece 076 `creditParity`:
//      L1 CA2-2427 OFF parity vs a733f5c9 across all recorded UAT flags ON & all non-'true' spellings + bare-VM
//      L2 `creditParity` across all 4 surfaces (Usage, Billing, Account menus [legacy + P2], Builder strip):
//         - coupon-only (cap 0 -> allowance bar hidden, wallet formatted via formatCredits, never summed; cap 0 + empty wallet -> plan_required)
//         - spent plan (remaining 0 + wallet separate, enforced period reset only, actual refusal reason, never-sum-balances admission parity)
//         - empty wallet (active plan remaining + wallet 0 separate, enforced period reset only)
//         - unavailable response ("Usage unavailable" + working Retry on all 4 surfaces)
//         - deleted session + stage < 4 + missing/empty finalPresentationId + other owner excluded in /api/account/usage, no /3 denominator on Billing
//         - middleware.ts /usage protection ON vs OFF
//      L3 Negative-control mutants & exact-once strip helper recovery of a733f5c9 (once Commit 2 strip helper exists)
//
// Zero Chrome, zero Playwright, zero next build, zero live network/DB/paid calls. Strips all GIT_* env vars (CA2-2460 §F).
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import dns from 'node:dns'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import net from 'node:net'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import * as strip from './studio-billing-f5-usage-strip.mjs'
import * as registry from './studio-later-changes.mjs'
import * as tierGuardStrip from './studio-tier-update-guard-strip.mjs'
import { installHostNetworkGuard } from './studio-chat-harness/fake-env.mjs'

const require = createRequire(import.meta.url)
const ts = require('typescript')

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const BASE = strip.BASE_COMMIT
const HEAD = 'HEAD'
const PIECE_076_BASE = 'a733f5c9effa21fbdae2d381e0f3cf9d54964341'

// Force non-UTC local timezone to prove UTC reset dates never shift into local calendar days.
process.env.TZ = 'America/New_York'

const releaseNetwork = installHostNetworkGuard(net, dns)

function cleanGitEnv() {
  const out = {}
  for (const [k, v] of Object.entries(process.env)) {
    if (!k.startsWith('GIT_')) out[k] = v
  }
  return out
}

const git = (...a) =>
  execFileSync('/opt/homebrew/bin/git', a, {
    cwd: ROOT,
    env: cleanGitEnv(),
    encoding: 'utf8',
    maxBuffer: 64 << 20,
  })

function hasRef(ref) {
  try {
    execFileSync('/opt/homebrew/bin/git', ['rev-parse', '--verify', `${ref}^{commit}`], {
      cwd: ROOT,
      env: cleanGitEnv(),
      stdio: ['ignore', 'pipe', 'ignore'],
    })
    return true
  } catch {
    return false
  }
}

const readFile = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8')
const baseCache = new Map()
function readAt(ref, rel) {
  const key = `${ref}:${rel}`
  if (!baseCache.has(key)) baseCache.set(key, git('show', `${ref}:${rel}`))
  return baseCache.get(key)
}

let fails = 0
let passes = 0
const ok = (cond, msg) => {
  if (!cond) {
    fails++
    console.error('FAIL', msg)
  } else {
    passes++
    console.log('ok  ', msg)
  }
}

// =============================================================================
// Sections A-K: Historical L-BILLING F5 + Usage page checks (preserved & updated for 076)
// =============================================================================

// A (scope vs Piece 076 base a733f5c9 + historical F5 .env.example defaults preserved)
const PIECE_076_ALLOWED_FILES = new Set([
  'app/(app)/usage/page.tsx',
  'app/api/account/usage/route.ts',
  'lib/studio-billing-usage.ts',
  'middleware.ts',
  'components/user-profile-menu.tsx',
  'components/user-profile-menu-p2.tsx',
  'components/builder/token-usage-strip.tsx',
  'app/(app)/billing/page.tsx',
  'hooks/use-quota.ts',
  'scripts/test-studio-billing-f5-usage.mjs',
  'scripts/studio-076-spendable-credits-strip.mjs',
  'scripts/studio-later-changes.mjs',
  'scripts/studio-app-text-strip.mjs',
  'scripts/test-order-real-limit-051-studio.mjs',
  'scripts/test-order-stop-capability-057.mjs',
])
const PIECE_076_SCOPE_END = hasRef('60c232b1') ? '60c232b1' : HEAD
const changedSince076Base = git('diff', '--name-only', `${PIECE_076_BASE}..${PIECE_076_SCOPE_END}`).split('\n').filter(Boolean)
const stray = changedSince076Base.filter(f => !PIECE_076_ALLOWED_FILES.has(f))
ok(stray.length === 0, `A: only authorized 076 files changed vs ${PIECE_076_BASE.slice(0, 8)} (stray: ${stray.join(', ')})`)
const envText = readFile('.env.example')
const base076Env = readAt(PIECE_076_BASE, '.env.example')
const ownEnv = [strip.BILLING_F5_USAGE_ENV_BLOCK, strip.BILLING_F5_QUOTA_SCREENS_ENV_BLOCK]
ok(
  envText === base076Env && ownEnv.every(block => envText.includes(block.trim())),
  'A: .env.example untouched vs base and retains both F5 flag blocks',
)
ok(/^NEXT_PUBLIC_STUDIO_QUOTA_SCREENS="false"$/m.test(strip.BILLING_F5_QUOTA_SCREENS_ENV_BLOCK), 'A: quota screens env default "false"')
ok(/^NEXT_PUBLIC_STUDIO_USAGE_PAGE="false"$/m.test(strip.BILLING_F5_USAGE_ENV_BLOCK), 'A: env default "false"')
ok(registry.LATER_CHANGE_FILES.has('lib/studio-billing-usage.ts'), 'A: registered in studio-later-changes')

// B
const UI = ['lib/studio-billing-usage.ts', 'components/billing/quota-refusal.tsx', 'app/(app)/usage/page.tsx']
const LEAK = /\btokens?\b|provider[_ ]?cost|margin|\bstripe\b|\b(gpt|claude|gemini|llama|sonnet|opus|haiku)\b|model[_ ]?id|_usd\b|monthTokens|lifetimeSpend/i
const codeOnly = t => t.split('\n').filter(l => !/^\s*(\/\/|\/\*\*.*\*\/\s*$|\*)/.test(l)).join('\n')
const leaks = src => LEAK.test(codeOnly(src))
for (const f of UI) ok(!leaks(readFile(f)), `B: no cost/token/model leakage in ${f}`)
const lib = readFile('lib/studio-billing-usage.ts')
const page = readFile('app/(app)/usage/page.tsx')
ok(
  (lib.match(/fetch\w*\("[^"]*"/g) || []).every(c => c.includes('/api/wallet/precheck')) &&
    !/api\/wallet\/debit|stripe/i.test(codeOnly(page)),
  'B: page never calls debit or stripe',
)
// Piece 076 (E15-3, E15-11): /usage reads Studio /api/usage/quota ONLY (no separate /api/wallet/balance fetch, no Router StudioUsageCredits card).
ok(
  /\/api\/usage\/quota/.test(codeOnly(page)) &&
    !/\/api\/wallet\/balance/.test(codeOnly(page)) &&
    !/StudioUsageCredits/.test(codeOnly(page)),
  'B (076): Usage page reads /api/usage/quota only (no separate /api/wallet/balance request, no Router StudioUsageCredits card)',
)
ok(/PRICING_TIERS/.test(lib) && !/\$\d/.test(codeOnly(lib).replace(/\$\{/g, '')), 'B: prices only from PRICING_TIERS (no price literal)')

// C
const copyOk = src => ['out of credits', 'Top up credits', 'Upgrade to', 'image limit', 'higher plan'].every(w => src.includes(w))
ok(copyOk(lib), 'C: refusal copy present with Top up / Upgrade next steps')
for (const code of ['credits_exhausted', 'QUOTA_EXCEEDED', 'image_cap_reached', 'model_not_in_plan', 'PLAN_REQUIRED']) {
  ok(lib.includes(`"${code}"`), `C: maps ${code}`)
}

// D
const flagOk = src => /value === "true"/.test(src) && !/value == "true"|Boolean\(value\)|!!value/.test(src)
ok(flagOk(lib), 'D: flag is exact "true"')
ok(/if \(!isStudioUsagePageOn\(\)\) notFound\(\)/.test(page), 'D: page 404s when off')
ok(/if \(!isStudioQuotaScreensOn\(\)\) return null/.test(readFile('components/billing/quota-refusal.tsx')), 'D: refusal renders nothing when QUOTA_SCREENS off')

// E mutants
ok(leaks(lib + '\nconst x = q.totals.monthTokens'), 'E: leak check catches monthTokens')
ok(leaks(lib + '\nconst m = "gpt-4o"'), 'E: leak check catches a model id')
ok(!copyOk(lib.replace('Top up credits', 'Buy more')), 'E: copy check catches a missing Top up step')
ok(!flagOk(lib.replace('value === "true"', 'Boolean(value)')), 'E: flag check catches a truthy flag')

// F follow-up: Builder wiring
const BASE2 = hasRef('origin/studio-v4-dev-preparation-code') ? 'origin/studio-v4-dev-preparation-code' : BASE
for (const rel of strip.BILLING_F5_USAGE_FILES) {
  const head = registry.stripLaterChanges(rel, git('show', `${HEAD}:${rel}`))
  const base = registry.stripLaterChanges(rel, git('show', `${BASE2}:${rel}`))
  ok(
    strip.stripBillingF5Usage(rel, git('show', `${HEAD}:${rel}`)) === git('show', `${BASE2}:${rel}`) || head === base,
    `F: ${rel} minus marked lines is the base (flag-off identity)`,
  )
  if (BASE2 !== BASE) {
    const added = git('diff', '-U0', `${BASE2}..${HEAD}`, '--', rel)
      .split('\n')
      .filter(l => /^[+-]/.test(l) && !/^(\+\+\+|---) /.test(l))
    const laterOnly = (() => {
      const t = git('show', `${HEAD}:${rel}`)
      const after = registry.LATER_STRIPS.slice(registry.LATER_STRIPS.indexOf(strip.stripBillingF5Usage) + 1)
        .reduce((x, f) => f(rel, x), t)
        .split('\n')
      return new Set(t.split('\n').filter(l => !after.includes(l)))
    })()
    ok(
      added.filter(l => !(l.startsWith('+') && laterOnly.has(l.slice(1)))).every(l => l.startsWith('+') && strip.BILLING_F5_USAGE_MARKER_RE.test(l)),
      `F: ${rel} changes are marked insertions only`,
    )
  }
}
const hook = readFile('hooks/use-deckster-websocket-v2.ts')
ok(/if \(rawMessage\.type === 'error'\) announceQuotaRefusal\(payload\.code\)/.test(hook), 'F: error frame code goes to the refusal screen')
ok(/if \(isStudioQuotaScreensOn\(\) && !\(await walletPrecheckAllows\(\)\)\) return false/.test(hook), 'F: send path prechecks only when on')

// G code -> screen
const map = {
  QUOTA_EXCEEDED: 'credits_exhausted',
  credits_exhausted: 'credits_exhausted',
  PLAN_REQUIRED: 'plan_required',
  model_not_in_plan: 'plan_required',
  image_cap_reached: 'image_cap_reached',
  wallet_capped: 'wallet_capped',
}
const kindOf = (src, code) => {
  const sw = src.slice(src.indexOf('export function refusalKind'))
  const m = sw
    .slice(0, sw.indexOf('default:'))
    .split('\n')
    .find(l => l.includes(`"${code}"`))
  return m && (m.match(/return "(\w+)"/) || [])[1]
}
const mapOk = src => Object.entries(map).every(([c, k]) => kindOf(src, c) === k)
ok(mapOk(lib), 'G: each code maps to the right screen')
ok(lib.includes('case "wallet_capped":') && lib.includes('Not enough credits to start'), 'G: wallet_capped has its own screen')

// H precheck: 404 allowed (legacy)
const preOk = src => {
  const f = src.slice(src.indexOf('export function precheckAllows'))
  const body = f.slice(0, f.indexOf('\n}\n'))
  return /status === 402 \|\| status === 403/.test(body) && /return \{ ok: true \}/.test(body) && !/404/.test(body)
}
ok(preOk(lib), 'H: a precheck 404 (or any non-402/403) counts as allowed')
ok(/catch \{\s*return true/.test(lib), 'H: a precheck network failure counts as allowed')

// I two independent flags (PK ruling 4 Nov)
const overlay = readFile('components/billing/builder-quota-refusal.tsx')
const refusal = readFile('components/billing/quota-refusal.tsx')
const flagsOk = ({ lib: l, page: p, overlay: o, refusal: r, hook: h }) =>
  /process\.env\.NEXT_PUBLIC_STUDIO_USAGE_PAGE/.test(l) &&
  /process\.env\.NEXT_PUBLIC_STUDIO_QUOTA_SCREENS/.test(l) &&
  /export function isStudioQuotaScreensOn\(value[^\n]*\n\s*return value === "true"/.test(l) &&
  /if \(!isStudioUsagePageOn\(\)\) notFound\(\)/.test(p) &&
  !/isStudioQuotaScreensOn\(\)\) notFound/.test(p) &&
  /const out = isStudioQuotaScreensOn\(\) && /.test(p) &&
  !/isStudioUsagePageOn/.test(o + r + h) &&
  /announceQuotaRefusal[\s\S]*?if \(!isStudioQuotaScreensOn\(\)/.test(l) &&
  /walletPrecheckAllows[\s\S]*?if \(!isStudioQuotaScreensOn\(\)\) return true/.test(l)
const parts = { lib, page, overlay, refusal, hook }
ok(flagsOk(parts), 'I: Usage page on USAGE_PAGE; screens, overlay, hook lines and precheck on QUOTA_SCREENS; each independent')

// J UTC month boundaries
const fnSrc = lib.slice(lib.indexOf('export function utcMonthPeriod'), lib.indexOf('\n}\n', lib.indexOf('export function utcMonthPeriod')) + 2)
const loadPeriod = src =>
  new Function(
    `${src
      .replace('export function', 'function')
      .replace('(now: Date = new Date()): { start: Date; end: Date; label: string }', '(now = new Date())')
      .replace('(d: Date)', '(d)')}; return utcMonthPeriod`,
  )()
const periodOk = fn => {
  const a = fn(new Date('2026-11-30T23:59:00Z'))
  const b = fn(new Date('2026-12-01T00:00:00Z'))
  const c = fn(new Date('2026-12-31T23:59:59Z'))
  return (
    a.start.toISOString() === '2026-11-01T00:00:00.000Z' &&
    a.end.toISOString() === '2026-12-01T00:00:00.000Z' &&
    b.start.toISOString() === '2026-12-01T00:00:00.000Z' &&
    b.end.toISOString() === '2027-01-01T00:00:00.000Z' &&
    c.start.getTime() === b.start.getTime() &&
    /Nov 30, 2026 \(UTC\)$/.test(a.label) &&
    /^Dec 1, 2026/.test(b.label)
  )
}
ok(periodOk(loadPeriod(fnSrc)), 'J: UTC month: 2026-11-30T23:59Z is November, 2026-12-01T00:00Z is December; label in UTC')
ok(/utcMonthPeriod\(\)\.label/.test(page), 'J: the Usage page labels the period')

// K monthly refusal copy/mapping only
const noShortCaps = src => !/daily|weekly|today|cap_reached"|"cap_reached/i.test(codeOnly(src).replace(/image_cap_reached/g, ''))
const refusalSlice = lib.slice(lib.indexOf('export function refusalKind'), lib.indexOf('export const QUOTA_REFUSAL_EVENT'))
ok(noShortCaps(refusalSlice) && noShortCaps(page) && noShortCaps(refusal) && noShortCaps(overlay), 'K: no daily/weekly refusal copy or mapping')

// Historical E mutants
ok(!flagsOk({ ...parts, overlay: overlay.replace(/isStudioQuotaScreensOn/g, 'isStudioUsagePageOn') }), 'E: flag check catches the overlay on the wrong flag')
ok(!flagsOk({ ...parts, page: page.replace('const out = isStudioQuotaScreensOn() && ', 'const out = ') }), 'E: flag check catches an ungated Usage refusal box')
ok(
  !periodOk(
    loadPeriod(
      fnSrc.replace(/Date\.UTC\((now\.getUTCFullYear\(\), now\.getUTCMonth\(\)(?: \+ 1)?, 1)\)/g, '$1').replace(/getUTC(FullYear|Month)/g, 'get$1'),
    ),
  ) || process.env.TZ === 'UTC',
  'E: period check catches local-time months (skipped under TZ=UTC)',
)
ok(!periodOk(loadPeriod(fnSrc.replace('now.getUTCMonth() + 1, 1', 'now.getUTCMonth() + 1, 0'))), 'E: period check catches a wrong end boundary')
ok(!noShortCaps(refusalSlice + '\n    case "daily_cap_reached": return "cap_reached"'), 'E: monthly-only check catches a daily mapping')
ok(!mapOk(lib.replace('case "wallet_capped": return "wallet_capped"', 'case "wallet_capped": return "plan_required"')), 'E: map check catches a wrong screen')
ok(!preOk(lib.replace('status === 402 || status === 403', 'status === 402 || status === 403 || status === 404')), 'E: precheck check catches 404 as a refusal')
ok(strip.stripBillingF5Usage('app/builder/page.tsx', 'a\nb // BILLING-F5-USAGE\n') === 'a\n', 'E: strip removes a marked line')
ok(strip.stripBillingF5Usage('app/builder/page.tsx', 'b // BILLING-F5-USAGE-X\n') !== '', 'E: strip keeps a non-token marker')

// =============================================================================
// Section L: Piece 076 ("Show one spendable balance in credits", E15-3, E15-11)
//            Behavioral `creditParity` across all 4 surfaces + /api/account/usage + middleware.ts
// =============================================================================

const NON_TRUE_VALUES = [undefined, '', 'false', '0', '1', 'TRUE', 'True', ' true', 'true ']
const UAT_RECORDED_FLAGS = {
  WALLET_DEBIT_SOURCE: 'flat_strict',
  NEXT_PUBLIC_STUDIO_QUOTA_SCREENS: 'true',
  NEXT_PUBLIC_STUDIO_V4_SHELL: 'true',
  NEXT_PUBLIC_STUDIO_V4_TOKENS: 'true',
  NEXT_PUBLIC_STUDIO_P2_PROFILE_MENU: 'true',
  NEXT_PUBLIC_STUDIO_P2_ACCOUNT: 'true',
  NEXT_PUBLIC_STUDIO_P2_POLISH: 'true',
  NEXT_PUBLIC_COUPON_AUTH_ENABLED: 'true',
  NEXT_PUBLIC_STUDIO_USAGE_CREDITS: 'true',
  NEXT_PUBLIC_STUDIO_LAUNCH_WORDING: 'false',
}

const FIXED_NOW = new Date('2026-12-15T12:00:00.000Z')
class FixedDate extends Date {
  constructor(...args) {
    super(...(args.length ? args : [FIXED_NOW.getTime()]))
  }
  static now() {
    return FIXED_NOW.getTime()
  }
}

const transpileCache = new Map()
function transpile(source, filename) {
  const key = `${filename}\0${source}`
  if (!transpileCache.has(key)) {
    const out = ts.transpileModule(source, {
      fileName: filename,
      reportDiagnostics: true,
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true,
      },
    })
    const errs = (out.diagnostics ?? []).filter(d => d.category === ts.DiagnosticCategory.Error)
    assert.equal(errs.length, 0, `${filename} compiles without syntax errors`)
    transpileCache.set(key, out.outputText)
  }
  return transpileCache.get(key)
}

const jsx = (type, props, key) => ({ type, props: props ?? {}, ...(key === undefined ? {} : { key }) })
const JSX_RUNTIME = { jsx, jsxs: jsx, Fragment: 'Fragment' }
const iconNames = new Proxy({}, { get: (_target, key) => (key === '__esModule' ? false : String(key)) })

function isElement(v) {
  return Boolean(v && typeof v === 'object' && 'type' in v && 'props' in v)
}

function expand(v) {
  if (Array.isArray(v)) return v.map(expand)
  if (!isElement(v)) return v
  if (typeof v.type === 'function') return expand(v.type(v.props))
  return {
    ...v,
    props: Object.fromEntries(Object.entries(v.props).map(([k, val]) => [k, k === 'children' ? expand(val) : val])),
  }
}

function allNodes(v, out = []) {
  if (!v) return out
  if (Array.isArray(v)) {
    for (const item of v) allNodes(item, out)
    return out
  }
  if (typeof v === 'object' && 'props' in v) {
    out.push(v)
    allNodes(v.props?.children, out)
  }
  return out
}

function treeText(v) {
  if (v == null || typeof v === 'boolean') return ''
  if (Array.isArray(v)) return v.map(treeText).filter(Boolean).join(' ')
  if (typeof v === 'object' && 'props' in v) return treeText(v.props?.children)
  return String(v)
}

const normText = v => treeText(v).replace(/\s+/g, ' ').trim()
const serializeTree = v =>
  JSON.stringify(v, (key, item) => {
    if (key === 'children' && Array.isArray(item)) {
      const kept = item.filter(x => x !== false && x !== undefined && x !== null)
      return kept.length === 1 ? kept[0] : kept
    }
    return typeof item === 'function' ? '[fn]' : item === undefined ? '__undefined__' : item
  })

function makeReact() {
  const slots = []
  const effects = []
  const cleanups = []
  let cursor = 0
  return {
    reset() {
      cursor = 0
    },
    flushEffects() {
      while (effects.length) {
        const cleanup = effects.shift()()
        if (typeof cleanup === 'function') cleanups.push(cleanup)
      }
    },
    async settle(n = 30) {
      this.flushEffects()
      for (let i = 0; i < n; i++) await Promise.resolve()
    },
    unmount() {
      while (cleanups.length) cleanups.shift()()
    },
    api: {
      Suspense: 'Suspense',
      useState(init) {
        const i = cursor++
        if (!(i in slots)) slots[i] = { value: typeof init === 'function' ? init() : init }
        return [
          slots[i].value,
          val => {
            slots[i].value = typeof val === 'function' ? val(slots[i].value) : val
          },
        ]
      },
      useRef(init) {
        const i = cursor++
        return (slots[i] ||= { current: init })
      },
      useCallback: fn => fn,
      useMemo: fn => fn(),
      useEffect(fn, deps) {
        const i = cursor++
        const prev = slots[i]
        if (!prev || !deps || deps.some((x, idx) => !Object.is(x, prev.deps?.[idx]))) {
          slots[i] = { deps }
          effects.push(fn)
        }
      },
    },
  }
}

function createLoader({ sourceOf, env = {}, bareVm = false, deps = {}, globals = {} }) {
  const cache = new Map()
  function load(rel) {
    if (cache.has(rel)) return cache.get(rel).exports
    const src = sourceOf(rel)
    const mod = { exports: {} }
    cache.set(rel, mod)
    const req = spec => {
      if (spec in deps) return deps[spec]
      if (spec === 'react/jsx-runtime') return JSX_RUNTIME
      if (spec.endsWith('.css')) return {}
      if (spec === 'lucide-react') return iconNames
      if (spec === '@/lib/utils') return { cn: (...a) => a.filter(Boolean).join(' ') }
      if (spec === '@/lib/marketing/homepage-v2-pricing') return load('lib/marketing/homepage-v2-pricing.ts')
      if (spec === '@/lib/studio-billing-usage') return load('lib/studio-billing-usage.ts')
      if (spec === '@/lib/studio-billing') return load('lib/studio-billing.ts')
      if (spec === '@/lib/studio-profile-menu') return load('lib/studio-profile-menu.ts')
      if (spec === '@/lib/studio-p2-polish') return load('lib/studio-p2-polish.ts')
      if (spec === '@/lib/quota/build-quota') return load('lib/quota/build-quota.ts')
      if (spec === '@/lib/api-hardening-core') return load('lib/api-hardening-core.ts')
      if (spec === '@/lib/studio-phone-polish') return { studioPhoneMenuCloseFocus: () => {} }
      if (spec === '@/lib/ws-bq-refresh') return { requestBqClaimRefresh: () => undefined }
      if (spec === '@/components/user-profile-menu-p2') return load('components/user-profile-menu-p2.tsx')
      if (spec === '@/components/billing/studio-billing-capacity') return load('components/billing/studio-billing-capacity.tsx')
      if (spec === '@/components/studio-usage-credits') return { StudioUsageCredits: props => jsx('StudioUsageCredits', props) }
      if (spec === '@/components/builder/studio-introduction') {
        return { useStudioAboutReplay: () => ({ onCloseAutoFocus: undefined, intro: null, requestFromAbout: undefined }) }
      }
      if (spec.startsWith('@/components/')) return iconNames
      if (spec === 'next/link') return { __esModule: true, default: props => jsx('a', props) }
      throw new Error(`Unexpected import ${spec} in ${rel}`)
    }
    const sandbox = {
      module: mod,
      exports: mod.exports,
      require: req,
      Date: FixedDate,
      URL,
      console,
      performance: { now: () => 0 },
      requestAnimationFrame: () => 1,
      cancelAnimationFrame: () => {},
      setTimeout: () => 1,
      clearTimeout: () => {},
      ...globals,
    }
    if (!bareVm) sandbox.process = { env: { ...env } }
    vm.runInNewContext(transpile(src, rel), sandbox, { filename: rel })
    return mod.exports
  }
  return { load }
}

// Fixtures for all 5 Piece 076 scenarios (exact /api/usage/quota shapes from lib/quota/quota.ts + 051)
const QUOTA_FIXTURES = {
  couponOnly: {
    tier: 'free',
    tierLabel: 'Free',
    caps: { monthlyCents: 0, weeklyCents: 0, dailyCents: 0 },
    spent: { monthlyCents: 0, weeklyCents: 0, dailyCents: 0 },
    remainingPct: { daily: 0, weekly: 0, monthly: 0 },
    flags: { dailyNear: false, dailyAt: false, weeklyNear: false, weeklyAt: false, monthlyNear: false, monthlyAt: true },
    walletBalanceCents: 500,
    resetAt: {
      daily: '2026-12-16T05:00:00.000Z',
      weekly: '2026-12-21T05:00:00.000Z',
      monthly: '2027-01-01T00:00:00.000Z',
    },
    totals: { monthTokens: 0, monthSpendCents: 0, lifetimeTokens: 0, lifetimeSpendCents: 0 },
  },
  couponOnlyEmpty: {
    tier: 'free',
    tierLabel: 'Free',
    caps: { monthlyCents: 0, weeklyCents: 0, dailyCents: 0 },
    spent: { monthlyCents: 0, weeklyCents: 0, dailyCents: 0 },
    remainingPct: { daily: 0, weekly: 0, monthly: 0 },
    flags: { dailyNear: false, dailyAt: false, weeklyNear: false, weeklyAt: false, monthlyNear: false, monthlyAt: true },
    walletBalanceCents: 0,
    resetAt: {
      daily: '2026-12-16T05:00:00.000Z',
      weekly: '2026-12-21T05:00:00.000Z',
      monthly: '2027-01-01T00:00:00.000Z',
    },
    totals: { monthTokens: 0, monthSpendCents: 0, lifetimeTokens: 0, lifetimeSpendCents: 0 },
  },
  spentPlanWithWallet: {
    tier: 'starter',
    tierLabel: 'Starter',
    caps: { monthlyCents: 2000, weeklyCents: 500, dailyCents: 250 },
    spent: { monthlyCents: 2000, weeklyCents: 2000, dailyCents: 2000 },
    remainingPct: { daily: 0, weekly: 0, monthly: 0 },
    flags: { dailyNear: false, dailyAt: false, weeklyNear: false, weeklyAt: false, monthlyNear: false, monthlyAt: true },
    walletBalanceCents: 350,
    resetAt: {
      daily: '2026-12-16T05:00:00.000Z',
      weekly: '2026-12-21T05:00:00.000Z',
      monthly: '2027-01-01T00:00:00.000Z',
    },
    totals: { monthTokens: 200000, monthSpendCents: 2000, lifetimeTokens: 200000, lifetimeSpendCents: 2000 },
  },
  spentPlanEmptyWallet: {
    tier: 'starter',
    tierLabel: 'Starter',
    caps: { monthlyCents: 2000, weeklyCents: 500, dailyCents: 250 },
    spent: { monthlyCents: 2000, weeklyCents: 2000, dailyCents: 2000 },
    remainingPct: { daily: 0, weekly: 0, monthly: 0 },
    flags: { dailyNear: false, dailyAt: false, weeklyNear: false, weeklyAt: false, monthlyNear: false, monthlyAt: true },
    walletBalanceCents: 0,
    resetAt: {
      daily: '2026-12-16T05:00:00.000Z',
      weekly: '2026-12-21T05:00:00.000Z',
      monthly: '2027-01-01T00:00:00.000Z',
    },
    totals: { monthTokens: 200000, monthSpendCents: 2000, lifetimeTokens: 200000, lifetimeSpendCents: 2000 },
  },
  emptyWalletActivePlan: {
    tier: 'pro',
    tierLabel: 'Pro',
    caps: { monthlyCents: 5000, weeklyCents: 1250, dailyCents: 625 },
    spent: { monthlyCents: 1200, weeklyCents: 400, dailyCents: 100 },
    remainingPct: { daily: 0.76, weekly: 0.76, monthly: 0.76 },
    flags: { dailyNear: false, dailyAt: false, weeklyNear: false, weeklyAt: false, monthlyNear: false, monthlyAt: false },
    walletBalanceCents: 0,
    resetAt: {
      daily: '2026-12-16T05:00:00.000Z',
      weekly: '2026-12-21T05:00:00.000Z',
      monthly: '2027-01-01T00:00:00.000Z',
    },
    totals: { monthTokens: 120000, monthSpendCents: 1200, lifetimeTokens: 120000, lifetimeSpendCents: 1200 },
  },
  // Never-sum-balances edge case 1: sub-cent remainder (< 1 cent) with empty wallet -> blocked!
  subCentRemainderBlocked: {
    tier: 'starter',
    tierLabel: 'Starter',
    caps: { monthlyCents: 2000, weeklyCents: 500, dailyCents: 250 },
    spent: { monthlyCents: 1999.4, weeklyCents: 1999.4, dailyCents: 1999.4 },
    remainingPct: { daily: 0.0003, weekly: 0.0003, monthly: 0.0003 },
    flags: { dailyNear: false, dailyAt: false, weeklyNear: false, weeklyAt: false, monthlyNear: false, monthlyAt: true },
    walletBalanceCents: 0,
    resetAt: {
      daily: '2026-12-16T05:00:00.000Z',
      weekly: '2026-12-21T05:00:00.000Z',
      monthly: '2027-01-01T00:00:00.000Z',
    },
    totals: { monthTokens: 199940, monthSpendCents: 1999.4, lifetimeTokens: 199940, lifetimeSpendCents: 1999.4 },
  },
  // Never-sum-balances edge case 2: non-flat_strict daily cap hit while monthly has 1750 left & wallet 0 -> blocked with daily_limit!
  dailyBlockedLegacy: {
    tier: 'starter',
    tierLabel: 'Starter',
    caps: { monthlyCents: 2000, weeklyCents: 500, dailyCents: 250 },
    spent: { monthlyCents: 250, weeklyCents: 250, dailyCents: 250 },
    remainingPct: { daily: 0, weekly: 0.5, monthly: 0.875 },
    flags: { dailyNear: false, dailyAt: true, weeklyNear: false, weeklyAt: false },
    walletBalanceCents: 0,
    resetAt: {
      daily: '2026-12-16T05:00:00.000Z',
      weekly: '2026-12-21T05:00:00.000Z',
    },
    totals: { monthTokens: 25000, monthSpendCents: 250, lifetimeTokens: 25000, lifetimeSpendCents: 250 },
  },
}

const TOKEN_USAGE_FIXTURE = {
  session: { total_tokens: 14283 },
  turn: { total_tokens: 934 },
  coverage: 'full',
  action_type: 'build',
}

// Surface runners (execute the REAL source files in VM!)
async function runUsagePage({ sourceOf, env, fetchImpl }) {
  const react = makeReact()
  const fetchCalls = []
  let threwNotFound = false
  const loader = createLoader({
    sourceOf,
    env,
    deps: {
      react: react.api,
      'next/navigation': {
        notFound() {
          const e = new Error('NEXT_NOT_FOUND')
          e.code = 'NEXT_NOT_FOUND'
          throw e
        },
      },
    },
    globals: {
      fetch: async (url, init) => {
        fetchCalls.push({ url, init })
        return fetchImpl(url, init)
      },
    },
  })
  const mod = loader.load('app/(app)/usage/page.tsx')
  const render = () => {
    react.reset()
    return expand(mod.default())
  }
  let tree = null
  try {
    tree = render()
  } catch (err) {
    if (err?.code === 'NEXT_NOT_FOUND' || err?.message === 'NEXT_NOT_FOUND') {
      threwNotFound = true
      return { threwNotFound, tree: null, fetchCalls, render, settle: () => react.settle() }
    }
    throw err
  }
  await react.settle()
  tree = render()
  return { threwNotFound, tree, fetchCalls, render, settle: () => react.settle() }
}

async function runBillingPage({ sourceOf, env, user = { id: 'u1', name: 'Ada Morgan', email: 'ada@example.invalid', tier: 'free' }, coupon = true, fetchImpl, walletBalanceCents = 9999 }) {
  const react = makeReact()
  const fetchCalls = []
  const navCalls = []
  const loader = createLoader({
    sourceOf,
    env,
    deps: {
      react: react.api,
      '@/hooks/use-auth': { useAuth: () => ({ user, isLoading: false }) },
      '@/hooks/use-subscription': { useSubscription: () => ({ subscription: null, isLoading: false, isActive: false, isPro: false }) },
      '@/hooks/use-wallet': {
        useWallet: () => ({
          isLoading: false,
          balanceCents: walletBalanceCents,
          transactions: [{ id: 't1', type: 'credit', amountCents: 500, reason: 'coupon_redemption', createdAt: '2026-12-10T00:00:00.000Z' }],
        }),
      },
      '@/lib/config': { features: { couponAuthEnabled: coupon } },
      'next/navigation': { useRouter: () => ({ push: p => navCalls.push(p) }), useSearchParams: () => ({ get: () => null }) },
    },
    globals: {
      fetch: async (url, init) => {
        fetchCalls.push({ url, init })
        return fetchImpl(url, init)
      },
    },
  })
  const mod = loader.load('app/(app)/billing/page.tsx')
  const contentEl = mod.default().props.children
  const render = () => {
    react.reset()
    return expand(contentEl.type(contentEl.props))
  }
  render()
  await react.settle()
  const tree = render()
  return { tree, fetchCalls, navCalls, render, settle: () => react.settle() }
}

async function runAccountMenu({ sourceOf, env, p2 = true, user = { id: 'u1', name: 'Ada Morgan', email: 'ada@example.invalid', tier: 'free', image: null }, fetchImpl }) {
  const react = makeReact()
  const fetchCalls = []
  const navCalls = []
  const fullEnv = {
    ...env,
    NEXT_PUBLIC_STUDIO_V4_SHELL: p2 ? 'true' : env.NEXT_PUBLIC_STUDIO_V4_SHELL ?? 'false',
    NEXT_PUBLIC_STUDIO_P2_PROFILE_MENU: p2 ? 'true' : 'false',
  }
  const loader = createLoader({
    sourceOf,
    env: fullEnv,
    deps: {
      react: react.api,
      '@/hooks/use-auth': { useAuth: () => ({ user, logout: async () => {}, isLoading: false }) },
      'next/navigation': { useRouter: () => ({ push: p => navCalls.push(p) }) },
      'next-themes': { useTheme: () => ({ theme: 'light', setTheme: () => {} }) },
    },
    globals: {
      fetch: async (url, init) => {
        fetchCalls.push({ url, init })
        return fetchImpl(url, init)
      },
    },
  })
  const mod = loader.load('components/user-profile-menu.tsx')
  const render = () => {
    react.reset()
    return expand(mod.UserProfileMenu({ studioLabels: true, studioPalette: p2 }))
  }
  let tree = render()
  // Open dropdown to trigger fetchQuota effect
  const dropdown = allNodes(tree).find(n => n.type === 'DropdownMenu')
  assert.ok(dropdown?.props?.onOpenChange, 'DropdownMenu exposes onOpenChange')
  dropdown.props.onOpenChange(true)
  render()
  await react.settle()
  tree = render()
  // If legacy UsageRemaining toggle exists, expand it too so we inspect its inner credit details
  const toggleBtn = allNodes(tree).find(n => n.props?.['data-studio-v4-profile-role'] === 'usage' && typeof n.props?.onClick === 'function')
  if (toggleBtn) {
    toggleBtn.props.onClick({ preventDefault() {}, stopPropagation() {} })
    tree = render()
  }
  return { tree, fetchCalls, navCalls, render, settle: () => react.settle() }
}

async function runTokenUsageStrip({ sourceOf, env, quotaProp, tokenUsage = TOKEN_USAGE_FIXTURE, displayMode = 'all', onTopUp = () => {}, fetchImpl }) {
  const react = makeReact()
  const fetchCalls = []
  const loader = createLoader({
    sourceOf,
    env,
    deps: { react: react.api },
    globals: {
      fetch: async (url, init) => {
        fetchCalls.push({ url, init })
        if (!fetchImpl) throw new Error(`unexpected fetch ${url}`)
        return fetchImpl(url, init)
      },
    },
  })
  const mod = loader.load('components/builder/token-usage-strip.tsx')
  const render = (overrideQuota = quotaProp) => {
    react.reset()
    return expand(mod.TokenUsageStrip({ tokenUsage, quota: overrideQuota, onTopUp, displayMode }))
  }
  const firstRenderTree = render()
  await react.settle()
  const tree = render()
  return { firstRenderTree, tree, fetchCalls, render, settle: () => react.settle() }
}

async function runAccountUsageRoute({ sourceOf, env, userId = 'u1', sessions }) {
  const capturedWhere = []
  function matchesWhere(row, where) {
    if (!where) return true
    for (const [k, cond] of Object.entries(where)) {
      if (k === 'AND') {
        const list = Array.isArray(cond) ? cond : [cond]
        if (!list.every(sub => matchesWhere(row, sub))) return false
        continue
      }
      if (k === 'OR') {
        const list = Array.isArray(cond) ? cond : [cond]
        if (!list.some(sub => matchesWhere(row, sub))) return false
        continue
      }
      if (k === 'NOT') {
        const list = Array.isArray(cond) ? cond : [cond]
        if (list.some(sub => matchesWhere(row, sub))) return false
        continue
      }
      const val = row[k]
      if (cond && typeof cond === 'object' && !Array.isArray(cond)) {
        if ('not' in cond && val === cond.not) return false
        if ('gte' in cond && !(typeof val === 'number' && val >= cond.gte)) return false
        if ('gt' in cond && !(typeof val === 'number' && val > cond.gt)) return false
        if ('equals' in cond && val !== cond.equals) return false
        if ('in' in cond && !cond.in.includes(val)) return false
        if ('notIn' in cond && cond.notIn.includes(val)) return false
      } else if (val !== cond) {
        return false
      }
    }
    return true
  }
  const loader = createLoader({
    sourceOf,
    env,
    deps: {
      'next/server': { NextResponse: { json: (body, init) => ({ status: init?.status ?? 200, body }) } },
      'next-auth': { getServerSession: async () => (userId ? { user: { id: userId } } : null) },
      '@/lib/auth-options': { authOptions: {} },
      '@/lib/prisma': {
        prisma: {
          chatSession: {
            count: async ({ where }) => {
              capturedWhere.push(where)
              return sessions.filter(row => matchesWhere(row, where)).length
            },
          },
          uploadedFile: {
            aggregate: async () => ({ _sum: { fileSize: 4096 } }),
          },
        },
      },
    },
  })
  const mod = loader.load('app/api/account/usage/route.ts')
  const res = await mod.GET()
  return { res, capturedWhere }
}

async function runMiddleware({ sourceOf, env, pathname, token }) {
  const withAuth = (handler, opts) => req => {
    const allowed = opts?.callbacks?.authorized ? opts.callbacks.authorized({ token: req.nextauth.token }) : Boolean(req.nextauth.token)
    if (!allowed) {
      return { kind: 'redirect', url: `https://studio.test${opts?.pages?.signIn ?? '/auth/signin'}?callbackUrl=${encodeURIComponent(pathname)}` }
    }
    return handler(req)
  }
  const loader = createLoader({
    sourceOf,
    env,
    deps: {
      'next-auth/middleware': { withAuth },
      'next/server': {
        NextResponse: {
          next: () => ({ kind: 'next' }),
          redirect: url => ({ kind: 'redirect', url: String(url) }),
        },
      },
    },
  })
  const mod = loader.load('middleware.ts')
  const matcher = mod.config?.matcher ?? []
  const matchesNextPattern = (pattern, p) => {
    if (pattern.endsWith('/:path*')) {
      const prefix = pattern.slice(0, -'/:path*'.length)
      return p === prefix || p.startsWith(`${prefix}/`)
    }
    return p === pattern
  }
  const matched = matcher.some(pattern => matchesNextPattern(pattern, pathname))
  if (!matched) {
    return { result: { kind: 'next' }, matcher, matched: false }
  }
  const req = { nextUrl: { pathname }, url: `https://studio.test${pathname}`, nextauth: { token } }
  return { result: await mod.default(req, {}), matcher, matched: true }
}

const SESSION_ROWS = [
  { id: 's1', userId: 'u1', status: 'active', currentStage: 4, finalPresentationId: 'pres_1' },
  { id: 's2', userId: 'u1', status: 'archived', currentStage: 5, finalPresentationId: 'pres_2' },
  { id: 's3', userId: 'u1', status: 'deleted', currentStage: 4, finalPresentationId: 'pres_del' },
  { id: 's4', userId: 'u1', status: 'active', currentStage: 3, finalPresentationId: 'pres_s3' },
  { id: 's5', userId: 'u1', status: 'active', currentStage: 4, finalPresentationId: null },
  { id: 's6', userId: 'u1', status: 'active', currentStage: 4, finalPresentationId: '' },
  { id: 's7', userId: 'u2', status: 'active', currentStage: 4, finalPresentationId: 'pres_other' },
]

async function creditParity() {
  const headSource = rel => readFile(rel)
  const baseSource = rel => readAt(PIECE_076_BASE, rel)

  // ---------------------------------------------------------------------------
  // L1. CA2-2427 OFF parity vs a733f5c9 (all recorded UAT flags ON + non-'true' spellings + bare-VM)
  // ---------------------------------------------------------------------------
  for (const val of NON_TRUE_VALUES) {
    const env = { ...UAT_RECORDED_FLAGS }
    if (val === undefined) delete env.NEXT_PUBLIC_STUDIO_USAGE_PAGE
    else env.NEXT_PUBLIC_STUDIO_USAGE_PAGE = val

    // middleware.ts: /usage passes through when OFF (no auth redirect -> hits notFound 404, identical to a733f5c9!)
    const mwHead = await runMiddleware({ sourceOf: headSource, env, pathname: '/usage', token: null })
    assert.deepEqual(mwHead.result, { kind: 'next' }, `L1 OFF (${JSON.stringify(val)}): middleware passes /usage through when OFF`)
    const mwBuilderHead = await runMiddleware({ sourceOf: headSource, env, pathname: '/builder', token: null })
    const mwBuilderBase = await runMiddleware({ sourceOf: baseSource, env, pathname: '/builder', token: null })
    assert.deepEqual(mwBuilderHead.result, mwBuilderBase.result, `L1 OFF (${JSON.stringify(val)}): /builder middleware identical to a733f5c9`)

    // app/(app)/usage/page.tsx: 404 when OFF
    const uHead = await runUsagePage({ sourceOf: headSource, env, fetchImpl: async () => { throw new Error('no fetch when off') } })
    assert.equal(uHead.threwNotFound, true, `L1 OFF (${JSON.stringify(val)}): /usage throws notFound()`)

    // app/api/account/usage/route.ts: identical count (6 owned rows) when OFF
    const auHead = await runAccountUsageRoute({ sourceOf: headSource, env, sessions: SESSION_ROWS })
    const auBase = await runAccountUsageRoute({ sourceOf: baseSource, env, sessions: SESSION_ROWS })
    assert.deepEqual(JSON.parse(JSON.stringify(auHead.res)), JSON.parse(JSON.stringify(auBase.res)), `L1 OFF (${JSON.stringify(val)}): /api/account/usage response identical to a733f5c9`)
    assert.deepEqual(JSON.parse(JSON.stringify(auHead.capturedWhere)), JSON.parse(JSON.stringify(auBase.capturedWhere)), `L1 OFF (${JSON.stringify(val)}): /api/account/usage Prisma filter identical to a733f5c9`)
  }

  // Representative OFF parity across all 4 UI surfaces (tree + fetch equality with a733f5c9 under UAT flags)
  for (const val of [undefined, 'false', '1', 'TRUE']) {
    const env = { ...UAT_RECORDED_FLAGS }
    if (val === undefined) delete env.NEXT_PUBLIC_STUDIO_USAGE_PAGE
    else env.NEXT_PUBLIC_STUDIO_USAGE_PAGE = val

    const qFetch = async url => {
      if (url === '/api/usage/quota') return { ok: true, json: async () => QUOTA_FIXTURES.spentPlanWithWallet }
      if (url === '/api/account/usage') return { ok: true, json: async () => ({ presentationCount: 6, storageBytes: 4096 }) }
      return { ok: true, json: async () => ({ invoices: [] }) }
    }

    const bHead = await runBillingPage({ sourceOf: headSource, env, fetchImpl: qFetch })
    const bBase = await runBillingPage({ sourceOf: baseSource, env, fetchImpl: qFetch })
    assert.equal(serializeTree(bHead.tree), serializeTree(bBase.tree), `L1 OFF (${JSON.stringify(val)}): billing/page.tsx tree equals a733f5c9`)
    assert.deepEqual(bHead.fetchCalls.map(c => c.url), bBase.fetchCalls.map(c => c.url), `L1 OFF (${JSON.stringify(val)}): billing/page.tsx fetches equal a733f5c9`)

    for (const p2 of [false, true]) {
      const mHead = await runAccountMenu({ sourceOf: headSource, env, p2, fetchImpl: qFetch })
      const mBase = await runAccountMenu({ sourceOf: baseSource, env, p2, fetchImpl: qFetch })
      assert.equal(serializeTree(mHead.tree), serializeTree(mBase.tree), `L1 OFF (${JSON.stringify(val)}, p2=${p2}): account menu tree equals a733f5c9`)
      assert.deepEqual(mHead.fetchCalls.map(c => c.url), mBase.fetchCalls.map(c => c.url), `L1 OFF (${JSON.stringify(val)}, p2=${p2}): account menu fetches equal a733f5c9`)
    }

    for (const mode of ['all', 'counter', 'warning']) {
      const qProp = { status: QUOTA_FIXTURES.spentPlanEmptyWallet, isLoading: false, capped: true, refetch: async () => {} }
      const tHead = await runTokenUsageStrip({ sourceOf: headSource, env, quotaProp: qProp, displayMode: mode })
      const tBase = await runTokenUsageStrip({ sourceOf: baseSource, env, quotaProp: qProp, displayMode: mode })
      assert.equal(serializeTree(tHead.tree), serializeTree(tBase.tree), `L1 OFF (${JSON.stringify(val)}, mode=${mode}): token-usage-strip tree equals a733f5c9`)
    }
  }

  // Bare-VM safety (process undefined must default OFF and never throw)
  {
    const bareLib = createLoader({ sourceOf: headSource, bareVm: true }).load('lib/studio-billing-usage.ts')
    assert.equal(bareLib.isStudioUsagePageOn(), false, 'L1 bare-VM: isStudioUsagePageOn() returns false without throwing')
  }
  ok(true, 'L1: CA2-2427 OFF parity vs a733f5c9 verified across all 8 files, all UAT flags ON, all non-true spellings, and bare-VM')

  // ---------------------------------------------------------------------------
  // L2. creditParity ON (NEXT_PUBLIC_STUDIO_USAGE_PAGE === 'true')
  // ---------------------------------------------------------------------------
  const ENV_ON = {
    ...UAT_RECORDED_FLAGS,
    NEXT_PUBLIC_STUDIO_USAGE_PAGE: 'true',
    NEXT_PUBLIC_STUDIO_BUILD_QUOTA_STRICT_ENABLED: 'true',
  }

  const libOn = createLoader({ sourceOf: headSource, env: ENV_ON }).load('lib/studio-billing-usage.ts')
  const bqStrict = createLoader({
    sourceOf: headSource,
    env: { STUDIO_BUILD_QUOTA_STRICT_ENABLED: 'true', WALLET_DEBIT_SOURCE: 'flat_strict' },
  }).load('lib/quota/build-quota.ts')
  const bqLegacy = createLoader({
    sourceOf: headSource,
    env: { STUDIO_BUILD_QUOTA_STRICT_ENABLED: 'true', WALLET_DEBIT_SOURCE: 'flat' },
  }).load('lib/quota/build-quota.ts')

  assert.equal(typeof libOn.spendableCreditsView, 'function', 'L2: lib/studio-billing-usage exports spendableCreditsView')

  // Admission parity table (single source of truth matching isBuildBlockedByQuota / buildQuotaClaimFromStatus!)
  for (const [name, q, bqMod] of [
    ['couponOnly', QUOTA_FIXTURES.couponOnly, bqStrict],
    ['couponOnlyEmpty', QUOTA_FIXTURES.couponOnlyEmpty, bqStrict],
    ['spentPlanWithWallet', QUOTA_FIXTURES.spentPlanWithWallet, bqStrict],
    ['spentPlanEmptyWallet', QUOTA_FIXTURES.spentPlanEmptyWallet, bqStrict],
    ['emptyWalletActivePlan', QUOTA_FIXTURES.emptyWalletActivePlan, bqStrict],
    ['subCentRemainderBlocked', QUOTA_FIXTURES.subCentRemainderBlocked, bqStrict],
    ['dailyBlockedLegacy', QUOTA_FIXTURES.dailyBlockedLegacy, bqLegacy],
  ]) {
    const view = libOn.spendableCreditsView(q, { now: FIXED_NOW })
    const claim = bqMod.buildQuotaClaimFromStatus(q)
    assert.ok(view, `L2 admission (${name}): view non-null`)
    assert.equal(view.blocked, claim.ok === false, `L2 admission (${name}): blocked matches buildQuotaClaimFromStatus`)
    assert.equal(view.refusalReason, claim.r, `L2 admission (${name}): refusalReason matches actual claim.r (${claim.r})`)
    if (claim.reset) {
      assert.equal(view.resetAtIso, claim.reset, `L2 admission (${name}): resetAtIso matches enforced claim.reset`)
    }
  }
  // Sub-cent remainder: formatted as "under 1" via formatCredits, still blocked (never summed)
  const subView = libOn.spendableCreditsView(QUOTA_FIXTURES.subCentRemainderBlocked, { now: FIXED_NOW })
  assert.equal(subView.allowanceRemainingText, 'under 1', 'L2 sub-cent: formatCredits produces "under 1"')
  assert.equal(subView.blocked, true, 'L2 sub-cent: blocked when < 1 cent left and wallet 0')
  // Coupon-only: cap 0 hides allowance bar & clears reset
  const couponView = libOn.spendableCreditsView(QUOTA_FIXTURES.couponOnly, { now: FIXED_NOW })
  assert.equal(couponView.hasAllowanceCap, false, 'L2 coupon-only: hasAllowanceCap is false')
  assert.equal(couponView.allowanceRemainingFraction, null, 'L2 coupon-only: no allowance fraction')
  assert.equal(couponView.resetAtIso, null, 'L2 coupon-only: no reset time when cap is 0')
  assert.equal(couponView.walletText, '500', 'L2 coupon-only: wallet formatted as 500')
  assert.equal(couponView.blocked, false, 'L2 coupon-only: wallet > 0 allowed')
  ok(true, 'L2a: spendableCreditsView matches admission (isBuildBlockedByQuota / buildQuotaClaimFromStatus) across all 7 scenarios')

  // Helper to run all 4 surfaces on the exact same /api/usage/quota payload
  async function renderAllFourViews(quotaPayload, { accountCount = 2 } = {}) {
    const mkFetch = () => async url => {
      if (url === '/api/usage/quota') {
        if (quotaPayload === 'ERR_500') return { ok: false, status: 500, json: async () => ({ error: 'boom' }) }
        if (quotaPayload === 'THROW') throw new Error('network down')
        return { ok: true, status: 200, json: async () => quotaPayload }
      }
      if (url === '/api/account/usage') return { ok: true, status: 200, json: async () => ({ presentationCount: accountCount, storageBytes: 4096 }) }
      if (url === '/api/billing/invoices') return { ok: true, status: 200, json: async () => ({ invoices: [] }) }
      throw new Error(`Unexpected fetch URL: ${url}`)
    }
    const tier = quotaPayload && typeof quotaPayload === 'object' ? quotaPayload.tier : 'free'
    const usage = await runUsagePage({ sourceOf: headSource, env: ENV_ON, fetchImpl: mkFetch() })
    const billing = await runBillingPage({
      sourceOf: headSource,
      env: ENV_ON,
      user: { id: 'u1', name: 'Ada Morgan', email: 'ada@example.invalid', tier },
      coupon: true,
      walletBalanceCents: 999999, // Deliberately conflicting value to prove Billing reads quota.walletBalanceCents, NOT stale wallet!
      fetchImpl: mkFetch(),
    })
    const accountLegacy = await runAccountMenu({
      sourceOf: headSource,
      env: ENV_ON,
      p2: false,
      user: { id: 'u1', name: 'Ada Morgan', email: 'ada@example.invalid', tier, image: null },
      fetchImpl: mkFetch(),
    })
    const accountP2 = await runAccountMenu({
      sourceOf: headSource,
      env: ENV_ON,
      p2: true,
      user: { id: 'u1', name: 'Ada Morgan', email: 'ada@example.invalid', tier, image: null },
      fetchImpl: mkFetch(),
    })
    const isErr = quotaPayload === 'ERR_500' || quotaPayload === 'THROW'
    let builderRetries = 0
    const builderAll = await runTokenUsageStrip({
      sourceOf: headSource,
      env: ENV_ON,
      quotaProp: {
        status: isErr ? null : quotaPayload,
        isLoading: false,
        capped: !isErr && libOn.spendableCreditsView(quotaPayload, { now: FIXED_NOW })?.blocked === true,
        refetch: async () => {
          builderRetries++
        },
      },
      displayMode: 'all',
    })
    const builderCounter = await runTokenUsageStrip({
      sourceOf: headSource,
      env: ENV_ON,
      quotaProp: undefined,
      displayMode: 'counter',
      fetchImpl: mkFetch(),
    })
    const builderWarning = await runTokenUsageStrip({
      sourceOf: headSource,
      env: ENV_ON,
      quotaProp: {
        status: isErr ? null : quotaPayload,
        isLoading: false,
        capped: !isErr && libOn.spendableCreditsView(quotaPayload, { now: FIXED_NOW })?.blocked === true,
        refetch: async () => {
          builderRetries++
        },
      },
      displayMode: 'warning',
    })
    return { usage, billing, accountLegacy, accountP2, builderAll, builderCounter, builderWarning, getBuilderRetries: () => builderRetries }
  }

  // --- Scenario 1: coupon-only (cap 0, wallet 500) ---
  {
    const views = await renderAllFourViews(QUOTA_FIXTURES.couponOnly)
    // Usage page: single /api/usage/quota read only, NO /api/wallet/balance, NO StudioUsageCredits!
    assert.deepEqual(views.usage.fetchCalls.map(c => c.url), ['/api/usage/quota'], 'L2 coupon-only: Usage fetches ONLY /api/usage/quota')
    assert.equal(allNodes(views.usage.tree).filter(n => n.type === 'StudioUsageCredits').length, 0, 'L2 coupon-only: Router StudioUsageCredits card removed')

    const surfaces = [
      ['Usage', views.usage.tree],
      ['Billing', views.billing.tree],
      ['Account (legacy)', views.accountLegacy.tree],
      ['Account (P2)', views.accountP2.tree],
      ['Builder (all)', views.builderAll.tree],
      ['Builder (counter)', views.builderCounter.tree],
    ]
    for (const [label, tree] of surfaces) {
      const txt = normText(tree)
      assert.match(txt, /500 credits/, `L2 coupon-only (${label}): shows exact wallet "500 credits"`)
      assert.doesNotMatch(txt, /\$5\.00|\$9,999\.99|\$9999\.99/, `L2 coupon-only (${label}): no dollar wallet balance`)
      assert.doesNotMatch(txt, /tokens this session|14,283/, `L2 coupon-only (${label}): no raw Builder token total`)
      assert.equal(
        allNodes(tree).filter(n => n.props?.role === 'progressbar').length,
        0,
        `L2 coupon-only (${label}): allowance progressbar is HIDDEN when cap is 0`,
      )
      assert.doesNotMatch(txt, /Resets Dec 16|Resets Dec 21|Resets Jan 1/, `L2 coupon-only (${label}): no period reset shown when cap is 0`)
    }
    // Links to /usage on Billing + BOTH Account menus!
    assert.ok(allNodes(views.billing.tree).some(n => n.props?.href === '/usage'), 'L2 coupon-only: Billing links to /usage')
    assert.ok(
      allNodes(views.accountLegacy.tree).some(
        n => n.props?.href === '/usage' || n.props?.['data-testid'] === 'account-menu-usage-link',
      ),
      'L2 coupon-only: legacy Account menu links to /usage',
    )
    assert.ok(
      allNodes(views.accountP2.tree).some(
        n => n.props?.['data-studio-p2-row'] === 'usage' || n.props?.['data-studio-p2-row'] === 'usage-nav',
      ),
      'L2 coupon-only: P2 Account menu links to /usage',
    )
    // Verify clicking P2 & legacy menu Usage items actually navigates to /usage!
    const p2UsageItem = allNodes(views.accountP2.tree).find(n => n.props?.['data-studio-p2-row'] === 'usage-nav' || n.props?.['data-studio-p2-row'] === 'usage')
    p2UsageItem.props.onClick()
    assert.ok(views.accountP2.navCalls.includes('/usage'), 'L2 coupon-only: P2 Account menu Usage row navigates to /usage')
    const legUsageItem = allNodes(views.accountLegacy.tree).find(n => n.props?.['data-testid'] === 'account-menu-usage-link')
    legUsageItem.props.onClick()
    assert.ok(views.accountLegacy.navCalls.includes('/usage'), 'L2 coupon-only: legacy Account menu Usage item navigates to /usage')

    // Coupon-only + empty wallet -> actual refusal reason is plan_required ("This needs a higher plan")!
    const emptyCoupon = await renderAllFourViews(QUOTA_FIXTURES.couponOnlyEmpty)
    assert.match(normText(emptyCoupon.usage.tree), /This needs a higher plan/, 'L2 coupon-only empty: Usage shows actual plan_required refusal')
    assert.match(normText(emptyCoupon.builderWarning.tree), /This needs a higher plan/, 'L2 coupon-only empty: Builder shows actual plan_required refusal')
    assert.equal(
      allNodes(emptyCoupon.usage.tree).find(n => n.props?.['data-testid'] === 'quota-refusal')?.props?.['data-refusal-reason'],
      'plan_required',
      'L2 coupon-only empty: refusal reason is plan_required (not credits_exhausted)',
    )
    ok(true, 'L2b: creditParity coupon-only passed across all 4 surfaces (allowance bar hidden, 500 credits parity, /usage links, plan_required when empty)')
  }

  // --- Scenario 2: spent plan (WITH wallet 350 AND WITH empty wallet 0) ---
  {
    const withWallet = await renderAllFourViews(QUOTA_FIXTURES.spentPlanWithWallet)
    for (const [label, tree] of [
      ['Usage', withWallet.usage.tree],
      ['Billing', withWallet.billing.tree],
      ['Account (legacy)', withWallet.accountLegacy.tree],
      ['Account (P2)', withWallet.accountP2.tree],
      ['Builder (all)', withWallet.builderAll.tree],
    ]) {
      const txt = normText(tree)
      assert.match(txt, /Plan credits left.*0 credits|0 credits/, `L2 spent-plan+wallet (${label}): shows 0 credits plan left`)
      assert.match(txt, /Top-up credits.*350 credits|350 credits/, `L2 spent-plan+wallet (${label}): shows 350 credits wallet separately`)
      assert.match(txt, /Jan 1/, `L2 spent-plan+wallet (${label}): shows enforced monthly reset (Jan 1 UTC)`)
      assert.doesNotMatch(txt, /Dec 16|Dec 21/, `L2 spent-plan+wallet (${label}): never shows non-enforced daily/weekly reset`)
      assert.doesNotMatch(txt, /You're out of credits|This needs a higher plan/, `L2 spent-plan+wallet (${label}): not refused when wallet > 0`)
    }
    // Usage & Billing & P2 Account show allowance progressbar (cap 2000 > 0)
    assert.equal(allNodes(withWallet.usage.tree).filter(n => n.props?.role === 'progressbar').length, 1, 'L2 spent-plan: Usage shows allowance bar when cap > 0')
    assert.equal(allNodes(withWallet.accountP2.tree).filter(n => n.props?.role === 'progressbar').length, 1, 'L2 spent-plan: P2 Account shows single enforced allowance bar')

    const noWallet = await renderAllFourViews(QUOTA_FIXTURES.spentPlanEmptyWallet)
    for (const [label, tree] of [
      ['Usage', noWallet.usage.tree],
      ['Billing', noWallet.billing.tree],
      ['Account (legacy)', noWallet.accountLegacy.tree],
      ['Account (P2)', noWallet.accountP2.tree],
      ['Builder (all)', noWallet.builderAll.tree],
    ]) {
      const txt = normText(tree)
      assert.match(txt, /0 credits/, `L2 spent-plan+empty (${label}): shows 0 credits`)
      assert.match(txt, /Jan 1/, `L2 spent-plan+empty (${label}): shows enforced monthly reset (Jan 1 UTC)`)
      assert.doesNotMatch(txt, /Dec 16|Dec 21/, `L2 spent-plan+empty (${label}): never leaks daily/weekly reset`)
    }
    assert.equal(
      allNodes(noWallet.usage.tree).find(n => n.props?.['data-testid'] === 'quota-refusal')?.props?.['data-refusal-reason'],
      'monthly_limit',
      'L2 spent-plan+empty: Usage records actual monthly_limit refusal reason',
    )
    assert.match(normText(noWallet.builderWarning.tree), /Monthly limit reached.*Jan 1/, 'L2 spent-plan+empty: Builder shows Monthly limit reached with enforced reset')
    ok(true, 'L2c: creditParity spent plan passed across all 4 surfaces (separate 0 + 350 credits, Jan 1 UTC enforced reset only, actual monthly_limit refusal)')
  }

  // --- Scenario 3: empty wallet (Pro active plan: 3,800 left, wallet 0) ---
  {
    const views = await renderAllFourViews(QUOTA_FIXTURES.emptyWalletActivePlan)
    for (const [label, tree] of [
      ['Usage', views.usage.tree],
      ['Billing', views.billing.tree],
      ['Account (legacy)', views.accountLegacy.tree],
      ['Account (P2)', views.accountP2.tree],
      ['Builder (all)', views.builderAll.tree],
      ['Builder (counter)', views.builderCounter.tree],
    ]) {
      const txt = normText(tree)
      assert.match(txt, /3,800 credits/, `L2 empty-wallet (${label}): shows exact "3,800 credits" plan left`)
      assert.match(txt, /0 credits/, `L2 empty-wallet (${label}): shows exact "0 credits" wallet separately`)
      assert.match(txt, /Jan 1/, `L2 empty-wallet (${label}): shows enforced monthly reset (Jan 1 UTC)`)
      assert.doesNotMatch(txt, /Dec 16|Dec 21/, `L2 empty-wallet (${label}): never leaks daily/weekly reset`)
      assert.doesNotMatch(txt, /tokens this session|14,283|\$0\.00/, `L2 empty-wallet (${label}): no tokens or dollar wallet balance`)
    }
    assert.equal(views.builderWarning.tree, null, 'L2 empty-wallet: Builder warning leaf stays quiet when healthy')
    ok(true, 'L2d: creditParity empty wallet passed across all 4 surfaces (3,800 credits + 0 credits separate, enforced Jan 1 reset)')
  }

  // --- Scenario 4: unavailable response ("Usage unavailable" + working Retry on ALL 4 surfaces!) ---
  {
    let mode = 'ERR_500'
    const dynamicFetch = async url => {
      if (url === '/api/usage/quota') {
        if (mode === 'ERR_500') return { ok: false, status: 500, json: async () => ({ error: 'down' }) }
        return { ok: true, status: 200, json: async () => QUOTA_FIXTURES.emptyWalletActivePlan }
      }
      if (url === '/api/account/usage') return { ok: true, status: 200, json: async () => ({ presentationCount: 2, storageBytes: 4096 }) }
      return { ok: true, status: 200, json: async () => ({ invoices: [] }) }
    }

    // Usage
    const u = await runUsagePage({ sourceOf: headSource, env: ENV_ON, fetchImpl: dynamicFetch })
    assert.match(normText(u.tree), /Usage unavailable/, 'L2 unavailable: Usage shows "Usage unavailable"')
    const uRetry = allNodes(u.tree).find(n => n.type === 'button' && normText(n) === 'Retry')
    assert.ok(uRetry, 'L2 unavailable: Usage has Retry button')
    mode = 'OK'
    uRetry.props.onClick()
    await u.settle()
    assert.match(normText(u.render()), /3,800 credits/, 'L2 unavailable: Usage Retry recovers to 3,800 credits')

    // Billing
    mode = 'ERR_500'
    const b = await runBillingPage({ sourceOf: headSource, env: ENV_ON, coupon: true, fetchImpl: dynamicFetch })
    assert.match(normText(b.tree), /Usage unavailable/, 'L2 unavailable: Billing shows "Usage unavailable"')
    const bRetry = allNodes(b.tree).find(n => n.type === 'button' && normText(n) === 'Retry')
    assert.ok(bRetry, 'L2 unavailable: Billing has Retry button')
    mode = 'OK'
    bRetry.props.onClick()
    await b.settle()
    assert.match(normText(b.render()), /3,800 credits/, 'L2 unavailable: Billing Retry recovers to 3,800 credits')

    // Account menus (legacy & P2)
    for (const p2 of [false, true]) {
      mode = 'ERR_500'
      const m = await runAccountMenu({ sourceOf: headSource, env: ENV_ON, p2, fetchImpl: dynamicFetch })
      assert.match(normText(m.tree), /Usage unavailable/, `L2 unavailable: Account menu (p2=${p2}) shows "Usage unavailable"`)
      const mRetry = allNodes(m.tree).find(n => n.type === 'button' && normText(n) === 'Retry')
      assert.ok(mRetry, `L2 unavailable: Account menu (p2=${p2}) has Retry button`)
      mode = 'OK'
      mRetry.props.onClick({ preventDefault() {}, stopPropagation() {} })
      await m.settle()
      assert.match(normText(m.render()), /3,800 credits/, `L2 unavailable: Account menu (p2=${p2}) Retry recovers to 3,800 credits`)
    }

    // Builder strip (all + warning + counter modes)
    for (const dMode of ['all', 'warning']) {
      let retried = 0
      const t = await runTokenUsageStrip({
        sourceOf: headSource,
        env: ENV_ON,
        quotaProp: { status: null, isLoading: false, capped: false, refetch: async () => { retried++ } },
        displayMode: dMode,
      })
      assert.match(normText(t.tree), /Usage unavailable/, `L2 unavailable: Builder strip (${dMode}) shows "Usage unavailable"`)
      const tRetry = allNodes(t.tree).find(n => n.type === 'button' && normText(n) === 'Retry')
      assert.ok(tRetry, `L2 unavailable: Builder strip (${dMode}) has Retry button`)
      tRetry.props.onClick()
      assert.equal(retried, 1, `L2 unavailable: Builder strip (${dMode}) Retry triggers quota.refetch()`)
    }
    mode = 'ERR_500'
    const tc = await runTokenUsageStrip({ sourceOf: headSource, env: ENV_ON, quotaProp: undefined, displayMode: 'counter', fetchImpl: dynamicFetch })
    assert.doesNotMatch(
      normText(tc.firstRenderTree),
      /Usage unavailable|Retry/,
      'L2 unavailable: Builder strip (counter, quota=undefined) must NOT flash "Usage unavailable" on render 1 before fetch runs',
    )
    assert.match(normText(tc.tree), /Usage unavailable/, 'L2 unavailable: Builder strip (counter) shows "Usage unavailable" after failed fetch')
    const tcRetry = allNodes(tc.tree).find(n => n.type === 'button' && normText(n) === 'Retry')
    assert.ok(tcRetry, 'L2 unavailable: Builder strip (counter) has Retry button')
    mode = 'OK'
    tcRetry.props.onClick()
    await tc.settle()
    assert.match(normText(tc.render()), /3,800 credits/, 'L2 unavailable: Builder strip (counter) Retry recovers to 3,800 credits')

    // Malformed HTTP 200 {} payload with quota=undefined must also stay silent on render 1 and show "Usage unavailable" + Retry once settled
    const tcMalformed = await runTokenUsageStrip({
      sourceOf: headSource,
      env: ENV_ON,
      quotaProp: undefined,
      displayMode: 'counter',
      fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({}) }),
    })
    assert.doesNotMatch(normText(tcMalformed.firstRenderTree), /Usage unavailable|Retry/, 'L2 unavailable: malformed counter render 1 stays quiet before fetch')
    assert.match(normText(tcMalformed.tree), /Usage unavailable/, 'L2 unavailable: malformed 200 {} shows "Usage unavailable"')
    assert.ok(allNodes(tcMalformed.tree).some(n => n.type === 'button' && normText(n) === 'Retry'), 'L2 unavailable: malformed 200 {} has Retry button')

    ok(true, 'L2e: creditParity unavailable response passed across all 4 surfaces ("Usage unavailable" + working Retry recovery)')
  }

  // --- Scenario 5: deleted session + stage < 4 + missing/empty finalPresentationId + other owner + NO / 3 denominator ---
  {
    const onRes = await runAccountUsageRoute({ sourceOf: headSource, env: ENV_ON, userId: 'u1', sessions: SESSION_ROWS })
    assert.equal(onRes.res.status, 200, 'L2 deleted-session: /api/account/usage returns 200')
    assert.equal(onRes.res.body.presentationCount, 2, 'L2 deleted-session: counts ONLY owned, nondeleted, stage >= 4, non-empty finalPresentationId (2 of 7)')
    assert.equal(onRes.res.body.storageBytes, 4096, 'L2 deleted-session: storageBytes preserved')

    // Billing renders count "2" with NO fixed "/ 3" denominator (and NO "/ Unlimited") for Free user!
    const billingFree = await runBillingPage({
      sourceOf: headSource,
      env: ENV_ON,
      user: { id: 'u1', name: 'Ada Morgan', email: 'ada@example.invalid', tier: 'free' },
      fetchImpl: async url => {
        if (url === '/api/usage/quota') return { ok: true, status: 200, json: async () => QUOTA_FIXTURES.couponOnly }
        if (url === '/api/account/usage') return { ok: true, status: 200, json: async () => onRes.res.body }
        return { ok: true, status: 200, json: async () => ({ invoices: [] }) }
      },
    })
    const bTxt = normText(billingFree.tree)
    assert.match(bTxt, /Presentations 2/, 'L2 deleted-session: Billing displays real presentation count "2"')
    assert.doesNotMatch(bTxt, /2\s*\/\s*3|\/\s*3\b|\/\s*Unlimited/, 'L2 deleted-session: fixed 3-deck denominator (and / Unlimited) removed on Billing')
    ok(true, 'L2f: creditParity deleted session & no /3 denominator passed (2/7 counted, deleted/stage<4/null/empty/other-owner excluded)')
  }

  // --- Scenario 6: middleware.ts /usage protection ON vs OFF ---
  {
    const signedOut = await runMiddleware({ sourceOf: headSource, env: ENV_ON, pathname: '/usage', token: null })
    assert.equal(signedOut.result.kind, 'redirect', 'L2 middleware ON: unauthenticated /usage redirects')
    assert.ok(signedOut.result.url.includes('/auth/signin'), 'L2 middleware ON: unauthenticated /usage -> /auth/signin')
    assert.ok(signedOut.matcher.includes('/usage/:path*'), 'L2 middleware: static matcher includes /usage/:path*')
    assert.ok(signedOut.matcher.includes('/admin/:path*'), 'L2 middleware: static matcher preserves /admin/:path*')
    assert.ok(!signedOut.matcher.some(m => m.startsWith('/auth/') || m.startsWith('/p/')), 'L2 middleware: keeps /auth/* and /p/* public')

    const subSignedOut = await runMiddleware({ sourceOf: headSource, env: ENV_ON, pathname: '/usage/details', token: null })
    assert.equal(subSignedOut.result.kind, 'redirect', 'L2 middleware ON: unauthenticated /usage/* redirects')

    const unapprovedPending = await runMiddleware({
      sourceOf: headSource,
      env: { ...ENV_ON, COUPON_AUTH_ENABLED: 'false' },
      pathname: '/usage',
      token: { id: 'u1', approved: false },
    })
    assert.deepEqual(unapprovedPending.result, { kind: 'redirect', url: 'https://studio.test/auth/pending' }, 'L2 middleware ON: unapproved /usage -> /auth/pending')

    const unapprovedRedeem = await runMiddleware({
      sourceOf: headSource,
      env: { ...ENV_ON, COUPON_AUTH_ENABLED: 'true' },
      pathname: '/usage',
      token: { id: 'u1', approved: false },
    })
    assert.deepEqual(unapprovedRedeem.result, { kind: 'redirect', url: 'https://studio.test/redeem' }, 'L2 middleware ON: unapproved /usage (coupon ON) -> /redeem')

    const approved = await runMiddleware({
      sourceOf: headSource,
      env: ENV_ON,
      pathname: '/usage',
      token: { id: 'u1', approved: true },
    })
    assert.deepEqual(approved.result, { kind: 'next' }, 'L2 middleware ON: approved /usage allowed')
    ok(true, 'L2g: middleware.ts /usage protection ON vs OFF verified')
  }

  // --- Scenario 7 (CA2-2527 §B.2): Retry when a turn receipt is missing MUST re-ask for the missing receipt ---
  {
    const WIDE_A = 'msg_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
    const WIDE_B = 'msg_bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'
    const RECEIPTS_ENV_ON = {
      ...ENV_ON,
      NEXT_PUBLIC_STUDIO_BUILD_QUOTA_STRICT_ENABLED: 'true',
      NEXT_PUBLIC_STUDIO_SERVER_TURN_RECEIPTS_ENABLED: 'true',
    }

    // 7a. Direct TokenUsageStrip: when missingReceipt=true, Retry calls quota.recheckMissingReceipt() (NOT only quota.refetch())
    {
      let refetchCalls = 0
      let recheckCalls = 0
      const t = await runTokenUsageStrip({
        sourceOf: headSource,
        env: RECEIPTS_ENV_ON,
        quotaProp: {
          status: QUOTA_FIXTURES.emptyWalletActivePlan,
          isLoading: false,
          capped: true,
          missingReceipt: true,
          refetch: async () => { refetchCalls++ },
          recheckMissingReceipt: async () => { recheckCalls++; return { ok: true } },
        },
        displayMode: 'all',
      })
      assert.match(normText(t.tree), /Usage unavailable/, 'L2h (076): missingReceipt shows "Usage unavailable"')
      const retryBtn = allNodes(t.tree).find(n => n.type === 'button' && normText(n) === 'Retry')
      assert.ok(retryBtn, 'L2h (076): missingReceipt shows Retry button')
      retryBtn.props.onClick()
      await t.settle()
      assert.equal(recheckCalls, 1, 'L2h (076): clicking Retry with missingReceipt=true MUST invoke recheckMissingReceipt()')
      assert.equal(refetchCalls, 0, 'L2h (076): clicking Retry with missingReceipt=true must NOT only call refetch()')
    }

    // 7b. End-to-end real useQuota + real TokenUsageStrip: missing receipt -> Retry while still missing (409) & errored (500) ->
    //     double-click dedupe & unblock when receipt arrives (200) -> 402 wallet_capped clears missingReceipt cleanly
    async function mountStripWithUseQuota({ env, messageId, fetchImpl, displayMode = 'all', initialUserId = 'u1' }) {
      const reactQuota = makeReact()
      const reactStrip = makeReact()
      const fetchCalls = []
      let currentUserId = initialUserId
      const trackedFetch = async (url, init) => {
        fetchCalls.push({ url: String(url), init })
        return fetchImpl(String(url), init)
      }
      const loaderQuota = createLoader({
        sourceOf: headSource,
        env,
        deps: {
          react: reactQuota.api,
          'next-auth/react': { useSession: () => ({ data: currentUserId ? { user: { id: currentUserId } } : null }) },
        },
        globals: { fetch: trackedFetch },
      })
      const loaderStrip = createLoader({
        sourceOf: headSource,
        env,
        deps: { react: reactStrip.api },
        globals: { fetch: trackedFetch },
      })
      const { useQuota } = loaderQuota.load('hooks/use-quota.ts')
      const { TokenUsageStrip } = loaderStrip.load('components/builder/token-usage-strip.tsx')
      let currentMessageId = messageId
      let currentUsage = TOKEN_USAGE_FIXTURE
      let latestQuota = null
      const render = () => {
        reactQuota.reset()
        latestQuota = useQuota(currentUsage, currentMessageId)
        reactStrip.reset()
        return expand(TokenUsageStrip({ tokenUsage: currentUsage, quota: latestQuota, displayMode }))
      }
      const settle = async () => {
        await reactQuota.settle()
        render()
        await reactStrip.settle()
        return render()
      }
      const setTurn = async (nextMessageId, turnTokens) => {
        currentMessageId = nextMessageId
        currentUsage = {
          ...TOKEN_USAGE_FIXTURE,
          turn: { ...TOKEN_USAGE_FIXTURE.turn, total_tokens: turnTokens },
        }
        render()
        return settle()
      }
      const setUser = async (nextUserId) => {
        currentUserId = nextUserId
        render()
        return settle()
      }
      render()
      const tree = await settle()
      return { tree, fetchCalls, render, settle, setTurn, setUser, getQuota: () => latestQuota }
    }

    let precheckMode = 'MISSING_409'
    let precheckDeferred = null
    const m1 = await mountStripWithUseQuota({
      env: RECEIPTS_ENV_ON,
      messageId: WIDE_A,
      fetchImpl: async (url) => {
        if (url === '/api/usage/quota') {
          return { ok: true, status: 200, json: async () => QUOTA_FIXTURES.emptyWalletActivePlan }
        }
        if (url === '/api/wallet/debit') {
          return {
            ok: false,
            status: 409,
            json: async () => ({
              code: 'missing_turn_receipt',
              refreshOnly: true,
              receiptFound: false,
              blocked: true,
              quota: QUOTA_FIXTURES.emptyWalletActivePlan,
            }),
          }
        }
        if (url.startsWith('/api/wallet/precheck')) {
          if (precheckDeferred) {
            const d = precheckDeferred
            precheckDeferred = null
            return d.promise
          }
          if (precheckMode === 'MISSING_409') {
            return { ok: false, status: 409, json: async () => ({ ok: false, checked: true, blocked: true, code: 'missing_turn_receipt' }) }
          }
          if (precheckMode === 'ERR_500') {
            return { ok: false, status: 500, json: async () => ({ error: 'Internal server error' }) }
          }
          if (precheckMode === 'THROW') {
            throw new Error('network down')
          }
          return { ok: true, status: 200, json: async () => ({ ok: true, checked: true }) }
        }
        throw new Error(`unexpected fetch ${url}`)
      },
    })

    assert.equal(m1.getQuota().missingReceipt, true, 'L2h: initial missing receipt blocks useQuota')
    assert.equal(m1.getQuota().capped, true, 'L2h: initial missing receipt sets capped=true')
    assert.equal(typeof m1.getQuota().recheckMissingReceipt, 'function', 'L2h: useQuota exposes recheckMissingReceipt when receipts ON')
    assert.match(normText(m1.tree), /Usage unavailable/, 'L2h: Builder strip shows "Usage unavailable" when receipt missing')

    // Click Retry while receipt is STILL missing (409) -> must call uncached GET /api/wallet/precheck?messageId=WIDE_A and stay blocked!
    const precheckCountBefore = m1.fetchCalls.filter(c => c.url.startsWith('/api/wallet/precheck')).length
    assert.equal(precheckCountBefore, 0)
    allNodes(m1.tree).find(n => n.type === 'button' && normText(n) === 'Retry').props.onClick()
    let tree1 = await m1.settle()
    const precheckCalls1 = m1.fetchCalls.filter(c => c.url.startsWith('/api/wallet/precheck'))
    assert.equal(precheckCalls1.length, 1, 'L2h: clicking Retry runs receipt precheck')
    assert.equal(precheckCalls1[0].url, `/api/wallet/precheck?messageId=${WIDE_A}`, 'L2h: Retry precheck asks for exact missing wide messageId')
    assert.equal(precheckCalls1[0].init?.method, 'GET', 'L2h: Retry precheck uses GET')
    assert.equal(precheckCalls1[0].init?.cache, 'no-store', 'L2h: Retry precheck is uncached')
    assert.equal(m1.getQuota().missingReceipt, true, 'L2h: still-missing 409 keeps missingReceipt=true')
    assert.equal(m1.getQuota().capped, true, 'L2h: still-missing 409 keeps capped=true')
    assert.match(normText(tree1), /Usage unavailable/, 'L2h: still-missing 409 keeps "Usage unavailable" + Retry')

    // Click Retry during transient 500 & network error -> stays cleanly blocked
    precheckMode = 'ERR_500'
    allNodes(tree1).find(n => n.type === 'button' && normText(n) === 'Retry').props.onClick()
    tree1 = await m1.settle()
    assert.equal(m1.getQuota().missingReceipt, true, 'L2h: 500 keeps missingReceipt=true')
    assert.match(normText(tree1), /Usage unavailable/, 'L2h: 500 keeps "Usage unavailable"')

    precheckMode = 'THROW'
    allNodes(tree1).find(n => n.type === 'button' && normText(n) === 'Retry').props.onClick()
    tree1 = await m1.settle()
    assert.equal(m1.getQuota().missingReceipt, true, 'L2h: network error keeps missingReceipt=true')
    assert.match(normText(tree1), /Usage unavailable/, 'L2h: network error keeps "Usage unavailable"')

    // Receipt now lands on server -> double-click Retry in 1 tick deduplicates to 1 precheck & unblocks cleanly!
    let resolvePrecheck
    precheckDeferred = { promise: new Promise(r => { resolvePrecheck = r }) }
    const countBeforeResolve = m1.fetchCalls.filter(c => c.url.startsWith('/api/wallet/precheck')).length
    const retryBtnNow = allNodes(tree1).find(n => n.type === 'button' && normText(n) === 'Retry')
    retryBtnNow.props.onClick()
    retryBtnNow.props.onClick()
    assert.equal(
      m1.fetchCalls.filter(c => c.url.startsWith('/api/wallet/precheck')).length,
      countBeforeResolve + 1,
      'L2h: double-clicking Retry deduplicates in-flight receipt precheck to strictly 1 request',
    )
    resolvePrecheck({ ok: true, status: 200, json: async () => ({ ok: true, checked: true }) })
    tree1 = await m1.settle()
    assert.equal(m1.getQuota().missingReceipt, false, 'L2h: 200 precheck clears missingReceipt')
    assert.equal(m1.getQuota().capped, false, 'L2h: 200 precheck clears capped')
    assert.doesNotMatch(normText(tree1), /Usage unavailable/, 'L2h: Builder strip leaves "Usage unavailable" once receipt arrives')
    assert.match(normText(tree1), /Plan credits left: 3,800 credits/, 'L2h: Builder strip restores real spendable plan credits')
    assert.match(normText(tree1), /Top-up credits: 0 credits/, 'L2h: Builder strip restores real spendable top-up credits')

    // 7c. Receipt arrives on Retry, but quota is now exhausted (402 wallet_capped) -> clears missingReceipt & shows actual refusal
    let m2ReceiptLanded = false
    const m2 = await mountStripWithUseQuota({
      env: RECEIPTS_ENV_ON,
      messageId: WIDE_B,
      fetchImpl: async (url) => {
        if (url === '/api/usage/quota') {
          return {
            ok: true,
            status: 200,
            json: async () => (m2ReceiptLanded ? QUOTA_FIXTURES.spentPlanEmptyWallet : QUOTA_FIXTURES.emptyWalletActivePlan),
          }
        }
        if (url === '/api/wallet/debit') {
          return {
            ok: false,
            status: 409,
            json: async () => ({ code: 'missing_turn_receipt', refreshOnly: true, receiptFound: false, blocked: true }),
          }
        }
        if (url === `/api/wallet/precheck?messageId=${WIDE_B}`) {
          return {
            ok: false,
            status: 402,
            json: async () => ({ code: 'wallet_capped', ok: false, checked: true, capped: true, quota: QUOTA_FIXTURES.spentPlanEmptyWallet }),
          }
        }
        throw new Error(`unexpected fetch ${url}`)
      },
    })
    assert.equal(m2.getQuota().missingReceipt, true, 'L2h (402): starts blocked on missing receipt')
    m2ReceiptLanded = true
    allNodes(m2.tree).find(n => n.type === 'button' && normText(n) === 'Retry').props.onClick()
    const tree2 = await m2.settle()
    assert.equal(m2.getQuota().missingReceipt, false, 'L2h (402): 402 wallet_capped clears missingReceipt')
    assert.equal(m2.getQuota().capped, true, 'L2h (402): 402 wallet_capped keeps capped=true')
    assert.doesNotMatch(normText(tree2), /Usage unavailable/, 'L2h (402): transitions cleanly from Usage unavailable to actual refusal')
    assert.match(normText(tree2), /Monthly limit reached/, 'L2h (402): displays actual Monthly limit reached refusal')

    // 7d. OFF parity: with NEXT_PUBLIC_STUDIO_USAGE_PAGE OFF and receipts OFF, useQuota omits recheckMissingReceipt & missingReceipt
    const mOff = await mountStripWithUseQuota({
      env: { ...UAT_RECORDED_FLAGS, NEXT_PUBLIC_STUDIO_USAGE_PAGE: 'false' },
      messageId: WIDE_A,
      fetchImpl: async (url) => {
        if (url === '/api/usage/quota') return { ok: true, status: 200, json: async () => QUOTA_FIXTURES.emptyWalletActivePlan }
        if (url === '/api/wallet/debit') return { ok: true, status: 200, json: async () => ({ costCents: 1, deducted: false, capped: false, quota: QUOTA_FIXTURES.emptyWalletActivePlan }) }
        throw new Error(`unexpected OFF fetch ${url}`)
      },
    })
    assert.equal('missingReceipt' in mOff.getQuota(), false, 'L2h OFF: missingReceipt omitted when receipts OFF')
    assert.equal('recheckMissingReceipt' in mOff.getQuota(), false, 'L2h OFF: recheckMissingReceipt omitted when receipts OFF')
    assert.doesNotMatch(normText(mOff.tree), /Plan credits left|Top-up credits|Usage unavailable/, 'L2h OFF: legacy TokenUsageStrip unchanged')

    ok(true, 'L2h (CA2-2527 §B.2): Retry re-checks missing receipt, unblocks on 200, handles 402 capped, stays blocked on 409/500/network, and preserves OFF parity')

    // --- Scenario 7e (CA2-2563 §B.3): Second receipt goes missing while first recheck is in flight ---
    // Good 200 (or 402 wallet_capped) answer for msg1 MUST NOT clear missingReceipt for msg2;
    // Retry must stay available and check msg2 next, clearing ONLY once msg2 resolves!
    {
      const WIDE_C = 'msg_cccccccccccccccccccccccccccccccc'
      const WIDE_D = 'msg_dddddddddddddddddddddddddddddddd'

      // 7e-1: msg1 missing -> start recheck(msg1) -> msg2 goes missing while in flight -> msg1 resolves 200 ->
      //       missingReceipt MUST stay true with msg2 remembered -> next Retry checks msg2 -> 200 clears!
      let resolveMsg1Precheck
      const msg1PrecheckPromise = new Promise(r => { resolveMsg1Precheck = r })
      const mRace200 = await mountStripWithUseQuota({
        env: RECEIPTS_ENV_ON,
        messageId: WIDE_A,
        fetchImpl: async (url) => {
          if (url === '/api/usage/quota') {
            return { ok: true, status: 200, json: async () => QUOTA_FIXTURES.emptyWalletActivePlan }
          }
          if (url === '/api/wallet/debit') {
            return {
              ok: false,
              status: 409,
              json: async () => ({ code: 'missing_turn_receipt', refreshOnly: true, receiptFound: false, blocked: true }),
            }
          }
          if (url === `/api/wallet/precheck?messageId=${WIDE_A}`) {
            return msg1PrecheckPromise
          }
          if (url === `/api/wallet/precheck?messageId=${WIDE_B}`) {
            return { ok: true, status: 200, json: async () => ({ ok: true, checked: true }) }
          }
          throw new Error(`unexpected fetch ${url}`)
        },
      })
      assert.equal(mRace200.getQuota().missingReceipt, true, 'L2i (200 race): msg1 starts missing')
      // Start recheck for msg1 (in flight)
      const firstRecheckPromise = mRace200.getQuota().recheckMissingReceipt()
      assert.equal(
        mRace200.fetchCalls.filter(c => c.url === `/api/wallet/precheck?messageId=${WIDE_A}`).length,
        1,
        'L2i (200 race): first Retry checks msg1',
      )
      // While msg1 precheck is in flight, msg2 arrives and goes missing (409)!
      await mRace200.setTurn(WIDE_B, 2500)
      assert.equal(mRace200.getQuota().missingReceipt, true, 'L2i (200 race): msg2 also missing while msg1 in flight')

      // Now msg1 resolves 200! MUST NOT clear msg2!
      resolveMsg1Precheck({ ok: true, status: 200, json: async () => ({ ok: true, checked: true }) })
      const firstOutcome = await firstRecheckPromise
      const treeAfterMsg1 = await mRace200.settle()
      assert.equal(firstOutcome.ok, false, 'L2i (200 race): stale msg1 200 must NOT report ok:true when msg2 is still missing')
      assert.equal(mRace200.getQuota().missingReceipt, true, 'L2i (200 race): stale msg1 200 MUST keep missingReceipt=true for msg2')
      assert.equal(mRace200.getQuota().capped, true, 'L2i (200 race): stale msg1 200 MUST keep capped=true for msg2')
      assert.match(normText(treeAfterMsg1), /Usage unavailable/, 'L2i (200 race): Retry banner stays visible for msg2')

      // Subsequent Retry MUST check msg2 and clear cleanly once msg2 resolves 200!
      const retryForMsg2 = allNodes(treeAfterMsg1).find(n => n.type === 'button' && normText(n) === 'Retry')
      assert.ok(retryForMsg2, 'L2i (200 race): Retry button stays available for msg2')
      retryForMsg2.props.onClick()
      const treeAfterMsg2 = await mRace200.settle()
      assert.equal(
        mRace200.fetchCalls.filter(c => c.url === `/api/wallet/precheck?messageId=${WIDE_B}`).length,
        1,
        'L2i (200 race): second Retry checks exact msg2 ID',
      )
      assert.equal(mRace200.getQuota().missingReceipt, false, 'L2i (200 race): msg2 200 clears missingReceipt')
      assert.equal(mRace200.getQuota().capped, false, 'L2i (200 race): msg2 200 clears capped')
      assert.match(normText(treeAfterMsg2), /Plan credits left: 3,800 credits/, 'L2i (200 race): restores spendable credits after msg2 resolves')

      // 7e-2: msg1 missing -> start recheck(msg1) -> msg2 goes missing -> msg1 resolves 402 wallet_capped ->
      //       MUST keep missingReceipt=true with msg2 remembered until msg2 itself resolves!
      let resolveMsgCPrecheck
      const msgCPrecheckPromise = new Promise(r => { resolveMsgCPrecheck = r })
      let race402Capped = false
      const mRace402 = await mountStripWithUseQuota({
        env: RECEIPTS_ENV_ON,
        messageId: WIDE_C,
        fetchImpl: async (url) => {
          if (url === '/api/usage/quota') {
            return {
              ok: true,
              status: 200,
              json: async () => (race402Capped ? QUOTA_FIXTURES.spentPlanEmptyWallet : QUOTA_FIXTURES.emptyWalletActivePlan),
            }
          }
          if (url === '/api/wallet/debit') {
            return {
              ok: false,
              status: 409,
              json: async () => ({ code: 'missing_turn_receipt', refreshOnly: true, receiptFound: false, blocked: true }),
            }
          }
          if (url === `/api/wallet/precheck?messageId=${WIDE_C}`) {
            return msgCPrecheckPromise
          }
          if (url === `/api/wallet/precheck?messageId=${WIDE_D}`) {
            return {
              ok: false,
              status: 402,
              json: async () => ({ code: 'wallet_capped', ok: false, checked: true, capped: true, quota: QUOTA_FIXTURES.spentPlanEmptyWallet }),
            }
          }
          throw new Error(`unexpected fetch ${url}`)
        },
      })
      const first402Promise = mRace402.getQuota().recheckMissingReceipt()
      await mRace402.setTurn(WIDE_D, 2750)
      race402Capped = true
      resolveMsgCPrecheck({
        ok: false,
        status: 402,
        json: async () => ({ code: 'wallet_capped', ok: false, checked: true, capped: true, quota: QUOTA_FIXTURES.spentPlanEmptyWallet }),
      })
      const first402Outcome = await first402Promise
      const treeAfterC = await mRace402.settle()
      assert.equal(first402Outcome.code, 'missing_turn_receipt', 'L2i (402 race): stale msg1 402 preserves missing_turn_receipt for msg2')
      assert.equal(mRace402.getQuota().missingReceipt, true, 'L2i (402 race): stale msg1 402 MUST keep missingReceipt=true for msg2')
      assert.match(normText(treeAfterC), /Usage unavailable/, 'L2i (402 race): keeps Retry available for msg2')

      // Retry checks msg2 -> 402 wallet_capped clears missingReceipt and transitions to Monthly limit reached!
      allNodes(treeAfterC).find(n => n.type === 'button' && normText(n) === 'Retry').props.onClick()
      const treeAfterD = await mRace402.settle()
      assert.equal(
        mRace402.fetchCalls.filter(c => c.url === `/api/wallet/precheck?messageId=${WIDE_D}`).length,
        1,
        'L2i (402 race): Retry checks msg2 ID',
      )
      assert.equal(mRace402.getQuota().missingReceipt, false, 'L2i (402 race): msg2 402 clears missingReceipt')
      assert.equal(mRace402.getQuota().capped, true, 'L2i (402 race): msg2 402 keeps capped=true')
      assert.match(normText(treeAfterD), /Monthly limit reached/, 'L2i (402 race): transitions to Monthly limit reached after msg2 settles')

      ok(true, 'L2i (CA2-2563 §B.3): stale msg1 200/402 precheck never clears a newer missing msg2; Retry stays available and clears msg2 on resolution')
    }

    // --- Scenario 7f (REPAIR-GEMINI-C L52-59): Unresolved wide-ID set per owner, reversed answers, account change, and 503 quota reload clear ---
    {
      const WIDE_E = 'msg_eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee'
      const WIDE_F = 'msg_ffffffffffffffffffffffffffffffff'
      const FRESH_ACTIVE_PLAN_WITH_WALLET = {
        ...QUOTA_FIXTURES.emptyWalletActivePlan,
        walletBalanceCents: 750,
      }

      // 7f-1: A missing -> Retry A (deferred) -> B missing -> resolve A with 200 checked+ok ->
      //       expect NO spendable display (old 3,800 NOT shown), Retry B twice = 1 GET for B -> 409 keeps B pending -> confirm B -> fresh quota!
      let resolvePrecheckA
      const precheckAPromise = new Promise(r => { resolvePrecheckA = r })
      let precheckBAttempt = 0
      let resolvePrecheckB1
      const precheckB1Promise = new Promise(r => { resolvePrecheckB1 = r })
      let freshQuotaReturned = false
      const mSet = await mountStripWithUseQuota({
        env: RECEIPTS_ENV_ON,
        messageId: WIDE_E,
        fetchImpl: async (url, init) => {
          if (url === '/api/usage/quota') {
            return {
              ok: true,
              status: 200,
              json: async () => (freshQuotaReturned ? FRESH_ACTIVE_PLAN_WITH_WALLET : QUOTA_FIXTURES.emptyWalletActivePlan),
            }
          }
          if (url === '/api/wallet/debit') {
            // Attach stale balance on 409 to prove hook NEVER infers spendable funds from 409 balance!
            return {
              ok: false,
              status: 409,
              json: async () => ({
                code: 'missing_turn_receipt',
                refreshOnly: true,
                receiptFound: false,
                blocked: true,
                quota: QUOTA_FIXTURES.emptyWalletActivePlan,
              }),
            }
          }
          if (url === `/api/wallet/precheck?messageId=${WIDE_E}`) {
            assert.equal(init?.method, 'GET')
            assert.equal(init?.cache, 'no-store')
            return precheckAPromise
          }
          if (url === `/api/wallet/precheck?messageId=${WIDE_F}`) {
            precheckBAttempt += 1
            if (precheckBAttempt === 1) return precheckB1Promise
            freshQuotaReturned = true
            return { ok: true, status: 200, json: async () => ({ ok: true, checked: true }) }
          }
          throw new Error(`unexpected fetch ${url}`)
        },
      })
      assert.equal(mSet.getQuota().missingReceipt, true, 'L2j-1: A starts missing')
      const retryAPromise = mSet.getQuota().recheckMissingReceipt()
      await mSet.setTurn(WIDE_F, 1800)
      assert.equal(mSet.getQuota().missingReceipt, true, 'L2j-1: B also missing while A in flight')

      // Resolve A with 200 checked+ok -> B still unresolved -> NO spendable display, missingReceipt & capped stay true!
      resolvePrecheckA({ ok: true, status: 200, json: async () => ({ ok: true, checked: true }) })
      const outA = await retryAPromise
      const treeAfterA = await mSet.settle()
      assert.equal(outA.ok, false, 'L2j-1: resolving A alone while B missing MUST NOT return ok:true')
      assert.equal(outA.code, 'missing_turn_receipt', 'L2j-1: returns missing_turn_receipt while B remains')
      assert.equal(mSet.getQuota().missingReceipt, true, 'L2j-1: missingReceipt stays true while B remains')
      assert.equal(mSet.getQuota().capped, true, 'L2j-1: capped stays true while B remains')
      assert.match(normText(treeAfterA), /Usage unavailable/, 'L2j-1: shows Usage unavailable while B remains')
      assert.doesNotMatch(normText(treeAfterA), /3,800 credits/, 'L2j-1: MUST NOT show old 3,800 credits while B remains')

      // Retry B twice in one tick -> strictly 1 GET for B, zero POST /api/wallet/debit!
      const debitsBeforeRetryB = mSet.fetchCalls.filter(c => c.url === '/api/wallet/debit').length
      const bRetry1 = mSet.getQuota().recheckMissingReceipt()
      const bRetry2 = mSet.getQuota().recheckMissingReceipt()
      assert.equal(
        mSet.fetchCalls.filter(c => c.url === `/api/wallet/precheck?messageId=${WIDE_F}`).length,
        1,
        'L2j-1: double-clicking Retry B deduplicates to strictly 1 GET for B',
      )
      // Return 409 for B -> keeps B pending!
      resolvePrecheckB1({ ok: false, status: 409, json: async () => ({ ok: false, checked: true, code: 'missing_turn_receipt' }) })
      const [outB1, outB2] = await Promise.all([bRetry1, bRetry2])
      assert.equal(outB1.ok, false)
      assert.equal(outB2.ok, false)
      await mSet.settle()
      assert.equal(mSet.getQuota().missingReceipt, true, 'L2j-1: 409 keeps B pending')

      // Retry B again -> confirm B -> loads fresh quota!
      const outBConfirm = await mSet.getQuota().recheckMissingReceipt()
      const treeAfterB = await mSet.settle()
      assert.equal(outBConfirm.ok, true, 'L2j-1: confirming final remaining ID B returns ok:true')
      assert.equal(mSet.getQuota().missingReceipt, false, 'L2j-1: missingReceipt clears once set is empty')
      assert.equal(mSet.getQuota().capped, false, 'L2j-1: capped clears once fresh quota allows')
      assert.equal(
        mSet.fetchCalls.filter(c => c.url === '/api/wallet/debit').length,
        debitsBeforeRetryB,
        'L2j-1: Retry NEVER posts a new debit',
      )
      assert.match(normText(treeAfterB), /Top-up credits: 750 credits/, 'L2j-1: displays fresh reloaded quota after B confirms')

      // 7f-2: Reversed answers (A & B both missing; B's refreshOnly resolves late / reversed precheck; late 409 for already-resolved A cannot re-add A!)
      let resolveDebitALate
      let debitACalls = 0
      const mRev = await mountStripWithUseQuota({
        env: RECEIPTS_ENV_ON,
        messageId: WIDE_E,
        fetchImpl: async (url, init) => {
          if (url === '/api/usage/quota') {
            return { ok: true, status: 200, json: async () => QUOTA_FIXTURES.emptyWalletActivePlan }
          }
          if (url === '/api/wallet/debit') {
            const body = JSON.parse(init.body)
            if (body.messageId === WIDE_E) {
              debitACalls += 1
              if (debitACalls === 1) {
                return { ok: false, status: 409, json: async () => ({ code: 'missing_turn_receipt', refreshOnly: true, receiptFound: false, blocked: true }) }
              }
              return new Promise(r => { resolveDebitALate = r })
            }
            return { ok: false, status: 409, json: async () => ({ code: 'missing_turn_receipt', refreshOnly: true, receiptFound: false, blocked: true }) }
          }
          if (url === `/api/wallet/precheck?messageId=${WIDE_E}`) {
            return { ok: true, status: 200, json: async () => ({ ok: true, checked: true }) }
          }
          if (url === `/api/wallet/precheck?messageId=${WIDE_F}`) {
            return { ok: true, status: 200, json: async () => ({ ok: true, checked: true }) }
          }
          throw new Error(`unexpected fetch ${url}`)
        },
      })
      await mRev.setTurn(WIDE_F, 2100)
      // Trigger a late in-flight refreshOnly for A before confirming A & B
      const lateDebitPromise = mRev.setTurn(WIDE_E, 2150)
      // Confirm oldest (A), then oldest remaining (B)
      const revOut1 = await mRev.getQuota().recheckMissingReceipt()
      assert.equal(revOut1.ok, false, 'L2j-2: confirming A leaves B pending')
      assert.equal(mRev.getQuota().missingReceipt, true)
      const revOut2 = await mRev.getQuota().recheckMissingReceipt()
      await mRev.settle()
      assert.equal(revOut2.ok, true, 'L2j-2: confirming B empties unresolved set')
      assert.equal(mRev.getQuota().missingReceipt, false)
      // Now deliver late 409 for already-resolved A -> MUST NOT add A back!
      resolveDebitALate?.({ ok: false, status: 409, json: async () => ({ code: 'missing_turn_receipt', refreshOnly: true, receiptFound: false, blocked: true }) })
      await lateDebitPromise
      await mRev.settle()
      assert.equal(mRev.getQuota().missingReceipt, false, 'L2j-2: late 409 for already-resolved ID A MUST NOT re-add A')

      // 7f-3: Account change clears owner state and ignores earlier-owner callbacks!
      let resolveOldOwnerRecheck
      const oldOwnerRecheckPromise = new Promise(r => { resolveOldOwnerRecheck = r })
      const mAcct = await mountStripWithUseQuota({
        env: RECEIPTS_ENV_ON,
        messageId: WIDE_E,
        initialUserId: 'user-owner-1',
        fetchImpl: async (url) => {
          if (url === '/api/usage/quota') {
            return { ok: true, status: 200, json: async () => FRESH_ACTIVE_PLAN_WITH_WALLET }
          }
          if (url === '/api/wallet/debit') {
            return { ok: false, status: 409, json: async () => ({ code: 'missing_turn_receipt', refreshOnly: true, receiptFound: false, blocked: true }) }
          }
          if (url === `/api/wallet/precheck?messageId=${WIDE_E}`) {
            return oldOwnerRecheckPromise
          }
          throw new Error(`unexpected fetch ${url}`)
        },
      })
      assert.equal(mAcct.getQuota().missingReceipt, true, 'L2j-3: owner 1 starts with missing receipt')
      const pendingOldOwner = mAcct.getQuota().recheckMissingReceipt()
      // Switch to owner 2 -> owner 1's missing state MUST clear immediately!
      await mAcct.setUser('user-owner-2')
      assert.equal(mAcct.getQuota().missingReceipt, false, 'L2j-3: account switch clears previous owner missingReceipt')
      // Resolve old owner 1's precheck with 409 -> MUST be ignored for owner 2!
      resolveOldOwnerRecheck({ ok: false, status: 409, json: async () => ({ ok: false, checked: true, code: 'missing_turn_receipt' }) })
      await pendingOldOwner
      await mAcct.settle()
      assert.equal(mAcct.getQuota().missingReceipt, false, 'L2j-3: late callback from earlier owner MUST NOT contaminate new owner')

      // 7f-4: Confirmed receipt + quota reload 503 -> clears displayed old 3,800 credits, shows Usage unavailable + ordinary quota Retry, keeps receipt resolved!
      let quotaReload503 = false
      const m503 = await mountStripWithUseQuota({
        env: RECEIPTS_ENV_ON,
        messageId: WIDE_E,
        fetchImpl: async (url) => {
          if (url === '/api/usage/quota') {
            if (quotaReload503) {
              return { ok: false, status: 503, json: async () => ({ error: 'usage db unavailable' }) }
            }
            return { ok: true, status: 200, json: async () => QUOTA_FIXTURES.emptyWalletActivePlan }
          }
          if (url === '/api/wallet/debit') {
            return {
              ok: false,
              status: 409,
              json: async () => ({
                code: 'missing_turn_receipt',
                refreshOnly: true,
                receiptFound: false,
                blocked: true,
                quota: QUOTA_FIXTURES.emptyWalletActivePlan,
              }),
            }
          }
          if (url === `/api/wallet/precheck?messageId=${WIDE_E}`) {
            return { ok: true, status: 200, json: async () => ({ ok: true, checked: true }) }
          }
          throw new Error(`unexpected fetch ${url}`)
        },
      })
      assert.equal(m503.getQuota().missingReceipt, true, 'L2j-4: starts blocked on missing receipt')
      quotaReload503 = true
      const out503 = await m503.getQuota().recheckMissingReceipt()
      const tree503 = await m503.settle()
      assert.equal(out503.ok, false, 'L2j-4: 503 quota reload after confirmed receipt must NOT return ok:true')
      assert.equal(m503.getQuota().missingReceipt, false, 'L2j-4: keeps receipt RESOLVED on 503 quota reload')
      assert.equal(m503.getQuota().status, null, 'L2j-4: clears stale old 3,800 quota status on 503 reload')
      assert.match(normText(tree503), /Usage unavailable/, 'L2j-4: shows Usage unavailable on 503 reload')
      assert.doesNotMatch(normText(tree503), /3,800 credits/, 'L2j-4: MUST NOT show old 3,800 credits on 503 reload')

      // Clicking Retry now MUST call ordinary /api/usage/quota (NOT /api/wallet/precheck!) because receipt is resolved!
      const precheckCountBeforeOrdinaryRetry = m503.fetchCalls.filter(c => c.url.startsWith('/api/wallet/precheck')).length
      const quotaCountBeforeOrdinaryRetry = m503.fetchCalls.filter(c => c.url === '/api/usage/quota').length
      quotaReload503 = false
      const ordinaryRetryBtn = allNodes(tree503).find(n => n.type === 'button' && normText(n) === 'Retry')
      assert.ok(ordinaryRetryBtn, 'L2j-4: shows ordinary Retry button')
      ordinaryRetryBtn.props.onClick()
      const treeRecovered = await m503.settle()
      assert.equal(
        m503.fetchCalls.filter(c => c.url.startsWith('/api/wallet/precheck')).length,
        precheckCountBeforeOrdinaryRetry,
        'L2j-4: ordinary Retry after resolved receipt does NOT re-call /api/wallet/precheck',
      )
      assert.ok(
        m503.fetchCalls.filter(c => c.url === '/api/usage/quota').length >= quotaCountBeforeOrdinaryRetry + 1,
        'L2j-4: ordinary Retry calls /api/usage/quota',
      )
      assert.match(normText(treeRecovered), /Plan credits left: 3,800 credits/, 'L2j-4: recovers real credits once /api/usage/quota returns 200')

      // 7f-5 (REPAIR-GEMINI-C L9 L2i explicit case i):
      //   409 for A -> start Retry A (waiting) -> confirm B by refreshOnly while A still waits ->
      //   assert capped, missingReceipt, no spendable balance or new send, next Retry targets A ->
      //   resolve A with 503 on quota reload -> Usage unavailable + ordinary quota Retry (old 3,800 credits hidden)!
      {
        let resolveRetryA1
        let precheckACount = 0
        let quota503 = false
        const mCase1 = await mountStripWithUseQuota({
          env: RECEIPTS_ENV_ON,
          messageId: WIDE_E,
          fetchImpl: async (url, init) => {
            if (url === '/api/usage/quota') {
              if (quota503) return { ok: false, status: 503, json: async () => ({ error: 'usage db down' }) }
              return { ok: true, status: 200, json: async () => QUOTA_FIXTURES.emptyWalletActivePlan }
            }
            if (url === '/api/wallet/debit') {
              const body = JSON.parse(init.body)
              if (body.messageId === WIDE_E) {
                return {
                  ok: false,
                  status: 409,
                  json: async () => ({
                    code: 'missing_turn_receipt',
                    refreshOnly: true,
                    receiptFound: false,
                    blocked: true,
                    quota: QUOTA_FIXTURES.emptyWalletActivePlan,
                  }),
                }
              }
              if (body.messageId === WIDE_F) {
                return {
                  ok: true,
                  status: 200,
                  json: async () => ({
                    refreshOnly: true,
                    receiptFound: true,
                    blocked: false,
                    capped: false,
                    quota: FRESH_ACTIVE_PLAN_WITH_WALLET,
                  }),
                }
              }
            }
            if (url === `/api/wallet/precheck?messageId=${WIDE_E}`) {
              precheckACount += 1
              if (precheckACount === 1) return new Promise(r => { resolveRetryA1 = r })
              return { ok: true, status: 200, json: async () => ({ ok: true, checked: true }) }
            }
            throw new Error(`unexpected fetch in L2i-case1: ${url}`)
          },
        })
        assert.equal(mCase1.getQuota().missingReceipt, true, 'L2i-case1: A starts missing')
        const pendingRetryA = mCase1.getQuota().recheckMissingReceipt()
        // Confirm B via refreshOnly while Retry A is STILL waiting!
        await mCase1.setTurn(WIDE_F, 1400)
        const treeWhileAWaiting = await mCase1.settle()
        assert.equal(mCase1.getQuota().capped, true, 'L2i-case1: stays capped when B confirms while Retry A waits')
        assert.equal(mCase1.getQuota().missingReceipt, true, 'L2i-case1: missingReceipt stays true when B confirms while Retry A waits')
        assert.match(normText(treeWhileAWaiting), /Usage unavailable/, 'L2i-case1: shows Usage unavailable while A still missing')
        assert.doesNotMatch(normText(treeWhileAWaiting), /3,800 credits|750 credits/, 'L2i-case1: hides spendable balance while A waits')
        // End Retry A #1 with 409 so a new send / next Retry must still target A (no new send allowed!)
        resolveRetryA1({ ok: false, status: 409, json: async () => ({ ok: false, checked: true, code: 'missing_turn_receipt' }) })
        const outA409 = await pendingRetryA
        const treeAfterA409 = await mCase1.settle()
        assert.equal(outA409.ok, false, 'L2i-case1: blocked (no new send)')
        assert.equal(mCase1.getQuota().capped, true, 'L2i-case1: still capped after Retry A 409')
        assert.equal(mCase1.getQuota().missingReceipt, true, 'L2i-case1: still missingReceipt after Retry A 409')
        assert.doesNotMatch(normText(treeAfterA409), /3,800 credits|750 credits/, 'L2i-case1: still hides spendable balance')
        // Next Retry MUST target A, and resolving A with 503 quota reload must show Usage unavailable + quota Retry (hiding 3,800)!
        quota503 = true
        const precheckCallsBefore = mCase1.fetchCalls.filter(c => c.url.startsWith('/api/wallet/precheck')).length
        const outAResolve503 = await mCase1.getQuota().recheckMissingReceipt()
        const treeCase1503 = await mCase1.settle()
        const newPrechecks = mCase1.fetchCalls.filter(c => c.url.startsWith('/api/wallet/precheck')).slice(precheckCallsBefore)
        assert.deepEqual(newPrechecks.map(c => c.url), [`/api/wallet/precheck?messageId=${WIDE_E}`], 'L2i-case1: next Retry targets A')
        assert.equal(outAResolve503.ok, false, 'L2i-case1: 503 reload does not unblock send')
        assert.equal(mCase1.getQuota().missingReceipt, false, 'L2i-case1: receipt A is resolved on 200 checked+ok')
        assert.equal(mCase1.getQuota().status, null, 'L2i-case1: clears stale 3,800 status on 503 reload')
        assert.match(normText(treeCase1503), /Usage unavailable/, 'L2i-case1: shows Usage unavailable on 503 reload')
        assert.doesNotMatch(normText(treeCase1503), /3,800 credits/, 'L2i-case1: old 3,800 credits stay hidden on 503 reload')
        const case1QuotaRetryBtn = allNodes(treeCase1503).find(n => n.type === 'button' && normText(n) === 'Retry')
        assert.ok(case1QuotaRetryBtn, 'L2i-case1: shows ordinary quota Retry button')
      }

      // 7f-6 (REPAIR-GEMINI-C L9 L2i explicit case ii):
      //   409 for BOTH A and B -> Retry A answers 409 -> confirm B alone ->
      //   assert capped, missingReceipt, no spendable balance or new send, next Retry targets A ->
      //   resolve A with 503 on quota reload -> Usage unavailable + ordinary quota Retry (old 3,800 credits hidden)!
      {
        let precheckACount = 0
        let debitBCount = 0
        let quota503 = false
        const mCase2 = await mountStripWithUseQuota({
          env: RECEIPTS_ENV_ON,
          messageId: WIDE_E,
          fetchImpl: async (url, init) => {
            if (url === '/api/usage/quota') {
              if (quota503) return { ok: false, status: 503, json: async () => ({ error: 'usage db down' }) }
              return { ok: true, status: 200, json: async () => QUOTA_FIXTURES.emptyWalletActivePlan }
            }
            if (url === '/api/wallet/debit') {
              const body = JSON.parse(init.body)
              if (body.messageId === WIDE_E) {
                return {
                  ok: false,
                  status: 409,
                  json: async () => ({
                    code: 'missing_turn_receipt',
                    refreshOnly: true,
                    receiptFound: false,
                    blocked: true,
                    quota: QUOTA_FIXTURES.emptyWalletActivePlan,
                  }),
                }
              }
              if (body.messageId === WIDE_F) {
                debitBCount += 1
                if (debitBCount === 1) {
                  return {
                    ok: false,
                    status: 409,
                    json: async () => ({
                      code: 'missing_turn_receipt',
                      refreshOnly: true,
                      receiptFound: false,
                      blocked: true,
                      quota: QUOTA_FIXTURES.emptyWalletActivePlan,
                    }),
                  }
                }
                return {
                  ok: true,
                  status: 200,
                  json: async () => ({
                    refreshOnly: true,
                    receiptFound: true,
                    blocked: false,
                    capped: false,
                    quota: FRESH_ACTIVE_PLAN_WITH_WALLET,
                  }),
                }
              }
            }
            if (url === `/api/wallet/precheck?messageId=${WIDE_E}`) {
              precheckACount += 1
              if (precheckACount === 1) {
                return { ok: false, status: 409, json: async () => ({ ok: false, checked: true, code: 'missing_turn_receipt' }) }
              }
              return { ok: true, status: 200, json: async () => ({ ok: true, checked: true }) }
            }
            throw new Error(`unexpected fetch in L2i-case2: ${url}`)
          },
        })
        await mCase2.setTurn(WIDE_F, 1500)
        assert.equal(mCase2.getQuota().missingReceipt, true, 'L2i-case2: both A and B missing')
        // Retry A returns 409
        const retryA409 = await mCase2.getQuota().recheckMissingReceipt()
        assert.equal(retryA409.ok, false, 'L2i-case2: Retry A 409 stays blocked')
        // Confirm B alone via refreshOnly
        await mCase2.setTurn(WIDE_F, 1600)
        const treeAfterBConfirm = await mCase2.settle()
        assert.equal(mCase2.getQuota().capped, true, 'L2i-case2: stays capped when B alone confirms while A unresolved')
        assert.equal(mCase2.getQuota().missingReceipt, true, 'L2i-case2: missingReceipt stays true while A unresolved')
        assert.match(normText(treeAfterBConfirm), /Usage unavailable/, 'L2i-case2: shows Usage unavailable while A unresolved')
        assert.doesNotMatch(normText(treeAfterBConfirm), /3,800 credits|750 credits/, 'L2i-case2: no spendable balance while A unresolved')
        // Next Retry targets A; resolve A with 503 on quota reload -> Usage unavailable + ordinary Retry (3,800 hidden)
        quota503 = true
        const prechecksBefore = mCase2.fetchCalls.filter(c => c.url.startsWith('/api/wallet/precheck')).length
        const outCase2503 = await mCase2.getQuota().recheckMissingReceipt()
        const treeCase2503 = await mCase2.settle()
        const nextPrechecks = mCase2.fetchCalls.filter(c => c.url.startsWith('/api/wallet/precheck')).slice(prechecksBefore)
        assert.deepEqual(nextPrechecks.map(c => c.url), [`/api/wallet/precheck?messageId=${WIDE_E}`], 'L2i-case2: next Retry targets A')
        assert.equal(outCase2503.ok, false, 'L2i-case2: 503 quota reload does not unblock send')
        assert.equal(mCase2.getQuota().missingReceipt, false, 'L2i-case2: receipt A stays resolved on 503 reload')
        assert.equal(mCase2.getQuota().status, null, 'L2i-case2: clears old 3,800 quota status on 503 reload')
        assert.match(normText(treeCase2503), /Usage unavailable/, 'L2i-case2: shows Usage unavailable on 503 reload')
        assert.doesNotMatch(normText(treeCase2503), /3,800 credits/, 'L2i-case2: old 3,800 credits stay hidden')
        const case2QuotaRetryBtn = allNodes(treeCase2503).find(n => n.type === 'button' && normText(n) === 'Retry')
        assert.ok(case2QuotaRetryBtn, 'L2i-case2: shows ordinary quota Retry button')
      }

      ok(true, 'L2j (REPAIR-GEMINI-C L9/L52-59): unresolved wide-ID set per owner, L2i explicit cases (i)+(ii), double-click dedupe, reversed/late responses, account switch isolation, and 503 quota reload clear all verified')
    }

    // --- Scenario 7g (OWNER-ROUTER 12:55Z / #1498): 076 runtime parity vs 7ef141be with USAGE_PAGE+QUOTA_SCREENS OFF and P2_POLISH+P2_ACCOUNT ON ---
    {
      const REF_7EF = hasRef('7ef141be') ? '7ef141be' : PIECE_076_BASE
      const ref7efSource = rel => readAt(REF_7EF, rel)
      for (const flagVal of [undefined, 'false']) {
        const p2Env = {
          ...UAT_RECORDED_FLAGS,
          NEXT_PUBLIC_STUDIO_P2_POLISH: 'true',
          NEXT_PUBLIC_STUDIO_P2_ACCOUNT: 'true',
          NEXT_PUBLIC_STUDIO_P2_PROFILE_MENU: 'true',
          NEXT_PUBLIC_STUDIO_V4_SHELL: 'true',
        }
        if (flagVal === undefined) {
          delete p2Env.NEXT_PUBLIC_STUDIO_USAGE_PAGE
          delete p2Env.NEXT_PUBLIC_STUDIO_QUOTA_SCREENS
        } else {
          p2Env.NEXT_PUBLIC_STUDIO_USAGE_PAGE = flagVal
          p2Env.NEXT_PUBLIC_STUDIO_QUOTA_SCREENS = flagVal
        }
        delete p2Env.NEXT_PUBLIC_STUDIO_BUILD_QUOTA_STRICT_ENABLED
        delete p2Env.NEXT_PUBLIC_STUDIO_SERVER_TURN_RECEIPTS_ENABLED

        const mkP2Fetch = (quotaFailed = false) => async url => {
          if (url === '/api/usage/quota') {
            if (quotaFailed) return { ok: false, status: 500, json: async () => ({ error: 'boom' }) }
            return { ok: true, status: 200, json: async () => QUOTA_FIXTURES.spentPlanWithWallet }
          }
          if (url === '/api/account/usage') return { ok: true, status: 200, json: async () => ({ presentationCount: 6, storageBytes: 4096 }) }
          if (url === '/api/billing/invoices') return { ok: true, status: 200, json: async () => ({ invoices: [] }) }
          throw new Error(`L2k unexpected fetch: ${url}`)
        }

        // 1. Billing page (success & quota failure)
        for (const qFail of [false, true]) {
          const bH = await runBillingPage({ sourceOf: headSource, env: p2Env, fetchImpl: mkP2Fetch(qFail) })
          const bR = await runBillingPage({ sourceOf: ref7efSource, env: p2Env, fetchImpl: mkP2Fetch(qFail) })
          assert.equal(serializeTree(bH.tree), serializeTree(bR.tree), `L2k (${String(flagVal)}, qFail=${qFail}): billing/page.tsx matches ${REF_7EF}`)
          assert.deepEqual(bH.fetchCalls.map(c => c.url), bR.fetchCalls.map(c => c.url), `L2k (${String(flagVal)}, qFail=${qFail}): billing/page.tsx fetches match ${REF_7EF}`)
          assert.doesNotMatch(normText(bH.tree), /Top-up credits|Plan credits left|View usage/, `L2k (${String(flagVal)}): zero 076 copy on Billing`)
        }

        // 2. Account menus (P2 + legacy, success & quota failure)
        for (const p2 of [true, false]) {
          for (const qFail of [false, true]) {
            const mH = await runAccountMenu({ sourceOf: headSource, env: p2Env, p2, fetchImpl: mkP2Fetch(qFail) })
            const mR = await runAccountMenu({ sourceOf: ref7efSource, env: p2Env, p2, fetchImpl: mkP2Fetch(qFail) })
            assert.equal(serializeTree(mH.tree), serializeTree(mR.tree), `L2k (${String(flagVal)}, p2=${p2}, qFail=${qFail}): account menu matches ${REF_7EF}`)
            assert.deepEqual(mH.fetchCalls.map(c => c.url), mR.fetchCalls.map(c => c.url), `L2k (${String(flagVal)}, p2=${p2}, qFail=${qFail}): account menu fetches match ${REF_7EF}`)
            assert.doesNotMatch(normText(mH.tree), /Top-up credits|Plan credits left|View usage/, `L2k (${String(flagVal)}, p2=${p2}): zero 076 copy on Account menu`)
          }
        }

        // 3. Builder TokenUsageStrip (all / counter / warning)
        for (const mode of ['all', 'counter', 'warning']) {
          const qProp = { status: QUOTA_FIXTURES.spentPlanEmptyWallet, isLoading: false, capped: true, refetch: async () => {} }
          const tH = await runTokenUsageStrip({ sourceOf: headSource, env: p2Env, quotaProp: qProp, displayMode: mode })
          const tR = await runTokenUsageStrip({ sourceOf: ref7efSource, env: p2Env, quotaProp: qProp, displayMode: mode })
          assert.equal(serializeTree(tH.tree), serializeTree(tR.tree), `L2k (${String(flagVal)}, mode=${mode}): token-usage-strip matches ${REF_7EF}`)
        }

        // 4. Usage page (404), middleware (/usage pass-through & /builder match), /api/account/usage
        const uH = await runUsagePage({ sourceOf: headSource, env: p2Env, fetchImpl: async () => { throw new Error('no fetch when off') } })
        assert.equal(uH.threwNotFound, true, `L2k (${String(flagVal)}): /usage throws notFound()`)
        const mwUsage = await runMiddleware({ sourceOf: headSource, env: p2Env, pathname: '/usage', token: null })
        assert.deepEqual(mwUsage.result, { kind: 'next' }, `L2k (${String(flagVal)}): middleware passes /usage through`)
        const mwBuilderH = await runMiddleware({ sourceOf: headSource, env: p2Env, pathname: '/builder', token: null })
        const mwBuilderR = await runMiddleware({ sourceOf: ref7efSource, env: p2Env, pathname: '/builder', token: null })
        assert.deepEqual(mwBuilderH.result, mwBuilderR.result, `L2k (${String(flagVal)}): /builder middleware matches ${REF_7EF}`)
        const auH = await runAccountUsageRoute({ sourceOf: headSource, env: p2Env, sessions: SESSION_ROWS })
        const auR = await runAccountUsageRoute({ sourceOf: ref7efSource, env: p2Env, sessions: SESSION_ROWS })
        assert.deepEqual(JSON.parse(JSON.stringify(auH.res)), JSON.parse(JSON.stringify(auR.res)), `L2k (${String(flagVal)}): /api/account/usage matches ${REF_7EF}`)
        assert.deepEqual(JSON.parse(JSON.stringify(auH.capturedWhere)), JSON.parse(JSON.stringify(auR.capturedWhere)), `L2k (${String(flagVal)}): /api/account/usage where matches ${REF_7EF}`)

        // 5. lib/studio-billing-usage.ts & hooks/use-quota.ts OFF parity vs 7ef141be
        const libH = createLoader({ sourceOf: headSource, env: p2Env }).load('lib/studio-billing-usage.ts')
        const libR = createLoader({ sourceOf: ref7efSource, env: p2Env }).load('lib/studio-billing-usage.ts')
        assert.equal(libH.isStudioUsagePageOn(), false)
        assert.equal(libH.isStudioQuotaScreensOn(), false)
        assert.deepEqual(
          JSON.parse(JSON.stringify(libH.usageView(QUOTA_FIXTURES.spentPlanWithWallet))),
          JSON.parse(JSON.stringify(libR.usageView(QUOTA_FIXTURES.spentPlanWithWallet))),
          `L2k (${String(flagVal)}): usageView matches ${REF_7EF}`,
        )
        let precheckFetchCount = 0
        assert.equal(await libH.walletPrecheckAllows(async () => { precheckFetchCount++; throw new Error('no fetch') }), true)
        assert.equal(precheckFetchCount, 0, `L2k (${String(flagVal)}): walletPrecheckAllows performs 0 fetches when OFF`)

        const qH = await mountStripWithUseQuota({
          env: p2Env,
          messageId: WIDE_A,
          fetchImpl: async url => {
            if (url === '/api/usage/quota') return { ok: true, status: 200, json: async () => QUOTA_FIXTURES.spentPlanWithWallet }
            if (url === '/api/wallet/debit') return { ok: true, status: 200, json: async () => ({ costCents: 1, deducted: false, capped: false, quota: QUOTA_FIXTURES.spentPlanWithWallet }) }
            throw new Error(`L2k useQuota unexpected fetch: ${url}`)
          },
        })
        assert.equal('missingReceipt' in qH.getQuota(), false, `L2k (${String(flagVal)}): useQuota omits missingReceipt`)
        assert.equal('recheckMissingReceipt' in qH.getQuota(), false, `L2k (${String(flagVal)}): useQuota omits recheckMissingReceipt`)
      }
      ok(true, `L2k (OWNER-ROUTER 12:55Z): 076 OFF parity vs ${REF_7EF} with P2_POLISH=true & P2_ACCOUNT=true verified across all 9 files`)
    }
  }

  // ---------------------------------------------------------------------------
  // L3. Strip helper verification & negative-control mutants (once Commit 2 lands)
  // ---------------------------------------------------------------------------
  const strip076Path = path.join(ROOT, 'scripts/studio-076-spendable-credits-strip.mjs')
  if (fs.existsSync(strip076Path)) {
    const mod076 = await import('./studio-076-spendable-credits-strip.mjs')
    assert.equal(mod076.SPENDABLE_CREDITS_076_BASE_COMMIT, PIECE_076_BASE, 'L3: strip base commit is a733f5c9')
    assert.equal(mod076.stripSpendableCredits076Later.stripFirst, true, 'L3: stripSpendableCredits076Later has stripFirst=true')
    assert.ok(registry.LATER_STRIPS.includes(mod076.stripSpendableCredits076Later), 'L3: registered in LATER_STRIPS')

    const mod051 = fs.existsSync(path.join(ROOT, 'scripts/studio-051-real-limit-strip.mjs'))
      ? await import('./studio-051-real-limit-strip.mjs')
      : null
    const mod077 = fs.existsSync(path.join(ROOT, 'scripts/studio-077-no-checkout-strip.mjs'))
      ? await import('./studio-077-no-checkout-strip.mjs')
      : null
    for (const rel of mod076.SPENDABLE_CREDITS_076_PRODUCT_FILES) {
      const head = mod077 ? mod077.stripNoCheckout077Later(rel, headSource(rel)) : headSource(rel)
      const base = baseSource(rel)
      assert.notEqual(head, base, `L3: ${rel} is modified`)
      const stripped = mod076.stripSpendableCredits076(rel, head)
      if (rel === 'lib/studio-billing-usage.ts' && mod051 && hasRef(mod051.REAL_LIMIT_051_BASE_COMMIT)) {
        assert.equal(
          mod051.stripRealLimit051(rel, stripped),
          readAt(mod051.REAL_LIMIT_051_BASE_COMMIT, rel),
          `L3: stripSpendableCredits076 + stripRealLimit051 restores ${rel} to 051 base byte-for-byte`,
        )
      } else {
        assert.equal(stripped, base, `L3: stripSpendableCredits076 restores ${rel} to a733f5c9 byte-for-byte`)
      }
      assert.equal(mod076.stripSpendableCredits076Later(rel, base), base, `L3: stripSpendableCredits076Later is idempotent on base ${rel}`)
      assert.throws(() => mod076.stripSpendableCredits076(rel, base), /expected exact 1 match/, `L3: strict strip fails closed on base ${rel}`)
    }

    // Negative-control mutants
    const mwMut = headSource('middleware.ts').replace('process.env.NEXT_PUBLIC_STUDIO_USAGE_PAGE === "true"', 'false')
    assert.notEqual(mwMut, headSource('middleware.ts'), 'L3 mutant 1 applies')
    const mwMutRes = await runMiddleware({
      sourceOf: rel => (rel === 'middleware.ts' ? mwMut : headSource(rel)),
      env: ENV_ON,
      pathname: '/usage',
      token: null,
    })
    assert.notEqual(mwMutRes.result.kind, 'redirect', 'L3 mutant 1 caught: dropping middleware /usage guard stops redirect')

    const routeMut = headSource('app/api/account/usage/route.ts').replace('status: { not: "deleted" }', 'userId')
    assert.notEqual(routeMut, headSource('app/api/account/usage/route.ts'), 'L3 mutant 2 applies')
    const routeMutRes = await runAccountUsageRoute({
      sourceOf: rel => (rel === 'app/api/account/usage/route.ts' ? routeMut : headSource(rel)),
      env: ENV_ON,
      userId: 'u1',
      sessions: SESSION_ROWS,
    })
    assert.notEqual(routeMutRes.res.body.presentationCount, 2, 'L3 mutant 2 caught: dropping deleted-session filter inflates presentationCount')

    ok(true, 'L3: exact-once strip helper recovery of a733f5c9 & negative-control mutants passed')
  }
}

try {
  await creditParity()
} catch (err) {
  fails++
  console.error('FAIL L (creditParity):', err?.stack ?? err)
} finally {
  releaseNetwork()
}

console.log(fails ? `\n${passes} passed, ${fails} failed` : `\nall passed (${passes} checks)`)
process.exit(fails ? 1 : 0)
