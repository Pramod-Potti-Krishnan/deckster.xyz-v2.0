import Link from 'next/link'
import { notFound } from 'next/navigation'
import { StudioAvatarCreationForm } from '@/components/studio-avatar-spawn/creation-access-context'
import { STUDIO_MY_COMPANIONS_ENABLED } from '@/lib/studio-my-companions'
import { avatarCreationOwner } from '../creation-access'

export default async function StudioCompanionCreatePage() {
  if (!STUDIO_MY_COMPANIONS_ENABLED) notFound()

  const owner = await avatarCreationOwner()
  if (!owner) notFound()

  return (
    <>
      <div className="mx-auto max-w-2xl px-6 pt-6">
        <Link href="/studio/companions">Back to my companions</Link>
      </div>
      <StudioAvatarCreationForm owner={owner} />
    </>
  )
}
