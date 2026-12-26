import React, { useEffect, useState } from 'react'
import './studio-thumbnail-last-good.css'
import './studio-simple-slide.css'
import { SIMPLE_SLIDE_WORDS, STUDIO_SIMPLE_SLIDE_ENABLED, studioSimpleSlides, type SimpleSlideStore } from '@/lib/studio-simple-slide'

/**
 * DECK-1 (26 Dec 2026; CHIEF CA2-1312.4, CA2-1314.3), switch NEXT_PUBLIC_STUDIO_SIMPLE_SLIDE_ENABLED (exact "true", default off): the small "Simpler" mark on a rail card whose slide came out simpler than
 * planned. It stays until the slide is rebuilt (or Director says it is gone). Its look is the "May lag" cue's (.studio-thumbnail-lag-cue: the rail's own --st-* tokens, light and dark); only its corner is set in
 * studio-simple-slide.css. A sibling of the card's button, like the lag cue, so the button's own label stays as it is and a screen reader reads the mark's label ("Slide 6 is simpler than planned.") on its
 * own; no pointer events. The card draws it only with the switch on, in the Studio shell, for a row with a slide id. It also tells the store the number the strip shows for its slide now, so the chat card
 * counts live, as the strip does (CHIEF CA2-1328.2d); that draws nothing.
 */
export function StudioSimpleSlideMark({ slideId, slideNumber, store = studioSimpleSlides }: { slideId: string; slideNumber: number; store?: SimpleSlideStore }) {
  const [marked, setMarked] = useState(() => STUDIO_SIMPLE_SLIDE_ENABLED && store.marked(slideId))
  const [token] = useState(() => ({}))
  useEffect(() => {
    if (!STUDIO_SIMPLE_SLIDE_ENABLED) return
    const sync = () => setMarked(store.marked(slideId))
    sync()
    return store.subscribe(sync)
  }, [slideId, store])
  useEffect(() => {
    if (!STUDIO_SIMPLE_SLIDE_ENABLED) return
    store.place(token, slideId, slideNumber)
    return () => { store.place(token, null, null) }
  }, [token, slideId, slideNumber, store])
  if (!STUDIO_SIMPLE_SLIDE_ENABLED || !marked) return null
  return (
    <span className="studio-thumbnail-lag-cue" data-studio-simple-slide-mark="true" role="img" aria-label={SIMPLE_SLIDE_WORDS.markLabel(slideNumber)}>
      <span aria-hidden="true">{SIMPLE_SLIDE_WORDS.mark}</span>
    </span>
  )
}
