import { createHash } from 'node:crypto'
import { lstat, readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'

const REVISION = /^[a-f0-9]{64}$/
const PATH = /^(?:[a-z0-9_-]+\/){1,6}[a-z0-9_-]+\.(?:webp|json|png)$/
const MAX_FILE = 2_097_152
const STAGED_INDEX = join(process.cwd(), 'scripts/avatar/F3/installed')
const STOCK_FILES = join(process.cwd(), 'public/companions/cast')
const APPROVED_STUDIO_UAT_HOST = 'deckster-xyz-uat.vercel.app'
const digestOf = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')
type Environment = Readonly<Record<string, string | undefined>>
const requiresHostedStatic = (env: Environment) => env.VERCEL === '1' || env.NODE_ENV === 'production'
const hasApprovedStudioHost = (env: Environment) => env.VERCEL_PROJECT_PRODUCTION_URL === APPROVED_STUDIO_UAT_HOST

export interface StockFile {
  digest: string
  bytes: number | null
}

export interface CastSettings {
  origin: string | null
  revision: string | null
  service: boolean
}

export function readCastSettings(env: Environment): CastSettings {
  const revision = env.NEXT_PUBLIC_STUDIO_AVATAR_CAST_REVISION
  const enabled = env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' &&
    env.NEXT_PUBLIC_STUDIO_VOICE_CALL === 'true' && env.NEXT_PUBLIC_STUDIO_AVATAR_CAST_ENABLED === 'true' &&
    typeof revision === 'string' && REVISION.test(revision)
  const origin = env.AVATAR_SPAWN_SERVICE_URL?.replace(/\/$/, '') ?? null
  const approved = origin === 'https://avatar-spawn-uat.up.railway.app' ? origin : null
  return {
    origin: approved,
    revision: enabled ? revision : null,
    service: enabled && Boolean(approved) && env.STUDIO_AVATAR_CAST_SERVICE_ENABLED === 'true' &&
      (!requiresHostedStatic(env) || hasApprovedStudioHost(env)),
  }
}

type CastFiles = ReadonlyMap<string, StockFile>
const indexes = new Map<string, Promise<CastFiles | null>>()

async function regularFile(path: string, ceiling: number): Promise<Buffer> {
  const stat = await lstat(path)
  if (!stat.isFile() || stat.nlink !== 1 || stat.size > ceiling || stat.size <= 0) throw new Error('Missing cast file.')
  return readFile(path)
}

async function installedCast(revision: string): Promise<CastFiles | null> {
  try {
    const installed = (await readdir(STAGED_INDEX, { withFileTypes: true }))
      .filter(entry => entry.isDirectory() && REVISION.test(entry.name)).map(entry => entry.name)
    if (installed.length > 2 || !installed.includes(revision)) return null
    if (requiresHostedStatic(process.env)) {
      const marker = JSON.parse((await regularFile(join(STAGED_INDEX, 'revisions.json'), 1024)).toString('utf8'))
      if (!marker || Object.keys(marker).sort().join(',') !== 'current,previous,schema' || marker.schema !== 1 ||
          typeof marker.current !== 'string' || !REVISION.test(marker.current) ||
          (marker.previous !== null && (typeof marker.previous !== 'string' || !REVISION.test(marker.previous) ||
            marker.previous === marker.current))) return null
      const approved = marker.previous === null ? [marker.current] : [marker.current, marker.previous]
      if (marker.current !== process.env.NEXT_PUBLIC_STUDIO_AVATAR_CAST_REVISION ||
          installed.length !== approved.length || !installed.every(entry => approved.includes(entry))) return null
    }
    const file = await regularFile(join(STAGED_INDEX, revision, 'inventory.tsv'), 4 * 1024 ** 2)
    if (digestOf(file) !== revision) return null
    const lines = file.toString('utf8').split('\n')
    if (lines.pop() !== '') return null
    const files = new Map<string, StockFile>()
    let previous = ''
    for (const line of lines) {
      const [path, size, digest, ...rest] = line.split('\t')
      const bytes = Number(size)
      if (rest.length || path <= previous || !PATH.test(path) || !/^[1-9]\d*$/.test(size) ||
          !Number.isSafeInteger(bytes) || bytes > MAX_FILE || !REVISION.test(digest)) return null
      files.set(path, { digest, bytes })
      previous = path
    }
    const catalogDigest = (await regularFile(join(STAGED_INDEX, revision, 'catalog.sha256'), 128)).toString('utf8').trim()
    if (!REVISION.test(catalogDigest)) return null
    files.set('catalog.json', { digest: catalogDigest, bytes: null })
    return files
  } catch {
    return null
  }
}

function catalogIndex(revision: string): Promise<CastFiles | null> {
  let found = indexes.get(revision)
  if (!found) {
    found = installedCast(revision)
    indexes.set(revision, found)
  }
  return found
}

export async function stockServiceAvailable(settings: CastSettings): Promise<boolean> {
  return Boolean(settings.service && settings.revision && await catalogIndex(settings.revision))
}

const immutable = 'public, max-age=31536000, immutable'
const mimeFor = (path: string) => path.endsWith('.json') ? 'application/json' :
  path.endsWith('.png') ? 'image/png' : 'image/webp'

const qualifies = (request: Request, etag: string) =>
  (request.headers.get('if-none-match') ?? '').split(',').some(part => {
    const item = part.trim()
    return item === '*' || item === etag || item === 'W/' + etag
  })

const missing = () => new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } })

