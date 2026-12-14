"use client"

import { useRef, useState } from "react"
import { useAuth } from "@/hooks/use-auth"
import { useSession } from "next-auth/react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Separator } from "@/components/ui/separator"
import { Badge } from "@/components/ui/badge"
import { Camera, Crown, Mail, Shield, Sparkles, User, Loader2 } from "lucide-react"
import Link from "next/link"
import "@/components/settings/studio-p2-account.css"
import { StudioProfilePage } from "@/components/settings/studio-p2-profile-page"
import { FirmLogoUploadField } from "@/components/settings/firm-logo-upload-field" // CARD4-FIRM-LOGO
import { ProfileCompanionsSection } from "@/components/settings/profile-companions-section" // PROFILE-COMPANIONS

// Force dynamic rendering to prevent build-time errors
export const dynamic = "force-dynamic"
const STUDIO_SHELL = process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === "true"
// PASS2 ACC-04 (NEXT_PUBLIC_STUDIO_P2_ACCOUNT, default off, Studio shell only): "Save" is the ink action colour (violet stays for AI and generation). Marker only; the rule is in studio-p2-account.css.
const STUDIO_P2_ACCOUNT = STUDIO_SHELL && process.env.NEXT_PUBLIC_STUDIO_P2_ACCOUNT === "true"
// PASS2 Profile page (NEXT_PUBLIC_STUDIO_P2_PROFILE_PAGE, default off, Studio shell only): the profile card in the shell's tokens with every state spoken. Anything else: the page below, untouched.
const STUDIO_P2_PROFILE_PAGE = STUDIO_SHELL && process.env.NEXT_PUBLIC_STUDIO_P2_PROFILE_PAGE === "true"
const FIRM_LOGO_UPLOAD_ENABLED = process.env.NEXT_PUBLIC_STUDIO_FIRM_LOGO_UPLOAD_ENABLED === "true" // CARD4-FIRM-LOGO
const STUDIO_PROFILE_COMPANIONS_ENABLED = process.env.NEXT_PUBLIC_STUDIO_PROFILE_COMPANIONS_ENABLED === "true" // PROFILE-COMPANIONS

export default function ProfileSettingsPage() {
  return STUDIO_P2_PROFILE_PAGE ? <StudioProfilePage /> : <LegacyProfileSettingsPage />
}

