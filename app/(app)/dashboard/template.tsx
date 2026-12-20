import type { ReactNode } from "react"
import { StudioHeadingsV2Frame } from "@/components/studio-headings-v2/frame"
import { studioHeadingsV2On } from "@/lib/studio-sections-v2"

/**
 * NEXT_PUBLIC_STUDIO_HEADINGS_V2 (exact "true", default off; build-time; Studio shell only): "Your decks" is the heading format the other Studio pages now follow, and it needs no change itself.
 * This template only marks the page so the top bar drops the small duplicate page name beside the logo. Off, it returns its children exactly as they are.
 */
export default function DashboardHeadingsTemplate({ children }: { children: ReactNode }) {
  if (!studioHeadingsV2On()) return <>{children}</>
  return <StudioHeadingsV2Frame>{children}</StudioHeadingsV2Frame>
}
