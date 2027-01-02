// Build Narration — pure state machine + heuristics (BUILD_COT_NARRATION_PLAN §5.1).
//
// IMPORT-FREE BY DESIGN (type-only imports are erased at transpile): this file
// is unit-tested by scripts/test-build-narration.mjs, which transpiles it with
// ts.transpileModule and runs it in a bare vm sandbox where value imports do
// not resolve. Keep every export here a pure function or plain data.
//
// Two input sources feed the reducer, in priority order:
//   1. TYPED frames (build_phase / build_event / slide_built) — Phase 2+
//      Directors emit these behind BUILD_EVENTS_ENABLED.
//   2. HEURISTIC mapping of today's frames (ephemeral chat lines,
//      status_update text, slide_update, presentation_url) — works against
//      production Directors and remains forever as the old-Director fallback.
// Once ANY typed frame arrives for a build, heuristic-derived events are
// dropped (the same underlying step would otherwise render twice, because
// Director keeps emitting ephemeral chat for old-frontend compatibility).

import type {
  BuildPhasePayload,
  BuildEventPayload,
  SlideBuiltPayload,
} from '../types/build-narration';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type NarrationPhase =
  | 'idle'
  | 'planning'
  | 'strawman'
  | 'awaiting_user'
  | 'building'
  | 'qa'
  | 'finalizing'
  | 'complete'
  | 'paused'
  | 'stopped'
  | 'error';

export type SlideBuildState = 'pending' | 'building' | 'built' | 'qa' | 'error' | 'skipped';

export type NarrationControl =
  | 'running'
  | 'pause_requested'
  | 'paused'
  | 'resume_requested'
  | 'stop_requested'
  | 'stopped';

export interface NarrationEvent {
  id: string;
  scope: 'deck' | 'slide';
  stage: string;
  status: 'started' | 'progress' | 'done' | 'error';
  text: string;
  detail?: string | null;
  slideIndex?: number | null;
  seq: number;
  ts: number;
}

export interface GhostSlide {
  index: number; // 0-based
  title: string;
  points: string[];
  slideType?: string | null;
}

export interface NarrationState {
  active: boolean;
  source: 'heuristic' | 'typed';
  buildId: string | null;
  phase: NarrationPhase;
  phaseLabel: string;
  startedAt: number | null;
  slideCount: number;
  ghosts: GhostSlide[];
  deckEvents: NarrationEvent[];
  slideEvents: Record<number, NarrationEvent[]>;
  slideStates: Record<number, SlideBuildState>;
  slidesDone: number;
  thumbnails: Record<number, string>;
  qaVerdicts: Record<number, string>;
  /** Canvas v2 R3: QA fail-open reasons per slide (slide_built.qa_skipped_reason). */
  qaSkipped: Record<number, string>;
  /** Canvas v2 R3: the FINAL deck's presentation id, learned from the first
   *  slide_built/build_phase frame that carries it — lets the center swap to
   *  the filling deck long before the official presentation_url message. */
  buildPresentationId: string | null;
  /** Set while phase === 'awaiting_user': when the wait began. Leaving the
   *  wait shifts startedAt forward by the waited span, so Elapsed never
   *  counts time spent thinking at a decision gate (PK 2026-09-03). */
  waitingSince: number | null;
  focusSlide: number | null;
  pinnedSlide: number | null;
  control: NarrationControl;
  seqCounter: number;
  lastEventAt: number | null;
  seenEphemeralIds: string[];
  /** Recently superseded build ids; stale reconnect frames from these are ignored. */
  retiredBuildIds: string[];
  /** Piece 054 (Row 4): set only when a Stop request times out while the build guard is enabled; releases the guard without reporting a successful Stop until real build activity resumes. */
  guardReleasedByStopTimeout?: boolean;
  /** Piece 057 (NEXT_PUBLIC_STUDIO_STOP_CAPABILITY): tri-state Director stop-resume capability (true/false/null=missing); omitted when OFF. */
  canResume?: boolean | null;
  /** Piece 057: true when a stopped build arrived via settled sync without an explicit boolean canResume (older server); omitted when OFF. */
  stopCapabilitySettledSync?: boolean;
}

export const DECK_EVENT_CAP = 60;
export const SLIDE_EVENT_CAP = 12;
export const RETIRED_BUILD_ID_CAP = 16;

// Piece 053 (NEXT_PUBLIC_STUDIO_FINISHED_BUILD_GUARD, exact "true", default off):
// keep a restored complete phase through typed_sync until an explicit new build starts.
// The try/catch guards bare vm sandboxes without `process` (Next inlines the literal env check).
function isFinishedBuildGuardEnabled(): boolean {
  try {
    return process.env.NEXT_PUBLIC_STUDIO_FINISHED_BUILD_GUARD === 'true';
  } catch {
    return false;
  }
}

// Piece 057 (NEXT_PUBLIC_STUDIO_STOP_CAPABILITY, exact "true", default off):
// distinguish missing/omitted canResume (null, draining or older-server sync) from explicit boolean true/false.
export function isStopCapabilityEnabled(): boolean {
  try {
    return process.env.NEXT_PUBLIC_STUDIO_STOP_CAPABILITY === 'true';
  } catch {
    return false;
  }
}

function parseStopCanResume(phase: unknown, value: unknown): boolean | null {
  if (phase !== 'stopped') return null;
  if (value === true) return true;
  if (value === false) return false;
  return null;
}

