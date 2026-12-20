// Knowledge (sections-v2): the five places a person can connect, and the words the design gives them. No invented numbers live here.
import type { IconName } from "./icons"

export type SrcKey = "drive" | "ms" | "box" | "dbx" | "pc"
export const ORDER: SrcKey[] = ["drive", "ms", "box", "dbx", "pc"]

/** name, icon, one line (KN-6), who asks you to sign in (KN-3). */
export const SOURCES: Record<SrcKey, { name: string; icon: IconName; line: string; signIn: string }> = {
  drive: { name: "Google Drive", icon: "drive", line: "Your own drive and shared drives", signIn: "Google" },
  ms: { name: "OneDrive & SharePoint", icon: "folder", line: "Microsoft files, yours and your team's", signIn: "Microsoft" },
  box: { name: "Box", icon: "grid", line: "Files your company keeps in Box", signIn: "Box" },
  dbx: { name: "Dropbox", icon: "layers", line: "Files you keep in Dropbox", signIn: "Dropbox" },
  pc: { name: "This computer", icon: "deck", line: "One folder that you choose", signIn: "" },
}

export type Status = "on" | "pause" | "ended" | "admin"
/** Where Deckster looks. `picked` is what exists today for Google Drive: the files the person picked (see the report). */
export type Scope = { kind: "all" } | { kind: "folders"; names: string[]; ids?: string[] /* live data only: the provider's folder ids, same order as names */ } | { kind: "picked"; n: number }
export interface Conn { st: Status; scope: Scope }
export type Conns = Partial<Record<SrcKey, Conn>>

/** Counts of use (KN-7, KN-16). Numbers only. `by[k]` = [decks searched it, documents opened, facts used in decks]. There is no service for it yet: live pages pass null. */
export interface Usage {
  decks: number; mine: number; search: number; open: number
  facts: [number, number]
  by: Partial<Record<SrcKey, [number, number, number]>>
}

export const pl = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`

export const connectedKeys = (c: Conns): SrcKey[] => ORDER.filter(k => c[k])

export function scopeText(c: Conn): string {
  if (c.st === "admin") return "Nothing yet"
  const s = c.scope
  if (s.kind === "all") return "The whole drive"
  if (s.kind === "folders") return `${pl(s.names.length, "folder")} you chose`
  return s.n > 0 ? `${pl(s.n, "file")} you picked` : "Files you pick"
}

/** [dot class, label, line] as the design words each state (stt). */
export function statusText(st: Status): [string, string, string] {
  return {
    on: ["", "Ready", "Searched for every new deck"],
    pause: ["hold", "Paused", "Not searched until you start it"],
    ended: ["bad", "Access has ended", "Connect again to search it"],
    admin: ["hold", "Waiting for your company", "An administrator has to allow it"],
  }[st] as [string, string, string]
}
