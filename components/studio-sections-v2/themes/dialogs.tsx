"use client"
// The dialogs of Themes & brand, in the frame's Sv2Dialog: a slide larger, use in a deck, more, rename, delete, saving, saved, leave, and colours from a logo.
import { useEffect, type ReactNode } from 'react'
import { Ic } from './icons'
import { Sv2Dialog, Sv2ComingSoon } from '../frame/primitives'
import { Sv2Slide } from './slide'
import { KD, type SlideForm, type SlideKind } from './model'
import type { Sv2Theme } from './ship-themes'
import { BRAND_COPY, BRAND_EXTRACT_WORDS, BRAND_COLOUR_KEYS, BRAND_COLOUR_LABELS } from '@/lib/studio-brand-kit'
import type { BrandKitController } from '@/components/studio-libraries/brand-kit-panel'

const STUDIO_THEME_ACTIONS_V1_ENABLED = process.env.NEXT_PUBLIC_STUDIO_THEME_ACTIONS_V1_ENABLED === 'true'
const Btn = ({ c = 'b', onClick, children, disabled }: { c?: string; onClick: () => void; children: ReactNode; disabled?: boolean }) => <button type="button" className={c} onClick={onClick} disabled={disabled}>{children}</button>

export function BigDialog({ t, kind, form, onTurn, onClose }: { t: Sv2Theme; kind: SlideKind; form: SlideForm; onTurn: (by: number) => void; onClose: () => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'ArrowRight') onTurn(1); else if (e.key === 'ArrowLeft') onTurn(-1) }
    document.addEventListener('keydown', k)
    return () => document.removeEventListener('keydown', k)
  }, [onTurn])
  const i = KD.findIndex(k => k[0] === kind)
  return <Sv2Dialog title={`${KD[i][1]} slide, ${i + 1} of 5`} onClose={onClose} wide>
    <Sv2Slide k={kind} t={t} form={t.dk ? 'dark' : form} />
    <div className="dlg-turn"><Btn onClick={() => onTurn(-1)}><Ic n="left" z={17} />Previous</Btn><Btn onClick={() => onTurn(1)}><Ic n="ch" z={17} />Next</Btn></div>
  </Sv2Dialog>
}

export function UseDialog({ t, onNew, onClose }: { t: Sv2Theme; onNew: () => void; onClose: () => void }) {
  return <Sv2Dialog title={`Use ${t.name} in a deck`} onClose={onClose}>
    <div className="pick">
      <button type="button" className="pk" onClick={onNew}><span className="ico"><Ic n="plus" z={24} /></span><span><b>Start a new presentation</b><span className="mu sm">{t.own ? 'Studio opens with this theme chosen' : `Studio opens its theme picker, where you choose ${t.name}`}</span></span><Ic n="ch" /></button>
      <div className="pk off" aria-disabled="true"><span className="ico"><Ic n="deck" z={24} /></span><span><b>A deck you have not built yet</b><span className="mu sm">Change the theme before you build it</span></span></div>
    </div>
    <div style={{ marginTop: 10 }}><Sv2ComingSoon what="Choosing a theme for a deck you have not built yet" /></div>
    <p className="mu sm" style={{ marginTop: 14 }}>Finished decks keep the theme they were built with.</p>
  </Sv2Dialog>
}

