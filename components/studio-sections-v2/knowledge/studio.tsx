"use client"
// The search moment in a Studio chat (KN-9 to KN-15, KN-17). Presentation only: it takes what was found as props and shows it.
// It is NOT mounted anywhere yet: the Studio chat is not part of this section's files, and no service searches documents in place.
// A button shows only when its handler is given, so nothing here is a dead control.
import { useState, type ReactNode } from "react"
import { Sv2Dialog, Sv2Page } from "../frame/primitives"
import { Ic, type IconName } from "./icons"
import { Row2, Switch } from "./dialogs"
import { pl, type SrcKey } from "./model"
import "./knowledge.css"

export interface OldNumber { name: string; was: string; now: string; wasSrc: string; nowSrc: string; line: string
  /** How the older number is cited on the slide ("Fresh range review, slide 8"). */ wasCite: string }
export interface Fact {
  /** The fact as a sentence. */ s: string
  src: SrcKey | "web"
  /** "Forecast pilot results.pdf, page 4" */ doc: string
  /** Why it fits ("The main result of the pilot"). */ why: string
  /** Big figure and its caption, for the slide. */ big: string; cap: string
  old?: OldNumber
}
export interface Lane { icon: IconName; title: string; text: string; pct: number; done: boolean }
export type StudioDlg = "num" | "why" | "pub" | null
export interface StudioHandlers {
  toggle?: (i: number, on: boolean) => void; build?: () => void; again?: () => void; useWeb?: () => void
  connectAnother?: () => void; seeSlides?: () => void; keepOld?: (keep: boolean) => void; names?: () => void
}
export interface StudioProps {
  stage: "look" | "found" | "none" | "build"
  brief: string
  lanes?: Lane[]
  facts?: Fact[]
  off?: Record<number, boolean>
  keepOld?: boolean
  /** Name of a source that did not answer (KN-14). */ missing?: string | null
  /** "Google Drive and OneDrive & SharePoint" (KN-15). */ searched?: string
  /** "parking" (KN-15). */ nothingAbout?: string
  /** What the facts must be about (KN-12): "the forecasting pilot or the board". */ whyAbout?: string
  /** Build: the slide, and the facts on it (indexes into `facts`). */
  slide?: { title: string; sub: string; of: string; facts: number[] }
  showNames?: boolean
  dlg?: StudioDlg
  on?: StudioHandlers
}

const own = (f: Fact) => f.src !== "web"

function Chat({ brief, mid, right }: { brief: string; mid: ReactNode; right: ReactNode }) {
  return <div className="stu"><div className="chat"><div className="me">{brief}</div>{mid}<div className="inp"><span>Ask for a change</span><Ic n="up" z={18} /></div></div><div>{right}</div></div>
}

function Lanes({ lanes }: { lanes: Lane[] }) {
  return <div className="ls pad"><h4>Searching now</h4>{lanes.map(l => <div className="ln3" key={l.title}><span className="ico s"><Ic n={l.icon} z={18} /></span><div><b>{l.title}</b><span className="mu sm">{l.text}</span><div className="bar"><u style={{ width: `${Math.min(100, l.pct)}%` }} /></div></div>{l.done ? <Ic n="ok" z={18} /> : null}</div>)}</div>
}

