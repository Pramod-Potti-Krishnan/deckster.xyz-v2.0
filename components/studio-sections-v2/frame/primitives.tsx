"use client"
// Shared pieces for the revised Studio sections. Section builders import these and never edit this folder.
import { useEffect, useRef, useState, type ReactNode } from "react"
import "./sv2-frame.css"

/** Wrapper every revised section renders inside: carries the design tokens. `section` scopes the section's own CSS (.sv2-<section>). */
export function Sv2Page({ section, dark, children }: { section: string; dark?: boolean; children: ReactNode }) {
  return <div className={`sv2 sv2-${section}${dark ? " sv2-dk" : ""}`} data-sv2={section}>{children}</div>
}

export function Sv2Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { id: T; label: string }[]; onChange: (id: T) => void }) {
  return <div className="seg" role="group" aria-label={label}>{options.map(o => <button key={o.id} type="button" aria-pressed={o.id === value} onClick={() => onChange(o.id)}>{o.label}</button>)}</div>
}

export function Sv2Tabs<T extends string>({ label, value, tabs, onChange }: { label: string; value: T; tabs: { id: T; label: string }[]; onChange: (id: T) => void }) {
  return <div className="tabs" role="tablist" aria-label={label}>{tabs.map(t => <button key={t.id} type="button" role="tab" aria-selected={t.id === value} aria-current={t.id === value ? "page" : undefined} onClick={() => onChange(t.id)}>{t.label}</button>)}</div>
}

const STUDIO_DIALOG_FOCUS_ENABLED = (() => {
  try {
    return process.env.NEXT_PUBLIC_STUDIO_DIALOG_FOCUS_ENABLED === "true"
  } catch {
    return false
  }
})()

const openDialogStack: symbol[] = []

const DIALOG_FOCUSABLE_SELECTOR = [
  "a[href]",
  "area[href]",
  "button:not([disabled])",
  "input:not([disabled]):not([type='hidden'])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "iframe",
  "summary",
  "[contenteditable]:not([contenteditable='false'])",
  "[tabindex]:not([tabindex='-1'])",
].join(",")

function isControlDisabled(el: HTMLElement): boolean {
  if ((el as HTMLButtonElement).disabled || el.hasAttribute?.("disabled")) return true
  if (/^(BUTTON|INPUT|SELECT|TEXTAREA|FIELDSET)$/.test(el.tagName)) {
    const disabledFieldset = el.closest?.("fieldset[disabled]")
    if (disabledFieldset) {
      const firstLegend: Element | undefined = Array.from(disabledFieldset.children ?? []).find(c => c.tagName === "LEGEND")
      if (!firstLegend || !firstLegend.contains?.(el)) return true
    }
  }
  return false
}

function isElementVisible(el: HTMLElement, stopAt: HTMLElement | null): boolean {
  const hasComputed = typeof window !== "undefined" && typeof window.getComputedStyle === "function"
  const boundary = stopAt?.parentElement ?? null
  for (let cur: HTMLElement | null = el; cur && cur !== boundary; cur = cur.parentElement) {
    if (cur.hidden || cur.hasAttribute?.("hidden")) return false
    if ((cur as HTMLElement & { inert?: boolean }).inert || cur.hasAttribute?.("inert")) return false
    if (cur.getAttribute?.("aria-hidden") === "true") return false
    if (cur.tagName === "DETAILS" && !cur.hasAttribute?.("open")) {
      const firstSummary: Element | undefined = Array.from(cur.children ?? []).find(c => c.tagName === "SUMMARY")
      if (!firstSummary || !firstSummary.contains?.(el)) return false
    }
    if (cur.style?.display === "none") return false
    if (hasComputed) {
      const cs = window.getComputedStyle(cur)
      if (cs?.display === "none") return false
      if (cur === el && (cs?.visibility === "hidden" || cs?.visibility === "collapse")) return false
    } else {
      const vis = cur.style?.visibility
      if (cur === el && (vis === "hidden" || vis === "collapse")) return false
      if (cur !== el && el.style?.visibility !== "visible" && (vis === "hidden" || vis === "collapse")) return false
    }
  }
  return true
}

