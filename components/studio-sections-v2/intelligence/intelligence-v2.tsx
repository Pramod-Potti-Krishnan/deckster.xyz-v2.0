"use client"
// Studio > Intelligence, revised page (sections-v2 design, FROZEN 17 Dec 2026). Rendered by app/(app)/studio/intelligence/page.tsx only while studioSv2On("intelligence") is true.
// Data: the model table is the design's own list (data.ts) until the live list answers: the catalogue route's comparison list (?view=intelligence) then draws the names, makers, sizes, dates, costs and test states, and the
// design's table is only the fallback (the list cannot load, or the answer does not carry that shape). "Passed" comes from the model catalogue through Studio's route /api/models/catalogue (only with NEXT_PUBLIC_STUDIO_MODEL_CATALOG on);
// choices are kept through the existing adapter (lib/studio-model-choice.ts): the account through /api/model-choice/prefs (only with NEXT_PUBLIC_STUDIO_MODEL_CHOICE on), otherwise this device.
// The browser never calls Director or the router, and no URL is written here but Studio's own routes.
import { Component, useCallback, useEffect, useRef, useState, type ReactNode } from "react"
import { Sv2Dialog, Sv2Page, Sv2ComingSoon, useSv2Toast } from "../frame/primitives"
import { MODEL_CATALOG_ENDPOINT, MODEL_CATALOG_INTELLIGENCE_URL, type TestedState } from "@/lib/studio-model-catalog"
import {
  PREFS_VERSION_ON, USER_SCOPE, createAccountChoiceStore, createDeviceChoiceStore, createModelChoiceStore, modelChoiceDefaults, versionRequest,
  type ModelChoices, type ModelChoiceStore, type RouteFetch,
} from "@/lib/studio-model-choice"
import { P2_DEFAULT_CHOICE } from "@/lib/studio-intelligence-p2"
import { ICON_PATHS, JOBS, JOB_KEYS, LIST_READ_ON, M, MANAGED, REC, STATIC_TABLE, TEXT_JOBS, VOICE_SAMPLE, briefWith, costWith, makersWith, whenWords, type IconName, type JobKey, type ScreenState, type Table } from "./data"
import {
  LIST_CACHE_KEY, choicesFor, emptyOffered, emptyPassed, emptyStates, goneChoices, goneLive, picksFromChoices, readListFlow,
  type ListState, type PassedMap,
} from "./live"
import "./intelligence-v2.css"

/** NEXT_PUBLIC_STUDIO_MODEL_CATALOG (existing, exact "true", default off): the catalogue route exists only with it on; without it nothing is asked and the list is the first step (no model has passed). */
const CATALOGUE_ROUTE_ON = process.env.NEXT_PUBLIC_STUDIO_MODEL_CATALOG === "true"
/** NEXT_PUBLIC_STUDIO_MODEL_CHOICE (existing, exact "true", default off): the prefs route exists only with it on; without it choices are kept on this device. */
const ACCOUNT_ROUTE_ON = process.env.NEXT_PUBLIC_STUDIO_MODEL_CHOICE === "true"
const STUDIO_SILENT_PUBLISH_ENABLED = (() => {
  try {
    return process.env.NEXT_PUBLIC_STUDIO_SILENT_PUBLISH_ENABLED === "true"
  } catch {
    return false
  }
})()

type Pick = Partial<Record<JobKey, string>>
type SaveMode = "account" | "device"

/** Studio's own routes only (same origin): the browser never calls Director or the router, and never sends a user id. */
const routeFetch: RouteFetch = async (url, init) => {
  if (PREFS_VERSION_ON) init = versionRequest(init)
  const response = await fetch(url, { method: init.method, headers: init.headers, body: init.body, credentials: "same-origin", cache: "no-store" })
  let body: unknown = null
  try { body = await response.json() } catch { body = null }
  if (PREFS_VERSION_ON) return { status: response.status, body, etag: response.headers.get("x-prefs-version") ?? response.headers.get("etag") }
  return { status: response.status, body, etag: response.headers.get("etag") }
}
type ChoiceStore = ModelChoiceStore & { mode(): SaveMode | "pending"; reason(): "not-configured" | "unreachable" | null }
function makeStore(): ChoiceStore {
  const device = createDeviceChoiceStore({ storage: () => window.localStorage, legacyKey: null })
  if (!ACCOUNT_ROUTE_ON) return { ...device, mode: () => "device", reason: () => null }
  return createModelChoiceStore({ account: createAccountChoiceStore({ fetchJson: routeFetch }), device })
}
let sharedStore: ChoiceStore | null = null
const getStore = () => (sharedStore ??= makeStore())

