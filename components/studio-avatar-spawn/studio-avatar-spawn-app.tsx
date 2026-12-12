'use client'

// STUDIO AVATAR SPAWN MOCK (FRONTEND-2; B66, AVATAR-SPAWN): the "My companions" page's body. Flag NEXT_PUBLIC_STUDIO_AVATAR_SPAWN (exact "true", only with the Studio shell, default off): off, <StudioAvatarSpawnApp /> returns null.
// It holds the flow's state (consent, photo in memory, the job, the list) and talks to ONE SpawnClient: the MockSpawnClient unless the caller hands in another (the real service has no client yet). No network, no image call, no paid
// call, no console call. The photo lives in a PhotoHold: preview only, never written to storage, never logged, never sent, and let go of when a look is picked, when a job is refused, when the person cancels and on unmount.
import { useEffect, useRef, useState } from 'react'
import {
  CONSENT_ITEMS_LIVE, // AV-B3
  CONSENT_PLACEHOLDER_NOTE, // AV-B3
  CONSENT_VERSION_LIVE, // AV-B3
  MockSpawnClient,
  PhotoHold,
  STUDIO_AVATAR_SPAWN_ENABLED,
  allConsentTicked, // AV-B3
  buildConsentRecord,
  deletedNotice,
  pickAndDiscard,
  refuseScenarioFrom,
  savedNotice,
  viewOfJob,
  type SpawnClient,
  type SpawnJob,
  type StoredCompanionEntry,
} from '@/lib/studio-avatar-spawn'
import { CompanionsList, ConsentStep, MastersStep, ProgressStep, ReadyStep, RefusedStep, UploadStep } from './steps'

const TRY_AGAIN = 'Something went wrong. Please try again.'
const CANCEL_UNCONFIRMED = 'We could not confirm cancellation. Please try again.'
const UPLOAD_UNCONFIRMED = 'We could not confirm the upload. You can go back to My companions.'
const ERASE_UNCONFIRMED = 'We could not confirm deletion. Please try again.'
const WAITING_STAGES = ['intake', 'masters', 'building']
const SPAWN_LIVE_ON = STUDIO_AVATAR_SPAWN_ENABLED && process.env.NEXT_PUBLIC_STUDIO_AVATAR_SPAWN_LIVE === 'true' // AV-B3

export function StudioAvatarSpawnApp({ userId, client, startAtConsent = false }: { userId: string | null | undefined; client?: SpawnClient; startAtConsent?: boolean }) {
  if (!STUDIO_AVATAR_SPAWN_ENABLED) return null
  return (
    <main className="mx-auto max-w-2xl p-6" data-testid="studio-companions-page">
      <h1 className="text-2xl font-semibold">My companions</h1>
      {SPAWN_LIVE_ON ? <p className="mt-1 text-sm text-muted-foreground" data-sas-part="live">Create your own companion from a photo. Deckster deletes its copy when you pick your look, cancel, or are refused (and after 24 hours if abandoned); our image provider may keep the photo for up to 30 days for abuse checks.</p> : <p className="mt-1 text-sm text-muted-foreground" data-sas-part="mock">This is a preview. Nothing is sent anywhere and no picture is made yet.</p>}
      <div data-studio-avatar-spawn="true">
        {userId ? <AvatarSpawnFlow key={userId} userId={userId} client={client} startAtConsent={SPAWN_LIVE_ON && startAtConsent} /> : <p className="sas-note" role="status">Loading…</p>}
      </div>
    </main>
  )
}

type Mode = 'list' | 'consent' | 'flow'

