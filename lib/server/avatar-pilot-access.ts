import { getToken } from 'next-auth/jwt'
import type { NextRequest } from 'next/server'
import { PILOT_HOST, pilotEnabled, reviewedCallsEnabled } from '@/lib/avatar-pilot'

export async function isApprovedAvatarUatSession(request: NextRequest): Promise<boolean> {
  if (request.headers.get('host') !== PILOT_HOST || process.env.VERCEL_PROJECT_PRODUCTION_URL !== PILOT_HOST) return false
  try {
    const token = await getToken({ req: request, secureCookie: true })
    return token?.approved === true
  } catch {
    return false
  }
}

export async function canAccessReviewedCall(request: NextRequest): Promise<boolean> {
  return reviewedCallsEnabled(request.headers.get('host'), process.env) && await isApprovedAvatarUatSession(request)
}

export async function canAccessAvatarPilot(request: NextRequest): Promise<boolean> {
  return pilotEnabled(request.headers.get('host'), process.env) && await isApprovedAvatarUatSession(request)
}
