// Order Piece 075 — Turn off activity tracking and hold incomplete account deletion (E15-4, E15-13)
// Offline proof script (`privacyCut`):
//   1. Omits <Analytics /> in app/layout.tsx; makes lib/analytics.ts (trackCta, trackSlideView) inert;
//      removes direct @vercel/analytics track() calls in both v3 and v3-uat ZoomBuild components;
//      zero runtime imports of @vercel/analytics or @vercel/speed-insights remain.
//   2. Verifies rendered layout and both ZoomBuild components (signed-out & signed-in mocks) emit
//      zero analytics scripts or events across scroll stops and button clicks.
//   3. Verifies both privacy views (StudioAccountPrivacy V4 shell + ClassicPrivacySettingsPage) in
//      app/(app)/settings/privacy/page.tsx across signed-in, signed-out, loading, and LAUNCH_WORDING
//      states: Activity Tracking toggle hidden (zero /api/preferences fetches/patches; stored choices
//      intact), EXPORT_JSON_LABEL === "Export" (including disabled state), enabled ONLY when signed in,
//      adjacent JSON scope sentence preserved, slide download direction to each deck (/dashboard), and
//      "Request account deletion" linking to support@deckster.xyz + /help.
//   4. Verifies app/(app)/settings/security/page.tsx across both shells, sign-in states, and
//      LAUNCH_WORDING states: Authentication preserved, Danger Zone / typed confirmation / delete &
//      sign-out flow replaced by Account deletion card with exact verification copy, IDENTICAL
//      "Request account deletion" link target as Privacy, /help link, and ZERO DELETE or sign-out calls.
//   5. Verifies DELETE /api/account returns 401 unauthenticated and 409 authenticated BEFORE any
//      side effects (zero DB/Stripe/storage calls, zero bypass flag), with support@deckster.xyz
//      direction and preserved operational error logging.
//   6. Verifies scripts/studio-075-privacy-cut-strip.mjs exact-once inverse recovery, wording
//      conditional preservation, unrelated-edit detection, and drift/duplication RED failures.
//   7. Verifies switch gate helper and negative-control mutation detection.
//
// Usage: node scripts/test-order-privacy-cut.mjs
// Offline only: host network guard installed; zero real DB, UAT, or external calls.

import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import dns from "node:dns"
import fs from "node:fs"
import net from "node:net"
import path from "node:path"
import vm from "node:vm"
import { fileURLToPath } from "node:url"
import ts from "typescript"
import {
  PRIVACY_CUT_075_ACCOUNT_PAIRS,
  PRIVACY_CUT_075_PAIRS,
  stripPrivacyCut075,
  stripPrivacyCut075AccountRoute,
} from "./studio-075-privacy-cut-strip.mjs"

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const read = (rel) => fs.readFileSync(path.join(REPO, rel), "utf8")
const git = (...args) =>
  execFileSync("git", args, {
    cwd: REPO,
    encoding: "utf8",
    maxBuffer: 1 << 28,
    stdio: ["ignore", "pipe", "pipe"],
  })

// Install offline host network guard so no accidental network call can ever escape.
const origConnect = net.Socket.prototype.connect
const origLookup = dns.lookup
net.Socket.prototype.connect = function guardedConnect() {
  throw new Error("Offline proof guard: outbound TCP connection blocked")
}
dns.lookup = function guardedLookup() {
  throw new Error("Offline proof guard: DNS lookup blocked")
}

let passed = 0
let failed = 0

async function check(name, fn) {
  try {
    await fn()
    passed += 1
    console.log(`  ok   ${name}`)
  } catch (error) {
    failed += 1
    console.error(`  FAIL ${name}`)
    console.error(`       ${error?.stack || error}`)
  }
}

function transpile(source, fileName) {
  const result = ts.transpileModule(source, {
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
  const errors = (result.diagnostics ?? []).filter(
    (d) => d.category === ts.DiagnosticCategory.Error
  )
  assert.equal(
    errors.length,
    0,
    `${fileName} transpile error: ${errors.map((e) => ts.flattenDiagnosticMessageText(e.messageText, "\n")).join("; ")}`
  )
  return result.outputText
}

function walkFiles(dir, exts, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".") || entry.name === "node_modules") continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walkFiles(full, exts, out)
    else if (exts.some((ext) => entry.name.endsWith(ext))) out.push(full)
  }
  return out
}

const jsx = (type, props, key) => ({ type, props: props ?? {}, key })
const Fragment = Symbol.for("privacyCut.Fragment")

function collectNodes(tree, predicate, out = []) {
  if (tree == null || typeof tree === "boolean") return out
  if (Array.isArray(tree)) {
    for (const item of tree) collectNodes(item, predicate, out)
    return out
  }
  if (typeof tree === "object") {
    if (predicate(tree)) out.push(tree)
    collectNodes(tree.props?.children, predicate, out)
  }
  return out
}

function renderText(tree) {
  if (tree == null || typeof tree === "boolean") return ""
  if (typeof tree === "string" || typeof tree === "number") return String(tree)
  if (Array.isArray(tree)) return tree.map(renderText).join(" ").replace(/\s+/g, " ")
  if (typeof tree === "object") return renderText(tree.props?.children)
  return ""
}

function expandComponents(tree) {
  if (tree == null || typeof tree !== "object") return tree
  if (Array.isArray(tree)) return tree.map(expandComponents)
  if (typeof tree.type === "function") {
    return expandComponents(tree.type(tree.props))
  }
  if (tree.props && "children" in tree.props) {
    return {
      ...tree,
      props: { ...tree.props, children: expandComponents(tree.props.children) },
    }
  }
  return tree
}

// Extract the canonical support address from app/help/page.tsx (READ-ONLY source of truth).
const HELP_SOURCE = read("app/help/page.tsx")
const HELP_EMAILS = [...new Set(HELP_SOURCE.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) ?? [])]
const CANONICAL_SUPPORT_EMAIL = "support@deckster.xyz"
const EXPECTED_DELETION_MAILTO =
  "mailto:support@deckster.xyz?subject=Account%20deletion%20request"
const EXPECTED_EXPORT_SENTENCE =
  "Downloads a JSON export of your profile, chats, file details and billing history."
