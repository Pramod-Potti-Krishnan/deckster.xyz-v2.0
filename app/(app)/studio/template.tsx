import type { ReactNode } from "react"
import { StudioHeadingsV2Frame } from "@/components/studio-headings-v2/frame"
import { studioHeadingsV2On } from "@/lib/studio-sections-v2"

/**
 * NEXT_PUBLIC_STUDIO_HEADINGS_V2 (exact "true", default off; build-time; Studio shell only): one heading format on the Studio sub-pages (Templates, Themes & brand, Intelligence, Your details).
 * It sits in a template of its own because the pages, their layouts and the section templates below are held byte for byte by older pins. Off, this returns its children exactly as they are:
 * no wrapper, no element, no rule.
 */
export default function StudioSectionsTemplate({ children }: { children: ReactNode }) {
  if (!studioHeadingsV2On()) return <>{children}</>
  return <StudioHeadingsV2Frame>{children}</StudioHeadingsV2Frame>
}
