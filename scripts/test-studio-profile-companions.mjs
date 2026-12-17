// OWNER-G (CA2-231 / COMP-2, AV-G5 + AV-G9): offline plain-Node proof for NEXT_PUBLIC_STUDIO_PROFILE_COMPANIONS_ENABLED.
// Run: node scripts/test-studio-profile-companions.mjs   (plain node, offline, zero network, zero writes)

import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import ts from 'typescript'
import { stripMyCompanionsSession, stripMyCompanionsSessionForBase } from './studio-my-companions-session-strip.mjs'
import { Root, toElements } from './studio-chat-harness/mini-react.mjs'
import {
  LATER_CHANGE_FILES,
  LATER_ENV_BLOCKS,
  LATER_STRIPS,
  stripLaterEnvBlocks,
} from './studio-later-changes.mjs'
import {
  STUDIO_PROFILE_COMPANIONS_BASE_COMMIT,
  STUDIO_PROFILE_COMPANIONS_ENV_BLOCK,
  STUDIO_PROFILE_COMPANIONS_FLAGS,
  STUDIO_PROFILE_COMPANIONS_REGISTRY_LINES,
  STUDIO_PROFILE_COMPANIONS_SCOPE_FILES,
  stripStudioProfileCompanions,
} from './studio-profile-companions-strip.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const require = createRequire(import.meta.url)
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8')
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 })
const plain = v => JSON.parse(JSON.stringify(v))
const macro = () => new Promise(resolve => setImmediate(resolve))

const LIB_REL = 'lib/studio-profile-companions.ts'
const SECTION_REL = 'components/settings/profile-companions-section.tsx'
const STUDIO_PROFILE_REL = 'components/settings/studio-p2-profile-page.tsx'
const LEGACY_PROFILE_REL = 'app/(app)/settings/profile/page.tsx'
const COMPANIONS_PAGE_REL = 'app/(app)/studio/companions/page.tsx'
const FLAG = 'NEXT_PUBLIC_STUDIO_PROFILE_COMPANIONS_ENABLED'
const U_OWNED = 'u-abcdefghijklmnopqrstuvwxyz'
const U_OTHER = 'u-0123456789abcdefghijklmnop'

function peelLaterPeers(rel, text, baseRegistry) {
  const at = LATER_STRIPS.indexOf(stripStudioProfileCompanions)
  const later = at === -1 ? [] : LATER_STRIPS.slice(at + 1).reverse()
  return later.reduce((out, strip) => {
    if (strip === stripMyCompanionsSession) return stripMyCompanionsSessionForBase(rel, out, baseRegistry)
    const next = typeof strip === 'function' ? strip(rel, out) : out
    return typeof next === 'string' ? next : out
  }, text)
}

function peelLaterEnvBlocks(text) {
  const at = LATER_ENV_BLOCKS.indexOf(STUDIO_PROFILE_COMPANIONS_ENV_BLOCK)
  const later = at === -1 ? [] : LATER_ENV_BLOCKS.slice(at + 1).reverse()
  const lineStart = (s, i) => i === 0 || s[i - 1] === '\n'
  const lineEnd = (s, i) => i === s.length || s[i] === '\n'
  let out = text
  for (const registered of later) {
    const block = String(registered).replace(/^\n+/, '').replace(/\n+$/, '')
    if (block === '') continue
    let idx = out.indexOf(block)
    while (idx !== -1 && !(lineStart(out, idx) && lineEnd(out, idx + block.length))) idx = out.indexOf(block, idx + 1)
    if (idx === -1) continue
    const before = out.slice(0, idx), after = out.slice(idx + block.length)
    if (/^\n*$/.test(after)) out = before.endsWith('\n\n') ? before.slice(0, -1) : before
    else if (after.startsWith('\n\n')) out = before + after.slice(2)
    else out = before + after.slice(1)
  }
  return out
}

let passed = 0
let failed = 0
async function check(label, fn) {
  try {
    await fn()
    passed++
    console.log(`PASS ${label}`)
  } catch (err) {
    failed++
    console.error(`FAIL ${label}\n     ${String(err?.stack ?? err).split('\n').slice(0, 8).join('\n     ')}`)
  }
}

function compileTs(source, fileName) {
  const out = ts.transpileModule(source, {
    fileName,
    reportDiagnostics: true,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
      isolatedModules: true,
    },
  })
  const errors = (out.diagnostics ?? []).filter(d => d.category === ts.DiagnosticCategory.Error)
  assert.equal(errors.length, 0, `${fileName} transpile error: ${errors.map(e => ts.flattenDiagnosticMessageText(e.messageText, ' ')).join('; ')}`)
  return out.outputText
}

function loadBareLib(source = read(LIB_REL), env = {}) {
  const mod = { exports: {} }
  vm.runInNewContext(
    compileTs(source, LIB_REL),
    {
      module: mod,
      exports: mod.exports,
      require: id => { throw new Error(`${LIB_REL} must stay import-free, got require(${id})`) },
      process: { env: { ...env } },
      encodeURIComponent,
      Set,
      Array,
      Object,
      JSON,
      Promise,
      RegExp,
      String,
      Number,
      Boolean,
    },
    { filename: LIB_REL },
  )
  return mod.exports
}

