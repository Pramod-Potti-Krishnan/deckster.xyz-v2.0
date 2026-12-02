import { ServiceUrlConfigError } from '@/lib/service-url'
import { NextResponse } from 'next/server'
import { getKgBaseUrl, kgHeaders, requireKgEntitled } from '@/lib/kg-proxy'
import { CURRENT_KG_CONSENT_VERSION } from '@/lib/kg-consent-policy' // KG-CONSENT-ME-TWINS
import { buildKgResearcherRequest, isStudioKgConsentMeTwinsEnabled } from '@/lib/researcher-header-uid-routes' // KG-CONSENT-ME-TWINS

export async function POST(request?: Request) { // KG-CONSENT-ME-TWINS
  // Paid-entitlement gate (review finding 1): only a Pro-and-above account
  // may create backend entitlement — a free user cannot self-grant here.
  const gate = await requireKgEntitled()
  if (gate.error) return gate.error
  const userId = gate.userId
  const meTwins = isStudioKgConsentMeTwinsEnabled() // KG-CONSENT-ME-TWINS

  if (meTwins) { // KG-CONSENT-ME-TWINS
    let reqBody: { consent_version?: unknown } = {} // KG-CONSENT-ME-TWINS
    if (request && typeof request.json === 'function') { // KG-CONSENT-ME-TWINS
      try { reqBody = (await request.json()) ?? {} } catch { reqBody = {} } // KG-CONSENT-ME-TWINS
    } // KG-CONSENT-ME-TWINS
    const version = typeof reqBody.consent_version === 'string' ? reqBody.consent_version.trim() : '' // KG-CONSENT-ME-TWINS
    if (!version) { // KG-CONSENT-ME-TWINS
      return NextResponse.json({ error: 'Consent version is required', error_code: 'KG_CONSENT_VERSION_REQUIRED', required_consent_version: CURRENT_KG_CONSENT_VERSION }, { status: 422 }) // KG-CONSENT-ME-TWINS
    } // KG-CONSENT-ME-TWINS
    if (version !== CURRENT_KG_CONSENT_VERSION) { // KG-CONSENT-ME-TWINS
      return NextResponse.json({ error: 'Consent version does not match current policy', error_code: 'KG_CONSENT_VERSION_MISMATCH', required_consent_version: CURRENT_KG_CONSENT_VERSION }, { status: 422 }) // KG-CONSENT-ME-TWINS
    } // KG-CONSENT-ME-TWINS
  } // KG-CONSENT-ME-TWINS

  try {
    const kgBaseUrl = getKgBaseUrl()
    const upstream = meTwins ? buildKgResearcherRequest(kgBaseUrl, 'subscribe', userId, { 'Content-Type': 'application/json' }) : null // KG-CONSENT-ME-TWINS
    if (upstream?.error) return upstream.error // KG-CONSENT-ME-TWINS
    const resp = await fetch(upstream ? upstream.url : `${kgBaseUrl}/api/v1/kg/subscribe`, { // KG-CONSENT-ME-TWINS
      method: 'POST',
      headers: upstream ? upstream.headers : kgHeaders({ 'Content-Type': 'application/json' }), // KG-CONSENT-ME-TWINS
      ...(upstream?.options ?? {}), // KG-CONSENT-ME-TWINS
      body: JSON.stringify(meTwins ? { cross_session_enabled: true, consent_version: CURRENT_KG_CONSENT_VERSION } : { // KG-CONSENT-ME-TWINS
        user_id: userId,
        cross_session_enabled: true,
        consent_version: '2026-05-28-v1',
      }),
    })

    if (resp.status === 404) {
      // KG router not mounted on the Researcher (RESEARCHER_KG_ENABLED off).
      // Be honest: nothing was stored, so nothing succeeded.
      return NextResponse.json(
        {
          error: 'Knowledge Graph is not activated on the backend yet',
          service_unavailable: true,
        },
        { status: 503 }
      )
    }

    if (!resp.ok) {
      const body = meTwins ? 'upstream_failure' : await resp.text() // KG-CONSENT-ME-TWINS
      console.error('[KG Proxy] Subscribe error:', resp.status, body)
      return NextResponse.json(
        { error: 'Failed to subscribe to knowledge graph' },
        { status: resp.status }
      )
    }

    return NextResponse.json(await resp.json())
  } catch (e) {
    if (e instanceof ServiceUrlConfigError) return NextResponse.json({ error: e.message, code: e.code, service_unavailable: true }, { status: 503 })
    console.error('[KG Proxy] Subscribe network error:', meTwins ? 'upstream_network_failure' : e) // KG-CONSENT-ME-TWINS
    return NextResponse.json(
      {
        error: 'Knowledge graph service is temporarily unavailable',
        service_unavailable: true,
      },
      { status: 503 }
    )
  }
}
