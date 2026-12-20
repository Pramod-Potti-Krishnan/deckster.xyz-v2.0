import type { ReactNode } from "react"
import { requireStudioLibraryAccess } from "@/components/studio-libraries/access"
import { Sv2ThemesGate } from "@/components/studio-sections-v2/themes/gate"
import { studioSv2On } from "@/lib/studio-sections-v2"

/**
 * NEXT_PUBLIC_STUDIO_SV2_THEMES (with the Studio shell; default off; build-time): the revised Themes & brand page (sections-v2/themes design). It sits in a template and not in
 * page.tsx or layout.tsx because both are held byte for byte by older pins. Off, this renders its children exactly as they are: no wrapper, no element.
 */
export default function StudioThemesTemplate({ children }: { children: ReactNode }) {
  if (studioSv2On('themes')) { requireStudioLibraryAccess(); return <Sv2ThemesGate /> }
  return <>{children}</>
}
