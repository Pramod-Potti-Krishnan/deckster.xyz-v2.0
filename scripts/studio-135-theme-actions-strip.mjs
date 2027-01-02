// Piece 135 (E07-12 / E07-14, NEXT_PUBLIC_STUDIO_THEME_ACTIONS_V1_ENABLED) test-only comparison helper:
// reverses ONLY the exact Piece 135 hunks in components/studio-sections-v2/themes/app.tsx in memory
// so historical base-commit pins (scripts/test-studio-headings-v2.mjs) keep exact byte-for-byte
// enforcement on every non-135 line of themes/app.tsx without weakening HELD checks.
//
// Rules:
//   - Pairs are stored verbatim here so CI needs no extra Git refs.
//   - Every hunk must match EXACTLY once when Piece 135 is present; partial or duplicated matches throw RED.
//   - Already-peeled or baseline files (0 matches AND 0 distinctive signatures) pass through untouched.
//   - Non-135 files pass through untouched.
import assert from 'node:assert/strict'

export const THEME_ACTIONS_135_APP = 'components/studio-sections-v2/themes/app.tsx'
export const THEME_ACTIONS_135_SCOPE_FILES = [
  'components/studio-sections-v2/themes/app.tsx',
  'components/studio-sections-v2/themes/screen.tsx',
  'components/studio-sections-v2/themes/dialogs.tsx',
  'scripts/studio-135-theme-actions-strip.mjs',
  'scripts/test-studio-headings-v2.mjs',
  'scripts/test-studio-sv2-themes.mjs',
]

const SIGS = ['STUDIO_THEME_ACTIONS_V1_ENABLED', 'deletingIdsRef', 'retryDelete', 'activeDeleteErrors']

