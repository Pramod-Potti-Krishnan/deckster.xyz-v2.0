#!/usr/bin/env node
// G-VAR-1 (CA2-259): Self-service UAT-only Vercel env var helper for deckster-xyz-uat.
// Import-free (Node built-in fetch only), REST API only (never links projects), masks & never logs values or tokens.
// Non-secret values only (switches, URLs, names). Secrets stay PK's.

export const ALLOWED_REF = 'refs/heads/uat'
export const ALLOWED_PROJECT_NAME = 'deckster-xyz-uat'
export const FORBIDDEN_PROJECT_NAME = 'deckster-xyz-v2-0'
export const ALLOWED_TARGETS = ['production', 'preview']
export const ALLOWED_ACTIONS = ['set', 'remove']
export const UAT_VERSION_URL = 'https://deckster-xyz-uat.vercel.app/api/version'

export const ENV_NAME_RE = /^[A-Z][A-Z0-9_]{1,127}$/
export const SECRET_NAME_RE = /(^|_)(SECRET|TOKEN|KEY|PASSWORD|PASS|PRIVATE|CREDENTIAL|SIGNING|WEBHOOK_SECRET)(_|$)/i
export const FORBIDDEN_EXACT_NAMES = new Set([
  'DATABASE_URL',
  'DIRECT_URL',
  'POSTGRES_URL',
  'REDIS_URL',
])

export const SECRET_VALUE_PATTERNS = [
  new RegExp('sk' + '-[A-Za-z0-9]'),
  new RegExp('gl' + 'pat-'),
  new RegExp('gh' + 'p_'),
  new RegExp('gh' + 'o_'),
  new RegExp('eyJ' + 'hbGci'),
  new RegExp('-----' + 'BEGIN'),
  new RegExp('wh' + 'sec_'),
  new RegExp('rk_' + 'live_'),
  new RegExp('sk_' + 'live_'),
  new RegExp('pk_' + 'live_'),
  /postgres:\/\//i,
  /postgresql:\/\//i,
]

export function isForbiddenVarName(name) {
  if (typeof name !== 'string') return true
  if (!ENV_NAME_RE.test(name)) return true
  if (name.startsWith('VERCEL_')) return true
  if (FORBIDDEN_EXACT_NAMES.has(name)) return true
  if (SECRET_NAME_RE.test(name)) return true
  return false
}

export function looksLikeSecretValue(value) {
  if (typeof value !== 'string') return false
  for (const re of SECRET_VALUE_PATTERNS) {
    if (re.test(value)) return true
  }
  return false
}

export function validateInputs({
  ref,
  action,
  name,
  value,
  target,
  orgId,
  uatProjectId,
  prodProjectId,
  token,
}) {
  if (ref !== ALLOWED_REF) {
    throw new Error(`Refused: GITHUB_REF must be ${ALLOWED_REF}`)
  }
  if (!ALLOWED_ACTIONS.includes(action)) {
    throw new Error(`Refused: action must be one of ${ALLOWED_ACTIONS.join(', ')}`)
  }
  if (!ALLOWED_TARGETS.includes(target)) {
    throw new Error(`Refused: target must be one of ${ALLOWED_TARGETS.join(', ')}`)
  }
  if (typeof name !== 'string' || !ENV_NAME_RE.test(name)) {
    throw new Error('Refused: env var name must match ^[A-Z][A-Z0-9_]{1,127}$')
  }
  if (name.startsWith('VERCEL_')) {
    throw new Error('Refused: VERCEL_* variables cannot be modified by this workflow')
  }
  if (FORBIDDEN_EXACT_NAMES.has(name) || SECRET_NAME_RE.test(name)) {
    throw new Error('Refused: non-secret values only (switches, URLs, names); secret/credential variable names are blocked')
  }
  if (action === 'set') {
    if (typeof value !== 'string' || value.length === 0) {
      throw new Error('Refused: non-empty value is required when action=set')
    }
    if (/[\r\n]/.test(value)) {
      throw new Error('Refused: value must be single-line')
    }
    if (looksLikeSecretValue(value)) {
      throw new Error('Refused: value matches a secret/credential pattern; non-secret values only')
    }
  }
  const cleanOrgId = typeof orgId === 'string' ? orgId.trim() : ''
  const cleanUatId = typeof uatProjectId === 'string' ? uatProjectId.trim() : ''
  const cleanProdId = typeof prodProjectId === 'string' ? prodProjectId.trim() : ''
  const cleanToken = typeof token === 'string' ? token.trim() : ''

  if (!cleanOrgId || !cleanUatId) {
    throw new Error('Refused: VERCEL_ORG_ID and VERCEL_UAT_PROJECT_ID must be non-empty')
  }
  if (!cleanToken) {
    throw new Error('Refused: VERCEL_TOKEN must be non-empty')
  }
  if (cleanProdId && cleanUatId === cleanProdId) {
    throw new Error('Refused: VERCEL_UAT_PROJECT_ID matches VERCEL_PROD_PROJECT_ID')
  }
  if (cleanUatId === FORBIDDEN_PROJECT_NAME) {
    throw new Error(`Refused: production project ${FORBIDDEN_PROJECT_NAME} is blocked`)
  }

  return {
    ref,
    action,
    name,
    value: action === 'set' ? value : '',
    target,
    orgId: cleanOrgId,
    uatProjectId: cleanUatId,
    prodProjectId: cleanProdId,
    token: cleanToken,
  }
}

