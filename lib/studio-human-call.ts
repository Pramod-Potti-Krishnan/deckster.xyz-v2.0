import { PILOT_HOST, reviewedCallsEnabled } from './avatar-pilot'
import {
  callCastRevision, RELEASED_HUMAN_COMPANIONS, RELEASED_HUMAN_COMPANION_IDS, isReleasedHumanCompanionId,
  type ReleasedHumanCompanionId,
} from './studio-companion'

export const HUMAN_CALL_ROOT = '/api/avatar/pilot/human-call'
export const HUMAN_CALL_CAPABILITY = 'X-Studio-Human-Call'
export const HUMAN_CALL_CAST = RELEASED_HUMAN_COMPANIONS
export type HumanCallId = ReleasedHumanCompanionId
export type HumanCallTier = 'motion' | 'face'
export const HUMAN_CALL_IDS = RELEASED_HUMAN_COMPANION_IDS
export const isHumanCallId = isReleasedHumanCompanionId

export function humanCallOn(host: string | null, env: Readonly<Record<string, string | undefined>>) {
  return env.STUDIO_AVATAR_UAT_HUMAN_CALL_ENABLED === 'true' && reviewedCallsEnabled(host, env)
}

export function isHumanCallClientHost() {
  return typeof window !== 'undefined' && (Boolean(callCastRevision) || (window.location?.protocol === 'https:' && window.location.host === PILOT_HOST))
}

export function humanCallTierRoot(id: HumanCallId, tier: HumanCallTier) {
  return HUMAN_CALL_ROOT + '/' + id + '/' + tier + '/'
}

export function humanCallPortrait(id: HumanCallId) {
  return HUMAN_CALL_ROOT + '/' + id + '/portrait-256.webp'
}

export type HumanCallAvailability = 'pending' | 'enabled' | 'disabled' | 'unavailable'
export async function checkHumanCallAvailability(id: HumanCallId, signal: AbortSignal): Promise<HumanCallAvailability> {
  try {
    const response = await fetch(humanCallTierRoot(id, 'motion') + 'behavior/rest.webp', {
      method: 'HEAD', credentials: 'same-origin', redirect: 'error', cache: 'no-store', signal,
    })
    const status = response.headers.get(HUMAN_CALL_CAPABILITY)
    return response.status === 204 && (status === 'enabled' || status === 'disabled') ? status : 'unavailable'
  } catch {
    return 'unavailable'
  }
}
