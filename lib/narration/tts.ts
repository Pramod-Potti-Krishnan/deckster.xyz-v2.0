/**
 * Speech synthesis, behind one interface.
 *
 * Everything goes through OpenRouter's `/api/v1/audio/speech`, which is
 * OpenAI-Audio-Speech-compatible. That is deliberate and it is the whole
 * reversibility story: switching a voice to a different vendor is a row in
 * `NARRATION_VOICES`, not a new adapter, because every vendor is already
 * behind one endpoint, one key and one usage ledger — the same one the rest of
 * the platform's model traffic already runs through.
 *
 * `MediaProvider` exists so that if OpenRouter ever stops being the right
 * gateway, the thing that gets replaced is this file and nothing else.
 *
 * With NARRATION_VIA_ROUTER on, the same call goes to the model router instead
 * (see model-router.ts); the body is the same, only the address and headers differ.
 */

import { getVoice, type NarrationVoice } from './voices'
import {
  callModel,
  isNarrationRouterOnlyEnabled,
  requireRouterSettings,
  routerSettings,
  ROUTER_LOOKUP_TIMEOUT_MS,
  ROUTER_SPEECH_TIMEOUT_MS,
  type NarrationCallContext,
  type NarrationServedBy,
} from './model-router'

// MAI-VOICE-21 (STUDIO_MAI_VOICE_21_ENABLED, exactly "true", default off): microsoft/mai-voice-2-flash ends on 31 Dec 2026; its successor speaks Ava and Andrew under the same names. Only the model named in the call changes; the voice table, and so the key every recording is found by (renderSpecHash, contentKey), keeps the old name.
export const servedSpeechModel = (model: string, env: Record<string, string | undefined>): string => env.STUDIO_MAI_VOICE_21_ENABLED === 'true' && model === 'microsoft/mai-voice-2-flash' ? 'microsoft/mai-voice-2.1-flash' : model // MAI-VOICE-21
const OPENROUTER_SPEECH_URL = 'https://openrouter.ai/api/v1/audio/speech'

/** 24 kHz, 16-bit, mono — the shape Gemini returns headerless PCM in. */
export const PCM_SAMPLE_RATE = 24000
export const PCM_BYTES_PER_SAMPLE = 2

export interface SynthesisResult {
  audio: Buffer
  /** 'mp3' is storable as-is; 'pcm' must be transcoded before it goes in a bucket. */
  format: 'mp3' | 'pcm'
  contentType: string
  /** OpenRouter's id for this generation — the handle for the billed cost. */
  generationId: string | null
  /** Seconds until the first byte arrived. Worth recording: it is the number
   *  that decides whether a voice may ever answer a question live. */
  firstAudioSeconds: number
  /** Exact for PCM (bytes ÷ rate); null for mp3, which needs a probe. */
  durationSeconds: number | null
  /** Only set when NARRATION_VIA_ROUTER tried the router: where the audio actually came from.
   *  The billed-cost lookup follows it. Absent means a direct OpenRouter call, as before. */
  servedBy?: NarrationServedBy
}

export interface MediaProvider {
  synthesize(text: string, voice: NarrationVoice, context?: NarrationCallContext): Promise<SynthesisResult>
}

export class SynthesisError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
    readonly voiceId: string
  ) {
    super(message)
    this.name = 'SynthesisError'
  }
}

export function isNarrationConfigured(): boolean {
  // Either key will do while NARRATION_VIA_ROUTER is on and both exist.
  if (isNarrationRouterOnlyEnabled()) {
    return requireRouterSettings() !== null
  }
  return Boolean(process.env.OPENROUTER_API_KEY) || routerSettings() !== null
}

