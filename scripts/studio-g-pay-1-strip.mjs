// Pure zero-I/O strip for OWNER-G G-PAY-1 (CA2-258) Own-Companion Generation Payment Gate.
// Default-OFF switches: NEXT_PUBLIC_STUDIO_COMPANION_PAYMENT_ENABLED & STUDIO_COMPANION_PAYMENT_ENABLED.
// Restores every modified file byte-for-byte to origin/uat base 106aa70819ba771f628a219508b4b26e410bfbdc.

export const STUDIO_G_PAY_1_BASE_COMMIT = '106aa70819ba771f628a219508b4b26e410bfbdc'

export const STUDIO_G_PAY_1_ENV_BLOCK =
  '# STUDIO OWN-COMPANION GENERATION PAYMENT GATE (OWNER-G, G-PAY-1 / CA2-258). Exact "true" enables each switch; both default OFF.\n' +
  '# Off: /api/avatar/companions/payment and its webhook return 404, and /studio/companions/create renders identically to baseline.\n' +
  '# On: shows UXV-2 credit-first confirm gate (wallet debit or exact shortfall Stripe test checkout), exact-once refund on failure/cancel, and idempotent webhook processing. Live Stripe keys are refused outside production unless STUDIO_COMPANION_PAYMENT_ALLOW_LIVE="true".\n' +
  'NEXT_PUBLIC_STUDIO_COMPANION_PAYMENT_ENABLED="false"\n' +
  'STUDIO_COMPANION_PAYMENT_ENABLED="false"\n' +
  'STUDIO_COMPANION_GENERATION_PRICE_CENTS="500"\n'

export const STUDIO_G_PAY_1_REGISTRY_LINES = [
  "  ...(await import('./studio-g-pay-1-strip.mjs')).STUDIO_G_PAY_1_SCOPE_FILES, // LATER-CHANGE: OWNER-G, G-PAY-1 (CA2-258) own-companion generation payment gate, shortfall checkout, exact-once refund and webhook idempotency (NEXT_PUBLIC_STUDIO_COMPANION_PAYMENT_ENABLED / STUDIO_COMPANION_PAYMENT_ENABLED)",
  "  (await import('./studio-g-pay-1-strip.mjs')).STUDIO_G_PAY_1_ENV_BLOCK, // LATER-CHANGE: OWNER-G, G-PAY-1 (CA2-258) own-companion generation payment gate, shortfall checkout, exact-once refund and webhook idempotency (NEXT_PUBLIC_STUDIO_COMPANION_PAYMENT_ENABLED / STUDIO_COMPANION_PAYMENT_ENABLED)",
  "  (await import('./studio-g-pay-1-strip.mjs')).stripStudioGPay1, // LATER-CHANGE: OWNER-G, G-PAY-1 (CA2-258) own-companion generation payment gate, shortfall checkout, exact-once refund and webhook idempotency (NEXT_PUBLIC_STUDIO_COMPANION_PAYMENT_ENABLED / STUDIO_COMPANION_PAYMENT_ENABLED)",
]

export const STUDIO_G_PAY_1_SCOPE_FILES = [
  '.env.example',
  'app/(app)/studio/companions/create/page.tsx',
  'app/api/avatar/companions/payment/route.ts',
  'app/api/avatar/companions/payment/webhook/route.ts',
  'components/studio-companion-payment/companion-payment-gate.tsx',
  'lib/companion-generation-payment.ts',
  'lib/companion-generation-payment.test.mjs',
  'lib/server/companion-generation-payment-store.ts',
  'scripts/studio-g-pay-1-strip.mjs',
  'scripts/test-studio-deck-sync-truth.mjs',
  'scripts/studio-later-changes.mjs',
]

const CHECKOUT_EVIDENCE_COMMIT = '3690775181e9217e9a0b736ed8ecb3f19382dfdc'
const CHECKOUT_PROOF_SUBJECT = 'Studio G-PAY-1 proof: preserve Deck Sync scope'
const DECK_SYNC_PROOF = 'scripts/test-studio-deck-sync-truth.mjs'
const DECK_SYNC_MARKER = ' // LATER-CHANGES: registry read (STUDIO-G-PAY-1-CHECKOUT): the checkout evidence has its own commit scope.'
const CHECKOUT_EVIDENCE_FILES = new Set([
  'lib/companion-generation-payment.test.mjs',
  'lib/server/companion-generation-payment-store.ts',
])
const CHECKOUT_PROOF_FILES = new Set(['scripts/studio-g-pay-1-strip.mjs', DECK_SYNC_PROOF])

const CREATE_PAGE_HUNKS = [
  [
    "import { STUDIO_COMPANION_PAYMENT_CLIENT_ENABLED } from '@/lib/companion-generation-payment' // G-PAY-1\nimport { CompanionPaymentGate } from '@/components/studio-companion-payment/companion-payment-gate' // G-PAY-1\n",
    '',
  ],
  [
    '      {STUDIO_COMPANION_PAYMENT_CLIENT_ENABLED ? <CompanionPaymentGate /> : null}\n',
    '',
  ],
]

function replaceOnce(text, from, to) {
  const at = text.indexOf(from)
  return at === -1 ? text : text.slice(0, at) + to + text.slice(at + from.length)
}

export function stripStudioGPay1(rel, text) {
  if (typeof text !== 'string') return text
  if (rel === DECK_SYNC_PROOF) {
    return text.split('\n').filter(line => !line.endsWith(DECK_SYNC_MARKER)).join('\n')
  }
  if (rel === 'scripts/studio-later-changes.mjs') {
    let out = text
    for (const line of STUDIO_G_PAY_1_REGISTRY_LINES) {
      out = replaceOnce(out, line + '\n', '')
      out = replaceOnce(out, line, '')
    }
    return out
  }
  if (rel === '.env.example') {
    let out = replaceOnce(text, '\n' + STUDIO_G_PAY_1_ENV_BLOCK, '')
    out = replaceOnce(out, STUDIO_G_PAY_1_ENV_BLOCK + '\n', '')
    out = replaceOnce(out, STUDIO_G_PAY_1_ENV_BLOCK, '')
    return out
  }
  if (rel === 'app/(app)/studio/companions/create/page.tsx') {
    let out = text
    for (const [now, prev] of CREATE_PAGE_HUNKS) {
      out = replaceOnce(out, now, prev)
    }
    return out
  }
  return text
}

stripStudioGPay1.ownsCommit = function ownsCheckoutEvidenceCommit(git, sha) {
  const isCheckoutEvidence = sha === CHECKOUT_EVIDENCE_COMMIT
  if (!isCheckoutEvidence && git('log', '-1', '--format=%s', sha).trim() !== CHECKOUT_PROOF_SUBJECT) return false

  const scope = isCheckoutEvidence ? CHECKOUT_EVIDENCE_FILES : CHECKOUT_PROOF_FILES
  const files = git('diff-tree', '--no-commit-id', '--name-only', '-r', sha).trim().split('\n')
  return files.length === scope.size && files.every(file => scope.has(file))
}
