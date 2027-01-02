"use client"

import React, { useState } from 'react'
import { Play, Square } from 'lucide-react'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import type { NarrationControl } from '@/lib/build-narration-heuristics'
import { isBuildControlRequestPending } from '@/lib/build-control-helpers'

export interface PauseStopControlProps {
  /** NEXT_PUBLIC_BUILD_CONTROL — renders nothing when false (Phase 5 flag). */
  enabled: boolean
  control: NarrationControl
  slidesDone: number
  slideCount: number
  onResume: () => void
  onStop: () => void
  /** Piece 065 (NEXT_PUBLIC_STUDIO_STAGE_ACTIONS_ENABLED): explicit canResume gate & running flag for stage actions. */
  canResume?: boolean | null
  running?: boolean
}

/**
 * Resume / Stop for a running build. Optimistic labels until the
 * Director ack (build_phase paused/stopped) flips the control state.
 * Stop is NON-DESTRUCTIVE by contract (plan §12 #6): built slides and the
 * strawman are always kept.
 */
export function PauseStopControl({
  enabled,
  control,
  slidesDone,
  slideCount,
  onResume,
  onStop,
  canResume,
  running,
}: PauseStopControlProps) {
  const [confirmStop, setConfirmStop] = useState(false)
  const stageActionsEnabled = process.env.NEXT_PUBLIC_STUDIO_STAGE_ACTIONS_ENABLED === 'true'
  if (!enabled) return null
  if (!stageActionsEnabled && process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' && process.env.NEXT_PUBLIC_STUDIO_CHAT_CLEAN === 'true') return null // CHAT-CLEAN: one stop concept; the composer's Send <-> Stop and the slim Continue bar replace these

  const paused = control === 'paused'
  const resuming = control === 'resume_requested'
  const stopping = control === 'stop_requested'
  const stopped = control === 'stopped'
  const pending = isBuildControlRequestPending(control)

  if (stageActionsEnabled) {
    const showContinue = (paused || stopped || resuming) && canResume === true
    const showStop = (running !== undefined ? running : (!paused && !stopped)) || stopping
    if (!showContinue && !showStop) return null
    return (
      <div className="flex items-center gap-1.5" data-testid="bn-controls" data-studio-stage-actions="true">
        {showContinue && (
          <button
            type="button"
            data-studio-stage-action="continue"
            onClick={onResume}
            disabled={pending}
            className="flex items-center gap-1 rounded-md bg-primary px-2 py-1 text-xs text-primary-foreground hover:opacity-90 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Play className="h-3 w-3" />
            {resuming ? 'Continuing…' : 'Continue'}
          </button>
        )}
        {showStop && (
          <button
            type="button"
            data-studio-stage-action="stop"
            onClick={onStop}
            disabled={pending}
            className="flex items-center gap-1 rounded-md border border-border bg-card px-2 py-1 text-xs text-muted-foreground hover:text-foreground hover:bg-muted disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Square className="h-3 w-3" />
            {stopping ? 'Stopping…' : 'Stop'}
          </button>
        )}
      </div>
    )
  }

  return (
    <div className="flex items-center gap-1.5" data-testid="bn-controls">
      {(paused || stopped || resuming) && (
        <button
          type="button"
          onClick={onResume}
          disabled={resuming}
          className="flex items-center gap-1 rounded-md bg-primary px-2 py-1 text-xs text-primary-foreground hover:opacity-90 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Play className="h-3 w-3" />
          {resuming ? 'Resuming…' : 'Resume'}
        </button>
      )}
      {!stopped && (
        <button
          type="button"
          onClick={() => setConfirmStop(true)}
          disabled={pending}
          className="flex items-center gap-1 rounded-md border border-border bg-card px-2 py-1 text-xs text-muted-foreground hover:text-foreground hover:bg-muted disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Square className="h-3 w-3" />
          {stopping ? 'Stopping…' : 'Stop'}
        </button>
      )}

      <AlertDialog open={confirmStop} onOpenChange={setConfirmStop}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Stop building?</AlertDialogTitle>
            <AlertDialogDescription>
              {slidesDone > 0
                ? `The ${slidesDone} finished slide${slidesDone === 1 ? '' : 's'} (of ${slideCount}) will be kept, and you can resume later from where it stopped.`
                : 'Progress so far will be kept, and you can resume later from where it stopped.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep building</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setConfirmStop(false)
                onStop()
              }}
            >
              Stop
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