export async function runSetVercelUatVar({
  env = process.env,
  fetchImpl = globalThis.fetch,
  log = line => console.log(line),
} = {}) {
  const rawToken = typeof env.VERCEL_TOKEN === 'string' ? env.VERCEL_TOKEN : ''
  const rawValue = typeof env.VAR_VALUE === 'string' ? env.VAR_VALUE : ''
  if (rawValue) log(`::add-mask::${rawValue}`)
  if (rawToken) log(`::add-mask::${rawToken}`)

  const cfg = validateInputs({
    ref: env.GITHUB_REF,
    action: (env.VAR_ACTION || 'set').trim(),
    name: (env.VAR_NAME || '').trim(),
    value: rawValue,
    target: (env.VAR_TARGET || '').trim(),
    orgId: env.VERCEL_ORG_ID,
    uatProjectId: env.VERCEL_UAT_PROJECT_ID,
    prodProjectId: env.VERCEL_PROD_PROJECT_ID,
    token: rawToken,
  })

  if (typeof fetchImpl !== 'function') {
    throw new Error('Refused: fetch implementation unavailable')
  }

  const headers = {
    Authorization: `Bearer ${cfg.token}`,
    'Content-Type': 'application/json',
  }
  const teamQuery = `teamId=${encodeURIComponent(cfg.orgId)}`

  // Step 1: Hard-verify project identity BEFORE any write.
  const projectUrl = `https://api.vercel.com/v9/projects/${encodeURIComponent(cfg.uatProjectId)}?${teamQuery}`
  const projectRes = await fetchImpl(projectUrl, { method: 'GET', headers })
  if (!projectRes.ok) {
    throw new Error(`Project verification failed (HTTP ${projectRes.status})`)
  }
  const project = await projectRes.json()
  if (
    !project ||
    project.id !== cfg.uatProjectId ||
    project.name !== ALLOWED_PROJECT_NAME ||
    project.name === FORBIDDEN_PROJECT_NAME
  ) {
    throw new Error(
      `Refused: project verification mismatch (expected ${ALLOWED_PROJECT_NAME}, got ${String(project?.name ?? 'unknown')})`,
    )
  }

  // Step 2: Set or Remove env var via Vercel REST API (never log values!).
  if (cfg.action === 'set') {
    const upsertUrl = `https://api.vercel.com/v10/projects/${encodeURIComponent(cfg.uatProjectId)}/env?upsert=true&${teamQuery}`
    const upsertRes = await fetchImpl(upsertUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        key: cfg.name,
        value: cfg.value,
        type: 'plain',
        target: [cfg.target],
      }),
    })
    if (!upsertRes.ok) {
      throw new Error(`Vercel env upsert failed for ${cfg.name} (${cfg.target}) (HTTP ${upsertRes.status})`)
    }
    log(
      `[set-vercel-uat-var] action=set project=${ALLOWED_PROJECT_NAME} name=${cfg.name} target=${cfg.target} status=${upsertRes.status}`,
    )
    return {
      ok: true,
      action: 'set',
      project: ALLOWED_PROJECT_NAME,
      name: cfg.name,
      target: cfg.target,
      status: upsertRes.status,
    }
  }

  // action === 'remove'
  const listUrl = `https://api.vercel.com/v9/projects/${encodeURIComponent(cfg.uatProjectId)}/env?${teamQuery}`
  const listRes = await fetchImpl(listUrl, { method: 'GET', headers })
  if (!listRes.ok) {
    throw new Error(`Vercel env list failed (HTTP ${listRes.status})`)
  }
  const listBody = await listRes.json()
  const envs = Array.isArray(listBody?.envs) ? listBody.envs : []
  const matches = envs.filter(
    entry =>
      entry &&
      entry.key === cfg.name &&
      typeof entry.id === 'string' &&
      entry.id.length > 0 &&
      Array.isArray(entry.target) &&
      entry.target.includes(cfg.target),
  )

  if (matches.length === 0) {
    throw new Error(`No matching env var ${cfg.name} found for target=${cfg.target} on ${ALLOWED_PROJECT_NAME}`)
  }

  for (const entry of matches) {
    const remainingTargets = entry.target.filter(t => t !== cfg.target)
    const entryUrl = `https://api.vercel.com/v9/projects/${encodeURIComponent(cfg.uatProjectId)}/env/${encodeURIComponent(entry.id)}?${teamQuery}`
    let mutRes
    if (remainingTargets.length === 0) {
      mutRes = await fetchImpl(entryUrl, { method: 'DELETE', headers })
    } else {
      mutRes = await fetchImpl(entryUrl, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ target: remainingTargets }),
      })
    }
    if (!mutRes.ok) {
      throw new Error(`Vercel env remove failed for ${cfg.name} (${cfg.target}) (HTTP ${mutRes.status})`)
    }
  }

  log(
    `[set-vercel-uat-var] action=remove project=${ALLOWED_PROJECT_NAME} name=${cfg.name} target=${cfg.target} removed_count=${matches.length} status=200`,
  )
  return {
    ok: true,
    action: 'remove',
    project: ALLOWED_PROJECT_NAME,
    name: cfg.name,
    target: cfg.target,
    removedCount: matches.length,
    status: 200,
  }
}

