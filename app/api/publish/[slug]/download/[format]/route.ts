import { ServiceUrlConfigError } from '@/lib/service-url'
import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/prisma';
import { unlockCookieName, verifyUnlockCookie } from '@/lib/publish/passcode';
import { withExportViewOnly } from '@/lib/export-view-only';
import { mintSupabaseAccessToken } from '@/lib/downloads-access-token'; // ROW5-SERVER-AUTH

// Service origins are resolved per-request by lib/publish/service-urls, which
// refuses to fall back to the production services from a non-production
// deployment. The URL handed to Downloads must be one Downloads can itself
// reach, so we use the PUBLIC Layout origin, not the server-only var.
import { getDownloadServiceUrl, getPublicLayoutBaseUrl } from '@/lib/publish/service-urls';

// Auth (unlock cookie) + per-format flags are evaluated per request — never cache.
export const dynamic = 'force-dynamic';

const UPSTREAM_TIMEOUT_MS = 280_000;

const FORMAT_META = {
  pdf: {
    path: '/convert/pdf',
    contentType: 'application/pdf',
  },
  pptx: {
    path: '/convert/pptx',
    contentType:
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  },
} as const;

type DownloadFormat = keyof typeof FORMAT_META;

function safeFilenameBase(title: string): string {
  const base = title
    .replace(/[^a-z0-9]+/gi, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80);
  return base || 'presentation';
}

function normalizeMediaType(value: string | null | undefined): string {
  if (!value) return '';
  return value.split(';')[0]?.trim().toLowerCase() ?? '';
}

function hasZeroContentLength(value: string | null | undefined): boolean {
  if (!value) return false;
  return /^0+$/.test(value.trim());
}

async function cancelUpstreamBody(body: unknown): Promise<void> {
  if (body && typeof (body as { cancel?: unknown }).cancel === 'function') {
    await (body as { cancel: () => Promise<unknown> }).cancel().catch(() => {});
  }
}

function invalidUpstreamResponse(downloadFormat: DownloadFormat) {
  return NextResponse.json(
    { error: `Failed to generate ${downloadFormat.toUpperCase()}. Please try again.` },
    { status: 502, headers: { 'Cache-Control': 'no-store' } }
  );
}

