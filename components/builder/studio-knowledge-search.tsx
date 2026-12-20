"use client"

/**
 * KNOWLEDGE-SEARCH (NEXT_PUBLIC_STUDIO_KNOWLEDGE_SEARCH, default off): the search moment (KN-9 to KN-15, KN-17) in the Studio chat, drawn from Director's
 * `knowledge_search` frames (lib/studio-knowledge-search.ts keeps the latest frame and the person's two choices; the hook feeds it). The card shows only when a document
 * source (or the browser's folder) is part of this search; with nothing connected the chat looks as it does today. It sits above the composer; the plan's own
 * accept button below it builds, and what the person ticked or chose rides on that accept (knowledge.leave_out / knowledge.keep_older).
 */
import { useMemo, useSyncExternalStore } from "react"
import { useTheme } from "next-themes"
import { Sv2StudioMoment, type Fact, type Lane, type StudioProps } from "@/components/studio-sections-v2/knowledge/studio"
import { SOURCES } from "@/components/studio-sections-v2/knowledge/model"
import type { IconName } from "@/components/studio-sections-v2/knowledge/icons"
import {
  getKnowledgeSearch, setKnowledgeFactOn, setKnowledgeKeepOlder, subscribeKnowledgeSearch,
  type KnowledgeLane, type KnowledgeSearchState, type KnowledgeSrc,
} from "@/lib/studio-knowledge-search"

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

export default function StudioKnowledgeSearch() {
  const state = useSyncExternalStore(subscribeKnowledgeSearch, getKnowledgeSearch, getKnowledgeSearch)
  const { resolvedTheme } = useTheme()
  const props = useMemo(() => knowledgeMoment(state), [state])
  if (!props) return null
  return (
    <div className={`sv2 sv2-knowledge kn-live${resolvedTheme === "dark" ? " sv2-dk" : ""}`} data-sv2="knowledge" data-knowledge-search={props.stage} aria-live="polite">
      <Sv2StudioMoment key={state?.frame.phase} {...props} />
    </div>
  )
}
