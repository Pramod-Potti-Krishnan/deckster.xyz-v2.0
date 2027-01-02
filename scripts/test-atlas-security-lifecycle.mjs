import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import { readAtlasBaseline } from './atlas-witness-baseline.mjs'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const root = fileURLToPath(new URL('../', import.meta.url))
const path = 'app/(app)/settings/security/page.tsx'
const privacyPath = 'app/(app)/settings/privacy/page.tsx'
const accountRoutePath = 'app/api/account/route.ts'
const baseline = readAtlasBaseline(`b386174:${path}`)
const current = fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const privacyCurrent = fs.readFileSync(new URL(`../${privacyPath}`, import.meta.url), 'utf8')
const accountRouteCurrent = fs.readFileSync(new URL(`../${accountRoutePath}`, import.meta.url), 'utf8')
const EXPECTED_MAILTO = 'mailto:support@deckster.xyz?subject=Account%20deletion%20request'
const EXPECTED_VERIFY_COPY = 'Support will verify your identity before removing your account.'
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b }); return { promise, resolve, reject } }
const same = (a, b) => a && b && a.length === b.length && a.every((value, i) => Object.is(value, b[i]))

// All DELETE responses and signOut calls are injected unit inputs/counters.
// No real fetch, authentication, signOut or account operation is performed.
function harness(source = current, studio = true, legacy = false, launchWording = false) {
  const auth = { user: { id: 'owner-a' }, isLoading: false, isAuthenticated: true }
  const outer = { cells: [], effects: [], cursor: 0 }, frames = new Map()
  let active, leaf, signOutImpl = async () => {}
  const deletes = [], signOuts = [], imported = []
  const exports = {}, jsx = (type, props, key) => ({ type, props: props || {}, key })
  const LinkComp = ({ href, children, ...rest }) => jsx('a', { href, ...rest, children })
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX }, reportDiagnostics: true })
  assert.equal(compiled.diagnostics.length, 0)
  vm.runInNewContext(compiled.outputText, {
    exports, module: { exports }, AbortController,
    process: {
      env: {
        NEXT_PUBLIC_STUDIO_V4_SHELL: studio ? 'true' : 'false',
        NEXT_PUBLIC_STUDIO_LAUNCH_WORDING: launchWording ? 'true' : 'false',
      },
    },
    console: { error() {} },
    require(id) {
      imported.push(id)
      if (id === 'react') return {
        useState(initial) { const frame = active, index = frame.cursor++; if (!(index in frame.cells)) frame.cells[index] = typeof initial === 'function' ? initial() : initial; return [frame.cells[index], value => { frame.cells[index] = typeof value === 'function' ? value(frame.cells[index]) : value }] },
        useRef(initial) { const index = active.cursor++; if (!(index in active.cells)) active.cells[index] = { current: initial }; return active.cells[index] },
        useEffect(create, deps) { const index = active.cursor++; if (!same(active.effects[index]?.deps, deps)) active.effects[index] = { create, deps, previous: active.effects[index]?.cleanup, changed: true } },
      }
      if (id === 'react/jsx-runtime') return { jsx, jsxs: jsx, Fragment: 'Fragment' }
      if (id === 'next/link') return { __esModule: true, default: LinkComp }
      if (id === '@/hooks/use-auth') return { useAuth: () => auth }
      if (id === 'next-auth/react') return { signOut: options => { signOuts.push({ owner: auth.user?.id, options }); return signOutImpl() } }
      if (id.endsWith('.css')) return {}
      return new Proxy({}, { get: (_, key) => String(key) })
    },
    fetch(url, options) { const pending = deferred(); deletes.push({ url, options, pending }); return pending.promise },
  })
  function expand(node) {
    if (!node || typeof node !== 'object') return node
    if (Array.isArray(node)) return node.map(expand)
    if (typeof node.type === 'function') return expand(node.type(node.props))
    if (node.props && 'children' in node.props) return { ...node, props: { ...node.props, children: expand(node.props.children) } }
    return node
  }
  function outerRender() { active = outer; outer.cursor = 0; return exports.default() }
  function unmountFrame(frame) { if (frame) for (const effect of frame.effects) effect?.cleanup?.() }
  return {
    auth, deletes, signOuts, imported, outerRender,
    render() {
      if (legacy) { leaf ||= { cells: [], effects: [], cursor: 0 }; active = leaf; leaf.cursor = 0; return exports.default() }
      const owned = outerRender()
      if (typeof owned?.type === 'function') {
        if (!frames.has(owned.key)) { unmountFrame(leaf); frames.set(owned.key, { cells: [], effects: [], cursor: 0 }) }
        leaf = frames.get(owned.key); active = leaf; leaf.cursor = 0
        return expand(owned.type(owned.props))
      }
      leaf = outer
      return expand(owned)
    },
    effects() { for (const effect of (leaf?.effects || [])) if (effect?.changed) { effect.previous?.(); effect.cleanup = effect.create(); effect.changed = false } },
    replay() { unmountFrame(leaf); for (const effect of (leaf?.effects || [])) if (effect) effect.cleanup = effect.create() },
    unmount() { unmountFrame(leaf) },
    signOutImplementation(fn) { signOutImpl = fn },
  }
}

