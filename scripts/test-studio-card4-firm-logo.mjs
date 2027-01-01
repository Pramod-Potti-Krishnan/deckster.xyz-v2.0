#!/usr/bin/env node
/**
 * OWNER-G Card 4C + 4D Firm Logo Upload & "One Way In" Verification Suite
 * (CA-364 / CA-365 / CA-366 / CA-367).
 *
 * Offline plain Node (transpile + vm on real sources, zero network, zero live DB/storage).
 * Run: node scripts/test-studio-card4-firm-logo.mjs
 */
import assert from "node:assert/strict"
import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import vm from "node:vm"
import { createRequire } from "node:module"
import { execFileSync } from "node:child_process"
import { fileURLToPath } from "node:url"
import ts from "typescript"
import {
  STUDIO_CARD4_FIRM_LOGO_BASE_COMMIT,
  STUDIO_CARD4_FIRM_LOGO_ENV_BLOCK,
  STUDIO_CARD4_FIRM_LOGO_SCOPE_FILES,
  stripStudioCard4FirmLogo,
} from "./studio-card4-firm-logo-strip.mjs"
import { LATER_CHANGE_FILES, LATER_ENV_BLOCKS, LATER_STRIPS, stripLaterChanges } from "./studio-later-changes.mjs"
import { stripPrivacyCut075AccountRoute } from "./studio-075-privacy-cut-strip.mjs"
import { undo047DirectorLocks } from "./studio-047-director-locks-strip.mjs"

const root = path.resolve(fileURLToPath(new URL("../", import.meta.url)))
const nodeRequire = createRequire(path.join(root, "package.json"))
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8")
const git = (...args) =>
  execFileSync("git", args, {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 1 << 28,
    stdio: ["ignore", "pipe", "pipe"],
  })

let passed = 0
const plain = (v) => JSON.parse(JSON.stringify(v === undefined ? null : v))
async function check(label, fn) {
  await fn()
  passed++
  console.log(`PASS ${label}`)
}

// ---- synthetic image builders (real PNG IHDR & JPEG SOF0 byte streams) ----
function makePng(width, height, extraBytes = 0) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  const ihdrLen = Buffer.alloc(4)
  ihdrLen.writeUInt32BE(13, 0)
  const ihdrType = Buffer.from("IHDR", "ascii")
  const ihdrData = Buffer.alloc(13)
  ihdrData.writeUInt32BE(width, 0)
  ihdrData.writeUInt32BE(height, 4)
  ihdrData[8] = 8 // bit depth
  ihdrData[9] = 6 // RGBA
  const crc = Buffer.alloc(4)
  const pad = extraBytes > 0 ? Buffer.alloc(extraBytes, 0x00) : Buffer.alloc(0)
  return new Uint8Array(Buffer.concat([sig, ihdrLen, ihdrType, ihdrData, crc, pad]))
}

function makeJpeg(width, height, extraBytes = 0) {
  const soi = Buffer.from([0xff, 0xd8])
  // APP0 JFIF segment (len = 16)
  const app0 = Buffer.from([
    0xff, 0xe0, 0x00, 0x10,
    0x4a, 0x46, 0x49, 0x46, 0x00,
    0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
  ])
  // SOF0 segment (len = 11: 2 len + 1 precision + 2 height + 2 width + 1 components + 3 comp info)
  const sof0 = Buffer.alloc(13)
  sof0[0] = 0xff
  sof0[1] = 0xc0
  sof0.writeUInt16BE(11, 2)
  sof0[4] = 8
  sof0.writeUInt16BE(height, 5)
  sof0.writeUInt16BE(width, 7)
  sof0[9] = 1
  sof0[10] = 1
  sof0[11] = 0x11
  sof0[12] = 0
  const eoi = Buffer.from([0xff, 0xd9])
  const pad = extraBytes > 0 ? Buffer.alloc(extraBytes, 0x00) : Buffer.alloc(0)
  return new Uint8Array(Buffer.concat([soi, app0, sof0, eoi, pad]))
}

// ---- TS compiler / module loader ----
const compileCache = new Map()
function compileTs(rel, code = read(rel)) {
  const key = `${rel}\0${code}`
  if (!compileCache.has(key)) {
    const out = ts.transpileModule(code, {
      fileName: rel,
      reportDiagnostics: true,
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true,
      },
    })
    const errs = (out.diagnostics ?? []).filter((d) => d.category === ts.DiagnosticCategory.Error)
    assert.equal(errs.length, 0, `${rel} compiles cleanly`)
    compileCache.set(key, out.outputText)
  }
  return compileCache.get(key)
}

function localFile(spec, from) {
  const base = spec.startsWith("@/")
    ? spec.slice(2)
    : spec.startsWith("./")
      ? path.posix.join(path.posix.dirname(from), spec.slice(2))
      : null
  if (base === null) return null
  if (base.endsWith(".css")) return "css"
  for (const ext of [".ts", ".tsx"]) {
    if (fs.existsSync(path.join(root, base + ext))) return base + ext
  }
  return null
}

class FakeNextResponse {
  constructor(body, init = {}) {
    this.body = body
    this.status = init.status ?? 200
    this.headers = Object.fromEntries(
      Object.entries(init.headers ?? {}).map(([k, v]) => [k.toLowerCase(), String(v)])
    )
  }
  static json(data, init = {}) {
    return new FakeNextResponse(JSON.stringify(data), {
      status: init.status ?? 200,
      headers: { "content-type": "application/json", ...(init.headers ?? {}) },
    })
  }
  async text() {
    return String(this.body ?? "")
  }
  async json() {
    return JSON.parse(await this.text())
  }
}

function createWorld({ env = {}, stubs = {}, globals = {} } = {}) {
  const cache = new Map()
  const load = (rel) => {
    if (cache.has(rel)) return cache.get(rel).exports
    const mod = { exports: {} }
    cache.set(rel, mod)
    const req = (spec) => {
      if (Object.prototype.hasOwnProperty.call(stubs, spec)) return stubs[spec]
      if (spec === "next/server") return { NextResponse: FakeNextResponse, NextRequest: class {} }
      const local = localFile(spec, rel)
      if (local === "css") return {}
      if (local) return load(local)
      return nodeRequire(spec)
    }
    const sandbox = {
      module: mod,
      exports: mod.exports,
      require: req,
      process: { env: { ...env } },
      Buffer,
      Uint8Array,
      DataView,
      URL,
      Set,
      Map,
      WeakMap,
      Error,
      Promise,
      Date,
      AbortController,
      Event,
      console,
      setTimeout,
      clearTimeout,
      ...globals,
    }
    vm.runInNewContext(compileTs(rel), sandbox, { filename: rel })
    return mod.exports
  }
  return { load }
}

const ORIGIN = "https://abcdefghij1234567890.supabase.co"
const USER_ID = "cm4testuser12345678901234"
const UUID1 = "11111111-2222-4333-8444-555555555555"
const UUID2 = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee"
const UUID3 = "99999999-8888-4777-8666-555555555555"
// Note length: > 150 chars! (tests non-truncation past Director's old 120-char limit)
const LONG_USER_ID = "cm4testuser_long_account_identifier_1234567890"
const VALID_LONG_LOGO_URL = `${ORIGIN}/storage/v1/object/public/firm-logos/${LONG_USER_ID}/${UUID1}.png`
const VALID_LOGO_A = `${ORIGIN}/storage/v1/object/public/firm-logos/${USER_ID}/${UUID1}.png`
const VALID_LOGO_B = `${ORIGIN}/storage/v1/object/public/firm-logos/${USER_ID}/${UUID2}.jpg`
const VALID_LOGO_C = `${ORIGIN}/storage/v1/object/public/firm-logos/${USER_ID}/${UUID3}.png`
const EXTERNAL_URL = "https://evil.example/logo.png"