export function Sv2StudioMoment(p: StudioProps) {
  const [dlg, setDlg] = useState<StudioDlg>(p.dlg ?? null)
  const on = p.on ?? {}
  const facts = p.facts ?? [], off = p.off ?? {}
  const idx = facts.map((_, i) => i)
  const used = idx.filter(i => !off[i])
  const ownIdx = idx.filter(i => own(facts[i])), webIdx = idx.filter(i => !own(facts[i]))
  const changed = facts.find(f => f.old)?.old
  const close = () => setDlg(null)

  let body: ReactNode = null
  if (p.stage === "look") {
    const web = p.lanes?.some(l => l.icon !== "web" && l.icon !== "deck")
    body = <Chat brief={p.brief} mid={<div className="ai"><b>Searching the web{web ? " and your documents" : ""}</b><p className="mu">I read titles and contents first, and open only the best few.</p></div>} right={<Lanes lanes={p.lanes ?? []} />} />
  } else if (p.stage === "none") {
    body = <Chat brief={p.brief}
      mid={<div className="ai"><b>Your documents say nothing about {p.nothingAbout}.</b><p className="mu">I searched {p.searched}. The web has some good pages. Shall I use those?</p>
        {on.useWeb || on.connectAnother ? <div className="acts2" style={{ marginTop: 12 }}>{on.useWeb ? <button type="button" className="b p" onClick={on.useWeb}><Ic n="web" z={17} />Use the web</button> : null}{on.connectAnother ? <button type="button" className="b" onClick={on.connectAnother}><Ic n="plus" z={17} />Connect another source</button> : null}</div> : null}</div>}
      right={<div className="emp"><Ic n="find" z={26} /><p className="mu">Deckster says when it finds nothing. It never fills the gap with a guess.</p></div>} />
  } else if (p.stage === "build") {
    const sl = p.slide
    const u = (sl?.facts ?? []).filter(i => used.includes(i))
    body = <Chat brief={p.brief}
      mid={<><div className="ai"><b>The deck uses {pl(used.length, "fact")}.</b><p className="mu">{used.filter(i => own(facts[i])).length} from your documents and {used.filter(i => !own(facts[i])).length} from the web. Each figure names its source below it.</p></div>
        {on.seeSlides ? <div className="ai"><button type="button" className="lk" onClick={on.seeSlides}>See every slide and its source</button></div> : null}</>}
      right={sl ? <><div className="bsl"><div className="bt"><b>{sl.title}</b><span>{sl.sub}</span></div>
        <div className="bc">{u.map((i, n) => { const f = facts[i], o = f.old && p.keepOld; return <div key={i}><big>{o ? f.old!.was : f.big}</big><p>{f.cap} <sup>[{n + 1}]</sup></p></div> })}</div>
        <small>{u.map((i, n) => { const f = facts[i], o = f.old && p.keepOld; return <span key={i}>[{n + 1}] {o ? f.old!.wasCite : f.doc}{"   "}</span> })}</small></div>
        <p className="mu sm" style={{ marginTop: 12 }}>{sl.of}</p></> : null} />
  } else {
    const row = (i: number) => {
      const f = facts[i], o = f.old && p.keepOld
      return <label key={i} className={`pf ${off[i] ? "no" : ""}`}>
        <input type="checkbox" checked={!off[i]} disabled={!on.toggle} onChange={e => on.toggle?.(i, e.target.checked)} />
        <span><b>{o ? f.s.replace(f.old!.now, f.old!.was) : f.s}</b><span className="mu sm">{o ? f.old!.wasSrc : f.doc}</span></span>
        {f.old ? <span className="bd2">{p.keepOld ? "Old number" : "Changed"}</span> : null}</label>
    }
    body = <Chat brief={p.brief}
      mid={<>
        {p.missing ? <div className="ai"><b>{p.missing} did not answer.</b><p className="mu">I carried on without it, so something may be missing.</p>{on.again ? <button type="button" className="lk" onClick={on.again}><Ic n="re" z={17} />Search it again</button> : null}</div> : null}
        <div className="ai hi"><b>I found {pl(facts.length, "fact")} that fit{changed ? ", and one number has changed" : ""}.</b>
          <p className="mu">{ownIdx.length} from your documents, {webIdx.length} from the web.{changed ? ` ${changed.line}` : ""}</p>
          {changed ? <button type="button" className="lk" onClick={() => setDlg("num")}>See both numbers</button> : null}</div>
        <div className="ai"><p>Shall I build with {used.length === facts.length ? "all of them" : `these ${used.length}`}?</p>
          <div className="acts2" style={{ marginTop: 12 }}>{on.build ? <button type="button" className="b p" disabled={!used.length} onClick={on.build}>Build the deck</button> : null}<button type="button" className="b" onClick={() => setDlg("why")}>How did you choose?</button></div></div></>}
      right={<div className="ls"><div className="lh"><b>From your documents</b><span className="mu sm">{ownIdx.length}</span></div>{ownIdx.map(row)}
        <div className="lh" style={{ borderTop: "1px solid var(--ln)" }}><b>From the web</b><span className="mu sm">{webIdx.length}</span></div>{webIdx.map(row)}</div>} />
  }

  return <>
    {body}
    {dlg === "num" && changed ? <Sv2Dialog title={`${changed.name} has two numbers`} onClose={close} footer={<button type="button" className="b p" onClick={close}>{p.keepOld ? `Use ${changed.was}` : `Use ${changed.now}`}</button>}>
      <div className="opt">
        <button type="button" aria-pressed={!p.keepOld} onClick={() => on.keepOld?.(false)} disabled={!on.keepOld}><big>{changed.now}</big><b>Newest</b><span className="mu sm">{changed.nowSrc}</span></button>
        <button type="button" aria-pressed={!!p.keepOld} onClick={() => on.keepOld?.(true)} disabled={!on.keepOld}><big>{changed.was}</big><b>Older</b><span className="mu sm">{changed.wasSrc}</span></button></div>
      <p className="mu sm" style={{ marginTop: 14 }}>The newest number is used unless you say otherwise. Finished decks do not change.</p></Sv2Dialog> : null}
    {dlg === "why" ? <Sv2Dialog title="How Deckster chose" onClose={close} footer={<button type="button" className="b p" onClick={close}>Close</button>}>
      <div className="tight kn-w2">
        <Row2 i="find" t="First: does it belong in this deck?" s={`It must be about ${p.whyAbout}.`} />
        <Row2 i="star" t="Then: does it matter?" s="Results, decisions and dates come before background." />
        <Row2 i="re" t="Last: is it the newest?" s="If two sources give different numbers, the newest one wins." />
        <ul className="why" style={{ marginTop: 8 }}>{facts.map(f => <li key={f.s}><span>{f.s}</span><span className="mu">{f.why}</span></li>)}</ul></div></Sv2Dialog> : null}
    {dlg === "pub" ? <Sv2Dialog title="Before you share it" onClose={close} footer={<button type="button" className="b p" onClick={close}>Done</button>}>
      <p className="mu">This deck uses {pl(ownIdx.length, "fact")} from your own documents. Readers see the facts. They cannot open the documents.</p>
      <div className="row2"><div><b>Show the names of my documents</b><p className="mu sm">{p.showNames ? `Readers see "${facts.find(own)?.doc}".` : 'Readers see "Company document".'}</p></div>
        {on.names ? <Switch on={!!p.showNames} label="Show the names of my documents" onClick={on.names} /> : <span className="soon">Coming soon</span>}</div></Sv2Dialog> : null}
  </>
}


/** The moment inside its own page frame, for the Studio chat to mount (or a picture to render). */
export function Sv2StudioMomentFrame({ dark, ...p }: StudioProps & { dark?: boolean }) {
  return <Sv2Page section="knowledge" dark={dark}><div className="kn-body"><Sv2StudioMoment {...p} /></div></Sv2Page>
}
