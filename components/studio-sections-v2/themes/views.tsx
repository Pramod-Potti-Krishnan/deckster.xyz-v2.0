"use client"
// The library, an opened theme, and the pieces they share (slide stage, light/dark switch, parts list). Presentational: every handler comes in as a prop.
import type { ReactNode } from 'react'
import { Ic } from './icons'
import { fit } from './colour'
import { KD, pal, type SlideForm, type SlideKind } from './model'
import { Sv2Slide, type SlidePart } from './slide'
import { OFFERED_SHIP, allThemes } from './model'
import { SHIP, type Sv2Theme } from './ship-themes'
import { Sv2ComingSoon } from '../frame/primitives'

export const FILTERS = ['All', 'Light and dark', 'Dark only'] as const
export type Filter = typeof FILTERS[number]

export function Card({ t, def, onOpen }: { t: Sv2Theme; def: boolean; onOpen: (id: string) => void }) {
  return <button type="button" className="cd" onClick={() => onOpen(t.id)}><Sv2Slide k="title" t={t} form={t.dk ? 'dark' : 'light'} /><b>{t.name}{def ? <span className="bdg">Your default</span> : null}</b><span className="mu">{t.desc}</span></button>
}

export function Library(p: { mine: Sv2Theme[]; def: string; q: string; filt: Filter; onQ: (v: string) => void; onFilt: (f: Filter) => void; onOpen: (id: string) => void; onMake: () => void; onClear: () => void }) {
  const q = p.q.toLowerCase()
  const m = (t: Sv2Theme) => t.name.toLowerCase().includes(q) && (p.filt === 'All' || (p.filt === 'Dark only' && t.dk) || (p.filt === 'Light and dark' && !t.dk))
  const a = p.mine.filter(m), b = OFFERED_SHIP.filter(m), d = allThemes(p.mine).find(t => t.id === p.def)
  const filtered = Boolean(q) || p.filt !== 'All'
  return <>
    <div className="cap"><p className="mu">{d ? <>New decks start with <b>{d.name}</b>, unless you pick another.</> : <>You have not set a default. New decks start with <b>Corporate Light</b>.</>}</p></div>
    <div className="hd">
      <label className="in"><Ic n="find" z={17} /><input placeholder="Find a theme by name" aria-label="Find a theme by name" value={p.q} onChange={e => p.onQ(e.target.value)} /></label>
      <div className="chips">{FILTERS.map(c => <button type="button" key={c} aria-pressed={p.filt === c} onClick={() => p.onFilt(c)}>{c}</button>)}</div>
    </div>
    {!a.length && !b.length ? <div className="ls" style={{ padding: 44, textAlign: 'center' }}>
      <h3>No theme has that name</h3><p className="mu" style={{ margin: '6px 0 14px' }}>Show all themes, or make one of your own.</p>
      <button type="button" className="b" onClick={p.onClear}>Show all</button> <button type="button" className="b p" onClick={p.onMake}>Make a theme</button>
    </div> : <>
      {a.length || (!q && p.filt === 'All') ? <><div className="sec"><h3>Yours</h3><span>{p.mine.length || 'None yet'}</span></div>
        <div className="cards">{a.map(t => <Card key={t.id} t={t} def={t.id === p.def} onOpen={p.onOpen} />)}{filtered ? null : <div><button type="button" className="newc" onClick={p.onMake}><Ic n="plus" z={24} />Make a theme</button></div>}</div></> : null}
      {b.length ? <><div className="sec"><h3>From Deckster</h3><span>{b.length}</span></div><div className="cards">{b.map(t => <Card key={t.id} t={t} def={false} onOpen={p.onOpen} />)}</div></> : null}
    </>}
  </>
}

export function Stage({ t, kind, form, part, onKind, onBig }: { t: Sv2Theme; kind: SlideKind; form: SlideForm; part: SlidePart; onKind: (k: SlideKind) => void; onBig: () => void }) {
  const f = t.dk ? 'dark' : form
  return <div className="view">
    <button type="button" className="bigs" onClick={onBig} aria-label="See this slide larger"><Sv2Slide k={kind} t={t} form={f} part={part} /></button>
    <div className="kinds" role="group" aria-label="Slides">{KD.map(k => <button type="button" key={k[0]} aria-pressed={kind === k[0]} onClick={() => onKind(k[0])}><Sv2Slide k={k[0]} t={t} form={f} /><span>{k[1]}</span></button>)}</div>
  </div>
}

export function Modes({ t, form, onForm }: { t: Sv2Theme; form: SlideForm; onForm: (f: SlideForm) => void }) {
  return <div className="sg" role="group" aria-label="Light or dark slides">
    <button type="button" aria-pressed={!t.dk && form === 'light'} disabled={t.dk} title={t.dk ? 'This theme is dark only' : undefined} onClick={() => onForm('light')}>Light slides</button>
    <button type="button" aria-pressed={t.dk || form === 'dark'} onClick={() => onForm('dark')}>Dark slides</button>
  </div>
}

