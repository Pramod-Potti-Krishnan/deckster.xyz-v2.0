/**
 * Narration provider seam.
 *
 * NARRATION_ROUTER_ONLY_ENABLED (server-only, default off, exact "true") selects
 * RouterOnlyNarrationAdapter: the model router or a typed failure. It never
 * calls OpenRouter, and it never puts a key, token or Authorization header into
 * an error or a log line. Any other value keeps LegacyNarrationAdapter, which
 * delegates to the existing callModel path.
 */

import {
  callModel,
  isConnectFailure,
  isNarrationRouterOnlyEnabled,
  mintNarrationTraceId,
  requireRouterSettings,
  routerHeaders,
  routerSettings,
  ROUTER_DRAFT_TIMEOUT_MS,
  ROUTER_LOOKUP_TIMEOUT_MS,
  ROUTER_SPEECH_TIMEOUT_MS,
  type NarrationCallContext,
  type NarrationServedBy,
  type NarrationTask,
  type RouterSettings,
} from './model-router'

const OPENROUTER_CHAT_URL = 'https://openrouter.ai/api/v1/chat/completions'
const OPENROUTER_SPEECH_URL = 'https://openrouter.ai/api/v1/audio/speech'

export type NarrationRouterOnlyReason = 'router_unconfigured' | 'router_connect_failed' | 'router_upstream_error'

export class NarrationRouterOnlyError extends Error {
  readonly reason: NarrationRouterOnlyReason
  constructor(reason: NarrationRouterOnlyReason) {
    super(reason)
    this.name = 'NarrationRouterOnlyError'
    this.reason = reason
  }
}

export interface NarrationProviderAdapter {
  isConfigured(): boolean
  draftScript(
    body: string,
    context?: NarrationCallContext
  ): Promise<{ response: Response; servedBy: NarrationServedBy }>
  synthesizeSpeech(
    body: string,
    context?: NarrationCallContext
  ): Promise<{ response: Response; servedBy: NarrationServedBy }>
  lookupGenerationCost(
    generationId: string,
    context?: NarrationCallContext
  ): Promise<{ response: Response; servedBy: NarrationServedBy } | null>
}

function isTimeout(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const name = (error as { name?: unknown }).name
  return name === 'TimeoutError' || name === 'AbortError'
}

async function callRouterOnly(
  router: RouterSettings,
  path: string,
  task: NarrationTask | null,
  body: string | undefined,
  context: NarrationCallContext | undefined,
  timeoutMs: number
): Promise<{ response: Response; servedBy: NarrationServedBy }> {
  const init: RequestInit = {
    method: body === undefined ? 'GET' : 'POST',
    headers: routerHeaders(router, task, context, body !== undefined),
    signal: AbortSignal.timeout(timeoutMs),
  }
  if (body !== undefined) init.body = body
  let response: Response
  try {
    response = await fetch(`${router.baseUrl}${path}`, init)
  } catch (error) {
    throw new NarrationRouterOnlyError(isConnectFailure(error) || isTimeout(error) ? 'router_connect_failed' : 'router_upstream_error')
  }
  if (!response.ok) {
    void response.body?.cancel().catch(() => undefined)
    throw new NarrationRouterOnlyError('router_upstream_error')
  }
  return { response, servedBy: 'router' }
}

function tracedContext(context?: NarrationCallContext): NarrationCallContext {
  if (context?.traceId) return context
  return { ...context, traceId: mintNarrationTraceId() }
}

class RouterOnlyNarrationAdapter implements NarrationProviderAdapter {
  isConfigured(): boolean {
    return requireRouterSettings() !== null
  }

  draftScript(body: string, context?: NarrationCallContext) {
    const router = requireRouterSettings()
    if (!router) return Promise.reject(new NarrationRouterOnlyError('router_unconfigured'))
    return callRouterOnly(router, '/v1/chat/completions', 'studio.narration_draft', body, tracedContext(context), ROUTER_DRAFT_TIMEOUT_MS)
  }

  synthesizeSpeech(body: string, context?: NarrationCallContext) {
    const router = requireRouterSettings()
    if (!router) return Promise.reject(new NarrationRouterOnlyError('router_unconfigured'))
    return callRouterOnly(router, '/v1/audio/speech', 'studio.narration_tts', body, tracedContext(context), ROUTER_SPEECH_TIMEOUT_MS)
  }

  lookupGenerationCost(generationId: string, context?: NarrationCallContext) {
    const router = requireRouterSettings()
    if (!router) return Promise.resolve(null)
    return callRouterOnly(
      router,
      `/v1/generation?id=${encodeURIComponent(generationId)}`,
      'studio.narration_tts',
      undefined,
      tracedContext(context),
      ROUTER_LOOKUP_TIMEOUT_MS
    )
  }
}

class LegacyNarrationAdapter implements NarrationProviderAdapter {
  isConfigured(): boolean {
    return Boolean(process.env.OPENROUTER_API_KEY) || routerSettings() !== null
  }

  draftScript(body: string, context?: NarrationCallContext) {
    return this.send(body, '/v1/chat/completions', 'studio.narration_draft', OPENROUTER_CHAT_URL, context, ROUTER_DRAFT_TIMEOUT_MS)
  }

  synthesizeSpeech(body: string, context?: NarrationCallContext) {
    return this.send(body, '/v1/audio/speech', 'studio.narration_tts', OPENROUTER_SPEECH_URL, context, ROUTER_SPEECH_TIMEOUT_MS)
  }

  async lookupGenerationCost(generationId: string) {
    const key = process.env.OPENROUTER_API_KEY
    const looked = await callModel({
      router: process.env.NARRATION_VIA_ROUTER === 'true' ? requireRouterSettings() : null,
      path: `/v1/generation?id=${encodeURIComponent(generationId)}`,
      task: null,
      direct: key
        ? { url: `https://openrouter.ai/api/v1/generation?id=${encodeURIComponent(generationId)}`, init: { headers: { Authorization: `Bearer ${key}` } } }
        : null,
      timeoutMs: ROUTER_LOOKUP_TIMEOUT_MS,
    }).catch(() => null)
    return looked
  }

  private send(
    body: string,
    path: string,
    task: NarrationTask,
    directUrl: string,
    context: NarrationCallContext | undefined,
    timeoutMs: number
  ) {
    const key = process.env.OPENROUTER_API_KEY
    const router = process.env.NARRATION_VIA_ROUTER === 'true' ? requireRouterSettings() : null
    return callModel({
      router,
      path,
      task,
      context,
      body,
      direct: key
        ? {
            url: directUrl,
            init: { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` }, body },
          }
        : null,
      timeoutMs,
    })
  }
}

export function getNarrationProviderAdapter(): NarrationProviderAdapter {
  return isNarrationRouterOnlyEnabled() ? new RouterOnlyNarrationAdapter() : new LegacyNarrationAdapter()
}