assert.ok(VALID_LONG_LOGO_URL.length >= 150, `fixture URL >= 150 chars (${VALID_LONG_LOGO_URL.length})`)

// ============================================================================
// 1. Pure validator & allowlist (`lib/firm-logo.ts`)
// ============================================================================
await check("1. lib/firm-logo.ts: strict own-storage URL allowlist & >=150-char preservation", () => {
  const { isAllowedFirmLogoUrl, isFirmLogoUploadServerEnabled, isFirmLogoUploadClientEnabled } =
    createWorld({ env: { NEXT_PUBLIC_SUPABASE_URL: ORIGIN } }).load("lib/firm-logo.ts")

  // Exact "true" flag semantics
  for (const off of [undefined, "", "false", "1", "TRUE", "True", " true", "true "]) {
    assert.equal(isFirmLogoUploadServerEnabled({ STUDIO_FIRM_LOGO_UPLOAD_ENABLED: off }), false)
    assert.equal(isFirmLogoUploadClientEnabled({ NEXT_PUBLIC_STUDIO_FIRM_LOGO_UPLOAD_ENABLED: off }), false)
  }
  assert.equal(isFirmLogoUploadServerEnabled({ STUDIO_FIRM_LOGO_UPLOAD_ENABLED: "true" }), true)
  assert.equal(isFirmLogoUploadClientEnabled({ NEXT_PUBLIC_STUDIO_FIRM_LOGO_UPLOAD_ENABLED: "true" }), true)

  // Valid own-storage URLs (including >= 150 chars)
  assert.equal(isAllowedFirmLogoUrl(VALID_LOGO_A, ORIGIN), true)
  assert.equal(isAllowedFirmLogoUrl(VALID_LOGO_B, ORIGIN), true)
  assert.equal(isAllowedFirmLogoUrl(VALID_LONG_LOGO_URL, ORIGIN), true)
  assert.equal(isAllowedFirmLogoUrl(VALID_LONG_LOGO_URL), true) // reads NEXT_PUBLIC_SUPABASE_URL

  // DECKSTER_LOGO_STORAGE_ORIGIN takes precedence over NEXT_PUBLIC_SUPABASE_URL
  const customOrigin = "https://cdn-logos.deckster.xyz"
  const customEnv = createWorld({
    env: { DECKSTER_LOGO_STORAGE_ORIGIN: customOrigin, NEXT_PUBLIC_SUPABASE_URL: ORIGIN },
  }).load("lib/firm-logo.ts")
  assert.equal(
    customEnv.isAllowedFirmLogoUrl(`${customOrigin}/storage/v1/object/public/firm-logos/${USER_ID}/${UUID1}.png`),
    true
  )
  assert.equal(customEnv.isAllowedFirmLogoUrl(VALID_LOGO_A), false)

  // Fail-closed rejections
  const badUrls = [
    "",
    null,
    undefined,
    EXTERNAL_URL,
    `http://abcdefghij1234567890.supabase.co/storage/v1/object/public/firm-logos/${USER_ID}/${UUID1}.png`,
    `https://user:pass@abcdefghij1234567890.supabase.co/storage/v1/object/public/firm-logos/${USER_ID}/${UUID1}.png`,
    `${VALID_LOGO_A}?t=12345`,
    `${VALID_LOGO_A}#frag`,
    `${ORIGIN}/storage/v1/object/public/avatars/${USER_ID}/${UUID1}.png`,
    `${ORIGIN}/storage/v1/object/public/firm-logos/${USER_ID}/${UUID1}.svg`,
    `${ORIGIN}/storage/v1/object/public/firm-logos/${USER_ID}/${UUID1}.webp`,
    `${ORIGIN}/storage/v1/object/public/firm-logos/${USER_ID}/${UUID1}.gif`,
    `${ORIGIN}/storage/v1/object/public/firm-logos/${USER_ID}/logo.png`,
    `${ORIGIN}/storage/v1/object/public/firm-logos/../other/${UUID1}.png`,
    `${ORIGIN}/storage/v1/object/public/firm-logos/${USER_ID}%2f..%2fother/${UUID1}.png`,
    `${ORIGIN}/storage/v1/object/public/firm-logos/${USER_ID}%5c${UUID1}.png`,
    `${ORIGIN}/storage/v1/object/public/firm-logos/${USER_ID}\\${UUID1}.png`,
    ` ${VALID_LOGO_A}`,
    `${VALID_LOGO_A} `,
    "https://127.0.0.1/storage/v1/object/public/firm-logos/u/" + UUID1 + ".png",
    "javascript:alert(1)",
    "data:image/png;base64,iVBORw0KGgo=",
    `${ORIGIN}/storage/v1/object/public/firm-logos/${"a".repeat(2050)}/${UUID1}.png`,
  ]
  for (const bad of badUrls) {
    assert.equal(isAllowedFirmLogoUrl(bad, ORIGIN), false, `must reject: ${String(bad).slice(0, 80)}`)
  }
  // Missing/non-https configured origin fails closed
  assert.equal(isAllowedFirmLogoUrl(VALID_LOGO_A, null), false)
  assert.equal(isAllowedFirmLogoUrl(VALID_LOGO_A, ""), false)
  assert.equal(isAllowedFirmLogoUrl(VALID_LOGO_A, "http://abcdefghij1234567890.supabase.co"), false)
})

await check("2. lib/firm-logo.ts: PNG/JPEG pass; SVG, spoofed MIME, WebP, GIF, PDF, 0B, >2MiB, bomb dimensions fail closed", () => {
  const { validateFirmLogoUpload, FIRM_LOGO_MAX_BYTES } = createWorld().load("lib/firm-logo.ts")

  // Valid PNG & JPEG
  const okPng = validateFirmLogoUpload(makePng(320, 120), "image/png")
  assert.deepEqual(plain(okPng), { ok: true, mime: "image/png", ext: "png", width: 320, height: 120 })
  const okJpg = validateFirmLogoUpload(makeJpeg(2048, 2048), "image/jpeg")
  assert.deepEqual(plain(okJpg), { ok: true, mime: "image/jpeg", ext: "jpg", width: 2048, height: 2048 })
  const okMin = validateFirmLogoUpload(makePng(1, 1), "image/png")
  assert.equal(okMin.ok, true)

  // Empty 0-byte
  const empty = validateFirmLogoUpload(new Uint8Array(0), "image/png")
  assert.equal(empty.ok, false)
  assert.equal(empty.status, 400)

  // > 2 MiB
  const over = validateFirmLogoUpload(makePng(100, 100, FIRM_LOGO_MAX_BYTES + 1), "image/png")
  assert.equal(over.ok, false)
  assert.equal(over.status, 413)

  // Exact 2 MiB passes
  const exactPngBase = makePng(100, 100)
  const exact2MiB = makePng(100, 100, FIRM_LOGO_MAX_BYTES - exactPngBase.byteLength)
  assert.equal(exact2MiB.byteLength, FIRM_LOGO_MAX_BYTES)
  assert.equal(validateFirmLogoUpload(exact2MiB, "image/png").ok, true)

  // Disallowed declared types (SVG, WebP, GIF, PDF)
  const svgBytes = new Uint8Array(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>"))
  const htmlBytes = new Uint8Array(Buffer.from("<html><body>hi</body></html>"))
  const webpBytes = new Uint8Array(Buffer.from("RIFF\x00\x00\x00\x00WEBPVP8 "))
  const gifBytes = new Uint8Array(Buffer.from("GIF89a\x01\x00\x01\x00"))
  const pdfBytes = new Uint8Array(Buffer.from("%PDF-1.7\n"))

  for (const [bytes, mime] of [
    [svgBytes, "image/svg+xml"],
    [webpBytes, "image/webp"],
    [gifBytes, "image/gif"],
    [pdfBytes, "application/pdf"],
    // Spoofed MIME headers
    [svgBytes, "image/png"],
    [htmlBytes, "image/png"],
    [webpBytes, "image/png"],
    [gifBytes, "image/png"],
    [pdfBytes, "image/jpeg"],
    [makeJpeg(100, 100), "image/png"], // JPEG bytes declared as PNG
    [makePng(100, 100), "image/jpeg"], // PNG bytes declared as JPEG
  ]) {
    const r = validateFirmLogoUpload(bytes, mime)
    assert.equal(r.ok, false, `must reject declared=${mime}`)
    assert.equal(r.status, 400)
  }

  // Decompression bombs & 0x0 & truncated/corrupt headers
  for (const [bytes, mime, desc] of [
    [makePng(2049, 100), "image/png", "PNG width > 2048"],
    [makePng(100, 2049), "image/png", "PNG height > 2048"],
    [makePng(65535, 65535), "image/png", "PNG decompression bomb"],
    [makePng(0, 100), "image/png", "PNG width 0"],
    [makeJpeg(2049, 100), "image/jpeg", "JPEG width > 2048"],
    [makeJpeg(100, 4096), "image/jpeg", "JPEG height > 2048"],
    [makeJpeg(0, 100), "image/jpeg", "JPEG width 0"],
    [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]), "image/png", "truncated PNG"],
    [new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), "image/jpeg", "JPEG without SOF"],
  ]) {
    const r = validateFirmLogoUpload(bytes, mime)
    assert.equal(r.ok, false, `must reject ${desc}`)
    assert.equal(r.status, 400)
  }
})

