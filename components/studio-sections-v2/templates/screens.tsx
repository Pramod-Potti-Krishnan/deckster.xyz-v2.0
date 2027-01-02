"use client"
// Templates, revised section: the screens of sections-v2/templates (TP2-1 to TP2-41), as plain presentational components.
// The words, the order and the controls are the design's. A control either has a handler (the container wires it to an existing call) or is
// a plain "Coming soon" notice. Every class is scoped under .sv2-templates (sv2-templates.css).
import { useRef, type ReactNode } from 'react'
import { Sv2ComingSoon } from '../frame/primitives'
import { Ic } from './icons'
import { Enlarge, SlidePicture, Thumb, hasBoxes } from './live-parts'
import type { Choice, LiveSrc } from './live'
import {
  KN, STAGES, about, barWidth, cardSub, mm, plural, readHeadline,
  type Kind, type Place, type ProgressModel, type SlideInfo, type Tpl, type Unread,
} from './model'

const Btn = ({ onClick, children, cls = '', icon, disabled, label }: { onClick?: () => void; children: ReactNode; cls?: string; icon?: string; disabled?: boolean; label?: string }) =>
  <button type="button" className={`b ${cls}`} onClick={onClick} disabled={disabled} aria-label={label}>{icon ? <Ic n={icon} z={17} /> : null}{children}</button>

export const Pic = () => <span className="pic no"><Ic n="img" z={22} /><em>No preview yet</em></span>

/** Something the page cannot do yet, in the place where the control would be (a plain notice, never a dead button). */
export const Soon = ({ what, note }: { what: string; note?: string }) => <Sv2ComingSoon what={what} note={note} />

export function Mid({ icon, title, text, children }: { icon: string; title: string; text: string; children?: ReactNode }) {
  return <div className="mid"><span className="ico"><Ic n={icon} z={24} /></span><h3>{title}</h3><p className="mu">{text}</p>{children}</div>
}

export function Steps({ at }: { at: 1 | 2 | 3 }) {
  return <div className="steps" role="list" aria-label="Steps">{['Upload', 'See what was read', 'Save'].map((s, i) =>
    <div role="listitem" key={s} aria-current={i + 1 === at ? 'step' : undefined} className={i + 1 < at ? 'done' : ''}><i>{i + 1 < at ? <Ic n="ok" z={14} /> : i + 1}</i><span>{s}</span></div>)}</div>
}

// ---- Your templates (TP2-1, 2, 3, 33, 34, 40) ------------------------------------------------------------------------------------------

export interface ReadingCard { name: string; line: string; templateId: string | null }

export function Drop({ onFile, disabled }: { onFile: (f: File) => void; disabled?: boolean }) {
  const input = useRef<HTMLInputElement>(null)
  const choose = () => { if (!disabled) input.current?.click() }
  return <div className="drop" role="button" tabIndex={disabled ? -1 : 0} aria-disabled={disabled} aria-label="Choose a file"
    onClick={choose} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose() } }}
    onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); const f = e.dataTransfer.files?.[0]; if (f && !disabled) onFile(f) }}>
    <span className="ico"><Ic n="up" z={24} /></span><b>Drop a presentation here</b><span className="mu">PowerPoint (.pptx), up to 100 MB</span><span className="b pr">Choose a file</span>
    <input ref={input} type="file" accept=".pptx" hidden disabled={disabled} onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f) }} />
  </div>
}

export function Hero({ onFile, onStudioDeck, disabled, hideStudioDeck }: { onFile: (f: File) => void; onStudioDeck: () => void; disabled?: boolean; hideStudioDeck?: boolean }) {
  return <div className="hero"><div><h3>Turn a deck you like into a template</h3><p className="mu">Upload it once. Deckster reads the look of it, and finds the place for every text, chart and picture.{hideStudioDeck ? '' : ' Next time you give only a new topic.'}</p>
    <p className="foot"><Ic n="lock" z={17} />You decide whether the old words are kept.</p></div>
    <div><Drop onFile={onFile} disabled={disabled} />{hideStudioDeck ? null : <p className="mu" style={{ marginTop: 14, textAlign: 'center' }}>or <button type="button" className="lk" onClick={onStudioDeck}>use a deck you built in Studio</button></p>}</div></div>
}

