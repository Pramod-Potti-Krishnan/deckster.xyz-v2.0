// Shared published-deck revocation, snapshot reaping, Q&A teardown, and
// session row-locking primitives (Piece 058: STUDIO_CLOSE_DECK_ENABLED).
//
// SERVER ONLY.

import { prisma } from '@/lib/prisma';
import {
  deletePresentationSnapshot,
  isStudioUnpublishAlwaysClosesEnabled,
  retryDeleteStaleSnapshots,
} from '@/lib/publish/layout';
import { isLegacyCorpusStatus } from '@/lib/publish/qa-corpus';
import { getResearcherBaseUrl } from '@/lib/publish/service-urls';

export const STUDIO_CLOSE_DECK_FLAG = 'STUDIO_CLOSE_DECK_ENABLED';

/** Exact "true" server-side gate (default OFF). Always false in browser contexts. */
export function isStudioCloseDeckEnabled(
  env: Record<string, string | undefined> | null | undefined = process.env,
): boolean {
  if (typeof window !== 'undefined') return false;
  return Boolean(env && env[STUDIO_CLOSE_DECK_FLAG] === 'true');
}

export interface LockedChatSession {
  id: string;
  userId: string;
  status: string;
}

type SessionRowLockClient = {
  $transaction?: <T>(fn: (tx: any) => Promise<T>) => Promise<T>;
};

/**
 * Acquire an exclusive PostgreSQL row lock on `fe_chat_sessions(id)` inside a
 * transaction so concurrent publish commits, closing writes, deleted commits,
 * and session PATCHes serialize on the exact same session row (Piece 058).
 */
export async function withSessionRowLock<T>(
  prismaClient: SessionRowLockClient,
  sessionId: string,
  fn: (tx: any, lockedSession: LockedChatSession | null) => Promise<T>,
): Promise<T> {
  if (typeof prismaClient?.$transaction !== 'function') {
    throw new Error('Session row lock transaction unavailable');
  }
  return prismaClient.$transaction(async (tx: any) => {
    if (typeof tx?.$queryRaw !== 'function') {
      throw new Error('Session row lock raw query unavailable');
    }
    const rows = (await tx.$queryRaw`
      SELECT id, user_id, status
      FROM fe_chat_sessions
      WHERE id = ${sessionId}
      FOR UPDATE
    `) as Array<{ id: string; user_id: string; status: string }>;
    const row = Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
    const lockedSession: LockedChatSession | null = row
      ? { id: row.id, userId: row.user_id, status: row.status }
      : null;
    return fn(tx, lockedSession);
  });
}

export interface ParkedDeckCreateData {
  slug: string;
  userId: string;
  sessionId: string;
  sourcePresentationId: string;
  snapshotPresentationId: string;
  title: string;
  slideCount: number;
  sourceUpdatedAt: string | null;
}

/**
 * Park an orphan publish snapshot on the owned closing/deleted session while
 * holding the shared `fe_chat_sessions` row lock (CA2-2539 §D.2).
 *
 * - If no `PublishedDeck` row exists yet and `createParkedRow` is supplied
 *   (first publish racing Delete), creates a revoked, unlisted, no-passcode,
 *   downloads-and-Q&A-disabled, no-corpus row with `staleSnapshotIds: [snapshotId]`
 *   and hands out no link.
 * - If a `PublishedDeck` row already exists, preserves its contents and appends
 *   `snapshotId` once under the existing 052 optimistic `version` check.
 */
