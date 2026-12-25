import type { CompanionFace } from './companion-face'
export interface BirdMotionClip { frames: string[]; fps: number; loop?: [number, number]; hold?: number }

/** The compositor accepts only the body geometry and frame table it uses. */
export interface BirdMotionManifest {
  size: { width: number; height: number }
  neutral: string
  frames: Record<string, unknown>
  clips: Record<string, BirdMotionClip>
  face?: CompanionFace | { manifest: string; totalBytes: number }
}
export const COMPANION_STATES = ["idle", "listening", "thinking", "working", "one_moment", "reporting", "slide_built", "build_done", "concerned", "sorry", "waiting", "paused", "reading", "surprised", "speaking", "present_open", "present_slide", "present_emphasis", "present_list", "present_qa", "good_question", "present_close", "present_reading"] as const;
export type CompanionState = typeof COMPANION_STATES[number];