function all(tree, predicate, found = []) {
  if (!tree || typeof tree !== 'object') return found
  if (Array.isArray(tree)) { tree.forEach(item => all(item, predicate, found)); return found }
  if (predicate(tree)) found.push(tree)
  all(tree.props?.children, predicate, found); return found
}
function text(tree) { if (tree == null || typeof tree === 'boolean') return ''; if (typeof tree !== 'object') return String(tree); return Array.isArray(tree) ? tree.map(text).join(' ').replace(/\s+/g, ' ') : text(tree.props?.children) }
const one = (tree, predicate) => { const items = all(tree, predicate); assert.equal(items.length, 1); return items[0] }
const button = (tree, label) => one(tree, item => item.type === 'Button' && text(item).trim() === label)
const input = tree => one(tree, item => item.type === 'Input')
function render(h) { const tree = h.render(); h.effects(); return tree }
function confirm(h, value = 'DELETE') {
  let tree = render(h); button(tree, 'Delete Account').props.onClick()
  tree = render(h); input(tree).props.onChange({ target: { value } }); return render(h)
}
const ok = { ok: true }
const refused = { ok: false, json: async () => ({ error: 'Deletion refused by unit input' }) }

// 1. Preserve historical baseline race reproduction against the untouched witness baseline (b386174).
{
  const h = harness(baseline, true, true), tree = confirm(h)
  const submit = button(tree, 'Delete My Account').props.onClick
  const first = submit(), second = submit()
  assert.equal(h.deletes.length, 2, 'Baseline has no synchronous duplicate guard')
  h.deletes[0].pending.resolve(refused); h.deletes[1].pending.resolve(refused)
  await Promise.all([first, second])
}
{
  const h = harness(baseline, true, true), tree = confirm(h)
  const request = button(tree, 'Delete My Account').props.onClick()
  h.auth.user = { id: 'owner-b' }
  h.deletes[0].pending.resolve(ok); await request
  assert.equal(h.signOuts[0].owner, 'owner-b', 'Baseline late A reply attempts signOut during B')
}

