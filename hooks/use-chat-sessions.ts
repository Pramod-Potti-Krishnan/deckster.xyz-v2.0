import { useState, useCallback } from 'react';
import { sessionLoadKindForStatus, type SessionLoadOutcome } from '@/lib/studio-session-hygiene';
import { STUDIO_BLANK_START_NEW_SESSION_ENABLED, browserBlankStartStorage, forgetBlankStartEverywhere } from '@/lib/studio-blank-start-new-session';

export interface CloseDeckConfirmContent {
  title: string;
  description: string;
  action: string;
}

export const CLOSE_DECK_CONFIRM_COPY =
  "You can't get it back here. If it has a public link, that link stops working too. Files you've already downloaded stay.";

export function getCloseDeckConfirmContent(count: number): CloseDeckConfirmContent {
  const n = Number.isFinite(count) && count >= 2 ? Math.floor(count) : 1;
  if (n >= 2) {
    return {
      title: `Delete ${n} decks?`,
      description:
        "You can't get them back here. Their public links stop working too. Files you've already downloaded stay.",
      action: 'Delete decks',
    };
  }
  return {
    title: 'Delete this deck?',
    description: CLOSE_DECK_CONFIRM_COPY,
    action: 'Delete deck',
  };
}
export const STUDIO_CLOSE_DECK_HEADER = 'X-Studio-Close-Deck';

/** Piece 058 UI switch (strictly exact "true", default OFF, bare-VM safe). */
export function isCloseDeckUiEnabled(): boolean {
  try {
    return process.env.NEXT_PUBLIC_STUDIO_CLOSE_DECK_ENABLED === 'true';
  } catch {
    return false;
  }
}

export type CloseSessionOutcome =
  | { kind: 'deleted'; session?: ChatSession }
  | { kind: 'active_build'; buildId: string | null; phase: string | null; draining?: boolean; message: string }
  | { kind: 'cleanup_incomplete'; status: 'closing'; pendingCleanupCount: number; message: string }
  | { kind: 'error'; status: number; message: string };

export type StopBuildOutcome =
  | { ok: true; terminalPhase: string }
  | { ok: false; reason: string; message: string };

function readDirectorWsUrlForStop(explicitUrl?: string): string | null {
  if (typeof explicitUrl === 'string' && explicitUrl.trim()) return explicitUrl.trim();
  try {
    const raw = process.env.NEXT_PUBLIC_WS_URL;
    return typeof raw === 'string' && raw.trim() ? raw.trim() : null;
  } catch {
    return null;
  }
}

function buildControlHttpUrlFromWs(wsUrl: string): string | null {
  try {
    const url = new URL(wsUrl);
    if (url.protocol !== 'ws:' && url.protocol !== 'wss:') return null;
    url.protocol = url.protocol === 'wss:' ? 'https:' : 'http:';
    url.pathname = url.pathname.replace(/\/ws\/?$/, '');
    url.search = '';
    url.hash = '';
    return `${url.toString().replace(/\/$/, '')}/api/v1/build-control`;
  } catch {
    return null;
  }
}

function createStopControlRequestId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch {
    // fallback below
  }
  return `bctl_${Date.now().toString(36)}_${Math.floor(Math.random() * Number.MAX_SAFE_INTEGER).toString(36)}`;
}

const TERMINAL_BUILD_PHASES = new Set(['stopped', 'complete', 'error']);

/**
 * Use the existing authenticated Stop control (ws-token + build_control_capability +
 * POST /api/v1/build-control with WS fallback) and wait for terminal acknowledgement.
 * Works from Dashboard, Sidebar, or another tab without treating disconnect as Stop.
 */
