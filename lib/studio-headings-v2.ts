// Studio sub-page headings, one format (NEXT_PUBLIC_STUDIO_HEADINGS_V2, default off; the switch itself is in lib/studio-sections-v2.ts). Import-free: paths and words only.
// The format is the "Your decks" heading (app/(app)/dashboard/page.tsx): a large bold page title with a small grey line below it. Pages that already carry a title and a line of their own take the
// format in place (components/studio-headings-v2/studio-headings-v2.css); the revised sections that have no visible title get one drawn above them (components/studio-headings-v2/frame.tsx).

export type StudioHeadingPage = 'decks' | 'templates' | 'themes' | 'knowledge' | 'intelligence' | 'details'

/** The page a path is, or null for any other route (the Studio builder, companions, settings ...). */
export function studioHeadingPage(pathname: string | null | undefined): StudioHeadingPage | null {
  switch (pathname) {
    case '/dashboard': return 'decks'
    case '/studio/templates': return 'templates'
    case '/studio/themes': return 'themes'
    case '/knowledge': return 'knowledge'
    case '/studio/intelligence': return 'intelligence'
    case '/studio/details': return 'details'
    default: return null
  }
}

/** The title and the line below it, for the pages whose revised screen has none of its own. The words are the pages' own (the old page's, or the design's). */
export const STUDIO_HEADING_WORDS = {
  templates: { title: 'Templates', subtitle: 'Reusable story structure, slide roles, and content slots.' },
  themes: { title: 'Themes & brand', subtitle: 'A reusable visual identity. Your story structure stays separate.' },
  knowledge: { title: 'Knowledge', subtitle: 'Connect the places where your documents live, and each deck searches them where they are.' },
} as const

/** The line shown while the revised Templates screen is still loading (it is a dynamic import, so the page is otherwise blank). */
export const STUDIO_TEMPLATES_LOADING_LINE = 'Loading your templates…'
