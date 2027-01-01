// Offline Piece 112 (E02-11) proof: keep stage names on inserted Creative infographics.
// Strictly offline: zero external sockets, zero keys, zero live calls, zero Chrome.
// Exercises the real unmodified lib/infographic-caption-row.ts, hooks/use-textlabs-generation.ts,
// lib/textlabs-client.ts, lib/element-geometry.ts, lib/element-generation-timeout.ts,
// lib/text-labs-signed-fetch.ts, and hooks/use-element-refinement.ts against a stateful
// local deck/viewer fixture (with JSON save + fresh-runtime reopen).
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import https from 'node:https'
import net from 'node:net'
import path from 'node:path'
import vm from 'node:vm'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

for (const name of Object.keys(process.env)) {
  if (/KEY|TOKEN|SECRET|CREDENTIAL|PASSWORD/i.test(name)) delete process.env[name]
}

let blockedSockets = 0
const denyNetwork = () => {
  blockedSockets += 1
  throw new Error('Offline Piece 112 caption-row harness forbids network')
}
net.connect = net.createConnection = net.Socket.prototype.connect = denyNetwork
http.request = http.get = https.request = https.get = denyNetwork
globalThis.fetch = denyNetwork

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const hostRequire = createRequire(path.join(root, 'package.json'))
const ts = hostRequire('typescript')

const FLAG = 'NEXT_PUBLIC_INFOGRAPHIC_CAPTION_ROW_ENABLED'
const sourceCache = new Map()
const compileCache = new Map()

const clone = value => JSON.parse(JSON.stringify(value))
const sha256 = value => crypto.createHash('sha256')
  .update(typeof value === 'string' ? value : JSON.stringify(value))
  .digest('hex')
const flush = async () => {
  for (let i = 0; i < 160; i += 1) await Promise.resolve()
}

function readSource(relativePath) {
  if (!sourceCache.has(relativePath)) {
    sourceCache.set(relativePath, fs.readFileSync(path.join(root, relativePath), 'utf8'))
  }
  return sourceCache.get(relativePath)
}

function compileSource(relativePath, transform = null) {
  const key = transform ? `${relativePath}::custom` : relativePath
  if (!transform && compileCache.has(key)) return compileCache.get(key)
  const raw = readSource(relativePath)
  const result = ts.transpileModule(raw, {
    fileName: relativePath,
    reportDiagnostics: true,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      jsx: ts.JsxEmit.React,
      esModuleInterop: true,
    },
  })
  const errors = (result.diagnostics ?? []).filter(d => d.category === ts.DiagnosticCategory.Error)
  assert.equal(errors.length, 0, `${relativePath} failed to compile`)
  const code = transform ? transform(result.outputText, relativePath) : result.outputText
  if (!transform) compileCache.set(key, code)
  return code
}

function resolveTsFile(fromRel, spec) {
  const base = spec.startsWith('@/')
    ? spec.slice(2)
    : path.posix.normalize(path.posix.join(path.posix.dirname(fromRel), spec))
  for (const suffix of ['', '.ts', '.tsx', '/index.ts', '/index.tsx']) {
    const candidate = `${base}${suffix}`
    const full = path.join(root, candidate)
    if (fs.existsSync(full) && fs.statSync(full).isFile()) return candidate
  }
  throw new Error(`Cannot resolve ${spec} from ${fromRel}`)
}

// ---------------------------------------------------------------------------
// Recorded R14 fixtures (three-stage Creative infographic, skipped, normal)
// ---------------------------------------------------------------------------
const STAGE_LABELS = ['Pilot', 'Regional rollout', 'National launch']
const PROMPT = 'AI demand forecasting rollout: pilot, regional rollout, national launch'
const AREA = { grid_row: '4/13', grid_column: '2/18', start_col: 2, start_row: 4, width: 16, height: 9 }
const IMAGE_POSITION = { grid_row: '5/10.6', grid_column: '2/18', start_col: 2, start_row: 5, width: 16, height: 5.6 }
const CAPTION_POSITION = { grid_row: '10.8/11.8', grid_column: '2/18', start_col: 2, start_row: 10.8, width: 16, height: 1 }

const CAPTION_HTML =
  '<div data-infographic-caption-row data-stage-count="3" data-layout="equal" '
  + 'style="box-sizing:border-box;width:100%;height:100%;display:flex;align-items:flex-start;overflow:hidden;margin:0;padding:0;'
  + 'color:var(--theme-text-primary,#1f2937);font-family:var(--theme-font-family,\'Poppins\',sans-serif);font-weight:600;font-size:28px;line-height:1.25;">'
  + '<div data-caption-label data-stage-index="1" style="flex:1 1 0;min-width:0;box-sizing:border-box;padding:4px 8px;text-align:center;overflow:hidden;">Pilot</div>'
  + '<div data-caption-label data-stage-index="2" style="flex:1 1 0;min-width:0;box-sizing:border-box;padding:4px 8px;text-align:center;overflow:hidden;">Regional rollout</div>'
  + '<div data-caption-label data-stage-index="3" style="flex:1 1 0;min-width:0;box-sizing:border-box;padding:4px 8px;text-align:center;overflow:hidden;">National launch</div>'
  + '</div>'

const APPLIED_CAPTION_ROW = {
  version: 1,
  status: 'applied',
  labels: [...STAGE_LABELS],
  label_source: 'colon_list',
  segment_count: 3,
  layout: 'equal',
  layout_basis: 'equal_columns_no_segment_geometry',
  columns: [
    { index: 1, label: 'Pilot', x_pct: 0, width_pct: 33.3333 },
    { index: 2, label: 'Regional rollout', x_pct: 33.3333, width_pct: 33.3333 },
    { index: 3, label: 'National launch', x_pct: 66.6667, width_pct: 33.3333 },
  ],
  area: AREA,
  image_position: IMAGE_POSITION,
  caption_position: CAPTION_POSITION,
  image_aspect: 2.8799,
  font: { size_px: 28, weight: 600, line_height: 1.25, lines_max: 1, family: 'var(--theme-font-family)' },
  component_type: 'TEXT_BOX',
  html: CAPTION_HTML,
}
const { html: _dropHtml, columns: _dropCols, ...APPLIED_SUMMARY } = APPLIED_CAPTION_ROW

const SKIPPED_CAPTION_ROW = {
  version: 1,
  status: 'skipped',
  reason: 'unsupported_geometry',
  detail: 'this picture is not a wide, left-to-right row of stages',
  labels: [...STAGE_LABELS],
  label_source: 'colon_list',
}
const SKIP_WARNING =
  'infographic_caption_row_skipped: stage names were not added under the picture (this picture is not a wide, left-to-right row of stages).'

function makeInfographicResponse({
  captionRow = null,
  warnings = undefined,
  useImageUrl = false,
  mode = 'v1',
  area = AREA,
  summary = undefined,
} = {}) {
  const persistedSummary = summary ?? (
    captionRow?.status === 'applied'
      ? (() => {
          const { html: _h, columns: _c, ...rest } = captionRow
          return rest
        })()
      : captionRow
        ? { ...captionRow }
        : undefined
  )
  const element = {
    component_type: 'INFOGRAPHIC',
    ...(mode === 'v2'
      ? { html: '<section class="structured-infographic"><div>Pilot</div><div>Regional rollout</div><div>National launch</div></section>' }
      : useImageUrl
        ? { image_url: 'https://offline.invalid/creative-3-stage.png' }
        : { image_data_url: 'data:image/png;base64,iVBORw0KGgo=' }),
    grid_position: clone(area),
    metadata: {
      mode,
      generation_mode: 'prompt_only',
      ...(persistedSummary ? { caption_row: clone(persistedSummary) } : {}),
    },
    generation_config: {
      infographic: {
        mode,
        ...(persistedSummary ? { caption_row: clone(persistedSummary) } : {}),
      },
    },
    ...(captionRow ? { caption_row: clone(captionRow) } : {}),
  }
  return {
    success: true,
    element,
    ...(warnings ? { warnings } : {}),
  }
}

function makeNormalImageResponse({ captionRow = null, area = AREA } = {}) {
  const element = {
    component_type: 'IMAGE',
    image_url: 'https://offline.invalid/normal-photo.png',
    grid_position: clone(area),
    metadata: { style: 'photorealistic' },
    generation_config: { image: { style: 'photorealistic', aspect_ratio: '16:9' } },
    ...(captionRow ? { caption_row: clone(captionRow) } : {}),
  }
  return { success: true, elements: [element] }
}

