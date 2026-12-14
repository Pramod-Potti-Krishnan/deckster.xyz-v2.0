// Offline proof + unit + mutation suite for G-VAR-1 (CA2-259):
// Self-service UAT-only Vercel env var workflow (.github/workflows/set-vercel-uat-var.yml + scripts/set-vercel-uat-var.mjs).
// Plain node, zero network, zero disk mutations.

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import {
  ALLOWED_PROJECT_NAME,
  ALLOWED_REF,
  FORBIDDEN_PROJECT_NAME,
  runSetVercelUatVar,
  validateInputs,
  verifyUatVersion,
} from './set-vercel-uat-var.mjs'
import {
  STUDIO_SET_VERCEL_UAT_VAR_BASE_COMMIT,
  STUDIO_SET_VERCEL_UAT_VAR_SCOPE_FILES,
  stripStudioSetVercelUatVar,
} from './studio-set-vercel-uat-var-strip.mjs'
import { LATER_CHANGE_FILES, LATER_STRIPS, stripLaterChanges } from './studio-later-changes.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8')
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 })

const WORKFLOW_REL = '.github/workflows/set-vercel-uat-var.yml'
const HELPER_REL = 'scripts/set-vercel-uat-var.mjs'
const BASE_COMMIT = 'e7ceb00e1285000356c3e488c740e3697de2d9fb'

function makeEnv(overrides = {}) {
  return {
    GITHUB_REF: 'refs/heads/uat',
    VAR_ACTION: 'set',
    VAR_NAME: 'NEXT_PUBLIC_STUDIO_DEMO_FLAG',
    VAR_VALUE: 'true',
    VAR_TARGET: 'production',
    VERCEL_ORG_ID: 'team_uat_org',
    VERCEL_UAT_PROJECT_ID: 'prj_uat_123',
    VERCEL_PROD_PROJECT_ID: 'prj_prod_999',
    VERCEL_TOKEN: 'vtok_synthetic_test_only',
    ...overrides,
  }
}

function makeMockFetch({
  project = { id: 'prj_uat_123', name: 'deckster-xyz-uat' },
  projectStatus = 200,
  upsertStatus = 200,
  envs = [],
  deleteStatus = 200,
  patchStatus = 200,
  versionResponses = [{ status: 200, body: { build_sha: 'abc12345' } }],
} = {}) {
  const calls = []
  let versionIdx = 0
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url, method: init.method ?? 'GET', headers: init.headers ?? {}, body: init.body })
    if (url.includes('/api/version')) {
      const next = versionResponses[Math.min(versionIdx++, versionResponses.length - 1)]
      return {
        ok: next.status >= 200 && next.status < 300,
        status: next.status,
        json: async () => next.body,
      }
    }
    if (url.includes('/v9/projects/') && !url.includes('/env')) {
      return {
        ok: projectStatus >= 200 && projectStatus < 300,
        status: projectStatus,
        json: async () => project,
      }
    }
    if (url.includes('/v10/projects/') && url.includes('/env?upsert=true')) {
      return {
        ok: upsertStatus >= 200 && upsertStatus < 300,
        status: upsertStatus,
        json: async () => ({ id: 'env_1', key: 'ok', value: 'NEVER_LOG_ME' }),
      }
    }
    if (url.includes('/v9/projects/') && url.includes('/env?')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ envs }),
      }
    }
    if (init.method === 'DELETE') {
      return { ok: deleteStatus >= 200 && deleteStatus < 300, status: deleteStatus, json: async () => ({}) }
    }
    if (init.method === 'PATCH') {
      return { ok: patchStatus >= 200 && patchStatus < 300, status: patchStatus, json: async () => ({}) }
    }
    throw new Error(`Unexpected fetch URL: ${url}`)
  }
  return { calls, fetchImpl }
}

