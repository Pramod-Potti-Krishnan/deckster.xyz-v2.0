"use client"

// VOICE-SUCCESSION (NEXT_PUBLIC_STUDIO_VOICE_SUCCESSION_ENABLED, default off; DECK-1, 25 Dec 2026): the narration picker's note for a deck whose voice is retired.
// Drawn by components/narration-voice-picker.tsx only with the switch on and the deck still on a retired voice. The look is the picker's own amber notice.
// One button: the whole deck moves to the successor (the picker's own voice change); nothing is recorded by it. Recording stays the picker's own step, priced first.

import { AlertTriangle, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'

export interface NarrationVoiceRetiredNoteProps {
  retiredName: string
  successorName: string
  /** The successor's estimate as the voice cards give it ("est. $0.42"), or its price per minute when the slide count is not known. */
  cost: string
  saving: boolean
  onSwitch: () => void
}

export function NarrationVoiceRetiredNote({ retiredName, successorName, cost, saving, onSwitch }: NarrationVoiceRetiredNoteProps) {
  return (
    <div data-narration-warning="voice-retired" className="studio-narration-warning mb-1.5 flex items-start gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-2 py-1.5 text-[11px] text-amber-700 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-400">
      <AlertTriangle className="mt-px h-3 w-3 flex-shrink-0" />
      <div className="min-w-0 flex-1 space-y-1">
        <p>{retiredName} is no longer available for new recordings. What is already recorded in {retiredName} keeps playing.</p>
        <p>To record again, switch the whole deck to {successorName}. Every slide is then recorded again ({cost}), and until it is, the deck has no narration.</p>
        <Button size="sm" variant="outline" data-narration-voice-switch="true" onClick={onSwitch} disabled={saving} className="h-7 px-2 text-xs">
          {saving ? <Loader2 className="mr-1.5 h-3 w-3 animate-spin" /> : null}
          Switch the deck to {successorName}
        </Button>
      </div>
    </div>
  )
}