export function TemplateCard({ t, onOpen, reading, onBad }: { t: Tpl; onOpen: () => void; reading?: string | null; onBad?: () => void }) {
  return <button type="button" className="cd" onClick={onOpen}>
    {reading ? <span className="pic no rdn"><span className="spin" aria-label="Working" /><em>{reading}</em></span> : t.cover !== undefined ? <Thumb src={t.cover} onBad={onBad} fallback={<Pic />} /> : <Pic />}
    <b>{t.name}</b><span className="mu">{cardSub(t)}</span>
    {reading ? <span className="mu"><span className="st wait">Still working</span></span> : null}
  </button>
}

export function ReadingTile({ card }: { card: ReadingCard }) {
  return <div className="cd"><span className="pic no rdn"><span className="spin" aria-label="Working" /><em>Reading</em></span><b>{card.name}</b><span className="mu"><span className="st wait">{card.line}</span></span></div>
}

/** Live only: how many templates have no previews, whether they are being drawn now, and the button that draws them ("Draw the previews", TP2-3). */
export interface DrawProps { missing: number; drawing: boolean; onDraw: () => void }

export function TemplatesList({ list, q, onQ, onOpen, onUpload, reading, readingFor, uploadOff, draw, onBad }: {
  list: Tpl[]; q: string; onQ: (v: string) => void; onOpen: (id: string) => void; onUpload: () => void
  reading: ReadingCard | null; readingFor: (t: Tpl) => string | null; uploadOff: boolean; draw?: DrawProps; onBad?: () => void
}) {
  const hit = list.filter(t => t.name.toLowerCase().includes(q.toLowerCase()))
  return <>
    <div className="hd" style={{ marginTop: 4 }}>
      <label className="in"><Ic n="find" z={17} /><input placeholder="Find a template by name" aria-label="Find a template by name" value={q} onChange={e => onQ(e.target.value)} /></label>
      <p className="mu">{plural(list.length, 'template')}</p>
      {uploadOff ? null : <Btn cls="pr onlyn" icon="up" onClick={onUpload}>Upload a deck</Btn>}
    </div>
    {q ? null : draw ? (draw.missing > 0 || draw.drawing
      ? <div className="msg q" data-live-draw><Ic n="img" z={20} /><span>{draw.drawing ? 'Deckster is drawing the previews. Each one appears here as soon as it is ready.'
          : draw.missing === 1 ? 'One template was uploaded before previews existed. It works; Deckster can draw its preview now.'
            : `These ${draw.missing} were uploaded before previews existed. They work; Deckster can draw their previews now.`}</span>
        <Btn cls="pr" onClick={draw.onDraw} disabled={draw.drawing}>{draw.drawing ? 'Drawing the previews…' : 'Draw the previews'}</Btn></div> : null)
      : <div className="msg q"><Ic n="img" z={20} /><span>These {list.length} were uploaded before previews existed. They work; Deckster can draw their previews now.</span><Soon what="Draw the previews" /></div>}
    {hit.length || reading ? <div className="cards big">
      {reading && !q ? <ReadingTile card={reading} /> : null}
      {hit.map(t => <TemplateCard key={t.id} t={t} onOpen={() => onOpen(t.id)} reading={readingFor(t)} onBad={onBad} />)}
      {!q && !uploadOff ? <button type="button" className="cd" onClick={onUpload}><span className="pic upl"><Ic n="up" z={22} /><b>Upload a deck</b></span></button> : null}
    </div> : <div className="ls" style={{ padding: 44, textAlign: 'center' }}><h3>No template has that name</h3><p className="mu" style={{ margin: '6px 0 14px' }}>Show them all, or upload a deck as a new one.</p>
      <div className="acts2" style={{ justifyContent: 'center' }}><Btn onClick={() => onQ('')}>Show all</Btn>{uploadOff ? null : <Btn cls="pr" onClick={onUpload}>Upload a deck</Btn>}</div></div>}
  </>
}

// ---- Upload (TP2-4, 5, 37 to 41) -------------------------------------------------------------------------------------------------------