const EXPECTED_SECURITY_VERIFY_SENTENCE =
  "Support will verify your identity before removing your account."

function renderPrivacyPage({
  shell,
  owner,
  authLoading = false,
  isAuthenticated = Boolean(owner) && !authLoading,
  launchWording = false,
  source = read("app/(app)/settings/privacy/page.tsx"),
}) {
  const networkLog = []
  const signOutLog = []
  const compiled = transpile(source, "app/(app)/settings/privacy/page.tsx")
  const mod = { exports: {} }

  const LinkComp = ({ href, children, ...rest }) => jsx("a", { href, ...rest, children })
  const ButtonComp = ({ asChild, children, disabled, ...rest }) => {
    if (asChild && children && typeof children === "object") {
      return { ...children, props: { ...rest, ...children.props } }
    }
    return jsx("button", { disabled, ...rest, children })
  }

  const reactStub = {
    useState() {
      throw new Error("Privacy page should not hold preference toggle state")
    },
    useEffect() {
      throw new Error("Privacy page should not run preference fetch effects")
    },
    useCallback: (fn) => fn,
    useRef: (initial) => ({ current: initial }),
  }

  const deps = {
    react: reactStub,
    "react/jsx-runtime": { jsx, jsxs: jsx, Fragment },
    "next/link": { __esModule: true, default: LinkComp },
    "next-auth/react": {
      signOut: (opts) => {
        signOutLog.push(opts)
        throw new Error("Privacy page must never invoke signOut")
      },
    },
    "@/hooks/use-auth": {
      useAuth: () => ({
        user: owner ? { id: owner, name: "Avery Novak", email: "avery.novak@example.invalid" } : undefined,
        isLoading: authLoading,
        isAuthenticated,
      }),
    },
    "@/components/ui/button": { Button: ButtonComp },
    "@/components/ui/card": {
      Card: "Card",
      CardContent: "CardContent",
      CardDescription: "CardDescription",
      CardHeader: "CardHeader",
      CardTitle: "CardTitle",
    },
    "@/components/ui/label": { Label: "Label" },
    "@/components/ui/separator": { Separator: "Separator" },
    "@/components/ui/badge": { Badge: "Badge" },
    "@/components/ui/switch": {
      Switch: () => {
        throw new Error("Switch must not be rendered on the privacy page")
      },
    },
    "lucide-react": new Proxy({}, { get: (_t, key) => `Icon:${String(key)}` }),
    "@/components/settings/studio-privacy.css": {},
  }

  vm.runInNewContext(compiled, {
    module: mod,
    exports: mod.exports,
    process: {
      env: {
        NEXT_PUBLIC_STUDIO_V4_SHELL: shell ? "true" : "false",
        NEXT_PUBLIC_STUDIO_LAUNCH_WORDING: launchWording ? "true" : "false",
      },
    },
    fetch: async (url, init) => {
      networkLog.push({ method: init?.method ?? "GET", url: String(url) })
      return { ok: true, json: async () => ({}) }
    },
    require(id) {
      if (id in deps) return deps[id]
      throw new Error(`Unexpected import in privacy page: ${id}`)
    },
  })

  const tree = expandComponents(mod.exports.default())
  return { tree, networkLog, signOutLog, text: renderText(tree) }
}

function renderSecurityPage({
  shell,
  owner,
  authLoading = false,
  isAuthenticated = Boolean(owner) && !authLoading,
  launchWording = false,
  source = read("app/(app)/settings/security/page.tsx"),
}) {
  const networkLog = []
  const signOutLog = []
  const compiled = transpile(source, "app/(app)/settings/security/page.tsx")
  const mod = { exports: {} }

  const LinkComp = ({ href, children, ...rest }) => jsx("a", { href, ...rest, children })
  const ButtonComp = ({ asChild, children, disabled, ...rest }) => {
    if (asChild && children && typeof children === "object") {
      return { ...children, props: { ...rest, ...children.props } }
    }
    return jsx("button", { disabled, ...rest, children })
  }

  const reactStub = {
    useState() {
      throw new Error("Security page must not hold deletion state")
    },
    useEffect() {
      throw new Error("Security page must not run deletion effects")
    },
    useRef() {
      throw new Error("Security page must not hold deletion refs")
    },
  }

  const deps = {
    react: reactStub,
    "react/jsx-runtime": { jsx, jsxs: jsx, Fragment },
    "next/link": { __esModule: true, default: LinkComp },
    "next-auth/react": {
      signOut: (opts) => {
        signOutLog.push(opts)
        throw new Error("Security page must never import or invoke signOut")
      },
    },
    "@/hooks/use-auth": {
      useAuth: () => ({
        user: owner ? { id: owner, name: "Avery Novak", email: "avery.novak@example.invalid" } : undefined,
        isLoading: authLoading,
        isAuthenticated,
      }),
    },
    "@/components/ui/button": { Button: ButtonComp },
    "@/components/ui/card": {
      Card: "Card",
      CardContent: "CardContent",
      CardDescription: "CardDescription",
      CardHeader: "CardHeader",
      CardTitle: "CardTitle",
    },
    "@/components/ui/badge": { Badge: "Badge" },
    "@/components/ui/input": {
      Input: () => {
        throw new Error("Input must not be rendered on the security page")
      },
    },
    "@/components/ui/alert": {
      Alert: () => {
        throw new Error("Alert must not be rendered on the security page")
      },
      AlertDescription: () => {
        throw new Error("AlertDescription must not be rendered on the security page")
      },
    },
    "lucide-react": new Proxy({}, { get: (_t, key) => `Icon:${String(key)}` }),
    "@/components/settings/studio-security.css": {},
  }

  vm.runInNewContext(compiled, {
    module: mod,
    exports: mod.exports,
    process: {
      env: {
        NEXT_PUBLIC_STUDIO_V4_SHELL: shell ? "true" : "false",
        NEXT_PUBLIC_STUDIO_LAUNCH_WORDING: launchWording ? "true" : "false",
      },
    },
    fetch: async (url, init) => {
      networkLog.push({ method: init?.method ?? "GET", url: String(url) })
      throw new Error("Security page must never call fetch")
    },
    require(id) {
      if (id === "next-auth/react") {
        throw new Error("Security page must not import next-auth/react")
      }
      if (id in deps) return deps[id]
      throw new Error(`Unexpected import in security page: ${id}`)
    },
  })

  const tree = expandComponents(mod.exports.default())
  return { tree, networkLog, signOutLog, text: renderText(tree) }
}