export async function parkClosingOrphanSnapshot(
  tx: any,
  {
    sessionId,
    snapshotId,
    createParkedRow,
  }: {
    sessionId: string;
    snapshotId: string;
    createParkedRow?: ParkedDeckCreateData;
  },
): Promise<string | null> {
  const curDeck = await tx.publishedDeck.findUnique({ where: { sessionId } });
  if (!curDeck) {
    if (!createParkedRow) return null;
    const created = await tx.publishedDeck.create({
      data: {
        slug: createParkedRow.slug,
        userId: createParkedRow.userId,
        sessionId: createParkedRow.sessionId,
        sourcePresentationId: createParkedRow.sourcePresentationId,
        snapshotPresentationId: createParkedRow.snapshotPresentationId,
        title: createParkedRow.title,
        slideCount: createParkedRow.slideCount,
        sourceUpdatedAt: createParkedRow.sourceUpdatedAt,
        visibility: 'unlisted',
        passcodeHash: null,
        allowPdf: false,
        allowPptx: false,
        qaEnabled: false,
        qaAutoAnswer: false,
        qaCorpusStatus: 'none',
        qaCorpusVersion: null,
        revokedAt: new Date(),
        staleSnapshotIds: [snapshotId],
      },
    });
    return created.id as string;
  }

  let current = curDeck;
  for (let attempt = 0; attempt < 5; attempt++) {
    const curStale = Array.isArray(current.staleSnapshotIds) ? current.staleSnapshotIds : [];
    if (curStale.includes(snapshotId)) {
      return current.id as string;
    }
    const res = await tx.publishedDeck.updateMany({
      where: { id: current.id, version: current.version },
      data: {
        staleSnapshotIds: [...curStale, snapshotId],
        version: { increment: 1 },
      },
    });
    if (res.count > 0) {
      return current.id as string;
    }
    const fresh = await tx.publishedDeck.findUnique({ where: { id: current.id } });
    if (!fresh) return null;
    current = fresh;
  }
  throw new Error('Could not park orphan snapshot under version check');
}

/**
 * Attempt external Layout removal of a previously committed parked orphan
 * snapshot after releasing the row lock (CA2-2539 §D.2):
 *
 * - On confirmed removal: clear ONLY `snapshotId` under the 052 version check.
 * - On failure or uncertain removal: re-lock the session and re-read its
 *   publication. If `snapshotId` is still pending and the session is `deleted`,
 *   restore `closing` so the owner sees "Retry deletion". Leave `closing` as it
 *   is, and never resurrect a card whose ID was already cleared by another retry.
 */
export async function settleClosingOrphanSnapshot(
  prismaClient: SessionRowLockClient,
  {
    sessionId,
    userId,
    snapshotId,
    parkedDeckId,
  }: {
    sessionId: string;
    userId: string;
    snapshotId: string;
    parkedDeckId: string | null;
  },
): Promise<{ removed: boolean }> {
  let removed = false;
  try {
    const res = await deletePresentationSnapshot(snapshotId, userId);
    removed = res?.ok === true;
  } catch {
    removed = false;
  }

  if (!parkedDeckId) {
    return { removed };
  }

  if (removed) {
    await withSessionRowLock(prismaClient, sessionId, async (tx) => {
      for (let attempt = 0; attempt < 5; attempt++) {
        const fresh = await tx.publishedDeck.findUnique({ where: { id: parkedDeckId } });
        if (!fresh || !Array.isArray(fresh.staleSnapshotIds) || !fresh.staleSnapshotIds.includes(snapshotId)) {
          return;
        }
        const res = await tx.publishedDeck.updateMany({
          where: { id: fresh.id, version: fresh.version },
          data: {
            staleSnapshotIds: fresh.staleSnapshotIds.filter((sid: string) => sid !== snapshotId),
            version: { increment: 1 },
          },
        });
        if (res.count > 0) return;
      }
    }).catch(() => {});
    return { removed: true };
  }

  await withSessionRowLock(prismaClient, sessionId, async (tx, locked) => {
    if (!locked || locked.userId !== userId || locked.status !== 'deleted') {
      return;
    }
    const fresh = await tx.publishedDeck.findUnique({ where: { sessionId } });
    const stillPending = Boolean(
      fresh &&
      Array.isArray(fresh.staleSnapshotIds) &&
      fresh.staleSnapshotIds.includes(snapshotId),
    );
    if (stillPending) {
      await tx.chatSession.update({
        where: { id: sessionId },
        data: { status: 'closing', updatedAt: new Date() },
      });
    }
  });
  return { removed: false };
}