// ============================================================================
// 2. API route `/api/profile/firm-logo` (GET, POST, DELETE)
// ============================================================================
function makeFirmLogoRouteHarness(opts = {}) {
  const {
    session = { user: { id: USER_ID, email: "u@example.com" } },
    approved = true,
    dailyUsedBefore = 0,
    rateRecordOk = true,
    failDbWrite = false,
    storedFirmLogo = null,
  } = opts
  const serverFlag = Object.prototype.hasOwnProperty.call(opts, "serverFlag") ? opts.serverFlag : "true"
  const events = []
  const storageObjects = new Map()
  const deletedObjects = []
  const dbState = { firmLogoUrl: storedFirmLogo }
  const rateRows = []
  for (let i = 0; i < dailyUsedBefore; i++) {
    rateRows.push({ bucket: "firm_logo_upload", scope: `prior-${i}`, subject: USER_ID, createdAt: new Date() })
  }

  let uploadCounter = 0
  const world = createWorld({
    env: {
      STUDIO_FIRM_LOGO_UPLOAD_ENABLED: serverFlag,
      NEXT_PUBLIC_SUPABASE_URL: ORIGIN,
      SUPABASE_SERVICE_ROLE_KEY: "service-key-stub",
    },
    stubs: {
      "next-auth": {
        getServerSession: async () => {
          events.push("getServerSession")
          return session
        },
      },
      "@/lib/auth-options": { authOptions: {} },
      "@/lib/api-hardening": {
        requireApprovedUser: async () => {
          events.push("requireApprovedUser")
          return approved ? null : FakeNextResponse.json({ error: "Account not approved" }, { status: 403 })
        },
        recordRateEvent: async (bucket, scope, subject) => {
          events.push(`recordRateEvent:${bucket}`)
          if (rateRecordOk) rateRows.push({ bucket, scope, subject, createdAt: new Date() })
        },
        countRateEvents: async ({ bucket, scope, subject, since }) => {
          events.push(`countRateEvents:${bucket}`)
          return rateRows.filter(
            (r) =>
              r.bucket === bucket &&
              (!scope || r.scope === scope) &&
              (!subject || r.subject === subject) &&
              r.createdAt >= since
          ).length
        },
      },
      "@/lib/prisma": {
        prisma: {
          $queryRaw: async (_strings, userId) => {
            events.push(`queryRaw:${userId}`)
            return [{ firm_logo_url: dbState.firmLogoUrl }]
          },
          $executeRaw: async (_strings, url, userId) => {
            events.push(`executeRaw:${userId}`)
            if (failDbWrite) throw new Error("simulated DB write failure")
            dbState.firmLogoUrl = url
            return 1
          },
        },
      },
      "@supabase/supabase-js": {
        createClient: () => ({
          storage: {
            from: (bucket) => ({
              upload: async (objectPath, data, opts) => {
                events.push(`storage.upload:${bucket}:upsert=${opts.upsert}`)
                uploadCounter++
                storageObjects.set(objectPath, { data, opts })
                return { data: { path: objectPath }, error: null }
              },
              getPublicUrl: (objectPath) => ({
                data: { publicUrl: `${ORIGIN}/storage/v1/object/public/${bucket}/${objectPath}` },
              }),
              remove: async (paths) => {
                events.push(`storage.remove:${bucket}:${paths.length}`)
                for (const p of paths) {
                  deletedObjects.push(p)
                  storageObjects.delete(p)
                }
                return { data: paths, error: null }
              },
              list: async (prefix) => {
                events.push(`storage.list:${bucket}`)
                const items = [...storageObjects.keys()]
                  .filter((k) => k.startsWith(`${prefix}/`))
                  .map((k) => ({ name: k.slice(prefix.length + 1) }))
                return { data: items, error: null }
              },
            }),
          },
        }),
      },
    },
    globals: {
      console: {
        error: (...args) => events.push(`console.error:${JSON.stringify(args)}`),
        info: (...args) => events.push(`console.info:${JSON.stringify(args)}`),
        warn: (...args) => events.push(`console.warn:${JSON.stringify(args)}`),
      },
    },
  })

  const route = world.load("app/api/profile/firm-logo/route.ts")
  const makeReq = (file) => ({
    formData: async () => ({
      get: (k) => (k === "file" ? file : null),
    }),
  })
  const makeFile = (bytes, type, name = "logo.png") => ({
    type,
    name,
    size: bytes.byteLength,
    arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
  })
  return { route, events, storageObjects, deletedObjects, dbState, makeReq, makeFile, getUploadCount: () => uploadCounter }
}

await check("3. /api/profile/firm-logo flag OFF: GET/POST/DELETE return 404 BEFORE session/DB/storage", async () => {
  for (const flagVal of [undefined, "", "false", "1", "TRUE", " true", "true "]) {
    const h = makeFirmLogoRouteHarness({ serverFlag: flagVal })
    const g = await h.route.GET()
    const p = await h.route.POST(h.makeReq(h.makeFile(makePng(64, 64), "image/png")))
    const d = await h.route.DELETE()
    assert.equal(g.status, 404, `GET 404 for ${JSON.stringify(flagVal)}`)
    assert.equal(p.status, 404, `POST 404 for ${JSON.stringify(flagVal)}`)
    assert.equal(d.status, 404, `DELETE 404 for ${JSON.stringify(flagVal)}`)
    assert.deepEqual(h.events, [], `zero session/DB/storage touches when flag=${JSON.stringify(flagVal)}`)
  }
})