function makeHost({ env = {}, texts = {}, stubs = {} } = {}) {
  const cache = new Map()
  const resolve = (from, spec) => {
    const base = spec.startsWith('@/') ? path.join(root, spec.slice(2)) : path.resolve(path.dirname(from), spec)
    for (const candidate of [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts')]) {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate
    }
    throw new Error(`cannot resolve ${spec} from ${path.relative(root, from)}`)
  }
  const load = abs => {
    if (cache.has(abs)) return cache.get(abs).exports
    const mod = { exports: {} }
    cache.set(abs, mod)
    const rel = path.relative(root, abs)
    const text = rel in texts ? texts[rel] : fs.readFileSync(abs, 'utf8')
    const req = spec => {
      if (spec in stubs) return stubs[spec]
      if (spec.endsWith('.css')) return {}
      if (spec.startsWith('@/') || spec.startsWith('.')) return load(resolve(abs, spec))
      return require(spec)
    }
    new Function('module', 'exports', 'require', 'process', compileTs(text, rel))(mod, mod.exports, req, { env })
    return mod.exports
  }
  return { load: rel => load(path.join(root, rel)) }
}

const iconStub = name => props => React.createElement('svg', { 'data-icon': name, ...props })
const LUCIDE_STUB = new Proxy({}, { get: (_, prop) => iconStub(String(prop)) })

function findHostNodes(tree, pred, out = []) {
  if (!tree) return out
  if (tree.t === 'host') {
    if (pred(tree)) out.push(tree)
    for (const c of tree.children ?? []) findHostNodes(c, pred, out)
  } else if (tree.t === 'comp') {
    findHostNodes(tree.child, pred, out)
  }
  return out
}

// ============================================================================
// 1. Pure lib: flag discipline, catalog, AV-G5.1..G5.3, G5.6, G5.7
// ============================================================================
async function runLibSuite(source = read(LIB_REL)) {
  // Flag discipline: exact "true" only
  for (const val of [undefined, '', 'false', '0', '1', 'yes', 'TRUE', 'True', ' true', 'true ']) {
    const lib = loadBareLib(source, val === undefined ? {} : { [FLAG]: val })
    assert.equal(lib.STUDIO_PROFILE_COMPANIONS_ENABLED, false, `flag must be false for ${JSON.stringify(val)}`)
    assert.equal(lib.isStudioProfileCompanionsEnabled(val), false, `helper must be false for ${JSON.stringify(val)}`)
  }
  const libOn = loadBareLib(source, { [FLAG]: 'true' })
  assert.equal(libOn.STUDIO_PROFILE_COMPANIONS_ENABLED, true)
  assert.equal(libOn.isStudioProfileCompanionsEnabled('true'), true)
  assert.equal(libOn.STUDIO_PROFILE_COMPANIONS_FLAG, FLAG)
  assert.equal(libOn.PROFILE_COMPANIONS_REDIRECT_HREF, '/settings/profile#companions')
  assert.ok(libOn.PROFILE_PREVIEW_MAX_MS > 0 && libOn.PROFILE_PREVIEW_MAX_MS <= 4000, 'preview cap <= 4000 ms')

  // Stock companions & committed portrait assets
  const stock = plain(libOn.STOCK_PROFILE_COMPANIONS)
  assert.deepEqual(stock.map(c => c.id), ['felix', 'bob', 'maya'])
  assert.deepEqual(stock.map(c => c.voiceId), ['andrew', 'alloy', 'ava'])
  for (const c of stock) {
    assert.equal(c.kind, 'stock')
    assert.ok(c.portraitUrl.startsWith(`/companions/${c.id}/`), `stock portrait under /companions/${c.id}/`)
    assert.ok(fs.existsSync(path.join(root, 'public', c.portraitUrl)), `committed asset exists: public${c.portraitUrl}`)
  }

  // Presenter types: man/woman/neutral enabled; boy/girl disabled (AV-G1 Q2)
  const types = plain(libOn.PRESENTER_TYPE_OPTIONS)
  assert.deepEqual(types.filter(t => t.enabled).map(t => t.id), ['man', 'woman', 'neutral'])
  assert.deepEqual(types.filter(t => !t.enabled).map(t => t.id), ['boy', 'girl'])
  assert.equal(libOn.defaultVoiceForPresenterType('man'), 'andrew')
  assert.equal(libOn.defaultVoiceForPresenterType('woman'), 'ava')
  assert.equal(libOn.defaultVoiceForPresenterType('neutral'), 'alloy')

  // Voice sample URL (AV-G5.7): pre-rendered route, never /speak or /render
  assert.equal(libOn.voiceSampleUrl('andrew'), '/api/narration/voice/sample/andrew')
  assert.equal(libOn.voiceSampleUrl('ava'), '/api/narration/voice/sample/ava')
  assert.equal(libOn.voiceSampleUrl('alloy'), '/api/narration/voice/sample/alloy')
  assert.equal(libOn.voiceSampleUrl('../evil'), '/api/narration/voice/sample/andrew')
  assert.equal(libOn.voiceSampleUrl(null), '/api/narration/voice/sample/andrew')

  // AV-G5.1 + AV-G5.2: Non-owner (0 private) -> 3 stock, Felix primary first
  const nonOwnerCards = plain(libOn.buildProfileCompanionCards({ ownedCompanions: [], requestedPrimaryId: null }))
  assert.equal(nonOwnerCards.length, 3)
  assert.equal(nonOwnerCards.filter(c => c.isPrimary).length, 1)
  assert.equal(nonOwnerCards[0].id, 'felix')
  assert.equal(nonOwnerCards[0].isPrimary, true)
  assert.equal(nonOwnerCards.filter(c => c.kind === 'private').length, 0)

  // Owner with 1 private companion + private selected as primary -> 4 cards, private FIRST, exactly 1 primary
  const owned = plain(libOn.parseOwnedCompanions([
    {
      id: U_OWNED,
      displayName: 'PK Companion',
      packBaseUrl: `/api/avatar/pack/${U_OWNED}`,
      presenter_profile: { presenter_type: 'man', voice_id: 'andrew', pace: 'normal' },
    },
    { id: 'bad-id', displayName: 'Evil', packBaseUrl: '/api/avatar/pack/bad-id' },
    { id: U_OTHER, displayName: 'Tampered', packBaseUrl: 'https://evil.invalid/pack' },
  ]))
  assert.equal(owned.length, 1, 'invalid/tampered entries dropped')
  assert.equal(owned[0].id, U_OWNED)
  assert.equal(owned[0].presenterProfile.voiceId, 'andrew')

  const ownerPrimaryPrivate = plain(libOn.buildProfileCompanionCards({
    ownedCompanions: owned,
    requestedPrimaryId: U_OWNED,
  }))
  assert.equal(ownerPrimaryPrivate.length, 4)
  assert.equal(ownerPrimaryPrivate.filter(c => c.isPrimary).length, 1)
  assert.equal(ownerPrimaryPrivate[0].id, U_OWNED)
  assert.equal(ownerPrimaryPrivate[0].kind, 'private')
  assert.equal(ownerPrimaryPrivate[0].voiceLabel, 'Andrew — Clear, lower register')
  assert.equal(ownerPrimaryPrivate[0].portraitUrl, `/api/avatar/pack/${U_OWNED}/portrait-512.webp`)
  assert.deepEqual(ownerPrimaryPrivate.slice(1).map(c => c.id), ['felix', 'bob', 'maya'])

  // Removed/unavailable primary falls back to Felix (never 0 or 2!)
  const fallbackCards = plain(libOn.buildProfileCompanionCards({
    ownedCompanions: [],
    requestedPrimaryId: U_OWNED,
  }))
  assert.equal(fallbackCards.filter(c => c.isPrimary).length, 1)
  assert.equal(fallbackCards[0].id, 'felix')

  // Private companion with NO presenter_profile yet -> voiceLabel is "Voice not set" (never guessed!)
  const unsetOwned = plain(libOn.parseOwnedCompanions([
    { id: U_OWNED, displayName: 'New Companion', packBaseUrl: `/api/avatar/pack/${U_OWNED}` },
  ]))
  const unsetCards = plain(libOn.buildProfileCompanionCards({ ownedCompanions: unsetOwned, requestedPrimaryId: 'maya' }))
  assert.equal(unsetCards[0].id, 'maya')
  assert.equal(unsetCards.filter(c => c.isPrimary).length, 1)
  const privateCard = unsetCards.find(c => c.id === U_OWNED)
  assert.equal(privateCard.voiceId, null)
  assert.equal(privateCard.voiceLabel, 'Voice not set')

  // API client: fetchProfileCompanions (happy path + 404/401/error fail-soft)
  const calls = []
  const okFetch = async (url, init) => {
    calls.push({ url, init: plain(init) })
    return {
      ok: true,
      status: 200,
      json: async () => ({
        companions: [{ id: U_OWNED, displayName: 'PK Companion', packBaseUrl: `/api/avatar/pack/${U_OWNED}`, presenter_profile: { presenter_type: 'man', voice_id: 'andrew', pace: 'normal' } }],
        primary_companion_id: U_OWNED,
      }),
    }
  }
  const fetched = plain(await libOn.fetchProfileCompanions(okFetch))
  assert.equal(fetched.ok, true)
  assert.equal(fetched.ownedCompanions.length, 1)
  assert.equal(fetched.primaryCompanionId, U_OWNED)
  assert.deepEqual(calls[0], { url: '/api/avatar/companions', init: { method: 'GET', credentials: 'same-origin', cache: 'no-store' } })

  for (const badFetch of [
    async () => ({ ok: false, status: 404, json: async () => ({ error: 'Not found' }) }),
    async () => ({ ok: false, status: 401, json: async () => ({ error: 'Unauthorized' }) }),
    async () => { throw new Error('network down') },
  ]) {
    const res = plain(await libOn.fetchProfileCompanions(badFetch))
    assert.equal(res.ok, false)
    assert.deepEqual(res.ownedCompanions, [])
    assert.equal(res.primaryCompanionId, 'felix')
  }

  // API client: savePrimaryCompanion
  const patchCalls = []
  const patchFetch = async (url, init) => {
    patchCalls.push({ url, init: plain(init) })
    return { ok: true, status: 200, json: async () => ({ primary_companion_id: 'bob' }) }
  }
  const savedPrimary = plain(await libOn.savePrimaryCompanion('bob', patchFetch))
  assert.equal(savedPrimary.ok, true)
  assert.equal(savedPrimary.primaryCompanionId, 'bob')
  assert.equal(patchCalls[0].url, '/api/avatar/companions')
  assert.equal(patchCalls[0].init.method, 'PATCH')
  assert.equal(patchCalls[0].init.credentials, 'same-origin')
  assert.deepEqual(JSON.parse(patchCalls[0].init.body), { primary_companion_id: 'bob' })

  const badPrimary = plain(await libOn.savePrimaryCompanion('evil-id', patchFetch))
  assert.equal(badPrimary.ok, false)
  assert.equal(patchCalls.length, 1, 'invalid companion id rejected before fetch')

  // API client: saveCompanionPresenterProfile (private only, validates type & voice)
  const profCalls = []
  const profFetch = async (url, init) => {
    profCalls.push({ url, init: plain(init) })
    return { ok: true, status: 200, json: async () => ({ ok: true }) }
  }
  const stockRefused = plain(await libOn.saveCompanionPresenterProfile('felix', { presenterType: 'man', voiceId: 'andrew', pace: 'normal' }, profFetch))
  assert.equal(stockRefused.ok, false, 'stock companion cannot edit profile')
  assert.equal(profCalls.length, 0)

  const invalidRefused = plain(await libOn.saveCompanionPresenterProfile(U_OWNED, { presenterType: 'boy', voiceId: 'andrew', pace: 'normal' }, profFetch))
  assert.equal(invalidRefused.ok, false, 'disabled presenterType boy rejected before fetch')
  assert.equal(profCalls.length, 0)

  const savedProf = plain(await libOn.saveCompanionPresenterProfile(U_OWNED, { displayName: 'Alex', presenterType: 'man', voiceId: 'andrew', pace: 'brisk' }, profFetch))
  assert.equal(savedProf.ok, true)
  assert.equal(profCalls.length, 1)
  assert.deepEqual(JSON.parse(profCalls[0].init.body), {
    id: U_OWNED,
    presenter_profile: { label: 'man', voice_id: 'andrew' },
  })
}

await check('1. Pure lib: flag discipline, stock/private catalog, AV-G5.1..G5.3/G5.6/G5.7 API & sample contracts', () => runLibSuite())

// ============================================================================
// 2. Mounted UI component: OFF parity, ON owner vs non-owner, primary switch,
//    account switch privacy guard, private-only editor, preview <= 4s, responsive grid
// ============================================================================
async function runUiSuite(texts = {}) {
  // 2a. Flag OFF -> renders nothing, 0 fetch calls
  {
    let fetchCount = 0
    const mod = makeHost({
      env: {},
      texts,
      stubs: {
        'lucide-react': LUCIDE_STUB,
        '@/hooks/use-auth': { useAuth: () => ({ user: { id: 'owner-1' }, isLoading: false, isAuthenticated: true }) },
      },
    }).load(SECTION_REL)
    const node = new Root()
    node.setElement(React.createElement(mod.ProfileCompanionsSection, {
      fetchImpl: async () => { fetchCount++; return { ok: true, status: 200, json: async () => ({ companions: [] }) } },
    }))
    node.flush()
    await macro()
    node.flush()
    assert.equal(renderToStaticMarkup(toElements(node.tree)), '')
    assert.equal(fetchCount, 0, 'flag OFF makes 0 fetch calls')
    node.unmount()
  }

  // 2b. Flag ON: Owner vs Non-Owner, Make primary, Edit profile, Preview (<= 4s), Account switch privacy
  let currentAuth = { user: { id: 'owner-1' }, isLoading: false, isAuthenticated: true }
  const mod = makeHost({
    env: { [FLAG]: 'true' },
    texts,
    stubs: {
      'lucide-react': LUCIDE_STUB,
      '@/hooks/use-auth': { useAuth: () => currentAuth },
    },
  }).load(SECTION_REL)

  const apiLog = []
  let serverPrimary = 'felix'
  const fetchImpl = async (url, init) => {
    apiLog.push({ url, method: init?.method || 'GET', body: init?.body ? JSON.parse(init.body) : null })
    if (init?.method === 'PATCH') {
      const body = JSON.parse(init.body)
      if (body.primary_companion_id) {
        serverPrimary = body.primary_companion_id
        return { ok: true, status: 200, json: async () => ({ primary_companion_id: serverPrimary }) }
      }
      return { ok: true, status: 200, json: async () => ({ ok: true }) }
    }
    if (currentAuth.user?.id === 'owner-1') {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          companions: [
            {
              id: U_OWNED,
              displayName: 'PK Studio Twin',
              packBaseUrl: `/api/avatar/pack/${U_OWNED}`,
              presenter_profile: { presenter_type: 'man', voice_id: 'andrew', pace: 'normal' },
            },
          ],
          primary_companion_id: serverPrimary,
        }),
      }
    }
    return { ok: false, status: 404, json: async () => ({ error: 'Not found' }) }
  }

  // Mock Audio to verify Preview plays pre-rendered sample and NEVER auto-plays
  const audioInstances = []
  const prevAudio = globalThis.Audio
  globalThis.Audio = class MockAudio {
    constructor(src) {
      this.src = src
      this.played = false
      this.paused = false
      this.currentTime = 0
      audioInstances.push(this)
    }
    play() { this.played = true; return Promise.resolve() }
    pause() { this.paused = true }
    addEventListener() {}
  }

  try {
    const node = new Root()
    node.setElement(React.createElement(mod.ProfileCompanionsSection, { fetchImpl }))
    node.flush()
    for (let i = 0; i < 6; i++) { await macro(); node.flush() }

    // Never auto-plays on mount
    assert.equal(audioInstances.length, 0, 'preview never auto-plays on mount')

    const ownerHtml = renderToStaticMarkup(toElements(node.tree))
    // Section id, heading, responsive grid, 44px tap targets
    assert.ok(ownerHtml.includes('id="companions"'), 'section id="companions"')
    assert.ok(ownerHtml.includes('>Companions<'), 'heading Companions')
    assert.ok(ownerHtml.includes('grid-cols-1') && ownerHtml.includes('md:grid-cols-3') && ownerHtml.includes('xl:grid-cols-4'), 'responsive 1/3/4 grid classes')
    assert.ok(ownerHtml.includes('overflow-x-hidden') && ownerHtml.includes('min-w-0'), 'zero horizontal overflow guard')
    assert.ok(ownerHtml.includes('min-h-[44px]'), '44px mobile tap targets')

    // 4 cards (3 stock + 1 private), exactly 1 primary (Felix first in DOM), 3 Make primary buttons, 1 Edit profile (private only)
    const cards = findHostNodes(node.tree, n => n.type === 'article' && n.props['data-companion-card'])
    assert.equal(cards.length, 4, 'owner sees 4 cards')
    assert.equal(cards[0].props['data-companion-card'], 'felix', 'primary Felix is first in DOM')
    assert.equal(cards.filter(c => c.props['data-companion-primary'] === 'true').length, 1, 'exactly 1 primary')
    const primaryBadges = findHostNodes(node.tree, n => n.props['data-companion-primary-badge'] === 'true')
    assert.equal(primaryBadges.length, 1, 'exactly 1 PRIMARY badge')
    assert.ok(ownerHtml.includes('bg-indigo-700') && ownerHtml.includes('text-white') && ownerHtml.includes('ring-2 ring-indigo-600'), 'primary badge high contrast & >=2px accent ring')
    const makePrimaryBtns = findHostNodes(node.tree, n => n.type === 'button' && n.props['data-companion-make-primary'])
    assert.equal(makePrimaryBtns.length, 3, 'Make primary count = cards - 1')
    assert.ok(!makePrimaryBtns.some(b => b.props['data-companion-make-primary'] === 'felix'), 'primary card has no Make primary button')
    const editBtns = findHostNodes(node.tree, n => n.type === 'button' && n.props['data-companion-edit-profile'])
    assert.equal(editBtns.length, 1, 'Edit profile only on private card')
    assert.equal(editBtns[0].props['data-companion-edit-profile'], U_OWNED)

    // AV-G5.7: Click Preview on private card -> plays pre-rendered /api/narration/voice/sample/andrew
    const previewBtn = findHostNodes(node.tree, n => n.type === 'button' && n.props['data-companion-preview'] === U_OWNED)[0]
    previewBtn.props.onClick()
    node.flush()
    assert.equal(audioInstances.length, 1)
    assert.equal(audioInstances[0].src, '/api/narration/voice/sample/andrew')
    assert.equal(audioInstances[0].played, true)
    // Clicking Preview again stops playback
    const stopBtn = findHostNodes(node.tree, n => n.type === 'button' && n.props['data-companion-preview'] === U_OWNED)[0]
    stopBtn.props.onClick()
    node.flush()
    assert.equal(audioInstances[0].paused, true)

    // AV-G5.3: Click Make primary on private card -> PATCH sent, private card promoted to index 0, Felix loses badge
    const makePrivatePrimary = makePrimaryBtns.find(b => b.props['data-companion-make-primary'] === U_OWNED)
    await makePrivatePrimary.props.onClick()
    for (let i = 0; i < 4; i++) { await macro(); node.flush() }
    const afterCards = findHostNodes(node.tree, n => n.type === 'article' && n.props['data-companion-card'])
    assert.equal(afterCards[0].props['data-companion-card'], U_OWNED, 'promoted private card is now first in DOM')
    assert.equal(afterCards.filter(c => c.props['data-companion-primary'] === 'true').length, 1)
    assert.ok(apiLog.some(c => c.method === 'PATCH' && c.body?.primary_companion_id === U_OWNED))

    // Edit profile on private card -> opens editor, Boy/Girl disabled, Save calls PATCH
    const openEditBtn = findHostNodes(node.tree, n => n.type === 'button' && n.props['data-companion-edit-profile'] === U_OWNED)[0]
    openEditBtn.props.onClick()
    node.flush()
    const editorHtml = renderToStaticMarkup(toElements(node.tree))
    assert.ok(editorHtml.includes(`data-companion-profile-editor="${U_OWNED}"`))
    assert.ok(editorHtml.includes('Boy') && editorHtml.includes('Girl') && editorHtml.includes('disabled=""'), 'Boy/Girl disabled per AV-G1 Q2')
    const saveBtn = findHostNodes(node.tree, n => n.type === 'button' && n.props['data-companion-save-profile'] === U_OWNED)[0]
    assert.equal(saveBtn.props.disabled, false)
    await saveBtn.props.onClick()
    for (let i = 0; i < 4; i++) { await macro(); node.flush() }
    assert.ok(apiLog.some(c => c.method === 'PATCH' && c.body?.id === U_OWNED && c.body?.presenter_profile?.voice_id === 'andrew'))

    // AV-G5.6: Account switch to non-owner immediately clears private companion (0 references in DOM!)
    currentAuth = { user: { id: 'non-owner-2' }, isLoading: false, isAuthenticated: true }
    node.setElement(React.createElement(mod.ProfileCompanionsSection, { fetchImpl }))
    node.flush()
    const immediateHtml = renderToStaticMarkup(toElements(node.tree))
    assert.ok(!immediateHtml.includes(U_OWNED) && !immediateHtml.includes('PK Studio Twin'), 'private companion cleared immediately during render on account switch')
    for (let i = 0; i < 6; i++) { await macro(); node.flush() }
    const nonOwnerHtml = renderToStaticMarkup(toElements(node.tree))
    assert.ok(!nonOwnerHtml.includes(U_OWNED) && !nonOwnerHtml.includes('PK Studio Twin'), 'non-owner DOM contains 0 references to private companion')
    const nonOwnerCardsDom = findHostNodes(node.tree, n => n.type === 'article' && n.props['data-companion-card'])
    assert.equal(nonOwnerCardsDom.length, 3, 'non-owner sees 3 stock cards only')
    assert.equal(nonOwnerCardsDom[0].props['data-companion-card'], 'felix', 'non-owner falls back to Felix primary')

    node.unmount()
  } finally {
    if (prevAudio === undefined) delete globalThis.Audio
    else globalThis.Audio = prevAudio
  }
}

