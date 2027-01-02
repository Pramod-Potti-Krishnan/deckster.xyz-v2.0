"use client"
// Templates, revised section (sections-v2/templates, FROZEN 17 Dec 2026), behind NEXT_PUBLIC_STUDIO_SV2_TEMPLATES (lib/studio-sections-v2.ts).
// The container: it holds the state and wires each control of the design to a call the repo already has, or to a plain "Coming soon" notice.
//   list, read, rename, delete, optimise, watch, save a Studio deck   hooks/use-templates.ts  (/api/templates and below, Director)
//   upload a deck, read its progress, use as it is / with a topic     use-template-job.ts     (/api/composer-library, Composer through Director)
//   a Studio deck's list                                              hooks/use-chat-sessions.ts (/api/sessions)
//   a template in Studio (Director-saved templates)                   lib/studio-workflow.ts   (the same hand-off as the old page's button)
//   with NEXT_PUBLIC_STUDIO_TEMPLATES_LIVE (default off): pictures, boxed places, the stay / leave choice, "Draw the previews", the typical time, the record's title
//                                                                      live.ts, use-template-live.ts  (/api/templates/... relays, Director's template_sections_router)
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/hooks/use-auth'
import { useChatSessions } from '@/hooks/use-chat-sessions'
import { useTemplates, type SavedTemplate, type TemplateSnapshot } from '@/hooks/use-templates'
import { useStudioLibraryAccount } from '@/components/studio-libraries/library-account-boundary'
import { composerRequest } from '@/lib/composer-library'
import { composerBriefMax } from '@/lib/composer-long-brief'
import { lastBuilderSessionKey } from '@/lib/last-builder-session'
import { COMPOSER_TEMPLATE_DELETE_REASON, TEMPLATE_RENAME_UNAVAILABLE_REASON } from '@/lib/studio-library-manage'
import { templateDetailReport } from '@/lib/studio-template-admission-report'
import { templateActionHeld } from '@/lib/studio-template-progress'
import { isStudioTemplateGuardEnabled, TEMPLATE_GUARD_BLOCKED_GENERATION, TEMPLATE_GUARD_SAVE_UNAVAILABLE } from '@/lib/studio-template-guard'
import { studioTemplatesLiveOn } from '@/lib/studio-templates-live'
import { getStudioWorkflowHref } from '@/lib/studio-workflow'
import { Sv2Page, Sv2Tabs, useSv2Toast } from '../frame/primitives'
import { BadDialog, CopyDialog, DelDialog, LightboxDialog, MissDialog, MoreDialog, NameDialog, UseDialog } from './dialogs'
import { Mid, OneScreen, ProgressCard, ReadScreen, SaveScreen, SlideScreen, Steps, StudioDecks, TemplatesList, UploadChoose, Hero, Soon, type Deck, type ReadingCard } from './screens'
import { fileProblem, isComposerRow, nameFromFile, plural, progressModel, shortDate, slidesOf, toTpl, unreadOf, withLive, type Tpl } from './model'
import { COMPOSER_LIBRARY_ON, COMPOSER_NEW_TOPIC_ON, useOpenTemplate, useTemplateJob } from './use-template-job'
import { applyPlaces, choicesBody, keepsOriginal, placesFit, withPlaceChoice, type Choice } from './live'
import { liveApiInstance, useLiveLibrary, useLivePlaces, useLivePreviews, useTypicalLine } from './use-template-live'
import './sv2-templates.css'

// The same build-time reads the old Templates page and the Template library dialog make.
const TEMPLATES_ON = process.env.NEXT_PUBLIC_TEMPLATE_BUILDER_ENABLED === 'true'
const MANAGE_ON = process.env.NEXT_PUBLIC_STUDIO_TEMPLATE_LIBRARY_MANAGE === 'true'
const ADMISSION_ON = process.env.NEXT_PUBLIC_STUDIO_TEMPLATE_ADMISSION_REPORT === 'true'
const LONG_BRIEF_ON = process.env.NEXT_PUBLIC_COMPOSER_LONG_BRIEF_ENABLED === 'true'
const UNDO_MS = 8000
// NEXT_PUBLIC_STUDIO_TEMPLATES_LIVE (lib/studio-templates-live.ts), default off: the four "Coming soon" parts read Director's new answers. Off, no hook below asks for anything and every screen is today's.
const LIVE = studioTemplatesLiveOn()

