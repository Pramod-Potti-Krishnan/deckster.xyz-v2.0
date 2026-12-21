"use client"

/**
 * PK-2012-L slice B (NEXT_PUBLIC_STUDIO_CHAT_V2, default off): the parts every v2 card shares. R1 the frame (neutral, amber or red; a 15 px line icon and a 13 px heading, an optional small line on the
 * right), R2 + U10 the button row (the main button first; three, then "More": a list beside the button, a sheet from the bottom on a phone), the buttons (32 px to see, 44 px to touch, one line-icon weight).
 * Nothing here sends anything: every button calls the handler it is given.
 */
import React, { useEffect, useId, useRef, useState, type ReactNode } from "react"
import { createPortal } from "react-dom"
import { MoreHorizontal } from "lucide-react"
import { CHAT_V2_CARD_WORDS, chatV2SplitActions } from "@/lib/studio-chat-v2-cards"

export const CV2_ICON = { size: 15, strokeWidth: 1.8, "aria-hidden": true } as const
export const CV2_SMALL_ICON = { size: 14, strokeWidth: 1.8, "aria-hidden": true } as const

export type ChatV2Tone = "neutral" | "amber" | "red"

/** R1: the card. `attrs` are the card's own data attributes (and, for an ask, the attributes the voice call and the page's focus look for). */
export function ChatV2Card({ tone = "neutral", icon, heading, aside, role = "group", label, attrs, cardRef, children }: {
  tone?: ChatV2Tone
  icon: ReactNode
  heading: ReactNode
  aside?: ReactNode
  role?: string
  label: string
  attrs?: Record<string, string | undefined>
  cardRef?: React.Ref<HTMLDivElement>
  children?: ReactNode
}) {
  return (
    <div ref={cardRef} data-cv2-card="" data-cv2-tone={tone} role={role} aria-label={label} {...attrs}>
      <div data-cv2-card-head="">
        {icon}
        <span data-cv2-card-heading="">{heading}</span>
        {aside ? <span data-cv2-card-aside="">{aside}</span> : null}
      </div>
      {children}
    </div>
  )
}

export function ChatV2Text({ part = "body", children }: { part?: string; children: ReactNode }) {
  return <p data-cv2-card-text={part}>{children}</p>
}

/** A button. `main` is the filled one (R2), `quiet` a text-only one; `busy` shows the given spinner icon and is off. */
export function ChatV2Button({ main = false, quiet = false, icon, disabled = false, pressed, busy = false, onClick, attrs, children }: {
  main?: boolean
  quiet?: boolean
  icon?: ReactNode
  disabled?: boolean
  pressed?: boolean
  busy?: boolean
  onClick?: () => void
  attrs?: Record<string, string | boolean | undefined>
  children: ReactNode
}) {
  return (
    <button type="button" data-cv2-button={main ? "main" : quiet ? "quiet" : "plain"} disabled={disabled || busy} aria-pressed={pressed} aria-busy={busy ? true : undefined} onClick={onClick} {...attrs}>
      {icon}
      <span>{children}</span>
    </button>
  )
}

export interface ChatV2ActionItem {
  key: string
  label: string
  main?: boolean
  icon?: ReactNode
  disabled?: boolean
  pressed?: boolean
  attrs?: Record<string, string | boolean | undefined>
  onSelect: () => void
}

const PHONE = "(max-width: 640px)"
const isPhone = () => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(PHONE).matches

/** R2 + U10: the buttons in the order given (the caller puts the main one first), three, then "More". The reusable piece the thread can use for its own rows. */
export function ChatV2ActionRow({ items, max = 3, label }: { items: readonly ChatV2ActionItem[]; max?: number; label?: string }) {
  const { shown, more } = chatV2SplitActions(items, max)
  return (
    <div data-cv2-card-actions="" role={label ? "group" : undefined} aria-label={label}>
      {shown.map(item => (
        <ChatV2Button key={item.key} main={item.main} icon={item.icon} disabled={item.disabled} pressed={item.pressed} attrs={item.attrs} onClick={item.onSelect}>{item.label}</ChatV2Button>
      ))}
      {more.length > 0 ? <ChatV2More items={more} /> : null}
    </div>
  )
}

/** U10: "More" opens the rest as a list next to the button (a sheet from the bottom on a phone). Escape, a click outside or a choice closes it; focus goes to the first row and back to "More". */
export function ChatV2More({ items }: { items: readonly ChatV2ActionItem[] }) {
  const [open, setOpen] = useState(false)
  const [place, setPlace] = useState<{ left: number; top?: number; bottom?: number; sheet: boolean } | null>(null)
  const trigger = useRef<HTMLButtonElement | null>(null)
  const list = useRef<HTMLDivElement | null>(null)
  const id = useId()
  const close = (refocus = true) => { setOpen(false); if (refocus) trigger.current?.focus() }
  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") { event.preventDefault(); close() } }
    const onDown = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node | null
      if (target && (list.current?.contains(target) || trigger.current?.contains(target))) return
      close(false)
    }
    document.addEventListener("keydown", onKey)
    document.addEventListener("mousedown", onDown)
    document.addEventListener("touchstart", onDown)
    const first = list.current?.querySelector<HTMLElement>("button:not([disabled])")
    first?.focus()
    return () => { document.removeEventListener("keydown", onKey); document.removeEventListener("mousedown", onDown); document.removeEventListener("touchstart", onDown) }
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps -- close only reads refs
  const toggle = () => {
    if (open) { close(); return }
    const r = trigger.current?.getBoundingClientRect()
    const sheet = isPhone()
    if (!r || sheet) setPlace({ left: 0, sheet: true })
    else {
      const below = window.innerHeight - r.bottom
      setPlace(below > 220 ? { left: Math.max(8, Math.min(r.left, window.innerWidth - 248)), top: r.bottom + 6, sheet: false } : { left: Math.max(8, Math.min(r.left, window.innerWidth - 248)), bottom: window.innerHeight - r.top + 6, sheet: false })
    }
    setOpen(true)
  }
  const menu = open && place ? (
    <div data-cv2-more-layer={place.sheet ? "sheet" : "list"}>
      {place.sheet ? <div data-cv2-more-backdrop="" onClick={() => close()} /> : null}
      <div ref={list} id={id} data-cv2-more-list={place.sheet ? "sheet" : "list"} role="menu" aria-label={CHAT_V2_CARD_WORDS.moreLabel}
        style={place.sheet ? undefined : { left: place.left, top: place.top, bottom: place.bottom }}>
        {items.map(item => (
          <button key={item.key} type="button" role="menuitem" data-cv2-more-row="" disabled={item.disabled} {...item.attrs} onClick={() => { close(); item.onSelect() }}>
            {item.icon}
            <span>{item.label}</span>
          </button>
        ))}
        {place.sheet ? <button type="button" data-cv2-more-row="close" onClick={() => close()}><span>{CHAT_V2_CARD_WORDS.close}</span></button> : null}
      </div>
    </div>
  ) : null
  return (
    <>
      <button ref={trigger} type="button" data-cv2-button="quiet" data-cv2-more="" aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined} onClick={toggle}>
        <MoreHorizontal {...CV2_SMALL_ICON} />
        <span>{CHAT_V2_CARD_WORDS.more}</span>
      </button>
      {menu && typeof document !== "undefined" ? createPortal(menu, document.body) : null}
    </>
  )
}
