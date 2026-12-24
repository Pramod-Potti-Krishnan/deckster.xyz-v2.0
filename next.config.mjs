import { execFileSync } from 'node:child_process'

function resolveBuildFingerprint() {
  const configured =
    process.env.NEXT_PUBLIC_DECKSTER_BUILD_SHA
    || process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA
    || process.env.VERCEL_GIT_COMMIT_SHA
    || process.env.GIT_COMMIT_SHA
  if (configured) return configured
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], {
      cwd: process.cwd(),
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
  } catch {
    return `package-${process.env.npm_package_version || '0.1.0'}`
  }
}

const buildFingerprint = resolveBuildFingerprint()

/** @type {import('next').NextConfig} */
const nextConfig = {
  env: {
    NEXT_PUBLIC_DECKSTER_BUILD_SHA: buildFingerprint,
    NEXT_PUBLIC_STUDIO_VOICE_READY_PLAYBACK_ENABLED: String(process.env.STUDIO_VOICE_READY_PLAYBACK_ENABLED === 'true'),
    STUDIO_AVATAR_PILOT_TAO_BUILD: String(
      process.env.STUDIO_AVATAR_UAT_PILOT_ENABLED === 'true' &&
      process.env.NEXT_PUBLIC_STUDIO_AVATAR_CAST_ENABLED !== 'true' &&
      process.env.VERCEL_PROJECT_PRODUCTION_URL === 'deckster-xyz-uat.vercel.app',
    ),
  },
  images: {
    unoptimized: true,
    domains: ['deckster.xyz'],
  },
  // Add production optimizations
  reactStrictMode: true,
  outputFileTracingExcludes: {
    '/api/avatar/cast/**': ['./public/companions/cast/**/*'],
  },
  outputFileTracingIncludes: {
    '/api/avatar/cast/**': [
      './scripts/avatar/F3/installed/revisions.json',
      './scripts/avatar/F3/installed/*/inventory.tsv',
      './scripts/avatar/F3/installed/*/catalog.sha256',
    ],
    '/api/avatar/pilot/assets/**': ['./pilot-assets/avatar/index.json', './pilot-assets/avatar/packs.bin'],
    '/api/avatar/pilot/maya-call/**': ['./pilot-assets/maya-call/index.json', './pilot-assets/maya-call/packs.bin'],
    '/api/avatar/pilot/human-call/**': ['./pilot-assets/human-call/index.json', './pilot-assets/human-call/*.bin'],
    '/api/avatar/companions': ['./pilot-assets/human-call/index.json', './pilot-assets/human-call/*.bin'],
    '/api/avatar/companion-choice': ['./pilot-assets/human-call/index.json', './pilot-assets/human-call/*.bin'],
  },
  // Enable source maps for debugging production issues (Round 18)
  productionBrowserSourceMaps: true,
  // Redirects — preserve inbound links to renamed routes.
  async redirects() {
    return [
      { source: '/resources', destination: '/learn', permanent: true },
      { source: '/resources/:slug', destination: '/learn/:slug', permanent: true },
      { source: '/v3', destination: '/', permanent: false },
      { source: '/templates', destination: '/bring#library', permanent: false },
      { source: '/examples', destination: '/bring#library', permanent: false },
      { source: '/integrations', destination: '/bring#inout', permanent: false },
      { source: '/agents', destination: '/experts', permanent: false },
    ];
  },
  // Headers for security
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          {
            key: 'X-DNS-Prefetch-Control',
            value: 'on'
          },
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=63072000; includeSubDomains; preload'
          },
          {
            key: 'X-Frame-Options',
            value: 'SAMEORIGIN'
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff'
          },
          {
            key: 'Referrer-Policy',
            value: 'origin-when-cross-origin'
          },
        ],
      },
    ];
  },
}

export default nextConfig