export function UploadChoose({ onFile, off }: { onFile: (f: File) => void; off: boolean }) {
  return <>
    <Steps at={1} />
    {off ? <Soon what="Uploading a deck" /> : null}
    <Drop onFile={onFile} disabled={off} />
    <div className="three">{[['The look', 'Colours, type, bands and lines'], ['The places', 'Each text box, table, chart and picture'], ['The room', 'How many words fit in each place']].map(x =>
      <div key={x[0]}><b>{x[0]}</b><p className="mu">{x[1]}</p></div>)}</div>
  </>
}

/** The reading card. `m` is null while the file is still being sent. */
export function ProgressCard({ name, sendPct, m, problem, retryable, onUseNow, onTryAgain, onDismiss, usingNow, typical }: {
  name: string; sendPct: number | null; m: ProgressModel | null; problem: string | null; retryable: boolean
  onUseNow: (() => void) | null; onTryAgain: (() => void) | null; onDismiss: () => void; usingNow: boolean
  /** Live only: undefined = today's "Coming soon"; null = the service has no typical time yet (shows nothing); a string = the line. */
  typical?: string | null
}) {
  const end = !!m?.end
  const stage = m?.stage ?? 0
  const sending = sendPct !== null
  const known = !!m && m.detailed
  const sub = sending ? `Sending your file: ${sendPct}%.`
    : end ? (m!.lost ? 'The reading did not finish.' : 'The last step did not finish. Nothing is lost.')
      : !known ? `Running for ${mm(m?.elapsedS ?? 0)}.`
        : stage < 3 ? `Running for ${mm(m!.elapsedS ?? 0)}.`
          : m!.late ? `${m!.done ?? 0} of ${m!.total ?? '?'} slides done. No time estimate until the next news.`
            : `${m!.done ?? 0} of ${m!.total ?? '?'} slides done${m!.etaS ? `, ${about(m!.etaS)} left` : ''}.`
  const width = sending ? sendPct : m ? barWidth(stage, m.elapsedS, m.done, m.total) : 0
  return <div className="ls rdg pgx"><div className="pgh"><div><h3>{end ? 'Stopped before the end' : `Reading ${name}`}</h3><p className="mu">{sub}</p></div>
    {m?.elapsedS != null ? <span className="clk"><Ic n="clock" z={16} />{mm(m.elapsedS)}</span> : null}</div>
    <div className="bar" style={{ margin: '14px 0 10px' }}><u style={{ width: `${Math.min(100, width)}%` }} /></div>
    {end || sending ? null : <p className={`live ${m?.late ? 'late' : ''}`} role="status"><i />{m?.late
      ? `Taking longer than usual. Still working${m.heartbeatS !== null ? `: the last sign of life came ${m.heartbeatS} s ago` : ''}.`
      : `Still working.${m?.heartbeatS != null ? ` Last update ${m.heartbeatS} s ago.` : ''}`}</p>}
    {problem ? <p className="mu sm" role="status">{problem}</p> : null}
    {!sending && !known && !end ? <Soon what="Slides done and time left" note="the service has not sent them yet" /> : null}
    {!sending && !end && known && stage < 3 ? (typical === undefined ? <p className="mu sm">Typical time for a deck of this size <span className="soon">Coming soon</span></p> : typical ? <p className="mu sm" data-live-typical>{typical}</p> : null) : null}
    {sending || known || end ? STAGES.map((r, i) => {
      const stop = end ? stage : -1
      const d = !sending && (end ? i < stop : i < stage), n = !sending && !end && i === stage, x = end && i === stop
      return <div className={`row2 stp ${n ? 'now' : ''}`} key={r.title}><span className="ico s"><Ic n={r.icon} z={18} /></span>
        <div><b>{r.title}</b><p className="mu sm">{n && i === 3 ? `${m?.done ?? 0} of ${m?.total ?? '?'} slides` : x ? `Stopped: ${m?.note ?? 'the last step did not finish.'}${retryable ? ' It can be tried again.' : ''}` : r.note}</p>
          {n && i === 3 && m && m.dots.length ? <div className="dots">{m.dots.map((on, k) => <i key={k} className={on ? 'on' : ''} />)}</div> : null}</div>
        {d ? <Ic n="ok" z={20} /> : n ? <span className="spin" aria-label="Working" /> : x ? <Ic n="warn" z={20} /> : <span className="mu sm">Next</span>}</div>
    }) : null}
    {m?.asIs && !m.lost ? <div className="msg q asis"><Ic n="ok" z={20} /><span><b>{end ? 'The template works as uploaded.' : 'You can use it now, as uploaded.'}</b>{' '}
      {end ? 'Every slide keeps its own layout; new words go in the places already found.' : 'Deckster keeps learning in the background and tells you when it is fully ready.'}</span>
      {end ? (onTryAgain ? <Btn cls="pr" onClick={onTryAgain}>Try the last step again</Btn> : null) : onUseNow ? <Btn cls="pr" onClick={onUseNow} disabled={usingNow}>Use it now</Btn> : null}</div> : null}
    {end && (!m?.asIs || m.lost) && onTryAgain ? <div className="acts2" style={{ marginTop: 12 }}><Btn cls="pr" onClick={onTryAgain}>Try again</Btn></div> : null}
    <p className="mu sm leave"><Ic n="lock" z={15} />{m?.late || end ? 'You can close this page. Your file and the template are kept.' : 'You can leave this page. Reading carries on, and the template shows "Ready" in Your templates.'}</p>
    {end ? <div className="acts2" style={{ marginTop: 10 }}><Btn cls="lk" onClick={onDismiss}>Close this</Btn></div> : null}
  </div>
}

