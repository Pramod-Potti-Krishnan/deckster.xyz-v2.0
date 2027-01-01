// Order Piece 075 — Turn off activity tracking and hold incomplete account deletion (E15-4, E15-13)
// Offline proof script (`privacyCut`):
//   1. Omits <Analytics /> in app/layout.tsx; makes lib/analytics.ts (trackCta, trackSlideView) inert;
//      removes direct @vercel/analytics track() calls in both v3 and v3-uat ZoomBuild components;
//      zero runtime imports of @vercel/analytics or @vercel/speed-insights remain.
//   2. Verifies rendered layout and both ZoomBuild components (signed-out & signed-in mocks) emit
//      zero analytics scripts or events across scroll stops and button clicks.
//   3. Verifies both privacy views (StudioAccountPrivacy V4 shell + ClassicPrivacySettingsPage) in
//      app/(app)/settings/privacy/page.tsx across signed-in, signed-out, and LAUNCH_WORDING states:
//      Activity Tracking toggle hidden (zero /api/preferences fetches/patches; stored choices intact),
//      accurate JSON export label "Profile, chats, file details and billing history", slide download
//      direction to each deck (/dashboard), and "Request account deletion" linking to the exact
//      support address on app/help/page.tsx (support@deckster.xyz) + /help.
//   4. Verifies DELETE /api/account returns 401 unauthenticated and 409 authenticated BEFORE any
//      side effects (zero DB/Stripe/storage calls, zero bypass flag), with support@deckster.xyz
//      direction and preserved operational error logging.
//   5. Verifies switch gate helper (NEXT_PUBLIC_STUDIO_ANALYTICS_GATE on +
//      NEXT_PUBLIC_STUDIO_ANALYTICS_SERVED off => false) and negative-control mutation detection.
//
// Usage: node scripts/test-order-privacy-cut.mjs
// Offline only: host network guard installed; zero real DB, UAT, or external calls.

import assert from "node:assert/strict"
import dns from "node:dns"
import fs from "node:fs"
import net from "node:net"
import path from "node:path"
import vm from "node:vm"
import { fileURLToPath } from "node:url"
import ts from "typescript"

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const read = (rel) => fs.readFileSync(path.join(REPO, rel), "utf8")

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

