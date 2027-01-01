"use client"

import Link from "next/link"
import { useAuth } from "@/hooks/use-auth"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Label } from "@/components/ui/label"
import { Separator } from "@/components/ui/separator"
import { Badge } from "@/components/ui/badge"
import { Eye, Download, Mail } from "lucide-react"
import "@/components/settings/studio-privacy.css"

// Force dynamic rendering to prevent build-time errors
export const dynamic = "force-dynamic"

// NEXT_PUBLIC_STUDIO_LAUNCH_WORDING (default off): launched wording instead of promises and developer-speak; off, this file is exactly as before.
const LAUNCH_WORDING = process.env.NEXT_PUBLIC_STUDIO_LAUNCH_WORDING === "true"

const EXPORT_JSON_LABEL = "Export"
const SUPPORT_EMAIL = "support@deckster.xyz"
const ACCOUNT_DELETION_MAILTO =
  "mailto:support@deckster.xyz?subject=Account%20deletion%20request"

export default function PrivacySettingsPage() {
  return process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === "true"
    ? <StudioPrivacySettingsPage />
    : <ClassicPrivacySettingsPage />
}

function StudioPrivacySettingsPage() {
  const { user, isLoading, isAuthenticated } = useAuth()
  const owner = user?.id && isAuthenticated && !isLoading ? user.id : null
  return <StudioAccountPrivacy key={owner ?? "signed-out"} owner={owner} authLoading={isLoading} />
}

function StudioAccountPrivacy({ owner, authLoading }: { owner: string | null; authLoading: boolean }) {
  return (
    <div data-studio-privacy="true">
      <Card className="sp-card">
        <CardHeader className="sp-header">
          <CardTitle>Privacy Settings</CardTitle>
          <CardDescription>Control how your data is used and who can see your information</CardDescription>
        </CardHeader>
        <CardContent className="sp-body">
          <div className="sp-row">
            <div>
              <Label><Eye className="h-4 w-4" aria-hidden="true" />Profile Visibility</Label>
              <p>
                {LAUNCH_WORDING
                  ? "Your profile is private. Public profiles and team sharing are not available."
                  : "Your profile is private. Public profiles and team sharing are planned for a future release."}
              </p>
            </div>
            <Badge variant="outline" className="sp-planned">
              {LAUNCH_WORDING ? "Private" : "Planned"}
            </Badge>
          </div>
        </CardContent>
      </Card>

      <Card className="sp-card">
        <CardHeader className="sp-header">
          <CardTitle>Data Management</CardTitle>
          <CardDescription>Export your account data or request account deletion</CardDescription>
        </CardHeader>
        <CardContent className="sp-body">
          <div className="sp-export">
            <Download className="h-5 w-5" aria-hidden="true" />
            <div>
              <strong>Export Your Data (JSON)</strong>
              <p>
                Downloads a JSON export of your profile, chats, file details and billing history. To download slides (PowerPoint or PDF), open each deck in{" "}
                <Link href="/dashboard" className="underline underline-offset-2">
                  Your decks
                </Link>
                .
              </p>
              {!authLoading && !owner && (
                <p role="status">
                  <Link href="/auth/signin" className="underline underline-offset-2">
                    Sign in
                  </Link>{" "}
                  to download your account export.
                </p>
              )}
            </div>
            {owner ? (
              <Button className="sp-action" variant="outline" asChild>
                <a href="/api/account/export">{EXPORT_JSON_LABEL}</a>
              </Button>
            ) : (
              <Button className="sp-action" variant="outline" disabled>
                {EXPORT_JSON_LABEL}
              </Button>
            )}
          </div>

          <Separator className="my-4" />

          <div className="sp-export">
            <Mail className="h-5 w-5" aria-hidden="true" />
            <div>
              <strong>Account Deletion</strong>
              <p>
                Self-service account deletion is paused while support handles complete removal across all services. Email{" "}
                <a href={ACCOUNT_DELETION_MAILTO} className="underline underline-offset-2">
                  {SUPPORT_EMAIL}
                </a>{" "}
                or visit{" "}
                <Link href="/help" className="underline underline-offset-2">
                  Help
                </Link>{" "}
                so our team can verify your identity and confirm erasure.
              </p>
            </div>
            <Button className="sp-action" variant="outline" asChild>
              <a href={ACCOUNT_DELETION_MAILTO}>Request account deletion</a>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

function ClassicPrivacySettingsPage() {
  const { user, isLoading, isAuthenticated } = useAuth()
  const owner = user?.id && isAuthenticated && !isLoading ? user.id : null

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Privacy Settings</CardTitle>
          <CardDescription>
            Control how your data is used and who can see your information
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label className="flex items-center gap-2">
                <Eye className="h-4 w-4" />
                Profile Visibility
              </Label>
              <p className="text-sm text-muted-foreground">
                {LAUNCH_WORDING ? "Your profile is private. Public profiles and team sharing are not available." : <>Your profile is private. Public profiles and team sharing are
                planned for a future release.</>}
              </p>
            </div>
            <Badge variant="outline" className="text-muted-foreground">
              {LAUNCH_WORDING ? "Private" : "Planned"}
            </Badge>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Data Management</CardTitle>
          <CardDescription>Export your account data or request account deletion</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between gap-4 rounded-lg border p-4">
            <div className="flex items-center gap-3">
              <Download className="h-5 w-5 shrink-0 text-muted-foreground" />
              <div>
                <p className="font-medium">Export Your Data (JSON)</p>
                <p className="text-sm text-muted-foreground">
                  Downloads a JSON export of your profile, chats, file details and billing history. To download slides (PowerPoint or PDF), open each deck in{" "}
                  <Link href="/dashboard" className="underline underline-offset-2">
                    Your decks
                  </Link>
                  .
                </p>
                {!isLoading && !owner && (
                  <p className="mt-1 text-sm text-muted-foreground" role="status">
                    <Link href="/auth/signin" className="underline underline-offset-2">
                      Sign in
                    </Link>{" "}
                    to download your account export.
                  </p>
                )}
              </div>
            </div>
            {owner ? (
              <Button variant="outline" className="shrink-0" asChild>
                <a href="/api/account/export">{EXPORT_JSON_LABEL}</a>
              </Button>
            ) : (
              <Button variant="outline" className="shrink-0" disabled>
                {EXPORT_JSON_LABEL}
              </Button>
            )}
          </div>

          <div className="flex items-center justify-between gap-4 rounded-lg border p-4">
            <div className="flex items-center gap-3">
              <Mail className="h-5 w-5 shrink-0 text-muted-foreground" />
              <div>
                <p className="font-medium">Account Deletion</p>
                <p className="text-sm text-muted-foreground">
                  Self-service account deletion is paused while support handles complete removal across all services. Email{" "}
                  <a href={ACCOUNT_DELETION_MAILTO} className="underline underline-offset-2">
                    {SUPPORT_EMAIL}
                  </a>{" "}
                  or visit{" "}
                  <Link href="/help" className="underline underline-offset-2">
                    Help
                  </Link>{" "}
                  so our team can verify your identity and confirm erasure.
                </p>
              </div>
            </div>
            <Button variant="outline" className="shrink-0" asChild>
              <a href={ACCOUNT_DELETION_MAILTO}>Request account deletion</a>
            </Button>
          </div>
        </CardContent>
      </Card>
    </>
  )
}
