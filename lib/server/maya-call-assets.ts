import { createHash } from 'node:crypto'
import { open, readFile } from 'node:fs/promises'
import { join } from 'node:path'

const ROOT = join(process.cwd(), 'pilot-assets/maya-call')
const INDEX_SHA256 = '1078adac36339b1a68a8931678599f8ff243b04fa50075b435524c8488314861'
const REVISION = '198c69ca61f27e94bbb63281a10b8116d964843484752409534a451ae1a3edd3'
const TOTAL_BYTES = 18_548_046
const MAX_ASSET_BYTES = 2_097_152
const headers = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
  Vary: 'Cookie, Authorization',
}
interface AssetRow { offset: number; bytes: number; sha256: string }
interface AssetIndex { schema: number; revision: string; bytes: number; files: Record<string, AssetRow> }
const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')
let cachedIndex: Promise<AssetIndex> | undefined

function index(): Promise<AssetIndex> {
  cachedIndex ??= readFile(join(ROOT, 'index.json')).then(bytes => {
    if (hash(bytes) !== INDEX_SHA256) throw new Error('Maya call index changed')
    const data: AssetIndex = JSON.parse(bytes.toString('utf8'))
    if (data.schema !== 1 || data.revision !== REVISION || data.bytes !== TOTAL_BYTES) throw new Error('Maya call index identity changed')
    return data
  })
  return cachedIndex
}

export function mayaCallMissing(): Response {
  return new Response(null, { status: 404, headers })
}

/** The fixed index and the selected bytes are independently verified on every read. */
export async function readMayaCallAsset(segments: readonly string[]): Promise<Response> {
  if (!Array.isArray(segments) || segments.length !== 2 || !['motion', 'face'].includes(segments[0]) ||
      !/^[a-z0-9-]+\.webp$/.test(segments[1])) return mayaCallMissing()
  const path = segments.join('/')
  try {
    const data = await index()
    if (!Object.hasOwn(data.files, path)) return mayaCallMissing()
    const { offset, bytes, sha256 } = data.files[path]
    if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(bytes) || bytes < 1 ||
        bytes > MAX_ASSET_BYTES || offset + bytes > TOTAL_BYTES || !/^[a-f0-9]{64}$/.test(sha256)) return mayaCallMissing()
    const pack = await open(join(ROOT, 'packs.bin'), 'r')
    try {
      const stat = await pack.stat()
      if (!stat.isFile() || stat.size !== TOTAL_BYTES) return mayaCallMissing()
      const body = Buffer.alloc(bytes)
      const result = await pack.read(body, 0, bytes, offset)
      if (result.bytesRead !== bytes || hash(body) !== sha256) return mayaCallMissing()
      return new Response(new Uint8Array(body), { headers: { ...headers, 'Content-Type': 'image/webp' } })
    } finally {
      await pack.close()
    }
  } catch {
    return mayaCallMissing()
  }
}
