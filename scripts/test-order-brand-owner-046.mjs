// Piece 046 · Use only the chosen theme's brand (E07-5 / E07-15, CA2-2481 §C & §E).
// Offline cross-side proof (plain Node + TypeScript AST/vm + read-only archived Director 5a53b92c Python;
// zero Chrome, zero next build, zero live sockets, zero DB/paid calls).
//
// Proves:
//   1. CA2-2481 §C.1 parity: components/builder/chat-input.tsx is byte-for-byte identical to e3b918cf;
//      lib/theme-builder.ts adds ONLY BuildThemeSelectionWithProfileId, normalizeThemeProfileId, and
//      attachThemeProfileId while normalizeThemePanelSelection, themeSelectionFingerprint, carryThemeFonts,
//      selectCanonicalThemePreset, and isValidThemeHex behave identically to e3b918cf.
//   2. CA2-2481 §C.2, §C.3 & §E cross-side real-function proof (Studio real AST-extracted app/builder/page.tsx
//      wiring + real ChatInput + real studio-chat-parity-themes + real brand preview/route -> real Director
//      5a53b92c normalize_build_theme_selection / resolve_build_theme_selection / resolve_deck_brand /
//      selection_without_lookup_metadata / restored_theme_payload):
//        (1) Standard theme A with kit, person picks nothing -> outgoing carries A's profile_id -> kit A.
//        (2) B picked from list -> outgoing carries B's profile_id -> kit B (never A); preview B isolated.
//        (3) B picked, page reloaded before build (real normalizeStoredBuildThemeSelection + sessionStorage)
//            -> outgoing still carries B's profile_id -> kit B.
//        (4) B picked / saved through chat (real studio-chat-parity-themes save_theme & apply_saved_theme)
//            -> outgoing carries profile_id -> kit B / saved kit.
//        (5) Preset (including same preset as B) or own colour (partial & valid hex) picked after B
//            -> activeBuildThemeProfileForSelection null -> outgoing has NO profile_id -> no kit.
//        (6) B deleted, foreign owner, or cleared (?clear=1) -> Director ON resolves none (never A).
//        (7) Page opened in another browser receiving real Director restored_theme_payload carrying B's
//            profile_id -> matches saved theme B via listThemes -> active profile set to B, 0 set_theme,
//            outgoing carries B's profile_id -> kit B; missing/deleted profile_id -> null (no invented id).
//        (8) Open deck with Director switch OFF and ON: picking same theme already worn, AND deleting worn
//            saved theme from list -> themeSelectionFingerprint unchanged -> 0 set_theme, 0 writes to Layout.
//   3. brandSigned: real app/api/themes/[id]/brand/route.ts mirroring sibling app/api/themes/[id]/route.ts —
//      resolveDirectorUserId + directorRestSignHeaders on GET and PUT over exact encoded path,
//      directorEmailFallbackRead on GET miss ONLY (never PUT), fail-closed, switch-OFF parity.
//   4. Negative-control mutants (10/10 caught RED).
//   5. Exact-once strip helper (scripts/studio-046-brand-owner-strip.mjs) restores e3b918cf byte-for-byte
//      with idempotency, commutativity, drift traps, and duplicate traps.

import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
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

const BASE_COMMIT = 'e3b918cf5fc26acd66b5efd8baeff7a604bec53a'
const DIRECTOR_COMMIT = '5a53b92c4f4139c7e95f2c12d47968c1f0c25620'

const THEME_BUILDER = 'lib/theme-builder.ts'
const BUILDER_PAGE = 'app/builder/page.tsx'
const CHAT_INPUT = 'components/builder/chat-input.tsx'
const BRAND_ROUTE = 'app/api/themes/[id]/brand/route.ts'
const BRAND_HOOK = 'hooks/use-brand-kit.ts'
const BRAND_PANEL = 'components/studio-libraries/brand-kit-panel.tsx'
const CHAT_PARITY_THEMES = 'lib/studio-chat-parity-themes.ts'
const CHAT_PARITY = 'lib/studio-chat-parity.ts'
const THEME_RESTORE = 'lib/studio-theme-restore.ts'
const THEME_SYNC = 'lib/theme-sync.ts'
const THEME_FONTS = 'lib/theme-fonts.ts'
const DARK_TOGGLE = 'lib/studio-theme-dark-toggle.ts'
const MANUAL_WORKFLOW = 'lib/manual-deck-workflow.ts'

const USER_1 = 'cm-user-046'
const USER_2 = 'cm-user-046-other'
const LOGO_A = 'https://cdn.example.test/brand/alpha-logo-046.png'
const LOGO_B = 'https://cdn.example.test/brand/beta-logo-046.png'
const LOGO_FOREIGN = 'https://cdn.example.test/brand/foreign-logo-046.png'
const LOGO_SAVED = 'https://cdn.example.test/brand/saved-logo-046.png'

const BRAND_A = { logo_url: LOGO_A, placement: 'top_right', footer: 'Alpha Standard Corp', confidentiality: 'Alpha Secret' }
const BRAND_B = { logo_url: LOGO_B, placement: 'top_right', footer: 'Beta Chosen LLC', confidentiality: 'Beta Private' }
const BRAND_FOREIGN = { logo_url: LOGO_FOREIGN, placement: 'top_right', footer: 'Foreign Other Inc', confidentiality: 'Foreign Only' }
const BRAND_SAVED = { logo_url: LOGO_SAVED, placement: 'top_right', footer: 'Saved Chat Brand', confidentiality: 'Chat Secret' }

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
const PROFILE_B_SAME_PALETTE = {
  id: 'prof-046-beta-same',
  name: 'Beta Same Palette',
  is_standard: false,
  theme_payload: { mode: 'preset', preset_id: 'corporate_light' },
}

const NOT_TRUE = [undefined, '', '   ', 'false', 'FALSE', 'False', '0', '1', 'yes', 'True', 'TRUE', ' true', 'true ']
const readRaw = rel => fs.readFileSync(path.join(repoRoot, rel), 'utf8')
const plain = value => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)))

// CA2-2460 §F: ALWAYS strip all GIT_* env vars on every git subprocess.
const cleanGitEnv = () =>
  Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')))

const gitIn = (cwd, ...args) =>
  execFileSync('git', ['-C', cwd, ...args], {
    encoding: 'utf8',
    env: cleanGitEnv(),
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'ignore'],
  })

const git = (...args) => gitIn(repoRoot, ...args)

