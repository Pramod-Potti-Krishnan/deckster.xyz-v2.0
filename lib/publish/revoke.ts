// Shared published-deck revocation, snapshot reaping, Q&A teardown, and
// session row-locking primitives (Piece 058: STUDIO_CLOSE_DECK_ENABLED).
//
// SERVER ONLY.

import { prisma } from '@/lib/prisma';
import {
  deletePresentationSnapshot,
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

export interface RevokePublishedDeckInput {
  prismaClient?: any;
  deck: {
    id: string;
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
      status: 404 | 409 | 500;
      error: string;
    };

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