export function initialNarrationState(): NarrationState {
  return {
    active: false,
    source: 'heuristic',
    buildId: null,
    phase: 'idle',
    phaseLabel: '',
    startedAt: null,
    slideCount: 0,
    ghosts: [],
    deckEvents: [],
    slideEvents: {},
    slideStates: {},
    slidesDone: 0,
    thumbnails: {},
    qaVerdicts: {},
    qaSkipped: {},
    buildPresentationId: null,
    waitingSince: null,
    focusSlide: null,
    pinnedSlide: null,
    control: 'running',
    seqCounter: 0,
    lastEventAt: null,
    seenEphemeralIds: [],
    retiredBuildIds: [],
    ...(isStopCapabilityEnabled() ? { canResume: null, stopCapabilitySettledSync: false } : {}),
  };
}

// ---------------------------------------------------------------------------
// Heuristic text classification
// ---------------------------------------------------------------------------

// Slide Builder per-slide callback text relayed as ephemeral chat
// (backend/slide-builder pipeline/iterator.py: "Building slide 4/9 — chart…").
// Only the extended/v2 path produces these; the standard path has no
// per-slide text at all (verified — BUILD_COT_NARRATION_VERIFICATION.md §1).
const SLIDE_TEXT_RE = /(?:building|composing)\s+slide\s+(\d+)\s*(?:\/|of)\s*(\d+)/i;

// Director's canned strawman progress lines (websocket.py PROGRESS_MESSAGES,
// idx 0-5) → stage slugs. Matched by prefix so minor copy tweaks still map.
const DECK_STAGE_PATTERNS: Array<{ re: RegExp; stage: string }> = [
  { re: /^reviewing your topic/i, stage: 'framing' },
  { re: /^researching the topic/i, stage: 'research' },
  { re: /^drafting the deck outline/i, stage: 'outline' },
  { re: /^choosing layouts/i, stage: 'slide_layouts' },
  { re: /^researching each slide/i, stage: 'slide_research' },
  { re: /^packaging your outline/i, stage: 'package' },
];

export interface ParsedEphemeral {
  scope: 'deck' | 'slide';
  stage: string;
  slideIndex?: number;
  slideCount?: number;
}

export function parseEphemeralText(text: string): ParsedEphemeral {
  const slideMatch = SLIDE_TEXT_RE.exec(text || '');
  if (slideMatch) {
    const oneBased = parseInt(slideMatch[1], 10);
    const total = parseInt(slideMatch[2], 10);
    return {
      scope: 'slide',
      stage: 'render',
      slideIndex: Math.max(0, oneBased - 1),
      slideCount: Number.isFinite(total) ? total : undefined,
    };
  }
  for (const p of DECK_STAGE_PATTERNS) {
    if (p.re.test(text || '')) return { scope: 'deck', stage: p.stage };
  }
  return { scope: 'deck', stage: 'progress' };
}

// status_update.text → phase hints. Texts verified against Director source
// (BUILD_COT_NARRATION_VERIFICATION.md §1/§4): outline gen, standard content
// gen, extended-path phase statuses.
export interface StatusInterpretation {
  phase?: NarrationPhase;
  label?: string;
  event?: { stage: string; text: string };
}

export function interpretStatus(statusText: string, status: string): StatusInterpretation {
  const t = (statusText || '').toLowerCase();
  if (t.startsWith('generating presentation outline')) {
    return { phase: 'planning', label: 'Designing your deck plan…' };
  }
  if (
    t.startsWith('generating presentation content') ||
    t.startsWith('generating hero slides') ||
    t.startsWith('creating presentation layout') ||
    t.startsWith('composing content slides') ||
    t.startsWith('composing ') // "Composing {N} slides (v2 path)..."
  ) {
    return {
      phase: 'building',
      label: 'Building your slides…',
      event: { stage: 'content', text: statusText },
    };
  }
  if (t.startsWith('incorporating research data')) {
    return { phase: 'building', label: 'Building your slides…', event: { stage: 'research', text: statusText } };
  }
  if (status === 'thinking' || status === 'generating') {
    return {};
  }
  return {};
}

// The single condition both message-list branches use to decide whether the
// ephemeral thinking-stream renders in CHAT (false) or is rerouted to the
// canvas (true). Pinned by test: flag off ⇒ NEVER reroute.
export function shouldRerouteEphemeral(narrationEnabled: boolean): boolean {
  return narrationEnabled === true;
}

export function effectiveNarrationEnabled(globalFlag: boolean, hasActiveTemplate: boolean): boolean {
  return globalFlag === true && hasActiveTemplate !== true;
}

// Canvas v2 R1 (rev 2, PK 2026-09-03): the landing deck is real and editable,
// but a deck with NO AUTHORED CONTENT reads as an ugly grey/template slide —
// cover it with the designed placeholder until the user dismisses it, a build
// starts, or authored content exists. Keyed on content, not on activeVersion:
// session restore can label a contentless deck 'final' (its inference prefers
// final > strawman > blank), which is exactly how the first gate was dodged
// on a fresh entry. Pure so the vm suite pins the truth table; flag off ⇒
// never; a deck with real slide structure is NEVER covered.
export function shouldShowBlankPlaceholder(
  narrationEnabled: boolean,
  args: {
    dismissed?: boolean | null;
    hasSlideStructure?: boolean | null;
    isGenerating?: boolean | null;
    /** rev 3 (PK live test 2026-09-03): keyed on the narration PHASE, not on
     *  narration being active — during planning there is still nothing real
     *  to show, so the placeholder stays up (ribbon/glow render around it)
     *  and only steps aside when the strawman actually lands. */
    phase?: NarrationPhase | null;
    hasPresentationUrl?: boolean | null;
  },
): boolean {
  if (narrationEnabled !== true) return false;
  if (args.dismissed === true) return false;
  if (args.hasSlideStructure === true) return false;
  if (args.isGenerating === true) return false;
  const phase = args.phase ?? 'idle';
  if (phase !== 'idle' && phase !== 'planning') return false;
  return args.hasPresentationUrl === true;
}