export function hasPendingQaCorpus(deck: {
  qaEnabled?: boolean | null;
  qaCorpusStatus?: string | null;
  qaCorpusVersion?: number | null;
}): boolean {
  const status = typeof deck.qaCorpusStatus === 'string' ? deck.qaCorpusStatus.trim() : '';
  return Boolean(
    deck.qaEnabled === true ||
    (status && status !== 'none') ||
    (deck.qaCorpusVersion !== null && deck.qaCorpusVersion !== undefined),
  );
}

export const QA_CORPUS_CLOSE_DELETE_TIMEOUT_MS = 10_000;

/**
 * Strict Researcher Q&A corpus deletion for the close-deck path (CA2-2552 §B, CA2-2563 §B.1):
 * - Always sends DELETE /api/v1/qa/corpus/{qaCorpusId} for any PublishedDeck row.
 * - Enforces a 10-second timeout (`QA_CORPUS_CLOSE_DELETE_TIMEOUT_MS`) via AbortController
 *   with timer cleanup in `finally`; timeout aborts the fetch and fails closed identically
 *   to any other error.
 * - Requires HTTP 2xx AND parsed JSON `{ deleted: true }` to confirm removal.
 * - Only when the deck row shows NO Q&A signs (`allowNotFound: true`) does HTTP 404
 *   count as "nothing there" (service without Q&A routes); every other failure
 *   (500/503/network/timeout/missing config/200 {deleted: false}/missing field/non-JSON) fails closed.
 */
async function deleteQaCorpusForClose(
  qaCorpusId: string,
  {
    allowNotFound,
    timeoutMs = QA_CORPUS_CLOSE_DELETE_TIMEOUT_MS,
  }: { allowNotFound: boolean; timeoutMs?: number },
): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    const apiKey = process.env.KNOWLEDGE_API_KEY;
    if (apiKey) headers['X-API-Key'] = apiKey;
    const response = await fetch(
      `${getResearcherBaseUrl()}/api/v1/qa/corpus/${encodeURIComponent(qaCorpusId)}`,
      { method: 'DELETE', headers, signal: controller.signal, cache: 'no-store' },
    );
    if (response.status === 404) {
      return allowNotFound;
    }
    if (!response.ok) {
      return false;
    }
    let data: unknown = null;
    try {
      data = await response.json();
    } catch {
      return false;
    }
    return Boolean(
      data &&
      typeof data === 'object' &&
      !Array.isArray(data) &&
      (data as { deleted?: unknown }).deleted === true,
    );
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export const UNPUBLISH_LOCK_TIMEOUT_MS = 3_000;
export const UNPUBLISH_MAX_ATTEMPTS = 3;
export const UNPUBLISH_RETRY_DELAY_MS = 1_000;
export const LINK_STILL_OPEN_CODE = 'LINK_STILL_OPEN' as const;
export const LINK_STILL_OPEN_ERROR = 'The link is still open. Please try again.';

export interface RevokePublishedDeckInput {
  prismaClient?: any;
  deck: {
    id: string;
    userId?: string;
    slug?: string;
    version: number;
    snapshotPresentationId: string;
    staleSnapshotIds: string[];
    qaEnabled?: boolean;
    qaAutoAnswer?: boolean;
    qaCorpusStatus: string;
    qaCorpusVersion?: number | null;
    revokedAt?: Date | null;
  };
  ownerUserId: string;
  /** Keep an existing revokedAt timestamp when retrying cleanup during close-deck. */
  preserveRevokedAt?: boolean;
  /** Await Researcher Q&A corpus deletion and report strict qaTornDown status. */
  awaitQaTeardown?: boolean;
}