export async function stopActiveBuildAndAwaitTerminal(
  sessionId: string,
  options?: {
    buildId?: string | null;
    userId?: string | null;
    directorWsUrl?: string;
    timeoutMs?: number;
  },
): Promise<StopBuildOutcome> {
  const wsBase = readDirectorWsUrlForStop(options?.directorWsUrl);
  if (!wsBase) {
    return {
      ok: false,
      reason: 'ws_url_missing',
      message: 'Could not reach the build service. Open the deck to stop it.',
    };
  }
  if (typeof WebSocket === 'undefined') {
    return {
      ok: false,
      reason: 'ws_unavailable',
      message: 'Live stop control is unavailable here. Open the deck to stop it.',
    };
  }

  // 1. Mint the existing authenticated Director WS token (fail closed on errors).
  let authEnabled = true;
  let authToken: string | null = null;
  try {
    const tokenRes = await fetch(
      `/api/director/ws-token?session_id=${encodeURIComponent(sessionId)}`,
      { cache: 'no-store' },
    );
    if (!tokenRes.ok) {
      return {
        ok: false,
        reason: `ws_token_${tokenRes.status}`,
        message: 'Could not authenticate stop request. Please try again.',
      };
    }
    const tokenBody = await tokenRes.json().catch(() => null);
    if (tokenBody?.auth_enabled === false) {
      authEnabled = false;
    } else if (typeof tokenBody?.auth_token === 'string' && tokenBody.auth_token) {
      authToken = tokenBody.auth_token;
    } else {
      return {
        ok: false,
        reason: 'ws_token_missing',
        message: 'Could not authenticate stop request. Please try again.',
      };
    }
  } catch {
    return {
      ok: false,
      reason: 'ws_token_error',
      message: 'Could not authenticate stop request. Please try again.',
    };
  }

  let handshakeUrl: string;
  try {
    const u = new URL(wsBase);
    u.searchParams.set('session_id', sessionId);
    if (options?.userId) u.searchParams.set('user_id', options.userId);
    u.searchParams.set('skip_history', 'true');
    u.searchParams.set('build_control_capability', '1');
    handshakeUrl = u.toString();
  } catch {
    return {
      ok: false,
      reason: 'ws_url_invalid',
      message: 'Could not reach the build service. Open the deck to stop it.',
    };
  }

  const httpEndpoint = buildControlHttpUrlFromWs(wsBase);
  const timeoutMs = options?.timeoutMs ?? 15000;
  const protocols = authEnabled && authToken ? ['deckster.v1', `deckster-auth.${authToken}`] : undefined;

  return new Promise<StopBuildOutcome>((resolve) => {
    let settled = false;
    let stopSent = false;
    let controlToken: string | null = null;
    let targetBuildId: string | null = options?.buildId || null;
    let requestId: string | null = null;
    let ws: WebSocket | null = null;

    const finish = (outcome: StopBuildOutcome) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        ws?.close();
      } catch {
        // ignore close errors
      }
      resolve(outcome);
    };

    const timer = setTimeout(() => {
      finish({
        ok: false,
        reason: 'stop_timeout',
        message: 'Stop was not confirmed in time. Open the deck to check its status.',
      });
    }, timeoutMs);

    const dispatchStopIfReady = () => {
      if (settled || stopSent) return;
      if (!targetBuildId) return;
      if (!controlToken) return;
      stopSent = true;
      requestId = createStopControlRequestId();
      const payload = {
        session_id: sessionId,
        ...(options?.userId ? { user_id: options.userId } : {}),
        action: 'stop',
        build_id: targetBuildId,
        request_id: requestId,
        control_token: controlToken,
      };
      const sendWsFallback = () => {
        try {
          if (ws && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'build_control', data: payload }));
          }
        } catch {
          // timeout will fail closed if neither transport gets terminal ack
        }
      };
      if (httpEndpoint && typeof fetch === 'function') {
        fetch(httpEndpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        })
          .then(async (res) => {
            if (!res.ok) {
              sendWsFallback();
              return;
            }
            const body = await res.json().catch(() => null);
            if (body && typeof body.status === 'string' && body.status !== 'ok') {
              sendWsFallback();
            }
          })
          .catch(() => {
            sendWsFallback();
          });
      } else {
        sendWsFallback();
      }
    };

    try {
      ws = protocols ? new WebSocket(handshakeUrl, protocols) : new WebSocket(handshakeUrl);
    } catch {
      finish({
        ok: false,
        reason: 'ws_open_error',
        message: 'Could not connect to stop the active build. Open the deck to stop it.',
      });
      return;
    }

    const onMessage = (event: { data?: unknown }) => {
      if (settled) return;
      let msg: any = null;
      try {
        msg = typeof event.data === 'string' ? JSON.parse(event.data) : null;
      } catch {
        return;
      }
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'build_control_capability') {
        const tok = msg.payload?.control_token;
        if (typeof tok === 'string' && tok) {
          controlToken = tok;
          dispatchStopIfReady();
        }
        return;
      }
      if (msg.type === 'sync_response') {
        const bs = msg.payload?.build_state;
        const ar = msg.payload?.agent_run;
        const phase = typeof bs?.phase === 'string' ? bs.phase.toLowerCase() : '';
        const agentStatus = typeof ar?.status === 'string' ? ar.status.toLowerCase() : '';
        if (typeof bs?.build_id === 'string' && bs.build_id) {
          targetBuildId = bs.build_id;
        } else if (typeof ar?.run_id === 'string' && ar.run_id && !targetBuildId) {
          targetBuildId = ar.run_id;
        }
        const explicitBuildTerminal = Boolean(bs && TERMINAL_BUILD_PHASES.has(phase));
        const explicitAgentTerminal = Boolean(ar && TERMINAL_BUILD_PHASES.has(agentStatus));
        const buildBlocks = Boolean(bs && !TERMINAL_BUILD_PHASES.has(phase));
        const agentBlocks = Boolean(ar && !TERMINAL_BUILD_PHASES.has(agentStatus));
        // Only treat the build as already terminal when Director explicitly reports a
        // terminal build/agent state. Never resolve ok:true on an absent build_state
        // when targetBuildId was provided and Stop has not yet been dispatched!
        if (
          !buildBlocks &&
          !agentBlocks &&
          (explicitBuildTerminal || explicitAgentTerminal || (!targetBuildId && !bs && !ar))
        ) {
          finish({ ok: true, terminalPhase: phase || agentStatus || 'stopped' });
          return;
        }
        dispatchStopIfReady();
        return;
      }
      if (msg.type === 'build_phase') {
        const phase = typeof msg.payload?.phase === 'string' ? msg.payload.phase.toLowerCase() : '';
        const ackBid = typeof msg.payload?.build_id === 'string' ? msg.payload.build_id : null;
        const ackReq = typeof msg.payload?.control_request_id === 'string' ? msg.payload.control_request_id : null;
        if (!TERMINAL_BUILD_PHASES.has(phase)) return;
        if (targetBuildId && ackBid && ackBid !== targetBuildId) return;
        if (requestId && ackReq && ackReq !== requestId) return;
        finish({ ok: true, terminalPhase: phase });
        return;
      }
      if (msg.type === 'agent_run') {
        const status = typeof msg.payload?.status === 'string' ? msg.payload.status.toLowerCase() : '';
        if (TERMINAL_BUILD_PHASES.has(status)) {
          finish({ ok: true, terminalPhase: status });
          return;
        }
      }
      if (msg.type === 'error' && msg.payload?.code === 'SESSION_CLOSING') {
        finish({ ok: true, terminalPhase: 'stopped' });
      }
    };

    const onError = () => {
      finish({
        ok: false,
        reason: 'ws_error',
        message: 'Connection interrupted before stop was confirmed. Open the deck to check its status.',
      });
    };

    const onClose = () => {
      if (!settled) {
        finish({
          ok: false,
          reason: 'ws_closed',
          message: 'Connection closed before stop was confirmed. Open the deck to check its status.',
        });
      }
    };

    ws.addEventListener('message', onMessage as any);
    ws.addEventListener('error', onError);
    ws.addEventListener('close', onClose);
  });
}

