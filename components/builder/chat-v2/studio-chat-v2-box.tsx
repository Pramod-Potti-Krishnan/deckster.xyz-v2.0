"use client"

// PK-2012-K (NEXT_PUBLIC_STUDIO_CHAT_V2, default off): the chat panel's bottom, one rounded box. ChatInput draws it in place of its own return only with the switch on, and hands it everything:
// the text and its handlers, Send and Stop (chat clean's build stop, or the template reuse stop), the theme and template pickers' own bodies (the composer's StudioThemeMenu and the template
// picker's popup body, with the composer's own state), the uploads, the level picker's value, plan and handler, the three research switches, the call. Nothing here sends anything new:
// a choice calls the handler the old composer called. The one thing it keeps of its own is the memory of the speed and the three switches per deck (lib/studio-chat-v2.ts, this browser's storage).
import React, { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { createPortal } from "react-dom"
import * as PopoverPrimitive from "@radix-ui/react-popover"
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { AlertCircle, ArrowUp, Check, ChevronDown, ChevronRight, HardDrive, LayoutTemplate, Loader2, Mic, Palette, Paperclip, Plus, SlidersHorizontal, Square, X } from "lucide-react"
import type { UploadedFile } from "@/components/file-chip"
import type { LevelPickerProps } from "@/components/builder/thinking-levels/level-picker"
import type { VoiceCallComposerProps } from "@/lib/studio-voice-call-ui"
import { levelPick, type ThinkingLevel } from "@/lib/studio-thinking-levels"
import { HIGH_LIGHT_ONLY_ENABLED, levelHeld, speedRowsWithLightOnly, useHighLightOnlyFacts } from "@/lib/studio-high-light-only" // HIGH-LIGHT-ONLY
import { CHAT_V2_SWITCHES, CHAT_V2_WORDS, chatV2Advanced, chatV2NextSourceStep, chatV2ReadPrefs, chatV2SpeedButton, chatV2SpeedRows, chatV2WritePrefs, type ChatV2Prefs, type ChatV2Sources, type ChatV2SwitchId } from "@/lib/studio-chat-v2"
import "./studio-chat-v2.css"
import { CHAT_V2_WORDS as CHAT_V2_MAYA_WORDS } from "@/lib/studio-chat-v2" // CHAT-V2-FIX-K (PK-2012-P slice K, F10; NEXT_PUBLIC_STUDIO_CHAT_V2, default off): the Maya words under their own name, for the companion's below
import { companionWords, useStudioCompanion } from "@/hooks/use-studio-companion" // CHAT-V2-FIX-K
import { chatV2FixWReadPrefs, chatV2FixWWords, chatV2FixWWritePrefs } from "@/lib/studio-chat-v2-fix-w" // CHAT-V2-FIX-W (PK-2012-P slice W; NEXT_PUBLIC_STUDIO_CHAT_V2_WEB_OFF, default off): Web search starts off, under its own storage key

const ICON = { strokeWidth: 1.8, "aria-hidden": true as const }
const NARROW_QUERY = "(max-width: 640px)"
/** The speed menu's heading names its radio group (one chat box per page, so a fixed id is unique). */
const SPEED_HEADING_ID = "studio-chat-v2-speed-heading"

function useNarrow(): boolean {
  const [narrow, setNarrow] = useState(false)
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return
    const query = window.matchMedia(NARROW_QUERY)
    const update = () => setNarrow(query.matches)
    update()
    query.addEventListener("change", update)
    return () => query.removeEventListener("change", update)
  }, [])
  return narrow
}

/** The four-bar meter: bars 3 px wide, 5 / 8 / 11 / 14 px tall, the first `bars` filled. */
export function ChatV2Meter({ bars }: { bars: number }) {
  return <span data-studio-chat-v2-meter={bars} aria-hidden="true">{[1, 2, 3, 4].map(i => <i key={i} data-on={i <= bars ? "true" : "false"} />)}</span>
}

/** Arrow keys move between a menu's enabled rows (Home / End too); Esc and outside clicks are Radix's. */
function moveFocus(event: React.KeyboardEvent<HTMLElement>) {
  if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return
  const rows = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(":is([data-studio-chat-v2-row], [data-studio-chat-v2-switch], [data-studio-chat-v2-remedy]):not([disabled]):not([aria-disabled='true'])"))
  if (rows.length === 0) return
  event.preventDefault()
  const at = rows.indexOf(document.activeElement as HTMLElement)
  const next = event.key === "Home" ? 0 : event.key === "End" ? rows.length - 1 : event.key === "ArrowDown" ? (at + 1) % rows.length : (at - 1 + rows.length) % rows.length
  rows[next]?.focus()
}

