// OWNER-G (HQ 16:47Z): Unit, mutant, and strip proof for STUDIO_UAT_MONTHLY_CAP_CENTS in lib/quota/quota.ts.
// Run: node scripts/test-studio-uat-monthly-cap.mjs (plain Node, zero network, zero DB, restores process.env).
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
import { stripLaterEnvBlocks } from './studio-later-changes.mjs'

let checks = 0
const ok = (cond, msg) => {
  assert.ok(cond, msg)
  checks++
}

function loadQuotaModule(sourceText, envObj, monthlyOnly = true) {
  const { outputText } = ts.transpileModule(sourceText, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const mod = { exports: {} }
  const customRequire = (spec) => {
    if (spec === '@/lib/prisma') return { prisma: {} }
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
  }
  vm.runInNewContext(outputText, sandbox, { filename: 'lib/quota/quota.ts' })
  return mod.exports
}

const quotaSrc = readFileSync('lib/quota/quota.ts', 'utf8')
const pricingSrc = readFileSync('lib/marketing/homepage-v2-pricing.ts', 'utf8')

// 1. Constant & pricing tiers remain untouched
ok(pricingSrc === execSync(`git show ${STUDIO_UAT_MONTHLY_CAP_BASE_COMMIT}:"lib/marketing/homepage-v2-pricing.ts"`, { encoding: 'utf8' }), 'pricing tiers untouched')

// 2. Unset -> 10000 (byte-identical to baseline for all tiers)
{
  const env = {}
  const q = loadQuotaModule(quotaSrc, env, true)
  ok(q.TIER_MONTHLY_CAP_CENTS.premium === 10000, 'TIER_MONTHLY_CAP_CENTS.premium stays 10000')
  ok(q.parseUatMonthlyCapCents(undefined) === null, 'unset parses to null')
  const prem = q.getQuotaCaps('premium')
  ok(prem.monthlyCents === 10000 && prem.weeklyCents === 2500 && prem.dailyCents === 1250, 'unset: premium caps unchanged (10000/2500/1250)')
  ok(q.getQuotaCaps('pro').monthlyCents === 5000, 'unset: pro stays 5000')
  ok(q.getQuotaCaps('starter').monthlyCents === 2000, 'unset: starter stays 2000')
  ok(q.getQuotaCaps('free').monthlyCents === 0, 'unset: free stays 0')
  ok(q.fitsWithinCaps(prem, { dailyCents: 0, weeklyCents: 0, monthlyCents: 10185 }, 1) === false, 'unset: 10185 spent is over 10000 cap')
}

// 3. Set 15000 -> 15000 for monthly cap check ONLY (weekly/daily & TIER_MONTHLY_CAP_CENTS unchanged; free stays 0)
{
  const env = { STUDIO_UAT_MONTHLY_CAP_CENTS: '15000' }
  const q = loadQuotaModule(quotaSrc, env, true)
  ok(q.TIER_MONTHLY_CAP_CENTS.premium === 10000, 'set 15000: TIER_MONTHLY_CAP_CENTS.premium still 10000')
  ok(q.parseUatMonthlyCapCents('15000') === 15000, '15000 parses to 15000')
  ok(q.parseUatMonthlyCapCents('  15000  ') === 15000, 'trimmed 15000 parses to 15000')
  const prem = q.getQuotaCaps('premium')
  ok(prem.monthlyCents === 15000, 'set 15000: premium monthlyCents is 15000')
  ok(prem.weeklyCents === 2500 && prem.dailyCents === 1250, 'set 15000: weekly/daily caps stay derived from base constant')
  ok(q.getQuotaCaps('free').monthlyCents === 0, 'set 15000: free tier remains 0 (fail-closed)')
  ok(q.fitsWithinCaps(prem, { dailyCents: 0, weeklyCents: 0, monthlyCents: 10185 }, 1) === true, 'set 15000: 10185 spent fits under 15000 cap')
  ok(q.fitsWithinCaps(prem, { dailyCents: 0, weeklyCents: 0, monthlyCents: 15000 }, 1) === false, 'set 15000: 15000 spent is at cap')
}

// 4. Garbage values -> 10000 (default constant wins)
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
  const env = { STUDIO_UAT_MONTHLY_CAP_CENTS: bad }
  const q = loadQuotaModule(quotaSrc, env, true)
  ok(q.parseUatMonthlyCapCents(bad) === null, `garbage ${JSON.stringify(bad)} parses to null`)
  ok(q.getQuotaCaps('premium').monthlyCents === 10000, `garbage ${JSON.stringify(bad)} falls back to 10000`)
}

