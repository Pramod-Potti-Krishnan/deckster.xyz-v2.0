"use client"

import Link from "next/link"
import { useAuth } from "@/hooks/use-auth"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Globe, Lock, Mail } from "lucide-react"
import "@/components/settings/studio-security.css"

// Force dynamic rendering to prevent build-time errors
export const dynamic = "force-dynamic"

// NEXT_PUBLIC_STUDIO_LAUNCH_WORDING (default off): launched wording instead of promises and developer-speak; off, this file is exactly as before.
const LAUNCH_WORDING = process.env.NEXT_PUBLIC_STUDIO_LAUNCH_WORDING === "true"

const SUPPORT_EMAIL = "support@deckster.xyz"
const ACCOUNT_DELETION_MAILTO =
  "mailto:support@deckster.xyz?subject=Account%20deletion%20request"

export default function SecuritySettingsPage() {
  const { user, isLoading, isAuthenticated } = useAuth()
  const owner = user?.id || null
  const accessReady = !!(owner && isAuthenticated && !isLoading)
  const accessLoading = isLoading
  const studioShell = process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === "true"

  const contents = (
    <>
      <Card data-studio-security-card={studioShell ? "authentication" : undefined}>
        <CardHeader data-studio-security-header={studioShell ? "true" : undefined}>
          <CardTitle>Authentication</CardTitle>
          <CardDescription>Manage how you sign in to your account</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4" data-studio-security-body={studioShell ? "true" : undefined}>
          <div className="flex items-center justify-between rounded-lg border p-4" data-studio-security-row={studioShell ? "true" : undefined}>
            <div className="flex items-center gap-3">
              <Globe className="h-5 w-5 text-muted-foreground" />
              <div>
                <p className="font-medium">Google Sign-In</p>
                <p className="text-sm text-muted-foreground">{accessReady ? "Currently signed in with Google" : accessLoading ? "Verifying your sign-in…" : "Your sign-in could not be verified."}</p>
              </div>
            </div>
            <span className={`text-sm ${accessReady ? "text-green-600" : "text-muted-foreground"}`} data-studio-security-connected={studioShell && accessReady ? "true" : undefined}>{accessReady ? "Connected" : accessLoading ? "Checking…" : "Unverified"}</span>
          </div>

          <div className="flex items-center justify-between rounded-lg border p-4" data-studio-security-row={studioShell ? "true" : undefined}>
            <div className="flex items-center gap-3">
              <Lock className="h-5 w-5 text-muted-foreground" />
              <div>
                <p className="font-medium">Two-Factor Authentication</p>
                <p className="text-sm text-muted-foreground">
                  {LAUNCH_WORDING ? "Two-step verification comes from your Google account. Deckster does not add a second factor of its own." : <>Your Google account&apos;s 2FA protects your sign-in.
                  App-level TOTP is planned for a future release.</>}
                </p>
              </div>
            </div>
            <Badge variant="outline" className="text-muted-foreground" data-studio-security-planned={studioShell ? "true" : undefined}>
              {LAUNCH_WORDING ? "Via Google" : "Planned"}
            </Badge>
          </div>
        </CardContent>
      </Card>

      <Card data-studio-security-card={studioShell ? "account-deletion" : undefined}>
        <CardHeader data-studio-security-header={studioShell ? "true" : undefined}>
          <CardTitle>Account deletion</CardTitle>
          <CardDescription>Support will verify your identity before removing your account.</CardDescription>
        </CardHeader>
        <CardContent data-studio-security-body={studioShell ? "true" : undefined}>
          <div className="flex items-center justify-between gap-4 rounded-lg border p-4" data-studio-security-row={studioShell ? "true" : undefined}>
            <div className="flex items-center gap-3">
              <Mail className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
              <div>
                <p className="font-medium">Account deletion by request</p>
                <p className="text-sm text-muted-foreground">
                  Email{" "}
                  <a href={ACCOUNT_DELETION_MAILTO} className="underline underline-offset-2">
                    {SUPPORT_EMAIL}
                  </a>{" "}
                  or visit{" "}
                  <Link href="/help" className="underline underline-offset-2">
                    Help
                  </Link>{" "}
                  to request removal of your account and associated data.
                </p>
              </div>
            </div>
            <Button
              variant="outline"
              className={studioShell ? "h-auto min-h-8 shrink-0 rounded-md px-3 py-1.5 text-xs" : "shrink-0"}
              asChild
            >
              <a href={ACCOUNT_DELETION_MAILTO}>Request account deletion</a>
            </Button>
          </div>
        </CardContent>
      </Card>
    </>
  )
  return studioShell ? <div data-studio-security="true">{contents}</div> : contents
}
