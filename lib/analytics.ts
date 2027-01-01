/**
 * Central registry of CTA locations kept for call-site type compatibility.
 * Activity tracking is turned off (piece 075); helpers below are inert no-ops.
 */
export type CtaLocation =
  | "header_build_deck"
  | "header_get_started"
  | "header_sign_in"
  | "hero_primary"
  | "hero_scroll_cue"
  | "demo_meet_team"
  | "pricing_starter"
  | "pricing_pro"
  | "pricing_max"
  | "pricing_full_page"
  | "final_cta"
  | "v3_hero_build"
  | "v3_hero_drop"
  | "v3_zoom_approve"
  | "v3_zoom_keep"
  | "v3_zoom_regenerate"
  | "v3_experts_pause"
  | "v3_experts_steer"
  | "v3_theme_switch"
  | "v3_pricing_starter"
  | "v3_pricing_pro"
  | "v3_pricing_max"
  | "v3_pricing_full_page"
  | "v3_close_build"
  | "v3_close_drop"
  | "v3_header_build"
  | "v3_header_sign_in"
  | "v3_zoom_try"
  | "v3_menu"
  | "v3_realdeck_open"

export function trackCta(_location: CtaLocation, _props?: Record<string, string>): void {
  // Activity tracking is disabled; keep call sites inert.
}

export function trackSlideView(_slide: string, _index: number): void {
  // Activity tracking is disabled; keep call sites inert.
}
