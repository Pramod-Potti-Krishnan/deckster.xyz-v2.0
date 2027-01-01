// Piece 046 · Use only the chosen theme's brand (E07-5 / E07-15).
// Offline Studio proof (plain Node + TypeScript transpile + vm; zero Chrome, zero next build, zero live sockets).
//
// Proves:
//   1. lib/theme-builder.ts: BuildThemeSelection.profile_id validation, normalization, clearing, and fingerprinting.
//   2. profileIsolation: saving two profiles A (Standard, logo A) and B (distinct logo B) through the real brand route,
//      checking B's preview (getBrandKit + BrandKitSavedDetails) & stubbed build payload via real ChatInput while A is
//      Standard, verifying clearing B never restores A, verifying preset/custom palette/delete/clear drops profile_id,
//      and verifying Piece 118 drop refusal remains intact.
//   3. brandSigned: real app/api/themes/[id]/brand/route.ts mirroring sibling app/api/themes/[id]/route.ts —
//      resolveDirectorUserId + directorRestSignHeaders on GET and PUT with exact encoded path, directorEmailFallbackRead
//      on GET miss ONLY (never on PUT writes), fail-closed without DB verification, and strict switch-OFF parity.
//   4. Negative-control mutants (8/8 caught RED).
//   5. Exact-once strip helper (scripts/studio-046-brand-owner-strip.mjs) restores e3b918cf byte-for-byte with
//      idempotency, commutativity, drift traps, and duplicate traps.

import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const nodeRequire = createRequire(path.join(repoRoot, 'package.json'))
const ts = nodeRequire('typescript')
const React = nodeRequire('react')
const jsxRuntime = nodeRequire('react/jsx-runtime')
const { renderToStaticMarkup } = nodeRequire('react-dom/server')

const THEME_BUILDER = 'lib/theme-builder.ts'
const CHAT_INPUT = 'components/builder/chat-input.tsx'
const BRAND_ROUTE = 'app/api/themes/[id]/brand/route.ts'
const BRAND_HOOK = 'hooks/use-brand-kit.ts'
const BRAND_PANEL = 'components/studio-libraries/brand-kit-panel.tsx'

const LOGO_A = 'https://cdn.example.test/brand/alpha-logo-046.png'
const LOGO_B = 'https://cdn.example.test/brand/beta-logo-046.png'
const BRAND_A = { logo_url: LOGO_A, placement: 'top_right', footer: 'Alpha Standard Corp', confidentiality: 'Alpha Secret' }
const BRAND_B = { logo_url: LOGO_B, placement: 'top_right', footer: 'Beta Chosen LLC', confidentiality: 'Beta Private' }
const PROFILE_A = {
  id: 'prof-046-alpha',
  name: 'Alpha Standard',
  is_standard: true,
  theme_payload: { mode: 'preset', preset_id: 'corporate_light' },
}
const PROFILE_B = {
  id: 'prof-046-beta',
  name: 'Beta Choice',
  is_standard: false,
  theme_payload: { mode: 'preset', preset_id: 'modern_blue' },
}

const NOT_TRUE = [undefined, '', '   ', 'false', 'FALSE', 'False', '0', '1', 'yes', 'True', 'TRUE', ' true', 'true ']
const readRaw = rel => fs.readFileSync(path.join(repoRoot, rel), 'utf8')
const cleanGitEnv = () =>
  Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')))
const git = (...args) =>
  execFileSync('git', ['-C', repoRoot, ...args], {
    encoding: 'utf8',
    env: cleanGitEnv(),
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'ignore'],
  })

function compile(source, fileName) {
  return ts.transpileModule(source, {
    fileName,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  }).outputText
}

function resolveLocal(spec, fromRel) {
  const raw = spec.startsWith('@/')
    ? spec.slice(2)
    : spec.startsWith('.')
      ? path.posix.normalize(path.posix.join(path.posix.dirname(fromRel), spec))
      : null
  if (raw === null) return null
  if (raw.endsWith('.css')) return '__css__'
  for (const ext of ['', '.ts', '.tsx', '/index.ts', '/index.tsx']) {
    const candidate = raw + ext
    if (fs.existsSync(path.join(repoRoot, candidate)) && fs.statSync(path.join(repoRoot, candidate)).isFile()) {
      return candidate
    }
  }
  throw new Error(`Cannot resolve ${spec} from ${fromRel}`)
}

function createTsLoader({ env = {}, stubs = {}, overrides = {}, globals = {}, reactImpl = React } = {}) {
  const cache = new Map()
  const processObj = { env: { ...env } }
  function load(rel) {
    if (cache.has(rel)) return cache.get(rel).exports
    const mod = { exports: {} }
    cache.set(rel, mod)
    const src = Object.prototype.hasOwnProperty.call(overrides, rel) ? overrides[rel] : readRaw(rel)
    const code = compile(src, rel)
    const req = spec => {
      if (spec === 'react') return reactImpl
      if (spec === 'react/jsx-runtime') return jsxRuntime
      if (Object.prototype.hasOwnProperty.call(stubs, spec)) return stubs[spec]
      if (spec === 'crypto' || spec.startsWith('node:')) return nodeRequire(spec)
      const local = resolveLocal(spec, rel)
      if (local === '__css__') return {}
      if (local !== null) {
        if (Object.prototype.hasOwnProperty.call(stubs, local)) return stubs[local]
        return load(local)
      }
      throw new Error(`Unexpected external import ${spec} in ${rel}`)
    }
    const sandbox = {
      module: mod,
      exports: mod.exports,
      require: req,
      process: processObj,
      Buffer,
      URL,
      URLSearchParams,
      AbortController,
      AbortSignal,
      Response,
      Headers,
      console,
      Date,
      JSON,
      Math,
      setTimeout,
      clearTimeout,
      ...globals,
    }
    const keys = Object.keys(sandbox)
    const vals = keys.map(k => sandbox[k])
    const fn = vm.runInThisContext(`(function (${keys.join(', ')}) {${code}\n})`, { filename: rel })
    fn(...vals)
    return mod.exports
  }
  return { load, env: processObj.env }
}

function verifyRestEntitlement(header, { secret, expectedSub, expectedMethod, expectedPath }) {
  assert.equal(typeof header, 'string', 'X-Deckster-Entitlement header must be present')
  const parts = header.split('.')
  assert.equal(parts.length, 2, 'header has payload.sig')
  const [payloadB64, sig] = parts
  const wantSig = crypto
    .createHmac('sha256', secret)
    .update(`deckster-rest-v1.${payloadB64}`)
    .digest('base64url')
  assert.equal(sig, wantSig, 'HMAC-SHA256 signature valid')
  const claims = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'))
  assert.equal(claims.v, 1)
  assert.equal(claims.typ, 'rest')
  assert.equal('sid' in claims, false, 'no sid in rest entitlement')
  assert.equal(claims.sub, expectedSub, `sub matches ${expectedSub}`)
  assert.equal(claims.m, expectedMethod, `method matches ${expectedMethod}`)
  assert.equal(claims.exp - claims.iat, 120)
  if (expectedPath !== undefined) {
    assert.equal(claims.path, expectedPath, `path claim binds exact encoded path ${expectedPath}`)
  }
  return claims
}

