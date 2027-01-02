import { withAuth } from "next-auth/middleware"
import type { NextRequestWithAuth } from "next-auth/middleware"
import { NextResponse } from "next/server"
import type { NextFetchEvent } from "next/server"
import { isAdminEmail } from "@/lib/api-hardening-core"

const couponAuthEnabled = process.env.COUPON_AUTH_ENABLED === "true"

const guarded = withAuth(
  async function middleware(req) {
    const token = (req as any).nextauth.token

    if (token) {
      const pathname = req.nextUrl.pathname

      if (!token.approved) {
        if (couponAuthEnabled) {
          if (!pathname.startsWith("/redeem") && !pathname.startsWith("/auth/pending")) {
            return NextResponse.redirect(new URL("/redeem", req.url))
          }
        } else {
          if (!pathname.startsWith("/auth/pending")) {
            return NextResponse.redirect(new URL("/auth/pending", req.url))
          }
        }
      }
    }

    return NextResponse.next()
  },
  {
    callbacks: {
      authorized: ({ token }) => !!token,
    },
    pages: {
      signIn: "/auth/signin",
    },
  }
)

// Guard /admin/* for both shells (legacy and Studio P2 admin). Nobody signed in goes to sign-in and comes back; a signed-in account that is not an admin
// (per isAdminEmail: ADMIN_EMAILS when STUDIO_API_HARDENING_V1_ENABLED is "true", DEV_BYPASS_EMAIL otherwise) goes to Studio. app/admin/layout.tsx repeats the
// admin check on the server and requires live DB approval before rendering. The API routes keep their own checks.
const adminGuarded = withAuth(
  function adminMiddleware(req) {
    const email = (req as any).nextauth.token?.email
    // STUDIO_API_HARDENING_V1_ENABLED: on, ADMIN_EMAILS only; off, DEV_BYPASS_EMAIL as before.
    if (!isAdminEmail(email, {
      STUDIO_API_HARDENING_V1_ENABLED: process.env.STUDIO_API_HARDENING_V1_ENABLED,
      DEV_BYPASS_EMAIL: process.env.DEV_BYPASS_EMAIL,
      ADMIN_EMAILS: process.env.ADMIN_EMAILS,
    })) {
      return NextResponse.redirect(new URL("/builder", req.url))
    }
    return NextResponse.next()
  },
  {
    callbacks: {
      authorized: ({ token }) => !!token,
    },
    pages: {
      signIn: "/auth/signin",
    },
  }
)

export default function middleware(req: NextRequestWithAuth, event: NextFetchEvent) {
  const pathname = req.nextUrl.pathname
  if (pathname === "/admin" || pathname.startsWith("/admin/")) {
    return adminGuarded(req, event)
  }
  if (pathname === "/usage" || pathname.startsWith("/usage/")) {
    return typeof process !== "undefined" && process.env.NEXT_PUBLIC_STUDIO_USAGE_PAGE === "true"
      ? guarded(req, event)
      : NextResponse.next()
  }
  return guarded(req, event)
}

export const config = {
  matcher: [
    "/dashboard/:path*",
    "/builder/:path*",
    "/studio/:path*",
    "/knowledge/:path*",
    "/billing/:path*",
    "/usage/:path*",
    "/settings/:path*",
    "/redeem",
    "/admin/:path*",
  ],
}
