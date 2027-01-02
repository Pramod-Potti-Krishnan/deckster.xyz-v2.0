export const STUDIO_FAILURE_REPORTS_CLIENT_FLAG = 'NEXT_PUBLIC_STUDIO_FAILURE_REPORTS_ENABLED' as const;
export const STUDIO_FAILURE_REPORT_CODES = ['render_failure', 'job_timeout'] as const;
export type StudioFailureReportCode = (typeof STUDIO_FAILURE_REPORT_CODES)[number];

export function isStudioFailureReportsClientOn(): boolean {
  try {
    return process.env.NEXT_PUBLIC_STUDIO_FAILURE_REPORTS_ENABLED === 'true';
  } catch {
    return false;
  }
}

export function isStudioFailureReportCode(value: unknown): value is StudioFailureReportCode {
  return value === 'render_failure' || value === 'job_timeout';
}

/**
 * Send a fixed, privacy-preserving failure code to Studio's same-origin internal failure route.
 * Off by default (NEXT_PUBLIC_STUDIO_FAILURE_REPORTS_ENABLED === "true").
 * Never includes identities, URLs, exception text, stacks, or session payloads.
 */
export function reportStudioFailure(code: StudioFailureReportCode): void {
  if (!isStudioFailureReportsClientOn()) return;
  if (!isStudioFailureReportCode(code)) return;
  if (typeof fetch !== 'function') return;
  try {
    void fetch('/api/internal/failure', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code }),
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Failure reporting must never interfere with recovery or raise unhandled errors.
  }
}