const Sw = ({ c }: { c: string }) => <i className="swt" style={{ background: c }} title={c} />

export function Parts({ t, form, part, footNote, onPart }: { t: Sv2Theme; form: SlideForm; part: SlidePart; footNote?: string; onPart: (p: SlidePart) => void }) {
  const p = pal(t, t.dk ? 'dark' : form)
  const foot = t.logo || t.foot || t.conf ? [t.logo && 'Logo', t.foot && 'footer', t.conf && 'notice'].filter(Boolean).join(', ').replace(/^./, c => c.toUpperCase()) : footNote ?? 'None set'
  const rows: [SlidePart, string, string, ReactNode][] = [
    ['cover', 'Cover title', `${t.df}, 84`, <Sw key="a" c={p.hi} />],
    ['stitle', 'Slide title', `${t.hf}, 48`, <Sw key="a" c={p.ink} />],
    ['sub', 'Line under the title', `${t.bf}, 32`, <Sw key="a" c={fit(p.mu, p.bg)} />],
    ['head', 'Box heading', `${t.hf}, 28`, <Sw key="a" c={p.ink} />],
    ['body', 'Text', `${t.bf}, 24`, <Sw key="a" c={p.ink} />],
    ['main', 'Main colours', '', <span key="a" className="sws"><Sw c={p.pr} /><Sw c={p.sc} /><Sw c={p.ac} /></span>],
    ['chart', 'Chart colours', t.drop ? `${t.drop} left out, too alike` : '', <span key="a" className="sws">{p.ch.map((c, i) => <Sw key={i} c={c} />)}</span>],
    ['ground', 'Background', '', <span key="a" className="sws"><Sw c={p.bg} /><Sw c={p.sf} /><Sw c={p.hb} /></span>],
    ['foot', 'Logo and footer', foot, ''],
  ]
  return <div className="ls parts">{rows.map(x => <button type="button" key={x[0]} aria-pressed={part === x[0]} onClick={() => onPart(x[0])}><b>{x[1]}</b><span className="mu sm">{x[2]}</span>{x[3] ? <span className="sws">{x[3]}</span> : <span className="sws" />}</button>)}</div>
}

export const PARTS_OK: Record<string, SlideKind[]> = {
  cover: ['title'], stitle: ['text', 'chart', 'table', 'picture'], sub: ['text', 'chart', 'table', 'picture'], head: ['text', 'picture'], body: ['text', 'table', 'picture'],
  main: ['title', 'text', 'table'], chart: ['chart'], ground: KD.map(x => x[0]), foot: [],
}

export function Detail(p: {
  t: Sv2Theme; def: boolean; kind: SlideKind; form: SlideForm; part: SlidePart; footNote?: string; busy: boolean
  onBack: () => void; onUse: () => void; onCopy: () => void; onDef: () => void; onUndef: () => void; onMore: () => void
  onKind: (k: SlideKind) => void; onForm: (f: SlideForm) => void; onPart: (x: SlidePart) => void; onBig: () => void
}) {
  const { t } = p
  const from = t.own && t.from ? SHIP.find(x => x.id === t.from) : undefined
  return <>
    <button type="button" className="lk" onClick={p.onBack}><Ic n="back" z={17} />All themes</button>
    <div className="hd" style={{ margin: '6px 0 14px' }}>
      <div><h3>{t.name} {p.def ? <span className="bdg">Your default</span> : null}</h3><p className="mu">{t.desc}{from ? ` Made from ${from.name}.` : ''}</p></div>
      <button type="button" className="b p" onClick={p.onUse}>Use in a deck</button>
      <button type="button" className="b" onClick={p.onCopy}><Ic n="copy" z={17} />Copy and edit</button>
      {t.own ? (p.def ? <button type="button" className="b" disabled={p.busy} onClick={p.onUndef}>Stop using as default</button> : <button type="button" className="b" disabled={p.busy} onClick={p.onDef}><Ic n="star" z={17} />Set as my default</button>) : null}
      {t.own ? <button type="button" className="ib" onClick={p.onMore} aria-label="More"><Ic n="dots" /></button> : null}
    </div>
    {t.own ? null : <Sv2ComingSoon what="Setting one of Deckster's own themes as your default" note="for now, make a copy and set that one" />}
    <div className="side">
      <div><Stage t={t} kind={p.kind} form={p.form} part={p.part} onKind={p.onKind} onBig={p.onBig} /></div>
      <div>
        <div className="mo"><Modes t={t} form={p.form} onForm={p.onForm} /></div>
        <p className="mu sm" style={{ margin: '0 0 8px' }}>Select a part to see it marked on the slide.</p>
        <Parts t={t} form={p.form} part={p.part} footNote={p.footNote} onPart={p.onPart} />
      </div>
    </div>
  </>
}
