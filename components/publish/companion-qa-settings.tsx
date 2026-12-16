"use client"

import { useEffect, useId, useState } from 'react'

import { Switch } from '@/components/ui/switch'
import { STOCK_COMPANIONS, type StockCompanionId } from '@/lib/avatar-primary-companion'

interface Settings {
  answerEnabled: boolean
  companionId: StockCompanionId
  etag: string
}

async function readSettings(response: Response): Promise<Settings> {
  if (!response.ok) throw new Error('Companion settings unavailable')
  const data = await response.json()
  const etag = response.headers.get('ETag')
  const companion = STOCK_COMPANIONS.find((stock) => stock.id === data?.companionId)
  if (!etag || !companion || typeof data.answerEnabled !== 'boolean' || data.presentEnabled !== false) {
    throw new Error('Companion settings unavailable')
  }
  return { answerEnabled: data.answerEnabled, companionId: companion.id, etag }
}

export function CompanionQaSettings({ slug, disabled }: { slug: string; disabled: boolean }) {
  const switchId = useId()
  const selectId = useId()
  const [settings, setSettings] = useState<Settings | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const endpoint = `/api/publish/${encodeURIComponent(slug)}/companion`

  useEffect(() => {
    const controller = new AbortController()
    setSettings(null)
    setError(null)
    void fetch(endpoint, { cache: 'no-store', signal: controller.signal })
      .then(readSettings)
      .then((result) => { if (!controller.signal.aborted) setSettings(result) })
      .catch(() => { if (!controller.signal.aborted) setError('Companion settings are unavailable.') })
    return () => controller.abort()
  }, [endpoint])

  async function save(answerEnabled: boolean, companionId: StockCompanionId) {
    if (!settings || saving || disabled) return
    setSaving(true)
    setError(null)
    try {
      const result = await fetch(endpoint, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'If-Match': settings.etag },
        body: JSON.stringify({ answerEnabled, presentEnabled: false, companionId }),
      })
      if (result.status === 409) {
        const updated = await fetch(endpoint, { cache: 'no-store' }).then(readSettings)
        setSettings(updated)
        setError('Companion settings changed. Review them and try again.')
      } else {
        setSettings(await readSettings(result))
      }
    } catch {
      setError('Could not save the companion setting.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="mt-4 space-y-3 rounded-md border p-3" aria-label="Companion for this deck">
      <div className="flex items-center justify-between gap-3">
        <label htmlFor={switchId}>Answer questions</label>
        <Switch
          id={switchId}
          checked={settings?.answerEnabled ?? false}
          disabled={disabled || saving || !settings}
          onCheckedChange={(checked) => {
            if (settings) void save(checked, settings.companionId)
          }}
        />
      </div>
      <div className="flex items-center justify-between gap-3">
        <label htmlFor={selectId}>Companion</label>
        <select
          id={selectId}
          value={settings?.companionId ?? 'felix'}
          className="rounded-md border bg-background px-2 py-1"
          disabled={disabled || saving || !settings}
          onChange={(event) => {
            const companion = STOCK_COMPANIONS.find((stock) => stock.id === event.target.value)
            if (settings && companion) void save(settings.answerEnabled, companion.id)
          }}
        >
          {STOCK_COMPANIONS.map((stock) => (
            <option key={stock.id} value={stock.id}>{stock.displayName}</option>
          ))}
        </select>
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </section>
  )
}