// =============================================================================
// Brand route harness (real app/api/themes/[id]/brand/route.ts)
// =============================================================================

function makeBrandRouteHarness({
  env = {},
  session = null,
  dbRows = new Map(),
  approved = true,
  directorFetch,
  overrides = {},
} = {}) {
  const secret = env.DIRECTOR_WS_AUTH_SECRET ?? crypto.randomBytes(24).toString('hex')
  const fullEnv = {
    DIRECTOR_API_URL: 'https://director.test',
    DIRECTOR_WS_AUTH_SECRET: secret,
    ...env,
  }
  const state = {
    session,
    dbRows: new Map(dbRows),
    dbReads: 0,
    sessionReads: 0,
    fetches: [],
    warns: [],
  }
  class FakeNextResponse {
    constructor(body, init = {}) {
      this.body = body
      this.status = init.status ?? 200
      this.headers = init.headers ?? {}
    }
    async json() {
      return typeof this.body === 'string' ? JSON.parse(this.body) : this.body
    }
    static json(body, init) {
      return new FakeNextResponse(body, init)
    }
  }
  const makeResponse = (status, body) => {
    const serialized = JSON.stringify(body)
    let consumed = false
    const readOnce = () => {
      if (consumed) throw new TypeError('Body has already been used')
      consumed = true
      return serialized
    }
    const r = {
      ok: status >= 200 && status < 300,
      status,
      headers: { get: () => 'application/json' },
      json: async () => JSON.parse(readOnce()),
      text: async () => readOnce(),
      clone: () => makeResponse(status, body),
    }
    return r
  }

  const StudioThemeMenuStub = function StudioThemeMenu(props) {
    return jsxRuntime.jsx('div', { 'data-studio-theme-menu': 'true', __props: props })
  }
  const stubs = {
    'next/server': { NextResponse: FakeNextResponse, NextRequest: class {} },
    'next-auth': {
      getServerSession: async () => {
        state.sessionReads += 1
        return state.session
      },
    },
    '@/lib/auth-options': { authOptions: {} },
    '@/lib/api-hardening': {
      requireApprovedUser: async () =>
        approved ? null : FakeNextResponse.json({ error: 'account_pending_approval' }, { status: 403 }),
    },
    '@/lib/prisma': {
      prisma: {
        user: {
          findUnique: async ({ where }) => {
            state.dbReads += 1
            const key = where.id ? `id:${where.id}` : `email:${where.email}`
            if (!state.dbRows.has(key)) return null
            return { id: state.dbRows.get(key) }
          },
        },
      },
    },
    '@/lib/firm-logo': {
      isFirmLogoUploadServerEnabled: () => false,
      isAllowedFirmLogoUrl: () => true,
    },
  }
  const { load } = createTsLoader({
    env: fullEnv,
    stubs,
    overrides,
    globals: {
      console: { ...console, warn: (...a) => state.warns.push(a.join(' ')), error: () => {} },
      fetch: async (url, init = {}) => {
        const call = { url: String(url), method: init.method || 'GET', headers: { ...(init.headers || {}) }, body: init.body }
        state.fetches.push(call)
        const ans = await directorFetch(call, state.fetches.length)
        return makeResponse(ans.status, ans.body)
      },
    },
  })
  const route = load(BRAND_ROUTE)
  const makeReq = (url, bodyObj, extraHeaders = {}) => ({
    url,
    nextUrl: new URL(url),
    headers: new Map(Object.entries(extraHeaders)),
    text: async () => (bodyObj === undefined ? '' : JSON.stringify(bodyObj)),
  })
  return {
    secret,
    state,
    get: (id, extraUrl = '', extraHeaders = {}) =>
      route.GET(
        makeReq(`https://studio.test/api/themes/${encodeURIComponent(id)}/brand${extraUrl}`, undefined, extraHeaders),
        { params: Promise.resolve({ id }) },
      ),
    put: (id, bodyObj, query = '', extraHeaders = {}) =>
      route.PUT(
        makeReq(`https://studio.test/api/themes/${encodeURIComponent(id)}/brand${query}`, bodyObj, extraHeaders),
        { params: Promise.resolve({ id }) },
      ),
  }
}

// =============================================================================
// ChatInput hook runner (real components/builder/chat-input.tsx)
// =============================================================================

