import { getToken } from 'next-auth/jwt'
import type { NextRequest } from 'next/server'
import { pilotEnabled } from '@/lib/avatar-pilot'

export async function canAccessAvatarPilot(request: NextRequest): Promise<boolean> {
  if (!pilotEnabled(request.headers.get('host'), process.env)) return false
  try {
    const token = await getToken({ req: request, secureCookie: true })
    return token?.approved === true
  } catch {
    return false
  }
}
