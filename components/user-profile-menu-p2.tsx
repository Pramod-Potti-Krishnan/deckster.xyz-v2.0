"use client"

import type { ReactNode } from "react"
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { ChevronRight, Command, CreditCard, HelpCircle, Info, LogOut, Monitor, Moon, SlidersHorizontal, Sun, UserRound } from "lucide-react"
import {
  STUDIO_APPEARANCE_OPTIONS,
  STUDIO_PROFILE_LAYOUT,
  STUDIO_PROFILE_WORDS,
  STUDIO_USAGE_WORDS,
  studioAppearanceChoice,
  studioAppearanceFromValue,
  studioUsageMeters,
  type StudioAppearance,
  type StudioProfileRowId,
  type StudioQuotaForMeters,
} from "@/lib/studio-profile-menu"
import { polishTierLabel, polishUsageState, POLISH_USAGE_UNAVAILABLE, STUDIO_P2_POLISH_ATTR, STUDIO_P2_POLISH_ENABLED } from "@/lib/studio-p2-polish"
import {
  formatCreditsWithUnit,
  isStudioUsagePageOn,
  refusalCopy,
  spendableCreditsView,
  type SpendableQuotaInput,
} from "@/lib/studio-billing-usage"
import "./user-profile-menu-p2.css"

// PASS2 PRO-02/03/04/05/06/07/08/10 (NEXT_PUBLIC_STUDIO_P2_PROFILE_MENU, default off): the Studio account menu as the accepted v4 mockup has it.
// Rendered by components/user-profile-menu.tsx in place of its own menu body; the quota read and the session usage strip come from there, so this
// file holds no state and no network.

const ROW_ICONS: Record<StudioProfileRowId, typeof UserRound> = {
  details: UserRound,
  settings: SlidersHorizontal,
  shortcuts: Command,
  billing: CreditCard,
  help: HelpCircle,
}

const APPEARANCE_ICONS: Record<StudioAppearance, typeof Sun> = { light: Sun, dark: Moon, system: Monitor }

export interface StudioProfileMenuP2Props {
  name?: string | null
  email?: string | null
  image?: string | null
  initials: string
  /** The plan badge: only once the quota read has returned, as in the original menu. */
  tierLabel?: string
  /** NEXT_PUBLIC_STUDIO_P2_POLISH (PP-6): the session's tier, the badge's fallback when the quota read gave no label, and whether the last quota read failed. */
  sessionTier?: string
  quotaFailed?: boolean
  sessionUsage?: ReactNode
  /** The quota read the menu already makes on open; the usage card appears once it returns (and has a readable share). */
  quota?: (StudioQuotaForMeters & SpendableQuotaInput) | null
  /** Optional retry handler when NEXT_PUBLIC_STUDIO_USAGE_PAGE is "true". */
  onRetryQuota?: () => void | Promise<void>
  /** The stored next-themes value. */
  theme?: string
  onTheme: (next: StudioAppearance) => void
  onNavigate: (path: string) => void
  onAbout: () => void
  onLogout: () => void | Promise<void>
  versionHistoryRow?: ReactNode // VERSION-HISTORY-V2: the Version history row (components/version-history-menu-item.tsx), set by the parent only with its flag on
  onCloseAutoFocus?: (event: Event) => void // PHONE-POLISH: set by the parent only inside the phone More sheet (flag on): the menu then does not return the focus to the avatar
}

