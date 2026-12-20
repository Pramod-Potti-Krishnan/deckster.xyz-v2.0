// Studio sub-page headings (NEXT_PUBLIC_STUDIO_HEADINGS_V2, default off): a saved template's name as the page shows it.
// An uploaded deck is stored under its raw name, "J1-rollout-40-stores.pptx — upload 2026-10-29 14:52 UTC [<uuid>]". The page shows "J1-rollout-40-stores": the file name without its extension
// and without the " — upload <time> [<id>]" tail (the date is already on the line below the title). Display only: nothing stored and no request changes; a name without that tail keeps its words.
import { studioHeadingsV2On } from '@/lib/studio-sections-v2'

const UPLOAD_TAIL = /\s*[\u2014\u2013-]+\s*upload\s+\d{4}-\d{2}-\d{2}(?:[ T]\d{1,2}:\d{2}(?::\d{2})?)?(?:\s*(?:UTC|GMT|Z))?(?:\s*\[[^\]]*\])?\s*$/i
const ID_TAIL = /\s*\[[0-9a-f][0-9a-f-]{7,}\]\s*$/i
const EXTENSION = /\.pptx?$/i

/** The clean title of a raw template name. Never empty: a name that would clean to nothing is returned as it came. */
export function cleanTemplateTitle(raw: string): string {
  if (typeof raw !== 'string') return raw
  const clean = raw.replace(UPLOAD_TAIL, '').replace(ID_TAIL, '').trim().replace(EXTENSION, '').trim()
  return clean || raw
}

/** What the page shows for a template name: the clean title with the switch on, the name exactly as stored with it off. */
export function templateTitle(raw: string): string {
  return studioHeadingsV2On() ? cleanTemplateTitle(raw) : raw
}