await check('2. Mounted UI: OFF parity, ON owner/non-owner, primary promotion, private editor, preview <=4s, account privacy guard, responsive grid', () => runUiSuite())

// ============================================================================
// 3. AV-G5.9 redirect on app/(app)/studio/companions/page.tsx
// ============================================================================
async function runRedirectSuite(texts = {}) {
  const authStub = { useAuth: () => ({ user: { id: 'owner-1' }, isLoading: false, isAuthenticated: true }) }
  const runPage = env => {
    const redirected = []
    let notFoundHit = false
    const mod = makeHost({
      env,
      texts,
      stubs: {
        'next/navigation': {
          notFound: () => { notFoundHit = true; throw new Error('NEXT_NOT_FOUND') },
          redirect: href => { redirected.push(href); throw new Error(`NEXT_REDIRECT:${href}`) },
        },
        '@/hooks/use-auth': authStub,
        '@/components/studio-avatar-spawn/studio-avatar-spawn-app': { StudioAvatarSpawnApp: () => React.createElement('div', { 'data-mock': 'spawn' }) },
        '@/components/studio-avatar-spawn/my-companions-page': { MyCompanionsPage: () => React.createElement('div', { 'data-mock': 'my-companions' }) },
      },
    }).load(COMPANIONS_PAGE_REL)
    let html = null
    let thrown = null
    try {
      html = renderToStaticMarkup(React.createElement(mod.default))
    } catch (err) {
      thrown = String(err?.message ?? err)
    }
    return { redirected, notFoundHit, html, thrown }
  }

  // Flag OFF (including loose spellings) -> baseline behavior untouched (no redirect)
  for (const env of [{}, { [FLAG]: 'false' }, { [FLAG]: '1' }, { [FLAG]: 'TRUE' }]) {
    const off404 = runPage(env)
    assert.equal(off404.notFoundHit, true, `env=${JSON.stringify(env)} must call notFound()`)
    assert.deepEqual(off404.redirected, [])
  }

  const offMyCompanions = runPage({ NEXT_PUBLIC_STUDIO_V4_SHELL: 'true', NEXT_PUBLIC_STUDIO_MY_COMPANIONS: 'true' })
  assert.deepEqual(offMyCompanions.redirected, [])
  assert.ok(offMyCompanions.html?.includes('data-mock="my-companions"'))

  // Flag ON (even with MY_COMPANIONS ON!) -> 1-hop redirect to /settings/profile#companions
  for (const env of [
    { [FLAG]: 'true' },
    { [FLAG]: 'true', NEXT_PUBLIC_STUDIO_V4_SHELL: 'true', NEXT_PUBLIC_STUDIO_MY_COMPANIONS: 'true' },
  ]) {
    const onRes = runPage(env)
    assert.deepEqual(onRes.redirected, ['/settings/profile#companions'])
    assert.equal(onRes.notFoundHit, false)
  }
}