function compile(source, fileName) {
  const out = ts.transpileModule(source, {
    fileName,
    reportDiagnostics: true,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  })
  const errors = (out.diagnostics ?? []).filter(d => d.category === ts.DiagnosticCategory.Error)
  if (errors.length > 0) {
    throw new Error(`TypeScript transpile error in ${fileName}: ${ts.flattenDiagnosticMessageText(errors[0].messageText, '\n')}`)
  }
  return out.outputText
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
// Read-only Director 5a53b92c real-function runner (git archive -> temp dir)
// =============================================================================

function findDirectorRepo() {
  const candidates = [
    process.env.PIECE_046_DIRECTOR_REPO,
    '/Users/pramodkrishnan/Software/pre-release-build/repos/director',
    path.resolve(repoRoot, '../../repos/director'),
    path.resolve(repoRoot, '../director'),
  ].filter(Boolean)
  for (const dir of candidates) {
    if (!fs.existsSync(dir)) continue
    try {
      gitIn(dir, 'cat-file', '-e', `${DIRECTOR_COMMIT}^{commit}`)
      return dir
    } catch {
      // try next candidate
    }
  }
  throw new Error(`Could not locate Director repository containing ${DIRECTOR_COMMIT}`)
}

const DIRECTOR_BRIDGE_PY = `
import asyncio, json, os, sys, types

root = sys.argv[1]
sys.path.insert(0, root)

for pkg, rel in [
    ("src", "src"),
    ("src.models", "src/models"),
    ("src.services", "src/services"),
    ("src.utils", "src/utils"),
    ("src.storage", "src/storage"),
    ("config", "config"),
]:
    m = types.ModuleType(pkg)
    m.__path__ = [os.path.join(root, rel)]
    sys.modules[pkg] = m

settings_mod = types.ModuleType("config.settings")
class _Settings:
    @property
    def DIRECTOR_BRAND_KIT_ENABLED(self):
        return os.getenv("DIRECTOR_BRAND_KIT_ENABLED") == "true"
    @property
    def DIRECTOR_THEME_FONT_SELECTION_ENABLED(self):
        return os.getenv("DIRECTOR_THEME_FONT_SELECTION_ENABLED") == "true"
    @property
    def DIRECTOR_PALETTE_MODE_PASS_ENABLED(self):
        return os.getenv("DIRECTOR_PALETTE_MODE_PASS_ENABLED") == "true"
    @property
    def DIRECTOR_THEME_RESTORE_ON_CONNECT_ENABLED(self):
        return os.getenv("DIRECTOR_THEME_RESTORE_ON_CONNECT_ENABLED") == "true"
    @property
    def DIRECTOR_TOPIC_THEME_ENABLED(self):
        return False
    @property
    def DIRECTOR_TOPIC_THEME_FALLBACK_ENABLED(self):
        return False
settings_mod.get_settings = lambda: _Settings()
sys.modules["config.settings"] = settings_mod

try:
    import pydantic  # noqa: F401
except ModuleNotFoundError:
    p = types.ModuleType("pydantic")
    class BaseModel: pass
    p.BaseModel = BaseModel
    p.ConfigDict = lambda **kw: kw
    p.Field = lambda default=None, **kw: default
    p.field_validator = lambda *a, **kw: (lambda fn: fn)
    p.model_validator = lambda *a, **kw: (lambda fn: fn)
    p.create_model = lambda name, **kw: type(name, (BaseModel,), {})
    p.ValidationError = ValueError
    sys.modules["pydantic"] = p

payload = json.loads(sys.stdin.read())
profiles_list = payload["profiles"]

class _Profile:
    def __init__(self, row):
        self.id = row["id"]
        self.user_id = row["user_id"]
        self.name = row["name"]
        self.theme_payload = row["theme_payload"]
        self.brand = row.get("brand")
        self.is_standard = bool(row.get("is_standard", False))

PROFILES = {(row["user_id"], row["id"]): _Profile(row) for row in profiles_list}

store_mod = types.ModuleType("src.storage.theme_profile_store")
async def get_standard_theme_profile(user_id):
    for (uid, _pid), prof in PROFILES.items():
        if uid == user_id and prof.is_standard:
            return prof
    return None
async def get_theme_profile_brand(user_id, profile_id):
    prof = PROFILES.get((user_id, profile_id))
    if not prof:
        return False, None
    return True, (dict(prof.brand) if isinstance(prof.brand, dict) and prof.brand else None)
store_mod.get_standard_theme_profile = get_standard_theme_profile
store_mod.get_theme_profile_brand = get_theme_profile_brand
sys.modules["src.storage.theme_profile_store"] = store_mod

from src.utils.theme_selection import (
    normalize_build_theme_selection,
    resolve_build_theme_selection,
    selection_without_lookup_metadata,
)
from src.services.brand_apply import resolve_deck_brand, selected_brand_enabled
from src.services.connect_theme_restore import restored_theme_payload

async def run_cases():
    results = {}
    for case in payload["cases"]:
        cid = case["id"]
        os.environ["DIRECTOR_BRAND_KIT_ENABLED"] = "true" if case.get("brand_kit_enabled", True) else "false"
        os.environ["DIRECTOR_SELECTED_BRAND_ENABLED"] = "true" if case.get("selected_brand_enabled", True) else "false"
        user_id = case["user_id"]
        session_id = case.get("session_id", "sess-046")
        raw_theme = case["theme"]
        normalized = normalize_build_theme_selection(raw_theme)
        resolved, source = await resolve_build_theme_selection(
            user_id=user_id,
            session_id=session_id,
            explicit_selection=normalized,
            default_theme_id="corporate_light",
        )
        kit = await resolve_deck_brand(
            user_id=user_id,
            session_id=session_id,
            selection=resolved,
            source=source,
        )
        model_input = selection_without_lookup_metadata(resolved)
        restored = None
        if case.get("build_restored"):
            req_id = case.get("restore_request_id", "req-046")
            if req_id == "none":
                ctx = {"applied_theme_state": {"selection": resolved}}
            else:
                ctx = {
                    "desired_theme_state": {"request_id": req_id, "status": "applied", "selection": resolved},
                    "applied_theme_state": {"selection": resolved},
                }
            restored = restored_theme_payload(session_id, case.get("presentation_id", "pres-046"), ctx)
        results[cid] = {
            "selected_brand_enabled": selected_brand_enabled(),
            "normalized": normalized,
            "resolved": resolved,
            "source": source,
            "kit": kit,
            "model_input": model_input,
            "restored": restored,
        }
    return results

print(json.dumps(asyncio.run(run_cases())))
`

async function withArchivedDirector(fn) {
  const dirRepo = findDirectorRepo()
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-046-director-'))
  try {
    const tarBuf = execFileSync('git', ['-C', dirRepo, 'archive', DIRECTOR_COMMIT], {
      env: cleanGitEnv(),
      maxBuffer: 128 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'ignore'],
    })
    execFileSync('tar', ['-x', '-C', tmpDir], { input: tarBuf, stdio: ['pipe', 'ignore', 'ignore'] })
    const runDirectorBatch = ({ profiles, cases }) => {
      const env = { ...cleanGitEnv(), PYTHONDONTWRITEBYTECODE: '1' }
      const out = execFileSync('python3', ['-c', DIRECTOR_BRIDGE_PY, tmpDir], {
        input: JSON.stringify({ profiles, cases }),
        encoding: 'utf8',
        env,
        maxBuffer: 16 * 1024 * 1024,
      })
      return JSON.parse(out)
    }
    return await fn({ tmpDir, runDirectorBatch })
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
}

// =============================================================================
// Real AST-extracted app/builder/page.tsx harness (NO re-implemented copies)
// =============================================================================

function extractPageHarness(overrides = {}) {
  const pageSrc = Object.prototype.hasOwnProperty.call(overrides, BUILDER_PAGE)
    ? overrides[BUILDER_PAGE]
    : readRaw(BUILDER_PAGE)
  const sf = ts.createSourceFile(BUILDER_PAGE, pageSrc, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TSX)

  function findNode(pred, label) {
    let hit = null
    const visit = node => {
      if (hit) return
      if (pred(node)) { hit = node; return }
      ts.forEachChild(node, visit)
    }
    visit(sf)
    if (!hit) throw new Error(`page AST harness: could not find ${label}`)
    return hit
  }

  function findVarInit(name) {
    const decl = findNode(
      n => ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.name.text === name && n.initializer,
      `variable ${name}`,
    )
    return decl.initializer
  }

  function findFnDecl(name) {
    return findNode(n => ts.isFunctionDeclaration(n) && n.name?.text === name, `function ${name}`)
  }

  function findEffectContaining(needle, label) {
    return findNode(
      n => ts.isCallExpression(n)
        && ts.isIdentifier(n.expression)
        && n.expression.text === 'useEffect'
        && n.arguments.length >= 1
        && n.arguments[0].getText(sf).includes(needle),
      `useEffect(${label})`,
    ).arguments[0]
  }

  const activeProfileMemo = findVarInit('activeBuildThemeProfileForSelection')
  assert.ok(ts.isCallExpression(activeProfileMemo) && activeProfileMemo.expression.getText(sf) === 'useMemo')
  const buildSendMemo = findVarInit('buildSendOptions')
  assert.ok(ts.isCallExpression(buildSendMemo) && buildSendMemo.expression.getText(sf) === 'useMemo')

  const observeRestoreCb = findVarInit('observeThemeRestoreFrame')
  assert.ok(ts.isCallExpression(observeRestoreCb) && observeRestoreCb.expression.getText(sf) === 'useCallback')

  const captureRestoredCb = findVarInit('captureRestoredThemeProfile')
  assert.ok(ts.isCallExpression(captureRestoredCb) && captureRestoredCb.expression.getText(sf) === 'useCallback')

  const standardHydrateEffectFn = findEffectContaining('const profile = await getStandardTheme()', 'standardHydrate')
  const restoredProfileEffectFn = findEffectContaining('pendingRestoredThemeProfileRef.current', 'restoredProfileLookup')
  const sessionOptionsRestoreEffectFn = findEffectContaining('readBuilderSessionOptions(builderCacheOwner, currentSessionId)', 'sessionOptionsRestore')

  const handleBuildThemeCb = findVarInit('handleBuildThemeChange')
  assert.ok(ts.isCallExpression(handleBuildThemeCb) && handleBuildThemeCb.expression.getText(sf) === 'useCallback')
  const handleActiveProfileCb = findVarInit('handleActiveBuildThemeProfileChange')
  assert.ok(ts.isCallExpression(handleActiveProfileCb) && handleActiveProfileCb.expression.getText(sf) === 'useCallback')
  const applyChatThemeFn = findVarInit('applyChatThemeSelection')
  const clearAndApplyChatThemeFn = findVarInit('clearAndApplyChatThemeSelection')

  const themeExportRunnerAssign = findNode(
    n => ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.EqualsToken
      && n.left.getText(sf) === 'themeExportDirectiveRunnerRef.current',
    'themeExportDirectiveRunnerRef.current assignment',
  )
  assert.ok(ts.isConditionalExpression(themeExportRunnerAssign.right))
  const themeExportRunnerFn = themeExportRunnerAssign.right.whenFalse

  const themeSyncTargetAssign = findNode(
    n => ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.EqualsToken
      && n.left.getText(sf) === 'themeSyncTargetRef.current',
    'themeSyncTargetRef.current assignment',
  )
  const requestThemeSyncCb = findVarInit('requestThemeSyncForPresentation')
  assert.ok(ts.isCallExpression(requestThemeSyncCb) && requestThemeSyncCb.expression.getText(sf) === 'useCallback')

  const handoffRequestCall = findNode(
    n => ts.isCallExpression(n) && n.expression.getText(sf) === 'buildSessionHandoffRequest',
    'buildSessionHandoffRequest(...) call',
  )
  const pendingSubmissionDecl = findNode(
    n => ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.name.text === 'pendingSubmission' && n.initializer,
    'pendingSubmission declaration',
  )

  const getText = node => node.getText(sf)

  const bundleTs = `
const BUILDER_SESSION_OPTIONS_VERSION = 2;
const THEME_SYNC_TIMEOUT_MS = 20000;
const BUILD_MUTATING_REASON = 'Build in progress';

export function createPageSession(deps: any) {
  const {
    attachThemeProfileId,
    normalizeThemeProfileId,
    themeSelectionFingerprint,
    themeFontFields,
    themeFontsEqual,
    carryPaletteMode,
    presetPaletteModeField,
    advanceThemeRestoreGate,
    restoredAdoptedSelection,
    restoredThemeSync,
    themeRestoreGateFor,
    themeOwnChoiceRestore,
    recordOwnThemeChoice,
    isThemeAppliedToPresentation,
    syncingTheme,
    IDLE_THEME_SYNC,
    buildSessionHandoffRequest,
    getStandardTheme,
    listThemes,
    sendThemeSelection,
    sessionStorageImpl,
  } = deps;
  const window = { sessionStorage: sessionStorageImpl };
  const crypto = { randomUUID: () => deps.nextUuid() };
  const toast = (t: any) => deps.toasts.push(t);
  const saveSessionOnFirstAction = () => { deps.savedFirstAction += 1; };

  ${getText(findFnDecl('getBuilderSessionOptionsKey'))}
  ${getText(findFnDecl('normalizeStoredBuildThemeSelection'))}
  ${getText(findFnDecl('normalizeStoredTemplate'))}
  ${getText(findFnDecl('normalizeStoredBuildThemeProfile'))}
  ${getText(findFnDecl('stableStringifyRecord'))}
  ${getText(findFnDecl('buildThemeSelectionsEqual'))}
  ${getText(findFnDecl('buildThemeProfileMatchesSelection'))}
  ${getText(findFnDecl('readBuilderSessionOptions'))}
  ${getText(findFnDecl('writeBuilderSessionOptions'))}

  let buildThemeSelection: any = deps.initialBuildTheme ?? { mode: 'auto' };
  let activeBuildThemeProfile: any = deps.initialActiveProfile ?? null;
  let themeSync: any = deps.initialThemeSync ?? IDLE_THEME_SYNC;
  let themeRestoreGate: any = themeRestoreGateFor(deps.sessionId ?? null);
  let user: any = deps.user ?? { id: 'cm-user-046', email: 'owner@example.test' };
  let isAuthLoading = false;
  let isReady = deps.isReady ?? true;
  let effectivePresentationId: string | null = deps.presentationId ?? null;
  let templateModeOn = false;
  let composerThemeBlocked = false;
  let composerThemeFrozen = false;
  let templateSendOptions: any = {};
  let deckIdentity: any = null;
  let activeTemplate: any = null;
  let researchEnabled = false;
  let webSearchEnabled = false;
  let extendedGenerationEnabled = true;
  let showKnowledgeGraphToggle = false;
  let knowledgeGraphEnabled = false;
  let sessionStoreName: string | null = null;
  let hasTemplateOverrides = false;
  let templateOverrides: any = {};
  let studioShell = true;
  let authScopeUserId = user.id;
  let builderCacheOwner = user.id;
  let currentSessionId: string | null = deps.sessionId ?? null;
  let builderOptionsScope: string | null = currentSessionId ? (user.id + ':' + currentSessionId) : null;
  let themeSearchOverride = false;
  const setActiveTemplate = (next: any) => { activeTemplate = typeof next === 'function' ? next(activeTemplate) : next; };

  const buildThemeSelectionRef: any = { current: buildThemeSelection };
  const themeSyncRef: any = { current: themeSync };
  const themeRestoreGateRef: any = { current: themeRestoreGate };
  const themeRestoreSessionRef: any = { current: deps.sessionId ?? null };
  const latestThemeSyncRequestRef: any = { current: null };
  const latestThemeSyncKeyRef: any = { current: null };
  const themeSyncTimeoutRef: any = { current: null };
  const themeSelectionChangedLocallyRef: any = { current: false };
  const isBuildMutatingRef: any = { current: false };
  const templateSelectionLockedRef: any = { current: false };
  const standardThemeLoadedRef: any = { current: false };
  const standardThemeHydratedRef: any = { current: false };
  const restoredThemeProfileSeqRef: any = { current: 0 };
  const pendingRestoredThemeProfileRef: any = { current: null };
  const builderOptionsRestoredSessionRef: any = { current: null };
  const skipBuilderOptionsPersistRef: any = { current: null };
  const themeSyncTargetRef: any = { current: null };

  const setBuildThemeSelection = (next: any) => {
    buildThemeSelection = typeof next === 'function' ? next(buildThemeSelection) : next;
    buildThemeSelectionRef.current = buildThemeSelection;
  };
  const setActiveBuildThemeProfile = (next: any) => {
    activeBuildThemeProfile = typeof next === 'function' ? next(activeBuildThemeProfile) : next;
  };
  const commitThemeSync = (next: any) => {
    themeSync = next;
    themeSyncRef.current = next;
  };
  const clearThemeSyncTimeout = () => {
    if (themeSyncTimeoutRef.current) {
      clearTimeout(themeSyncTimeoutRef.current);
      themeSyncTimeoutRef.current = null;
    }
  };
  const commitThemeRestoreGate = (next: any) => {
    if (next === themeRestoreGateRef.current) return;
    themeRestoreGate = next;
    themeRestoreGateRef.current = next;
  };

  let activeBuildThemeProfileForSelection: any = null;
  const recomputeDerived = () => {
    activeBuildThemeProfileForSelection = (${getText(activeProfileMemo.arguments[0])})();
    themeSyncTargetRef.current = ${getText(themeSyncTargetAssign.right)};
    return {
      activeBuildThemeProfileForSelection,
      buildSendOptions: (${getText(buildSendMemo.arguments[0])})(),
    };
  };

  const observeThemeRestoreFrame = ${getText(observeRestoreCb.arguments[0])};
  const captureRestoredThemeProfile = ${getText(captureRestoredCb.arguments[0])};
  const runStandardHydrateEffect = ${getText(standardHydrateEffectFn)};
  const runRestoredProfileEffect = ${getText(restoredProfileEffectFn)};
  const runSessionOptionsRestoreEffect = ${getText(sessionOptionsRestoreEffectFn)};
  const handleBuildThemeChange = ${getText(handleBuildThemeCb.arguments[0])};
  const handleActiveBuildThemeProfileChange = ${getText(handleActiveProfileCb.arguments[0])};
  const applyChatThemeSelection = ${getText(applyChatThemeFn)};
  const clearAndApplyChatThemeSelection = ${getText(clearAndApplyChatThemeFn)};
  const chatThemeExportInFlightRef: any = { current: { theme: false, export: false } };
  const elementDirectiveGenerationOwnerRef: any = { current: { sessionId: deps.sessionId ?? null, presentationId: effectivePresentationId } };
  const isGeneratingFinal = false;
  const isGeneratingStrawman = false;
  const templateReuseAwaitingInput = false;
  const sendElementDirectiveResult = () => true;
  const runExportDirective = async () => ({ status: 'done' });
  const effectivePresentationUrl = null;
  const effectiveSlideCount = 0;
  const currentStage = 0;
  const finalPresentationId = null;
  const finalPresentationUrl = null;
  const studioPartialMetadata = null;
  const effectiveBuildNarrationEnabled = false;
  const buildNarration: any = null;
  const downloadPDF = async () => {};
  const downloadPPTX = async () => {};
  let capturedThemeDirectiveApply: any = null;
  const runThemeDirective = async (_message: any, _owner: any, d: any) => {
    capturedThemeDirectiveApply = d.apply;
    return { status: 'applied' };
  };
  const themeExportRunner = ${getText(themeExportRunnerFn)};
  const applyThemeDirectiveSelection = (next: any) => {
    capturedThemeDirectiveApply = null;
    themeExportRunner({ type: 'theme_directive', payload: { directive_id: 'td-046', theme: next } }, { isCurrent: () => true });
    chatThemeExportInFlightRef.current.theme = false;
    return capturedThemeDirectiveApply(next);
  };
  const requestThemeSyncForPresentation = ${getText(requestThemeSyncCb.arguments[0])};

  const buildHandoffs = (pending: any, userId: string, sourceSessionId: string, newSessionId: string, idempotencyKey: string, attachedFiles: any[] = [], attachments: any[] = []) => {
    recomputeDerived();
    const request = ${getText(handoffRequestCall)};
    const pendingSubmission = ${getText(pendingSubmissionDecl.initializer)};
    return { request, pendingSubmission };
  };

  return {
    recomputeDerived,
    getState: () => ({
      buildThemeSelection,
      activeBuildThemeProfile,
      activeBuildThemeProfileForSelection: recomputeDerived().activeBuildThemeProfileForSelection,
      buildSendOptions: recomputeDerived().buildSendOptions,
      themeSync,
      themeRestoreGate,
      themeSelectionChangedLocally: themeSelectionChangedLocallyRef.current,
    }),
    setPresentationId: (id: string | null) => { effectivePresentationId = id; recomputeDerived(); },
    hydrateStandard: (profile: any) => {
      standardThemeHydratedRef.current = true;
      setBuildThemeSelection(profile.theme_payload);
      setActiveBuildThemeProfile({ id: profile.id, name: profile.name, theme_payload: profile.theme_payload });
      recomputeDerived();
    },
    runStandardHydrateEffect: async () => {
      const cleanup = runStandardHydrateEffect();
      await new Promise(resolve => setTimeout(resolve, 0));
      await new Promise(resolve => setTimeout(resolve, 0));
      recomputeDerived();
      return cleanup;
    },
    runSessionOptionsRestoreEffect: async () => {
      const cleanup = runSessionOptionsRestoreEffect();
      await new Promise(resolve => setTimeout(resolve, 0));
      await new Promise(resolve => setTimeout(resolve, 0));
      recomputeDerived();
      return cleanup;
    },
    handleBuildThemeChange: (next: any) => { handleBuildThemeChange(next); return recomputeDerived(); },
    handleActiveBuildThemeProfileChange: (prof: any) => { handleActiveBuildThemeProfileChange(prof); return recomputeDerived(); },
    applyChatThemeSelection: (next: any) => { const r = applyChatThemeSelection(next); recomputeDerived(); return r; },
    applyThemeDirectiveSelection: (next: any) => { const r = applyThemeDirectiveSelection(next); recomputeDerived(); return r; },
    setActiveBuildThemeProfileRaw: (prof: any) => { setActiveBuildThemeProfile(prof); recomputeDerived(); },
    deliverRestoredFrame: async (frame: any) => {
      if (frame.type === 'theme_sync' && frame.payload.status === 'restored') captureRestoredThemeProfile(frame);
      const consumed = observeThemeRestoreFrame(frame);
      recomputeDerived();
      const cleanup = runRestoredProfileEffect();
      await new Promise(resolve => setTimeout(resolve, 0));
      await new Promise(resolve => setTimeout(resolve, 0));
      recomputeDerived();
      return { consumed, cleanup };
    },
    startRestoredFrame: (frame: any) => {
      if (frame.type === 'theme_sync' && frame.payload.status === 'restored') captureRestoredThemeProfile(frame);
      const consumed = observeThemeRestoreFrame(frame);
      recomputeDerived();
      const cleanup = runRestoredProfileEffect();
      return { consumed, cleanup };
    },
    switchSession: (nextSessionId: string) => {
      themeRestoreSessionRef.current = nextSessionId;
      commitThemeRestoreGate(themeRestoreGateFor(nextSessionId));
      recomputeDerived();
    },
    resetRestoreGateForNewSocket: () => {
      commitThemeRestoreGate(themeRestoreGateFor(themeRestoreSessionRef.current));
      recomputeDerived();
    },
    requestThemeSyncForPresentation: (pid: string) => { recomputeDerived(); return requestThemeSyncForPresentation(pid); },
    buildHandoffs,
    persistSessionOptions: (owner: string, sid: string) => {
      writeBuilderSessionOptions(owner, sid, activeTemplate, buildThemeSelection, activeBuildThemeProfile);
    },
    restoreSessionOptions: (owner: string, sid: string) => {
      const stored = readBuilderSessionOptions(owner, sid);
      setBuildThemeSelection(stored.buildThemeSelection);
      setActiveBuildThemeProfile(stored.activeBuildThemeProfile);
      recomputeDerived();
      return stored;
    },
    normalizeStoredBuildThemeSelection,
    buildThemeSelectionsEqual,
    clearTimers: () => clearThemeSyncTimeout(),
  };
}
`

  const { load } = createTsLoader({
    env: { NEXT_PUBLIC_STUDIO_THEME_RESTORE: 'true' },
    overrides,
  })
  const tb = load(THEME_BUILDER)
  const themeRestore = load(THEME_RESTORE)
  const themeSync = load(THEME_SYNC)
  const themeFonts = load(THEME_FONTS)
  const darkToggle = load(DARK_TOGGLE)
  const manualWorkflow = load(MANUAL_WORKFLOW)

  const mod = { exports: {} }
  const code = compile(bundleTs, 'builder-page-extracted-046.ts')
  vm.runInThisContext(`(function (module, exports, process, setTimeout, clearTimeout) {${code}\n})`, {
    filename: 'builder-page-extracted-046.ts',
  })(mod, mod.exports, { env: { NEXT_PUBLIC_STUDIO_THEME_RESTORE: 'true' } }, setTimeout, clearTimeout)

  return {
    tb,
    themeRestore,
    themeSync,
    createSession: ({
      sessionId = 'sess-046',
      presentationId = null,
      getStandardTheme = async () => null,
      listThemes = async () => ({ themes: [], count: 0 }),
      storageMap = new Map(),
      initialBuildTheme = { mode: 'auto' },
      initialActiveProfile = null,
    } = {}) => {
      const sentSetThemes = []
      const toasts = []
      let uuidSeq = 0
      const sessionStorageImpl = {
        getItem: k => (storageMap.has(k) ? storageMap.get(k) : null),
        setItem: (k, v) => { storageMap.set(String(k), String(v)) },
        removeItem: k => { storageMap.delete(k) },
      }
      const session = mod.exports.createPageSession({
        attachThemeProfileId: tb.attachThemeProfileId,
        normalizeThemeProfileId: tb.normalizeThemeProfileId,
        themeSelectionFingerprint: tb.themeSelectionFingerprint,
        themeFontFields: themeFonts.themeFontFields,
        themeFontsEqual: themeFonts.themeFontsEqual,
        carryPaletteMode: darkToggle.carryPaletteMode,
        presetPaletteModeField: darkToggle.presetPaletteModeField,
        advanceThemeRestoreGate: themeRestore.advanceThemeRestoreGate,
        restoredAdoptedSelection: themeRestore.restoredAdoptedSelection,
        restoredThemeSync: themeRestore.restoredThemeSync,
        themeRestoreGateFor: themeRestore.themeRestoreGateFor,
        themeOwnChoiceRestore: themeRestore.themeOwnChoiceRestore,
        recordOwnThemeChoice: themeRestore.recordOwnThemeChoice,
        isThemeAppliedToPresentation: themeSync.isThemeAppliedToPresentation,
        syncingTheme: themeSync.syncingTheme,
        IDLE_THEME_SYNC: themeSync.IDLE_THEME_SYNC,
        buildSessionHandoffRequest: manualWorkflow.buildSessionHandoffRequest,
        getStandardTheme,
        listThemes,
        sendThemeSelection: (theme, requestId, pid) => {
          sentSetThemes.push({ theme: plain(theme), requestId, presentationId: pid })
          return true
        },
        nextUuid: () => `req-046-${++uuidSeq}`,
        sessionStorageImpl,
        sessionId,
        presentationId,
        initialBuildTheme,
        initialActiveProfile,
        toasts,
        savedFirstAction: 0,
      })
      return { session, sentSetThemes, toasts, storageMap }
    },
  }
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
    return {
      ok: status >= 200 && status < 300,
      status,
      headers: { get: () => 'application/json' },
      json: async () => JSON.parse(readOnce()),
      text: async () => readOnce(),
      clone: () => makeResponse(status, body),
    }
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
// ChatInput hook runner (real e3b918cf components/builder/chat-input.tsx wired to page session)
// =============================================================================

function mountRealChatInput({
  env = {},
  savedThemes = [PROFILE_A, PROFILE_B],
  pageSession,
  overrides = {},
} = {}) {
  const slots = []
  let cursor = 0
  const saveThemeCalls = []
  const deleteThemeCalls = []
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
    '@/lib/config': { getThemeBuilderUrl: () => 'https://tb.test', features: { enableFileUploads: true } },
    '@/lib/service-url': { ServiceUrlConfigError: class extends Error {} },
    '@/components/ui/button': { Button: ({ children, ...p }) => jsxRuntime.jsx('button', { ...p, children }) },
    '@/components/ui/textarea': { Textarea: p => jsxRuntime.jsx('textarea', p) },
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
      useStudioSpeechToText: () => ({ supported: false, listening: false, error: null, toggle: () => {}, stop: () => {} }),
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
    'components/builder/studio-theme-menu.tsx': { StudioThemeMenu: StudioThemeMenuStub },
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
    const st = pageSession.getState()
    return ChatInput({
      inputMessage: '',
      onInputChange: () => {},
      onSendMessage: () => {},
      isConnected: true,
      isLoadingSession: false,
      uploadedFiles: [],
      onRemoveFile: () => {},
      onFilesSelected: () => {},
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
      user: { id: USER_1, email: 'owner@example.test' },
      buildTheme: st.buildThemeSelection,
      onBuildThemeChange: next => pageSession.handleBuildThemeChange(next),
      activeBuildThemeProfile: st.activeBuildThemeProfileForSelection,
      onActiveBuildThemeProfileChange: prof => pageSession.handleActiveBuildThemeProfileChange(prof),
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

  const getMenu = () => {
    const tree = render()
    const node = findAll(tree, n => n.type === StudioThemeMenuStub)[0]
    assert.ok(node, 'StudioThemeMenu mounted inside ChatInput')
    return { tree, menu: node.props }
  }

  return { render, findAll, getMenu, saveThemeCalls, deleteThemeCalls, getSessionRequests: () => sessionRequests, themeProfilesState }
}

// =============================================================================
// Core proof checks (reused by negative-control mutants)
// =============================================================================

async function checkThemeBuilderAndBaseParity(overrides = {}) {
  // 1. chat-input.tsx MUST be byte-for-byte identical to e3b918cf (CA2-2481 §C.1)
  const baseChatInput = git('show', `${BASE_COMMIT}:${CHAT_INPUT}`)
  assert.equal(readRaw(CHAT_INPUT), baseChatInput, 'components/builder/chat-input.tsx must match e3b918cf byte-for-byte')

  // 2. Compare lib/theme-builder.ts vs e3b918cf side by side
  const { load } = createTsLoader({ overrides })
  const tb = load(THEME_BUILDER)
  const baseTbSource = git('show', `${BASE_COMMIT}:${THEME_BUILDER}`)
  const { load: loadBase } = createTsLoader({ overrides: { [THEME_BUILDER]: baseTbSource } })
  const tbBase = loadBase(THEME_BUILDER)

  // normalizeThemeProfileId
  assert.equal(tb.normalizeThemeProfileId('  prof-046-beta  '), 'prof-046-beta')
  assert.equal(tb.normalizeThemeProfileId('a'.repeat(128)), 'a'.repeat(128), '128-char boundary accepted')
  for (const bad of [null, undefined, '', '   ', 42, {}, [], 'a'.repeat(129), '../escape', 'a/b', 'a\\b', 'a b', 'a\nb', 'a\u0000b']) {
    assert.equal(tb.normalizeThemeProfileId(bad), undefined, `reject invalid profile_id ${JSON.stringify(bad)}`)
  }

  // attachThemeProfileId: ONE outgoing helper, returns a fresh copy without either ID spelling (profile_id / profileId),
  // adding only a valid profile_id for a non-auto saved choice; never mutates input.
  const baseSel = Object.freeze({ mode: 'preset', preset_id: 'modern_blue' })
  const attached = tb.attachThemeProfileId(baseSel, '  prof-046-beta  ')
  assert.notEqual(attached, baseSel, 'attachThemeProfileId returns a fresh copy')
  assert.deepEqual(attached, { mode: 'preset', preset_id: 'modern_blue', profile_id: 'prof-046-beta' })
  assert.equal('profile_id' in baseSel, false, 'attachThemeProfileId never mutates selection')

  const customSel = Object.freeze({ mode: 'custom', primary_hex: '#112233' })
  assert.deepEqual(tb.attachThemeProfileId(customSel, 'prof-c'), { mode: 'custom', primary_hex: '#112233', profile_id: 'prof-c' })

  const autoSel = Object.freeze({ mode: 'auto' })
  const autoAttached = tb.attachThemeProfileId(autoSel, 'prof-046-beta')
  assert.notEqual(autoAttached, autoSel, 'attachThemeProfileId returns a fresh copy for auto too')
  assert.deepEqual(autoAttached, { mode: 'auto' })
  assert.equal('profile_id' in autoAttached, false, 'auto never retains profile_id')
  assert.equal('profileId' in autoAttached, false, 'auto never retains profileId')

  for (const bad of [null, undefined, '', '   ', '../bad', 'a'.repeat(129)]) {
    const out = tb.attachThemeProfileId(baseSel, bad)
    assert.notEqual(out, baseSel, 'returns a copy even without profile_id')
    assert.deepEqual(out, { mode: 'preset', preset_id: 'modern_blue' })
    assert.equal('profile_id' in out, false)
    assert.equal('profileId' in out, false)
  }

  // Strips BOTH ID spellings (profile_id AND profileId) when absent/auto or replaced
  const bothSpellings = { mode: 'preset', preset_id: 'modern_blue', profile_id: 'stale-snake', profileId: 'stale-camel' }
  const bothCleared = tb.attachThemeProfileId(bothSpellings, null)
  assert.deepEqual(bothCleared, { mode: 'preset', preset_id: 'modern_blue' })
  assert.equal('profile_id' in bothCleared, false, 'strips stale profile_id')
  assert.equal('profileId' in bothCleared, false, 'strips stale profileId')
  const bothReplaced = tb.attachThemeProfileId(bothSpellings, 'prof-046-beta')
  assert.deepEqual(bothReplaced, { mode: 'preset', preset_id: 'modern_blue', profile_id: 'prof-046-beta' })
  assert.equal('profileId' in bothReplaced, false, 'drops camelCase profileId even when attaching valid profile_id')
  const autoStripped = tb.attachThemeProfileId({ mode: 'auto', profile_id: 'stale', profileId: 'stale-c' }, 'prof-046-beta')
  assert.deepEqual(autoStripped, { mode: 'auto' })
  assert.equal('profile_id' in autoStripped, false)
  assert.equal('profileId' in autoStripped, false)

  // Every existing lib/theme-builder.ts helper behaves identically to e3b918cf
  const samples = [
    { mode: 'auto' },
    { mode: 'preset', preset_id: 'corporate_light' },
    { mode: 'preset', preset_id: 'modern_blue', color_overrides: { b: '#222222', a: '#111111' } },
    { mode: 'custom', primary_hex: '#0a7d4f', palette_mode: 'dark', color_overrides: { accent: '#ffaa00' } },
  ]
  for (const s of samples) {
    assert.deepEqual(plain(tb.normalizeThemePanelSelection(s)), plain(tbBase.normalizeThemePanelSelection(s)), 'normalizeThemePanelSelection == e3b918cf')
    assert.equal(tb.themeSelectionFingerprint(s), tbBase.themeSelectionFingerprint(s), 'themeSelectionFingerprint == e3b918cf')
    assert.deepEqual(plain(tb.selectCanonicalThemePreset(s, 'vibrant')), plain(tbBase.selectCanonicalThemePreset(s, 'vibrant')), 'selectCanonicalThemePreset == e3b918cf')
  }
  assert.equal('withThemeProfileId' in tb, false, 'old withThemeProfileId removed per CA2-2481 §C.1')
  assert.equal('clearThemeProfileId' in tb, false, 'old clearThemeProfileId removed per CA2-2481 §C.1')
}

async function checkCrossSideEndToEnd(runDirectorBatch, overrides = {}) {
  const page = extractPageHarness(overrides)
  const dirProfiles = [
    { id: PROFILE_A.id, user_id: USER_1, name: PROFILE_A.name, theme_payload: PROFILE_A.theme_payload, brand: BRAND_A, is_standard: true },
    { id: PROFILE_B.id, user_id: USER_1, name: PROFILE_B.name, theme_payload: PROFILE_B.theme_payload, brand: BRAND_B, is_standard: false },
    { id: PROFILE_B_SAME_PALETTE.id, user_id: USER_1, name: PROFILE_B_SAME_PALETTE.name, theme_payload: PROFILE_B_SAME_PALETTE.theme_payload, brand: BRAND_B, is_standard: false },
    { id: 'prof-chat-saved-1', user_id: USER_1, name: 'Chat Saved Theme', theme_payload: { mode: 'custom', primary_hex: '#224466' }, brand: BRAND_SAVED, is_standard: false },
    { id: 'prof-046-foreign', user_id: USER_2, name: 'Foreign Theme', theme_payload: { mode: 'preset', preset_id: 'executive' }, brand: BRAND_FOREIGN, is_standard: false },
    { id: 'prof-046-cleared', user_id: USER_1, name: 'Cleared Kit Theme', theme_payload: { mode: 'preset', preset_id: 'vibrant' }, brand: null, is_standard: false },
  ]

  const makeHandoffBundle = s => s.buildHandoffs(
    { messageText: 'Build deck', presentationId: 'pres-src', presentationUrl: null, summary: { slide_count: 1, element_count: 1, customized_slide_count: 1, note_count: 0, slide_titles: ['S1'], slides: [], reasons: ['content'] }, operationId: 'op-1' },
    USER_1, 'sess-src', 'sess-new', 'idem-046',
  )

  // ---------------------------------------------------------------------------
  // CASE 1: Account has standard theme A with a kit, person picks nothing
  // ---------------------------------------------------------------------------
  const c1 = page.createSession({ sessionId: 'sess-c1', presentationId: 'pres-c1' })
  const c1AutoBeforeHydrate = plain(c1.session.getState().buildSendOptions.theme)
  assert.deepEqual(c1AutoBeforeHydrate, { mode: 'auto' })
  c1.session.hydrateStandard(PROFILE_A)
  assert.equal('profile_id' in c1.session.getState().buildThemeSelection, false, 'Case 1: BuildThemeSelection never holds profile_id')
  const c1BuildTheme = plain(c1.session.getState().buildSendOptions.theme)
  const c1Handoffs = makeHandoffBundle(c1.session)
  c1.session.requestThemeSyncForPresentation('pres-c1')
  const c1SetTheme = c1.sentSetThemes.at(-1)?.theme
  assert.deepEqual(c1BuildTheme, { ...PROFILE_A.theme_payload, profile_id: PROFILE_A.id }, 'Case 1: buildSendOptions carries Standard A profile_id')
  assert.deepEqual(c1SetTheme, { ...PROFILE_A.theme_payload, profile_id: PROFILE_A.id }, 'Case 1: sendThemeSelection carries Standard A profile_id')
  assert.deepEqual(plain(c1Handoffs.request.theme), { ...PROFILE_A.theme_payload, profile_id: PROFILE_A.id }, 'Case 1: handoff request #1 carries Standard A profile_id')
  assert.deepEqual(plain(c1Handoffs.pendingSubmission.theme), { ...PROFILE_A.theme_payload, profile_id: PROFILE_A.id }, 'Case 1: handoff submission #2 carries Standard A profile_id')
  c1.session.clearTimers()

  // ---------------------------------------------------------------------------
  // CASE 2: B picked from the list (via real e3b918cf ChatInput)
  // ---------------------------------------------------------------------------
  const sharedStorage = new Map()
  const c2 = page.createSession({ sessionId: 'sess-c2', presentationId: 'pres-c2', storageMap: sharedStorage })
  c2.session.hydrateStandard(PROFILE_A)
  const ci = mountRealChatInput({
    env: { NEXT_PUBLIC_STUDIO_V4_SHELL: 'true', NEXT_PUBLIC_STUDIO_UPLOAD_FORMATS_NARROW: 'true' },
    savedThemes: [PROFILE_A, PROFILE_B],
    pageSession: c2.session,
    overrides,
  })
  await ci.getMenu().menu.onRefresh()
  ci.getMenu().menu.onSaved(PROFILE_B.id)
  assert.equal('profile_id' in c2.session.getState().buildThemeSelection, false, 'Case 2: BuildThemeSelection never holds profile_id')
  const c2BuildTheme = plain(c2.session.getState().buildSendOptions.theme)
  const c2Handoffs = makeHandoffBundle(c2.session)
  c2.session.requestThemeSyncForPresentation('pres-c2')
  const c2SetTheme = c2.sentSetThemes.at(-1)?.theme
  assert.deepEqual(c2BuildTheme, { ...PROFILE_B.theme_payload, profile_id: PROFILE_B.id }, 'Case 2: buildSendOptions carries B profile_id')
  assert.deepEqual(c2SetTheme, { ...PROFILE_B.theme_payload, profile_id: PROFILE_B.id }, 'Case 2: sendThemeSelection carries B profile_id')
  assert.deepEqual(plain(c2Handoffs.request.theme), { ...PROFILE_B.theme_payload, profile_id: PROFILE_B.id }, 'Case 2: handoff request #1 carries B profile_id')
  assert.deepEqual(plain(c2Handoffs.pendingSubmission.theme), { ...PROFILE_B.theme_payload, profile_id: PROFILE_B.id }, 'Case 2: handoff submission #2 carries B profile_id')
  c2.session.persistSessionOptions(USER_1, 'sess-c2')
  c2.session.clearTimers()

  // ---------------------------------------------------------------------------
  // CASE 3: B picked, page reloaded before build (real sessionStorage + normalizeStoredBuildThemeSelection)
  // ---------------------------------------------------------------------------
  const c3 = page.createSession({ sessionId: 'sess-c2', presentationId: 'pres-c2', storageMap: sharedStorage })
  const restoredStored = c3.session.restoreSessionOptions(USER_1, 'sess-c2')
  assert.equal('profile_id' in restoredStored.buildThemeSelection, false, 'Case 3: stored BuildThemeSelection has no profile_id')
  assert.equal(restoredStored.activeBuildThemeProfile?.id, PROFILE_B.id, 'Case 3: activeBuildThemeProfile survives reload')
  const c3BuildTheme = plain(c3.session.getState().buildSendOptions.theme)
  const c3Handoffs = makeHandoffBundle(c3.session)
  assert.deepEqual(c3BuildTheme, { ...PROFILE_B.theme_payload, profile_id: PROFILE_B.id }, 'Case 3: post-reload buildSendOptions still carries B profile_id')
  assert.deepEqual(plain(c3Handoffs.request.theme), { ...PROFILE_B.theme_payload, profile_id: PROFILE_B.id })
  assert.deepEqual(plain(c3Handoffs.pendingSubmission.theme), { ...PROFILE_B.theme_payload, profile_id: PROFILE_B.id })
  c3.session.clearTimers()

  // Case 3b (Defect 1 / Probe 4b regression): Explicit preset with SAME colours as Standard A -> reload MUST NOT re-infer Standard A!
  {
    const explicitPresetStorage = new Map()
    let standardReloadLookups = 0
    const c3Write = page.createSession({ sessionId: 'sess-c3b', presentationId: 'pres-c3b', storageMap: explicitPresetStorage })
    const ci3b = mountRealChatInput({
      env: { NEXT_PUBLIC_STUDIO_V4_SHELL: 'true', NEXT_PUBLIC_STUDIO_UPLOAD_FORMATS_NARROW: 'true' },
      savedThemes: [PROFILE_A, PROFILE_B],
      pageSession: c3Write.session,
      overrides,
    })
    await ci3b.getMenu().menu.onRefresh()
    // User explicitly picks plain preset `corporate_light` (identical colours to Standard Theme A!)
    ci3b.getMenu().menu.onPreset('corporate_light')
    assert.equal(c3Write.session.getState().activeBuildThemeProfileForSelection, null)
    c3Write.session.persistSessionOptions(USER_1, 'sess-c3b')
    c3Write.session.clearTimers()

    const c3Reload = page.createSession({
      sessionId: 'sess-c3b',
      presentationId: 'pres-c3b',
      storageMap: explicitPresetStorage,
      getStandardTheme: async () => {
        standardReloadLookups += 1
        return PROFILE_A
      },
    })
    await c3Reload.session.runSessionOptionsRestoreEffect()
    assert.equal(standardReloadLookups, 0, 'Case 3b: reload must NOT query getStandardTheme to infer profile_id from colours')
    assert.equal(c3Reload.session.getState().activeBuildThemeProfile, null, 'Case 3b: activeBuildThemeProfile stays null after reload')
    assert.equal(c3Reload.session.getState().activeBuildThemeProfileForSelection, null)
    assert.equal('profile_id' in c3Reload.session.getState().buildSendOptions.theme, false, 'Case 3b: post-reload explicit preset sends NO profile_id')
    c3Reload.session.clearTimers()
  }

  // ---------------------------------------------------------------------------
  // CASE 4: B picked / saved through chat (real lib/studio-chat-parity-themes.ts)
  // ---------------------------------------------------------------------------
  const c4 = page.createSession({ sessionId: 'sess-c4', presentationId: null })
  const parityLoader = createTsLoader({
    env: { NEXT_PUBLIC_STUDIO_CHAT_PARITY_THEMES: 'true' },
    overrides,
    globals: { window: { dispatchEvent: () => {} }, Event: class { constructor(t) { this.type = t } } },
  })
  const parityLib = parityLoader.load(CHAT_PARITY)
  const parityThemes = parityLoader.load(CHAT_PARITY_THEMES)
  const chatDeps = {
    listThemes: async () => ({ themes: [PROFILE_A, PROFILE_B], count: 2 }),
    saveTheme: async ({ name, theme, setStandard }) => {
      assert.equal('profile_id' in theme, false, 'Case 4: chat save_theme never persists profile_id')
      return { id: 'prof-chat-saved-1', name, is_standard: Boolean(setStandard), theme_payload: theme }
    },
    setStandardTheme: async () => null,
    clearStandardTheme: async () => true,
    renameTheme: async () => null,
    currentSelection: () => c4.session.getState().buildThemeSelection,
    apply: sel => c4.session.applyChatThemeSelection(sel),
    setActiveProfile: prof => c4.session.setActiveBuildThemeProfileRaw(prof),
    locks: () => ({ composerBlocked: false, composerFrozen: false, templateMode: false, generating: false }),
    themeSync: () => c4.session.getState().themeSync,
    wait: async () => {},
    now: () => 0,
    timeoutMs: 25000,
  }
  const applyRes = await parityThemes.runChatParityThemeAction(
    { requestId: 'cp-1', action: 'apply_saved_theme', args: { theme_id: PROFILE_B.id } },
    null,
    () => true,
    chatDeps,
  )
  assert.equal(applyRes.status, 'done', 'Case 4a: chat apply_saved_theme succeeded')
  const c4ApplyTheme = plain(c4.session.getState().buildSendOptions.theme)
  assert.deepEqual(c4ApplyTheme, { ...PROFILE_B.theme_payload, profile_id: PROFILE_B.id }, 'Case 4a: chat apply_saved_theme outgoing carries B profile_id')

  // Chat save_theme on a custom colour
  c4.session.handleBuildThemeChange({ mode: 'custom', primary_hex: '#224466' })
  const saveRes = await parityThemes.runChatParityThemeAction(
    { requestId: 'cp-2', action: 'save_theme', args: { name: 'Chat Saved Theme', set_standard: false } },
    null,
    () => true,
    chatDeps,
  )
  assert.equal(saveRes.status, 'done', 'Case 4b: chat save_theme succeeded')
  const c4SaveTheme = plain(c4.session.getState().buildSendOptions.theme)
  assert.deepEqual(c4SaveTheme, { mode: 'custom', primary_hex: '#224466', profile_id: 'prof-chat-saved-1' }, 'Case 4b: chat save_theme outgoing carries new profile_id')
  assert.equal(typeof parityLib.chatParityResult, 'function')
  c4.session.clearTimers()

  // Case 4c (Defect 4 / Probe 4c regression): Chat theme_directive (runThemeDirective) applying an explicit preset
  // with IDENTICAL colours to active saved theme A MUST clear activeBuildThemeProfile -> NO profile_id!
  {
    const c4Dir = page.createSession({ sessionId: 'sess-c4c', presentationId: 'pres-c4c' })
    c4Dir.session.hydrateStandard(PROFILE_A)
    assert.equal(c4Dir.session.getState().buildSendOptions.theme.profile_id, PROFILE_A.id)
    c4Dir.session.applyThemeDirectiveSelection({ mode: 'preset', preset_id: 'corporate_light' })
    assert.equal(c4Dir.session.getState().activeBuildThemeProfile, null, 'Case 4c: theme_directive clears activeBuildThemeProfile even on identical colours')
    assert.equal(c4Dir.session.getState().activeBuildThemeProfileForSelection, null)
    assert.equal('profile_id' in c4Dir.session.getState().buildSendOptions.theme, false, 'Case 4c: theme_directive outgoing drops profile_id')
    c4Dir.session.clearTimers()
  }

  // ---------------------------------------------------------------------------
  // CASE 5: Preset or own colour picked after B -> NO profile_id -> NO kit
  // ---------------------------------------------------------------------------
  const c5 = page.createSession({ sessionId: 'sess-c5', presentationId: 'pres-c5' })
  const ci5 = mountRealChatInput({
    env: { NEXT_PUBLIC_STUDIO_V4_SHELL: 'true', NEXT_PUBLIC_STUDIO_UPLOAD_FORMATS_NARROW: 'true' },
    savedThemes: [PROFILE_A, PROFILE_B],
    pageSession: c5.session,
    overrides,
  })
  await ci5.getMenu().menu.onRefresh()
  ci5.getMenu().menu.onSaved(PROFILE_B.id)
  assert.equal(c5.session.getState().buildSendOptions.theme.profile_id, PROFILE_B.id)

  // 5a. Pick different preset ('vibrant')
  ci5.getMenu().menu.onPreset('vibrant')
  const c5PresetTheme = plain(c5.session.getState().buildSendOptions.theme)
  assert.deepEqual(c5PresetTheme, { mode: 'preset', preset_id: 'vibrant' })
  assert.equal('profile_id' in c5PresetTheme, false, 'Case 5a: preset clears profile_id')
  const c5Handoffs = makeHandoffBundle(c5.session)
  assert.equal('profile_id' in c5Handoffs.request.theme, false)
  assert.equal('profile_id' in c5Handoffs.pendingSubmission.theme, false)

  // 5b. Pick SAME preset id as B ('modern_blue') explicitly -> STILL clears profile_id!
  ci5.getMenu().menu.onSaved(PROFILE_B.id)
  assert.equal(c5.session.getState().buildSendOptions.theme.profile_id, PROFILE_B.id)
  ci5.getMenu().menu.onPreset('modern_blue')
  const c5SamePresetTheme = plain(c5.session.getState().buildSendOptions.theme)
  assert.deepEqual(c5SamePresetTheme, { mode: 'preset', preset_id: 'modern_blue' })
  assert.equal('profile_id' in c5SamePresetTheme, false, 'Case 5b: picking same preset explicitly clears profile_id')

  // 5c. Partial custom hex after B -> clears active profile immediately -> NO profile_id!
  ci5.getMenu().menu.onSaved(PROFILE_B.id)
  assert.equal(c5.session.getState().buildSendOptions.theme.profile_id, PROFILE_B.id)
  ci5.getMenu().menu.onHex('#123')
  const c5PartialHexTheme = plain(c5.session.getState().buildSendOptions.theme)
  assert.equal('profile_id' in c5PartialHexTheme, false, 'Case 5c: partial custom hex clears profile_id')

  // 5d. Valid custom hex after B -> NO profile_id!
  ci5.getMenu().menu.onSaved(PROFILE_B.id)
  ci5.getMenu().menu.onHex('#123456')
  const c5CustomTheme = plain(c5.session.getState().buildSendOptions.theme)
  assert.deepEqual(c5CustomTheme, { mode: 'custom', primary_hex: '#123456' })
  assert.equal('profile_id' in c5CustomTheme, false, 'Case 5d: custom hex clears profile_id')

  // 5d2. Explicit custom hex with IDENTICAL colour to saved custom theme -> STILL clears profile_id! (REPAIR-GEMINI-C)
  const PROFILE_CUSTOM_SAVED = {
    id: 'prof-chat-saved-1',
    name: 'Chat Saved Theme',
    is_standard: false,
    theme_payload: { mode: 'custom', primary_hex: '#224466' },
  }
  const ci5Custom = mountRealChatInput({
    env: { NEXT_PUBLIC_STUDIO_V4_SHELL: 'true', NEXT_PUBLIC_STUDIO_UPLOAD_FORMATS_NARROW: 'true' },
    savedThemes: [PROFILE_A, PROFILE_CUSTOM_SAVED],
    pageSession: c5.session,
    overrides,
  })
  await ci5Custom.getMenu().menu.onRefresh()
  ci5Custom.getMenu().menu.onSaved(PROFILE_CUSTOM_SAVED.id)
  assert.equal(c5.session.getState().buildSendOptions.theme.profile_id, PROFILE_CUSTOM_SAVED.id)
  ci5Custom.getMenu().menu.onHex('#224466')
  const c5SameCustomHex = plain(c5.session.getState().buildSendOptions.theme)
  assert.deepEqual(c5SameCustomHex, { mode: 'custom', primary_hex: '#224466' })
  assert.equal('profile_id' in c5SameCustomHex, false, 'Case 5d2: explicit custom hex with identical colour clears active profile')

  // 5e. Clear theme chip -> Auto, NO profile_id
  ci5.getMenu().menu.onSaved(PROFILE_B.id)
  const { tree: chipTree } = ci5.getMenu()
  const clearChipBtn = ci5.findAll(chipTree, n => n.type === 'button' && n.props?.title === 'Clear theme')[0]
  assert.ok(clearChipBtn)
  clearChipBtn.props.onClick()
  assert.deepEqual(plain(c5.session.getState().buildSendOptions.theme), { mode: 'auto' })

  // 5f. Piece 118 drop refusal still intact on e3b918cf ChatInput
  const { tree: dropTree } = ci5.getMenu()
  const dropZone = ci5.findAll(dropTree, n => typeof n.props?.onDrop === 'function')[0]
  assert.ok(dropZone)
  dropZone.props.onDrop({
    preventDefault: () => {},
    stopPropagation: () => {},
    dataTransfer: { files: [{ name: 'old-memo.doc', size: 128, type: 'application/msword' }] },
  })
  assert.equal(ci5.getSessionRequests(), 0, 'Piece 118 drop refusal intact')
  c5.session.clearTimers()

  // ---------------------------------------------------------------------------
  // Director Batch 1: verify Cases 1-6 + generate REAL Director restored payloads for Cases 7 & 8!
  // ---------------------------------------------------------------------------
  const dir1 = runDirectorBatch({
    profiles: dirProfiles,
    cases: [
      { id: 'c1_auto', user_id: USER_1, theme: c1AutoBeforeHydrate, selected_brand_enabled: true },
      { id: 'c1_hydrated_a', user_id: USER_1, theme: c1BuildTheme, selected_brand_enabled: true },
      { id: 'c2_b', user_id: USER_1, theme: c2BuildTheme, selected_brand_enabled: true, build_restored: true, restore_request_id: 'req-b', presentation_id: 'pres-open-1' },
      { id: 'c2_b_off', user_id: USER_1, theme: c2BuildTheme, selected_brand_enabled: false, build_restored: true, restore_request_id: 'req-b-off', presentation_id: 'pres-open-off' },
      { id: 'c2_b_same_palette', user_id: USER_1, theme: { ...PROFILE_B_SAME_PALETTE.theme_payload, profile_id: PROFILE_B_SAME_PALETTE.id }, selected_brand_enabled: true, build_restored: true, restore_request_id: 'req-b-same', presentation_id: 'pres-same' },
      { id: 'c3_reload_b', user_id: USER_1, theme: c3BuildTheme, selected_brand_enabled: true },
      { id: 'c4_chat_apply_b', user_id: USER_1, theme: c4ApplyTheme, selected_brand_enabled: true },
      { id: 'c4_chat_save', user_id: USER_1, theme: c4SaveTheme, selected_brand_enabled: true },
      { id: 'c5_preset', user_id: USER_1, theme: c5PresetTheme, selected_brand_enabled: true },
      { id: 'c5_same_preset', user_id: USER_1, theme: c5SamePresetTheme, selected_brand_enabled: true },
      { id: 'c5_custom', user_id: USER_1, theme: c5CustomTheme, selected_brand_enabled: true },
      { id: 'c6_deleted', user_id: USER_1, theme: { ...PROFILE_B.theme_payload, profile_id: 'prof-046-deleted' }, selected_brand_enabled: true, build_restored: true, restore_request_id: 'req-del', presentation_id: 'pres-del' },
      { id: 'c6_foreign', user_id: USER_1, theme: { mode: 'preset', preset_id: 'executive', profile_id: 'prof-046-foreign' }, selected_brand_enabled: true },
      { id: 'c6_cleared', user_id: USER_1, theme: { mode: 'preset', preset_id: 'vibrant', profile_id: 'prof-046-cleared' }, selected_brand_enabled: true },
      { id: 'c7_never_picked', user_id: USER_1, theme: { mode: 'auto' }, selected_brand_enabled: true, build_restored: true, restore_request_id: 'none', presentation_id: 'pres-none' },
    ],
  })

  // Assert Cases 1-6 against REAL Director 5a53b92c outputs!
  assert.deepEqual(dir1.c1_auto.kit, BRAND_A, 'Director ON Case 1 (auto pre-hydrate): resolves kit A')
  assert.deepEqual(dir1.c1_hydrated_a.kit, BRAND_A, 'Director ON Case 1 (Standard A hydrated): resolves kit A')
  assert.deepEqual(dir1.c2_b.kit, BRAND_B, 'Director ON Case 2 (B picked): resolves kit B')
  assert.equal('profile_id' in dir1.c2_b.model_input && 'brand' in dir1.c2_b.model_input, false, 'selection_without_lookup_metadata strips profile_id & brand')
  assert.equal('profile_id' in dir1.c2_b.model_input, false, 'model input never carries profile_id')
  assert.equal('profile_id' in dir1.c2_b_off.normalized, false, 'CA2-2481 §C.4: Director OFF drops outgoing profile_id cleanly')
  assert.deepEqual(dir1.c3_reload_b.kit, BRAND_B, 'Director ON Case 3 (B after reload): resolves kit B')
  assert.deepEqual(dir1.c4_chat_apply_b.kit, BRAND_B, 'Director ON Case 4a (chat apply_saved_theme B): resolves kit B')
  assert.deepEqual(dir1.c4_chat_save.kit, BRAND_SAVED, 'Director ON Case 4b (chat save_theme): resolves saved theme kit')
  assert.equal(dir1.c5_preset.kit, null, 'Director ON Case 5a (preset after B): resolves NO kit (never Standard A)')
  assert.equal(dir1.c5_same_preset.kit, null, 'Director ON Case 5b (same preset explicitly after B): resolves NO kit')
  assert.equal(dir1.c5_custom.kit, null, 'Director ON Case 5c (own colour after B): resolves NO kit')
  assert.equal(dir1.c6_deleted.kit, null, 'Director ON Case 6a (B deleted): resolves none (never Standard A)')
  assert.equal(dir1.c6_foreign.kit, null, 'Director ON Case 6b (B belongs to another owner): resolves none')
  assert.equal(dir1.c6_cleared.kit, null, 'Director ON Case 6c (B brand cleared): resolves none (never Standard A)')

  // ---------------------------------------------------------------------------
  // CASE 7: Page opened in another browser receiving Director's REAL `restored` theme carrying B's profile_id
  // ---------------------------------------------------------------------------
  assert.equal(dir1.c2_b.restored.theme.profile_id, PROFILE_B.id, 'Director restored_theme_payload carries B profile_id')
  const c7 = page.createSession({
    sessionId: 'sess-046',
    presentationId: 'pres-open-1',
    listThemes: async () => ({ themes: [PROFILE_A, PROFILE_B], count: 2 }),
  })
  await c7.session.deliverRestoredFrame({ type: 'theme_sync', session_id: 'sess-046', payload: dir1.c2_b.restored })
  assert.equal('profile_id' in c7.session.getState().buildThemeSelection, false, 'Case 7: restored BuildThemeSelection has no profile_id')
  assert.equal(c7.session.getState().activeBuildThemeProfileForSelection?.id, PROFILE_B.id, 'Case 7: another browser matched saved theme B from restored profile_id')
  assert.equal(c7.sentSetThemes.length, 0, 'Case 7: restoring in another browser sends 0 set_theme')
  c7.session.requestThemeSyncForPresentation('pres-open-1')
  assert.equal(c7.sentSetThemes.length, 0, 'Case 7: deck-theme effect after restore sends 0 set_theme')
  const c7BuildTheme = plain(c7.session.getState().buildSendOptions.theme)
  const c7Handoffs = makeHandoffBundle(c7.session)
  assert.deepEqual(c7BuildTheme, { ...PROFILE_B.theme_payload, profile_id: PROFILE_B.id }, 'Case 7: another browser outgoing carries B profile_id')
  assert.deepEqual(plain(c7Handoffs.request.theme), { ...PROFILE_B.theme_payload, profile_id: PROFILE_B.id })
  assert.deepEqual(plain(c7Handoffs.pendingSubmission.theme), { ...PROFILE_B.theme_payload, profile_id: PROFILE_B.id })
  c7.session.clearTimers()

  // Case 7b: Same-palette collision in another browser (Standard A hydrated before Director restores B_SAME_PALETTE)
  const c7Same = page.createSession({
    sessionId: 'sess-046',
    presentationId: 'pres-same',
    listThemes: async () => ({ themes: [PROFILE_A, PROFILE_B_SAME_PALETTE], count: 2 }),
  })
  c7Same.session.hydrateStandard(PROFILE_A)
  assert.equal(c7Same.session.getState().activeBuildThemeProfileForSelection?.id, PROFILE_A.id)
  await c7Same.session.deliverRestoredFrame({ type: 'theme_sync', session_id: 'sess-046', payload: dir1.c2_b_same_palette.restored })
  assert.equal(c7Same.session.getState().activeBuildThemeProfileForSelection?.id, PROFILE_B_SAME_PALETTE.id, 'Case 7b: same-palette restore switches active profile from A to B_SAME_PALETTE')
  assert.equal(c7Same.sentSetThemes.length, 0)
  const c7SameBuildTheme = plain(c7Same.session.getState().buildSendOptions.theme)
  c7Same.session.clearTimers()

  // Case 7c: Another browser receives deleted/unknown profile_id -> NOT found in saved themes -> NO number (never invents one!)
  const c7Missing = page.createSession({
    sessionId: 'sess-046',
    presentationId: 'pres-del',
    listThemes: async () => ({ themes: [PROFILE_A], count: 1 }),
  })
  await c7Missing.session.deliverRestoredFrame({ type: 'theme_sync', session_id: 'sess-046', payload: dir1.c6_deleted.restored })
  assert.equal(c7Missing.session.getState().activeBuildThemeProfileForSelection, null, 'Case 7c: missing restored profile_id yields null (no invented number)')
  assert.equal(c7Missing.sentSetThemes.length, 0, 'Case 7c: missing restored profile_id sends 0 set_theme')
  const c7MissingBuildTheme = plain(c7Missing.session.getState().buildSendOptions.theme)
  assert.equal('profile_id' in c7MissingBuildTheme, false, 'Case 7c: missing restored profile_id sends NO profile_id')
  c7Missing.session.clearTimers()

  // Case 7d: Never-picked `:none` restore -> stays Auto, no active profile, 0 set_theme
  const c7None = page.createSession({
    sessionId: 'sess-046',
    presentationId: 'pres-none',
    listThemes: async () => ({ themes: [PROFILE_A, PROFILE_B], count: 2 }),
  })
  await c7None.session.deliverRestoredFrame({ type: 'theme_sync', session_id: 'sess-046', payload: dir1.c7_never_picked.restored })
  assert.deepEqual(plain(c7None.session.getState().buildThemeSelection), { mode: 'auto' })
  assert.equal(c7None.session.getState().activeBuildThemeProfileForSelection, null)
  assert.equal(c7None.sentSetThemes.length, 0)
  c7None.session.clearTimers()

  // Case 7e (REPAIR-GEMINI-C L20): Restored profile_id whose saved profile payload DOES NOT MATCH the adopted selection
  // -> MUST NOT set active profile (no match = no ID; never accept mismatched payload)!
  const c7Mismatch = page.createSession({
    sessionId: 'sess-046',
    presentationId: 'pres-open-1',
    listThemes: async () => ({
      themes: [
        PROFILE_A,
        { ...PROFILE_B, theme_payload: { mode: 'custom', primary_hex: '#991122' } }, // same ID, DIFFERENT payload!
      ],
      count: 2,
    }),
  })
  await c7Mismatch.session.deliverRestoredFrame({ type: 'theme_sync', session_id: 'sess-046', payload: dir1.c2_b.restored })
  assert.equal(c7Mismatch.session.getState().activeBuildThemeProfile, null, 'Case 7e: mismatched saved payload does not set activeBuildThemeProfile')
  assert.equal(c7Mismatch.session.getState().activeBuildThemeProfileForSelection, null, 'Case 7e: mismatched saved payload rejects active profile')
  assert.equal('profile_id' in c7Mismatch.session.getState().buildSendOptions.theme, false, 'Case 7e: mismatched payload sends NO profile_id')
  assert.equal(c7Mismatch.sentSetThemes.length, 0)
  c7Mismatch.session.clearTimers()

  // Case 7f (REPAIR-GEMINI-C L20): Restored frame WITHOUT profile_id in another browser -> NEVER infer ID from colours alone!
  const c7NoId = page.createSession({
    sessionId: 'sess-046',
    presentationId: 'pres-open-off',
    listThemes: async () => ({ themes: [PROFILE_A, PROFILE_B], count: 2 }),
  })
  await c7NoId.session.deliverRestoredFrame({ type: 'theme_sync', session_id: 'sess-046', payload: dir1.c2_b_off.restored })
  assert.equal(c7NoId.session.getState().activeBuildThemeProfileForSelection, null, 'Case 7f: never infer profile_id from colours alone')
  assert.equal('profile_id' in c7NoId.session.getState().buildSendOptions.theme, false)
  assert.equal(c7NoId.sentSetThemes.length, 0)
  c7NoId.session.clearTimers()

  // Case 7f2 (Defect 2 / Probes 3c & 3d regression): Another browser pre-hydrates Standard Theme A (`corporate_light`, `prof-a`)
  // BEFORE WS `restored` arrives with NO `profile_id` (3c) OR INVALID `profile_id: '../evil'` (3d) -> MUST clear `prof-a`!
  // Also verifies same-browser reload with Director switch OFF preserves `sessionStorage`-restored profile (`0 listThemes()` calls).
  {
    let listCalls3c = 0
    const c7PreNoId = page.createSession({
      sessionId: 'sess-046',
      presentationId: 'pres-3c',
      getStandardTheme: async () => PROFILE_A,
      listThemes: async () => { listCalls3c += 1; return { themes: [PROFILE_A], count: 1 } },
    })
    await c7PreNoId.session.runStandardHydrateEffect()
    assert.equal(c7PreNoId.session.getState().activeBuildThemeProfileForSelection?.id, PROFILE_A.id)
    await c7PreNoId.session.deliverRestoredFrame({
      type: 'theme_sync',
      session_id: 'sess-046',
      payload: { request_id: 'restore:sess-046:req-preset-cl', status: 'restored', presentation_id: 'pres-3c', theme: { mode: 'preset', preset_id: 'corporate_light' }, applied: true, desired_status: 'applied' },
    })
    assert.equal(listCalls3c, 0, 'Case 7f2(3c): no profile_id skips listThemes')
    assert.equal(c7PreNoId.session.getState().activeBuildThemeProfile, null, 'Case 7f2(3c): clears pre-hydrated Standard A when restored has no profile_id')
    assert.equal('profile_id' in c7PreNoId.session.getState().buildSendOptions.theme, false)
    assert.equal(c7PreNoId.sentSetThemes.length, 0)
    c7PreNoId.session.clearTimers()

    let listCalls3d = 0
    const c7PreInvalid = page.createSession({
      sessionId: 'sess-046',
      presentationId: 'pres-3d',
      getStandardTheme: async () => PROFILE_A,
      listThemes: async () => { listCalls3d += 1; return { themes: [PROFILE_A], count: 1 } },
    })
    await c7PreInvalid.session.runStandardHydrateEffect()
    assert.equal(c7PreInvalid.session.getState().activeBuildThemeProfileForSelection?.id, PROFILE_A.id)
    await c7PreInvalid.session.deliverRestoredFrame({
      type: 'theme_sync',
      session_id: 'sess-046',
      payload: { request_id: 'restore:sess-046:req-bad-id', status: 'restored', presentation_id: 'pres-3d', theme: { mode: 'preset', preset_id: 'corporate_light', profile_id: '../evil' }, applied: true, desired_status: 'applied' },
    })
    assert.equal(listCalls3d, 0, 'Case 7f2(3d): invalid profile_id skips listThemes')
    assert.equal(c7PreInvalid.session.getState().activeBuildThemeProfile, null, 'Case 7f2(3d): clears pre-hydrated Standard A when restored has invalid profile_id')
    assert.equal('profile_id' in c7PreInvalid.session.getState().buildSendOptions.theme, false)
    assert.equal(c7PreInvalid.sentSetThemes.length, 0)
    c7PreInvalid.session.clearTimers()

    // Same-browser reload with Director switch OFF (sessionStorage already holds PROFILE_A): preserves PROFILE_A, 0 listThemes calls
    const sameBrowserStore = new Map()
    const c7SameBrowserSeed = page.createSession({ sessionId: 'sess-046', presentationId: 'pres-off-reload', storageMap: sameBrowserStore })
    c7SameBrowserSeed.session.handleActiveBuildThemeProfileChange(PROFILE_A)
    c7SameBrowserSeed.session.handleBuildThemeChange(PROFILE_A.theme_payload)
    c7SameBrowserSeed.session.persistSessionOptions(USER_1, 'sess-046')
    c7SameBrowserSeed.session.clearTimers()

    let listCallsOff = 0
    const c7SameBrowserReload = page.createSession({
      sessionId: 'sess-046',
      presentationId: 'pres-off-reload',
      storageMap: sameBrowserStore,
      listThemes: async () => { listCallsOff += 1; return { themes: [PROFILE_A], count: 1 } },
    })
    await c7SameBrowserReload.session.runSessionOptionsRestoreEffect()
    assert.equal(c7SameBrowserReload.session.getState().activeBuildThemeProfileForSelection?.id, PROFILE_A.id)
    await c7SameBrowserReload.session.deliverRestoredFrame({
      type: 'theme_sync',
      session_id: 'sess-046',
      payload: { request_id: 'restore:sess-046:req-off', status: 'restored', presentation_id: 'pres-off-reload', theme: { mode: 'preset', preset_id: 'corporate_light' }, applied: true, desired_status: 'applied' },
    })
    assert.equal(listCallsOff, 0)
    assert.equal(c7SameBrowserReload.session.getState().activeBuildThemeProfileForSelection?.id, PROFILE_A.id, 'Same-browser Director-OFF reload preserves sessionStorage profile')
    c7SameBrowserReload.session.clearTimers()
  }

  // Case 7g (REPAIR-GEMINI-C L20 + Defect 3 / Probe 3b regression):
  // Late listThemes() lookup IGNORED after (1) local choice, (2) session change, (3) newer restore,
  // AND (4) profile-only local clear (delete worn theme / onSaved('') / partial hex -> handleActiveBuildThemeProfileChange(null))!
  {
    let resolveLateProfileOnly
    const c7LateProfileOnly = page.createSession({
      sessionId: 'sess-046',
      presentationId: 'pres-open-1',
      listThemes: () => new Promise(r => { resolveLateProfileOnly = r }),
    })
    c7LateProfileOnly.session.startRestoredFrame({ type: 'theme_sync', session_id: 'sess-046', payload: dir1.c2_b.restored })
    // User deletes worn saved theme / clears saved theme / types partial custom hex -> ONLY handleActiveBuildThemeProfileChange(null) runs!
    c7LateProfileOnly.session.handleActiveBuildThemeProfileChange(null)
    resolveLateProfileOnly({ themes: [PROFILE_A, PROFILE_B], count: 2 })
    await new Promise(r => setTimeout(r, 0))
    assert.equal(c7LateProfileOnly.session.getState().activeBuildThemeProfile, null, 'Case 7g(4 / Probe 3b): stale listThemes does not resurrect profile after handleActiveBuildThemeProfileChange(null)')
    assert.equal(c7LateProfileOnly.session.getState().activeBuildThemeProfileForSelection, null)
    assert.equal('profile_id' in c7LateProfileOnly.session.getState().buildSendOptions.theme, false)
    c7LateProfileOnly.session.clearTimers()
  }
  {
    let resolveLate1
    const c7LateLocal = page.createSession({
      sessionId: 'sess-046',
      presentationId: 'pres-open-1',
      listThemes: () => new Promise(r => { resolveLate1 = r }),
    })
    c7LateLocal.session.startRestoredFrame({ type: 'theme_sync', session_id: 'sess-046', payload: dir1.c2_b.restored })
    // User makes a local choice BEFORE listThemes resolves
    c7LateLocal.session.handleActiveBuildThemeProfileChange(null)
    c7LateLocal.session.handleBuildThemeChange({ mode: 'preset', preset_id: 'vibrant' })
    resolveLate1({ themes: [PROFILE_A, PROFILE_B], count: 2 })
    await new Promise(r => setTimeout(r, 0))
    assert.equal(c7LateLocal.session.getState().activeBuildThemeProfileForSelection, null, 'Case 7g(1): late lookup ignored after local choice')
    assert.deepEqual(plain(c7LateLocal.session.getState().buildThemeSelection), { mode: 'preset', preset_id: 'vibrant' })
    c7LateLocal.session.clearTimers()
  }
  {
    let resolveLate2
    const c7LateSession = page.createSession({
      sessionId: 'sess-046',
      presentationId: 'pres-open-1',
      listThemes: () => new Promise(r => { resolveLate2 = r }),
    })
    c7LateSession.session.startRestoredFrame({ type: 'theme_sync', session_id: 'sess-046', payload: dir1.c2_b.restored })
    // Session switches BEFORE listThemes resolves
    c7LateSession.session.switchSession('sess-other-999')
    resolveLate2({ themes: [PROFILE_A, PROFILE_B], count: 2 })
    await new Promise(r => setTimeout(r, 0))
    assert.equal(c7LateSession.session.getState().activeBuildThemeProfileForSelection, null, 'Case 7g(2): late lookup ignored after session change')
    c7LateSession.session.clearTimers()
  }
  {
    const pendingResolvers = []
    const c7LateNewer = page.createSession({
      sessionId: 'sess-046',
      presentationId: 'pres-open-1',
      listThemes: () => new Promise(r => { pendingResolvers.push(r) }),
    })
    // First restore (B) starts slow listThemes #1
    c7LateNewer.session.startRestoredFrame({ type: 'theme_sync', session_id: 'sess-046', payload: dir1.c2_b.restored })
    // Socket reconnects -> newer restore (B_SAME_PALETTE) arrives and starts listThemes #2
    c7LateNewer.session.resetRestoreGateForNewSocket()
    c7LateNewer.session.startRestoredFrame({ type: 'theme_sync', session_id: 'sess-046', payload: dir1.c2_b_same_palette.restored })
    assert.equal(pendingResolvers.length, 2)
    // Newer lookup #2 resolves FIRST -> sets B_SAME_PALETTE
    pendingResolvers[1]({ themes: [PROFILE_A, PROFILE_B, PROFILE_B_SAME_PALETTE], count: 3 })
    await new Promise(r => setTimeout(r, 0))
    assert.equal(c7LateNewer.session.getState().activeBuildThemeProfileForSelection?.id, PROFILE_B_SAME_PALETTE.id)
    // Older lookup #1 resolves LATE (with a different/missing list) -> MUST be ignored!
    pendingResolvers[0]({ themes: [PROFILE_B], count: 1 })
    await new Promise(r => setTimeout(r, 0))
    assert.equal(c7LateNewer.session.getState().activeBuildThemeProfileForSelection?.id, PROFILE_B_SAME_PALETTE.id, 'Case 7g(3): late lookup ignored after newer restore')
    c7LateNewer.session.clearTimers()
  }

  // Verify Case 7 outgoing payloads against REAL Director 5a53b92c
  const dir2 = runDirectorBatch({
    profiles: dirProfiles,
    cases: [
      { id: 'c7_b', user_id: USER_1, theme: c7BuildTheme, selected_brand_enabled: true },
      { id: 'c7_same', user_id: USER_1, theme: c7SameBuildTheme, selected_brand_enabled: true },
      { id: 'c7_missing', user_id: USER_1, theme: c7MissingBuildTheme, selected_brand_enabled: true },
    ],
  })
  assert.deepEqual(dir2.c7_b.kit, BRAND_B, 'Director ON Case 7 (another browser): resolves kit B')
  assert.deepEqual(dir2.c7_same.kit, BRAND_B, 'Director ON Case 7b (another browser same-palette): resolves kit B')
  assert.equal(dir2.c7_missing.kit, null, 'Director ON Case 7c (another browser missing profile): resolves none')

  // ---------------------------------------------------------------------------
  // CASE 8: Open deck with Director switch OFF AND ON:
  //   picking the same theme it already wears, AND deleting the worn saved theme from the list
  //   -> themeSelectionFingerprint unchanged -> ZERO set_theme sent, ZERO writes to Layout!
  // ---------------------------------------------------------------------------
  for (const [modeLabel, restoredPayload, presId] of [
    ['Director switch OFF', dir1.c2_b_off.restored, 'pres-open-off'],
    ['Director switch ON', dir1.c2_b.restored, 'pres-open-1'],
  ]) {
    const c8 = page.createSession({
      sessionId: 'sess-046',
      presentationId: presId,
      listThemes: async () => ({ themes: [PROFILE_A, PROFILE_B], count: 2 }),
    })
    await c8.session.deliverRestoredFrame({ type: 'theme_sync', session_id: 'sess-046', payload: restoredPayload })
    const fpRestored = page.tb.themeSelectionFingerprint(c8.session.getState().buildThemeSelection)
    assert.equal(c8.sentSetThemes.length, 0, `Case 8 (${modeLabel}): 0 set_theme on restore`)

    const ci8 = mountRealChatInput({
      env: { NEXT_PUBLIC_STUDIO_V4_SHELL: 'true', NEXT_PUBLIC_STUDIO_UPLOAD_FORMATS_NARROW: 'true' },
      savedThemes: [PROFILE_A, PROFILE_B],
      pageSession: c8.session,
      overrides,
    })
    await ci8.getMenu().menu.onRefresh()

    // 8a. Pick the SAME saved theme B the deck already wears -> fingerprint identical -> 0 set_theme!
    ci8.getMenu().menu.onSaved(PROFILE_B.id)
    const fpAfterRepick = page.tb.themeSelectionFingerprint(c8.session.getState().buildThemeSelection)
    assert.equal(fpAfterRepick, fpRestored, `Case 8a (${modeLabel}): repicking worn theme keeps identical fingerprint`)
    const repickSync = c8.session.requestThemeSyncForPresentation(presId)
    assert.equal(repickSync.ok, true)
    assert.equal(c8.sentSetThemes.length, 0, `Case 8a (${modeLabel}): repicking worn theme sends 0 set_theme (0 Layout writes)`)

    // 8b. Delete the worn saved theme B from the list -> active profile cleared, fingerprint IDENTICAL -> 0 set_theme!
    ci8.getMenu().menu.onDelete(PROFILE_B.id)
    await new Promise(r => setTimeout(r, 0))
    assert.equal(c8.session.getState().activeBuildThemeProfileForSelection, null, `Case 8b (${modeLabel}): deleting worn theme clears active profile`)
    const fpAfterDelete = page.tb.themeSelectionFingerprint(c8.session.getState().buildThemeSelection)
    assert.equal(fpAfterDelete, fpRestored, `Case 8b (${modeLabel}): deleting worn theme keeps identical fingerprint`)
    const deleteSync = c8.session.requestThemeSyncForPresentation(presId)
    assert.equal(deleteSync.ok, true)
    assert.equal(c8.sentSetThemes.length, 0, `Case 8b (${modeLabel}): deleting worn theme sends 0 set_theme (0 Layout writes)`)
    assert.equal('profile_id' in c8.session.getState().buildSendOptions.theme, false, `Case 8b (${modeLabel}): post-delete outgoing drops profile_id`)

    // 8c (REPAIR-GEMINI-C L24 positive control): ONE real colour change on open deck DOES send 1 set_theme!
    ci8.getMenu().menu.onHex('#0a7d4f')
    const fpAfterRealColor = page.tb.themeSelectionFingerprint(c8.session.getState().buildThemeSelection)
    assert.notEqual(fpAfterRealColor, fpRestored, `Case 8c (${modeLabel}): real colour change changes fingerprint`)
    const colorSync = c8.session.requestThemeSyncForPresentation(presId)
    assert.equal(colorSync.ok, true)
    assert.equal(c8.sentSetThemes.length, 1, `Case 8c (${modeLabel}): positive control real colour change sends exactly 1 set_theme`)
    assert.deepEqual(c8.sentSetThemes[0].theme, { mode: 'custom', primary_hex: '#0a7d4f' })
    assert.equal('profile_id' in c8.sentSetThemes[0].theme, false)
    c8.session.clearTimers()
  }

  // ---------------------------------------------------------------------------
  // CASE 8d (REPAIR-GEMINI-C L24): Change A to a visually identical B_SAME_PALETTE
  //   -> 0 set_theme on open deck, next build uses B_SAME_PALETTE's kit B when Director ON!
  // ---------------------------------------------------------------------------
  const dirA = runDirectorBatch({
    profiles: dirProfiles,
    cases: [
      { id: 'a_restored', user_id: USER_1, theme: { ...PROFILE_A.theme_payload, profile_id: PROFILE_A.id }, selected_brand_enabled: true, build_restored: true, restore_request_id: 'req-a', presentation_id: 'pres-same-ab' },
    ],
  })
  const c8Same = page.createSession({
    sessionId: 'sess-046',
    presentationId: 'pres-same-ab',
    listThemes: async () => ({ themes: [PROFILE_A, PROFILE_B_SAME_PALETTE], count: 2 }),
  })
  await c8Same.session.deliverRestoredFrame({ type: 'theme_sync', session_id: 'sess-046', payload: dirA.a_restored.restored })
  assert.equal(c8Same.session.getState().activeBuildThemeProfileForSelection?.id, PROFILE_A.id)
  const fpA = page.tb.themeSelectionFingerprint(c8Same.session.getState().buildThemeSelection)

  const ci8Same = mountRealChatInput({
    env: { NEXT_PUBLIC_STUDIO_V4_SHELL: 'true', NEXT_PUBLIC_STUDIO_UPLOAD_FORMATS_NARROW: 'true' },
    savedThemes: [PROFILE_A, PROFILE_B_SAME_PALETTE],
    pageSession: c8Same.session,
    overrides,
  })
  await ci8Same.getMenu().menu.onRefresh()
  // Switch from A to visually identical B_SAME_PALETTE
  ci8Same.getMenu().menu.onSaved(PROFILE_B_SAME_PALETTE.id)
  assert.equal(page.tb.themeSelectionFingerprint(c8Same.session.getState().buildThemeSelection), fpA, 'Case 8d: visually identical A -> B keeps identical fingerprint')
  c8Same.session.requestThemeSyncForPresentation('pres-same-ab')
  assert.equal(c8Same.sentSetThemes.length, 0, 'Case 8d: visually identical A -> B sends 0 set_theme')
  const nextBuildAfterAB = plain(c8Same.session.getState().buildSendOptions.theme)
  const nextHandoffsAfterAB = makeHandoffBundle(c8Same.session)
  assert.deepEqual(nextBuildAfterAB, { ...PROFILE_B_SAME_PALETTE.theme_payload, profile_id: PROFILE_B_SAME_PALETTE.id })
  assert.deepEqual(plain(nextHandoffsAfterAB.request.theme), { ...PROFILE_B_SAME_PALETTE.theme_payload, profile_id: PROFILE_B_SAME_PALETTE.id })
  assert.deepEqual(plain(nextHandoffsAfterAB.pendingSubmission.theme), { ...PROFILE_B_SAME_PALETTE.theme_payload, profile_id: PROFILE_B_SAME_PALETTE.id })
  const dirAfterAB = runDirectorBatch({
    profiles: dirProfiles,
    cases: [
      { id: 'after_ab_on', user_id: USER_1, theme: nextBuildAfterAB, selected_brand_enabled: true },
      { id: 'same_custom_hex', user_id: USER_1, theme: c5SameCustomHex, selected_brand_enabled: true },
    ],
  })
  assert.deepEqual(dirAfterAB.after_ab_on.kit, BRAND_B, 'Case 8d: visually identical A -> B next build resolves kit B (not A) when Director ON')
  assert.equal(dirAfterAB.same_custom_hex.kit, null, 'Case 5d2: explicit custom hex with identical colour resolves no kit when Director ON')
  c8Same.session.clearTimers()

  // ---------------------------------------------------------------------------
  // Preview isolation: B preview via real getBrandKit + BrandKitSavedDetails + real brand route;
  // clearing B (?clear=1) while A is Standard NEVER restores A
  // ---------------------------------------------------------------------------
  const directorBrands = new Map()
  const dbRows = new Map([[`id:${USER_1}`, USER_1], ['email:owner@example.test', USER_1]])
  const routeHarness = makeBrandRouteHarness({
    env: { NEXT_PUBLIC_STUDIO_BRAND_KIT: 'true', STUDIO_DIRECTOR_REST_SIGN_ALL_ENABLED: 'true' },
    session: { user: { id: USER_1, email: 'owner@example.test' } },
    dbRows,
    overrides,
    directorFetch: async call => {
      const m = call.url.match(/\/api\/users\/([^/]+)\/themes\/([^/]+)\/brand$/)
      assert.ok(m)
      const key = `${decodeURIComponent(m[1])}:${decodeURIComponent(m[2])}`
      if (call.method === 'PUT') {
        const parsed = JSON.parse(call.body)
        const stored = Object.keys(parsed).length === 0 ? null : parsed
        directorBrands.set(key, stored)
        return { status: 200, body: { id: decodeURIComponent(m[2]), brand: stored } }
      }
      if (!directorBrands.has(key)) return { status: 404, body: { detail: 'theme not found' } }
      return { status: 200, body: { id: decodeURIComponent(m[2]), brand: directorBrands.get(key) } }
    },
  })
  assert.equal((await routeHarness.put(PROFILE_A.id, BRAND_A)).status, 200)
  assert.equal((await routeHarness.put(PROFILE_B.id, BRAND_B)).status, 200)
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
  assert.equal(previewB.value?.logo_url, LOGO_B)
  assert.notEqual(previewB.value?.logo_url, LOGO_A)

  const renderSavedDetails = brandValue => {
    const viewState = brandValue && Object.keys(brandValue).length ? { status: 'ok', brand: brandValue } : { status: 'none' }
    const panelReact = { ...React, useState: () => [viewState, () => {}], useEffect: () => {} }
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
  assert.ok(htmlB.includes(LOGO_B))
  assert.equal(htmlB.includes(LOGO_A), false)

  assert.equal((await routeHarness.put(PROFILE_B.id, {}, '?clear=1')).status, 200)
  const previewBAfterClear = await brandHook.getBrandKit(PROFILE_B.id)
  assert.equal(previewBAfterClear.value, null, 'cleared B returns null (never restores Standard A)')
  const htmlBAfterClear = renderSavedDetails(previewBAfterClear.value)
  assert.ok(htmlBAfterClear.includes('data-brand-saved="none"'))
  assert.equal(htmlBAfterClear.includes(LOGO_A), false)
  assert.equal((await brandHook.getBrandKit(PROFILE_A.id)).value?.logo_url, LOGO_A)
}

async function checkBrandSigned(overrides = {}) {
  const UID = USER_1
  const EMAIL = 'owner@example.test'
  const HOSTILE = 'attacker@example.test'
  const SPECIAL_ID = 'theme beta/1'
  const ENCODED_ID = encodeURIComponent(SPECIAL_ID)
  const dbRows = new Map([[`id:${UID}`, UID], [`email:${EMAIL}`, UID], [`email:${HOSTILE}`, 'cm-attacker']])

  // 1. Switch OFF parity: NEXT_PUBLIC_STUDIO_BRAND_KIT OFF -> 404 before session, DB, or fetch
  for (const val of NOT_TRUE) {
    const env = val === undefined ? { STUDIO_DIRECTOR_REST_SIGN_ALL_ENABLED: 'true' } : { NEXT_PUBLIC_STUDIO_BRAND_KIT: val, STUDIO_DIRECTOR_REST_SIGN_ALL_ENABLED: 'true' }
    const h = makeBrandRouteHarness({ env, session: { user: { email: EMAIL } }, dbRows, directorFetch: () => assert.fail('must not fetch when brand kit OFF'), overrides })
    assert.equal((await h.get('prof-b')).status, 404)
    assert.equal((await h.put('prof-b', BRAND_B)).status, 404)
    assert.equal(h.state.sessionReads, 0)
    assert.equal(h.state.dbReads, 0)
    assert.equal(h.state.fetches.length, 0)
  }

  // 2. STUDIO_DIRECTOR_REST_SIGN_ALL_ENABLED OFF parity: 0 DB reads, 0 fallback on GET 404, legacy signing preserved
  for (const val of NOT_TRUE) {
    const env = val === undefined
      ? { NEXT_PUBLIC_STUDIO_BRAND_KIT: 'true', DECKSTER_REST_ENTITLEMENT_HEADER_ENABLED: 'true' }
      : { NEXT_PUBLIC_STUDIO_BRAND_KIT: 'true', DECKSTER_REST_ENTITLEMENT_HEADER_ENABLED: 'true', STUDIO_DIRECTOR_REST_SIGN_ALL_ENABLED: val }
    const h = makeBrandRouteHarness({ env, session: { user: { email: EMAIL } }, dbRows, directorFetch: () => ({ status: 404, body: { detail: 'not found' } }), overrides })
    assert.equal((await h.get('prof-b')).status, 404)
    assert.equal(h.state.dbReads, 0)
    assert.equal(h.state.fetches.length, 1)
    assert.equal(h.state.fetches[0].url, `https://director.test/api/users/${encodeURIComponent(EMAIL)}/themes/prof-b/brand`)
    verifyRestEntitlement(h.state.fetches[0].headers['X-Deckster-Entitlement'], { secret: h.secret, expectedSub: EMAIL, expectedMethod: 'GET' })
  }
  {
    const h = makeBrandRouteHarness({ env: { NEXT_PUBLIC_STUDIO_BRAND_KIT: 'true' }, session: { user: { email: EMAIL } }, dbRows, directorFetch: () => ({ status: 200, body: { id: 'prof-b', brand: BRAND_B } }), overrides })
    assert.equal((await h.get('prof-b')).status, 200)
    assert.equal(h.state.dbReads, 0)
    assert.equal(h.state.fetches[0].headers['X-Deckster-Entitlement'], undefined)
  }

  // 3. SIGN_ALL ON: GET hit resolves email-only session to DB user ID & signs exact encoded path
  {
    const h = makeBrandRouteHarness({ env: { NEXT_PUBLIC_STUDIO_BRAND_KIT: 'true', STUDIO_DIRECTOR_REST_SIGN_ALL_ENABLED: 'true' }, session: { user: { email: EMAIL } }, dbRows, directorFetch: () => ({ status: 200, body: { id: SPECIAL_ID, brand: BRAND_B } }), overrides })
    const res = await h.get(SPECIAL_ID)
    assert.equal(res.status, 200)
    assert.deepEqual(await res.json(), { id: SPECIAL_ID, brand: BRAND_B })
    const expectedPath = `/api/users/${encodeURIComponent(UID)}/themes/${ENCODED_ID}/brand`
    assert.equal(h.state.fetches[0].url, `https://director.test${expectedPath}`)
    verifyRestEntitlement(h.state.fetches[0].headers['X-Deckster-Entitlement'], { secret: h.secret, expectedSub: UID, expectedMethod: 'GET', expectedPath })
  }

  // 4. SIGN_ALL ON: GET miss (404) triggers directorEmailFallbackRead ONCE with server session's own email
  {
    const h = makeBrandRouteHarness({
      env: { NEXT_PUBLIC_STUDIO_BRAND_KIT: 'true', STUDIO_DIRECTOR_REST_SIGN_ALL_ENABLED: 'true' },
      session: { user: { email: EMAIL } },
      dbRows,
      directorFetch: (_call, n) => (n === 1 ? { status: 404, body: { detail: 'not found' } } : { status: 200, body: { id: 'prof-b', brand: BRAND_B } }),
      overrides,
    })
    const res = await h.get('prof-b', `?email=${HOSTILE}&user_id=${HOSTILE}`, { 'x-user-email': HOSTILE })
    assert.equal(res.status, 200)
    assert.equal(h.state.fetches.length, 2)
    assert.equal(h.state.fetches[1].url, `https://director.test/api/users/${encodeURIComponent(EMAIL)}/themes/prof-b/brand`)
    verifyRestEntitlement(h.state.fetches[1].headers['X-Deckster-Entitlement'], { secret: h.secret, expectedSub: EMAIL, expectedMethod: 'GET' })
    assert.equal(JSON.stringify(h.state.fetches).includes(HOSTILE), false)
  }

  // 5. SIGN_ALL ON: GET miss when session carries DB id -> NO email fallback
  {
    const h = makeBrandRouteHarness({ env: { NEXT_PUBLIC_STUDIO_BRAND_KIT: 'true', STUDIO_DIRECTOR_REST_SIGN_ALL_ENABLED: 'true' }, session: { user: { id: UID, email: EMAIL } }, dbRows, directorFetch: () => ({ status: 404, body: { detail: 'not found' } }), overrides })
    assert.equal((await h.get('prof-b')).status, 404)
    assert.equal(h.state.fetches.length, 1)
  }

  // 6. SIGN_ALL ON: PUT signs exact encoded path and NEVER runs email fallback even on 404
  {
    const h = makeBrandRouteHarness({ env: { NEXT_PUBLIC_STUDIO_BRAND_KIT: 'true', STUDIO_DIRECTOR_REST_SIGN_ALL_ENABLED: 'true' }, session: { user: { email: EMAIL } }, dbRows, directorFetch: () => ({ status: 404, body: { detail: 'not found' } }), overrides })
    assert.equal((await h.put(SPECIAL_ID, BRAND_B)).status, 404)
    assert.equal(h.state.fetches.length, 1, 'PUT NEVER runs email fallback on 404')
    const expectedPath = `/api/users/${encodeURIComponent(UID)}/themes/${ENCODED_ID}/brand`
    verifyRestEntitlement(h.state.fetches[0].headers['X-Deckster-Entitlement'], { secret: h.secret, expectedSub: UID, expectedMethod: 'PUT', expectedPath })
  }

  // 7. SIGN_ALL ON: Fail-closed locally when DB row missing (Piece 047: 401 signin, 0 fetches)
  {
    const h = makeBrandRouteHarness({ env: { NEXT_PUBLIC_STUDIO_BRAND_KIT: 'true', STUDIO_DIRECTOR_REST_SIGN_ALL_ENABLED: 'true' }, session: { user: { email: EMAIL } }, dbRows: new Map(), directorFetch: () => ({ status: 401, body: { detail: 'unauthorized' } }), overrides })
    const res = await h.put('prof-b', BRAND_B)
    assert.equal(res.status, 401)
    assert.equal((await res.json()).code, 'signin')
    assert.equal(h.state.fetches.length, 0)
  }

  // 8. Empty brand record refused without ?clear=1 (0 fetches)
  {
    const h = makeBrandRouteHarness({ env: { NEXT_PUBLIC_STUDIO_BRAND_KIT: 'true', STUDIO_DIRECTOR_REST_SIGN_ALL_ENABLED: 'true' }, session: { user: { id: UID, email: EMAIL } }, dbRows, directorFetch: () => assert.fail('must not fetch'), overrides })
    const res = await h.put('prof-b', {})
    assert.equal(res.status, 400)
    assert.equal((await res.json()).code, 'clear_refused')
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

  await check('1. CA2-2481 §C.1 parity: chat-input.tsx byte-identical to e3b918cf, trimmed lib/theme-builder.ts (type + check + attachThemeProfileId only)', () =>
    checkThemeBuilderAndBaseParity(),
  )

  await withArchivedDirector(async ({ runDirectorBatch }) => {
    await check('2. CA2-2481 §C.2/§C.3/§E cross-side real-function proof (Studio real page.tsx + ChatInput + chat-parity-themes -> Director 5a53b92c resolve_deck_brand + restored_theme_payload, cases 1-8 + preview isolation)', () =>
      checkCrossSideEndToEnd(runDirectorBatch),
    )

    await check('3. brandSigned: GET/PUT signed headers on exact encoded path, resolveDirectorUserId, GET-miss-only email fallback, fail-closed, switch-OFF parity', () =>
      checkBrandSigned(),
    )

    await check('4. negative-control mutants (16/16 caught RED)', async () => {
      const swap = (text, from, to) => {
        assert.equal(text.split(from).length, 2, `unique swap target: ${from.slice(0, 70)}`)
        return text.replace(from, () => to)
      }
      const mutants = [
        [
          'buildSendOptions omits attachThemeProfileId',
          ov => checkCrossSideEndToEnd(runDirectorBatch, ov),
          { [BUILDER_PAGE]: swap(readRaw(BUILDER_PAGE), '      theme: attachThemeProfileId(buildThemeSelection, activeBuildThemeProfileForSelection?.id),\n      ...(deckIdentity ? { deckIdentity } : {}),', '      theme: buildThemeSelection,\n      ...(deckIdentity ? { deckIdentity } : {}),') },
        ],
        [
          'sendThemeSelection omits attachThemeProfileId',
          ov => checkCrossSideEndToEnd(runDirectorBatch, ov),
          { [BUILDER_PAGE]: swap(readRaw(BUILDER_PAGE), 'if (!sendThemeSelection(attachThemeProfileId(target.selection, target.profileId), requestId, targetPresentationId)) {', 'if (!sendThemeSelection(target.selection, requestId, targetPresentationId)) {') },
        ],
        [
          'first hand-over request omits attachThemeProfileId',
          ov => checkCrossSideEndToEnd(runDirectorBatch, ov),
          { [BUILDER_PAGE]: swap(readRaw(BUILDER_PAGE), '        pendingRequest: pending.messageText,\n        theme: attachThemeProfileId(buildThemeSelection, activeBuildThemeProfileForSelection?.id),\n        templateMode: Boolean(activeTemplate),', '        pendingRequest: pending.messageText,\n        theme: buildThemeSelection,\n        templateMode: Boolean(activeTemplate),') },
        ],
        [
          'second hand-over request omits attachThemeProfileId',
          ov => checkCrossSideEndToEnd(runDirectorBatch, ov),
          { [BUILDER_PAGE]: swap(readRaw(BUILDER_PAGE), '        use_knowledge_graph: showKnowledgeGraphToggle && knowledgeGraphEnabled,\n        theme: attachThemeProfileId(buildThemeSelection, activeBuildThemeProfileForSelection?.id),\n        template_mode: Boolean(activeTemplate),', '        use_knowledge_graph: showKnowledgeGraphToggle && knowledgeGraphEnabled,\n        theme: buildThemeSelection,\n        template_mode: Boolean(activeTemplate),') },
        ],
        [
          'another-browser restore omits saved-theme lookup match',
          ov => checkCrossSideEndToEnd(runDirectorBatch, ov),
          { [BUILDER_PAGE]: swap(readRaw(BUILDER_PAGE), 'const matched = result?.themes.find((theme) => theme.id === pending.profileId)', 'const matched = undefined as any') },
        ],
        [
          'another-browser restore accepts mismatched saved payload',
          ov => checkCrossSideEndToEnd(runDirectorBatch, ov),
          { [BUILDER_PAGE]: swap(readRaw(BUILDER_PAGE), '          matched.theme_payload.mode !== \'auto\' &&\n          buildThemeSelectionsEqual(matched.theme_payload, pending.selection)', '          matched.theme_payload.mode !== \'auto\'') },
        ],
        [
          'reload re-infers Standard A from colours alone (Defect 1 / Probe 4b)',
          ov => checkCrossSideEndToEnd(runDirectorBatch, ov),
          {
            [BUILDER_PAGE]: swap(
              readRaw(BUILDER_PAGE),
              '    setActiveBuildThemeProfile(stored.activeBuildThemeProfile)\n    standardThemeHydratedRef.current = false\n    builderOptionsRestoredSessionRef.current = builderOptionsScope',
              '    setActiveBuildThemeProfile(stored.activeBuildThemeProfile)\n    standardThemeHydratedRef.current = false\n    builderOptionsRestoredSessionRef.current = builderOptionsScope\n    if (!stored.activeBuildThemeProfile && stored.buildThemeSelection.mode !== \'auto\') { void (async () => { const profile = await getStandardTheme(); if (profile?.theme_payload && buildThemeSelectionsEqual(profile.theme_payload, stored.buildThemeSelection)) setActiveBuildThemeProfile({ id: profile.id, name: profile.name, theme_payload: profile.theme_payload }) })() }',
            ),
          },
        ],
        [
          'another-browser restore with no/invalid profile_id fails to clear pre-hydrated Standard A (Defect 2 / Probes 3c-3d)',
          ov => checkCrossSideEndToEnd(runDirectorBatch, ov),
          { [BUILDER_PAGE]: swap(readRaw(BUILDER_PAGE), 'if (pending.hasInvalidProfileId || standardThemeHydratedRef.current) {', 'if (false) {') },
        ],
        [
          'handleActiveBuildThemeProfileChange does not invalidate in-flight restored lookup (Defect 3 / Probe 3b)',
          ov => checkCrossSideEndToEnd(runDirectorBatch, ov),
          { [BUILDER_PAGE]: swap(readRaw(BUILDER_PAGE), '    if (profile) saveSessionOnFirstAction()\n    restoredThemeProfileSeqRef.current += 1\n    pendingRestoredThemeProfileRef.current = null', '    if (profile) saveSessionOnFirstAction()') },
        ],
        [
          'runThemeDirective retains active saved profile on identical-colour preset (Defect 4 / Probe 4c)',
          ov => checkCrossSideEndToEnd(runDirectorBatch, ov),
          { [BUILDER_PAGE]: swap(readRaw(BUILDER_PAGE), '    const applyChatThemeSelection = clearAndApplyChatThemeSelection\n', '') },
        ],
        [
          'attachThemeProfileId attaches profile_id on mode auto',
          checkThemeBuilderAndBaseParity,
          { [THEME_BUILDER]: swap(readRaw(THEME_BUILDER), "const normalized = selection.mode === 'auto' ? undefined : normalizeThemeProfileId(profileId)", 'const normalized = normalizeThemeProfileId(profileId)') },
        ],
        [
          'attachThemeProfileId fails to strip camelCase profileId',
          checkThemeBuilderAndBaseParity,
          { [THEME_BUILDER]: swap(readRaw(THEME_BUILDER), 'const { profile_id: _droppedSnake, profileId: _droppedCamel, ...copy } =', 'const { profile_id: _droppedSnake, ...copy } =') },
        ],
        [
          'brand route omits path from requireDirectorRestSignHeaders',
          checkBrandSigned,
          { [BRAND_ROUTE]: swap(readRaw(BRAND_ROUTE), 'return requireDirectorRestSignHeaders(userId, method, { path })', 'return requireDirectorRestSignHeaders(userId, method)') },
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
  })

  await check('5. exact-once strip helper (scripts/studio-046-brand-owner-strip.mjs) restores e3b918cf byte-for-byte', async () => {
    const { PIECE_046_BASE_COMMIT, PIECE_046_STRIP_FILES, undo046BrandOwner } = await import('./studio-046-brand-owner-strip.mjs')
    const { undo047DirectorLocks } = await import('./studio-047-director-locks-strip.mjs')
    const { stripJoinStudio3 } = await import('./studio-join3-strip.mjs')
    const { stripAppText } = await import('./studio-app-text-strip.mjs')
    assert.equal(PIECE_046_BASE_COMMIT, BASE_COMMIT)
    for (const rel of PIECE_046_STRIP_FILES) {
      const current = undo047DirectorLocks(rel, readRaw(rel))
      const base = git('show', `${PIECE_046_BASE_COMMIT}:${rel}`)
      const stripped = undo046BrandOwner(rel, current)
      assert.equal(stripped, base, `${rel}: strip restores exact e3b918cf bytes`)
      assert.equal(undo046BrandOwner(rel, stripped), base, `${rel}: idempotent 2nd pass`)
      const withExtra = `${current}\n// unrelated-marker-046\n`
      assert.equal(undo046BrandOwner(rel, withExtra), `${base}\n// unrelated-marker-046\n`, `${rel}: unrelated edit survives`)
    }
    // Composes cleanly with stripJoinStudio3 & stripAppText on app/builder/page.tsx
    const rawPage = readRaw(BUILDER_PAGE)
    const basePage = git('show', `${BASE_COMMIT}:${BUILDER_PAGE}`)
    assert.equal(
      stripJoinStudio3(BUILDER_PAGE, undo046BrandOwner(BUILDER_PAGE, rawPage)),
      stripJoinStudio3(BUILDER_PAGE, basePage),
      'undo046BrandOwner composes cleanly ahead of stripJoinStudio3 on app/builder/page.tsx',
    )
    assert.equal(
      stripAppText(BUILDER_PAGE, rawPage),
      stripAppText(BUILDER_PAGE, basePage),
      'stripAppText strips 046 cleanly on app/builder/page.tsx',
    )
    assert.equal(undo046BrandOwner('lib/other.ts', 'hello'), 'hello')
    // Drift traps throw
    const driftedTb = readRaw(THEME_BUILDER).replace('export function normalizeThemeProfileId(', 'export function normalizeThemeProfileId(  ')
    assert.throws(() => undo046BrandOwner(THEME_BUILDER, driftedTb), /drifted|partial match|expected exact 1/i)
    const driftedPage = readRaw(BUILDER_PAGE).replace('captureRestoredThemeProfile(message)', 'captureRestoredThemeProfile( message )')
    assert.throws(() => undo046BrandOwner(BUILDER_PAGE, driftedPage), /drifted|partial match|expected exact 1/i)
    const brandAt046 = undo047DirectorLocks(BRAND_ROUTE, readRaw(BRAND_ROUTE))
    const driftedRoute = brandAt046.replace('return resolveDirectorUserId(uid)', 'return resolveDirectorUserId( uid )')
    assert.throws(() => undo046BrandOwner(BRAND_ROUTE, driftedRoute), /drifted|partial match|expected exact 1/i)
    // Duplicate trap throws
    const dup = brandAt046 + '\n' + brandAt046
    assert.throws(() => undo046BrandOwner(BRAND_ROUTE, dup), /appeared 2 times|expected exact 1/i)
  })

  console.log(`\nPASS — ${passed}/${passed} Piece 046 Studio + cross-side Director 5a53b92c checks passed (0 external sockets)`)
}

await run()
