// Exact reverse-hunk strip for Piece 114 (NEXT_PUBLIC_STUDIO_DIALOG_FOCUS_ENABLED) on shared Sv2Dialog primitive.
// Pure zero-I/O test-only helper: fail-closed on drift, partial match, or duplicate; idempotent on base/peeled text.
import assert from 'node:assert/strict'

export const PIECE_114_PRIMITIVES_FILE = 'components/studio-sections-v2/frame/primitives.tsx'
export const PIECE_114_STRIP_FILE = 'components/slide-thumbnail-strip.tsx'
export const PIECE_114_THUMB_CSS_FILE = 'components/studio-thumbnails.css'

const HUNKS_114 = {
  [PIECE_114_STRIP_FILE]: [
    [
      `const STUDIO_THUMBNAILS = process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true'
const STUDIO_DIALOG_FOCUS_ENABLED = (() => {
  try {
    return process.env.NEXT_PUBLIC_STUDIO_DIALOG_FOCUS_ENABLED === 'true'
  } catch {
    return false
  }
})()`,
      `const STUDIO_THUMBNAILS = process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true'`,
    ],
    [
      "          aria-label={STUDIO_THUMBNAILS || STUDIO_DIALOG_FOCUS_ENABLED ? isError ? job.onRetry ? `Retry building slide ${visualNumber}` : `Building slide ${visualNumber} failed` : `Slide ${visualNumber}: ${title}` : undefined}",
      "          aria-label={STUDIO_THUMBNAILS ? isError ? job.onRetry ? `Retry building slide ${visualNumber}` : `Building slide ${visualNumber} failed` : `Slide ${visualNumber}: ${title}` : undefined}",
    ],
    [
      "          aria-label={STUDIO_THUMBNAILS || STUDIO_DIALOG_FOCUS_ENABLED ? `Refine slide ${visualNumber}` : 'Refine slide'}",
      "          aria-label={STUDIO_THUMBNAILS ? `Refine slide ${visualNumber}` : 'Refine slide'}",
    ],
    [
      "          aria-label={STUDIO_THUMBNAILS || STUDIO_DIALOG_FOCUS_ENABLED ? `Go to slide ${visualNumber}: ${displayTitle}` : undefined}",
      "          aria-label={STUDIO_THUMBNAILS ? `Go to slide ${visualNumber}: ${displayTitle}` : undefined}",
    ],
    [
      `      data-studio-thumbnail-strip={STUDIO_THUMBNAILS}
      data-studio-dialog-focus={STUDIO_DIALOG_FOCUS_ENABLED ? 'true' : undefined}
      data-studio-rail-v2={RAIL_V2 ? 'true' : undefined}
      data-orientation={orientation}
      role={STUDIO_THUMBNAILS || STUDIO_DIALOG_FOCUS_ENABLED ? 'region' : undefined}
      aria-label={STUDIO_THUMBNAILS || STUDIO_DIALOG_FOCUS_ENABLED ? 'Slide thumbnails' : undefined}`,
      `      data-studio-thumbnail-strip={STUDIO_THUMBNAILS}
      data-studio-rail-v2={RAIL_V2 ? 'true' : undefined}
      data-orientation={orientation}
      role={STUDIO_THUMBNAILS ? 'region' : undefined}
      aria-label={STUDIO_THUMBNAILS ? 'Slide thumbnails' : undefined}`,
    ],
  ],
  [PIECE_114_THUMB_CSS_FILE]: [
    [
      `[data-studio-thumbnail-strip="true"] :is(button, [tabindex]):focus-visible { outline: 2px solid var(--st-accent); outline-offset: -2px; box-shadow: none; }
[data-studio-thumbnail-strip][data-studio-dialog-focus="true"]:focus-visible { outline: 2px solid var(--st-accent, #6a4fc0); outline-offset: -2px; }
.dark [data-studio-thumbnail-strip][data-studio-dialog-focus="true"]:focus-visible { outline: 2px solid var(--st-accent, #b4a0f2); outline-offset: -2px; }`,
      `[data-studio-thumbnail-strip="true"] :is(button, [tabindex]):focus-visible { outline: 2px solid var(--st-accent); outline-offset: -2px; box-shadow: none; }`,
    ],
  ],
  [PIECE_114_PRIMITIVES_FILE]: [
    [
      `const STUDIO_DIALOG_FOCUS_ENABLED = (() => {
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
  }, STUDIO_DIALOG_FOCUS_ENABLED ? [] : [onClose])`,
      `/** Modal dialog: Escape and the backdrop close it, focus goes in and returns to the opener. */
export function Sv2Dialog({ title, onClose, children, footer, wide }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    ref.current?.focus()
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose() }
    document.addEventListener("keydown", k)
    return () => { document.removeEventListener("keydown", k); opener?.focus?.() }
  }, [onClose])`,
    ],
  ],
}

function countOccurrences(haystack, needle) {
  let count = 0
  let pos = 0
  while (true) {
    const idx = haystack.indexOf(needle, pos)
    if (idx === -1) return count
    count += 1
    pos = idx + needle.length
  }
}

export function stripDialogFocus114Later(rel, text) {
  if (typeof text !== 'string' || !Object.hasOwn(HUNKS_114, rel)) return text
  const hunks = HUNKS_114[rel]
  const counts = hunks.map(([after]) => countOccurrences(text, after))
  const total = counts.reduce((a, b) => a + b, 0)
  if (total === 0) {
    assert.equal(
      text.includes('STUDIO_DIALOG_FOCUS_ENABLED') || text.includes('data-studio-dialog-focus'),
      false,
      `stripDialogFocus114Later(${rel}): drifted (Piece 114 signature present)`,
    )
    return text
  }
  let out = text
  for (let i = 0; i < hunks.length; i += 1) {
    const [after, before] = hunks[i]
    const n = countOccurrences(out, after)
    assert.equal(n, 1, `stripDialogFocus114Later(${rel} :: hunk-${i}): expected exact 1 match, found ${n}`)
    out = out.replace(after, () => before)
  }
  assert.equal(
    out.includes('STUDIO_DIALOG_FOCUS_ENABLED') || out.includes('data-studio-dialog-focus'),
    false,
    `stripDialogFocus114Later(${rel}): residual Piece 114 signature after strip (duplicate or drifted rule)`,
  )
  return out
}

/** Subtract ONLY the exact line-multiplicity delta of Piece 114 hunks from a raw -U0 git diff. */
export function stripDialogFocus114Diff(rel, source, lines) {
  if (typeof source !== 'string' || !Object.hasOwn(HUNKS_114, rel)) return lines
  const stripped = stripDialogFocus114Later(rel, source)
  if (stripped === source) return lines
  const counts = new Map()
  for (const line of source.split('\n')) counts.set(line, (counts.get(line) ?? 0) + 1)
  for (const line of stripped.split('\n')) counts.set(line, (counts.get(line) ?? 0) - 1)
  const out = []
  for (const entry of lines) {
    if (!/^[+-](?![+-])/.test(entry)) { out.push(entry); continue }
    const line = entry.slice(1)
    const amount = counts.get(line) ?? 0
    const direction = entry[0] === '+' ? 1 : -1
    if (amount * direction <= 0) { out.push(entry); continue }
    counts.set(line, amount - direction)
  }
  return out
}