await check('3. AV-G5.9 redirect: /studio/companions untouched when OFF; 1-hop redirect to /settings/profile#companions when ON', () => runRedirectSuite())

// ============================================================================
// 4. AV-G9.1 text hygiene & UXV-2 freeze check
// ============================================================================
function runHygieneSuite(libSrc = read(LIB_REL), sectionSrc = read(SECTION_REL)) {
  const stripComments = s => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')
  const combined = `${stripComments(libSrc)}\n${stripComments(sectionSrc)}`
  const FORBIDDEN = [
    /\bposes?\b/i,
    /\bthumbnails?\b/i,
    /fish[- ]?audio/i,
    /\bmicrosoft\b/i,
    /mai[- ]?voice/i,
    /\bopenai\b/i,
    /\bgemini\b/i,
    /\b77\s*(?:body|frames|poses)/i,
    /\b90\s*face/i,
    /build your own/i,
    /create my avatar/i,
    /clone\s+voice|voice\s+clone|upload\s+voice/i,
    /\/api\/narration\/(?:speak|render)/i,
  ]
  for (const pattern of FORBIDDEN) {
    assert.doesNotMatch(combined, pattern, `AV-G9.1 / UXV-2 forbidden pattern matched: ${pattern}`)
  }
  assert.deepEqual([...libSrc.matchAll(/^import\s+/gm)], [], `${LIB_REL} must stay import-free`)
  assert.ok(!sectionSrc.includes(FLAG), `${SECTION_REL} reads flag via lib, not literal process.env`)
  assert.ok(!read(STUDIO_PROFILE_REL).includes(FLAG), `${STUDIO_PROFILE_REL} reads flag via lib`)
  assert.ok(read(LEGACY_PROFILE_REL).includes(`process.env.${FLAG} === "true"`), `${LEGACY_PROFILE_REL} reads exact === "true" inline (compat with test-studio-p2-account)`)
  assert.ok(!read(LEGACY_PROFILE_REL).includes('@/lib/studio-profile-companions'), `${LEGACY_PROFILE_REL} avoids extra @/lib import`)
  assert.ok(read(COMPANIONS_PAGE_REL).includes(`process.env.${FLAG} === "true"`), `${COMPANIONS_PAGE_REL} reads exact === "true" inline (compat with test-studio-avatar-spawn)`)
  assert.ok(!read(COMPANIONS_PAGE_REL).includes('@/lib/studio-profile-companions'), `${COMPANIONS_PAGE_REL} avoids extra @/lib import`)
}