export interface ChatV2ThemeChip { label: string; color?: string; locked: boolean; sync: "idle" | "syncing" | "applied" | "failed"; syncError?: string | null; onClear: () => void }
export interface ChatV2TemplateChip { name: string; ready: boolean; reason?: string | null; locked: boolean; onClear: () => void }
/** Theme or Template: the composer's own picker body, opened to the side of the + menu in the composer's own dropdown (the same open state, the same handlers). Absent open: the box keeps it. */
export interface ChatV2Picker {
  label: string
  open?: boolean
  onOpenChange?: (open: boolean) => void
  disabled: boolean
  reason?: string | null
  body: ReactNode | ((ctx: { open: boolean; close: () => void }) => ReactNode)
  contentProps?: Record<string, unknown>
}

function ChatV2SidePicker({ id, icon, title, picker, open, setOpen, side }: { id: string; icon: ReactNode; title: string; picker: ChatV2Picker; open: boolean; setOpen: (open: boolean) => void;
  side: { side: "right" | "top"; align: "start" | "end" } }) {
  return (
    <DropdownMenu open={open} onOpenChange={setOpen} modal={false}>
      <DropdownMenuTrigger asChild>
        <button type="button" role="menuitem" data-studio-chat-v2-row={id} disabled={picker.disabled} title={picker.disabled && picker.reason ? picker.reason : undefined}
          onKeyDown={event => {
            if (event.key === "ArrowDown" || event.key === "ArrowUp") event.preventDefault() // the + menu moves between its rows; the picker opens with Enter, Space or the right arrow
            else if (event.key === "ArrowRight" && !picker.disabled) { event.preventDefault(); setOpen(true) }
          }}>
          <span data-studio-chat-v2-row-icon="true">{icon}</span>
          <span data-studio-chat-v2-row-title="true">{title}</span>
          <span data-studio-chat-v2-row-note="true">{picker.label}<ChevronRight {...ICON} size={14} /></span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent {...picker.contentProps} data-studio-chat-v2-side={id} side={side.side} align={side.align} sideOffset={10} collisionPadding={8}>
        {typeof picker.body === "function" ? picker.body({ open, close: () => setOpen(false) }) : picker.body}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
export interface ChatV2SourcesProps extends ChatV2Sources {
  onWeb: (on: boolean) => void
  onDeep: (on: boolean) => void
  onKnowledge: (on: boolean) => void
  /** Director froze the research settings with the outline. */
  locked: boolean
  showKnowledge: boolean
  knowledgeAccess: "locked" | "setup" | "ready" | "unavailable" | "loading"
  onKnowledgeAccess: () => void
}

export interface StudioChatV2BoxProps {
  /** The composer root's own markers (data-studio-v4-composer and the rest), so the layout rules and lookups that find the composer still find it. */
  rootProps?: Record<string, unknown>
  text: string
  onText: (value: string) => void
  textareaRef: (element: HTMLTextAreaElement | null) => void
  placeholder: string
  textareaDisabled: boolean
  /** The "/" and "@" menus' aria wiring while one is open. */
  textareaProps?: Record<string, unknown>
  onKeyDown: (event: React.KeyboardEvent<HTMLTextAreaElement>) => void
  onSubmit: (event?: React.FormEvent) => void
  sendDisabled: boolean
  /** Chat clean's gate: while the build is held a typed draft can always go as directions. */
  sendGate?: { disabled?: boolean; "aria-disabled"?: boolean }
  sendTitle?: string | null
  /** Stop in Send's place: the build stop while Maya builds, or the template reuse stop. */
  stop?: { label: string; enabled: boolean; onStop: () => void } | null
  /** What sits above the box (notices, the pending action, the context lines, the upload status, the search moment, the Drive chips). */
  above?: ReactNode
  /** The "/" and "@" menus and the slide mentions, anchored to the text. */
  promptMenus?: ReactNode
  loading: boolean
  hint?: string | null
  theme?: ChatV2ThemeChip | null
  template?: ChatV2TemplateChip | null
  files: UploadedFile[]
  onRemoveFile: (id: string) => void
  /** Attach files: the composer's own file picker (after the session it needs), which takes pictures too (PK-2012-P F6: there is no separate "Add pictures" row; onPictures and picturesAccept are no longer used here). */
  attach?: { full: boolean; onFiles: () => void; prepare: () => Promise<void>; onPictures?: (files: File[]) => void; picturesAccept?: string } | null
  drive?: { busy: boolean; onAdd: () => void } | null
  themePicker: ChatV2Picker
  templatePicker?: ChatV2Picker | null
  hiddenInputs?: ReactNode
  levels?: LevelPickerProps
  sources: ChatV2SourcesProps
  /** The research options were asked open elsewhere (the "/research" command). */
  sourcesOpen?: boolean
  onSourcesOpenChange?: (open: boolean) => void
  voiceCall?: VoiceCallComposerProps
  drop?: { onFiles: (files: File[]) => void } | null
  account: string | null
  deck: string | null
  /** Signed in and the conversation loaded: the remembered choice may be applied. */
  ready: boolean
}

/**
 * Remembered speed and switches for this deck. On a deck's first render once signed in and loaded, the page's own state is brought to the remembered choice (this deck's record, else the last choice,
 * else Web search on, the other two off, and the speed left to Deckster), one step at a time through the page's own handlers, never while Director has locked the research settings. After that the page's state
 * is followed: a change made here, by a chat command or anywhere else becomes this deck's choice and the last choice. "Your knowledge" is applied and followed only while its access is ready.
 */
function useChatV2Memory(p: Pick<StudioChatV2BoxProps, "account" | "deck" | "ready" | "levels" | "sources">) {
  const chatV2ReadPrefs = chatV2FixWReadPrefs, chatV2WritePrefs = chatV2FixWWritePrefs // CHAT-V2-FIX-W: the memory reads and writes through slice W's (the switch off: K's own, unchanged); these shadow the imports in this hook only
  const { account, deck, ready, levels, sources } = p
  const lightOnly = HIGH_LIGHT_ONLY_ENABLED ? useHighLightOnlyFacts() : null // HIGH-LIGHT-ONLY
  const [version, setVersion] = useState(0)
  const storage = useMemo(() => { try { return typeof window !== "undefined" ? window.localStorage : null } catch { return null } }, [])
  const stored = useMemo(() => chatV2ReadPrefs(storage, account, deck), [storage, account, deck, version]) // eslint-disable-line react-hooks/exhaustive-deps
  const knowledgeReady = sources.showKnowledge && sources.knowledgeAccess === "ready"
  const key = `${account ?? ""}|${deck ?? ""}`
  const run = useRef({ key: "", knowledgeReady: false, sourceSteps: 0, sourcesDone: false, speedSteps: 0 })
  if (run.current.key !== key || run.current.knowledgeReady !== knowledgeReady) {
    run.current = { key, knowledgeReady, sourceSteps: 0, sourcesDone: false, speedSteps: run.current.key === key ? run.current.speedSteps : 0 }
  }
  const remember = useCallback((next: ChatV2Prefs) => { chatV2WritePrefs(storage, account, deck, next); setVersion(v => v + 1) }, [storage, account, deck])
  const apply = (id: ChatV2SwitchId, on: boolean) => { if (id === "web") sources.onWeb(on); else if (id === "deep") sources.onDeep(on); else sources.onKnowledge(on) }
  useEffect(() => {
    if (!ready || !account) return
    const r = run.current
    const have: ChatV2Sources = { web: sources.web, deep: sources.deep, knowledge: sources.knowledge }
    if (!r.sourcesDone) {
      const step = r.sourceSteps < 8 ? chatV2NextSourceStep(stored.prefs, have, { locked: sources.locked, knowledgeReady }) : null
      if (step) { r.sourceSteps += 1; apply(step.id, step.on); return }
      r.sourcesDone = true
    }
    if (sources.locked || !deck) return
    const next: ChatV2Prefs = { ...stored.prefs, web: have.web, deep: have.deep, knowledge: knowledgeReady ? have.knowledge : stored.prefs.knowledge }
    if (stored.from !== "deck" || next.web !== stored.prefs.web || next.deep !== stored.prefs.deep || next.knowledge !== stored.prefs.knowledge) remember(next)
  }, [ready, account, deck, stored, sources.web, sources.deep, sources.knowledge, sources.locked, knowledgeReady]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!ready || !account || !levels || levels.disabled) return
    const r = run.current
    const want = stored.prefs.speed
    if (levels.value === "auto") {
      if (lightOnly && want !== "auto" && levelHeld(true, want, lightOnly.theme, levels.value)) { r.speedSteps = 12; return } // HIGH-LIGHT-ONLY: a remembered High or Extra High is not put back on a dark theme (nothing is switched by itself)
      if (want !== "auto" && r.speedSteps < 12 && levelPick(want, levels.plan)) { r.speedSteps += 1; levels.onChange(want) }
      return
    }
    if (levels.value !== want) remember({ ...stored.prefs, speed: levels.value })
  }, [ready, account, stored, levels?.value, levels?.plan, levels?.disabled]) // eslint-disable-line react-hooks/exhaustive-deps
  const chooseSpeed = (level: ThinkingLevel) => { levels?.onChange(level) } // the effect above keeps it once the page shows it
  const chooseSource = (id: ChatV2SwitchId, on: boolean) => {
    const next = { ...stored.prefs, [id]: on }
    if (id === "web" && !on) next.deep = false
    if (id === "deep" && on) next.web = true
    if (!sources.locked) remember(next)
    apply(id, on)
  }
  return { chooseSpeed, chooseSource, knowledgeReady }
}

