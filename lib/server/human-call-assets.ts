import { createHash } from 'node:crypto'
import { open, readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import type { NextRequest } from 'next/server'
import { HUMAN_CALL_IDS, humanCallOn, isHumanCallId, type HumanCallId } from '@/lib/studio-human-call'
import { isApprovedAvatarUatSession } from '@/lib/server/avatar-pilot-access'

const ROOT = join(process.cwd(), 'pilot-assets/human-call')
const INDEX_SHA256 = 'd002ccdd97ae98acde74c168b95403f098e24cd84ed1992667ff1798449bc5eb'
const REVISION = 'b8575205f05ce7b957017135d4fa295541df525521961f2a259c71932073c3ea'
const MAX_ASSET_BYTES = 2 ** 21
const MAX_CHARACTER_BYTES = 2 * (2 ** 23) + MAX_ASSET_BYTES

export const HUMAN_CALL_PRIVATE_HEADERS = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
  Vary: 'Cookie, Authorization',
}

interface AssetRow { offset: number; bytes: number; sha256: string }
interface AssetIndex {
  schema: number
  revision: string
  bundles: Record<HumanCallId, number>
  files: Record<string, AssetRow>
}

const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')
const bundlePath = (id: HumanCallId) => join(ROOT, id + '.bin')
let cachedIndex: Promise<AssetIndex> | undefined

async function readIndex(): Promise<AssetIndex> {
  const bytes = await readFile(join(ROOT, 'index.json'))
  if (hash(bytes) !== INDEX_SHA256) throw new Error('Human call inventory changed')
  const data: AssetIndex = JSON.parse(bytes.toString('utf8'))
  if (data.schema !== 1 || data.revision !== REVISION || Object.keys(data.bundles).length !== HUMAN_CALL_IDS.length) {
    throw new Error('Human call inventory identity changed')
  }
  await Promise.all(HUMAN_CALL_IDS.map(async id => {
    const expected = data.bundles[id]
    const found = await stat(bundlePath(id))
    if (!Number.isSafeInteger(expected) || expected < 1 || expected > MAX_CHARACTER_BYTES ||
        !found.isFile() || found.size !== expected) throw new Error('Human call bundle unavailable')
  }))
  return data
}

function index() {
  cachedIndex ??= readIndex().catch(error => {
    cachedIndex = undefined
    throw error
  })
  return cachedIndex
}

export async function humanCallAssetsReady(): Promise<boolean> {
  try {
    await index()
    return true
  } catch {
    return false
  }
}

export async function canAccessHumanCall(request: NextRequest): Promise<boolean> {
  return humanCallOn(request.headers.get('host'), process.env) &&
    await isApprovedAvatarUatSession(request) && await humanCallAssetsReady()
}

export function humanCallMissing(): Response {
  return new Response(null, { status: 404, headers: HUMAN_CALL_PRIVATE_HEADERS })
}

export function readHumanCallCatalog(): Response {
  return Response.json({ schema: 1, ids: HUMAN_CALL_IDS }, { headers: HUMAN_CALL_PRIVATE_HEADERS })
}

function safeAssetPath(segments: readonly string[]): boolean {
  if (segments.length === 2) return segments[1] === 'portrait-256.webp'
  if (segments[1] !== 'motion' && segments[1] !== 'face') return false
  if (segments.length === 3) return segments[2] === 'manifest.json'
  if (segments.length !== 4) return false
  const name = segments[3]!
  if (segments[2] === 'behavior') return name === 'manifest.json' || /^[a-z0-9_-]+\.webp$/.test(name)
  return segments[2] === 'layers' && /^[a-z_]+\.webp$/.test(name)
}

/** Only an indexed immutable path may supply a byte range. Never accept a caller-created filename. */
export async function readHumanCallAsset(segments: readonly string[]): Promise<Response> {
  const id = segments[0]
  if (!isHumanCallId(id) || !safeAssetPath(segments)) return humanCallMissing()
  const path = segments.join('/')
  try {
    const data = await index()
    if (!Object.hasOwn(data.files, path)) return humanCallMissing()
    const row = data.files[path]!
    if (!Number.isSafeInteger(row.offset) || row.offset < 0 || !Number.isSafeInteger(row.bytes) ||
        row.bytes < 1 || row.bytes > MAX_ASSET_BYTES || row.offset + row.bytes > data.bundles[id] ||
        !/^[a-f0-9]{64}$/.test(row.sha256)) return humanCallMissing()
    const pack = await open(bundlePath(id), 'r')
    try {
      const file = await pack.stat()
      if (!file.isFile() || file.size !== data.bundles[id]) return humanCallMissing()
      const body = Buffer.alloc(row.bytes)
      const result = await pack.read(body, 0, row.bytes, row.offset)
      if (result.bytesRead !== row.bytes || hash(body) !== row.sha256) return humanCallMissing()
      return new Response(new Uint8Array(body), {
        headers: { ...HUMAN_CALL_PRIVATE_HEADERS, 'Content-Type': path.endsWith('.json') ? 'application/json' : 'image/webp' },
      })
    } finally {
      await pack.close()
    }
  } catch {
    return humanCallMissing()
  }
}