await check("4. /api/profile/firm-logo auth, approval, path traversal, rate limit (20/day), PNG/JPEG upload, replace retains prior, DB-fail cleanup, DELETE retains prior", async () => {
  // 401 unauthenticated
  const unauth = makeFirmLogoRouteHarness({ session: null })
  assert.equal((await unauth.route.GET()).status, 401)
  assert.equal((await unauth.route.POST(unauth.makeReq(unauth.makeFile(makePng(32, 32), "image/png")))).status, 401)
  assert.equal((await unauth.route.DELETE()).status, 401)

  // 403 unapproved
  const unapp = makeFirmLogoRouteHarness({ approved: false })
  assert.equal((await unapp.route.POST(unapp.makeReq(unapp.makeFile(makePng(32, 32), "image/png")))).status, 403)
  assert.equal(unapp.storageObjects.size, 0)

  // 400 path-traversal userId
  const trav = makeFirmLogoRouteHarness({ session: { user: { id: "../victim" } } })
  assert.equal((await trav.route.GET()).status, 400)
  assert.equal((await trav.route.POST(trav.makeReq(trav.makeFile(makePng(32, 32), "image/png")))).status, 400)
  assert.equal((await trav.route.DELETE()).status, 400)

  // 429 rate limit exceeded (20 already used today -> 21st returns 429)
  const limited = makeFirmLogoRouteHarness({ dailyUsedBefore: 20 })
  const res429 = await limited.route.POST(limited.makeReq(limited.makeFile(makePng(32, 32), "image/png")))
  assert.equal(res429.status, 429)
  assert.equal(limited.storageObjects.size, 0)

  // 503 fail-closed when rate-event write fails
  const rateDown = makeFirmLogoRouteHarness({ rateRecordOk: false })
  const res503 = await rateDown.route.POST(rateDown.makeReq(rateDown.makeFile(makePng(32, 32), "image/png")))
  assert.equal(res503.status, 503)

  // Spoofed SVG labeled image/png -> 400, >2MiB -> 413
  const h = makeFirmLogoRouteHarness({ session: { user: { id: LONG_USER_ID } } })
  const badSvg = await h.route.POST(h.makeReq(h.makeFile(new Uint8Array(Buffer.from("<svg/>")), "image/png")))
  assert.equal(badSvg.status, 400)
  const tooBig = await h.route.POST(h.makeReq(h.makeFile(makePng(10, 10, 2_097_153), "image/png")))
  assert.equal(tooBig.status, 413)
  assert.equal(h.storageObjects.size, 0)

  // First upload (PNG) succeeds with >= 150 char URL, opaque UUID key, upsert: false
  const up1 = await h.route.POST(h.makeReq(h.makeFile(makePng(200, 80), "image/png", "ignored.svg")))
  assert.equal(up1.status, 200)
  const body1 = await up1.json()
  assert.ok(body1.firmLogoUrl.length >= 150, `long URL preserved (${body1.firmLogoUrl.length})`)
  assert.ok(body1.firmLogoUrl.endsWith(".png"))
  assert.equal(h.dbState.firmLogoUrl, body1.firmLogoUrl)
  assert.equal(h.storageObjects.size, 1)
  assert.ok(h.events.includes("storage.upload:firm-logos:upsert=false"))

  // GET returns stored URL
  const g1 = await h.route.GET()
  assert.equal(g1.status, 200)
  assert.equal((await g1.json()).firmLogoUrl, body1.firmLogoUrl)

  // Replace upload (JPEG) writes a SECOND distinct key and RETAINS prior object!
  const up2 = await h.route.POST(h.makeReq(h.makeFile(makeJpeg(300, 100), "image/jpeg")))
  assert.equal(up2.status, 200)
  const body2 = await up2.json()
  assert.ok(body2.firmLogoUrl.endsWith(".jpg"))
  assert.notEqual(body2.firmLogoUrl, body1.firmLogoUrl)
  assert.equal(h.storageObjects.size, 2, "replace MUST retain prior storage object")
  assert.equal(h.deletedObjects.length, 0, "replace MUST NOT delete prior storage object")

  // DELETE clears DB column to null while RETAINING all prior storage objects!
  const del = await h.route.DELETE()
  assert.equal(del.status, 200)
  assert.equal((await del.json()).firmLogoUrl, null)
  assert.equal(h.dbState.firmLogoUrl, null)
  assert.equal(h.storageObjects.size, 2, "DELETE MUST retain prior storage objects")
  assert.equal(h.deletedObjects.length, 0, "DELETE MUST NOT delete storage objects")

  // DB write failure cleans up ONLY the newly uploaded unreferenced object key
  const dbFail = makeFirmLogoRouteHarness({ failDbWrite: true, storedFirmLogo: VALID_LOGO_A })
  const failRes = await dbFail.route.POST(dbFail.makeReq(dbFail.makeFile(makePng(64, 64), "image/png")))
  assert.equal(failRes.status, 500)
  assert.equal(dbFail.deletedObjects.length, 1, "DB failure cleans up newly uploaded unreferenced object")
  assert.equal(dbFail.storageObjects.size, 0)
  assert.equal(dbFail.dbState.firmLogoUrl, VALID_LOGO_A, "prior DB value untouched on failure")
})

// ============================================================================
// 3. Account DELETE & Export (`app/api/account/route.ts`, `export/route.ts`)
// ============================================================================
await check("5. DELETE /api/account & GET /api/account/export: signed-in DELETE returns 409 (no account/logo deletion or cleanup log in either logo mode); export retains flag-off/on & redaction checks", async () => {
  for (const enabled of [false, true]) {
    const logs = []
    const removedPaths = []
    let rawSqlRead = 0
    let userDeleted = 0
    let paymentsDeleted = 0
    let stripeCanceled = 0
    let storageListed = 0
    const world = createWorld({
      env: {
        STUDIO_FIRM_LOGO_UPLOAD_ENABLED: enabled ? "true" : "false",
        NEXT_PUBLIC_SUPABASE_URL: ORIGIN,
        SUPABASE_SERVICE_ROLE_KEY: "service-key-stub",
      },
      stubs: {
        "next-auth": { getServerSession: async () => ({ user: { id: USER_ID } }) },
        "@/lib/auth-options": { authOptions: {} },
        "@/lib/stripe/stripe": {
          getStripe: () => ({
            subscriptions: {
              cancel: async () => {
                stripeCanceled++
              },
            },
          }),
        },
        "@/lib/prisma": {
          prisma: {
            user: {
              findUnique: async () => ({
                id: USER_ID,
                name: "Test User",
                email: "u@example.com",
                image: null,
                tier: "pro",
                stripeSubscriptionId: null,
                createdAt: new Date("2026-01-01T00:00:00Z"),
                updatedAt: new Date("2026-01-01T00:00:00Z"),
              }),
              delete: async () => {
                userDeleted++
                return {}
              },
            },
            payment: {
              deleteMany: async () => {
                paymentsDeleted++
                return { count: 0 }
              },
              findMany: async () => [],
            },
            chatSession: { findMany: async () => [] },
            uploadedFile: { findMany: async () => [] },
            subscription: { findMany: async () => [] },
            $queryRaw: async () => {
              rawSqlRead++
              return [{ firm_logo_url: VALID_LOGO_A }]
            },
            $executeRaw: async () => 1,
          },
        },
        "@supabase/supabase-js": {
          createClient: () => ({
            storage: {
              from: () => ({
                list: async () => {
                  storageListed++
                  return {
                    data: [{ name: `${UUID1}.png` }, { name: `${UUID2}.jpg` }],
                    error: null,
                  }
                },
                remove: async (paths) => {
                  removedPaths.push(...paths)
                  return { data: paths, error: null }
                },
              }),
            },
          }),
        },
      },
      globals: {
        console: {
          info: (...args) => logs.push(JSON.stringify(args)),
          error: (...args) => logs.push(JSON.stringify(args)),
          warn: (...args) => logs.push(JSON.stringify(args)),
        },
      },
    })

    const acct = world.load("app/api/account/route.ts")
    const delRes = await acct.DELETE()
    assert.equal(delRes.status, 409, `flag=${enabled}: signed-in DELETE must return 409`)
    const delBody = await delRes.json()
    const delBodyText = JSON.stringify(delBody)
    assert.equal(delBody.action, "Request account deletion")
    assert.equal(delBody.supportEmail, "support@deckster.xyz")
    assert.equal(delBody.helpHref, "/help")
    assert.equal(userDeleted, 0, `flag=${enabled}: no account deletion on 409`)
    assert.equal(paymentsDeleted, 0, `flag=${enabled}: no payment deletion on 409`)
    assert.equal(stripeCanceled, 0, `flag=${enabled}: no Stripe cancellation on 409`)
    assert.equal(storageListed, 0, `flag=${enabled}: no firm-logo listing on 409`)
    assert.equal(removedPaths.length, 0, `flag=${enabled}: no firm-logo deletion on 409`)

    const exp = world.load("app/api/account/export/route.ts")
    const expRes = await exp.GET()
    assert.equal(expRes.status, 200)
    const bundle = await expRes.json()

    // No cleanup log in either logo mode; logs and 409 response MUST NOT leak userId, paths, or URLs
    const joinedLogs = logs.join("\n")
    assert.equal(logs.length, 0, `flag=${enabled}: no cleanup log emitted`)
    assert.equal(joinedLogs.includes("firm logo cleanup"), false, `flag=${enabled}: no cleanup log`)
    assert.equal(joinedLogs.includes(USER_ID), false, "logs must never contain userId")
    assert.equal(joinedLogs.includes(UUID1), false, "logs must never contain object path")
    assert.equal(joinedLogs.includes(ORIGIN), false, "logs must never contain URL/origin")
    assert.equal(delBodyText.includes(USER_ID), false, "409 response must never contain userId")
    assert.equal(delBodyText.includes(UUID1), false, "409 response must never contain object path")
    assert.equal(delBodyText.includes(ORIGIN), false, "409 response must never contain URL/origin")

    if (!enabled) {
      assert.equal(removedPaths.length, 0, "flag OFF: zero storage deletes")
      assert.equal(rawSqlRead, 0, "flag OFF: zero raw SQL reads")
      assert.equal("firmLogoUrl" in bundle.profile, false, "flag OFF: export unchanged")
    } else {
      assert.equal(removedPaths.length, 0, "flag ON: zero storage deletes while DELETE is held at 409")
      assert.equal(rawSqlRead, 1)
      assert.equal(bundle.profile.firmLogoUrl, VALID_LOGO_A)
    }
  }
})