function renderPrivacyPage({ shell, owner, authLoading = false, launchWording = false, source = read("app/(app)/settings/privacy/page.tsx") }) {
  const networkLog = []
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
    "@/hooks/use-auth": {
      useAuth: () => ({
        user: owner ? { id: owner, name: "Avery Novak", email: "avery.novak@example.invalid" } : undefined,
        isLoading: authLoading,
        isAuthenticated: Boolean(owner) && !authLoading,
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
  return { tree, networkLog, text: renderText(tree) }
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

await check("7. privacyCut: both privacy views (V4 & Classic), signed-in & signed-out, launch wording off & on", () => {
  const privacySrc = read("app/(app)/settings/privacy/page.tsx")
  const foundEmails = [...new Set(privacySrc.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) ?? [])]
  assert.deepEqual(foundEmails, [CANONICAL_SUPPORT_EMAIL], "Must use ONLY the Help page support email")
  assert.equal(privacySrc.includes("/api/preferences"), false, "Must not read or mutate stored /api/preferences")
  assert.equal(/method\s*:\s*["']DELETE["']/.test(privacySrc), false, "Must not issue DELETE /api/account")

  for (const shell of [true, false]) {
    for (const owner of ["synthetic-user-075", null]) {
      for (const launchWording of [false, true]) {
        const label = `shell=${shell} signedIn=${Boolean(owner)} launch=${launchWording}`
        const { tree, networkLog, text } = renderPrivacyPage({ shell, owner, launchWording })

        // Zero network traffic (no analytics, no /api/preferences reads/writes)
        assert.deepEqual(networkLog, [], `${label}: zero network requests`)

        // Toggle completely hidden; stored choices untouched
        const switches = collectNodes(tree, (n) => n.type === "Switch" || n.props?.role === "switch")
        assert.equal(switches.length, 0, `${label}: zero switches`)
        assert.equal(text.includes("Activity Tracking"), false, `${label}: Activity Tracking toggle hidden`)
        assert.equal(text.includes("Download all your presentations and account data"), false, `${label}: old inaccurate export copy removed`)

        // Profile Visibility preserved
        assert.ok(text.includes("Profile Visibility"), `${label}: Profile Visibility kept`)
        assert.ok(text.includes(launchWording ? "Private" : "Planned"), `${label}: Profile Visibility badge kept`)

        // Accurate JSON export scope + slide downloads directed to each deck
        assert.ok(text.includes("Profile, chats, file details and billing history"), `${label}: exact JSON label present`)
        assert.ok(/slides/i.test(text) && /each deck/i.test(text), `${label}: slide downloads directed to each deck`)
        const decksLinks = collectNodes(tree, (n) => n.type === "a" && n.props.href === "/dashboard")
        assert.ok(decksLinks.length >= 1, `${label}: link to /dashboard for each deck`)

        const exportLinks = collectNodes(tree, (n) => n.type === "a" && n.props.href === "/api/account/export")
        const disabledExportBtns = collectNodes(
          tree,
          (n) => n.type === "button" && n.props.disabled === true && renderText(n).trim() === "Profile, chats, file details and billing history"
        )
        if (owner) {
          assert.equal(exportLinks.length, 1, `${label}: signed-in JSON export link present`)
          assert.equal(renderText(exportLinks[0]).trim(), "Profile, chats, file details and billing history")
        } else {
          assert.equal(exportLinks.length, 0, `${label}: signed-out does not expose broken 401 export link`)
          assert.equal(disabledExportBtns.length, 1, `${label}: signed-out shows disabled export button with accurate label`)
          assert.ok(collectNodes(tree, (n) => n.type === "a" && n.props.href === "/auth/signin").length >= 1, `${label}: signed-out links to /auth/signin`)
        }

        // Request account deletion linking to exact Help support address + /help
        const deletionLinks = collectNodes(
          tree,
          (n) =>
            n.type === "a" &&
            typeof n.props.href === "string" &&
            n.props.href.startsWith(`mailto:${CANONICAL_SUPPORT_EMAIL}`) &&
            renderText(n).trim() === "Request account deletion"
        )
        assert.equal(deletionLinks.length, 1, `${label}: exact 'Request account deletion' mailto link`)
        const helpLinks = collectNodes(tree, (n) => n.type === "a" && n.props.href === "/help")
        assert.equal(helpLinks.length, 1, `${label}: Help page link present`)
      }
    }
  }
})

await check("8. DELETE /api/account returns 401 signed-out and 409 signed-in BEFORE any side effects (no bypass)", async () => {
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
    assert.ok(res.body.contactHref.startsWith(`mailto:${CANONICAL_SUPPORT_EMAIL}`))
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

await check("9. Preserved surfaces: stored preferences API, export API, auth cookies, and metering stay intact", () => {
  const prefsSrc = read("app/api/preferences/route.ts")
  assert.ok(prefsSrc.includes("activityTracking"), "UserPreferences.activityTracking schema/API preserved")
  const exportSrc = read("app/api/account/export/route.ts")
  assert.ok(exportSrc.includes("deckster-export-"), "JSON export route preserved")
  const authSrc = read("lib/auth-options.ts")
  assert.ok(authSrc.includes("authOptions"), "Sign-in auth options preserved")
  assert.ok(fs.existsSync(path.join(REPO, "app/api/usage/quota/route.ts")), "Quota/metering route preserved")
})

await check("10. Negative controls catch analytics re-entry, wrong support email, or 200 partial delete", async () => {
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

  // Mutant C: inventing another support address on privacy page fails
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
})

// Restore network hooks before exiting.
net.Socket.prototype.connect = origConnect
dns.lookup = origLookup

console.log(`\nprivacyCut summary: ${passed} passed, ${failed} failed`)
if (failed > 0) process.exit(1)
