import Link from 'next/link'
import { notFound } from 'next/navigation'
import { StudioAvatarCreationForm } from '@/components/studio-avatar-spawn/creation-access-context'
import { STUDIO_MY_COMPANIONS_ENABLED } from '@/lib/studio-my-companions'
import { avatarCreationOwner } from '../creation-access'
import { STUDIO_COMPANION_PAYMENT_CLIENT_ENABLED } from '@/lib/companion-generation-payment' // G-PAY-1
import { CompanionPaymentGate } from '@/components/studio-companion-payment/companion-payment-gate' // G-PAY-1

const STUDIO_STOCK_ONLY_ENABLED = process.env.NEXT_PUBLIC_STUDIO_STOCK_ONLY_ENABLED === 'true'

export default async function StudioCompanionCreatePage() {
  if (STUDIO_STOCK_ONLY_ENABLED) return notFound()
  if (!STUDIO_MY_COMPANIONS_ENABLED) notFound()

  const owner = await avatarCreationOwner()
  if (!owner) notFound()

  return (
    <>
      <div className="mx-auto max-w-2xl px-6 pt-6">
        <Link href="/studio/companions">Back to my companions</Link>
      </div>
      {STUDIO_COMPANION_PAYMENT_CLIENT_ENABLED ? <CompanionPaymentGate /> : null}
      <StudioAvatarCreationForm owner={owner} />
    </>
  )
}
