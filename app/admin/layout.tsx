import type { ReactNode } from 'react'
import { redirect } from 'next/navigation'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth-options'
import { isAdminEmail, requireApprovedUser } from '@/lib/api-hardening'

export const dynamic = 'force-dynamic'

function waitingPagePath(): string {
  return process.env.COUPON_AUTH_ENABLED === 'true' ? '/redeem' : '/auth/pending'
}

/**
 * Server-side guard for all /admin/* pages (both legacy and Studio P2 shells).
 * Repeats the admin API's isAdminEmail check and enforces live DB approval before rendering,
 * rejecting revoked or stale sessions on the next request while keeping sign-in and the waiting page reachable.
 */
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const session = await getServerSession(authOptions)
  if (!session?.user) {
    redirect('/auth/signin')
  }
  if (!isAdminEmail(session.user.email)) {
    redirect('/builder')
  }
  const notApproved = await requireApprovedUser()
  if (notApproved) {
    if (notApproved.status === 401) {
      redirect('/auth/signin')
    }
    if (notApproved.status === 403) {
      redirect(waitingPagePath())
    }
    return (
      <main className="min-h-screen flex items-center justify-center p-6">
        <p className="text-sm text-muted-foreground">
          Could not verify account approval. Please try again.
        </p>
      </main>
    )
  }
  return <>{children}</>
}
