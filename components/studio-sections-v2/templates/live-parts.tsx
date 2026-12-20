"use client"
// Templates, revised section, live (NEXT_PUBLIC_STUDIO_TEMPLATES_LIVE): the small pieces the screens draw only when the switch is on.
//   Thumb         a slide picture, or the screen's own "No preview yet" when there is none, or when its link is past its expiry (never a stale link)
//   SlidePicture  the slide with each place boxed on it (or, with no picture, the boxes on an empty slide of the same shape: TP2-35)
// No request here: the pages hand in addresses that live.ts has already checked, and `onBad` tells them a picture did not load.
import type { ReactNode } from 'react'
import './templates-live.css'
import { Ic } from './icons'
import type { LiveBox, LiveSrc } from './live'
import type { Place } from './model'

/** The picture, while it is fresh. */
export function Thumb({ src, onBad, fallback }: { src: LiveSrc | null | undefined; onBad?: () => void; fallback: ReactNode }) {
  return src && Date.now() < src.expiresAt
    ? <img className="pic" src={src.url} alt="" loading="lazy" decoding="async" draggable={false} onError={onBad} />
    : <>{fallback}</>
}

const pct = (value: number, of: number) => `${Math.round((value / of) * 10000) / 100}%`

export const boxStyle = (box: LiveBox, canvas: { w: number; h: number }) => ({ left: pct(box.x, canvas.w), top: pct(box.y, canvas.h), width: pct(box.w, canvas.w), height: pct(box.h, canvas.h) })

/** Does any place of the slide have a box to draw? */
export const hasBoxes = (places: Place[] | null | undefined): boolean => !!places?.some(p => !!p.box)

export function SlidePicture({ src, canvas, places, selected, onPlace, onBad, large }: {
  src: LiveSrc | null; canvas: { w: number; h: number }; places: Place[]; selected: number | null; onPlace: (i: number) => void; onBad?: () => void; large?: boolean
}) {
  const picture = src && Date.now() < src.expiresAt ? src : null
  return <div className={`pv big lv${large ? ' lg' : ''}`} data-live-slide={picture ? 'picture' : 'empty'}>
    {picture ? <img className="pic" src={picture.url} alt="The slide" decoding="async" draggable={false} onError={onBad} /> : <span className="pic emp" role="img" aria-label="An empty slide: the places are drawn where they are" />}
    {places.map((p, i) => p.box ? <button type="button" key={p.id ?? i} className={`ar ${p.kind}${selected === i ? ' on' : ''}`} style={boxStyle(p.box, canvas)} onClick={() => onPlace(i)} aria-label={p.name} aria-pressed={selected === i}><span>{p.name}</span></button> : null)}
  </div>
}

export const Enlarge = ({ onClick }: { onClick: () => void }) =>
  <button type="button" className="lk" onClick={onClick}><Ic n="eye" z={17} />Enlarge the slide</button>