/** [after (Piece 135), before (Studio 3 e3b918cf / 135f9f94), label] for themes/app.tsx. */
export const THEME_ACTIONS_135_PAIRS = {
  [THEME_ACTIONS_135_APP]: [
    [
      "const THEME_DARK_MODE = themeDarkModeEnabled(process.env.NEXT_PUBLIC_THEME_DARK_MODE_ENABLED)\nconst STUDIO_THEME_ACTIONS_V1_ENABLED = process.env.NEXT_PUBLIC_STUDIO_THEME_ACTIONS_V1_ENABLED === 'true'\n",
      "const THEME_DARK_MODE = themeDarkModeEnabled(process.env.NEXT_PUBLIC_THEME_DARK_MODE_ENABLED)\n",
      'app:flag-const',
    ],
    [
      [
        '  dark?: boolean',
        '  /** Signed-in account id used to guard late theme actions against user switches. */',
        '  owner?: string',
        '  /** Pictures and tests only: what to start with, with no read. */',
        '  fixture?: Sv2ThemesFixture',
        '}',
        '',
        "const base = (): Sv2State => ({ view: 'themes', q: '', filt: 'All', id: '', kind: 'title', form: 'light', part: '', d: null, step: 1, err: '', dlg: '' })",
        '',
        'export function Sv2ThemesApp({ api, kit, features, openInStudio, dark, owner, fixture }: Sv2ThemesProps) {',
        '  const [st, setSt] = useState<Sv2State>(() => ({ ...base(), ...fixture?.state }))',
        '  const [saved, setSaved] = useState<SavedThemeProfile[] | null>(fixture ? fixture.saved : null)',
        '  const [brands, setBrands] = useState<Record<string, BrandRecord | null>>(fixture?.brands || {})',
        '  const [hidden, setHidden] = useState<string[]>([])',
        '  const [deleting, setDeleting] = useState<{ id: string; name: string }[]>([])',
        '  const [deleteErrors, setDeleteErrors] = useState<{ id: string; name: string; text: string }[]>([])',
        '  const [busy, setBusy] = useState(false)',
        "  const [loadNote, setLoadNote] = useState('')",
        '  const toast = useSv2Toast()',
        '  const mounted = useRef(true)',
        '  const savedRef = useRef(saved)',
        '  savedRef.current = saved',
        '  const apiRef = useRef(api)',
        '  apiRef.current = api',
        '  const ownerRef = useRef(owner)',
        '  ownerRef.current = owner',
        '  const sessionEpochRef = useRef(0)',
        '  const deletingIdsRef = useRef<Set<string>>(new Set())',
        '  const pending = useRef<{ id: string; name: string; timer: ReturnType<typeof setTimeout> } | null>(null)',
        '',
      ].join('\n'),
      [
        '  dark?: boolean',
        '  /** Pictures and tests only: what to start with, with no read. */',
        '  fixture?: Sv2ThemesFixture',
        '}',
        '',
        "const base = (): Sv2State => ({ view: 'themes', q: '', filt: 'All', id: '', kind: 'title', form: 'light', part: '', d: null, step: 1, err: '', dlg: '' })",
        '',
        'export function Sv2ThemesApp({ api, kit, features, openInStudio, dark, fixture }: Sv2ThemesProps) {',
        '  const [st, setSt] = useState<Sv2State>(() => ({ ...base(), ...fixture?.state }))',
        '  const [saved, setSaved] = useState<SavedThemeProfile[] | null>(fixture ? fixture.saved : null)',
        '  const [brands, setBrands] = useState<Record<string, BrandRecord | null>>(fixture?.brands || {})',
        '  const [hidden, setHidden] = useState<string[]>([])',
        '  const [busy, setBusy] = useState(false)',
        "  const [loadNote, setLoadNote] = useState('')",
        '  const toast = useSv2Toast()',
        '  const mounted = useRef(true)',
        '  const savedRef = useRef(saved)',
        '  savedRef.current = saved',
        '  const pending = useRef<{ id: string; name: string; timer: ReturnType<typeof setTimeout> } | null>(null)',
        '',
      ].join('\n'),
      'app:props-and-state',
    ],
    [
      [
        '  useEffect(() => { mounted.current = true; return () => { mounted.current = false; if (pending.current) clearTimeout(pending.current.timer) } }, [])',
        '  useEffect(() => {',
        '    if (!STUDIO_THEME_ACTIONS_V1_ENABLED) return',
        '    sessionEpochRef.current += 1',
        '    deletingIdsRef.current.clear()',
        '    setDeleting([])',
        '    setDeleteErrors([])',
        '    return () => {',
        '      sessionEpochRef.current += 1',
        '      deletingIdsRef.current.clear()',
        '    }',
        '  }, [owner])',
        '',
      ].join('\n'),
      '  useEffect(() => { mounted.current = true; return () => { mounted.current = false; if (pending.current) clearTimeout(pending.current.timer) } }, [])\n',
      'app:owner-epoch-effect',
    ],
    [
      [
        '  const commitDelete = async (id: string, name: string) => {',
        '    if (STUDIO_THEME_ACTIONS_V1_ENABLED) {',
        '      if (deletingIdsRef.current.has(id)) return',
        '      const requestCanStart = apiRef.current.canStart',
        '      const requestRemove = apiRef.current.remove',
        '      const requestOwner = ownerRef.current',
        '      const requestEpoch = sessionEpochRef.current',
        "      if (!requestCanStart() || typeof requestRemove !== 'function') {",
        "        setDeleteErrors(cur => [...cur.filter(x => x.id !== id), { id, name, text: deleteFailedText('theme', name) }])",
        '        return',
        '      }',
        '      deletingIdsRef.current.add(id)',
        '      setDeleting(cur => (cur.some(x => x.id === id) ? cur : [...cur, { id, name }]))',
        '      setDeleteErrors(cur => (cur.some(x => x.id === id) ? cur.filter(x => x.id !== id) : cur))',
        '      let ok = false',
        '      try { ok = (await requestRemove(id)) === true } catch { ok = false }',
        '      if (!mounted.current || sessionEpochRef.current !== requestEpoch || ownerRef.current !== requestOwner) return',
        '      deletingIdsRef.current.delete(id)',
        '      setDeleting(cur => cur.filter(x => x.id !== id))',
        "      if (ok !== true) { setDeleteErrors(cur => [...cur.filter(x => x.id !== id), { id, name, text: deleteFailedText('theme', name) }]); return }",
        '      setDeleteErrors(cur => (cur.some(x => x.id === id) ? cur.filter(x => x.id !== id) : cur))',
        '      setSaved(cur => (cur || []).filter(p => p.id !== id))',
        "      setSt(s => (s.view === 'theme' && s.id === id ? { ...s, view: 'themes', dlg: '', part: '' } : s))",
        "      toast.say('Deleted')",
        '      return',
        '    }',
        '    if (pending.current?.id === id) pending.current = null',
        '    const ok = api.canStart() ? await api.remove(id).catch(() => false) : false',
        '    if (!mounted.current) return',
        "    if (ok !== true) { setHidden(h => h.filter(x => x !== id)); toast.say(deleteFailedText('theme', name)); return }",
        '    setSaved(cur => (cur || []).filter(p => p.id !== id)); setHidden(h => h.filter(x => x !== id))',
        '  }',
        '  const retryDelete = (id: string, name: string) => {',
        '    if (!STUDIO_THEME_ACTIONS_V1_ENABLED) return',
        '    if (!savedRef.current?.some(p => p.id === id)) { setDeleteErrors(cur => (cur.some(x => x.id === id) ? cur.filter(x => x.id !== id) : cur)); return }',
        '    void commitDelete(id, name)',
        '  }',
        '  const askDelete = () => {',
        '    if (!open?.savedId) return',
        '    if (STUDIO_THEME_ACTIONS_V1_ENABLED) {',
        '      const id = open.savedId, name = open.name',
        '      if (deletingIdsRef.current.has(id)) return',
        "      set({ view: 'themes', dlg: '', part: '' })",
        '      void commitDelete(id, name)',
        '      return',
        '    }',
        '',
      ].join('\n'),
      [
        '  const commitDelete = async (id: string, name: string) => {',
        '    if (pending.current?.id === id) pending.current = null',
        '    const ok = api.canStart() ? await api.remove(id).catch(() => false) : false',
        '    if (!mounted.current) return',
        "    if (ok !== true) { setHidden(h => h.filter(x => x !== id)); toast.say(deleteFailedText('theme', name)); return }",
        '    setSaved(cur => (cur || []).filter(p => p.id !== id)); setHidden(h => h.filter(x => x !== id))',
        '  }',
        '  const askDelete = () => {',
        '    if (!open?.savedId) return',
        '',
      ].join('\n'),
      'app:delete-handlers',
    ],
    [
      [
        "  const tabs = [{ id: 'themes' as const, label: 'Library' }, { id: 'create' as const, label: 'Make a theme' }]",
        "  const tabNow = st.view === 'create' ? 'create' : 'themes'",
        '  const deletingIdSet = STUDIO_THEME_ACTIONS_V1_ENABLED && deleting.length ? new Set(deleting.map(x => x.id)) : null',
        "  const libraryMine = deletingIdSet ? mine.map(t => (t.savedId && deletingIdSet.has(t.savedId) ? { ...t, desc: 'Deleting…' } : t)) : mine",
        '  const openDeleting = Boolean(deletingIdSet && open?.savedId && deletingIdSet.has(open.savedId))',
        '  const activeDeleteErrors = STUDIO_THEME_ACTIONS_V1_ENABLED && deleteErrors.length ? deleteErrors.filter(err => (saved || []).some(p => p.id === err.id)) : []',
        '  const deleteNotices: ReactNode = STUDIO_THEME_ACTIONS_V1_ENABLED && (deleting.length || activeDeleteErrors.length) ? <>',
        '    {deleting.map(item => <div key={item.id} className="msg" role="status"><Ic n="warn" /><span>Deleting “{item.name}”…</span></div>)}',
        '    {activeDeleteErrors.map(err => <div key={err.id} className="msg e" role="alert"><Ic n="warn" /><span>{err.text}</span><button type="button" className="lk" onClick={() => { retryDelete(err.id, err.name) }}>Retry</button></div>)}',
        '  </> : null',
        '',
        '  let page: ReactNode',
        "  if (st.view === 'fail') {",
        `    page = <div className="mid"><span className="ico"><Ic n="warn" z={24} /></span><h3>Your themes could not be loaded</h3><p className="mu">Nothing is lost. Your saved themes are safe, and decks you have built do not change.</p><button type="button" className="b p" onClick={() => { set({ view: 'themes' }); void load() }}><Ic n="re" z={17} />Try again</button></div>`,
        '  } else if (saved === null) {',
        '    page = <div className="mid" role="status"><p className="mu">Loading your themes…</p></div>',
        "  } else if (st.view === 'create' && st.d) {",
        '    page = <Create d={st.d} mine={mine} step={st.step} kind={st.kind} form={st.form} err={st.err} features={features} busy={busy}',
        `      onStep={goStep} onField={field} onFrom={pickFrom} onReset={resetColours} onKind={k => set({ kind: k })} onForm={f => set({ form: f })} onBig={() => set({ dlg: 'big' })}`,
        `      onLeave={() => set({ dlg: 'leave' })} onSave={() => { void saveDraft() }} onTake={() => set({ dlg: 'logo' })} />`,
        "  } else if (st.view === 'theme' && open) {",
        '    const detailNode = <Detail t={open} def={open.savedId === def && Boolean(def)} kind={st.kind} form={st.form} part={st.part} busy={busy || openDeleting}',
        "      footNote={open.own && !features.brandKit ? 'Not shown here yet' : undefined}",
        "      onBack={() => leaveTab('themes')} onUse={() => set({ dlg: 'use' })}",
        "      onCopy={() => startDraft({ ...freshDraft(open.id, mine), name: '' }, 2, 'text')}",
        "      onDef={() => { void setDefault(open) }} onUndef={() => { void clearDefault(open) }} onMore={() => set({ dlg: 'more' })}",
        "      onKind={k => set({ kind: k, part: '' })} onForm={f => set({ form: f })} onPart={p => choosePart(p, open)} onBig={() => set({ dlg: 'big' })} />",
        '    page = deleteNotices ? <>{deleteNotices}{detailNode}</> : detailNode',
        '  } else {',
        '    page = STUDIO_THEME_ACTIONS_V1_ENABLED',
        '      ? <>{loadNote ? <div className="msg e" role="alert"><Ic n="warn" /><span>{loadNote}</span><button type="button" className="lk" onClick={() => { void load() }}>Try again</button></div> : null}',
        '        {deleteNotices}',
        '        <Library mine={libraryMine} def={def} q={st.q} filt={st.filt as Filter} onQ={q => set({ q })} onFilt={f => set({ filt: f })}',
        "          onOpen={id => set({ view: 'theme', id, kind: 'title', part: '', form: 'light' })} onMake={makeTheme} onClear={() => set({ q: '', filt: 'All' })} /></>",
        '      : <>{loadNote ? <div className="msg e" role="alert"><Ic n="warn" /><span>{loadNote}</span><button type="button" className="lk" onClick={() => { void load() }}>Try again</button></div> : null}',
        '        <Library mine={mine} def={def} q={st.q} filt={st.filt as Filter} onQ={q => set({ q })} onFilt={f => set({ filt: f })}',
        "          onOpen={id => set({ view: 'theme', id, kind: 'title', part: '', form: 'light' })} onMake={makeTheme} onClear={() => set({ q: '', filt: 'All' })} /></>",
        '  }',
        '',
        '  // ---- dialogs',
        '  let dialog: ReactNode = null',
        "  if (st.dlg === 'big' && bigTheme) dialog = <BigDialog t={bigTheme} kind={st.kind} form={st.form} onTurn={turn} onClose={close} />",
        "  else if (st.dlg === 'use' && open) dialog = <UseDialog t={open} onClose={close} onNew={() => { close(); openInStudio(STUDIO_THEME_ACTIONS_V1_ENABLED ? (open.own ? open.savedId : undefined) : open.savedId) }} />",
        "  else if (st.dlg === 'more' && open) dialog = STUDIO_THEME_ACTIONS_V1_ENABLED",
        "    ? <MoreDialog t={open} onClose={close} deleting={openDeleting} onCopy={() => startDraft({ ...freshDraft(open.id, mine), name: '' }, 2, 'text')} onRename={() => set({ dlg: 'ren', rn: open.name, rnErr: undefined })} onDelete={() => set({ dlg: 'rm' })} />",
        "    : <MoreDialog t={open} onClose={close} onRename={() => set({ dlg: 'ren', rn: open.name, rnErr: undefined })} onDelete={() => set({ dlg: 'rm' })} />",
        "  else if (st.dlg === 'ren') dialog = <RenameDialog value={st.rn ?? ''} error={st.rnErr} busy={busy} onChange={v => set({ rn: v, rnErr: undefined })} onSave={() => { void doRename() }} onClose={close} />",
        "  else if (st.dlg === 'rm' && open) dialog = STUDIO_THEME_ACTIONS_V1_ENABLED",
        '    ? <DeleteDialog t={open} isDefault={open.savedId === def && Boolean(def)} deleting={openDeleting} onKeep={close} onClose={close} onDelete={askDelete} />',
        '    : <DeleteDialog t={open} isDefault={open.savedId === def && Boolean(def)} onKeep={close} onClose={close} onDelete={askDelete} />',
        '',
      ].join('\n'),
      [
        "  const tabs = [{ id: 'themes' as const, label: 'Library' }, { id: 'create' as const, label: 'Make a theme' }]",
        "  const tabNow = st.view === 'create' ? 'create' : 'themes'",
        '',
        '  let page: ReactNode',
        "  if (st.view === 'fail') {",
        `    page = <div className="mid"><span className="ico"><Ic n="warn" z={24} /></span><h3>Your themes could not be loaded</h3><p className="mu">Nothing is lost. Your saved themes are safe, and decks you have built do not change.</p><button type="button" className="b p" onClick={() => { set({ view: 'themes' }); void load() }}><Ic n="re" z={17} />Try again</button></div>`,
        '  } else if (saved === null) {',
        '    page = <div className="mid" role="status"><p className="mu">Loading your themes…</p></div>',
        "  } else if (st.view === 'create' && st.d) {",
        '    page = <Create d={st.d} mine={mine} step={st.step} kind={st.kind} form={st.form} err={st.err} features={features} busy={busy}',
        `      onStep={goStep} onField={field} onFrom={pickFrom} onReset={resetColours} onKind={k => set({ kind: k })} onForm={f => set({ form: f })} onBig={() => set({ dlg: 'big' })}`,
        `      onLeave={() => set({ dlg: 'leave' })} onSave={() => { void saveDraft() }} onTake={() => set({ dlg: 'logo' })} />`,
        "  } else if (st.view === 'theme' && open) {",
        '    page = <Detail t={open} def={open.savedId === def && Boolean(def)} kind={st.kind} form={st.form} part={st.part} busy={busy}',
        "      footNote={open.own && !features.brandKit ? 'Not shown here yet' : undefined}",
        "      onBack={() => leaveTab('themes')} onUse={() => set({ dlg: 'use' })}",
        "      onCopy={() => startDraft({ ...freshDraft(open.id, mine), name: '' }, 2, 'text')}",
        "      onDef={() => { void setDefault(open) }} onUndef={() => { void clearDefault(open) }} onMore={() => set({ dlg: 'more' })}",
        "      onKind={k => set({ kind: k, part: '' })} onForm={f => set({ form: f })} onPart={p => choosePart(p, open)} onBig={() => set({ dlg: 'big' })} />",
        '  } else {',
        '    page = <>{loadNote ? <div className="msg e" role="alert"><Ic n="warn" /><span>{loadNote}</span><button type="button" className="lk" onClick={() => { void load() }}>Try again</button></div> : null}',
        '      <Library mine={mine} def={def} q={st.q} filt={st.filt as Filter} onQ={q => set({ q })} onFilt={f => set({ filt: f })}',
        "        onOpen={id => set({ view: 'theme', id, kind: 'title', part: '', form: 'light' })} onMake={makeTheme} onClear={() => set({ q: '', filt: 'All' })} /></>",
        '  }',
        '',
        '  // ---- dialogs',
        '  let dialog: ReactNode = null',
        "  if (st.dlg === 'big' && bigTheme) dialog = <BigDialog t={bigTheme} kind={st.kind} form={st.form} onTurn={turn} onClose={close} />",
        "  else if (st.dlg === 'use' && open) dialog = <UseDialog t={open} onClose={close} onNew={() => { close(); openInStudio(open.savedId) }} />",
        "  else if (st.dlg === 'more' && open) dialog = <MoreDialog t={open} onClose={close} onRename={() => set({ dlg: 'ren', rn: open.name, rnErr: undefined })} onDelete={() => set({ dlg: 'rm' })} />",
        "  else if (st.dlg === 'ren') dialog = <RenameDialog value={st.rn ?? ''} error={st.rnErr} busy={busy} onChange={v => set({ rn: v, rnErr: undefined })} onSave={() => { void doRename() }} onClose={close} />",
        "  else if (st.dlg === 'rm' && open) dialog = <DeleteDialog t={open} isDefault={open.savedId === def && Boolean(def)} onKeep={close} onClose={close} onDelete={askDelete} />",
        '',
      ].join('\n'),
      'app:render-and-dialogs',
    ],
  ],
}

