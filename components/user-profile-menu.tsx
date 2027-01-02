"use client"

import { useCallback, useEffect, useState, useRef, type ReactNode } from "react"
import { useRouter } from "next/navigation"
import { useAuth } from "@/hooks/use-auth"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useStudioAboutReplay } from "@/components/builder/studio-introduction"
import { StudioAboutDialog } from "@/components/studio-about-dialog"
import { VersionHistoryMenuItem } from "@/components/version-history-menu-item" // VERSION-HISTORY-V2
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import {
  Settings,
  Moon,
  Sun,
  HelpCircle,
  Info,
  LogOut,
  LayoutDashboard,
  Brain,
  ChevronRight,
  ChevronDown,
  ExternalLink,
  Clock,
} from "lucide-react"
import { useTheme } from "next-themes"
import { cn } from "@/lib/utils"
import { StudioNavigationHint } from "@/components/layout/studio-navigation-hint"
import { StudioProfileMenuP2 } from "@/components/user-profile-menu-p2"
import { STUDIO_P2_POLISH_ENABLED } from "@/lib/studio-p2-polish"
import {
  formatCreditsWithUnit,
  isStudioUsagePageOn,
  refusalCopy,
  spendableCreditsView,
  type SpendableQuotaInput,
} from "@/lib/studio-billing-usage"
import "./user-profile-studio-v4.css"
import { studioPhoneMenuCloseFocus } from "@/lib/studio-phone-polish" // PHONE-POLISH

// ---------------------------------------------------------------------------
// Inline quota bar — shows daily + weekly remaining % as thin progress bars
// ---------------------------------------------------------------------------

interface QuotaSnapshot extends SpendableQuotaInput {
  tier?: string
  tierLabel: string
  remainingPct: { daily: number; weekly: number; monthly?: number }
  flags: { dailyNear: boolean; dailyAt: boolean; weeklyNear: boolean; weeklyAt: boolean; monthlyNear?: boolean; monthlyAt?: boolean }
  walletBalanceCents?: number
  resetAt?: { daily: string; weekly: string; monthly?: string }
  caps?: { dailyCents: number; weeklyCents: number; monthlyCents?: number }
  spent?: { dailyCents: number; weeklyCents: number; monthlyCents?: number }
}

function formatResetTime(isoString: string): string {
  const d = new Date(isoString)
  const now = new Date()
  const diffMs = d.getTime() - now.getTime()
  const diffH = Math.round(diffMs / (1000 * 60 * 60))
  if (diffH <= 24) {
    return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
  }
  return d.toLocaleDateString([], { month: "short", day: "numeric" })
}

function formatRemainingTime(isoString: string): string {
  const d = new Date(isoString)
  const now = new Date()
  const diffMs = d.getTime() - now.getTime()
  if (diffMs <= 0) return "now"
  const diffH = Math.floor(diffMs / (1000 * 60 * 60))
  if (diffH < 1) return "<1h"
  return `${diffH}h`
}

