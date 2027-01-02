"use client"
// Themes & brand, revised (sections-v2/themes design, frozen 17 Dec 2026). This is the screen with its data calls handed in (`api`), so the real page and a test or a picture
// harness run the very same code. screen.tsx hands in the existing Theme proxy calls.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Sv2Page, Sv2Tabs, useSv2Toast } from '../frame/primitives'
import './themes-v2.css'
import { Ic } from './icons'
import { BigDialog, DeleteDialog, LeaveDialog, LogoColoursDialog, MoreDialog, RenameDialog, SavedDialog, SavingDialog, UseDialog } from './dialogs'
import { Create } from './create'
import { Detail, Library, PARTS_OK, type Filter } from './views'
import { KD, allThemes, freshDraft, nameTaken, selectionFromDraft, themeFromProfile, customTheme, type Draft, type SlideKind } from './model'
import type { SlidePart } from './slide'
import { SHIP, type Sv2Theme } from './ship-themes'
import type { Sv2Features, Sv2State, Sv2ThemesApi } from './types'
import type { SavedThemeProfile } from '@/hooks/use-theme-profiles'
import type { BrandKitController } from '@/components/studio-libraries/brand-kit-panel'
import type { BrandRecord } from '@/lib/studio-brand-kit'
import { BRAND_COPY, BRAND_SAVE_WORDS } from '@/lib/studio-brand-kit'
import { deleteFailedText, libraryNameProblem } from '@/lib/studio-library-manage'
import { customEntryPaletteMode, themeDarkModeEnabled } from '@/lib/studio-theme-dark-toggle'
import { THEME_FONT_STYLESHEET_HREF, THEME_FONT_STYLESHEET_ID } from '@/lib/theme-fonts'

const THEME_DARK_MODE = themeDarkModeEnabled(process.env.NEXT_PUBLIC_THEME_DARK_MODE_ENABLED)
const STUDIO_THEME_ACTIONS_V1_ENABLED = process.env.NEXT_PUBLIC_STUDIO_THEME_ACTIONS_V1_ENABLED === 'true'
/** How long a deleted theme can still be brought back. Nothing is sent to the service until it has run out. */
export const DELETE_UNDO_MS = 8000
const NOOP = () => undefined
const STEP_KIND: Record<number, SlideKind | ''> = { 1: 'title', 2: 'text', 3: 'text', 4: 'title', 5: '' }

export interface Sv2ThemesFixture { saved: SavedThemeProfile[]; state?: Partial<Sv2State>; brands?: Record<string, BrandRecord | null>; draftName?: string }
export interface Sv2ThemesProps {
  api: Sv2ThemesApi
  kit: BrandKitController
  features: Sv2Features
  /** Opens Studio's theme picker (with this saved theme chosen when an id is given). */
  openInStudio: (savedThemeId?: string) => void
  dark?: boolean
  /** Signed-in account id used to guard late theme actions against user switches. */
  owner?: string
  /** Pictures and tests only: what to start with, with no read. */
  fixture?: Sv2ThemesFixture
}

const base = (): Sv2State => ({ view: 'themes', q: '', filt: 'All', id: '', kind: 'title', form: 'light', part: '', d: null, step: 1, err: '', dlg: '' })