export async function verifyUatVersion({
  url = UAT_VERSION_URL,
  fetchImpl = globalThis.fetch,
  retries = 6,
  delayMs = 5000,
  sleepImpl = ms => new Promise(resolve => setTimeout(resolve, ms)),
  log = line => console.log(line),
} = {}) {
  let lastStatus = 0
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const res = await fetchImpl(url, {
        method: 'GET',
        headers: { 'Cache-Control': 'no-cache' },
      })
      lastStatus = res.status
      if (res.ok) {
        const body = await res.json()
        const buildSha = typeof body?.build_sha === 'string' ? body.build_sha.trim() : ''
        if (buildSha) {
          log(`[verify-uat-version] HTTP=${res.status} build_sha=${buildSha}`)
          return { ok: true, status: res.status, buildSha }
        }
      }
    } catch {
      lastStatus = 0
    }
    if (attempt < retries) await sleepImpl(delayMs)
  }
  throw new Error(`UAT /api/version verification failed after ${retries} attempts (last HTTP ${lastStatus})`)
}

// CLI entrypoint (when executed directly via `node scripts/set-vercel-uat-var.mjs`)
const isDirectRun =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  typeof process.argv[1] === 'string' &&
  /(?:^|[\\/])set-vercel-uat-var\.mjs$/.test(process.argv[1])

if (isDirectRun) {
  const mode = process.argv.includes('--verify-version') ? 'verify' : 'update'
  const run = mode === 'verify' ? verifyUatVersion() : runSetVercelUatVar()
  run.catch(err => {
    console.error(`[set-vercel-uat-var] ERROR: ${err instanceof Error ? err.message : String(err)}`)
    process.exit(1)
  })
}
