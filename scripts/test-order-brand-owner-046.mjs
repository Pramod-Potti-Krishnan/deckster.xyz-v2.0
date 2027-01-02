// Piece 046 · Use only the chosen theme's brand (E07-5 / E07-15, CA2-2481 §C & §E, CA2-2491, CA2-2492).
// Offline cross-side proof (plain Node + TypeScript AST/vm + read-only archived Director 09cea2c6 Python;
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
const DIRECTOR_COMMIT = '09cea2c6d350c43bdae01caebdf87ead8909fbfc'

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
const PROFILE_PRESET_OV = {
  id: 'prof-046-preset-ov',
  name: 'Preset Override Brand',
  is_standard: false,
  theme_payload: { mode: 'preset', preset_id: 'corporate_light', color_overrides: { primary: '#123456' } },
}
const PROFILE_UPPER_HEX = {
  id: 'prof-046-upper-hex',
  name: 'Upper Hex Preset Brand',
  is_standard: false,
  theme_payload: { mode: 'preset', preset_id: 'corporate_light', color_overrides: { primary: '#ABCDEF', accent: '#12AB34', short_bad: '#123' } },
}
const PROFILE_EMPTY_OV = {
  id: 'prof-046-empty-ov',
  name: 'Empty Override Preset Brand',
  is_standard: false,
  theme_payload: { mode: 'preset', preset_id: 'corporate_light', color_overrides: { short_bad: '#123' } },
}
const PROFILE_UPPER_CUSTOM = {
  id: 'prof-046-upper-custom',
  name: 'Upper Hex Custom Brand',
  is_standard: false,
  theme_payload: { mode: 'custom', primary_hex: '#ABCDEF', color_overrides: { accent: '#FEDCBA', short_bad: '#123' } },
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
  const seen = new Set()
  const candidates = []
  const add = dir => {
    if (!dir) return
    const resolved = path.resolve(dir)
    if (!seen.has(resolved)) {
      seen.add(resolved)
      candidates.push(resolved)
    }
  }
  add(process.env.PIECE_046_DIRECTOR_REPO)
  add(process.env.DIRECTOR_REPO)
  add(process.env.DIRECTOR_DIR)
  add(process.env.DECKSTER_DIRECTOR_REPO)

  const roots = [
    repoRoot,
    path.dirname(repoRoot),
    path.resolve(repoRoot, '../..'),
    path.resolve(repoRoot, '../../..'),
  ]
  try {
    const commonDir = gitIn(repoRoot, 'rev-parse', '--path-format=absolute', '--git-common-dir').trim()
    if (commonDir) {
      roots.push(
        path.dirname(commonDir),
        path.resolve(commonDir, '../..'),
        path.resolve(commonDir, '../../..'),
      )
    }
  } catch {
    // ignore if git-common-dir is unavailable
  }
  const home = os.homedir()
  if (home) {
    roots.push(
      path.join(home, 'Software/pre-release-build'),
      path.join(home, 'Software'),
      path.join(home, 'Software/work'),
    )
  }
  add('/Users/pramodkrishnan/Software/pre-release-build/repos/director')
  const names = ['director', 'director-v4.0', 'director_v4.0', 'repos/director', 'repos/director-v4.0']
  for (const base of roots) {
    for (const name of names) add(path.join(base, name))
  }
  for (const dir of candidates) {
    if (!fs.existsSync(dir)) continue
    try {
      gitIn(dir, 'cat-file', '-e', `${DIRECTOR_COMMIT}^{commit}`)
      return dir
    } catch {
      // try next candidate
    }
  }
  // Direct 1-level scan of immediate sibling/Software directories named like director
  for (const base of new Set([path.dirname(repoRoot), path.resolve(repoRoot, '../..'), ...(home ? [path.join(home, 'Software')] : [])])) {
    if (!fs.existsSync(base)) continue
    let entries = []
    try { entries = fs.readdirSync(base, { withFileTypes: true }) } catch { continue }
    for (const entry of entries) {
      if (!entry.isDirectory() || !/director/i.test(entry.name)) continue
      const dir = path.join(base, entry.name)
      if (seen.has(dir)) continue
      seen.add(dir)
      try {
        gitIn(dir, 'cat-file', '-e', `${DIRECTOR_COMMIT}^{commit}`)
        return dir
      } catch {
        // continue scanning
      }
    }
  }
  throw new Error(
    `Could not locate Director repository containing ${DIRECTOR_COMMIT} (set PIECE_046_DIRECTOR_REPO=/path/to/director)`,
  )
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
        raw_theme = case["theme"]
        if case.get("normalize_only"):
            results[cid] = {
                "normalized": normalize_build_theme_selection(
                    raw_theme, strict_fonts=bool(case.get("strict_fonts", False))
                ),
            }
            continue
        user_id = case["user_id"]
        session_id = case.get("session_id", "sess-046")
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

function extractPageHarness(overrides = {}, harnessEnv = { NEXT_PUBLIC_STUDIO_THEME_RESTORE: 'true' }) {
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

  const onMessageProp = findNode(
    n => ts.isPropertyAssignment(n) && ts.isIdentifier(n.name) && n.name.text === 'onMessage'
      && ts.isArrowFunction(n.initializer) && ts.isBlock(n.initializer.body)
      && n.initializer.getText(sf).includes('captureRestoredThemeProfile'),
    'onMessage handler',
  )
  const onMessageCaptureStmt = onMessageProp.initializer.body.statements.find(
    stmt => stmt.getText(sf).includes('captureRestoredThemeProfile'),
  )
  assert.ok(onMessageCaptureStmt, 'onMessage captureRestoredThemeProfile statement')
  const onMessageObserveStmt = onMessageProp.initializer.body.statements.find(
    stmt => stmt.getText(sf).includes('observeThemeRestoreFrame'),
  )
  assert.ok(onMessageObserveStmt, 'onMessage observeThemeRestoreFrame statement')

  const normalizePresetOverridesFn = findVarInit('normalizePresetColorOverrides')
  const restoredSelectionsMatchFn = findVarInit('restoredThemeSelectionsMatch')
  const standardHydrateEffectFn = findEffectContaining('standardThemeLoadedRef.current = true', 'standardHydrate')
  const standardReloadLocalPickEffectFn = findEffectContaining('if (themeSelectionChangedLocallyRef.current) {\n      standardReloadGuardSeqRef.current += 1', 'standardReloadLocalPickGuard')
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
  const restoredThemeProfileSeqRef: any = { current: 0 };
  const standardReloadGuardSeqRef: any = { current: 0 };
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

  const normalizePresetColorOverrides = ${getText(normalizePresetOverridesFn)};
  const restoredThemeSelectionsMatch = ${getText(restoredSelectionsMatchFn)};
  const observeThemeRestoreFrame = ${getText(observeRestoreCb.arguments[0])};
  const captureRestoredThemeProfile = ${getText(captureRestoredCb.arguments[0])};
  const runStandardHydrateEffect = ${getText(standardHydrateEffectFn)};
  const runStandardReloadLocalPickEffect = ${getText(standardReloadLocalPickEffectFn)};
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
    startSessionOptionsRestoreEffect: () => {
      const cleanup = runSessionOptionsRestoreEffect();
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
    handleBuildThemeChange: (next: any) => {
      handleBuildThemeChange(next);
      runStandardReloadLocalPickEffect();
      return recomputeDerived();
    },
    clearLocalChangedFlagAsAfterAppliedAck: () => {
      themeSelectionChangedLocallyRef.current = false;
    },
    handleActiveBuildThemeProfileChange: (prof: any) => { handleActiveBuildThemeProfileChange(prof); return recomputeDerived(); },
    applyChatThemeSelection: (next: any) => { const r = applyChatThemeSelection(next); recomputeDerived(); return r; },
    applyThemeDirectiveSelection: (next: any) => { const r = applyThemeDirectiveSelection(next); recomputeDerived(); return r; },
    setActiveBuildThemeProfileRaw: (prof: any) => { setActiveBuildThemeProfile(prof); recomputeDerived(); },
    deliverRestoredFrame: async (frame: any) => {
      const message = frame;
      ${getText(onMessageCaptureStmt)}
      let consumed = false;
      const runObserve = () => {
        if (process.env.NEXT_PUBLIC_STUDIO_THEME_RESTORE === 'true') {
          consumed = observeThemeRestoreFrame(message);
        }
      };
      runObserve();
      recomputeDerived();
      const cleanup = runRestoredProfileEffect();
      await new Promise(resolve => setTimeout(resolve, 0));
      await new Promise(resolve => setTimeout(resolve, 0));
      recomputeDerived();
      return { consumed, cleanup };
    },
    deliverOnMessageRestoredSpy: (frame: any) => {
      let captureCalled = 0;
      let observeCalled = 0;
      const message = frame;
      const origCapture = captureRestoredThemeProfile;
      const origObserve = observeThemeRestoreFrame;
      (() => {
        const captureRestoredThemeProfile = (m: any) => { captureCalled += 1; return origCapture(m); };
        const observeThemeRestoreFrame = (m: any) => { observeCalled += 1; return origObserve(m); };
        ${getText(onMessageCaptureStmt)}
        ${getText(onMessageObserveStmt)}
      })();
      recomputeDerived();
      return {
        captureCalled,
        observeCalled,
        standardReloadGuardSeq: standardReloadGuardSeqRef.current,
        pendingRestoredThemeProfile: pendingRestoredThemeProfileRef.current,
      };
    },
    captureRestoredThemeProfileDirect: (frame: any) => {
      captureRestoredThemeProfile(frame);
      recomputeDerived();
      return {
        standardReloadGuardSeq: standardReloadGuardSeqRef.current,
        pendingRestoredThemeProfile: pendingRestoredThemeProfileRef.current,
      };
    },
    startRestoredFrame: (frame: any) => {
      const message = frame;
      ${getText(onMessageCaptureStmt)}
      const consumed = process.env.NEXT_PUBLIC_STUDIO_THEME_RESTORE === 'true' ? observeThemeRestoreFrame(message) : false;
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
    restoredThemeSelectionsMatch,
    clearTimers: () => clearThemeSyncTimeout(),
  };
}
`

  const { load } = createTsLoader({
    env: { ...harnessEnv },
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
  })(mod, mod.exports, { env: { ...harnessEnv } }, setTimeout, clearTimeout)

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
  // 1. chat-input.tsx MUST be byte-for-byte identical to e3b918cf (CA2-2481 §C.1), after peeling later Piece 057
  const { stripStopCapability057Later } = await import('./studio-057-stop-capability-strip.mjs')
  const baseChatInput = git('show', `${BASE_COMMIT}:${CHAT_INPUT}`)
  assert.equal(stripStopCapability057Later(CHAT_INPUT, readRaw(CHAT_INPUT)), baseChatInput, 'components/builder/chat-input.tsx must match e3b918cf byte-for-byte')

  // 1b. CA2-2491 §B.1 & CA2-2492 §A: standardThemeHydratedRef removed altogether; global buildThemeSelectionsEqual unchanged vs e3b918cf
  const pageSrcNow = Object.prototype.hasOwnProperty.call(overrides, BUILDER_PAGE) ? overrides[BUILDER_PAGE] : readRaw(BUILDER_PAGE)
  const basePageSrc = git('show', `${BASE_COMMIT}:${BUILDER_PAGE}`)
  assert.equal(pageSrcNow.includes('standardThemeHydratedRef'), false, 'CA2-2491 §B.1: standardThemeHydratedRef removed altogether')
  const extractFn = (src, sig) => {
    const start = src.indexOf(sig)
    assert.notEqual(start, -1, `found ${sig}`)
    const end = src.indexOf('\nfunction ', start + sig.length)
    return src.slice(start, end)
  }
  assert.equal(
    extractFn(pageSrcNow, 'function buildThemeSelectionsEqual('),
    extractFn(basePageSrc, 'function buildThemeSelectionsEqual('),
    'CA2-2492 §A: global buildThemeSelectionsEqual must stay 100% unchanged vs e3b918cf',
  )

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
    { id: PROFILE_PRESET_OV.id, user_id: USER_1, name: PROFILE_PRESET_OV.name, theme_payload: PROFILE_PRESET_OV.theme_payload, brand: BRAND_B, is_standard: false },
    { id: PROFILE_UPPER_HEX.id, user_id: USER_1, name: PROFILE_UPPER_HEX.name, theme_payload: PROFILE_UPPER_HEX.theme_payload, brand: BRAND_B, is_standard: false },
    { id: PROFILE_EMPTY_OV.id, user_id: USER_1, name: PROFILE_EMPTY_OV.name, theme_payload: PROFILE_EMPTY_OV.theme_payload, brand: BRAND_B, is_standard: false },
    { id: PROFILE_UPPER_CUSTOM.id, user_id: USER_1, name: PROFILE_UPPER_CUSTOM.name, theme_payload: PROFILE_UPPER_CUSTOM.theme_payload, brand: BRAND_B, is_standard: false },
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

  // Case 3b (CA2-2491 §B.2 & §C + REPAIR-GEMINI-C L9): Same-tab reload matches e3b918cf:
  // stored choice without a profile + SAME look as account's Standard A -> restores Standard A's name & ID;
  // stored choice wearing B (different look) OR different preset color_overrides -> stays null (NO ID);
  // late getStandardTheme() reply MUST NOT replace a newer local pick, explicit restore, or session cleanup!
  {
    const seedReloadStorage = (selection, sid) => {
      const store = new Map()
      const writer = page.createSession({ sessionId: sid, presentationId: `pres-${sid}`, storageMap: store })
      writer.session.handleBuildThemeChange(selection)
      writer.session.handleActiveBuildThemeProfileChange(null)
      writer.session.persistSessionOptions(USER_1, sid)
      writer.session.clearTimers()
      return store
    }

    // 3b(1): Stored corporate_light without profile, Standard A is corporate_light -> restores Standard A name & ID
    const stdMatchStore = seedReloadStorage({ mode: 'preset', preset_id: 'corporate_light' }, 'sess-c3b-std')
    let stdLookups = 0
    const c3ReloadStd = page.createSession({
      sessionId: 'sess-c3b-std',
      presentationId: 'pres-c3b-std',
      storageMap: stdMatchStore,
      getStandardTheme: async () => { stdLookups += 1; return PROFILE_A },
    })
    await c3ReloadStd.session.runSessionOptionsRestoreEffect()
    assert.equal(stdLookups, 1, 'Case 3b(1): reload queries getStandardTheme for stored choice without profile')
    assert.equal(c3ReloadStd.session.getState().activeBuildThemeProfile?.name, PROFILE_A.name, 'Case 3b(1): restores Standard A name as on e3b918cf')
    assert.equal(c3ReloadStd.session.getState().activeBuildThemeProfileForSelection?.id, PROFILE_A.id, 'Case 3b(1): restores Standard A profile_id')
    assert.equal(c3ReloadStd.session.getState().buildSendOptions.theme.profile_id, PROFILE_A.id, 'Case 3b(1): outgoing carries Standard A profile_id')
    c3ReloadStd.session.clearTimers()

    // 3b(2): Stored modern_blue (B) without profile -> does NOT match Standard A -> no name, no ID
    const bNoProfStore = seedReloadStorage({ mode: 'preset', preset_id: 'modern_blue' }, 'sess-c3b-b')
    const c3ReloadB = page.createSession({
      sessionId: 'sess-c3b-b',
      presentationId: 'pres-c3b-b',
      storageMap: bNoProfStore,
      getStandardTheme: async () => PROFILE_A,
    })
    await c3ReloadB.session.runSessionOptionsRestoreEffect()
    assert.equal(c3ReloadB.session.getState().activeBuildThemeProfile, null, 'Case 3b(2): stored B without profile does not match Standard A')
    assert.equal('profile_id' in c3ReloadB.session.getState().buildSendOptions.theme, false)
    c3ReloadB.session.clearTimers()

    // 3b(3): Standard A has preset color_overrides #123456; stored plain corporate_light (no overrides) -> NO match!
    // Standard A with only dropped invalid/empty overrides ({ short_bad: '#123' }) -> MATCHES stored plain corporate_light!
    const STD_WITH_OV = {
      id: 'prof-046-std-ov',
      name: 'Standard Override A',
      is_standard: true,
      theme_payload: { mode: 'preset', preset_id: 'corporate_light', color_overrides: { primary: '#123456' } },
    }
    const c3ReloadDiffOv = page.createSession({
      sessionId: 'sess-c3b-std',
      presentationId: 'pres-c3b-diff-ov',
      storageMap: stdMatchStore,
      getStandardTheme: async () => STD_WITH_OV,
    })
    await c3ReloadDiffOv.session.runSessionOptionsRestoreEffect()
    assert.equal(c3ReloadDiffOv.session.getState().activeBuildThemeProfile, null, 'Case 3b(3): Standard with preset color_overrides #123456 does NOT match plain corporate_light')
    assert.equal('profile_id' in c3ReloadDiffOv.session.getState().buildSendOptions.theme, false)
    assert.equal(
      c3ReloadDiffOv.session.restoredThemeSelectionsMatch(
        STD_WITH_OV.theme_payload,
        { mode: 'preset', preset_id: 'corporate_light', color_overrides: { primary: ' #123456 ', bad: '#123' } },
      ),
      true,
      'Case 3b(3): restoredThemeSelectionsMatch equates trimmed/lowercased valid overrides and drops #123',
    )
    assert.equal(
      c3ReloadDiffOv.session.restoredThemeSelectionsMatch(
        STD_WITH_OV.theme_payload,
        { mode: 'preset', preset_id: 'corporate_light', color_overrides: { primary: '#654321' } },
      ),
      false,
      'Case 3b(3): restoredThemeSelectionsMatch rejects different preset primary override',
    )
    c3ReloadDiffOv.session.clearTimers()

    const STD_EMPTY_OV = {
      id: 'prof-046-std-empty-ov',
      name: 'Standard Empty Override A',
      is_standard: true,
      theme_payload: { mode: 'preset', preset_id: 'corporate_light', color_overrides: { bad: '#123' } },
    }
    const c3ReloadEmptyOv = page.createSession({
      sessionId: 'sess-c3b-std',
      presentationId: 'pres-c3b-same-ov',
      storageMap: stdMatchStore,
      getStandardTheme: async () => STD_EMPTY_OV,
    })
    await c3ReloadEmptyOv.session.runSessionOptionsRestoreEffect()
    assert.equal(c3ReloadEmptyOv.session.getState().activeBuildThemeProfile?.id, STD_EMPTY_OV.id, 'Case 3b(3): Standard with only dropped #123 override matches plain corporate_light')
    c3ReloadEmptyOv.session.clearTimers()

    // 3b(4): Late-reply guard — delayed getStandardTheme() MUST NOT replace a newer local pick (even after ack clears local flag)
    let resolveLateStdPick
    const c3LatePick = page.createSession({
      sessionId: 'sess-c3b-std',
      presentationId: 'pres-c3b-late-pick',
      storageMap: stdMatchStore,
      getStandardTheme: () => new Promise(r => { resolveLateStdPick = r }),
    })
    c3LatePick.session.startSessionOptionsRestoreEffect()
    // User picks plain preset corporate_light or vibrant locally before getStandardTheme() returns
    c3LatePick.session.handleActiveBuildThemeProfileChange(null)
    c3LatePick.session.handleBuildThemeChange({ mode: 'preset', preset_id: 'corporate_light' })
    c3LatePick.session.clearLocalChangedFlagAsAfterAppliedAck()
    resolveLateStdPick(PROFILE_A)
    await new Promise(r => setTimeout(r, 0))
    assert.equal(c3LatePick.session.getState().activeBuildThemeProfile, null, 'Case 3b(4): late getStandardTheme reply ignored after newer local pick')
    assert.equal('profile_id' in c3LatePick.session.getState().buildSendOptions.theme, false)
    c3LatePick.session.clearTimers()

    // 3b(5): Late-reply guard — delayed getStandardTheme() MUST NOT replace an explicit restore (valid B_SAME_PALETTE OR invalid ID)
    let resolveLateStdRestore
    const c3LateRestore = page.createSession({
      sessionId: 'sess-c3b-std',
      presentationId: 'pres-c3b-late-restore',
      storageMap: stdMatchStore,
      getStandardTheme: () => new Promise(r => { resolveLateStdRestore = r }),
      listThemes: async () => ({ themes: [PROFILE_A, PROFILE_B_SAME_PALETTE], count: 2 }),
    })
    c3LateRestore.session.startSessionOptionsRestoreEffect()
    await c3LateRestore.session.deliverRestoredFrame({
      type: 'theme_sync',
      session_id: 'sess-c3b-std',
      payload: {
        request_id: 'restore:sess-c3b-std:req-b-same',
        status: 'restored',
        presentation_id: 'pres-c3b-late-restore',
        theme: { mode: 'preset', preset_id: 'corporate_light', profile_id: PROFILE_B_SAME_PALETTE.id },
        applied: true,
        desired_status: 'applied',
      },
    })
    assert.equal(c3LateRestore.session.getState().activeBuildThemeProfileForSelection?.id, PROFILE_B_SAME_PALETTE.id)
    resolveLateStdRestore(PROFILE_A)
    await new Promise(r => setTimeout(r, 0))
    assert.equal(c3LateRestore.session.getState().activeBuildThemeProfileForSelection?.id, PROFILE_B_SAME_PALETTE.id, 'Case 3b(5a): late getStandardTheme reply does not overwrite explicit restored profile')
    c3LateRestore.session.clearTimers()

    let resolveLateStdInvalid
    const c3LateInvalid = page.createSession({
      sessionId: 'sess-c3b-std',
      presentationId: 'pres-c3b-late-invalid',
      storageMap: stdMatchStore,
      getStandardTheme: () => new Promise(r => { resolveLateStdInvalid = r }),
    })
    c3LateInvalid.session.startSessionOptionsRestoreEffect()
    await c3LateInvalid.session.deliverRestoredFrame({
      type: 'theme_sync',
      session_id: 'sess-c3b-std',
      payload: {
        request_id: 'restore:sess-c3b-std:req-bad',
        status: 'restored',
        presentation_id: 'pres-c3b-late-invalid',
        theme: { mode: 'preset', preset_id: 'corporate_light', profile_id: '../evil' },
        applied: true,
        desired_status: 'applied',
      },
    })
    resolveLateStdInvalid(PROFILE_A)
    await new Promise(r => setTimeout(r, 0))
    assert.equal(c3LateInvalid.session.getState().activeBuildThemeProfile, null, 'Case 3b(5b): late getStandardTheme reply does not substitute Standard after invalid explicit profile_id')
    c3LateInvalid.session.clearTimers()

    // 3b(6): Late-reply guard — cleanup / session switch cancels delayed getStandardTheme()
    let resolveLateStdCancel
    const c3LateCancel = page.createSession({
      sessionId: 'sess-c3b-std',
      presentationId: 'pres-c3b-late-cancel',
      storageMap: stdMatchStore,
      getStandardTheme: () => new Promise(r => { resolveLateStdCancel = r }),
    })
    const cleanup3b = c3LateCancel.session.startSessionOptionsRestoreEffect()
    cleanup3b()
    resolveLateStdCancel(PROFILE_A)
    await new Promise(r => setTimeout(r, 0))
    assert.equal(c3LateCancel.session.getState().activeBuildThemeProfile, null, 'Case 3b(6): cancelled reload effect ignores late getStandardTheme')
    c3LateCancel.session.clearTimers()

    // 3b(7): Director-OFF same-tab reload where WS profile-less restore (same Standard A look) beats slow getStandardTheme() -> still restores Standard A as on e3b918cf
    let resolveSlowStdOff
    const c3SlowStdOff = page.createSession({
      sessionId: 'sess-c3b-std',
      presentationId: 'pres-c3b-off-race',
      storageMap: stdMatchStore,
      getStandardTheme: () => new Promise(r => { resolveSlowStdOff = r }),
    })
    c3SlowStdOff.session.startSessionOptionsRestoreEffect()
    await c3SlowStdOff.session.deliverRestoredFrame({
      type: 'theme_sync',
      session_id: 'sess-c3b-std',
      payload: {
        request_id: 'restore:sess-c3b-std:req-off-same',
        status: 'restored',
        presentation_id: 'pres-c3b-off-race',
        theme: { mode: 'preset', preset_id: 'corporate_light' },
        applied: true,
        desired_status: 'applied',
      },
    })
    resolveSlowStdOff(PROFILE_A)
    await new Promise(r => setTimeout(r, 0))
    assert.equal(c3SlowStdOff.session.getState().activeBuildThemeProfileForSelection?.id, PROFILE_A.id, 'Case 3b(7): Director-OFF profile-less same-look restore still lets reload restore Standard A')
    c3SlowStdOff.session.clearTimers()

    // 3b(8) (vr046-final #1040 Probes 5 & 6): NEXT_PUBLIC_STUDIO_THEME_RESTORE OFF parity!
    // When NEXT_PUBLIC_STUDIO_THEME_RESTORE is OFF (unset, 'false', '1', 'TRUE'), Director's `restored` frames
    // (`:none` OR explicit `profile_id`) MUST be a complete no-op: onMessage must NOT invoke captureRestoredThemeProfile,
    // captureRestoredThemeProfile itself must return without bumping standardReloadGuardSeqRef or setting pending,
    // and slow same-tab reload getStandardTheme() MUST still restore Standard Theme A exactly as on e3b918cf!
    for (const offEnv of [{}, { NEXT_PUBLIC_STUDIO_THEME_RESTORE: 'false' }, { NEXT_PUBLIC_STUDIO_THEME_RESTORE: '1' }, { NEXT_PUBLIC_STUDIO_THEME_RESTORE: 'TRUE' }]) {
      const pageRestoreOff = extractPageHarness(overrides, offEnv)
      for (const [probeLabel, frame] of [
        [
          'Probe 5 (:none)',
          { type: 'theme_sync', session_id: 'sess-c3b-std', payload: { request_id: 'restore:sess-c3b-std:none', status: 'restored', presentation_id: 'pres-off-5', theme: PROFILE_A.theme_payload, applied: true, desired_status: 'applied' } },
        ],
        [
          'Probe 6 (explicit profile_id)',
          { type: 'theme_sync', session_id: 'sess-c3b-std', payload: { request_id: 'restore:sess-c3b-std:req-1', status: 'restored', presentation_id: 'pres-off-6', theme: { ...PROFILE_A.theme_payload, profile_id: PROFILE_A.id }, applied: true, desired_status: 'applied' } },
        ],
      ]) {
        let resolveSlowStd
        const sOff = pageRestoreOff.createSession({
          sessionId: 'sess-c3b-std',
          presentationId: frame.payload.presentation_id,
          storageMap: stdMatchStore,
          getStandardTheme: () => new Promise(r => { resolveSlowStd = r }),
        })
        sOff.session.startSessionOptionsRestoreEffect()
        const spy = sOff.session.deliverOnMessageRestoredSpy(frame)
        assert.equal(spy.captureCalled, 0, `Case 3b(8) ${probeLabel} env=${JSON.stringify(offEnv)}: onMessage skips captureRestoredThemeProfile when RESTORE flag OFF`)
        assert.equal(spy.observeCalled, 0, `Case 3b(8) ${probeLabel}: onMessage skips observeThemeRestoreFrame when RESTORE flag OFF`)
        assert.equal(spy.standardReloadGuardSeq, 0, `Case 3b(8) ${probeLabel}: standardReloadGuardSeq untouched`)
        assert.equal(spy.pendingRestoredThemeProfile, null, `Case 3b(8) ${probeLabel}: pendingRestoredThemeProfile untouched`)
        // Also invoke captureRestoredThemeProfile directly (proves internal guard works independently of onMessage!)
        const direct = sOff.session.captureRestoredThemeProfileDirect(frame)
        assert.equal(direct.standardReloadGuardSeq, 0, `Case 3b(8) ${probeLabel}: direct captureRestoredThemeProfile does not bump standardReloadGuardSeq when RESTORE flag OFF`)
        assert.equal(direct.pendingRestoredThemeProfile, null, `Case 3b(8) ${probeLabel}: direct captureRestoredThemeProfile leaves pending null when RESTORE flag OFF`)
        resolveSlowStd(PROFILE_A)
        await new Promise(r => setTimeout(r, 0))
        assert.equal(sOff.session.getState().activeBuildThemeProfile?.id, PROFILE_A.id, `Case 3b(8) ${probeLabel}: same-tab reload restores Standard A when RESTORE flag OFF`)
        assert.equal(sOff.session.getState().activeBuildThemeProfileForSelection?.id, PROFILE_A.id)
        sOff.session.clearTimers()
      }
    }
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
      // CA2-2492 §A + REPAIR-GEMINI-C L15: saved preset with primary #123456 and ID
      { id: 'c7_preset_ov', user_id: USER_1, theme: { ...PROFILE_PRESET_OV.theme_payload, profile_id: PROFILE_PRESET_OV.id }, selected_brand_enabled: true, build_restored: true, restore_request_id: 'req-preset-ov', presentation_id: 'pres-preset-ov' },
      { id: 'c7_preset_ov_two_slots', user_id: USER_1, theme: { mode: 'preset', preset_id: 'corporate_light', color_overrides: { primary: '#123456', accent: '#abcdef' }, profile_id: PROFILE_PRESET_OV.id }, selected_brand_enabled: true, build_restored: true, restore_request_id: 'req-preset-ov-2', presentation_id: 'pres-preset-ov-2' },
      // CA2-2492 §B: uppercase hexes + short #123 + empty map through Director 09cea2c6 REAL normalize_build_theme_selection on BOTH ways!
      { id: 'c7_upper_saved_norm', normalize_only: true, strict_fonts: true, theme: PROFILE_UPPER_HEX.theme_payload, selected_brand_enabled: true },
      { id: 'c7_upper_deck', user_id: USER_1, theme: { ...PROFILE_UPPER_HEX.theme_payload, profile_id: PROFILE_UPPER_HEX.id }, selected_brand_enabled: true, build_restored: true, restore_request_id: 'req-upper', presentation_id: 'pres-upper' },
      { id: 'c7_empty_ov_saved_norm', normalize_only: true, strict_fonts: true, theme: PROFILE_EMPTY_OV.theme_payload, selected_brand_enabled: true },
      { id: 'c7_empty_ov_deck', user_id: USER_1, theme: { ...PROFILE_EMPTY_OV.theme_payload, profile_id: PROFILE_EMPTY_OV.id }, selected_brand_enabled: true, build_restored: true, restore_request_id: 'req-empty-ov', presentation_id: 'pres-empty-ov' },
      { id: 'c7_upper_custom_saved_norm', normalize_only: true, strict_fonts: true, theme: PROFILE_UPPER_CUSTOM.theme_payload, selected_brand_enabled: true },
      { id: 'c7_upper_custom_deck', user_id: USER_1, theme: { ...PROFILE_UPPER_CUSTOM.theme_payload, profile_id: PROFILE_UPPER_CUSTOM.id }, selected_brand_enabled: true, build_restored: true, restore_request_id: 'req-upper-custom', presentation_id: 'pres-upper-custom' },
      // CA2-2491 §C: foreign profile_id on corporate_light look
      { id: 'c7_foreign_cl', user_id: USER_1, theme: { mode: 'preset', preset_id: 'corporate_light', profile_id: 'prof-046-foreign' }, selected_brand_enabled: true, build_restored: true, restore_request_id: 'req-foreign-cl', presentation_id: 'pres-foreign-cl' },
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

  // Case 7f2 (CA2-2491 §B.1 & §C):
  //   - New tab, deck wears Standard A, restore WITHOUT profile_id -> name A stays, ID A goes out, 0 set_theme, 0 listThemes()!
  //   - New tab, Standard A has preset color_overrides #123456: matching #123456 stays, DIFFERENT #654321 clears Standard A!
  //   - New tab, deck wears B (modern_blue) WITHOUT profile_id -> no name, no ID (as today)!
  //   - Invalid profile_id ('../evil') & foreign profile_id ('prof-046-foreign') & missing profile_id -> cleared to null (never substitutes Standard A)!
  //   - Same-browser Director-OFF reload preserves sessionStorage profile (0 listThemes calls).
  let c7NewTabStdABuildTheme
  let c7NewTabBNoIdBuildTheme
  let c7InvalidIdBuildTheme
  let c7ForeignIdBuildTheme
  {
    let listCallsStdA = 0
    const c7NewTabStdA = page.createSession({
      sessionId: 'sess-046',
      presentationId: 'pres-newtab-a',
      getStandardTheme: async () => PROFILE_A,
      listThemes: async () => { listCallsStdA += 1; return { themes: [PROFILE_A, PROFILE_B], count: 2 } },
    })
    await c7NewTabStdA.session.runStandardHydrateEffect()
    assert.equal(c7NewTabStdA.session.getState().activeBuildThemeProfileForSelection?.id, PROFILE_A.id)
    await c7NewTabStdA.session.deliverRestoredFrame({
      type: 'theme_sync',
      session_id: 'sess-046',
      payload: { request_id: 'restore:sess-046:req-std-a-noid', status: 'restored', presentation_id: 'pres-newtab-a', theme: { mode: 'preset', preset_id: 'corporate_light' }, applied: true, desired_status: 'applied' },
    })
    assert.equal(listCallsStdA, 0, 'Case 7f2(a): no profile_id skips listThemes')
    assert.equal(c7NewTabStdA.session.getState().activeBuildThemeProfile?.name, PROFILE_A.name, 'Case 7f2(a / CA2-2491 §B.1): new tab wearing Standard A without profile_id keeps Standard A name')
    assert.equal(c7NewTabStdA.session.getState().activeBuildThemeProfileForSelection?.id, PROFILE_A.id, 'Case 7f2(a / CA2-2491 §C): Standard A profile_id stays')
    c7NewTabStdABuildTheme = plain(c7NewTabStdA.session.getState().buildSendOptions.theme)
    const c7NewTabStdAHandoffs = makeHandoffBundle(c7NewTabStdA.session)
    assert.deepEqual(c7NewTabStdABuildTheme, { ...PROFILE_A.theme_payload, profile_id: PROFILE_A.id }, 'Case 7f2(a): next chat carries Standard A profile_id')
    assert.deepEqual(plain(c7NewTabStdAHandoffs.request.theme), { ...PROFILE_A.theme_payload, profile_id: PROFILE_A.id })
    assert.deepEqual(plain(c7NewTabStdAHandoffs.pendingSubmission.theme), { ...PROFILE_A.theme_payload, profile_id: PROFILE_A.id })
    assert.equal(c7NewTabStdA.sentSetThemes.length, 0, 'Case 7f2(a): 0 set_theme')
    c7NewTabStdA.session.clearTimers()

    // 7f2(a2): Standard A with preset color_overrides #123456: restore WITHOUT profile_id with matching #123456 keeps A, with #654321 clears A!
    const STD_OV_A = { id: 'prof-046-std-ov-a', name: 'Standard Ov A', is_standard: true, theme_payload: { mode: 'preset', preset_id: 'corporate_light', color_overrides: { primary: '#123456' } } }
    const c7StdOvKeep = page.createSession({ sessionId: 'sess-046', presentationId: 'pres-std-ov-keep', getStandardTheme: async () => STD_OV_A })
    await c7StdOvKeep.session.runStandardHydrateEffect()
    await c7StdOvKeep.session.deliverRestoredFrame({
      type: 'theme_sync',
      session_id: 'sess-046',
      payload: { request_id: 'restore:sess-046:req-ov-keep', status: 'restored', presentation_id: 'pres-std-ov-keep', theme: { mode: 'preset', preset_id: 'corporate_light', color_overrides: { primary: '#123456' } }, applied: true, desired_status: 'applied' },
    })
    assert.equal(c7StdOvKeep.session.getState().activeBuildThemeProfileForSelection?.id, STD_OV_A.id, 'Case 7f2(a2): matching preset override keeps Standard A')
    assert.equal(c7StdOvKeep.sentSetThemes.length, 0)
    c7StdOvKeep.session.clearTimers()

    const c7StdOvClear = page.createSession({ sessionId: 'sess-046', presentationId: 'pres-std-ov-clear', getStandardTheme: async () => STD_OV_A })
    await c7StdOvClear.session.runStandardHydrateEffect()
    await c7StdOvClear.session.deliverRestoredFrame({
      type: 'theme_sync',
      session_id: 'sess-046',
      payload: { request_id: 'restore:sess-046:req-ov-clear', status: 'restored', presentation_id: 'pres-std-ov-clear', theme: { mode: 'preset', preset_id: 'corporate_light', color_overrides: { primary: '#654321' } }, applied: true, desired_status: 'applied' },
    })
    assert.equal(c7StdOvClear.session.getState().activeBuildThemeProfile, null, 'Case 7f2(a2): different preset color_overrides clears Standard A')
    assert.deepEqual(plain(c7StdOvClear.session.getState().buildThemeSelection), { mode: 'preset', preset_id: 'corporate_light', color_overrides: { primary: '#654321' } }, 'Case 7f2(a2): adopted deck colours kept')
    assert.equal('profile_id' in c7StdOvClear.session.getState().buildSendOptions.theme, false)
    assert.equal(c7StdOvClear.sentSetThemes.length, 0)
    c7StdOvClear.session.clearTimers()

    // 7f2(b): New tab, Standard A hydrated, deck wears B (modern_blue) WITHOUT profile_id -> no name, no ID (as today)!
    let listCallsBNoId = 0
    const c7NewTabBNoId = page.createSession({
      sessionId: 'sess-046',
      presentationId: 'pres-newtab-b',
      getStandardTheme: async () => PROFILE_A,
      listThemes: async () => { listCallsBNoId += 1; return { themes: [PROFILE_A, PROFILE_B], count: 2 } },
    })
    await c7NewTabBNoId.session.runStandardHydrateEffect()
    assert.equal(c7NewTabBNoId.session.getState().activeBuildThemeProfileForSelection?.id, PROFILE_A.id)
    await c7NewTabBNoId.session.deliverRestoredFrame({ type: 'theme_sync', session_id: 'sess-046', payload: dir1.c2_b_off.restored })
    assert.equal(listCallsBNoId, 0, 'Case 7f2(b): no profile_id skips listThemes')
    assert.equal(c7NewTabBNoId.session.getState().activeBuildThemeProfile, null, 'Case 7f2(b / CA2-2491 §C): deck wearing B without profile_id gets no name')
    assert.equal(c7NewTabBNoId.session.getState().activeBuildThemeProfileForSelection, null)
    c7NewTabBNoIdBuildTheme = plain(c7NewTabBNoId.session.getState().buildSendOptions.theme)
    assert.equal('profile_id' in c7NewTabBNoIdBuildTheme, false, 'Case 7f2(b): no profile_id sent')
    assert.equal(c7NewTabBNoId.sentSetThemes.length, 0)
    c7NewTabBNoId.session.clearTimers()

    // 7f2(c): Invalid profile_id ('../evil') on Standard A's look -> clears hydrated Standard A (0 listThemes calls, NO profile_id)!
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
    assert.equal(listCalls3d, 0, 'Case 7f2(c): invalid profile_id skips listThemes')
    assert.equal(c7PreInvalid.session.getState().activeBuildThemeProfile, null, 'Case 7f2(c): invalid profile_id clears hydrated Standard A')
    c7InvalidIdBuildTheme = plain(c7PreInvalid.session.getState().buildSendOptions.theme)
    assert.equal('profile_id' in c7InvalidIdBuildTheme, false)
    assert.equal(c7PreInvalid.sentSetThemes.length, 0)
    c7PreInvalid.session.clearTimers()

    // 7f2(d): Foreign profile_id ('prof-046-foreign') on Standard A's look -> NOT in owner's list -> clears hydrated Standard A (never substitutes A)!
    const c7PreForeign = page.createSession({
      sessionId: 'sess-046',
      presentationId: 'pres-foreign-cl',
      getStandardTheme: async () => PROFILE_A,
      listThemes: async () => ({ themes: [PROFILE_A, PROFILE_B], count: 2 }),
    })
    await c7PreForeign.session.runStandardHydrateEffect()
    assert.equal(c7PreForeign.session.getState().activeBuildThemeProfileForSelection?.id, PROFILE_A.id)
    await c7PreForeign.session.deliverRestoredFrame({ type: 'theme_sync', session_id: 'sess-046', payload: dir1.c7_foreign_cl.restored })
    assert.equal(c7PreForeign.session.getState().activeBuildThemeProfile, null, 'Case 7f2(d / CA2-2491 §C): foreign profile_id clears hydrated Standard A')
    c7ForeignIdBuildTheme = plain(c7PreForeign.session.getState().buildSendOptions.theme)
    assert.equal('profile_id' in c7ForeignIdBuildTheme, false, 'Case 7f2(d): foreign profile_id sends NO profile_id')
    assert.equal(c7PreForeign.sentSetThemes.length, 0)
    c7PreForeign.session.clearTimers()

    // 7f2(e): Same-browser reload with Director switch OFF (sessionStorage already holds PROFILE_A): preserves PROFILE_A, 0 listThemes calls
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

  // ---------------------------------------------------------------------------
  // CASE 7h (CA2-2492 §A + REPAIR-GEMINI-C L15): Fresh browser restore of saved preset
  //   with color_overrides { primary: '#123456' } and profile_id:
  //   test (1) matching palette, (2) different primary #654321, (3) missing primary / empty / only-invalid,
  //   (4) extra slot (saved extra & deck extra), (5) same values with hex case + whitespace + slot order changed,
  //   (6) retaining vs clearing existing same-ID profile during lookup, and
  //   (7) delayed listThemes() mismatch + different local choice before its answer!
  // ---------------------------------------------------------------------------
  const c7OvOutputs = {}
  {
    const runPresetOvCase = async (label, savedThemePayload, restoredPayload = dir1.c7_preset_ov.restored, expectMatch = false) => {
      const s = page.createSession({
        sessionId: 'sess-046',
        presentationId: restoredPayload.presentation_id,
        listThemes: async () => ({
          themes: [
            PROFILE_A,
            { id: PROFILE_PRESET_OV.id, name: PROFILE_PRESET_OV.name, is_standard: false, theme_payload: savedThemePayload },
          ],
          count: 2,
        }),
      })
      await s.session.deliverRestoredFrame({ type: 'theme_sync', session_id: 'sess-046', payload: restoredPayload })
      const st = s.session.getState()
      const nextChat = plain(st.buildSendOptions.theme)
      const handoffs = makeHandoffBundle(s.session)
      const expectedDeckOverrides = restoredPayload.theme.color_overrides
      assert.deepEqual(plain(st.buildThemeSelection.color_overrides), expectedDeckOverrides, `Case 7h (${label}): adopted deck colours preserved`)
      assert.equal(s.sentSetThemes.length, 0, `Case 7h (${label}): 0 set_theme`)
      if (expectMatch) {
        assert.equal(st.activeBuildThemeProfile?.id, PROFILE_PRESET_OV.id, `Case 7h (${label}): activeBuildThemeProfile matched`)
        assert.equal(st.activeBuildThemeProfileForSelection?.id, PROFILE_PRESET_OV.id, `Case 7h (${label}): activeBuildThemeProfileForSelection matched`)
        assert.equal(nextChat.profile_id, PROFILE_PRESET_OV.id, `Case 7h (${label}): next chat carries profile_id`)
        assert.equal(plain(handoffs.request.theme).profile_id, PROFILE_PRESET_OV.id, `Case 7h (${label}): handoff #1 carries profile_id`)
        assert.equal(plain(handoffs.pendingSubmission.theme).profile_id, PROFILE_PRESET_OV.id, `Case 7h (${label}): handoff #2 carries profile_id`)
      } else {
        assert.equal(st.activeBuildThemeProfile, null, `Case 7h (${label}): mismatch clears activeBuildThemeProfile`)
        assert.equal(st.activeBuildThemeProfileForSelection, null, `Case 7h (${label}): mismatch clears activeBuildThemeProfileForSelection`)
        assert.equal('profile_id' in nextChat, false, `Case 7h (${label}): next chat sends NO profile_id`)
        assert.equal('profile_id' in plain(handoffs.request.theme), false, `Case 7h (${label}): handoff #1 sends NO profile_id`)
        assert.equal('profile_id' in plain(handoffs.pendingSubmission.theme), false, `Case 7h (${label}): handoff #2 sends NO profile_id`)
      }
      s.session.clearTimers()
      c7OvOutputs[label] = nextChat
    }

    await runPresetOvCase('match_exact', { mode: 'preset', preset_id: 'corporate_light', color_overrides: { primary: '#123456' } }, dir1.c7_preset_ov.restored, true)
    await runPresetOvCase('diff_primary', { mode: 'preset', preset_id: 'corporate_light', color_overrides: { primary: '#654321' } }, dir1.c7_preset_ov.restored, false)
    await runPresetOvCase('missing_primary', { mode: 'preset', preset_id: 'corporate_light' }, dir1.c7_preset_ov.restored, false)
    await runPresetOvCase('empty_overrides_vs_primary', { mode: 'preset', preset_id: 'corporate_light', color_overrides: {} }, dir1.c7_preset_ov.restored, false)
    await runPresetOvCase('only_invalid_vs_primary', { mode: 'preset', preset_id: 'corporate_light', color_overrides: { primary: '#123' } }, dir1.c7_preset_ov.restored, false)
    await runPresetOvCase('extra_slot_in_saved', { mode: 'preset', preset_id: 'corporate_light', color_overrides: { primary: '#123456', accent: '#abcdef' } }, dir1.c7_preset_ov.restored, false)
    await runPresetOvCase('extra_slot_in_deck', { mode: 'preset', preset_id: 'corporate_light', color_overrides: { primary: '#123456' } }, dir1.c7_preset_ov_two_slots.restored, false)
    await runPresetOvCase('case_whitespace_order_match', { mode: 'preset', preset_id: 'corporate_light', color_overrides: { accent: ' #ABCDEF ', primary: ' #123456 ', ignored: '#123' } }, dir1.c7_preset_ov_two_slots.restored, true)

    // Comparison (b): retaining existing same-ID profile during async listThemes() lookup
    let resolveRetainCheck
    const c7RetainMismatch = page.createSession({
      sessionId: 'sess-046',
      presentationId: 'pres-preset-ov',
      initialActiveProfile: { id: PROFILE_PRESET_OV.id, name: PROFILE_PRESET_OV.name, theme_payload: { mode: 'preset', preset_id: 'corporate_light', color_overrides: { primary: '#654321' } } },
      listThemes: () => new Promise(r => { resolveRetainCheck = r }),
    })
    c7RetainMismatch.session.startRestoredFrame({ type: 'theme_sync', session_id: 'sess-046', payload: dir1.c7_preset_ov.restored })
    assert.equal(c7RetainMismatch.session.getState().activeBuildThemeProfile, null, 'Case 7h(b): stale same-ID profile with different color_overrides cleared immediately during lookup')
    resolveRetainCheck({ themes: [PROFILE_PRESET_OV], count: 1 })
    await new Promise(r => setTimeout(r, 0))
    assert.equal(c7RetainMismatch.session.getState().activeBuildThemeProfile?.id, PROFILE_PRESET_OV.id)
    c7RetainMismatch.session.clearTimers()

    let resolveRetainMatch
    const c7RetainMatch = page.createSession({
      sessionId: 'sess-046',
      presentationId: 'pres-preset-ov',
      initialActiveProfile: { id: PROFILE_PRESET_OV.id, name: PROFILE_PRESET_OV.name, theme_payload: { mode: 'preset', preset_id: 'corporate_light', color_overrides: { primary: '#123456' } } },
      listThemes: () => new Promise(r => { resolveRetainMatch = r }),
    })
    c7RetainMatch.session.startRestoredFrame({ type: 'theme_sync', session_id: 'sess-046', payload: dir1.c7_preset_ov.restored })
    assert.equal(c7RetainMatch.session.getState().activeBuildThemeProfile?.id, PROFILE_PRESET_OV.id, 'Case 7h(b): matching same-ID profile retained during lookup')
    resolveRetainMatch({ themes: [PROFILE_PRESET_OV], count: 1 })
    await new Promise(r => setTimeout(r, 0))
    c7RetainMatch.session.clearTimers()

    // Delayed listThemes() mismatch + different local choice before its answer (REPAIR-GEMINI-C L15)
    let resolveDelayedMismatchSaved
    const c7DelayedMismatchSaved = page.createSession({
      sessionId: 'sess-046',
      presentationId: 'pres-preset-ov',
      listThemes: () => new Promise(r => { resolveDelayedMismatchSaved = r }),
    })
    c7DelayedMismatchSaved.session.startRestoredFrame({ type: 'theme_sync', session_id: 'sess-046', payload: dir1.c7_preset_ov.restored })
    // User picks saved theme B BEFORE delayed listThemes() resolves with mismatched #654321
    c7DelayedMismatchSaved.session.handleActiveBuildThemeProfileChange(PROFILE_B)
    c7DelayedMismatchSaved.session.handleBuildThemeChange(PROFILE_B.theme_payload)
    resolveDelayedMismatchSaved({
      themes: [PROFILE_A, PROFILE_B, { ...PROFILE_PRESET_OV, theme_payload: { mode: 'preset', preset_id: 'corporate_light', color_overrides: { primary: '#654321' } } }],
      count: 3,
    })
    await new Promise(r => setTimeout(r, 0))
    assert.equal(c7DelayedMismatchSaved.session.getState().activeBuildThemeProfileForSelection?.id, PROFILE_B.id, 'Case 7h(delayed mismatch + local saved pick): late mismatch does not clobber newer local pick')
    assert.deepEqual(plain(c7DelayedMismatchSaved.session.getState().buildSendOptions.theme), { ...PROFILE_B.theme_payload, profile_id: PROFILE_B.id })
    c7DelayedMismatchSaved.session.clearTimers()

    let resolveDelayedMismatchPlain
    const c7DelayedMismatchPlain = page.createSession({
      sessionId: 'sess-046',
      presentationId: 'pres-preset-ov',
      listThemes: () => new Promise(r => { resolveDelayedMismatchPlain = r }),
    })
    c7DelayedMismatchPlain.session.startRestoredFrame({ type: 'theme_sync', session_id: 'sess-046', payload: dir1.c7_preset_ov.restored })
    // User picks different plain preset override BEFORE delayed listThemes() answers
    c7DelayedMismatchPlain.session.handleBuildThemeChange({ mode: 'preset', preset_id: 'corporate_light', color_overrides: { primary: '#999999' } })
    resolveDelayedMismatchPlain({
      themes: [{ ...PROFILE_PRESET_OV, theme_payload: { mode: 'preset', preset_id: 'corporate_light', color_overrides: { primary: '#654321' } } }],
      count: 1,
    })
    await new Promise(r => setTimeout(r, 0))
    assert.deepEqual(plain(c7DelayedMismatchPlain.session.getState().buildThemeSelection), { mode: 'preset', preset_id: 'corporate_light', color_overrides: { primary: '#999999' } }, 'Case 7h(delayed mismatch + local override pick): local choice preserved')
    assert.equal(c7DelayedMismatchPlain.session.getState().activeBuildThemeProfile, null)
    c7DelayedMismatchPlain.session.clearTimers()
  }

  // ---------------------------------------------------------------------------
  // CASE 7i (CA2-2492 §B): Uppercase-hex + short #123 + empty-map cross-side proof:
  //   pass BOTH saved theme (strict_fonts=True) AND deck theme (strict_fonts=False) through
  //   Director 09cea2c6's REAL normalize_build_theme_selection, then restore -> equal, ID & kit preserved!
  //   Also prove raw uppercase + #123 vs Director-cleaned matches identically (both sides cleaned).
  // ---------------------------------------------------------------------------
  let c7UpperBothNormBuildTheme
  let c7UpperRawVsCleanBuildTheme
  let c7EmptyOvBothNormBuildTheme
  let c7UpperCustomBothNormBuildTheme
  {
    // Verify Director 09cea2c6 really lowercases hexes, drops short #123, and drops empty color_overrides!
    assert.deepEqual(
      dir1.c7_upper_saved_norm.normalized,
      { mode: 'preset', preset_id: 'corporate_light', color_overrides: { primary: '#abcdef', accent: '#12ab34' } },
      'CA2-2492 §B: Director 09cea2c6 lowercases saved theme hexes and drops #123',
    )
    assert.deepEqual(
      dir1.c7_upper_deck.normalized,
      { mode: 'preset', preset_id: 'corporate_light', color_overrides: { primary: '#abcdef', accent: '#12ab34' }, profile_id: PROFILE_UPPER_HEX.id },
      'CA2-2492 §B: Director 09cea2c6 lowercases deck theme hexes, drops #123, keeps profile_id',
    )
    assert.deepEqual(
      dir1.c7_empty_ov_saved_norm.normalized,
      { mode: 'preset', preset_id: 'corporate_light' },
      'CA2-2492 §B: Director 09cea2c6 drops empty color_overrides map after removing #123',
    )
    assert.deepEqual(
      dir1.c7_upper_custom_saved_norm.normalized,
      { mode: 'custom', primary_hex: '#abcdef', color_overrides: { accent: '#fedcba' } },
      'CA2-2492 §B: Director 09cea2c6 lowercases custom hexes and drops #123',
    )

    // 7i(1): BOTH saved theme AND deck theme went through Director 09cea2c6 normalize_build_theme_selection
    const c7UpperBoth = page.createSession({
      sessionId: 'sess-046',
      presentationId: 'pres-upper',
      listThemes: async () => ({
        themes: [{ id: PROFILE_UPPER_HEX.id, name: PROFILE_UPPER_HEX.name, is_standard: false, theme_payload: dir1.c7_upper_saved_norm.normalized }],
        count: 1,
      }),
    })
    await c7UpperBoth.session.deliverRestoredFrame({ type: 'theme_sync', session_id: 'sess-046', payload: dir1.c7_upper_deck.restored })
    assert.equal(c7UpperBoth.session.getState().activeBuildThemeProfileForSelection?.id, PROFILE_UPPER_HEX.id, 'CA2-2492 §B: Director-normalized uppercase preset matches on restore')
    c7UpperBothNormBuildTheme = plain(c7UpperBoth.session.getState().buildSendOptions.theme)
    const upperBothHandoffs = makeHandoffBundle(c7UpperBoth.session)
    assert.equal(c7UpperBothNormBuildTheme.profile_id, PROFILE_UPPER_HEX.id)
    assert.equal(plain(upperBothHandoffs.request.theme).profile_id, PROFILE_UPPER_HEX.id)
    assert.equal(plain(upperBothHandoffs.pendingSubmission.theme).profile_id, PROFILE_UPPER_HEX.id)
    assert.equal(c7UpperBoth.sentSetThemes.length, 0)
    c7UpperBoth.session.clearTimers()

    // 7i(2): Raw uppercase + #123 saved theme vs Director-cleaned deck theme -> STILL equal (both sides cleaned!)
    const c7UpperRawVsClean = page.createSession({
      sessionId: 'sess-046',
      presentationId: 'pres-upper',
      listThemes: async () => ({
        themes: [PROFILE_UPPER_HEX], // RAW uppercase #ABCDEF, #12AB34, and short #123!
        count: 1,
      }),
    })
    await c7UpperRawVsClean.session.deliverRestoredFrame({ type: 'theme_sync', session_id: 'sess-046', payload: dir1.c7_upper_deck.restored })
    assert.equal(c7UpperRawVsClean.session.getState().activeBuildThemeProfileForSelection?.id, PROFILE_UPPER_HEX.id, 'CA2-2492 §B: raw uppercase + #123 matches Director-cleaned after identical cleanup')
    c7UpperRawVsCleanBuildTheme = plain(c7UpperRawVsClean.session.getState().buildSendOptions.theme)
    assert.equal(c7UpperRawVsCleanBuildTheme.profile_id, PROFILE_UPPER_HEX.id)
    c7UpperRawVsClean.session.clearTimers()

    // 7i(3): Empty / only-invalid #123 color_overrides map vs missing map -> equal!
    const c7EmptyOv = page.createSession({
      sessionId: 'sess-046',
      presentationId: 'pres-empty-ov',
      listThemes: async () => ({
        themes: [PROFILE_EMPTY_OV], // RAW { short_bad: '#123' } vs Director-cleaned (no color_overrides key)!
        count: 1,
      }),
    })
    await c7EmptyOv.session.deliverRestoredFrame({ type: 'theme_sync', session_id: 'sess-046', payload: dir1.c7_empty_ov_deck.restored })
    assert.equal(c7EmptyOv.session.getState().activeBuildThemeProfileForSelection?.id, PROFILE_EMPTY_OV.id, 'CA2-2492 §B: only-invalid #123 map equals missing color_overrides')
    c7EmptyOvBothNormBuildTheme = plain(c7EmptyOv.session.getState().buildSendOptions.theme)
    assert.equal(c7EmptyOvBothNormBuildTheme.profile_id, PROFILE_EMPTY_OV.id)
    c7EmptyOv.session.clearTimers()

    // 7i(4): Custom theme with uppercase hexes through Director 09cea2c6 on BOTH ways -> equal!
    const c7UpperCustom = page.createSession({
      sessionId: 'sess-046',
      presentationId: 'pres-upper-custom',
      listThemes: async () => ({
        themes: [{ id: PROFILE_UPPER_CUSTOM.id, name: PROFILE_UPPER_CUSTOM.name, is_standard: false, theme_payload: dir1.c7_upper_custom_saved_norm.normalized }],
        count: 1,
      }),
    })
    await c7UpperCustom.session.deliverRestoredFrame({ type: 'theme_sync', session_id: 'sess-046', payload: dir1.c7_upper_custom_deck.restored })
    assert.equal(c7UpperCustom.session.getState().activeBuildThemeProfileForSelection?.id, PROFILE_UPPER_CUSTOM.id, 'CA2-2492 §B: Director-normalized uppercase custom theme matches on restore')
    c7UpperCustomBothNormBuildTheme = plain(c7UpperCustom.session.getState().buildSendOptions.theme)
    assert.equal(c7UpperCustomBothNormBuildTheme.profile_id, PROFILE_UPPER_CUSTOM.id)
    c7UpperCustom.session.clearTimers()
  }

  // Verify ALL Case 7 outgoing payloads against REAL Director 09cea2c6 resolve_deck_brand ON!
  const dir2 = runDirectorBatch({
    profiles: dirProfiles,
    cases: [
      { id: 'c7_b', user_id: USER_1, theme: c7BuildTheme, selected_brand_enabled: true },
      { id: 'c7_same', user_id: USER_1, theme: c7SameBuildTheme, selected_brand_enabled: true },
      { id: 'c7_missing', user_id: USER_1, theme: c7MissingBuildTheme, selected_brand_enabled: true },
      { id: 'c7_newtab_std_a', user_id: USER_1, theme: c7NewTabStdABuildTheme, selected_brand_enabled: true },
      { id: 'c7_newtab_b_noid', user_id: USER_1, theme: c7NewTabBNoIdBuildTheme, selected_brand_enabled: true },
      { id: 'c7_invalid_id', user_id: USER_1, theme: c7InvalidIdBuildTheme, selected_brand_enabled: true },
      { id: 'c7_foreign_id', user_id: USER_1, theme: c7ForeignIdBuildTheme, selected_brand_enabled: true },
      { id: 'c7_ov_match', user_id: USER_1, theme: c7OvOutputs.match_exact, selected_brand_enabled: true },
      { id: 'c7_ov_diff', user_id: USER_1, theme: c7OvOutputs.diff_primary, selected_brand_enabled: true },
      { id: 'c7_ov_missing', user_id: USER_1, theme: c7OvOutputs.missing_primary, selected_brand_enabled: true },
      { id: 'c7_ov_empty', user_id: USER_1, theme: c7OvOutputs.empty_overrides_vs_primary, selected_brand_enabled: true },
      { id: 'c7_ov_extra_saved', user_id: USER_1, theme: c7OvOutputs.extra_slot_in_saved, selected_brand_enabled: true },
      { id: 'c7_ov_extra_deck', user_id: USER_1, theme: c7OvOutputs.extra_slot_in_deck, selected_brand_enabled: true },
      { id: 'c7_ov_case_order', user_id: USER_1, theme: c7OvOutputs.case_whitespace_order_match, selected_brand_enabled: true },
      { id: 'c7_upper_both', user_id: USER_1, theme: c7UpperBothNormBuildTheme, selected_brand_enabled: true },
      { id: 'c7_upper_raw_vs_clean', user_id: USER_1, theme: c7UpperRawVsCleanBuildTheme, selected_brand_enabled: true },
      { id: 'c7_empty_ov', user_id: USER_1, theme: c7EmptyOvBothNormBuildTheme, selected_brand_enabled: true },
      { id: 'c7_upper_custom', user_id: USER_1, theme: c7UpperCustomBothNormBuildTheme, selected_brand_enabled: true },
    ],
  })
  assert.deepEqual(dir2.c7_b.kit, BRAND_B, 'Director 09cea2c6 ON Case 7 (another browser): resolves kit B')
  assert.deepEqual(dir2.c7_same.kit, BRAND_B, 'Director 09cea2c6 ON Case 7b (another browser same-palette): resolves kit B')
  assert.equal(dir2.c7_missing.kit, null, 'Director 09cea2c6 ON Case 7c (another browser missing profile): resolves none')
  assert.deepEqual(dir2.c7_newtab_std_a.kit, BRAND_A, 'Director 09cea2c6 ON Case 7f2(a): new tab Standard A without profile_id keeps kit A')
  assert.equal(dir2.c7_newtab_b_noid.kit, null, 'Director 09cea2c6 ON Case 7f2(b): new tab B without profile_id resolves none')
  assert.equal(dir2.c7_invalid_id.kit, null, 'Director 09cea2c6 ON Case 7f2(c): invalid profile_id resolves none')
  assert.equal(dir2.c7_foreign_id.kit, null, 'Director 09cea2c6 ON Case 7f2(d): foreign profile_id resolves none')
  assert.deepEqual(dir2.c7_ov_match.kit, BRAND_B, 'Director 09cea2c6 ON Case 7h (matching preset override): resolves kit B')
  assert.equal(dir2.c7_ov_diff.kit, null, 'Director 09cea2c6 ON Case 7h (different primary #654321): resolves none')
  assert.equal(dir2.c7_ov_missing.kit, null, 'Director 09cea2c6 ON Case 7h (missing primary): resolves none')
  assert.equal(dir2.c7_ov_empty.kit, null, 'Director 09cea2c6 ON Case 7h (empty overrides): resolves none')
  assert.equal(dir2.c7_ov_extra_saved.kit, null, 'Director 09cea2c6 ON Case 7h (extra slot in saved): resolves none')
  assert.equal(dir2.c7_ov_extra_deck.kit, null, 'Director 09cea2c6 ON Case 7h (extra slot in deck): resolves none')
  assert.deepEqual(dir2.c7_ov_case_order.kit, BRAND_B, 'Director 09cea2c6 ON Case 7h (hex case + slot order changed): resolves kit B')
  assert.deepEqual(dir2.c7_upper_both.kit, BRAND_B, 'Director 09cea2c6 ON Case 7i (CA2-2492 §B uppercase preset both-normalized): resolves kit B')
  assert.deepEqual(dir2.c7_upper_raw_vs_clean.kit, BRAND_B, 'Director 09cea2c6 ON Case 7i (CA2-2492 §B raw uppercase + #123 vs cleaned): resolves kit B')
  assert.deepEqual(dir2.c7_empty_ov.kit, BRAND_B, 'Director 09cea2c6 ON Case 7i (CA2-2492 §B only-invalid #123 vs missing): resolves kit B')
  assert.deepEqual(dir2.c7_upper_custom.kit, BRAND_B, 'Director 09cea2c6 ON Case 7i (CA2-2492 §B uppercase custom both-normalized): resolves kit B')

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
    await check('2. CA2-2481 §C.2/§C.3/§E + CA2-2491 + CA2-2492 cross-side real-function proof (Studio real page.tsx + ChatInput + chat-parity-themes -> Director 09cea2c6 normalize_build_theme_selection + resolve_deck_brand + restored_theme_payload, cases 1-8 + preview isolation)', () =>
      checkCrossSideEndToEnd(runDirectorBatch),
    )

    await check('3. brandSigned: GET/PUT signed headers on exact encoded path, resolveDirectorUserId, GET-miss-only email fallback, fail-closed, switch-OFF parity', () =>
      checkBrandSigned(),
    )

    await check('4. negative-control mutants (24/24 caught RED)', async () => {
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
          { [BUILDER_PAGE]: swap(readRaw(BUILDER_PAGE), '          matched.theme_payload.mode !== \'auto\' &&\n          restoredThemeSelectionsMatch(matched.theme_payload, pending.selection)', '          matched.theme_payload.mode !== \'auto\'') },
        ],
        [
          'another-browser restore uses global buildThemeSelectionsEqual (ignores preset color_overrides, CA2-2492 §A)',
          ov => checkCrossSideEndToEnd(runDirectorBatch, ov),
          { [BUILDER_PAGE]: swap(readRaw(BUILDER_PAGE), '          matched.theme_payload.mode !== \'auto\' &&\n          restoredThemeSelectionsMatch(matched.theme_payload, pending.selection)', '          matched.theme_payload.mode !== \'auto\' &&\n          buildThemeSelectionsEqual(matched.theme_payload, pending.selection)') },
        ],
        [
          'during-lookup same-ID retention uses global buildThemeProfileMatchesSelection (ignores preset color_overrides)',
          ov => checkCrossSideEndToEnd(runDirectorBatch, ov),
          { [BUILDER_PAGE]: swap(readRaw(BUILDER_PAGE), '      current?.id === pending.profileId && restoredThemeSelectionsMatch(current.theme_payload, pending.selection)', '      current?.id === pending.profileId && buildThemeProfileMatchesSelection(current, pending.selection)') },
        ],
        [
          'normalizePresetColorOverrides skips lowercase normalization (CA2-2492 §B false refusal)',
          ov => checkCrossSideEndToEnd(runDirectorBatch, ov),
          { [BUILDER_PAGE]: swap(readRaw(BUILDER_PAGE), '        cleaned[slot] = normalized.toLowerCase()', '        cleaned[slot] = normalized') },
        ],
        [
          'normalizePresetColorOverrides keeps short invalid #123 hexes (CA2-2492 §B raw-vs-cleaned mismatch)',
          ov => checkCrossSideEndToEnd(runDirectorBatch, ov),
          { [BUILDER_PAGE]: swap(readRaw(BUILDER_PAGE), '      if (/^#[0-9a-fA-F]{6}$/.test(normalized)) {\n        cleaned[slot] = normalized.toLowerCase()\n      }', '      cleaned[slot] = normalized.toLowerCase()') },
        ],
        [
          'profile-less restore clears matching Standard A (CA2-2491 §B.1 regression)',
          ov => checkCrossSideEndToEnd(runDirectorBatch, ov),
          { [BUILDER_PAGE]: swap(readRaw(BUILDER_PAGE), '      if (pending.hasInvalidProfileId) {\n        setActiveBuildThemeProfile(null)\n      } else {\n        setActiveBuildThemeProfile(current => (\n          current && restoredThemeSelectionsMatch(current.theme_payload, pending.selection)\n            ? current\n            : null\n        ))\n      }', '      setActiveBuildThemeProfile(null)') },
        ],
        [
          'invalid explicit profile_id fails to clear hydrated Standard A (CA2-2491 §B.1)',
          ov => checkCrossSideEndToEnd(runDirectorBatch, ov),
          { [BUILDER_PAGE]: swap(readRaw(BUILDER_PAGE), '      if (pending.hasInvalidProfileId) {\n        setActiveBuildThemeProfile(null)', '      if (false && pending.hasInvalidProfileId) {\n        setActiveBuildThemeProfile(null)') },
        ],
        [
          'Standard reload block drops late-reply guard (CA2-2492 §C)',
          ov => checkCrossSideEndToEnd(runDirectorBatch, ov),
          { [BUILDER_PAGE]: swap(readRaw(BUILDER_PAGE), '            standardReloadGuardSeqRef.current === reloadGuardSeq &&\n            !themeSelectionChangedLocallyRef.current &&', '            true &&') },
        ],
        [
          'Standard reload block ignores preset color_overrides (REPAIR-GEMINI-C L9)',
          ov => checkCrossSideEndToEnd(runDirectorBatch, ov),
          { [BUILDER_PAGE]: swap(readRaw(BUILDER_PAGE), '            restoredThemeSelectionsMatch(profile.theme_payload, stored.buildThemeSelection)', '            buildThemeSelectionsEqual(profile.theme_payload, stored.buildThemeSelection)') },
        ],
        [
          'captureRestoredThemeProfile omits NEXT_PUBLIC_STUDIO_THEME_RESTORE OFF guard (vr046-final #1040)',
          ov => checkCrossSideEndToEnd(runDirectorBatch, ov),
          { [BUILDER_PAGE]: swap(readRaw(BUILDER_PAGE), "    if (String(process.env.NEXT_PUBLIC_STUDIO_THEME_RESTORE) !== 'true') return\n", '') },
        ],
        [
          'onMessage invokes captureRestoredThemeProfile when NEXT_PUBLIC_STUDIO_THEME_RESTORE is OFF (vr046-final #1040)',
          ov => checkCrossSideEndToEnd(runDirectorBatch, ov),
          { [BUILDER_PAGE]: swap(readRaw(BUILDER_PAGE), "      if (String(process.env.NEXT_PUBLIC_STUDIO_THEME_RESTORE) === 'true' && message.type === 'theme_sync' && message.payload.status === 'restored') captureRestoredThemeProfile(message)", "      if (message.type === 'theme_sync' && message.payload.status === 'restored') captureRestoredThemeProfile(message)") },
        ],
        [
          'handleActiveBuildThemeProfileChange does not invalidate in-flight restored lookup',
          ov => checkCrossSideEndToEnd(runDirectorBatch, ov),
          { [BUILDER_PAGE]: swap(readRaw(BUILDER_PAGE), '    if (profile) saveSessionOnFirstAction()\n    restoredThemeProfileSeqRef.current += 1\n    standardReloadGuardSeqRef.current += 1\n    pendingRestoredThemeProfileRef.current = null', '    if (profile) saveSessionOnFirstAction()') },
        ],
        [
          'runThemeDirective retains active saved profile on identical-colour preset',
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
    const { stripStopCapability057Later } = await import('./studio-057-stop-capability-strip.mjs')
    const { stripCloseDeck058Later } = await import('./studio-058-delete-deck-strip.mjs')
    const { stripRealLimit051Later } = await import('./studio-051-real-limit-strip.mjs')
    const { stripManualGeometry111R2Later } = await import('./studio-111-geometry-r2-strip.mjs')
    const { stripJoinStudio3 } = await import('./studio-join3-strip.mjs')
    const { stripAppText } = await import('./studio-app-text-strip.mjs')
    assert.equal(PIECE_046_BASE_COMMIT, BASE_COMMIT)
    const peel053On054Test = (rel, text) => {
      if (rel !== 'scripts/test-order-build-guard-054.mjs') return text
      return text
        .replace("import { stripFinishedDecks053 } from './studio-053-finished-decks-strip.mjs'\n", '')
        .replaceAll('stripFinishedDecks053(rel, readFile(rel))', 'readFile(rel)')
    }
    for (const rel of PIECE_046_STRIP_FILES.filter(f => !f.startsWith('scripts/'))) {
      const current = undo047DirectorLocks(rel, peel053On054Test(rel, stripStopCapability057Later(rel, stripRealLimit051Later(rel, stripManualGeometry111R2Later(rel, stripCloseDeck058Later(rel, readRaw(rel)))))))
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
      stripJoinStudio3(BUILDER_PAGE, undo046BrandOwner(BUILDER_PAGE, stripStopCapability057Later(BUILDER_PAGE, stripRealLimit051Later(BUILDER_PAGE, stripManualGeometry111R2Later(BUILDER_PAGE, rawPage))))),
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

  console.log(`\nPASS — ${passed}/${passed} Piece 046 Studio + cross-side Director 09cea2c6 checks passed (0 external sockets)`)
}

await run()