function UsageRemaining({ data, isExpanded, onToggle }: { data: QuotaSnapshot; isExpanded: boolean; onToggle: () => void }) {
  const dailyPct = Math.round(Math.max(0, Math.min(1, data.remainingPct.daily)) * 100)
  const weeklyPct = Math.round(Math.max(0, Math.min(1, data.remainingPct.weekly)) * 100)

  return (
    <div>
      <button
        data-studio-v4-profile-role="usage"
        onClick={(e) => { e.preventDefault(); e.stopPropagation(); onToggle() }}
        className="flex w-full items-center gap-2 px-2 py-1.5 text-sm hover:bg-accent hover:text-accent-foreground rounded-sm cursor-pointer"
      >
        <Clock className="h-4 w-4 text-muted-foreground" />
        <span>Usage remaining</span>
        <span className="ml-auto">
          {isExpanded
            ? <ChevronDown className="h-4 w-4 text-muted-foreground" />
            : <ChevronRight className="h-4 w-4 text-muted-foreground" />
          }
        </span>
      </button>
      {isExpanded && (
        <div className="pl-8 pr-3 pb-1">
          <div className="flex items-center justify-between py-1.5 text-sm">
            <span className="text-muted-foreground w-14">{data.resetAt ? formatRemainingTime(data.resetAt.daily) : "Daily"}</span>
            <span className="tabular-nums font-medium w-12 text-center">{dailyPct}%</span>
            <span className="text-muted-foreground tabular-nums w-16 text-right">{data.resetAt ? formatResetTime(data.resetAt.daily) : ""}</span>
          </div>
          <div className="flex items-center justify-between py-1.5 text-sm">
            <span className="text-muted-foreground w-14">Weekly</span>
            <span className="tabular-nums font-medium w-12 text-center">{weeklyPct}%</span>
            <span className="text-muted-foreground tabular-nums w-16 text-right">{data.resetAt ? formatResetTime(data.resetAt.weekly) : ""}</span>
          </div>
          <a
            data-studio-v4-profile-role="upgrade"
            href="/billing"
            className="flex items-center justify-between py-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
          >
            <span>Upgrade for more usage</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      )}
    </div>
  )
}

