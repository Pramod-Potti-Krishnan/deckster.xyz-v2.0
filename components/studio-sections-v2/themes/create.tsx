"use client"
// Make a theme, in five steps, with the slide changing beside the form (the design's create()).
import { Ic } from './icons'
import { Modes, Stage } from './views'
import { Sv2Slide } from './slide'
import { CONFS, OFFERED_SHIP, STEPS, customTheme, isHex, weakMain, allThemes, type Draft, type SlideForm, type SlideKind } from './model'
import { SHIP, type Sv2Theme } from './ship-themes'
import { Sv2ComingSoon } from '../frame/primitives'
import { THEME_FONT_FAMILIES } from '@/lib/theme-fonts'
import { brandFormProblems } from '@/lib/studio-brand-kit'
import type { Sv2Features } from './types'

const Sw = ({ c }: { c: string }) => <i className="swt" style={{ background: c }} title={c} />
const serif = (f: string) => f === 'Lora' || f === 'Playfair Display'

export function Create(p: {
  d: Draft; mine: Sv2Theme[]; step: number; kind: SlideKind; form: SlideForm; err: '' | 'name' | 'save'; features: Sv2Features; busy: boolean
  onStep: (n: number) => void; onField: (patch: Partial<Draft>) => void; onFrom: (id: string) => void; onReset: () => void
  onKind: (k: SlideKind) => void; onForm: (f: SlideForm) => void; onBig: () => void; onLeave: () => void; onSave: () => void; onTake: () => void
}) {
  const { d, step: n, features } = p
  const t = customTheme(d, p.mine), b = allThemes(p.mine).find(x => x.id === d.from) || SHIP[0]
  const weak = weakMain(d.main, t)
  const col = (k: 'main' | 'second' | 'hi', l: string, w: string) => <div key={k}>
    <div className="colr"><input type="color" aria-label={l} value={isHex(d[k]) ? d[k] : '#888888'} onChange={e => p.onField({ [k]: e.target.value })} /><div><b>{l}</b><span className="mu sm">{w}</span></div>
      <input type="text" aria-label={`${l} code`} className={isHex(d[k]) ? '' : 'bad'} value={d[k]} onChange={e => p.onField({ [k]: e.target.value.trim() })} /></div>
    {isHex(d[k]) ? null : <p className="er">Use a # and six letters or numbers, such as #1F6B4A.</p>}
  </div>
  const font = (k: 'hf' | 'bf', l: string) => <div className="fld" key={k}><span>{l}</span><div className="fonts">{THEME_FONT_FAMILIES.map(f => <button type="button" key={f} aria-pressed={d[k] === f} style={{ fontFamily: `'${f}',${serif(f) ? 'Georgia,serif' : 'sans-serif'}` }} onClick={() => p.onField(k === 'hf' ? { hf: f, hfSet: true } : { bf: f })}>{f}</button>)}</div></div>
  const problems = brandFormProblems({ logoUrl: d.logo, footer: d.foot, confidentiality: d.conf })
  const confs = CONFS.includes(d.conf) ? CONFS : [...CONFS, d.conf]
  const nameOk = Boolean(d.name.trim()) && p.err !== 'name'
  const body = [
    () => <><p className="mu" style={{ marginBottom: 14 }}>Pick the one closest to what you want. You change it in the next steps.</p>
      <div className="starts">{[...OFFERED_SHIP, ...p.mine].map(x => <button type="button" key={x.id} aria-pressed={d.from === x.id} onClick={() => p.onFrom(x.id)}><Sv2Slide k="title" t={x} form={x.dk ? 'dark' : 'light'} /><span>{x.name}</span></button>)}</div></>,
    () => <>
      {features.brandKit ? <button type="button" className="b" onClick={p.onTake}><Ic n="img" z={17} />Take them from a logo</button> : <Sv2ComingSoon what="Taking your colours from a logo" />}
      <div style={{ height: 14 }} />
      {col('main', 'Main colour', 'Covers, table heads, key words')}{col('second', 'Second colour', 'Boxes and charts')}{col('hi', 'Highlight', 'The one thing to notice')}
      {weak ? <div className="msg"><Ic n="warn" /><span>The main colour is pale on this background. Deckster darkens it for text, so it stays readable.</span></div> : null}
      <div className="fld"><span>Chart colours</span><div className="sws">{t.p.ch.map((c, i) => <Sw key={i} c={c} />)}</div><p className="mu sm" style={{ marginTop: 6 }}>Worked out from your three.{t.drop ? ` ${t.drop} left out because it looked too much like another.` : ''}</p></div>
      <button type="button" className="lk" onClick={p.onReset}><Ic n="re" z={17} />Back to {b.name} colours</button></>,
    () => features.fonts ? <>{font('hf', 'Headings')}{font('bf', 'Text')}</> : <Sv2ComingSoon what="Choosing fonts for a theme" note="fonts are not switched on for your account yet" />,
    () => features.brandKit ? <>
      <div className="fld"><span>Logo</span>
        <input type="url" inputMode="url" spellCheck={false} maxLength={2100} aria-label="Logo link" className={problems.logoUrl ? 'bad' : ''} placeholder="https://example.com/logo.png" value={d.logo} onChange={e => p.onField({ logo: e.target.value })} />
        {problems.logoUrl ? <p className="er">{problems.logoUrl}</p> : null}
        {d.logo && !problems.logoUrl ? <div className="lgr" style={{ marginTop: 8 }}>{/* eslint-disable-next-line @next/next/no-img-element */}<img className="lo-img" src={d.logo} alt="Your logo" referrerPolicy="no-referrer" /><button type="button" className="lk" onClick={() => p.onField({ logo: '' })}>Remove</button></div> : null}
        <p className="mu sm" style={{ marginTop: 6 }}>A link to a PNG or JPEG you host. Deckster places it on the cover and in the footer.</p></div>
      <label className="fld"><span>Footer text</span><input type="text" value={d.foot} placeholder="Such as your company name" maxLength={60} onChange={e => p.onField({ foot: e.target.value })} /></label>
      <label className="fld"><span>Notice</span><select value={d.conf} onChange={e => p.onField({ conf: e.target.value })}>{confs.map(o => <option key={o} value={o}>{o || 'None'}</option>)}</select></label></>
      : <Sv2ComingSoon what="Adding a logo, footer text and a notice to a theme" />,
    () => <>
      <label className="fld"><span>Theme name</span><input type="text" className={p.err === 'name' ? 'bad' : ''} value={d.name} placeholder="Such as Northwind Spring" maxLength={60} onChange={e => p.onField({ name: e.target.value })} />
        {p.err === 'name' ? <p className="er">You already have a theme called {d.name}. Choose another name.</p> : null}</label>
      <label className="fld"><span>What it is for</span><input type="text" value={d.desc} placeholder="Optional" onChange={e => p.onField({ desc: e.target.value })} /></label>
      <label className="ck" style={{ gridTemplateColumns: '22px 1fr' }}><input type="checkbox" checked={d.def} onChange={e => p.onField({ def: e.target.checked })} /><span>Use it for all my new decks</span></label>
      {p.err === 'save' ? <div className="msg e" style={{ marginTop: 14 }}><Ic n="warn" /><span>It could not be saved. Your theme is still here.</span><button type="button" className="lk" onClick={p.onSave}>Try again</button></div> : null}
      <p className="mu sm" style={{ marginTop: 14 }}>Decks you have already built stay as they are.</p></>,
  ][n - 1]()
  const brandBlocks = features.brandKit && Boolean(problems.logoUrl || problems.footer || problems.confidentiality)
  return <>
    <div className="steps">{STEPS.map((s, i) => <button type="button" key={s} aria-current={i + 1 === n ? 'step' : undefined} className={i + 1 < n ? 'done' : ''} onClick={() => p.onStep(i + 1)}><i>{i + 1 < n ? <Ic n="ok" z={14} /> : i + 1}</i><span>{s}</span></button>)}</div>
    <div className="side make">
      <div className="lv"><div className="mo"><Modes t={t} form={p.form} onForm={p.onForm} /></div><Stage t={t} kind={p.kind} form={p.form} part="" onKind={p.onKind} onBig={p.onBig} /></div>
      <div>
        <h3 style={{ marginBottom: 12 }}>{STEPS[n - 1]}</h3>{body}
        <div className="ft2">{n > 1 ? <button type="button" className="b" onClick={() => p.onStep(n - 1)}>Back</button> : <button type="button" className="b" onClick={p.onLeave}>Cancel</button>}
          {n < 5 ? <button type="button" className="b p" onClick={() => p.onStep(n + 1)}>Next: {STEPS[n].toLowerCase()}</button> : <button type="button" className="b p" onClick={p.onSave} disabled={!nameOk || brandBlocks || p.busy}>{p.err === 'save' ? 'Try again' : 'Save theme'}</button>}</div>
      </div>
    </div>
  </>
}