// Canvas v2 R2: every status line carries an icon. Pure slug→key map (the
// lucide lookup lives in components/build-narration/stage-icons.tsx) so the
// vm suite can pin the vocabulary. Unknown slugs get 'default'.
const STAGE_ICON_KEYS: Record<string, string> = {
  framing: 'framing',
  research: 'research',
  outline: 'outline',
  slide_layouts: 'slide_layouts',
  slide_research: 'slide_research',
  theme: 'theme',
  package: 'package',
  plan: 'plan',
  validate: 'validate',
  render: 'render',
  insert: 'insert',
  content: 'content',
  qa: 'qa',
  style: 'style',
  progress: 'default',
};

export function iconKeyForStage(stage: string | null | undefined): string {
  if (!stage) return 'default';
  return STAGE_ICON_KEYS[stage] || 'default';
}

// ---------------------------------------------------------------------------
// Canvas v2 R3 — center-stage policy (replaces D11's blank-URL guard)
// ---------------------------------------------------------------------------

// What the viewer's center should show. 'default' = whatever the socket state
// already says (blank/strawman/final via activeVersion). 'final_fill' = the
// deck being written right now, addressed by buildPresentationId — used from
// the first slide_built until the official presentation_url message lands.
export type CenterStage = 'default' | 'final_fill';

export function centerStageFor(args: {
  narrationEnabled: boolean;
  templateOverride: boolean;
  phase: NarrationPhase;
  buildPresentationId: string | null;
  finalPresentationUrl: string | null;
}): CenterStage {
  if (args.narrationEnabled !== true) return 'default';
  if (args.templateOverride === true) return 'default';
  if (args.finalPresentationUrl) return 'default';
  if (!args.buildPresentationId) return 'default';
  if (
    args.phase === 'idle' ||
    args.phase === 'planning' ||
    args.phase === 'strawman' ||
    args.phase === 'awaiting_user' ||
    args.phase === 'complete'
  ) {
    return 'default';
  }
  // building / qa / finalizing / paused / stopped / error keep the partial
  // deck on stage — stop is non-destructive and errors keep what landed.
  return 'final_fill';
}

// F-4's export-safety, re-derived for v2 (hiddenStrawman is gone): Download /
// Publish render only when the deck on stage is a settled artifact — never a
// placeholder or a mid-write partial. Narration inactive ⇒ legacy behavior.
export function exportControlsAllowed(active: boolean, phase: NarrationPhase): boolean {
  if (!active) return true;
  return phase === 'awaiting_user' || phase === 'complete' || phase === 'idle';
}

// ---------------------------------------------------------------------------
// Reducer
// ---------------------------------------------------------------------------

export type NarrationAction =
  | { type: 'reset' }
  | { type: 'dismiss' }
  | { type: 'session_start'; ts: number; fresh?: boolean } // fresh is a local generation edge, never history/prose
  | { type: 'status'; status: string; text: string; ts: number }
  | { type: 'ephemeral'; id: string; text: string; ts: number }
  | { type: 'strawman'; ghosts: GhostSlide[]; ts: number }
  | { type: 'awaiting_user'; ts: number }
  | { type: 'accepted'; ts: number } // accept clicked / isGeneratingFinal flipped
  | { type: 'planning_resumed'; ts: number } // plan gate answered; strawman generation started
  | { type: 'final_url'; ts: number; presentationId?: string | null; keepStopped?: boolean }
  | { type: 'pin'; slideIndex: number | null }
  | { type: 'control'; control: NarrationControl; ts: number }
  | { type: 'control_timeout'; requested: NarrationControl; fallback: NarrationControl; ts: number; releaseGuard?: boolean }
  | { type: 'sync_no_active_build'; ts: number }
  | { type: 'typed_phase'; payload: BuildPhasePayload; ts: number; pendingControl?: NarrationControl }
  | { type: 'typed_event'; payload: BuildEventPayload; ts: number }
  | { type: 'typed_slide_built'; payload: SlideBuiltPayload; ts: number }
  | { type: 'typed_sync'; buildState: unknown; ts: number; pendingControl?: NarrationControl }
  | { type: 'status_ended'; ts: number } // BUILD-FAILURE-END: the transient status that opened the building phase has ended (the hook sends it only with NEXT_PUBLIC_STUDIO_BUILD_FAILURE_END)
  | { type: 'hydrate'; state: NarrationState };

function capList<T>(list: T[], cap: number): T[] {
  return list.length > cap ? list.slice(list.length - cap) : list;
}

function pushDeckEvent(state: NarrationState, ev: NarrationEvent): NarrationState {
  return {
    ...state,
    deckEvents: capList([...state.deckEvents, ev], DECK_EVENT_CAP),
    seqCounter: Math.max(state.seqCounter, ev.seq) + 1,
    lastEventAt: ev.ts,
  };
}

