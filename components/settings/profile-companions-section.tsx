"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Lock, Play, Square, SlidersHorizontal, Check } from "lucide-react"
import { useAuth } from "@/hooks/use-auth"
import {
  DEFAULT_PRIMARY_COMPANION_ID,
  FALLBACK_PORTRAIT_URL,
  PRESENTER_PACE_OPTIONS,
  PRESENTER_TYPE_OPTIONS,
  PROFILE_DISPLAY_NAME_MAX,
  PROFILE_PREVIEW_MAX_MS,
  PROFILE_VOICE_OPTIONS,
  STUDIO_PROFILE_COMPANIONS_ENABLED,
  buildProfileCompanionCards,
  defaultVoiceForPresenterType,
  fetchProfileCompanions,
  isUserCompanionId,
  saveCompanionPresenterProfile,
  savePrimaryCompanion,
  voiceSampleUrl,
  type CompanionPresenterProfile,
  type OwnedCompanionRecord,
  type PresenterPace,
  type PresenterType,
  type ProfileCompanionBase,
  type ProfileCompanionCard,
  type ProfileCompanionsFetch,
  type ProfileVoiceId,
} from "@/lib/studio-profile-companions"
import {
  isHumanCompanionUatOrigin,
  releasedHumanCompanionPortrait,
  RELEASED_HUMAN_COMPANION_IDS,
  RELEASED_HUMAN_COMPANIONS,
  studioCompanionOn,
  withCompanionChoice,
} from "@/lib/studio-companion"

const STUDIO_STOCK_ONLY_ENABLED =
  process.env.NEXT_PUBLIC_STUDIO_STOCK_ONLY_ENABLED === "true"
const STUDIO_SILENT_PUBLISH_ENABLED = (() => {
  try {
    return process.env.NEXT_PUBLIC_STUDIO_SILENT_PUBLISH_ENABLED === "true"
  } catch {
    return false
  }
})()

const NO_HUMAN_PROFILES: readonly ProfileCompanionBase[] = []
const HUMAN_PROFILES: readonly ProfileCompanionBase[] = RELEASED_HUMAN_COMPANION_IDS.map((id) => {
  const { name, voice } = RELEASED_HUMAN_COMPANIONS[id]
  return {
    id, name, kind: "stock", voiceId: voice,
    voiceLabel: PROFILE_VOICE_OPTIONS.find((option) => option.id === voice)?.label ?? "",
    portraitUrl: releasedHumanCompanionPortrait(id),
    presenterProfile: null,
  }
})

interface AccountCompanionState {
  session: symbol
  ownedCompanions: OwnedCompanionRecord[]
  primaryCompanionId: string
  loaded: boolean
  pilotTaoAvailable?: true
  pilotHumanAvailable?: true
}

interface EditorDraft {
  cardId: string
  displayName: string
  presenterType: PresenterType | ""
  voiceId: ProfileVoiceId | ""
  pace: PresenterPace
}

export interface ProfileCompanionsSectionProps {
  variant?: "studio" | "legacy"
  fetchImpl?: ProfileCompanionsFetch
}

export function ProfileCompanionsSection({
  variant = "studio",
  fetchImpl,
}: ProfileCompanionsSectionProps) {
  if (!STUDIO_PROFILE_COMPANIONS_ENABLED) return null
  return <ProfileCompanionsInner variant={variant} fetchImpl={fetchImpl} />
}

