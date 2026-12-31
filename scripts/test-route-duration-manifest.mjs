// Block A Piece 013 — route_duration_manifest
// Verifies Vercel function duration overrides in vercel.json across EVERY
// app/api/**/route.ts file, asserting JSON-encoded backslash-escaped literal
// bracket patterns, override ordering, speech omission (closed by 005),
// synthetic non-bracket sibling isolation, and that ONLY the 5 named routes change.
// Run: node scripts/test-route-duration-manifest.mjs [--print-manifest]
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const apiRoot = path.join(root, 'app', 'api')
const vercelPath = path.join(root, 'vercel.json')
const require = createRequire(import.meta.url)

function loadPnpmMatcher(pkgPrefix, extract) {
  const pnpmDir = path.join(root, 'node_modules', '.pnpm')
  if (!fs.existsSync(pnpmDir)) return null
  const matchDir = fs
    .readdirSync(pnpmDir)
    .filter((entry) => entry.startsWith(`${pkgPrefix}@`))
    .sort()
    .pop()
  if (!matchDir) return null
  const modPath = path.join(pnpmDir, matchDir, 'node_modules', pkgPrefix)
  if (!fs.existsSync(modPath)) return null
  const loaded = require(modPath)
  return extract(loaded)
}

const minimatchFn = loadPnpmMatcher('minimatch', (m) => m.minimatch ?? m)
const picomatchFn = loadPnpmMatcher('picomatch', (p) => {
  const fn = p.default ?? p
  return (filePath, pattern) => fn(pattern)(filePath)
})

function listApiRoutes(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) listApiRoutes(full, out)
    else if (entry.isFile() && entry.name === 'route.ts') {
      out.push(path.relative(root, full).split(path.sep).join('/'))
    }
  }
  return out.sort()
}

// Spec-faithful minimatch-style glob matcher supporting **, *, ?, [...] classes,
// and POSIX backslash escapes (\[, \]) as used by Vercel's @vercel/build-utils.
// (Note: Node's path.posix.matchesGlob ignores backslash escapes, whereas Vercel's
// minimatch honors them.)
function globToRegExp(pattern) {
  let re = '^'
  for (let i = 0; i < pattern.length; i += 1) {
    const ch = pattern[i]
    if (ch === '\\' && i + 1 < pattern.length) {
      const escaped = pattern[i + 1]
      re += escaped.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      i += 1
    } else if (ch === '*') {
      if (pattern[i + 1] === '*') {
        if (pattern[i + 2] === '/') {
          re += '(?:.*/)?'
          i += 2
        } else {
          re += '.*'
          i += 1
        }
      } else {
        re += '[^/]*'
      }
    } else if (ch === '?') {
      re += '[^/]'
    } else if (ch === '[') {
      const close = pattern.indexOf(']', i + 1)
      if (close !== -1) {
        let cls = pattern.slice(i + 1, close)
        if (cls.startsWith('!')) cls = '^' + cls.slice(1)
        re += `[${cls}]`
        i = close
      } else {
        re += '\\['
      }
    } else if (/[.+^${}()|\\]/.test(ch)) {
      re += '\\' + ch
    } else {
      re += ch
    }
  }
  re += '$'
  return new RegExp(re)
}

function matchVercelGlob(filePath, pattern, { checkPicomatch = false } = {}) {
  const custom = globToRegExp(pattern).test(filePath)
  if (minimatchFn) {
    const mm = minimatchFn(filePath, pattern)
    assert.equal(
      custom,
      mm,
      `minimatch disagreement for path=${filePath} pattern=${pattern}: custom=${custom} minimatch=${mm}`
    )
  }
  if (checkPicomatch && picomatchFn) {
    const pm = picomatchFn(filePath, pattern)
    assert.equal(
      custom,
      pm,
      `picomatch disagreement for path=${filePath} pattern=${pattern}: custom=${custom} picomatch=${pm}`
    )
  }
  return custom
}

function hasUnescapedBracket(pattern) {
  for (let i = 0; i < pattern.length; i += 1) {
    if (pattern[i] === '\\') {
      i += 1
      continue
    }
    if (pattern[i] === '[' || pattern[i] === ']') return true
  }
  return false
}

