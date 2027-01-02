import type { ReactNode } from 'react'
import { redirect } from 'next/navigation'
import { requireStudioLibraryAccess } from '@/components/studio-libraries/access'
import { StudioLibraryAccountBoundary } from '@/components/studio-libraries/library-account-boundary'
import { studioSv2On } from '@/lib/studio-sections-v2'
import { shouldHideStudioTemplatesSurface } from '@/lib/studio-template-guard'
import { Sv2TemplatesEntry } from '@/components/studio-sections-v2/templates/entry'

/**
 * Studio sections v2 (NEXT_PUBLIC_STUDIO_SV2_TEMPLATES, default off, Studio shell only): the revised Templates section replaces the page. The page file stays the base page (older pins hold it byte for byte).
 * Off, this layout returns the page exactly as it is: no wrapper, no element, no request.
 */
export default function StudioTemplatesLayout({ children }: { children: ReactNode }) {
  if (shouldHideStudioTemplatesSurface()) redirect('/dashboard')
  if (studioSv2On('templates')) {
    requireStudioLibraryAccess()
    return <StudioLibraryAccountBoundary><Sv2TemplatesEntry /></StudioLibraryAccountBoundary>
  }
  return <>{children}</>
}
