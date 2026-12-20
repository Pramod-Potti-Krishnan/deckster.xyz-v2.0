"use client"
// Studio sub-page headings, one format (NEXT_PUBLIC_STUDIO_HEADINGS_V2, default off). Drawn by the route templates app/(app)/studio/template.tsx, app/(app)/knowledge/template.tsx and
// app/(app)/dashboard/template.tsx only with the switch on (they return their children untouched otherwise). It marks the page (data-studio-headings-v2), which switches on the rules of
// studio-headings-v2.css (the top bar's duplicate page name goes; titles the page already has take the "Your decks" format in place), and draws a title and line above the revised sections
// that have no visible title of their own (Themes & brand, Templates and Knowledge with their SV2 switches on), and gives Templates a title and a loading line until its page has arrived.
// With NEXT_PUBLIC_STUDIO_FINISH_V2 on (lib/studio-finish-v2.ts) the frame also carries data-studio-finish-v2, which switches on studio-finish-v2.css: the six pages' common width, left edge, type scale, tabs and primary buttons.
// Any other route under /studio is returned as it is.
import type { ReactNode } from "react"
import { usePathname } from "next/navigation"
import { studioSv2On } from "@/lib/studio-sections-v2"
import { STUDIO_HEADING_WORDS, STUDIO_TEMPLATES_LOADING_LINE, studioHeadingPage, type StudioHeadingPage } from "@/lib/studio-headings-v2"
import { studioFinishV2On } from "@/lib/studio-finish-v2"
import "./studio-headings-v2.css"
import "./studio-finish-v2.css"

/** The "Your decks" heading: a title in a row of its own and a small grey line below it (the size, weight and colour are components/studio-headings-v2/studio-headings-v2.css: the Studio shell's own for that page). */
export function StudioPageTitle({ page, title, subtitle, pre }: { page: StudioHeadingPage; title: string; subtitle: string; pre?: boolean }) {
  return (
    <div data-studio-page-title-v2="true" data-sh2-page={page} className={pre ? "sh2-title sh2-pre" : "sh2-title"}>
      <h1>{title}</h1>
      <p>{subtitle}</p>
    </div>
  )
}

export function StudioHeadingsV2Frame({ children }: { children: ReactNode }) {
  const page = studioHeadingPage(usePathname())
  if (!page) return <>{children}</>
  const drawn = page === 'themes' ? studioSv2On("themes") : page === 'templates' ? studioSv2On("templates") : page === 'knowledge' ? studioSv2On("knowledge") : false
  const words = page === 'themes' || page === 'templates' || page === 'knowledge' ? STUDIO_HEADING_WORDS[page] : null
  // PK-2012-D (NEXT_PUBLIC_STUDIO_FINISH_V2, default off): the one width, left edge, type scale, tab and primary-button style of the six pages are the rules of studio-finish-v2.css, scoped to this attribute.
  const finish = studioFinishV2On()
  return (
    <div data-studio-headings-v2={page} data-studio-finish-v2={finish ? "true" : undefined} className="sh2-frame">
      {words && drawn ? <StudioPageTitle page={page} title={words.title} subtitle={words.subtitle} /> : null}
      {/* Templates: until the page has arrived (the account check, the revised screen's dynamic import) it shows its title and a loading line, not a blank page. */}
      {page === 'templates' && words && !drawn ? <StudioPageTitle pre page={page} title={words.title} subtitle={words.subtitle} /> : null}
      {page === 'templates' ? <p data-studio-templates-loading="true" className="sh2-loading" role="status">{STUDIO_TEMPLATES_LOADING_LINE}</p> : null}
      {children}
    </div>
  )
}