export type RevokePublishedDeckResult =
  | {
      ok: true;
      deck: any;
      snapshotDeleted: boolean;
      remainingStale: number;
      qaTornDown: boolean;
    }
  | {
      ok: false;
      status: 404 | 409 | 500 | 503;
      error: string;
      code?: typeof LINK_STILL_OPEN_CODE;
    };

async function revokePublishedDeckAlwaysCloses({
  prismaClient = prisma,
  deck,
  ownerUserId,
  preserveRevokedAt = false,
  awaitQaTeardown = false,
}: RevokePublishedDeckInput): Promise<RevokePublishedDeckResult> {
  const targetId = deck.id;
  const targetOwnerId = deck.userId ?? ownerUserId;
  const targetSlug = deck.slug;
  const targetVersion = deck.version;
  const targetSnapshotId = deck.snapshotPresentationId;
  const startedAlreadyRevoked = Boolean(deck.revokedAt);

  const matchesIdentity = (row: any): boolean => {
    if (!row || row.id !== targetId) return false;
    if (row.userId !== undefined && row.userId !== targetOwnerId) return false;
    if (targetSlug !== undefined && row.slug !== targetSlug) return false;
    if (row.snapshotPresentationId !== targetSnapshotId) return false;
    return true;
  };

  const isSameLivePublication = (row: any): boolean =>
    matchesIdentity(row) && !row.revokedAt && row.version === targetVersion;

  const isConfirmedTargetRevocation = (row: any): boolean => {
    if (!matchesIdentity(row) || !row.revokedAt) return false;
    if (!startedAlreadyRevoked) return true;
    const stale = Array.isArray(row.staleSnapshotIds) ? row.staleSnapshotIds : [];
    return row.version > targetVersion || !targetSnapshotId || stale.includes(targetSnapshotId);
  };

  let current = deck;
  let confirmedRevoked: any = null;

  for (let attempt = 0; attempt < UNPUBLISH_MAX_ATTEMPTS; attempt++) {
    const existingStale = Array.isArray(current.staleSnapshotIds) ? current.staleSnapshotIds : [];
    const stagedStale = targetSnapshotId
      ? Array.from(new Set([...existingStale, targetSnapshotId]))
      : Array.from(new Set(existingStale));

    const updateData = {
      revokedAt: preserveRevokedAt && current.revokedAt ? current.revokedAt : new Date(),
      ...(awaitQaTeardown
        ? {}
        : {
            qaCorpusStatus: 'none',
            qaCorpusVersion: null,
          }),
      ...(isLegacyCorpusStatus(current.qaCorpusStatus) ? { qaAutoAnswer: false } : {}),
      staleSnapshotIds: stagedStale,
      version: { increment: 1 },
    };

    let writeCount = 0;
    let writeFailed = false;
    try {
      if (typeof prismaClient?.$transaction !== 'function') {
        throw new Error('Closing write transaction unavailable');
      }
      const res = await prismaClient.$transaction(async (tx: any) => {
        if (typeof tx?.$executeRaw !== 'function') {
          throw new Error('Closing write lock_timeout unavailable');
        }
        await tx.$executeRaw`SELECT set_config('lock_timeout', '3000', true)`;
        return tx.publishedDeck.updateMany({
          where: {
            id: current.id,
            version: current.version,
            ...(current.userId !== undefined ? { userId: targetOwnerId } : {}),
            ...(targetSlug !== undefined ? { slug: targetSlug } : {}),
            snapshotPresentationId: targetSnapshotId,
          },
          data: updateData,
        });
      });
      writeCount = res?.count ?? 0;
    } catch {
      writeFailed = true;
    }

    if (!writeFailed && writeCount > 0) {
      let readBack: any = null;
      try {
        readBack = await prismaClient.publishedDeck.findUnique({ where: { id: targetId } });
      } catch {
        return { ok: false, status: 503, code: LINK_STILL_OPEN_CODE, error: LINK_STILL_OPEN_ERROR };
      }
      if (!readBack) {
        return { ok: false, status: 503, code: LINK_STILL_OPEN_CODE, error: LINK_STILL_OPEN_ERROR };
      }
      if (!matchesIdentity(readBack)) {
        return { ok: false, status: 409, error: 'Publish state changed, please retry' };
      }
      if (!readBack.revokedAt) {
        return { ok: false, status: 503, code: LINK_STILL_OPEN_CODE, error: LINK_STILL_OPEN_ERROR };
      }
      confirmedRevoked = readBack;
      break;
    }

    if (attempt < UNPUBLISH_MAX_ATTEMPTS - 1) {
      await new Promise((resolve) => setTimeout(resolve, UNPUBLISH_RETRY_DELAY_MS));
    }

    let fresh: any = null;
    try {
      fresh = await prismaClient.publishedDeck.findUnique({ where: { id: targetId } });
    } catch {
      return { ok: false, status: 503, code: LINK_STILL_OPEN_CODE, error: LINK_STILL_OPEN_ERROR };
    }
    if (!fresh) {
      return { ok: false, status: 404, error: 'Published deck not found' };
    }
    if (fresh.revokedAt) {
      if (isConfirmedTargetRevocation(fresh)) {
        confirmedRevoked = fresh;
        break;
      }
      if (!matchesIdentity(fresh)) {
        return { ok: false, status: 409, error: 'Publish state changed, please retry' };
      }
      current = fresh;
      continue;
    }
    if (!isSameLivePublication(fresh)) {
      return { ok: false, status: 409, error: 'Publish state changed, please retry' };
    }
    current = fresh;
  }

  if (!confirmedRevoked) {
    return {
      ok: false,
      status: 503,
      code: LINK_STILL_OPEN_CODE,
      error: LINK_STILL_OPEN_ERROR,
    };
  }

  // Confirmed revocation read back; now start all snapshot deletions together in parallel (bounded at 10s).
  const idsToReap = Array.from(
    new Set(Array.isArray(confirmedRevoked.staleSnapshotIds) ? confirmedRevoked.staleSnapshotIds : []),
  ) as string[];
  const stillStale =
    idsToReap.length > 0 ? await retryDeleteStaleSnapshots(idsToReap, targetId, ownerUserId) : [];
  const confirmedGone = new Set(idsToReap.filter((sid) => !stillStale.includes(sid)));

  if (confirmedGone.size > 0) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const fresh =
        attempt === 0
          ? confirmedRevoked
          : await prismaClient.publishedDeck.findUnique({ where: { id: targetId } }).catch(() => null);
      if (!fresh || !fresh.revokedAt || !matchesIdentity(fresh)) {
        break;
      }
      const curStale = Array.isArray(fresh.staleSnapshotIds) ? fresh.staleSnapshotIds : [];
      const nextStale = curStale.filter((sid: string) => !confirmedGone.has(sid));
      if (nextStale.length === curStale.length) {
        break;
      }
      const updated = await prismaClient.publishedDeck
        .updateMany({
          where: { id: fresh.id, version: fresh.version },
          data: {
            staleSnapshotIds: nextStale,
            version: { increment: 1 },
          },
        })
        .catch(() => ({ count: 0 }));
      if (updated.count > 0) break;
    }
  }

  let revoked: any = null;
  try {
    revoked = await prismaClient.publishedDeck.findUnique({ where: { id: targetId } });
  } catch {
    return { ok: false, status: 503, code: LINK_STILL_OPEN_CODE, error: LINK_STILL_OPEN_ERROR };
  }
  if (!revoked) {
    return { ok: false, status: 503, code: LINK_STILL_OPEN_CODE, error: LINK_STILL_OPEN_ERROR };
  }
  if (!revoked.revokedAt || !matchesIdentity(revoked)) {
    return { ok: false, status: 409, error: 'Publish state changed, please retry' };
  }

  const remainingStale = Array.isArray(revoked.staleSnapshotIds)
    ? revoked.staleSnapshotIds.length
    : 0;
  const snapshotDeleted = remainingStale === 0;

  let qaTornDown = true;
  let finalDeck = revoked;
  if (awaitQaTeardown) {
    const hadQaSigns = hasPendingQaCorpus(deck) || hasPendingQaCorpus(revoked);
    const deletedCorpus = await deleteQaCorpusForClose(revoked.id, {
      allowNotFound: !hadQaSigns,
    });
    if (!deletedCorpus) {
      qaTornDown = false;
    } else if (hadQaSigns) {
      let savedCompletion = false;
      let qaCurrent = revoked;
      try {
        for (let attempt = 0; attempt < 2 && !savedCompletion; attempt++) {
          if (!qaCurrent.revokedAt || !matchesIdentity(qaCurrent)) {
            return { ok: false, status: 409, error: 'Publish state changed, please retry' };
          }
          const cleared = await prismaClient.publishedDeck.updateMany({
            where: { id: qaCurrent.id, version: qaCurrent.version },
            data: {
              qaEnabled: false,
              qaAutoAnswer: false,
              qaCorpusStatus: 'none',
              qaCorpusVersion: null,
              version: { increment: 1 },
            },
          });
          if (cleared.count > 0) {
            savedCompletion = true;
            const afterClear = await prismaClient.publishedDeck.findUnique({ where: { id: qaCurrent.id } });
            if (!afterClear) {
              return { ok: false, status: 503, code: LINK_STILL_OPEN_CODE, error: LINK_STILL_OPEN_ERROR };
            }
            if (!afterClear.revokedAt || !matchesIdentity(afterClear)) {
              return { ok: false, status: 409, error: 'Publish state changed, please retry' };
            }
            finalDeck = afterClear;
            break;
          }
          const fresh = await prismaClient.publishedDeck.findUnique({ where: { id: qaCurrent.id } });
          if (!fresh) break;
          qaCurrent = fresh;
        }
      } catch {
        savedCompletion = false;
      }
      qaTornDown = savedCompletion;
    }
  }

  return {
    ok: true,
    deck: finalDeck,
    snapshotDeleted,
    remainingStale,
    qaTornDown,
  };
}