function UsageRemainingCredits({
  data,
  failed,
  isExpanded,
  onToggle,
  onRetry,
  onNavigate,
}: {
  data: QuotaSnapshot | null
  failed: boolean
  isExpanded: boolean
  onToggle: () => void
  onRetry: () => void
  onNavigate: (path: string) => void
}) {
  const creditView = !failed && data ? spendableCreditsView(data) : null
  if (failed || (data && !creditView)) {
    return (
      <div className="px-2 py-1.5 text-sm" data-testid="account-menu-usage-unavailable" role="status">
        <div className="flex items-center justify-between gap-2">
          <span className="text-muted-foreground">Usage unavailable</span>
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault()
              e.stopPropagation()
              onRetry()
            }}
            className="rounded border px-2 py-0.5 text-xs font-medium hover:bg-accent"
          >
            Retry
          </button>
        </div>
      </div>
    )
  }
  if (!creditView) return null
  const remainingPct = creditView.allowanceRemainingFraction !== null ? Math.round(creditView.allowanceRemainingFraction * 100) : 0
  return (
    <div>
      <button
        data-studio-v4-profile-role="usage"
        onClick={(e) => {
          e.preventDefault()
          e.stopPropagation()
          onToggle()
        }}
        className="flex w-full items-center gap-2 px-2 py-1.5 text-sm hover:bg-accent hover:text-accent-foreground rounded-sm cursor-pointer"
      >
        <Clock className="h-4 w-4 text-muted-foreground" />
        <span>Usage remaining</span>
        <span className="ml-auto">
          {isExpanded ? <ChevronDown className="h-4 w-4 text-muted-foreground" /> : <ChevronRight className="h-4 w-4 text-muted-foreground" />}
        </span>
      </button>
      {isExpanded && (
        <div className="pl-8 pr-3 pb-1 space-y-1.5">
          {creditView.hasAllowanceCap && (
            <div>
              <div className="flex items-center justify-between py-1 text-xs">
                <span className="text-muted-foreground">Plan credits left</span>
                <span className="tabular-nums font-medium">{formatCreditsWithUnit(creditView.allowanceRemainingCents)}</span>
              </div>
              <div
                className="h-1.5 rounded bg-muted overflow-hidden"
                role="progressbar"
                aria-label="Plan credits left"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={remainingPct}
              >
                <div className="h-full bg-primary" style={{ width: `${remainingPct}%` }} />
              </div>
              {creditView.resetLabel && <p className="mt-0.5 text-[11px] text-muted-foreground">{creditView.resetLabel}</p>}
            </div>
          )}
          <div className="flex items-center justify-between py-1 text-xs">
            <span className="text-muted-foreground">Top-up credits</span>
            <span className="tabular-nums font-medium">{formatCreditsWithUnit(creditView.walletCents)}</span>
          </div>
          {creditView.blocked && creditView.refusalKind && (
            <p className="text-xs text-destructive" data-refusal-reason={creditView.refusalReason ?? undefined}>
              {refusalCopy(creditView.refusalKind, creditView.tier).title}
            </p>
          )}
          <a
            href="/usage"
            onClick={(e) => {
              e.preventDefault()
              onNavigate("/usage")
            }}
            className="flex items-center justify-between py-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
          >
            <span>View usage</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
          <a
            data-studio-v4-profile-role="upgrade"
            href="/billing"
            className="flex items-center justify-between py-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
          >
            <span>Upgrade for more usage</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

export function UserProfileMenu({ studioLabels = false, studioPalette = false, sessionUsage, returnFocusOnClose = true /* PHONE-POLISH */ }: { studioLabels?: boolean; studioPalette?: boolean; sessionUsage?: ReactNode; returnFocusOnClose?: boolean /* PHONE-POLISH */ } = {}) {
  const { user, logout, isLoading } = useAuth()
  const router = useRouter()
  const { theme, setTheme } = useTheme()
  const [isOpen, setIsOpen] = useState(false)
  const [aboutOpen, setAboutOpen] = useState(false)
  const accountTrigger = useRef<HTMLButtonElement>(null)
  const menuCloseFocus = returnFocusOnClose === false ? (event: Event) => studioPhoneMenuCloseFocus(event, accountTrigger.current, document.activeElement) : undefined // PHONE-POLISH: set only by the phone More sheet (flag on); undefined everywhere else, so Radix returns the focus to the avatar as it always did
  const aboutReplay = useStudioAboutReplay({ onOpenChange: setAboutOpen, restoreFocus: () => accountTrigger.current?.focus() })
  const [quota, setQuota] = useState<QuotaSnapshot | null>(null)
  // NEXT_PUBLIC_STUDIO_P2_POLISH (PP-6): the last quota read failed. Only set with the flag on, so the capacity card can say "Usage unavailable" instead of silently not being there.
  const [quotaFailed, setQuotaFailed] = useState(false)
  const [isUsageExpanded, setIsUsageExpanded] = useState(false)
  const usagePageOn = isStudioUsagePageOn()
  const studioProfile = process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' && studioPalette
  // PASS2 PRO-02/03/04/05/06/07/08/10 (NEXT_PUBLIC_STUDIO_P2_PROFILE_MENU, default off, only where the Studio account presentation is on): the mockup's menu body.
  const p2Menu = studioProfile && process.env.NEXT_PUBLIC_STUDIO_P2_PROFILE_MENU === 'true'
  const versionHistoryRow = process.env.NEXT_PUBLIC_STUDIO_VERSION_HISTORY_V2 === 'true' ? <VersionHistoryMenuItem key="version-history" chevron={p2Menu} /> : null // VERSION-HISTORY-V2: exact flag; the row itself renders nothing unless a deck is on screen (Studio), so never on the library pages

  // Fetch quota when dropdown opens (lightweight GET, cached by React state)
  const fetchQuota = useCallback(async () => {
    try {
      const res = usagePageOn ? await fetch("/api/usage/quota", { cache: "no-store" }) : await fetch("/api/usage/quota")
      if (res.ok) {
        const data = await res.json()
        if (usagePageOn) {
          setQuota({
            tier: data.tier,
            tierLabel: data.tierLabel,
            remainingPct: data.remainingPct,
            flags: data.flags,
            walletBalanceCents: data.walletBalanceCents,
            resetAt: data.resetAt,
            caps: data.caps,
            spent: data.spent,
          })
          setQuotaFailed(false)
        } else {
          setQuota({
            tierLabel: data.tierLabel,
            remainingPct: data.remainingPct,
            flags: data.flags,
            resetAt: data.resetAt,
            caps: data.caps,
            spent: data.spent,
          })
          if (STUDIO_P2_POLISH_ENABLED) setQuotaFailed(false)
        }
      } else if (usagePageOn) {
        setQuota(null)
        setQuotaFailed(true)
      } else if (STUDIO_P2_POLISH_ENABLED) setQuotaFailed(true)
    } catch {
      // Non-fatal — dropdown still works without bars
      if (usagePageOn) {
        setQuota(null)
        setQuotaFailed(true)
      } else if (STUDIO_P2_POLISH_ENABLED) setQuotaFailed(true)
    }
  }, [usagePageOn])

  useEffect(() => {
    if (isOpen) fetchQuota()
  }, [isOpen, fetchQuota])

  if (isLoading || !user) {
    return (
      <div data-studio-profile-loading={studioProfile ? "true" : undefined} className="h-10 w-10 rounded-full bg-gray-200 animate-pulse" />
    )
  }

  const userInitials = user.name
    ?.split(" ")
    .map((n: string) => n[0])
    .join("")
    .toUpperCase()
    .slice(0, 2) || "U"

  const handleNavigation = (path: string) => {
    router.push(path)
    setIsOpen(false)
  }

  const handleLogout = async () => {
    await logout()
    setIsOpen(false)
  }

  const toggleTheme = () => {
    setTheme(theme === "dark" ? "light" : "dark")
  }

  return (
    <>
    <DropdownMenu open={isOpen} onOpenChange={setIsOpen}>
      <StudioNavigationHint enabled={studioLabels} label="Account menu">
        <DropdownMenuTrigger asChild>
          <Button
            ref={accountTrigger} data-studio-profile-trigger={studioProfile ? "true" : undefined}
            aria-label={studioLabels ? "Open account menu" : undefined}
            variant="ghost"
            className="relative h-10 w-10 p-0 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-full"
          >
            <Avatar data-studio-profile-avatar={studioProfile ? "true" : undefined} className="h-10 w-10 border-2 border-gray-200 dark:border-gray-700">
              <AvatarImage
                src={user.image || undefined}
                alt={user.name || "User avatar"}
              />
              <AvatarFallback data-studio-profile-fallback={studioProfile ? "true" : undefined} className="bg-gradient-to-br from-purple-500 to-blue-500 text-white font-medium">
                {userInitials}
              </AvatarFallback>
            </Avatar>
          </Button>
        </DropdownMenuTrigger>
      </StudioNavigationHint>
      {p2Menu ? <StudioProfileMenuP2 name={user.name} email={user.email} image={user.image} initials={userInitials} tierLabel={quota?.tierLabel} sessionTier={user.tier} quotaFailed={quotaFailed} sessionUsage={sessionUsage} quota={quota} theme={theme} onTheme={setTheme} onNavigate={handleNavigation} onAbout={() => { setIsOpen(false); setAboutOpen(true) }} onLogout={handleLogout} {...(usagePageOn ? { onRetryQuota: fetchQuota } : {})} {...(versionHistoryRow ? { versionHistoryRow /* VERSION-HISTORY-V2 */ } : {})} {...(menuCloseFocus ? { onCloseAutoFocus: menuCloseFocus } : {}) /* PHONE-POLISH */} /> : (
      <DropdownMenuContent data-studio-v4-profile={studioPalette ? "true" : undefined} data-studio-profile-fidelity={studioProfile ? "true" : undefined} side={studioProfile ? "right" : undefined} sideOffset={studioProfile ? 8 : undefined} align="end" className="w-64" {...(menuCloseFocus ? { onCloseAutoFocus: menuCloseFocus } : {}) /* PHONE-POLISH */}>
        <DropdownMenuLabel data-studio-profile-identity={studioProfile ? "true" : undefined} className="font-normal">
          <div className="flex flex-col space-y-1">
            <div className="flex items-center gap-2">
              <p data-studio-profile-name={studioProfile ? "true" : undefined} className="text-sm font-medium leading-none">{user.name}</p>
              {quota && (
                <Badge
                  data-studio-v4-profile-role="tier"
                  variant="outline"
                  className="h-4 border-purple-200 bg-purple-50 px-1.5 py-0 text-[9px] font-semibold uppercase tracking-wide text-purple-700 dark:border-purple-800 dark:bg-purple-950/40 dark:text-purple-300"
                >
                  {quota.tierLabel}
                </Badge>
              )}
            </div>
            <p data-studio-profile-email={studioProfile ? "true" : undefined} className="text-xs leading-none text-muted-foreground">
              {user.email}
            </p>
          </div>
        </DropdownMenuLabel>
        {process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' && sessionUsage && <div data-studio-session-usage="true" role="group" aria-label="Current session token usage">{sessionUsage}</div>}

        <DropdownMenuSeparator data-studio-v4-profile-role="separator" />

        <DropdownMenuItem data-studio-v4-profile-role="item" onClick={() => handleNavigation("/dashboard")}>
          <LayoutDashboard className="mr-2 h-4 w-4" />
          <span>Dashboard</span>
        </DropdownMenuItem>

        <DropdownMenuItem data-studio-v4-profile-role="item" onClick={() => handleNavigation("/knowledge")}>
          <Brain className="mr-2 h-4 w-4" />
          <span>Knowledge</span>
        </DropdownMenuItem>

        <DropdownMenuItem data-studio-v4-profile-role="item" onClick={() => handleNavigation("/settings")}>
          <Settings className="mr-2 h-4 w-4" />
          <span>Settings</span>
        </DropdownMenuItem>
        {usagePageOn && (
          <DropdownMenuItem data-studio-v4-profile-role="item" data-testid="account-menu-usage-link" onClick={() => handleNavigation("/usage")}>
            <Clock className="mr-2 h-4 w-4" />
            <span>Usage</span>
          </DropdownMenuItem>
        )}
        {versionHistoryRow}{/* VERSION-HISTORY-V2: null with the flag off, so no node */}

        <DropdownMenuItem data-studio-v4-profile-role="item" onClick={toggleTheme}>
          {theme === "dark" ? (
            <>
              <Sun className="mr-2 h-4 w-4" />
              <span>Light Mode</span>
            </>
          ) : (
            <>
              <Moon className="mr-2 h-4 w-4" />
              <span>Dark Mode</span>
            </>
          )}
        </DropdownMenuItem>

        <DropdownMenuItem data-studio-v4-profile-role="item" onClick={() => handleNavigation("/help")}>
          <HelpCircle className="mr-2 h-4 w-4" />
          <span>Help</span>
        </DropdownMenuItem>

        {process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' && <DropdownMenuItem data-studio-v4-profile-role="item" onSelect={event => { event.preventDefault(); setIsOpen(false); setAboutOpen(true) }}><Info className="mr-2 h-4 w-4" /><span>About Studio</span></DropdownMenuItem>}

        {usagePageOn ? (
          (quota || quotaFailed) && (
            <>
              <DropdownMenuSeparator data-studio-v4-profile-role="separator" />
              <UsageRemainingCredits
                data={quota}
                failed={quotaFailed}
                isExpanded={isUsageExpanded}
                onToggle={() => setIsUsageExpanded(v => !v)}
                onRetry={() => {
                  setIsUsageExpanded(true)
                  void fetchQuota()
                }}
                onNavigate={handleNavigation}
              />
            </>
          )
        ) : (
          quota && (
            <>
              <DropdownMenuSeparator data-studio-v4-profile-role="separator" />
              <UsageRemaining data={quota} isExpanded={isUsageExpanded} onToggle={() => setIsUsageExpanded(v => !v)} />
            </>
          )
        )}

        <DropdownMenuSeparator data-studio-v4-profile-role="separator" />

        <DropdownMenuItem data-studio-v4-profile-role="danger" onClick={handleLogout} className="text-red-600 dark:text-red-400">
          <LogOut className="mr-2 h-4 w-4" />
          <span>Sign Out</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
      )}
    </DropdownMenu>
    {process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' && <StudioAboutDialog open={aboutOpen} onOpenChange={setAboutOpen} onCloseAutoFocus={aboutReplay.onCloseAutoFocus} onReplay={aboutReplay.intro ? aboutReplay.requestFromAbout : undefined} replayEnabled={aboutReplay.intro?.availableIgnoringOwnAboutModal} />}
    </>
  )
}