await check('4. AV-G9.1 hygiene (0 forbidden terms/providers/counts/live-TTS) & UXV-2 freeze (0 Build-your-own controls)', () => runHygieneSuite())

// ============================================================================
// 5. Stack-tolerant strip identity, registry, .env.example & strict ownership fence
// ============================================================================
await check('5. Strip restores modified files byte-for-byte to BASE_COMMIT, registry/env valid, F-owned & #686 files untouched', () => {
  assert.equal(STUDIO_PROFILE_COMPANIONS_BASE_COMMIT, 'c521f7f6498cc556384e6c206e3afc0ab116967a')
  assert.deepEqual(STUDIO_PROFILE_COMPANIONS_FLAGS, [FLAG])
  assert.equal(STUDIO_PROFILE_COMPANIONS_REGISTRY_LINES.length, 3)
  assert.ok(LATER_STRIPS.includes(stripStudioProfileCompanions))
  assert.ok(LATER_ENV_BLOCKS.includes(STUDIO_PROFILE_COMPANIONS_ENV_BLOCK))
  for (const rel of STUDIO_PROFILE_COMPANIONS_SCOPE_FILES) {
    assert.ok(LATER_CHANGE_FILES.has(rel), `${rel} in LATER_CHANGE_FILES`)
    assert.ok(fs.existsSync(path.join(root, rel)), `${rel} exists on disk`)
  }

  const gitShow = rel => git('show', `${STUDIO_PROFILE_COMPANIONS_BASE_COMMIT}:${rel}`)
  for (const rel of [
    STUDIO_PROFILE_REL,
    LEGACY_PROFILE_REL,
    COMPANIONS_PAGE_REL,
    'scripts/studio-later-changes.mjs',
    'scripts/test-studio-p2-profile-page.mjs',
  ]) {
    const base = gitShow(rel)
    const peeled = peelLaterPeers(rel, read(rel), base)
    const stripped = stripStudioProfileCompanions(rel, peeled)
    assert.equal(stripped, base, `${rel} restores byte-for-byte to ${STUDIO_PROFILE_COMPANIONS_BASE_COMMIT}`)
    assert.equal(stripStudioProfileCompanions(rel, stripped), stripped, `${rel} strip is idempotent`)
  }

  const envNow = read('.env.example')
  const envPeeled = peelLaterEnvBlocks(envNow)
  const block = STUDIO_PROFILE_COMPANIONS_ENV_BLOCK.trim()
  assert.ok(envPeeled.endsWith('\n' + block + '\n') || envPeeled.endsWith('\n' + block), '.env.example ends with COMP-2 block')
  assert.equal(envPeeled.replace('\n\n' + block, ''), gitShow('.env.example'), '.env.example restores byte-for-byte to BASE_COMMIT')
  assert.equal((envNow.match(/^NEXT_PUBLIC_STUDIO_PROFILE_COMPANIONS_ENABLED="false"$/gm) || []).length, 1)
  assert.ok(!stripLaterEnvBlocks('.env.example', envNow).includes(FLAG))

  // Strict ownership fence (stack-safe): #688's own scope and any unregistered diff must never touch F-owned files, #686 voice-call files, schema, or package files (later registered peers in LATER_CHANGE_FILES own their own files).
  const diffFiles = new Set([
    ...git('diff', '--name-only', STUDIO_PROFILE_COMPANIONS_BASE_COMMIT).split('\n').filter(Boolean),
    ...git('ls-files', '--others', '--exclude-standard').split('\n').filter(Boolean),
  ])
  const unregisteredDiff = [...diffFiles].filter(f => !LATER_CHANGE_FILES.has(f))
  assert.deepEqual(unregisteredDiff, [], `unexpected unregistered touched files: ${unregisteredDiff.join(', ')}`)
  for (const f of new Set([...STUDIO_PROFILE_COMPANIONS_SCOPE_FILES, ...unregisteredDiff])) {
    assert.ok(!f.startsWith('app/api/avatar/'), `must not touch F-owned ${f}`)
    assert.ok(!f.startsWith('components/studio-avatar-spawn/'), `must not touch F-owned ${f}`)
    assert.ok(!f.startsWith('components/builder/voice-call/'), `must not touch voice-call ${f}`)
    assert.ok(!f.startsWith('lib/studio-voice-call'), `must not touch #686 ${f}`)
    assert.ok(f !== 'hooks/use-studio-voice-call.ts', `must not touch #686 ${f}`)
    assert.ok(f !== 'lib/studio-my-companions.ts', `must not touch F-owned ${f}`)
    assert.ok(f !== 'prisma/schema.prisma' && f !== 'package.json' && f !== 'pnpm-lock.yaml', `must not touch protected ${f}`)
  }
})

