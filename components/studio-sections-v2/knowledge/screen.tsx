"use client"
// Knowledge, revised (sections-v2 design KN-1 to KN-27, FROZEN 17 Dec 2026). Replaces the Second Brain page behind NEXT_PUBLIC_STUDIO_SV2_KNOWLEDGE.
// Live data: Google Drive's connection only (see use-sources.ts). Everything else the design shows that has no service behind it is a Coming-soon notice.
// `preview` is for pictures and tests: it fixes the state, fetches nothing, and turns every control on with no side effect. The page never passes it.
import { useCallback, useState } from "react"
import Link from "next/link"
import { useTheme } from "next-themes"
import { Sv2Page, Sv2Tabs, useSv2Toast } from "../frame/primitives"
import { Ic } from "./icons"
import { AddDialog, AskDialog, CutDialog, FoldDialog, MineDialog, SeeDialog, WipeDialog } from "./dialogs"
import { Btn, FailPage, Mid, SourcePage, SourcesPage, UsePage, type PageCtl } from "./sources"
import { SOURCES, connectedKeys, type Conns, type SrcKey, type Usage } from "./model"
import { GDRIVE_START_URL, disconnectDrive, useKnowledgeSources } from "./use-sources"
import "./knowledge.css"

export type KnView = "sources" | "source" | "stats" | "fail"
export type KnDlg = "see" | "add" | "ask" | "fold" | "cut" | "mine" | "wipe" | null

export interface KnowledgePreview {
  view?: KnView; src?: SrcKey; dlg?: KnDlg; conns?: Conns; usage?: Usage | null; dark?: boolean
  /** The folders a person may choose from, for the dialog (KN-4, KN-5), and which are ticked. */
  folders?: string[]; fold?: { all: boolean; picked: number[] }
  toast?: { text: string; undo?: boolean }
  loading?: boolean
}

const ADMIN_REQUEST = (name: string) => `Please allow Deckster to read files in ${name} for me. Deckster can search and read only. It cannot change, move, share or delete anything.`

export function Sv2KnowledgeScreen({ preview }: { preview?: KnowledgePreview }) {
  const live = !preview
  const load = useKnowledgeSources(live)
  const { resolvedTheme } = useTheme()
  const toast = useSv2Toast()
  const [view, setView] = useState<KnView>(preview?.view ?? "sources")
  const [src, setSrc] = useState<SrcKey>(preview?.src ?? "drive")
  const [dlg, setDlg] = useState<KnDlg>(preview?.dlg ?? null)
  const [all, setAll] = useState(preview?.fold?.all ?? true)
  const [picked, setPicked] = useState<number[]>(preview?.fold?.picked ?? [])
  const [busy, setBusy] = useState(false)

  const conns: Conns = preview ? preview.conns ?? {} : load.conns
  const usage: Usage | null = preview ? preview.usage ?? null : null
  const driveOn = live ? load.driveOn : true
  const dark = preview ? !!preview.dark : resolvedTheme === "dark"
  const status = preview ? (preview.loading ? "loading" : "ready") : load.status
  const effView: KnView = status === "fail" ? "fail" : view

  const close = useCallback(() => setDlg(null), [])
  const canSignIn = (k: SrcKey) => !live || (k === "drive" && driveOn)
  const start = () => { window.location.assign(GDRIVE_START_URL) }

  const afterCut = async (what: "one" | "all") => {
    if (!live) { setDlg(null); return }
    setBusy(true)
    const err = await disconnectDrive()
    setBusy(false)
    setDlg(null)
    if (err) { toast.say(err); return }
    setView("sources")
    toast.say(what === "all" ? "Disconnected: 1 source" : `${SOURCES.drive.name} is disconnected`) // a real revoke cannot be undone, so no Undo
    await load.refetch()
  }

  const ctl: PageCtl = {
    caps: { pause: !live, copy: true },
    openDlg: d => setDlg(d),
    pick: k => { setSrc(k); setDlg("ask") },
    open: k => { setSrc(k); setView("source") },
    back: () => setView("sources"),
    pause: () => { /* preview only: nothing to pause live */ },
    folders: k => { setSrc(k); const c = conns[k]; setAll(c?.scope.kind !== "folders"); setPicked([]); setDlg("fold") },
    cut: k => { setSrc(k); setDlg("cut") },
    copyRequest: k => {
      void navigator.clipboard?.writeText(ADMIN_REQUEST(SOURCES[k].name)).catch(() => undefined)
      toast.say("Copied. Paste it in a message to your administrator.")
    },
    reconnect: k => { if (live && k === "drive") start() },
    retry: () => { void load.refetch() },
  }

  const onContinue = () => {
    if (live) { if (src === "drive") start(); return }
    setAll(src !== "pc"); setPicked(src === "pc" ? [0] : []); setDlg("fold")
  }

  const nConn = connectedKeys(conns).length
  const tab = effView === "stats" ? "stats" : "sources"
  const body = status === "loading"
    ? <Mid i="brain" h="Loading your sources" p="One moment." />
    : effView === "fail" ? <FailPage ctl={ctl} />
      : effView === "stats" ? <UsePage conns={conns} usage={usage} ctl={ctl} onConnect={() => setDlg("add")} />
        : effView === "source" && conns[src] ? <SourcePage k={src} conns={conns} usage={usage} ctl={ctl} />
          : <SourcesPage conns={conns} docsOn ctl={ctl} />

  return <Sv2Page section="knowledge" dark={dark}>
    <div className="kn-body">
      <div className="kn-top"><h1>Knowledge</h1>
        <Link className="kn-back" href="/builder"><Ic n="back" z={17} /><span>Back to Studio</span></Link></div>
      <div className="tl">
        <Sv2Tabs label="Knowledge" value={tab} tabs={[{ id: "sources", label: "Sources" }, { id: "stats", label: "Use" }]} onChange={id => { setView(id); setDlg(null) }} />
        {(effView === "sources" || effView === "source") && nConn ? <Btn t="Connect a source" c="b p onlyw" i="plus" onClick={() => setDlg("add")} /> : null}
      </div>
      {body}
    </div>
    {dlg === "see" ? <SeeDialog onClose={close} /> : null}
    {dlg === "add" ? <AddDialog conns={conns} onPick={k => { setSrc(k); setDlg("ask") }} onClose={close} /> : null}
    {dlg === "ask" ? <AskDialog src={src} canContinue={canSignIn(src)} onContinue={onContinue} onClose={close} /> : null}
    {dlg === "fold" ? <FoldDialog src={src} all={all} picked={picked} folders={preview?.folders ?? []} editable={!live}
      onAll={setAll} onToggle={(i, on) => setPicked(p => on ? [...p, i] : p.filter(x => x !== i))} onSave={close} onClose={close} /> : null}
    {dlg === "cut" ? <CutDialog src={src} onKeep={close} onCut={() => { if (!busy) void afterCut("one") }} onClose={close} /> : null}
    {dlg === "mine" ? <MineDialog searchOn onToggleSearch={live ? undefined : () => undefined} canWipe={nConn > 0} onWipe={() => setDlg("wipe")} onClose={close} /> : null}
    {dlg === "wipe" ? <WipeDialog n={nConn} onKeep={close} onWipe={() => { if (!busy) void afterCut("all") }} onClose={close} /> : null}
    {preview?.toast ? <div className="toast" role="status"><span>{preview.toast.text}</span>{preview.toast.undo ? <button type="button" onClick={close}>Undo</button> : null}</div> : toast.node}
  </Sv2Page>
}