function extractCaptionLabels(html) {
  assert.equal(typeof html, 'string', 'caption HTML must be a string')
  assert.match(html, /\bdata-infographic-caption-row\b/, 'caption root marker present')
  const cells = []
  const cellPattern = /<div\b([^>]*\bdata-caption-label\b[^>]*)>([\s\S]*?)<\/div>/g
  let match
  while ((match = cellPattern.exec(html)) !== null) {
    const attrs = match[1]
    const indexMatch = attrs.match(/\bdata-stage-index=["'](\d+)["']/)
    const labelText = match[2].replace(/<[^>]+>/g, '').trim()
    cells.push({
      stageIndex: indexMatch ? Number(indexMatch[1]) : null,
      label: labelText,
    })
  }
  const plainText = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
  return { cells, plainText }
}

function countOccurrences(haystack, needle) {
  let count = 0
  let pos = 0
  while (true) {
    const idx = haystack.indexOf(needle, pos)
    if (idx === -1) return count
    count += 1
    pos = idx + needle.length
  }
}

// ---------------------------------------------------------------------------
// Stateful local deck/viewer store (simulates Layout persistence + save/reopen)
// ---------------------------------------------------------------------------
function createInitialDeckSnapshot({ blankBounds = { startCol: 2, startRow: 4, width: 16, height: 9 }, blankType = 'INFOGRAPHIC' } = {}) {
  return {
    presentation_id: 'deck-112',
    slides: [
      {
        slide_id: 'slide_existing_0',
        slide_index: 0,
        kind: 'existing_slide',
        text_boxes: [
          {
            id: 'existing_title_0',
            component_type: 'TEXT_BOX',
            semantic_role: 'SLIDE_TITLE',
            content: 'Existing Q1 Operating Review',
            position: { grid_row: '1/3', grid_column: '2/32' },
            z_index: 1010,
          },
          {
            id: 'existing_body_0',
            component_type: 'TEXT_BOX',
            semantic_role: 'BODY_TEXT',
            content: '<p>Saved manual narrative on existing slide.</p>',
            position: { grid_row: '4/12', grid_column: '2/16' },
            z_index: 1000,
          },
        ],
        images: [
          {
            id: 'existing_image_0',
            component_type: 'IMAGE',
            image_url: 'https://offline.invalid/existing-photo.png',
            position: { grid_row: '4/12', grid_column: '17/31' },
            z_index: 1000,
            generation_config: null,
          },
        ],
        charts: [],
        diagrams: [],
        placeholders: [],
      },
      {
        slide_id: 'slide_generated_1',
        slide_index: 1,
        kind: 'generated_slide',
        text_boxes: [
          {
            id: 'gen_title_1',
            component_type: 'TEXT_BOX',
            semantic_role: 'SLIDE_TITLE',
            content: 'Generated Architecture Summary',
            position: { grid_row: '1/3', grid_column: '2/32' },
            z_index: 1010,
          },
        ],
        images: [],
        charts: [
          {
            id: 'gen_chart_1',
            component_type: 'CHART',
            chart_html: '<div data-chart="q1-revenue">Chart</div>',
            position: { grid_row: '4/13', grid_column: '2/16' },
            z_index: 1000,
          },
        ],
        diagrams: [
          {
            id: 'gen_diagram_1',
            component_type: 'DIAGRAM',
            html: '<div data-diagram="arch">Architecture</div>',
            position: { grid_row: '4/13', grid_column: '17/31' },
            z_index: 1000,
          },
        ],
        placeholders: [],
      },
      {
        slide_id: 'slide_target_2',
        slide_index: 2,
        kind: 'target_slide',
        text_boxes: [
          {
            id: 'target_title_2',
            component_type: 'TEXT_BOX',
            semantic_role: 'SLIDE_TITLE',
            content: 'AI demand forecasting rollout',
            position: { grid_row: '1/3', grid_column: '2/32' },
            z_index: 1010,
          },
          {
            id: 'target_subtitle_2',
            component_type: 'TEXT_BOX',
            semantic_role: 'SLIDE_SUBTITLE',
            content: 'Three stages',
            position: { grid_row: '3/4', grid_column: '2/32' },
            z_index: 1011,
          },
          {
            id: 'target_sources_2',
            component_type: 'TEXT_BOX',
            semantic_role: 'SOURCES',
            content: '<span>Sources</span>',
            position: { grid_row: '18/19', grid_column: '13/32' },
            z_index: 1010,
          },
        ],
        images: [],
        charts: [],
        diagrams: [],
        placeholders: blankBounds
          ? [
              {
                id: 'blank-1',
                component_type: blankType,
                position: {
                  grid_row: `${blankBounds.startRow}/${blankBounds.startRow + blankBounds.height}`,
                  grid_column: `${blankBounds.startCol}/${blankBounds.startCol + blankBounds.width}`,
                },
                z_index: 1000,
                generation_config: null,
              },
            ]
          : [],
      },
    ],
  }
}

class LocalDeckStore {
  constructor(snapshot) {
    this.deck = clone(snapshot)
    this.seq = 0
  }

  saveJson() {
    return JSON.stringify(this.deck)
  }

  static reopenFromJson(jsonText) {
    return new LocalDeckStore(JSON.parse(jsonText))
  }

  slide(index) {
    const s = this.deck.slides[index]
    assert.ok(s, `slide ${index} must exist`)
    return s
  }

  findElement(elementId) {
    for (const slide of this.deck.slides) {
      for (const bucket of ['placeholders', 'images', 'text_boxes', 'diagrams', 'charts']) {
        const list = slide[bucket]
        const idx = list.findIndex(item => item.id === elementId)
        if (idx !== -1) return { slide, bucket, idx, item: list[idx] }
      }
    }
    return null
  }

  getGeometryPayload(elementId) {
    const found = this.findElement(elementId)
    if (!found) return { success: false, error: 'Element not found' }
    const { item } = found
    return {
      success: true,
      action: 'getElementGeometry',
      elementId: item.id,
      position: {
        gridRow: item.position.grid_row,
        gridColumn: item.position.grid_column,
      },
      componentType: item.component_type,
      zIndex: item.z_index ?? 1000,
      ...(item.generation_config ? { generationConfig: clone(item.generation_config) } : {}),
    }
  }

  insertImage(args) {
    const slide = this.slide(args.slideIndex ?? 2)
    // Match real Layout viewer behavior: Layout honors `id` and otherwise assigns its own id (ignoring `elementId`).
    const assignedId = args.id ?? `layout-image-${++this.seq}`
    slide.images.push({
      id: assignedId,
      component_type: args.componentType ?? 'IMAGE',
      image_url: args.imageUrl,
      position: { grid_row: args.gridRow, grid_column: args.gridColumn },
      z_index: args.zIndex ?? 1000,
      draggable: Boolean(args.draggable),
      resizable: Boolean(args.resizable),
      corners: args.corners ?? 'square',
      border: Boolean(args.border),
      caption_element_id: args.captionElementId ?? null,
      generation_config: args.generationConfig ? clone(args.generationConfig) : null,
    })
    return assignedId
  }

  insertTextBox(args) {
    const slide = this.slide(args.slideIndex ?? 2)
    // Match real Layout viewer behavior: Layout honors `id` and ignores `elementId`.
    const assignedId = args.id ?? `layout-textbox-${++this.seq}`
    slide.text_boxes.push({
      id: assignedId,
      component_type: args.componentType ?? 'TEXT_BOX',
      semantic_role: args.semanticRole ?? null,
      content: args.content ?? '',
      position: { grid_row: args.gridRow, grid_column: args.gridColumn },
      z_index: args.zIndex ?? 1000,
      style: args.style ? clone(args.style) : null,
      draggable: Boolean(args.draggable),
      resizable: Boolean(args.resizable),
      skip_auto_size: Boolean(args.skipAutoSize),
      generation_config: args.generationConfig ? clone(args.generationConfig) : null,
    })
    return assignedId
  }

  insertDiagram(args) {
    const slide = this.slide(args.slideIndex ?? 2)
    const assignedId = args.id ?? `layout-diagram-${++this.seq}`
    slide.diagrams.push({
      id: assignedId,
      component_type: args.componentType ?? 'INFOGRAPHIC',
      html: args.content ?? args.htmlContent ?? '',
      position: { grid_row: args.gridRow, grid_column: args.gridColumn },
      z_index: args.zIndex ?? 1000,
      generation_config: args.generationConfig ? clone(args.generationConfig) : null,
    })
    return assignedId
  }

  deleteElement(elementId) {
    const found = this.findElement(elementId)
    if (!found) return { success: false, error: 'Element not found' }
    found.slide[found.bucket].splice(found.idx, 1)
    return { success: true, elementId }
  }
}

// ---------------------------------------------------------------------------
// Offline Studio runtime: real hook + client + helper + timeout + signed fetch
// ---------------------------------------------------------------------------
function createStudioRuntime({
  captionFlag,
  inlinePublicEnv = false,
  manualGeometryFlag,
  wait90Flag,
  textboxTimeoutFlag,
  signedRequestsFlag,
  studio = 'true',
  slideIndex = 2,
  componentType = 'INFOGRAPHIC',
  blankBounds = { startCol: 2, startRow: 4, width: 16, height: 9 },
  store = null,
  responseDelayMs = 0,
  stalled = false,
  stalledMint = false,
  failActions = {},
  sourceMutator = null,
} = {}) {
  const deckStore = store ?? new LocalDeckStore(createInitialDeckSnapshot({ blankBounds, blankType: componentType }))

  let now = 0
  let timerSeq = 0
  let uuid = 0
  const allTimers = new Map()
  const hookTimerIds = new Set()
  const setTimer = (fn, ms = 0, { mock = false } = {}) => {
    const id = ++timerSeq
    allTimers.set(id, { id, at: now + ms, fn, mock })
    if (!mock) hookTimerIds.add(id)
    return id
  }
  const clearTimer = id => {
    allTimers.delete(id)
    hookTimerIds.delete(id)
  }
  class ClockDate extends Date {
    static now() { return now }
  }

  let refCursor = 0
  let effectCursor = 0
  const refs = []
  const effectStates = []
  const pendingEffects = []
  const HookReact = {
    useRef(initial) {
      const i = refCursor++
      return (refs[i] ??= { current: initial })
    },
    useCallback: fn => fn,
    useEffect(fn, deps) {
      const i = effectCursor++
      const prev = effectStates[i]
      if (!prev || !deps || deps.some((v, j) => !Object.is(v, prev.deps[j]))) {
        pendingEffects.push(() => {
          prev?.cleanup?.()
          effectStates[i] = { deps, cleanup: fn() }
        })
      }
    },
  }

  const env = {
    NEXT_PUBLIC_ELEMENTOR_URL: 'https://textlabs.example.test',
    NEXT_PUBLIC_STUDIO_V4_SHELL: studio,
    NEXT_PUBLIC_TEXTBOX_REQUEST_FIDELITY_ENABLED: 'true',
  }
  if (!inlinePublicEnv && captionFlag !== undefined) {
    env[FLAG] = captionFlag
  }
  if (manualGeometryFlag !== undefined) env.NEXT_PUBLIC_STUDIO_MANUAL_GEOMETRY_ENABLED = manualGeometryFlag
  if (wait90Flag !== undefined) env.NEXT_PUBLIC_STUDIO_ELEMENT_WAIT_90 = wait90Flag
  if (textboxTimeoutFlag !== undefined) env.NEXT_PUBLIC_TEXTBOX_PLANNED_TIMEOUT_ENABLED = textboxTimeoutFlag
  if (signedRequestsFlag !== undefined) env.NEXT_PUBLIC_STUDIO_TL_SIGNED_REQUESTS = signedRequestsFlag

  const requests = []
  const mintCalls = []
  const commands = []
  const toasts = []
  const layoutIds = []
  let inlineReplacements = 0
  let nextReply = makeInfographicResponse()

  const makeJsonResponse = (status, payload) => {
    const serialized = JSON.stringify(payload)
    const build = () => ({
      ok: status >= 200 && status < 300,
      status,
      headers: { get: () => null },
      json: async () => JSON.parse(serialized),
      clone: () => build(),
    })
    return build()
  }

  const cache = new Map()
  function load(relativePath) {
    if (cache.has(relativePath)) return cache.get(relativePath)
    const mod = { exports: {} }
    cache.set(relativePath, mod.exports)

    const transform = (inlinePublicEnv || sourceMutator)
      ? (code, file) => {
          let out = code
          if (inlinePublicEnv) {
            const replacement = captionFlag === undefined ? 'undefined' : JSON.stringify(captionFlag)
            const pattern = /process\.env\.NEXT_PUBLIC_INFOGRAPHIC_CAPTION_ROW_ENABLED/g
            const matches = out.match(pattern)
            if (matches) inlineReplacements += matches.length
            out = out.replace(pattern, replacement)
          }
          if (sourceMutator) out = sourceMutator(out, file)
          return out
        }
      : null

    const compiled = compileSource(relativePath, transform)
    vm.runInNewContext(
      compiled,
      {
        module: mod,
        exports: mod.exports,
        React: HookReact,
        process: { env },
        Date: ClockDate,
        setTimeout: (fn, ms) => setTimer(fn, ms, { mock: false }),
        clearTimeout: clearTimer,
        AbortController,
        AbortSignal,
        DOMException,
        FormData,
        Blob,
        URL,
        Error,
        TypeError,
        Number,
        Math,
        JSON,
        Array,
        Object,
        String,
        crypto: { randomUUID: () => `synthetic-${++uuid}` },
        console: { log() {}, warn() {}, error() {}, info() {} },
        fetch: async (url, init = {}) => {
          const target = String(url)
          if (target === '/api/identity/text-labs-token') {
            mintCalls.push({ at: now, url: target, signal: init.signal })
            if (stalledMint) {
              return await new Promise(() => {})
            }
            return makeJsonResponse(200, {
              token: `signed-token-${mintCalls.length}`,
              expires_at: Math.floor(now / 1000) + 540,
            })
          }
          assert.ok(target.startsWith('https://textlabs.example.test/'), `offline fake URL only: ${target}`)
          const rawBody = String(init.body)
          const headers = { ...(init.headers ?? {}) }
          requests.push({ at: now, url: target, headers, rawBody, body: JSON.parse(rawBody), signal: init.signal })
          return await new Promise((resolve, reject) => {
            let netTimer = null
            const onAbort = () => {
              if (netTimer !== null) clearTimer(netTimer)
              reject(new DOMException('Aborted', 'AbortError'))
            }
            if (init.signal?.aborted) {
              onAbort()
              return
            }
            init.signal?.addEventListener('abort', onAbort, { once: true })
            if (!stalled) {
              const finish = () => {
                init.signal?.removeEventListener('abort', onAbort)
                resolve(makeJsonResponse(200, nextReply))
              }
              if (responseDelayMs > 0) {
                netTimer = setTimer(finish, responseDelayMs, { mock: true })
              } else {
                finish()
              }
            }
          })
        },
        require: id => {
          if (id === 'react') return HookReact
          if (id.startsWith('@/') || id.startsWith('.')) {
            return load(resolveTsFile(relativePath, id))
          }
          return hostRequire(id)
        },
      },
      { filename: relativePath },
    )
    cache.set(relativePath, mod.exports)
    return mod.exports
  }

  const captionMod = load('lib/infographic-caption-row.ts')
  const geometryMod = load('lib/element-geometry.ts')
  const timeoutMod = load('lib/element-generation-timeout.ts')
  const signedMod = load('lib/text-labs-signed-fetch.ts')
  const { useTextLabsGeneration } = load('hooks/use-textlabs-generation.ts')
  const { useElementRefinement } = load('hooks/use-element-refinement.ts')

  const blank = blankBounds
    ? {
        elementId: 'blank-1',
        componentType,
        slideIndex,
        startCol: blankBounds.startCol,
        startRow: blankBounds.startRow,
        width: blankBounds.width,
        height: blankBounds.height,
        status: 'blank',
      }
    : null

  const panel = {
    blankElementId: blank ? blank.elementId : null,
    editElementId: null,
    isOpen: true,
    elementType: componentType,
    isGenerating: false,
    error: null,
    retryStrategy: null,
    mode: 'generate',
    refineContext: null,
    researchMode: 'off',
    researchWeb: false,
    researchUploadedDocs: false,
    researchKnowledgeGraph: false,
  }

  const theme = {
    status: 'applied',
    requestId: 'theme-1',
    presentationId: 'deck-112',
    themeFingerprint: 'theme-a',
    error: null,
  }

  const sendElementCommand = async (action, args) => {
    commands.push({ at: now, action, args: clone(args) })
    if (failActions[action]) return { success: false, error: failActions[action] }
    if (action === 'getElementGeometry') {
      return deckStore.getGeometryPayload(args.elementId)
    }
    if (action === 'getSlideGenerationContext') {
      return { success: true, slide_index: args.slideIndex, elements: [] }
    }
    if (action === 'setElementGenerationState') {
      return { success: true, elementId: args.elementId }
    }
    if (action === 'insertImage') {
      const assigned = deckStore.insertImage(args)
      layoutIds.push({ action, requested: args.elementId, idParam: args.id ?? null, assigned })
      return { success: true, elementId: assigned }
    }
    if (action === 'insertTextBox') {
      const assigned = deckStore.insertTextBox(args)
      layoutIds.push({ action, requested: args.elementId, idParam: args.id ?? null, assigned })
      return { success: true, elementId: assigned }
    }
    if (action === 'insertDiagram') {
      const assigned = deckStore.insertDiagram(args)
      layoutIds.push({ action, requested: args.elementId, idParam: args.id ?? null, assigned })
      return { success: true, elementId: assigned }
    }
    if (action === 'deleteElement') {
      return deckStore.deleteElement(args.elementId)
    }
    return { success: true, elementId: args.elementId }
  }

  let completedRefineContext = null
  const panelMethods = {
    setIsGenerating: v => { panel.isGenerating = v },
    setError: v => { panel.error = v; panel.retryStrategy = null },
    setRetryStrategy: v => { panel.retryStrategy = v },
    getSnapshot: () => ({ ...panel }),
    closePanel: () => { panel.isOpen = false },
    rememberDraftForElement: () => {},
    openPanelForElement: () => {},
    resumePanelForElement: () => {},
    openPanelForRefine: (_t, ctx) => { completedRefineContext = ctx },
    completeBlankReplacement: (_t, _old, ctx) => {
      panel.mode = 'refine'
      completedRefineContext = ctx
    },
    changeElementType: () => {},
  }

  const hookParams = {
    presentationId: 'deck-112',
    currentSlideIndex: slideIndex,
    researchCapabilities: {
      web: { available: true },
      uploaded_documents: { available: false },
      knowledge_graph: { available: false },
    },
    generationPanel: null,
    blankElements: {
      getElement: id => (blank && id === blank.elementId ? blank : undefined),
      updatePosition: (id, startCol, startRow, width, height) => {
        if (blank && id === blank.elementId) {
          blank.startCol = startCol
          blank.startRow = startRow
          blank.width = width
          blank.height = height
        }
      },
      updateGenerationMetadata: () => {},
      setStatus: (_id, status) => { if (blank) blank.status = status },
      removeElement: () => { if (blank) blank.status = 'removed' },
      addElement: () => {},
      trackElement: () => {},
    },
    textLabsSession: { ensureSession: async () => 'synthetic-session-112' },
    layoutServiceApis: {
      sendElementCommand,
      captureStudioElementGeneration: () => ({
        sendElementCommand,
        isCurrent: () => hookParams.presentationId === 'deck-112',
      }),
    },
    getThemeSyncSnapshot: () => theme,
    ensureThemeReady: async () => ({ ready: true, source: 'director', sync: theme }),
    toast: opts => toasts.push({ at: now, ...opts }),
  }

  let api
  function render() {
    refCursor = 0
    effectCursor = 0
    hookParams.generationPanel = { ...panel, ...panelMethods }
    api = useTextLabsGeneration(hookParams)
    while (pendingEffects.length) pendingEffects.shift()()
    return api
  }
  render()

  const buildRefineContext = useElementRefinement({
    slideContextByIndex: {},
    deckContext: null,
    sessionStoreName: null,
    sessionId: 'synthetic-session-112',
    currentSlideIndex: slideIndex,
  })

  async function advance(ms) {
    await flush()
    const target = now + ms
    while (true) {
      const next = [...allTimers.values()]
        .filter(t => t.at <= target)
        .sort((a, b) => a.at - b.at || a.id - b.id)[0]
      if (!next) break
      allTimers.delete(next.id)
      hookTimerIds.delete(next.id)
      now = next.at
      next.fn()
      await flush()
    }
    now = target
    await flush()
  }

  async function settle() {
    await flush()
    while (allTimers.size) {
      const [id, timer] = [...allTimers.entries()].sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0]
      now = timer.at
      allTimers.delete(id)
      hookTimerIds.delete(id)
      timer.fn()
      await flush()
    }
  }

  return {
    captionMod,
    geometryMod,
    timeoutMod,
    signedMod,
    buildRefineContext,
    store: deckStore,
    panel,
    blank,
    requests,
    mintCalls,
    commands,
    toasts,
    layoutIds,
    render,
    advance,
    settle,
    setReply: reply => { nextReply = reply },
    get api() { return api },
    get now() { return now },
    get hookTimerCount() { return hookTimerIds.size },
    get inlineReplacements() { return inlineReplacements },
    get completedRefineContext() { return completedRefineContext },
  }
}

function makeInfographicForm({
  prompt = PROMPT,
  operation = undefined,
  mode = 'v1',
  area = AREA,
  uiManualPosition = undefined,
} = {}) {
  return {
    componentType: 'INFOGRAPHIC',
    prompt,
    count: 1,
    layout: 'horizontal',
    advancedModified: false,
    z_index: 1000,
    presentationId: 'deck-112',
    useDeckTheme: false,
    infographicConfig: {
      mode,
      ...(operation ? { operation } : {}),
      start_col: area.start_col,
      start_row: area.start_row,
      width: area.width,
      height: area.height,
      grid_row: area.grid_row,
      grid_column: area.grid_column,
    },
    positionConfig: {
      start_col: area.start_col,
      start_row: area.start_row,
      position_width: area.width,
      position_height: area.height,
      auto_position: false,
    },
    ...(uiManualPosition ? { uiManualPosition: clone(uiManualPosition) } : {}),
  }
}

function makeImageForm({
  prompt = 'Clean editorial photograph of a solar farm at dawn',
  area = AREA,
  aspectRatio = '16:9',
  uiManualPosition = undefined,
} = {}) {
  return {
    componentType: 'IMAGE',
    prompt,
    count: 1,
    advancedModified: false,
    z_index: 1000,
    presentationId: 'deck-112',
    useDeckTheme: false,
    imageConfig: {
      operation: 'generate',
      style: 'photorealistic',
      aspect_ratio: aspectRatio,
      start_col: area.start_col,
      start_row: area.start_row,
      width: area.width,
      height: area.height,
      grid_row: area.grid_row,
      grid_column: area.grid_column,
    },
    positionConfig: {
      start_col: area.start_col,
      start_row: area.start_row,
      position_width: area.width,
      position_height: area.height,
      auto_position: false,
    },
    ...(uiManualPosition ? { uiManualPosition: clone(uiManualPosition) } : {}),
  }
}

const mutatingOf = commands => commands.filter(c => /^(insert|upsert|delete)/.test(c.action))

let checks = 0
async function check(name, fn) {
  await fn()
  checks += 1
}

// ===========================================================================
// 1. Compiled public build setting matrix (process.env + DefinePlugin inline)
// ===========================================================================
await check('public build setting NEXT_PUBLIC_INFOGRAPHIC_CAPTION_ROW_ENABLED is strictly "true" only (runtime & compiled inline)', () => {
  const helperSrc = readSource('lib/infographic-caption-row.ts')
  assert.equal(/^\s*import\s/m.test(helperSrc), false, 'helper must stay import-free')
  assert.match(
    helperSrc,
    /process\.env\.NEXT_PUBLIC_INFOGRAPHIC_CAPTION_ROW_ENABLED\s*===\s*'true'/,
    'static process.env.NEXT_PUBLIC_INFOGRAPHIC_CAPTION_ROW_ENABLED literal check for Next.js compile-time inlining',
  )
  const envExample = readSource('.env.example')
  assert.match(envExample, /^NEXT_PUBLIC_INFOGRAPHIC_CAPTION_ROW_ENABLED="false"$/m, '.env.example defaults switch off')

  const offValues = [undefined, '', 'false', '0', '1', 'TRUE', 'True', 'yes', 'on', ' true', 'true ']
  for (const inlinePublicEnv of [false, true]) {
    for (const val of offValues) {
      const rt = createStudioRuntime({ captionFlag: val, inlinePublicEnv })
      if (inlinePublicEnv) {
        assert.ok(rt.inlineReplacements >= 1, 'DefinePlugin inline must replace static env read in helper')
      }
      assert.equal(
        rt.captionMod.INFOGRAPHIC_CAPTION_ROW_ENABLED,
        false,
        `inline=${inlinePublicEnv} value=${String(val)} must evaluate OFF`,
      )
    }
    const onRt = createStudioRuntime({ captionFlag: 'true', inlinePublicEnv })
    if (inlinePublicEnv) assert.ok(onRt.inlineReplacements >= 1)
    assert.equal(onRt.captionMod.INFOGRAPHIC_CAPTION_ROW_ENABLED, true, `inline=${inlinePublicEnv} "true" must evaluate ON`)
  }
})

// ===========================================================================
// 2. captionApplied: 3-stage Creative infographic -> smaller bounds, linked
//    independent text box below with each label once, preserved on save & reopen
// ===========================================================================
await check('captionApplied: compiled switch ON inserts smaller image + linked caption text box below with 3 labels once, preserved after save and reopen', async () => {
  for (const variant of [
    { label: 'compiled-inline + image_data_url', inlinePublicEnv: true, useImageUrl: false },
    { label: 'runtime-env + image_url', inlinePublicEnv: false, useImageUrl: true },
  ]) {
    const rt = createStudioRuntime({ captionFlag: 'true', inlinePublicEnv: variant.inlinePublicEnv })
    const slide0Before = JSON.stringify(rt.store.slide(0))
    const slide1Before = JSON.stringify(rt.store.slide(1))

    rt.setReply(makeInfographicResponse({ captionRow: APPLIED_CAPTION_ROW, useImageUrl: variant.useImageUrl }))
    const promise = rt.api.handleGenerate(makeInfographicForm())
    await rt.settle()
    const outcome = await promise

    assert.equal(outcome.status, 'inserted', `${variant.label}: outcome inserted`)
    assert.equal(outcome.slideIndex, 2)
    assert.equal(outcome.elementIds.length, 2, `${variant.label}: image + caption IDs returned`)

    const mutating = mutatingOf(rt.commands)
    assert.deepEqual(
      mutating.map(c => c.action),
      ['insertImage', 'insertTextBox', 'deleteElement'],
      `${variant.label}: picture first, independent caption text box second, blank placeholder removed last`,
    )

    // Request asks for full area without adding new request fields.
    assert.equal(rt.requests.length, 1)
    assert.equal(rt.requests[0].body.infographic_config.grid_row, '4/13')
    assert.equal(rt.requests[0].body.infographic_config.grid_column, '2/18')
    assert.equal('caption_row' in rt.requests[0].body, false, 'no new request field sent')

    // Image uses smaller picture bounds inside area.
    const imgCmd = mutating[0].args
    const capCmd = mutating[1].args
    const delCmd = mutating[2].args
    assert.equal(delCmd.elementId, 'blank-1')
    assert.equal(imgCmd.gridRow, '5/10.6', 'image shrinks to caption_row.image_position')
    assert.equal(imgCmd.gridColumn, '2/18')
    assert.equal(imgCmd.positionWidth, 16)
    assert.equal(imgCmd.positionHeight, 5.6)
    assert.ok(imgCmd.positionHeight < AREA.height, 'picture bounds are strictly smaller than original area')
    assert.equal(imgCmd.componentType, 'INFOGRAPHIC')
    assert.equal(imgCmd.zIndex, 1000)

    // Independent linked caption text box below image.
    assert.equal(capCmd.gridRow, '10.8/11.8', 'caption box sits directly under image')
    assert.equal(capCmd.gridColumn, '2/18', 'caption box aligns horizontally with image')
    assert.equal(capCmd.positionWidth, 16)
    assert.equal(capCmd.positionHeight, 1)
    assert.equal(capCmd.componentType, 'TEXT_BOX')
    assert.equal(capCmd.semanticRole, 'BODY_TEXT')
    assert.equal(capCmd.zIndex, imgCmd.zIndex + 1)
    assert.equal(capCmd.draggable, true)
    assert.equal(capCmd.resizable, true)
    assert.equal(capCmd.skipAutoSize, true)
    assert.deepEqual(capCmd.style, { padding_top: 0, padding_right: 0, padding_bottom: 0, padding_left: 0 })
    assert.match(capCmd.elementId, /^text_box_/)
    assert.equal(capCmd.id, capCmd.elementId, 'Layout id matches proposed captionElementId')
    assert.notEqual(capCmd.id, outcome.elementIds[0], 'independent element identity from image')

    // Link & persisted summary on picture.
    const assignedImageId = outcome.elementIds[0]
    const assignedCaptionId = outcome.elementIds[1]
    assert.equal(assignedCaptionId, capCmd.id)
    assert.equal(imgCmd.captionElementId, assignedCaptionId)
    assert.equal(imgCmd.generationConfig.captionElementId, assignedCaptionId)
    assert.deepEqual(imgCmd.generationConfig.infographic.caption_row.area, AREA)
    assert.deepEqual(imgCmd.generationConfig.infographic.caption_row.labels, STAGE_LABELS)
    assert.equal('html' in imgCmd.generationConfig.infographic.caption_row, false)
    assert.equal('columns' in imgCmd.generationConfig.infographic.caption_row, false)

    // Each of the 3 stage labels appears strictly once beneath the image.
    const parsedBeforeSave = extractCaptionLabels(capCmd.content)
    assert.deepEqual(
      parsedBeforeSave.cells,
      [
        { stageIndex: 1, label: 'Pilot' },
        { stageIndex: 2, label: 'Regional rollout' },
        { stageIndex: 3, label: 'National launch' },
      ],
    )
    for (const label of STAGE_LABELS) {
      assert.equal(countOccurrences(parsedBeforeSave.plainText, label), 1, `label "${label}" appears strictly once`)
    }
    assert.equal(rt.toasts.at(-1).description, 'INFOGRAPHIC added to slide')

    // Save entire deck to JSON and reopen in a brand-new disconnected runtime.
    const savedJson = rt.store.saveJson()
    const reopenedStore = LocalDeckStore.reopenFromJson(savedJson)
    const reopenedRt = createStudioRuntime({
      captionFlag: 'true',
      inlinePublicEnv: variant.inlinePublicEnv,
      store: reopenedStore,
      blankBounds: null,
    })

    // Existing slides & generated slides untouched byte-for-byte across save & reopen.
    assert.equal(JSON.stringify(reopenedStore.slide(0)), slide0Before, 'existing slide untouched after save & reopen')
    assert.equal(JSON.stringify(reopenedStore.slide(1)), slide1Before, 'generated slide untouched after save & reopen')

    // Verify persisted elements on reopened target slide via real element-geometry parsers.
    const targetSlide = reopenedStore.slide(2)
    assert.equal(targetSlide.placeholders.length, 0, 'placeholder removed')
    assert.equal(targetSlide.images.length, 1, '1 Creative infographic image persisted')
    assert.equal(targetSlide.text_boxes.length, 4, '3 existing chrome text boxes + 1 new caption text box')

    const reopenedImageResp = reopenedStore.getGeometryPayload(assignedImageId)
    const reopenedCaptionResp = reopenedStore.getGeometryPayload(assignedCaptionId)
    const reopenedImageGeom = clone(reopenedRt.geometryMod.parseGetElementGeometryResponse(reopenedImageResp, assignedImageId))
    const reopenedCaptionGeom = clone(reopenedRt.geometryMod.parseGetElementGeometryResponse(reopenedCaptionResp, assignedCaptionId))
    const reopenedImageMeta = clone(reopenedRt.geometryMod.parseElementGenerationMetadata(reopenedImageResp))

    assert.deepEqual(reopenedImageGeom, { startCol: 2, startRow: 5, width: 16, height: 5.6 }, 'reopened image keeps smaller bounds')
    assert.deepEqual(reopenedCaptionGeom, { startCol: 2, startRow: 10.8, width: 16, height: 1 }, 'reopened caption keeps bounds below image')
    assert.ok(
      reopenedCaptionGeom.startRow >= reopenedImageGeom.startRow + reopenedImageGeom.height,
      'reopened caption sits strictly below reopened image',
    )
    assert.equal(reopenedCaptionGeom.startCol, reopenedImageGeom.startCol)
    assert.equal(reopenedCaptionGeom.width, reopenedImageGeom.width)
    assert.equal(reopenedImageMeta.generationConfig.captionElementId, assignedCaptionId, 'reopened picture retains caption link')
    assert.deepEqual(reopenedImageMeta.generationConfig.infographic.caption_row.labels, STAGE_LABELS)
    assert.deepEqual(reopenedImageMeta.generationConfig.infographic.caption_row.area, AREA)

    const reopenedCaptionRecord = targetSlide.text_boxes.find(tb => tb.id === assignedCaptionId)
    assert.ok(reopenedCaptionRecord, 'reopened caption text box exists independently')
    const parsedAfterReopen = extractCaptionLabels(reopenedCaptionRecord.content)
    assert.deepEqual(parsedAfterReopen.cells.map(c => c.label), STAGE_LABELS, 'stage labels preserved verbatim after save & reopen')
    for (const label of STAGE_LABELS) {
      assert.equal(countOccurrences(parsedAfterReopen.plainText, label), 1, `reopened label "${label}" still appears strictly once`)
    }
    assert.ok(
      parsedAfterReopen.plainText.indexOf('Pilot') < parsedAfterReopen.plainText.indexOf('Regional rollout')
      && parsedAfterReopen.plainText.indexOf('Regional rollout') < parsedAfterReopen.plainText.indexOf('National launch'),
      'stage labels preserve left-to-right order',
    )

    // Post-reopen edit & variation using real useElementRefinement handoff.
    const refineCtx = reopenedRt.buildRefineContext({
      elementId: assignedImageId,
      elementType: 'image',
      slideIndex: 2,
      gridPosition: { gridRow: '5/10.6', gridColumn: '2/18' },
      generationConfig: reopenedImageMeta.generationConfig,
      zIndex: 1000,
    }, 'INFOGRAPHIC')

    // 2a. Edit after reopen: replaces only the image in 5/10.6, keeps caption box & carries link forward.
    reopenedRt.panel.mode = 'refine'
    reopenedRt.panel.blankElementId = null
    reopenedRt.panel.editElementId = assignedImageId
    reopenedRt.panel.refineContext = refineCtx
    reopenedRt.render()
    reopenedRt.setReply(makeInfographicResponse({ captionRow: null, area: IMAGE_POSITION }))
    const editPromise = reopenedRt.api.handleGenerate(makeInfographicForm({ operation: 'edit', area: IMAGE_POSITION }))
    await reopenedRt.settle()
    const editOutcome = await editPromise
    assert.equal(editOutcome.status, 'inserted')
    const editMutating = mutatingOf(reopenedRt.commands)
    assert.deepEqual(editMutating.map(c => c.action), ['insertImage', 'deleteElement'], 'edit keeps caption row untouched')
    assert.equal(editMutating[0].args.captionElementId, assignedCaptionId, 'edited image carries link to existing caption box')
    assert.equal(editMutating[1].args.elementId, assignedImageId)
    assert.ok(reopenedStore.findElement(assignedCaptionId), 'caption box survives edit')

    // 2b. Variation after reopen: asks Text Labs for ORIGINAL 4/13 area and swaps BOTH image and caption box.
    const editedImageId = editOutcome.elementIds[0]
    const editedMeta = reopenedRt.geometryMod.parseElementGenerationMetadata(reopenedStore.getGeometryPayload(editedImageId))
    const varCtx = reopenedRt.buildRefineContext({
      elementId: editedImageId,
      elementType: 'image',
      slideIndex: 2,
      gridPosition: { gridRow: '5/10.6', gridColumn: '2/18' },
      generationConfig: editedMeta.generationConfig,
      zIndex: 1000,
    }, 'INFOGRAPHIC')
    reopenedRt.panel.editElementId = editedImageId
    reopenedRt.panel.refineContext = varCtx
    reopenedRt.render()
    const commandsBeforeVar = reopenedRt.commands.length
    reopenedRt.setReply(makeInfographicResponse({ captionRow: APPLIED_CAPTION_ROW }))
    const varPromise = reopenedRt.api.handleGenerate(makeInfographicForm({ operation: 'variation', area: IMAGE_POSITION }))
    await reopenedRt.settle()
    const varOutcome = await varPromise
    assert.equal(varOutcome.status, 'inserted')
    assert.equal(reopenedRt.requests.at(-1).body.infographic_config.grid_row, '4/13', 'variation requests ORIGINAL 4/13 area, not shrunk 5/10.6')
    assert.equal(reopenedRt.requests.at(-1).body.infographic_config.grid_column, '2/18')
    const varMutating = mutatingOf(reopenedRt.commands.slice(commandsBeforeVar))
    assert.deepEqual(varMutating.map(c => c.action), ['insertImage', 'insertTextBox', 'deleteElement', 'deleteElement'])
    assert.deepEqual(
      varMutating.filter(c => c.action === 'deleteElement').map(c => c.args.elementId),
      [editedImageId, assignedCaptionId],
      'variation removes both previous image and previous caption box',
    )
    assert.equal(reopenedStore.findElement(assignedCaptionId), null, 'previous caption box deleted on variation')
    assert.ok(reopenedStore.findElement(varOutcome.elementIds[1]), 'new caption box persisted on variation')

    // 2c. Way-back check: reopening the saved slide on a prior build (switch OFF / missing) keeps saved labels intact.
    const rollbackStore = LocalDeckStore.reopenFromJson(savedJson)
    const rollbackRt = createStudioRuntime({
      captionFlag: undefined,
      inlinePublicEnv: variant.inlinePublicEnv,
      store: rollbackStore,
      blankBounds: null,
    })
    const rollbackCaption = rollbackStore.slide(2).text_boxes.find(tb => tb.id === assignedCaptionId)
    assert.ok(rollbackCaption, 'way-back build preserves saved independent caption text box')
    assert.deepEqual(extractCaptionLabels(rollbackCaption.content).cells.map(c => c.label), STAGE_LABELS)
    // Editing the image under switch OFF does not delete the saved caption box.
    const rollbackImgMeta = clone(rollbackRt.geometryMod.parseElementGenerationMetadata(rollbackStore.getGeometryPayload(assignedImageId)))
    rollbackRt.panel.mode = 'refine'
    rollbackRt.panel.blankElementId = null
    rollbackRt.panel.editElementId = assignedImageId
    rollbackRt.panel.refineContext = rollbackRt.buildRefineContext({
      elementId: assignedImageId,
      elementType: 'image',
      slideIndex: 2,
      gridPosition: { gridRow: '5/10.6', gridColumn: '2/18' },
      generationConfig: rollbackImgMeta.generationConfig,
      zIndex: 1000,
    }, 'INFOGRAPHIC')
    rollbackRt.render()
    rollbackRt.setReply(makeInfographicResponse({ captionRow: null, area: IMAGE_POSITION }))
    const rbEditP = rollbackRt.api.handleGenerate(makeInfographicForm({ operation: 'edit', area: IMAGE_POSITION }))
    await rollbackRt.settle()
    await rbEditP
    assert.ok(rollbackStore.findElement(assignedCaptionId), 'way-back build never deletes saved caption labels')
  }
})

// ===========================================================================
// 3. captionSkipped: skipped caption_row inserts ONLY the image at full bounds
// ===========================================================================
await check('captionSkipped: inserts ONLY the image at full 4/13 bounds with zero extra caption box (plus incomplete fallback)', async () => {
  for (const caseSpec of [
    {
      name: 'recorded skipped plan (unsupported_geometry)',
      reply: makeInfographicResponse({ captionRow: SKIPPED_CAPTION_ROW, warnings: [SKIP_WARNING] }),
      expectedToastPattern: /Stage names were not added under the picture \(this picture is not a wide, left-to-right row of stages\)\./,
    },
    {
      name: 'incomplete applied payload degrades safely to skipped',
      reply: makeInfographicResponse({ captionRow: { ...APPLIED_CAPTION_ROW, caption_position: { ...CAPTION_POSITION, start_row: 12.5 } } }),
      expectedToastPattern: /Stage names were not added under the picture \(the stage-name row in the response was incomplete\)\./,
    },
  ]) {
    const rt = createStudioRuntime({ captionFlag: 'true', inlinePublicEnv: true })
    rt.setReply(caseSpec.reply)
    const promise = rt.api.handleGenerate(makeInfographicForm())
    await rt.settle()
    const outcome = await promise

    assert.equal(outcome.status, 'inserted', caseSpec.name)
    assert.equal(outcome.elementIds.length, 1, `${caseSpec.name}: only 1 element inserted`)

    const mutating = mutatingOf(rt.commands)
    assert.deepEqual(mutating.map(c => c.action), ['insertImage', 'deleteElement'], `${caseSpec.name}: zero insertTextBox`)
    assert.equal(mutating[0].args.gridRow, '4/13', `${caseSpec.name}: full picture bounds preserved`)
    assert.equal(mutating[0].args.gridColumn, '2/18')
    assert.equal(mutating[0].args.positionWidth, 16)
    assert.equal(mutating[0].args.positionHeight, 9)
    assert.equal('captionElementId' in mutating[0].args, false)
    assert.equal(JSON.stringify(mutating[0].args.generationConfig).includes('captionElementId'), false)
    assert.match(rt.toasts.at(-1).description, caseSpec.expectedToastPattern)

    // Save & reopen confirms only the full-bounds image and zero added caption text box.
    const reopened = LocalDeckStore.reopenFromJson(rt.store.saveJson())
    const slide = reopened.slide(2)
    assert.equal(slide.images.length, 1)
    assert.equal(slide.text_boxes.length, 3, 'zero extra caption text box on slide')
    assert.deepEqual(slide.images[0].position, { grid_row: '4/13', grid_column: '2/18' })
    assert.equal(slide.images[0].caption_element_id, null)
  }
})

// ===========================================================================
// 4. Normal image response (no caption_row) & Structured V2 unchanged
// ===========================================================================
await check('normal image responses (Creative without caption_row, standard IMAGE, Structured V2) stay unchanged with switch ON vs OFF', async () => {
  // 4a. Creative infographic without caption_row
  const creativeOff = createStudioRuntime({ captionFlag: undefined })
  creativeOff.setReply(makeInfographicResponse({ captionRow: null }))
  const cOffP = creativeOff.api.handleGenerate(makeInfographicForm())
  await creativeOff.settle()
  const cOffOut = await cOffP

  const creativeOn = createStudioRuntime({ captionFlag: 'true', inlinePublicEnv: true })
  creativeOn.setReply(makeInfographicResponse({ captionRow: null }))
  const cOnP = creativeOn.api.handleGenerate(makeInfographicForm())
  await creativeOn.settle()
  const cOnOut = await cOnP

  assert.equal(cOnOut.status, 'inserted')
  assert.deepEqual(mutatingOf(creativeOn.commands).map(c => c.action), ['insertImage', 'deleteElement'])
  assert.equal(mutatingOf(creativeOn.commands)[0].args.gridRow, '4/13')
  assert.equal(sha256(creativeOn.requests[0].rawBody), sha256(creativeOff.requests[0].rawBody), 'Creative without caption_row: request byte-identical')
  assert.equal(sha256(creativeOn.commands), sha256(creativeOff.commands), 'Creative without caption_row: Layout commands byte-identical')
  assert.equal(creativeOn.store.saveJson(), creativeOff.store.saveJson(), 'Creative without caption_row: saved deck byte-identical')

  // 4b. Normal IMAGE response (no caption_row, AND defensive test with stray caption_row on componentType IMAGE)
  for (const stray of [null, APPLIED_CAPTION_ROW]) {
    const imgOff = createStudioRuntime({ captionFlag: undefined, componentType: 'IMAGE' })
    imgOff.setReply(makeNormalImageResponse({ captionRow: stray }))
    const iOffP = imgOff.api.handleGenerate(makeImageForm())
    await imgOff.settle()
    await iOffP

    const imgOn = createStudioRuntime({ captionFlag: 'true', inlinePublicEnv: true, componentType: 'IMAGE' })
    imgOn.setReply(makeNormalImageResponse({ captionRow: stray }))
    const iOnP = imgOn.api.handleGenerate(makeImageForm())
    await imgOn.settle()
    const iOnOut = await iOnP

    assert.equal(iOnOut.status, 'inserted')
    assert.deepEqual(mutatingOf(imgOn.commands).map(c => c.action), ['insertImage', 'deleteElement'])
    assert.equal(mutatingOf(imgOn.commands)[0].args.gridRow, '4/13')
    assert.equal('captionElementId' in mutatingOf(imgOn.commands)[0].args, false)
    assert.equal(sha256(imgOn.commands), sha256(imgOff.commands), `IMAGE (stray=${Boolean(stray)}): identical ON vs OFF`)
    assert.equal(imgOn.store.saveJson(), imgOff.store.saveJson())
  }

  // 4c. Structured V2 infographic never inserts a caption text box even if caption_row appears
  const v2Off = createStudioRuntime({ captionFlag: undefined })
  v2Off.setReply(makeInfographicResponse({ captionRow: APPLIED_CAPTION_ROW, mode: 'v2' }))
  const v2OffP = v2Off.api.handleGenerate(makeInfographicForm({ mode: 'v2' }))
  await v2Off.settle()
  await v2OffP

  const v2On = createStudioRuntime({ captionFlag: 'true', inlinePublicEnv: true })
  v2On.setReply(makeInfographicResponse({ captionRow: APPLIED_CAPTION_ROW, mode: 'v2' }))
  const v2OnP = v2On.api.handleGenerate(makeInfographicForm({ mode: 'v2' }))
  await v2On.settle()
  await v2OnP

  assert.deepEqual(mutatingOf(v2On.commands).map(c => c.action), ['insertDiagram', 'deleteElement'])
  assert.equal(sha256(v2On.commands), sha256(v2Off.commands), 'Structured V2 identical ON vs OFF')
})

// ===========================================================================
// 5. Switch OFF/missing preserves baseline even when caption_row is returned
// ===========================================================================
await check('switch OFF/missing/non-"true" preserves baseline (only image inserted even when caption_row is returned)', async () => {
  const baseline = createStudioRuntime({ captionFlag: undefined })
  baseline.setReply(makeInfographicResponse({ captionRow: APPLIED_CAPTION_ROW }))
  const bP = baseline.api.handleGenerate(makeInfographicForm())
  await baseline.settle()
  const bOut = await bP

  assert.equal(bOut.status, 'inserted')
  assert.equal(bOut.elementIds.length, 1)
  assert.deepEqual(mutatingOf(baseline.commands).map(c => c.action), ['insertImage', 'deleteElement'])
  assert.equal(mutatingOf(baseline.commands)[0].args.gridRow, '4/13', 'switch OFF ignores image_position and keeps full area')
  assert.equal(mutatingOf(baseline.commands)[0].args.gridColumn, '2/18')
  assert.equal('captionElementId' in mutatingOf(baseline.commands)[0].args, false)
  assert.equal(JSON.stringify(mutatingOf(baseline.commands)[0].args.generationConfig).includes('captionElementId'), false)
  assert.equal(baseline.toasts.at(-1).description, 'INFOGRAPHIC added to slide')

  const baseDigest = sha256({
    req: baseline.requests[0].rawBody,
    cmds: baseline.commands,
    toasts: baseline.toasts,
    saved: baseline.store.saveJson(),
  })

  for (const [spelling, inline] of [
    ['false', false],
    ['false', true],
    ['', false],
    ['0', false],
    ['1', false],
    ['1', true],
    ['TRUE', false],
    ['yes', false],
    [' true', false],
    [undefined, true],
  ]) {
    const rt = createStudioRuntime({ captionFlag: spelling, inlinePublicEnv: inline })
    rt.setReply(makeInfographicResponse({ captionRow: APPLIED_CAPTION_ROW }))
    const p = rt.api.handleGenerate(makeInfographicForm())
    await rt.settle()
    await p
    const d = sha256({
      req: rt.requests[0].rawBody,
      cmds: rt.commands,
      toasts: rt.toasts,
      saved: rt.store.saveJson(),
    })
    assert.equal(d, baseDigest, `flag=${String(spelling)} inline=${inline} must be byte-identical to missing baseline`)
  }

  // Skipped caption_row with switch OFF also stays silent and baseline.
  const skippedOff = createStudioRuntime({ captionFlag: undefined })
  skippedOff.setReply(makeInfographicResponse({ captionRow: SKIPPED_CAPTION_ROW, warnings: [SKIP_WARNING] }))
  const sOffP = skippedOff.api.handleGenerate(makeInfographicForm())
  await skippedOff.settle()
  await sOffP
  assert.deepEqual(mutatingOf(skippedOff.commands).map(c => c.action), ['insertImage', 'deleteElement'])
  assert.equal(skippedOff.toasts.at(-1).description, 'INFOGRAPHIC added to slide', 'switch OFF emits no caption skip notice')

  // Legacy Studio shell OFF ('false') also works identically for switch OFF and ON.
  const legacyOff = createStudioRuntime({ captionFlag: undefined, studio: 'false' })
  legacyOff.setReply(makeInfographicResponse({ captionRow: APPLIED_CAPTION_ROW }))
  const lOffP = legacyOff.api.handleGenerate(makeInfographicForm())
  await legacyOff.settle()
  await lOffP
  assert.deepEqual(mutatingOf(legacyOff.commands).map(c => c.action), ['insertImage', 'deleteElement'])

  const legacyOn = createStudioRuntime({ captionFlag: 'true', studio: 'false', inlinePublicEnv: true })
  legacyOn.setReply(makeInfographicResponse({ captionRow: APPLIED_CAPTION_ROW }))
  const lOnP = legacyOn.api.handleGenerate(makeInfographicForm())
  await legacyOn.settle()
  await lOnP
  assert.deepEqual(mutatingOf(legacyOn.commands).map(c => c.action), ['insertImage', 'insertTextBox', 'deleteElement'])
})

// ===========================================================================
// 6. Existing slides, generated slides, and model/service settings untouched
// ===========================================================================
await check('existing slides, generated slides, slide chrome, and model/service request settings stay untouched', async () => {
  const rt = createStudioRuntime({ captionFlag: 'true', inlinePublicEnv: true })
  const slide0Before = JSON.stringify(rt.store.slide(0))
  const slide1Before = JSON.stringify(rt.store.slide(1))
  const chromeBefore = JSON.stringify(rt.store.slide(2).text_boxes)

  rt.setReply(makeInfographicResponse({ captionRow: APPLIED_CAPTION_ROW }))
  const p = rt.api.handleGenerate(makeInfographicForm())
  await rt.settle()
  await p

  const reopened = LocalDeckStore.reopenFromJson(rt.store.saveJson())
  assert.equal(JSON.stringify(reopened.slide(0)), slide0Before, 'existing slide untouched')
  assert.equal(JSON.stringify(reopened.slide(1)), slide1Before, 'generated slide untouched')
  assert.equal(
    JSON.stringify(reopened.slide(2).text_boxes.slice(0, 3)),
    chromeBefore,
    'target slide title/subtitle/sources untouched',
  )

  // Compare model/service payload fields sent to Text Labs with switch ON vs OFF.
  const rtOff = createStudioRuntime({ captionFlag: undefined })
  rtOff.setReply(makeInfographicResponse({ captionRow: APPLIED_CAPTION_ROW }))
  const pOff = rtOff.api.handleGenerate(makeInfographicForm())
  await rtOff.settle()
  await pOff

  assert.equal(rt.requests[0].url, rtOff.requests[0].url, 'same Text Labs endpoint URL')
  assert.equal(rt.requests[0].rawBody, rtOff.requests[0].rawBody, 'identical Text Labs request bytes (model/service settings untouched)')
})

// ===========================================================================
// 7. Piece 111 manual geometry coexistence (both switches ON)
// ===========================================================================
await check('Piece 111 manual geometry stays intact alongside caption-row switch ON (applied, skipped, IMAGE ratio, variation override, invalid bounds)', async () => {
  const manualArea = { grid_row: '3/13', grid_column: '3/23', start_col: 3, start_row: 3, width: 20, height: 10 }
  const manualImgPos = { grid_row: '4/9.6', grid_column: '3/23', start_col: 3, start_row: 4, width: 20, height: 5.6 }
  const manualCapPos = { grid_row: '9.8/10.8', grid_column: '3/23', start_col: 3, start_row: 9.8, width: 20, height: 1 }
  const uiManual = { start_col: 3, start_row: 3, position_width: 20, position_height: 10, auto_position: false }

  // 7a. Manual area + captionApplied: request asks for manual 3/13, 3/23; uiManualPosition stripped; pair lands inside manual area.
  const appliedManual = createStudioRuntime({
    captionFlag: 'true',
    inlinePublicEnv: true,
    manualGeometryFlag: 'true',
  })
  appliedManual.setReply(makeInfographicResponse({
    area: manualArea,
    captionRow: {
      ...APPLIED_CAPTION_ROW,
      area: manualArea,
      image_position: manualImgPos,
      caption_position: manualCapPos,
    },
  }))
  const amP = appliedManual.api.handleGenerate(makeInfographicForm({ uiManualPosition: uiManual }))
  await appliedManual.settle()
  const amOut = await amP
  assert.equal(amOut.status, 'inserted')
  assert.equal(appliedManual.requests[0].rawBody.includes('uiManualPosition'), false, 'private uiManualPosition never sent')
  assert.equal(appliedManual.requests[0].body.infographic_config.grid_row, '3/13', 'manual geometry area sent to Text Labs')
  assert.equal(appliedManual.requests[0].body.infographic_config.grid_column, '3/23')
  const amMut = mutatingOf(appliedManual.commands)
  assert.deepEqual(amMut.map(c => c.action), ['insertImage', 'insertTextBox', 'deleteElement'])
  assert.equal(amMut[0].args.gridRow, '4/9.6')
  assert.equal(amMut[0].args.gridColumn, '3/23')
  assert.equal(amMut[1].args.gridRow, '9.8/10.8')
  assert.equal(amMut[1].args.gridColumn, '3/23')
  assert.deepEqual(amMut[0].args.generationConfig.infographic.caption_row.area, manualArea)

  // 7b. Manual area + captionSkipped: image keeps explicit 111 manual 3/13, 3/23 bounds (NOT old blank 4/13, 2/18).
  const skippedManual = createStudioRuntime({
    captionFlag: 'true',
    inlinePublicEnv: true,
    manualGeometryFlag: 'true',
  })
  skippedManual.setReply(makeInfographicResponse({ area: AREA, captionRow: SKIPPED_CAPTION_ROW, warnings: [SKIP_WARNING] }))
  const smP = skippedManual.api.handleGenerate(makeInfographicForm({ uiManualPosition: uiManual }))
  await skippedManual.settle()
  const smOut = await smP
  assert.equal(smOut.status, 'inserted')
  const smMut = mutatingOf(skippedManual.commands)
  assert.deepEqual(smMut.map(c => c.action), ['insertImage', 'deleteElement'])
  assert.equal(smMut[0].args.gridRow, '3/13', 'skipped caption row preserves 111 manual height/row')
  assert.equal(smMut[0].args.gridColumn, '3/23', 'skipped caption row preserves 111 manual width/col')

  // 7c. Standard IMAGE 16:9 ratio preset + manual geometry over 4:3 blank stays untouched with caption-row ON.
  const imgManual = createStudioRuntime({
    captionFlag: 'true',
    inlinePublicEnv: true,
    manualGeometryFlag: 'true',
    componentType: 'IMAGE',
    blankBounds: { startCol: 2, startRow: 4, width: 12, height: 9 },
  })
  imgManual.setReply(makeNormalImageResponse({ area: { grid_row: '4/13', grid_column: '2/14', start_col: 2, start_row: 4, width: 12, height: 9 } }))
  const imP = imgManual.api.handleGenerate(makeImageForm({
    aspectRatio: '16:9',
    uiManualPosition: { start_col: 5, start_row: 4, position_width: 24, position_height: 14, auto_position: false },
  }))
  await imgManual.settle()
  const imOut = await imP
  assert.equal(imOut.status, 'inserted')
  assert.equal(imgManual.requests[0].body.image_config.aspect_ratio, '16:9', '111 selected ratio preserved verbatim')
  assert.equal(mutatingOf(imgManual.commands)[0].args.gridRow, '4/18')
  assert.equal(mutatingOf(imgManual.commands)[0].args.gridColumn, '5/29')

  // 7d. Out-of-grid manual geometry still aborts synchronously with zero network/layout work.
  const badManual = createStudioRuntime({
    captionFlag: 'true',
    inlinePublicEnv: true,
    manualGeometryFlag: 'true',
  })
  const badOut = await badManual.api.handleGenerate(makeInfographicForm({
    uiManualPosition: { start_col: 30, start_row: 4, position_width: 10, position_height: 9, auto_position: false },
  }))
  assert.equal(badOut.status, 'failed')
  assert.equal(badManual.requests.length, 0, 'invalid manual bounds make zero network calls')
  assert.equal(badManual.commands.length, 0, 'invalid manual bounds make zero layout calls')

  // 7e. Variation of a captioned pair with explicit Piece 111 manual geometry override sends the new manual area.
  const varManualStore = LocalDeckStore.reopenFromJson(appliedManual.store.saveJson())
  const oldImgId = amOut.elementIds[0]
  const oldCapId = amOut.elementIds[1]
  const varManualRt = createStudioRuntime({
    captionFlag: 'true',
    inlinePublicEnv: true,
    manualGeometryFlag: 'true',
    store: varManualStore,
    blankBounds: null,
  })
  const overrideArea = { grid_row: '2/14', grid_column: '4/28', start_col: 4, start_row: 2, width: 24, height: 12 }
  const overrideImgPos = { grid_row: '3/10.6', grid_column: '4/28', start_col: 4, start_row: 3, width: 24, height: 7.6 }
  const overrideCapPos = { grid_row: '10.8/11.8', grid_column: '4/28', start_col: 4, start_row: 10.8, width: 24, height: 1 }
  const oldMeta = clone(varManualRt.geometryMod.parseElementGenerationMetadata(varManualStore.getGeometryPayload(oldImgId)))
  varManualRt.panel.mode = 'refine'
  varManualRt.panel.blankElementId = null
  varManualRt.panel.editElementId = oldImgId
  varManualRt.panel.refineContext = varManualRt.buildRefineContext({
    elementId: oldImgId,
    elementType: 'image',
    slideIndex: 2,
    gridPosition: { gridRow: '4/9.6', gridColumn: '3/23' },
    generationConfig: oldMeta.generationConfig,
    zIndex: 1000,
  }, 'INFOGRAPHIC')
  varManualRt.render()
  varManualRt.setReply(makeInfographicResponse({
    area: overrideArea,
    captionRow: {
      ...APPLIED_CAPTION_ROW,
      area: overrideArea,
      image_position: overrideImgPos,
      caption_position: overrideCapPos,
    },
  }))
  const vmP = varManualRt.api.handleGenerate(makeInfographicForm({
    operation: 'variation',
    area: manualImgPos,
    uiManualPosition: { start_col: 4, start_row: 2, position_width: 24, position_height: 12, auto_position: false },
  }))
  await varManualRt.settle()
  const vmOut = await vmP
  assert.equal(vmOut.status, 'inserted')
  assert.equal(varManualRt.requests[0].body.infographic_config.grid_row, '2/14', 'explicit manual variation area overrides persisted caption area')
  assert.equal(varManualRt.requests[0].body.infographic_config.grid_column, '4/28')
  const vmMut = mutatingOf(varManualRt.commands)
  assert.deepEqual(vmMut.map(c => c.action), ['insertImage', 'insertTextBox', 'deleteElement', 'deleteElement'])
  assert.deepEqual(vmMut.filter(c => c.action === 'deleteElement').map(c => c.args.elementId), [oldImgId, oldCapId])
  assert.equal(vmMut[0].args.gridRow, '3/10.6')
  assert.equal(vmMut[1].args.gridRow, '10.8/11.8')
})

// ===========================================================================
// 8. Piece 070 wait/timeout & signed-request behavior untouched with 112 ON
// ===========================================================================
await check('Piece 070 wait budgets, Still waiting, and signed requests remain intact with caption-row switch ON', async () => {
  // 8a. Slow 45s Creative infographic with WAIT_90=true, TEXTBOX=true, SIGNED_REQUESTS=true, CAPTION_ROW=true.
  const slowCreative = createStudioRuntime({
    captionFlag: 'true',
    inlinePublicEnv: true,
    wait90Flag: 'true',
    textboxTimeoutFlag: 'true',
    signedRequestsFlag: 'true',
    responseDelayMs: 45_000,
  })
  assert.equal(slowCreative.timeoutMod.resolveElementGenerationTimeoutMs('INFOGRAPHIC', 'off'), 300_000)
  assert.equal(slowCreative.timeoutMod.resolveElementGenerationTimeoutMs('IMAGE', 'off'), 90_000)
  assert.equal(slowCreative.timeoutMod.resolveElementGenerationTimeoutMs('TEXT_BOX', 'off'), 180_000)

  slowCreative.setReply(makeInfographicResponse({ captionRow: APPLIED_CAPTION_ROW }))
  const slowPromise = slowCreative.api.handleGenerate(makeInfographicForm())

  await slowCreative.advance(29_999)
  assert.equal(slowCreative.toasts.length, 0, 'no Still waiting before 30s')

  await slowCreative.advance(1)
  assert.equal(slowCreative.now, 30_000)
  assert.equal(slowCreative.toasts.length, 1, '070 Still waiting fires at 30s')
  assert.equal(slowCreative.toasts[0].title, 'Still waiting')
  assert.equal(slowCreative.mintCalls.length, 1, 'signed request token minted')
  assert.equal(
    slowCreative.requests[0].headers[slowCreative.signedMod.TL_IDENTITY_HEADER],
    'signed-token-1',
    'signed X-MR-Identity-Token attached on Text Labs call',
  )

  await slowCreative.advance(15_000)
  const slowOutcome = await slowPromise
  assert.equal(slowOutcome.status, 'inserted')
  assert.equal(slowOutcome.elementIds.length, 2, 'both image and caption box inserted after 45s wait')
  assert.equal(slowCreative.hookTimerCount, 0, 'all 070 wait timers cleared on settlement')
  assert.deepEqual(mutatingOf(slowCreative.commands).map(c => c.action), ['insertImage', 'insertTextBox', 'deleteElement'])

  // 8b. Stalled IMAGE with WAIT_90=true & CAPTION_ROW=true still aborts at 90s with exact 070 message.
  const stalledImg = createStudioRuntime({
    captionFlag: 'true',
    inlinePublicEnv: true,
    wait90Flag: 'true',
    signedRequestsFlag: 'true',
    componentType: 'IMAGE',
    stalled: true,
  })
  const stImgP = stalledImg.api.handleGenerate(makeImageForm())
  await stalledImg.advance(30_000)
  assert.equal(stalledImg.toasts[0].title, 'Still waiting')
  await stalledImg.advance(60_000)
  const stImgOut = await stImgP
  assert.equal(stImgOut.status, 'failed')
  assert.equal(stalledImg.now, 90_000)
  assert.equal(stalledImg.panel.error, 'We stopped waiting. Check the slide before trying again.')
  assert.equal(stalledImg.requests.length, 1, 'zero auto-retry')
  assert.equal(stalledImg.hookTimerCount, 0)

  // 8c. Stalled signed-token mint with WAIT_90=true & CAPTION_ROW=true still respects repaired 070 90s bound.
  const stalledMintRt = createStudioRuntime({
    captionFlag: 'true',
    inlinePublicEnv: true,
    wait90Flag: 'true',
    signedRequestsFlag: 'true',
    componentType: 'IMAGE',
    stalledMint: true,
  })
  const stMintP = stalledMintRt.api.handleGenerate(makeImageForm())
  await stalledMintRt.advance(90_000)
  const stMintOut = await stMintP
  assert.equal(stMintOut.status, 'failed')
  assert.equal(stalledMintRt.mintCalls.length, 1)
  assert.equal(stalledMintRt.requests.length, 0, 'aborted before sending unsigned request')
  assert.equal(stalledMintRt.panel.error, 'We stopped waiting. Check the slide before trying again.')
  assert.equal(stalledMintRt.hookTimerCount, 0)
})

// ===========================================================================
// 9. Failure isolation & unknown version safety (switch ON)
// ===========================================================================
await check('failure isolation (caption fail keeps image, image fail inserts nothing, unknown caption_row version ignored)', async () => {
  const capFail = createStudioRuntime({
    captionFlag: 'true',
    inlinePublicEnv: true,
    failActions: { insertTextBox: 'layout refused' },
  })
  capFail.setReply(makeInfographicResponse({ captionRow: APPLIED_CAPTION_ROW }))
  const cfP = capFail.api.handleGenerate(makeInfographicForm())
  await capFail.settle()
  const cfOut = await cfP
  assert.equal(cfOut.status, 'inserted')
  assert.equal(cfOut.elementIds.length, 1, 'picture stays even if caption box fails')
  assert.match(capFail.toasts.at(-1).description, /The stage-name row could not be added under the picture: insertTextBox failed: layout refused/)

  const imgFail = createStudioRuntime({
    captionFlag: 'true',
    inlinePublicEnv: true,
    failActions: { insertImage: 'viewer busy' },
  })
  imgFail.setReply(makeInfographicResponse({ captionRow: APPLIED_CAPTION_ROW }))
  const ifP = imgFail.api.handleGenerate(makeInfographicForm())
  await imgFail.settle()
  const ifOut = await ifP
  assert.equal(ifOut.status, 'failed')
  assert.deepEqual(mutatingOf(imgFail.commands).map(c => c.action), ['insertImage'], 'no caption inserted when image insert fails')
  assert.equal(imgFail.blank.status, 'blank', 'placeholder preserved on image failure')

  const futureVer = createStudioRuntime({ captionFlag: 'true', inlinePublicEnv: true })
  futureVer.setReply(makeInfographicResponse({ captionRow: { ...APPLIED_CAPTION_ROW, version: 2 } }))
  const fvP = futureVer.api.handleGenerate(makeInfographicForm())
  await futureVer.settle()
  const fvOut = await fvP
  assert.equal(fvOut.status, 'inserted')
  assert.deepEqual(mutatingOf(futureVer.commands).map(c => c.action), ['insertImage', 'deleteElement'])
  assert.equal(mutatingOf(futureVer.commands)[0].args.gridRow, '4/13')
})

// ===========================================================================
// 10. Negative-control mutants (prove harness catches broken switch gating)
// ===========================================================================
await check('negative-control mutants prove harness catches always-off and always-on switch regressions', async () => {
  // Mutant A: force switch always OFF -> must fail to insert caption box when flag='true'
  const alwaysOff = createStudioRuntime({
    captionFlag: 'true',
    sourceMutator: (code, file) => (
      file === 'lib/infographic-caption-row.ts'
        ? code.replace(/process\.env\.NEXT_PUBLIC_INFOGRAPHIC_CAPTION_ROW_ENABLED === 'true'/, 'false')
        : code
    ),
  })
  alwaysOff.setReply(makeInfographicResponse({ captionRow: APPLIED_CAPTION_ROW }))
  const aoP = alwaysOff.api.handleGenerate(makeInfographicForm())
  await alwaysOff.settle()
  await aoP
  assert.notDeepEqual(
    mutatingOf(alwaysOff.commands).map(c => c.action),
    ['insertImage', 'insertTextBox', 'deleteElement'],
    'mutant A (always-off) is caught',
  )

  // Mutant B: force switch always ON -> must fail baseline check when flag is missing
  const alwaysOn = createStudioRuntime({
    captionFlag: undefined,
    sourceMutator: (code, file) => (
      file === 'lib/infographic-caption-row.ts'
        ? code.replace(/process\.env\.NEXT_PUBLIC_INFOGRAPHIC_CAPTION_ROW_ENABLED === 'true'/, 'true')
        : code
    ),
  })
  alwaysOn.setReply(makeInfographicResponse({ captionRow: APPLIED_CAPTION_ROW }))
  const anP = alwaysOn.api.handleGenerate(makeInfographicForm())
  await alwaysOn.settle()
  await anP
  assert.notDeepEqual(
    mutatingOf(alwaysOn.commands).map(c => c.action),
    ['insertImage', 'deleteElement'],
    'mutant B (always-on) is caught',
  )
})

assert.equal(blockedSockets, 0, 'zero external network attempts allowed')
console.log(`captionRow112: ${checks} checks passed (0 external sockets)`)
