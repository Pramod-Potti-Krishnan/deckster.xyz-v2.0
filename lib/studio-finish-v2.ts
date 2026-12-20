// Studio sub-pages, finish and consistency (PK-2012-D, 20 Dec 2026): the six pages (Your decks, Templates, Themes & brand, Knowledge, Intelligence, Your details) read as one website:
// one content width, one left edge, one type scale, one tab style, one primary-button style and place, the duplicate lines gone, and the left menu's "Second brain" named "Knowledge".
// NEXT_PUBLIC_STUDIO_FINISH_V2, exact "true", default off, build-time (a literal env read so Next inlines it). It extends the headings frame (components/studio-headings-v2/frame.tsx), so it only
// counts inside the Studio v4 shell AND with NEXT_PUBLIC_STUDIO_HEADINGS_V2 on (the frame is what carries its rules). Off, every page renders exactly as before.
export const STUDIO_FINISH_V2 = process.env.NEXT_PUBLIC_STUDIO_FINISH_V2 === 'true'

export const studioFinishV2On = (): boolean =>
  process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' && process.env.NEXT_PUBLIC_STUDIO_HEADINGS_V2 === 'true' && STUDIO_FINISH_V2

/** The left menu's name for the Knowledge page with the finish switch on (it was "Second brain" under the plain-label switch). */
export const STUDIO_FINISH_KNOWLEDGE_LABEL = 'Knowledge'
