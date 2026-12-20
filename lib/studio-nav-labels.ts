// PASS2B G43 + G54 (flag NEXT_PUBLIC_STUDIO_PLAIN_NAV_LABELS, default off). Import-free: words only.
//
// G43: the Studio rail and top bar name the destinations the way the accepted v4 mockup does: "Your decks" and "Second brain" (the Knowledge
//      page's own heading already says "Second Brain"). Tooltip, accessible name and top-bar title only; the routes (/dashboard, /knowledge)
//      and every other label are untouched.
// G54 (the Decks page's tab "Strawman Previews" -> "Outline previews") is a literal in the page itself, so that page imports nothing from here.

export interface StudioNavLabels {
  /** The /dashboard destination: the rail's tooltip and accessible name, and the top bar's title. */
  decks: string
  /** The /knowledge destination: the same three places. */
  knowledge: string
}

const ORIGINAL: StudioNavLabels = { decks: 'Decks', knowledge: 'Knowledge' }
const PLAIN: StudioNavLabels = { decks: 'Your decks', knowledge: 'Second brain' }

/** The labels for a flag already resolved (and Studio-shell-qualified) by the caller: only a real `true` gives the plain words. */
function plainOrOriginal(plain: boolean): StudioNavLabels {
  return plain === true ? PLAIN : ORIGINAL
}

export function studioNavLabels(plain: boolean): StudioNavLabels {
  const labels = plainOrOriginal(plain)
  // PK-2012-D (NEXT_PUBLIC_STUDIO_FINISH_V2, default off; counts only in the Studio shell with the headings switch, as lib/studio-finish-v2.ts says): the Knowledge page is named "Knowledge" in the left menu
  // (tooltip and accessible name), the top bar and the phone tab bar, not "Second brain". Literal env reads here because this file stays import-free. Off, the labels come back as they are.
  const finish = process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' && process.env.NEXT_PUBLIC_STUDIO_HEADINGS_V2 === 'true' && process.env.NEXT_PUBLIC_STUDIO_FINISH_V2 === 'true'
  return finish ? { ...labels, knowledge: 'Knowledge' } : labels // PK-2012-E: Knowledge whatever the plain-label switch says (before, only the plain labels were rewritten)
}
