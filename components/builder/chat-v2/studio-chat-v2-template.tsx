"use client"

// PK-2012-K (NEXT_PUBLIC_STUDIO_CHAT_V2, default off): the + menu's Template picker body. It is the template picker's own body (PK-2012-P F9: the short one, `simple`: "Select a template" and "Upload a template…"): with the composer's popups flag
// (NEXT_PUBLIC_STUDIO_COMPOSER_POPUPS_V2) the composer popup body, else the classic list (Template library, then the saved templates), exactly as TemplatePicker draws them
// inside its dropdown. Only the trigger differs: the + menu's Template row instead of the toolbar icon.
import React from "react"
import { LayoutTemplate } from "lucide-react"
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu"
import { ComposerTemplatePopupBody, TemplatePickerContent } from "@/components/builder/template-picker"
import { keepPopupOpenForDropdownList, type ComposerLibraryRequest } from "@/lib/studio-composer-popups"
import type { TemplateSelection } from "@/hooks/use-templates"

export interface ChatV2TemplateBodyProps {
  /** The composer's popups flag: the composer popup body. */
  dropdowns: boolean
  onSelect: (template: TemplateSelection) => void
  selectionLocked: boolean
  showSavedTemplates: boolean
  selectedTemplateId: string | null
  onOpenLibrary?: () => void
  onComposerAction?: (request: ComposerLibraryRequest) => void
  composerUserId: string | null
  open: boolean
  close: () => void
}

export function ChatV2TemplateBody(p: ChatV2TemplateBodyProps) {
  if (p.dropdowns) {
    return <ComposerTemplatePopupBody simple onSelect={p.onSelect} open={p.open} mode="generation" showSavedTemplates={p.showSavedTemplates} selectionLocked={p.selectionLocked}
      selectedTemplateId={p.selectedTemplateId} onClose={p.close} onOpenLibrary={p.onOpenLibrary} onComposerAction={p.onComposerAction} composerUserId={p.composerUserId} />
  }
  return (
    <>
      {p.onOpenLibrary && <DropdownMenuItem onSelect={() => { p.close(); p.onOpenLibrary?.() }}>
        <LayoutTemplate className="mr-2 h-4 w-4" /> Template library
      </DropdownMenuItem>}
      {p.onOpenLibrary && p.showSavedTemplates && <DropdownMenuSeparator />}
      {p.showSavedTemplates && (p.selectionLocked && p.onOpenLibrary
        ? <DropdownMenuItem disabled>Template selection is locked for this deck</DropdownMenuItem>
        : <TemplatePickerContent onSelect={p.onSelect} isOpen={p.open} mode="generation" />)}
    </>
  )
}

/** The dropdown's own attributes, as TemplatePicker sets them in each mode. */
export function chatV2TemplateContentProps(dropdowns: boolean): Record<string, unknown> {
  return dropdowns ? {
    "data-studio-composer-menu": "template", "data-studio-composer-dd": "true", "data-studio-v4-chrome": process.env.NEXT_PUBLIC_STUDIO_V4_TOKENS === "true" ? "true" : undefined,
    "data-studio-v4-menu": "template", className: "studio-template-popover", onEscapeKeyDown: keepPopupOpenForDropdownList,
    onKeyDownCapture: (event: React.KeyboardEvent) => { if (event.key === "Tab") event.stopPropagation() },
  } : { className: "w-64" }
}