export interface ChatSession {
  id: string;
  title: string | null;
  createdAt: string;
  updatedAt: string;
  lastMessageAt: string | null;
  currentStage: number;
  blankPresentationUrl: string | null;
  strawmanPreviewUrl: string | null;
  finalPresentationUrl: string | null;
  blankPresentationId: string | null;
  strawmanPresentationId: string | null;
  finalPresentationId: string | null;
  slideCount: number | null;
  status: string;
  isFavorite: boolean;
  geminiStoreName?: string | null;
  messages?: ChatMessage[];
  stateCache?: {
    currentStatus?: any;
    slideStructure?: any;
    activeVersion?: 'blank' | 'strawman' | 'final';
  } | null;
}

export interface ChatMessage {
  id: string;
  sessionId: string;
  messageType: string;
  timestamp: string;
  payload: any;
  userText: string | null;
}

export interface SessionListItem extends ChatSession {
  messages: ChatMessage[]; // Last message for preview
}

export interface SessionsResponse {
  sessions: SessionListItem[];
  pagination: {
    total: number;
    limit: number;
    offset: number;
    hasMore: boolean;
  };
}

async function ensureSessionRow(sessionId: string): Promise<boolean> {
  try {
    const response = await fetch('/api/sessions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ sessionId }),
    });

    if (response.ok) { // POST /api/sessions: 201 a new row, 200 the caller's own row; another account's id is a 404 and a 409 is never an adoption (P-73)
      console.warn('[useChatSessions] Recovered missing session row:', sessionId);
      return true;
    }

    const errorText = await response.text().catch(() => '');
    console.error(
      '[useChatSessions] Failed to recover missing session row:',
      response.status,
      response.statusText,
      errorText
    );
    return false;
  } catch (error) {
    console.error('[useChatSessions] Error recovering missing session row:', error);
    return false;
  }
}

