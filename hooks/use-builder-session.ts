"use client"

import { useState, useEffect, useRef, useCallback } from "react"
import { useRouter } from "next/navigation"
import { features } from '@/lib/config'
import { getInitializedBuilderHref } from '@/lib/studio-workflow'
import {
  createStudioInitialFreshCanonicalEntry,
  type StudioInitialFreshCanonicalEntry,
  type StudioInitialFreshCreation,
} from '@/lib/studio-initial-stage-owner'
import { debugLog } from '@/lib/debug-log'
import { directorHistoryTimestamp, missingDirectorUserTurns } from '@/lib/director-chat-history'
import { missingDirectorUserTurnsPaired, pairedHistoryReplayIds } from '@/lib/director-chat-history' // CHAT-V2-FIX-R (PK-2012-P slice R, F4; NEXT_PUBLIC_STUDIO_CHAT_V2, default off): a replayed turn that pairs with one of yours is neither added again nor saved again
import { studioChatV2On } from '@/lib/studio-chat-v2' // CHAT-V2-FIX-R
import { chatV2TrailFromRows, chatV2TrailHasDeck, studioChatV2Trail } from '@/lib/studio-chat-v2-trail' // CHAT-V2-FIX-F (PK-2012-P slice F, F3; NEXT_PUBLIC_STUDIO_CHAT_V2, default off): an old deck's saved rows decide the forced replay and the "wasn't saved" line
import { isHistoryReplayId } from '@/lib/director-chat-history' // CHAT-V2-FIX-F: a replayed turn with no twin (msg_hist_…) is saved once, not held
import { getLayoutServiceUrl, LAYOUT_URL_CONFIG_ERROR, LAYOUT_VIEWER_URL_POLICY } from '@/lib/layout-service-client'
import { fetchLayoutWithTicket } from '@/lib/studio-layout-api-ticket' // ROW5-BROWSER-TICKET
import { recoverRestoredLayoutViewerUrls } from '@/lib/layout-viewer-url-policy'
import { type DirectorMessage, type SlideUpdate } from "@/hooks/use-deckster-websocket-v2"
import {
  type DirectorReconnectStatus,
  shouldRequestBuilderSessionConnection,
} from '@/lib/director-reconnect-policy'
import {
  SESSION_CACHE_VERSION,
  sessionCacheKey,
  type CachedSessionState,
} from '@/hooks/use-session-cache'
import { unsavedBuilderSessionKey } from '@/lib/last-builder-session'
import { createSessionWasRefused } from '@/hooks/use-chat-sessions' // SESSIONS-OWNER: whether POST /api/sessions refused the URL's id as another account's chat
import {
  STUDIO_SESSION_HYGIENE_ENABLED,
  decideMissingSession,
  readSessionOrigin,
  type SessionLoadOutcome,
  type StudioSessionProblem,
} from '@/lib/studio-session-hygiene'
import { STUDIO_VOICE_INTERACTIVE_ENABLED } from '@/lib/studio-voice-interactive'
import { STUDIO_BLANK_DECK_LEGACY_ROWS_ENABLED, isLegacyBlankDeckRow } from '@/lib/studio-legacy-blank-deck-row'
import { STUDIO_SESSION_OPEN_READ_ONLY_ENABLED } from '@/lib/studio-open-read-only'
import {
  attachmentsFromPayload,
  type UserChatMessage,
} from '@/lib/user-message-attachments'

/** Private, successful frontend-load receipt for display policy only. It is
 * never persisted or treated as a complete Director history. */
export interface StudioFrontendTranscriptReceipt {
  readonly userId: string
  readonly sessionId: string
  readonly generation: number
  readonly restoredAssistantIds: readonly string[]
}

/** NEXT_PUBLIC_STUDIO_SESSION_OPEN_READ_ONLY: a write that Director's frames make on their own; the persistence hook ignores the mark with the flag off. */
const PASSIVE_WRITE = { passive: true } as const
const CHAT_V2_FIX_F_TRAIL_WRITE = { passive: true, trail: true } as const // CHAT-V2-FIX-F: Director's replay of a turn the saved rows lack goes straight to the save queue (an opened session's quiet period neither holds it nor ends)

interface UseBuilderSessionParams {
  user: any
  isAuthLoading: boolean
  searchParams: ReturnType<typeof import("next/navigation").useSearchParams>
  loadSession: (sessionId: string) => Promise<any>
  /** NEXT_PUBLIC_STUDIO_SESSION_HYGIENE: the same lookup, but it says why there is no row. Unused when the flag is off. */
  loadSessionResult?: (sessionId: string) => Promise<SessionLoadOutcome<any>>
  createSession: (sessionId: string) => Promise<any>
  persistence: {
    queueMessage: (msg: DirectorMessage, userText?: string, options?: { passive?: boolean }) => void
    updateMetadata: (data: any, options?: { passive?: boolean }) => void
    /** NEXT_PUBLIC_STUDIO_SESSION_OPEN_READ_ONLY: an existing session's row has been opened (lib/studio-open-read-only.ts). */
    beginOpenQuiet?: (sessionId: string, row: unknown) => void
    generateTitle: (text: string) => string
  } | null
  // WebSocket methods
  connected: boolean
  connecting: boolean
  reconnectStatus: DirectorReconnectStatus
  ensureConnected: () => boolean
  disconnect: () => void
  clearMessages: () => void
  restoreMessages: (messages: DirectorMessage[], sessionState: any, studioTranscriptRestoredIds?: readonly string[]) => void
  updateCacheUserMessages: (messages: UserChatMessage[]) => void
  messages: DirectorMessage[]
  toast: (opts: any) => any
  isUnsavedSession: boolean
  setIsUnsavedSession: (v: boolean) => void
  // Session ID — lifted to page.tsx so useSessionPersistence gets it synchronously
  currentSessionId: string | null
  setCurrentSessionId: (id: string | null) => void
  // Session-sticky file store name
  setSessionStoreName: (name: string | null) => void
}

