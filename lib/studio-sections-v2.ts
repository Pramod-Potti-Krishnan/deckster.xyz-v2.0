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
