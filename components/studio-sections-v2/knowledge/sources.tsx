"use client"
// Knowledge pages: Sources (KN-1, KN-6), one source (KN-7, KN-19 to KN-22), Use (KN-16, KN-18), could-not-load (KN-27).
import type { ReactNode } from "react"
import { Sv2ComingSoon } from "../frame/primitives"
import { Ic, type IconName } from "./icons"
import { ORDER, SOURCES, connectedKeys, scopeText, statusText, type Conns, type SrcKey, type Usage } from "./model"
import { WayRow } from "./dialogs"

export const Mid = ({ i, h, p, children }: { i: IconName; h: string; p: string; children?: ReactNode }) =>
  <div className="mid"><span className="ico"><Ic n={i} z={24} /></span><h3>{h}</h3><p className="mu">{p}</p>{children}</div>

export const Btn = ({ t, onClick, c = "b", i, disabled }: { t: string; onClick: () => void; c?: string; i?: IconName; disabled?: boolean }) =>
  <button type="button" className={c} onClick={onClick} disabled={disabled}>{i ? <Ic n={i} z={17} /> : null}{t}</button>

export interface PageCtl {
  /** What a control may do: false = there is no service behind it yet, and a Coming-soon notice stands in. */
  caps: { pause: boolean; copy: boolean; /** live data only: this month's counts could not be loaded (a plain line stands in for the "no service yet" notice) */ usageFail?: boolean }
  openDlg: (d: "see" | "add" | "mine") => void
  pick: (k: SrcKey) => void
  open: (k: SrcKey) => void
  back: () => void
  pause: (k: SrcKey) => void
  folders: (k: SrcKey) => void
  cut: (k: SrcKey) => void
  copyRequest: (k: SrcKey) => void
  reconnect: (k: SrcKey) => void
  retry: () => void
}

export function FailPage({ ctl }: { ctl: PageCtl }) {
  return <Mid i="warn" h="Your sources could not be loaded" p="Nothing is lost, and nothing was disconnected. You can still build a deck from the web."><Btn t="Try again" c="b p" i="re" onClick={ctl.retry} /></Mid>
}

export function SourcesPage({ conns, docsOn, ctl }: { conns: Conns; docsOn: boolean; ctl: PageCtl }) {
  const on = connectedKeys(conns)
  if (!on.length) return <div className="hero"><div>
    <h3>Connect your sources. Each deck searches them where they are.</h3>
    <p className="mu">When Deckster researches a deck, it searches the web. Connect the places where your documents live, and it searches them too, at that moment, and takes what fits the deck. It keeps no copy.</p>
    <Btn t="What Deckster may see" c="lk" onClick={() => ctl.openDlg("see")} />
    <p className="foot"><Ic n="lock" z={17} />Nothing is stored. Disconnect any time.</p></div>
    <div className="pick">{ORDER.map(k => <WayRow key={k} k={k} onPick={ctl.pick} />)}</div></div>
  return <>
    <div className="cap"><p className="mu"><b>{docsOn ? "For every new deck, Deckster searches your connected sources and the web." : "Your documents are switched off. New decks use only the web."}</b> Connected sources are searched in place, together with the web. <Btn t="What may it see?" c="lk" onClick={() => ctl.openDlg("see")} /></p>
      <Btn t="Connect a source" c="b p onlyn" i="plus" onClick={() => ctl.openDlg("add")} /></div>
    <div className="ls">
      {ORDER.map(k => {
        const s = SOURCES[k], c = conns[k]
        if (!c) return <button type="button" key={k} className="rw sr nc" onClick={() => ctl.pick(k)}>
          <span className="ico"><Ic n={s.icon} z={24} /></span><span><b>{s.name}</b><span className="mu sm">{s.line}</span></span>
          <span><span className="mu sm">Where it looks</span><br /><span className="w6 mu">Nowhere</span></span>
          <span><span className="st wait">Not connected</span><br /><span className="lk2">Connect</span></span><span className="ch mu"><Ic n="ch" /></span></button>
        const st = statusText(c.st)
        return <button type="button" key={k} className="rw sr" onClick={() => ctl.open(k)}>
          <span className="ico"><Ic n={s.icon} z={24} /></span><span><b>{s.name}</b><span className="mu sm">{s.line}</span></span>
          <span><span className="mu sm">Where it looks</span><br /><span className="w6">{scopeText(c)}</span></span>
          <span><span className={`st ${st[0]}`}>{st[1]}</span><br /><span className="mu sm">{st[2]}</span></span><span className="ch mu"><Ic n="ch" /></span></button>
      })}
      <div className="rw sr"><span className="ico"><Ic n="web" z={24} /></span><span><b>The web</b><span className="mu sm">Public pages, with a link to each</span></span>
        <span><span className="mu sm">Where it looks</span><br /><span className="w6">Everywhere public</span></span>
        <span><span className="st">Always on</span><br /><span className="mu sm">Searched for every new deck</span></span><span /></div>
    </div>
    <div className="foot"><Ic n="lock" z={17} />Deckster keeps no copy of your documents and nothing it found in them. It keeps only counts. <Btn t="Privacy and control" c="lk" onClick={() => ctl.openDlg("mine")} /></div>
  </>
}