// 5. Strip identity back to base commit 0f254d780ab4
const baseQuota = execSync(`git show ${STUDIO_UAT_MONTHLY_CAP_BASE_COMMIT}:"lib/quota/quota.ts"`, { encoding: 'utf8' })
ok(stripStudioUatMonthlyCap('lib/quota/quota.ts', quotaSrc) === baseQuota, 'strip restores lib/quota/quota.ts byte-for-byte to base')
ok(stripStudioUatMonthlyCap('lib/quota/quota.ts', baseQuota) === baseQuota, 'strip is idempotent on lib/quota/quota.ts')
const baseReg = execSync(`git show ${STUDIO_UAT_MONTHLY_CAP_BASE_COMMIT}:"scripts/studio-later-changes.mjs"`, { encoding: 'utf8' })
const curReg = readFileSync('scripts/studio-later-changes.mjs', 'utf8')
ok(stripStudioUatMonthlyCap('scripts/studio-later-changes.mjs', curReg) === baseReg, 'strip restores scripts/studio-later-changes.mjs byte-for-byte to base')
const baseEnv = execSync(`git show ${STUDIO_UAT_MONTHLY_CAP_BASE_COMMIT}:".env.example"`, { encoding: 'utf8' })
const curEnv = readFileSync('.env.example', 'utf8')
ok(curEnv.includes(STUDIO_UAT_MONTHLY_CAP_ENV_BLOCK.trim()), '.env.example contains STUDIO_UAT_MONTHLY_CAP_CENTS block')
ok(stripLaterEnvBlocks('.env.example', curEnv) === stripLaterEnvBlocks('.env.example', baseEnv), '.env.example strips cleanly via later-changes')

// 6. Mutant checks
const mutants = [
  ['accept zero', s => s.replace('/^[1-9]\\d*$/', '/^\\d+$/').replace('parsed > 0', 'parsed >= 0')],
  ['accept leading zero', s => s.replace('/^[1-9]\\d*$/', '/^\\d+$/')],
  ['override weekly', s => s.replace('Math.round(baseMonthlyCents / 4)', 'Math.round(monthlyCents / 4)')],
  ['override free tier', s => s.replace('baseMonthlyCents > 0 ? parseUatMonthlyCapCents() : null', 'parseUatMonthlyCapCents()')],
  ['ignore override', s => s.replace('const monthlyCents = uatMonthlyCents ?? baseMonthlyCents', 'const monthlyCents = baseMonthlyCents')],
]
for (const [name, mutate] of mutants) {
  const mutated = mutate(quotaSrc)
  assert.notEqual(mutated, quotaSrc, `mutant "${name}" must modify source`)
  let killed = false
  try {
    const qZero = loadQuotaModule(mutated, { STUDIO_UAT_MONTHLY_CAP_CENTS: '0' }, true)
    assert.equal(qZero.getQuotaCaps('premium').monthlyCents, 10000)
    const qLeadZero = loadQuotaModule(mutated, { STUDIO_UAT_MONTHLY_CAP_CENTS: '015000' }, true)
    assert.equal(qLeadZero.getQuotaCaps('premium').monthlyCents, 10000)
    const qSet = loadQuotaModule(mutated, { STUDIO_UAT_MONTHLY_CAP_CENTS: '15000' }, true)
    assert.equal(qSet.getQuotaCaps('premium').monthlyCents, 15000)
    assert.equal(qSet.getQuotaCaps('premium').weeklyCents, 2500)
    assert.equal(qSet.getQuotaCaps('free').monthlyCents, 0)
  } catch {
    killed = true
  }
  ok(killed, `mutant killed: ${name}`)
}

console.log(`ok ${checks} checks (STUDIO_UAT_MONTHLY_CAP_CENTS)`)
