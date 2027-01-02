import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { prisma } from '@/lib/prisma';
import { isAdminEmail } from '@/lib/api-hardening-core';
import { requireApprovedUser } from '@/lib/api-hardening';
import { isStudioAccountGuardsEnabled } from '@/lib/studio-account-guards';

export async function POST(request: NextRequest) {
  try {
    // Check authentication
    const session = await getServerSession(authOptions);

    if (!session || !session.user || (isStudioAccountGuardsEnabled() && (typeof session.user.id !== 'string' || !session.user.id.trim()))) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }

    // Check if user is admin
    // STUDIO_API_HARDENING_V1_ENABLED: on, admin = ADMIN_EMAILS only (DEV_BYPASS_EMAIL no longer doubles as admin); off, unchanged.
    const isAdmin = isAdminEmail(session.user.email);

    if (!isAdmin) {
      return NextResponse.json(
        { error: 'Forbidden - Admin access required' },
        { status: 403 }
      );
    }

    const notApproved = await requireApprovedUser();
    if (notApproved) return notApproved;

    // Get request body
    const body = await request.json();
    const { userId, approved } = body;

    if (!userId || typeof approved !== 'boolean') {
      return NextResponse.json(
        { error: 'Invalid request body' },
        { status: 400 }
      );
    }

    if (isStudioAccountGuardsEnabled()) {
      if (typeof userId !== 'string' || !userId.trim()) {
        return NextResponse.json(
          { error: 'Invalid request body' },
          { status: 400 }
        );
      }
      if (approved === false && userId.trim() === session.user.id.trim()) {
        return NextResponse.json(
          { error: 'Invalid request body' },
          { status: 400 }
        );
      }
    }

    // Update user approval status
    const updatedUser = await prisma.user.update({
      where: { id: userId },
      data: {
        approved,
        approvedAt: approved ? new Date() : null,
        approvedBy: approved ? session.user.email : null,
      },
    });

    return NextResponse.json({
      success: true,
      user: {
        id: updatedUser.id,
        email: updatedUser.email,
        approved: updatedUser.approved,
      },
    });
  } catch (error) {
    console.error('Error updating user approval:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
