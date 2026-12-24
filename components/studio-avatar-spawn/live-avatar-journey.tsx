'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { CompanionPlayer } from '@/components/builder/voice-call/companion-player'
import { HttpSpawnClient } from '@/lib/studio-avatar-spawn-http'
import { buildConsentRecord, CONSENT_VERSION_LIVE, PhotoHold, type SpawnJob } from '@/lib/studio-avatar-spawn'
import { MastersStep, RefusedStep, UploadStep } from './steps'

export interface PhotoTerms { processors: string; retention: string }

const consentItems = [
  ['photo_use', 'I authorize Deckster and the processors listed above to use this photo to create my presenter. Deckster deletes its photo copy when I choose a look or within 24 hours, whichever comes first.'],
  ['cartoon_result', 'I understand the result is a drawn character with a stock voice.'],
  ['adult', 'I am at least 18.'],
  ['own_face', 'This is my own face and I have the right to use this photo.'],
] as const

const home = '/settings/profile#companions'
const retries = [2000, 4000, 8000]
const active = (job: SpawnJob | null) =>
  job?.stage === 'intake' || job?.stage === 'masters' || job?.stage === 'building'

function localError(error: unknown): string {
  const code = error instanceof Error ? error.message : ''
  if (code.endsWith('_429')) return 'Daily generation limit reached.'
  if (code.endsWith('_413')) return 'Photo too large.'
  if (code.endsWith('_422')) return 'Check your photo and consent.'
  if (code.endsWith('_409')) return 'Refresh your creation.'
  return 'Avatar creation is unavailable. Refresh to check your progress.'
}

function terminalCopy(job: SpawnJob): string {
  if (job.failure === 'cap_reached' || job.failure === 'lost_reply_unconfirmed') return 'Creation stopped for cost review'
  if (job.failure === 'erase_pending') return 'Removal in progress'
  return 'Creation stopped'
}

const photoTypes = new Set(['image/jpeg', 'image/png', 'image/webp'])

export async function prepareAvatarUpload(file: File): Promise<Blob> {
  if (!photoTypes.has(file.type) || !file.size || file.size > 10 * 1024 * 1024) throw new Error('invalid_photo')
  const bytes = new Uint8Array(await file.arrayBuffer())
  const tag = (at: number) => String.fromCharCode(...bytes.subarray(at, at + 4))
  if (file.type === 'image/png') {
    const data = new DataView(bytes.buffer)
    for (let at = 8; at + 12 <= bytes.length;) {
      if (tag(at + 4) === 'acTL') throw new Error('invalid_photo')
      const size = data.getUint32(at)
      if (size > bytes.length - at - 12) throw new Error('invalid_photo')
      at += size + 12
    }
  } else if (file.type === 'image/webp' && tag(12) === 'VP8X' && (bytes[20] & 2)) {
    throw new Error('invalid_photo')
  }

  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  try {
    if (bitmap.width > 8192 || bitmap.height > 8192 || bitmap.width * bitmap.height > 4_194_304) throw new Error('invalid_photo')
    const scale = Math.min(1, 2048 / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const context = canvas.getContext('2d')
    if (!context) throw new Error('invalid_photo')
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const opaque = file.type === 'image/jpeg' || !context.getImageData(0, 0, canvas.width, canvas.height).data
      .some((value, index) => index % 4 === 3 && value !== 255)
    const format = opaque ? 'image/jpeg' : 'image/webp'
    for (const quality of [0.9, 0.82]) {
      const normalized = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, format, quality))
      if (normalized?.size && normalized.size <= 3 * 1024 * 1024 &&
        (normalized.type === format || (!opaque && normalized.type === 'image/png'))) return normalized
    }
    throw new Error('invalid_photo')
  } finally { bitmap.close() }
}