function countOccurrences(haystack, needle) {
  let count = 0
  let pos = 0
  while (true) {
    const idx = haystack.indexOf(needle, pos)
    if (idx === -1) return count
    count += 1
    pos = idx + needle.length
  }
}

/**
 * Reverse ONLY the exact Piece 135 hunks in components/studio-sections-v2/themes/app.tsx.
 * Idempotent on already-peeled / base files; throws AssertionError on partial, drifted, or duplicated hunks.
 */
export function stripThemeActions135(rel, text) {
  if (typeof text !== 'string' || rel !== THEME_ACTIONS_135_APP) return text
  const pairs = THEME_ACTIONS_135_PAIRS[rel]
  let matched = 0
  for (const [after, , label] of pairs) {
    const n = countOccurrences(text, after)
    assert.ok(n <= 1, `studio-135-theme-actions-strip (${rel} :: ${label}): expected <= 1 match, found ${n}`)
    if (n === 1) matched += 1
  }
  if (matched === 0) {
    for (const sig of SIGS) {
      assert.ok(!text.includes(sig), `studio-135-theme-actions-strip (${rel}): drifted (signature ${JSON.stringify(sig)} present without exact hunks)`)
    }
    return text
  }
  assert.equal(matched, pairs.length, `studio-135-theme-actions-strip (${rel}): partial match (${matched}/${pairs.length} hunks)`)
  let out = text
  for (const [after, before, label] of pairs) {
    assert.equal(countOccurrences(out, after), 1, `studio-135-theme-actions-strip (${rel} :: ${label}): expected exact 1 match during replace`)
    out = out.replace(after, () => before)
  }
  return out
}