function pushSlideEvent(state: NarrationState, slideIndex: number, ev: NarrationEvent): NarrationState {
  const existing = state.slideEvents[slideIndex] || [];
  return {
    ...state,
    slideEvents: { ...state.slideEvents, [slideIndex]: capList([...existing, ev], SLIDE_EVENT_CAP) },
    seqCounter: Math.max(state.seqCounter, ev.seq) + 1,
    lastEventAt: ev.ts,
    focusSlide: state.pinnedSlide !== null ? state.focusSlide : slideIndex,
  };
}

function setSlideState(state: NarrationState, slideIndex: number, s: SlideBuildState): NarrationState {
  const prev = state.slideStates[slideIndex];
  // Never regress a terminal state back to building (out-of-order events).
  if ((prev === 'built' || prev === 'skipped') && (s === 'building' || s === 'pending')) return state;
  const slideStates = { ...state.slideStates, [slideIndex]: s };
  const slidesDone = Object.values(slideStates).filter((v) => v === 'built').length;
  return { ...state, slideStates, slidesDone };
}

const PHASE_LABELS: Record<NarrationPhase, string> = {
  idle: '',
  planning: 'Designing your deck plan…',
  strawman: 'Outline ready — shaping your slides…',
  awaiting_user: 'Waiting for your go-ahead',
  building: 'Building your slides…',
  qa: 'Running quality checks…',
  finalizing: 'Finishing your deck…',
  complete: 'Your deck is ready',
  paused: 'Paused',
  stopped: 'Stopped',
  error: 'Something went wrong',
};

export function phaseLabelFor(phase: NarrationPhase): string {
  return PHASE_LABELS[phase] || '';
}

function toPhase(state: NarrationState, phase: NarrationPhase, ts: number, label?: string): NarrationState {
  if (state.phase === phase && (!label || state.phaseLabel === label)) {
    if (isStopCapabilityEnabled() && phase !== 'stopped' && (state.canResume !== null || state.stopCapabilitySettledSync)) {
      return { ...state, canResume: null, stopCapabilitySettledSync: false };
    }
    return state;
  }
  // Decision gates don't count as build time (PK 2026-09-03): entering
  // awaiting_user stamps the wait start; leaving it shifts startedAt forward
  // by the waited span, so the elapsed clock freezes while the user thinks.
  let startedAt = state.startedAt ?? ts;
  let waitingSince = state.waitingSince;
  if (phase === 'awaiting_user' && state.phase !== 'awaiting_user') {
    waitingSince = ts;
  } else if (state.phase === 'awaiting_user' && phase !== 'awaiting_user' && waitingSince !== null) {
    startedAt = startedAt + Math.max(0, ts - waitingSince);
    waitingSince = null;
  }
  return {
    ...state,
    active: phase !== 'idle',
    phase,
    phaseLabel: label || phaseLabelFor(phase),
    startedAt,
    waitingSince,
    ...(isStopCapabilityEnabled() && phase !== 'stopped' ? { canResume: null, stopCapabilitySettledSync: false } : {}),
  };
}

function normalizedRetiredBuildIds(state: NarrationState): string[] {
  if (!Array.isArray(state.retiredBuildIds)) return [];
  return capList(
    state.retiredBuildIds.filter((value): value is string => typeof value === 'string' && value.length > 0),
    RETIRED_BUILD_ID_CAP,
  );
}

function settledControlForPhase(phase: NarrationPhase): NarrationControl {
  if (phase === 'paused') return 'paused';
  if (phase === 'stopped') return 'stopped';
  return 'running';
}

function clearStopTimeoutRelease(state: NarrationState): NarrationState {
  if (!state.guardReleasedByStopTimeout) return state;
  const { guardReleasedByStopTimeout: _cleared, ...rest } = state;
  return rest;
}

function normalizeNarrationState(state: NarrationState): NarrationState {
  const cleaned = clearStopTimeoutRelease(state);
  const control =
    cleaned.control === 'pause_requested' ||
    cleaned.control === 'resume_requested' ||
    cleaned.control === 'stop_requested'
      ? settledControlForPhase(cleaned.phase)
      : cleaned.control;
  return {
    ...cleaned,
    control,
    retiredBuildIds: normalizedRetiredBuildIds(cleaned),
    qaSkipped: cleaned.qaSkipped || {},
    buildPresentationId: cleaned.buildPresentationId ?? null,
    waitingSince: cleaned.waitingSince ?? null,
    ...(isStopCapabilityEnabled()
      ? {
          canResume: parseStopCanResume(cleaned.phase, cleaned.canResume),
          stopCapabilitySettledSync:
            cleaned.phase === 'stopped'
            && parseStopCanResume(cleaned.phase, cleaned.canResume) === null
            && cleaned.stopCapabilitySettledSync === true,
        }
      : {}),
  };
}

function typedStateForBuild(state: NarrationState, buildId?: string | null): NarrationState | null {
  const retiredBuildIds = normalizedRetiredBuildIds(state);
  if (buildId && retiredBuildIds.includes(buildId)) return null;
  if (buildId && state.buildId !== buildId && (state.buildId || state.phase === 'complete')) {
    return {
      ...initialNarrationState(),
      source: 'typed',
      buildId,
      retiredBuildIds: state.buildId
        ? capList([...retiredBuildIds, state.buildId], RETIRED_BUILD_ID_CAP)
        : retiredBuildIds,
    };
  }
  return { ...state, source: 'typed', buildId: buildId ?? state.buildId, retiredBuildIds };
}