export interface StockDependencies {
  fetch: typeof globalThis.fetch
  inventory: (revision: string) => Promise<CastFiles | null>
  readLocal: (revision: string, path: string) => Promise<Uint8Array>
  fallback: () => void
  deadline: () => AbortSignal
}

let fallbacks = 0
export function stockFallbackCount(): number {
  return fallbacks
}

function defaults(): StockDependencies {
  return {
    fetch: globalThis.fetch,
    inventory: catalogIndex,
    readLocal: readStagedStock,
    fallback: () => { fallbacks++ },
    deadline: () => AbortSignal.timeout(3000),
  }
}

async function readBounded(response: Response, maxBytes: number): Promise<Uint8Array> {
  if (!response.body) throw new Error('Missing body.')
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let bytes = 0
  try {
    for (;;) {
      const part = await reader.read()
      if (part.done) break
      bytes += part.value.byteLength
      if (bytes > maxBytes) throw new Error('Oversize response.')
      chunks.push(part.value)
    }
    return new Uint8Array(Buffer.concat(chunks, bytes))
  } catch (error) {
    void reader.cancel().catch(() => {})
    throw error
  } finally {
    reader.releaseLock()
  }
}

export async function readStagedStock(
  revision: string, path: string, env: Environment = process.env, fetchImpl = globalThis.fetch,
): Promise<Uint8Array> {
  if (!REVISION.test(revision) || (path !== 'catalog.json' && !PATH.test(path))) throw new Error('Invalid staged cast reference.')
  if (!requiresHostedStatic(env)) return regularFile(join(STOCK_FILES, revision, path), MAX_FILE)
  if (!hasApprovedStudioHost(env)) throw new Error('Missing approved Studio static origin.')

  // On Vercel the 20-presenter cast lives in static output, independently of
  // the Node function package. Use only the UAT alias and requested revision.
  // serveStockCast verifies these bytes against the shipped file index.
  const response = await fetchImpl(`https://${APPROVED_STUDIO_UAT_HOST}/companions/cast/${revision}/${path}`, {
    method: 'GET', cache: 'no-store', credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(3000),
  })
  if (response.status !== 200 || response.headers.get('content-type')?.split(';')[0].trim() !== mimeFor(path)) {
    throw new Error('Missing staged cast file.')
  }
  return readBounded(response, MAX_FILE)
}

function verifies(body: Uint8Array, file: StockFile): boolean {
  return body.byteLength > 0 && body.byteLength <= MAX_FILE &&
    (file.bytes === null || body.byteLength === file.bytes) && digestOf(body) === file.digest
}

export async function serveStockCast(
  request: Request,
  revision: string,
  segments: readonly string[],
  settings: CastSettings,
  deps: StockDependencies = defaults(),
): Promise<Response> {
  if (!settings.service || !settings.origin || !settings.revision || !REVISION.test(revision) ||
      !Array.isArray(segments) || segments.length > 7 || segments.some(segment => !/^[a-z0-9_.-]+$/.test(segment))) return missing()
  const path = segments.join('/')
  if (path !== 'catalog.json' && !PATH.test(path)) return missing()
  const inventory = await deps.inventory(revision)
  const file = inventory?.get(path)
  if (!file) return missing()
  const mime = mimeFor(path)
  const etag = '"' + file.digest + '"'
  const headers = { 'Content-Type': mime, 'Cache-Control': immutable, ETag: etag, 'X-Content-Type-Options': 'nosniff' }
  const cached = qualifies(request, etag)
  try {
    const response = await deps.fetch(settings.origin + '/cast/v1/' + revision + '/' + path, {
      method: 'GET',
      credentials: 'omit',
      redirect: 'error',
      cache: 'no-store',
      headers: cached ? { 'If-None-Match': etag } : undefined,
      signal: deps.deadline(),
    })
    if (response.headers.get('etag') !== etag) throw new Error('Cast revision mismatch.')
    if (response.status === 304 && cached) return new Response(null, { status: 304, headers })
    if (response.status !== 200 || response.headers.get('content-type')?.split(';')[0].trim() !== mime) {
      throw new Error('Invalid stock response.')
    }
    const bytes = await readBounded(response, file.bytes ?? MAX_FILE)
    if (!verifies(bytes, file)) throw new Error('Invalid stock content.')
    return new Response(cached ? null : Uint8Array.from(bytes), { status: cached ? 304 : 200, headers })
  } catch {
    deps.fallback()
    try {
      const bytes = await deps.readLocal(revision, path)
      if (!verifies(bytes, file)) return missing()
      return new Response(cached ? null : Uint8Array.from(bytes), { status: cached ? 304 : 200, headers })
    } catch {
      return missing()
    }
  }
}