export function MoreDialog({ t, onCopy, onRename, onDelete, deleting, onClose }: { t: Sv2Theme; onCopy?: () => void; onRename: () => void; onDelete: () => void; deleting?: boolean; onClose: () => void }) {
  if (!STUDIO_THEME_ACTIONS_V1_ENABLED) {
    return <Sv2Dialog title={t.name} onClose={onClose}>
      <div className="pick">
        <button type="button" className="pk" onClick={onRename}><span className="ico"><Ic n="pen" z={22} /></span><span><b>Rename</b></span><Ic n="ch" /></button>
        <button type="button" className="pk" onClick={onDelete}><span className="ico"><Ic n="bin" z={22} /></span><span><b>Delete</b></span><Ic n="ch" /></button>
      </div>
    </Sv2Dialog>
  }
  const busy = Boolean(deleting)
  return <Sv2Dialog title={t.name} onClose={onClose}>
    <div className="pick">
      {t.own && onCopy ? <button type="button" className="pk" onClick={onCopy}><span className="ico"><Ic n="copy" z={22} /></span><span><b>Copy and edit</b></span><Ic n="ch" /></button> : null}
      <button type="button" className="pk" onClick={onRename} disabled={busy}><span className="ico"><Ic n="pen" z={22} /></span><span><b>Rename</b></span><Ic n="ch" /></button>
      <button type="button" className="pk" onClick={onDelete} disabled={busy}><span className="ico"><Ic n="bin" z={22} /></span><span><b>{busy ? 'Deleting…' : 'Delete'}</b></span><Ic n="ch" /></button>
    </div>
  </Sv2Dialog>
}