/**
 * Extracted Unpublish / revocation core (Piece 058):
 * 1. Marks the PublishedDeck revoked and parks the live snapshot ID (plus any
 *    carried-over backlog) in `staleSnapshotIds` under the existing 052
 *    optimistic `version` CAS (retrying once on lost CAS, 409 if contended).
 * 2. Reaps the parked snapshot(s) on the Layout Service with verified owner
 *    forwarding and tidies confirmed-deleted IDs out of `staleSnapshotIds`.
 * 3. Optionally awaits Researcher Q&A corpus teardown (close-deck path) so the
 *    caller can require strict cleanup confirmation before marking `deleted`.
 */
export async function revokePublishedDeck({
  prismaClient = prisma,
  deck,
  ownerUserId,
  preserveRevokedAt = false,
  awaitQaTeardown = false,
}: RevokePublishedDeckInput): Promise<RevokePublishedDeckResult> {
  if (isStudioUnpublishAlwaysClosesEnabled()) {
    return revokePublishedDeckAlwaysCloses({
      prismaClient,
      deck,
      ownerUserId,
      preserveRevokedAt,
      awaitQaTeardown,
    });
  }

  let current = deck;
  let revokedCount = 0;

  for (let attempt = 0; attempt < 2 && revokedCount === 0; attempt++) {
    const carriedStale = await retryDeleteStaleSnapshots(
      current.staleSnapshotIds,
      deck.id,
      ownerUserId,
    );
    const toReap = current.snapshotPresentationId;
    const stagedStale = toReap
      ? Array.from(new Set([...carriedStale, toReap]))
      : carriedStale;

    const res = await prismaClient.publishedDeck.updateMany({
      where: { id: current.id, version: current.version },
      data: {
        revokedAt: preserveRevokedAt && current.revokedAt ? current.revokedAt : new Date(),
        ...(awaitQaTeardown
          ? {}
          : {
              qaCorpusStatus: 'none',
              qaCorpusVersion: null,
            }),
        ...(isLegacyCorpusStatus(current.qaCorpusStatus) ? { qaAutoAnswer: false } : {}),
        staleSnapshotIds: stagedStale,
        version: { increment: 1 },
      },
    });
    revokedCount = res.count;
    if (revokedCount === 0) {
      const fresh = await prismaClient.publishedDeck.findUnique({ where: { id: deck.id } });
      if (!fresh) {
        return { ok: false, status: 404, error: 'Published deck not found' };
      }
      current = fresh;
    }
  }

  if (revokedCount === 0) {
    return { ok: false, status: 409, error: 'Publish state changed, please retry' };
  }

  const revokedSnapshotId = current.snapshotPresentationId;
  let snapshotDeleted = true;
  if (revokedSnapshotId) {
    const { ok } = await deletePresentationSnapshot(revokedSnapshotId, ownerUserId);
    snapshotDeleted = ok;
    if (ok) {
      const fresh = await prismaClient.publishedDeck.findUnique({ where: { id: deck.id } });
      if (fresh && Array.isArray(fresh.staleSnapshotIds) && fresh.staleSnapshotIds.includes(revokedSnapshotId)) {
        await prismaClient.publishedDeck
          .updateMany({
            where: { id: deck.id, version: fresh.version },
            data: {
              staleSnapshotIds: fresh.staleSnapshotIds.filter((sid: string) => sid !== revokedSnapshotId),
              version: { increment: 1 },
            },
          })
          .catch(() => {});
      }
    }
  }

  const revoked = await prismaClient.publishedDeck.findUnique({ where: { id: deck.id } });
  if (!revoked) {
    return { ok: false, status: 500, error: 'Internal server error' };
  }

  const remainingStale = Array.isArray(revoked.staleSnapshotIds)
    ? revoked.staleSnapshotIds.length
    : 0;
  if (remainingStale > 0) snapshotDeleted = false;

  let qaTornDown = true;
  let finalDeck = revoked;
  if (awaitQaTeardown) {
    const hadQaSigns = hasPendingQaCorpus(deck) || hasPendingQaCorpus(revoked);
    const deletedCorpus = await deleteQaCorpusForClose(revoked.id, {
      allowNotFound: !hadQaSigns,
    });
    if (!deletedCorpus) {
      qaTornDown = false;
    } else if (hadQaSigns) {
      let savedCompletion = false;
      let qaCurrent = revoked;
      try {
        for (let attempt = 0; attempt < 2 && !savedCompletion; attempt++) {
          const cleared = await prismaClient.publishedDeck.updateMany({
            where: { id: qaCurrent.id, version: qaCurrent.version },
            data: {
              qaEnabled: false,
              qaAutoAnswer: false,
              qaCorpusStatus: 'none',
              qaCorpusVersion: null,
              version: { increment: 1 },
            },
          });
          if (cleared.count > 0) {
            savedCompletion = true;
            const afterClear = await prismaClient.publishedDeck.findUnique({ where: { id: qaCurrent.id } });
            if (afterClear) finalDeck = afterClear;
            break;
          }
          const fresh = await prismaClient.publishedDeck.findUnique({ where: { id: qaCurrent.id } });
          if (!fresh) break;
          qaCurrent = fresh;
        }
      } catch {
        savedCompletion = false;
      }
      qaTornDown = savedCompletion;
    }
  }

  return {
    ok: true,
    deck: finalDeck,
    snapshotDeleted,
    remainingStale,
    qaTornDown,
  };
}
