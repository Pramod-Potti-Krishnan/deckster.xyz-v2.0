"use client"
// FRONTEND-1 (L-BILLING F5). The Builder's refusal overlay: listens for QUOTA_REFUSAL_EVENT (Director QUOTA_EXCEEDED / PLAN_REQUIRED frames, or a
// wallet precheck refusal) and shows QuotaRefusal. Off (NEXT_PUBLIC_STUDIO_QUOTA_SCREENS not "true"): no listener, renders null.
import { useEffect, useState } from "react"
import Link from "next/link"
import { QuotaRefusal } from "@/components/billing/quota-refusal"
import { isStudioInviteOnlyAccessOn, isStudioQuotaScreensOn, QUOTA_REFUSAL_EVENT, refusalCopy, refusalKind } from "@/lib/studio-billing-usage"

export function BuilderQuotaRefusal({ tier }: { tier?: string }) {
  const inviteOnly = isStudioInviteOnlyAccessOn()
  const active = isStudioQuotaScreensOn() || inviteOnly
  const [code, setCode] = useState<string | null>(null)
  useEffect(() => {
    if (!active) return
    const on = (e: Event) => setCode(String((e as CustomEvent).detail?.code ?? ""))
    window.addEventListener(QUOTA_REFUSAL_EVENT, on)
    return () => window.removeEventListener(QUOTA_REFUSAL_EVENT, on)
  }, [active])
  if (!active || !code) return null
  if (inviteOnly) {
    const kind = refusalKind(code)
    if (!kind) return null
    const copy = refusalCopy(kind, tier)
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" data-testid="builder-quota-refusal">
        <div className="w-full max-w-md">
          <div role="alertdialog" aria-labelledby="quota-refusal-title" data-testid="quota-refusal" className="rounded-lg border bg-background p-5 shadow-sm">
            <h2 id="quota-refusal-title" className="text-base font-semibold">{copy.title}</h2>
            <p className="mt-2 text-sm text-muted-foreground">{copy.body}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Link href={copy.primary.href} className="rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground">{copy.primary.label}</Link>
              {copy.secondary && <Link href={copy.secondary.href} className="rounded-md border px-3 py-2 text-sm font-medium">{copy.secondary.label}</Link>}
              <button type="button" onClick={() => setCode(null)} className="px-3 py-2 text-sm text-muted-foreground">Not now</button>
            </div>
          </div>
        </div>
      </div>
    )
  }
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" data-testid="builder-quota-refusal">
      <div className="w-full max-w-md"><QuotaRefusal code={code} tier={tier} onDismiss={() => setCode(null)} /></div>
    </div>
  )
}