export function RenameDialog({ value, error, busy, onChange, onSave, onClose }: { value: string; error?: string; busy: boolean; onChange: (v: string) => void; onSave: () => void; onClose: () => void }) {
  return <Sv2Dialog title="Rename this theme" onClose={onClose} footer={<><Btn onClick={onClose}>Cancel</Btn><Btn c="b p" onClick={onSave} disabled={busy}>Save name</Btn></>}>
    <label className="fld"><span>Theme name</span><input type="text" className={error ? 'bad' : ''} value={value} maxLength={150} onChange={e => onChange(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') onSave() }} />{error ? <p className="er">{error}</p> : null}</label>
  </Sv2Dialog>
}

export function DeleteDialog({ t, isDefault, deleting, onKeep, onDelete, onClose }: { t: Sv2Theme; isDefault: boolean; deleting?: boolean; onKeep: () => void; onDelete: () => void; onClose: () => void }) {
  const busy = STUDIO_THEME_ACTIONS_V1_ENABLED && Boolean(deleting)
  return <Sv2Dialog title="Delete this theme?" onClose={onClose} footer={busy
    ? <><Btn onClick={onKeep}>Keep it</Btn><Btn c="b d" onClick={onDelete} disabled>Deleting…</Btn></>
    : <><Btn onClick={onKeep}>Keep it</Btn><Btn c="b d" onClick={onDelete}>Delete</Btn></>}>
    <div style={{ maxWidth: 260, marginBottom: 14 }}><Sv2Slide k="title" t={t} /></div>
    <p><b>{t.name}</b></p>
    <p className="mu" style={{ marginTop: 6 }}>Decks built with it stay as they are.{isDefault ? ' It is your default, so new decks will start with Corporate Light.' : ''}</p>
  </Sv2Dialog>
}

export function SavingDialog({ onClose }: { onClose: () => void }) {
  return <Sv2Dialog title="Saving your theme" onClose={onClose}><div className="bar"><u style={{ width: '60%' }} /></div><p className="mu" style={{ marginTop: 12 }} role="status">This takes a moment.</p></Sv2Dialog>
}

export function SavedDialog({ t, isDefault, note, onSee, onUse, onClose }: { t: Sv2Theme; isDefault: boolean; note?: ReactNode; onSee: () => void; onUse: () => void; onClose: () => void }) {
  return <Sv2Dialog title={`${t.name} is saved`} onClose={onClose} footer={<><Btn onClick={onSee}>See the theme</Btn><Btn c="b p" onClick={onUse}>Use in a deck</Btn></>}>
    <Sv2Slide k="title" t={t} />
    <p className="mu" style={{ marginTop: 12 }}>{isDefault ? 'It is your default. Every new deck starts with it.' : 'You find it under Yours, and in the theme list in Studio.'}</p>
    {note}
  </Sv2Dialog>
}

export function LeaveDialog({ onDrop, onWait, onClose }: { onDrop: () => void; onWait: () => void; onClose: () => void }) {
  return <Sv2Dialog title="Leave this theme unfinished?" onClose={onClose} footer={<><Btn onClick={onDrop}>Discard it</Btn><Btn c="b p" onClick={onWait}>Keep the draft</Btn></>}>
    <p className="mu">Your draft can wait here until you come back.</p>
  </Sv2Dialog>
}

/** Colours from a logo: the existing brand-kit read (pick a PNG or JPEG, agree, ask once, then use the three colours). Nothing changes in the draft until "Use these colours". */
export function LogoColoursDialog({ kit, onUse, onClose }: { kit: BrandKitController; onUse: (c: { main?: string; second?: string; hi?: string }) => void; onClose: () => void }) {
  const ex = kit.state.extract
  const busy = ex.phase === 'extracting'
  return <Sv2Dialog title="Take the colours from a logo" onClose={onClose}>
    {ex.phase === 'idle' || ex.phase === 'error' || ex.phase === 'no_colors' || ex.phase === 'unavailable' ? <>
      <p className="mu" style={{ marginBottom: 12 }}>{BRAND_COPY.extractIntro}</p>
      {ex.phase !== 'unavailable' ? <label className="fld"><span>{BRAND_COPY.pickFile}</span><input type="file" accept="image/png,image/jpeg" onChange={e => { kit.pick(e.target.files?.[0] ?? null); e.target.value = '' }} /></label> : null}
      {ex.phase === 'error' ? <p className="er" role="alert">{BRAND_EXTRACT_WORDS[ex.code]}</p> : null}
      {ex.phase === 'no_colors' ? <p className="er" role="alert">{BRAND_EXTRACT_WORDS.no_colors}</p> : null}
      {ex.phase === 'unavailable' ? <p className="mu" role="status">{BRAND_EXTRACT_WORDS.unavailable}</p> : null}
    </> : null}
    {ex.phase === 'consent' || ex.phase === 'extracting' ? <>
      <p className="mu sm">{ex.file.name} · {(ex.file.size / 1024).toFixed(0)} KB</p>
      <label className="ck" style={{ gridTemplateColumns: '22px 1fr' }}><input type="checkbox" checked={busy || ex.agreed} disabled={busy} onChange={e => kit.agree(e.target.checked)} /><span>{BRAND_COPY.consent}</span></label>
      <div className="dlg-turn" style={{ justifyContent: 'flex-start' }}><Btn c="b p" disabled={busy || !ex.agreed} onClick={() => { void kit.extract() }}>{busy ? BRAND_COPY.extracting : BRAND_COPY.extractButton}</Btn>{ex.phase === 'consent' ? <Btn onClick={kit.cancel}>{BRAND_COPY.cancel}</Btn> : null}</div>
    </> : null}
    {ex.phase === 'preview' || ex.phase === 'confirmed' ? <>
      <h4>{BRAND_COPY.suggestedHeading}</h4><p className="mu sm" style={{ margin: '4px 0 10px' }}>{BRAND_COPY.suggestedNote}</p>
      <div className="ls">{BRAND_COLOUR_KEYS.filter(k => ex.result.theme_payload[k]).map(k => <div key={k} className="ck" style={{ gridTemplateColumns: '22px 1fr auto', cursor: 'default' }}><i className="swt" style={{ background: ex.result.theme_payload[k] }} /><span>{BRAND_COLOUR_LABELS[k]}</span><code>{ex.result.theme_payload[k]}</code></div>)}</div>
      {ex.result.preview.warnings.length ? <ul className="mu sm" style={{ marginTop: 10, paddingLeft: 18 }}>{ex.result.preview.warnings.map(w => <li key={w}>{w}</li>)}</ul> : null}
      <div className="dlg-turn" style={{ justifyContent: 'flex-start' }}><Btn c="b p" onClick={() => {
        const p = ex.result.theme_payload
        onUse({ main: p.primary_hex, second: p.secondary_hex, hi: p.tertiary_hex })
        kit.markColoursUsed(false)
      }}>{BRAND_COPY.useColours}</Btn><Btn onClick={onClose}>{BRAND_COPY.cancel}</Btn></div>
    </> : null}
  </Sv2Dialog>
}
