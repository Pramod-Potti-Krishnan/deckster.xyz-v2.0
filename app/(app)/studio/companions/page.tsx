"use client"
// FRONTEND-2 (B66, AVATAR-SPAWN): "My companions" and the "Create my avatar" create / pick / delete flow, a MOCK (no network, no image call, no paid call; the photo is never stored).
// Off (NEXT_PUBLIC_STUDIO_AVATAR_SPAWN not exactly "true", or the Studio shell off): 404, as before this change. The flow, its state and its words are in components/studio-avatar-spawn/.
import { notFound } from "next/navigation"
import { useAuth } from "@/hooks/use-auth"
import { STUDIO_AVATAR_SPAWN_ENABLED } from "@/lib/studio-avatar-spawn"
import { useAvatarCreationAccess } from "@/components/studio-avatar-spawn/creation-access-context"
import { StudioAvatarSpawnApp } from "@/components/studio-avatar-spawn/studio-avatar-spawn-app"
import { STUDIO_MY_COMPANIONS_ENABLED } from "@/lib/studio-my-companions" // MY-COMPANIONS
import { MyCompanionsPage } from "@/components/studio-avatar-spawn/my-companions-page" // MY-COMPANIONS
import { redirect } from "next/navigation" // PROFILE-COMPANIONS
const STUDIO_PROFILE_COMPANIONS_ENABLED = process.env.NEXT_PUBLIC_STUDIO_PROFILE_COMPANIONS_ENABLED === "true" // PROFILE-COMPANIONS
const STUDIO_STOCK_ONLY_ENABLED = process.env.NEXT_PUBLIC_STUDIO_STOCK_ONLY_ENABLED === "true"

export default function StudioCompanionsPage() {
  if (STUDIO_PROFILE_COMPANIONS_ENABLED) redirect("/settings/profile#companions") // PROFILE-COMPANIONS
  if (STUDIO_STOCK_ONLY_ENABLED) return notFound()
  // MY-COMPANIONS: The owner list remains the landing view. Live creation has a separate entry from that list.
  if (STUDIO_MY_COMPANIONS_ENABLED) return <MyCompanionsPage /> // MY-COMPANIONS
  if (!STUDIO_AVATAR_SPAWN_ENABLED) notFound()
  return <CompanionsBody />
}

function CompanionsBody() {
  const { user } = useAuth()
  const canCreate = useAvatarCreationAccess()
  if (process.env.NEXT_PUBLIC_STUDIO_AVATAR_SPAWN_LIVE === "true" && !canCreate) notFound()
  return <StudioAvatarSpawnApp userId={user?.id ?? null} />
}