function loadAccountRoute({ session, sessionError = null, env = {}, source = read("app/api/account/route.ts") }) {
  const compiled = transpile(source, "app/api/account/route.ts")
  const mod = { exports: {} }
  const sideEffects = []
  const errorLogs = []

  const NextResponse = {
    json(body, init = {}) {
      return {
        status: init.status ?? 200,
        body,
        async json() {
          return body
        },
      }
    },
  }

  const trapModule = (name) =>
    new Proxy(
      {},
      {
        get(_t, prop) {
          sideEffects.push(`${name}.${String(prop)}`)
          throw new Error(`Forbidden side effect on ${name}.${String(prop)}`)
        },
      }
    )

  vm.runInNewContext(compiled, {
    module: mod,
    exports: mod.exports,
    process: { env },
    console: {
      error: (...args) => errorLogs.push(args.map(String).join(" ")),
      info: (...args) => sideEffects.push(`console.info:${args.join(" ")}`),
      warn: (...args) => sideEffects.push(`console.warn:${args.join(" ")}`),
    },
    fetch: async (url) => {
      sideEffects.push(`fetch:${String(url)}`)
      throw new Error("Forbidden outbound fetch during DELETE /api/account")
    },
    require(id) {
      if (id === "next/server") return { NextResponse }
      if (id === "next-auth") {
        return {
          getServerSession: async () => {
            if (sessionError) throw sessionError
            return session
          },
        }
      }
      if (id === "@/lib/auth-options") return { authOptions: { synthetic: true } }
      if (id === "@/lib/prisma") return { prisma: trapModule("prisma") }
      if (id === "@/lib/stripe/stripe") return { getStripe: () => trapModule("stripe") }
      if (id === "@/lib/supabase-storage") return trapModule("supabase-storage")
      if (id === "@/lib/firm-logo") return trapModule("firm-logo")
      throw new Error(`Unexpected import in app/api/account/route.ts: ${id}`)
    },
  })

  return { mod: mod.exports, sideEffects, errorLogs }
}

function loadAnalyticsModule(source = read("lib/analytics.ts")) {
  const compiled = transpile(source, "lib/analytics.ts")
  const mod = { exports: {} }
  const networkLog = []
  vm.runInNewContext(compiled, {
    module: mod,
    exports: mod.exports,
    fetch: (url) => {
      networkLog.push(`fetch:${url}`)
      throw new Error("Analytics must never call fetch")
    },
    navigator: {
      sendBeacon: (url) => {
        networkLog.push(`beacon:${url}`)
        throw new Error("Analytics must never call sendBeacon")
      },
    },
    window: {
      va: (...args) => {
        networkLog.push(`va:${JSON.stringify(args)}`)
        throw new Error("Analytics must never invoke window.va")
      },
    },
    require(id) {
      throw new Error(`lib/analytics.ts must not import ${id}`)
    },
  })
  return { mod: mod.exports, networkLog }
}

function renderRootLayout(source = read("app/layout.tsx")) {
  const compiled = transpile(source, "app/layout.tsx")
  const mod = { exports: {} }
  const imported = []
  const deps = {
    "react/jsx-runtime": { jsx, jsxs: jsx, Fragment },
    "next/font/local": { __esModule: true, default: () => ({ className: "font-inter" }) },
    "./fonts/root-subsets.css": {},
    "./globals.css": {},
    "@/components/providers/session-provider": { SessionProvider: "SessionProvider" },
    "@/components/theme-provider": { ThemeProvider: "ThemeProvider" },
    "@/components/studio-viewer-theme-provider": { StudioViewerThemeProvider: "StudioViewerThemeProvider" },
    "@/lib/studio-p2-publish": { STUDIO_P2_PUBLISH_ENABLED: false },
    "@/components/ui/toaster": { Toaster: "Toaster" },
  }
  vm.runInNewContext(compiled, {
    module: mod,
    exports: mod.exports,
    URL,
    process: { env: {} },
    require(id) {
      imported.push(id)
      if (id.includes("analytics")) {
        throw new Error(`app/layout.tsx must not import ${id}`)
      }
      if (id in deps) return deps[id]
      throw new Error(`Unexpected import in app/layout.tsx: ${id}`)
    },
  })
  const tree = mod.exports.default({ children: jsx("main", { children: "Synthetic page" }) })
  return { tree, imported }
}