// ============================================================================
// 4. 3-State Deck Identity Resolution & Explicit Clear Across Reload
// ============================================================================
await check("6. lib/deck-identity.ts: 3-state precedence (explicit/clear > Brand Kit > profile > absent), reload persistence, >=150-char URL, flag-off parity", () => {
  const FIXED_NOW = new Date(2026, 11, 10, 9, 0)
  const mem = new Map()
  const fakeWindow = {
    localStorage: {
      getItem: (k) => (mem.has(k) ? mem.get(k) : null),
      setItem: (k, v) => mem.set(k, String(v)),
      removeItem: (k) => mem.delete(k),
    },
    dispatchEvent: () => true,
  }

  // Flag ON
  const idOn = createWorld({
    env: {
      NEXT_PUBLIC_STUDIO_FIRM_LOGO_UPLOAD_ENABLED: "true",
      NEXT_PUBLIC_SUPABASE_URL: ORIGIN,
    },
    globals: { window: fakeWindow },
  }).load("lib/deck-identity.ts")

  // 1. Explicit per-deck asset beats Brand Kit AND profile default; omits logo_source
  const explicit = idOn.buildDeckIdentity({
    sessionName: "Ada",
    form: { logoMode: "explicit", logoUrl: VALID_LONG_LOGO_URL },
    brandKit: { logo_url: VALID_LOGO_B },
    profileFirmLogoUrl: VALID_LOGO_C,
    now: FIXED_NOW,
  })
  assert.equal(explicit.logo_url, VALID_LONG_LOGO_URL, ">=150-char explicit URL preserved unchanged")
  assert.equal("logo_source" in explicit, false, "explicit asset omits logo_source")
  assert.equal(explicit.source, "form")

  // 2. Explicit CLEAR emits logo_url: "" (Director !882 LOGO_CLEAR) and suppresses BOTH Brand Kit & profile default across reload!
  idOn.writeDeckIdentityForm({ logoMode: "clear" })
  const reloadedForm = idOn.readDeckIdentityForm()
  assert.deepEqual(plain(reloadedForm), { logoMode: "clear" })
  const cleared = idOn.buildDeckIdentity({
    sessionName: "Ada",
    form: reloadedForm,
    brandKit: { logo_url: VALID_LOGO_B, footer: "Acme" },
    profileFirmLogoUrl: VALID_LOGO_C,
    now: FIXED_NOW,
  })
  assert.equal(cleared.logo_url, "", "explicit clear MUST emit exact empty string logo_url: ''")
  assert.equal("logo_source" in cleared, false, "explicit clear omits logo_source")
  assert.equal(cleared.company, "Acme")
  assert.equal(cleared.source, "form")

  // Clear with nothing else known (no presenter/company/confidentiality) -> still returns non-null DeckIdentity with logo_url: ""!
  const clearedAlone = idOn.buildDeckIdentity({
    sessionName: null,
    form: reloadedForm,
    brandKit: { logo_url: VALID_LOGO_B },
    profileFirmLogoUrl: VALID_LOGO_C,
    now: FIXED_NOW,
  })
  assert.deepEqual(plain(clearedAlone), {
    date: "2026-12-10",
    logo_url: "",
    source: "form",
  })
  assert.equal("logo_source" in clearedAlone, false)

  // 3. Inherit: Brand Kit (Studio's Standard-kit fallback) beats profile default and emits logo_source: "profile"
  idOn.writeDeckIdentityForm({ logoMode: "inherit" })
  const kitWins = idOn.buildDeckIdentity({
    sessionName: "Ada",
    form: idOn.readDeckIdentityForm(),
    brandKit: { logo_url: VALID_LOGO_B },
    profileFirmLogoUrl: VALID_LOGO_C,
    now: FIXED_NOW,
  })
  assert.equal(kitWins.logo_url, VALID_LOGO_B)
  assert.equal(kitWins.logo_source, "profile", "Standard Brand Kit fallback emits logo_source: 'profile'")
  assert.equal(kitWins.source, "form")

  // 4. Inherit: Profile default applies when Brand Kit has no logo and emits logo_source: "profile" (source stays "profile"!)
  const profileWins = idOn.buildDeckIdentity({
    sessionName: "Ada",
    form: {},
    brandKit: null,
    profileFirmLogoUrl: VALID_LOGO_C,
    now: FIXED_NOW,
  })
  assert.equal(profileWins.logo_url, VALID_LOGO_C)
  assert.equal(profileWins.logo_source, "profile", "profile default emits logo_source: 'profile'")
  assert.equal(profileWins.source, "profile")

  // Profile default rejects external non-own-storage URL
  const externalRejected = idOn.buildDeckIdentity({
    sessionName: "Ada",
    form: { logoUrl: EXTERNAL_URL },
    brandKit: { logo_url: EXTERNAL_URL },
    profileFirmLogoUrl: EXTERNAL_URL,
    now: FIXED_NOW,
  })
  assert.equal("logo_url" in externalRejected, false, "external URLs rejected at all 3 tiers")
  assert.equal("logo_source" in externalRejected, false)

  // 5. Absent everywhere -> omits BOTH logo_url and logo_source, zero placeholder
  const absent = idOn.buildDeckIdentity({
    sessionName: "Ada",
    form: {},
    brandKit: null,
    profileFirmLogoUrl: null,
    now: FIXED_NOW,
  })
  assert.equal("logo_url" in absent, false)
  assert.equal("logo_source" in absent, false)
  assert.equal(idOn.buildDeckIdentity({ sessionName: null, form: {}, brandKit: null, profileFirmLogoUrl: null, now: FIXED_NOW }), null)

  // Flag OFF: cleanLogoUrl allows generic https:// and buildDeckIdentity emits ZERO logo_source & ZERO logo_url: "" (100% M358 parity)
  const idOff = createWorld({
    env: { NEXT_PUBLIC_STUDIO_FIRM_LOGO_UPLOAD_ENABLED: "false", NEXT_PUBLIC_SUPABASE_URL: ORIGIN },
  }).load("lib/deck-identity.ts")
  assert.equal(idOff.cleanLogoUrl(EXTERNAL_URL), EXTERNAL_URL)
  const offClear = idOff.buildDeckIdentity({
    sessionName: "Ada",
    form: { logoMode: "clear" },
    brandKit: { logo_url: VALID_LOGO_B },
    profileFirmLogoUrl: VALID_LOGO_C,
    now: FIXED_NOW,
  })
  assert.deepEqual(plain(offClear), { presenter: "Ada", date: "2026-12-10", source: "profile" })
  assert.equal("logo_url" in offClear, false, "flag OFF: zero logo_url: ''")
  assert.equal("logo_source" in offClear, false, "flag OFF: zero logo_source")
  assert.equal(
    idOff.buildDeckIdentity({ sessionName: null, form: { logoMode: "clear" }, profileFirmLogoUrl: VALID_LOGO_C, now: FIXED_NOW }),
    null,
    "flag OFF: clear alone still returns null"
  )
})