/** The Enter / Shift+Enter keys are the old composer's; the box only grows with the text, to about six lines, then scrolls. */
function useAutoGrow(element: HTMLTextAreaElement | null, text: string) {
  useEffect(() => {
    if (!element) return
    const resize = () => {
      element.style.height = "auto"
      const line = parseFloat(getComputedStyle(element).lineHeight) || 22
      const max = Math.round(line * 6) + 1 // six lines and the 1 px top padding (the stylesheet's max-height holds it over the composer's own cap)
      element.style.height = `${Math.min(element.scrollHeight, max)}px`
      element.style.overflowY = element.scrollHeight > max ? "auto" : "hidden"
    }
    resize()
    if (typeof ResizeObserver === "undefined") return
    let width = element.getBoundingClientRect().width
    const observer = new ResizeObserver(() => { const next = element.getBoundingClientRect().width; if (next > 0 && next !== width) { width = next; resize() } })
    observer.observe(element)
    return () => observer.disconnect()
  }, [element, text])
}

/** Files dropped anywhere on the chat panel (the column the box sits in) are attached as the old composer attached them; while files are dragged over it the panel says so. */
function useDropAnywhere(root: HTMLElement | null, drop: StudioChatV2BoxProps["drop"]) {
  const [panel, setPanel] = useState<HTMLElement | null>(null)
  const [over, setOver] = useState(false)
  const latest = useRef(drop)
  latest.current = drop
  useEffect(() => {
    if (!root || !drop) { setPanel(null); return }
    const target = (root.closest("[data-studio-workspace-content]") as HTMLElement | null) ?? root.parentElement ?? root
    setPanel(target)
    let depth = 0
    const hasFiles = (event: DragEvent) => Array.from(event.dataTransfer?.types ?? []).includes("Files")
    const enter = (event: DragEvent) => { if (!hasFiles(event)) return; event.preventDefault(); depth += 1; setOver(true) }
    const overIt = (event: DragEvent) => { if (!hasFiles(event)) return; event.preventDefault(); if (event.dataTransfer) event.dataTransfer.dropEffect = "copy" }
    const leave = (event: DragEvent) => { if (!hasFiles(event)) return; depth = Math.max(0, depth - 1); if (depth === 0) setOver(false) }
    const dropIt = (event: DragEvent) => {
      if (!hasFiles(event)) return
      event.preventDefault(); depth = 0; setOver(false)
      const files = Array.from(event.dataTransfer?.files ?? [])
      if (files.length > 0) latest.current?.onFiles(files)
    }
    target.addEventListener("dragenter", enter); target.addEventListener("dragover", overIt); target.addEventListener("dragleave", leave); target.addEventListener("drop", dropIt)
    return () => { target.removeEventListener("dragenter", enter); target.removeEventListener("dragover", overIt); target.removeEventListener("dragleave", leave); target.removeEventListener("drop", dropIt) }
  }, [root, Boolean(drop)]) // eslint-disable-line react-hooks/exhaustive-deps
  return { panel, over }
}

