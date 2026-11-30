import 'server-only'
import type { PrismaClient } from '@prisma/client'
import {
  DECK_BINDING_SLOTS,
  isDeckBindingAccountId,
  isDeckBindingPresentationId,
  isStudioDeckBindingsWriteEnabled,
  upsertDeckBinding,
  type DeckBindings,
} from '@/lib/studio-deck-bindings'

/** Constructed only inside the signed Director service reader, never from a request body. */
export type VerifiedDirectorSessionSnapshot = {
  sessionId: string
  userId: string
  slots: Readonly<DeckBindings>
  verifiedBy: 'director_service'
}

/** W1 and W2 share one adapter once the signed Director reader supplies the snapshot. */
export async function syncVerifiedDirectorSessionBindings(
  db: Pick<PrismaClient, '$transaction'>,
  owner: { sessionId: string; userId: string },
  snapshot: VerifiedDirectorSessionSnapshot,
): Promise<void> {
  if (!isStudioDeckBindingsWriteEnabled()) return
  if (snapshot?.verifiedBy !== 'director_service' || snapshot.sessionId !== owner.sessionId
    || snapshot.userId !== owner.userId || !owner.sessionId || !isDeckBindingAccountId(owner.userId)
    || !snapshot.slots || typeof snapshot.slots !== 'object' || Array.isArray(snapshot.slots)) {
    throw new Error('deck_binding_snapshot_unverified')
  }

  const entries = Object.entries(snapshot.slots)
  if (entries.some(([slot, id]) => !DECK_BINDING_SLOTS.some(allowed => allowed === slot)
    || !isDeckBindingPresentationId(id))) throw new Error('deck_binding_snapshot_invalid')
  if (entries.length === 0) return

  await db.$transaction(async tx => {
    for (const slot of DECK_BINDING_SLOTS) {
      const presentationId = snapshot.slots[slot]
      if (presentationId) await upsertDeckBinding(tx, { ...owner, slot, presentationId, source: 'director_sync' })
    }
  })
}