function runZoomBuildScroll(rel, props = {}) {
  const source = read(rel)
  const compiled = transpile(source, rel)
  const mod = { exports: {} }
  const analyticsEvents = []
  const listeners = new Map()

  const fakeSection = {
    offsetHeight: 2000,
    offsetTop: 0,
    dataset: { alt: "deck" },
    querySelector(sel) {
      if (sel === ".sl") return { classList: { toggle() {} } }
      if (sel === ".alt__ind") return { style: {} }
      return null
    },
    querySelectorAll(sel) {
      if (sel === ".xchg__card") {
        return ["deck", "slide", "element"].map((alt) => ({
          dataset: { alt },
          inert: alt !== "deck",
          classList: { toggle() {} },
          setAttribute() {},
        }))
      }
      if (sel === ".alt__lbl") {
        return ["deck", "slide", "element"].map((alt) => ({
          dataset: { alt },
          classList: { toggle() {} },
        }))
      }
      return []
    },
  }
  const fakeStage = { clientWidth: 1280, clientHeight: 800 }
  const fakeWorld = { style: {} }
  const refs = [fakeSection, fakeStage, fakeWorld]
  let refCursor = 0
  let effectFn = null

  const fakeWindow = {
    scrollY: 0,
    addEventListener(type, fn) {
      listeners.set(type, fn)
    },
    removeEventListener(type) {
      listeners.delete(type)
    },
  }

  const { mod: realAnalytics, networkLog } = loadAnalyticsModule()
  const deps = {
    react: {
      useRef(initial) {
        if (refCursor < refs.length) return { current: refs[refCursor++] }
        return { current: initial }
      },
      useState(initial) {
        let value = initial
        return [value, (next) => { value = next }]
      },
      useEffect(fn) {
        effectFn = fn
      },
    },
    "react/jsx-runtime": { jsx, jsxs: jsx, Fragment },
    "next/link": { __esModule: true, default: ({ href, children, ...rest }) => jsx("a", { href, ...rest, children }) },
    "@/components/marketing/SnapDeck/use-snap-navigation": { snapToAdjacent() {} },
    "@/lib/analytics": realAnalytics,
    "@/lib/marketing/v3-content": {
      V3_CONTENT: {
        zoom: {
          label: "Zoom",
          eyebrow: "Build",
          title: "Zoom title",
          foot: "Foot",
          altitudes: ["Deck", "Slide", "Element"],
          tiles: Array.from({ length: 8 }, (_, i) => ({ slide: i + 1, tag: `T${i + 1}`, title: `Tile ${i + 1}` })),
          exchanges: [
            { altitude: "deck", who: "Director", request: "R1", response: "A1", action: "Go", secondary: "See" },
            { altitude: "slide", who: "Director", request: "R2", response: "A2", action: "Go", secondary: "See" },
            { altitude: "element", who: "Director", request: "R3", response: "A3", action: "Go", secondary: "See" },
          ],
          slide: {
            eyebrow: "E",
            title: "T",
            titleAccent: "A",
            elements: { title: "t", metrics: "m", chart: "c", text: "x", takeaway: "k" },
            metrics: [],
            chartTitle: "C",
            waterfallTitle: "W",
            chartSub: "S",
            bars: [],
            sourceLabel: "Src",
            source: "Synthetic",
            sides: [],
            takeaway: "K",
            foot: "F",
            number: "01",
          },
        },
      },
      showcaseAlt: () => "Synthetic alt",
    },
    "./BuildCta": { BuildCta: "BuildCta" },
    "./SlideChip": { SlideChip: "SlideChip" },
  }

  const rafQueue = []
  let rafId = 1
  const flushRaf = () => {
    while (rafQueue.length > 0) {
      const cb = rafQueue.shift()
      cb()
    }
  }

  vm.runInNewContext(compiled, {
    module: mod,
    exports: mod.exports,
    window: fakeWindow,
    requestAnimationFrame: (cb) => {
      rafQueue.push(cb)
      return rafId++
    },
    cancelAnimationFrame() {
      rafQueue.length = 0
    },
    setTimeout: (cb) => {
      cb()
      return 1
    },
    clearTimeout() {},
    require(id) {
      if (id === "@vercel/analytics") {
        analyticsEvents.push("imported:@vercel/analytics")
        throw new Error(`${rel} must not import @vercel/analytics`)
      }
      if (id in deps) return deps[id]
      throw new Error(`Unexpected import in ${rel}: ${id}`)
    },
  })

  const tree = mod.exports.ZoomBuild(props)
  assert.equal(typeof effectFn, "function", `${rel} registers scroll effect`)
  const cleanup = effectFn()
  flushRaf()
  const seenAlts = [fakeSection.dataset.alt]
  for (const scrollY of [0, 520, 1050, 200]) {
    fakeWindow.scrollY = scrollY
    listeners.get("scroll")?.()
    flushRaf()
    seenAlts.push(fakeSection.dataset.alt)
  }
  cleanup?.()

  // Trigger any button onClick handlers (e.g. v3-uat CTA / mode switch buttons)
  for (const btn of collectNodes(tree, (n) => n.type === "button" && typeof n.props.onClick === "function")) {
    btn.props.onClick()
  }

  return { seenAlts, analyticsEvents, networkLog }
}

console.log("Piece 075 privacyCut proof (offline, zero network/DB/UAT):")

await check("1. Canonical support address on app/help/page.tsx is strictly support@deckster.xyz", () => {
  assert.deepEqual(HELP_EMAILS, [CANONICAL_SUPPORT_EMAIL])
  assert.ok(HELP_SOURCE.includes(`href="mailto:${CANONICAL_SUPPORT_EMAIL}"`))
})

await check("2. Repo-wide scan: zero runtime imports of @vercel/analytics or @vercel/speed-insights", () => {
  const roots = ["app", "components", "lib", "hooks"].map((d) => path.join(REPO, d))
  const hits = []
  for (const root of roots) {
    for (const file of walkFiles(root, [".ts", ".tsx", ".js", ".jsx", ".mjs"])) {
      const content = fs.readFileSync(file, "utf8")
      if (/@vercel\/(analytics|speed-insights)/.test(content)) {
        const rel = path.relative(REPO, file)
        // lib/studio-analytics-gate.ts only mentions it in a comment, not an import.
        if (/^\s*import\b.*@vercel\/(analytics|speed-insights)/m.test(content)) {
          hits.push(rel)
        }
      }
    }
  }
  assert.deepEqual(hits, [], `Unexpected @vercel analytics imports remain: ${hits.join(", ")}`)
})

await check("3. app/layout.tsx omits Analytics component/import and keeps providers intact", () => {
  const src = read("app/layout.tsx")
  assert.equal(src.includes("@vercel/analytics"), false)
  assert.equal(src.includes("STUDIO_ANALYTICS_MOUNTS"), false)
  assert.equal(src.includes("<Analytics"), false)

  const { tree, imported } = renderRootLayout(src)
  assert.equal(imported.some((id) => id.includes("analytics")), false)
  const sessions = collectNodes(tree, (n) => n.type === "SessionProvider")
  const themes = collectNodes(tree, (n) => n.type === "ThemeProvider")
  const toasters = collectNodes(tree, (n) => n.type === "Toaster")
  assert.equal(sessions.length, 1)
  assert.equal(themes.length, 1)
  assert.equal(toasters.length, 1)
})

await check("4. lib/analytics.ts keeps CtaLocation union intact and makes trackCta/trackSlideView inert", () => {
  const src = read("lib/analytics.ts")
  assert.equal(src.includes("@vercel/analytics"), false)
  for (const loc of ["header_build_deck", "v3_zoom_try", "v3_menu", "v3_realdeck_open"]) {
    assert.ok(src.includes(`"${loc}"`), `CtaLocation must keep ${loc}`)
  }
  const { mod, networkLog } = loadAnalyticsModule(src)
  assert.equal(mod.trackCta("v3_header_build", { variant: "synthetic" }), undefined)
  assert.equal(mod.trackCta("header_sign_in"), undefined)
  assert.equal(mod.trackSlideView("Zoom", 2), undefined)
  assert.deepEqual(networkLog, [])
})

