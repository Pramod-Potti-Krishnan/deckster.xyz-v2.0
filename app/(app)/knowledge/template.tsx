import type { ReactNode } from "react"
import { StudioHeadingsV2Frame } from "@/components/studio-headings-v2/frame"
import { studioHeadingsV2On } from "@/lib/studio-sections-v2"

/**
 * NEXT_PUBLIC_STUDIO_HEADINGS_V2 (exact "true", default off; build-time; Studio shell only): the Knowledge page (the Second brain page, or the revised Knowledge with its own switch) takes the
 * one heading format of the Studio sub-pages. The page file is held byte for byte by older pins, so this template carries it. Off, it returns its children exactly as they are.
 */
export default function KnowledgeHeadingsTemplate({ children }: { children: ReactNode }) {
  if (!studioHeadingsV2On()) return <>{children}</>
  return <StudioHeadingsV2Frame>{children}</StudioHeadingsV2Frame>
}