async function runCoreSuite(mod) {
  // 1. Refuses non-uat refs BEFORE calling fetch
  for (const badRef of ['refs/heads/main', 'refs/heads/feature', 'refs/tags/prod-1', '', undefined]) {
    const mock = makeMockFetch()
    const logs = []
    await assert.rejects(
      () => mod.runSetVercelUatVar({ env: makeEnv({ GITHUB_REF: badRef }), fetchImpl: mock.fetchImpl, log: l => logs.push(l) }),
      /refs\/heads\/uat/,
      `non-uat ref rejected: ${String(badRef)}`,
    )
    assert.equal(mock.calls.length, 0, 'zero fetch calls on non-uat ref')
  }

  // 2. Refuses production project id / deckster-xyz-v2-0 BEFORE any write
  {
    const mock = makeMockFetch()
    await assert.rejects(
      () => mod.runSetVercelUatVar({ env: makeEnv({ VERCEL_UAT_PROJECT_ID: 'prj_prod_999', VERCEL_PROD_PROJECT_ID: 'prj_prod_999' }), fetchImpl: mock.fetchImpl, log: () => {} }),
      /VERCEL_PROD_PROJECT_ID/,
    )
    assert.equal(mock.calls.length, 0, 'zero fetch calls when UAT id === PROD id')
  }
  {
    const mock = makeMockFetch()
    await assert.rejects(
      () => mod.runSetVercelUatVar({ env: makeEnv({ VERCEL_UAT_PROJECT_ID: 'deckster-xyz-v2-0' }), fetchImpl: mock.fetchImpl, log: () => {} }),
      /deckster-xyz-v2-0/,
    )
    assert.equal(mock.calls.length, 0)
  }
  {
    const mock = makeMockFetch({ project: { id: 'prj_uat_123', name: 'deckster-xyz-v2-0' } })
    await assert.rejects(
      () => mod.runSetVercelUatVar({ env: makeEnv(), fetchImpl: mock.fetchImpl, log: () => {} }),
      /deckster-xyz-uat/,
    )
    assert.equal(mock.calls.length, 1, 'only GET project verification runs; zero write calls when API returns deckster-xyz-v2-0')
  }
  {
    const mock = makeMockFetch({ project: { id: 'prj_uat_123', name: 'some-other-project' } })
    await assert.rejects(
      () => mod.runSetVercelUatVar({ env: makeEnv(), fetchImpl: mock.fetchImpl, log: () => {} }),
      /deckster-xyz-uat/,
    )
    assert.equal(mock.calls.length, 1, 'zero write calls when project.name !== deckster-xyz-uat')
  }
  {
    const mock = makeMockFetch({ project: { id: 'prj_other_id', name: 'deckster-xyz-uat' } })
    await assert.rejects(
      () => mod.runSetVercelUatVar({ env: makeEnv(), fetchImpl: mock.fetchImpl, log: () => {} }),
      /mismatch/,
    )
    assert.equal(mock.calls.length, 1, 'zero write calls when project.id mismatches')
  }

  // 3. Refuses invalid targets, malformed names, VERCEL_*, and CA2-259 secret names & secret-looking values
  for (const badTarget of ['development', 'prod', 'all', '']) {
    const mock = makeMockFetch()
    await assert.rejects(
      () => mod.runSetVercelUatVar({ env: makeEnv({ VAR_TARGET: badTarget }), fetchImpl: mock.fetchImpl, log: () => {} }),
      /target/,
    )
    assert.equal(mock.calls.length, 0)
  }
  for (const badName of [
    'lowercase_flag',
    '1BAD_NAME',
    'A',
    'BAD-DASH',
    'VERCEL_PROJECT_ID',
    'VERCEL_ORG_ID',
    'SUPABASE_JWT_SECRET',
    'SUPABASE_SERVICE_ROLE_KEY',
    'NEXTAUTH_SECRET',
    'STRIPE_WEBHOOK_SECRET',
    'MODEL_ROUTER_TOKEN',
    'OPENAI_API_KEY',
    'ADMIN_PASSWORD',
    'PRIVATE_CERT',
    'SIGNING_SALT',
    'OAUTH_CREDENTIAL',
    'DATABASE_URL',
    'DIRECT_URL',
    'POSTGRES_URL',
    'REDIS_URL',
  ]) {
    const mock = makeMockFetch()
    await assert.rejects(
      () => mod.runSetVercelUatVar({ env: makeEnv({ VAR_NAME: badName }), fetchImpl: mock.fetchImpl, log: () => {} }),
      /Refused/,
      `forbidden/malformed name rejected: ${badName}`,
    )
    assert.equal(mock.calls.length, 0, `zero fetch calls for forbidden name ${badName}`)
  }

  // Empty value refused on action=set
  {
    const mock = makeMockFetch()
    await assert.rejects(
      () => mod.runSetVercelUatVar({ env: makeEnv({ VAR_VALUE: '' }), fetchImpl: mock.fetchImpl, log: () => {} }),
      /non-empty value/,
    )
    assert.equal(mock.calls.length, 0)
  }

  // CA2-259 secret-looking values refused BEFORE fetch and NEVER echoed in error message!
  for (const secretVal of [
    'sk' + '-abc1234567890',
    'gl' + 'pat-xyz123456',
    'gh' + 'p_1234567890abcdef',
    'gh' + 'o_1234567890abcdef',
    'eyJ' + 'hbGciOiJIUzI1NiJ9.payload.sig',
    '-----' + 'BEGIN PRIVATE KEY-----',
    'wh' + 'sec_1234567890',
    'rk_' + 'live_1234567890',
    'sk_' + 'live_1234567890',
    'pk_' + 'live_1234567890',
    'postgres://' + 'user:pass@host/db',
    'postgresql://' + 'user:pass@host/db',
  ]) {
    const mock = makeMockFetch()
    const logs = []
    let errMsg = ''
    try {
      await mod.runSetVercelUatVar({ env: makeEnv({ VAR_VALUE: secretVal }), fetchImpl: mock.fetchImpl, log: l => logs.push(l) })
      assert.fail(`secret value should have been rejected: ${secretVal}`)
    } catch (err) {
      errMsg = err instanceof Error ? err.message : String(err)
    }
    assert.match(errMsg, /secret\/credential pattern/)
    assert.equal(errMsg.includes(secretVal), false, 'error message must NEVER echo the rejected secret value')
    assert.equal(mock.calls.length, 0, 'zero fetch calls for secret-looking value')
  }

  // 4. Happy path: action=set (upsert=true, masks value & token, logs name/target/status ONLY — NEVER value or token!)
  {
    const testVal = 'https://uat-flag-value-sentinel.example.test'
    const testTok = 'vtok_never_print_me_9876'
    const mock = makeMockFetch()
    const logs = []
    const res = await mod.runSetVercelUatVar({
      env: makeEnv({ VAR_ACTION: 'set', VAR_NAME: 'NEXT_PUBLIC_STUDIO_G_VAR_1_SMOKE', VAR_VALUE: testVal, VAR_TARGET: 'production', VERCEL_TOKEN: testTok }),
      fetchImpl: mock.fetchImpl,
      log: l => logs.push(l),
    })
    assert.equal(res.ok, true)
    assert.equal(res.action, 'set')
    assert.equal(res.project, 'deckster-xyz-uat')
    assert.equal(res.name, 'NEXT_PUBLIC_STUDIO_G_VAR_1_SMOKE')
    assert.equal(res.target, 'production')
    assert.equal(mock.calls.length, 2)
    assert.equal(mock.calls[0].method, 'GET')
    assert.ok(mock.calls[0].url.includes('/v9/projects/prj_uat_123?teamId=team_uat_org'))
    assert.equal(mock.calls[1].method, 'POST')
    assert.ok(mock.calls[1].url.includes('/v10/projects/prj_uat_123/env?upsert=true&teamId=team_uat_org'))
    assert.deepEqual(JSON.parse(mock.calls[1].body), {
      key: 'NEXT_PUBLIC_STUDIO_G_VAR_1_SMOKE',
      value: testVal,
      type: 'plain',
      target: ['production'],
    })
    // First two lines MUST be ::add-mask::
    assert.equal(logs[0], `::add-mask::${testVal}`)
    assert.equal(logs[1], `::add-mask::${testTok}`)
    // Non-mask log lines MUST NOT contain value or token
    const visibleLogs = logs.filter(l => !l.startsWith('::add-mask::')).join('\n')
    assert.equal(visibleLogs.includes(testVal), false, 'value must NEVER appear in non-mask logs')
    assert.equal(visibleLogs.includes(testTok), false, 'token must NEVER appear in non-mask logs')
    assert.equal(visibleLogs.includes('NEVER_LOG_ME'), false, 'API response value must NEVER appear in logs')
    assert.ok(visibleLogs.includes('name=NEXT_PUBLIC_STUDIO_G_VAR_1_SMOKE'))
    assert.ok(visibleLogs.includes('project=deckster-xyz-uat'))
  }

  // 5. Happy path: action=remove (single-target DELETE + multi-target PATCH) + fail when missing
  {
    const mock = makeMockFetch({
      envs: [
        { id: 'env_single', key: 'NEXT_PUBLIC_STUDIO_G_VAR_1_SMOKE', value: 'HIDDEN_VAL', target: ['production'] },
        { id: 'env_shared', key: 'NEXT_PUBLIC_STUDIO_G_VAR_1_SMOKE', value: 'HIDDEN_VAL_2', target: ['production', 'preview'] },
      ],
    })
    const logs = []
    const res = await mod.runSetVercelUatVar({
      env: makeEnv({ VAR_ACTION: 'remove', VAR_NAME: 'NEXT_PUBLIC_STUDIO_G_VAR_1_SMOKE', VAR_VALUE: '', VAR_TARGET: 'production' }),
      fetchImpl: mock.fetchImpl,
      log: l => logs.push(l),
    })
    assert.equal(res.ok, true)
    assert.equal(res.removedCount, 2)
    assert.equal(mock.calls[2].method, 'DELETE')
    assert.ok(mock.calls[2].url.includes('/env/env_single?teamId=team_uat_org'))
    assert.equal(mock.calls[3].method, 'PATCH')
    assert.ok(mock.calls[3].url.includes('/env/env_shared?teamId=team_uat_org'))
    assert.deepEqual(JSON.parse(mock.calls[3].body), { target: ['preview'] })
    const joined = logs.join('\n')
    assert.equal(joined.includes('HIDDEN_VAL'), false, 'existing env values must NEVER be logged on remove')
  }
  {
    const mock = makeMockFetch({ envs: [] })
    await assert.rejects(
      () => mod.runSetVercelUatVar({ env: makeEnv({ VAR_ACTION: 'remove', VAR_NAME: 'NEXT_PUBLIC_MISSING_VAR', VAR_VALUE: '' }), fetchImpl: mock.fetchImpl, log: () => {} }),
      /No matching env var/,
    )
  }

  // 6. /api/version verification: retries until 200 with non-empty build_sha, fails if never valid
  {
    const mock = makeMockFetch({
      versionResponses: [
        { status: 503, body: {} },
        { status: 200, body: { build_sha: 'e7ceb00e' } },
      ],
    })
    const logs = []
    const res = await mod.verifyUatVersion({
      fetchImpl: mock.fetchImpl,
      retries: 3,
      delayMs: 1,
      sleepImpl: async () => {},
      log: l => logs.push(l),
    })
    assert.equal(res.ok, true)
    assert.equal(res.status, 200)
    assert.equal(res.buildSha, 'e7ceb00e')
    assert.equal(logs[0], '[verify-uat-version] HTTP=200 build_sha=e7ceb00e')
  }
  {
    const mock = makeMockFetch({ versionResponses: [{ status: 200, body: { build_sha: '' } }] })
    await assert.rejects(
      () => mod.verifyUatVersion({ fetchImpl: mock.fetchImpl, retries: 2, delayMs: 1, sleepImpl: async () => {}, log: () => {} }),
      /verification failed/,
    )
  }
}