// ============================================================================
// 5. Card 4D ("One Way In") across Brand Kit API/Panel, Dialog, Master Panel, Chat Parity
// ============================================================================
await check("7. Card 4D PUT /api/themes/[id]/brand: flag ON enforces own-storage allowlist (422); flag OFF unchanged", async () => {
  const makeBrandWorld = (flag) => {
    const fetched = []
    const world = createWorld({
      env: {
        NEXT_PUBLIC_STUDIO_BRAND_KIT: "true",
        STUDIO_FIRM_LOGO_UPLOAD_ENABLED: flag,
        NEXT_PUBLIC_SUPABASE_URL: ORIGIN,
        DIRECTOR_API_URL: "https://director.uat.example",
      },
      stubs: {
        "next-auth": { getServerSession: async () => ({ user: { id: USER_ID } }) },
        "@/lib/auth-options": { authOptions: {} },
        "@/lib/api-hardening": { requireApprovedUser: async () => null },
        "@/lib/director-rest-entitlement": { restEntitlementHeaders: () => ({}) },
      },
      globals: {
        fetch: async (url, init) => {
          fetched.push({ url, init })
          const sent = JSON.parse(init.body)
          return { ok: true, status: 200, json: async () => ({ id: "t1", brand: sent }) }
        },
      },
    })
    return { route: world.load("app/api/themes/[id]/brand/route.ts"), fetched }
  }

  const reqOf = (obj) => ({ url: "https://studio.example/api/themes/t1/brand", text: async () => JSON.stringify(obj) })
  const ctx = { params: Promise.resolve({ id: "t1" }) }

  // Flag ON: external URL refused 422 before calling Director; own-storage >= 150-char URL passes
  const on = makeBrandWorld("true")
  const bad = await on.route.PUT(reqOf({ logo_url: EXTERNAL_URL, placement: "top_right" }), ctx)
  assert.equal(bad.status, 422)
  assert.equal(on.fetched.length, 0)
  const good = await on.route.PUT(reqOf({ logo_url: VALID_LONG_LOGO_URL, placement: "top_right" }), ctx)
  assert.equal(good.status, 200)
  assert.equal((await good.json()).brand.logo_url, VALID_LONG_LOGO_URL)

  // Flag OFF: external https URL still passes (M358 parity)
  const off = makeBrandWorld("false")
  const legacy = await off.route.PUT(reqOf({ logo_url: EXTERNAL_URL, placement: "top_right" }), ctx)
  assert.equal(legacy.status, 200)
})

await check("8. Card 4D PresentationSettingsPanel: flag ON retires /api/upload stub, hides URL input, refuses external URL on Save", async () => {
  const jsx = (type, props, key) => ({ type, props: props ?? {}, key })
  const nodes = (v) =>
    Array.isArray(v) ? v.flatMap(nodes) : v && typeof v === "object" ? [v, ...nodes(v.props?.children)] : []
  const textOf = (v) =>
    Array.isArray(v)
      ? v.map(textOf).join("")
      : v == null || typeof v === "boolean"
        ? ""
        : typeof v === "object"
          ? textOf(v.props?.children)
          : String(v)

  const state = {}
  const slots = []
  const events = []
  let cursor = 0
  let stateIdx = 0
  const src = read("components/presentation-settings-panel.tsx")
  const stateNames = [...src.matchAll(/const \[(\w+),\s*\w+\]\s*=\s*useState/g)].map((m) => m[1])
  const react = {
    useState(init) {
      const name = stateNames[stateIdx++]
      const i = cursor++
      if (!(name in state)) state[name] = typeof init === "function" ? init() : init
      if (!slots[i]) slots[i] = (v) => { state[name] = typeof v === "function" ? v(state[name]) : v }
      return [state[name], slots[i]]
    },
    useRef(init) {
      const i = cursor++
      return (slots[i] ??= { current: init })
    },
    useCallback(fn) { return fn },
    useEffect() {},
  }
  const world = createWorld({
    env: {
      NEXT_PUBLIC_STUDIO_V4_SHELL: "false",
      NEXT_PUBLIC_STUDIO_FIRM_LOGO_UPLOAD_ENABLED: "true",
      NEXT_PUBLIC_SUPABASE_URL: ORIGIN,
    },
    stubs: {
      react,
      "react/jsx-runtime": { jsx, jsxs: jsx, Fragment: "Fragment" },
      "lucide-react": new Proxy({}, { get: (_, n) => n }),
      "@/hooks/use-toast": { useToast: () => ({ toast: (d) => events.push({ kind: "toast", d }) }) },
      "@/components/ui/button": { Button: "Button" },
      "@/components/ui/input": { Input: "Input" },
      "@/components/ui/label": { Label: "Label" },
    },
    globals: {
      fetch: () => { events.push({ kind: "fetch" }); throw new Error("must not call /api/upload") },
      window: { addEventListener() {}, removeEventListener() {} },
    },
  })
  const mod = world.load("components/presentation-settings-panel.tsx")
  const frame = {
    src: "https://layout.local/v1/p/A",
    getAttribute: () => "https://layout.local/v1/p/A",
    contentWindow: { postMessage: (data) => events.push({ kind: "postMessage", data }) },
  }
  const render = (override = {}) => {
    Object.assign(state, override)
    cursor = 0
    stateIdx = 0
    return mod.PresentationSettingsPanel({
      isOpen: true,
      onClose: () => {},
      iframeRef: { current: frame },
      viewerOrigin: "https://layout.local",
      currentSlide: 1,
      totalSlides: 3,
      presentationId: "p-1",
    })
  }
  const tree = render({ isLoading: false, hasChanges: true, logoUrl: EXTERNAL_URL })
  // Direct URL input (#logo-url) and Upload / Generate buttons are retired
  assert.equal(nodes(tree).some((n) => n.props?.id === "logo-url"), false, "#logo-url retired when flag ON")
  assert.equal(nodes(tree).some((n) => n.type === "Button" && textOf(n) === "Upload"), false, "Upload stub retired")
  assert.equal(nodes(tree).some((n) => n.type === "Button" && textOf(n) === "Generate"), false, "Generate stub retired")
  assert.ok(textOf(tree).includes("/settings/profile"), "points to Profile settings")
  // Attempting Save with external URL fails closed with toast & zero updateDerivativeElements command
  const saveBtn = nodes(tree).find((n) => n.type === "Button" && textOf(n) === "Save")
  await saveBtn.props.onClick()
  assert.equal(events.some((e) => e.kind === "postMessage"), false, "external URL must not reach updateDerivativeElements")
  assert.equal(events.some((e) => e.kind === "fetch"), false, "must never call /api/upload")
  assert.ok(events.some((e) => e.kind === "toast" && e.d.variant === "destructive"))
})