// 2. Source-level invariants on current Security page: zero deletion state, zero DELETE fetch, zero signOut.
assert.equal(current.includes('next-auth/react'), false, 'Security page must not import next-auth/react')
assert.equal(/\bsignOut\b/.test(current), false, 'Security page must not reference signOut')
assert.equal(/\bfetch\s*\(/.test(current), false, 'Security page must not call fetch')
assert.equal(current.includes('/api/account'), false, 'Security page must not call /api/account')
assert.equal(/method\s*:\s*["']DELETE["']/.test(current), false, 'Security page must not issue DELETE')
assert.equal(/\b(useState|useEffect|useRef)\b/.test(current), false, 'Security page must not hold deletion state/effects')
assert.equal(current.includes('Danger Zone'), false, 'Danger Zone removed from Security page')
assert.equal(current.includes('Delete Account'), false, 'Delete Account button removed from Security page')
assert.equal(current.includes('Delete My Account'), false, 'Delete My Account button removed from Security page')

// Read Privacy page's rendered "Request account deletion" href to assert cross-page identity.
function privacyDeletionHref(studio, signedIn) {
  const h = harness(privacyCurrent, studio, false, false)
  if (!signedIn) Object.assign(h.auth, { user: null, isAuthenticated: false })
  const tree = render(h)
  const link = one(tree, item => item.type === 'a' && text(item).trim() === 'Request account deletion')
  return link.props.href
}

// 3. Verify Security page in both shells (V4 & Classic), both launch-wording states, and signed-in / owner-switch / unmount.
for (const studio of [true, false]) {
  for (const launchWording of [false, true]) {
    const h = harness(current, studio, false, launchWording)
    const tree = render(h)
    const content = text(tree)

    assert.equal(h.imported.includes('next-auth/react'), false)
    assert.equal(h.deletes.length, 0)
    assert.equal(h.signOuts.length, 0)

    // Preserved Authentication section
    assert.match(content, /Authentication/)
    assert.match(content, /Manage how you sign in to your account/)
    assert.match(content, /Google Sign-In/)
    assert.match(content, /Currently signed in with Google/)
    assert.match(content, /Connected/)
    assert.match(content, /Two-Factor Authentication/)
    if (launchWording) {
      assert.match(content, /Two-step verification comes from your Google account\. Deckster does not add a second factor of its own\./)
      assert.match(content, /Via Google/)
    } else {
      assert.match(content, /App-level TOTP is planned for a future release\./)
      assert.match(content, /Planned/)
    }

    // Account deletion card replaces Danger Zone, typed confirmation, and delete/sign-out flow
    assert.match(content, /Account deletion/)
    assert.ok(content.includes(EXPECTED_VERIFY_COPY), 'Account deletion card must include exact verification copy')
    assert.equal(content.includes('Danger Zone'), false)
    assert.equal(content.includes('Delete Account'), false)
    assert.equal(content.includes('Delete My Account'), false)
    assert.equal(all(tree, item => item.type === 'Input').length, 0)
    assert.equal(all(tree, item => item.type === 'Alert').length, 0)
    assert.equal(all(tree, item => typeof item.props.onClick === 'function').length, 0)
    assert.equal(
      all(tree, item =>
        item.props['data-studio-security-open'] ||
        item.props['data-studio-security-confirmation'] ||
        item.props['data-studio-security-delete'] ||
        item.props['data-studio-security-cancel'] ||
        item.props['data-studio-security-error'] ||
        item.props['data-studio-security-card'] === 'danger'
      ).length,
      0
    )

    // Exact same "Request account deletion" link as Privacy + /help link
    const deletionLink = one(tree, item => item.type === 'a' && text(item).trim() === 'Request account deletion')
    assert.equal(deletionLink.props.href, EXPECTED_MAILTO)
    assert.equal(deletionLink.props.href, privacyDeletionHref(studio, true), 'Security and Privacy deletion targets must match')
    const helpLink = one(tree, item => item.type === 'a' && item.props.href === '/help')
    assert.equal(text(helpLink).trim(), 'Help')

    // Shell data-attribute discipline preserved
    if (!studio) {
      assert.equal(all(tree, item => Object.entries(item.props).some(([k, v]) => k.startsWith('data-studio-security') && v !== undefined)).length, 0)
    } else {
      assert.equal(one(tree, item => item.props['data-studio-security'] === 'true').type, 'div')
      assert.equal(one(tree, item => item.props['data-studio-security-card'] === 'authentication').type, 'Card')
      assert.equal(one(tree, item => item.props['data-studio-security-card'] === 'account-deletion').type, 'Card')
    }

    // Owner switch and unmount remain pure with zero DELETE or signOut calls
    h.auth.user = { id: 'owner-b' }
    const switchedTree = render(h)
    assert.equal(one(switchedTree, item => item.type === 'a' && text(item).trim() === 'Request account deletion').props.href, EXPECTED_MAILTO)
    h.unmount()
    assert.equal(h.deletes.length, 0)
    assert.equal(h.signOuts.length, 0)
  }
}

// 4. Signed-out / loading / unauthenticated states across both shells preserve Authentication status & Account deletion request link.
for (const studio of [true, false]) {
  for (const change of [{ isLoading: true }, { isAuthenticated: false }, { user: null }]) {
    const h = harness(current, studio, false, false)
    Object.assign(h.auth, change)
    const tree = render(h)
    const content = text(tree)
    assert.equal(all(tree, item => item.type === 'Input').length, 0)
    assert.equal(all(tree, item => typeof item.props.onClick === 'function').length, 0)
    assert.equal(h.deletes.length, 0)
    assert.equal(h.signOuts.length, 0)
    assert(!content.includes('Currently signed in with Google'))
    assert(!content.includes('Connected'))
    assert.match(content, change.isLoading ? /Verifying your sign-in.*Checking/ : /sign-in could not be verified.*Unverified/)
    assert.match(content, /Google Sign-In/)
    assert.match(content, /Two-Factor Authentication/)
    assert.match(content, /Planned/)
    assert.ok(content.includes(EXPECTED_VERIFY_COPY))
    const deletionLink = one(tree, item => item.type === 'a' && text(item).trim() === 'Request account deletion')
    assert.equal(deletionLink.props.href, EXPECTED_MAILTO)
    assert.equal(deletionLink.props.href, privacyDeletionHref(studio, false))
    assert.equal(one(tree, item => item.type === 'a' && item.props.href === '/help').props.href, '/help')
  }
}

// 5. Server DELETE /api/account retains 401 (signed-out) and 409 (signed-in) behavior for old tabs before any side effects.
{
  const runAccountDelete = async (session) => {
    const sideEffects = []
    const trap = (name) => new Proxy({}, {
      get(_t, prop) {
        sideEffects.push(`${name}.${String(prop)}`)
        throw new Error(`Forbidden side effect: ${name}.${String(prop)}`)
      },
    })
    const compiled = ts.transpileModule(accountRouteCurrent, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
      reportDiagnostics: true,
    })
    assert.equal(compiled.diagnostics.length, 0)
    const exports = {}
    vm.runInNewContext(compiled.outputText, {
      exports,
      module: { exports },
      process: { env: {} },
      console: { error() {}, info() {}, warn() {} },
      require(id) {
        if (id === 'next/server') {
          return {
            NextResponse: {
              json(body, init = {}) {
                return { status: init.status ?? 200, body }
              },
            },
          }
        }
        if (id === 'next-auth') return { getServerSession: async () => session }
        if (id === '@/lib/auth-options') return { authOptions: {} }
        if (id === '@/lib/prisma') return { prisma: trap('prisma') }
        if (id === '@/lib/stripe/stripe') return { getStripe: () => trap('stripe') }
        if (id === '@/lib/supabase-storage') return trap('supabase-storage')
        if (id === '@/lib/firm-logo') return trap('firm-logo')
        throw new Error(`Unexpected import in app/api/account/route.ts: ${id}`)
      },
    })
    const res = await exports.DELETE()
    return { res, sideEffects }
  }

  const unauth = await runAccountDelete(null)
  assert.equal(unauth.res.status, 401)
  assert.equal(unauth.res.body.error, 'Unauthorized')
  assert.deepEqual(unauth.sideEffects, [])

  const authed = await runAccountDelete({ user: { id: 'owner-a' } })
  assert.equal(authed.res.status, 409)
  assert.ok(authed.res.body.error.includes('support@deckster.xyz'))
  assert.ok(authed.res.body.error.includes('/help'))
  assert.equal(authed.res.body.action, 'Request account deletion')
  assert.equal(authed.res.body.contactHref, EXPECTED_MAILTO)
  assert.equal(authed.res.body.helpHref, '/help')
  assert.deepEqual(authed.sideEffects, [])
}

console.log('Atlas Security: baseline races reproduced; preserved Authentication, Account deletion request card (matching Privacy + /help), zero DELETE/signOut across shells/auth states, and server 401/409 behavior verified offline.')