let passed = 0
async function check(name, fn) {
  await fn()
  passed++
  console.log(`PASS [${passed}]: ${name}`)
}

const workflowSrc = read(WORKFLOW_REL)
const helperSrc = read(HELPER_REL)

await check('1. Workflow YAML contract (workflow_dispatch only, refs/heads/uat, environment: uat, CA2-259 non-secret copy, ::add-mask::, project guards, zero vercel link, deploy + /api/version)', () => {
  assert.ok(/^\s*workflow_dispatch:/m.test(workflowSrc), 'workflow_dispatch trigger present')
  assert.equal(/^\s*push:/m.test(workflowSrc), false, 'NO push trigger')
  assert.equal(/^\s*pull_request:/m.test(workflowSrc), false, 'NO pull_request trigger')
  assert.ok(workflowSrc.includes("if: ${{ github.ref == 'refs/heads/uat' }}"), 'job gated to refs/heads/uat')
  assert.ok(/^\s*environment:\s*uat$/m.test(workflowSrc), 'environment: uat required')
  assert.ok(workflowSrc.includes('group: frontend-uat') && workflowSrc.includes('cancel-in-progress: false'), 'concurrency serialized on frontend-uat')
  assert.ok(workflowSrc.includes("Non-secret values only (switches, URLs, names). Secrets stay PK's."), 'CA2-259 non-secret input guidance present')
  assert.ok(workflowSrc.includes('::add-mask::${VAR_VALUE}'), 'masks VAR_VALUE')
  assert.ok(workflowSrc.includes('::add-mask::${VERCEL_TOKEN}'), 'masks VERCEL_TOKEN')
  assert.ok(workflowSrc.includes('VERCEL_UAT_PROJECT_ID') && workflowSrc.includes('VERCEL_PROD_PROJECT_ID'), 'checks UAT vs PROD project id')
  assert.ok(workflowSrc.includes('deckster-xyz-v2-0'), 'explicitly guards against deckster-xyz-v2-0')
  assert.ok(workflowSrc.includes('vercel@54.21.1 pull --yes --environment=production') && workflowSrc.includes('vercel@54.21.1 build --prod') && workflowSrc.includes('vercel@54.21.1 deploy --prebuilt --prod'), 'matches deploy-uat.yml deploy steps')
  assert.ok(workflowSrc.includes('node scripts/set-vercel-uat-var.mjs --verify-version'), 'verifies /api/version build_sha after deploy')
  // Zero vercel link anywhere in workflow or helper
  assert.equal(/vercel\s+link/i.test(workflowSrc), false, 'workflow MUST NOT run vercel link')
  assert.equal(/vercel\s+link/i.test(helperSrc), false, 'helper MUST NOT run vercel link')
  // Only one job (no pre-job or non-uat job reads secrets)
  const jobHeaders = workflowSrc.match(/^  [a-zA-Z0-9_-]+:\n    name:/gm) ?? []
  assert.equal(jobHeaders.length, 1, 'single refs/heads/uat-gated job only')
})