await check("5. ZoomBuild (v3 and v3-uat) remove direct track() while preserving scroll altitude transitions", () => {
  const v3 = runZoomBuildScroll("components/marketing/v3/ZoomBuild.tsx")
  assert.deepEqual(v3.analyticsEvents, [])
  assert.deepEqual(v3.networkLog, [])
  assert.ok(v3.seenAlts.includes("deck") && v3.seenAlts.includes("slide") && v3.seenAlts.includes("element"), `v3 altitudes: ${v3.seenAlts}`)

  const v3UatCopy = {
    label: "Zoom",
    eyebrow: "Build",
    title: "Zoom title",
    foot: "Foot",
    altitudes: ["Deck", "Slide", "Element"],
    tiles: Array.from({ length: 8 }, (_, i) => ({ slide: i + 1, tag: `T${i + 1}`, title: `Tile ${i + 1}` })),
    modes: [
      { id: "waterfall", label: "Waterfall" },
      { id: "line", label: "Line" },
      { id: "table", label: "Table" },
    ],
    exchanges: [
      { altitude: "deck", who: "Director", request: "R1", response: "A1", action: "Approve", secondary: "Pricing", secondaryHref: "/pricing" },
      { altitude: "slide", who: "Director", request: "R2", response: "A2", action: "Keep", secondary: "Pricing", secondaryHref: "/pricing" },
      { altitude: "element", who: "Director", request: "R3", response: "A3", tryLabel: "Try mode" },
    ],
    slide: {
      eyebrow: "E",
      title: "T",
      titleAccent: "A",
      elements: { title: "t", metrics: "m", chart: "c", text: "x", takeaway: "k" },
      metrics: [],
      chartTitle: "C",
      waterfallTitle: "W",
      chartSub: "S",
      tableHead: ["Label", "Value"],
      bars: [],
      sourceLabel: "Src",
      source: "Synthetic",
      sides: [],
      takeaway: "K",
      foot: "F",
      number: "01",
    },
  }
  const v3Uat = runZoomBuildScroll("components/marketing/v3-uat/ZoomBuild.tsx", {
    copy: v3UatCopy,
    n: 2,
    total: 8,
    tileAlts: Array.from({ length: 8 }, (_, i) => `Synthetic alt ${i + 1}`),
    slideStatus: { status: "live", word: "Live" },
  })
  assert.deepEqual(v3Uat.analyticsEvents, [])
  assert.deepEqual(v3Uat.networkLog, [])
  assert.ok(v3Uat.seenAlts.includes("deck") && v3Uat.seenAlts.includes("slide") && v3Uat.seenAlts.includes("element"), `v3-uat altitudes: ${v3Uat.seenAlts}`)
})

await check("6. Switch gate note check: NEXT_PUBLIC_STUDIO_ANALYTICS_GATE=true + SERVED=false => mounts false", () => {
  const gateSrc = read("lib/studio-analytics-gate.ts")
  const compiled = transpile(gateSrc, "lib/studio-analytics-gate.ts")
  const runGate = (env) => {
    const mod = { exports: {} }
    vm.runInNewContext(compiled, { module: mod, exports: mod.exports, process: { env } })
    return mod.exports
  }
  assert.equal(runGate({ NEXT_PUBLIC_STUDIO_ANALYTICS_GATE: "true" }).STUDIO_ANALYTICS_MOUNTS, false)
  assert.equal(
    runGate({ NEXT_PUBLIC_STUDIO_ANALYTICS_GATE: "true", NEXT_PUBLIC_STUDIO_ANALYTICS_SERVED: "false" }).STUDIO_ANALYTICS_MOUNTS,
    false
  )
})

