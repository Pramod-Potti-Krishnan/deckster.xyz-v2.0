// OWNER-G (HQ 16:47Z / OWNER-H 16:54Z): Unit, getQuotaStatus integration, mutant, and strip proof
// for user-scoped STUDIO_UAT_MONTHLY_CAP_CENTS + STUDIO_UAT_MONTHLY_CAP_USER_ID in lib/quota/quota.ts.
// Run: node scripts/test-studio-uat-monthly-cap.mjs (plain Node, zero network, zero DB).
import assert from 'node:assert/strict'
import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'
import {
  STUDIO_UAT_MONTHLY_CAP_BASE_COMMIT,
  STUDIO_UAT_MONTHLY_CAP_ENV_BLOCK,
  stripStudioUatMonthlyCap,
} from './studio-uat-monthly-cap-strip.mjs'
import { LATER_STRIPS, stripLaterEnvBlocks } from './studio-later-changes.mjs'

const peelLaterPeers = (rel, text) => {
  const at = LATER_STRIPS.indexOf(stripStudioUatMonthlyCap)
  const later = at === -1 ? [] : LATER_STRIPS.slice(at + 1).reverse()
  return later.reduce((out, strip) => {
    const next = typeof strip === 'function' ? strip(rel, out) : out
    return typeof next === 'string' ? next : out
  }, text)
}

let checks = 0
const ok = (cond, msg) => {
  assert.ok(cond, msg)
  checks++
}

const TARGET_UID = 'user_uat_test_fixture_001'
const OTHER_UID = 'user_uat_other_fixture_002'

