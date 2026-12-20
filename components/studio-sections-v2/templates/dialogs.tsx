"use client"
// Templates, revised section: the dialogs of the design (TP2-15, 22, 26, 29, 30, 31), on the frame's Sv2Dialog.
import type { ReactNode } from 'react'
import { Sv2Dialog } from '../frame/primitives'
import { Ic } from './icons'
import { Pic, Soon } from './screens'
import { SlidePicture } from './live-parts'
import type { LiveSrc } from './live'
import type { Place, Tpl, Unread } from './model'

const Btn = ({ onClick, children, cls = '', disabled }: { onClick?: () => void; children: ReactNode; cls?: string; disabled?: boolean }) =>
  <button type="button" className={`b ${cls}`} onClick={onClick} disabled={disabled}>{children}</button>

export function MissDialog({ unread, onClose, onFix }: { unread: Unread[]; onClose: () => void; onFix: (u: Unread) => void }) {
  return <Sv2Dialog title={`${unread.length === 1 ? 'One place' : unread.length === 2 ? 'Two places' : `${unread.length} places`} it could not read`} onClose={onClose} footer={<Btn cls="pr" onClick={onClose}>Close</Btn>}>
    {unread.map((u, i) => <div className="row2" key={i}><span style={{ flex: '0 0 120px' }}><Pic /></span><div><b>{u.name}</b><p className="mu sm">{u.slide ? `Slide ${u.slide}. ` : ''}{u.note}</p></div>
      {u.slide ? <button type="button" className="lk" onClick={() => onFix(u)}>Open</button> : null}</div>)}
    <p className="mu sm" style={{ marginTop: 14 }}>Everything else was read.</p>
  </Sv2Dialog>
}

export interface UseDialogProps {
  mode: 'topic' | 'studio' | 'soon'
  topic: string; onTopic: (v: string) => void; onClose: () => void; onGo: () => void; busy: boolean; error: string | null; minLen: number
}

export function UseDialog(p: UseDialogProps) {
  const ready = p.mode === 'topic' ? p.topic.trim().length >= p.minLen : p.mode === 'studio'
  return <Sv2Dialog title="Use with a new topic" onClose={p.onClose} footer={<><Btn onClick={p.onClose}>Cancel</Btn>{p.mode === 'soon' ? null : <Btn cls="pr" onClick={p.onGo} disabled={!ready || p.busy}>{p.busy ? 'Opening…' : 'Open in Studio'}</Btn>}</>}>
    {p.mode === 'topic' ? <label className="fld"><span>What is the new deck about?</span><textarea rows={3} value={p.topic} placeholder="For example: the summer plan for our store teams" onChange={e => p.onTopic(e.target.value)} /></label> : null}
    {p.mode === 'studio' ? <p className="mu" style={{ marginBottom: 14 }}>The template opens in Studio, where you give the new topic.</p> : null}
    {p.mode === 'soon' ? <div style={{ marginBottom: 14 }}><Soon what="Starting a deck from a new topic here" /></div> : null}
    {p.error ? <p className="er" role="alert">{p.error}</p> : null}
    <ul className="yes"><li><Ic n="ok" z={17} />The places, type and colours stay</li><li><Ic n="ok" z={17} />Every word is new</li><li><Ic n="ok" z={17} />Charts wait for your figures</li></ul>
  </Sv2Dialog>
}

export function CopyDialog({ slides, onClose, onGo, busy, error }: { slides: number | null; onClose: () => void; onGo: () => void; busy: boolean; error: string | null }) {
  return <Sv2Dialog title="Start from the original?" onClose={onClose} footer={<><Btn onClick={onClose}>Cancel</Btn><Btn cls="pr" onClick={onGo} disabled={busy}>{busy ? 'Opening…' : 'Make a copy'}</Btn></>}>
    <p className="mu">You get an exact copy of all {slides === null ? 'the' : slides} slides, with their words, figures and pictures. Use it when you want to change only a few things.</p>
    {error ? <p className="er" role="alert">{error}</p> : null}
  </Sv2Dialog>
}

export interface MoreProps { t: Tpl; manage: boolean; deleteReason: string | null; onClose: () => void; onRename: () => void; onDelete: () => void }

export function MoreDialog({ t, manage, deleteReason, onClose, onRename, onDelete }: MoreProps) {
  return <Sv2Dialog title={t.name} onClose={onClose}>
    <div className="pick">
      {manage ? <button type="button" className="pk" onClick={onRename}><span className="ico s"><Ic n="pen" z={18} /></span><b>Rename</b></button>
        : <div className="pk off"><span className="ico s"><Ic n="pen" z={18} /></span><b>Rename</b><span className="soon">Coming soon</span></div>}
      {t.composer ? <div className="pk off"><span className="ico s"><Ic n="x" z={18} /></span><span><b>Remove the original content</b><span className="mu sm">Keeps the design only</span></span><span className="soon">Coming soon</span></div> : null}
      {manage && !deleteReason ? <button type="button" className="pk" onClick={onDelete}><span className="ico s"><Ic n="bin" z={18} /></span><b>Delete</b></button>
        : <div className="pk off"><span className="ico s"><Ic n="bin" z={18} /></span><span><b>Delete</b>{deleteReason ? <span className="mu sm">{deleteReason}</span> : null}</span>{deleteReason ? null : <span className="soon">Coming soon</span>}</div>}
    </div>
  </Sv2Dialog>
}

export function NameDialog({ name, onName, onClose, onSave, busy }: { name: string; onName: (v: string) => void; onClose: () => void; onSave: () => void; busy: boolean }) {
  return <Sv2Dialog title="Rename" onClose={onClose} footer={<><Btn onClick={onClose}>Cancel</Btn><Btn cls="pr" onClick={onSave} disabled={!name.trim() || busy}>Save</Btn></>}>
    <label className="fld"><span>Name</span><input type="text" value={name} onChange={e => onName(e.target.value)} /></label>
  </Sv2Dialog>
}

export function DelDialog({ name, onClose, onDelete }: { name: string; onClose: () => void; onDelete: () => void }) {
  return <Sv2Dialog title={`Delete ${name}?`} onClose={onClose} footer={<><Btn onClick={onClose}>Keep it</Btn><Btn cls="dn" onClick={onDelete}>Delete</Btn></>}>
    <p className="mu">Decks you made from it stay as they are. Your own file is not touched.</p>
  </Sv2Dialog>
}

export function BadDialog({ what, why, onClose, onPick }: { what: string; why: string; onClose: () => void; onPick: () => void }) {
  return <Sv2Dialog title="This file cannot be used" onClose={onClose} footer={<><Btn onClick={onClose}>Close</Btn><Btn cls="pr" onClick={onPick}>Choose another file</Btn></>}>
    <p className="mu"><b>{what}</b>. {why}</p>
  </Sv2Dialog>
}

/** Live only (NEXT_PUBLIC_STUDIO_TEMPLATES_LIVE): the slide at its large size, places boxed on it as on the slide screen. Escape, the backdrop and × close it. */
export function LightboxDialog({ n, src, canvas, places, selected, onPlace, onBad, onClose }: {
  n: number; src: LiveSrc | null; canvas: { w: number; h: number }; places: Place[]; selected: number | null; onPlace: (i: number) => void; onBad: () => void; onClose: () => void
}) {
  return <Sv2Dialog title={`Slide ${n}`} onClose={onClose} wide>
    <SlidePicture src={src} canvas={canvas} places={places} selected={selected} onPlace={onPlace} onBad={onBad} large />
  </Sv2Dialog>
}
