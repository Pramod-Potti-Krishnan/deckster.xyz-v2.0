"use client"
// The Knowledge dialogs (KN-2, 3, 4, 5, 8, 21, 23, 25, 26). Words are the design's. A control that has no service behind it is a Coming-soon notice.
import { Sv2ComingSoon, Sv2Dialog } from "../frame/primitives"
import { Ic, type IconName } from "./icons"
import { ORDER, SOURCES, pl, type Conns, type SrcKey } from "./model"

export const Row2 = ({ i, t, s }: { i: IconName; t: string; s: string }) =>
  <div className="row2"><span className="ico s"><Ic n={i} z={18} /></span><div><b>{t}</b><p className="mu sm">{s}</p></div></div>

/** One connectable source, as a row of the pick list (KN-1, KN-2). */
export function WayRow({ k, onPick }: { k: SrcKey; onPick: (k: SrcKey) => void }) {
  const s = SOURCES[k]
  return <button type="button" className="pk" onClick={() => onPick(k)}><span className="ico"><Ic n={s.icon} z={24} /></span><span><b>{s.name}</b><span className="mu sm">{s.line}</span></span><span className="mu"><Ic n="ch" /></span></button>
}

export function SeeDialog({ onClose }: { onClose: () => void }) {
  return <Sv2Dialog title="What Deckster may see" onClose={onClose} footer={<button type="button" className="b p" onClick={onClose}>Close</button>}>
    <Row2 i="find" t="It searches when you build a deck" s="It looks in the places you allow, with the words of your brief." />
    <Row2 i="file" t="It opens only the best few" s="It reads the ones that fit. The rest stay closed." />
    <Row2 i="deck" t="It keeps nothing" s="What fits goes into the deck you are building. The rest is forgotten when the search ends. Only counts are kept." />
    <Row2 i="lock" t="It cannot change anything" s="Search and read only. It finds only what you can open yourself." />
  </Sv2Dialog>
}

export function AddDialog({ conns, onPick, onClose }: { conns: Conns; onPick: (k: SrcKey) => void; onClose: () => void }) {
  const left = ORDER.filter(k => !conns[k])
  return <Sv2Dialog title="Connect a source" onClose={onClose}>
    <div className="pick">{left.length ? left.map(k => <WayRow key={k} k={k} onPick={onPick} />) : <p className="mu">Every source is connected.</p>}</div>
  </Sv2Dialog>
}

/** KN-3 and KN-21. `canContinue` false = there is no sign-in to send the person to yet: a Coming-soon notice stands in for the button. */
export function AskDialog({ src, canContinue, onContinue, onClose, noPicker }: { src: SrcKey; canContinue: boolean; onContinue: () => void; onClose: () => void
  /** WP-7b, live data: this browser has no folder picker (Safari, Firefox): a plain line says so where "Choose a folder" would be. Absent, the Coming-soon notice stands in as before. */ noPicker?: boolean }) {
  const s = SOURCES[src]
  const pc = src === "pc"
  return <Sv2Dialog title={`Connect ${s.name}`} onClose={onClose}
    footer={<><button type="button" className="b" onClick={onClose}>Cancel</button>{canContinue ? <button type="button" className="b p" onClick={onContinue}>{pc ? "Choose a folder" : "Continue"}</button> : null}</>}>
    <p className="mu">{pc ? "Your browser asks you to choose one folder. Deckster can search it while this page is open in Chrome or Edge." : `You sign in with ${s.signIn}. Deckster never sees your password.`}</p>
    <Row2 i="ok" t="Deckster may" s="Search, and read what fits your deck" />
    <Row2 i="x" t="Deckster may not" s="Change, move, share or delete anything" />
    {canContinue ? null : pc && noPicker ? <p className="mu" role="note" style={{ marginTop: 14 }}>This browser cannot choose a folder. Open Deckster in Chrome or Edge to connect this computer.</p>
      : <div style={{ marginTop: 14 }}><Sv2ComingSoon what={pc ? "Choosing a folder on this computer" : `Connecting ${s.name}`} /></div>}
  </Sv2Dialog>
}