function getDialogFocusables(container: HTMLElement): HTMLElement[] {
  const candidates = Array.from(container.querySelectorAll<HTMLElement>(DIALOG_FOCUSABLE_SELECTOR))
  return candidates.filter(el => {
    if (el === container) return false
    if (isControlDisabled(el)) return false
    if (el.tagName === "INPUT" && (el as HTMLInputElement).type === "hidden") return false
    const rawTab = el.getAttribute?.("tabindex")
    if (rawTab !== null && rawTab !== undefined && Number(rawTab) < 0) return false
    if (typeof el.tabIndex === "number" && el.tabIndex < 0) return false
    return isElementVisible(el, container)
  })
}

function canRestoreDialogOpener(el: HTMLElement | null): el is HTMLElement {
  if (!el || !el.isConnected || typeof el.focus !== "function") return false
  if (isControlDisabled(el)) return false
  return isElementVisible(el, null)
}

/** Modal dialog: Escape and the backdrop close it, focus goes in and returns to the opener. */
export function Sv2Dialog({ title, onClose, children, footer, wide }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  useEffect(() => {
    if (!STUDIO_DIALOG_FOCUS_ENABLED) {
      const opener = document.activeElement as HTMLElement | null
      ref.current?.focus()
      const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose() }
      document.addEventListener("keydown", k)
      return () => { document.removeEventListener("keydown", k); opener?.focus?.() }
    }
    const opener = document.activeElement as HTMLElement | null
    const token = Symbol("Sv2Dialog")
    openDialogStack.push(token)
    const isTop = () => openDialogStack[openDialogStack.length - 1] === token
    const container = ref.current
    if (container && !container.contains(document.activeElement)) {
      try { container.focus() } catch {}
    }
    const k = (e: KeyboardEvent) => {
      if (!isTop() || e.defaultPrevented) return
      if (e.key === "Escape") {
        e.preventDefault()
        e.stopPropagation()
        onCloseRef.current()
        return
      }
      if (e.key === "Tab" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const box = ref.current
        if (!box) return
        const items = getDialogFocusables(box)
        e.preventDefault()
        if (items.length === 0) {
          try { box.focus() } catch {}
          return
        }
        const active = document.activeElement as HTMLElement | null
        const idx = active ? items.indexOf(active) : -1
        const next = e.shiftKey
          ? (idx <= 0 ? items[items.length - 1] : items[idx - 1])
          : (idx < 0 || idx >= items.length - 1 ? items[0] : items[idx + 1])
        try { next.focus() } catch {}
      }
    }
    document.addEventListener("keydown", k)
    return () => {
      document.removeEventListener("keydown", k)
      const wasTop = isTop()
      const pos = openDialogStack.indexOf(token)
      if (pos !== -1) openDialogStack.splice(pos, 1)
      if (wasTop && canRestoreDialogOpener(opener)) {
        try { opener.focus() } catch {}
      }
    }
  }, STUDIO_DIALOG_FOCUS_ENABLED ? [] : [onClose])
  return <div className="ov" onClick={e => { if (e.target === e.currentTarget) onClose() }}>
    <div className={`dlg${wide ? " wide" : ""}`} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={ref}>
      <div className="hh"><h3>{title}</h3><button type="button" className="b g" aria-label="Close" onClick={onClose}>×</button></div>
      <div className="bd">{children}</div>
      {footer ? <div className="ft">{footer}</div> : null}
    </div>
  </div>
}

/** A short message with an optional Undo, gone after 8 s. Use `useSv2Toast()`. */
export function useSv2Toast() {
  const [t, setT] = useState<{ text: string; undo?: () => void } | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  const say = (text: string, undo?: () => void) => { clearTimeout(timer.current); setT({ text, undo }); timer.current = setTimeout(() => setT(null), 8000) }
  const node = t ? <div className="toast" role="status" aria-live="polite"><span>{t.text}</span>{t.undo ? <button type="button" onClick={() => { t.undo?.(); setT(null) }}>Undo</button> : null}</div> : null
  return { say, node }
}

/** Where a piece has no service behind it yet: a plain labelled notice, never a button that does nothing. */
export function Sv2ComingSoon({ what, note }: { what: string; note?: string }) {
  return <div className="nt w" role="note"><span className="soon">Coming soon</span><span>{what}{note ? `: ${note}` : ""}</span></div>
}
