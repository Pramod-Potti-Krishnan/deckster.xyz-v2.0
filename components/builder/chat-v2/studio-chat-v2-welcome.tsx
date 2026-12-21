"use client"

// PK-2012-L slice D (NEXT_PUBLIC_STUDIO_CHAT_V2, default off): the welcome states of the Studio chat thread, drawn from the approved design page (U2 first visit, U3 an open deck with no history).
// studio-welcome.tsx renders these only with the switch on (marked lines); with it off none of this is reached. They keep the welcome's own outer markers (data-studio-director-welcome, data-studio-first-run,
// data-studio-first-run-starters, the width marker) because the page's layout rules and its scroll-to-top read them; everything inside carries data-studio-chat-v2-welcome-* markers, so the stylesheet
// (studio-chat-v2-welcome.css) can only match what the switch draws. A starter only asks for an editable draft (onDraftPrompt, the same handler as before); nothing is sent.
import React, { type ReactNode } from "react"
import { AlignLeft, Layers, Lightbulb, ListChecks, PenLine, RotateCw, type LucideIcon } from "lucide-react"
import { CHAT_V2_MAYA_PHOTO } from "@/lib/studio-chat-v2"
import { MID_D_STARTER_ICONS, MID_D_WORDS, midDEyebrow, midDHint, midDWelcomeKind } from "@/lib/studio-chat-v2-mid-d"
import "./studio-chat-v2-welcome.css"
import { companionWords, useStudioCompanion } from "@/hooks/use-studio-companion" // CHAT-V2-FIX-K (PK-2012-P slice K, F10; NEXT_PUBLIC_STUDIO_CHAT_V2, default off): the conversation's companion

export interface StudioChatV2Starter {
  id: string
  label: string
  detail: string
  prompt: string
}

const ICONS: Record<string, LucideIcon> = { Lightbulb, ListChecks, AlignLeft, PenLine, RotateCw }
const ICON_PROPS = { size: 16, strokeWidth: 1.8, "aria-hidden": true } as const
/** CHAT-V2-FIX-K: the two parts that name the conversation's companion read it in parts of their own (memo), so the welcome's own parts stay hook-free, as slice D drew them. */
const ChatV2CompanionPhoto = React.memo(function ChatV2CompanionPhoto() { return <img src={useStudioCompanion().photo} alt="" width={44} height={44} decoding="async" /> }) // CHAT-V2-FIX-K: the companion's photo, 44 px
const ChatV2CompanionBusyHint = React.memo(function ChatV2CompanionBusyHint() { return <>{companionWords(useStudioCompanion().name).busyHint}</> }) // CHAT-V2-FIX-K: the busy line names the companion (text only: the hint keeps its one live region)

/** Maya's photo, 44 px with the teal ring (decorative: the heading says what the panel is). */
function Photo() {
  return (
    <span data-studio-chat-v2-welcome-photo="true" aria-hidden="true">
      <ChatV2CompanionPhoto />{/* CHAT-V2-FIX-K: the conversation's companion (was Maya, fixed) */}
    </span>
  )
}

function Heading({ children }: { children: ReactNode }) {
  // not an h2 element: the older welcome rules (serif, centred, 30-42 px) are keyed to `[data-studio-director-welcome] h2` and would fight the design's sizes
  return <div role="heading" aria-level={2} data-studio-chat-v2-welcome-heading="true">{children}</div>
}

/** The three starters, as cards: a line icon, the label and the line under it. Busy: disabled (the hint says why). */
function Starters({ starters, busy, onDraftPrompt }: { starters: readonly StudioChatV2Starter[]; busy: boolean; onDraftPrompt: (text: string) => void }) {
  return (
    <div data-studio-chat-v2-welcome-starters="true">
      {starters.map(({ id, label, detail, prompt }) => {
        const Icon = ICONS[MID_D_STARTER_ICONS[id] ?? ""]
        return (
          <button
            key={id}
            type="button"
            data-studio-chat-v2-starter={id}
            disabled={busy}
            aria-label={`Draft a starter: ${label}`}
            onClick={() => { if (!busy) onDraftPrompt(prompt) }}
          >
            {Icon ? <Icon {...ICON_PROPS} /> : <span aria-hidden="true" />}
            <strong>{label}</strong>
            <small>{detail}</small>
          </button>
        )
      })}
    </div>
  )
}

