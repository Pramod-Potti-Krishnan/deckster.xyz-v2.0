"use client"
// The only data Knowledge can read today: Google Drive's connection, through the existing Studio route
// GET /api/connectors/gdrive/items (app/api/connectors/gdrive/items/route.ts; relays Researcher /gdrive/items, flag NEXT_PUBLIC_STUDIO_CONNECTORS_GDRIVE_ENABLED).
// Connect = the existing GET /api/connectors/gdrive/start; disconnect = the existing POST /api/connectors/gdrive/disconnect.
import { useCallback, useEffect, useRef, useState } from "react"
import { isGdriveConnectorEnabled } from "@/lib/connectors-gdrive-flag"
import type { Conns } from "./model"

export const GDRIVE_ITEMS_URL = "/api/connectors/gdrive/items"
export const GDRIVE_START_URL = "/api/connectors/gdrive/start"
export const GDRIVE_DISCONNECT_URL = "/api/connectors/gdrive/disconnect"

export type SourcesLoad = { status: "loading" | "ready" | "fail"; conns: Conns; driveOn: boolean }

export function useKnowledgeSources(enabled: boolean) {
  const driveOn = isGdriveConnectorEnabled()
  const [state, setState] = useState<SourcesLoad>({ status: enabled && driveOn ? "loading" : "ready", conns: {}, driveOn })
  const gen = useRef(0)

  const refetch = useCallback(async () => {
    if (!enabled || !driveOn) { setState({ status: "ready", conns: {}, driveOn }); return }
    const mine = ++gen.current
    setState(s => ({ ...s, status: "loading" }))
    try {
      const res = await fetch(GDRIVE_ITEMS_URL, { cache: "no-store" })
      const data = (await res.json().catch(() => ({}))) as { connected?: boolean; items?: unknown[]; error_code?: string }
      if (mine !== gen.current) return
      if (res.ok) {
        const n = Array.isArray(data.items) ? data.items.length : 0
        setState({ status: "ready", driveOn, conns: data.connected ? { drive: { st: "on", scope: { kind: "picked", n } } } : {} })
      } else if (data.error_code === "CONNECTOR_NOT_CONNECTED") {
        setState({ status: "ready", driveOn, conns: {} })
      } else if (data.error_code === "CONNECTOR_GRANT_REVOKED") {
        setState({ status: "ready", driveOn, conns: { drive: { st: "ended", scope: { kind: "picked", n: 0 } } } })
      } else setState({ status: "fail", driveOn, conns: {} })
    } catch {
      if (mine === gen.current) setState({ status: "fail", driveOn, conns: {} })
    }
  }, [enabled, driveOn])

  useEffect(() => { void refetch(); return () => { gen.current++ } }, [refetch])
  return { ...state, refetch }
}

/** POST /api/connectors/gdrive/disconnect. Returns null on success, else the route's own plain sentence. */
export async function disconnectDrive(): Promise<string | null> {
  try {
    const res = await fetch(GDRIVE_DISCONNECT_URL, { method: "POST", cache: "no-store" })
    if (res.ok) return null
    const data = (await res.json().catch(() => ({}))) as { error?: string }
    return data.error || "Could not disconnect Google Drive. Please try again."
  } catch { return "Could not disconnect Google Drive. Please try again." }
}