await check("9. Card 4D lib/studio-chat-parity-identity.ts: flag ON rejects external URLs and accepts own-storage URL", async () => {
  const runCase = async (flag, url) => {
    const world = createWorld({
      env: {
        NEXT_PUBLIC_STUDIO_FIRM_LOGO_UPLOAD_ENABLED: flag,
        NEXT_PUBLIC_DECK_IDENTITY_ENABLED: "true",
        NEXT_PUBLIC_SUPABASE_URL: ORIGIN,
      },
      globals: {
        window: { localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, dispatchEvent() {} },
      },
    })
    const { runChatParityIdentityAction } = world.load("lib/studio-chat-parity-identity.ts")
    return runChatParityIdentityAction(
      { requestId: "r1", group: "identity", action: "set_deck_identity", args: { logo_url: url } },
      "p1",
      { now: () => 0, masterTimeoutMs: 1000 }
    )
  }

  const rejected = await runCase("true", EXTERNAL_URL)
  assert.equal(rejected.status, "failed")
  assert.equal(rejected.error_code, "invalid_url")

  const accepted = await runCase("true", VALID_LONG_LOGO_URL)
  assert.equal(accepted.status, "done")
  assert.equal(accepted.detail.logo_url, VALID_LONG_LOGO_URL)

  const legacyOff = await runCase("false", EXTERNAL_URL)
  assert.equal(legacyOff.status, "done")
})

await check("10. UI component FirmLogoUploadField: flag OFF renders null; flag ON renders preview/replace/remove with verbatim Card 4 copy", () => {
  const jsx = (type, props, key) => ({ type, props: props ?? {}, key })
  const nodes = (v) =>
    Array.isArray(v) ? v.flatMap(nodes) : v && typeof v === "object" ? [v, ...nodes(v.props?.children)] : []
  const textOf = (v) =>
    Array.isArray(v)
      ? v.map(textOf).join("")
      : v == null || typeof v === "boolean"
        ? ""
        : typeof v === "object"
          ? textOf(v.props?.children)
          : String(v)

  const renderField = (flag, initialLogo) => {
    let fetchCalls = 0
    const states = [initialLogo, false, null, null, null]
    let cursor = 0
    const react = {
      useState(init) {
        const i = cursor++
        const val = i < states.length ? states[i] : init
        return [val, () => {}]
      },
      useRef(init) { return { current: init } },
      useEffect() {},
    }
    const world = createWorld({
      env: { NEXT_PUBLIC_STUDIO_FIRM_LOGO_UPLOAD_ENABLED: flag, NEXT_PUBLIC_SUPABASE_URL: ORIGIN },
      stubs: {
        react,
        "react/jsx-runtime": { jsx, jsxs: jsx, Fragment: "Fragment" },
        "lucide-react": new Proxy({}, { get: (_, n) => n }),
      },
      globals: { fetch: () => { fetchCalls++; return Promise.resolve({ ok: true, json: async () => ({}) }) } },
    })
    const { FirmLogoUploadField } = world.load("components/settings/firm-logo-upload-field.tsx")
    return { tree: FirmLogoUploadField({ variant: "studio" }), fetchCalls }
  }

  assert.equal(renderField("false", null).tree, null, "flag OFF renders null")
  const withLogo = renderField("true", VALID_LOGO_A)
  const txt = textOf(withLogo.tree)
  assert.ok(
    txt.includes("Removes the default logo for new decks; existing decks keep their saved logo."),
    "verbatim Card 4 remove copy present"
  )
  const fileInput = nodes(withLogo.tree).find((n) => n.type === "input" && n.props?.type === "file")
  assert.equal(fileInput.props.accept, "image/png,image/jpeg")
  const img = nodes(withLogo.tree).find((n) => n.type === "img")
  assert.equal(img.props.src, VALID_LOGO_A)

  const empty = renderField("true", null)
  assert.equal(nodes(empty.tree).some((n) => n.type === "img"), false, "no placeholder image when absent")
})

await check("10b. Card 4D DeckIdentityDialog & BrandKitPanel: flag ON enforces allowlist, 2048 maxLength & clear toggle", () => {
  const jsx = (type, props, key) => ({ type, props: props ?? {}, key })
  const nodes = (v) =>
    Array.isArray(v) ? v.flatMap(nodes) : v && typeof v === "object" ? [v, ...nodes(v.props?.children)] : []

  // DeckIdentityDialog with flag ON
  const renderDialog = (draft) => {
    const states = [true, draft]
    let cursor = 0
    const react = {
      useState(init) {
        const i = cursor++
        return [i < states.length ? states[i] : init, () => {}]
      },
      useRef(init) { return { current: init } },
      useEffect() {},
      useLayoutEffect() {},
    }
    const saved = []
    const world = createWorld({
      env: {
        NEXT_PUBLIC_DECK_IDENTITY_ENABLED: "true",
        NEXT_PUBLIC_STUDIO_FIRM_LOGO_UPLOAD_ENABLED: "true",
        NEXT_PUBLIC_SUPABASE_URL: ORIGIN,
      },
      stubs: {
        react,
        "react/jsx-runtime": { jsx, jsxs: jsx, Fragment: "Fragment" },
        "next/link": { default: "Link" },
        "lucide-react": new Proxy({}, { get: (_, n) => n }),
        "@/components/ui/button": { Button: "Button" },
        "@/components/ui/dialog": new Proxy({}, { get: (_, n) => n }),
        "@/components/ui/input": { Input: "Input" },
        "@/components/ui/label": { Label: "Label" },
        "@/hooks/use-deck-identity": { useDeckIdentityForm: () => ({ form: draft, presenter: "Ada", save: (v) => saved.push(v) }) },
        "@/lib/studio-inspector-focus": { keepStudioScrollFocusVisible() {} },
        "./brand-kit-identity-note": { BrandKitIdentityNote: "BrandKitIdentityNote" },
      },
    })
    return { tree: world.load("components/builder/deck-identity-dialog.tsx").DeckIdentityDialog({}), saved }
  }

  const badDialog = renderDialog({ logoUrl: EXTERNAL_URL, logoMode: "explicit" })
  const logoInput = nodes(badDialog.tree).find((n) => n.props?.id === "deck-identity-logo")
  assert.equal(logoInput.props.maxLength, 2048, "maxLength raised to 2048 when flag ON")
  assert.equal(logoInput.props["aria-invalid"], true, "external URL flagged invalid")
  const saveBtn = nodes(badDialog.tree).find((n) => n.type === "Button" && n.props.children === "Save")
  assert.equal(saveBtn.props.disabled, true, "Save disabled on external URL")
  saveBtn.props.onClick()
  assert.equal(badDialog.saved.length, 0, "external URL cannot be saved")

  const goodDialog = renderDialog({ logoUrl: VALID_LONG_LOGO_URL, logoMode: "explicit" })
  const goodSave = nodes(goodDialog.tree).find((n) => n.type === "Button" && n.props.children === "Save")
  assert.equal(goodSave.props.disabled, false, ">=150-char own-storage URL allowed")

  // BrandKitSample + BrandKitSectionView with flag ON
  const bkWorld = createWorld({
    env: { NEXT_PUBLIC_STUDIO_FIRM_LOGO_UPLOAD_ENABLED: "true", NEXT_PUBLIC_SUPABASE_URL: ORIGIN },
    stubs: {
      react: {
        useState: (i) => [i, () => {}],
        useEffect() {},
        useId: () => "id",
        useCallback: (f) => f,
        useReducer: (_r, _a, init) => [init(), () => {}],
        useRef: (v) => ({ current: v }),
      },
      "react/jsx-runtime": { jsx, jsxs: jsx, Fragment: "Fragment" },
      "@/hooks/use-brand-kit": { extractBrand() {}, getBrandKit() {}, saveBrandKit() {} },
      "./library-controls": { LibraryNotice: "LibraryNotice" },
      "./theme-preview": { themePreviewPalette: () => ({ background: "#fff", text_body: "#111", primary: "#222", surface: "#eee", border: "#ddd" }) },
    },
  })
  const bk = bkWorld.load("components/studio-libraries/brand-kit-panel.tsx")
  const badSample = bk.BrandKitSample({ selection: { mode: "auto" }, name: "Deck", logoUrl: EXTERNAL_URL, footer: "", confidentiality: "" })
  assert.equal(nodes(badSample).some((n) => n.type === "img"), false, "BrandKitSample refuses external URL when flag ON")
  const goodSample = bk.BrandKitSample({ selection: { mode: "auto" }, name: "Deck", logoUrl: VALID_LONG_LOGO_URL, footer: "", confidentiality: "" })
  assert.equal(nodes(goodSample).find((n) => n.type === "img").props.src, VALID_LONG_LOGO_URL)
})