export function SourcePage({ k, conns, usage, ctl }: { k: SrcKey; conns: Conns; usage: Usage | null; ctl: PageCtl }) {
  const c = conns[k]
  if (!c) return null
  const s = SOURCES[k], st = statusText(c.st)
  const where = c.scope.kind === "all" ? ["The whole drive"] : c.scope.kind === "folders" ? c.scope.names : [scopeText(c)]
  const u = usage?.by[k]
  return <>
    <Btn t="All sources" c="lk" i="back" onClick={ctl.back} />
    <div className="hd" style={{ marginTop: 6 }}><span className="ico"><Ic n={s.icon} z={24} /></span>
      <div style={{ flex: "1 1 220px" }}><h3>{s.name}</h3><p className="mu"><span className={`st ${st[0]}`}>{st[1]}</span></p></div>
      {c.st === "on" || c.st === "pause" ? (ctl.caps.pause ? <Btn t={c.st === "pause" ? "Start again" : "Pause"} i={c.st === "pause" ? "play" : "pause"} onClick={() => ctl.pause(k)} /> : <Sv2ComingSoon what="Pausing a source" />) : null}
      <Btn t="Disconnect" onClick={() => ctl.cut(k)} /></div>
    {c.st === "ended" ? <div className="msg e"><Ic n="warn" /><span>{s.name} no longer lets Deckster in. This happens after a password change. Your finished decks are fine.</span><Btn t="Connect again" c="lk" onClick={() => ctl.reconnect(k)} /></div>
      : c.st === "admin" ? <div className="msg"><Ic n="lock" /><span>Your company has to allow Deckster first. Send this request to your administrator.</span>{ctl.caps.copy ? <Btn t="Copy the request" c="lk" onClick={() => ctl.copyRequest(k)} /> : null}</div>
        : c.st === "pause" ? <div className="msg"><Ic n="pause" /><span>Paused. New decks do not search it.</span></div> : null}
    <div className="two sx">
      <div className="ls pad"><h4>Where Deckster looks</h4>
        {c.st === "admin" ? <p className="mu">You choose the folders after your company has said yes.</p> : <>
          <ul className="fol">{where.map(x => <li key={x}><Ic n={c.scope.kind === "all" ? s.icon : "folder"} z={18} />{x}</li>)}</ul>
          <Btn t="Change" onClick={() => ctl.folders(k)} /></>}
        <h4 style={{ marginTop: 24 }}>What it may do</h4>
        <ul className="yes2"><li><Ic n="ok" z={17} />Search and read</li><li className="no2"><Ic n="x" z={17} />Change, move, share or delete</li></ul></div>
      <div className="ls pad"><h4>This month</h4>
        {usage ? <div className="kfig">{[[u?.[0] ?? 0, "decks searched it"], [u?.[1] ?? 0, "documents opened"], [u?.[2] ?? 0, "facts used in decks"]].map(([n, l]) => <div key={l as string}><big>{n}</big><span className="mu sm">{l}</span></div>)}</div>
          : ctl.caps.usageFail ? <p className="mu" style={{ marginTop: 10 }}>The counts could not be loaded just now.</p>
            : <div style={{ marginTop: 10 }}><Sv2ComingSoon what="How often decks used this source this month" /></div>}
        <p className="mu sm" style={{ marginTop: 16 }}>Counts only. Deckster keeps no list of your documents. Each deck shows on its own slides where a figure came from.</p></div>
    </div>
  </>
}

export function UsePage({ conns, usage, ctl, onConnect }: { conns: Conns; usage: Usage | null; ctl: PageCtl; onConnect: () => void }) {
  const on = connectedKeys(conns)
  if (!on.length) return <Mid i="brain" h="Nothing to count yet" p="Connect a source. Then you see here how often your decks used it."><Btn t="Connect a source" c="b p" i="plus" onClick={onConnect} /></Mid>
  if (!usage) return <>
    <div className="cap"><p className="mu"><b>This month, in numbers.</b> Counts only: no document names, no facts, nothing per deck.</p></div>
    <Sv2ComingSoon what="Counts of use: decks that searched your documents, searches, documents opened, and the share of facts from your documents" />
    <div className="foot"><Ic n="lock" z={17} />Nothing else is recorded. <Btn t="Privacy and control" c="lk" onClick={() => ctl.openDlg("mine")} /></div></>
  const mx = Math.max(...ORDER.map(k => usage.by[k]?.[1] ?? 0), 1)
  const tiles: [string, string][] = [[`${usage.mine} of ${usage.decks}`, "decks searched your documents"], [String(usage.search), "searches of your sources"], [String(usage.open), "documents opened while searching"], [`${usage.facts[0]}%`, "of the facts in those decks came from your documents"]]
  return <>
    <div className="cap"><p className="mu"><b>This month, in numbers.</b> Counts only: no document names, no facts, nothing per deck.</p></div>
    <div className="kfig big3">{tiles.map(([n, l]) => <div className="ls pad" key={l}><big>{n}</big><span className="mu sm">{l}</span></div>)}</div>
    <div className="ls pad" style={{ marginTop: 18 }}><h4>Documents opened, by source</h4>
      {on.map(k => <div className="kbar" key={k}><span><Ic n={SOURCES[k].icon} z={17} />{SOURCES[k].name}</span><div className="bar"><u style={{ width: `${(usage.by[k]?.[1] ?? 0) / mx * 100}%` }} /></div><b>{usage.by[k]?.[1] ?? 0}</b></div>)}
      {usage.facts[0] + usage.facts[1] > 0 ? <p className="mu sm" style={{ marginTop: 12 }}><Ic n="web" z={15} /> The web gave the other {usage.facts[1]}% of the facts in those decks.</p> : null}</div>
    <div className="foot"><Ic n="lock" z={17} />Nothing else is recorded. <Btn t="Privacy and control" c="lk" onClick={() => ctl.openDlg("mine")} /></div>
  </>
}