/** KN-4 and KN-5. `editable` false = choosing where it looks has no service yet: the dialog says so and only closes. */
export function FoldDialog({ src, all, picked, folders, editable, loading, error, busy, onAll, onToggle, onSave, onClose }: {
  src: SrcKey; all: boolean; picked: number[]; folders: string[]; editable: boolean
  /** Live data only (NEXT_PUBLIC_STUDIO_KNOWLEDGE_LIVE): the folder list is being fetched / could not be fetched / a save is under way. */
  loading?: boolean; error?: string | null; busy?: boolean
  onAll: (all: boolean) => void; onToggle: (i: number, on: boolean) => void; onSave: () => void; onClose: () => void
}) {
  const ok = (all || picked.length > 0) && !busy
  return <Sv2Dialog title="Where may Deckster look?" onClose={onClose}
    footer={editable ? <><button type="button" className="b" onClick={onClose}>Cancel</button><button type="button" className="b p" disabled={!ok} onClick={onSave}>Save</button></> : <button type="button" className="b p" onClick={onClose}>Close</button>}>
    {editable ? <>
      <div className="opt one">
        <button type="button" aria-pressed={all} onClick={() => onAll(true)}><b>The whole drive</b><span className="mu sm">Simplest. New files are included.</span></button>
        <button type="button" aria-pressed={!all} onClick={() => onAll(false)}><b>Only some folders</b><span className="mu sm">You choose. The rest is never searched.</span></button>
      </div>
      {error ? <p className="mu" role="alert" style={{ marginTop: 14 }}>{error}</p> : all ? null : loading ? <p className="mu" role="status" style={{ marginTop: 14 }}>Looking at your folders…</p>
        : loading === false && !folders.length ? <p className="mu" style={{ marginTop: 14 }}>No folders were found.</p> : <div style={{ marginTop: 14 }}>{folders.map((x, i) => <label className="ck" key={x}><input type="checkbox" checked={picked.includes(i)} onChange={e => onToggle(i, e.target.checked)} /><span>{x}</span><span className="mu"><Ic n="folder" z={18} /></span></label>)}</div>}
    </> : <>
      <p className="mu" style={{ marginBottom: 12 }}>{SOURCES[src].name} today lets Deckster read the files you pick.</p>
      <Sv2ComingSoon what="Choosing the whole drive, or only some folders" />
    </>}
  </Sv2Dialog>
}

export function CutDialog({ src, onKeep, onCut, onClose }: { src: SrcKey; onKeep: () => void; onCut: () => void; onClose: () => void }) {
  return <Sv2Dialog title={`Disconnect ${SOURCES[src].name}?`} onClose={onClose} footer={<><button type="button" className="b" onClick={onKeep}>Stay connected</button><button type="button" className="b d" onClick={onCut}>Disconnect</button></>}>
    <p className="mu">Deckster can no longer search it, from this moment. Your files are not touched.</p>
    <p className="mu" style={{ marginTop: 10 }}>There is nothing to delete: Deckster kept no copy. Finished decks stay as they are.</p>
  </Sv2Dialog>
}

export const Switch = ({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) =>
  <button type="button" className="sw" role="switch" aria-checked={on} aria-label={label} onClick={onClick} />

/** KN-25. The document-search switch needs a service that does not exist yet: `onToggleSearch` undefined shows a Coming-soon tag in its place. */
export function MineDialog({ searchOn, onToggleSearch, canWipe, onWipe, onClose }: { searchOn: boolean; onToggleSearch?: () => void; canWipe: boolean; onWipe: () => void; onClose: () => void }) {
  return <Sv2Dialog title="Privacy and control" onClose={onClose} footer={<button type="button" className="b p" onClick={onClose}>Close</button>}>
    <Row2 i="lock" t="Only you" s="Nobody else can search your sources, not even people you share a deck with." />
    <Row2 i="web" t="What Deckster finds in your documents is never put into a web search" s="What you type in the chat may be used to search the web." />
    <Row2 i="deck" t="Nothing is stored" s="Your documents are read where they are, while a deck is built. Deckster keeps only counts." />
    <div className="row2"><div><b>Search my documents for new decks</b><p className="mu sm">Turn this off and Deckster uses only the web.</p></div>
      {onToggleSearch ? <Switch on={searchOn} label="Search my documents for new decks" onClick={onToggleSearch} /> : <span className="soon">Coming soon</span>}</div>
    <div className="row2"><div><b>Disconnect every source</b><p className="mu sm">Search stops at once. There is nothing else to delete.</p></div>
      {canWipe ? <button type="button" className="b" onClick={onWipe}>Disconnect all</button> : null}</div>
  </Sv2Dialog>
}

export function WipeDialog({ n, onKeep, onWipe, onClose }: { n: number; onKeep: () => void; onWipe: () => void; onClose: () => void }) {
  return <Sv2Dialog title="Disconnect every source?" onClose={onClose} footer={<><button type="button" className="b" onClick={onKeep}>Keep them</button><button type="button" className="b d" onClick={onWipe}>Disconnect all</button></>}>
    <p className="mu">{pl(n, "source")} stop being searched, from this moment. Your files and your finished decks stay as they are. Deckster kept no copy, so there is nothing else to delete.</p>
  </Sv2Dialog>
}

