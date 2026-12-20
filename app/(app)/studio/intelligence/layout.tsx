import type { ReactNode } from "react"
import { IntelligenceModels } from "@/components/studio-personal/intelligence-models"
import { studioSv2On } from "@/lib/studio-sections-v2"
import { IntelligenceSv2 } from "@/components/studio-sections-v2/intelligence/intelligence-v2"

/**
 * NEXT_PUBLIC_STUDIO_MODEL_CATALOG (exact "true", default off; build-time), with the Studio shell (the page is a 404 without it). The Intelligence page itself (page.tsx, the workspace, the chooser)
 * is not touched: this layout adds the "Models" section below it. Off, it returns the page exactly as it was: no wrapper, no section, no request.
 */
export default function IntelligenceLayout({ children }: { children: ReactNode }) {
  // Studio sections v2 (NEXT_PUBLIC_STUDIO_SV2_INTELLIGENCE, default off, Studio shell only): the revised page replaces the page and the Models bar. Off, nothing here changes.
  if (studioSv2On("intelligence")) return <IntelligenceSv2 />
  if (process.env.NEXT_PUBLIC_STUDIO_V4_SHELL !== "true" || process.env.NEXT_PUBLIC_STUDIO_MODEL_CATALOG !== "true") return <>{children}</>
  return <div className="sp-mc-frame" data-studio-model-catalog-frame="true">{children}<IntelligenceModels /></div>
}