function Hint({ text }: { text: string | null }) {
  if (text === MID_D_WORDS.busyHint) return <p data-studio-chat-v2-welcome-hint="true" aria-live="polite"><ChatV2CompanionBusyHint /></p> // CHAT-V2-FIX-K: the same element as below (one live region), its words naming the companion
  return text ? <p data-studio-chat-v2-welcome-hint="true" aria-live="polite">{text}</p> : null
}

/** The first-run head (STUDIO_FIRST_RUN_V2): Maya's photo, the heading and one line of help. The starters follow in StudioChatV2FirstRunStarters. */
function FirstRunHead({ widthProps }: { widthProps?: Record<string, string | undefined> }) {
  return (
    <section data-studio-director-welcome="true" data-studio-first-run="true" data-studio-chat-v2-welcome="first-run" {...widthProps} aria-label={MID_D_WORDS.firstRunLabel}>
      <Photo />
      <Heading>{MID_D_WORDS.heading}</Heading>
      <p data-studio-chat-v2-welcome-help="true">{MID_D_WORDS.help}</p>
    </section>
  )
}

export interface StudioChatV2WelcomeProps {
  onDraftPrompt?: (text: string) => void
  connectionState?: string
  busy?: boolean
  presentationContext?: { title?: string | null; slideCount?: number | null }
  firstRun?: boolean
  starters: readonly StudioChatV2Starter[]
  continuationStarters: readonly StudioChatV2Starter[]
  /** The welcome's own width marker (studioWelcomeWidthProps), spread on the first-run head. */
  widthProps?: Record<string, string | undefined>
  connectionLabels?: Record<string, string>
}

/** U2 / U3 in one component: the first-run head alone (its starters come later, in the thread), a new deck's one-block welcome, or an open deck's. */
export function StudioChatV2Welcome({ onDraftPrompt, connectionState, busy = false, presentationContext, firstRun = false, starters, continuationStarters, widthProps, connectionLabels }: StudioChatV2WelcomeProps) {
  const continuing = Boolean(presentationContext)
  const kind = midDWelcomeKind({ firstRun, continuing })
  if (kind === "first-run") return <FirstRunHead widthProps={widthProps} />
  return (
    <section
      data-studio-director-welcome="true"
      data-studio-chat-v2-welcome={kind}
      aria-label={continuing ? MID_D_WORDS.continuingLabel : MID_D_WORDS.firstRunLabel}
    >
      {continuing ? (
        <div data-studio-chat-v2-welcome-eyebrow="true"><Layers size={13} strokeWidth={1.8} aria-hidden="true" /><span>{midDEyebrow(presentationContext?.slideCount)}</span></div>
      ) : <Photo />}
      <Heading>{continuing ? MID_D_WORDS.continuingHeading : MID_D_WORDS.heading}</Heading>
      <p data-studio-chat-v2-welcome-help="true">{continuing ? MID_D_WORDS.continuingHelp : MID_D_WORDS.help}</p>
      {onDraftPrompt && (
        <>
          <Starters starters={continuing ? continuationStarters : starters} busy={busy} onDraftPrompt={onDraftPrompt} />
          <Hint text={midDHint({ busy, kind })} />
        </>
      )}
      {connectionState && <p data-studio-chat-v2-welcome-connection="true" data-connection-state={connectionState} role="status">{connectionLabels?.[connectionState] ?? connectionState}</p>}
    </section>
  )
}

/** The first-run starters, placed after the head (and after Director's greeting where it is drawn): the same three cards, the hint under them, and the stage's quiet actions (`children`). */
export function StudioChatV2FirstRunStarters({ onDraftPrompt, busy = false, starters, children }: { onDraftPrompt?: (text: string) => void; busy?: boolean; starters: readonly StudioChatV2Starter[]; children?: ReactNode }) {
  return (
    <section data-studio-first-run-starters="true" data-studio-chat-v2-welcome="starters" aria-label={MID_D_WORDS.startersLabel}>
      {onDraftPrompt && (
        <>
          <Starters starters={starters} busy={busy} onDraftPrompt={onDraftPrompt} />
          <Hint text={midDHint({ busy, kind: "first-run" })} />
        </>
      )}
      {children}
    </section>
  )
}
