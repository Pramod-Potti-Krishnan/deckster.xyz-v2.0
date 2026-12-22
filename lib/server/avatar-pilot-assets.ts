import { createHash } from 'node:crypto'
import { open, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { PILOT_REVISION, pilotAssetRoot } from '@/lib/avatar-pilot'

const SOURCE = join(process.cwd(), 'pilot-assets/avatar')
const INDEX_SHA256 = '49e9ccca37d390b32a7789b0652e095632508dd95a7d766e3cb48a6b7d18327c'
const PACK_BYTES = 30_739_248
const MAX_ASSET_BYTES = 2_097_152
const MIME = { json: 'application/json', webp: 'image/webp', png: 'image/png' } as const
const headers = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
  'Vary': 'Cookie, Authorization',
}

interface AssetRow { offset: number; bytes: number; sha256: string }
interface PilotIndex { schema: number; revision: string; bytes: number; files: Record<string, AssetRow> }
let indexRead: Promise<PilotIndex> | undefined
const hash = (value: Buffer) => createHash('sha256').update(value).digest('hex')

function readIndex(): Promise<PilotIndex> {
  indexRead ??= readFile(join(SOURCE, 'index.json')).then(contents => {
    if (hash(contents) !== INDEX_SHA256) throw new Error('Pilot index changed')
    const index: PilotIndex = JSON.parse(contents.toString('utf8'))
    if (index.schema !== 1 || index.revision !== PILOT_REVISION || index.bytes !== PACK_BYTES) {
      throw new Error('Pilot index identity changed')
    }
    return index
  })
  return indexRead
}

export function pilotAssetMissing(): Response {
  return new Response(null, { status: 404, headers })
}

export async function readPilotAsset(revision: string, segments: readonly string[]): Promise<Response> {
  if (revision !== PILOT_REVISION || segments.length < 2 || segments.length > 7 || !pilotAssetRoot(segments[0])) {
    return pilotAssetMissing()
  }
  const path = segments.join('/')
  if (path.length > 200 || !/^(?:[a-z0-9_-]+\/){1,6}[a-z0-9_-]+\.(?:webp|json|png)$/.test(path)) {
    return pilotAssetMissing()
  }
  try {
    const index = await readIndex()
    if (!Object.hasOwn(index.files, path)) return pilotAssetMissing()
    const { offset, bytes, sha256 } = index.files[path]
    if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(bytes) ||
        bytes < 1 || bytes > MAX_ASSET_BYTES || offset + bytes > PACK_BYTES) return pilotAssetMissing()
    const pack = await open(join(SOURCE, 'packs.bin'), 'r')
    try {
      const body = Buffer.alloc(bytes)
      const result = await pack.read(body, 0, bytes, offset)
      if (result.bytesRead !== bytes || hash(body) !== sha256) return pilotAssetMissing()
      const extension = path.slice(path.lastIndexOf('.') + 1) as keyof typeof MIME
      return new Response(new Uint8Array(body), { headers: { ...headers, 'Content-Type': MIME[extension] } })
    } finally {
      await pack.close()
    }
  } catch {
    return pilotAssetMissing()
  }
}
