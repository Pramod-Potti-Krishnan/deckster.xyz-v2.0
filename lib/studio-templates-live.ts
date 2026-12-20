// Studio Templates, the four "Coming soon" parts lit up (WP-T3): slide pictures on the cards, the read view and the slide view; each place boxed on the picture with the words that fit;
// the stay / leave choice saved; a typical-time line; "Draw the previews"; the clean title from the record; Save's design-only / with-original choice.
// NEXT_PUBLIC_STUDIO_TEMPLATES_LIVE, exact "true", default off, build-time (a literal env read so Next inlines it). Like the SV2 switches in lib/studio-sections-v2.ts it only counts inside the Studio v4 shell.
// It is independent of the section switch (NEXT_PUBLIC_STUDIO_SV2_TEMPLATES) and changes none of its semantics: the revised Templates page has to be on for any of this to be seen.
// Off, every screen and every request is exactly what it was. Import-free.
export const STUDIO_TEMPLATES_LIVE = process.env.NEXT_PUBLIC_STUDIO_TEMPLATES_LIVE === 'true'

export const studioTemplatesLiveOn = (): boolean => process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' && STUDIO_TEMPLATES_LIVE
