/**
 * POST /api/narration/speak — closed for this release.
 *
 * Public answer and announcement synthesis is disabled and returns 404 before
 * any request parsing, database lookup, storage access, or vendor TTS work.
 * Reintroduction requires a cost gate and deck opt-in.
 */

import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function POST() {
  return NextResponse.json({ error: 'Not found' }, { status: 404 });
}