/** PRO-03: the mockup's capacity card with the real daily and weekly shares, always open (no disclosure). */
function usageCard(
  quota: (StudioQuotaForMeters & SpendableQuotaInput) | null | undefined,
  onNavigate: (path: string) => void,
  failed?: boolean,
  onRetryQuota?: () => void | Promise<void>,
) {
  if (isStudioUsagePageOn()) {
    const creditView = !failed && quota ? spendableCreditsView(quota) : null
    if (failed || (quota && !creditView)) {
      return (
        <div
          data-studio-p2-usage="true"
          data-studio-p2-usage-unavailable="true"
          {...(STUDIO_P2_POLISH_ENABLED ? { [STUDIO_P2_POLISH_ATTR]: "true" } : {})}
          role="group"
          aria-label={STUDIO_USAGE_WORDS.title}
        >
          <p data-studio-p2-usage-title="true">{STUDIO_USAGE_WORDS.title}</p>
          <div data-studio-p2-usage-unavailable-line="true" role="status">
            <strong>Usage unavailable</strong>
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault()
                e.stopPropagation()
                void onRetryQuota?.()
              }}
              className="mt-1 inline-flex w-fit rounded border px-2 py-0.5 text-[10px] font-medium hover:bg-accent"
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
      <div data-studio-p2-usage="true" role="group" aria-label={STUDIO_USAGE_WORDS.title}>
        <p data-studio-p2-usage-title="true">{STUDIO_USAGE_WORDS.title}</p>
        {creditView.hasAllowanceCap && (
          <div data-studio-p2-meter="allowance">
            <div data-studio-p2-meter-head="true">
              <span>Plan credits left</span>
              <span>{formatCreditsWithUnit(creditView.allowanceRemainingCents)}</span>
            </div>
            <div
              data-studio-p2-meter-bar="true"
              role="progressbar"
              aria-label="Plan credits left"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={remainingPct}
            >
              <i style={{ width: `${remainingPct}%` }} />
            </div>
            {creditView.resetLabel && <small>{creditView.resetLabel}</small>}
          </div>
        )}
        <div data-studio-p2-meter="wallet">
          <div data-studio-p2-meter-head="true">
            <span>Top-up credits</span>
            <span>{formatCreditsWithUnit(creditView.walletCents)}</span>
          </div>
        </div>
        {creditView.blocked && creditView.refusalKind && (
          <small data-refusal-reason={creditView.refusalReason ?? undefined}>
            {refusalCopy(creditView.refusalKind, creditView.tier).title}
          </small>
        )}
        <DropdownMenuItem data-studio-v4-profile-role="item" data-studio-p2-row="usage" data-studio-p2-upgrade="true" onClick={() => onNavigate("/usage")}>
          <span>View usage</span>
          <ChevronRight data-studio-p2-chevron="true" />
        </DropdownMenuItem>
        <DropdownMenuItem data-studio-v4-profile-role="upgrade" data-studio-p2-upgrade="true" onClick={() => onNavigate(STUDIO_USAGE_WORDS.upgradeHref)}>
          <span>{STUDIO_USAGE_WORDS.upgrade}</span>
          <ChevronRight data-studio-p2-chevron="true" />
        </DropdownMenuItem>
      </div>
    )
  }
  const meters = studioUsageMeters(quota)
  if (STUDIO_P2_POLISH_ENABLED && polishUsageState({ meters: meters.length, hasQuota: Boolean(quota), failed: Boolean(failed) }) === "unavailable") {
    // PP-6: a read that failed (or had no readable share) is said, not left as a card that is simply not there.
    return (
      <div data-studio-p2-usage="true" data-studio-p2-usage-unavailable="true" {...{ [STUDIO_P2_POLISH_ATTR]: "true" }} role="group" aria-label={STUDIO_USAGE_WORDS.title}>
        <p data-studio-p2-usage-title="true">{STUDIO_USAGE_WORDS.title}</p>
        <p data-studio-p2-usage-unavailable-line="true" role="status"><strong>{POLISH_USAGE_UNAVAILABLE.line}</strong><small>{POLISH_USAGE_UNAVAILABLE.hint}</small></p>
      </div>
    )
  }
  if (meters.length === 0) return null
  return (
    <div data-studio-p2-usage="true" role="group" aria-label={STUDIO_USAGE_WORDS.title}>
      <p data-studio-p2-usage-title="true">{STUDIO_USAGE_WORDS.title}</p>
      {meters.map((meter) => (
        <div key={meter.id} data-studio-p2-meter={meter.id}>
          <div data-studio-p2-meter-head="true">
            <span>{meter.label}</span>
            <span>{meter.percent}% {STUDIO_USAGE_WORDS.left}</span>
          </div>
          <div data-studio-p2-meter-bar="true" role="progressbar" aria-label={`${meter.label} usage left`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={meter.percent}>
            <i style={{ width: `${meter.percent}%` }} />
          </div>
          {meter.reset && <small>{meter.reset}</small>}
        </div>
      ))}
      <DropdownMenuItem data-studio-v4-profile-role="upgrade" data-studio-p2-upgrade="true" onClick={() => onNavigate(STUDIO_USAGE_WORDS.upgradeHref)}>
        <span>{STUDIO_USAGE_WORDS.upgrade}</span>
        <ChevronRight data-studio-p2-chevron="true" />
      </DropdownMenuItem>
    </div>
  )
}

