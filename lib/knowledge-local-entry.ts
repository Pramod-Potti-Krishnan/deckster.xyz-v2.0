// "This computer" as a real source on the Knowledge page (WP-7b). No switch of its own: the page shows it only where it can be used, which is where the page is live
// (NEXT_PUBLIC_STUDIO_KNOWLEDGE_LIVE, lib/studio-sections-v2.ts) AND the chat sends the chosen folder's files (NEXT_PUBLIC_STUDIO_KNOWLEDGE_SEARCH, lib/studio-knowledge-search.ts, WP-8).
// With only the live switch on, a folder would show as connected and never be searched, so "This computer" stays the Coming-soon notice it is today. Both switches only count inside the Studio v4 shell.
import { studioKnowledgeLiveOn } from '@/lib/studio-sections-v2'
import { studioKnowledgeSearchOn } from '@/lib/studio-knowledge-search'

export const knowledgeLocalEntryOn = (): boolean => studioKnowledgeLiveOn() && studioKnowledgeSearchOn()