export function useBuilderSession({
  user,
  isAuthLoading,
  searchParams,
  loadSession,
  loadSessionResult,
  createSession,
  persistence,
  connected,
  connecting,
  reconnectStatus,
  ensureConnected,
  disconnect,
  clearMessages,
  restoreMessages,
  updateCacheUserMessages,
  messages,
  toast,
  isUnsavedSession,
  setIsUnsavedSession,
  currentSessionId,
  setCurrentSessionId,
  setSessionStoreName,
}: UseBuilderSessionParams) {
  const router = useRouter()
  const builderCacheOwner = user?.id ?? user?.email ?? ''
  const transcriptScopeKey = JSON.stringify([builderCacheOwner, isAuthLoading, searchParams?.get('session_id') ?? null])
  const transcriptScopeRef = useRef({ key: transcriptScopeKey, generation: 0, userIntentSeen: false })
  if (transcriptScopeRef.current.key !== transcriptScopeKey) {
    transcriptScopeRef.current = { key: transcriptScopeKey, generation: transcriptScopeRef.current.generation + 1, userIntentSeen: false }
  }
  const transcriptLoadRequestRef = useRef<object | null>(null)
  const [studioFrontendTranscriptReceipt, setStudioFrontendTranscriptReceipt] = useState<StudioFrontendTranscriptReceipt | null>(null)

  const freshStageAssignmentRef = useRef<{
    userId: string; sessionId: string; sourceRoute: string | null;
    sourceSession: string | null; canonicalSeen: boolean; targetSessionSeen: boolean; retired: boolean;
  } | null>(null)
  const [studioInitialFreshCanonicalEntry, setStudioInitialFreshCanonicalEntry] = useState<StudioInitialFreshCanonicalEntry | null>(null)
  const freshAssignment = freshStageAssignmentRef.current
  if (freshAssignment) {
    const route = searchParams?.get('session_id') ?? null
    if (currentSessionId === freshAssignment.sessionId) freshAssignment.targetSessionSeen = true
    if (isAuthLoading || builderCacheOwner !== freshAssignment.userId
      || (freshAssignment.targetSessionSeen && currentSessionId !== freshAssignment.sessionId)
      || (currentSessionId !== null && currentSessionId !== freshAssignment.sessionId
        && currentSessionId !== freshAssignment.sourceSession)) freshAssignment.retired = true
    if (route === freshAssignment.sessionId) freshAssignment.canonicalSeen = true
    else if (route !== freshAssignment.sourceRoute || freshAssignment.canonicalSeen) freshAssignment.retired = true
  }
  const freshAssignmentContextRef = useRef({ userId: builderCacheOwner, isAuthLoading, currentSessionId, route: searchParams?.get('session_id') ?? null })
  freshAssignmentContextRef.current = { userId: builderCacheOwner, isAuthLoading, currentSessionId, route: searchParams?.get('session_id') ?? null }
  const recordStudioFreshAssignment = useCallback((sessionId: string, creation: StudioInitialFreshCreation) => {
    const context = freshAssignmentContextRef.current
    const assignment = { userId: context.userId, sessionId,
      sourceRoute: context.route, sourceSession: context.currentSessionId,
      canonicalSeen: false, targetSessionSeen: false, retired: false }
    freshStageAssignmentRef.current = assignment
    const receipt = createStudioInitialFreshCanonicalEntry({
      authUserId: context.userId, sessionId, sourceRouteSessionId: assignment.sourceRoute,
      creation, assignmentCurrent: !context.isAuthLoading,
      isCurrentAssignment: () => freshStageAssignmentRef.current === assignment && !assignment.retired,
      restoration: 'none',
    })
    setStudioInitialFreshCanonicalEntry(receipt)
  }, [])

  const currentSessionIdRef = useRef(currentSessionId)

  // A URL-owned session must be considered loading on the first render. React
  // effects share that render's state snapshot, so setting this only inside the
  // async initializer lets the later connection-owner effect run too early.
  const [isLoadingSession, setIsLoadingSession] = useState(() => Boolean(currentSessionId))
  const [isResumedSession, setIsResumedSession] = useState(false)
  const [isCreatingSession, setIsCreatingSession] = useState(false)
  // NEXT_PUBLIC_STUDIO_SESSION_HYGIENE: why the URL's session cannot be opened. Always null with the flag off.
  const [sessionProblem, setSessionProblem] = useState<{ kind: StudioSessionProblem; sessionId: string } | null>(null)
  // SESSIONS-OWNER (13 Nov, REVIEW-1 P2 and DIRECTOR-2): the id the page seeds from the URL is not known to be the caller's own until the start-up pass below has checked it (the caller's own row answered 200, or the create for it was answered 2xx, or the id is a local one this tab minted).
  // SESSIONS-OWNER: the loading safety net below ends "loading" after 10 s whatever is still in flight, so "loading is over" must not be what lets the Director socket open on that id: the connection effect waits for this to clear.
  const [ownerUnconfirmedId, setOwnerUnconfirmedId] = useState<string | null>(() => currentSessionId) // SESSIONS-OWNER: a URL id (the page's first value for the chat id); null on a bare /builder and on session_id=new, so those starts are unchanged
  const confirmSessionOwner = (confirmedId: string) => setOwnerUnconfirmedId(held => (held === confirmedId ? null : held)) // SESSIONS-OWNER: the start-up pass says "this id is the caller's own" (or a local one); the change re-runs the connection effect

  const [userMessages, setUserMessages] = useState<UserChatMessage[]>(() => {
    if (typeof window === 'undefined') return [];
    const cacheOwner = user?.id ?? user?.email ?? '';
    if (isAuthLoading || !cacheOwner) return [];
    const urlParams = new URLSearchParams(window.location.search);
    const sessionId = urlParams.get('session_id');
    if (!sessionId) return [];
    try {
      const cacheKey = sessionCacheKey(cacheOwner, sessionId);
      const cached = sessionStorage.getItem(cacheKey);
      if (cached) {
        const parsed = JSON.parse(cached) as CachedSessionState;
        if (
          parsed.version === SESSION_CACHE_VERSION
          && parsed.ownerUserId === cacheOwner
          && parsed.userMessages?.length > 0
        ) {
          debugLog('⚡ Initialized userMessages from cache:', parsed.userMessages.length);
          return parsed.userMessages;
        }
      }
    } catch (e) {
      console.warn('Failed to restore userMessages from cache:', e);
    }
    return [];
  })

  // Refs
  const lastLoadedSessionRef = useRef<string | null>(null)
  const justCreatedSessionRef = useRef<string | null>(null)
  const hasTitleFromUserMessageRef = useRef(false)
  const hasTitleFromPresentationRef = useRef(false)
  const hasSeenWelcomeRef = useRef(false)
  const userMessageIdsRef = useRef<Set<string>>(new Set())
  const persistedMessageIdsRef = useRef<Set<string>>(new Set())
  const userMessageContentMapRef = useRef<Map<string, string>>(new Map())
  const answeredActionsRef = useRef<Set<string>>(new Set())
  const connectionRequestedSessionRef = useRef<string | null>(null)
  const chatV2FixRUserMessagesRef = useRef(userMessages) // CHAT-V2-FIX-R: your turns as last drawn, for the save effect below (its own inputs stay as they were)
  chatV2FixRUserMessagesRef.current = userMessages // CHAT-V2-FIX-R

  // Keep currentSessionIdRef in sync
  useEffect(() => {
    currentSessionIdRef.current = currentSessionId
    persistedMessageIdsRef.current.clear()
  }, [currentSessionId])

  // Sync user messages to session cache
  useEffect(() => {
    if (userMessages.length > 0) {
      updateCacheUserMessages(userMessages)
    }
  }, [userMessages, updateCacheUserMessages])

  // Retroactive recovery of missing user messages from Director's history
  useEffect(() => {
    if (!currentSessionId || messages.length === 0) return;

    const missingUserMessages = missingDirectorUserTurns(currentSessionId, messages, userMessages);
    if (studioChatV2On()) missingUserMessages.splice(0, missingUserMessages.length, ...missingDirectorUserTurnsPaired(currentSessionId, messages, userMessages)) // CHAT-V2-FIX-R: a replay paired with your own turn (same words, within 2 minutes) is not missing

    if (missingUserMessages.length > 0) {
      debugLog('🔄 [FIX 9] Recovering missing user messages from Director history:', missingUserMessages.length);

      const recoveredMessages = missingUserMessages.map((m: any) => {
        const text = m.payload?.text || m.content || '';
        return {
          id: m.message_id,
          text: text,
          timestamp: directorHistoryTimestamp(m.timestamp),
          attachments: attachmentsFromPayload(m.payload),
        };
      });

      setUserMessages(prev => {
        const existingIds = new Set(prev.map(p => p.id));
        const newMessages = recoveredMessages.filter(rm => !existingIds.has(rm.id));
        if (newMessages.length === 0) return prev;
        debugLog('✅ [FIX 9] Adding recovered user messages to state:', newMessages.length);
        return [...prev, ...newMessages].sort((a, b) => a.timestamp - b.timestamp);
      });

      if (persistence) {
        missingUserMessages.forEach((m: any) => {
          const text = m.payload?.text || m.content || '';
          const attachments = attachmentsFromPayload(m.payload);
          debugLog('💾 [FIX 9] Saving recovered user message to database:', {
            id: m.message_id,
            text: text.substring(0, 50)
          });
          if (studioChatV2On() && isHistoryReplayId(m.message_id)) { persistence.queueMessage({ message_id: m.message_id, session_id: currentSessionId, timestamp: m.timestamp, type: 'chat_message', payload: attachments.length > 0 ? { text, attachments } : { text } } as DirectorMessage, text, CHAT_V2_FIX_F_TRAIL_WRITE); return } // CHAT-V2-FIX-F: a replayed turn of yours with no twin is saved once now, so the trail lives in the saved rows from then on
          persistence.queueMessage({
            message_id: m.message_id,
            session_id: currentSessionId,
            timestamp: m.timestamp,
            type: 'chat_message',
            payload: attachments.length > 0 ? { text, attachments } : { text }
          } as DirectorMessage, text, PASSIVE_WRITE);
        });
      }

      missingUserMessages.forEach((m: any) => {
        userMessageIdsRef.current.add(m.message_id);
        const text = m.payload?.text || m.content || '';
        userMessageContentMapRef.current.set(text.trim().toLowerCase(), m.message_id);
      });

      debugLog('✅ [FIX 9] Recovery complete - recovered', missingUserMessages.length, 'user messages');
    }
  }, [currentSessionId, messages, userMessages, persistence]);

  // Helper to create new session
  const createNewSession = useCallback(async (isCurrent: () => boolean = () => true) => {
    lastLoadedSessionRef.current = null
    const newSessionId = crypto.randomUUID()
    const originScope = transcriptScopeRef.current
    const session = await createSession(newSessionId)
    if (!isCurrent() || transcriptScopeRef.current !== originScope
      || (session && session.id !== newSessionId)) return

    if (session) {
      if (transcriptScopeRef.current === originScope && session.id === newSessionId) {
        recordStudioFreshAssignment(newSessionId, { kind: 'confirmed_new_session', generatedSessionId: newSessionId, confirmedSessionId: session.id })
      }
      setUserMessages([])
      clearMessages()
      setIsResumedSession(false)
      setCurrentSessionId(session.id)
      router.push(`/builder?session_id=${session.id}`)
      debugLog('✅ New session created:', session.id)
    }
  }, [createSession, clearMessages, router])

  // Session initialization - load or create session
  useEffect(() => {
    const initializationScope = transcriptScopeRef.current
    const initializationRequest = {}
    transcriptLoadRequestRef.current = initializationRequest
    let cancelled = false
    const mayContinueInitialization = () => !cancelled
      && transcriptScopeRef.current === initializationScope
      && transcriptLoadRequestRef.current === initializationRequest
    const initializeSession = async () => {
      debugLog('🔍 [SESSION-INIT] Effect triggered', {
        hasUser: !!user,
        isAuthLoading,
        currentSessionId,
        isLoadingSession,
        searchParams: searchParams?.toString(),
        windowLocation: typeof window !== 'undefined' ? window.location.search : 'N/A'
      })

      if (!user || isAuthLoading) {
        debugLog('⏭️ [SESSION-INIT] Waiting for auth', { hasUser: !!user, isAuthLoading })
        return
      }

      if (currentSessionId && !isLoadingSession) {
        const urlSessionId = searchParams?.get('session_id') ||
                           (typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('session_id') : null)

        const alreadyLoadedUrlSession = Boolean(
          urlSessionId && urlSessionId === currentSessionId && lastLoadedSessionRef.current === urlSessionId
        )

        debugLog('✅ [SESSION-GUARD] Session already initialized', {
          currentSessionId,
          urlSessionId,
          matches: urlSessionId === currentSessionId,
          alreadyLoaded: alreadyLoadedUrlSession,
          action: alreadyLoadedUrlSession || !urlSessionId ? 'SKIP' : 'PROCEED'
        })

        if (!urlSessionId || alreadyLoadedUrlSession) {
          return
        }

        debugLog('⚠️ [SESSION-GUARD] URL session differs from current, will re-initialize', {
          current: currentSessionId,
          url: urlSessionId
        })
      }

      setIsLoadingSession(true)
      if (STUDIO_SESSION_HYGIENE_ENABLED) setSessionProblem(null)
      hasTitleFromUserMessageRef.current = false
      hasTitleFromPresentationRef.current = false
      answeredActionsRef.current.clear()
      debugLog('🔄 Cleared answeredActionsRef for session initialization')

      try {
        let sessionParam = searchParams?.get('session_id')
        const usedFallback = !sessionParam && typeof window !== 'undefined'

        if (usedFallback) {
          const params = new URLSearchParams(window.location.search)
          sessionParam = params.get('session_id')
          debugLog('🔄 [SESSION-PARAM] Using window.location fallback', {
            searchParamsAvailable: !!searchParams,
            sessionParam,
            fullURL: window.location.search
          })
        } else {
          debugLog('📍 [SESSION-PARAM] Using searchParams', {
            sessionParam,
            searchParamsValue: searchParams?.toString()
          })
        }

        if (
          sessionParam
          && sessionParam !== 'new'
          && sessionParam === currentSessionId
          && lastLoadedSessionRef.current === sessionParam
        ) {
          debugLog('✅ [SESSION-MATCH] URL session matches current, skipping reload', {
            sessionId: sessionParam,
            reason: 'already loaded'
          })
          setIsLoadingSession(false)
          return
        }

        if (sessionParam && sessionParam !== 'new') {
          debugLog('📂 [SESSION-BRANCH] Loading existing session', {
            sessionParam,
            isNew: sessionParam === 'new'
          })

          if (lastLoadedSessionRef.current === sessionParam) {
            debugLog('⏭️ Skipping re-initialization of already-loaded session:', sessionParam)
            setIsLoadingSession(false)
            return
          }

          if (justCreatedSessionRef.current === sessionParam) {
            debugLog('⏭️ Skipping re-initialization of just-created session:', sessionParam)
            justCreatedSessionRef.current = null
            setIsLoadingSession(false)
            return
          }

          debugLog('📂 Loading session from URL:', sessionParam)
          const transcriptScope = initializationScope
          const transcriptRequest = initializationRequest
          setStudioFrontendTranscriptReceipt(null)
          // Flag on: the lookup says WHY a row is missing, so a miss is never silently turned into a new empty session.
          const hygieneLoad = STUDIO_SESSION_HYGIENE_ENABLED && loadSessionResult ? await loadSessionResult(sessionParam) : null
          const session = hygieneLoad ? (hygieneLoad.kind === 'found' ? hygieneLoad.session : null) : await loadSession(sessionParam)
          if (!mayContinueInitialization() || (session && session.id !== sessionParam)) return
          const missingDecision = hygieneLoad && hygieneLoad.kind !== 'found'
            ? decideMissingSession(hygieneLoad, readSessionOrigin(typeof window !== 'undefined' ? window.sessionStorage : null, builderCacheOwner, sessionParam))
            : null

          if (session) {
            if (session.status === 'deleted') {
              console.warn('⚠️ Attempted to load deleted session, navigating to new chat')
              toast({
                title: "Session unavailable",
                description: "This session has been deleted.",
                variant: "destructive",
              })
              router.push('/builder?session_id=new')
              setIsLoadingSession(false)
              return
            }

            debugLog('💾 [SESSION-SET] Setting session ID from database', {
              old: currentSessionId,
              new: session.id
            })
            setCurrentSessionId(session.id)
            setSessionStoreName(session.geminiStoreName || null)
            if (STUDIO_SESSION_HYGIENE_ENABLED) {
              // The history has a row for this id, so it is saved, whatever an unsaved flag left over from the previous session
              // (bare /builder, then a click on a saved one in the sidebar) or a stale marker says. With the flag on an unsaved
              // session writes nothing (use-session-persistence), so a saved one must not be mistaken for it.
              setIsUnsavedSession(false)
              try {
                if (builderCacheOwner) sessionStorage.removeItem(unsavedBuilderSessionKey(builderCacheOwner, session.id))
              } catch {}
            }
            debugLog('✅ Session loaded successfully')
            // NEXT_PUBLIC_STUDIO_SESSION_OPEN_READ_ONLY: this session was opened, not created: it stays read-only until the user acts.
            if (STUDIO_SESSION_OPEN_READ_ONLY_ENABLED) persistence?.beginOpenQuiet?.(session.id, session)

            if (session.title) {
              debugLog('📝 Session already has title:', session.title)
              hasTitleFromPresentationRef.current = true
            }

            // NEXT_PUBLIC_STUDIO_BLANK_DECK_LEGACY_ROWS: a row the pre-#389 build saved with the untouched blank deck in its final slots too is restored as the blank deck it is: the loaded copy of the
            // row reads its final slots as empty (in memory only; nothing is written).
            if (STUDIO_BLANK_DECK_LEGACY_ROWS_ENABLED && isLegacyBlankDeckRow(session)) {
              session.finalPresentationUrl = null
              session.finalPresentationId = null
            }
            const restoredSessionState = {
              // The loaded record owns this metadata even before React commits
              // the selected session and the socket adopts its new identity.
              ...(process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true'
                ? { deckOwnerSessionId: session.id }
                : {}),
              presentationUrl: session.finalPresentationUrl || session.strawmanPreviewUrl || session.blankPresentationUrl,
              presentationId: session.finalPresentationId || session.strawmanPresentationId || session.blankPresentationId,
              blankPresentationUrl: session.blankPresentationUrl,
              blankPresentationId: session.blankPresentationId,
              isBlankPresentation: Boolean(session.blankPresentationUrl),
              strawmanPreviewUrl: session.strawmanPreviewUrl,
              strawmanPresentationId: session.strawmanPresentationId,
              finalPresentationUrl: session.finalPresentationUrl,
              finalPresentationId: session.finalPresentationId,
              slideCount: session.slideCount,
              slideStructure: (session as any).stateCache?.slideStructure || null,
              currentStage: session.currentStage,
              activeVersion: (session as any).stateCache?.activeVersion || null
            }
            if (LAYOUT_URL_CONFIG_ERROR && restoredSessionState.presentationUrl) {
              toast({ title: 'Slides are unavailable in this environment', description: LAYOUT_URL_CONFIG_ERROR.message, variant: 'destructive' })
            }
            const {
              state: sessionState,
              recovered: recoveredViewerUrls,
              blocked: blockedViewerUrls,
            } = await recoverRestoredLayoutViewerUrls(
              restoredSessionState,
              LAYOUT_VIEWER_URL_POLICY,
              async (presentationId) => {
                if (!mayContinueInitialization()) return false
                const response = await fetchLayoutWithTicket( // ROW5-BROWSER-TICKET
                  `${getLayoutServiceUrl()}/api/presentations/${encodeURIComponent(presentationId)}`,
                  { cache: 'no-store' },
                  presentationId, // ROW5-BROWSER-TICKET
                  'view', // ROW5-BROWSER-TICKET
                )
                return mayContinueInitialization() && response.ok
              },
            )
            if (!mayContinueInitialization()) return

            if (recoveredViewerUrls.length > 0) {
              const normalizedSessionUrls: Record<string, string> = {}
              for (const recovered of recoveredViewerUrls) {
                if (
                  recovered.field === 'blankPresentationUrl' ||
                  recovered.field === 'strawmanPreviewUrl' ||
                  recovered.field === 'finalPresentationUrl'
                ) {
                  normalizedSessionUrls[recovered.field] = recovered.url
                }
              }

              // NEXT_PUBLIC_STUDIO_SESSION_OPEN_READ_ONLY: opening writes nothing; the recovered URLs are used in memory and recomputed on the next open.
              if (Object.keys(normalizedSessionUrls).length > 0 && !STUDIO_SESSION_OPEN_READ_ONLY_ENABLED) {
                try {
                  const response = await fetch(`/api/sessions/${encodeURIComponent(session.id)}`, {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(normalizedSessionUrls),
                  })
                  if (!mayContinueInitialization()) return
                  if (!response.ok) {
                    console.warn('Failed to persist recovered Layout viewer URLs:', response.status)
                  }
                } catch (error) {
                  if (!mayContinueInitialization()) return
                  // The recovered in-memory state is still safe to use for this
                  // load; a later reload can retry the id-verified normalization.
                  console.warn('Failed to persist recovered Layout viewer URLs:', error)
                }
              }
            }

            if (!LAYOUT_URL_CONFIG_ERROR && blockedViewerUrls.length > 0) {
              toast({
                title: 'Saved presentation unavailable here',
                description: 'This session points to a Layout Service from another environment, so its viewer was not loaded.',
                variant: 'destructive',
              })
            }

            if (session.messages && session.messages.length > 0) {
              debugLog(`📥 Restoring ${session.messages.length} messages from database`)

              const userMsgs: UserChatMessage[] = []
              const botMsgs: DirectorMessage[] = []
              let lastActionRequestId: string | null = null

              session.messages.forEach((msg: any) => {
                debugLog('📥 Loading message from DB:', {
                  id: msg.id,
                  messageType: msg.messageType,
                  hasUserText: !!msg.userText,
                  userText: msg.userText?.substring(0, 30),
                  timestamp: msg.timestamp
                });

                if (msg.userText) {
                  debugLog('👤 Classified as USER message');
                  debugLog('👤 Loading user message:', { id: msg.id, text: msg.userText.substring(0, 50), timestamp: msg.timestamp });

                  userMsgs.push({
                    id: msg.id,
                    text: msg.userText,
                    timestamp: new Date(msg.timestamp).getTime(),
                    attachments: attachmentsFromPayload(msg.payload),
                  })
                } else {
                  debugLog('🤖 Classified as BOT message');
                  debugLog('🤖 Loading bot message:', { id: msg.id, type: msg.messageType, timestamp: msg.timestamp });

                  if (msg.messageType === 'action_request') {
                    lastActionRequestId = msg.id
                  }

                  botMsgs.push({
                    message_id: msg.id,
                    session_id: session.id,
                    timestamp: msg.timestamp,
                    type: msg.messageType as any,
                    payload: msg.payload,
                    clientTimestamp: new Date(
                      msg.timestamp?.endsWith('Z') ? msg.timestamp : msg.timestamp + 'Z'
                    ).getTime()
                  } as any)
                }
              })

              setUserMessages(userMsgs)

              userMessageIdsRef.current.clear()
              userMsgs.forEach(msg => {
                userMessageIdsRef.current.add(msg.id)
                debugLog('✅ Added to userMessageIdsRef:', msg.id, msg.text.substring(0, 30));
              })
              debugLog(`✅ Repopulated userMessageIdsRef with ${userMsgs.length} user message IDs`)
              debugLog('📊 Total user message IDs tracked:', userMessageIdsRef.current.size)

              userMessageContentMapRef.current.clear();
              userMsgs.forEach(msg => {
                const normalizedContent = msg.text.trim().toLowerCase();
                userMessageContentMapRef.current.set(normalizedContent, msg.id);
                debugLog('🗺️ Mapped user message content:', normalizedContent.substring(0, 30), '→', msg.id);
              })
              debugLog('🗺️ Created content map with', userMessageContentMapRef.current.size, 'user messages')

              if (STUDIO_VOICE_INTERACTIVE_ENABLED) {
                restoreMessages(botMsgs, sessionState, session.messages.map((message: any) => message.id)
                  .filter((id: unknown): id is string => typeof id === 'string' && Boolean(id.trim())))
              } else restoreMessages(botMsgs, sessionState)
              botMsgs.forEach(msg => persistedMessageIdsRef.current.add(msg.message_id))

              debugLog('📊 Restored session state:', {
                presentationUrl: sessionState.presentationUrl || '(none)',
                presentationId: sessionState.presentationId || '(none)',
                strawmanPreviewUrl: sessionState.strawmanPreviewUrl || '(none)',
                finalPresentationUrl: sessionState.finalPresentationUrl || '(none)',
                slideCount: sessionState.slideCount || 0,
                slideStructure: sessionState.slideStructure ? 'present' : 'none',
                currentStage: sessionState.currentStage || '(none)',
                activeVersion: sessionState.activeVersion || '(none)'
              })

              setIsResumedSession(true)
              hasSeenWelcomeRef.current = true
              debugLog(`✅ Restored ${userMsgs.length} user messages and ${botMsgs.length} bot messages (resumed session - will auto-connect)`)
            } else {
              setUserMessages([])
              userMessageIdsRef.current.clear()
              userMessageContentMapRef.current.clear()
              const hasPresentationState = Boolean(
                sessionState.presentationUrl ||
                sessionState.finalPresentationUrl ||
                sessionState.strawmanPreviewUrl ||
                restoredSessionState.presentationUrl ||
                restoredSessionState.presentationId
              )
              if (hasPresentationState) {
                restoreMessages([], sessionState)
                debugLog('📊 Restored presentation state without DB messages:', {
                  presentationUrl: sessionState.presentationUrl || '(none)',
                  presentationId: sessionState.presentationId || '(none)',
                  currentStage: sessionState.currentStage || '(none)',
                  activeVersion: sessionState.activeVersion || '(none)'
                })
              }
              setIsResumedSession(false)
              debugLog('📝 Existing session but no messages - will auto-connect')
            }
            if (studioChatV2On()) studioChatV2Trail.restored(session.id, chatV2TrailFromRows(session.messages, chatV2TrailHasDeck(session))) // CHAT-V2-FIX-F: what the saved rows hold (yours, Maya's, the deck's milestones), before the socket opens: no Maya line saved for a deck -> the socket asks Director for its history
            // A stale, adopted, failed or ambiguous load cannot issue display
            // provenance. Preserve the existing restoration/persistence path.
            if (transcriptScopeRef.current === transcriptScope
              && transcriptLoadRequestRef.current === transcriptRequest
              && builderCacheOwner && session.id === sessionParam
              && Array.isArray(session.messages)) {
              setStudioFrontendTranscriptReceipt(Object.freeze({
                userId: builderCacheOwner,
                sessionId: sessionParam,
                generation: transcriptScope.generation,
                restoredAssistantIds: Object.freeze(session.messages
                  .filter((msg: any) => !msg.userText && typeof msg.id === 'string')
                  .map((msg: any) => msg.id)),
              }))
            }
            confirmSessionOwner(sessionParam) // SESSIONS-OWNER (found): the lookup answered the caller's own row and it is restored above, so the Director socket may open on this id (after the restore, as it always did)
          } else if (missingDecision === 'keep_unsaved') {
            // A local id this tab generated (bare /builder, + Presentation, a reload of either). Its row is created by the
            // first real action (first message, upload, manual-deck handoff), exactly like + Presentation always did.
            setCurrentSessionId(sessionParam)
            setSessionStoreName(null)
            setIsUnsavedSession(true)
            setIsResumedSession(false)
            debugLog('🆕 [SESSION-HYGIENE] Local unsaved session kept; no history row written:', sessionParam)
            confirmSessionOwner(sessionParam) // SESSIONS-OWNER (local id): the lookup answered 404 (no row under any account) and this tab minted the id (its unsaved marker), so it is new and the caller's own
          } else if (missingDecision && missingDecision !== 'adopt') {
            // Not a session this account can open. Show the state; write nothing, connect to nothing.
            console.warn('⚠️ [SESSION-HYGIENE] Session cannot be opened:', missingDecision, sessionParam)
            setCurrentSessionId(null)
            setSessionStoreName(null)
            setIsUnsavedSession(false)
            setIsResumedSession(false)
            setSessionProblem({ kind: missingDecision, sessionId: sessionParam })
            return
          } else {
            console.warn('⚠️ Session not found in frontend DB, adopting URL session:', sessionParam)
            const adopted = await createSession(sessionParam)
            if (!mayContinueInitialization() || (adopted && adopted.id !== sessionParam)) return
            if (!adopted && createSessionWasRefused(sessionParam)) { // SESSIONS-OWNER (13 Nov, REVIEW-1 P3 and DIRECTOR-2): POST /api/sessions answered 404: this id is another account's chat (a missing id is created, 201). Never keep it, not even as an unsaved local session, and never open the Director socket on it
              const ownSessionId = crypto.randomUUID() // SESSIONS-OWNER: a fresh id of the caller's own, as the bare /builder branch below mints one
              console.warn('⚠️ [SESSIONS-OWNER] The URL session is not this account\'s; starting a new session under a fresh id') // SESSIONS-OWNER
              const ownRow = await createSession(ownSessionId) // SESSIONS-OWNER: the row for the caller's own id; a failure keeps the fresh id as an unsaved local session, as the adoption below does
              if (!mayContinueInitialization() || (ownRow && ownRow.id !== ownSessionId)) return // SESSIONS-OWNER
              recordStudioFreshAssignment(ownSessionId, { kind: 'local_uuid', generatedSessionId: ownSessionId }) // SESSIONS-OWNER
              clearMessages() // SESSIONS-OWNER
              setUserMessages([]) // SESSIONS-OWNER
              setCurrentSessionId(ownSessionId) // SESSIONS-OWNER: the socket (existingSessionId) and every later write use this id from here
              setSessionStoreName(ownRow?.geminiStoreName || null) // SESSIONS-OWNER
              setIsUnsavedSession(!ownRow) // SESSIONS-OWNER
              try { if (builderCacheOwner) { if (ownRow) sessionStorage.removeItem(unsavedBuilderSessionKey(builderCacheOwner, ownSessionId)); else sessionStorage.setItem(unsavedBuilderSessionKey(builderCacheOwner, ownSessionId), 'true') } } catch {} // SESSIONS-OWNER
              setIsResumedSession(false) // SESSIONS-OWNER
              lastLoadedSessionRef.current = ownSessionId // SESSIONS-OWNER: the URL change below must not load it again
              router.replace(getInitializedBuilderHref(searchParams, ownSessionId, process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true'), { scroll: false }) // SESSIONS-OWNER: replace, not push: Back does not return to the other account's id
              return // SESSIONS-OWNER
            } // SESSIONS-OWNER
            if (adopted) {
              setCurrentSessionId(adopted.id)
              setSessionStoreName(adopted.geminiStoreName || null)
              setIsUnsavedSession(false)
              try {
                if (builderCacheOwner) {
                  sessionStorage.removeItem(unsavedBuilderSessionKey(builderCacheOwner, adopted.id))
                }
              } catch {}
              debugLog('✅ Adopted URL session in frontend DB:', adopted.id)
              confirmSessionOwner(adopted.id) // SESSIONS-OWNER (adopted): the create for the URL's id was answered 2xx, which always means the row is the caller's (201 new, 200 own), so the socket may open on it
            } else {
              setCurrentSessionId(sessionParam)
              setSessionStoreName(null)
              setIsUnsavedSession(true)
              try {
                if (builderCacheOwner) {
                  sessionStorage.setItem(unsavedBuilderSessionKey(builderCacheOwner, sessionParam), 'true')
                }
              } catch {}
              debugLog('⚠️ URL session adoption failed; keeping unsaved guard active:', sessionParam)
              if (freshStageAssignmentRef.current?.sessionId === sessionParam) confirmSessionOwner(sessionParam) // SESSIONS-OWNER (adoption failed, a local id): this tab minted the id (bare /builder, + New chat), so it is new and the caller's own: the socket opens on it, as before
              else { // SESSIONS-OWNER (adoption failed, a URL id)
                setOwnerUnconfirmedId(sessionParam) // SESSIONS-OWNER (adoption failed, a URL id): the create was not answered 2xx and not 404 (a 500, a network error), so nobody has said whose this id is: it stays the page's unsaved session (no new id, as before) but the Director socket never opens on it from here
                toast({ title: 'This chat could not be opened', description: 'Check your connection and reload the page to try again.', variant: 'destructive' }) // SESSIONS-OWNER (adoption failed, a URL id): the person is told why the chat has no Director connection
              } // SESSIONS-OWNER (adoption failed, a URL id)
            }
            setIsResumedSession(false)
          }
          // Only a completed current load is reusable. A cancelled in-flight
          // request must not make a StrictMode replacement skip restoration.
          lastLoadedSessionRef.current = sessionParam
        } else {
          debugLog('🆕 [SESSION-BRANCH] No session in URL', {
            currentSessionId,
            immediateConnection: features.immediateConnection,
            action: features.immediateConnection ? 'GENERATE new ID' : (currentSessionId ? 'PRESERVE existing' : 'SET to null')
          })

          if (features.immediateConnection) {
            if (!currentSessionId) {
              const newSessionId = crypto.randomUUID()
              debugLog('🚀 [BUILDER-V2] Generating immediate session ID:', newSessionId)
              clearMessages()
              recordStudioFreshAssignment(newSessionId, { kind: 'local_uuid', generatedSessionId: newSessionId })
              setCurrentSessionId(newSessionId)
              setIsUnsavedSession(true)
              try {
                if (builderCacheOwner) {
                  sessionStorage.setItem(unsavedBuilderSessionKey(builderCacheOwner, newSessionId), 'true')
                }
              } catch {}
              setIsResumedSession(false)
              router.replace(getInitializedBuilderHref(searchParams, newSessionId, process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true'), { scroll: false })
            } else {
              debugLog('✅ [BUILDER-V2] Session ID already exists:', currentSessionId)
              if (typeof window !== 'undefined' && !window.location.search.includes('session_id=')) {
                router.replace(getInitializedBuilderHref(searchParams, currentSessionId, process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true'), { scroll: false })
              }
            }
          } else {
            if (!currentSessionId) {
              debugLog('💾 [SESSION-SET] Setting session ID to null (new unsaved session)', {
                old: currentSessionId,
                new: null
              })
              setIsUnsavedSession(true)
              setIsResumedSession(false)
              setCurrentSessionId(null)
            } else {
              debugLog('✅ [SESSION-PRESERVE] Keeping existing session ID despite no URL param', {
                currentSessionId,
                reason: 'prevent accidental clearing during hydration'
              })
            }
          }
        }
      } catch (error) {
        if (!mayContinueInitialization()) return
        console.error('❌ Error initializing session:', error)
        await createNewSession(mayContinueInitialization)
      } finally {
        if (mayContinueInitialization()) setIsLoadingSession(false)
      }
    }

    initializeSession()
    return () => { cancelled = true }
  }, [transcriptScopeKey])

  // Loading timeout safety net
  useEffect(() => {
    if (isLoadingSession) {
      const timeout = setTimeout(() => {
        console.warn('⏰ isLoadingSession timeout - forcing reset after 10 seconds')
        setIsLoadingSession(false)
      }, 10000)
      return () => clearTimeout(timeout)
    }
  }, [isLoadingSession])

  // Handler to create draft session for file uploads
  const handleRequestSession = useCallback(async () => {
    if (currentSessionId && !isUnsavedSession) {
      debugLog('📎 Session already exists in DB:', currentSessionId)
      return
    }

    setIsCreatingSession(true)

    try {
      debugLog('📎 Creating draft session for file upload')
      const sessionIdToCreate = currentSessionId || crypto.randomUUID()
      const session = await createSession(sessionIdToCreate)

      if (session) {
        setCurrentSessionId(session.id)
        setIsUnsavedSession(false)
        try {
          if (builderCacheOwner) {
            sessionStorage.removeItem(unsavedBuilderSessionKey(builderCacheOwner, session.id))
          }
        } catch {}
        // Only update URL if session ID changed (avoid redundant navigation)
        if (session.id !== currentSessionId) {
          router.push(`/builder?session_id=${session.id}`)
        }
        debugLog('✅ Draft session created:', session.id)
      } else {
        throw new Error('Session creation returned null')
      }
    } catch (error) {
      console.error('❌ Error creating draft session:', error)
      throw error
    } finally {
      setIsCreatingSession(false)
    }
  }, [builderCacheOwner, currentSessionId, isUnsavedSession, createSession, router, setIsUnsavedSession])

  // Handle session selection from sidebar
  const handleSessionSelect = useCallback((sessionId: string) => {
    if (sessionId === currentSessionId) return
    transcriptLoadRequestRef.current = null

    debugLog('📂 Switching to session:', sessionId)

    const cacheKeys = Object.keys(sessionStorage).filter(key =>
      key.startsWith('deckster_session_')
    )
    cacheKeys.forEach(key => {
      sessionStorage.removeItem(key)
      debugLog(`🗑️ Cleared cache: ${key}`)
    })

    setUserMessages([])
    clearMessages()

    setIsLoadingSession(true)

    router.push(`/builder?session_id=${sessionId}`)
  }, [currentSessionId, router, clearMessages])

  // Handle new chat from sidebar
  const handleNewChat = useCallback(() => {
    transcriptLoadRequestRef.current = null
    const newSessionId = crypto.randomUUID()

    debugLog('🆕 Starting new unsaved session')
    recordStudioFreshAssignment(newSessionId, { kind: 'local_uuid', generatedSessionId: newSessionId })
    disconnect()
    setUserMessages([])
    clearMessages()
    lastLoadedSessionRef.current = null
    justCreatedSessionRef.current = newSessionId
    hasTitleFromUserMessageRef.current = false
    hasTitleFromPresentationRef.current = false
    hasSeenWelcomeRef.current = false
    userMessageIdsRef.current.clear()
    persistedMessageIdsRef.current.clear()
    userMessageContentMapRef.current.clear()
    answeredActionsRef.current.clear()
    setIsUnsavedSession(true)
    setIsResumedSession(false)
    setCurrentSessionId(newSessionId)
    currentSessionIdRef.current = newSessionId
    setSessionStoreName(null)
    try {
      if (builderCacheOwner) {
        sessionStorage.setItem(unsavedBuilderSessionKey(builderCacheOwner, newSessionId), 'true')
      }
    } catch {}
    router.push(`/builder?session_id=${newSessionId}`)
  }, [builderCacheOwner, router, clearMessages, disconnect, setUserMessages, setIsUnsavedSession, setIsResumedSession, setCurrentSessionId, setSessionStoreName])

  // The session layer owns exactly one initial connection request for each
  // adopted session. After that handoff, the WebSocket hook exclusively owns
  // close/backoff/offline/exhaustion recovery; connection-state renders must
  // never create a second transport retry path.
  useEffect(() => {
    const sessionKey = currentSessionId || (isUnsavedSession ? 'unsaved-session' : null)

    // A mount-level connection may already own this session. Latch it so a
    // later transport close cannot be mistaken for initial session adoption.
    if (sessionKey && (connected || connecting)) {
      connectionRequestedSessionRef.current = sessionKey
      return
    }

    if (ownerUnconfirmedId && currentSessionId === ownerUnconfirmedId) return // SESSIONS-OWNER: this id came from the URL and nobody has said it is the caller's own (or it is new): not even after the loading safety net ends "loading"; confirmSessionOwner clears it and this effect runs again
    if (!shouldRequestBuilderSessionConnection({
      sessionKey,
      lastRequestedSessionKey: connectionRequestedSessionRef.current,
      loading: isLoadingSession || isAuthLoading || !user,
      connected,
      connecting,
      reconnectStatus,
    })) {
      return
    }

    connectionRequestedSessionRef.current = sessionKey
    const sessionType = isResumedSession ? 'RESUMED' : (isUnsavedSession ? 'UNSAVED' : 'NEW')
    debugLog(`🔌 Requesting initial WebSocket connection for ${sessionType} session:`, sessionKey)
    if (!ensureConnected()) {
      // A mount-level attempt may have won the same commit. Its next state
      // render will latch the key; otherwise leave initial ownership retryable.
      connectionRequestedSessionRef.current = null
    }
  }, [
    currentSessionId,
    ownerUnconfirmedId, // SESSIONS-OWNER
    isLoadingSession,
    isAuthLoading,
    connecting,
    connected,
    ensureConnected,
    isResumedSession,
    isUnsavedSession,
    reconnectStatus,
    user,
  ])

  // Persist bot messages received from WebSocket.
  // PK 2026-09-03: persist EVERY unpersisted message, not only the last one —
  // React 18 batches back-to-back Director frames (e.g. the plan chat + the
  // plan-confirmation action card) into one commit, so a last-message-only
  // effect silently dropped the non-last rows and a later restore lost them.
  useEffect(() => {
    if (!currentSessionId || !persistence || messages.length === 0 || isUnsavedSession) return

    const chatV2FixRPaired = studioChatV2On() ? pairedHistoryReplayIds(currentSessionId, messages, chatV2FixRUserMessagesRef.current) : null // CHAT-V2-FIX-R
    for (const msg of messages) {
      if (persistedMessageIdsRef.current.has(msg.message_id)) continue
      if (chatV2FixRPaired?.has(msg.message_id)) { persistedMessageIdsRef.current.add(msg.message_id); if ((msg as any).role === 'user') userMessageIdsRef.current.add(msg.message_id); continue } // CHAT-V2-FIX-R: a paired replay is never saved (its twin is); an unpaired one is saved once, as before
      if (studioChatV2On() && isHistoryReplayId(msg.message_id) && msg.type === 'chat_message' && (msg as any).payload?.ephemeral !== true) { const chatV2FixFUser = (msg as any).role === 'user'; persistedMessageIdsRef.current.add(msg.message_id); if (chatV2FixFUser) userMessageIdsRef.current.add(msg.message_id); persistence.queueMessage(msg, chatV2FixFUser ? ((msg as any).payload?.text || (msg as any).content || '') : undefined, CHAT_V2_FIX_F_TRAIL_WRITE); continue } // CHAT-V2-FIX-F: an unpaired replay is saved once now (the trail write), not held until you act

      if ((msg as any).role === 'user') {
        const userText = (msg as any).payload?.text || (msg as any).content || '';
        debugLog('💾 Persisting Director-replayed user message:', msg.message_id, userText.substring(0, 30))
        persistedMessageIdsRef.current.add(msg.message_id)
        userMessageIdsRef.current.add(msg.message_id)
        persistence.queueMessage(msg, userText, PASSIVE_WRITE)
        continue
      }

      if (msg.type !== 'chat_message') {
        debugLog('💾 Persisting bot message:', msg.type, msg.message_id)
        persistedMessageIdsRef.current.add(msg.message_id)
        persistence.queueMessage(msg, undefined, PASSIVE_WRITE)
      } else if (!userMessageIdsRef.current.has(msg.message_id)) {
        debugLog('💾 Persisting bot chat_message (welcome/initial):', msg.message_id)
        persistedMessageIdsRef.current.add(msg.message_id)
        persistence.queueMessage(msg, undefined, PASSIVE_WRITE)
      }

      if (msg.type === 'slide_update') {
        const slideUpdate = msg as SlideUpdate
        const presentationTitle = slideUpdate.payload.metadata.main_title
        // Persist initialization frames above, but their placeholder title is
        // not an authored presentation title.
        if (presentationTitle && slideUpdate.payload.is_blank !== true) {
          debugLog('📝 Updating session title from presentation:', presentationTitle)
          persistence.updateMetadata({
            title: presentationTitle
          }, PASSIVE_WRITE)
          hasTitleFromPresentationRef.current = true
        }
      }
    }
  }, [messages, currentSessionId, persistence, isUnsavedSession])

  // Update session title from presentation metadata
  useEffect(() => {
    if (!currentSessionId || !persistence || messages.length === 0 || isUnsavedSession) return

    const lastMessage = messages[messages.length - 1]

    if (lastMessage.type === 'slide_update') {
      const slideUpdate = lastMessage as SlideUpdate
      const presentationTitle = slideUpdate.payload.metadata.main_title
      if (presentationTitle && slideUpdate.payload.is_blank !== true && !hasTitleFromPresentationRef.current) {
        debugLog('📝 Updating session title from presentation:', presentationTitle)
        persistence.updateMetadata({
          title: presentationTitle
        }, PASSIVE_WRITE)
        hasTitleFromPresentationRef.current = true
      }
    }
  }, [messages, currentSessionId, persistence, isUnsavedSession])

  return {
    // State
    currentSessionId,
    setCurrentSessionId,
    currentSessionIdRef,
    isLoadingSession,
    setIsLoadingSession,
    isResumedSession,
    setIsResumedSession,
    isCreatingSession,
    sessionProblem,
    studioInitialFreshCanonicalEntry: studioInitialFreshCanonicalEntry?.isCurrentAssignment()
      ? studioInitialFreshCanonicalEntry : null,
    // Read at display admission time, including user intent before an awaited
    // send/session creation completes. This latch never affects wire behavior.
    markStudioUserIntent: () => { transcriptScopeRef.current.userIntentSeen = true },
    hasStudioUserIntent: () => transcriptScopeRef.current.userIntentSeen,
    studioFrontendTranscriptReceipt: studioFrontendTranscriptReceipt
      && studioFrontendTranscriptReceipt.userId === builderCacheOwner
      && studioFrontendTranscriptReceipt.generation === transcriptScopeRef.current.generation
      && studioFrontendTranscriptReceipt.sessionId === (currentSessionId || searchParams?.get('session_id'))
      ? studioFrontendTranscriptReceipt : null,
    userMessages,
    setUserMessages,

    // Refs
    lastLoadedSessionRef,
    justCreatedSessionRef,
    hasTitleFromUserMessageRef,
    hasTitleFromPresentationRef,
    hasSeenWelcomeRef,
    userMessageIdsRef,
    userMessageContentMapRef,
    answeredActionsRef,

    // Handlers
    createNewSession,
    handleRequestSession,
    handleSessionSelect,
    handleNewChat,
  }
}