function readRouteExportedMaxDuration(relPath) {
  const src = fs.readFileSync(path.join(root, relPath), 'utf8')
  const match = /^\s*export\s+const\s+maxDuration\s*=\s*(\d+)\s*;?\s*$/m.exec(src)
  return match ? Number(match[1]) : null
}

// Mirrors Vercel's @vercel/build-utils getLambdaOptionsFromFunction precedence:
// iterates vercel.json functions in order, matching exact string or minimatch glob.
function resolveVercelRule(routePath, functionsMap) {
  for (const [pattern, cfg] of Object.entries(functionsMap)) {
    if (routePath === pattern || matchVercelGlob(routePath, pattern, { checkPicomatch: true })) {
      return { pattern, maxDuration: cfg.maxDuration }
    }
  }
  return { pattern: null, maxDuration: null }
}

function resolveAllRoutes(routes, functionsMap) {
  return routes.map((route) => {
    const vercelRule = resolveVercelRule(route, functionsMap)
    const routeExport = readRouteExportedMaxDuration(route)
    const effective = routeExport ?? vercelRule.maxDuration
    return {
      route,
      vercelPattern: vercelRule.pattern,
      vercelDuration: vercelRule.maxDuration,
      routeExport,
      effective,
    }
  })
}

let passed = 0
function test(name, fn) {
  fn()
  passed += 1
  console.log(`PASS [${passed}]: ${name}`)
}

const rawVercelJson = fs.readFileSync(vercelPath, 'utf8')
const vercel = JSON.parse(rawVercelJson)
const functions = vercel.functions
const routes = listApiRoutes(apiRoot)

const BASELINE_FUNCTIONS = {
  'app/api/knowledge-graph/backfill/route.ts': { maxDuration: 300 },
  'app/api/**/route.ts': { maxDuration: 30 },
}

const beforeManifest = resolveAllRoutes(routes, BASELINE_FUNCTIONS)
const afterManifest = resolveAllRoutes(routes, functions)

const beforeByRoute = new Map(beforeManifest.map((r) => [r.route, r]))
const afterByRoute = new Map(afterManifest.map((r) => [r.route, r]))

test('route_duration_manifest: discovers complete app/api route inventory and verifies minimatch cross-check', () => {
  assert.ok(routes.length >= 130, `expected full app/api route list, got ${routes.length}`)
  assert.ok(minimatchFn, 'minimatch should be available in node_modules/.pnpm for cross-checking')
  for (const required of [
    'app/api/publish/route.ts',
    'app/api/publish/[slug]/route.ts',
    'app/api/publish/[slug]/qa-corpus/route.ts',
    'app/api/publish/[slug]/download/[format]/route.ts',
    'app/api/researcher/upload/[step]/route.ts',
    'app/api/narration/speak/route.ts',
    'app/api/knowledge-graph/backfill/route.ts',
  ]) {
    assert.ok(afterByRoute.has(required), `missing expected route ${required}`)
  }
})

test('route_duration_manifest: vercel.json uses JSON-encoded escaped brackets before catch-all (no unescaped brackets or broad * wildcards)', () => {
  const keys = Object.keys(functions)
  assert.equal(
    keys[keys.length - 1],
    'app/api/**/route.ts',
    'catch-all app/api/**/route.ts must be last'
  )
  assert.equal(functions['app/api/**/route.ts'].maxDuration, 30)

  for (const pattern of keys.slice(0, -1)) {
    assert.equal(
      hasUnescapedBracket(pattern),
      false,
      `vercel.json pattern "${pattern}" contains unescaped brackets`
    )
    assert.equal(
      pattern.includes('*'),
      false,
      `specific override "${pattern}" must match literal directory names, not broad * wildcards`
    )
  }

  // Verify exact JSON-encoded double-backslash patterns appear in raw vercel.json.
  for (const jsonKey of [
    '"app/api/publish/\\\\[slug\\\\]/route.ts"',
    '"app/api/publish/\\\\[slug\\\\]/qa-corpus/route.ts"',
    '"app/api/publish/\\\\[slug\\\\]/download/\\\\[format\\\\]/route.ts"',
    '"app/api/researcher/upload/\\\\[step\\\\]/route.ts"',
  ]) {
    assert.ok(rawVercelJson.includes(jsonKey), `expected JSON-encoded key ${jsonKey} in vercel.json`)
  }

  // Prove why unescaped [slug]/[format] fails glob matching while \[slug\]/\[format\] succeeds.
  assert.equal(
    matchVercelGlob(
      'app/api/publish/[slug]/download/[format]/route.ts',
      'app/api/publish/[slug]/download/[format]/route.ts'
    ),
    false,
    'unescaped literal [slug]/[format] must fail minimatch glob matching'
  )
  assert.equal(
    matchVercelGlob(
      'app/api/publish/[slug]/download/[format]/route.ts',
      'app/api/publish/\\[slug\\]/download/\\[format\\]/route.ts',
      { checkPicomatch: true }
    ),
    true,
    'escaped \\[slug\\]/\\[format\\] must match literal bracket path'
  )
})