function ProfileCompanionsInner({
  variant,
  fetchImpl,
}: {
  variant: "studio" | "legacy"
  fetchImpl?: ProfileCompanionsFetch
}) {
  const { user, isLoading, isAuthenticated } = useAuth()
  const accountId =
    !isLoading && isAuthenticated && typeof user?.id === "string" && user.id.trim().length > 0
      ? user.id.trim()
      : null

  // Fresh symbol per authenticated account: immediately clears prior account's private companions
  // during render before effect cleanup runs (AV-G5.6 privacy guard).
  const sessionToken = useMemo(() => (accountId === null ? null : Symbol()), [accountId])
  const humanProfiles = studioCompanionOn() && isHumanCompanionUatOrigin() ? HUMAN_PROFILES : NO_HUMAN_PROFILES

  const [accountState, setAccountState] = useState<AccountCompanionState | null>(null)
  const [savingPrimaryId, setSavingPrimaryId] = useState<string | null>(null)
  const [savingProfileId, setSavingProfileId] = useState<string | null>(null)
  const [statusMessage, setStatusMessage] = useState<string>("")
  const [errorMessage, setErrorMessage] = useState<string>("")
  const [previewingId, setPreviewingId] = useState<string | null>(null)
  const [failedPortraits, setFailedPortraits] = useState<Record<string, boolean>>({})
  const [editor, setEditor] = useState<EditorDraft | null>(null)

  const audioRef = useRef<HTMLAudioElement | null>(null)
  const previewTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const stopPreview = useCallback(() => {
    if (previewTimerRef.current !== null) {
      clearTimeout(previewTimerRef.current)
      previewTimerRef.current = null
    }
    if (audioRef.current) {
      try {
        audioRef.current.pause()
        audioRef.current.currentTime = 0
      } catch {
        // ignore audio reset error
      }
      audioRef.current = null
    }
    setPreviewingId(null)
  }, [])

  useEffect(() => {
    stopPreview()
    setEditor(null)
    setStatusMessage("")
    setErrorMessage("")
    setFailedPortraits({})

    if (sessionToken === null) {
      setAccountState(null)
      return
    }

    let active = true
    void withCompanionChoice(fetchProfileCompanions(fetchImpl, humanProfiles), fetchImpl).then((result) => { // CHAT-V2-FIX-K2: the same read; with the Studio chat on, the primary is what the chat will use (Maya until chosen)
      if (!active) return
      setAccountState({
        session: sessionToken,
        ownedCompanions: STUDIO_STOCK_ONLY_ENABLED ? [] : result.ownedCompanions,
        primaryCompanionId:
          STUDIO_STOCK_ONLY_ENABLED && isUserCompanionId(result.primaryCompanionId)
            ? DEFAULT_PRIMARY_COMPANION_ID
            : result.primaryCompanionId,
        loaded: true,
        pilotTaoAvailable: result.pilotTaoAvailable,
        pilotHumanAvailable: result.pilotHumanAvailable,
      })
    })

    return () => {
      active = false
    }
  }, [sessionToken, fetchImpl, humanProfiles, stopPreview])

  useEffect(() => {
    return () => {
      stopPreview()
    }
  }, [stopPreview])

  const currentOwned =
    !STUDIO_STOCK_ONLY_ENABLED && sessionToken !== null && accountState?.session === sessionToken
      ? accountState.ownedCompanions
      : []
  const rawPrimaryId =
    sessionToken !== null && accountState?.session === sessionToken
      ? accountState.primaryCompanionId
      : DEFAULT_PRIMARY_COMPANION_ID
  const currentPrimaryId =
    STUDIO_STOCK_ONLY_ENABLED && isUserCompanionId(rawPrimaryId)
      ? DEFAULT_PRIMARY_COMPANION_ID
      : rawPrimaryId

  const pilotTaoAvailable = sessionToken !== null && accountState?.session === sessionToken &&
    accountState.pilotTaoAvailable === true
  const pilotHumanCards = sessionToken !== null && accountState?.session === sessionToken &&
    accountState.pilotHumanAvailable === true ? humanProfiles : NO_HUMAN_PROFILES

  const cards = useMemo(
    () =>
      buildProfileCompanionCards({
        ownedCompanions: currentOwned,
        requestedPrimaryId: currentPrimaryId,
        pilotTaoAvailable,
        pilotHumanCards,
      }),
    [currentOwned, currentPrimaryId, pilotTaoAvailable, pilotHumanCards],
  )

  const handlePreview = useCallback(
    (card: ProfileCompanionCard) => {
      if (STUDIO_SILENT_PUBLISH_ENABLED) {
        stopPreview()
        return
      }
      if (previewingId === card.id) {
        stopPreview()
        return
      }
      stopPreview()
      setErrorMessage("")
      const url = voiceSampleUrl(card.voiceId)
      if (typeof Audio === "undefined") return
      try {
        const audio = new Audio(url)
        audioRef.current = audio
        setPreviewingId(card.id)
        const onStop = () => {
          if (audioRef.current === audio) stopPreview()
        }
        audio.addEventListener?.("ended", onStop)
        audio.addEventListener?.("error", onStop)
        previewTimerRef.current = setTimeout(() => {
          if (audioRef.current === audio) stopPreview()
        }, PROFILE_PREVIEW_MAX_MS)
        const playResult = audio.play?.()
        if (playResult && typeof playResult.catch === "function") {
          playResult.catch(() => {
            if (audioRef.current === audio) stopPreview()
          })
        }
      } catch {
        stopPreview()
      }
    },
    [previewingId, stopPreview],
  )

  const handleMakePrimary = useCallback(
    async (card: ProfileCompanionCard) => {
      if (card.isPrimary || savingPrimaryId !== null || sessionToken === null) return
      if (STUDIO_STOCK_ONLY_ENABLED && (card.kind !== "stock" || isUserCompanionId(card.id))) return
      setSavingPrimaryId(card.id)
      setErrorMessage("")
      setStatusMessage("")
      const res = await savePrimaryCompanion(card.id, fetchImpl, pilotHumanCards)
      setSavingPrimaryId(null)
      if (!res.ok) {
        setErrorMessage(res.error || "Could not save your primary companion. Please try again.")
        return
      }
      setAccountState((prev) => {
        if (!prev || prev.session !== sessionToken) {
          return {
            session: sessionToken,
            ownedCompanions: currentOwned,
            primaryCompanionId: res.primaryCompanionId,
            loaded: true,
          }
        }
        return { ...prev, primaryCompanionId: res.primaryCompanionId }
      })
      setStatusMessage(`${card.name} is now your primary companion.`)
    },
    [savingPrimaryId, sessionToken, fetchImpl, currentOwned, pilotHumanCards],
  )

  const openEditor = useCallback((card: ProfileCompanionCard) => {
    if (STUDIO_STOCK_ONLY_ENABLED || card.kind !== "private") return
    setErrorMessage("")
    setStatusMessage("")
    const existing = card.presenterProfile
    setEditor({
      cardId: card.id,
      displayName: existing?.displayName ?? card.name,
      presenterType: existing?.presenterType ?? "",
      voiceId: existing?.voiceId ?? "",
      pace: existing?.pace ?? "normal",
    })
  }, [])

  const handleTypeSelect = useCallback((nextType: PresenterType) => {
    setEditor((prev) => {
      if (!prev) return prev
      return {
        ...prev,
        presenterType: nextType,
        voiceId: defaultVoiceForPresenterType(nextType),
      }
    })
  }, [])

  const handleSaveProfile = useCallback(
    async (card: ProfileCompanionCard) => {
      if (STUDIO_STOCK_ONLY_ENABLED || !editor || editor.cardId !== card.id || sessionToken === null) return
      if (!editor.presenterType || !editor.voiceId) return
      setSavingProfileId(card.id)
      setErrorMessage("")
      setStatusMessage("")
      const payload: CompanionPresenterProfile = {
        presenterType: editor.presenterType,
        voiceId: editor.voiceId,
        pace: editor.pace,
        ...(editor.displayName.trim() ? { displayName: editor.displayName.trim() } : {}),
      }
      const res = await saveCompanionPresenterProfile(card.id, payload, fetchImpl)
      setSavingProfileId(null)
      if (!res.ok || !res.profile) {
        setErrorMessage(res.error || "Could not save presenter settings. Please try again.")
        return
      }
      const savedProfile = res.profile
      setAccountState((prev) => {
        if (!prev || prev.session !== sessionToken) return prev
        return {
          ...prev,
          ownedCompanions: prev.ownedCompanions.map((item) =>
            item.id === card.id
              ? {
                  ...item,
                  displayName: savedProfile.displayName ?? item.displayName,
                  presenterProfile: savedProfile,
                }
              : item,
          ),
        }
      })
      setEditor(null)
      setStatusMessage(`Saved presenter settings for ${savedProfile.displayName ?? card.name}.`)
    },
    [editor, sessionToken, fetchImpl],
  )

  const containerClass =
    variant === "studio"
      ? "min-w-0 overflow-x-hidden space-y-4 border-t border-border pt-6"
      : "min-w-0 overflow-x-hidden space-y-4"

  return (
    <section
      id="companions"
      data-profile-companions-section="true"
      aria-labelledby="profile-companions-heading"
      className={containerClass}
    >
      <div className="space-y-1">
        <h3
          id="profile-companions-heading"
          className="text-base font-semibold tracking-tight text-foreground"
        >
          Companions
        </h3>
        <p className="text-sm text-muted-foreground">
          Choose one primary companion used as your default in calls and presentations.
        </p>
      </div>

      {statusMessage && (
        <p role="status" className="text-sm font-medium text-emerald-700 dark:text-emerald-400">
          {statusMessage}
        </p>
      )}
      {errorMessage && (
        <p role="alert" className="text-sm font-medium text-red-700 dark:text-red-400">
          {errorMessage}
        </p>
      )}

      <div
        data-profile-companions-grid="true"
        className="grid min-w-0 grid-cols-1 gap-4 md:grid-cols-3 xl:grid-cols-4"
      >
        {cards.map((card) => {
          const isEditing = editor?.cardId === card.id
          const isPreviewing = previewingId === card.id
          const portraitSrc = failedPortraits[card.id]
            ? FALLBACK_PORTRAIT_URL
            : card.portraitUrl
          const canSaveProfile = Boolean(
            isEditing && editor?.presenterType && editor?.voiceId && savingProfileId === null,
          )

          return (
            <article
              key={card.id}
              data-companion-card={card.id}
              data-companion-kind={card.kind}
              data-companion-primary={card.isPrimary ? "true" : "false"}
              className={
                card.isPrimary
                  ? "flex min-w-0 flex-col justify-between rounded-xl border-2 border-indigo-600 bg-card p-4 shadow-sm ring-2 ring-indigo-600 ring-offset-2 ring-offset-background"
                  : "flex min-w-0 flex-col justify-between rounded-xl border border-border bg-card p-4 shadow-sm"
              }
            >
              <div className="space-y-3">
                <div className="relative overflow-hidden rounded-lg bg-muted aspect-[4/3]">
                  <img
                    src={portraitSrc}
                    alt={`${card.name} companion portrait`}
                    className="h-full w-full object-cover"
                    loading="lazy"
                    onError={() => {
                      setFailedPortraits((prev) =>
                        prev[card.id] ? prev : { ...prev, [card.id]: true },
                      )
                    }}
                  />
                  {card.isPrimary && (
                    <span
                      data-companion-primary-badge="true"
                      className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-indigo-700 px-2.5 py-0.5 text-xs font-semibold tracking-wide text-white shadow-sm"
                    >
                      <Check className="h-3 w-3" aria-hidden="true" />
                      PRIMARY
                    </span>
                  )}
                </div>

                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="truncate text-sm font-semibold text-foreground">
                      {card.name}
                    </h4>
                    {card.kind === "private" ? (
                      <span
                        data-companion-tag="private"
                        className="inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2 py-0.5 text-xs font-medium text-foreground"
                      >
                        <Lock className="h-3 w-3" aria-hidden="true" />
                        Private
                      </span>
                    ) : (
                      <span
                        data-companion-tag="stock"
                        className="inline-flex items-center rounded-full border border-border bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground"
                      >
                        Stock
                      </span>
                    )}
                  </div>
                  <p
                    data-companion-voice-label={card.id}
                    className="text-xs text-muted-foreground"
                  >
                    {card.voiceLabel}
                  </p>
                </div>
              </div>

              <div className="mt-4 flex flex-col gap-2">
                {card.id === 'tao' ? (
                  <a href="/studio/avatar-pilot" className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-border bg-background px-3 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted">
                    Preview motion
                  </a>
                ) : !STUDIO_SILENT_PUBLISH_ENABLED ? <button
                  type="button"
                  data-companion-preview={card.id}
                  onClick={() => handlePreview(card)}
                  aria-label={isPreviewing ? `Stop preview for ${card.name}` : `Preview ${card.name}`}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-border bg-background px-3 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted"
                >
                  {isPreviewing ? (
                    <>
                      <Square className="h-4 w-4" aria-hidden="true" />
                      Stop preview
                    </>
                  ) : (
                    <>
                      <Play className="h-4 w-4" aria-hidden="true" />
                      Preview
                    </>
                  )}
                </button> : null}

                {!card.isPrimary && (
                  <button
                    type="button"
                    data-companion-make-primary={card.id}
                    disabled={savingPrimaryId !== null}
                    onClick={() => void handleMakePrimary(card)}
                    className="inline-flex min-h-[44px] w-full items-center justify-center rounded-lg bg-indigo-700 px-3 py-2 text-sm font-semibold text-white transition-colors hover:bg-indigo-800 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {savingPrimaryId === card.id ? "Saving…" : "Make primary"}
                  </button>
                )}

                {card.kind === "private" && !isEditing && (
                  <button
                    type="button"
                    data-companion-edit-profile={card.id}
                    onClick={() => openEditor(card)}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-border bg-background px-3 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted"
                  >
                    <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
                    Edit profile
                  </button>
                )}
              </div>

              {card.kind === "private" && isEditing && editor && (
                <div
                  data-companion-profile-editor={card.id}
                  className="mt-4 space-y-3 border-t border-border pt-4"
                >
                  <div className="space-y-1">
                    <label
                      htmlFor={`companion-name-${card.id}`}
                      className="block text-xs font-medium text-foreground"
                    >
                      Display name
                    </label>
                    <input
                      id={`companion-name-${card.id}`}
                      type="text"
                      maxLength={PROFILE_DISPLAY_NAME_MAX}
                      value={editor.displayName}
                      onChange={(event) =>
                        setEditor((prev) =>
                          prev ? { ...prev, displayName: event.target.value } : prev,
                        )
                      }
                      className="min-h-[44px] w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground"
                    />
                  </div>

                  <fieldset className="space-y-1.5">
                    <legend className="text-xs font-medium text-foreground">
                      Presenter type
                    </legend>
                    <div className="flex flex-wrap gap-1.5">
                      {PRESENTER_TYPE_OPTIONS.map((option) => {
                        const selected = editor.presenterType === option.id
                        return (
                          <button
                            key={option.id}
                            type="button"
                            disabled={!option.enabled}
                            aria-pressed={option.enabled ? selected : undefined}
                            onClick={() => {
                              if (option.enabled && (option.id === "man" || option.id === "woman" || option.id === "neutral")) {
                                handleTypeSelect(option.id)
                              }
                            }}
                            className={
                              !option.enabled
                                ? "min-h-[44px] cursor-not-allowed rounded-md border border-border bg-muted px-2.5 py-1.5 text-xs text-muted-foreground opacity-60"
                                : selected
                                  ? "min-h-[44px] rounded-md border border-indigo-700 bg-indigo-700 px-2.5 py-1.5 text-xs font-semibold text-white"
                                  : "min-h-[44px] rounded-md border border-border bg-background px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-muted"
                            }
                          >
                            {option.label}
                          </button>
                        )
                      })}
                    </div>
                  </fieldset>

                  <fieldset className="space-y-1.5">
                    <legend className="text-xs font-medium text-foreground">Voice</legend>
                    <div className="space-y-1.5">
                      {PROFILE_VOICE_OPTIONS.map((voice) => {
                        const selected = editor.voiceId === voice.id
                        return (
                          <button
                            key={voice.id}
                            type="button"
                            aria-pressed={selected}
                            onClick={() =>
                              setEditor((prev) => (prev ? { ...prev, voiceId: voice.id } : prev))
                            }
                            className={
                              selected
                                ? "flex min-h-[44px] w-full flex-col items-start rounded-md border-2 border-indigo-700 bg-indigo-50 px-3 py-2 text-left text-xs dark:bg-indigo-950/40"
                                : "flex min-h-[44px] w-full flex-col items-start rounded-md border border-border bg-background px-3 py-2 text-left text-xs hover:bg-muted"
                            }
                          >
                            <span className="font-semibold text-foreground">{voice.label}</span>
                            <span className="text-[11px] text-muted-foreground">
                              {voice.voiceTag}
                            </span>
                          </button>
                        )
                      })}
                    </div>
                  </fieldset>

                  <fieldset className="space-y-1.5">
                    <legend className="text-xs font-medium text-foreground">Speaking pace</legend>
                    <div className="flex flex-wrap gap-1.5">
                      {PRESENTER_PACE_OPTIONS.map((paceOpt) => {
                        const selected = editor.pace === paceOpt.id
                        return (
                          <button
                            key={paceOpt.id}
                            type="button"
                            aria-pressed={selected}
                            onClick={() =>
                              setEditor((prev) => (prev ? { ...prev, pace: paceOpt.id } : prev))
                            }
                            className={
                              selected
                                ? "min-h-[44px] rounded-md border border-indigo-700 bg-indigo-700 px-2.5 py-1.5 text-xs font-semibold text-white"
                                : "min-h-[44px] rounded-md border border-border bg-background px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-muted"
                            }
                          >
                            {paceOpt.label}
                          </button>
                        )
                      })}
                    </div>
                  </fieldset>

                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      data-companion-save-profile={card.id}
                      disabled={!canSaveProfile}
                      onClick={() => void handleSaveProfile(card)}
                      className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-lg bg-indigo-700 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-800 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {savingProfileId === card.id ? "Saving…" : "Save profile"}
                    </button>
                    <button
                      type="button"
                      data-companion-cancel-profile={card.id}
                      onClick={() => setEditor(null)}
                      className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-lg border border-border bg-background px-3 py-2 text-xs font-medium text-foreground hover:bg-muted"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </article>
          )
        })}
      </div>
    </section>
  )
}