function FileChipV2({ file, onRemove }: { file: UploadedFile; onRemove: () => void }) {
  const status = file.status === "uploading" ? "uploading" : file.status === "error" ? "error" : "ready"
  return (
    <span data-studio-chat-v2-chip="file" data-status={status} title={file.status === "error" ? file.errorMessage || file.name : file.name}>
      {status === "uploading" ? <Loader2 {...ICON} size={11} data-studio-chat-v2-spin="true" /> : status === "error" ? <AlertCircle {...ICON} size={11} /> : <Paperclip {...ICON} size={11} />}
      <span data-studio-chat-v2-chip-text="true">{file.name}{status === "uploading" && file.uploadProgress > 0 ? ` · ${Math.round(file.uploadProgress)}%` : ""}</span>
      <button type="button" aria-label={CHAT_V2_WORDS.remove(file.name)} onClick={onRemove}><X {...ICON} size={11} /></button>
    </span>
  )
}

export function StudioChatV2Box(p: StudioChatV2BoxProps) {
  const [root, setRoot] = useState<HTMLDivElement | null>(null)
  const [area, setArea] = useState<HTMLTextAreaElement | null>(null)
  const [plusOpen, setPlusOpen] = useState(false)
  const [speedOpen, setSpeedOpen] = useState(false)
  const [advancedOpen, setAdvancedOpen] = useState(() => Boolean(p.sourcesOpen))
  const narrow = useNarrow()
  const memory = useChatV2Memory(p)
  const { panel, over } = useDropAnywhere(root, p.drop)
  useAutoGrow(area, p.text)
  const attachArea = useCallback((element: HTMLTextAreaElement | null) => { setArea(element); p.textareaRef(element) }, [p.textareaRef]) // eslint-disable-line react-hooks/exhaustive-deps

  const sourcesShown: ChatV2Sources = { web: p.sources.web, deep: p.sources.deep, knowledge: p.sources.knowledge }
  const advanced = chatV2Advanced(sourcesShown, memory.knowledgeReady)
  const level = p.levels?.value ?? "auto"
  const lightOnly = HIGH_LIGHT_ONLY_ENABLED ? useHighLightOnlyFacts() : null // HIGH-LIGHT-ONLY
  const rows = lightOnly ? speedRowsWithLightOnly(chatV2SpeedRows(level, p.levels?.plan ?? null), lightOnly.theme, level) : chatV2SpeedRows(level, p.levels?.plan ?? null) // HIGH-LIGHT-ONLY
  const button = chatV2SpeedButton(level)
  const speedShown = speedOpen || Boolean(p.sourcesOpen)
  const setSpeedShown = (open: boolean) => { setSpeedOpen(open); if (!open) p.onSourcesOpenChange?.(false) }
  useEffect(() => { if (p.sourcesOpen) setAdvancedOpen(true) }, [p.sourcesOpen])
  const [ownTemplateOpen, setOwnTemplateOpen] = useState(false)
  const templateOpen = p.templatePicker?.open ?? ownTemplateOpen
  const setTemplateOpen = (open: boolean) => { if (p.templatePicker?.open === undefined) setOwnTemplateOpen(open); else p.templatePicker.onOpenChange?.(open) }
  const themeOpen = Boolean(p.themePicker.open)
  const plusShown = plusOpen || themeOpen || templateOpen
  const setPlusShown = (open: boolean) => { setPlusOpen(open); if (!open) { if (themeOpen) p.themePicker.onOpenChange?.(false); if (templateOpen) setTemplateOpen(false) } }
  // A choice made in Theme or Template closes the + menu with it (its chip is now in the box); Esc in the picker only steps back to the + menu.
  const choiceAtOpen = useRef<string | null>(null)
  const choiceNow = `${p.theme?.label ?? ""}|${p.template?.name ?? ""}`
  const sideOpen = themeOpen || templateOpen
  useEffect(() => {
    if (sideOpen) { choiceAtOpen.current = choiceNow; return }
    if (choiceAtOpen.current !== null && choiceAtOpen.current !== choiceNow) setPlusOpen(false)
    choiceAtOpen.current = null
  }, [sideOpen]) // eslint-disable-line react-hooks/exhaustive-deps
  const sideProps = narrow ? { side: "top" as const, align: "start" as const } : { side: "right" as const, align: "end" as const }
  const chips = Boolean(p.theme || p.template || p.files.length)
  const stop = p.stop ?? null

  const row = (key: string, icon: ReactNode, title: string, note: ReactNode, onSelect: () => void, opts: { disabled?: boolean; reason?: string | null; expanded?: boolean } = {}) => (
    <button key={key} type="button" role="menuitem" data-studio-chat-v2-row={key} disabled={opts.disabled} title={opts.disabled && opts.reason ? opts.reason : undefined}
      {...(opts.expanded !== undefined ? { "aria-haspopup": "dialog" as const, "aria-expanded": opts.expanded } : {})} onClick={onSelect}>
      <span data-studio-chat-v2-row-icon="true">{icon}</span>
      <span data-studio-chat-v2-row-title="true">{title}</span>
      {note ? <span data-studio-chat-v2-row-note="true">{note}</span> : null}
    </button>
  )

  const CHAT_V2_WORDS = { ...CHAT_V2_MAYA_WORDS, ...companionWords(useStudioCompanion().name) } // CHAT-V2-FIX-K: the microphone says "Talk to <the companion>" (shadows the module's words in this component only)
  Object.assign(CHAT_V2_WORDS, chatV2FixWWords()) // CHAT-V2-FIX-W: with slice W's switch on, the Advanced footnote says Web search is off by default (nothing added with it off)
  return (
    <div {...p.rootProps} ref={setRoot} data-studio-chat-v2-box="true" data-studio-chat-v2-dragging={over ? "true" : undefined}>
      {p.above}
      <form onSubmit={p.onSubmit} data-studio-chat-v2-form="true">
        <div data-studio-chat-v2-field="true" data-has-text={p.text.trim() ? "true" : "false"}>
          {chips ? (
            <div data-studio-chat-v2-chips="true">
              {p.theme ? (
                <span data-studio-chat-v2-chip="theme" data-sync={p.theme.sync} title={p.theme.sync === "failed" ? p.theme.syncError || "Theme application failed" : p.theme.label}>
                  {p.theme.color ? <i data-studio-chat-v2-swatch="true" style={{ background: p.theme.color }} aria-hidden="true" /> : <Palette {...ICON} size={11} />}
                  <span data-studio-chat-v2-chip-text="true">{p.theme.label}</span>
                  {p.theme.sync === "syncing" ? <Loader2 {...ICON} size={11} data-studio-chat-v2-spin="true" /> : p.theme.sync === "failed" ? <AlertCircle {...ICON} size={11} /> : null}
                  {!p.theme.locked ? <button type="button" aria-label="Clear theme" onClick={p.theme.onClear}><X {...ICON} size={11} /></button> : null}
                </span>
              ) : null}
              {p.template ? (
                <span data-studio-chat-v2-chip="template" data-ready={p.template.ready ? "true" : "false"} title={p.template.ready ? p.template.name : p.template.reason || p.template.name}>
                  <LayoutTemplate {...ICON} size={11} />
                  <span data-studio-chat-v2-chip-text="true">{p.template.name}</span>
                  {!p.template.locked ? <button type="button" aria-label="Clear template" onClick={p.template.onClear}><X {...ICON} size={11} /></button> : null}
                </span>
              ) : null}
              {p.files.map(file => <FileChipV2 key={file.id} file={file} onRemove={() => p.onRemoveFile(file.id)} />)}
            </div>
          ) : null}
          <div data-studio-composer-prompt="true" data-studio-chat-v2-prompt="true">
            {p.promptMenus}
            <textarea
              ref={attachArea}
              aria-label="Message Director"
              data-studio-chat-v2-text="true"
              value={p.text}
              rows={1}
              placeholder={p.placeholder}
              disabled={p.textareaDisabled}
              onChange={event => p.onText(event.target.value)}
              onKeyDown={p.onKeyDown}
              {...p.textareaProps}
            />
          </div>
          <div data-studio-chat-v2-bar="true">
            <PopoverPrimitive.Root open={plusShown} onOpenChange={setPlusShown}>
              <PopoverPrimitive.Trigger asChild>
                <button type="button" data-studio-chat-v2-button="plus" aria-label={CHAT_V2_WORDS.plus} title={CHAT_V2_WORDS.plus} disabled={p.textareaDisabled && !p.attach}><Plus {...ICON} size={18} /></button>
              </PopoverPrimitive.Trigger>
              <PopoverPrimitive.Portal>
                <PopoverPrimitive.Content data-studio-chat-v2-menu="plus" side="top" align="start" sideOffset={8} collisionPadding={8} role="menu" aria-label={CHAT_V2_WORDS.plus} onKeyDown={moveFocus}>
                  {p.attach ? row("files", <Paperclip {...ICON} size={18} />, CHAT_V2_WORDS.attachFiles, CHAT_V2_WORDS.attachNote, () => { setPlusShown(false); p.attach?.onFiles() }, { disabled: p.attach.full }) : null}
                  {p.drive ? row("drive", <HardDrive {...ICON} size={18} />, CHAT_V2_WORDS.addDrive, null, () => { setPlusShown(false); p.drive?.onAdd() }, { disabled: p.drive.busy }) : null}
                  {p.attach || p.drive ? <hr data-studio-chat-v2-rule="true" /> : null}
                  <ChatV2SidePicker id="theme" icon={<Palette {...ICON} size={18} />} title={CHAT_V2_WORDS.theme} picker={p.themePicker} open={p.themePicker.open ?? false}
                    setOpen={next => p.themePicker.onOpenChange?.(next)} side={sideProps} />
                  {p.templatePicker ? <ChatV2SidePicker id="template" icon={<LayoutTemplate {...ICON} size={18} />} title={CHAT_V2_WORDS.template} picker={p.templatePicker} open={templateOpen}
                    setOpen={setTemplateOpen} side={sideProps} /> : null}
                </PopoverPrimitive.Content>
              </PopoverPrimitive.Portal>
            </PopoverPrimitive.Root>
            <span data-studio-chat-v2-spacer="true" />
            <PopoverPrimitive.Root open={speedShown} onOpenChange={setSpeedShown}>
              <PopoverPrimitive.Trigger asChild>
                <button type="button" data-studio-chat-v2-button="speed" data-mpick="gauge" data-level-picker={p.levels ? "gauge" : undefined} data-dot={advanced.dot ? "true" : "false"}
                  aria-label={`${CHAT_V2_WORDS.speed}: ${button.name}${advanced.dot ? `, ${advanced.label}` : ""}`} title={`${CHAT_V2_WORDS.speed}: ${button.name}`}>
                  <ChatV2Meter bars={button.bars} />
                  <span data-studio-chat-v2-speed-name="true">{button.name}</span>
                  <ChevronDown {...ICON} size={12} />
                  {advanced.dot ? <i data-studio-chat-v2-dot-mark="true" aria-hidden="true" /> : null}
                </button>
              </PopoverPrimitive.Trigger>
              <PopoverPrimitive.Portal>
                <PopoverPrimitive.Content data-studio-chat-v2-menu="speed" side="top" align="end" sideOffset={8} collisionPadding={8} aria-label={CHAT_V2_WORDS.speed} onKeyDown={moveFocus}>
                  <p id={SPEED_HEADING_ID} data-studio-chat-v2-menu-heading="true">{CHAT_V2_WORDS.speed}</p>
                  <div role="radiogroup" aria-labelledby={SPEED_HEADING_ID}>
                    {rows.map(r => {
                      const usable = r.state === "selectable" && Boolean(p.levels) && !p.levels?.disabled
                      return (
                        <button key={r.id} type="button" role="radio" aria-checked={r.selected} data-studio-chat-v2-row={r.id} data-speed-state={r.state} data-selected={r.selected ? "true" : "false"}
                          aria-disabled={!usable} disabled={r.state === "soon"} onClick={() => { if (!usable || r.selected) { if (r.selected) setSpeedShown(false); return } memory.chooseSpeed(r.level); setSpeedShown(false) }}>
                          <span data-studio-chat-v2-row-icon="true"><ChatV2Meter bars={r.bars} /></span>
                          <span data-studio-chat-v2-row-title="true">{r.name}<small>{r.line}</small></span>
                          <span data-studio-chat-v2-row-note="true">{r.note ? <em data-studio-chat-v2-soon="true">{r.note}</em> : r.selected ? <Check {...ICON} size={16} /> : null}</span>
                        </button>
                      )
                    })}
                  </div>
                  <hr data-studio-chat-v2-rule="true" />
                  <button type="button" data-studio-chat-v2-row="advanced" data-studio-chat-v2-advanced="true" aria-expanded={advancedOpen} onClick={() => setAdvancedOpen(open => !open)}>
                    <span data-studio-chat-v2-row-icon="true"><SlidersHorizontal {...ICON} size={16} /></span>
                    <span data-studio-chat-v2-row-title="true">{CHAT_V2_WORDS.advanced}</span>
                    <span data-studio-chat-v2-row-note="true">{advancedOpen ? null : advanced.label}<ChevronDown {...ICON} size={14} data-studio-chat-v2-chevron={advancedOpen ? "open" : "closed"} /></span>
                  </button>
                  {advancedOpen ? (
                    <div data-studio-chat-v2-sources="true">
                      {p.sources.locked ? <p data-studio-chat-v2-locked="true">{CHAT_V2_WORDS.lockedSources}</p> : null}
                      {CHAT_V2_SWITCHES.map(s => {
                        if (s.id === "knowledge" && !p.sources.showKnowledge) return null
                        const on = s.id === "web" ? p.sources.web : s.id === "deep" ? p.sources.deep : p.sources.knowledge
                        const remedy = s.id === "knowledge" && p.sources.knowledgeAccess !== "ready"
                        return (
                          <div key={s.id} data-studio-chat-v2-source={s.id}>
                            <span data-studio-chat-v2-source-text="true"><b>{s.title}</b><small>{s.caption}</small></span>
                            {remedy ? (
                              <button type="button" data-studio-chat-v2-remedy={s.id} onClick={p.sources.onKnowledgeAccess}
                                disabled={p.sources.knowledgeAccess === "unavailable" || p.sources.knowledgeAccess === "loading"}>
                                {p.sources.knowledgeAccess === "locked" ? "Pro" : p.sources.knowledgeAccess === "unavailable" ? "Offline" : p.sources.knowledgeAccess === "loading" ? "…" : "Enable"}
                              </button>
                            ) : (
                              <button type="button" role="switch" aria-checked={on} aria-label={s.title} data-studio-chat-v2-source-switch={s.id} data-studio-chat-v2-switch={on ? "on" : "off"}
                                disabled={p.sources.locked} onClick={() => memory.chooseSource(s.id, !on)}><i aria-hidden="true" /></button>
                            )}
                          </div>
                        )
                      })}
                      <p data-studio-chat-v2-footnote="true">{CHAT_V2_WORDS.footnote}</p>
                    </div>
                  ) : null}
                </PopoverPrimitive.Content>
              </PopoverPrimitive.Portal>
            </PopoverPrimitive.Root>
            {p.voiceCall ? (
              <button type="button" data-studio-chat-v2-button="mic" aria-label={CHAT_V2_WORDS.mic} title={CHAT_V2_WORDS.mic} disabled={p.voiceCall.disabled || p.voiceCall.busy}
                onMouseDown={event => event.preventDefault()} onClick={() => p.voiceCall?.onStart("audio")}><Mic {...ICON} size={18} /></button>
            ) : null}
            {stop ? (
              <button type="button" data-studio-chat-v2-button="stop" aria-label={stop.label} title={stop.label} disabled={!stop.enabled} onClick={stop.onStop}><Square {...ICON} size={12} fill="currentColor" /></button>
            ) : (
              <button type="submit" data-studio-chat-v2-button="send" aria-label={CHAT_V2_WORDS.send} title={p.sendTitle ?? undefined} disabled={p.sendDisabled} aria-disabled={p.sendDisabled} {...p.sendGate}><ArrowUp {...ICON} size={18} strokeWidth={2} /></button>
            )}
          </div>
          {p.loading ? <div data-studio-chat-v2-loading="true"><Loader2 {...ICON} size={16} data-studio-chat-v2-spin="true" /></div> : null}
        </div>
      </form>
      {p.hint ? <p data-studio-chat-v2-hint="true">{p.hint}</p> : null}
      {p.hiddenInputs}
      {panel && over ? createPortal(<div data-studio-chat-v2-drop="true" aria-hidden="true"><span>{CHAT_V2_WORDS.drop}</span></div>, panel) : null}
    </div>
  )
}