export function Sv2ThemesApp({ api, kit, features, openInStudio, dark, owner, fixture }: Sv2ThemesProps) {
  const [st, setSt] = useState<Sv2State>(() => ({ ...base(), ...fixture?.state }))
  const [saved, setSaved] = useState<SavedThemeProfile[] | null>(fixture ? fixture.saved : null)
  const [brands, setBrands] = useState<Record<string, BrandRecord | null>>(fixture?.brands || {})
  const [hidden, setHidden] = useState<string[]>([])
  const [deleting, setDeleting] = useState<{ id: string; name: string }[]>([])
  const [deleteErrors, setDeleteErrors] = useState<{ id: string; name: string; text: string }[]>([])
  const [busy, setBusy] = useState(false)
  const [loadNote, setLoadNote] = useState('')
  const toast = useSv2Toast()
  const mounted = useRef(true)
  const savedRef = useRef(saved)
  savedRef.current = saved
  const apiRef = useRef(api)
  apiRef.current = api
  const ownerRef = useRef(owner)
  ownerRef.current = owner
  const sessionEpochRef = useRef(0)
  const deletingIdsRef = useRef<Set<string>>(new Set())
  const pending = useRef<{ id: string; name: string; timer: ReturnType<typeof setTimeout> } | null>(null)
  const set = useCallback((patch: Partial<Sv2State>) => setSt(s => ({ ...s, ...patch })), [])

  // ---- reading the library
  const load = useCallback(async () => {
    if (!api.canStart()) return
    setBusy(true)
    const r = await api.list()
    if (!mounted.current) return
    setBusy(false)
    if (!r) { if (savedRef.current === null) set({ view: 'fail' }); else setLoadNote('Your themes could not be refreshed. Showing the last ones loaded.'); return }
    setLoadNote(''); setSaved(r)
  }, [api, set])
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; if (pending.current) clearTimeout(pending.current.timer) } }, [])
  useEffect(() => {
    if (!STUDIO_THEME_ACTIONS_V1_ENABLED) return
    sessionEpochRef.current += 1
    deletingIdsRef.current.clear()
    setDeleting([])
    setDeleteErrors([])
    return () => {
      sessionEpochRef.current += 1
      deletingIdsRef.current.clear()
    }
  }, [owner])
  // read once the account is confirmed (the real api is made again when it is); never again on its own
  useEffect(() => { if (!fixture && savedRef.current === null && api.canStart()) void load() }, [api, load, fixture])

  // the eight fonts are drawn from the same stylesheet the theme pickers use
  useEffect(() => {
    if (document.getElementById(THEME_FONT_STYLESHEET_ID)) return
    const link = document.createElement('link'); link.id = THEME_FONT_STYLESHEET_ID; link.rel = 'stylesheet'; link.href = THEME_FONT_STYLESHEET_HREF
    document.head.appendChild(link)
  }, [])

  const profiles = useMemo(() => (saved || []).filter(p => !hidden.includes(p.id)), [saved, hidden])
  const mine = useMemo(() => profiles.map(p => themeFromProfile(p, brands[p.id])), [profiles, brands])
  const def = profiles.find(p => p.is_standard)?.id || ''
  const open: Sv2Theme | undefined = allThemes(mine).find(t => t.id === st.id)
  const mineRef = useRef(mine); mineRef.current = mine

  // brand details of the opened theme: one read, never one per card
  useEffect(() => {
    if (!features.brandKit || st.view !== 'theme' || !open?.own || !open.savedId || open.savedId in brands) return
    const id = open.savedId
    void api.brandOf(id).then(r => { if (mounted.current) setBrands(b => (id in b ? b : { ...b, [id]: r })) })
  }, [features.brandKit, st.view, open?.savedId, open?.own, brands, api])

  // a draft with something in it asks before the page is closed
  const hasDraft = Boolean(st.d && (st.d.name.trim() || st.step > 1))
  useEffect(() => {
    if (!hasDraft) return
    const k = (e: BeforeUnloadEvent) => { e.preventDefault() }
    window.addEventListener('beforeunload', k)
    return () => window.removeEventListener('beforeunload', k)
  }, [hasDraft])

  // ---- drafts
  const startDraft = (d: Draft, step: number, kind: SlideKind) => {
    kit.reset(); kit.setForm({ logoUrl: d.logo, footer: d.foot, confidentiality: d.conf })
    set({ d, view: 'create', step, kind, part: '', err: '', dlg: '' })
  }
  const makeTheme = () => {
    if (st.d) { set({ view: 'create', step: st.d.at || 1, part: '', dlg: '', kind: STEP_KIND[st.d.at || 1] || st.kind }); return }
    startDraft(freshDraft('corporate_light', mine), 1, 'title')
  }
  const field = (patch: Partial<Draft>) => {
    if (!st.d) return
    const d = { ...st.d, ...patch }
    if (patch.logo !== undefined || patch.foot !== undefined || patch.conf !== undefined) kit.setForm({ logoUrl: d.logo, footer: d.foot, confidentiality: d.conf })
    const err = patch.name !== undefined ? (nameTaken(mine, patch.name) ? 'name' : '') : st.err
    set({ d, err })
  }
  const goStep = (n: number) => set({ step: n, part: '', kind: STEP_KIND[n] || st.kind, err: st.err === 'save' ? '' : st.err })
  const pickFrom = (id: string) => { if (!st.d) return; const f = freshDraft(id, mine); const d = { ...f, name: st.d.name, desc: st.d.desc }; kit.setForm({ logoUrl: d.logo, footer: d.foot, confidentiality: d.conf }); set({ d }) }
  const resetColours = () => { if (!st.d) return; const f = freshDraft(st.d.from, mine); set({ d: { ...st.d, main: f.main, second: f.second, hi: f.hi } }) }
  const leaveTab = (to: 'themes') => { if (st.view === 'create' && st.d) set({ d: { ...st.d, at: st.step }, view: to, part: '', q: '' }); else set({ view: to, part: '', q: '' }) }

  const brandBlocks = features.brandKit && kit.blocksSave
  const saveDraft = async () => {
    const d = st.d
    if (!d || busy || !d.name.trim() || nameTaken(mine, d.name) || brandBlocks || !api.canStart()) return
    set({ dlg: 'saving', err: '' }); setBusy(true)
    const theme = selectionFromDraft(d, mine, { fontsOn: features.fonts, paletteMode: s => customEntryPaletteMode(s, THEME_DARK_MODE) })
    let res: SavedThemeProfile | null = null
    try { res = await api.save({ name: d.name.trim(), description: d.desc.trim(), theme, setStandard: d.def }) } catch { res = null }
    if (!mounted.current) return
    setBusy(false)
    if (!res?.id || !res.theme_payload) { set({ dlg: '', err: 'save' }); return }
    const row: SavedThemeProfile = d.def ? { ...res, is_standard: true } : res
    setSaved(cur => [...(cur || []).filter(p => p.id !== row.id).map(p => (d.def ? { ...p, is_standard: false } : p)), row])
    setBrands(b => ({ ...b, [row.id]: features.brandKit ? { logo_url: d.logo || undefined, footer: d.foot || undefined, confidentiality: d.conf || undefined } : null }))
    set({ d: null, id: row.id, view: 'theme', kind: 'title', form: 'light', part: '', step: 1, dlg: 'saved' })
    if (features.brandKit) void kit.saveAfterTheme({ id: row.id, name: row.name, theme_payload: row.theme_payload })
  }

  // ---- default
  const setDefault = async (t: Sv2Theme) => {
    if (!t.savedId || busy || !api.canStart()) return
    const before = def; setBusy(true)
    const r = await api.setStandard(t.savedId).catch(() => null)
    if (!mounted.current) return
    setBusy(false)
    if (!r || r.id !== t.savedId || r.is_standard !== true) { toast.say('Your default was not changed. Try again.'); return }
    setSaved(cur => (cur || []).map(p => ({ ...p, is_standard: p.id === t.savedId })))
    toast.say(`New decks now start with ${t.name}`, () => { void restoreDefault(before) })
  }
  const clearDefault = async (t: Sv2Theme) => {
    if (busy || !api.canStart()) return
    const before = def; setBusy(true)
    const ok = await api.clearStandard().catch(() => false)
    if (!mounted.current) return
    setBusy(false)
    if (ok !== true) { toast.say('Your default was not changed. Try again.'); return }
    setSaved(cur => (cur || []).map(p => ({ ...p, is_standard: false })))
    toast.say('New decks start with Corporate Light again', () => { void restoreDefault(before) })
    void t
  }
  const restoreDefault = async (id: string) => {
    if (!api.canStart()) return
    const ok = id ? Boolean((await api.setStandard(id).catch(() => null))?.is_standard) : await api.clearStandard().catch(() => false)
    if (!mounted.current) return
    if (!ok) { toast.say('Your default could not be put back. Try again.'); return }
    setSaved(cur => (cur || []).map(p => ({ ...p, is_standard: p.id === id })))
    toast.say('Back as it was')
  }

  // ---- rename and delete (the existing proxy routes; delete waits out its undo window first)
  const doRename = async () => {
    if (!open?.savedId || busy || !api.canStart()) return
    const name = (st.rn ?? open.name).trim()
    const problem = libraryNameProblem('theme', name, mine.filter(t => t.id !== open.id).map(t => t.name)) || (SHIP.some(x => x.name.toLowerCase() === name.toLowerCase()) ? `A theme is already called ${name}. Choose a different name.` : null)
    if (problem) { set({ rnErr: problem }); return }
    if (name === open.name) { set({ dlg: '', rn: undefined, rnErr: undefined }); return }
    const old = open.name, id = open.savedId; setBusy(true)
    const r = await api.rename(id, name).catch(() => null)
    if (!mounted.current) return
    setBusy(false)
    if (!r?.id) { set({ rnErr: `“${old}” was not renamed and keeps its old name. Another theme may already use that name; try a different one.` }); return }
    setSaved(cur => (cur || []).map(p => (p.id === id ? { ...p, name: r.name || name } : p)))
    set({ dlg: '', rn: undefined, rnErr: undefined })
    toast.say(`Renamed to ${r.name || name}`, () => { void api.rename(id, old).then(b => { if (b?.id && mounted.current) { setSaved(cur => (cur || []).map(p => (p.id === id ? { ...p, name: b.name || old } : p))); toast.say('Back as it was') } }) })
  }
  const commitDelete = async (id: string, name: string) => {
    if (STUDIO_THEME_ACTIONS_V1_ENABLED) {
      if (deletingIdsRef.current.has(id)) return
      const requestCanStart = apiRef.current.canStart
      const requestRemove = apiRef.current.remove
      const requestOwner = ownerRef.current
      const requestEpoch = sessionEpochRef.current
      if (!requestCanStart() || typeof requestRemove !== 'function') {
        setDeleteErrors(cur => [...cur.filter(x => x.id !== id), { id, name, text: deleteFailedText('theme', name) }])
        return
      }
      deletingIdsRef.current.add(id)
      setDeleting(cur => (cur.some(x => x.id === id) ? cur : [...cur, { id, name }]))
      setDeleteErrors(cur => (cur.some(x => x.id === id) ? cur.filter(x => x.id !== id) : cur))
      let ok = false
      try { ok = (await requestRemove(id)) === true } catch { ok = false }
      if (!mounted.current || sessionEpochRef.current !== requestEpoch || ownerRef.current !== requestOwner) return
      deletingIdsRef.current.delete(id)
      setDeleting(cur => cur.filter(x => x.id !== id))
      if (ok !== true) { setDeleteErrors(cur => [...cur.filter(x => x.id !== id), { id, name, text: deleteFailedText('theme', name) }]); return }
      setDeleteErrors(cur => (cur.some(x => x.id === id) ? cur.filter(x => x.id !== id) : cur))
      setSaved(cur => (cur || []).filter(p => p.id !== id))
      setSt(s => (s.view === 'theme' && s.id === id ? { ...s, view: 'themes', dlg: '', part: '' } : s))
      toast.say('Deleted')
      return
    }
    if (pending.current?.id === id) pending.current = null
    const ok = api.canStart() ? await api.remove(id).catch(() => false) : false
    if (!mounted.current) return
    if (ok !== true) { setHidden(h => h.filter(x => x !== id)); toast.say(deleteFailedText('theme', name)); return }
    setSaved(cur => (cur || []).filter(p => p.id !== id)); setHidden(h => h.filter(x => x !== id))
  }
  const retryDelete = (id: string, name: string) => {
    if (!STUDIO_THEME_ACTIONS_V1_ENABLED) return
    if (!savedRef.current?.some(p => p.id === id)) { setDeleteErrors(cur => (cur.some(x => x.id === id) ? cur.filter(x => x.id !== id) : cur)); return }
    void commitDelete(id, name)
  }
  const askDelete = () => {
    if (!open?.savedId) return
    if (STUDIO_THEME_ACTIONS_V1_ENABLED) {
      const id = open.savedId, name = open.name
      if (deletingIdsRef.current.has(id)) return
      set({ view: 'themes', dlg: '', part: '' })
      void commitDelete(id, name)
      return
    }
    const prev = pending.current; if (prev) { clearTimeout(prev.timer); void commitDelete(prev.id, prev.name) }
    const id = open.savedId, name = open.name
    setHidden(h => [...h, id])
    pending.current = { id, name, timer: setTimeout(() => { void commitDelete(id, name) }, DELETE_UNDO_MS) }
    set({ view: 'themes', dlg: '', part: '' })
    toast.say(`${name} deleted`, () => { const p = pending.current; if (p && p.id === id) { clearTimeout(p.timer); pending.current = null }; setHidden(h => h.filter(x => x !== id)) })
  }

  // ---- slides and parts
  const turn = useCallback((by: number) => setSt(s => { const i = KD.findIndex(x => x[0] === s.kind); return { ...s, kind: KD[(i + by + 5) % 5][0], part: '' } }), [])
  const choosePart = (p: SlidePart, t: Sv2Theme) => {
    const next: SlidePart = st.part === p ? '' : p
    const ok = p === 'foot' ? (t.logo ? KD.map(x => x[0]) : (['text', 'chart', 'table', 'picture'] as SlideKind[])) : PARTS_OK[p] as SlideKind[]
    set({ part: next, kind: ok.includes(st.kind) ? st.kind : ok[0] })
  }

  const close = useCallback(() => set({ dlg: '', rn: undefined, rnErr: undefined }), [set])

  // ---- the page
  const detailTheme = st.view === 'theme' ? open : undefined
  const createTheme = st.d ? customTheme(st.d, mine) : undefined
  const bigTheme = st.view === 'create' ? createTheme : detailTheme
  const tabs = [{ id: 'themes' as const, label: 'Library' }, { id: 'create' as const, label: 'Make a theme' }]
  const tabNow = st.view === 'create' ? 'create' : 'themes'
  const deletingIdSet = STUDIO_THEME_ACTIONS_V1_ENABLED && deleting.length ? new Set(deleting.map(x => x.id)) : null
  const libraryMine = deletingIdSet ? mine.map(t => (t.savedId && deletingIdSet.has(t.savedId) ? { ...t, desc: 'Deleting…' } : t)) : mine
  const openDeleting = Boolean(deletingIdSet && open?.savedId && deletingIdSet.has(open.savedId))
  const activeDeleteErrors = STUDIO_THEME_ACTIONS_V1_ENABLED && deleteErrors.length ? deleteErrors.filter(err => (saved || []).some(p => p.id === err.id)) : []
  const deleteNotices: ReactNode = STUDIO_THEME_ACTIONS_V1_ENABLED && (deleting.length || activeDeleteErrors.length) ? <>
    {deleting.map(item => <div key={item.id} className="msg" role="status"><Ic n="warn" /><span>Deleting “{item.name}”…</span></div>)}
    {activeDeleteErrors.map(err => <div key={err.id} className="msg e" role="alert"><Ic n="warn" /><span>{err.text}</span><button type="button" className="lk" onClick={() => { retryDelete(err.id, err.name) }}>Retry</button></div>)}
  </> : null

  let page: ReactNode
  if (st.view === 'fail') {
    page = <div className="mid"><span className="ico"><Ic n="warn" z={24} /></span><h3>Your themes could not be loaded</h3><p className="mu">Nothing is lost. Your saved themes are safe, and decks you have built do not change.</p><button type="button" className="b p" onClick={() => { set({ view: 'themes' }); void load() }}><Ic n="re" z={17} />Try again</button></div>
  } else if (saved === null) {
    page = <div className="mid" role="status"><p className="mu">Loading your themes…</p></div>
  } else if (st.view === 'create' && st.d) {
    page = <Create d={st.d} mine={mine} step={st.step} kind={st.kind} form={st.form} err={st.err} features={features} busy={busy}
      onStep={goStep} onField={field} onFrom={pickFrom} onReset={resetColours} onKind={k => set({ kind: k })} onForm={f => set({ form: f })} onBig={() => set({ dlg: 'big' })}
      onLeave={() => set({ dlg: 'leave' })} onSave={() => { void saveDraft() }} onTake={() => set({ dlg: 'logo' })} />
  } else if (st.view === 'theme' && open) {
    const detailNode = <Detail t={open} def={open.savedId === def && Boolean(def)} kind={st.kind} form={st.form} part={st.part} busy={busy || openDeleting}
      footNote={open.own && !features.brandKit ? 'Not shown here yet' : undefined}
      onBack={() => leaveTab('themes')} onUse={() => set({ dlg: 'use' })}
      onCopy={() => startDraft({ ...freshDraft(open.id, mine), name: '' }, 2, 'text')}
      onDef={() => { void setDefault(open) }} onUndef={() => { void clearDefault(open) }} onMore={() => set({ dlg: 'more' })}
      onKind={k => set({ kind: k, part: '' })} onForm={f => set({ form: f })} onPart={p => choosePart(p, open)} onBig={() => set({ dlg: 'big' })} />
    page = deleteNotices ? <>{deleteNotices}{detailNode}</> : detailNode
  } else {
    page = STUDIO_THEME_ACTIONS_V1_ENABLED
      ? <>{loadNote ? <div className="msg e" role="alert"><Ic n="warn" /><span>{loadNote}</span><button type="button" className="lk" onClick={() => { void load() }}>Try again</button></div> : null}
        {deleteNotices}
        <Library mine={libraryMine} def={def} q={st.q} filt={st.filt as Filter} onQ={q => set({ q })} onFilt={f => set({ filt: f })}
          onOpen={id => set({ view: 'theme', id, kind: 'title', part: '', form: 'light' })} onMake={makeTheme} onClear={() => set({ q: '', filt: 'All' })} /></>
      : <>{loadNote ? <div className="msg e" role="alert"><Ic n="warn" /><span>{loadNote}</span><button type="button" className="lk" onClick={() => { void load() }}>Try again</button></div> : null}
        <Library mine={mine} def={def} q={st.q} filt={st.filt as Filter} onQ={q => set({ q })} onFilt={f => set({ filt: f })}
          onOpen={id => set({ view: 'theme', id, kind: 'title', part: '', form: 'light' })} onMake={makeTheme} onClear={() => set({ q: '', filt: 'All' })} /></>
  }

  // ---- dialogs
  let dialog: ReactNode = null
  if (st.dlg === 'big' && bigTheme) dialog = <BigDialog t={bigTheme} kind={st.kind} form={st.form} onTurn={turn} onClose={close} />
  else if (st.dlg === 'use' && open) dialog = <UseDialog t={open} onClose={close} onNew={() => { close(); openInStudio(STUDIO_THEME_ACTIONS_V1_ENABLED ? (open.own ? open.savedId : undefined) : open.savedId) }} />
  else if (st.dlg === 'more' && open) dialog = STUDIO_THEME_ACTIONS_V1_ENABLED
    ? <MoreDialog t={open} onClose={close} deleting={openDeleting} onCopy={() => startDraft({ ...freshDraft(open.id, mine), name: '' }, 2, 'text')} onRename={() => set({ dlg: 'ren', rn: open.name, rnErr: undefined })} onDelete={() => set({ dlg: 'rm' })} />
    : <MoreDialog t={open} onClose={close} onRename={() => set({ dlg: 'ren', rn: open.name, rnErr: undefined })} onDelete={() => set({ dlg: 'rm' })} />
  else if (st.dlg === 'ren') dialog = <RenameDialog value={st.rn ?? ''} error={st.rnErr} busy={busy} onChange={v => set({ rn: v, rnErr: undefined })} onSave={() => { void doRename() }} onClose={close} />
  else if (st.dlg === 'rm' && open) dialog = STUDIO_THEME_ACTIONS_V1_ENABLED
    ? <DeleteDialog t={open} isDefault={open.savedId === def && Boolean(def)} deleting={openDeleting} onKeep={close} onClose={close} onDelete={askDelete} />
    : <DeleteDialog t={open} isDefault={open.savedId === def && Boolean(def)} onKeep={close} onClose={close} onDelete={askDelete} />
  else if (st.dlg === 'saving') dialog = <SavingDialog onClose={NOOP} />
  else if (st.dlg === 'saved' && open) {
    const s = kit.state.save, nm = open.name
    const note: ReactNode = features.brandKit && s.phase !== 'idle'
      ? <p className={s.phase === 'partial' ? 'er' : 'mu sm'} role="status" style={{ marginTop: 10 }}>
        {s.phase === 'saving' ? BRAND_COPY.saving : s.phase === 'partial' ? BRAND_COPY.partial(nm, BRAND_SAVE_WORDS[s.code]) : s.phase === 'unavailable' ? BRAND_COPY.notSwitchedOn(nm) : s.phase === 'saved' ? (open.savedId === def ? BRAND_COPY.savedStandard(nm) : BRAND_COPY.savedNotStandard(nm)) : ''}
        {s.phase === 'partial' && s.retryable ? <> <button type="button" className="lk" onClick={() => { void kit.retry() }}>{BRAND_COPY.retry}</button></> : null}
      </p> : null
    dialog = <SavedDialog t={open} isDefault={open.savedId === def && Boolean(def)} note={note} onClose={close} onSee={close} onUse={() => set({ dlg: 'use' })} />
  } else if (st.dlg === 'leave') dialog = <LeaveDialog onClose={close}
    onDrop={() => { kit.reset(); set({ d: null, view: 'themes', dlg: '' }) }}
    onWait={() => { if (st.d) set({ d: { ...st.d, at: st.step }, view: 'themes', dlg: '' }); toast.say('Your draft is kept under Make a theme') }} />
  else if (st.dlg === 'logo' && features.brandKit) dialog = <LogoColoursDialog kit={kit} onClose={close}
    onUse={c => { if (st.d) { field({ ...(c.main ? { main: c.main } : {}), ...(c.second ? { second: c.second } : {}), ...(c.hi ? { hi: c.hi } : {}) }); close(); toast.say('Three colours taken from your logo') } }} />

  return <Sv2Page section="themes" dark={dark}>
    <h1 className="sv2-sr">Themes &amp; brand</h1>
    <div className="t2">
      <div className="tl"><Sv2Tabs label="Themes and brand" value={tabNow} tabs={tabs} onChange={id => { if (id === 'create') makeTheme(); else leaveTab('themes') }} /></div>
      {page}
    </div>
    {dialog}
    {toast.node}
  </Sv2Page>
}