// ============================================================================
// 6. 14 deliberate mutants (all must be caught!)
// ============================================================================
const libSrc = read(LIB_REL)
const sectionSrc = read(SECTION_REL)
const pageSrc = read(COMPANIONS_PAGE_REL)

const mutateOnce = (src, from, to, name) => {
  assert.equal(src.split(from).length - 1, 1, `mutant anchor (${name}) must appear once`)
  return src.replace(from, to)
}

const MUTANTS = [
  ['M1: flag accepts "1"', () => runLibSuite(mutateOnce(libSrc, "return raw === 'true'", "return raw === 'true' || raw === '1'", 'M1'))],
  ['M2: flag defaults ON', () => runLibSuite(mutateOnce(libSrc, "process.env.NEXT_PUBLIC_STUDIO_PROFILE_COMPANIONS_ENABLED === 'true'", 'true', 'M2'))],
  ['M3: primary fallback drops Felix (allows 0 primary)', () => runLibSuite(mutateOnce(libSrc, ': DEFAULT_PRIMARY_COMPANION_ID', ": 'nonexistent'", 'M3'))],
  ['M4: primary card not placed first in DOM order', () => runLibSuite(mutateOnce(libSrc, '...all.filter((card) => card.id === primaryId),\n    ...all.filter((card) => card.id !== primaryId),', '...all,', 'M4'))],
  ['M5: allows two primary cards', () => runLibSuite(mutateOnce(libSrc, 'isPrimary: card.id === primaryId,', "isPrimary: card.id === primaryId || card.id === 'bob',", 'M5'))],
  ['M6: enables Boy presenter type without child voice', () => runLibSuite(mutateOnce(libSrc, "{ id: 'boy', label: 'Boy', enabled: false, defaultVoiceId: null },", "{ id: 'boy', label: 'Boy', enabled: true, defaultVoiceId: 'andrew' },", 'M6'))],
  ['M7: preview uses live /api/narration/speak instead of pre-rendered sample', () => runLibSuite(mutateOnce(libSrc, 'return `/api/narration/voice/sample/${encodeURIComponent(safeVoice)}`', 'return `/api/narration/speak?voice=${encodeURIComponent(safeVoice)}`', 'M7'))],
  ['M8: preview duration exceeds 4000ms cap', () => runLibSuite(mutateOnce(libSrc, 'export const PROFILE_PREVIEW_MAX_MS = 4000', 'export const PROFILE_PREVIEW_MAX_MS = 8000', 'M8'))],
  ['M9: allows stock companion to save presenter profile', () => runLibSuite(mutateOnce(libSrc, 'if (!isUserCompanionId(companionId)) {', 'if (!isValidCompanionId(companionId)) {', 'M9'))],
  ['M10: UI ignores flag OFF and renders section', () => runUiSuite({ [SECTION_REL]: mutateOnce(sectionSrc, 'if (!STUDIO_PROFILE_COMPANIONS_ENABLED) return null', 'if (false) return null', 'M10') })],
  ['M11: UI drops account-switch privacy guard (leaks prior user companion)', () => runUiSuite({ [SECTION_REL]: mutateOnce(sectionSrc, 'sessionToken !== null && accountState?.session === sessionToken\n      ? accountState.ownedCompanions\n      : []', 'accountState ? accountState.ownedCompanions : []', 'M11') })],
  ['M12: UI shows Make primary button on primary card too', () => runUiSuite({ [SECTION_REL]: mutateOnce(sectionSrc, '{!card.isPrimary && (', '{true && (', 'M12') })],
  ['M13: /studio/companions redirect dropped when flag ON', () => runRedirectSuite({ [COMPANIONS_PAGE_REL]: mutateOnce(pageSrc, 'if (STUDIO_PROFILE_COMPANIONS_ENABLED) redirect("/settings/profile#companions") // PROFILE-COMPANIONS', '// redirect removed', 'M13') })],
  ['M14: AV-G9.1 violation — leaks "pose" or "thumbnail" in UI copy', () => runHygieneSuite(libSrc, mutateOnce(sectionSrc, 'Choose one primary companion used as your default in calls and presentations.', 'Choose one primary companion thumbnail and pose set.', 'M14'))],
]

for (const [name, fn] of MUTANTS) {
  await check(`6. MUTANT caught: ${name}`, async () => {
    let caught = false
    try {
      await fn()
    } catch {
      caught = true
    }
    assert.ok(caught, `mutant "${name}" survived!`)
  })
}

console.log(`\nProfile companions (COMP-2) proof: ${passed} passed, ${failed} failed (${MUTANTS.length}/${MUTANTS.length} mutants)`)
if (failed > 0) process.exit(1)
