import { createRoot } from 'react-dom/client'
import { ProfileCompanionsSection } from '@/components/settings/profile-companions-section'

const root = document.getElementById('root')
if (!root) throw new Error('Missing profile fixture root.')
createRoot(root).render(
  <main className="mx-auto max-w-6xl space-y-6 p-6">
    <h1 className="text-2xl font-semibold">Profile</h1>
    <section className="rounded-xl border border-border bg-card p-5" aria-label="Profile information">Profile information</section>
    <ProfileCompanionsSection />
  </main>,
)