/** The kept choices the list no longer opens, for the notice (none while the list is old). The live list names a model its maker retired; the design's table says only what the catalogue knows. */
function goneOf(choices: ModelChoices, next: ListState): { job: JobKey; name: string | null; maker: string | null }[] {
  if (next.old) return []
  if (next.source === "live") return goneLive(choices, next.offered, next.retired)
  return next.live ? goneChoices(choices, next.offered, next.catalogue).map(g => ({ job: g.job, name: g.name, maker: g.maker })) : []
}

function Icon({ n, z = 20 }: { n: IconName; z?: number }) {
  return <svg className="g" width={z} height={z} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICON_PATHS[n]} /></svg>
}

const FIXTURE_WHEN = { fresh: "today, 6:00 am", old: "yesterday, 6:00 pm" }

function fixtureList(fx: ScreenState): ListState {
  const passed = emptyPassed(), offered = emptyOffered()
  for (const j of JOB_KEYS) for (const k of JOBS[j].models) if (!M[k][5] && (JOBS[j].text || k === REC[j])) passed[j][k] = k
  const live = fx.live !== false
  return { phase: "ready", passed: live ? passed : emptyPassed(), offered, catalogue: null, live, old: Boolean(fx.old), when: fx.old ? FIXTURE_WHEN.old : FIXTURE_WHEN.fresh, table: STATIC_TABLE, source: "static", states: emptyStates(), retired: {} }
}

function useIsDark() {
  const [dark, setDark] = useState(false)
  useEffect(() => {
    const root = document.documentElement
    const read = () => setDark(root.classList.contains("dark"))
    read()
    const watch = new MutationObserver(read)
    watch.observe(root, { attributes: true, attributeFilter: ["class"] })
    return () => watch.disconnect()
  }, [])
  return dark
}

/** The design's "The page could not load" screen: shown for any error while this page draws. */
class Guard extends Component<{ children: ReactNode; failed?: boolean }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    if (this.state.failed || this.props.failed) return <div className="iv2"><LoadFailed onRetry={() => this.setState({ failed: false })} /></div>
    return this.props.children
  }
}
function LoadFailed({ onRetry }: { onRetry: () => void }) {
  return <div className="mid"><span className="ico"><Icon n="warn" z={24} /></span><h3>This page could not be loaded</h3><p className="mu">Your decks are not affected. Deckster keeps using the models you had.</p><button type="button" className="b p" onClick={onRetry}><Icon n="re" z={17} />Try again</button></div>
}

