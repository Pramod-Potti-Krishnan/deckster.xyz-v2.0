import type {
  ElementResearchMode,
  TextLabsAllComponentType,
  TextLabsDiagramRequestType,
} from '@/types/textlabs'

export const FAST_ELEMENT_GENERATION_TIMEOUT_MS = 30_000
export const EXTENDED_FAST_ELEMENT_GENERATION_TIMEOUT_MS = 90_000
export const ELEMENT_STILL_WAITING_DELAY_MS = 30_000
export const PLANNED_ELEMENT_GENERATION_TIMEOUT_MS = 150_000
export const INFOGRAPHIC_GENERATION_TIMEOUT_MS = 300_000
// Aggregate browser budget, including session acquisition and typed planning;
// downstream clients retain their own shorter per-call timeout.
export const TEXTBOX_PLANNED_GENERATION_TIMEOUT_MS = 180_000

export const ELEMENT_STILL_WAITING_MESSAGE = 'Still waiting'
export const ELEMENT_STILL_WAITING_DESCRIPTION = 'Still waiting for this element to finish.'
export const ELEMENT_GENERATION_TIMEOUT_MESSAGE =
  'We stopped waiting. Check the slide before trying again.'

export function isElementWait90Enabled(): boolean {
  return process.env.NEXT_PUBLIC_STUDIO_ELEMENT_WAIT_90 === 'true'
}

export function isTextboxPlannedTimeoutEnabled(): boolean {
  return process.env.NEXT_PUBLIC_TEXTBOX_PLANNED_TIMEOUT_ENABLED === 'true'
}

const DIAGRAM_SUBTYPES = new Set<TextLabsDiagramRequestType>([
  'CODE_DISPLAY',
  'KANBAN_BOARD',
  'GANTT_CHART',
  'CHEVRON_MATURITY',
  'IDEA_BOARD',
  'CLOUD_ARCHITECTURE',
  'LOGICAL_ARCHITECTURE',
  'DATA_ARCHITECTURE',
  'CUSTOM',
  'DIAGRAM_AUTO',
])

export function isDiagramGenerationType(
  componentType: TextLabsAllComponentType,
): boolean {
  return DIAGRAM_SUBTYPES.has(componentType as TextLabsDiagramRequestType)
}

/**
 * Client abort budget for one Text Labs request.
 *
 * Diagram generation may perform bounded structured planning even when the
 * user has not enabled Research, so it must not inherit the short deterministic
 * element timeout. This remains a client safety ceiling; downstream services
 * retain their own tighter per-call timeouts.
 */
export function resolveElementGenerationTimeoutMs(
  componentType: TextLabsAllComponentType,
  researchMode: ElementResearchMode,
): number {
  if (componentType === 'INFOGRAPHIC') return INFOGRAPHIC_GENERATION_TIMEOUT_MS
  if (isDiagramGenerationType(componentType)) return PLANNED_ELEMENT_GENERATION_TIMEOUT_MS
  if (
    isTextboxPlannedTimeoutEnabled()
    && componentType === 'TEXT_BOX'
    && researchMode === 'off'
  ) return TEXTBOX_PLANNED_GENERATION_TIMEOUT_MS
  return researchMode === 'off'
    ? (
        isElementWait90Enabled()
          ? EXTENDED_FAST_ELEMENT_GENERATION_TIMEOUT_MS
          : FAST_ELEMENT_GENERATION_TIMEOUT_MS
      )
    : PLANNED_ELEMENT_GENERATION_TIMEOUT_MS
}
