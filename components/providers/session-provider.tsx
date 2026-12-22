"use client"

import { usePathname } from "next/navigation"
import { SessionProvider as NextAuthSessionProvider } from "next-auth/react"
import { PILOT_PAGE } from "@/lib/avatar-pilot"

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  // The pilot checks the signed session token on the server without refreshing entitlements.
  if (pathname === PILOT_PAGE) return children
  return <NextAuthSessionProvider>{children}</NextAuthSessionProvider>
}
