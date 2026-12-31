// Block A Piece 013 — route_duration_manifest
// Verifies Vercel function duration overrides in vercel.json across EVERY
// app/api/**/route.ts file, asserting literal bracket paths, override ordering,
// speech omission (closed by 005), and that ONLY the named routes change.
// Run: node scripts/test-route-duration-manifest.mjs [--print-manifest]
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const apiRoot = path.join(root, 'app', 'api')
const vercelPath = path.join(root, 'vercel.json')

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

// Spec-faithful minimatch-style glob matcher (supports **, *, ?, [...] classes)
// so we verify bracket semantics independently AND cross-check Node's matchesGlob.
function globToRegExp(pattern) {
  let re = '^'
  for (let i = 0; i < pattern.length; i += 1) {
    const ch = pattern[i]
    if (ch === '*') {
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

function matchGlob(filePath, pattern) {
  const custom = globToRegExp(pattern).test(filePath)
  if (typeof path.posix.matchesGlob === 'function') {
    const native = path.posix.matchesGlob(filePath, pattern)
    assert.equal(
      custom,
      native,
      `Glob matcher disagreement for path=${filePath} pattern=${pattern}: custom=${custom} native=${native}`
    )
  }
  return custom
}

function readRouteExportedMaxDuration(relPath) {
  const src = fs.readFileSync(path.join(root, relPath), 'utf8')
  const match = /^\s*export\s+const\s+maxDuration\s*=\s*(\d+)\s*;?\s*$/m.exec(src)
  return match ? Number(match[1]) : null
}

function resolveVercelRule(routePath, functionsMap) {
  for (const [pattern, cfg] of Object.entries(functionsMap)) {
    if (matchGlob(routePath, pattern)) {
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

const vercel = JSON.parse(fs.readFileSync(vercelPath, 'utf8'))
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

test('route_duration_manifest: discovers complete app/api route inventory', () => {
  assert.ok(routes.length >= 130, `expected full app/api route list, got ${routes.length}`)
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

test('route_duration_manifest: vercel.json places specific overrides before catch-all and avoids literal bracket globs', () => {
  const keys = Object.keys(functions)
  assert.equal(
    keys[keys.length - 1],
    'app/api/**/route.ts',
    'catch-all app/api/**/route.ts must be last'
  )
  assert.equal(functions['app/api/**/route.ts'].maxDuration, 30)

  for (const pattern of keys) {
    assert.equal(
      /[\[\]]/.test(pattern),
      false,
      `vercel.json pattern "${pattern}" contains literal brackets which glob treats as a character class`
    )
  }

  // Prove why literal bracket patterns fail glob matching while * succeeds.
  assert.equal(
    matchGlob(
      'app/api/publish/[slug]/download/[format]/route.ts',
      'app/api/publish/[slug]/download/[format]/route.ts'
    ),
    false,
    'unescaped literal [slug]/[format] must fail glob matching'
  )
  assert.equal(
    matchGlob(
      'app/api/publish/[slug]/download/[format]/route.ts',
      'app/api/publish/*/download/*/route.ts'
    ),
    true,
    'wildcard * must match literal bracket segments'
  )
})

test('route_duration_manifest: literal bracket paths resolve to exact piece 013 durations', () => {
  const expected = {
    'app/api/publish/route.ts': {
      pattern: 'app/api/publish/route.ts',
      duration: 300,
    },
    'app/api/publish/[slug]/route.ts': {
      pattern: 'app/api/publish/*/route.ts',
      duration: 300,
    },
    'app/api/publish/[slug]/qa-corpus/route.ts': {
      pattern: 'app/api/publish/*/qa-corpus/route.ts',
      duration: 300,
    },
    'app/api/publish/[slug]/download/[format]/route.ts': {
      pattern: 'app/api/publish/*/download/*/route.ts',
      duration: 300,
    },
    'app/api/researcher/upload/[step]/route.ts': {
      pattern: 'app/api/researcher/upload/*/route.ts',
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
