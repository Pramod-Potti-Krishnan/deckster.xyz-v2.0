"use client"
// Knowledge, revised (sections-v2 design KN-1 to KN-27, FROZEN 17 Dec 2026). Replaces the Second Brain page behind NEXT_PUBLIC_STUDIO_SV2_KNOWLEDGE.
// Live data: Google Drive's connection only (see use-sources.ts). Everything else the design shows that has no service behind it is a Coming-soon notice.
// With NEXT_PUBLIC_STUDIO_KNOWLEDGE_LIVE on (studioKnowledgeLiveOn), the page instead reads and changes four providers through the /api/knowledge/** relays (use-live-sources.ts):
// connect, folders, where it looks, pause, disconnect, the document switch and the counts. This computer stays a Coming-soon notice (WP-8) unless the live switch AND Knowledge search (the chat
// that sends the folder's files) are on: then (WP-7b, use-local-folder.ts) the person chooses one folder with the browser's picker and it shows as a connected source. Off, none of that code runs.
// `preview` is for pictures and tests: it fixes the state, fetches nothing, and turns every control on with no side effect. The page never passes it.
import { useCallback, useEffect, useRef, useState } from "react"
import Link from "next/link"
import { useTheme } from "next-themes"
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard"
import { Sv2Page, Sv2Tabs, useSv2Toast } from "../frame/primitives"
import { Ic } from "./icons"
import { AddDialog, AskDialog, CutDialog, FoldDialog, MineDialog, SeeDialog, WipeDialog } from "./dialogs"
import { Btn, FailPage, Mid, SourcePage, SourcesPage, UsePage, type PageCtl } from "./sources"
import { SOURCES, connectedKeys, pl, type Conns, type SrcKey, type Usage } from "./model"
import { GDRIVE_START_URL, disconnectDrive, useKnowledgeSources } from "./use-sources"
import { disconnectAll, disconnectSource, loadFolders, saveDocsOn, saveScope, setPaused, startConnect, useLiveKnowledgeSources } from "./use-live-sources"
import { studioKnowledgeLiveOn } from "@/lib/studio-sections-v2"
import { knowledgeLocalEntryOn } from "@/lib/knowledge-local-entry"
import { useLocalFolder } from "./use-local-folder"
import { SRC_OF } from "@/lib/knowledge-live-wire"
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
  const liveOn = studioKnowledgeLiveOn() // build-time: with it off, the Drive-only hook below is the one that runs, as before
  const load = useKnowledgeSources(live && !liveOn)
  const lv = useLiveKnowledgeSources(live && liveOn)
  const localOn = knowledgeLocalEntryOn() // WP-7b: "This computer" is a real source only where the chat sends its folder (WP-8); otherwise it stays the Coming-soon notice
  const local = useLocalFolder(live && localOn)
  const { resolvedTheme } = useTheme()
  const toast = useSv2Toast()
  const { copy } = useCopyToClipboard()
  const [view, setView] = useState<KnView>(preview?.view ?? "sources")
  const [src, setSrc] = useState<SrcKey>(preview?.src ?? "drive")
  const [dlg, setDlg] = useState<KnDlg>(preview?.dlg ?? null)
  const [all, setAll] = useState(preview?.fold?.all ?? true)
  const [picked, setPicked] = useState<number[]>(preview?.fold?.picked ?? [])
  const [busy, setBusy] = useState(false)
  const [fold, setFold] = useState<{ loading: boolean; list: { id: string; name: string }[]; error: string | null } | null>(null)
  const [copiedSrc, setCopiedSrc] = useState<SrcKey | null>(null)
  const [manualCopy, setManualCopy] = useState<{ src: SrcKey; value: string; attempt: number } | null>(null)
  const manualCopyInputRef = useRef<HTMLInputElement>(null)
  const copiedResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const copyRequestSeqRef = useRef(0)

  const pcConn: Conns = live && localOn && local.folder ? { pc: { st: local.folder.paused ? "pause" : "on", scope: { kind: "folders", names: [local.folder.name] } } } : {}
  const conns: Conns = preview ? preview.conns ?? {} : liveOn ? (localOn ? { ...lv.conns, ...pcConn } : lv.conns) : load.conns
  const usage: Usage | null = preview ? preview.usage ?? null : liveOn ? lv.usage : null
  const docsOn = live && liveOn ? lv.docsOn : true
  const driveOn = live ? load.driveOn : true
  const dark = preview ? !!preview.dark : resolvedTheme === "dark"
  const status = preview ? (preview.loading ? "loading" : "ready") : liveOn ? lv.status : load.status
  // live data: the counts could not be read (KN-27 for the Use tab); the sources themselves loaded
  const usageFail = live && liveOn && lv.status === "ready" && lv.usageFail
  const effView: KnView = status === "fail" || (usageFail && view === "stats" && connectedKeys(conns).length > 0) ? "fail" : view

  const close = useCallback(() => setDlg(null), [])
  const canSignIn = (k: SrcKey) => !live || (liveOn ? k !== "pc" : k === "drive" && driveOn)
  const start = () => { window.location.assign(GDRIVE_START_URL) }
  const refetch = (quiet = false) => (liveOn ? lv.refetch(quiet) : load.refetch())

  /** Live data: ask Researcher for the provider's sign-in address (it signs the state) and go there. Off: only Google Drive, as before. */
  /** WP-7b: the browser's own folder picker. Called straight from the click (the picker needs the gesture): no await before it. */
  const chooseFolder = async () => {
    const chosen = await local.choose()
    if (!chosen) return // cancelled (or the browser said no): the dialog stays, nothing changed
    setDlg(null); setSrc("pc"); setView("source")
    toast.say("This computer is connected")
  }
  const connect = async (k: SrcKey) => {
    if (!live) return
    if (!liveOn) { if (k === "drive") start(); return }
    if (k === "pc" && localOn) { await chooseFolder(); return }
    if (busy) return
    setBusy(true)
    const r = await startConnect(k)
    setBusy(false)
    if (!r.ok) { setDlg(null); toast.say(r.error); return }
    window.location.assign(r.url)
  }

  const afterCut = async (what: "one" | "all") => {
    if (!live) { setDlg(null); return }
    setBusy(true)
    const n = connectedKeys(conns).length
    const hasLocal = localOn && !!local.folder
    // WP-7b: the browser's folder is forgotten here (its handle only; nothing in the folder is touched). "Disconnect all" also lets go of it.
    if (liveOn && localOn && (what === "one" ? src === "pc" : hasLocal)) await local.forget()
    const err = liveOn ? (what === "one" && src === "pc") ? null : await (what === "all" ? disconnectAll() : disconnectSource(src)).then(r => (r.ok ? null : r.error)) : await disconnectDrive()
    setBusy(false)
    setDlg(null)
    if (err) { toast.say(err); return }
    setView("sources")
    toast.say(what === "all" ? `Disconnected: ${pl(liveOn ? n : 1, "source")}` : `${SOURCES[liveOn ? src : "drive"].name} is disconnected`) // a real revoke cannot be undone, so no Undo
    await refetch(liveOn)
  }

  /** Live data: the folders a person may choose from (KN-4, KN-5), with the ones already chosen ticked. */
  const openFolders = async (k: SrcKey) => {
    const c = conns[k]
    setSrc(k); setAll(c?.scope.kind !== "folders"); setPicked([]); setDlg("fold")
    if (!(live && liveOn)) return
    setFold({ loading: true, list: [], error: null })
    const r = await loadFolders(k)
    if (!r.ok) { setFold({ loading: false, list: [], error: r.error }); if (r.code === "KNOWLEDGE_GRANT_ENDED") void lv.refetch(true); return }
    setFold({ loading: false, list: r.folders, error: null })
    const chosen = c?.scope.kind === "folders" ? c.scope.ids ?? [] : []
    setPicked(r.folders.flatMap((f, i) => (chosen.includes(f.id) ? [i] : [])))
  }
  const saveFold = async () => {
    if (!(live && liveOn)) { close(); return }
    if (busy) return
    setBusy(true)
    const r = await saveScope(src, all, picked.flatMap(i => (fold?.list[i] ? [fold.list[i]] : [])))
    setBusy(false)
    if (!r.ok) { setFold(f => (f ? { ...f, error: r.error } : f)); return } // the dialog stays open with the reason
    setDlg(null); setFold(null)
    toast.say("Saved")
    await lv.refetch(true)
  }
  const toggleDocs = async () => {
    if (!live || busy) return
    setBusy(true)
    const r = await saveDocsOn(!docsOn)
    setBusy(false)
    if (!r.ok) { toast.say(r.error); return }
    await lv.refetch(true)
  }
  const togglePause = async (k: SrcKey) => {
    if (!(live && liveOn) || busy) return
    if (k === "pc" && localOn) { await local.pause(conns.pc?.st !== "pause"); return }
    setBusy(true)
    const r = await setPaused(k, conns[k]?.st !== "pause")
    setBusy(false)
    if (!r.ok) { toast.say(r.error); return }
    await lv.refetch(true)
  }

  // Back from the provider's sign-in (the callback relay's ?kn=): say what happened, and what comes next (KN-4 after a connect, KN-20 when the company has to allow it).
  const landing = lv.landing
  useEffect(() => {
    if (!live || !liveOn || !landing || lv.status !== "ready") return
    const name = SOURCES[SRC_OF[landing.provider]].name, k = SRC_OF[landing.provider]
    lv.ackLanding()
    if (landing.landing === "connected") { toast.say(`${name} is connected`); void openFolders(k) }
    else if (landing.landing === "admin") { toast.say("Your company has to allow Deckster first."); setSrc(k); setView("source") }
    else if (landing.landing === "cancelled") toast.say(`${name} was not connected.`)
    else toast.say(landing.landing === "invalid" ? "That sign-in could not be checked. Please try again." : `Could not connect ${name}. Please try again.`)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once per landing, when the sources have loaded
  }, [landing, lv.status])

  const clearCopiedResetTimer = useCallback(() => {
    if (copiedResetTimerRef.current) {
      clearTimeout(copiedResetTimerRef.current)
      copiedResetTimerRef.current = null
    }
  }, [])

  const resetCopyFeedback = useCallback(() => {
    copyRequestSeqRef.current += 1
    clearCopiedResetTimer()
    setCopiedSrc(null)
    setManualCopy(null)
  }, [clearCopiedResetTimer])

  useEffect(() => {
    return () => {
      copyRequestSeqRef.current += 1
      clearCopiedResetTimer()
    }
  }, [clearCopiedResetTimer])

  const currentSrcStatus = conns[src]?.st ?? null
  useEffect(() => {
    resetCopyFeedback()
  }, [src, effView, currentSrcStatus, resetCopyFeedback])

  const showManualCopy = effView === "source" && currentSrcStatus === "admin" && manualCopy?.src === src
  useEffect(() => {
    if (!showManualCopy) return
    const input = manualCopyInputRef.current
    if (!input) return
    input.focus?.()
    input.select?.()
  }, [showManualCopy, manualCopy])

  const handleCopyRequest = useCallback(async (k: SrcKey) => {
    const seq = ++copyRequestSeqRef.current
    const value = ADMIN_REQUEST(SOURCES[k].name)
    clearCopiedResetTimer()
    setCopiedSrc(null)
    setManualCopy(prev => (prev && prev.src === k ? prev : null))

    const ok = await copy(value)
    if (seq !== copyRequestSeqRef.current) return

    if (ok) {
      setManualCopy(null)
      setCopiedSrc(k)
      copiedResetTimerRef.current = setTimeout(() => {
        copiedResetTimerRef.current = null
        setCopiedSrc(null)
      }, 2000)
    } else {
      setCopiedSrc(null)
      setManualCopy({ src: k, value, attempt: seq })
    }
  }, [copy, clearCopiedResetTimer])

  const ctl: PageCtl = {
    caps: { pause: !live || liveOn, copy: true, usageFail },
    openDlg: d => setDlg(d),
    pick: k => { setSrc(k); setDlg("ask") },
    open: k => { setSrc(k); setView("source") },
    back: () => setView("sources"),
    pause: k => { void togglePause(k) }, // preview: nothing to pause (the button shows live data only, or a Coming-soon notice)
    folders: k => { if (k === "pc" && localOn) void chooseFolder(); else void openFolders(k) }, // pc: choose another folder with the browser's picker
    cut: k => { setSrc(k); setDlg("cut") },
    copyRequest: k => { void handleCopyRequest(k) },
    reconnect: k => { void connect(k) },
    retry: () => { void refetch() },
  }

  const onContinue = () => {
    if (live) { void connect(src); return }
    setAll(src !== "pc"); setPicked(src === "pc" ? [0] : []); setDlg("fold")
  }

  const nConn = connectedKeys(conns).length
  const tab = effView === "stats" ? "stats" : "sources"
  const body = status === "loading"
    ? <Mid i="brain" h="Loading your sources" p="One moment." />
    : effView === "fail" ? <FailPage ctl={ctl} />
      : effView === "stats" ? <UsePage conns={conns} usage={usage} ctl={ctl} onConnect={() => setDlg("add")} />
        : effView === "source" && conns[src] ? <SourcePage k={src} conns={conns} usage={usage} ctl={ctl} />
          : <SourcesPage conns={conns} docsOn={docsOn} ctl={ctl} />

  return <Sv2Page section="knowledge" dark={dark}>
    <div className="kn-body">
      <div className="kn-top"><h1>Knowledge</h1>
        <Link className="kn-back" href="/builder"><Ic n="back" z={17} /><span>Back to Studio</span></Link></div>
      <div className="tl">
        <Sv2Tabs label="Knowledge" value={tab} tabs={[{ id: "sources", label: "Sources" }, { id: "stats", label: "Use" }]} onChange={id => { setView(id); setDlg(null); if (id === "stats" && live && liveOn) void lv.refetch(true) }} />
        {(effView === "sources" || effView === "source") && nConn ? <Btn t="Connect a source" c="b p onlyw" i="plus" onClick={() => setDlg("add")} /> : null}
      </div>
      {body}
      {showManualCopy && manualCopy ? (
        <div
          className="msg"
          role="region"
          aria-label="Copy this request manually"
          style={{ marginTop: 16, flexDirection: "column", alignItems: "stretch", gap: 8 }}
        >
          <label
            htmlFor={`kn-manual-copy-${src}`}
            style={{ display: "inline-flex", alignItems: "center", gap: 8, fontWeight: 600 }}
          >
            <Ic n="lock" />
            <span>Copy this request manually</span>
          </label>
          <input
            id={`kn-manual-copy-${src}`}
            ref={manualCopyInputRef}
            type="text"
            readOnly
            value={manualCopy.value}
            aria-label="Copy this request manually"
            onFocus={e => e.currentTarget.select?.()}
            onClick={e => e.currentTarget.select?.()}
            style={{
              width: "100%",
              border: "1px solid var(--ln)",
              borderRadius: 8,
              padding: "8px 10px",
              background: "var(--cd)",
              color: "var(--ink)",
              fontSize: 13.5,
            }}
          />
        </div>
      ) : null}
    </div>
    {dlg === "see" ? <SeeDialog onClose={close} /> : null}
    {dlg === "add" ? <AddDialog conns={conns} onPick={k => { setSrc(k); setDlg("ask") }} onClose={close} /> : null}
    {dlg === "ask" ? <AskDialog src={src} canContinue={canSignIn(src) || (live && liveOn && localOn && src === "pc" && local.supported)} onContinue={onContinue} onClose={close} noPicker={live && liveOn && localOn && src === "pc" && !local.supported} /> : null}
    {dlg === "fold" ? <FoldDialog src={src} all={all} picked={picked} folders={live && liveOn ? (fold?.list ?? []).map(f => f.name) : preview?.folders ?? []} editable={!live || liveOn}
      loading={live && liveOn ? !fold || fold.loading : undefined} error={live && liveOn ? fold?.error : undefined} busy={live && liveOn ? busy : undefined}
      onAll={setAll} onToggle={(i, on) => setPicked(p => on ? [...p, i] : p.filter(x => x !== i))} onSave={() => { void saveFold() }} onClose={() => { close(); setFold(null) }} /> : null}
    {dlg === "cut" ? <CutDialog src={src} onKeep={close} onCut={() => { if (!busy) void afterCut("one") }} onClose={close} /> : null}
    {dlg === "mine" ? <MineDialog searchOn={docsOn} onToggleSearch={live ? (liveOn ? () => { void toggleDocs() } : undefined) : () => undefined} canWipe={nConn > 0} onWipe={() => setDlg("wipe")} onClose={close} /> : null}
    {dlg === "wipe" ? <WipeDialog n={nConn} onKeep={close} onWipe={() => { if (!busy) void afterCut("all") }} onClose={close} /> : null}
    {preview?.toast
      ? <div className="toast" role="status"><span>{preview.toast.text}</span>{preview.toast.undo ? <button type="button" onClick={close}>Undo</button> : null}</div>
      : copiedSrc && effView === "source" && copiedSrc === src
        ? <div className="toast" role="status" aria-live="polite"><span>Copied. Paste it in a message to your administrator.</span></div>
        : toast.node}
  </Sv2Page>
}