// ============================================================================
// 6. DB Safety, Migration SQL, Avatar Unaltered, Strip & Registry Byte-Identity
// ============================================================================
await check("11. Shared-Supabase DB safety: prisma/schema.prisma untouched, additive migration SQL exact, uploadAvatar unaltered", () => {
  const schemaBase = git("show", `${STUDIO_CARD4_FIRM_LOGO_BASE_COMMIT}:prisma/schema.prisma`)
  assert.equal(read("prisma/schema.prisma"), schemaBase, "prisma/schema.prisma MUST remain untouched")

  const sql = read("prisma/migrations/20261210_add_user_firm_logo_url/migration.sql").trim()
  assert.equal(sql, "ALTER TABLE auth_users ADD COLUMN IF NOT EXISTS firm_logo_url TEXT NULL;")

  // uploadAvatar body in lib/supabase-storage.ts is byte-identical to M358
  const storageBase = git("show", `${STUDIO_CARD4_FIRM_LOGO_BASE_COMMIT}:lib/supabase-storage.ts`)
  const storageCur = read("lib/supabase-storage.ts")
  const avatarBase = storageBase.slice(storageBase.indexOf("export async function uploadAvatar("))
  assert.ok(storageCur.includes(avatarBase), "uploadAvatar must remain unaltered")
})

await check("12. Strip-to-base byte-identity, idempotency, registry registration, .env.example tail & key-scan", () => {
  assert.ok(LATER_STRIPS.includes(stripStudioCard4FirmLogo), "registered in LATER_STRIPS")
  assert.ok(LATER_ENV_BLOCKS.includes(STUDIO_CARD4_FIRM_LOGO_ENV_BLOCK), "registered in LATER_ENV_BLOCKS")
  for (const rel of STUDIO_CARD4_FIRM_LOGO_SCOPE_FILES) {
    assert.ok(LATER_CHANGE_FILES.has(rel), `${rel} in LATER_CHANGE_FILES`)
    assert.ok(fs.existsSync(path.join(root, rel)), `${rel} exists`)
  }

  // Every modified file in Card 4's scope restores byte-for-byte to M358 after peeling later registered peers
  const peelLaterPeers = (rel, text) => {
    const at = LATER_STRIPS.indexOf(stripStudioCard4FirmLogo)
    const later = at === -1 ? [] : LATER_STRIPS.slice(at + 1).reverse()
    return later.reduce((out, strip) => {
      const next = typeof strip === "function" ? strip(rel, out) : out
      return typeof next === "string" ? next : out
    }, text)
  }
  const TAUGHT_PROOFS = new Set([
    "scripts/test-studio-p2-profile-page.mjs",
    "scripts/test-atlas-details-harness.mjs",
    "scripts/test-studio-pl70-b3a-consumer-cutover.mjs",
    "scripts/test-studio-brand-kit.mjs",
  ])
  const modified = git("diff", "--name-only", "--diff-filter=M", STUDIO_CARD4_FIRM_LOGO_BASE_COMMIT)
    .trim()
    .split("\n")
    .filter((rel) => Boolean(rel) && STUDIO_CARD4_FIRM_LOGO_SCOPE_FILES.has(rel))
  assert.equal(modified.length, 19, "exact 19 modified files in Card 4 scope")
  for (const rel of modified) {
    const raw = undo047DirectorLocks(rel, stripPrivacyCut075AccountRoute(rel, read(rel)))
    const cur = peelLaterPeers(rel, raw)
    const base = git("show", `${STUDIO_CARD4_FIRM_LOGO_BASE_COMMIT}:${rel}`)
    const stripped = stripStudioCard4FirmLogo(rel, cur)
    assert.equal(stripped, base, `${rel}: strip restores base byte-for-byte`)
    assert.equal(stripStudioCard4FirmLogo(rel, stripped), base, `${rel}: strip is idempotent`)
    if (TAUGHT_PROOFS.has(rel)) {
      assert.equal(stripLaterChanges(rel, stripped), stripLaterChanges(rel, base), `${rel}: taught proof stripped first then registry matches base`)
    } else {
      assert.equal(stripLaterChanges(rel, raw), stripLaterChanges(rel, base), `${rel}: stripLaterChanges matches base`)
    }
  }

  // .env.example block check (stack-tolerant when later PRs append blocks)
  const envText = read(".env.example")
  assert.ok(envText.includes("\n" + STUDIO_CARD4_FIRM_LOGO_ENV_BLOCK), ".env.example includes Card 4 env block")
  assert.ok(envText.includes('STUDIO_FIRM_LOGO_UPLOAD_ENABLED="false"'))
  assert.ok(envText.includes('NEXT_PUBLIC_STUDIO_FIRM_LOGO_UPLOAD_ENABLED="false"'))
  assert.ok(envText.includes('DECKSTER_LOGO_STORAGE_ORIGIN=""'))

  // Key-scan across all new files and modified-file diff added lines (excluding this test's own regex literal)
  const secretRe = /\b(?:sk_live_|sk_test_|eyJhbGciOiJIUzI1Ni|AIzaSy[0-9A-Za-z_-]{20,}|ghp_[0-9A-Za-z]{20,})/
  const newFiles = [
    "prisma/migrations/20261210_add_user_firm_logo_url/migration.sql",
    "lib/firm-logo.ts",
    "lib/firm-logo-db.ts",
    "app/api/profile/firm-logo/route.ts",
    "components/settings/firm-logo-upload-field.tsx",
    "scripts/studio-card4-firm-logo-strip.mjs",
  ]
  for (const rel of newFiles) {
    assert.equal(secretRe.test(read(rel)), false, `${rel}: no secret-shaped literals`)
  }
  const addedLines = git("diff", STUDIO_CARD4_FIRM_LOGO_BASE_COMMIT, "--", ...modified)
    .split("\n")
    .filter((l) => l.startsWith("+") && !l.startsWith("+++"))
    .join("\n")
  assert.equal(secretRe.test(addedLines), false, "diff added lines: no secret-shaped literals")
})

console.log(`\ntest-studio-card4-firm-logo: ${passed} checks passed, 0 failed.`)
