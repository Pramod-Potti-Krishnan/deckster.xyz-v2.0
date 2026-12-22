import { studioCompanionOn } from './studio-companion'
import {
  PILOT_ENTRIES, PILOT_HOST, PILOT_REVISION,
  type PilotPackContext,
} from './avatar-pilot'

/** The single choice already supplied by F10 is authoritative. No separate preference or call lock. */
export function mayaVideoCallPack(id: string, choices: readonly string[]): PilotPackContext | undefined {
  if (id !== 'maya' || process.env.STUDIO_AVATAR_MAYA_CALL_BUILD !== 'true' ||
      typeof window === 'undefined' || window.location.protocol !== 'https:' || window.location.host !== PILOT_HOST ||
      !studioCompanionOn() || choices.length !== 1 || choices[0] !== id) return
  const entry = PILOT_ENTRIES.find(candidate => candidate.id === id)
  if (!entry) return
  return { entry, revision: PILOT_REVISION, service: false, pilot: true }
}
