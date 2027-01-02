import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth-options'
import { getUserSubscription } from '@/lib/stripe/stripe-utils'
import { prisma } from '@/lib/prisma'

export async function GET() {
  const session = await getServerSession(authOptions)

  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const subscription = await getUserSubscription(session.user.id)

  if (process.env.NEXT_PUBLIC_STUDIO_INVITE_ONLY_ACCESS_ENABLED === 'true') {
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { stripeCustomerId: true },
    })
    const userCustomerId = typeof user?.stripeCustomerId === 'string' ? user.stripeCustomerId.trim() : ''
    const subCustomerId = typeof subscription?.stripeCustomerId === 'string' ? subscription.stripeCustomerId.trim() : ''
    const hasActiveStatus = subscription?.status === 'active' || subscription?.status === 'trialing'
    const canManage = Boolean(
      subscription &&
      hasActiveStatus &&
      userCustomerId.length > 0 &&
      subCustomerId.length > 0 &&
      subCustomerId === userCustomerId,
    )
    const safeSubscription = subscription
      ? {
          status: subscription.status,
          tier: subscription.tier,
          billingCycle: subscription.billingCycle,
          currentPeriodEnd: subscription.currentPeriodEnd,
          cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
        }
      : null
    return NextResponse.json({ subscription: safeSubscription, canManage })
  }

  return NextResponse.json({ subscription })
}