// SESSIONS-OWNER (13 Nov, REVIEW-1 P3 and DIRECTOR-2): POST /api/sessions answers 404 for an id that is another account's chat (a missing id is created, 201). createSession answers null for that, as it does for every failure,
// SESSIONS-OWNER: so the Builder's URL-session adoption asks here, right after its own call, whether the id it tried was refused as someone else's (it then starts a new session under a fresh id and never keeps that one).
const refusedCreateIds = new Set<string>(); // SESSIONS-OWNER
/** True when the latest createSession call made for this id was answered 404: the id is another account's chat. Every call for an id clears its mark first (a call that got no answer leaves none), so a mark is never older than its call. */ // SESSIONS-OWNER
export function createSessionWasRefused(sessionId: string): boolean { return refusedCreateIds.has(sessionId); } // SESSIONS-OWNER

export function useChatSessions() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  /**
   * Load list of user's sessions
   */
  const loadSessions = useCallback(async (options?: {
    limit?: number;
    offset?: number;
    status?: 'active' | 'archived' | 'deleted';
  }): Promise<SessionsResponse | null> => {
    setLoading(true);
    setError(null);

    try {
      const params = new URLSearchParams();
      if (options?.limit) params.append('limit', options.limit.toString());
      if (options?.offset) params.append('offset', options.offset.toString());
      if (options?.status) params.append('status', options.status);

      const response = await fetch(`/api/sessions?${params.toString()}`);

      if (!response.ok) {
        throw new Error(`Failed to load sessions: ${response.statusText}`);
      }

      const data = await response.json();
      return data;
    } catch (err) {
      const error = err instanceof Error ? err : new Error('Unknown error');
      setError(error);
      console.error('Error loading sessions:', error);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  /**
   * Load a specific session with all messages
   */
  const loadSession = useCallback(async (sessionId: string): Promise<ChatSession | null> => {
    setLoading(true);
    setError(null);

    try {
      const response = await fetch(`/api/sessions/${sessionId}`);

      if (!response.ok) {
        // Handle deleted sessions specifically
        if (response.status === 410) {
          console.warn('⚠️ Session has been deleted:', sessionId);
          throw new Error('Session has been deleted');
        }
        throw new Error(`Failed to load session: ${response.statusText}`);
      }

      const data = await response.json();

      // Additional validation: Check status field
      if (data.session?.status === 'deleted') {
        console.warn('⚠️ Session marked as deleted in response:', sessionId);
        return null;
      }

      return data.session;
    } catch (err) {
      const error = err instanceof Error ? err : new Error('Unknown error');
      setError(error);
      console.error('Error loading session:', error);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  /**
   * Load one session and say WHY when there is none (NEXT_PUBLIC_STUDIO_SESSION_HYGIENE only).
   * loadSession above collapses every failure to null, which the Builder reads as "adopt this id and create a row".
   * This one never throws and never writes: 404/403 -> not_found/forbidden, 410 or a deleted row -> gone, else error.
   */
  const loadSessionResult = useCallback(async (sessionId: string): Promise<SessionLoadOutcome<ChatSession>> => {
    setLoading(true);
    setError(null);

    try {
      const response = await fetch(`/api/sessions/${sessionId}`);
      if (!response.ok) {
        const kind = sessionLoadKindForStatus(response.status);
        return kind === 'error' ? { kind, status: response.status } : { kind };
      }
      const data = await response.json();
      if (data?.session?.status === 'deleted') return { kind: 'gone' };
      if (!data?.session) return { kind: 'error', status: response.status };
      return { kind: 'found', session: data.session as ChatSession };
    } catch (err) {
      setError(err instanceof Error ? err : new Error('Unknown error'));
      return { kind: 'error' };
    } finally {
      setLoading(false);
    }
  }, []);

  /**
   * Create a new session
   */
  const createSession = useCallback(async (
    sessionId: string,
    title?: string
  ): Promise<ChatSession | null> => {
    setLoading(true);
    setError(null);

    try {
      console.log('[useChatSessions] Creating session:', sessionId);
      refusedCreateIds.delete(sessionId); // SESSIONS-OWNER

      const response = await fetch('/api/sessions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ sessionId, title }),
      });

      console.log('[useChatSessions] Response status:', response.status);
      if (response.status === 404) refusedCreateIds.add(sessionId); // SESSIONS-OWNER

      if (!response.ok) {
        // Try to get error details from response
        let errorMessage = response.statusText;
        try {
          const errorData = await response.json();
          errorMessage = errorData.error || errorMessage;
          console.error('[useChatSessions] API error:', errorMessage, 'Status:', response.status);
        } catch {
          console.error('[useChatSessions] Failed with status:', response.status, response.statusText);
        }

        throw new Error(`Failed to create session (${response.status}): ${errorMessage}`);
      }

      const data = await response.json();
      console.log('[useChatSessions] Session created successfully:', data.session?.id);
      return data.session;
    } catch (err) {
      const error = err instanceof Error ? err : new Error('Unknown error');
      setError(error);
      console.error('[useChatSessions] Error creating session:', error);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  /**
   * Update session metadata
   */
  const updateSession = useCallback(async (
    sessionId: string,
    updates: Partial<Omit<ChatSession, 'id' | 'userId' | 'createdAt' | 'updatedAt'>>
  ): Promise<ChatSession | null> => {
    setLoading(true);
    setError(null);

    try {
      // The session row can be uncommitted right after creation (write race), so the
      // PATCH 404s and finalPresentationUrl would be silently lost — leaving a reload
      // with no deck URL to restore. Retry a few times on 404 so the URL reliably lands
      // on the correct row. See the RHS-blank-deck RCA.
      const maxAttempts = 4;
      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        const response = await fetch(`/api/sessions/${sessionId}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(updates),
        });

        if (response.ok) {
          const data = await response.json();
          return data.session;
        }

        if (response.status === 404) {
          if (attempt < maxAttempts) {
            await new Promise((r) => setTimeout(r, 400 * attempt));
            continue;
          }

          const recovered = await ensureSessionRow(sessionId);
          if (recovered) {
            const retryResponse = await fetch(`/api/sessions/${sessionId}`, {
              method: 'PATCH',
              headers: {
                'Content-Type': 'application/json',
              },
              body: JSON.stringify(updates),
            });

            if (retryResponse.ok) {
              const data = await retryResponse.json();
              return data.session;
            }
          }
        }

        throw new Error(`Failed to update session: ${response.status} ${response.statusText}`);
      }
      return null;
    } catch (err) {
      const error = err instanceof Error ? err : new Error('Unknown error');
      setError(error);
      console.error('Error updating session:', error);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  /**
   * Unified close-deck path (Piece 058): distinguishes confirmed deletion,
   * live active build (409 -> leave card with Open deck & Stop), incomplete
   * cleanup (503 -> stay closing for retry), and unknown lookup failures.
   */
  const closeSession = useCallback(async (sessionId: string): Promise<CloseSessionOutcome> => {
    setLoading(true);
    setError(null);

    try {
      const response = await fetch(`/api/sessions/${sessionId}`, {
        method: 'DELETE',
        headers: {
          [STUDIO_CLOSE_DECK_HEADER]: '1',
        },
      });
      const data = await response.json().catch(() => null);

      if (response.ok) {
        if (data?.deleted === true) {
          if (STUDIO_BLANK_START_NEW_SESSION_ENABLED) {
            forgetBlankStartEverywhere(browserBlankStartStorage(), sessionId);
          }
          return { kind: 'deleted', session: data?.session };
        }
        return {
          kind: 'error',
          status: response.status,
          message: 'Deletion was not confirmed. Please try again.',
        };
      }

      if (response.status === 409 && (data?.code === 'ACTIVE_BUILD' || data?.busy === true)) {
        return {
          kind: 'active_build',
          buildId: typeof data?.buildId === 'string' ? data.buildId : null,
          phase: typeof data?.phase === 'string' ? data.phase : null,
          draining: Boolean(data?.draining),
          message: typeof data?.error === 'string' ? data.error : 'Stop any active build first.',
        };
      }

      if (data?.code === 'CLEANUP_INCOMPLETE' || data?.status === 'closing') {
        return {
          kind: 'cleanup_incomplete',
          status: 'closing',
          pendingCleanupCount: Number(data?.pendingCleanupCount || 0),
          message:
            typeof data?.error === 'string'
              ? data.error
              : data?.qaTornDown === false && data?.snapshotDeleted !== false
                ? "We couldn't remove the saved questions yet. Try again."
                : 'Could not finish removing the published link. Retry deletion.',
        };
      }

      return {
        kind: 'error',
        status: response.status,
        message:
          typeof data?.error === 'string'
            ? data.error
            : `Failed to delete session: ${response.statusText}`,
      };
    } catch (err) {
      const error = err instanceof Error ? err : new Error('Unknown error');
      setError(error);
      console.error('Error closing session:', error);
      return {
        kind: 'error',
        status: 0,
        message: 'Could not confirm deletion. Please try again.',
      };
    } finally {
      setLoading(false);
    }
  }, []);

  /**
   * Stop an active build via the existing authenticated Stop control, wait for
   * terminal acknowledgement, and then complete closeSession (Piece 058).
   */
  const stopSessionBuild = useCallback(
    async (
      sessionId: string,
      options?: { buildId?: string | null; userId?: string | null; directorWsUrl?: string; timeoutMs?: number },
    ): Promise<StopBuildOutcome> => {
      return stopActiveBuildAndAwaitTerminal(sessionId, options);
    },
    [],
  );

  const stopAndCloseSession = useCallback(
    async (
      sessionId: string,
      options?: { buildId?: string | null; userId?: string | null; directorWsUrl?: string; timeoutMs?: number },
    ): Promise<CloseSessionOutcome> => {
      const stopped = await stopActiveBuildAndAwaitTerminal(sessionId, options);
      if (!stopped.ok) {
        return {
          kind: 'active_build',
          buildId: options?.buildId ?? null,
          phase: 'building',
          message: stopped.message,
        };
      }
      // Retry briefly only if Director reports the stopped build is still draining an in-flight slide.
      for (let attempt = 0; attempt < 5; attempt++) {
        const outcome = await closeSession(sessionId);
        if (outcome.kind !== 'active_build' || !outcome.draining || attempt === 4) {
          return outcome;
        }
        await new Promise((r) => setTimeout(r, 250));
      }
      return closeSession(sessionId);
    },
    [closeSession],
  );

  /**
   * Delete session (soft delete)
   */
  const deleteSession = useCallback(async (sessionId: string): Promise<boolean> => {
    setLoading(true);
    setError(null);

    try {
      const response = await fetch(`/api/sessions/${sessionId}`, {
        method: 'DELETE',
      });

      if (!response.ok) {
        throw new Error(`Failed to delete session: ${response.statusText}`);
      }

      // NEXT_PUBLIC_STUDIO_BLANK_START_NEW_SESSION: a deleted session's blank-canvas memory goes with it.
      if (STUDIO_BLANK_START_NEW_SESSION_ENABLED) forgetBlankStartEverywhere(browserBlankStartStorage(), sessionId);

      return true;
    } catch (err) {
      const error = err instanceof Error ? err : new Error('Unknown error');
      setError(error);
      console.error('Error deleting session:', error);
      return false;
    } finally {
      setLoading(false);
    }
  }, []);

  /**
   * Save messages in batch
   */
  const saveMessages = useCallback(async (
    sessionId: string,
    messages: Array<{
      id: string;
      messageType: string;
      timestamp: Date | string;
      payload: any;
      userText?: string;
    }>
  ): Promise<{ saved: number; failed: number; total: number } | null> => {
    try {
      let response = await fetch(`/api/sessions/${sessionId}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ messages }),
      });

      if (response.status === 404) {
        const recovered = await ensureSessionRow(sessionId);
        if (recovered) {
          response = await fetch(`/api/sessions/${sessionId}/messages`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ messages }),
          });
        }
      }

      if (!response.ok) {
        const errorText = await response.text().catch(() => '');
        console.error(`❌ Message save failed: ${response.status} ${response.statusText}`, errorText);
        throw new Error(`Failed to save messages: ${response.status} ${response.statusText}`);
      }

      const data = await response.json();
      return data;
    } catch (err) {
      const error = err instanceof Error ? err : new Error('Unknown error');
      console.error('Error saving messages:', error);
      return null;
    }
  }, []);

  return {
    loading,
    error,
    loadSessions,
    loadSession,
    loadSessionResult,
    createSession,
    updateSession,
    deleteSession,
    closeSession,
    stopSessionBuild,
    stopAndCloseSession,
    saveMessages,
  };
}