// ---- What was read (TP2-6, 15) ---------------------------------------------------------------------------------------------------------

export function ReadScreen({ slides, unread, onSlide, onMiss, onOk, unknown, thumb, onBad }: {
  slides: SlideInfo[]; unread: Unread[]; onSlide: (i: number) => void; onMiss: () => void; onOk: () => void; unknown: boolean
  /** Live only: the picture of slide n (small size), or null. */
  thumb?: (n: number) => LiveSrc | null; onBad?: () => void
}) {
  return <>
    <Steps at={2} />
    <div className="hd"><div><h3>{readHeadline(slides)}</h3><p className="mu">{unknown ? 'The places of each slide are not available for this template yet.' : 'Open a slide to see each place Deckster found.'}</p></div>
      {unread.length ? <Btn icon="warn" onClick={onMiss}>See the {plural(unread.length, 'place')} it could not read</Btn> : null}
      <Btn cls="pr" onClick={onOk}>Looks right</Btn></div>
    <div className="rd"><div><div className="ls lk2"><h4>The look</h4><Soon what="Colours, type, bands and logo" /></div></div>
      <div className="cards">{slides.map((s, i) => <button type="button" className="cd" key={s.n} onClick={() => onSlide(i)}>{thumb ? <Thumb src={thumb(s.n)} onBad={onBad} fallback={<Pic />} /> : <Pic />}<b>{s.n}. {s.title}</b>
        <span className={`st ${s.partly ? 'hold' : ''}`}>{s.partly ? 'Partly read' : s.places ? plural(s.places.length, 'place') : s.counts ? plural(s.counts.editable, 'place') : 'Read'}</span></button>)}</div></div>
  </>
}

// ---- One slide and its places (TP2-7 to 14, 35, 36) ------------------------------------------------------------------------------------

const KindBadge = ({ k }: { k: Kind }) => <span className={`ky ${k}`}><Ic n={KN[k][1]} z={17} /></span>

