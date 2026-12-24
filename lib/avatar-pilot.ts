import { callCastRevision } from './studio-companion'

export const PILOT_REVISION = 'eaae9651770bda38ce86d661fde993c3447c2f1f9b2531953e42632a38fd7ea2'
export const PILOT_PAGE = '/studio/avatar-pilot'
export const PILOT_ASSETS = '/api/avatar/pilot/assets'
export const PILOT_HOST = 'deckster-xyz-uat.vercel.app'

const framePack = {
  rig: 'frames', motion: 'motion/manifest.json', face: 'motion/face/manifest.json',
  portrait: 'portrait-256.webp', mask: 'mouth-map.json',
} as const

export const PILOT_ENTRIES = [
  { id: 'bob', displayName: 'Bob', ...framePack },
  { id: 'tao', displayName: 'Tao', ...framePack },
  {
    id: 'maya', displayName: 'Maya', rig: 'layers', motion: 'motion/manifest.json',
    face: 'face/manifest.json', portrait: 'portrait-256.webp', mask: null,
  },
] as const

type PilotEntry = (typeof PILOT_ENTRIES)[number]
export interface PilotPackContext {
  entry: PilotEntry
  revision: string
  service: false
  pilot: true
}

export function checkedPilotEntry(id: string, context?: PilotPackContext): PilotEntry | undefined {
  if (context?.pilot !== true || context.service !== false || context.revision !== PILOT_REVISION || !context.entry) return
  const fields = Object.keys(context.entry) as (keyof PilotEntry)[]
  return PILOT_ENTRIES.find(entry => entry.id === id && fields.length === Object.keys(entry).length
    && fields.every(key => Object.hasOwn(entry, key) && entry[key] === context.entry[key]))
}

export function pilotAssetRoot(id: string): string {
  if (callCastRevision && id === 'maya') return `/companions/cast/${callCastRevision}/maya`
  return PILOT_ENTRIES.some(entry => entry.id === id) ? `${PILOT_ASSETS}/${PILOT_REVISION}/${id}` : ''
}

// The cast uses the reviewed human bundles without opening the separate pilot page.
export function reviewedCallsEnabled(host: string | null, env: Readonly<Record<string, string | undefined>>): boolean {
  return pilotEnabled(host, env) || (host === PILOT_HOST && env.VERCEL_PROJECT_PRODUCTION_URL === PILOT_HOST &&
    env.NEXT_PUBLIC_STUDIO_AVATAR_CAST_ENABLED === 'true' && env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' &&
    env.NEXT_PUBLIC_STUDIO_CHAT_V2 === 'true' && env.NEXT_PUBLIC_STUDIO_VOICE_CALL === 'true' &&
    /^[a-f0-9]{64}$/.test(env.NEXT_PUBLIC_STUDIO_AVATAR_CAST_REVISION ?? ''))
}

export function pilotEnabled(host: string | null, env: Readonly<Record<string, string | undefined>>): boolean {
  return env.STUDIO_AVATAR_UAT_PILOT_ENABLED === 'true'
    && env.NEXT_PUBLIC_STUDIO_AVATAR_CAST_ENABLED !== 'true'
    && env.VERCEL_PROJECT_PRODUCTION_URL === PILOT_HOST
    && host === PILOT_HOST
}

export interface PilotRecording {
  url: string
  text: string
  sha256: string
}
