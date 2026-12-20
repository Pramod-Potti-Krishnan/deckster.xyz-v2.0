"use client"
// Templates, revised section, live (NEXT_PUBLIC_STUDIO_TEMPLATES_LIVE): the hooks that keep the live reads fresh. All the rules are in live.ts (pure, tested without React); these only schedule the asks.
// Every hook takes `enabled`: with it false (the switch off, or nothing to read) no request is made and the hook returns what it started with.
//   useLiveLibrary   a cover and a preview state per template (the stage library list), asked again before the covers expire and while any template is being drawn
//   useLivePreviews  one template's pictures, asked again before they expire, while they are being drawn, and when the browser says one did not load
//   useLivePlaces    one template's places (boxes, room, choices)
//   useTypicalLine   the "typical time" sentence for a deck of this many slides, or null
import { useCallback, useEffect, useRef, useState } from 'react'
import { EXPIRY_MARGIN_MS, REFETCH_FLOOR_MS, infoNow, liveApi, pictureOf, previewsStale, type Library, type LibraryInfo, type LivePlaces, type Previews, type Size, type Variant } from './live'

const api = liveApi()
const DRAW_POLL_MS = 4000
const DRAW_POLL_MAX = 90
const LIBRARY_POLL_MS = 5000
const LIBRARY_POLL_MAX = 120

function useMounted() {
  const mounted = useRef(true)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  return mounted
}

export function useLiveLibrary(enabled: boolean, version: unknown) {
  const mounted = useMounted()
  const [lib, setLib] = useState<Library | null>(null)
  const [, bump] = useState(0)
  const last = useRef(0)
  const retry = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(retry.current), [])
  const refresh = useCallback(async (force = false): Promise<void> => {
    const now = Date.now()
    if (!force && now - last.current < REFETCH_FLOOR_MS) {
      // Too soon after the last read: one read at the end of the floor (never more than one waiting).
      if (retry.current === undefined) retry.current = setTimeout(() => { retry.current = undefined; void refresh(true) }, REFETCH_FLOOR_MS - (now - last.current))
      return
    }
    last.current = now
    const next = await api.library()
    if (mounted.current && next) setLib(next)
    if (mounted.current) bump(n => n + 1)
  }, [mounted])
  // Asked once the list is read (and again each time the list is), never with the switch off.
  useEffect(() => { if (enabled) void refresh(true) }, [enabled, version, refresh])
  // Before the covers expire.
  useEffect(() => {
    if (!enabled || !lib || lib.expiresAt === Infinity) return
    const timer = setTimeout(() => { void refresh(true) }, Math.max(REFETCH_FLOOR_MS, lib.expiresAt - EXPIRY_MARGIN_MS - Date.now()))
    return () => clearTimeout(timer)
  }, [enabled, lib, refresh])
  // While a template is being drawn, until it is not (or for ten minutes).
  const drawing = !!lib && [...lib.rows.values()].some(r => r.status === 'drawing')
  useEffect(() => {
    if (!enabled || !drawing) return
    let attempts = 0
    const timer = setInterval(() => { if (++attempts > LIBRARY_POLL_MAX) clearInterval(timer); else void refresh(true) }, LIBRARY_POLL_MS)
    return () => clearInterval(timer)
  }, [enabled, drawing, refresh])
  const markDrawing = useCallback((ids: string[]) => {
    setLib(current => {
      if (!current) return current
      const rows = new Map(current.rows)
      for (const id of ids) { const info = rows.get(id); if (info) rows.set(id, { ...info, status: 'drawing' }) }
      return { ...current, rows }
    })
  }, [])
  const info = (id: string): LibraryInfo | undefined => infoNow(lib?.rows.get(id), Date.now())
  return { info, known: !!lib, refresh, markDrawing }
}

export function useLivePreviews(id: string | null, enabled: boolean) {
  const mounted = useMounted()
  const [state, setState] = useState<{ id: string; data: Previews | null } | null>(null)
  const [, bump] = useState(0)
  const last = useRef(0)
  const ask = useRef<(() => Promise<void>) | null>(null)
  useEffect(() => {
    if (!enabled || !id) { ask.current = null; return }
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    let polls = 0
    const controller = new AbortController()
    const run = async () => {
      last.current = Date.now()
      const data = await api.previews(id, controller.signal)
      if (cancelled || !mounted.current) return
      setState(current => (data ? { id, data } : current?.id === id ? current : { id, data: null }))
      bump(n => n + 1)
      clearTimeout(timer)
      if (data?.status === 'drawing') { if (++polls <= DRAW_POLL_MAX) timer = setTimeout(() => { void run() }, DRAW_POLL_MS) }
      else if (data) timer = setTimeout(() => { void run() }, Math.max(REFETCH_FLOOR_MS, data.expiresAt - EXPIRY_MARGIN_MS - Date.now()))
    }
    ask.current = run
    void run()
    return () => { cancelled = true; clearTimeout(timer); controller.abort(); if (ask.current === run) ask.current = null }
  }, [id, enabled, mounted])
  /** A picture did not load (a 403 once its link expired): ask for fresh links, not more than once in REFETCH_FLOOR_MS. Safe to hand to onError (it takes no argument). */
  const retry = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(retry.current), [])
  const refetch = useCallback(() => {
    const wait = REFETCH_FLOOR_MS - (Date.now() - last.current)
    if (wait <= 0) { void ask.current?.(); return }
    // Too soon after the last read: one read at the end of the floor (never more than one waiting).
    if (retry.current === undefined) retry.current = setTimeout(() => { retry.current = undefined; void ask.current?.() }, wait)
  }, [])
  /** Ask now (the pictures changed: they were drawn again, or the original content was removed). */
  const refetchNow = useCallback(() => { void ask.current?.() }, [])
  const data = state && state.id === id ? state.data : null
  const pic = (n: number, size: Size, prefer: Variant = 'design') => pictureOf(data, n, size, Date.now(), prefer)
  return { previews: data, status: data?.status ?? null, loaded: !!state && state.id === id, stale: previewsStale(data, Date.now()), pic, refetch, refetchNow }
}

export function useLivePlaces(id: string | null, enabled: boolean) {
  const mounted = useMounted()
  const [state, setState] = useState<{ id: string; data: LivePlaces | null } | null>(null)
  useEffect(() => {
    if (!enabled || !id) return
    const controller = new AbortController()
    void api.places(id, controller.signal).then(data => { if (mounted.current && !controller.signal.aborted) setState({ id, data }) })
    return () => controller.abort()
  }, [id, enabled, mounted])
  const set = useCallback((next: LivePlaces | null) => { setState(current => (current ? { id: current.id, data: next } : current)) }, [])
  return { data: state && state.id === id ? state.data : null, set }
}

export function useTypicalLine(enabled: boolean, slides: number | null) {
  const mounted = useMounted()
  const [line, setLine] = useState<{ slides: number; text: string | null } | null>(null)
  useEffect(() => {
    if (!enabled || !slides || slides < 1) return
    const controller = new AbortController()
    void api.typical(slides, controller.signal).then(text => { if (mounted.current && !controller.signal.aborted) setLine({ slides, text }) })
    return () => controller.abort()
  }, [enabled, slides, mounted])
  return line && line.slides === slides ? line.text : null
}

export { api as liveApiInstance }
