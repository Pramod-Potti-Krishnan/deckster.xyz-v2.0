/** Server-side targets for the Model Router header-identity routes. */
type Env = Record<string, string | undefined>

export function isRouterHeaderUserIdRoutesEnabled(env: Env = process.env): boolean {
  return env.STUDIO_ROUTER_HEADER_USER_ID_ROUTES_ENABLED === 'true'
}

export function isValidRouterHeaderUserId(userId: unknown): userId is string {
  return typeof userId === 'string' && userId === userId.trim() && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,254}$/.test(userId)
}

export function buildRouterUserTarget(
  userId: string,
  legacyPath: () => string,
  headerPath: string,
  env?: Env,
): { path: string; identityHeaders?: Record<string, string> } | null {
  if (!isRouterHeaderUserIdRoutesEnabled(env)) return { path: legacyPath() }
  if (!isValidRouterHeaderUserId(userId)) return null
  return { path: headerPath, identityHeaders: { 'X-MR-User-ID': userId } }
}