await check("7. privacyCut: both privacy views (V4 & Classic), signed-in/signed-out/loading, Export label & adjacent sentence", () => {
  const privacySrc = read("app/(app)/settings/privacy/page.tsx")
  const foundEmails = [...new Set(privacySrc.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) ?? [])]
  assert.deepEqual(foundEmails, [CANONICAL_SUPPORT_EMAIL], "Must use ONLY the Help page support email")
  assert.ok(privacySrc.includes('const EXPORT_JSON_LABEL = "Export"'), 'EXPORT_JSON_LABEL must be "Export"')
  assert.equal(privacySrc.includes("/api/preferences"), false, "Must not read or mutate stored /api/preferences")
  assert.equal(/method\s*:\s*["']DELETE["']/.test(privacySrc), false, "Must not issue DELETE /api/account")
  assert.equal(/\bsignOut\b/.test(privacySrc), false, "Must not invoke signOut")

  const authCases = [
    { name: "signed-in", owner: "synthetic-user-075", authLoading: false, isAuthenticated: true, exportEnabled: true },
    { name: "signed-out", owner: null, authLoading: false, isAuthenticated: false, exportEnabled: false },
    { name: "loading", owner: "synthetic-user-075", authLoading: true, isAuthenticated: false, exportEnabled: false },
    { name: "unauthenticated-user", owner: "synthetic-user-075", authLoading: false, isAuthenticated: false, exportEnabled: false },
  ]

  for (const shell of [true, false]) {
    for (const authCase of authCases) {
      for (const launchWording of [false, true]) {
        const label = `shell=${shell} auth=${authCase.name} launch=${launchWording}`
        const { tree, networkLog, signOutLog, text } = renderPrivacyPage({
          shell,
          owner: authCase.owner,
          authLoading: authCase.authLoading,
          isAuthenticated: authCase.isAuthenticated,
          launchWording,
        })

        // Zero network traffic and zero sign-outs
        assert.deepEqual(networkLog, [], `${label}: zero network requests`)
        assert.deepEqual(signOutLog, [], `${label}: zero signOut calls`)

        // Toggle completely hidden; stored choices untouched
        const switches = collectNodes(tree, (n) => n.type === "Switch" || n.props?.role === "switch")
        assert.equal(switches.length, 0, `${label}: zero switches`)
        assert.equal(text.includes("Activity Tracking"), false, `${label}: Activity Tracking toggle hidden`)
        assert.equal(text.includes("Download all your presentations and account data"), false, `${label}: old inaccurate export copy removed`)

        // Profile Visibility preserved
        assert.ok(text.includes("Profile Visibility"), `${label}: Profile Visibility kept`)
        assert.ok(text.includes(launchWording ? "Private" : "Planned"), `${label}: Profile Visibility badge kept`)

        // Adjacent JSON scope sentence & separate deck link preserved
        assert.ok(text.includes(EXPECTED_EXPORT_SENTENCE), `${label}: exact adjacent JSON export sentence present`)
        assert.ok(/slides/i.test(text) && /each deck/i.test(text), `${label}: slide downloads directed to each deck`)
        const decksLinks = collectNodes(tree, (n) => n.type === "a" && n.props.href === "/dashboard")
        assert.ok(decksLinks.length >= 1, `${label}: link to /dashboard for each deck`)

        // Export button says "Export" (including disabled state) and is enabled ONLY when signed in
        const exportLinks = collectNodes(tree, (n) => n.type === "a" && n.props.href === "/api/account/export")
        const disabledExportBtns = collectNodes(
          tree,
          (n) => n.type === "button" && n.props.disabled === true && renderText(n).trim() === "Export"
        )
        if (authCase.exportEnabled) {
          assert.equal(exportLinks.length, 1, `${label}: signed-in Export link present`)
          assert.equal(renderText(exportLinks[0]).trim(), "Export", `${label}: signed-in Export label is "Export"`)
          assert.equal(disabledExportBtns.length, 0, `${label}: signed-in does not render disabled Export button`)
        } else {
          assert.equal(exportLinks.length, 0, `${label}: non-signed-in does not expose enabled export link`)
          assert.equal(disabledExportBtns.length, 1, `${label}: non-signed-in shows disabled "Export" button`)
          if (!authCase.authLoading) {
            assert.ok(collectNodes(tree, (n) => n.type === "a" && n.props.href === "/auth/signin").length >= 1, `${label}: signed-out links to /auth/signin`)
          }
        }

        // Request account deletion linking to exact Help support address + /help
        const deletionLinks = collectNodes(
          tree,
          (n) =>
            n.type === "a" &&
            n.props.href === EXPECTED_DELETION_MAILTO &&
            renderText(n).trim() === "Request account deletion"
        )
        assert.equal(deletionLinks.length, 1, `${label}: exact 'Request account deletion' mailto link`)
        const helpLinks = collectNodes(tree, (n) => n.type === "a" && n.props.href === "/help")
        assert.equal(helpLinks.length, 1, `${label}: Help page link present`)
      }
    }
  }
})

await check("8. Security & Privacy parity across both shells, sign-in states, and launch wording: identical deletion target, zero DELETE/signOut, Authentication preserved", () => {
  const securitySrc = read("app/(app)/settings/security/page.tsx")
  const foundEmails = [...new Set(securitySrc.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) ?? [])]
  assert.deepEqual(foundEmails, [CANONICAL_SUPPORT_EMAIL], "Security page must use ONLY Help support email")
  assert.equal(securitySrc.includes("next-auth/react"), false, "Security page must not import next-auth/react")
  assert.equal(/\bsignOut\b/.test(securitySrc), false, "Security page must not reference signOut")
  assert.equal(/\bfetch\s*\(/.test(securitySrc), false, "Security page must not call fetch")
  assert.equal(securitySrc.includes("/api/account"), false, "Security page must not reference /api/account")
  assert.equal(/method\s*:\s*["']DELETE["']/.test(securitySrc), false, "Security page must not issue DELETE")
  assert.equal(/\b(useState|useEffect|useRef)\b/.test(securitySrc), false, "Security page must remove deletion state/effects")

  const authStates = [
    { name: "signed-in", owner: "synthetic-user-075", authLoading: false, isAuthenticated: true },
    { name: "signed-out", owner: null, authLoading: false, isAuthenticated: false },
    { name: "loading", owner: "synthetic-user-075", authLoading: true, isAuthenticated: false },
  ]

  for (const shell of [true, false]) {
    for (const state of authStates) {
      for (const launchWording of [false, true]) {
        const label = `shell=${shell} auth=${state.name} launch=${launchWording}`
        const sec = renderSecurityPage({ shell, ...state, launchWording })
        const priv = renderPrivacyPage({ shell, ...state, launchWording })

        assert.deepEqual(sec.networkLog, [], `${label}: Security zero network calls`)
        assert.deepEqual(sec.signOutLog, [], `${label}: Security zero signOut calls`)
        assert.deepEqual(priv.networkLog, [], `${label}: Privacy zero network calls`)
        assert.deepEqual(priv.signOutLog, [], `${label}: Privacy zero signOut calls`)

        // Preserved Authentication section on Security
        assert.ok(sec.text.includes("Authentication"), `${label}: Authentication heading preserved`)
        assert.ok(sec.text.includes("Google Sign-In"), `${label}: Google Sign-In preserved`)
        assert.ok(sec.text.includes("Two-Factor Authentication"), `${label}: Two-Factor Authentication preserved`)
        assert.ok(sec.text.includes(launchWording ? "Via Google" : "Planned"), `${label}: 2FA badge preserved`)
        if (state.name === "signed-in") {
          assert.ok(sec.text.includes("Currently signed in with Google") && sec.text.includes("Connected"), `${label}: signed-in status preserved`)
        } else if (state.name === "loading") {
          assert.ok(sec.text.includes("Verifying your sign-in…") && sec.text.includes("Checking…"), `${label}: loading status preserved`)
        } else {
          assert.ok(sec.text.includes("Your sign-in could not be verified.") && sec.text.includes("Unverified"), `${label}: signed-out status preserved`)
        }

        // Danger Zone, typed confirmation, and delete/sign-out UI gone on Security
        assert.equal(sec.text.includes("Danger Zone"), false, `${label}: Danger Zone removed`)
        assert.equal(sec.text.includes("Delete Account"), false, `${label}: Delete Account removed`)
        assert.equal(sec.text.includes("Delete My Account"), false, `${label}: Delete My Account removed`)
        assert.equal(collectNodes(sec.tree, (n) => n.type === "button").length, 0, `${label}: zero delete buttons`)
        assert.equal(collectNodes(sec.tree, (n) => typeof n.props?.onClick === "function").length, 0, `${label}: zero click handlers`)

        // Account deletion card with exact verification sentence, /help, and identical mailto target as Privacy
        assert.ok(sec.text.includes("Account deletion"), `${label}: Account deletion card title present`)
        assert.ok(sec.text.includes(EXPECTED_SECURITY_VERIFY_SENTENCE), `${label}: exact verification sentence present`)

        const secDelLinks = collectNodes(
          sec.tree,
          (n) => n.type === "a" && renderText(n).trim() === "Request account deletion"
        )
        const privDelLinks = collectNodes(
          priv.tree,
          (n) => n.type === "a" && renderText(n).trim() === "Request account deletion"
        )
        assert.equal(secDelLinks.length, 1, `${label}: Security has one 'Request account deletion' link`)
        assert.equal(privDelLinks.length, 1, `${label}: Privacy has one 'Request account deletion' link`)
        assert.equal(secDelLinks[0].props.href, EXPECTED_DELETION_MAILTO, `${label}: Security mailto exact`)
        assert.equal(secDelLinks[0].props.href, privDelLinks[0].props.href, `${label}: Security and Privacy deletion targets identical`)

        const secHelpLinks = collectNodes(sec.tree, (n) => n.type === "a" && n.props.href === "/help")
        assert.equal(secHelpLinks.length, 1, `${label}: Security includes /help link`)
      }
    }
  }
})

await check("9. DELETE /api/account returns 401 signed-out and 409 signed-in BEFORE any side effects (no bypass)", async () => {
  const src = read("app/api/account/route.ts")
  const foundEmails = [...new Set(src.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) ?? [])]
  assert.deepEqual(foundEmails, [CANONICAL_SUPPORT_EMAIL], "DELETE route must use ONLY Help support email")
  assert.equal(/process\.env\./.test(src), false, "No env-flag bypass allowed for partial Delete")

  // Unauthenticated variants -> 401, zero side effects
  for (const session of [null, undefined, {}, { user: {} }, { user: { id: "" } }]) {
    const { mod, sideEffects } = loadAccountRoute({ session })
    assert.deepEqual(Object.keys(mod), ["DELETE"], "App Router route.ts exports ONLY DELETE")
    const res = await mod.DELETE()
    assert.equal(res.status, 401)
    assert.equal(res.body.error, "Unauthorized")
    assert.deepEqual(sideEffects, [])
  }

  // Authenticated across flag combinations -> 409 with exact support direction, zero side effects
  for (const env of [
    {},
    { STUDIO_FIRM_LOGO_UPLOAD_ENABLED: "true", NEXT_PUBLIC_STUDIO_ANALYTICS_GATE: "false" },
    { ALLOW_ACCOUNT_DELETE: "true", BYPASS_DELETE_HOLD: "true" },
  ]) {
    const { mod, sideEffects } = loadAccountRoute({
      session: { user: { id: "synthetic-owner-075", email: "avery.novak@example.invalid" } },
      env,
    })
    const res = await mod.DELETE()
    assert.equal(res.status, 409)
    assert.equal(typeof res.body.error, "string")
    assert.ok(res.body.error.includes(CANONICAL_SUPPORT_EMAIL))
    assert.ok(res.body.error.includes("/help"))
    assert.equal(res.body.action, "Request account deletion")
    assert.equal(res.body.supportEmail, CANONICAL_SUPPORT_EMAIL)
    assert.equal(res.body.contactHref, EXPECTED_DELETION_MAILTO)
    assert.equal(res.body.helpHref, "/help")
    assert.deepEqual(sideEffects, [], "Zero DB, Stripe, storage, or fetch side effects on 409")
  }

  // Operational error reporting preserved (no user content leaked)
  const { mod, errorLogs, sideEffects } = loadAccountRoute({
    session: null,
    sessionError: new Error("Synthetic session store outage"),
  })
  const errRes = await mod.DELETE()
  assert.equal(errRes.status, 500)
  assert.equal(errorLogs.length, 1)
  assert.ok(errorLogs[0].includes("[api/account] DELETE error:"))
  assert.deepEqual(sideEffects, [])
})

await check("10. Preserved surfaces: stored preferences API, export API, auth cookies, and metering stay intact", () => {
  const prefsSrc = read("app/api/preferences/route.ts")
  assert.ok(prefsSrc.includes("activityTracking"), "UserPreferences.activityTracking schema/API preserved")
  const exportSrc = read("app/api/account/export/route.ts")
  assert.ok(exportSrc.includes("deckster-export-"), "JSON export route preserved")
  const authSrc = read("lib/auth-options.ts")
  assert.ok(authSrc.includes("authOptions"), "Sign-in auth options preserved")
  assert.ok(fs.existsSync(path.join(REPO, "app/api/usage/quota/route.ts")), "Quota/metering route preserved")
})

await check("11. studio-075-privacy-cut-strip.mjs: exact b2f4f798 recovery, wording preserved, unrelated edits caught, drift/duplicate RED", () => {
  const UAT_BASE = "b2f4f798ab0e168978a02cc2b5c0967971dd86d5"

  // Privacy & Security recover exact b2f4f798 byte-for-byte with LAUNCH_WORDING intact
  for (const [rel, pairs] of Object.entries(PRIVACY_CUT_075_PAIRS)) {
    const cur = read(rel)
    const base = git("show", `${UAT_BASE}:${rel}`)
    const recovered = stripPrivacyCut075(rel, cur)
    assert.equal(recovered, base, `${rel}: stripPrivacyCut075 must recover b2f4f798 byte-for-byte`)
    assert.ok(recovered.includes('const LAUNCH_WORDING = process.env.NEXT_PUBLIC_STUDIO_LAUNCH_WORDING === "true"'), `${rel}: LAUNCH_WORDING declaration preserved`)

    // Unrelated edit outside hunks is preserved verbatim and caught against b2f4f798
    const unrelated = cur + "\n// synthetic unrelated edit\n"
    const strippedUnrelated = stripPrivacyCut075(rel, unrelated)
    assert.notEqual(strippedUnrelated, base, `${rel}: unrelated edit must NOT be masked`)
    assert.ok(strippedUnrelated.endsWith("\n// synthetic unrelated edit\n"), `${rel}: unrelated edit preserved verbatim`)

    // Re-applying to already-stripped file fails RED (0 matches)
    assert.throws(() => stripPrivacyCut075(rel, recovered), { code: "ERR_ASSERTION" }, `${rel}: re-apply fails RED`)

    // Every single hunk fails RED on 0-match drift AND on 2-match duplication
    for (let i = 0; i < pairs.length; i += 1) {
      const [after] = pairs[i]
      const drifted = cur.replace(after, `${after.slice(0, Math.max(1, after.length - 1))}X`)
      assert.throws(() => stripPrivacyCut075(rel, drifted), { code: "ERR_ASSERTION" }, `${rel} hunk #${i + 1}: 0-match drift fails RED`)
      const duplicated = `${cur}\n${after}`
      assert.throws(() => stripPrivacyCut075(rel, duplicated), { code: "ERR_ASSERTION" }, `${rel} hunk #${i + 1}: 2-match duplication fails RED`)
    }
  }

  // Account route inverse recovers exact b2f4f798 byte-for-byte and fails RED on drift/duplication
  for (const [rel, pairs] of Object.entries(PRIVACY_CUT_075_ACCOUNT_PAIRS)) {
    const cur = read(rel)
    const base = git("show", `${UAT_BASE}:${rel}`)
    const recovered = stripPrivacyCut075AccountRoute(rel, cur)
    assert.equal(recovered, base, `${rel}: stripPrivacyCut075AccountRoute must recover b2f4f798 byte-for-byte`)
    assert.notEqual(stripPrivacyCut075AccountRoute(rel, cur + "\n// unrelated\n"), base)
    for (let i = 0; i < pairs.length; i += 1) {
      const [after] = pairs[i]
      const drifted = cur.replace(after, `${after.slice(0, Math.max(1, after.length - 1))}X`)
      assert.throws(() => stripPrivacyCut075AccountRoute(rel, drifted), { code: "ERR_ASSERTION" }, `${rel} hunk #${i + 1}: drift fails RED`)
      const duplicated = `${cur}\n${after}`
      assert.throws(() => stripPrivacyCut075AccountRoute(rel, duplicated), { code: "ERR_ASSERTION" }, `${rel} hunk #${i + 1}: duplicate fails RED`)
    }
  }

  // Untouched files pass through unchanged
  assert.equal(stripPrivacyCut075("app/help/page.tsx", "untouched"), "untouched")
  assert.equal(stripPrivacyCut075AccountRoute("app/help/page.tsx", "untouched"), "untouched")
})

await check("12. Negative controls catch analytics re-entry, wrong support email, wrong Export label, Security DELETE/signOut, or 200 partial delete", async () => {
  // Mutant A: re-importing and mounting @vercel/analytics in layout fails
  const badLayout =
    `import { Analytics } from '@vercel/analytics/next'\n` +
    read("app/layout.tsx").replace("</body>", "<Analytics /></body>")
  assert.throws(() => renderRootLayout(badLayout), /must not import @vercel\/analytics/)

  // Mutant B: making trackCta call fetch fails
  const badAnalytics = read("lib/analytics.ts").replace(
    "// Activity tracking is disabled; keep call sites inert.",
    'void fetch("https://va.vercel-scripts.com/event")'
  )
  const { mod: badMod } = loadAnalyticsModule(badAnalytics)
  assert.throws(() => badMod.trackCta("header_sign_in"), /must never call fetch/)

  // Mutant C: inventing another support address on privacy or security page fails
  const badPrivacy = read("app/(app)/settings/privacy/page.tsx").replaceAll(
    CANONICAL_SUPPORT_EMAIL,
    "privacy-invented@deckster.xyz"
  )
  const badEmails = [...new Set(badPrivacy.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) ?? [])]
  assert.notDeepEqual(badEmails, [CANONICAL_SUPPORT_EMAIL])

  // Mutant D: returning 200 from DELETE /api/account fails 409 check
  const badAccount = read("app/api/account/route.ts").replace("{ status: 409 }", "{ status: 200 }")
  const { mod: badAcctMod } = loadAccountRoute({
    session: { user: { id: "synthetic-owner-075" } },
    source: badAccount,
  })
  const badRes = await badAcctMod.DELETE()
  assert.notEqual(badRes.status, 409)

  // Mutant E: reverting EXPORT_JSON_LABEL from "Export" fails rendered label check
  const badExportLabel = read("app/(app)/settings/privacy/page.tsx").replace(
    'const EXPORT_JSON_LABEL = "Export"',
    'const EXPORT_JSON_LABEL = "Profile, chats, file details and billing history"'
  )
  const badExportRendered = renderPrivacyPage({ shell: true, owner: null, source: badExportLabel })
  const disabledExport = collectNodes(
    badExportRendered.tree,
    (n) => n.type === "button" && n.props.disabled === true && renderText(n).trim() === "Export"
  )
  assert.equal(disabledExport.length, 0)

  // Mutant F: re-introducing next-auth/react signOut in Security page fails
  const badSecuritySignOut =
    `import { signOut } from "next-auth/react"\n` +
    read("app/(app)/settings/security/page.tsx").replace(
      "export default function SecuritySettingsPage() {",
      "export default function SecuritySettingsPage() {\n  void signOut"
    )
  assert.throws(() => renderSecurityPage({ shell: true, owner: "u1", source: badSecuritySignOut }), /must not import next-auth\/react/)

  // Mutant G: diverging Security deletion link href from Privacy is caught
  const badSecurityHref = read("app/(app)/settings/security/page.tsx").replace(
    EXPECTED_DELETION_MAILTO,
    "mailto:support@deckster.xyz?subject=Different"
  )
  const badSecRendered = renderSecurityPage({ shell: true, owner: "u1", source: badSecurityHref })
  const badSecLink = collectNodes(badSecRendered.tree, (n) => n.type === "a" && renderText(n).trim() === "Request account deletion")[0]
  assert.notEqual(badSecLink.props.href, EXPECTED_DELETION_MAILTO)
})

// Restore network hooks before exiting.
net.Socket.prototype.connect = origConnect
dns.lookup = origLookup

console.log(`\nprivacyCut summary: ${passed} passed, ${failed} failed`)
if (failed > 0) process.exit(1)
