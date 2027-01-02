"use client"

/**
 * PK-2012-L slice B, U13 + R1 + R2 + R10 (NEXT_PUBLIC_STUDIO_CHAT_V2, default off): the agent's cards in the v2 frame, drawn from the same reducer state as AgentRunCards
 * (components/builder/agent-mode/agent-run-cards.tsx hands over here with the switch on) and sending through the same two callbacks: nothing here sends by itself.
 *  - estimate: information only, the build started at Send; the one button is Stop (A1 "cancel"); no Start, no expiry, no balance.
 *  - run: a credit meter (never past the cap), the steps, Pause / Resume / Stop (the existing build control).
 *  - spending check (A3, at 80% of the cap): amber, "Continue" main, "Stop now".
 *  - research offer (A4): "Add research" main, "Stop here" (A4 "skip": the run stops and asks again on Resume).
 *  - failure (A6): red; what stopped, the reason, charged / credited back / kept (one line each); the priced fallback offer when Director made one; "Keep what is built" (main) first, then "Build the rest" (R2, PK default 5).
 * Heading: "<Speed> build" when the speed is known (latched when the message was sent; the page puts the level back to Auto after a run), else "Agent build"; High or Extra High that ran as Medium is
 * named "Medium build". No card carries data-director-action-id: a spoken "yes" never answers an agent card (R10).
 */
import React from "react"
import { AlertTriangle, Check, Compass, Loader2, Pause, Play, Square, Telescope, X } from "lucide-react"
import { AGENT_COPY, STUDIO_AGENT_MODE_ENABLED, checkpointWords, failedFallbackWords, failedMoneyWords, failedSlidesWords, failedStopWords, formatEstimate, formatMeter, meterFraction, researchOfferWords, type AgentAnswer, type AgentRunState, type AgentRunStatus } from "@/lib/studio-agent-mode"
import { CHAT_V2_CARD_WORDS, chatV2AgentHeading } from "@/lib/studio-chat-v2-cards"
import { chatV2RunLevel, useChatV2CardFacts } from "./studio-chat-v2-card-facts"
import { ChatV2ActionRow, ChatV2Card, ChatV2Text, CV2_ICON, CV2_SMALL_ICON } from "./studio-chat-v2-card-parts"

type AgentControl = "pause" | "resume" | "stop"
/** The run's status, small on the right of the heading: an icon and a word each. */
function runStatus(status: AgentRunStatus): React.ReactNode {
  if (status === "running") return <><Loader2 {...CV2_SMALL_ICON} data-cv2-spin="" />{AGENT_COPY.statusRunning}</>
  if (status === "paused") return <><Pause {...CV2_SMALL_ICON} />{AGENT_COPY.statusPaused}</>
  if (status === "stopped") return <><Square {...CV2_SMALL_ICON} />{CHAT_V2_CARD_WORDS.statusStopped}</>
  if (status === "done") return <><Check {...CV2_SMALL_ICON} />{AGENT_COPY.statusDone}</>
  return null
}

