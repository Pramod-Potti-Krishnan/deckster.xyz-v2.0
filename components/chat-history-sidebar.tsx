"use client"

import React, { useState, useEffect } from 'react';
import { X, Plus, Search, CheckSquare, Trash2, Check, Loader2, MessageSquare } from 'lucide-react';
import {
  getCloseDeckConfirmContent,
  useChatSessions,
  SessionListItem as SessionType,
  type CloseSessionOutcome,
} from '@/hooks/use-chat-sessions';
import { SessionListItem } from './session-list-item';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Checkbox } from './ui/checkbox';
import { DeleteConfirmModal } from './delete-confirm-modal';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/use-auth';
import { sessionCacheKey, sessionMetadataCacheKey } from '@/hooks/use-session-cache';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from './ui/alert-dialog';
import { studioCreateLabel } from '@/lib/studio-create-word';
import './studio-session-history.css';

export interface ChatHistorySidebarProps {
  isOpen: boolean;
  onClose: () => void;
  currentSessionId?: string;
  onSessionSelect: (sessionId: string) => void;
  onNewChat: () => void;
}

export function ChatHistorySidebar({
  isOpen,
  onClose,
  currentSessionId,
  onSessionSelect,
  onNewChat
}: ChatHistorySidebarProps) {
  const studio = process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true';
  // PASS2B G56 (NEXT_PUBLIC_STUDIO_CREATE_WORD, default off, Studio shell only): the create button says "New deck".
  const createWord = studio && process.env.NEXT_PUBLIC_STUDIO_CREATE_WORD === 'true';
  const closeDeckUi = (() => {
    try {
      return process.env.NEXT_PUBLIC_STUDIO_CLOSE_DECK_ENABLED === 'true';
    } catch {
      return false;
    }
  })();
  const getCloseConfirm = (count: number) =>
    typeof getCloseDeckConfirmContent === 'function'
      ? getCloseDeckConfirmContent(count)
      : count >= 2
        ? {
            title: `Delete ${Math.floor(count)} decks?`,
            description:
              "You can't get them back here. Their public links stop working too. Files you've already downloaded stay.",
            action: 'Delete decks',
          }
        : {
            title: 'Delete this deck?',
            description:
              "You can't get it back here. If it has a public link, that link stops working too. Files you've already downloaded stay.",
            action: 'Delete deck',
          };
  const { loadSessions, deleteSession, closeSession, stopAndCloseSession, loading } = useChatSessions();
  const { user } = useAuth();
  const { toast } = useToast();
  const [sessions, setSessions] = useState<SessionType[]>([]);
  const [totalSessionCount, setTotalSessionCount] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [sessionsLoadFailed, setSessionsLoadFailed] = useState(false);

  // Selection mode state
  const [isSelectionMode, setIsSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [showBulkDeleteModal, setShowBulkDeleteModal] = useState(false);
  const [isDeletingBulk, setIsDeletingBulk] = useState(false);
  const [deletionProgress, setDeletionProgress] = useState({ current: 0, total: 0 });

  // Success modal state
  const [showSuccessModal, setShowSuccessModal] = useState(false);
  const [deletionSummary, setDeletionSummary] = useState({ count: 0 });
  const [studioBulkDeleteResult, setStudioBulkDeleteResult] = useState<{ confirmed: number; unresolved: number; total: number } | null>(null);
  const [closeConfirmIds, setCloseConfirmIds] = useState<string[] | null>(null);
  const [isClosingConfirm, setIsClosingConfirm] = useState(false);
  const [liveBuildById, setLiveBuildById] = useState<Record<string, { buildId: string | null; stopping: boolean; error?: string }>>({});
  const [retryingClosingIds, setRetryingClosingIds] = useState<Record<string, boolean>>({});
  const [closingErrorById, setClosingErrorById] = useState<Record<string, string>>({});

  const clearSessionCache = (sessionId: string) => {
    const cacheOwner = user?.id ?? user?.email ?? '';
    if (!cacheOwner) return;
    sessionStorage.removeItem(sessionCacheKey(cacheOwner, sessionId));
    sessionStorage.removeItem(sessionMetadataCacheKey(cacheOwner, sessionId));
  };

  // Load sessions when sidebar opens
  useEffect(() => {
    if (isOpen) {
      loadSessionsData();
    }
  }, [isOpen]);

  const loadSessionsData = async () => {
    setSessionsLoading(true);
    setSessionsLoadFailed(false);
    const result = await loadSessions({ limit: 50, status: 'active' });
    if (result) {
      setSessions(result.sessions);
      setTotalSessionCount(result.pagination?.total || result.sessions.length);
    }
    setSessionsLoadFailed(!result);
    setSessionsLoading(false);
  };

  const applyCloseOutcome = (sessionId: string, outcome: CloseSessionOutcome): boolean => {
    if (outcome.kind === 'deleted') {
      try {
        clearSessionCache(sessionId);
      } catch (error) {
        console.error('Failed to clear sessionStorage:', error);
      }
      setSessions(prev => prev.filter(s => s.id !== sessionId));
      setLiveBuildById(prev => {
        if (!(sessionId in prev)) return prev;
        const next = { ...prev };
        delete next[sessionId];
        return next;
      });
      setClosingErrorById(prev => {
        if (!(sessionId in prev)) return prev;
        const next = { ...prev };
        delete next[sessionId];
        return next;
      });
      return true;
    }
    if (outcome.kind === 'active_build') {
      setLiveBuildById(prev => ({
        ...prev,
        [sessionId]: { buildId: outcome.buildId, stopping: false, error: outcome.message },
      }));
      return false;
    }
    if (outcome.kind === 'cleanup_incomplete') {
      setSessions(prev => prev.map(s => (s.id === sessionId ? { ...s, status: 'closing' } : s)));
      setLiveBuildById(prev => {
        if (!(sessionId in prev)) return prev;
        const next = { ...prev };
        delete next[sessionId];
        return next;
      });
      setClosingErrorById(prev => ({ ...prev, [sessionId]: outcome.message }));
      return false;
    }
    return false;
  };

  const runCloseForIds = async (ids: string[]) => {
    if (!ids.length || !closeSession) return;
    setIsClosingConfirm(true);
    setDeletionProgress({ current: 0, total: ids.length });
    const confirmedIds = new Set<string>();
    const unresolvedIds = new Set(ids);
    try {
      for (let i = 0; i < ids.length; i++) {
        const sessionId = ids[i];
        setDeletionProgress({ current: i + 1, total: ids.length });
        const outcome = await closeSession(sessionId);
        if (applyCloseOutcome(sessionId, outcome)) {
          confirmedIds.add(sessionId);
          unresolvedIds.delete(sessionId);
        } else if (outcome.kind === 'cleanup_incomplete' && ids.length === 1) {
          toast({
            title: 'Cleanup pending',
            description: outcome.message,
            variant: 'destructive',
          });
        } else if (outcome.kind === 'error' && ids.length === 1) {
          toast({
            title: 'Delete failed',
            description: outcome.message,
            variant: 'destructive',
          });
        }
      }
    } finally {
      setCloseConfirmIds(null);
      setIsClosingConfirm(false);
      if (ids.length > 1) {
        setSelectedIds(unresolvedIds);
        setIsSelectionMode(unresolvedIds.size > 0);
        if (unresolvedIds.size > 0) {
          setStudioBulkDeleteResult({ confirmed: confirmedIds.size, unresolved: unresolvedIds.size, total: ids.length });
        } else {
          setDeletionSummary({ count: confirmedIds.size });
          setShowSuccessModal(true);
        }
      } else if (confirmedIds.size === 1) {
        toast({
          title: 'Session deleted',
          description: 'The session has been successfully deleted.',
        });
      }
    }
    if (currentSessionId && confirmedIds.has(currentSessionId)) {
      onNewChat();
    }
  };

  const handleStopAndCloseSidebarSession = async (sessionId: string) => {
    if (!stopAndCloseSession) return;
    const entry = liveBuildById[sessionId];
    setLiveBuildById(prev => ({
      ...prev,
      [sessionId]: { buildId: entry?.buildId ?? null, stopping: true, error: undefined },
    }));
    const outcome = await stopAndCloseSession(sessionId, {
      buildId: entry?.buildId ?? null,
      userId: user?.id ?? null,
    });
    const removed = applyCloseOutcome(sessionId, outcome);
    if (removed) {
      setSelectedIds(prev => {
        if (!prev.has(sessionId)) return prev;
        const next = new Set(prev);
        next.delete(sessionId);
        return next;
      });
      if (sessionId === currentSessionId) onNewChat();
      toast({
        title: 'Session deleted',
        description: 'The session has been successfully deleted.',
      });
    } else if (outcome.kind === 'error') {
      setLiveBuildById(prev => ({
        ...prev,
        [sessionId]: { buildId: entry?.buildId ?? null, stopping: false, error: outcome.message },
      }));
    }
  };

  const handleRetryClosingSidebarSession = async (sessionId: string) => {
    if (!closeSession) return;
    setRetryingClosingIds(prev => ({ ...prev, [sessionId]: true }));
    try {
      const outcome = await closeSession(sessionId);
      const removed = applyCloseOutcome(sessionId, outcome);
      if (removed) {
        if (sessionId === currentSessionId) onNewChat();
        toast({
          title: 'Session deleted',
          description: 'The session has been successfully deleted.',
        });
      } else if (outcome.kind === 'error' || outcome.kind === 'cleanup_incomplete') {
        if (outcome.kind === 'error') {
          setClosingErrorById(prev => ({ ...prev, [sessionId]: outcome.message }));
        }
        toast({
          title: 'Cleanup pending',
          description: outcome.message,
          variant: 'destructive',
        });
      }
    } finally {
      setRetryingClosingIds(prev => ({ ...prev, [sessionId]: false }));
    }
  };

  // Handle session deletion
  const handleDeleteSession = async (sessionId: string) => {
    const success = await deleteSession(sessionId);
    if (success) {
      // Clear sessionStorage cache for deleted session
      try {
        clearSessionCache(sessionId);
        console.log(`🗑️ Cleared sessionStorage cache for deleted session: ${sessionId}`);
      } catch (error) {
        console.error('❌ Failed to clear sessionStorage:', error);
      }

      // Remove from local state
      setSessions(prev => prev.filter(s => s.id !== sessionId));

      // If we deleted the current session, navigate to new chat
      if (sessionId === currentSessionId) {
        onNewChat();
      }

      // Show success toast
      toast({
        title: "Session deleted",
        description: "The session has been successfully deleted.",
      });
    } else {
      toast({
        title: "Delete failed",
        description: "Failed to delete session. Please try again.",
        variant: "destructive",
      });
    }
  };

  // Toggle selection mode
  const toggleSelectionMode = () => {
    if (isSelectionMode) {
      // Exiting selection mode - clear selections
      setSelectedIds(new Set());
    }
    setIsSelectionMode(!isSelectionMode);
  };

  // Handle individual session selection
  const handleSelectionChange = (sessionId: string, selected: boolean) => {
    setSelectedIds(prev => {
      const newSet = new Set(prev);
      if (selected) {
        newSet.add(sessionId);
      } else {
        newSet.delete(sessionId);
      }
      return newSet;
    });
  };

  // Select all visible (filtered) sessions
  const handleSelectAll = (checked: boolean) => {
    if (checked) {
      const allIds = new Set(filteredSessions.map(s => s.id));
      setSelectedIds(allIds);
    } else {
      setSelectedIds(new Set());
    }
  };

  // Studio reconciles only confirmed outcomes; unresolved IDs stay available for review.
  const handleStudioBulkDelete = async () => {
    const idsToDelete = Array.from(selectedIds);
    const confirmedIds = new Set<string>();
    const unresolvedIds = new Set(idsToDelete);
    if (idsToDelete.length === 0) return;

    setIsDeletingBulk(true);
    setStudioBulkDeleteResult(null);
    setDeletionProgress({ current: 0, total: idsToDelete.length });
    try {
      for (let i = 0; i < idsToDelete.length; i++) {
        const sessionId = idsToDelete[i];
        setDeletionProgress({ current: i + 1, total: idsToDelete.length });
        const success = await deleteSession(sessionId);
        if (success) {
          confirmedIds.add(sessionId);
          unresolvedIds.delete(sessionId);
          try {
            clearSessionCache(sessionId);
          } catch (error) {
            console.error('Failed to clear sessionStorage:', error);
          }
        }
      }
    } catch (error) {
      // The hook normally returns false. Preserve unconfirmed and unattempted IDs
      // if an unexpected exception interrupts the sequential native callbacks.
      console.error('Bulk delete error:', error);
    } finally {
      setSessions(previous => previous.filter(session => !confirmedIds.has(session.id)));
      setSelectedIds(unresolvedIds);
      setIsSelectionMode(unresolvedIds.size > 0);
      setShowBulkDeleteModal(false);
      if (unresolvedIds.size > 0) {
        setStudioBulkDeleteResult({ confirmed: confirmedIds.size, unresolved: unresolvedIds.size, total: idsToDelete.length });
      } else {
        setDeletionSummary({ count: confirmedIds.size });
        setShowSuccessModal(true);
      }
      setIsDeletingBulk(false);
    }

    if (currentSessionId && confirmedIds.has(currentSessionId)) {
      onNewChat();
    }
  };

  // Handle bulk delete
  const handleBulkDelete = async () => {
    if (studio) {
      await handleStudioBulkDelete();
      return;
    }
    setIsDeletingBulk(true);
    const idsToDelete = Array.from(selectedIds);
    let successCount = 0;
    let failedCount = 0;

    // Initialize progress tracking
    setDeletionProgress({ current: 0, total: idsToDelete.length });

    try {
      // Delete each session
      for (let i = 0; i < idsToDelete.length; i++) {
        const sessionId = idsToDelete[i];

        // Update progress before each deletion
        setDeletionProgress({ current: i + 1, total: idsToDelete.length });

        const success = await deleteSession(sessionId);
        if (success) {
          // Clear sessionStorage cache for deleted session
          try {
            clearSessionCache(sessionId);
            console.log(`🗑️ Cleared sessionStorage cache for deleted session: ${sessionId}`);
          } catch (error) {
            console.error('❌ Failed to clear sessionStorage:', error);
          }
          successCount++;
        } else {
          failedCount++;
        }
      }

      // Update local state - remove successfully deleted sessions
      setSessions(prev => prev.filter(s => !selectedIds.has(s.id) || failedCount > 0));

      // If current session was deleted, navigate to new chat
      if (currentSessionId && selectedIds.has(currentSessionId)) {
        onNewChat();
      }

      // Clear selections and exit selection mode
      setSelectedIds(new Set());
      setIsSelectionMode(false);
      setShowBulkDeleteModal(false);

      // Show success modal instead of toast
      setDeletionSummary({ count: successCount });
      setShowSuccessModal(true);
    } catch (error) {
      console.error('Bulk delete error:', error);
      toast({
        title: "Delete failed",
        description: "An error occurred while deleting sessions.",
        variant: "destructive",
      });
    } finally {
      setIsDeletingBulk(false);
    }
  };

  // Filter sessions by search query
  const filteredSessions = sessions.filter(session => {
    if (!searchQuery) return true;
    const query = searchQuery.toLowerCase();
    return (
      session.title?.toLowerCase().includes(query) ||
      session.messages?.[0]?.userText?.toLowerCase().includes(query)
    );
  });

  return (
    <>
      {/* Sidebar — slides in from the left, BELOW the h-14 toolbar so the
          toggle button (PanelLeft in BuilderHeader) stays accessible.
          No backdrop: same pattern as ChatGPT / Notion / VS Code where the
          sidebar coexists with the main content rather than dimming it. */}
      <div
        data-studio-session-history={studio ? "true" : undefined}
        data-studio-v4-session-list="true"
        data-studio-v4-session-open={isOpen ? "true" : "false"}
        role={studio ? "complementary" : undefined}
        aria-label={studio ? "Sessions" : undefined}
        aria-hidden={studio && !isOpen ? true : undefined}
        inert={studio && !isOpen ? true : undefined}
        className={`
          fixed top-14 left-0 bottom-0 w-80 bg-slate-50 dark:bg-slate-950
          shadow-xl border-r border-slate-200 dark:border-slate-800 z-40
          transform transition-transform duration-300 ease-in-out
          flex flex-col
          ${isOpen ? 'translate-x-0' : '-translate-x-full'}
        `}
      >
        {/* Classic uses the toolbar toggle; Studio also provides a local close control. */}
        <div data-studio-session-part={studio ? "header" : undefined} className="flex items-center justify-between px-3 py-2 border-b border-gray-200 dark:border-gray-700">
          <h2 className="text-xs font-semibold text-gray-900 dark:text-slate-100">{studio ? 'Sessions' : 'Your decks'}</h2>
          <div className="flex items-center gap-2">
            {/* Select Mode Toggle */}
            <Button
              onClick={toggleSelectionMode}
              variant={isSelectionMode ? "default" : "ghost"}
              size="sm"
              className="h-6 text-[10px] px-2"
              aria-pressed={studio ? isSelectionMode : undefined}
            >
              <CheckSquare className="w-3 h-3 mr-1" />
              {isSelectionMode ? 'Cancel' : 'Select'}
            </Button>
            {studio && <button type="button" onClick={onClose} aria-label="Close sessions"><X size={15} aria-hidden="true" /></button>}
          </div>
        </div>

        {/* New Chat Button */}
        <div data-studio-session-part={studio ? "new" : undefined} className="px-3 py-2 border-b border-gray-200 dark:border-gray-700">
          <Button
            onClick={() => {
              onNewChat();
              onClose();
            }}
            className="w-full h-7 text-[11px]"
            size="sm"
          >
            <Plus className="w-3 h-3 mr-1.5" />
            {studio ? studioCreateLabel(createWord, 'Presentation') : 'New Chat'}
          </Button>
        </div>

        {/* Search */}
        <div data-studio-session-part={studio ? "search" : undefined} className="px-3 py-2 border-b border-gray-200 dark:border-gray-700">
          {isSelectionMode ? (
            /* Select All Checkbox - visible in selection mode */
            <div className="flex items-center gap-2 px-1">
              <Checkbox
                checked={filteredSessions.length > 0 && selectedIds.size === filteredSessions.length}
                onCheckedChange={handleSelectAll}
                id="select-all"
              />
              <label
                htmlFor="select-all"
                className="text-[11px] font-medium cursor-pointer select-none"
              >
                Select All Visible ({selectedIds.size}/{filteredSessions.length})
              </label>
            </div>
          ) : (
            /* Search Input - visible in normal mode */
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 transform -translate-y-1/2 w-3 h-3 text-gray-400" />
              <Input
                type="text"
                placeholder={studio ? "Find a conversation…" : "Search sessions..."}
                aria-label={studio ? "Search sessions" : undefined}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-8 h-7 text-[11px]"
              />
              {studio && searchQuery && <button type="button" data-studio-session-part={studio ? "clear-search" : undefined} onClick={() => setSearchQuery('')} aria-label="Clear session search"><X size={12} aria-hidden="true" /></button>}
            </div>
          )}
        </div>
        {studio && <div data-studio-session-part={studio ? "eyebrow" : undefined}>Your conversations</div>}

        {/* Session List */}
        <div data-studio-session-part={studio ? "list" : undefined} className="flex-1 overflow-y-auto p-1.5">
          {studio && studioBulkDeleteResult && (
            <div data-studio-session-part="bulk-result" role="status">
              <strong>{studioBulkDeleteResult.confirmed > 0
                ? `Deleted ${studioBulkDeleteResult.confirmed} of ${studioBulkDeleteResult.total} selected sessions.`
                : 'No session deletions confirmed.'}</strong>
              <p>Deletion could not be confirmed for {studioBulkDeleteResult.unresolved} session{studioBulkDeleteResult.unresolved !== 1 ? 's' : ''}. The unresolved sessions were kept selected. Review the selection before retrying.</p>
              <button type="button" onClick={() => setStudioBulkDeleteResult(null)} aria-label="Dismiss bulk deletion result">Dismiss</button>
            </div>
          )}
          {studio && sessionsLoadFailed && (
            <div data-studio-session-part={studio ? "state" : undefined} role="status" className="flex flex-col items-center justify-center text-center">
              <p>Couldn’t load your sessions</p><p>{sessions.length > 0 ? 'The sessions already shown are still available.' : 'Try loading your session list again.'}</p>
              <button type="button" onClick={() => void loadSessionsData()} disabled={sessionsLoading}>Try again</button>
            </div>
          )}
          {studio && sessionsLoading && sessions.length > 0 && <div data-studio-session-part={studio ? "refresh" : undefined} role="status"><Loader2 size={12} className="animate-spin" aria-hidden="true" />Refreshing sessions…</div>}
          {(studio ? sessionsLoading : loading) && sessions.length === 0 ? (
            <div data-studio-session-part={studio ? "state" : undefined} role={studio ? "status" : undefined} className="flex items-center justify-center h-32 text-gray-500 text-[11px]">
              {studio && <Loader2 size={14} className="animate-spin" aria-hidden="true" />}
              Loading sessions...
            </div>
          ) : studio && sessionsLoadFailed && sessions.length === 0 ? null : filteredSessions.length === 0 ? (
            <div data-studio-session-part={studio ? "state" : undefined} className="flex flex-col items-center justify-center h-32 text-gray-500 text-center px-4">
              {studio && <MessageSquare size={21} aria-hidden="true" />}
              {searchQuery ? (
                <>
                  <p className="text-[11px]">No sessions found</p>
                  <p className="text-[10px] mt-1">Try a different search term</p>
                </>
              ) : (
                <>
                  <p className="text-[11px]">No chat history yet</p>
                  <p className="text-[10px] mt-1">Start a new chat to begin</p>
                </>
              )}
            </div>
          ) : (
            <div className="space-y-0.5">
              {filteredSessions.map(session => {
                const liveBuild = closeDeckUi ? liveBuildById[session.id] : undefined;
                const isClosing = closeDeckUi && session.status === 'closing';
                return (
                  <div key={session.id} className="relative">
                    <SessionListItem
                      session={session}
                      isActive={session.id === currentSessionId}
                      onClick={() => {
                        if (isClosing) return;
                        onSessionSelect(session.id);
                        onClose();
                      }}
                      onDelete={closeDeckUi ? undefined : handleDeleteSession}
                      isSelectionMode={isSelectionMode}
                      isSelected={selectedIds.has(session.id)}
                      onSelectionChange={handleSelectionChange}
                    />
                    {closeDeckUi && !isSelectionMode && !isClosing && !liveBuild && (
                      <button
                        type="button"
                        data-studio-session-part="row-delete"
                        data-studio-close-deck-trigger="true"
                        aria-label={`Delete ${session.title || 'Untitled Session'}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setCloseConfirmIds([session.id]);
                        }}
                        className="absolute top-2 right-2 p-1.5 rounded-md bg-white dark:bg-gray-800 shadow-sm text-gray-400 hover:text-red-500 hover:bg-red-50 border border-gray-200 dark:border-gray-700"
                        title="Delete session"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                    {liveBuild && (
                      <div
                        data-studio-session-live-build="true"
                        role="status"
                        className="mt-1 rounded border border-amber-200 bg-amber-50 px-2 py-1.5 text-[10px] text-amber-950"
                      >
                        <p className="mb-1 font-medium">{liveBuild.error || 'Stop any active build first.'}</p>
                        <div className="flex items-center gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            data-studio-session-open="true"
                            className="h-6 text-[10px] px-2"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSessionSelect(session.id);
                              onClose();
                            }}
                          >
                            Open deck
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="destructive"
                            data-studio-session-stop="true"
                            disabled={liveBuild.stopping}
                            className="h-6 text-[10px] px-2"
                            onClick={(e) => {
                              e.stopPropagation();
                              return handleStopAndCloseSidebarSession(session.id);
                            }}
                          >
                            {liveBuild.stopping ? 'Stopping…' : 'Stop'}
                          </Button>
                        </div>
                      </div>
                    )}
                    {isClosing && (
                      <div
                        data-studio-session-closing="true"
                        role="status"
                        className="mt-1 flex items-center justify-between gap-2 rounded border border-red-200 bg-red-50 px-2 py-1 text-[10px] text-red-900"
                      >
                        <span data-studio-session-closing-error={closingErrorById[session.id] ? 'true' : undefined}>
                          {closingErrorById[session.id] || 'Deletion pending'}
                        </span>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          data-studio-session-retry-delete="true"
                          disabled={Boolean(retryingClosingIds[session.id])}
                          className="h-6 text-[10px] px-2"
                          onClick={(e) => {
                            e.stopPropagation();
                            return handleRetryClosingSidebarSession(session.id);
                          }}
                        >
                          {retryingClosingIds[session.id] ? 'Retrying…' : 'Retry deletion'}
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Bulk Action Bar - appears when items selected */}
        {isSelectionMode && selectedIds.size > 0 && (
          <div data-studio-session-part={studio ? "bulk-actions" : undefined} className="px-3 py-2 border-t-2 border-blue-500 bg-blue-50 dark:bg-blue-900/20">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-medium text-blue-700 dark:text-blue-300">
                {selectedIds.size} selected
              </p>
              <Button
                onClick={() => {
                  if (closeDeckUi) {
                    setCloseConfirmIds(Array.from(selectedIds));
                  } else {
                    setShowBulkDeleteModal(true);
                  }
                }}
                variant="destructive"
                size="sm"
                className="h-7 text-[11px]"
              >
                <Trash2 className="w-3 h-3 mr-1.5" />
                Delete Selected
              </Button>
            </div>
          </div>
        )}

        {/* Footer */}
        <div data-studio-session-part={studio ? "footer" : undefined} className="px-3 py-2 border-t border-gray-200 dark:border-gray-700">
          <p className="text-[10px] text-gray-500 text-center">
            {sessions.length < totalSessionCount ? (
              <>Showing {sessions.length} of {totalSessionCount} sessions</>
            ) : (
              <>{filteredSessions.length} {filteredSessions.length === 1 ? 'session' : 'sessions'}</>
            )}
          </p>
        </div>
      </div>

      {/* Bulk Delete Confirmation Modal */}
      {closeDeckUi ? (() => {
        const closeConfirm = getCloseConfirm(closeConfirmIds?.length ?? 1);
        return (
          <AlertDialog
            open={Boolean(closeConfirmIds && closeConfirmIds.length > 0)}
            onOpenChange={(open) => {
              if (!open && !isClosingConfirm) setCloseConfirmIds(null);
            }}
          >
            <AlertDialogContent data-studio-session-dialog={studio ? 'session-history' : undefined} className="max-w-md">
              <AlertDialogHeader>
                <AlertDialogTitle>{closeConfirm.title}</AlertDialogTitle>
                <AlertDialogDescription data-studio-close-deck-description="true" className="pt-2">
                  {closeConfirm.description}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  disabled={isClosingConfirm}
                  onClick={() => setCloseConfirmIds(null)}
                >
                  Cancel
                </Button>
                <AlertDialogAction
                  data-studio-close-deck-confirm="true"
                  disabled={isClosingConfirm}
                  onClick={(event) => {
                    event.preventDefault();
                    if (closeConfirmIds) return runCloseForIds(closeConfirmIds);
                  }}
                >
                  {isClosingConfirm
                    ? deletionProgress.total > 1
                      ? `Deleting ${deletionProgress.current}/${deletionProgress.total}…`
                      : 'Deleting…'
                    : closeConfirm.action}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        );
      })() : (
        <DeleteConfirmModal
          studioSurface={studio ? 'session-history' : undefined}
          open={showBulkDeleteModal}
          onOpenChange={setShowBulkDeleteModal}
          onConfirm={handleBulkDelete}
          sessionTitles={Array.from(selectedIds).map(id => {
            const session = sessions.find(s => s.id === id);
            return session?.title || 'Untitled Session';
          })}
          isDeleting={isDeletingBulk}
          deletionProgress={deletionProgress}
        />
      )}

      {/* Success Modal */}
      <AlertDialog open={showSuccessModal} onOpenChange={setShowSuccessModal}>
        <AlertDialogContent data-studio-session-dialog={studio ? 'session-history' : undefined} className="max-w-sm">
          <AlertDialogHeader>
            <div className="flex items-center gap-3">
              <div className="rounded-full bg-green-100 dark:bg-green-900/20 p-2">
                <Check className="h-5 w-5 text-green-600 dark:text-green-500" />
              </div>
              <AlertDialogTitle>Sessions Deleted</AlertDialogTitle>
            </div>
            <AlertDialogDescription className="pt-2">
              Successfully deleted {deletionSummary.count} session{deletionSummary.count !== 1 ? 's' : ''}.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogAction onClick={() => setShowSuccessModal(false)}>
              OK
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
