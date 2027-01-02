"use client"

// PASS2 #4 (flag NEXT_PUBLIC_STUDIO_OUTLINE_CANVAS): the outline review on the canvas, as in the accepted v4 mockup's
// story-outline view. Reads the outline frame only; its one action is the caller's onApprove, which presses Director's own
// approve action through the chat card's handler. Selecting a slide here is local and sends nothing.
import { useEffect, useRef, useState } from "react"
import { ArrowRight, Check, FileText, Sparkles } from "lucide-react"
import type { SlideContextItem, SlideUpdate } from "@/hooks/use-deckster-websocket-v2"
import "./studio-outline-canvas.css"

interface StudioOutlineCanvasProps {
  outline: SlideUpdate["payload"]
  contextByIndex?: Record<number, SlideContextItem> | null
  /** Resolves once the approval was handed over (or refused); the button is busy until then. */
  onApprove: () => unknown
  /** Optional callback to open chat and focus the composer without sending or approving. */
  onRequestChanges?: () => void
}

const two = (value: number) => String(value).padStart(2, "0")

export function StudioOutlineCanvas({ outline, contextByIndex, onApprove, onRequestChanges }: StudioOutlineCanvasProps) {
  const outlineDetailEnabled = process.env.NEXT_PUBLIC_STUDIO_OUTLINE_DETAIL_ENABLED === "true"
  const slides = outline.slides
  const [selected, setSelected] = useState(0)
  const [approving, setApproving] = useState(false)
  const index = Math.min(selected, slides.length - 1)
  const slide = slides[index]
  const purpose = contextByIndex?.[index]?.key_message || slide.narrative
  const displayedPurpose = outlineDetailEnabled
    ? (contextByIndex?.[index]?.key_message?.trim() || slide.narrative?.trim() || "")
    : purpose
  const slideTitle = outlineDetailEnabled
    ? (typeof slide.title === "string" ? slide.title.trim() : "")
    : slide.title
  const slideType = outlineDetailEnabled && typeof slide.slide_type === "string"
    ? slide.slide_type.trim()
    : ""
  const keyPoints = outlineDetailEnabled && Array.isArray(slide.key_points)
    ? slide.key_points.map(point => (typeof point === "string" ? point.trim() : "")).filter(Boolean)
    : []
  const audience = outline.metadata?.target_audience
  // The viewer it covers stays mounted; while covered it is inert, and exactly what this made inert is restored on unmount.
  const sectionRef = useRef<HTMLElement>(null)
  useEffect(() => {
    const self = sectionRef.current
    const covered = Array.from(self?.parentElement?.children ?? []).filter(el => el !== self && !el.hasAttribute("inert"))
    covered.forEach(el => el.setAttribute("inert", ""))
    return () => covered.forEach(el => el.removeAttribute("inert"))
  }, [])
  const approve = async () => {
    if (approving) return
    setApproving(true)
    try { await onApprove() } finally { setApproving(false) }
  }
  return (
    <section ref={sectionRef} data-studio-outline-canvas="true" aria-label="Outline review" data-studio-outline-detail={outlineDetailEnabled ? "true" : undefined}>
      <div data-studio-outline-canvas-part="body">
        <div data-studio-outline-canvas-part="heading">
          <div>
            <span data-studio-outline-canvas-part="eyebrow">Your story, in sequence</span>
            <h2>A clear path through the story.</h2>
            <p>{slides.length} slides{audience ? ` · ${audience}` : ""} · Review the structure before we build.</p>
          </div>
          <span data-studio-outline-canvas-part="badge">Outline</span>
        </div>
        <div data-studio-outline-canvas-part="main">
          <div data-studio-outline-canvas-part="slide" aria-live="polite">
            <span data-studio-outline-canvas-part="slide-number">Slide {two(index + 1)} / {two(slides.length)}</span>
            {(!outlineDetailEnabled || slideTitle) && <h3>{slide.title}</h3>}
            {outlineDetailEnabled ? (
              <>
                {slideType && <span data-studio-outline-canvas-part="slide-type">{slideType}</span>}
                {keyPoints.length > 0 && (
                  <ul data-studio-outline-canvas-part="key-points">
                    {keyPoints.map((point, pointIndex) => <li key={pointIndex}>{point}</li>)}
                  </ul>
                )}
              </>
            ) : (
              <>
                <div data-studio-outline-canvas-part="wire-lines" aria-hidden="true"><i /><i /><i /></div>
                <div data-studio-outline-canvas-part="wire-blocks" aria-hidden="true"><i /><i /><i /></div>
              </>
            )}
            {displayedPurpose && <p data-studio-outline-canvas-part="purpose"><Sparkles size={14} aria-hidden="true" /><span>{displayedPurpose}</span></p>}
          </div>
          <ol data-studio-outline-canvas-part="list" aria-label="Outline slides">
            {slides.map((item, i) => (
              <li key={item.slide_id || i}>
                <button type="button" aria-pressed={i === index} onClick={() => setSelected(i)}>
                  <span>{two(i + 1)}</span>
                  <strong>{item.title}</strong>
                  {i === index && <Check size={12} aria-hidden="true" />}
                </button>
              </li>
            ))}
          </ol>
        </div>
        <div data-studio-outline-canvas-part="footer">
          <span><FileText size={13} aria-hidden="true" />Approved structure → your selected theme.</span>
          {outlineDetailEnabled ? (
            <div data-studio-outline-canvas-part="actions">
              <button
                type="button"
                data-studio-outline-canvas-part="request-changes"
                disabled={approving}
                onClick={() => { if (!approving) onRequestChanges?.() }}
              >
                Request changes
              </button>
              <button type="button" data-studio-outline-canvas-part="approve" disabled={approving} aria-busy={approving || undefined} onClick={approve}>
                Approve &amp; build<ArrowRight size={14} aria-hidden="true" />
              </button>
            </div>
          ) : (
            <button type="button" data-studio-outline-canvas-part="approve" disabled={approving} aria-busy={approving || undefined} onClick={approve}>
              Approve &amp; build<ArrowRight size={14} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </section>
  )
}