/** `fixture` is for the picture harness and the checks only: it forces a state the design shows, reads no service and keeps nothing. The page passes none. */
export function IntelligenceSv2({ fixture, dark: forceDark }: { fixture?: ScreenState; dark?: boolean } = {}) {
  const fx = fixture
  const detectedDark = useIsDark()
  const { say, node: toast } = useSv2Toast()
  const [job, setJob] = useState<JobKey>(fx?.job ?? "plan")
  const [look, setLook] = useState<string | null>(fx?.look ?? null)
  const [menu, setMenu] = useState<JobKey | null>(fx?.menu ?? null)
  const [more, setMore] = useState(Boolean(fx?.more))
  const [dlg, setDlg] = useState(fx?.dlg === "all")
  const [q, setQ] = useState(fx?.q ?? "all")
  const [play, setPlay] = useState("")
  const [pick, setPick] = useState<Pick>(fx?.pick ?? {})
  const [saveFailed, setSaveFailed] = useState(Boolean(fx?.err))
  const [busy, setBusy] = useState(false)
  const [mode, setMode] = useState<SaveMode | "pending">(fx ? "account" : "pending")
  const [list, setList] = useState<ListState>(() => (fx ? fixtureList(fx) : { phase: "loading", passed: emptyPassed(), offered: emptyOffered(), catalogue: null, live: false, old: false, when: null, table: STATIC_TABLE, source: "static", states: emptyStates(), retired: {} }))
  const [gone, setGone] = useState<{ job: JobKey; name: string | null; maker: string | null }[]>(() => (fx?.gone ? [{ job: "write", name: "GPT-6 Luna", maker: "OpenAI" }] : []))
  const raw = useRef<ModelChoices>(modelChoiceDefaults())
  const passedRef = useRef<PassedMap>(list.passed)
  passedRef.current = list.passed
  const audio = useRef<HTMLAudioElement | null>(null)
  const dark = forceDark ?? detectedDark

  // The model catalogue (certified = "Passed") and the kept choices, read once through Studio's own routes. Nothing is read in a fixture.
  // The comparison list is asked for first (live.ts, readListFlow): only an answer that carries it draws the live list; any other answer is read exactly as the plain catalogue always was.
  const readList = useCallback((): Promise<{ outcome: "ready" | "stale" | "failed" | "off"; next: ListState }> => readListFlow({
    routeOn: CATALOGUE_ROUTE_ON,
    urls: { plain: MODEL_CATALOG_ENDPOINT, intelligence: MODEL_CATALOG_INTELLIGENCE_URL },
    ask: async url => {
      const response = await fetch(url, { credentials: "same-origin", cache: "no-store" })
      let body: unknown = null
      try { body = await response.json() } catch { body = null }
      return { status: response.status, body }
    },
    now: () => Date.now(),
    keep: { read: () => { try { return window.localStorage.getItem(LIST_CACHE_KEY) } catch { return null } }, write: text => { try { window.localStorage.setItem(LIST_CACHE_KEY, text) } catch { /* the last good read is a convenience only */ } } },
  }), [])

  useEffect(() => {
    if (fx) return
    let alive = true
    ;(async () => {
      const store = getStore()
      const [read, choices] = await Promise.all([
        readList(),
        store.loadChoices(USER_SCOPE).then(loaded => loaded.choices, () => modelChoiceDefaults()),
      ])
      if (!alive) return
      raw.current = choices
      setMode(store.mode())
      setList(read.next)
      setPick(read.next.live ? picksFromChoices(choices, read.next.passed) : {})
      setLook(null)
      setGone(goneOf(choices, read.next))
    })()
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on mount
  }, [])

  useEffect(() => () => { audio.current?.pause() }, [])

  // A menu closes on Escape and on a press outside it.
  useEffect(() => {
    if (!menu) return
    const outside = (e: PointerEvent) => { if (!(e.target instanceof Element) || !e.target.closest(".iv2-dd")) setMenu(null) }
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setMenu(null) }
    document.addEventListener("pointerdown", outside)
    document.addEventListener("keydown", esc)
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", esc) }
  }, [menu])

  const { live, passed } = list
  const T = list.table
  const cost = (k: string, b: string) => costWith(T.M, k, b)
  const brief = (k: string, b: string) => briefWith(T.M, k, b)
  const makers = (l: readonly string[]) => makersWith(T.M, l)
  /** Not being tested at all (the live list says "not yet" or "failed"): the control says "Not open yet", never "Being tested". */
  const closedTo = (j: JobKey, k: string) => stateOf(j, k) === "not_yet" || stateOf(j, k) === "failed"
  /** Where a model's testing stands for a task: only the live list knows (the design's table has no such state). */
  const stateOf = (j: JobKey, k: string): TestedState | undefined => (list.source === "live" ? list.states[j][k] : undefined)
  const loading = list.phase === "loading" || mode === "pending"
  const cur = (j: JobKey) => pick[j] || T.rec[j]
  /** Being tested: not open. A model is open only when the catalogue has certified it for that task (imagery and voices: only the starting point, and never a choice). */
  const test = (j: JobKey, k: string) => !live || !(k in passed[j] || (!JOBS[j].text && k === T.rec[j]))
  const count = Object.keys(pick).length

  /** Keeps `next` for the touched tasks; true when it was kept. Nothing on the page changes unless it was. */
  async function persist(next: Pick, touched: readonly JobKey[]): Promise<boolean> {
    if (fx) return !fx.err
    const store = getStore()
    const wanted = choicesFor(raw.current, next, passedRef.current, touched, P2_DEFAULT_CHOICE)
    try {
      const result = await store.saveChoices(USER_SCOPE, wanted)
      setMode(store.mode())
      if (result.conflict) { raw.current = result.conflict; setPick(picksFromChoices(result.conflict, passedRef.current)); return false }
      if (result.refused || (PREFS_VERSION_ON && (result as { unconfirmed?: boolean }).unconfirmed)) return false
      raw.current = wanted
      return true
    } catch { return false }
  }
  const saved = (account: string, device: string) => (mode === "device" ? device : account)

  function openJob(j: JobKey) { setJob(j); setLook(null); setMenu(null) }
  function openMenu(j: JobKey) { setMenu(menu === j ? null : j); setLook(job === j ? look : null); setJob(j) }

  const target = (j: JobKey): string => {
    const a = cur(j)
    const l = look && T.models[j].includes(look) && look !== a ? look : null
    return l ?? T.models[j].find(k => k !== a && !test(j, k)) ?? T.models[j].find(k => k !== a) ?? a
  }

  async function use() {
    const c = target(job), j = job
    if (busy || !JOBS[j].text || test(j, c)) return
    const before = pick
    const next: Pick = { ...pick, [j]: c }
    if (c === T.rec[j]) delete next[j]
    setBusy(true)
    const ok = await persist(next, [j])
    setBusy(false)
    if (!ok) { setSaveFailed(true); return }
    setSaveFailed(false)
    setPick(next)
    setLook(null)
    say(saved(`New decks use ${T.M[c][0]} for ${JOBS[j].label}`, `${T.M[c][0]} is kept on this device for ${JOBS[j].label}`), () => { void restore(before, [j]) })
  }
  async function restore(before: Pick, touched: readonly JobKey[]) {
    const ok = await persist(before, touched)
    if (ok) setPick(before)
    else setSaveFailed(true)
  }
  async function reset() {
    if (busy) return
    const before = pick
    setBusy(true)
    const ok = await persist({}, TEXT_JOBS)
    setBusy(false)
    if (!ok) { setSaveFailed(true); return }
    setSaveFailed(false)
    setPick({})
    say("Following our recommendations", () => { void restore(before, TEXT_JOBS) })
  }
  async function refresh() {
    const read = await readList()
    setList(read.next)
    setLook(null)
    setPick(read.next.live ? picksFromChoices(raw.current, read.next.passed) : {})
    if (read.outcome === "ready") say("The list is up to date")
  }
  function hear(k: string) {
    if (STUDIO_SILENT_PUBLISH_ENABLED) return
    audio.current?.pause()
    if (play === k) { setPlay(""); return }
    setPlay(k)
    if (fx) { window.setTimeout(() => setPlay(p => (p === k ? "" : p)), 2600); return }
    const clip = new Audio(`/api/narration/voice/sample/${VOICE_SAMPLE[k]}`)
    audio.current = clip
    const stopped = (failed: boolean) => { setPlay(p => (p === k ? "" : p)); if (failed) say("The sample could not be played right now") }
    clip.addEventListener("ended", () => stopped(false))
    clip.addEventListener("error", () => stopped(true))
    void clip.play().catch(() => stopped(true))
  }

  const listLine = list.when ? `List updated ${list.when}.` : `List from ${LIST_READ_ON}.`
  const oldWords = list.old ? (list.when ? `You see the one from ${list.when}.` : `You see the one from ${LIST_READ_ON}.`) : ""

  function renderMenu(j: JobKey) {
    const c = cur(j), models = T.models[j], makerList = makers(models)
    return <div className={`mn2 c${makerList.length}`} role="listbox" aria-label={`Models for ${JOBS[j].label}`}>
      {JOBS[j].text ? <p className="mu sm mnh">Cost beside our recommended model</p> : null}
      {makerList.map(m => <div className="mg" key={m}><h5>{m}</h5>{models.filter(k => T.M[k][1] === m).map(k => <button type="button" role="option" aria-selected={k === c} key={k} className={k === (look || c) ? "on" : ""} onClick={() => { setLook(k); setMenu(null) }}>
        <span><b>{T.M[k][0]}</b><span className="mu sm">{k === T.rec[j] ? "Recommended" : JOBS[j].text ? brief(k, T.rec[j]) : test(j, k) ? "Being tested" : cost(k, T.rec[j])}{k === c ? ", in use" : JOBS[j].text && test(j, k) && !closedTo(j, k) ? ", testing" : ""}</span></span>
      </button>)}</div>)}
    </div>
  }

  function renderSide(j: JobKey) {
    const a = cur(j), c = target(j), t = test(j, c), models = T.models[j], text = JOBS[j].text
    const row = (name: string, f: (k: string) => string) => <tr><th scope="row">{name}</th><td>{f(a)}</td><td>{f(c)}</td></tr>
    return <aside className="cmp" aria-label="Model comparison"><p className="ey">Model comparison</p><h3>{JOBS[j].label}</h3><p className="mu sm">{JOBS[j].about}</p>
      <div className="curb"><span className="mu sm">Your current choice</span><b>{T.M[a][0]}</b><span className="mu sm">{T.M[a][1]}, {pick[j] ? "chosen by you" : "recommended"}</span></div>
      <label className="fld"><span>Compare with</span><select className="sel" value={c} onChange={e => setLook(e.target.value)}>
        {makers(models).map(m => <optgroup key={m} label={m}>{models.filter(k => k !== a && T.M[k][1] === m).map(k => <option key={k} value={k}>{T.M[k][0]}</option>)}</optgroup>)}
      </select></label>
      {!STUDIO_SILENT_PUBLISH_ENABLED && j === "speak" ? <button type="button" className="b wd" onClick={() => hear(c)}><Icon n={play === c ? "pause" : "play"} z={17} />{play === c ? "Playing" : "Hear it"}</button> : null}
      {t
        ? <><button type="button" className="b wd" disabled>{live && !closedTo(j, c) ? "Being tested" : "Not open yet"}</button><p className="mu sm" style={{ marginTop: 8 }}>{live && !closedTo(j, c) ? (text ? "You can use it as soon as it passes on real decks." : "Pictures and voices open after the three text jobs.") : "Choosing opens when the tests are done."}</p></>
        : <button type="button" className="b p wd" disabled={busy || !text} onClick={() => void use()}>Use {T.M[c][0]}</button>}
      <table className="ct"><thead><tr><th></th><th scope="col">Current</th><th scope="col">Compare</th></tr></thead><tbody>
        {row("Maker", k => T.M[k][1])}
        {row(text ? "Size" : "What it is", k => T.M[k][4])}
        {j === "speak" ? null : row("Came out", k => T.M[k][2])}
        {row("Cost", k => (k === T.rec[j] && T.M[k][3] ? "Our starting point" : cost(k, T.rec[j])))}
        {row("Tested by Deckster", k => (test(j, k) ? "Not yet" : "Passed"))}
      </tbody></table>
    </aside>
  }

  const allList = q === "all" ? T.tx : T.tx.filter(k => T.M[k][1] === q)
  // Passed for the "All models" list: certified for every one of the three text tasks.
  const passedEverywhere = (k: string) => live && TEXT_JOBS.every(j => k in passed[j])

  const body = <div className="iv2">
    <div className="ih"><div><h2>Intelligence</h2><p className="mu">Choose the model behind each part of your story.</p></div>
      {count ? <span className="pill">{count === 1 ? "1 choice" : `${count} choices`} of yours <button type="button" className="lk" onClick={() => void reset()}>Follow recommendations</button></span> : <span className="pill"><i />Following recommendations</span>}
    </div>
    {list.old ? <div className="msg" role="status"><Icon n="warn" z={20} /><span>The list could not be refreshed. {oldWords}</span><button type="button" className="lk" onClick={() => void refresh()}>Try again</button></div> : null}
    {gone.map(g => <div className="msg" role="status" key={g.job}><Icon n="warn" z={20} /><span>{g.name && g.maker ? `${g.maker} has retired ${g.name}.` : "A model you chose is no longer open."} {JOBS[g.job].label} follows our recommendation again.</span><button type="button" className="lk" onClick={() => setGone(all => all.filter(x => x.job !== g.job))}>Fine</button></div>)}
    {saveFailed ? <div className="msg e" role="alert"><Icon n="warn" z={20} /><span>Your choice could not be saved. Nothing has changed.</span><button type="button" className="lk" onClick={() => void use()}>Try again</button></div> : null}
    <p className="ln"><Icon n="ok" z={17} />{loading ? "Loading the model list…" : live ? (mode === "device" ? "Your choices are kept on this device. They do not change which models Deckster uses." : "Your choices are used for every new deck. Finished decks do not change.") : "Deckster picks the model for every job today. The list is the real one; choosing opens when the tests are done."}</p>
    <div className="side2"><div>
      <div className="ls nov"><p className="ey hd5">Five tasks, five choices</p>
        {JOB_KEYS.map(j => <div className={`tk${job === j ? " on" : ""}`} key={j}>
          <button type="button" className="tkn" aria-pressed={job === j} onClick={() => openJob(j)}><span className="ico s"><Icon n={JOBS[j].icon} z={18} /></span><span><b>{JOBS[j].label}</b><span className="mu sm">{JOBS[j].blurb}</span></span></button>
          <div className="dd iv2-dd"><button type="button" className="ddb" aria-expanded={menu === j} aria-haspopup="listbox" aria-label={`Change the model for ${JOBS[j].label}`} onClick={() => openMenu(j)}><span><b>{T.M[cur(j)][0]}</b><span className="mu sm">{T.M[cur(j)][1]}, {pick[j] ? "your choice" : "recommended"}</span></span><Icon n="ch" z={18} /></button>{menu === j ? renderMenu(j) : null}</div>
        </div>)}
      </div>
      <div className="ls mg2"><button type="button" className="mgb" aria-expanded={more} onClick={() => setMore(!more)}><Icon n="lock" z={18} /><b>Managed by Deckster</b><span className="mu sm">4 supporting tasks</span><Icon n="ch" z={18} /></button>
        {more ? <div className="mgl">{MANAGED.map(r => <div key={r[0]}><b>{r[0]}</b><span className="mu sm">{r[1]}</span></div>)}</div> : null}
      </div>
      <div className="foot"><Icon n="re" z={17} />{list.old ? `List from ${list.when ?? LIST_READ_ON}.` : listLine} <button type="button" className="lk" onClick={() => setDlg(true)}>See all models</button></div>
      {list.source === "live" ? null : <div className="foot"><Sv2ComingSoon what="The daily list: new models, dates and costs appear once the model service sends them" note={`until then the names, dates and costs are those read on ${LIST_READ_ON}`} /></div>}
    </div>
    {renderSide(job)}</div>
  </div>

  return <Sv2Page section="intelligence" dark={dark}>
    <Guard failed={Boolean(fx?.fail)}>{body}</Guard>
    {dlg ? <Sv2Dialog title="All text models" onClose={() => setDlg(false)} footer={<button type="button" className="b p" onClick={() => setDlg(false)}>Close</button>} wide>
      <div className="chips" style={{ marginBottom: 14 }}>{["all", "Google", "OpenAI", "Anthropic"].map(m => <button type="button" key={m} aria-pressed={q === m} onClick={() => setQ(m)}>{m === "all" ? "All makers" : m}</button>)}</div>
      <table className="ct al"><thead><tr><th scope="col">Model</th><th scope="col">Came out</th><th scope="col">Cost</th><th scope="col">Tested</th></tr></thead><tbody>
        {allList.map(k => <tr key={k}><td><b>{T.M[k][0]}</b><span className="mu sm">{T.M[k][1]}</span></td><td>{T.M[k][2]}</td><td>{k === T.rec.plan ? "Our starting point" : cost(k, T.rec.plan)}</td><td>{passedEverywhere(k) ? <span className="st">Passed</span> : <span className="st wait">Not yet</span>}</td></tr>)}
      </tbody></table>
      <p className="mu sm" style={{ marginTop: 14 }}>The list comes from the service that runs the models, every morning. A new model appears here on its first day, and opens when it has passed our tests.</p>
    </Sv2Dialog> : null}
    {toast}
  </Sv2Page>
}
