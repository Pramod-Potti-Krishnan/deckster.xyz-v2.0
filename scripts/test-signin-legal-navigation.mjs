/**
 * Block A Piece 012: signin_legal_navigation
 *
 * Proves signed-out legal navigation across both build-time switches:
 *   - NEXT_PUBLIC_LEGAL_LINKS_FIXED_ENABLED (exact "true")
 *   - NEXT_PUBLIC_STUDIO_LEGAL_SHORT_LINKS (exact "true")
 *
 * Default mode (offline, no network, no DB, no browser):
 *   node scripts/test-signin-legal-navigation.mjs
 *
 * Optional live-build verification mode (against a local `next start` server and `.next` build):
 *   node scripts/test-signin-legal-navigation.mjs --base-url http://127.0.0.1:3012 --expect on --next-dir .next
 *   node scripts/test-signin-legal-navigation.mjs --base-url http://127.0.0.1:3012 --expect off --next-dir .next
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const nodeRequire = createRequire(import.meta.url)
const { redirect, permanentRedirect } = nodeRequire('next/dist/client/components/redirect')
const { notFound } = nodeRequire('next/dist/client/components/not-found')

const FLAG_LINKS = 'NEXT_PUBLIC_LEGAL_LINKS_FIXED_ENABLED'
const FLAG_SHORT = 'NEXT_PUBLIC_STUDIO_LEGAL_SHORT_LINKS'
const NOT_FOUND_DIGEST = 'NEXT_HTTP_ERROR_FALLBACK;404'

let passed = 0
function ok(label) {
  passed += 1
  console.log(`ok ${passed} signin_legal_navigation: ${label}`)
}

function read(rel) {
  return fs.readFileSync(path.join(root, rel), 'utf8')
}

const transpileCache = new Map()
function compile(rel) {
  if (transpileCache.has(rel)) return transpileCache.get(rel)
  const source = read(rel)
  const result = ts.transpileModule(source, {
    fileName: rel,
    reportDiagnostics: true,
    compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  })
  const errors = (result.diagnostics ?? []).filter((d) => d.category === ts.DiagnosticCategory.Error)
  assert.equal(errors.length, 0, `${rel} transpile errors: ${errors.length}`)
  transpileCache.set(rel, result.outputText)
  return result.outputText
}

function jsx(type, props, key) {
  return { type, props: props || {}, key: key ?? null }
}

function stubModule() {
  return new Proxy({}, {
    get(_target, name) {
      if (name === '__esModule') return true
      if (name === 'default') return function DefaultStub(props) { return jsx('DefaultStub', props) }
      function Stub(props) { return jsx(String(name), props) }
      Stub.displayName = String(name)
      return Stub
    },
  })
}

function loadModule(rel, env, extraRequire = {}) {
  const output = compile(rel)
  const mod = { exports: {} }
  const localRequire = (spec) => {
    if (spec in extraRequire) {
      const target = extraRequire[spec]
      return typeof target === 'function' ? target() : target
    }
    if (spec === 'react/jsx-runtime') return { jsx, jsxs: jsx, Fragment: 'Fragment' }
    if (spec === 'react') {
      return {
        useState(init) { return [typeof init === 'function' ? init() : init, () => {}] },
        useEffect() {},
        Suspense: 'Suspense',
      }
    }
    if (spec === 'next/link') {
      return {
        __esModule: true,
        default: function Link(props) { return jsx('a', props) },
      }
    }
    if (spec === 'next/navigation') {
      return {
        notFound,
        redirect,
        permanentRedirect,
        useRouter: () => ({ push() { throw new Error(`unexpected router.push in ${rel}`) } }),
        useSearchParams: () => ({ get: () => null }),
        usePathname: () => '/',
      }
    }
    if (spec === 'framer-motion') {
      return {
        motion: new Proxy({}, {
          get(_target, tag) {
            return function MotionTag(props) { return jsx(String(tag), props) }
          },
        }),
      }
    }
    if (spec === '@/lib/utils') return { cn: (...parts) => parts.filter(Boolean).join(' ') }
    if (spec === '@/lib/config') return { features: { couponAuthEnabled: false } }
    if (spec === '@/lib/studio-p2-docs') return { studioDocsHiddenHref: () => false }
    return stubModule()
  }
  vm.runInNewContext(output, {
    module: mod,
    exports: mod.exports,
    require: localRequire,
    process: { env: { ...env } },
    console,
    URLSearchParams,
    URL,
  }, { filename: rel })
  return mod.exports
}

function expand(node, depth = 0) {
  if (depth > 20 || node == null || typeof node !== 'object') return node
  if (Array.isArray(node)) return node.map((item) => expand(item, depth + 1))
  const type = node.type
  const props = node.props || {}
  if (typeof type === 'function') return expand(type(props), depth + 1)
  const out = {
    type: typeof type === 'string' ? type : (type.displayName || type.name || 'component'),
    props: {},
  }
  for (const [k, v] of Object.entries(props)) {
    if (typeof v === 'function') out.props[k] = '[fn]'
    else if (k === 'children') out.props[k] = expand(v, depth + 1)
    else out.props[k] = v
  }
  return out
}

function textOf(node) {
  if (node == null || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  if (typeof node === 'object') return textOf(node.props?.children)
  return ''
}

function collectElements(node, predicate, out = []) {
  if (!node || typeof node !== 'object') return out
  if (Array.isArray(node)) {
    for (const item of node) collectElements(item, predicate, out)
    return out
  }
  if (predicate(node)) out.push(node)
  if (node.props?.children) collectElements(node.props.children, predicate, out)
  return out
}

function collectLinks(tree) {
  return collectElements(tree, (n) => n.type === 'a' && typeof n.props?.href === 'string')
    .map((n) => ({ href: n.props.href, text: textOf(n).replace(/\s+/g, ' ').trim() }))
}

function collectHeadings(tree) {
  return collectElements(tree, (n) => n.type === 'h1')
    .map((n) => textOf(n).replace(/\s+/g, ' ').trim())
}

function middlewareMatcherMatches(pattern, pathname) {
  if (pattern.endsWith('/:path*')) {
    const base = pattern.slice(0, -'/:path*'.length)
    return pathname === base || pathname.startsWith(`${base}/`)
  }
  return pathname === pattern
}

function loadMiddlewareMatchers() {
  const mw = loadModule('middleware.ts', {}, {
    'next-auth/middleware': { withAuth: (fn) => fn },
    'next/server': { NextResponse: { next: () => ({ next: true }), redirect: (url) => ({ redirect: String(url) }) } },
    '@/lib/studio-p2-admin': { studioP2AdminOn: () => false },
    '@/lib/api-hardening-core': { isAdminEmail: () => false },
  })
  assert.ok(Array.isArray(mw.config?.matcher), 'middleware.ts exports config.matcher array')
  return mw.config.matcher
}

function parseSearchParamsObject(search) {
  const params = {}
  const sp = new URLSearchParams(search)
  for (const [k, v] of sp.entries()) {
    if (!(k in params)) params[k] = v
    else if (Array.isArray(params[k])) params[k].push(v)
    else params[k] = [params[k], v]
  }
  return params
}

function renderAuthPageSignedOut(rel, env) {
  const routerCalls = []
  const signInCalls = []
  const legal = loadModule('lib/legal-links.ts', env)
  const mod = loadModule(rel, env, {
    'next-auth/react': {
      signIn: (...args) => { signInCalls.push(args) },
      useSession: () => ({ data: null, status: 'unauthenticated' }),
    },
    'next/navigation': {
      useRouter: () => ({ push: (url) => { routerCalls.push(url) } }),
      useSearchParams: () => ({ get: () => null }),
    },
    '@/lib/legal-links': legal,
  })
  const tree = expand(mod.default())
  assert.deepEqual(routerCalls, [], `${rel} signed out must not trigger router.push`)
  assert.deepEqual(signInCalls, [], `${rel} signed out must not trigger signIn`)
  return { tree, links: collectLinks(tree), legal }
}

function renderCanonicalLegalPageSignedOut(rel, env) {
  const routerCalls = []
  const pageHeader = loadModule('components/marketing/PageHeader.tsx', env)
  const footer = loadModule('components/layout/Footer.tsx', env)
  const mod = loadModule(rel, env, {
    'next-auth/react': {
      useSession: () => ({ data: null, status: 'unauthenticated' }),
    },
    'next/navigation': {
      useRouter: () => ({ push: (url) => { routerCalls.push(url) } }),
      usePathname: () => (rel.includes('terms') ? '/legal/terms' : '/legal/privacy'),
    },
    '@/components/marketing/PageHeader': pageHeader,
    '@/components/marketing/Section': {
      Section: ({ children }) => jsx('section', { children }),
    },
    '@/components/layout': {
      Header: () => jsx('header', { children: 'Header' }),
      Footer: footer.Footer,
    },
  })
  const tree = expand(mod.default())
  assert.deepEqual(routerCalls, [], `${rel} signed out must not trigger router.push`)
  return {
    tree,
    headings: collectHeadings(tree),
    links: collectLinks(tree),
  }
}

async function visitShortLink(rel, env, search) {
  const helper = loadModule('lib/studio-legal-short-links.ts', {})
  const mod = loadModule(rel, env, {
    '@/lib/studio-legal-short-links': helper,
  })
  const searchParams = parseSearchParamsObject(search)
  try {
    const returned = await mod.default({ searchParams: Promise.resolve(searchParams) })
    return { status: 200, returned }
  } catch (error) {
    const digest = String(error?.digest ?? '')
    if (digest === NOT_FOUND_DIGEST) return { status: 404, digest }
    if (digest.startsWith('NEXT_REDIRECT;')) {
      const parts = digest.split(';')
      // NEXT_REDIRECT;replace;<location>;<status>;
      return {
        status: Number(parts[3]),
        redirectType: parts[1],
        location: parts[2],
        digest,
      }
    }
    throw error
  }
}

async function navigateSignedOut(rawUrl, env, matchers) {
  const hops = []
  let current = rawUrl
  for (let i = 0; i < 6; i += 1) {
    const parsed = new URL(current, 'http://localhost')
    const pathname = parsed.pathname
    // 1. Check middleware guard (signed-out visitor would bounce to /auth/signin if matched)
    const matchedRule = matchers.find((m) => middlewareMatcherMatches(m, pathname))
    if (matchedRule) {
      return { status: 307, loginLoop: true, matchedRule, finalUrl: '/auth/signin', hops }
    }
    // 2. Short legal routes
    if (pathname === '/terms' || pathname === '/privacy') {
      const file = pathname === '/terms' ? 'app/terms/page.tsx' : 'app/privacy/page.tsx'
      const res = await visitShortLink(file, env, parsed.search)
      if (res.status === 404) {
        return { status: 404, loginLoop: false, finalUrl: `${pathname}${parsed.search}`, hops }
      }
      assert.ok(res.location, `expected redirect location from ${file}`)
      hops.push({
        from: `${pathname}${parsed.search}`,
        status: res.status,
        redirectType: res.redirectType,
        location: res.location,
      })
      if (res.location.startsWith('/auth/')) {
        return { status: res.status, loginLoop: true, finalUrl: res.location, hops }
      }
      current = res.location
      continue
    }
    // 3. Canonical legal pages
    if (pathname === '/legal/terms' || pathname === '/legal/privacy') {
      const file = pathname === '/legal/terms' ? 'app/legal/terms/page.tsx' : 'app/legal/privacy/page.tsx'
      const page = renderCanonicalLegalPageSignedOut(file, env)
      return {
        status: 200,
        loginLoop: false,
        finalUrl: `${pathname}${parsed.search}`,
        hops,
        headings: page.headings,
        links: page.links,
      }
    }
    throw new Error(`unexpected navigation destination: ${current}`)
  }
  throw new Error(`redirect loop exceeded limit starting from ${rawUrl}`)
}

async function runOfflineSuite() {
  // 1. Both switches stay OFF in source (.env.example + exact "true" gate)
  const envExample = read('.env.example')
  assert.match(envExample, /^NEXT_PUBLIC_LEGAL_LINKS_FIXED_ENABLED="false"$/m, '.env.example keeps NEXT_PUBLIC_LEGAL_LINKS_FIXED_ENABLED="false"')
  assert.match(envExample, /^NEXT_PUBLIC_STUDIO_LEGAL_SHORT_LINKS="false"$/m, '.env.example keeps NEXT_PUBLIC_STUDIO_LEGAL_SHORT_LINKS="false"')
  ok('both switches default to "false" in .env.example')

  // 2. Middleware matcher excludes auth and all legal routes (no signed-out login loop)
  const matchers = loadMiddlewareMatchers()
  for (const publicPath of ['/auth/signin', '/auth/signup', '/terms', '/privacy', '/legal/terms', '/legal/privacy']) {
    const hit = matchers.find((m) => middlewareMatcherMatches(m, publicPath))
    assert.equal(hit, undefined, `middleware matcher must not guard public route ${publicPath} (matched ${hit})`)
  }
  // Confirm canonical legal pages & layouts contain no auth-redirect call
  for (const file of [
    'app/legal/terms/page.tsx',
    'app/legal/privacy/page.tsx',
    'app/legal/layout.tsx',
    'app/legal/terms/layout.tsx',
    'app/legal/privacy/layout.tsx',
  ]) {
    const src = read(file)
    assert.doesNotMatch(src, /\b(getServerSession|redirect\(|signIn\(|router\.push)/, `${file} has no auth redirect`)
  }
  ok('middleware and legal routes impose no signed-out login loop')

  // 3. Both switches OFF (unset, "false", and non-exact truthy values like "1" / "TRUE")
  for (const [label, env] of [
    ['both unset', {}],
    ['both "false"', { [FLAG_LINKS]: 'false', [FLAG_SHORT]: 'false' }],
    ['both non-exact "1"', { [FLAG_LINKS]: '1', [FLAG_SHORT]: '1' }],
    ['both non-exact "TRUE"', { [FLAG_LINKS]: 'TRUE', [FLAG_SHORT]: 'TRUE' }],
  ]) {
    for (const authFile of ['app/auth/signin/page.tsx', 'app/auth/signup/page.tsx']) {
      const { links } = renderAuthPageSignedOut(authFile, env)
      const termsLink = links.find((l) => l.text === 'Terms of Service')
      const privacyLink = links.find((l) => l.text === 'Privacy Policy')
      assert.equal(termsLink?.href, '/terms', `${authFile} (${label}): Terms link points at /terms`)
      assert.equal(privacyLink?.href, '/privacy', `${authFile} (${label}): Privacy link points at /privacy`)

      const termsNav = await navigateSignedOut(termsLink.href, env, matchers)
      const privacyNav = await navigateSignedOut(privacyLink.href, env, matchers)
      assert.equal(termsNav.status, 404, `${authFile} (${label}): following Terms link hits 404 when switches are off`)
      assert.equal(privacyNav.status, 404, `${authFile} (${label}): following Privacy link hits 404 when switches are off`)
    }
    const shortQueryTerms = await navigateSignedOut('/terms?a=1&a=2', env, matchers)
    const shortQueryPrivacy = await navigateSignedOut('/privacy?a=1&a=2', env, matchers)
    assert.equal(shortQueryTerms.status, 404, `(${label}) /terms?a=1&a=2 returns 404 when off`)
    assert.equal(shortQueryPrivacy.status, 404, `(${label}) /privacy?a=1&a=2 returns 404 when off`)
    ok(`switches OFF (${label}): sign-in/sign-up links resolve to /terms & /privacy -> 404`)
  }

  // 4. Both switches ON (exact "true")
  const envBothOn = { [FLAG_LINKS]: 'true', [FLAG_SHORT]: 'true' }

  // 4a. Signed-out sign-in & sign-up footer links point straight to canonical pages & render exact headings
  for (const authFile of ['app/auth/signin/page.tsx', 'app/auth/signup/page.tsx']) {
    const { links, legal } = renderAuthPageSignedOut(authFile, envBothOn)
    assert.equal(legal.LEGAL_LINKS_FIXED_ENABLED, true)
    const termsLink = links.find((l) => l.text === 'Terms of Service')
    const privacyLink = links.find((l) => l.text === 'Privacy Policy')
    assert.equal(termsLink?.href, '/legal/terms', `${authFile}: Terms link points straight at /legal/terms`)
    assert.equal(privacyLink?.href, '/legal/privacy', `${authFile}: Privacy link points straight at /legal/privacy`)
    assert.equal(links.some((l) => l.href === '/terms' || l.href === '/privacy'), false, `${authFile}: no short legal href remains`)

    const termsNav = await navigateSignedOut(termsLink.href, envBothOn, matchers)
    assert.equal(termsNav.status, 200)
    assert.equal(termsNav.loginLoop, false)
    assert.equal(termsNav.hops.length, 0, `${authFile} Terms link needs 0 redirects`)
    assert.equal(termsNav.finalUrl, '/legal/terms')
    assert.deepEqual(termsNav.headings, ['Terms of Service'])

    const privacyNav = await navigateSignedOut(privacyLink.href, envBothOn, matchers)
    assert.equal(privacyNav.status, 200)
    assert.equal(privacyNav.loginLoop, false)
    assert.equal(privacyNav.hops.length, 0, `${authFile} Privacy link needs 0 redirects`)
    assert.equal(privacyNav.finalUrl, '/legal/privacy')
    assert.deepEqual(privacyNav.headings, ['Privacy Policy'])

    ok(`switches ON: ${authFile} footer links land directly on /legal/terms & /legal/privacy with right headings and no login loop`)
  }

  // 4b. Global Footer (standard & compact) links also resolve straight to canonical headings
  const footerMod = loadModule('components/layout/Footer.tsx', envBothOn)
  for (const compact of [false, true]) {
    const fLinks = collectLinks(expand(footerMod.Footer({ compact })))
    const terms = fLinks.find((l) => l.text === 'Terms')
    const privacy = fLinks.find((l) => l.text === 'Privacy')
    assert.equal(terms?.href, '/legal/terms', `Footer(compact=${compact}) Terms -> /legal/terms`)
    assert.equal(privacy?.href, '/legal/privacy', `Footer(compact=${compact}) Privacy -> /legal/privacy`)
    const tRes = await navigateSignedOut(terms.href, envBothOn, matchers)
    const pRes = await navigateSignedOut(privacy.href, envBothOn, matchers)
    assert.equal(tRes.status, 200)
    assert.equal(tRes.hops.length, 0)
    assert.deepEqual(tRes.headings, ['Terms of Service'])
    assert.equal(pRes.status, 200)
    assert.equal(pRes.hops.length, 0)
    assert.deepEqual(pRes.headings, ['Privacy Policy'])
  }
  ok('switches ON: Footer (standard & compact) Terms and Privacy links end on right headings with 0 redirects')

  // 4c. Old short links (/terms, /privacy) redirect once (HTTP 307 temporary), preserve repeated query keys in order, no login loop
  const shortLinkCases = [
    { from: '/terms', expectedLocation: '/legal/terms', heading: 'Terms of Service', expectedEntries: [] },
    { from: '/privacy', expectedLocation: '/legal/privacy', heading: 'Privacy Policy', expectedEntries: [] },
    {
      from: '/terms?a=1&a=2&ref=oauth',
      expectedLocation: '/legal/terms?a=1&a=2&ref=oauth',
      heading: 'Terms of Service',
      expectedEntries: [['a', '1'], ['a', '2'], ['ref', 'oauth']],
    },
    {
      from: '/privacy?k=first&k=second&k=third&lang=en',
      expectedLocation: '/legal/privacy?k=first&k=second&k=third&lang=en',
      heading: 'Privacy Policy',
      expectedEntries: [['k', 'first'], ['k', 'second'], ['k', 'third'], ['lang', 'en']],
    },
  ]
  for (const tc of shortLinkCases) {
    const res = await navigateSignedOut(tc.from, envBothOn, matchers)
    assert.equal(res.status, 200, `${tc.from}: ends on HTTP 200`)
    assert.equal(res.loginLoop, false, `${tc.from}: no login loop`)
    assert.equal(res.hops.length, 1, `${tc.from}: redirects exactly once`)
    assert.equal(res.hops[0].status, 307, `${tc.from}: temporary redirect HTTP 307 (not 308)`)
    assert.equal(res.hops[0].redirectType, 'replace', `${tc.from}: replace redirect`)
    assert.equal(res.hops[0].location, tc.expectedLocation, `${tc.from}: location preserves path and repeated query keys`)
    assert.equal(res.finalUrl, tc.expectedLocation)
    assert.deepEqual([...new URL(res.finalUrl, 'http://localhost').searchParams.entries()], tc.expectedEntries)
    assert.deepEqual(res.headings, [tc.heading], `${tc.from}: final page heading is ${tc.heading}`)
    ok(`switches ON: ${tc.from} -> 307 (1 hop) -> ${tc.expectedLocation} ("${tc.heading}", no login loop)`)
  }

  // 5. Rollback / way-back check: short-link switch ON alone keeps old /terms & /privacy links working via 307
  const envRollback = { [FLAG_LINKS]: 'false', [FLAG_SHORT]: 'true' }
  for (const authFile of ['app/auth/signin/page.tsx', 'app/auth/signup/page.tsx']) {
    const { links } = renderAuthPageSignedOut(authFile, envRollback)
    const termsLink = links.find((l) => l.text === 'Terms of Service')
    const privacyLink = links.find((l) => l.text === 'Privacy Policy')
    assert.equal(termsLink?.href, '/terms')
    assert.equal(privacyLink?.href, '/privacy')
    const tNav = await navigateSignedOut(termsLink.href, envRollback, matchers)
    const pNav = await navigateSignedOut(privacyLink.href, envRollback, matchers)
    assert.equal(tNav.status, 200)
    assert.equal(tNav.hops.length, 1)
    assert.equal(tNav.hops[0].status, 307)
    assert.deepEqual(tNav.headings, ['Terms of Service'])
    assert.equal(pNav.status, 200)
    assert.equal(pNav.hops.length, 1)
    assert.equal(pNav.hops[0].status, 307)
    assert.deepEqual(pNav.headings, ['Privacy Policy'])
  }
  ok('way-back mode (short-links ON, client flag OFF): sign-in/sign-up links still reach canonical headings via single 307')
}

function findChunkFiles(dir, pattern) {
  const out = []
  if (!fs.existsSync(dir)) return out
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...findChunkFiles(full, pattern))
    else if (pattern.test(full)) out.push(full)
  }
  return out
}

function inspectBuiltClientLinks(nextDir, expectMode) {
  const absNext = path.resolve(root, nextDir)
  const allChunkFiles = findChunkFiles(path.join(absNext, 'static', 'chunks'), /\.js$/)
  assert.ok(allChunkFiles.length > 0, `compiled JS chunks found under ${absNext}/static/chunks`)

  // Locate the compiled lib/legal-links.ts module (contains HREFS or its constant-folded result)
  for (const route of ['signin', 'signup']) {
    const chunkDir = path.join(absNext, 'static', 'chunks', 'app', 'auth', route)
    const files = findChunkFiles(chunkDir, /page-.*\.js$/)
    assert.ok(files.length >= 1, `built client chunk found for /auth/${route} in ${chunkDir}`)
    const js = files.map((f) => fs.readFileSync(f, 'utf8')).join('\n')
    assert.match(js, /Terms of Service/, `/auth/${route} client chunk contains Terms of Service link`)
    assert.match(js, /Privacy Policy/, `/auth/${route} client chunk contains Privacy Policy link`)

    // Extract the compiled legal-links webpack module body from this chunk or shared chunks
    const candidates = [...files, ...allChunkFiles.filter((f) => !files.includes(f))]
    let foundModule = null
    for (const file of candidates) {
      const text = fs.readFileSync(file, 'utf8')
      const marker = text.indexOf('"/legal/terms"')
      if (marker !== -1 && text.includes('"/legal/privacy"') && text.includes('"/terms"') && text.includes('"/privacy"')) {
        // Grab snippet around the legalHref object/function
        const start = Math.max(0, marker - 160)
        const end = Math.min(text.length, marker + 360)
        foundModule = { file, snippet: text.slice(start, end) }
        break
      }
    }
    assert.ok(foundModule, `located compiled lib/legal-links module for /auth/${route}`)

    // Evaluate what the compiled snippet resolves to at runtime in a browser (empty process.env)
    const hasInlinedTrue = /\["on"\]|\.on\b/.test(foundModule.snippet) && !foundModule.snippet.includes(FLAG_LINKS)
    const hasInlinedFalse = /\["off"\]|\.off\b/.test(foundModule.snippet) && !foundModule.snippet.includes(FLAG_LINKS)
    const hasUnsetEnvRead = foundModule.snippet.includes(FLAG_LINKS)

    if (expectMode === 'on') {
      assert.equal(foundModule.snippet.includes(FLAG_LINKS), false, `built /auth/${route} chunk (ON) must inline ${FLAG_LINKS} at build time`)
      assert.equal(hasInlinedTrue, true, `built /auth/${route} chunk (ON) must fold legalHref to the "on" branch (/legal/terms, /legal/privacy); snippet: ${foundModule.snippet}`)
      ok(`built client bundle /auth/${route} (ON): inlined ${FLAG_LINKS}="true" -> folded to "on" (/legal/terms, /legal/privacy) in ${path.basename(foundModule.file)}`)
    } else {
      assert.equal(hasInlinedTrue, false, `built /auth/${route} chunk (OFF) must NOT fold legalHref to the "on" branch; snippet: ${foundModule.snippet}`)
      assert.ok(hasInlinedFalse || hasUnsetEnvRead, `built /auth/${route} chunk (OFF) must resolve legalHref to "off" (/terms, /privacy); snippet: ${foundModule.snippet}`)
      ok(`built client bundle /auth/${route} (OFF): resolves legalHref to "off" (/terms, /privacy) in ${path.basename(foundModule.file)}`)
    }
  }
}

async function runLiveHttpSuite(baseUrl, expectMode) {
  const origin = baseUrl.replace(/\/$/, '')

  // 1. Auth pages return 200 signed-out without redirecting
  for (const authPath of ['/auth/signin', '/auth/signup']) {
    const res = await fetch(`${origin}${authPath}`, { redirect: 'manual' })
    assert.equal(res.status, 200, `live ${authPath} returns HTTP 200 signed out`)
    ok(`live HTTP (${expectMode}): GET ${authPath} -> 200`)
  }

  // 2. Canonical legal pages return 200 signed-out with right headings and no login loop
  for (const [p, heading] of [
    ['/legal/terms', 'Terms of Service'],
    ['/legal/privacy', 'Privacy Policy'],
  ]) {
    const res = await fetch(`${origin}${p}`, { redirect: 'manual' })
    assert.equal(res.status, 200, `live ${p} returns HTTP 200 signed out (no login loop)`)
    const html = await res.text()
    assert.match(html, new RegExp(`<h1[^>]*>\\s*${heading}\\s*</h1>`), `live ${p} HTML contains <h1>${heading}</h1>`)
    ok(`live HTTP (${expectMode}): GET ${p} -> 200 ("${heading}", no login loop)`)
  }

  // 3. Old short links with and without repeated query keys
  const cases = [
    { path: '/terms', target: '/legal/terms', heading: 'Terms of Service' },
    { path: '/privacy', target: '/legal/privacy', heading: 'Privacy Policy' },
    { path: '/terms?a=1&a=2&ref=oauth', target: '/legal/terms?a=1&a=2&ref=oauth', heading: 'Terms of Service' },
    { path: '/privacy?k=first&k=second&k=third', target: '/legal/privacy?k=first&k=second&k=third', heading: 'Privacy Policy' },
  ]
  for (const tc of cases) {
    const res = await fetch(`${origin}${tc.path}`, { redirect: 'manual' })
    if (expectMode === 'off') {
      assert.equal(res.status, 404, `live OFF: GET ${tc.path} must return HTTP 404 (got ${res.status})`)
      ok(`live HTTP (off): GET ${tc.path} -> 404`)
    } else {
      assert.equal(res.status, 307, `live ON: GET ${tc.path} must return temporary HTTP 307 (got ${res.status})`)
      const loc = res.headers.get('location')
      assert.ok(loc, `live ON: GET ${tc.path} sets Location header`)
      const resolved = new URL(loc, origin)
      const expected = new URL(tc.target, origin)
      assert.equal(resolved.pathname + resolved.search, expected.pathname + expected.search, `live ON: ${tc.path} Location matches ${tc.target}`)
      // Follow exactly once (redirect: 'manual') to prove single hop and no login loop
      const hop2 = await fetch(resolved.href, { redirect: 'manual' })
      assert.equal(hop2.status, 200, `live ON: following ${tc.target} returns 200 with no second redirect or login loop`)
      const html = await hop2.text()
      assert.match(html, new RegExp(`<h1[^>]*>\\s*${tc.heading}\\s*</h1>`), `live ON: ${tc.target} renders <h1>${tc.heading}</h1>`)
      ok(`live HTTP (on): GET ${tc.path} -> 307 -> ${tc.target} -> 200 ("${tc.heading}", single hop, repeated keys preserved)`)
    }
  }
}

function parseArgs(argv) {
  const opts = { baseUrl: null, expect: null, nextDir: null }
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--base-url') opts.baseUrl = argv[++i]
    else if (argv[i] === '--expect') opts.expect = argv[++i]
    else if (argv[i] === '--next-dir') opts.nextDir = argv[++i]
    else throw new Error(`unknown argument: ${argv[i]}`)
  }
  if ((opts.baseUrl || opts.nextDir) && opts.expect !== 'on' && opts.expect !== 'off') {
    throw new Error('--expect must be "on" or "off" when --base-url or --next-dir is set')
  }
  return opts
}

const opts = parseArgs(process.argv.slice(2))
await runOfflineSuite()
if (opts.nextDir) inspectBuiltClientLinks(opts.nextDir, opts.expect)
if (opts.baseUrl) await runLiveHttpSuite(opts.baseUrl, opts.expect)
console.log(`test:signin-legal-navigation ${passed} passed`)
