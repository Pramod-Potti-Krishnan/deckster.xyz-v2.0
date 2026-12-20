"use client"
// Knowledge on live data (NEXT_PUBLIC_STUDIO_KNOWLEDGE_LIVE, WP-7). The page reads and changes its sources only through Studio's /api/knowledge/** relays (app/api/knowledge/**),
// which relay Researcher's /api/v1/knowledge (contract v1) for Google Drive, OneDrive & SharePoint, Box and Dropbox. "This computer" has no relay: it is the browser's (WP-8).
// Every read fails soft: an answer that is not the contract's shape is "could not load" (KN-27). No token, code or document is ever here: only states, folder names the person chose, and counts.
import { useCallback, useEffect, useRef, useState } from "react"
import { PROVIDER_OF, connsOf, readFolders, readLanding, readSourceView, readSources, readUsageWire, usageOf, type FolderWire, type KnLanding, type KnProvider } from "@/lib/knowledge-live-wire"
import type { Conns, SrcKey, Usage } from "./model"

export const KN_SOURCES_URL = "/api/knowledge/sources"
export const KN_USAGE_URL = "/api/knowledge/usage"
export const KN_SETTINGS_URL = "/api/knowledge/settings"
export const KN_DISCONNECT_ALL_URL = "/api/knowledge/sources/disconnect-all"
export const knSourceUrl = (p: KnProvider, leaf: "start" | "folders" | "scope" | "pause" | "resume" | "disconnect") => `/api/knowledge/sources/${p}/${leaf}`

export type LiveLoad = { status: "loading" | "ready" | "fail"; conns: Conns; docsOn: boolean; usage: Usage | null; usageFail: boolean }
export type Done<T> = ({ ok: true } & T) | { ok: false; error: string; code: string | null }

const WORDS = "Something went wrong. Please try again."

/** One relay call. A non-2xx answer is the relay's own plain sentence (and its allow-listed code); anything unreadable is a plain sentence of ours. */
async function call(url: string, method: "GET" | "POST" | "PUT", body?: unknown): Promise<Done<{ data: unknown }>> {
  try {
    const res = await fetch(url, { method, cache: "no-store", ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }) })
    const data: unknown = await res.json().catch(() => ({}))
    const o = data && typeof data === "object" ? (data as { error?: unknown; error_code?: unknown }) : {}
    if (res.ok) return { ok: true, data }
    return { ok: false, error: typeof o.error === "string" && o.error ? o.error : WORDS, code: typeof o.error_code === "string" ? o.error_code : null }
  } catch { return { ok: false, error: WORDS, code: null } }
}
const bad = <T,>(): Done<T> => ({ ok: false, error: WORDS, code: null })
const prov = (k: SrcKey): KnProvider | null => PROVIDER_OF(k)

export function useLiveKnowledgeSources(enabled: boolean) {
  const [state, setState] = useState<LiveLoad>({ status: enabled ? "loading" : "ready", conns: {}, docsOn: true, usage: null, usageFail: false })
  const [landing, setLanding] = useState<{ landing: KnLanding; provider: KnProvider } | null>(null)
  const gen = useRef(0)

  /** `quiet`: a refresh after something the person did keeps the page as it is (no "Loading" flash). */
  const refetch = useCallback(async (quiet = false) => {
    if (!enabled) return
    const mine = ++gen.current
    if (!quiet) setState(s => ({ ...s, status: "loading" }))
    const [src, use] = await Promise.all([call(KN_SOURCES_URL, "GET"), call(KN_USAGE_URL, "GET")])
    if (mine !== gen.current) return
    const sources = src.ok ? readSources(src.data) : null
    if (!sources) { setState(s => ({ ...s, status: "fail", conns: {}, usage: null })); return }
    const wire = use.ok ? readUsageWire(use.data) : null
    setState({ status: "ready", conns: connsOf(sources.sources), docsOn: sources.docs_on, usage: wire ? usageOf(wire) : null, usageFail: !wire })
  }, [enabled])

  useEffect(() => { void refetch(); return () => { gen.current++ } }, [refetch])
  // The callback relay sends the browser back to /knowledge?kn=<what happened>&p=<provider>: read it once, then drop it from the address so a reload does not say it again.
  useEffect(() => {
    if (!enabled) return
    const l = readLanding(window.location.search)
    if (!l) return
    setLanding(l)
    window.history.replaceState(null, "", window.location.pathname)
  }, [enabled])
  return { ...state, landing, ackLanding: () => setLanding(null), refetch }
}

/** KN-3 "Continue": the provider's sign-in address (Researcher signs the state; the relay keeps it in its own cookie). The page then goes there. */
export async function startConnect(k: SrcKey): Promise<Done<{ url: string }>> {
  const p = prov(k); if (!p) return bad()
  const r = await call(knSourceUrl(p, "start"), "POST", {})
  const url = r.ok && r.data && typeof r.data === "object" ? (r.data as { auth_url?: unknown }).auth_url : null
  return r.ok ? (typeof url === "string" && url ? { ok: true, url } : bad()) : r
}

/** KN-4 and KN-5: the top-level folders the person may choose from. The names live only in this answer. */
export async function loadFolders(k: SrcKey): Promise<Done<{ folders: FolderWire[] }>> {
  const p = prov(k); if (!p) return bad()
  const r = await call(knSourceUrl(p, "folders"), "GET")
  if (!r.ok) return r
  const folders = readFolders(r.data)
  return folders ? { ok: true, folders } : bad()
}

/** PUT scope: the whole drive, or the folders ticked (ids and names in the same order). */
export async function saveScope(k: SrcKey, all: boolean, picked: { id: string; name: string }[]): Promise<Done<object>> {
  const p = prov(k); if (!p) return bad()
  const r = await call(knSourceUrl(p, "scope"), "PUT", all ? { kind: "all" } : { kind: "folders", folder_ids: picked.map(f => f.id), folder_names: picked.map(f => f.name) })
  return r.ok && readSourceView(r.data) ? { ok: true } : r.ok ? bad() : r
}

export async function setPaused(k: SrcKey, pause: boolean): Promise<Done<object>> {
  const p = prov(k); if (!p) return bad()
  const r = await call(knSourceUrl(p, pause ? "pause" : "resume"), "POST", {})
  return r.ok && readSourceView(r.data) ? { ok: true } : r.ok ? bad() : r
}

export async function disconnectSource(k: SrcKey): Promise<Done<object>> {
  const p = prov(k); if (!p) return bad()
  const r = await call(knSourceUrl(p, "disconnect"), "POST", {})
  return r.ok ? { ok: true } : r
}

export async function disconnectAll(): Promise<Done<object>> {
  const r = await call(KN_DISCONNECT_ALL_URL, "POST", {})
  return r.ok ? { ok: true } : r
}

/** KN-25: "Search my documents for new decks". */
export async function saveDocsOn(on: boolean): Promise<Done<{ docsOn: boolean }>> {
  const r = await call(KN_SETTINGS_URL, "PUT", { docs_on: on })
  const v = r.ok && r.data && typeof r.data === "object" ? (r.data as { docs_on?: unknown }).docs_on : null
  return r.ok ? (typeof v === "boolean" ? { ok: true, docsOn: v } : bad()) : r
}
