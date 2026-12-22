// PK-2012-P slice S (DECK-1, 21 Dec 2026; NEXT_PUBLIC_STUDIO_CHAT_V2 with the Studio shell, default off, no flag of its own): a chat opened from Past chats was drawn in a thin strip under the header,
// white below, and did not scroll. Cause: the thread's end anchor was scrolled with the NATIVE scrollIntoView (useStickToBottom in studio-chat-v2-thread.tsx passes the page's and the list's "scroll to the
// end" to it). The native call scrolls EVERY scroll container up the chain, the ScrollArea root too (the Radix viewport's parent, overflow hidden, so nothing a person does can scroll it back). The root has a
// scroll range of its own: the thread's sr-only "You:" spans (position absolute) are laid out against it (it is the nearest positioned ancestor), so its scrollHeight reaches the lowest of them; and the
// page's call has no block (so "start"), which asks every scroller to bring the anchor to its top. The viewport went to its end; the root then moved up by hundreds of pixels and stayed there.
// Here: the same alignment worked out inside the viewport only (the CSSOM block-axis rule, clamped to its scroll range), so the viewport lands where it landed before and no ancestor moves; and the root is
// never left scrolled (put back to 0 at once and whenever it moves: the other scrollIntoView calls inside the thread, a card's { block: "nearest" }, focus, still go through the native path).
// Only the thread calls these, and the thread is drawn only with the switch on. Nothing here sends, fetches or stores.

/** The block-axis alignment scrollIntoView takes from its argument: true or nothing is "start", false is "end", an options object says its own (default "start"). */
export function chatV2ScrollBlock(arg?: boolean | ScrollIntoViewOptions): ScrollLogicalPosition {
  if (typeof arg === "boolean") return arg ? "start" : "end"
  return arg?.block ?? "start"
}

/** The behavior scrollIntoView takes from its argument ("auto" unless an options object says otherwise). */
export function chatV2ScrollBehavior(arg?: boolean | ScrollIntoViewOptions): ScrollBehavior {
  return typeof arg === "object" && arg !== null && arg.behavior ? arg.behavior : "auto"
}

/** One scroller's box (its scrollTop, visible height, scroll height, and the screen y of its visible top) and an element's top and bottom on screen. */
export interface ChatV2ScrollBox { scrollTop: number; clientHeight: number; scrollHeight: number; viewTop: number }

/** Where scrollIntoView(arg) puts this ONE scroller's scrollTop for the element (CSSOM View "scroll an element into view", block axis), clamped to the scroll range. Pure. */
export function chatV2ViewportTop(box: ChatV2ScrollBox, el: { top: number; bottom: number }, arg?: boolean | ScrollIntoViewOptions): number {
  const top = el.top - box.viewTop, bottom = el.bottom - box.viewTop, height = bottom - top, view = box.clientHeight
  let delta = 0
  switch (chatV2ScrollBlock(arg)) {
    case "start": delta = top; break
    case "end": delta = bottom - view; break
    case "center": delta = (top + bottom) / 2 - view / 2; break
    case "nearest": {
      const aOut = top < 0, bOut = bottom > view
      if (aOut && bOut) delta = 0
      else if ((aOut && height < view) || (bOut && height > view)) delta = top
      else if ((aOut && height > view) || (bOut && height < view)) delta = bottom - view
      break
    }
  }
  const max = Math.max(0, box.scrollHeight - view)
  return Math.min(max, Math.max(0, box.scrollTop + delta))
}

/** The ScrollArea root above a Radix viewport (its parent), or null when the element is not one. */
export function chatV2ScrollRoot(viewport: HTMLElement): HTMLElement | null {
  if (!viewport.hasAttribute("data-radix-scroll-area-viewport")) return null
  const root = viewport.parentElement
  return root && root !== viewport ? root : null
}

/** Put the ScrollArea root back to 0 if anything scrolled it (it is overflow hidden: only a script or the browser's own scroll-into-view moves it). */
export function unscrollChatV2Root(viewport: HTMLElement): void {
  const root = chatV2ScrollRoot(viewport)
  if (!root) return
  if (root.scrollTop !== 0) root.scrollTop = 0
  if (root.scrollLeft !== 0) root.scrollLeft = 0
}

/** Scroll ONLY the viewport so the element (the thread's end anchor) sits where scrollIntoView(arg) put it; no ancestor moves. Then the root is put back if something else had moved it. */
export function scrollViewportToEnd(viewport: HTMLElement, el: HTMLElement, arg?: boolean | ScrollIntoViewOptions): void {
  const view = viewport.getBoundingClientRect(), box = el.getBoundingClientRect()
  const top = chatV2ViewportTop({ scrollTop: viewport.scrollTop, clientHeight: viewport.clientHeight, scrollHeight: viewport.scrollHeight, viewTop: view.top + viewport.clientTop }, box, arg)
  viewport.scrollTo({ top, behavior: chatV2ScrollBehavior(arg) })
  unscrollChatV2Root(viewport)
}

/** Keep the ScrollArea root unscrolled while the thread is mounted: put back now and on every scroll of it (passive listener). Returns the cleanup. */
export function keepRootUnscrolled(viewport: HTMLElement): () => void {
  const root = chatV2ScrollRoot(viewport)
  if (!root) return () => {}
  const reset = () => unscrollChatV2Root(viewport)
  reset()
  root.addEventListener("scroll", reset, { passive: true })
  return () => root.removeEventListener("scroll", reset)
}