function PlaceDetail({ p, onBack, onChoice, saving }: { p: Place; onBack: () => void; onChoice?: (c: Choice) => void; saving?: boolean }) {
  const k = KN[p.kind]
  const choosable = !!onChoice && !!p.id && p.measured === false
  return <div className="ls pad"><p className="mu sm">{k[0]}</p><h3 style={{ margin: '2px 0 10px' }}>{p.name}</h3>
    {p.kind === 'x' ? <>
      <p>Deckster sees this, but cannot measure the boxes inside. New words could break it, so none are written here.</p>
      {choosable ? <div className="opt one" data-live-choice>
        <button type="button" onClick={() => onChoice?.('stay')} disabled={saving} aria-pressed={p.choice !== 'leave'}><b>Keep it as in your file</b><span className="mu sm">The same words every time</span></button>
        <button type="button" onClick={() => onChoice?.('leave')} disabled={saving} aria-pressed={p.choice === 'leave'}><b>Leave it out</b><span className="mu sm">The place stays empty for you</span></button></div> : <>
      <div className="opt one"><button type="button" disabled aria-pressed="true"><b>Keep it as in your file</b><span className="mu sm">The same words every time</span></button>
        <button type="button" disabled aria-pressed="false"><b>Leave it out</b><span className="mu sm">The place stays empty for you</span></button></div>
      <div style={{ marginTop: 12 }}><Soon what="Choosing for each place" /></div></>}
    </> : <>
      <p>{p.asPicture ? 'In your file this chart is only a picture, so it has no figures to change. It stays as it is' : k[2]}.</p>
      {p.stays && !p.asPicture ? <p className="mu sm" style={{ marginTop: 6 }}>It is the same on every deck made from this template.</p> : null}
      {p.fits.length ? <><h4 style={{ margin: '16px 0 6px' }}>What fits here</h4><ul className="yes">{p.fits.map(x => <li key={x}><Ic n="ok" z={17} />{x}</li>)}</ul></> : null}
      {p.asPicture ? <><h4 style={{ margin: '16px 0 6px' }}>If you want new figures</h4><p className="mu">Put a real chart in its place in PowerPoint and upload the file again.</p></>
        : p.kind === 'c' ? <><h4 style={{ margin: '16px 0 6px' }}>What you will give</h4><p className="mu">{p.gives.length ? `${p.gives.join(', ')}. ` : ''}Deckster never invents figures for a chart.</p></>
          : p.kind === 'p' ? <><h4 style={{ margin: '16px 0 6px' }}>When you use the template</h4><p className="mu">Deckster can draw a new picture, you can add one, or the place stays plain.</p></> : null}
    </>}
    <div style={{ marginTop: 18 }}><button type="button" className="lk" onClick={onBack}><Ic n="back" z={17} />All places on this slide</button></div></div>
}

/** Live only: the slide's picture, the canvas the boxes are measured on, and what the choice buttons do. */
export interface SlideLive { src: LiveSrc | null; canvas: { w: number; h: number }; onEnlarge: () => void; onBad: () => void; onChoice: (c: Choice) => void; saving: boolean }

export function SlideScreen({ s, index, total, place, onPlace, onTurn, onBack, live }: {
  s: SlideInfo; index: number; total: number; place: number | null; onPlace: (i: number | null) => void; onTurn: (d: number) => void; onBack: () => void; live?: SlideLive
}) {
  const places = s.places, a = place !== null && places ? places[place] : null
  const unread = places?.filter(p => p.kind === 'x').length ?? 0
  return <>
    <button type="button" className="lk" onClick={onBack}><Ic n="back" z={17} />All slides</button>
    <div className="hd" style={{ margin: '6px 0 14px' }}><div><h3>{s.n}. {s.title}</h3><p className="mu">{s.partly ? (unread ? `Partly read. ${unread === 1 ? 'One place needs' : `${unread} places need`} your decision.` : 'Partly read.') : 'Read fully.'}</p></div>
      <Btn icon="left" onClick={() => onTurn(-1)} disabled={total < 2}>Previous</Btn><Btn icon="ch" onClick={() => onTurn(1)} disabled={total < 2}>Next</Btn></div>
    <div className="side"><div>{live && (live.src || hasBoxes(places)) ? <SlidePicture src={live.src} canvas={live.canvas} places={places ?? []} selected={place} onPlace={onPlace} onBad={live.onBad} /> : <div className="pv big"><Pic /></div>}
      {live && hasBoxes(places) ? <><p className="mu sm" style={{ marginTop: 10 }}>Select a place on the slide, or in the list.</p>{live.src ? <div style={{ marginTop: 6 }}><Enlarge onClick={live.onEnlarge} /></div> : <p className="mu sm" style={{ marginTop: 4 }}>There is no picture of this slide, so the places are drawn on an empty one.</p>}</> : <>
        <p className="mu sm" style={{ marginTop: 10 }}>{places ? 'Select a place in the list.' : ''}</p>
        {live && live.src ? <div style={{ marginTop: 6 }}><Enlarge onClick={live.onEnlarge} /></div> : null}
        <div style={{ marginTop: 10 }}><Soon what="Each place marked on the slide" /></div></>}</div>
      {a ? <PlaceDetail p={a} onBack={() => onPlace(null)} onChoice={live?.onChoice} saving={live?.saving} />
        : <div className="ls">{places ? places.map((p, n) => <button type="button" className="rw pr2" key={n} onClick={() => onPlace(n)}><KindBadge k={p.kind} /><span><b>{p.name}</b><span className="mu sm">{KN[p.kind][2]}</span></span><span className="ch mu"><Ic n="ch" /></span></button>)
          : s.counts ? [['t', plural(s.counts.editable, 'editable place')], ['p', `${s.counts.picture} kept as ${s.counts.picture === 1 ? 'a picture' : 'pictures'}`], ['x', `${s.counts.dropped + s.counts.textListed} left out`]].filter(r => !r[1].startsWith('0 ')).map(r =>
            <div className="rw pr2" key={r[0]}><KindBadge k={r[0] as Kind} /><span><b>{r[1]}</b></span><span /></div>) : <div className="rw pr2"><span /><span className="mu">The places of this slide are not available yet.</span><span /></div>}</div>}</div>
  </>
}