function mountRealChatInput({
  env = {},
  initialBuildTheme = { mode: 'auto' },
  savedThemes = [PROFILE_A, PROFILE_B],
  overrides = {},
} = {}) {
  const slots = []
  let cursor = 0
  let currentBuildTheme = initialBuildTheme
  let currentActiveProfile = null
  const buildThemeChanges = []
  const activeProfileChanges = []
  const saveThemeCalls = []
  const deleteThemeCalls = []
  const dropForwarded = []
  let sessionRequests = 0

  const fakeReact = {
    ...React,
    useState(init) {
      const idx = cursor++
      if (!(idx in slots)) slots[idx] = { value: typeof init === 'function' ? init() : init }
      return [
        slots[idx].value,
        next => {
          slots[idx].value = typeof next === 'function' ? next(slots[idx].value) : next
        },
      ]
    },
    useRef(init) {
      const idx = cursor++
      if (!(idx in slots)) slots[idx] = { current: init }
      return slots[idx]
    },
    useMemo(fn, deps) {
      const idx = cursor++
      const prev = slots[idx]
      if (!prev || !deps || deps.some((d, i) => !Object.is(d, prev.deps[i]))) {
        slots[idx] = { value: fn(), deps }
      }
      return slots[idx].value
    },
    useCallback(fn, deps) {
      return fakeReact.useMemo(() => fn, deps)
    },
    useEffect() {},
    useLayoutEffect() {},
    useId: () => 'id-046',
  }

  const lucideProxy = new Proxy(
    {},
    {
      get(_, name) {
        if (name === '__esModule') return true
        return function IconStub(props) {
          return jsxRuntime.jsx('svg', { 'data-icon': String(name), ...props })
        }
      },
    },
  )

  const themeProfilesState = {
    themes: savedThemes.slice(),
    standardTheme: savedThemes.find(t => t.is_standard) || null,
  }

  const StudioThemeMenuStub = function StudioThemeMenu(props) {
    return jsxRuntime.jsx('div', { 'data-studio-theme-menu': 'true', __props: props })
  }
  const stubs = {
    'lucide-react': lucideProxy,
    'react-dom': { createPortal: el => el },
    '@/lib/utils': { cn: (...a) => a.filter(Boolean).join(' ') },
    '@/lib/config': {
      getThemeBuilderUrl: () => 'https://tb.test',
      features: { enableFileUploads: true },
    },
    '@/lib/service-url': { ServiceUrlConfigError: class extends Error {} },
    '@/components/ui/button': {
      Button: ({ children, ...p }) => jsxRuntime.jsx('button', { ...p, children }),
    },
    '@/components/ui/textarea': {
      Textarea: p => jsxRuntime.jsx('textarea', p),
    },
    '@/components/ui/dropdown-menu': {
      DropdownMenu: ({ children }) => jsxRuntime.jsx('div', { children }),
      DropdownMenuTrigger: ({ children }) => jsxRuntime.jsx('div', { children }),
      DropdownMenuContent: ({ children }) => jsxRuntime.jsx('div', { children }),
      DropdownMenuItem: ({ children, onSelect, onClick, ...p }) =>
        jsxRuntime.jsx('button', { ...p, onClick: onSelect || onClick, children }),
      DropdownMenuSeparator: () => jsxRuntime.jsx('hr', {}),
    },
    '@/components/ui/dialog': {
      Dialog: ({ children }) => jsxRuntime.jsx('div', { children }),
      DialogContent: ({ children }) => jsxRuntime.jsx('div', { children }),
      DialogDescription: ({ children }) => jsxRuntime.jsx('div', { children }),
      DialogFooter: ({ children }) => jsxRuntime.jsx('div', { children }),
      DialogHeader: ({ children }) => jsxRuntime.jsx('div', { children }),
      DialogTitle: ({ children }) => jsxRuntime.jsx('div', { children }),
    },
    '@/components/ui/tooltip': {
      Tooltip: ({ children }) => jsxRuntime.jsx('div', { children }),
      TooltipContent: ({ children }) => jsxRuntime.jsx('div', { children }),
      TooltipProvider: ({ children }) => jsxRuntime.jsx('div', { children }),
      TooltipTrigger: ({ children }) => jsxRuntime.jsx('div', { children }),
    },
    '@/hooks/use-theme-profiles': {
      useThemeProfiles: () => ({
        loading: false,
        error: null,
        listThemes: async () => ({
          themes: themeProfilesState.themes.slice(),
          count: themeProfilesState.themes.length,
        }),
        saveTheme: async input => {
          saveThemeCalls.push(input)
          const created = {
            id: `prof-saved-${saveThemeCalls.length}`,
            name: input.name,
            is_standard: Boolean(input.setStandard),
            theme_payload: input.theme,
          }
          themeProfilesState.themes = [...themeProfilesState.themes, created]
          return created
        },
        setStandardTheme: async () => null,
        clearStandardTheme: async () => true,
        deleteTheme: async id => {
          deleteThemeCalls.push(id)
          themeProfilesState.themes = themeProfilesState.themes.filter(t => t.id !== id)
          return true
        },
      }),
    },
    '@/hooks/use-studio-speech-to-text': {
      useStudioSpeechToText: () => ({
        supported: false,
        listening: false,
        error: null,
        toggle: () => {},
        stop: () => {},
      }),
    },
    '@/components/file-chip': { FileChip: () => null },
    '@/components/ui/switch': { Switch: () => null },
    '@/components/builder/chat/mention-popover': { SlideMentionPopover: () => null },
    '@/components/builder/chat/studio-chat-clean': { StudioChatCleanSendSide: () => null },
    '@/components/builder/chat/studio-chat-commands': {
      useStudioChatCommands: () => ({ menu: null, onKeyDown: () => false, tryRun: () => false }),
    },
    'components/builder/template-picker.tsx': { TemplatePicker: () => null },
    'components/builder/studio-composer-hint.tsx': {
      StudioComposerHint: ({ children }) => jsxRuntime.jsx('div', { children }),
    },
    'components/builder/studio-theme-menu.tsx': {
      StudioThemeMenu: StudioThemeMenuStub,
    },
    'components/builder/voice-call/voice-call-buttons.tsx': { VoiceCallButtons: () => null },
    'components/builder/gdrive-composer.tsx': { GdriveAttachMenu: () => null, GdriveChipsBar: () => null },
    'components/builder/chat-v2/studio-chat-v2-box.tsx': {
      StudioChatV2Box: props => jsxRuntime.jsx('div', { 'data-v2-box': 'true', __props: props }),
    },
    'components/builder/chat-v2/studio-chat-v2-template.tsx': {
      ChatV2TemplateBody: () => null,
      chatV2TemplateContentProps: () => ({}),
    },
    'next/dynamic': () => () => null,
    '@/hooks/use-templates': {
      isTemplateGenerationReady: () => true,
      templateGenerationUnavailableReason: () => null,
    },
    '@/lib/studio-chat-parity': {
      CHAT_PARITY_THEME_LIBRARY_EVENT: 'chat-parity-theme-library',
      STUDIO_CHAT_PARITY_THEMES_ENABLED: false,
    },
    '@/lib/studio-chat-clean': { STUDIO_CHAT_CLEAN_ENABLED: false, CHAT_CLEAN_TEXTAREA_MIN_HEIGHT: 40 },
    '@/lib/studio-voice-call-ui': { callEndFocusGoesToComposer: () => false },
    '@/lib/studio-knowledge-search': { STUDIO_KNOWLEDGE_SEARCH_ON: false },
    '@/lib/studio-chat-v2': {
      STUDIO_CHAT_V2_ENABLED: false,
      CHAT_V2_WORDS: { stop: 'Stop', stopTemplate: 'Stop template' },
      chatV2ThemeColor: () => '#0047ab',
      studioChatV2On: () => false,
    },
    '@/lib/mdc-mentions': { filterMentionSlides: () => [], mentionToken: () => '' },
    '@/lib/mdc-flags': { CHAT_MENTIONS: false },
    '@/lib/studio-composer-popups': {
      keepPopupOpenForDropdownList: () => {},
      nextComposerPopup: (_cur, next) => next,
    },
    '@/lib/studio-shell': { isStudioShell: () => env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' },
    '@/lib/studio-theme-canon': {
      isThemePickerCanonEnabled: () => false,
      offeredShippedThemeIds: () => ['corporate_light', 'modern_blue', 'vibrant'],
    },
  }

  const { load } = createTsLoader({ env, stubs, overrides, reactImpl: fakeReact })
  const { ChatInput } = load(CHAT_INPUT)

  function render(propsOverride = {}) {
    cursor = 0
    return ChatInput({
      inputMessage: '',
      onInputChange: () => {},
      onSendMessage: () => {},
      isConnected: true,
      isLoadingSession: false,
      uploadedFiles: [],
      onRemoveFile: () => {},
      onFilesSelected: files => dropForwarded.push(files),
      onRequestSession: async () => {
        sessionRequests += 1
        return 'sess-046'
      },
      actionRequest: null,
      onActionClick: () => {},
      webSearchEnabled: false,
      onWebSearchToggle: () => {},
      extendedGeneration: false,
      onExtendedGenerationToggle: () => {},
      user: { id: 'cm-user-046', email: 'owner@example.test' },
      buildTheme: currentBuildTheme,
      onBuildThemeChange: next => {
        currentBuildTheme = next
        buildThemeChanges.push(next)
      },
      activeBuildThemeProfile: currentActiveProfile,
      onActiveBuildThemeProfileChange: prof => {
        currentActiveProfile = prof
        activeProfileChanges.push(prof)
      },
      ...propsOverride,
    })
  }

  function findAll(node, pred, acc = []) {
    if (!node || typeof node !== 'object') return acc
    if (Array.isArray(node)) {
      for (const n of node) findAll(n, pred, acc)
      return acc
    }
    if (pred(node)) acc.push(node)
    if (node.props?.children) findAll(node.props.children, pred, acc)
    return acc
  }

  return {
    render,
    findAll,
    getBuildTheme: () => currentBuildTheme,
    setBuildTheme: t => {
      currentBuildTheme = t
    },
    buildThemeChanges,
    activeProfileChanges,
    saveThemeCalls,
    deleteThemeCalls,
    dropForwarded,
    getSessionRequests: () => sessionRequests,
    themeProfilesState,
    StudioThemeMenuStub,
  }
}

// =============================================================================
// Core proof checks (reused by negative-control mutants)
// =============================================================================

async function checkThemeBuilderCore(overrides = {}) {
  const { load } = createTsLoader({ overrides })
  const tb = load(THEME_BUILDER)

  // normalizeThemeProfileId
  assert.equal(tb.normalizeThemeProfileId('  prof-046-beta  '), 'prof-046-beta')
  for (const bad of [null, undefined, '', '   ', 42, 'a'.repeat(129), '../escape', 'a/b', 'a\\b', 'a b', 'a\nb', 'a\u0000b']) {
    assert.equal(tb.normalizeThemeProfileId(bad), undefined, `reject invalid profile_id ${JSON.stringify(bad)}`)
  }

  // withThemeProfileId & clearThemeProfileId
  const attached = tb.withThemeProfileId({ mode: 'preset', preset_id: 'modern_blue' }, 'prof-046-beta')
  assert.deepEqual(attached, { mode: 'preset', preset_id: 'modern_blue', profile_id: 'prof-046-beta' })
  assert.equal('profile_id' in tb.withThemeProfileId({ mode: 'auto' }, 'prof-046-beta'), false, 'auto never retains profile_id')
  assert.equal('profile_id' in tb.withThemeProfileId({ mode: 'preset', preset_id: 'modern_blue' }, '../bad'), false)

  const cleared = tb.clearThemeProfileId(attached)
  assert.deepEqual(cleared, { mode: 'preset', preset_id: 'modern_blue' })
  assert.equal('profile_id' in cleared, false)
  assert.equal(tb.clearThemeProfileId(cleared), cleared, 'clearThemeProfileId returns same ref when absent')

  // normalizeThemePanelSelection retains valid profile_id, drops invalid/auto, preserves absence
  const normValid = tb.normalizeThemePanelSelection({ mode: 'preset', preset_id: 'modern_blue', profile_id: 'prof-046-beta' })
  assert.equal(normValid.profile_id, 'prof-046-beta')
  const normCustom = tb.normalizeThemePanelSelection({ mode: 'custom', primary_hex: '#112233', profile_id: 'prof-046-beta' })
  assert.equal(normCustom.profile_id, 'prof-046-beta')
  const normAuto = tb.normalizeThemePanelSelection({ mode: 'auto', profile_id: 'prof-046-beta' })
  assert.equal('profile_id' in normAuto, false, 'normalizeThemePanelSelection drops profile_id on auto')
  const normBad = tb.normalizeThemePanelSelection({ mode: 'preset', preset_id: 'modern_blue', profile_id: '../bad' })
  assert.equal('profile_id' in normBad, false)
  const normPlain = tb.normalizeThemePanelSelection({ mode: 'preset', preset_id: 'modern_blue' })
  assert.equal('profile_id' in normPlain, false)

  // selectCanonicalThemePreset clears profile_id when picking another preset
  const switched = tb.selectCanonicalThemePreset(attached, 'vibrant')
  assert.equal(switched.preset_id, 'vibrant')
  assert.equal('profile_id' in switched, false, 'selectCanonicalThemePreset clears profile_id')

  // themeSelectionFingerprint distinguishes two profiles sharing identical palette
  const fpA = tb.themeSelectionFingerprint({ mode: 'preset', preset_id: 'modern_blue', profile_id: 'prof-a' })
  const fpB = tb.themeSelectionFingerprint({ mode: 'preset', preset_id: 'modern_blue', profile_id: 'prof-b' })
  assert.notEqual(fpA, fpB, 'distinct profile_ids produce distinct fingerprints')
}

async function checkProfileIsolation(overrides = {}) {
  // Backing Director brand store with Profile A (Standard, logo A) and Profile B (logo B)
  const directorBrands = new Map()
  const dbRows = new Map([['id:cm-user-046', 'cm-user-046'], ['email:owner@example.test', 'cm-user-046']])
  const routeHarness = makeBrandRouteHarness({
    env: {
      NEXT_PUBLIC_STUDIO_BRAND_KIT: 'true',
      STUDIO_DIRECTOR_REST_SIGN_ALL_ENABLED: 'true',
    },
    session: { user: { id: 'cm-user-046', email: 'owner@example.test' } },
    dbRows,
    overrides,
    directorFetch: async call => {
      const m = call.url.match(/\/api\/users\/([^/]+)\/themes\/([^/]+)\/brand$/)
      assert.ok(m, `expected Director brand URL, got ${call.url}`)
      const uid = decodeURIComponent(m[1])
      const tid = decodeURIComponent(m[2])
      const key = `${uid}:${tid}`
      if (call.method === 'PUT') {
        const parsed = JSON.parse(call.body)
        const stored = Object.keys(parsed).length === 0 ? null : parsed
        directorBrands.set(key, stored)
        return { status: 200, body: { id: tid, brand: stored } }
      }
      if (!directorBrands.has(key)) return { status: 404, body: { detail: 'theme not found' } }
      return { status: 200, body: { id: tid, brand: directorBrands.get(key) } }
    },
  })

  // 1. Save two profiles A (Standard, dummy logo A) & B (distinct dummy logo B) through the REAL brand route
  const putA = await routeHarness.put(PROFILE_A.id, BRAND_A)
  assert.equal(putA.status, 200)
  assert.deepEqual(await putA.json(), { id: PROFILE_A.id, brand: BRAND_A })

  const putB = await routeHarness.put(PROFILE_B.id, BRAND_B)
  assert.equal(putB.status, 200)
  assert.deepEqual(await putB.json(), { id: PROFILE_B.id, brand: BRAND_B })

  // 2. Preview B via REAL hooks/use-brand-kit.ts (getBrandKit) -> REAL brand route -> BrandKitSavedDetails
  const { load: loadHook } = createTsLoader({
    env: { NEXT_PUBLIC_STUDIO_BRAND_KIT: 'true' },
    overrides,
    globals: {
      fetch: async url => {
        const m = String(url).match(/^\/api\/themes\/([^/]+)\/brand$/)
        assert.ok(m)
        const res = await routeHarness.get(decodeURIComponent(m[1]))
        return { ok: res.status === 200, status: res.status, json: () => res.json() }
      },
    },
  })
  const brandHook = loadHook(BRAND_HOOK)
  const previewB = await brandHook.getBrandKit(PROFILE_B.id)
  assert.equal(previewB.ok, true)
  assert.equal(previewB.value?.logo_url, LOGO_B, 'B preview gets dummy logo B')
  assert.equal(previewB.value?.footer, 'Beta Chosen LLC')
  assert.notEqual(previewB.value?.logo_url, LOGO_A, 'B preview never gets Standard A logo')

  // Render BrandKitSavedDetails with B's brand record using a deterministic synchronous hook stub
  const renderSavedDetails = brandValue => {
    const viewState = brandValue && Object.keys(brandValue).length ? { status: 'ok', brand: brandValue } : { status: 'none' }
    const panelReact = {
      ...React,
      useState: () => [viewState, () => {}],
      useEffect: () => {},
    }
    const { load: loadPanel } = createTsLoader({
      env: { NEXT_PUBLIC_STUDIO_BRAND_KIT: 'true' },
      reactImpl: panelReact,
      overrides,
      stubs: {
        '@/hooks/use-brand-kit': { extractBrand: async () => ({ ok: false }), getBrandKit: async () => ({ ok: true, value: brandValue }), saveBrandKit: async () => ({ ok: true, value: brandValue }) },
        '@/lib/theme-fonts': { THEME_FONT_SELECTION_ENABLED: false },
        '@/lib/studio-theme-dark-toggle': { customEntryPaletteMode: () => 'light', themeDarkModeEnabled: () => false },
        '@/lib/firm-logo': { isAllowedFirmLogoUrl: () => true, isFirmLogoUploadClientEnabled: () => false },
        './library-controls': { LibraryNotice: ({ children }) => jsxRuntime.jsx('div', { children }) },
        './theme-preview': { themePreviewPalette: () => ({ bg: '#fff', fg: '#000', primary: '#0047ab', accent: '#d62828', surface: '#f5f5f5', border: '#ddd' }) },
      },
    })
    const { BrandKitSavedDetails } = loadPanel(BRAND_PANEL)
    return renderToStaticMarkup(jsxRuntime.jsx(BrandKitSavedDetails, { themeId: PROFILE_B.id, isStandard: false }))
  }
  const htmlB = renderSavedDetails(previewB.value)
  assert.ok(htmlB.includes(LOGO_B), 'BrandKitSavedDetails renders B dummy logo')
  assert.ok(htmlB.includes('Beta Chosen LLC'), 'BrandKitSavedDetails renders B footer')
  assert.equal(htmlB.includes(LOGO_A), false, 'BrandKitSavedDetails never renders Standard A logo')

  // 3. Mount REAL ChatInput (Studio V4 shell) and verify profile_id flows into stubbed build payload & clears cleanly
  const ci = mountRealChatInput({
    env: { NEXT_PUBLIC_STUDIO_V4_SHELL: 'true', NEXT_PUBLIC_STUDIO_UPLOAD_FORMATS_NARROW: 'true' },
    initialBuildTheme: { mode: 'auto' },
    savedThemes: [PROFILE_A, PROFILE_B],
    overrides,
  })
  const getMenuProps = () => {
    const t = ci.render({ user: { id: 'cm-user-046', email: 'owner@example.test' } })
    const node = ci.findAll(t, n => n.type === ci.StudioThemeMenuStub)[0]
    assert.ok(node, 'StudioThemeMenu mounted inside ChatInput')
    return { tree: t, menu: node.props }
  }

  // Load saved themes [A, B] via StudioThemeMenu's real refresh handler
  await getMenuProps().menu.onRefresh()

  // Choose Profile B -> emits profile.id alongside theme_payload
  getMenuProps().menu.onSaved(PROFILE_B.id)
  const afterSelectB = ci.getBuildTheme()
  assert.deepEqual(
    afterSelectB,
    { mode: 'preset', preset_id: 'modern_blue', profile_id: PROFILE_B.id },
    'handleSavedThemeChange attaches profile_id alongside theme_payload',
  )
  // Stubbed WS build payload mirrors app/builder/page.tsx buildSendOptions ({ theme: buildThemeSelection })
  const stubbedBuildPayload = { message: 'Build Q3 update', theme: afterSelectB }
  assert.equal(stubbedBuildPayload.theme.profile_id, PROFILE_B.id)
  assert.equal(stubbedBuildPayload.theme.preset_id, 'modern_blue')

  // Choose a different preset -> clears profile_id
  getMenuProps().menu.onPreset('vibrant')
  const afterPreset = ci.getBuildTheme()
  assert.deepEqual(afterPreset, { mode: 'preset', preset_id: 'vibrant' })
  assert.equal('profile_id' in afterPreset, false, 'choosing another preset clears profile_id')

  // Re-select Profile B, then enter a PARTIAL custom hex -> clears profile_id immediately!
  getMenuProps().menu.onSaved(PROFILE_B.id)
  assert.equal(ci.getBuildTheme().profile_id, PROFILE_B.id)
  getMenuProps().menu.onHex('#123')
  assert.equal('profile_id' in ci.getBuildTheme(), false, 'partial custom hex edit clears profile_id')

  // Re-select Profile B, then enter a VALID custom hex -> custom palette with NO profile_id
  getMenuProps().menu.onSaved(PROFILE_B.id)
  assert.equal(ci.getBuildTheme().profile_id, PROFILE_B.id)
  getMenuProps().menu.onHex('#123456')
  assert.deepEqual(ci.getBuildTheme(), { mode: 'custom', primary_hex: '#123456' })
  assert.equal('profile_id' in ci.getBuildTheme(), false, 'valid custom hex clears profile_id')

  // Re-select Profile B, then select empty saved theme ('') -> clears profile_id
  getMenuProps().menu.onSaved(PROFILE_B.id)
  assert.equal(ci.getBuildTheme().profile_id, PROFILE_B.id)
  getMenuProps().menu.onSaved('')
  assert.equal('profile_id' in ci.getBuildTheme(), false, 'empty saved theme clears profile_id')

  // Re-select Profile B, then clear theme chip -> { mode: 'auto' } (no profile_id)
  getMenuProps().menu.onSaved(PROFILE_B.id)
  assert.equal(ci.getBuildTheme().profile_id, PROFILE_B.id)
  const { tree: chipTree } = getMenuProps()
  const clearChipBtn = ci.findAll(chipTree, n => n.type === 'button' && n.props?.title === 'Clear theme')[0]
  assert.ok(clearChipBtn, 'Clear theme chip button found')
  clearChipBtn.props.onClick()
  assert.deepEqual(ci.getBuildTheme(), { mode: 'auto' })
  assert.equal('profile_id' in ci.getBuildTheme(), false)

  // Save current theme while a saved profile is active: strips profile_id from saved payload, attaches new saved.id
  getMenuProps().menu.onSaved(PROFILE_B.id)
  assert.equal(ci.getBuildTheme().profile_id, PROFILE_B.id)
  getMenuProps().menu.onName('Beta Copy')
  getMenuProps().menu.onSave()
  await new Promise(r => setTimeout(r, 0))
  assert.equal(ci.saveThemeCalls.length, 1)
  assert.equal('profile_id' in ci.saveThemeCalls[0].theme, false, 'saveTheme payload never persists profile_id')
  assert.equal(ci.getBuildTheme().profile_id, 'prof-saved-1', 'saved theme attaches its own profile_id')

  // Deleting active saved theme clears profile_id
  getMenuProps().menu.onDelete('prof-saved-1')
  await new Promise(r => setTimeout(r, 0))
  assert.equal('profile_id' in ci.getBuildTheme(), false, 'deleting active saved theme clears profile_id')

  // 4. Clearing Profile B's brand (?clear=1) while Profile A remains Standard NEVER restores A
  const clearB = await routeHarness.put(PROFILE_B.id, {}, '?clear=1')
  assert.equal(clearB.status, 200)
  assert.deepEqual(await clearB.json(), { id: PROFILE_B.id, brand: null })

  const previewBAfterClear = await brandHook.getBrandKit(PROFILE_B.id)
  assert.equal(previewBAfterClear.ok, true)
  assert.equal(previewBAfterClear.value, null, 'cleared B returns null brand (never restores Standard A)')
  const htmlBAfterClear = renderSavedDetails(previewBAfterClear.value)
  assert.ok(htmlBAfterClear.includes('data-brand-saved="none"'), 'cleared B preview renders empty none state')
  assert.equal(htmlBAfterClear.includes(LOGO_A), false, 'cleared B preview NEVER shows Standard A logo')
  assert.equal(htmlBAfterClear.includes(LOGO_B), false, 'cleared B preview no longer shows cleared B logo')

  // Confirm Profile A is still Standard with LOGO_A intact
  const previewA = await brandHook.getBrandKit(PROFILE_A.id)
  assert.equal(previewA.ok, true)
  assert.equal(previewA.value?.logo_url, LOGO_A)

  // 5. Piece 118 drop refusal still intact in ChatInput (dropping .doc shows refusal and requests 0 sessions)
  const { tree: dropTree } = getMenuProps()
  const dropZone = ci.findAll(dropTree, n => typeof n.props?.onDrop === 'function')[0]
  assert.ok(dropZone, 'Drop zone intact in ChatInput')
  dropZone.props.onDrop({
    preventDefault: () => {},
    stopPropagation: () => {},
    dataTransfer: { files: [{ name: 'old-memo.doc', size: 128, type: 'application/msword' }] },
  })
  assert.equal(ci.getSessionRequests(), 0, 'Piece 118 drop refusal still blocks session request for .doc')
  const { tree: afterDropTree } = getMenuProps()
  const refusals = ci.findAll(afterDropTree, n => n.props?.['data-studio-upload-drop-refusal'] === 'true')
  assert.equal(refusals.length, 1, 'Piece 118 drop refusal renders visible status line')
}

async function checkBrandSigned(overrides = {}) {
  const UID = 'cm-user-046'
  const EMAIL = 'owner@example.test'
  const HOSTILE = 'attacker@example.test'
  const SPECIAL_ID = 'theme beta/1'
  const ENCODED_ID = encodeURIComponent(SPECIAL_ID)
  const dbRows = new Map([[`id:${UID}`, UID], [`email:${EMAIL}`, UID], [`email:${HOSTILE}`, 'cm-attacker']])

  // 1. Switch OFF parity: NEXT_PUBLIC_STUDIO_BRAND_KIT OFF -> 404 before session, DB, or fetch
  for (const val of NOT_TRUE) {
    const env = val === undefined ? { STUDIO_DIRECTOR_REST_SIGN_ALL_ENABLED: 'true' } : { NEXT_PUBLIC_STUDIO_BRAND_KIT: val, STUDIO_DIRECTOR_REST_SIGN_ALL_ENABLED: 'true' }
    const h = makeBrandRouteHarness({ env, session: { user: { email: EMAIL } }, dbRows, directorFetch: () => assert.fail('must not fetch when brand kit OFF'), overrides })
    const g = await h.get('prof-b')
    const p = await h.put('prof-b', BRAND_B)
    assert.equal(g.status, 404, `GET 404 when brand kit=${JSON.stringify(val)}`)
    assert.equal(p.status, 404, `PUT 404 when brand kit=${JSON.stringify(val)}`)
    assert.equal(h.state.sessionReads, 0, 'no session read when OFF')
    assert.equal(h.state.dbReads, 0, 'no DB read when OFF')
    assert.equal(h.state.fetches.length, 0, 'no fetch when OFF')
  }

  // 2. STUDIO_DIRECTOR_REST_SIGN_ALL_ENABLED OFF parity: 0 DB reads, 0 fallback on GET 404, legacy signing preserved
  for (const val of NOT_TRUE) {
    const env = val === undefined
      ? { NEXT_PUBLIC_STUDIO_BRAND_KIT: 'true', DECKSTER_REST_ENTITLEMENT_HEADER_ENABLED: 'true' }
      : { NEXT_PUBLIC_STUDIO_BRAND_KIT: 'true', DECKSTER_REST_ENTITLEMENT_HEADER_ENABLED: 'true', STUDIO_DIRECTOR_REST_SIGN_ALL_ENABLED: val }
    const h = makeBrandRouteHarness({
      env,
      session: { user: { email: EMAIL } },
      dbRows,
      directorFetch: () => ({ status: 404, body: { detail: 'not found' } }),
      overrides,
    })
    const g = await h.get('prof-b')
    assert.equal(g.status, 404)
    assert.equal(h.state.dbReads, 0, `SIGN_ALL=${JSON.stringify(val)}: 0 DB reads`)
    assert.equal(h.state.fetches.length, 1, `SIGN_ALL=${JSON.stringify(val)}: 0 email fallback retry`)
    assert.equal(h.state.fetches[0].url, `https://director.test/api/users/${encodeURIComponent(EMAIL)}/themes/prof-b/brand`)
    verifyRestEntitlement(h.state.fetches[0].headers['X-Deckster-Entitlement'], {
      secret: h.secret,
      expectedSub: EMAIL,
      expectedMethod: 'GET',
    })
  }
  {
    const h = makeBrandRouteHarness({
      env: { NEXT_PUBLIC_STUDIO_BRAND_KIT: 'true' },
      session: { user: { email: EMAIL } },
      dbRows,
      directorFetch: () => ({ status: 200, body: { id: 'prof-b', brand: BRAND_B } }),
      overrides,
    })
    const g = await h.get('prof-b')
    assert.equal(g.status, 200)
    assert.equal(h.state.dbReads, 0)
    assert.equal(h.state.fetches[0].headers['X-Deckster-Entitlement'], undefined, 'both signing switches OFF: unsigned legacy call')
  }

  // 3. SIGN_ALL ON: GET hit resolves email-only session to DB user ID & signs exact encoded path (including special chars)
  {
    const h = makeBrandRouteHarness({
      env: { NEXT_PUBLIC_STUDIO_BRAND_KIT: 'true', STUDIO_DIRECTOR_REST_SIGN_ALL_ENABLED: 'true' },
      session: { user: { email: EMAIL } },
      dbRows,
      directorFetch: () => ({ status: 200, body: { id: SPECIAL_ID, brand: BRAND_B } }),
      overrides,
    })
    const res = await h.get(SPECIAL_ID)
    assert.equal(res.status, 200)
    assert.deepEqual(await res.json(), { id: SPECIAL_ID, brand: BRAND_B })
    assert.equal(h.state.fetches.length, 1)
    const expectedPath = `/api/users/${encodeURIComponent(UID)}/themes/${ENCODED_ID}/brand`
    assert.equal(h.state.fetches[0].url, `https://director.test${expectedPath}`)
    verifyRestEntitlement(h.state.fetches[0].headers['X-Deckster-Entitlement'], {
      secret: h.secret,
      expectedSub: UID,
      expectedMethod: 'GET',
      expectedPath,
    })
  }

  // 4. SIGN_ALL ON: GET miss (404) triggers directorEmailFallbackRead ONCE with server session's own email (ignoring hostile client input)
  {
    const h = makeBrandRouteHarness({
      env: { NEXT_PUBLIC_STUDIO_BRAND_KIT: 'true', STUDIO_DIRECTOR_REST_SIGN_ALL_ENABLED: 'true' },
      session: { user: { email: EMAIL } },
      dbRows,
      directorFetch: (_call, n) =>
        n === 1 ? { status: 404, body: { detail: 'not found' } } : { status: 200, body: { id: 'prof-b', brand: BRAND_B } },
      overrides,
    })
    const res = await h.get('prof-b', `?email=${HOSTILE}&user_id=${HOSTILE}`, { 'x-user-email': HOSTILE })
    assert.equal(res.status, 200)
    assert.deepEqual(await res.json(), { id: 'prof-b', brand: BRAND_B })
    assert.equal(h.state.fetches.length, 2, 'GET 404 triggers exactly 1 email fallback read')
    assert.equal(h.state.fetches[0].url, `https://director.test/api/users/${UID}/themes/prof-b/brand`)
    assert.equal(h.state.fetches[1].url, `https://director.test/api/users/${encodeURIComponent(EMAIL)}/themes/prof-b/brand`)
    verifyRestEntitlement(h.state.fetches[1].headers['X-Deckster-Entitlement'], {
      secret: h.secret,
      expectedSub: EMAIL,
      expectedMethod: 'GET',
    })
    assert.equal(JSON.stringify(h.state.fetches).includes(HOSTILE), false, 'hostile client email never used')
  }

  // 5. SIGN_ALL ON: GET miss when session already carries DB id -> NO email fallback (1 call only)
  {
    const h = makeBrandRouteHarness({
      env: { NEXT_PUBLIC_STUDIO_BRAND_KIT: 'true', STUDIO_DIRECTOR_REST_SIGN_ALL_ENABLED: 'true' },
      session: { user: { id: UID, email: EMAIL } },
      dbRows,
      directorFetch: () => ({ status: 404, body: { detail: 'not found' } }),
      overrides,
    })
    const res = await h.get('prof-b')
    assert.equal(res.status, 404)
    assert.equal(h.state.fetches.length, 1, 'session with id: no fallback')
  }

  // 6. SIGN_ALL ON: PUT resolves DB user ID, signs PUT on exact encoded path, and NEVER runs email fallback even on 404!
  {
    const h = makeBrandRouteHarness({
      env: { NEXT_PUBLIC_STUDIO_BRAND_KIT: 'true', STUDIO_DIRECTOR_REST_SIGN_ALL_ENABLED: 'true' },
      session: { user: { email: EMAIL } },
      dbRows,
      directorFetch: () => ({ status: 404, body: { detail: 'not found' } }),
      overrides,
    })
    const res = await h.put(SPECIAL_ID, BRAND_B)
    assert.equal(res.status, 404)
    assert.equal(h.state.fetches.length, 1, 'PUT NEVER runs email fallback on 404')
    const expectedPath = `/api/users/${encodeURIComponent(UID)}/themes/${ENCODED_ID}/brand`
    assert.equal(h.state.fetches[0].url, `https://director.test${expectedPath}`)
    assert.equal(h.state.fetches[0].method, 'PUT')
    verifyRestEntitlement(h.state.fetches[0].headers['X-Deckster-Entitlement'], {
      secret: h.secret,
      expectedSub: UID,
      expectedMethod: 'PUT',
      expectedPath,
    })
  }

  // 7. SIGN_ALL ON: Fail-closed when DB row missing (no signed header emitted)
  {
    const h = makeBrandRouteHarness({
      env: { NEXT_PUBLIC_STUDIO_BRAND_KIT: 'true', STUDIO_DIRECTOR_REST_SIGN_ALL_ENABLED: 'true' },
      session: { user: { email: EMAIL } },
      dbRows: new Map(),
      directorFetch: () => ({ status: 401, body: { detail: 'unauthorized' } }),
      overrides,
    })
    await h.put('prof-b', BRAND_B)
    assert.equal(h.state.fetches.length, 1)
    assert.equal(h.state.fetches[0].headers['X-Deckster-Entitlement'], undefined, 'no signed header when DB row missing')
  }

  // 8. Empty brand record refused without ?clear=1 (0 fetches)
  {
    const h = makeBrandRouteHarness({
      env: { NEXT_PUBLIC_STUDIO_BRAND_KIT: 'true', STUDIO_DIRECTOR_REST_SIGN_ALL_ENABLED: 'true' },
      session: { user: { id: UID, email: EMAIL } },
      dbRows,
      directorFetch: () => assert.fail('must not fetch on clear_refused'),
      overrides,
    })
    const res = await h.put('prof-b', {})
    assert.equal(res.status, 400)
    assert.equal((await res.json()).code, 'clear_refused')
    assert.equal(h.state.fetches.length, 0)
  }
}

// =============================================================================
// Standalone test runner
// =============================================================================

async function run() {
  let passed = 0
  const check = async (name, fn) => {
    await fn()
    passed += 1
    console.log(`PASS [${passed}] ${name}`)
  }

  await check('1. lib/theme-builder.ts: profile_id validation, normalization, clearing & fingerprinting', () =>
    checkThemeBuilderCore(),
  )

  await check('2. profileIsolation: two profiles A (Standard) & B (logo B), B preview & stubbed build payload, clearing B never restores A, preset/custom clears profile_id, 118 drop intact', () =>
    checkProfileIsolation(),
  )

  await check('3. brandSigned: GET/PUT signed headers on exact encoded path, resolveDirectorUserId, GET-miss-only email fallback, fail-closed, switch-OFF parity', () =>
    checkBrandSigned(),
  )

  await check('4. negative-control mutants (8/8 caught RED)', async () => {
    const swap = (text, from, to) => {
      assert.equal(text.split(from).length, 2, `unique swap target: ${from.slice(0, 60)}`)
      return text.replace(from, () => to)
    }
    const mutants = [
      [
        'handleSavedThemeChange omits profile_id',
        checkProfileIsolation,
        { [CHAT_INPUT]: swap(readRaw(CHAT_INPUT), 'const selection = withThemeProfileId(profile.theme_payload, profile.id)', 'const selection = profile.theme_payload') },
      ],
      [
        'handleBrandHexChange keeps profile_id on partial hex',
        checkProfileIsolation,
        {
          [CHAT_INPUT]: swap(
            readRaw(CHAT_INPUT),
            '      : clearThemeProfileId(buildTheme)\n    recordStudioThemeSelection(null, nextSelection, false)',
            '      : buildTheme\n    recordStudioThemeSelection(null, nextSelection, false)',
          ),
        },
      ],
      [
        'normalizeThemePanelSelection drops valid profile_id',
        checkThemeBuilderCore,
        { [THEME_BUILDER]: swap(readRaw(THEME_BUILDER), 'const profileField = profileId !== undefined ? { profile_id: profileId } : {}', 'const profileField = {}') },
      ],
      [
        'normalizeThemePanelSelection keeps profile_id on auto',
        checkThemeBuilderCore,
        { [THEME_BUILDER]: swap(readRaw(THEME_BUILDER), "const profileId = selection.mode === 'auto'\n    ? undefined\n    : normalizeThemeProfileId(selection.profile_id)", 'const profileId = normalizeThemeProfileId(selection.profile_id)') },
      ],
      [
        'brand route omits path from directorRestSignHeaders',
        checkBrandSigned,
        { [BRAND_ROUTE]: swap(readRaw(BRAND_ROUTE), 'return directorRestSignHeaders(userId, method, { path })', 'return directorRestSignHeaders(userId, method)') },
      ],
      [
        'brand route bypasses resolveDirectorUserId',
        checkBrandSigned,
        { [BRAND_ROUTE]: swap(readRaw(BRAND_ROUTE), 'return resolveDirectorUserId(uid)', 'return uid ?? null') },
      ],
      [
        'brand route omits GET-miss email fallback',
        checkBrandSigned,
        { [BRAND_ROUTE]: swap(readRaw(BRAND_ROUTE), 'return await answer(legacy ?? r)', 'return await answer(r)') },
      ],
      [
        'brand route runs email fallback on PUT write',
        checkBrandSigned,
        {
          [BRAND_ROUTE]: swap(
            readRaw(BRAND_ROUTE),
            "    return await answer(r)\n  } catch (error) {\n    return failed(error)\n  }\n}",
            "    const legacy = await directorEmailFallbackRead(r, userId, (uid, headers) => fetch(`${directorBaseUrl()}${directorBrandPath(uid, id)}`, { method: 'PUT', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(checked.record) }), missOnNotFound)\n    return await answer(legacy ?? r)\n  } catch (error) {\n    return failed(error)\n  }\n}",
          ),
        },
      ],
    ]
    for (const [label, fn, overrides] of mutants) {
      let caught = false
      try {
        await fn(overrides)
      } catch (err) {
        assert.equal(err?.code, 'ERR_ASSERTION', `mutant ${label} failed by assertion (got ${err})`)
        caught = true
      }
      assert.ok(caught, `mutant caught: ${label}`)
    }
  })

  await check('5. exact-once strip helper (scripts/studio-046-brand-owner-strip.mjs) restores e3b918cf byte-for-byte', async () => {
    const { PIECE_046_BASE_COMMIT, PIECE_046_STRIP_FILES, undo046BrandOwner } = await import('./studio-046-brand-owner-strip.mjs')
    const { undo118UploadFormats } = await import('./studio-118-upload-formats-strip.mjs')
    const { stripChatV2 } = await import('./studio-chat-v2-strip.mjs')
    assert.equal(PIECE_046_BASE_COMMIT, 'e3b918cf5fc26acd66b5efd8baeff7a604bec53a')
    for (const rel of PIECE_046_STRIP_FILES) {
      const current = readRaw(rel)
      const base = git('show', `${PIECE_046_BASE_COMMIT}:${rel}`)
      const stripped = undo046BrandOwner(rel, current)
      assert.equal(stripped, base, `${rel}: strip restores exact e3b918cf bytes`)
      assert.equal(undo046BrandOwner(rel, stripped), base, `${rel}: idempotent 2nd pass`)
      const withExtra = `${current}\n// unrelated-marker-046\n`
      assert.equal(undo046BrandOwner(rel, withExtra), `${base}\n// unrelated-marker-046\n`, `${rel}: unrelated edit survives`)
    }
    // Commutes cleanly with undo118UploadFormats and stripChatV2 on chat-input.tsx
    const rawChat = readRaw(CHAT_INPUT)
    assert.equal(
      undo046BrandOwner(CHAT_INPUT, undo118UploadFormats(CHAT_INPUT, rawChat)),
      undo118UploadFormats(CHAT_INPUT, undo046BrandOwner(CHAT_INPUT, rawChat)),
      'undo046BrandOwner commutes with undo118UploadFormats',
    )
    assert.equal(
      undo046BrandOwner(CHAT_INPUT, stripChatV2(CHAT_INPUT, rawChat)),
      stripChatV2(CHAT_INPUT, undo046BrandOwner(CHAT_INPUT, rawChat)),
      'undo046BrandOwner commutes with stripChatV2',
    )
    assert.equal(undo046BrandOwner('lib/other.ts', 'hello'), 'hello')
    // Drift traps throw
    const driftedTb = readRaw(THEME_BUILDER).replace('export function normalizeThemeProfileId(', 'export function normalizeThemeProfileId(  ')
    assert.throws(() => undo046BrandOwner(THEME_BUILDER, driftedTb), /drifted|partial match|expected exact 1/i)
    const driftedRoute = readRaw(BRAND_ROUTE).replace('return resolveDirectorUserId(uid)', 'return resolveDirectorUserId( uid )')
    assert.throws(() => undo046BrandOwner(BRAND_ROUTE, driftedRoute), /drifted|partial match|expected exact 1/i)
    // Duplicate trap throws
    const dup = readRaw(BRAND_ROUTE) + '\n' + readRaw(BRAND_ROUTE)
    assert.throws(() => undo046BrandOwner(BRAND_ROUTE, dup), /appeared 2 times|expected exact 1/i)
  })

  console.log(`\nPASS — ${passed}/${passed} Piece 046 Studio checks passed (0 external sockets)`)
}

await run()