type View = 'templates' | 'upload' | 'read' | 'slide' | 'save' | 'one' | 'studiodeck' | 'fail'
type Dlg = null | 'miss' | 'use' | 'copy' | 'more' | 'name' | 'del' | 'bad'
const TAB_OF: Record<View, 'templates' | 'upload' | 'studiodeck'> = { templates: 'templates', one: 'templates', fail: 'templates', upload: 'upload', read: 'upload', slide: 'upload', save: 'upload', studiodeck: 'studiodeck' }

function useDark(): boolean {
  const [dark, setDark] = useState(false)
  useEffect(() => {
    const root = document.documentElement
    const read = () => setDark(root.classList.contains('dark'))
    read()
    const watch = new MutationObserver(read)
    watch.observe(root, { attributes: true, attributeFilter: ['class'] })
    return () => watch.disconnect()
  }, [])
  return dark
}

export function Sv2Templates() {
  const dark = useDark()
  const router = useRouter()
  const templateGuardOn = isStudioTemplateGuardEnabled()
  const { user } = useAuth()
  const account = useStudioLibraryAccount()
  const accountReady = account === null || account.ready
  const { listTemplates, getTemplate, deleteTemplate, renameTemplate, reoptimizeTemplate, watchTemplateStatus, saveTemplate, updateTemplateBlueprint } = useTemplates()
  const { loadSessions } = useChatSessions()
  const toast = useSv2Toast()
  const mounted = useRef(true)

  const [view, setView] = useState<View>('templates')
  const [list, setList] = useState<Tpl[] | null>(null)
  const [id, setId] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [slideAt, setSlideAt] = useState(0)
  const [place, setPlace] = useState<number | null>(null)
  const [dlg, setDlg] = useState<Dlg>(null)
  const [bad, setBad] = useState<{ what: string; why: string } | null>(null)
  const [topic, setTopic] = useState('')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [openError, setOpenError] = useState<string | null>(null)
  const [detail, setDetail] = useState<{ id: string; snapshot: TemplateSnapshot | null; report: unknown } | null>(null)
  const [decks, setDecks] = useState<{ state: 'loading' | 'ok' | 'error'; rows: Deck[] }>({ state: 'loading', rows: [] })
  const [deckBusy, setDeckBusy] = useState<string | null>(null)
  const [light, setLight] = useState(false)
  const [keep, setKeep] = useState(true)
  const [choosing, setChoosing] = useState(false)
  const pick = useRef<HTMLInputElement>(null)
  const viewRef = useRef(view)
  viewRef.current = view
  const listRef = useRef(list)
  listRef.current = list

  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])

  // ---- the list -------------------------------------------------------------------------------------------------------------------
  const refresh = useCallback(async () => {
    if (!TEMPLATES_ON) { setList([]); return }
    const response = await listTemplates()
    if (!mounted.current) return
    if (!response) { setView(current => (current === 'templates' ? 'fail' : current)); setList(current => current ?? []); return }
    setList(response.templates.map(toTpl))
  }, [listTemplates])
  useEffect(() => { if (accountReady) void refresh() }, [accountReady, refresh])
  // Live: a cover and a preview state for each template (the library read), asked again when the list changes.
  const lib = useLiveLibrary(LIVE && TEMPLATES_ON && accountReady, list?.map(t => t.id).join(','))
  const listView = LIVE && list ? list.map(t => withLive(t, lib.info(t.id))) : list

  // ---- the upload and its progress -----------------------------------------------------------------------------------------------
  const job = useTemplateJob({
    enabled: COMPOSER_LIBRARY_ON && accountReady,
    onTemplate: () => { void refresh() },
    onEnd: (ended, last) => {
      void refresh()
      const finished = !progressModel(last, ended, Date.now(), Date.now()).end
      if (!finished || !ended.templateId) return
      if (viewRef.current === 'upload') { setId(ended.templateId); setView('read'); toast.say('The template is ready.') }
      else toast.say('Your uploaded template is ready.')
    },
  })
  const opener = useOpenTemplate()
  const reading = job.phase === 'reading' && job.view && !job.view.terminal ? job.view : null

  const readingLine = (done: number | null, total: number | null) => (done !== null && total !== null ? `Reading: ${done} of ${total} slides` : 'Reading')
  const readingCard: ReadingCard | null = reading && !(reading.templateId && list?.some(t => t.id === reading.templateId))
    ? { name: nameFromFile(job.fileName), templateId: reading.templateId, line: `Still working${reading.eta ? `, ${reading.eta}` : ''}` } : null
  const readingFor = (t: Tpl) => (reading && reading.templateId === t.id ? readingLine(reading.slidesDone, reading.slideCount) : null)

  // ---- the chosen template and what is known about its slides ---------------------------------------------------------------------
  const tpl = listView?.find(t => t.id === id) ?? null
  const liveTpl = LIVE && !!tpl?.composer
  const pv = useLivePreviews(liveTpl && ['one', 'read', 'slide', 'save'].includes(view) ? tpl!.id : null, liveTpl)
  const lp = useLivePlaces(liveTpl && ['one', 'read', 'slide', 'save'].includes(view) ? tpl!.id : null, liveTpl)
  const prefer = keepsOriginal(pv.previews) ? 'original' : 'design'
  useEffect(() => {
    if (!tpl || !['one', 'read', 'slide', 'save'].includes(view) || detail?.id === tpl.id) return
    let live = true
    void (async () => {
      let snapshot: TemplateSnapshot | null = null
      let report: unknown = null
      if (!tpl.composer) snapshot = await getTemplate(tpl.id)
      else if (ADMISSION_ON) {
        try { report = templateDetailReport(await composerRequest<unknown>(`templates/${encodeURIComponent(tpl.id)}`), tpl.id) } catch { report = null }
      }
      if (live && mounted.current) setDetail({ id: tpl.id, snapshot, report })
    })()
    return () => { live = false }
  }, [tpl?.id, view, detail?.id, getTemplate]) // eslint-disable-line react-hooks/exhaustive-deps
  const lastJob = job.ended?.job ?? job.job
  const jobReport = lastJob && tpl && lastJob.template_id === tpl.id ? (lastJob as { admission_report?: unknown }).admission_report ?? null : null
  const report = jobReport ?? (detail?.id === tpl?.id ? detail?.report : null) ?? null
  const baseSlides = useMemo(() => slidesOf(detail?.id === tpl?.id ? detail?.snapshot ?? null : null, report, tpl?.slides ?? null), [detail, tpl, report])
  const placesData = liveTpl && placesFit(lp.data, tpl?.slides ?? null) ? lp.data : null
  const slides = useMemo(() => (placesData ? applyPlaces(baseSlides, placesData) : baseSlides), [baseSlides, placesData])
  const unread = useMemo(() => unreadOf(slides, report), [slides, report])
  const slide = slides[Math.min(slideAt, Math.max(0, slides.length - 1))]

  // A Studio-deck template that is still being checked: read its status until it is ready.
  const tplId = tpl?.id, tplState = tpl?.readiness, tplComposer = tpl?.composer
  useEffect(() => {
    if (!tplId || tplComposer || tplState !== 'prepared') return
    const merge = (next: SavedTemplate) => setList(current => current?.map(t => (t.id === next.id ? toTpl({ ...t.raw, ...next }) : t)) ?? current)
    return watchTemplateStatus(tplId, {
      onUpdate: next => { if (mounted.current) merge(next) },
      onReady: next => { if (mounted.current) { merge(next); toast.say('The template is ready.') } },
    })
  }, [tplId, tplState, tplComposer, watchTemplateStatus]) // eslint-disable-line react-hooks/exhaustive-deps

  // ---- Studio decks ----------------------------------------------------------------------------------------------------------------
  useEffect(() => {
    if (view !== 'studiodeck' || templateGuardOn) return
    let live = true
    setDecks({ state: 'loading', rows: [] })
    void loadSessions({ status: 'active', limit: 50 }).then(result => {
      if (!live || !mounted.current) return
      if (!result) { setDecks({ state: 'error', rows: [] }); return }
      setDecks({ state: 'ok', rows: result.sessions.filter(s => s.finalPresentationId).map(s => ({ id: s.id, title: s.title || 'Untitled deck', slides: s.slideCount, date: shortDate(s.updatedAt), presentationId: s.finalPresentationId as string })) })
    })
    return () => { live = false }
  }, [view, loadSessions])

  // ---- delete, with a few seconds to take it back ---------------------------------------------------------------------------------
  const pending = useRef<{ t: Tpl; at: number; timer: ReturnType<typeof setTimeout> } | null>(null)
  const commitDelete = useCallback(async () => {
    const p = pending.current
    if (!p) return
    pending.current = null
    clearTimeout(p.timer)
    const ok = await deleteTemplate(p.t.id)
    if (!ok && mounted.current) {
      setList(current => (current ? [...current.slice(0, p.at), p.t, ...current.slice(p.at)] : current))
      toast.say(`${p.t.name} could not be deleted. It is back in your list.`)
    }
  }, [deleteTemplate]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { void commitDelete() }, [commitDelete])

  // ---- actions -------------------------------------------------------------------------------------------------------------------
  const close = useCallback(() => { setDlg(null); setOpenError(null) }, [])
  const choose = (file: File) => {
    const problem = fileProblem(file)
    if (problem) { setBad(problem); setDlg('bad'); return }
    setDlg(null); setView('upload'); job.upload(file)
  }
  const openTemplate = (templateId: string) => { setId(templateId); setPlace(null); setView('one') }
  const openRead = (templateId: string) => { setId(templateId); setSlideAt(0); setPlace(null); setView('read') }
  const go = (next: View) => {
    const resolved: View = templateGuardOn && next === 'studiodeck' ? 'templates' : next
    setDlg(null); setPlace(null); setView(resolved); if (resolved === 'templates') { setQ(''); void refresh() }
  }
  const turn = (d: number) => { setSlideAt(current => (current + d + slides.length) % slides.length); setPlace(null) }

  const useStudio = (t: Tpl) => {
    let sessionId: string | undefined
    try { sessionId = user?.id || user?.email ? window.localStorage.getItem(lastBuilderSessionKey((user?.id || user?.email) as string)) || undefined : undefined } catch { /* the hand-off falls back to a new Studio */ }
    router.push(getStudioWorkflowHref('templates', sessionId, t.id))
  }
  const go2studio = async (t: Tpl, withTopic: boolean) => {
    setOpenError(null)
    if (templateGuardOn && (withTopic || !t.composer)) {
      setOpenError(TEMPLATE_GUARD_BLOCKED_GENERATION)
      return
    }
    if (!t.composer) { useStudio(t); return }
    setBusy(true)
    const result = await opener.open(t, withTopic ? topic : undefined)
    if (mounted.current && !result.ok) { setBusy(false); setOpenError(result.message || null) }
  }

  const saveName = async (next: string, from: 'save' | 'dialog') => {
    if (!tpl) return
    const wanted = next.trim()
    if (wanted === tpl.name) { if (from === 'save') setView('one'); setDlg(null); return }
    setBusy(true)
    const answer = await renameTemplate(tpl.id, wanted)
    if (!mounted.current) return
    setBusy(false)
    if (answer.ok) { setList(current => current?.map(t => (t.id === tpl.id ? { ...t, name: wanted } : t)) ?? current); setDlg(null); toast.say('Renamed'); if (from === 'save') setView('one') }
    else toast.say(answer.reason === 'unavailable' ? TEMPLATE_RENAME_UNAVAILABLE_REASON : answer.reason === 'taken' ? 'You already have a template with that name.' : 'It could not be renamed. Try again.')
  }

  const doDelete = () => {
    if (!tpl || !list) return
    void commitDelete()
    const at = list.findIndex(t => t.id === tpl.id)
    const gone = tpl
    setList(list.filter(t => t.id !== gone.id)); setId(null); setView('templates'); setDlg(null)
    const timer = setTimeout(() => { void commitDelete() }, UNDO_MS)
    pending.current = { t: gone, at, timer }
    toast.say(`Deleted: ${gone.name}`, () => {
      const p = pending.current
      if (!p) return
      clearTimeout(p.timer); pending.current = null
      setList(current => (current ? [...current.slice(0, p.at), p.t, ...current.slice(p.at)] : [p.t]))
    })
  }

  const redraw = async () => {
    if (!tpl) return
    if (LIVE && tpl.composer) {
      // Live: a Composer template's pictures are drawn by Director's previews call (the "Draw it again" of TP2-19), not by the blueprint's optimiser.
      const started = await liveApiInstance.draw(tpl.id)
      if (!mounted.current) return
      if (!started) { toast.say('It could not be drawn again. Try again.'); return }
      lib.markDrawing([tpl.id]); void lib.refresh(true); pv.refetchNow()
      toast.say('Deckster is drawing it again.')
      return
    }
    const result = await reoptimizeTemplate(tpl.id)
    if (!mounted.current) return
    if (!result) { toast.say('It could not be drawn again. Try again.'); return }
    setList(current => current?.map(t => (t.id === tpl.id ? toTpl({ ...t.raw, ...result }) : t)) ?? current)
    toast.say('Deckster is drawing it again.')
  }

  const fromDeck = async (d: Deck) => {
    if (templateGuardOn) { toast.say(TEMPLATE_GUARD_SAVE_UNAVAILABLE); return }
    setDeckBusy(d.id)
    const saved = await saveTemplate({ name: d.title, sourceSessionId: d.id, sourcePresentationId: d.presentationId })
    if (!mounted.current) return
    setDeckBusy(null)
    if (!saved) { toast.say('The deck could not be saved as a template. Try again.'); return }
    await refresh()
    if (!mounted.current) return
    setId(saved.id); setName(saved.name); setView('one')
  }

  // ---- live: "Draw the previews", the stay / leave choice, the design-only / with-original choice -----------------------------------
  const drawAll = async () => {
    const ids = (listView ?? []).filter(t => t.composer && t.preview === 'none').map(t => t.id)
    const queued = await liveApiInstance.drawMissing()
    if (!mounted.current) return
    if (queued === null) { toast.say('The previews could not be started. Try again.'); return }
    lib.markDrawing(ids); void lib.refresh(true)
    toast.say(queued ? `Deckster is drawing the previews of ${plural(queued, 'template')}.` : 'Every template has its previews already.')
  }

  const choose2 = async (choice: Choice) => {
    const target = place !== null ? slide?.places?.[place] : null
    if (!tpl || !slide || !target?.id || !placesData || target.choice === choice) return
    const change = { n: slide.n, id: target.id, choice }
    const before = placesData
    setChoosing(true); lp.set(withPlaceChoice(before, change))
    const saved = await liveApiInstance.putChoices(tpl.id, choicesBody(before, change))
    if (!mounted.current) return
    setChoosing(false)
    if (!saved) { lp.set(before); toast.say('Your choice could not be saved. Try again.'); return }
    toast.say(choice === 'leave' ? 'This place will be left out.' : 'This place stays as in your file.')
  }

  // The design-only choice of the Save screen uses the call the page already has for purity: the template's own blueprint is saved back, and Director purifies it on the way (template_purity_status "clean",
  // which also removes the stored original pictures). A template whose original content is already removed makes no call; "with the original" leaves everything as uploaded.
  const removeOriginal = async (t: Tpl): Promise<boolean> => {
    const snapshot = await getTemplate(t.id)
    const blueprint = snapshot?.template_blueprint
    if (!blueprint) return false
    const done = await updateTemplateBlueprint(t.id, blueprint)
    if (!done || done.template_purity_status !== 'clean') return false
    if (mounted.current) { setList(current => current?.map(r => (r.id === t.id ? toTpl({ ...r.raw, template_purity_status: 'clean' }) : r)) ?? current); pv.refetchNow(); void lib.refresh(true) }
    return true
  }
  const finishSave = async () => {
    if (LIVE && tpl && tpl.composer && !keep && tpl.raw.template_purity_status !== 'clean') {
      setBusy(true)
      const removed = await removeOriginal(tpl)
      if (!mounted.current) return
      setBusy(false)
      if (!removed) toast.say('The original content could not be removed. The template is saved as uploaded.')
    }
    await saveName(name, 'save')
  }

  // ---- derived for the screens -----------------------------------------------------------------------------------------------------
  const live = job.view
  const held = (action: 'use' | 'new-topic') => (tpl && tpl.composer && live ? templateActionHeld(live, tpl.id, action) : false)
  const model = lastJob && (job.phase === 'reading' || job.phase === 'ended') ? progressModel(lastJob, job.view, job.now, job.startedAt) : null
  const asIsId = live?.templateId ?? null
  const typical = useTypicalLine(LIVE && view === 'upload', model?.total ?? live?.slideCount ?? null)
  const canTopicHere = !templateGuardOn && COMPOSER_LIBRARY_ON && COMPOSER_NEW_TOPIC_ON
  const useMode = tpl ? (tpl.composer ? (canTopicHere ? 'topic' : 'soon') : 'studio') : 'soon'
  const minLen = 20
  const tooLong = topic.trim().length > composerBriefMax(LONG_BRIEF_ON)

  let body: React.ReactNode
  if (view === 'fail') body = <Mid icon="warn" title="Your templates could not be loaded" text="Nothing is lost. Your templates and decks are safe."><button type="button" className="b pr" onClick={() => { setView('templates'); setList(null); void refresh() }}>Try again</button></Mid>
  else if (list === null) body = <p className="mu" role="status" style={{ padding: 24 }}>Loading your templates…</p>
  else if (view === 'templates') {
    body = !TEMPLATES_ON ? <Mid icon="tpl" title="Your templates" text="Saved templates are not switched on here yet."><Soon what="Your saved templates" /></Mid>
      : !list.length && !readingCard ? <Hero onFile={choose} onStudioDeck={() => go('studiodeck')} disabled={!COMPOSER_LIBRARY_ON} hideStudioDeck={templateGuardOn} />
        : <TemplatesList list={listView ?? list} q={q} onQ={setQ} onOpen={openTemplate} onUpload={() => go('upload')} reading={readingCard} readingFor={readingFor} uploadOff={!COMPOSER_LIBRARY_ON}
          draw={LIVE && listView?.some(t => t.composer && t.preview) ? { missing: listView.filter(t => t.composer && t.preview === 'none').length, drawing: listView.some(t => t.composer && t.preview === 'drawing'), onDraw: () => { void drawAll() } } : undefined} onBad={LIVE ? () => { void lib.refresh() } : undefined} />
  } else if (view === 'upload') {
    const sending = job.phase === 'sending'
    const stopped = job.phase === 'ended' && model?.end
    body = sending || job.phase === 'reading' || stopped
      ? <><Steps at={1} /><ProgressCard name={nameFromFile(job.fileName)} sendPct={sending ? job.sendPct : null} m={sending ? null : model} problem={job.problem} retryable={!!(job.ended?.view.retry || live?.retry)}
        usingNow={!!opener.busy} onDismiss={job.dismiss}
        onUseNow={model?.asIs && asIsId ? () => { void opener.open({ id: asIsId, name: nameFromFile(job.fileName) }).then(r => { if (!r.ok && r.message) toast.say(r.message) }) } : null}
        onTryAgain={stopped && (job.ended?.view.retry || model?.lost) ? (job.file ? job.again : () => pick.current?.click()) : null} typical={LIVE ? typical : undefined} /></>
      : <>{job.error ? <div className="msg e"><span>{job.error}</span></div> : null}<UploadChoose onFile={choose} off={!COMPOSER_LIBRARY_ON} /></>
  } else if (view === 'studiodeck') body = templateGuardOn ? null : <StudioDecks decks={decks.rows} state={decks.state} onPick={d => { void fromDeck(d) }} busy={deckBusy} />
  else if (!tpl) body = <Mid icon="tpl" title="This template is not here any more" text="It may have been deleted. Your other templates are safe."><button type="button" className="b pr" onClick={() => go('templates')}>All templates</button></Mid>
  else if (view === 'read') body = <ReadScreen slides={slides} unread={unread} unknown={!slides.some(s => s.places || s.counts)} onSlide={i => { setSlideAt(i); setPlace(null); setView('slide') }} onMiss={() => setDlg('miss')} onOk={() => { setName(tpl.name); setKeep(tpl.raw.template_purity_status !== 'clean'); setView('save') }}
    thumb={liveTpl ? n => pv.pic(n, 't', prefer) : undefined} onBad={liveTpl ? pv.refetch : undefined} />
  else if (view === 'slide' && slide) body = <SlideScreen s={slide} index={slideAt} total={slides.length} place={place} onPlace={setPlace} onTurn={turn} onBack={() => { setPlace(null); setView('read') }}
    live={liveTpl ? { src: pv.pic(slide.n, 'l', prefer), canvas: lp.data?.canvas ?? { w: 1920, h: 1080 }, onEnlarge: () => setLight(true), onBad: pv.refetch, onChoice: c => { void choose2(c) }, saving: choosing } : undefined} />
  else if (view === 'save') body = <SaveScreen name={name} onName={setName} canRename={MANAGE_ON} onBack={() => setView('read')} saving={busy} onSave={() => { void (LIVE ? finishSave() : saveName(name, 'save')) }}
    live={liveTpl ? { keep, onKeep: setKeep, thumb: n => pv.pic(n, 't', keep ? 'original' : 'design'), onBad: pv.refetch } : undefined} />
  else if (view === 'one') {
    const newTopic = templateGuardOn ? false : (tpl.composer ? canTopicHere : true)
    body = <OneScreen t={tpl} slides={slides} newTopic={newTopic} hideNewTopicSoon={templateGuardOn} useOriginal={tpl.composer && COMPOSER_LIBRARY_ON} busy={!!opener.busy}
      canUse={tpl.readiness === 'ready' && !held('new-topic')} useHeld={held('use') ? 'held' : null} reading={tpl.composer && held('new-topic') ? readingLine(live?.slidesDone ?? null, live?.slideCount ?? null) : null}
      onBack={() => go('templates')} onUse={() => { if (templateGuardOn) return; setTopic(''); setOpenError(null); setDlg('use') }} onCopy={() => { setOpenError(null); setDlg('copy') }} onMore={() => { setName(tpl.name); setDlg('more') }}
      onRedraw={() => { void redraw() }} onRead={() => openRead(tpl.id)} thumb={liveTpl ? n => pv.pic(n, 't', prefer) : undefined} onBad={liveTpl ? pv.refetch : undefined} />
  } else body = null

  const dialog = dlg === 'bad' && bad ? <BadDialog what={bad.what} why={bad.why} onClose={close} onPick={() => { close(); pick.current?.click() }} />
    : dlg === 'miss' ? <MissDialog unread={unread} onClose={close} onFix={u => { close(); const at = slides.findIndex(s => s.n === u.slide); if (at >= 0) { setSlideAt(at); setPlace(u.place); setView('slide') } }} />
      : dlg === 'use' && !templateGuardOn && tpl ? <UseDialog mode={useMode} topic={topic} onTopic={setTopic} onClose={close} busy={busy || !!opener.busy} error={openError ?? (tooLong ? 'That is too long.' : null)} minLen={minLen} onGo={() => { void go2studio(tpl, true) }} />
        : dlg === 'copy' && tpl ? <CopyDialog slides={tpl.slides} onClose={close} busy={busy || !!opener.busy} error={openError} onGo={() => { void go2studio(tpl, false) }} />
          : dlg === 'more' && tpl ? <MoreDialog t={tpl} manage={MANAGE_ON} deleteReason={isComposerRow(tpl.raw) ? COMPOSER_TEMPLATE_DELETE_REASON : null} onClose={close} onRename={() => setDlg('name')} onDelete={() => setDlg('del')} />
            : dlg === 'name' && tpl ? <NameDialog name={name} onName={setName} onClose={close} busy={busy} onSave={() => { void saveName(name, 'dialog') }} />
              : dlg === 'del' && tpl ? <DelDialog name={tpl.name} onClose={close} onDelete={doDelete} /> : null

  const lightbox = light && liveTpl && view === 'slide' && slide
    ? <LightboxDialog n={slide.n} src={pv.pic(slide.n, 'l', prefer)} canvas={lp.data?.canvas ?? { w: 1920, h: 1080 }} places={slide.places ?? []} selected={place} onPlace={setPlace} onBad={pv.refetch} onClose={() => setLight(false)} /> : null

  const tab = TAB_OF[view]
  return <Sv2Page section="templates" dark={dark}>
    <div className="tp-c">
      <div className="tl"><Sv2Tabs label="Templates" value={tab} tabs={templateGuardOn ? [{ id: 'templates', label: 'Your templates' }, { id: 'upload', label: 'Upload a deck' }] : [{ id: 'templates', label: 'Your templates' }, { id: 'upload', label: 'Upload a deck' }, { id: 'studiodeck', label: 'From a Studio deck' }]}
        onChange={next => go(next === 'templates' ? 'templates' : next === 'upload' ? 'upload' : 'studiodeck')} />
        {view === 'templates' && list?.length && COMPOSER_LIBRARY_ON ? <button type="button" className="b pr onlyw" onClick={() => go('upload')}>Upload a deck</button> : null}</div>
      <div className="tp">{body}</div>
    </div>
    <input ref={pick} type="file" accept=".pptx" hidden onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) choose(f) }} />
    {dialog}
    {lightbox}
    {toast.node}
  </Sv2Page>
}