export function StudioProfileMenuP2({ name, email, image, initials, tierLabel, sessionTier, quotaFailed, sessionUsage, quota, onRetryQuota, theme, onTheme, onNavigate, onAbout, onLogout, versionHistoryRow, onCloseAutoFocus /* PHONE-POLISH */ }: StudioProfileMenuP2Props) { // VERSION-HISTORY-V2
  const usagePageOn = isStudioUsagePageOn()
  // PP-6: the plan badge no longer waits on (or dies with) the quota read; the session's tier, which that route reads too, stands in.
  const badgeLabel = STUDIO_P2_POLISH_ENABLED ? polishTierLabel(tierLabel, sessionTier) : tierLabel
  return (
    // PP-8: with the polish flag the menu root carries the marker the vertical-rhythm block at the end of user-profile-menu-p2.css is scoped to.
    <DropdownMenuContent data-studio-v4-profile="true" data-studio-profile-fidelity="true" data-studio-p2-profile="true" {...(STUDIO_P2_POLISH_ENABLED ? { [STUDIO_P2_POLISH_ATTR]: "true" } : {})} side="right" sideOffset={8} align="end" className="w-64" {...(onCloseAutoFocus ? { onCloseAutoFocus } : {}) /* PHONE-POLISH */}>
      <DropdownMenuLabel data-studio-profile-identity="true" data-studio-p2-identity="true" className="font-normal">
        <Avatar data-studio-p2-disc="true" className="h-9 w-9">
          <AvatarImage src={image || undefined} alt={name || "User avatar"} />
          <AvatarFallback data-studio-p2-disc-fallback="true">{initials}</AvatarFallback>
        </Avatar>
        <div data-studio-p2-identity-text="true">
          <p data-studio-profile-name="true" className="text-sm font-medium leading-none">{name}</p>
          <p data-studio-profile-email="true" className="text-xs leading-none text-muted-foreground">{email}</p>
        </div>
        {badgeLabel && (
          <Badge
            data-studio-v4-profile-role="tier"
            variant="outline"
            className="h-4 border-purple-200 bg-purple-50 px-1.5 py-0 text-[9px] font-semibold uppercase tracking-wide text-purple-700 dark:border-purple-800 dark:bg-purple-950/40 dark:text-purple-300"
          >
            {badgeLabel}
          </Badge>
        )}
      </DropdownMenuLabel>
      {usageCard(quota, onNavigate, quotaFailed, onRetryQuota)}
      {sessionUsage && <div data-studio-session-usage="true" role="group" aria-label="Current session token usage">{sessionUsage}</div>}

      <DropdownMenuSeparator data-studio-v4-profile-role="separator" />

      {STUDIO_PROFILE_LAYOUT.map((entry, index) => {
        if (entry.kind === "separator") return <DropdownMenuSeparator key={`separator-${index}`} data-studio-v4-profile-role="separator" />
        if (entry.kind === "appearance") {
          return (
            <div key="appearance" data-studio-p2-appearance-block="true">
              <DropdownMenuLabel id="studio-p2-appearance-label" data-studio-p2-eyebrow="true">{STUDIO_PROFILE_WORDS.appearance}</DropdownMenuLabel>
              <DropdownMenuRadioGroup
                data-studio-p2-appearance="true"
                aria-labelledby="studio-p2-appearance-label"
                value={studioAppearanceChoice(theme)}
                onValueChange={(value: string) => {
                  const next = studioAppearanceFromValue(value)
                  if (next) onTheme(next)
                }}
              >
                {STUDIO_APPEARANCE_OPTIONS.map((option) => {
                  const Icon = APPEARANCE_ICONS[option.value]
                  return (
                    <DropdownMenuRadioItem
                      key={option.value}
                      value={option.value}
                      title={option.hint}
                      data-studio-v4-profile-role="item"
                      data-studio-p2-appearance-option={option.value}
                      onSelect={(event) => event.preventDefault()}
                    >
                      <Icon aria-hidden="true" />
                      <span>{option.label}</span>
                    </DropdownMenuRadioItem>
                  )
                })}
              </DropdownMenuRadioGroup>
            </div>
          )
        }
        const Icon = ROW_ICONS[entry.id]
        const row = ( // VERSION-HISTORY-V2
          <DropdownMenuItem key={entry.id} data-studio-v4-profile-role="item" data-studio-p2-row={entry.id} onClick={() => onNavigate(entry.href)}>
            <Icon className="mr-2 h-4 w-4" />
            <span>{entry.label}</span>
            <ChevronRight data-studio-p2-chevron="true" />
          </DropdownMenuItem>
        )
        if (entry.id === "billing" && usagePageOn) {
          return [
            row,
            <DropdownMenuItem key="usage-nav" data-studio-v4-profile-role="item" data-studio-p2-row="usage-nav" onClick={() => onNavigate("/usage")}>
              <CreditCard className="mr-2 h-4 w-4" />
              <span>Usage</span>
              <ChevronRight data-studio-p2-chevron="true" />
            </DropdownMenuItem>,
          ]
        }
        return entry.id === "settings" && versionHistoryRow ? [row, versionHistoryRow] : row // VERSION-HISTORY-V2: the mockup's order, Settings then Version history
      })}

      <DropdownMenuItem data-studio-v4-profile-role="item" data-studio-p2-row="about" onSelect={(event) => { event.preventDefault(); onAbout() }}>
        <Info className="mr-2 h-4 w-4" />
        <span>{STUDIO_PROFILE_WORDS.about}</span>
        <ChevronRight data-studio-p2-chevron="true" />
      </DropdownMenuItem>

      <DropdownMenuSeparator data-studio-v4-profile-role="separator" />

      <DropdownMenuItem data-studio-v4-profile-role="danger" onClick={onLogout} className="text-red-600 dark:text-red-400">
        <LogOut className="mr-2 h-4 w-4" />
        <span>{STUDIO_PROFILE_WORDS.signOut}</span>
      </DropdownMenuItem>
    </DropdownMenuContent>
  )
}