test('route_duration_manifest: literal bracket paths resolve to exact piece 013 durations', () => {
  const expected = {
    'app/api/publish/route.ts': {
      pattern: 'app/api/publish/route.ts',
      duration: 300,
    },
    'app/api/publish/[slug]/route.ts': {
      pattern: 'app/api/publish/\\[slug\\]/route.ts',
      duration: 300,
    },
    'app/api/publish/[slug]/qa-corpus/route.ts': {
      pattern: 'app/api/publish/\\[slug\\]/qa-corpus/route.ts',
      duration: 300,
    },
    'app/api/publish/[slug]/download/[format]/route.ts': {
      pattern: 'app/api/publish/\\[slug\\]/download/\\[format\\]/route.ts',
      duration: 300,
    },
    'app/api/researcher/upload/[step]/route.ts': {
      pattern: 'app/api/researcher/upload/\\[step\\]/route.ts',
      duration: 90,
    },
  }

  for (const [route, want] of Object.entries(expected)) {
    const before = beforeByRoute.get(route)
    const after = afterByRoute.get(route)
    assert.equal(before.effective, 30, `${route} baseline should be 30s`)
    assert.equal(after.vercelPattern, want.pattern, `${route} matched pattern`)
    assert.equal(after.vercelDuration, want.duration, `${route} vercel.json maxDuration`)
    assert.equal(after.effective, want.duration, `${route} effective maxDuration`)
  }
})

test('route_duration_manifest: synthetic non-bracket sibling paths stay at 30s (no broad glob leakage)', () => {
  const syntheticNonBracketSiblings = [
    'app/api/publish/other/route.ts',
    'app/api/publish/other/qa-corpus/route.ts',
    'app/api/publish/other/download/pdf/route.ts',
    'app/api/publish/[slug]/download/other/route.ts',
    'app/api/researcher/upload/other/route.ts',
  ]

  for (const route of syntheticNonBracketSiblings) {
    const resolved = resolveVercelRule(route, functions)
    assert.equal(
      resolved.pattern,
      'app/api/**/route.ts',
      `synthetic sibling ${route} must not match a specific override`
    )
    assert.equal(resolved.maxDuration, 30, `synthetic sibling ${route} must remain 30s`)
  }
})

test('route_duration_manifest: narration/speak omitted because closed by piece 005 (no signed-in paths)', () => {
  assert.equal(
    'app/api/narration/speak/route.ts' in functions,
    false,
    'app/api/narration/speak/route.ts must be omitted when closed by 005'
  )
  const speakEntry = afterByRoute.get('app/api/narration/speak/route.ts')
  assert.equal(speakEntry.vercelPattern, 'app/api/**/route.ts')
  assert.equal(speakEntry.effective, 30)

  const speakSource = fs.readFileSync(
    path.join(root, 'app/api/narration/speak/route.ts'),
    'utf8'
  )
  assert.equal(
    speakSource.includes('getServerSession'),
    false,
    'narration/speak/route.ts serves only public published-deck synthesis'
  )

  // Signed-in narration routes remain at 300s via their own segment exports.
  assert.equal(afterByRoute.get('app/api/narration/script/route.ts').effective, 300)
  assert.equal(afterByRoute.get('app/api/narration/render/route.ts').effective, 300)
})

