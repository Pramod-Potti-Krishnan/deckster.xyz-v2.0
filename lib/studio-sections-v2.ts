// Revised Studio sections (sections-v2 designs, FROZEN 17 Dec 2026). One build-time switch per section, each default off.
// Off, every page renders exactly as before. The four switches are independent; each is a literal env read so Next inlines it.
export const STUDIO_SV2_THEMES = process.env.NEXT_PUBLIC_STUDIO_SV2_THEMES === 'true'
export const STUDIO_SV2_INTELLIGENCE = process.env.NEXT_PUBLIC_STUDIO_SV2_INTELLIGENCE === 'true'
export const STUDIO_SV2_TEMPLATES = process.env.NEXT_PUBLIC_STUDIO_SV2_TEMPLATES === 'true'
export const STUDIO_SV2_KNOWLEDGE = process.env.NEXT_PUBLIC_STUDIO_SV2_KNOWLEDGE === 'true'

/** A section's switch only counts inside the Studio v4 shell, like the other Studio switches. */
export const studioSv2On = (section: 'themes' | 'intelligence' | 'templates' | 'knowledge'): boolean =>
  process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' &&
  ({ themes: STUDIO_SV2_THEMES, intelligence: STUDIO_SV2_INTELLIGENCE, templates: STUDIO_SV2_TEMPLATES, knowledge: STUDIO_SV2_KNOWLEDGE })[section]

// Studio sub-page headings, one format (PK, 20 Dec 2026): the "Your decks" heading (large bold title, small grey line below) on Templates, Themes & brand, Knowledge, Intelligence and Your details,
// the small page name beside the logo in the top bar dropped on those pages, and Templates showing clean titles. NEXT_PUBLIC_STUDIO_HEADINGS_V2, exact "true", default off, build-time (a literal env read so Next inlines it).
// It is independent of the four section switches above (their semantics are untouched) and, like them, only counts inside the Studio v4 shell. Off, every page renders exactly as before.
export const STUDIO_HEADINGS_V2 = process.env.NEXT_PUBLIC_STUDIO_HEADINGS_V2 === 'true'

export const studioHeadingsV2On = (): boolean => process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' && STUDIO_HEADINGS_V2

// Knowledge on live data (WP-7, 20 Dec 2026): the Knowledge page reads its sources, folders, scope, pause, counts and settings from Researcher's /api/v1/knowledge through Studio's
// /api/knowledge/** relays, for all four providers (Google Drive, OneDrive & SharePoint, Box, Dropbox), instead of the Google-Drive-only copy library. NEXT_PUBLIC_STUDIO_KNOWLEDGE_LIVE,
// exact "true", default off, build-time (a literal env read so Next inlines it). Independent of the section switches above; like them, it only counts inside the Studio v4 shell.
// Off, the page and the relays are exactly as before (the relays answer 404).
export const STUDIO_KNOWLEDGE_LIVE = process.env.NEXT_PUBLIC_STUDIO_KNOWLEDGE_LIVE === 'true'

export const studioKnowledgeLiveOn = (): boolean => process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' && STUDIO_KNOWLEDGE_LIVE
