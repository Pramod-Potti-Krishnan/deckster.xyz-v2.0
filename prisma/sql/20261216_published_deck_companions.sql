CREATE TABLE IF NOT EXISTS "fe_published_deck_companions" (
  "published_deck_id" TEXT PRIMARY KEY REFERENCES "fe_published_decks"("id") ON DELETE CASCADE,
  "answer_enabled" BOOLEAN NOT NULL DEFAULT false,
  "present_enabled" BOOLEAN NOT NULL DEFAULT false,
  "companion_id" TEXT NOT NULL DEFAULT 'felix',
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE "fe_published_deck_companions" ENABLE ROW LEVEL SECURITY;