function LegacyProfileSettingsPage() {
  const { user, isLoading } = useAuth()
  const { update } = useSession()

  // Display-name editing state
  const [isEditing, setIsEditing] = useState(false)
  const [displayName, setDisplayName] = useState("")
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Avatar upload state
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [isUploading, setIsUploading] = useState(false)
  const [avatarError, setAvatarError] = useState<string | null>(null)

  if (isLoading) {
    return <div role={STUDIO_SHELL ? "status" : undefined} aria-busy={STUDIO_SHELL ? true : undefined} className="py-12 text-center text-sm text-muted-foreground">Loading…</div>
  }
  if (!user) return null

  const userInitials =
    user.name
      ?.split(" ")
      .map((n) => n[0])
      .join("")
      .toUpperCase()
      .slice(0, 2) || "U"

  const startEditing = () => {
    setDisplayName(user.name || "")
    setError(null)
    setIsEditing(true)
  }

  const cancelEditing = () => {
    setIsEditing(false)
    setError(null)
  }

  const handleSave = async () => {
    const name = displayName.trim()
    if (!name) {
      setError("Display name is required")
      return
    }
    setIsSaving(true)
    setError(null)
    try {
      const resp = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      })
      if (!resp.ok) {
        const body = await resp.json().catch(() => ({}))
        setError(body.error || "Failed to update profile")
        return
      }
      // Refresh the JWT-backed session so the new name shows everywhere
      // (header avatar, dropdown) without a re-login.
      await update({ name })
      setIsEditing(false)
    } catch (e) {
      console.error("Profile save error:", e)
      setError("Network error. Please try again.")
    } finally {
      setIsSaving(false)
    }
  }

  async function handleAvatarUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return

    setAvatarError(null)
    setIsUploading(true)

    try {
      const formData = new FormData()
      formData.append("avatar", file)

      const res = await fetch("/api/profile/avatar", {
        method: "POST",
        body: formData,
      })

      if (!res.ok) {
        const data = await res.json()
        throw new Error(data.error || "Upload failed")
      }

      const { image } = await res.json()

      // Refresh the JWT token with the new image URL
      await update({ image })
    } catch (err) {
      setAvatarError(err instanceof Error ? err.message : "Upload failed")
    } finally {
      setIsUploading(false)
      // Reset file input so re-selecting the same file triggers onChange
      if (fileInputRef.current) fileInputRef.current.value = ""
    }
  }

  return (
    <Card data-studio-settings-profile={STUDIO_SHELL ? "true" : undefined} data-studio-p2-account={STUDIO_P2_ACCOUNT ? "true" : undefined} aria-busy={STUDIO_SHELL ? isSaving || isUploading : undefined}>
      <CardHeader data-studio-settings-profile-header={STUDIO_SHELL ? "true" : undefined}>
        <div className="flex items-center justify-between">
          <CardTitle>Profile Information</CardTitle>
          {isEditing ? (
            <div className="flex items-center gap-2">
              <Button data-studio-settings-profile-cancel={STUDIO_SHELL ? "true" : undefined} variant="ghost" size="sm" onClick={cancelEditing} disabled={isSaving}>
                Cancel
              </Button>
              <Button data-studio-settings-profile-save={STUDIO_SHELL ? "true" : undefined} size="sm" onClick={handleSave} disabled={isSaving}>
                {isSaving ? "Saving…" : "Save"}
              </Button>
            </div>
          ) : (
            <Button data-studio-settings-profile-outline={STUDIO_SHELL ? "true" : undefined} variant="outline" size="sm" onClick={startEditing}>
              Edit Profile
            </Button>
          )}
        </div>
        <CardDescription>Your personal details and account information</CardDescription>
      </CardHeader>
      <CardContent data-studio-settings-profile-body={STUDIO_SHELL ? "true" : undefined} className="space-y-6">
        {/* Avatar */}
        <div data-studio-settings-profile-identity={STUDIO_SHELL ? "true" : undefined} className="flex items-center space-x-4">
          <div className="relative group">
            <Avatar className="h-20 w-20">
              <AvatarImage src={user.image || undefined} alt={user.name || "User avatar"} />
              <AvatarFallback className="bg-gradient-to-br from-purple-500 to-blue-500 text-xl font-medium text-white">
                {userInitials}
              </AvatarFallback>
            </Avatar>
            <button
              data-studio-settings-profile-upload={STUDIO_SHELL ? "true" : undefined}
              aria-busy={STUDIO_SHELL ? isUploading : undefined}
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploading}
              className="absolute inset-0 flex items-center justify-center rounded-full bg-black/50 opacity-0 transition-opacity group-hover:opacity-100 disabled:cursor-not-allowed"
              aria-label="Change avatar"
            >
              {isUploading ? (
                <Loader2 className="h-5 w-5 animate-spin text-white" />
              ) : (
                <Camera className="h-5 w-5 text-white" />
              )}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              className="hidden"
              onChange={handleAvatarUpload}
            />
          </div>
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <h3 className="text-lg font-medium">{user.name}</h3>
              {user.tier && user.tier !== "free" && (
                <Badge
                  className={
                    user.tier === "premium"
                      ? "bg-purple-100 text-purple-700 border-purple-200 dark:bg-purple-900/30 dark:text-purple-400"
                      : user.tier === "pro"
                        ? "bg-blue-100 text-blue-700 border-blue-200 dark:bg-blue-900/30 dark:text-blue-400"
                        : "bg-gray-100 text-gray-700 border-gray-200 dark:bg-gray-800 dark:text-gray-400"
                  }
                  data-studio-settings-profile-outline={STUDIO_SHELL ? "true" : undefined} variant="outline"
                >
                  {user.tier === "premium" && <Sparkles className="h-3 w-3 mr-1" />}
                  {user.tier === "pro" && <Crown className="h-3 w-3 mr-1" />}
                  {user.tier === "starter" && <Shield className="h-3 w-3 mr-1" />}
                  {user.tier === "premium" ? "Max" : <span className="capitalize">{user.tier}</span>}
                </Badge>
              )}
            </div>
            <p className="text-sm text-muted-foreground">{user.email}</p>
            {STUDIO_SHELL && isUploading && <p data-studio-settings-profile-status="true" role="status">Uploading your account photo…</p>}
            {avatarError && (
              <p data-studio-settings-profile-error={STUDIO_SHELL ? "true" : undefined} role={STUDIO_SHELL ? "alert" : undefined} className="text-xs text-red-600">{avatarError}</p>
            )}
          </div>
        </div>

        <Separator />

        {/* Fields */}
        <div data-studio-settings-profile-fields={STUDIO_SHELL ? "true" : undefined} className="grid gap-4">
          <div className="grid gap-2">
            <Label htmlFor={STUDIO_SHELL && isEditing ? "settings-profile-display-name" : undefined} className="flex items-center gap-2">
              <User className="h-4 w-4" />
              Display Name
            </Label>
            {isEditing ? (
              <>
                <Input
                  id={STUDIO_SHELL ? "settings-profile-display-name" : undefined}
                  autoComplete={STUDIO_SHELL ? "name" : undefined}
                  aria-invalid={STUDIO_SHELL ? Boolean(error) : undefined}
                  aria-describedby={STUDIO_SHELL ? `settings-profile-name-help${error ? " settings-profile-name-error" : ""}` : undefined}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Enter your display name"
                  maxLength={80}
                  disabled={isSaving}
                />
                {error && <p id={STUDIO_SHELL ? "settings-profile-name-error" : undefined} data-studio-settings-profile-error={STUDIO_SHELL ? "true" : undefined} role={STUDIO_SHELL ? "alert" : undefined} className="text-sm text-red-600">{error}</p>}
              </>
            ) : (
              <p className="text-sm">{user.name || "Not set"}</p>
            )}
            {STUDIO_SHELL && <p id="settings-profile-name-help" data-studio-settings-profile-help="true">Your account display name · up to 80 characters</p>}
          </div>

          <div className="grid gap-2">
            <Label className="flex items-center gap-2">
              <Mail className="h-4 w-4" />
              Email Address
            </Label>
            <p className="text-sm">{user.email}</p>
            <p className="text-xs text-muted-foreground">
              Email cannot be changed as it&apos;s linked to your Google account
            </p>
          </div>
        </div>

        <Separator />

        {FIRM_LOGO_UPLOAD_ENABLED && ( // CARD4-FIRM-LOGO
          <>
            <FirmLogoUploadField variant="legacy" />
            <Separator />
          </>
        )}

        {STUDIO_PROFILE_COMPANIONS_ENABLED && (<><ProfileCompanionsSection variant="legacy" /><Separator /></>)}{/* PROFILE-COMPANIONS */}
        {/* Subscription is owned by /billing — link out instead of duplicating */}
        <div data-studio-settings-profile-plan={STUDIO_SHELL ? "true" : undefined} className="flex items-center justify-between">
          <div>
            <p className="text-sm font-medium">Subscription</p>
            <p className="text-sm text-muted-foreground">
              Manage your plan, payment method, and invoices
            </p>
          </div>
          <Button data-studio-settings-profile-outline={STUDIO_SHELL ? "true" : undefined} variant="outline" asChild>
            <Link href="/billing">Manage</Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
