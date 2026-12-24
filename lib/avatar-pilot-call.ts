import { callCastRevision } from './studio-companion'
import { PILOT_ENTRIES, PILOT_HOST, PILOT_REVISION, type PilotPackContext } from './avatar-pilot'

export type MayaCallAvailability = 'pending' | 'enabled' | 'disabled' | 'unavailable'
export const MAYA_CALL_REST_URL = '/api/avatar/pilot/maya-call/motion/rest.webp'

export function isMayaVideoCallTarget(id: string | undefined): boolean {
  return id === 'maya' && typeof window !== 'undefined' && (Boolean(callCastRevision) ||
    (window.location?.protocol === 'https:' && window.location.host === PILOT_HOST))
}

export async function checkMayaCallAvailability(signal: AbortSignal): Promise<MayaCallAvailability> {
  try {
    const response = await fetch(MAYA_CALL_REST_URL, {
      method: 'HEAD', credentials: 'same-origin', redirect: 'error', cache: 'no-store', signal,
    })
    if (response.status !== 204) return 'unavailable'
    const status = response.headers.get('X-Studio-Maya-Call')
    return status === 'enabled' || status === 'disabled' ? status : 'unavailable'
  } catch {
    return 'unavailable'
  }
}

export function mayaVideoCallPack(): PilotPackContext | undefined {
  const entry = PILOT_ENTRIES.find(candidate => candidate.id === 'maya')
  return entry && { entry, revision: PILOT_REVISION, service: false, pilot: true }
}
