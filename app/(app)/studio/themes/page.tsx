import { requireStudioLibraryAccess } from '@/components/studio-libraries/access'
import { StudioLibraryAccountBoundary } from '@/components/studio-libraries/library-account-boundary'
import { ThemesWorkspace } from '@/components/studio-libraries/themes-workspace'
import { Sv2ThemesScreen } from '@/components/studio-sections-v2/themes/screen'
import { studioSv2On } from '@/lib/studio-sections-v2'

export default async function StudioThemesPage() {
  requireStudioLibraryAccess()
  if (studioSv2On('themes')) return <StudioLibraryAccountBoundary><Sv2ThemesScreen /></StudioLibraryAccountBoundary>
  return <StudioLibraryAccountBoundary><ThemesWorkspace /></StudioLibraryAccountBoundary>
}