// BUILD-FAILURE-END (NEXT_PUBLIC_STUDIO_BUILD_FAILURE_END): a "building" with nothing built behind it: not paused or stopped (or asked to be), no slide started, built or failed, no per-slide event. Director's legacy
// BUILD-FAILURE-END: invoke_tools turn opens one with status_update "Generating presentation content..." and, when its tools fail, closes with one chat_message and no terminal frame (streams/director2/build-failure-frames/FINDINGS.md).
// BUILD-FAILURE-END: Only the hook decides that a status is what opened it (use-build-narration.ts); this is the reducer's own last guard.
export function isUnbackedBuilding(state: NarrationState): boolean { // BUILD-FAILURE-END
  return state.active && state.phase === 'building' && state.control === 'running' && state.slidesDone === 0 && Object.keys(state.slideEvents).length === 0 && !Object.values(state.slideStates).some((s) => s !== 'pending') // BUILD-FAILURE-END
} // BUILD-FAILURE-END
export function narrationReducer(state: NarrationState, action: NarrationAction): NarrationState {
  switch (action.type) {
    case 'reset':
      return initialNarrationState();

    case 'hydrate':
      return normalizeNarrationState(action.state);

    case 'dismiss':
      // Retain terminal truth so delayed outline/history frames cannot reopen
      // a settled build. A new typed build identity starts with fresh state.
      return { ...state, active: false };

    case 'session_start': {
      if (state.phase === 'complete' && action.fresh) {
        return toPhase({
          ...initialNarrationState(),
          retiredBuildIds: state.buildId
            ? capList([...normalizedRetiredBuildIds(state), state.buildId], RETIRED_BUILD_ID_CAP)
            : normalizedRetiredBuildIds(state),
        }, 'planning', action.ts);
      }
      if (state.active || state.phase === 'complete') return clearStopTimeoutRelease(state);
      return toPhase(clearStopTimeoutRelease({ ...state, startedAt: action.ts }), 'planning', action.ts);
    }

    case 'status': {
      if (state.phase === 'complete') return state;
      const interp = interpretStatus(action.text, action.status);
      let next = (!state.active && (action.status === 'thinking' || action.status === 'generating'))
        ? clearStopTimeoutRelease(state)
        : state;
      // A status while idle activates planning (pre-deck thinking).
      if (!next.active && (action.status === 'thinking' || action.status === 'generating')) {
        next = toPhase(next, interp.phase || 'planning', action.ts, interp.label);
      } else if (interp.phase && next.active) {
        // Never leave building/qa back to planning on stray statuses.
        const rank: Partial<Record<NarrationPhase, number>> = {
          planning: 1, strawman: 2, awaiting_user: 2, building: 3, qa: 4, finalizing: 5, complete: 6,
        };
        const cur = rank[next.phase] || 0;
        const proposed = rank[interp.phase] || 0;
        if (proposed >= cur || next.phase === 'paused') {
          next = toPhase(next, interp.phase, action.ts, interp.label);
        }
      }
      if (interp.event && next.active && next.source === 'heuristic') {
        next = pushDeckEvent(next, {
          id: `status-${next.seqCounter}`,
          scope: 'deck',
          stage: interp.event.stage,
          status: 'progress',
          text: interp.event.text,
          seq: next.seqCounter,
          ts: action.ts,
        });
      }
      // A completed/idle status while still in pre-strawman planning means the
      // turn ended without a build (Q&A / clarifying question) — recede.
      if (
        (action.status === 'complete' || action.status === 'idle') &&
        state.phase === 'planning' &&
        state.ghosts.length === 0
      ) {
        return initialNarrationState();
      }
      return next;
    }

    case 'ephemeral': {
      if (state.phase === 'complete') return state;
      if (state.source === 'typed') return state; // typed frames supersede
      if (state.seenEphemeralIds.includes(action.id)) return state;
      const parsed = parseEphemeralText(action.text);
      const base = (!state.active || (parsed.scope === 'slide' && parsed.slideIndex !== undefined))
        ? clearStopTimeoutRelease(state)
        : state;
      let next: NarrationState = {
        ...base,
        seenEphemeralIds: capList([...base.seenEphemeralIds, action.id], 200),
      };
      if (!next.active) next = toPhase(next, 'planning', action.ts);
      const ev: NarrationEvent = {
        id: action.id,
        scope: parsed.scope,
        stage: parsed.stage,
        status: 'progress',
        text: action.text,
        slideIndex: parsed.slideIndex ?? null,
        seq: next.seqCounter,
        ts: action.ts,
      };
      if (parsed.scope === 'slide' && parsed.slideIndex !== undefined) {
        // Per-slide activity implies the build phase (extended path).
        if (next.phase !== 'building' && next.phase !== 'qa') {
          next = toPhase(next, 'building', action.ts);
        }
        if (parsed.slideCount && parsed.slideCount > next.slideCount) {
          next = { ...next, slideCount: parsed.slideCount };
        }
        next = setSlideState(next, parsed.slideIndex, 'building');
        return pushSlideEvent(next, parsed.slideIndex, ev);
      }
      return pushDeckEvent(next, ev);
    }

    case 'strawman': {
      // Structure is metadata, also replayed after sync/restoration. It may
      // advance planning but must not rewind an active or terminal build.
      let next = state.phase === 'idle' || state.phase === 'planning' || state.phase === 'strawman'
        ? toPhase(state, 'strawman', action.ts)
        : state;
      next = {
        ...next,
        ghosts: action.ghosts,
        slideCount: action.ghosts.length || next.slideCount,
      };
      // Seed pending states without clobbering already-known ones.
      const slideStates = { ...next.slideStates };
      for (const g of action.ghosts) {
        if (!slideStates[g.index]) slideStates[g.index] = next.phase === 'complete' ? 'built' : 'pending';
      }
      return { ...next, slideStates, slidesDone: Object.values(slideStates).filter((v) => v === 'built').length };
    }

    case 'awaiting_user':
      // Only meaningful straight after the strawman (auto-proceed skips this).
      if (state.phase !== 'strawman' && state.phase !== 'planning') return state;
      return toPhase(state, 'awaiting_user', action.ts);

    case 'accepted':
      if (!state.active && state.ghosts.length === 0) return state;
      if (state.phase === 'complete') {
        // Unlike a transcript replay, this action is a new local acceptance
        // edge. Preserve the outline while retiring the finished typed build.
        return toPhase({
          ...initialNarrationState(),
          ghosts: state.ghosts,
          slideCount: state.ghosts.length,
          slideStates: Object.fromEntries(state.ghosts.map(g => [g.index, 'pending' as SlideBuildState])),
          retiredBuildIds: state.buildId
            ? capList([...normalizedRetiredBuildIds(state), state.buildId], RETIRED_BUILD_ID_CAP)
            : normalizedRetiredBuildIds(state),
        }, 'building', action.ts);
      }
      return toPhase(clearStopTimeoutRelease(state), 'building', action.ts);

    case 'planning_resumed':
      // The PLAN gate was answered (strawman generation started): only valid
      // exit from awaiting_user back into working state pre-strawman.
      if (state.phase !== 'awaiting_user') return clearStopTimeoutRelease(state);
      return toPhase(clearStopTimeoutRelease(state), 'planning', action.ts);

    case 'final_url': {
      // J7-RESUME-LOOP-P1 (NEXT_PUBLIC_STUDIO_BUILD_RESUME_FIX; the hook sets keepStopped): Director publishes the
      // partial deck's URL after a Stop. It updates the deck only; the build stays stopped (Resume stays) until a
      // later build_phase or a new build id. Without the flag this is today's completion.
      if (action.keepStopped === true && state.phase === 'stopped') return state;
      if (action.presentationId && state.buildPresentationId && action.presentationId !== state.buildPresentationId) {
        return state;
      }
      // A durable final URL also establishes completion on a cold restore,
      // before any outline or local progress snapshot has arrived.
      let next = { ...toPhase(clearStopTimeoutRelease(state), 'complete', action.ts), active: state.active };
      // Everything not errored/skipped lands as built at completion.
      const slideStates: Record<number, SlideBuildState> = { ...next.slideStates };
      for (const k of Object.keys(slideStates)) {
        const i = Number(k);
        if (slideStates[i] === 'pending' || slideStates[i] === 'building' || slideStates[i] === 'qa') {
          slideStates[i] = 'built';
        }
      }
      const slidesDone = Object.values(slideStates).filter((v) => v === 'built').length;
      return { ...next, slideStates, slidesDone };
    }

    case 'pin':
      return { ...state, pinnedSlide: action.slideIndex, focusSlide: action.slideIndex ?? state.focusSlide };

    case 'control': {
      let next: NarrationState = clearStopTimeoutRelease({ ...state, control: action.control });
      if (action.control === 'paused') next = toPhase(next, 'paused', action.ts);
      if (action.control === 'stopped') next = toPhase(next, 'stopped', action.ts);
      if (action.control === 'running' && (state.phase === 'paused' || state.phase === 'stopped')) {
        next = toPhase(next, 'building', action.ts);
      }
      if (isStopCapabilityEnabled()) {
        next = { ...next, canResume: null, stopCapabilitySettledSync: false };
      }
      return next;
    }

    case 'control_timeout': {
      if (state.control !== action.requested) return state;
      if (action.releaseGuard) {
        return { ...state, control: action.fallback, guardReleasedByStopTimeout: true };
      }
      return { ...state, control: action.fallback };
    }

    case 'sync_no_active_build': {
      const cleared = clearStopTimeoutRelease(state);
      const base = isStopCapabilityEnabled() ? { ...cleared, canResume: null, stopCapabilitySettledSync: cleared.phase === 'stopped' } : cleared;
      if (
        base.phase === 'planning' ||
        base.phase === 'building' ||
        base.phase === 'qa' ||
        base.phase === 'finalizing'
      ) {
        return {
          ...base,
          active: false,
          phase: 'idle',
          phaseLabel: '',
          startedAt: null,
          waitingSince: null,
          control: 'running',
        };
      }
      if (base.phase === 'paused') {
        const hasRunningSlide = Object.values(base.slideStates).some(
          (slideState) => slideState === 'building' || slideState === 'qa',
        );
        if (hasRunningSlide) {
          const slideStates: Record<number, SlideBuildState> = {};
          for (const [k, v] of Object.entries(base.slideStates)) {
            slideStates[Number(k)] = v === 'building' || v === 'qa' ? 'pending' : v;
          }
          const slidesDone = Object.values(slideStates).filter((v) => v === 'built').length;
          return {
            ...base,
            slideStates,
            slidesDone,
            control: settledControlForPhase('paused'),
          };
        }
      }
      if (
        base.control === 'stop_requested' ||
        base.control === 'resume_requested' ||
        base.control === 'pause_requested'
      ) {
        return { ...base, control: settledControlForPhase(base.phase) };
      }
      return base;
    }

    // ------------------------------------------------------------------
    // Typed frames (Phase 2+). First typed frame flips the source; from then
    // on heuristic ephemeral lines are ignored (see 'ephemeral').
    // ------------------------------------------------------------------

    case 'typed_phase': {
      const p = action.payload;
      if (
        isStopCapabilityEnabled()
        && p.phase === 'stopped'
        && state.buildId
        && (!p.build_id || p.build_id !== state.buildId)
      ) {
        return state;
      }
      let next = typedStateForBuild(state, p.build_id);
      if (!next) return state;
      next = clearStopTimeoutRelease(next);
      if (next.phase === 'complete') return next;
      next = toPhase(next, p.phase as NarrationPhase, action.ts, p.label);
      if (typeof p.slide_count === 'number' && p.slide_count > 0) {
        next = { ...next, slideCount: p.slide_count };
      }
      if (p.presentation_id && next.buildPresentationId !== p.presentation_id) {
        next = { ...next, buildPresentationId: p.presentation_id };
      }
      // The hook supplies pendingControl only while it owns a live request +
      // timeout. Without that proof, a typed phase is authoritative and must
      // settle any orphaned optimistic state restored from an older render.
      next = { ...next, control: action.pendingControl ?? settledControlForPhase(p.phase as NarrationPhase) };
      if (isStopCapabilityEnabled()) {
        const rawParsedCanResume = parseStopCanResume(p.phase, (p as { canResume?: unknown }).canResume);
        const sameStoppedBuild =
          state.phase === 'stopped'
          && p.phase === 'stopped'
          && (!p.build_id || !state.buildId || p.build_id === state.buildId);
        const parsedCanResume =
          sameStoppedBuild && rawParsedCanResume === null && typeof state.canResume === 'boolean'
            ? state.canResume
            : rawParsedCanResume;
        const drainingStop = p.phase === 'stopped' && parsedCanResume === null;
        next = {
          ...next,
          control: drainingStop ? 'stop_requested' : next.control,
          canResume: parsedCanResume,
          stopCapabilitySettledSync: false,
        };
      }
      return next;
    }

    case 'typed_event': {
      const p = action.payload;
      let next = typedStateForBuild(state, p.build_id);
      if (!next) return state;
      if (next.phase === 'complete') return next;
      if (!next.active) next = toPhase(next, 'planning', action.ts);
      const ev: NarrationEvent = {
        id: `${p.build_id}-${p.seq}`,
        scope: p.scope,
        stage: p.stage,
        status: p.status || 'progress',
        text: p.text,
        detail: p.detail ?? null,
        slideIndex: p.slide_index ?? null,
        seq: p.seq,
        ts: action.ts,
      };
      // Dedupe on build_id + seq (reconnect replays); seq restarts at 0 for
      // fresh builds and must not collide with a dismissed prior build.
      const already =
        p.scope === 'deck'
          ? next.deckEvents.some((e) => e.id === ev.id)
          : (next.slideEvents[p.slide_index ?? -1] || []).some((e) => e.id === ev.id);
      if (already) return next;
      next = clearStopTimeoutRelease(next);
      if (p.scope === 'slide' && typeof p.slide_index === 'number') {
        if (p.status === 'error') {
          next = setSlideState(next, p.slide_index, 'error');
        } else if (p.stage === 'qa') {
          next = setSlideState(next, p.slide_index, 'qa');
        } else if (p.status === 'done' && (p.stage === 'content' || p.stage === 'render' || p.stage === 'insert')) {
          // Standard path: content-done IS the per-slide completion signal
          // (slide_built with the presentation id bursts at finalization).
          next = setSlideState(next, p.slide_index, 'built');
        } else {
          next = setSlideState(next, p.slide_index, 'building');
        }
        return pushSlideEvent(next, p.slide_index, ev);
      }
      return pushDeckEvent(next, ev);
    }

    case 'typed_sync': {
      // Director sync_response.build_state — reconnect re-hydration.
      const bs = action.buildState as
        | { build_id?: string; phase?: string; slide_count?: number; slides?: Record<string, string> }
        | null
        | undefined;
      if (!bs || typeof bs !== 'object' || !bs.phase) return state;
      if (isFinishedBuildGuardEnabled() && state.phase === 'complete' && bs.phase !== 'complete') return state;
      const terminal = bs.phase === 'complete' || bs.phase === 'error' || bs.phase === 'idle';
      if (terminal && !bs.build_id && !state.buildId) return state;
      let next = typedStateForBuild(state, bs.build_id);
      if (!next) return state;
      next = clearStopTimeoutRelease(next);
      if (next.phase === 'complete' && bs.phase !== 'complete') return next;
      next = toPhase(next, bs.phase as NarrationPhase, action.ts);
      const slideStates: Record<number, SlideBuildState> = { ...next.slideStates };
      const slides = bs.slides && typeof bs.slides === 'object' ? bs.slides : {};
      for (const k of Object.keys(slides)) {
        const i = Number(k);
        const v = slides[k] as SlideBuildState;
        if (Number.isFinite(i) && (v === 'pending' || v === 'building' || v === 'built' || v === 'error' || v === 'skipped' || v === 'qa')) {
          slideStates[i] = v;
        }
      }
      const slidesDone = Object.values(slideStates).filter((v) => v === 'built').length;
      const slideCount = typeof bs.slide_count === 'number' && bs.slide_count > 0 ? bs.slide_count : next.slideCount;
      const control = action.pendingControl ?? settledControlForPhase(bs.phase as NarrationPhase);
      // A reconnect snapshot saying complete is historical truth, not a new
      // live overlay. Reconcile its build identity/slides but keep it receded;
      // live completion still gets its settle beat through typed_phase/URL.
      const active = bs.phase === 'complete' ? false : next.active;
      if (isStopCapabilityEnabled()) {
        const rawParsedCanResume = parseStopCanResume(bs.phase, (bs as { canResume?: unknown }).canResume);
        const sameBuild = Boolean(bs.build_id && state.buildId && bs.build_id === state.buildId);
        const sameStoppedBuild =
          state.phase === 'stopped'
          && bs.phase === 'stopped'
          && (!bs.build_id || !state.buildId || bs.build_id === state.buildId);
        const parsedCanResume =
          sameStoppedBuild && rawParsedCanResume === null && typeof state.canResume === 'boolean'
            ? state.canResume
            : rawParsedCanResume;
        const hasInFlightSlide = Object.values(slideStates).some((v) => v === 'building' || v === 'qa');
        const drainingSync = bs.phase === 'stopped' && parsedCanResume === null && (
          action.pendingControl === 'stop_requested'
          || (sameBuild && state.control === 'stop_requested')
          || hasInFlightSlide
        );
        const settledSyncMissing = bs.phase === 'stopped' && parsedCanResume === null && !drainingSync;
        return {
          ...next,
          active,
          slideStates,
          slidesDone,
          slideCount,
          control: drainingSync ? 'stop_requested' : control,
          canResume: parsedCanResume,
          stopCapabilitySettledSync: settledSyncMissing,
        };
      }
      return { ...next, active, slideStates, slidesDone, slideCount, control };
    }

    case 'typed_slide_built': {
      const p = action.payload;
      // Once typed identity is established, an identity-less completion frame
      // cannot safely be attributed to this build (it may be a delayed Stage-F
      // frame from a superseded attempt). New Directors always include it.
      if (!p.build_id && state.buildId) return state;
      let next = typedStateForBuild(state, p.build_id);
      if (!next) return state;
      next = clearStopTimeoutRelease(next);
      if (p.slide_count > next.slideCount) next = { ...next, slideCount: p.slide_count };
      next = setSlideState(next, p.slide_index, 'built');
      if (p.thumbnail_url) {
        next = { ...next, thumbnails: { ...next.thumbnails, [p.slide_index]: p.thumbnail_url } };
      }
      if (p.qa_verdict) {
        next = { ...next, qaVerdicts: { ...next.qaVerdicts, [p.slide_index]: p.qa_verdict } };
      }
      if (p.qa_skipped_reason) {
        next = { ...next, qaSkipped: { ...next.qaSkipped, [p.slide_index]: p.qa_skipped_reason } };
      }
      if (p.presentation_id && next.buildPresentationId !== p.presentation_id) {
        next = { ...next, buildPresentationId: p.presentation_id };
      }
      if (next.pinnedSlide === null) next = { ...next, focusSlide: p.slide_index };
      return next;
    }

    case 'status_ended': // BUILD-FAILURE-END: leave an unbacked "building" (the outline and its ghosts stay, so a retry or an Accept starts from them); every other phase is untouched
      if (!isUnbackedBuilding(state)) return state // BUILD-FAILURE-END
      return { ...state, active: false, phase: 'idle', phaseLabel: '', startedAt: null, waitingSince: null, deckEvents: [], lastEventAt: null } // BUILD-FAILURE-END
    default:
      return state;
  }
}

// ---------------------------------------------------------------------------
// Snapshot (sessionStorage) helpers — pure serialize/deserialize; the hook
// owns the actual storage calls.
// ---------------------------------------------------------------------------

export const NARRATION_SNAPSHOT_VERSION = 2;

export interface NarrationSnapshot {
  v: number;
  savedAt: number;
  state: NarrationState;
}

export function serializeNarration(state: NarrationState, now: number): string {
  const snap: NarrationSnapshot = { v: NARRATION_SNAPSHOT_VERSION, savedAt: now, state };
  return JSON.stringify(snap);
}

export function deserializeNarration(raw: string | null, now: number, maxAgeMs: number): NarrationState | null {
  if (!raw) return null;
  try {
    const snap = JSON.parse(raw) as NarrationSnapshot;
    if (!snap || snap.v !== NARRATION_SNAPSHOT_VERSION || !snap.state) return null;
    if (typeof snap.savedAt !== 'number' || now - snap.savedAt > maxAgeMs) return null;
    // Never resurrect a finished/receded canvas.
    if (!snap.state.active || snap.state.phase === 'complete' || snap.state.phase === 'idle') return null;
    return normalizeNarrationState(snap.state);
  } catch {
    return null;
  }
}