function AvatarSpawnFlow({ userId, client: given, startAtConsent }: { userId: string; client?: SpawnClient; startAtConsent: boolean }) {
  const [client, setClient] = useState<SpawnClient | null>(given ?? null)
  const [entries, setEntries] = useState<StoredCompanionEntry[]>([])
  const [mode, setMode] = useState<Mode>(startAtConsent ? 'consent' : 'list')
  const [ticked, setTicked] = useState<string[]>([])
  const [job, setJob] = useState<SpawnJob | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [hasFile, setHasFile] = useState(false)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [chosenId, setChosenId] = useState<string | null>(null)
  const [confirmingId, setConfirmingId] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [submissionUnconfirmed, setSubmissionUnconfirmed] = useState(false)
  const liveMutation = useRef(false)
  const photoSubmitted = useRef(false)
  const pollGeneration = useRef(0)
  const listGeneration = useRef(0)
  const retiredJob = useRef<string | null>(null)
  const holdRef = useRef<PhotoHold | null>(null)
  const hold = () => (holdRef.current ??= new PhotoHold(typeof URL !== 'undefined' ? URL : null))

  // The client is made in the browser, after the first render, so no storage is touched while rendering on the server.
  useEffect(() => {
    if (given) { setClient(given); return }
    if (SPAWN_LIVE_ON) { // AV-B3
      let active = true // AV-B3
      import('@/lib/studio-avatar-spawn-http').then(({ HttpSpawnClient }) => { if (active) setClient(new HttpSpawnClient({ userId })) }).catch(() => { if (active) setError(TRY_AGAIN) }) // AV-B3
      return () => { active = false } // AV-B3
    } // AV-B3
    setClient(new MockSpawnClient({ userId, refuse: refuseScenarioFrom(window.location.search) }))
  }, [given, userId])
  useEffect(() => {
    let live = true
    const generation = ++listGeneration.current
    const isCurrent = () => live && (!SPAWN_LIVE_ON || generation === listGeneration.current)
    if (client) client.listPacks().then(list => { if (isCurrent()) setEntries(list) }).catch(() => { if (isCurrent()) setError(TRY_AGAIN) })
    return () => { live = false }
  }, [client])
  // The mock's stages move on timers; the page asks for the job again, as it would of the service.
  const jobId = job?.id, stage = job?.stage
  useEffect(() => {
    if (!client || !jobId || !stage || !WAITING_STAGES.includes(stage)) return
    let live = true
    const timer = setInterval(() => {
      if (retiredJob.current === jobId || liveMutation.current) return
      const generation = pollGeneration.current
      const isCurrent = () => live && retiredJob.current !== jobId && pollGeneration.current === generation
      client.getJob(jobId).then(next => {
        if (!isCurrent() || !next) return
        if (next.stage === 'refused') { hold().discard(); setPreviewUrl(null); setHasFile(false) }
        setJob(next)
      }).catch(() => { if (isCurrent()) { if (SPAWN_LIVE_ON) { hold().discard(); setPreviewUrl(null); setHasFile(false); clearInterval(timer) } setError(TRY_AGAIN) } }) // AV-B3
    }, SPAWN_LIVE_ON ? 3000 : 400) // AV-B3
    return () => { live = false; clearInterval(timer) }
  }, [client, jobId, stage])
  useEffect(() => () => holdRef.current?.discard(), [])

  const refresh = () => {
    if (!client) return
    const generation = ++listGeneration.current
    const isCurrent = () => !SPAWN_LIVE_ON || generation === listGeneration.current
    client.listPacks().then(list => { if (isCurrent()) setEntries(list) }).catch(() => { if (isCurrent()) setError(TRY_AGAIN) })
  }
  const discardPhoto = () => {
    hold().discard()
    setPreviewUrl(null)
    setHasFile(false)
  }
  const reset = () => {
    if (SPAWN_LIVE_ON && job) retiredJob.current = job.id
    discardPhoto()
    photoSubmitted.current = false
    setSubmissionUnconfirmed(false)
    setJob(null); setTicked([]); setSelectedId(null); setName(''); setError(null); setBusy(false); setMode('list')
  }
  const run = (task: () => Promise<void>, errorMessage = TRY_AGAIN) => {
    if (SPAWN_LIVE_ON) {
      if (liveMutation.current) return
      liveMutation.current = true
      pollGeneration.current++
    }
    setBusy(true)
    setError(null)
    task().catch(() => setError(errorMessage)).finally(() => {
      liveMutation.current = false
      setBusy(false)
    })
  }
  const submit = (currentJob: SpawnJob) => {
    const photo = hold().current()
    if (!photo || !client || photoSubmitted.current) return
    run(async () => {
      if (SPAWN_LIVE_ON) {
        photoSubmitted.current = true
        setSubmissionUnconfirmed(true)
      }
      try {
        const next = await client.submitPhoto(currentJob.id, photo)
        setSubmissionUnconfirmed(false)
        setJob(next)
      } catch (error) {
        if (SPAWN_LIVE_ON && error instanceof Error && /^spawn_create_failed_(409|413|422)$/.test(error.message)) {
          reset()
          setNotice(error.message === 'spawn_create_failed_409'
            ? 'An avatar is already in progress. Finish that creation before starting another.'
            : 'The upload was declined. Start again with a JPEG, PNG or WebP photo up to 10 MB.')
          return
        }
        if (SPAWN_LIVE_ON) discardPhoto()
        throw error
      }
    }, SPAWN_LIVE_ON ? UPLOAD_UNCONFIRMED : TRY_AGAIN)
  }
  const cancelAction = (currentJob: SpawnJob) => {
    if (!SPAWN_LIVE_ON || !client?.cancelJob) return undefined
    const cancel = client.cancelJob.bind(client)
    return () => {
      if (retiredJob.current === currentJob.id) return
      run(async () => {
        discardPhoto()
        if (!await cancel(currentJob.id)) throw new Error('cancel_unconfirmed')
        reset()
        setNotice('Creation cancelled.')
      }, CANCEL_UNCONFIRMED)
    }
  }

  const renderStep = () => {
    if (mode === 'consent') {
      if (SPAWN_LIVE_ON) { // AV-B3
        const all = allConsentTicked(ticked) // AV-B3
        return ( // AV-B3
          <section className="sas-card" data-sas-step="consent" aria-labelledby="sas-consent-title"> {/* AV-B3 */}
            <h2 id="sas-consent-title">Before we start</h2> {/* AV-B3 */}
            <p className="sas-placeholder" data-sas-part="placeholder">{CONSENT_PLACEHOLDER_NOTE}</p> {/* AV-B3 */}
            <ul className="sas-consent"> {/* AV-B3 */}
              {CONSENT_ITEMS_LIVE.map(item => ( // AV-B3
                <li key={item.id}> {/* AV-B3 */}
                  <label> {/* AV-B3 */}
                    <input type="checkbox" checked={ticked.includes(item.id)} onChange={() => setTicked(current => (current.includes(item.id) ? current.filter(entry => entry !== item.id) : [...current, item.id]))} data-sas-consent={item.id} /> {/* AV-B3 */}
                    <span>{item.text}</span> {/* AV-B3 */}
                  </label> {/* AV-B3 */}
                </li> // AV-B3
              ))} {/* AV-B3 */}
            </ul> {/* AV-B3 */}
            <div className="sas-actions"> {/* AV-B3 */}
              <button type="button" className="sas-primary" disabled={!all || !!busy} onClick={() => { const consent = buildConsentRecord(ticked, Date.now(), CONSENT_VERSION_LIVE); if (!consent || !client) return; run(async () => { setJob(await client.createJob(consent)); setMode('flow') }) }}>Continue</button> {/* AV-B3 */}
              <button type="button" className="sas-secondary" disabled={busy} onClick={() => { if (!liveMutation.current && !photoSubmitted.current) reset() }}>Cancel</button> {/* AV-B3 */}
            </div> {/* AV-B3 */}
          </section> // AV-B3
        ) // AV-B3
      } // AV-B3
      return (
        <ConsentStep
          ticked={ticked}
          busy={busy}
          onToggle={id => setTicked(current => (current.includes(id) ? current.filter(item => item !== id) : [...current, id]))}
          onCancel={reset}
          onContinue={() => {
            const consent = buildConsentRecord(ticked, Date.now())
            if (!consent || !client) return
            run(async () => { setJob(await client.createJob(consent)); setMode('flow') })
          }}
        />
      )
    }

    if (mode === 'flow' && job) {
      const view = viewOfJob(job)
      if (view === 'upload') {
        return (
          <UploadStep
            previewUrl={previewUrl}
            hasFile={hasFile}
            busy={busy}
            onFile={file => {
              if (SPAWN_LIVE_ON) {
                if (liveMutation.current || photoSubmitted.current) return
                if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type.toLowerCase()) || !file.size || file.size > 10 * 1024 * 1024) {
                  discardPhoto()
                  setError('Choose a JPEG, PNG or WebP photo up to 10 MB.')
                  return
                }
                setError(null)
              }
              setPreviewUrl(hold().hold(file))
              setHasFile(true)
            }}
            live={SPAWN_LIVE_ON}
            submissionUnconfirmed={submissionUnconfirmed}
            onCancel={() => { if (!liveMutation.current && !photoSubmitted.current) reset() }}
            onContinue={() => submit(job)}
          />
        )
      }
      if (view === 'progress') return <ProgressStep job={job} onCancel={cancelAction(job)} busy={busy} />
      if (view === 'pick') {
        return (
          <MastersStep
            candidates={job.candidates}
            selectedId={selectedId}
            busy={busy}
            live={SPAWN_LIVE_ON}
            onCancel={cancelAction(job)}
            onSelect={setSelectedId}
            onPick={() => {
              if (!selectedId || !client || liveMutation.current || retiredJob.current === job.id) return
              setPreviewUrl(null); setHasFile(false)
              run(async () => { setJob(await pickAndDiscard(client, hold(), job.id, selectedId)) })
            }}
          />
        )
      }
      if (view === 'ready') {
        return (
          <ReadyStep
            name={name}
            busy={busy}
            onName={setName}
            onSave={() => {
              if (!client) return
              run(async () => {
                const saved = await client.saveDisplayName(job.id, name)
                reset()
                setNotice(savedNotice(saved.displayName))
                refresh()
              })
            }}
          />
        )
      }
      if (job.refusal) return <RefusedStep code={job.refusal} onBack={reset} />
    }

    return (
      <CompanionsList
        entries={entries}
        chosenId={chosenId}
        confirmingId={confirmingId}
        notice={notice}
        onCreate={() => { setNotice(null); setMode('consent') }}
        onChoose={id => { setChosenId(id); setNotice(null) }}
        onAskDelete={id => { setConfirmingId(id); setNotice(null) }}
        onCancelDelete={() => setConfirmingId(null)}
        onConfirmDelete={id => {
          if (!client) return
          const gone = entries.find(entry => entry.id === id)
          setConfirmingId(null)
          if (SPAWN_LIVE_ON) {
            run(async () => {
              listGeneration.current++
              const receipt = await client.deletePack(id)
              if (receipt.id !== id || receipt.erased !== true) throw new Error('spawn_erase_unconfirmed')
              const current = await client.listPacks({ confirmErased: id })
              if (current.some(entry => entry.id === id)) throw new Error('spawn_erase_unconfirmed')
              setEntries(current)
              setChosenId(chosen => chosen === id ? null : chosen)
              setNotice(deletedNotice(gone?.displayName ?? null))
            }, ERASE_UNCONFIRMED)
            return
          }
          client.deletePack(id).then(() => {
            setChosenId(current => (current === id ? null : current))
            setNotice(deletedNotice(gone ? gone.displayName : null))
            refresh()
          }).catch(() => setError(TRY_AGAIN))
        }}
      />
    )
  }
  return <>{renderStep()}{error ? <p className="sas-error" role="alert" data-sas-part="error">{error}</p> : null}</>
}