export function ChatV2AgentRunCards({ state, onAnswer, onControl, resumeDisabled }: { state: AgentRunState; onAnswer?: (answer: AgentAnswer) => void; onControl?: (action: AgentControl) => void; resumeDisabled?: boolean }) {
  const facts = useChatV2CardFacts()
  if (!STUDIO_AGENT_MODE_ENABLED || state.status === "idle" || state.runId === null) return null
  const runId = state.runId
  const heading = chatV2AgentHeading(chatV2RunLevel(facts, runId))
  const compass = <Compass {...CV2_ICON} />
  const cards: React.ReactNode[] = []

  if (state.status === "estimate" && state.estimate && state.capCredits !== null) {
    const answered = state.estimate.answered
    cards.push(
      <ChatV2Card key="estimate" icon={compass} heading={heading} label={heading} aside={runStatus("running")} attrs={{ "data-cv2-agent": "estimate" }}>
        <ChatV2Text>{`${AGENT_COPY.estimateLabel}: ${formatEstimate(state.estimate.credits, state.capCredits)} · ${AGENT_COPY.estimateRunning}`}</ChatV2Text>
        {state.estimate.credits > state.capCredits ? <ChatV2Text part="muted">{AGENT_COPY.estimateMayCap}</ChatV2Text> : null}
        <ChatV2Text part="muted">{CHAT_V2_CARD_WORDS.estimateNote}</ChatV2Text>
        <ChatV2ActionRow items={[{ key: "cancel", label: AGENT_COPY.stop, icon: <Square {...CV2_SMALL_ICON} />, disabled: Boolean(answered), pressed: answered === "cancel" ? true : undefined, attrs: { "data-agent-choice": "cancel" }, onSelect: () => onAnswer?.({ runId, card: "A1", choice: "cancel" }) }]} />
      </ChatV2Card>,
    )
  }

  if (state.status !== "estimate") {
    const cap = state.capCredits, shown = cap === null ? state.usedCredits : Math.min(state.usedCredits, cap)
    const stopCapOn = (() => { try { return process.env.NEXT_PUBLIC_STUDIO_STOP_CAPABILITY === "true" } catch { return false } })()
    const live = state.status === "running" || state.status === "paused" || (!stopCapOn && state.status === "stopped")
    const controls = !live ? [] : [
      state.status === "running"
        ? { key: "pause", label: AGENT_COPY.pause, icon: <Pause {...CV2_SMALL_ICON} />, attrs: { "data-agent-control": "pause" }, onSelect: () => onControl?.("pause") }
        : { key: "resume", label: AGENT_COPY.resume, main: true, icon: <Play {...CV2_SMALL_ICON} />, disabled: resumeDisabled ? true : undefined, attrs: { "data-agent-control": "resume" }, onSelect: () => onControl?.("resume") },
      ...(state.status === "stopped" ? [] : [{ key: "stop", label: AGENT_COPY.stop, icon: <Square {...CV2_SMALL_ICON} />, attrs: { "data-agent-control": "stop" }, onSelect: () => onControl?.("stop") }]),
    ]
    cards.push(
      <ChatV2Card key="run" icon={compass} heading={heading} label={heading} aside={runStatus(state.status)} attrs={{ "data-cv2-agent": "run", "data-cv2-agent-status": state.status }}>
        <div role="progressbar" aria-label={AGENT_COPY.creditsUsed} aria-valuemin={0} aria-valuemax={cap ?? undefined} aria-valuenow={cap === null ? undefined : shown} aria-valuetext={formatMeter(state.usedCredits, cap)} data-cv2-meter="">
          <div data-cv2-meter-fill="" style={{ width: `${Math.round(meterFraction(state.usedCredits, cap) * 100)}%` }} />
        </div>
        <ChatV2Text part="muted">{formatMeter(state.usedCredits, cap)}</ChatV2Text>
        {state.steps.length > 0 ? (
          <ol data-cv2-steps="" aria-label={heading}>
            {state.steps.map(step => (
              <li key={step.n} data-cv2-step={step.stepState}>
                {step.stepState === "done" ? <Check {...CV2_SMALL_ICON} /> : step.stepState === "failed" ? <X {...CV2_SMALL_ICON} /> : <Loader2 {...CV2_SMALL_ICON} data-cv2-spin="" />}
                <span>{step.label}</span>
              </li>
            ))}
          </ol>
        ) : null}
        {state.status === "stopped" ? <ChatV2Text part="muted">{AGENT_COPY.statusStopped}</ChatV2Text> : null}
        {controls.length > 0 ? <ChatV2ActionRow items={chatV2MainFirstItems(controls)} /> : null}
      </ChatV2Card>,
    )
  }

  const pending = state.pending
  const open = state.status !== "done" && state.status !== "failed"
  if (open && pending && pending.kind === "checkpoint") {
    cards.push(
      <ChatV2Card key="checkpoint" tone="amber" icon={<AlertTriangle {...CV2_ICON} />} heading={CHAT_V2_CARD_WORDS.spendingCheck} label={CHAT_V2_CARD_WORDS.spendingCheck} attrs={{ "data-cv2-agent": "checkpoint" }}>
        <ChatV2Text>{checkpointWords(pending.usedCredits, pending.capCredits, pending.moreCredits)}</ChatV2Text>
        <ChatV2ActionRow items={[
          { key: "continue", label: AGENT_COPY.checkpointContinue, main: true, disabled: Boolean(pending.answered), pressed: pending.answered === "continue" ? true : undefined, attrs: { "data-agent-choice": "continue" }, onSelect: () => onAnswer?.({ runId, card: "A3", choice: "continue" }) },
          { key: "stop", label: AGENT_COPY.checkpointStop, disabled: Boolean(pending.answered), pressed: pending.answered === "stop" ? true : undefined, attrs: { "data-agent-choice": "stop" }, onSelect: () => onAnswer?.({ runId, card: "A3", choice: "stop" }) },
        ]} />
      </ChatV2Card>,
    )
  }
  if (open && pending && pending.kind === "research_offer") {
    cards.push(
      <ChatV2Card key="research" icon={<Telescope {...CV2_ICON} />} heading={heading} label={heading} attrs={{ "data-cv2-agent": "research_offer" }}>
        <ChatV2Text>{researchOfferWords(pending.slides, pending.estCredits)}</ChatV2Text>
        <ChatV2ActionRow items={[
          { key: "add", label: AGENT_COPY.researchAdd, main: true, disabled: Boolean(pending.answered), pressed: pending.answered === "add" ? true : undefined, attrs: { "data-agent-choice": "add" }, onSelect: () => onAnswer?.({ runId, card: "A4", choice: "add" }) },
          { key: "skip", label: AGENT_COPY.researchStop, disabled: Boolean(pending.answered), pressed: pending.answered === "skip" ? true : undefined, attrs: { "data-agent-choice": "skip" }, onSelect: () => onAnswer?.({ runId, card: "A4", choice: "skip" }) },
        ]} />
      </ChatV2Card>,
    )
  }
  const failure = state.failure
  if (state.status === "failed" && failure) {
    const offered = failure.fallbackCredits !== null
    const title = CHAT_V2_CARD_WORDS.buildStopped(heading)
    cards.push(
      <ChatV2Card key="failed" tone="red" icon={<AlertTriangle {...CV2_ICON} />} heading={title} label={title} attrs={{ "data-cv2-agent": "failed" }}>
        <ChatV2Text>{failedStopWords(failure.step)} {failure.reason}</ChatV2Text>
        <ul data-cv2-spend="">{[...failedMoneyWords(failure.chargedCredits, failure.creditedBackCredits).split(/(?<=\.) /), ...(failure.slidesKept === null ? [] : [failedSlidesWords(failure.slidesKept)])].map(line => <li key={line}>{line}</li>)}</ul>
        {offered ? <ChatV2Text>{failedFallbackWords(failure.fallbackCredits ?? 0)}</ChatV2Text> : null}
        <ChatV2ActionRow items={[
          { key: "stop", label: offered ? AGENT_COPY.failedStop : AGENT_COPY.failedOk, main: true, disabled: Boolean(failure.answered), pressed: failure.answered === "stop" ? true : undefined, attrs: { "data-agent-choice": "stop" }, onSelect: () => onAnswer?.({ runId, card: "A6", choice: "stop" }) },
          ...(offered ? [{ key: "fallback", label: AGENT_COPY.failedFallback, disabled: Boolean(failure.answered), pressed: failure.answered === "fallback" ? true : undefined, attrs: { "data-agent-choice": "fallback" }, onSelect: () => onAnswer?.({ runId, card: "A6", choice: "fallback" }) }] : []),
        ]} />
      </ChatV2Card>,
    )
  }
  return <>{cards}</>
}

/** The run card's controls with the main one (Resume) first (R2). */
function chatV2MainFirstItems<T extends { main?: boolean }>(items: T[]): T[] {
  return [...items.filter(item => item.main), ...items.filter(item => !item.main)]
}