class OpenRouterSpeechProvider implements MediaProvider {
  async synthesize(
    text: string,
    voice: NarrationVoice,
    context?: NarrationCallContext
  ): Promise<SynthesisResult> {
    if (isNarrationRouterOnlyEnabled()) {
      return synthesizeRouterOnly(text, voice, context)
    }
    const key = process.env.OPENROUTER_API_KEY
    // Null unless NARRATION_VIA_ROUTER is on and the router is configured.
    const router = routerSettings()
    if (!key && !router) {
      throw new SynthesisError('OPENROUTER_API_KEY is not configured', null, voice.id)
    }
    const trimmed = text.trim()
    if (!trimmed) {
      throw new SynthesisError('Nothing to speak', null, voice.id)
    }

    const started = Date.now()
    let response: Response
    let servedBy: NarrationServedBy = 'direct'
    try {
      const requestBody = JSON.stringify({
        model: servedSpeechModel(voice.model, process.env), // MAI-VOICE-21
        input: trimmed,
        voice: voice.providerVoice,
        // Per-voice, not global: Gemini rejects mp3 outright and is the only
        // one that does. Carrying the quirk in the voice row keeps every
        // caller from having to know about it.
        response_format: voice.responseFormat,
      })
      const routed = await callModel({
        router,
        path: '/v1/audio/speech',
        task: 'studio.narration_tts',
        context,
        body: requestBody,
        direct: key
          ? {
              url: OPENROUTER_SPEECH_URL,
              init: {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${key}`,
                },
                body: requestBody,
              },
            }
          : null,
        timeoutMs: ROUTER_SPEECH_TIMEOUT_MS,
      })
      response = routed.response
      servedBy = routed.servedBy
    } catch (error) {
      throw new SynthesisError(
        `Could not reach the speech service: ${error instanceof Error ? error.message : 'unknown'}`,
        null,
        voice.id
      )
    }

    const firstAudioSeconds = (Date.now() - started) / 1000

    if (!response.ok) {
      const detail = await response.text().catch(() => '')
      throw new SynthesisError(
        `Speech synthesis failed (${response.status}): ${detail.slice(0, 200)}`,
        response.status,
        voice.id
      )
    }

    const audio = Buffer.from(await response.arrayBuffer())
    // A 200 carrying almost nothing is a provider failure wearing a success
    // code. Treat it as an error rather than storing a silent segment.
    if (audio.byteLength < 500) {
      throw new SynthesisError(
        `Speech synthesis returned ${audio.byteLength} bytes, which is not audio`,
        response.status,
        voice.id
      )
    }

    return {
      audio,
      format: voice.responseFormat,
      contentType: voice.responseFormat === 'mp3' ? 'audio/mpeg' : 'audio/pcm',
      generationId: response.headers.get('x-generation-id'),
      firstAudioSeconds,
      durationSeconds:
        voice.responseFormat === 'pcm'
          ? audio.byteLength / (PCM_SAMPLE_RATE * PCM_BYTES_PER_SAMPLE)
          : null,
      ...(router ? { servedBy } : {}),
    }
  }
}

export const mediaProvider: MediaProvider = new OpenRouterSpeechProvider()

export function synthesize(
  text: string,
  voiceId: string,
  context?: NarrationCallContext
): Promise<SynthesisResult> {
  return mediaProvider.synthesize(text, getVoice(voiceId), context)
}

/**
 * What OpenRouter actually charged for a generation.
 *
 * Used to reconcile the estimate a publisher was shown against the real cost,
 * and to keep `NARRATION_VOICES` honest over time — a vendor changing its rate
 * should show up here rather than in a surprise invoice. Best-effort: the
 * record lags the response slightly, and never failing the render over it is
 * the right trade.
 */
export async function billedCostUsd(
  generationId: string | null,
  /** From the synthesis result: audio that fell back to OpenRouter is looked up there, not on the router. */
  servedBy?: NarrationServedBy
): Promise<number | null> {
  if (isNarrationRouterOnlyEnabled()) {
    return billedCostRouterOnly(generationId)
  }
  const key = process.env.OPENROUTER_API_KEY
  const router = servedBy === 'direct' ? null : routerSettings()
  if (!generationId || (!key && !router)) return null
  try {
    // Routed: the router's /v1/generation. No fallback here: a generation made through the router is
    // not on the direct key's account, and the caller already treats null as "use the measured rate".
    const response = router
      ? (
          await callModel({
            router,
            path: `/v1/generation?id=${encodeURIComponent(generationId)}`,
            task: null,
            direct: null,
            timeoutMs: ROUTER_LOOKUP_TIMEOUT_MS,
          })
        ).response
      : await fetch(
          `https://openrouter.ai/api/v1/generation?id=${encodeURIComponent(generationId)}`,
          { headers: { Authorization: `Bearer ${key}` } }
        )
    if (!response.ok) return null
    const body = (await response.json()) as { data?: { total_cost?: number } }
    return body?.data?.total_cost ?? null
  } catch {
    return null
  }
}

function routerOnlyReason(error: unknown): string {
  if (error && typeof error === 'object' && (error as { name?: string }).name === 'NarrationRouterOnlyError') {
    const reason = (error as { reason?: string }).reason
    if (reason === 'router_unconfigured' || reason === 'router_connect_failed' || reason === 'router_upstream_error') return reason
  }
  return 'router_connect_failed'
}

async function synthesizeRouterOnly(
  text: string,
  voice: NarrationVoice,
  context?: NarrationCallContext
): Promise<SynthesisResult> {
  const trimmed = text.trim()
  if (!trimmed) throw new SynthesisError('Nothing to speak', null, voice.id)
  const started = Date.now()
  let response: Response
  let servedBy: NarrationServedBy = 'router'
  try {
    const requestBody = JSON.stringify({
      model: servedSpeechModel(voice.model, process.env), // MAI-VOICE-21
      input: trimmed,
      voice: voice.providerVoice,
      response_format: voice.responseFormat,
    })
    const { getNarrationProviderAdapter } = await import('./provider-adapter')
    const routed = await getNarrationProviderAdapter().synthesizeSpeech(requestBody, context)
    response = routed.response
    servedBy = routed.servedBy
  } catch (error) {
    throw new SynthesisError(routerOnlyReason(error), null, voice.id)
  }
  const firstAudioSeconds = (Date.now() - started) / 1000
  if (!response.ok) {
    throw new SynthesisError('router_upstream_error', response.status, voice.id)
  }
  const audio = Buffer.from(await response.arrayBuffer())
  if (audio.byteLength < 500) {
    throw new SynthesisError(`Speech synthesis returned ${audio.byteLength} bytes, which is not audio`, response.status, voice.id)
  }
  return {
    audio,
    format: voice.responseFormat,
    contentType: voice.responseFormat === 'mp3' ? 'audio/mpeg' : 'audio/pcm',
    generationId: response.headers.get('x-generation-id'),
    firstAudioSeconds,
    durationSeconds: voice.responseFormat === 'pcm' ? audio.byteLength / (PCM_SAMPLE_RATE * PCM_BYTES_PER_SAMPLE) : null,
    servedBy,
  }
}

async function billedCostRouterOnly(generationId: string | null): Promise<number | null> {
  if (!generationId) return null
  try {
    const { getNarrationProviderAdapter } = await import('./provider-adapter')
    const looked = await getNarrationProviderAdapter().lookupGenerationCost(generationId)
    if (!looked?.response.ok) return null
    const body = (await looked.response.json()) as { data?: { total_cost?: number } }
    return body?.data?.total_cost ?? null
  } catch {
    return null
  }
}
