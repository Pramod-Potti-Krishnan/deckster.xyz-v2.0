"use client"

/**
 * KNOWLEDGE-SEARCH (NEXT_PUBLIC_STUDIO_KNOWLEDGE_SEARCH, default off): the search moment (KN-9 to KN-15, KN-17) in the Studio chat, drawn from Director's
 * `knowledge_search` frames (lib/studio-knowledge-search.ts keeps the latest frame and the person's two choices; the hook feeds it). The card shows only when a document
 * source (or the browser's folder) is part of this search; with nothing connected the chat looks as it does today. It sits above the composer; the plan's own
 * accept button below it builds, and what the person ticked or chose rides on that accept (knowledge.leave_out / knowledge.keep_older).
 */
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react"
import { useTheme } from "next-themes"
import { Sv2StudioMoment, type Fact, type Lane, type StudioProps } from "@/components/studio-sections-v2/knowledge/studio"
import { SOURCES } from "@/components/studio-sections-v2/knowledge/model"
import type { IconName } from "@/components/studio-sections-v2/knowledge/icons"
import {
  getKnowledgeSearch, setKnowledgeFactOn, setKnowledgeKeepOlder, subscribeKnowledgeSearch,
  type KnowledgeLane, type KnowledgeSearchState, type KnowledgeSrc,
} from "@/lib/studio-knowledge-search"
import { HIDE_NAMES_NOT_SAVED, readHideNames, saveHideNames, studioKnowledgeHideNamesOn } from "@/lib/studio-knowledge-hide-names"

const ICON: Record<KnowledgeSrc, IconName> = { web: "web", drive: SOURCES.drive.icon, ms: SOURCES.ms.icon, box: SOURCES.box.icon, dbx: SOURCES.dbx.icon, pc: SOURCES.pc.icon }
const NAME = (s: KnowledgeSrc) => (s === "web" ? "The web" : SOURCES[s].name)
const FAILED = ["timeout", "error", "ended"]
const DONE = ["ok", "none"]

function laneText(l: KnowledgeLane): string {
  if (l.line) return l.line
  if (l.state === "searching") return "Reading titles and contents"
  return ({ ok: "Done", none: "Nothing found", timeout: "Did not answer in time", error: "Could not be searched", ended: "Access has ended" } as Record<string, string>)[l.state] ?? "Done"
}

const lanesOf = (s: KnowledgeSearchState): Lane[] => s.frame.lanes.map(l => ({
  icon: ICON[l.source], title: l.label || NAME(l.source), text: laneText(l),
  pct: FAILED.includes(l.state) ? 0 : l.state === "searching" ? l.pct : 100, done: l.state === "ok" || l.state === "none",
}))

/** Studio's props for what the page holds, or null when this search has no document source in it (nothing to show). Pure. */
export function knowledgeMoment(s: KnowledgeSearchState | null): StudioProps | null {
  if (!s) return null
  const { frame } = s
  const docLanes = frame.lanes.filter(l => l.source !== "web")
  const hasDocs = docLanes.length > 0 || (frame.phase === "searching" && s.localSent)
  if (!hasDocs || frame.failed) return null
  const base = { brief: "", stack: true as const }
  if (frame.phase === "searching") return { ...base, stage: "look", lanes: lanesOf(s) }
  const missing = frame.missing.map(NAME).join(" and ") || null
  if (frame.phase === "none") {
    const searched = docLanes.filter(l => DONE.includes(l.state)).map(l => l.label || NAME(l.source)).join(" and ")
    return { ...base, stage: "none", missing, searched, nothingAbout: "this brief" }
  }
  const facts: Fact[] = frame.facts.map(f => ({ id: f.id, s: f.s, src: f.src, doc: f.doc, why: f.why, big: f.big, cap: f.cap, ...(f.old ? { old: f.old } : {}) }))
  const off: Record<number, boolean> = {}, keepOlder: Record<number, boolean> = {}
  facts.forEach((f, i) => { if (s.off.includes(f.id!)) off[i] = true; if (s.keepOlder.includes(f.id!)) keepOlder[i] = true })
  return {
    ...base, stage: "found", facts, off, keepOlder, missing, share: true, whyAbout: "what your brief asks for",
    on: {
      toggle: (i, on) => { const f = facts[i]; if (f?.id) setKnowledgeFactOn(f.id, on) },
      keepOld: (keep, i) => { const f = i === undefined ? undefined : facts[i]; if (f?.id) setKnowledgeKeepOlder(f.id, keep) },
    },
  }
}

/**
 * KN-17 (WP-7b, NEXT_PUBLIC_STUDIO_KNOWLEDGE_HIDE_NAMES): the deck's "hide document names" setting for this chat, read when the found facts show and saved through Studio's own relay.
 * Off, or until the read answers (or when it cannot), this returns nothing and the dialog keeps its Coming-soon tag as today. A save Layout ignored reads back as it was, with a line saying so.
 */
function useHideNames(sessionId: string | null, active: boolean) {
  const on = studioKnowledgeHideNamesOn()
  const [held, setHeld] = useState<{ sid: string; hide: boolean; note: string } | null>(null)
  const busy = useRef(false)
  useEffect(() => {
    if (!on || !active || !sessionId) return
    let live = true
    void readHideNames(sessionId).then(r => { if (live && r.ok) setHeld(h => (h && h.sid === sessionId ? h : { sid: sessionId, hide: r.hide, note: "" })) })
    return () => { live = false }
  }, [on, active, sessionId])
  const toggle = useCallback(async () => {
    if (!held || !sessionId || held.sid !== sessionId || busy.current) return
    busy.current = true
    const r = await saveHideNames(sessionId, !held.hide)
    busy.current = false
    setHeld(h => (h && h.sid === sessionId ? (r.ok ? { sid: sessionId, hide: r.hide, note: r.saved ? "" : HIDE_NAMES_NOT_SAVED } : { ...h, note: HIDE_NAMES_NOT_SAVED }) : h))
  }, [held, sessionId])
  return on && held && held.sid === sessionId ? { hide: held.hide, note: held.note, toggle } : null
}

export default function StudioKnowledgeSearch() {
  const state = useSyncExternalStore(subscribeKnowledgeSearch, getKnowledgeSearch, getKnowledgeSearch)
  const { resolvedTheme } = useTheme()
  const base = useMemo(() => knowledgeMoment(state), [state])
  const names = useHideNames(state?.sessionId ?? null, base?.stage === "found" && !!base.share)
  const props = useMemo(() => (base && names ? { ...base, showNames: !names.hide, namesNote: names.note || undefined, on: { ...base.on, names: () => { void names.toggle() } } } : base), [base, names])
  if (!props) return null
  return (
    <div className={`sv2 sv2-knowledge kn-live${resolvedTheme === "dark" ? " sv2-dk" : ""}`} data-sv2="knowledge" data-knowledge-search={props.stage} aria-live="polite">
      <Sv2StudioMoment key={state?.frame.phase} {...props} />
    </div>
  )
}