await check('2. Helper unit proof (CA2-259 non-uat ref, prod project guards, secret name/value blocking, mask & zero leak, set upsert, remove DELETE/PATCH, /api/version)', async () => {
  assert.equal(ALLOWED_REF, 'refs/heads/uat')
  assert.equal(ALLOWED_PROJECT_NAME, 'deckster-xyz-uat')
  assert.equal(FORBIDDEN_PROJECT_NAME, 'deckster-xyz-v2-0')
  assert.equal(/^\s*import\s/m.test(helperSrc), false, 'helper is import-free')
  await runCoreSuite({ runSetVercelUatVar, validateInputs, verifyUatVersion })
})

await check('3. Zero app/config files touched (app/, components/, hooks/, lib/, .env.example, prisma/, package.json untouched) & stack-tolerant strip byte-identity', () => {
  const modified = git('diff', '--name-only', STUDIO_SET_VERCEL_UAT_VAR_BASE_COMMIT).split('\n').filter(Boolean)
  for (const rel of modified) {
    assert.ok(LATER_CHANGE_FILES.has(rel), `${rel} missing from LATER_CHANGE_FILES`)
  }
  const forbiddenPrefixes = ['app/', 'components/', 'hooks/', 'lib/', 'prisma/']
  const forbiddenExact = new Set(['.env.example', 'package.json', 'pnpm-lock.yaml'])
  for (const rel of STUDIO_SET_VERCEL_UAT_VAR_SCOPE_FILES) {
    assert.ok(LATER_CHANGE_FILES.has(rel), `${rel} missing from LATER_CHANGE_FILES`)
    assert.equal(forbiddenPrefixes.some(p => rel.startsWith(p)), false, `G-VAR-1 scope must not include app/config file: ${rel}`)
    assert.equal(forbiddenExact.has(rel), false, `G-VAR-1 scope must not include config file: ${rel}`)
  }
  const idx = LATER_STRIPS.indexOf(stripStudioSetVercelUatVar)
  assert.ok(idx >= 0, 'strip registered in LATER_STRIPS')
  const peelPeers = (rel, text) => LATER_STRIPS.slice(idx + 1).reduceRight((out, s) => s(rel, out) ?? out, text)
  const curReg = peelPeers('scripts/studio-later-changes.mjs', read('scripts/studio-later-changes.mjs'))
  const baseReg = peelPeers('scripts/studio-later-changes.mjs', git('show', `${STUDIO_SET_VERCEL_UAT_VAR_BASE_COMMIT}:scripts/studio-later-changes.mjs`))
  const stripped = stripStudioSetVercelUatVar('scripts/studio-later-changes.mjs', curReg)
  assert.equal(stripped, baseReg, 'scripts/studio-later-changes.mjs strip restores byte-for-byte to base')
  assert.equal(stripStudioSetVercelUatVar('scripts/studio-later-changes.mjs', stripped), baseReg, 'strip is idempotent')
  assert.equal(
    stripLaterChanges('scripts/studio-later-changes.mjs', read('scripts/studio-later-changes.mjs')),
    stripLaterChanges('scripts/studio-later-changes.mjs', git('show', `${STUDIO_SET_VERCEL_UAT_VAR_BASE_COMMIT}:scripts/studio-later-changes.mjs`)),
  )
  const secretRe = /\b(sk_live_|sk_test_|eyJhbGciOi[A-Za-z0-9_-]{20,}|AKIA[0-9A-Z]{16}|ghp_[A-Za-z0-9]{20,}|sb_secret_)\b/
  assert.equal(secretRe.test(workflowSrc), false, 'no hardcoded secret in workflow')
  assert.equal(secretRe.test(helperSrc), false, 'no hardcoded secret in helper')
})

