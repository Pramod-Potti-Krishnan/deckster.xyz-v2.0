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

/** Modal dialog: Escape and the backdrop close it, focus goes in and returns to the opener. */
export function Sv2Dialog({ title, onClose, children, footer, wide }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    ref.current?.focus()
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose() }
    document.addEventListener("keydown", k)
    return () => { document.removeEventListener("keydown", k); opener?.focus?.() }
  }, [onClose])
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
