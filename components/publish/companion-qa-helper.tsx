import { useEffect, useState } from 'react'

import { STOCK_COMPANIONS } from '@/lib/avatar-primary-companion'
import type { PublishedCompanion } from '@/lib/studio-comp4-helper-qa'

import './companion-qa-helper.css'

const LEASE_MS = 60_000
const RENEW_MS = 30_000

interface CompanionPortrait {
  name: string
  src: string
  onError: () => void
}

export function useCompanionPortrait(
  slug: string,
  companion: PublishedCompanion | undefined,
): CompanionPortrait | null {
  const stock = companion?.answer === true && companion.kind === 'stock'
    ? STOCK_COMPANIONS.find((candidate) =>
      candidate.displayName === companion.name &&
      candidate.presenter_profile.voice_id === companion.voiceId)
    : undefined
  const src = stock ? `/api/avatar/playback/${encodeURIComponent(slug)}/frame/answer-${stock.id}.webp` : null
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const [lease, setLease] = useState<{ src: string; expiresAt: number } | null>(null)
  const requested = src && src !== failedSrc ? src : null

  useEffect(() => {
    setLease(null)
    if (!requested) return
    const asset = requested

    let active = true
    let request: AbortController | null = null
    let refreshTimer: ReturnType<typeof setTimeout> | undefined
    let expiryTimer: ReturnType<typeof setTimeout> | undefined

    function clear() {
      clearTimeout(refreshTimer)
      clearTimeout(expiryTimer)
      request?.abort()
      request = null
      setLease(null)
    }

    async function renew() {
      if (request || document.visibilityState === 'hidden') return
      const controller = new AbortController()
      request = controller
      const timeout = setTimeout(() => controller.abort(), 5_000)
      try {
        const response = await fetch(asset, { method: 'HEAD', cache: 'no-store', signal: controller.signal })
        if (!active || request !== controller) return
        if (!response.ok) {
          clear()
          return
        }
        setLease({ src: asset, expiresAt: Date.now() + LEASE_MS })
        clearTimeout(expiryTimer)
        expiryTimer = setTimeout(clear, LEASE_MS)
        refreshTimer = setTimeout(renew, RENEW_MS)
      } catch {
        if (active && request === controller) clear()
      } finally {
        clearTimeout(timeout)
        if (request === controller) request = null
      }
    }

    function onVisibility() {
      clear()
      if (document.visibilityState !== 'hidden') void renew()
    }

    void renew()
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pagehide', clear)
    window.addEventListener('pageshow', onVisibility)
    return () => {
      active = false
      clearTimeout(refreshTimer)
      clearTimeout(expiryTimer)
      request?.abort()
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pagehide', clear)
      window.removeEventListener('pageshow', onVisibility)
    }
  }, [requested])

  if (!requested || !stock || lease?.src !== requested || lease.expiresAt <= Date.now()) return null
  return { name: stock.displayName, src: requested, onError: () => setFailedSrc(requested) }
}

export function CompanionQaHelper({ portrait }: { portrait: CompanionPortrait }) {
  return (
    <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
      <img src={portrait.src} alt="" width={40} height={40} className="shrink-0 rounded-full" onError={portrait.onError} />
      <span>{portrait.name}</span>
    </div>
  )
}
