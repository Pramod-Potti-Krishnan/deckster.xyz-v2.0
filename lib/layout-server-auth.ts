// Pre-Row-5 server-to-server Layout Service authentication (OWNER-G).
// Flag: STUDIO_LAYOUT_SERVER_AUTH_V1_ENABLED (server-only, exact "true", default OFF).
// Pure & isomorphic (zero Node-only imports): safe when transitively imported by client bundles;
// always returns {} in browser contexts or when the flag is off / token is unset.

export const STUDIO_LAYOUT_SERVER_AUTH_FLAG = 'STUDIO_LAYOUT_SERVER_AUTH_V1_ENABLED'

/** Exact "true" server-side gate. Always false in browser contexts. */
export function isStudioLayoutServerAuthEnabled(
  env: Record<string, string | undefined> | null | undefined = process.env,
): boolean {
  if (typeof window !== 'undefined') return false
  return Boolean(env && env.STUDIO_LAYOUT_SERVER_AUTH_V1_ENABLED === 'true')
}

/**
 * Returns `{ 'X-Layout-Service-Token': token }` when `STUDIO_LAYOUT_SERVER_AUTH_V1_ENABLED === 'true'`
 * on the server and `LAYOUT_SERVICE_TOKEN` is non-empty; otherwise `{}` (zero header change when off).
 */
export function layoutServerAuthHeaders(
  env: Record<string, string | undefined> | null | undefined = process.env,
): Record<string, string> {
  if (!isStudioLayoutServerAuthEnabled(env)) return {}
  const token = env?.LAYOUT_SERVICE_TOKEN?.trim()
  if (!token) return {}
  return { 'X-Layout-Service-Token': token }
}