function loadQuotaModule(sourceText, envObj, { monthlyOnly = true, spentCents = 10185 } = {}) {
  const { outputText } = ts.transpileModule(sourceText, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const mod = { exports: {} }
  const customRequire = (spec) => {
    if (spec === '@/lib/prisma') {
      return {
        prisma: {
          user: {
            findUnique: async () => ({ walletBalanceCents: 0 }),
          },
          walletTransaction: {
            aggregate: async () => ({ _sum: { amountCents: spentCents, tokens: 100000 } }),
          },
        },
      }
    }
    if (spec === '@/lib/marketing/homepage-v2-pricing') {
      return {
        PRICING_TIERS: [
          { id: 'starter', price: '$20' },
          { id: 'pro', price: '$50' },
          { id: 'premium', price: '$100' },
        ],
      }
    }
    if (spec === '@/lib/quota/est-time') {
      const d = () => new Date('2026-12-11T00:00:00Z')
      return {
        startOfDayEastUtc: d,
        startOfWeekEastUtc: d,
        startOfMonthEastUtc: d,
        nextDayResetEastUtc: d,
        nextWeekResetEastUtc: d,
      }
    }
    if (spec === '@/lib/billing/wallet-debit-source') {
      return {
        monthlyOnlyCaps: () => monthlyOnly,
        startOfMonthUtc: () => new Date('2026-12-01T00:00:00Z'),
      }
    }
    throw new Error(`Unexpected require: ${spec}`)
  }
  const sandbox = {
    module: mod,
    exports: mod.exports,
    require: customRequire,
    process: { env: envObj },
    console,
    Date,
    Math,
    Number,
    String,
    RegExp,
    Promise,
  }
  vm.runInNewContext(outputText, sandbox, { filename: 'lib/quota/quota.ts' })
  return mod.exports
}

const quotaSrc = readFileSync('lib/quota/quota.ts', 'utf8')
const pricingSrc = readFileSync('lib/marketing/homepage-v2-pricing.ts', 'utf8')

// 1. Constants, pricing tiers, and getQuotaCaps(tier) remain untouched
ok(pricingSrc === execSync(`git show ${STUDIO_UAT_MONTHLY_CAP_BASE_COMMIT}:"lib/marketing/homepage-v2-pricing.ts"`, { encoding: 'utf8' }), 'pricing tiers untouched')
ok(!quotaSrc.includes('VERCEL_ENV'), 'does not branch on VERCEL_ENV')

// 2. Unset -> 10000 for target user (byte-identical to baseline)
{
  const q = loadQuotaModule(quotaSrc, {})
  ok(q.TIER_MONTHLY_CAP_CENTS.premium === 10000, 'TIER_MONTHLY_CAP_CENTS.premium stays 10000')
  ok(q.getQuotaCaps('premium').monthlyCents === 10000, 'getQuotaCaps(premium) stays 10000')
  const st = await q.getQuotaStatus(TARGET_UID, 'premium')
  ok(st.caps.monthlyCents === 10000 && st.caps.weeklyCents === 2500 && st.caps.dailyCents === 1250, 'unset: caps unchanged (10000/2500/1250)')
  ok(q.fitsWithinCaps(st.caps, st.spent, 1) === false, 'unset: 10185 spent is over 10000 cap')
}

// 3. Fail closed when only one of the two config fields is set
{
  const qOnlyCents = loadQuotaModule(quotaSrc, { STUDIO_UAT_MONTHLY_CAP_CENTS: '15000' })
  const st1 = await qOnlyCents.getQuotaStatus(TARGET_UID, 'premium')
  ok(st1.caps.monthlyCents === 10000, 'only CENTS set without USER_ID -> fails closed to 10000')

  const qBlankUid = loadQuotaModule(quotaSrc, { STUDIO_UAT_MONTHLY_CAP_CENTS: '15000', STUDIO_UAT_MONTHLY_CAP_USER_ID: '   ' })
  const st2 = await qBlankUid.getQuotaStatus(TARGET_UID, 'premium')
  ok(st2.caps.monthlyCents === 10000, 'blank USER_ID -> fails closed to 10000')

  const qOnlyUid = loadQuotaModule(quotaSrc, { STUDIO_UAT_MONTHLY_CAP_USER_ID: TARGET_UID })
  const st3 = await qOnlyUid.getQuotaStatus(TARGET_UID, 'premium')
  ok(st3.caps.monthlyCents === 10000, 'only USER_ID set without CENTS -> fails closed to 10000')
}

// 4. Both config fields set: matching premium user gets 15000; different premium user stays 10000; non-premium stays base
{
  const env = { STUDIO_UAT_MONTHLY_CAP_CENTS: '15000', STUDIO_UAT_MONTHLY_CAP_USER_ID: TARGET_UID }
  const q = loadQuotaModule(quotaSrc, env)
  ok(q.TIER_MONTHLY_CAP_CENTS.premium === 10000, 'both set: TIER_MONTHLY_CAP_CENTS.premium stays 10000')
  ok(q.getQuotaCaps('premium').monthlyCents === 10000, 'both set: getQuotaCaps(premium) stays 10000')

  const matchPrem = await q.getQuotaStatus(TARGET_UID, 'premium')
  ok(matchPrem.caps.monthlyCents === 15000, 'matching premium user gets monthlyCents=15000')
  ok(matchPrem.caps.weeklyCents === 2500 && matchPrem.caps.dailyCents === 1250, 'matching premium user keeps weekly=2500 / daily=1250')
  ok(q.fitsWithinCaps(matchPrem.caps, matchPrem.spent, 1) === true, 'matching premium user at 10185 fits under 15000')
  ok(q.fitsWithinCaps(matchPrem.caps, { dailyCents: 0, weeklyCents: 0, monthlyCents: 15000 }, 1) === false, 'matching premium user at 15000 is at cap')

  const otherPrem = await q.getQuotaStatus(OTHER_UID, 'premium')
  ok(otherPrem.caps.monthlyCents === 10000, 'different premium user fails closed to 10000')
  ok(otherPrem.caps.weeklyCents === 2500 && otherPrem.caps.dailyCents === 1250, 'different premium user keeps weekly=2500 / daily=1250')
  ok(q.fitsWithinCaps(otherPrem.caps, otherPrem.spent, 1) === false, 'different premium user at 10185 remains capped at 10000')

  const prefixPrem = await q.getQuotaStatus(`${TARGET_UID}_extra`, 'premium')
  ok(prefixPrem.caps.monthlyCents === 10000, 'prefix-matching user ID fails closed to 10000')

  const matchPro = await q.getQuotaStatus(TARGET_UID, 'pro')
  ok(matchPro.caps.monthlyCents === 5000, 'matching user on pro tier stays 5000')
  const matchStarter = await q.getQuotaStatus(TARGET_UID, 'starter')
  ok(matchStarter.caps.monthlyCents === 2000, 'matching user on starter tier stays 2000')
  const matchFree = await q.getQuotaStatus(TARGET_UID, 'free')
  ok(matchFree.caps.monthlyCents === 0, 'matching user on free tier stays 0')
}

// 5. Trimmed config values still work cleanly for exact matching premium user
{
  const env = { STUDIO_UAT_MONTHLY_CAP_CENTS: '  15000  ', STUDIO_UAT_MONTHLY_CAP_USER_ID: `  ${TARGET_UID}  ` }
  const q = loadQuotaModule(quotaSrc, env)
  const st = await q.getQuotaStatus(TARGET_UID, 'premium')
  ok(st.caps.monthlyCents === 15000, 'trimmed env values apply to exact matching premium user')
}

// 6. Garbage CENTS values -> fail closed to 10000 even for matching premium user
const garbageValues = [
  '',
  '   ',
  '0',
  '-1',
  '-15000',
  '150.5',
  '15000.0',
  '15e3',
  '15_000',
  'abc',
  '15000abc',
  '0x3a98',
  '015000',
  'Infinity',
  'NaN',
  '99999999999999999999999',
  '+15000',
]
for (const bad of garbageValues) {
  const q = loadQuotaModule(quotaSrc, { STUDIO_UAT_MONTHLY_CAP_CENTS: bad, STUDIO_UAT_MONTHLY_CAP_USER_ID: TARGET_UID })
  ok(q.resolveUatMonthlyCapCents(TARGET_UID, 'premium', { STUDIO_UAT_MONTHLY_CAP_CENTS: bad, STUDIO_UAT_MONTHLY_CAP_USER_ID: TARGET_UID }) === null, `garbage ${JSON.stringify(bad)} resolves to null`)
  const st = await q.getQuotaStatus(TARGET_UID, 'premium')
  ok(st.caps.monthlyCents === 10000, `garbage ${JSON.stringify(bad)} falls back to 10000`)
}

// 7. Strip identity back to base commit 0f254d780ab4 (peeling any later peers registered after #681)
const baseQuota = execSync(`git show ${STUDIO_UAT_MONTHLY_CAP_BASE_COMMIT}:"lib/quota/quota.ts"`, { encoding: 'utf8' })
ok(stripStudioUatMonthlyCap('lib/quota/quota.ts', peelLaterPeers('lib/quota/quota.ts', quotaSrc)) === baseQuota, 'strip restores lib/quota/quota.ts byte-for-byte to base')
ok(stripStudioUatMonthlyCap('lib/quota/quota.ts', baseQuota) === baseQuota, 'strip is idempotent on lib/quota/quota.ts')
const baseReg = execSync(`git show ${STUDIO_UAT_MONTHLY_CAP_BASE_COMMIT}:"scripts/studio-later-changes.mjs"`, { encoding: 'utf8' })
const curReg = readFileSync('scripts/studio-later-changes.mjs', 'utf8')
ok(stripStudioUatMonthlyCap('scripts/studio-later-changes.mjs', peelLaterPeers('scripts/studio-later-changes.mjs', curReg)) === baseReg, 'strip restores scripts/studio-later-changes.mjs byte-for-byte to base')
const baseEnv = execSync(`git show ${STUDIO_UAT_MONTHLY_CAP_BASE_COMMIT}:".env.example"`, { encoding: 'utf8' })
const curEnv = readFileSync('.env.example', 'utf8')
ok(curEnv.includes(STUDIO_UAT_MONTHLY_CAP_ENV_BLOCK.trim()), '.env.example contains both UAT cap env vars')
ok(stripStudioUatMonthlyCap('.env.example', peelLaterPeers('.env.example', curEnv)) === baseEnv, 'stripStudioUatMonthlyCap restores .env.example byte-for-byte to base')
ok(stripStudioUatMonthlyCap('.env.example', baseEnv) === baseEnv, 'stripStudioUatMonthlyCap is idempotent on .env.example')
ok(stripLaterEnvBlocks('.env.example', curEnv) === stripLaterEnvBlocks('.env.example', baseEnv), '.env.example strips cleanly via later-changes')

// 8. Mutant checks
const mutants = [
  ['accept zero', s => s.replace('/^[1-9]\\d*$/', '/^\\d+$/').replace('parsed > 0', 'parsed >= 0')],
  ['accept leading zero', s => s.replace('/^[1-9]\\d*$/', '/^\\d+$/')],
  ['drop userId scope', s => s.replace('if (!allowedUserId || typeof userId !== "string" || userId !== allowedUserId) return null', 'if (false) return null')],
  ['drop premium tier gate', s => s.replace('if (tier !== "premium") return null', 'if (false) return null')],
  ['ignore override', s => s.replace('const caps = uatMonthlyCents !== null ? { ...baseCaps, monthlyCents: uatMonthlyCents } : baseCaps', 'const caps = baseCaps')],
]
for (const [name, mutate] of mutants) {
  const mutated = mutate(quotaSrc)
  assert.notEqual(mutated, quotaSrc, `mutant "${name}" must modify source`)
  let killed = false
  try {
    const qZero = loadQuotaModule(mutated, { STUDIO_UAT_MONTHLY_CAP_CENTS: '0', STUDIO_UAT_MONTHLY_CAP_USER_ID: TARGET_UID })
    assert.equal((await qZero.getQuotaStatus(TARGET_UID, 'premium')).caps.monthlyCents, 10000)
    const qLead = loadQuotaModule(mutated, { STUDIO_UAT_MONTHLY_CAP_CENTS: '015000', STUDIO_UAT_MONTHLY_CAP_USER_ID: TARGET_UID })
    assert.equal((await qLead.getQuotaStatus(TARGET_UID, 'premium')).caps.monthlyCents, 10000)
    const qSet = loadQuotaModule(mutated, { STUDIO_UAT_MONTHLY_CAP_CENTS: '15000', STUDIO_UAT_MONTHLY_CAP_USER_ID: TARGET_UID })
    assert.equal((await qSet.getQuotaStatus(TARGET_UID, 'premium')).caps.monthlyCents, 15000)
    assert.equal((await qSet.getQuotaStatus(OTHER_UID, 'premium')).caps.monthlyCents, 10000)
    assert.equal((await qSet.getQuotaStatus(TARGET_UID, 'pro')).caps.monthlyCents, 5000)
  } catch {
    killed = true
  }
  ok(killed, `mutant killed: ${name}`)
}

console.log(`ok ${checks} checks (STUDIO_UAT_MONTHLY_CAP_CENTS + STUDIO_UAT_MONTHLY_CAP_USER_ID)`)