// ---- Save (TP2-16, 17) -----------------------------------------------------------------------------------------------------------------

/** Live only: which of the two the person chose, the buttons that choose, and the pictures that show how the slides will look. */
export interface SaveLive { keep: boolean; onKeep: (keep: boolean) => void; thumb: (n: number) => LiveSrc | null; onBad: () => void }

export function SaveScreen({ name, onName, canRename, onBack, onSave, saving, live }: {
  name: string; onName: (v: string) => void; canRename: boolean; onBack: () => void; onSave: () => void; saving: boolean; live?: SaveLive
}) {
  return <>
    <Steps at={3} />
    <div className="side sv"><div>
      <label className="fld"><span>Name</span><input type="text" value={name} onChange={e => onName(e.target.value)} disabled={!canRename} /></label>
      {canRename ? null : <div style={{ marginBottom: 16 }}><Soon what="Renaming a template" /></div>}
      <h4 style={{ margin: '6px 0 10px' }}>What should the template keep?</h4>
      {live ? <div className="opt one" data-live-keep>
        <button type="button" onClick={() => live.onKeep(false)} disabled={saving} aria-pressed={!live.keep}><b>The design only</b><span className="mu sm">The look and the places. The old words, figures and pictures are removed.</span></button>
        <button type="button" onClick={() => live.onKeep(true)} disabled={saving} aria-pressed={live.keep}><b>The design and the original content</b><span className="mu sm">You can also start from an exact copy. Choose this only for material you may keep.</span></button></div> : <>
      <div className="opt one"><button type="button" disabled aria-pressed="true"><b>The design only</b><span className="mu sm">The look and the places. The old words, figures and pictures are removed.</span></button>
        <button type="button" disabled aria-pressed="false"><b>The design and the original content</b><span className="mu sm">You can also start from an exact copy. Choose this only for material you may keep.</span></button></div>
      <div style={{ marginTop: 12 }}><Soon what="Removing the old words and pictures" note="the template is saved as uploaded" /></div></>}
      <div className="ft2"><Btn onClick={onBack}>Back</Btn><Btn cls="pr" onClick={onSave} disabled={!name.trim() || saving}>Save the template</Btn></div></div>
      <div><p className="mu sm" style={{ marginBottom: 8 }}>How its slides will look in your library</p>
        {live ? <><Thumb src={live.thumb(1)} onBad={live.onBad} fallback={<Pic />} /><div className="tri">{[2, 3, 4].map(n => <Thumb key={n} src={live.thumb(n)} onBad={live.onBad} fallback={<Pic />} />)}</div></> : <><Pic /><div className="tri"><Pic /><Pic /><Pic /></div></>}</div></div>
  </>
}

// ---- One template (TP2-18 to 21, 28, 30 to 32) -----------------------------------------------------------------------------------------