/**
 * GET /api/publish/[slug]/download/[format]  (format = pdf | pptx)
 *
 * Server-side download gate for published decks. Resolves the slug, enforces
 * the passcode (for restricted decks) and the per-format allow flag, then
 * proxies the Downloads service server-side and STREAMS the binary back. This
 * is the real enforcement point — the viewer's allowPdf/allowPptx toggles only
 * hide buttons, so a client that posts straight to Downloads would bypass them.
 *
 * RESIDUAL (ties to plan D-P8): this closes the normal/casual path — the viewer
 * never sees the Downloads endpoint and can't skip the passcode/flag checks. But
 * a viewer who extracts the iframe's snapshot URL ({layout}/p/{snapshotId}) can
 * still POST it to the public Downloads service directly. Fully closing that
 * requires tokenizing snapshot access on the Layout Service; NOT solved here.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ slug: string; format: string }> }
) {
  let downloadFormat: DownloadFormat | null = null;
  let timeoutSignal: AbortSignal | undefined;
  try {
    const { slug, format } = await params;

    if (format !== 'pdf' && format !== 'pptx') {
      return NextResponse.json(
        { error: 'Unsupported download format' },
        { status: 400 }
      );
    }
    downloadFormat = format as DownloadFormat;

    const deck = await prisma.publishedDeck.findUnique({ where: { slug } });
    if (!deck || deck.revokedAt) {
      return NextResponse.json(
        { error: 'Published deck not found' },
        { status: 404 }
      );
    }

    // Restricted decks: require a valid passcode-unlock cookie (bound to the
    // passcode hash) — the same gate the /p/[slug] page enforces before render.
    if (deck.visibility === 'restricted') {
      const cookieStore = await cookies();
      const unlockCookie = cookieStore.get(unlockCookieName(slug))?.value;
      if (!verifyUnlockCookie(slug, deck.passcodeHash ?? '', unlockCookie)) {
        return NextResponse.json(
          { error: 'This deck is passcode-protected. Unlock it first.' },
          { status: 401 }
        );
      }
    }

    // Per-format download flag — enforced here on the server, not just in the UI.
    const allowed = downloadFormat === 'pdf' ? deck.allowPdf : deck.allowPptx;
    if (!allowed) {
      return NextResponse.json(
        { error: `${downloadFormat.toUpperCase()} download is disabled for this deck` },
        { status: 403 }
      );
    }

    const presentationUrl = `${getPublicLayoutBaseUrl()}/p/${deck.snapshotPresentationId}`;
    const slideCount = deck.slideCount > 0 ? deck.slideCount : 1;
    const meta = FORMAT_META[downloadFormat];

    // Same payload shape as lib/api/download-service.ts, sent server-side.
    // NEXT_PUBLIC_EXPORT_VIEW_ONLY_ENABLED adds `view_only: true`; off = unchanged.
    const payload = withExportViewOnly(
      downloadFormat === 'pdf'
        ? {
            presentation_url: presentationUrl,
            landscape: true,
            print_background: true,
            quality: 'high',
          }
        : {
            presentation_url: presentationUrl,
            slide_count: slideCount,
            aspect_ratio: '16:9',
            quality: 'high',
          }
    );

    const downloadsAuthHeaders: Record<string, string> = {}; // ROW5-SERVER-AUTH
    if (process.env.STUDIO_PUBLISH_DOWNLOADS_AUTH_V1_ENABLED === 'true') { // ROW5-SERVER-AUTH
      const secret = process.env.SUPABASE_JWT_SECRET?.trim() || ''; // ROW5-SERVER-AUTH
      const minted = secret && deck.userId ? mintSupabaseAccessToken({ secret, sub: deck.userId }) : null; // ROW5-SERVER-AUTH
      if (minted?.token) downloadsAuthHeaders.Authorization = `Bearer ${minted.token}`; // ROW5-SERVER-AUTH
    } // ROW5-SERVER-AUTH

    if (req?.signal?.aborted) {
      return NextResponse.json(
        { error: 'Download cancelled' },
        { status: 499, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    timeoutSignal =
      typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
        ? AbortSignal.timeout(UPSTREAM_TIMEOUT_MS)
        : undefined;
    const upstreamSignal =
      req?.signal && timeoutSignal && typeof AbortSignal.any === 'function'
        ? AbortSignal.any([req.signal, timeoutSignal])
        : (timeoutSignal ?? req?.signal);

    const upstream = await fetch(`${getDownloadServiceUrl()}${meta.path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: meta.contentType,
        ...downloadsAuthHeaders, // ROW5-SERVER-AUTH
      },
      body: JSON.stringify(payload),
      ...(upstreamSignal ? { signal: upstreamSignal } : {}),
    });

    const upstreamContentType = normalizeMediaType(
      upstream.headers?.get?.('content-type')
    );
    const declaredContentLength = upstream.headers?.get?.('content-length');

    if (
      upstream.status !== 200 ||
      !upstream.body ||
      upstreamContentType !== meta.contentType ||
      hasZeroContentLength(declaredContentLength)
    ) {
      await cancelUpstreamBody(upstream.body);
      console.error(
        '[Publish] Download proxy rejected upstream response:',
        downloadFormat,
        upstream.status,
        upstreamContentType || '(missing content-type)'
      );
      return invalidUpstreamResponse(downloadFormat);
    }

    let responseBody: BodyInit = upstream.body;
    const rawBody: unknown = upstream.body;

    if (typeof (rawBody as { getReader?: unknown }).getReader === 'function') {
      const reader = (rawBody as ReadableStream<Uint8Array>).getReader();
      let released = false;
      const release = () => {
        if (!released) {
          released = true;
          reader.releaseLock();
        }
      };
      const onAbort = () => {
        void reader.cancel(upstreamSignal?.reason).catch(() => {});
      };
      if (upstreamSignal?.aborted) {
        await reader.cancel(upstreamSignal.reason).catch(() => {});
        release();
        throw upstreamSignal.reason ?? new Error('Download aborted');
      }
      upstreamSignal?.addEventListener('abort', onAbort, { once: true });

      let firstChunk: Uint8Array | null = null;
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value && value.byteLength > 0) {
            firstChunk = value;
            break;
          }
        }
      } catch (streamError) {
        await reader.cancel().catch(() => {});
        release();
        if (
          req?.signal?.aborted ||
          timeoutSignal?.aborted ||
          (streamError as { name?: string } | null)?.name === 'TimeoutError'
        ) {
          throw streamError;
        }
        console.error(
          '[Publish] Download proxy failed reading upstream stream:',
          downloadFormat,
          streamError
        );
        return invalidUpstreamResponse(downloadFormat);
      } finally {
        upstreamSignal?.removeEventListener('abort', onAbort);
      }

      if (req?.signal?.aborted || timeoutSignal?.aborted) {
        await reader.cancel(upstreamSignal?.reason).catch(() => {});
        release();
        throw upstreamSignal?.reason ?? new Error('Download aborted');
      }

      if (!firstChunk) {
        await reader.cancel().catch(() => {});
        release();
        console.error(
          '[Publish] Download proxy rejected empty upstream body:',
          downloadFormat,
          upstream.status
        );
        return invalidUpstreamResponse(downloadFormat);
      }

      const initialChunk = firstChunk;
      responseBody = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(initialChunk);
        },
        async pull(controller) {
          try {
            while (true) {
              const { done, value } = await reader.read();
              if (done) {
                release();
                controller.close();
                return;
              }
              if (value && value.byteLength > 0) {
                controller.enqueue(value);
                return;
              }
            }
          } catch (err) {
            release();
            controller.error(err);
          }
        },
        async cancel(reason) {
          await reader.cancel(reason).catch(() => {});
          release();
        },
      });
    } else if (
      (ArrayBuffer.isView(rawBody) || rawBody instanceof ArrayBuffer) &&
      rawBody.byteLength === 0
    ) {
      await cancelUpstreamBody(rawBody);
      console.error(
        '[Publish] Download proxy rejected empty upstream body:',
        downloadFormat,
        upstream.status
      );
      return invalidUpstreamResponse(downloadFormat);
    } else if (typeof rawBody === 'string' && rawBody.length === 0) {
      await cancelUpstreamBody(rawBody);
      console.error(
        '[Publish] Download proxy rejected empty upstream body:',
        downloadFormat,
        upstream.status
      );
      return invalidUpstreamResponse(downloadFormat);
    } else if (
      typeof Blob !== 'undefined' &&
      rawBody instanceof Blob &&
      rawBody.size === 0
    ) {
      await cancelUpstreamBody(rawBody);
      console.error(
        '[Publish] Download proxy rejected empty upstream body:',
        downloadFormat,
        upstream.status
      );
      return invalidUpstreamResponse(downloadFormat);
    }

    const filename = `${safeFilenameBase(deck.title)}_${new Date()
      .toISOString()
      .slice(0, 10)}.${downloadFormat}`;

    // Stream the binary straight through to the viewer (proxy — no buffering).
    return new NextResponse(responseBody, {
      status: 200,
      headers: {
        'Content-Type': meta.contentType,
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    if (error instanceof ServiceUrlConfigError) return NextResponse.json({ error: error.message, code: error.code }, { status: 503 })
    if (req?.signal?.aborted) {
      return NextResponse.json(
        { error: 'Download cancelled' },
        { status: 499, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    if (timeoutSignal?.aborted || (error as { name?: string } | null)?.name === 'TimeoutError') {
      const label = downloadFormat ? downloadFormat.toUpperCase() : 'file';
      return NextResponse.json(
        { error: `Timed out generating ${label}. Please try again.` },
        { status: 504, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    console.error('Error proxying published deck download:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