export function LiveAvatarJourney({ owner, terms }: { owner: string; terms: PhotoTerms | null }) {
  const client = useMemo(() => new HttpSpawnClient({ userId: owner, staged: true }), [owner])
  const hold = useMemo(() => new PhotoHold(typeof window === 'undefined' ? null : URL), [])
  const [job, setJob] = useState<SpawnJob | null>(null)
  const [checked, setChecked] = useState<string[]>([])
  const [screen, setScreen] = useState<'consent' | 'upload'>('consent')
  const [portrait, setPortrait] = useState<string | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)
  const [deleting, setDeleting] = useState(false)
  const lifecycle = useRef(0)
  const inFlight = useRef(false)
  const fileSelection = useRef(0)
  const isMounted = useRef(false)

  useEffect(() => {
    isMounted.current = true
    return () => {
      isMounted.current = false
      lifecycle.current++
      fileSelection.current++
      hold.discard()
    }
  }, [hold])

  const jobId = job?.id
  const jobStage = job?.stage
  useEffect(() => {
    let stop = false
    let timer = 0
    let failures = 0
    let epoch = 0
    const poll = async (current: boolean) => {
      if (stop || document.hidden || inFlight.current) return
      window.clearTimeout(timer)
      const currentEpoch = ++epoch
      const transaction = lifecycle.current
      const valid = () => !stop && currentEpoch === epoch && transaction === lifecycle.current
      try {
        const next = current || !jobId ? await client.getCurrentJob() : await client.getJob(jobId)
        if (!valid()) return
        setJob(next)
        setLoading(false)
        setFailed('')
        failures = 0
        if (active(next)) timer = window.setTimeout(() => { void poll(false) }, next?.stage === 'building' ? 5000 : 2000)
      } catch {
        if (!valid()) return
        setLoading(false)
        const delay = retries[failures++]
        if (delay !== undefined) timer = window.setTimeout(() => { void poll(current) }, delay)
        else setFailed('Avatar creation is unavailable. Refresh to check your progress.')
      }
    }
    const onVisibility = () => {
      epoch++
      window.clearTimeout(timer)
      if (!document.hidden) void poll(true)
    }
    const shouldStart = Boolean(refreshKey) || !jobId || jobStage === 'intake' || jobStage === 'masters' || jobStage === 'building'
    if (shouldStart) void poll(Boolean(refreshKey) || !jobId)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      stop = true
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [client, jobId, jobStage, refreshKey])

  const mutate = (perform: () => Promise<SpawnJob | null>, clearUpload = false) => {
    if (inFlight.current) return
    lifecycle.current++
    inFlight.current = true
    setBusy(true)
    setFailed('')
    void (async () => {
      try {
        const next = await perform()
        if (!isMounted.current) return
        setJob(next)
        if (!next) {
          setChecked([])
          setScreen('consent')
        }
        if (next?.stage === 'ready' || !next) window.dispatchEvent(new Event('avatar-companions-changed'))
      } catch (error) {
        if (!isMounted.current) return
        const message = localError(error)
        try {
          const current = await client.getCurrentJob()
          if (isMounted.current) setJob(current)
        } catch { /* Keep the prior UI and offer a status refresh. */ }
        if (!isMounted.current) return
        if (clearUpload) {
          setChecked([])
          setScreen('consent')
        }
        setFailed(message)
      } finally {
        inFlight.current = false
        if (clearUpload) {
          fileSelection.current++
          hold.discard()
          if (isMounted.current) setPortrait(null)
        }
        if (isMounted.current) setBusy(false)
      }
    })()
  }

  const selectFile = (file: File) => {
    const epoch = ++fileSelection.current
    hold.discard()
    setPortrait(null)
    setFailed('')
    setBusy(true)
    void prepareAvatarUpload(file).then(prepared => {
      if (isMounted.current && epoch === fileSelection.current) setPortrait(hold.hold(prepared))
    }).catch(() => {
      if (isMounted.current && epoch === fileSelection.current) setFailed('Choose one clear JPEG, PNG or WebP photo.')
    }).finally(() => {
      if (isMounted.current && epoch === fileSelection.current) setBusy(false)
    })
  }

  const cancelPhoto = () => {
    fileSelection.current++
    hold.discard()
    setPortrait(null)
    setChecked([])
    setBusy(false)
    setScreen('consent')
  }
  const upload = () => {
    const photo = hold.current()
    const consent = buildConsentRecord(checked, Date.now(), CONSENT_VERSION_LIVE)
    if (!photo || !consent || !terms) return
    mutate(async () => {
      const step = await client.createJob(consent)
      return client.submitPhoto(step.id, photo)
    }, true)
  }

  const cancel = () => {
    if (!job) return
    mutate(async () => {
      await client.cancelJob(job.id)
      return client.getCurrentJob()
    })
  }

  const remove = () => {
    if (!job) return
    mutate(async () => { await client.deletePack(job.packId ?? job.id); setDeleting(false); return null })
  }

  const drawStep = () => {
    if (loading) return <p role="status">Checking for an active creation…</p>
    if (active(job) && job) {
      const label = job.stage === 'intake' ? 'Checking photo' :
        job.stage === 'masters' ? 'Preparing' : job.finishing ? 'Finishing touches' : 'Drawing your companion'
      return <section className="sas-card">
        <h2>{label}</h2>
        <progress value={job.progress} max={100} aria-label={label} />
        <div className="sas-actions"><button type="button" className="sas-secondary" disabled={busy} onClick={cancel}>Cancel creation</button></div>
      </section>
    }
    if (job?.stage === 'pick') {
      return <MastersStep live candidates={job.candidates} selectedId={selected} onSelect={setSelected} busy={busy}
        onCancel={cancel} onPick={() => { if (selected) mutate(() => client.pickMaster(job.id, selected)) }} />
    }
    if (job?.stage === 'review') {
      return <section className="sas-card" aria-labelledby="avatar-review-title">
        <h2 id="avatar-review-title">Review your presenter</h2>
        <p className="sas-note">This private test presenter expires after 24 hours. You can delete it sooner.</p>
        <div className="sas-review-player">
          <CompanionPlayer key={job.id} pack="preview" assetBase={`/api/avatar/spawn/${job.id}/review`}
            scene="idle" framing="chest" size={260} maxWidth={300}
            reducedMotion={false} dance={false} getLevel={() => 0} />
        </div>
        <div className="sas-actions">
          <button type="button" className="sas-primary" disabled={busy} onClick={() => mutate(() => client.decideReview(job, 'approve'))}>Use this presenter</button>
          <button type="button" className="sas-secondary" disabled={busy} onClick={() => mutate(() => client.decideReview(job, 'reject'))}>Discard</button>
        </div>
      </section>
    }
    if (job?.stage === 'refused' && job.refusal && !deleting) {
      return <RefusedStep code={job.refusal} onBack={() => setDeleting(true)} />
    }
    if (job?.stage === 'failed' || job?.stage === 'ready' || deleting) {
      return <section className="sas-card">
        <h2>{job?.stage === 'ready' ? 'Your presenter is ready' : job ? terminalCopy(job) : 'Creation stopped'}</h2>
        <div className="sas-actions">
          <Link href={home} className="sas-primary">Go to companions</Link>
          {job && !deleting ? <button type="button" className="sas-secondary" disabled={busy} onClick={() => setDeleting(true)}>Remove this test presenter</button> : null}
          {job && deleting ? <button type="button" className="sas-secondary" disabled={busy} onClick={remove}>Confirm removal</button> : null}
        </div>
      </section>
    }
    if (screen === 'upload' && terms) {
      return <UploadStep live previewUrl={portrait} hasFile={Boolean(portrait)} busy={busy}
        submissionUnconfirmed={busy && inFlight.current} onFile={selectFile} onContinue={upload} onCancel={cancelPhoto} />
    }
    return <section className="sas-card" aria-labelledby="avatar-consent-title">
      <h2 id="avatar-consent-title">Before we start</h2>
      {terms ? (
        <>
          <p>Processors: {terms.processors}</p>
          <p>{terms.retention}</p>
          <p>This private test presenter expires after 24 hours. You can delete it sooner.</p>
          <ul className="sas-consent">
            {consentItems.map(([id, label]) => <li key={id}><label>
              <input type="checkbox" checked={checked.includes(id)} onChange={event => {
                const checkedNow = event.currentTarget.checked
                setChecked(current => checkedNow ? [...current, id] : current.filter(item => item !== id))
              }} /> {label}
            </label></li>)}
          </ul>
          <button type="button" className="sas-primary" disabled={checked.length !== consentItems.length} onClick={() => setScreen('upload')}>Continue</button>
        </>
      ) : <p role="status">Photo upload is unavailable until the processors and retention terms are verified.</p>}
    </section>
  }

  return <main className="mx-auto max-w-2xl space-y-4 p-6">
    <h1 className="text-2xl font-semibold">Create a presenter</h1>
    {drawStep()}
    {failed && <div className="sas-card"><p role="alert">{failed}</p>
      <button type="button" className="sas-secondary" disabled={busy} onClick={() => setRefreshKey(value => value + 1)}>Refresh</button>
    </div>}
  </main>
}