test('route_duration_manifest: unrelated sibling routes remain at 30s', () => {
  const unrelated30s = [
    'app/api/publish/by-session/[sessionId]/route.ts',
    'app/api/publish/[slug]/ask/route.ts',
    'app/api/publish/[slug]/unlock/route.ts',
    'app/api/publish/[slug]/faq/route.ts',
    'app/api/publish/[slug]/faq/[faqId]/route.ts',
    'app/api/publish/[slug]/qa-sources/route.ts',
    'app/api/publish/[slug]/questions/route.ts',
    'app/api/publish/[slug]/questions/[id]/route.ts',
    'app/api/publish/[slug]/questions/[id]/answer/route.ts',
    'app/api/publish/[slug]/questions/[id]/block/route.ts',
    'app/api/publish/[slug]/questions/[id]/promote/route.ts',
    'app/api/publish/[slug]/rotate/route.ts',
    'app/api/publish/[slug]/thread/[token]/route.ts',
    'app/api/researcher/ingest-status/[jobId]/route.ts',
    'app/api/researcher/session-token/route.ts',
    'app/api/upload/route.ts',
  ]

  for (const route of unrelated30s) {
    const entry = afterByRoute.get(route)
    assert.ok(entry, `expected sibling route ${route}`)
    assert.equal(entry.vercelPattern, 'app/api/**/route.ts', `${route} must match catch-all`)
    assert.equal(entry.effective, 30, `${route} must remain 30s`)
  }
})

test('route_duration_manifest: existing route-export durations and backfill rule stay unchanged', () => {
  const unchangedNonDefault = {
    'app/api/brand/extract/route.ts': 90,
    'app/api/director/sessions/[sourceSessionId]/handoff/route.ts': 60,
    'app/api/knowledge-graph/backfill/route.ts': 300,
    'app/api/narration/render/route.ts': 300,
    'app/api/narration/script/route.ts': 300,
    'app/api/slides/compose/route.ts': 300,
    'app/api/slides/refine/route.ts': 300,
  }

  for (const [route, duration] of Object.entries(unchangedNonDefault)) {
    assert.equal(beforeByRoute.get(route).effective, duration, `${route} before`)
    assert.equal(afterByRoute.get(route).effective, duration, `${route} after`)
  }
})

test('route_duration_manifest: ONLY the 5 named routes changed across all app/api routes', () => {
  const changed = routes
    .filter((route) => {
      const b = beforeByRoute.get(route)
      const a = afterByRoute.get(route)
      return b.effective !== a.effective || b.vercelDuration !== a.vercelDuration
    })
    .map((route) => ({
      route,
      before: beforeByRoute.get(route).effective,
      after: afterByRoute.get(route).effective,
    }))

  assert.deepEqual(changed, [
    { route: 'app/api/publish/[slug]/download/[format]/route.ts', before: 30, after: 300 },
    { route: 'app/api/publish/[slug]/qa-corpus/route.ts', before: 30, after: 300 },
    { route: 'app/api/publish/[slug]/route.ts', before: 30, after: 300 },
    { route: 'app/api/publish/route.ts', before: 30, after: 300 },
    { route: 'app/api/researcher/upload/[step]/route.ts', before: 30, after: 90 },
  ])
})

if (process.argv.includes('--print-manifest')) {
  console.log(`\n=== RESOLVED MAXDURATION MANIFEST (${routes.length} routes under app/api) ===`)
  for (const route of routes) {
    const b = beforeByRoute.get(route)
    const a = afterByRoute.get(route)
    const tag = b.effective !== a.effective ? 'CHANGED' : 'same'
    const src = a.routeExport != null ? `export=${a.routeExport}` : `vercel=${a.vercelPattern}`
    console.log(`${route} | before=${b.effective}s | after=${a.effective}s | ${tag} | ${src}`)
  }
}

console.log(`route_duration_manifest: ${passed} tests passed (${routes.length} routes checked, 5 changed, ${routes.length - 5} unchanged)`)
