import Link from "next/link"
import { redirect } from "next/navigation"
import { STUDIO_VOICE_CALL_CC_ENABLED } from "@/lib/studio-voice-call-cc"

export default function AccountSettingsPage() {
  if (!STUDIO_VOICE_CALL_CC_ENABLED) {
    redirect("/settings/profile")
  }
  return (
    <div className="mx-auto max-w-2xl space-y-6 py-8 px-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Account</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Manage your account profile and companion preferences.
        </p>
      </div>
      <div className="divide-y rounded-lg border bg-card text-card-foreground">
        <Link
          href="/settings/profile"
          className="flex items-center justify-between gap-4 px-4 py-3.5 text-sm hover:bg-muted/50 transition-colors"
        >
          <span className="font-medium">Profile &amp; display name</span>
          <span className="text-muted-foreground">Open Profile →</span>
        </Link>
        <Link
          href="/settings/profile#companions"
          data-studio-account-companions-link="true"
          className="flex items-center justify-between gap-4 px-4 py-3.5 text-sm hover:bg-muted/50 transition-colors"
        >
          <span className="font-medium">Companions &amp; voice</span>
          <span className="text-muted-foreground">
            Manage your companions, voices, and custom presenter settings in Profile →
          </span>
        </Link>
      </div>
    </div>
  )
}