const MUTANTS = [
  ['M1: allows non-uat ref', 'if (ref !== ALLOWED_REF) {', 'if (false) {'],
  ['M2: allows UAT id === PROD id', 'if (cleanProdId && cleanUatId === cleanProdId) {', 'if (false) {'],
  ['M3: skips project.name === deckster-xyz-uat check', 'project.name !== ALLOWED_PROJECT_NAME ||', 'false ||'],
  ['M4: allows VERCEL_* var names', "if (name.startsWith('VERCEL_')) {", 'if (false) {'],
  ['M5: allows secret var names (CA2-259)', 'if (FORBIDDEN_EXACT_NAMES.has(name) || SECRET_NAME_RE.test(name)) {', 'if (false) {'],
  ['M6: allows secret-looking values (CA2-259)', 'if (looksLikeSecretValue(value)) {', 'if (false) {'],
  ['M7: allows empty value on action=set', "if (typeof value !== 'string' || value.length === 0) {", 'if (false) {'],
  ['M8: skips ::add-mask:: for VAR_VALUE', 'if (rawValue) log(`::add-mask::${rawValue}`)', ''],
  ['M9: leaks VAR_VALUE into non-mask log', 'log(\n      `[set-vercel-uat-var] action=set project=${ALLOWED_PROJECT_NAME} name=${cfg.name} target=${cfg.target} status=${upsertRes.status}`,\n    )', 'log(`[set-vercel-uat-var] value=${cfg.value}`)'],
  ['M10: allows remove to silently pass when var missing', 'if (matches.length === 0) {', 'if (false) {'],
  ['M11: accepts empty build_sha from /api/version', 'if (buildSha) {', 'if (true) {'],
]

let caught = 0
for (const [name, from, to] of MUTANTS) {
  assert.ok(helperSrc.includes(from), `mutant anchor missing: ${name}`)
  const mutated = helperSrc.replace(from, to)
  const tmpUrl = `data:text/javascript;base64,${Buffer.from(mutated, 'utf8').toString('base64')}`
  const mutMod = await import(tmpUrl)
  let failed = false
  try {
    await runCoreSuite(mutMod)
  } catch {
    failed = true
  }
  assert.equal(failed, true, `MUTANT SURVIVED: ${name}`)
  caught++
  passed++
  console.log(`PASS [${passed}]: Mutant caught — ${name}`)
}

console.log(`\nALL ${passed} CHECKS PASSED (including ${caught}/${MUTANTS.length} mutants caught).`)