export interface OneProps {
  t: Tpl; slides: SlideInfo[]; canUse: boolean; useHeld: string | null; useOriginal: boolean; newTopic: boolean; hideNewTopicSoon?: boolean; busy: boolean
  onBack: () => void; onUse: () => void; onCopy: () => void; onMore: () => void; onRedraw: () => void; onRead: () => void; reading: string | null
  /** Live only: the picture of slide n (small size), or null. */
  thumb?: (n: number) => LiveSrc | null; onBad?: () => void
}

export function OneScreen(p: OneProps) {
  const { t } = p
  const w = t.readiness === 'prepared', f = t.readiness === 'failed'
  return <>
    <button type="button" className="lk" onClick={p.onBack}><Ic n="back" z={17} />All templates</button>
    <div className="hd" style={{ margin: '6px 0 14px' }}><div><h3>{t.name}</h3><p className="mu">{[t.slides === null ? null : plural(t.slides, 'slide'), `from ${t.composer ? 'an uploaded deck' : 'a Studio deck'}`].filter(Boolean).join(', ')}. {' '}
      {p.reading ? <span className="st wait">{p.reading}</span> : w ? <span className="st wait">Prepared, not checked yet</span> : f ? <span className="st bad">No preview</span> : <span className="st">Ready</span>}</p></div>
      {p.newTopic ? <Btn cls="pr" onClick={p.onUse} disabled={!p.canUse || p.busy}>Use with a new topic</Btn> : null}
      {p.useOriginal ? <Btn icon="copy" onClick={p.onCopy} disabled={!!p.useHeld || p.busy}>Use the original</Btn> : null}
      <button type="button" className="ib" onClick={p.onMore} aria-label="More"><Ic n="dots" /></button></div>
    {!p.newTopic && !p.hideNewTopicSoon && !w && !f ? <div style={{ marginBottom: 16 }}><Soon what="Use with a new topic" /></div> : null}
    {w ? <div className="msg q"><Ic n="eye" z={20} /><span>Deckster draws every slide once and looks at it.</span></div>
      : f ? <div className="msg e"><Ic n="warn" z={20} /><span>The preview could not be drawn, so this template is not ready.</span><Btn cls="lk" onClick={p.onRedraw}>Draw it again</Btn></div> : null}
    <p style={{ margin: '0 0 14px' }}><button type="button" className="lk" onClick={p.onRead}>See what was read</button></p>
    <div className="cards big">{p.slides.map(s => <div className="cd" key={s.n}>{p.thumb ? <Thumb src={p.thumb(s.n)} onBad={p.onBad} fallback={<Pic />} /> : <Pic />}<b>{s.n}. {s.title}</b>
      {w || f ? null : <span className="mu">{s.kinds.length ? s.kinds.join(', ') : s.counts ? plural(s.counts.editable, 'place') : ''}</span>}</div>)}</div>
  </>
}

export interface Deck { id: string; title: string; slides: number | null; date: string | null; presentationId: string }

export function StudioDecks({ decks, state, onPick, busy }: { decks: Deck[]; state: 'loading' | 'ok' | 'error'; onPick: (d: Deck) => void; busy: string | null }) {
  return <>
    <p className="mu" style={{ margin: '4px 0 16px' }}><b>A deck you built can become a template too.</b> It is saved in the same way as an uploaded one.</p>
    {state === 'loading' ? <p className="mu" role="status">Loading your decks…</p>
      : state === 'error' ? <div className="msg e"><Ic n="warn" z={20} /><span>Your decks could not be loaded. Nothing is lost.</span></div>
        : decks.length ? <div className="ls">{decks.map(d => <button type="button" className="rw dr" key={d.id} disabled={!!busy} onClick={() => onPick(d)}><Pic />
          <span><b>{d.title}</b><span className="mu sm">{[d.slides === null ? null : plural(d.slides, 'slide'), d.date].filter(Boolean).join(', ')}</span></span>
          <span className="mu sm">{busy === d.id ? 'Saving…' : 'Every place is known already'}</span><span className="ch mu"><Ic n="ch" /></span></button>)}</div>
          : <div className="ls" style={{ padding: 32, textAlign: 'center' }}><p className="mu">No finished deck yet. Build one in Studio, then come back.</p></div>}
  </>
}
