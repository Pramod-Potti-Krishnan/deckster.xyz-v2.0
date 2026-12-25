/** In-memory QA double only. A transaction belongs to a trusted conversation
 * binding, independently of the playback epoch, item or provider response.
 * Studio holds the proposal and confirms it outside the model tool surface.
 */
export type ReviewScope = {
  origin: string
  session: string
  conversationId: string
  presenter: string
}
export type Action = 'create' | 'edit' | 'decision'
export type ReviewTicket = Readonly<{
  transaction: string
  action: Action
  version: number
  slide: number
  choice: number
}>
export type DirectorResult = Readonly<{
  verified: boolean
  text: string
  approved: boolean
  version: number
  citation: boolean
}>
type Slide = Readonly<{ id: number; layout: number; decision: number | null }>
type Deck = Readonly<{ version: number; active: number; slides: readonly Slide[] }>
type RecordState = { ticket: ReviewTicket; confirmed: boolean; receipt?: DirectorResult }

function requireReview(valid: unknown): asserts valid {
  if (!valid) throw new Error('denied')
}

function revision(version: number, active: number, slides: readonly Slide[]): Deck {
  return Object.freeze({ version, active, slides: Object.freeze(slides.map(slide => Object.freeze({ ...slide }))) })
}

function apply(deck: Deck, ticket: ReviewTicket) {
  const slides = deck.slides.slice()
  const index = slides.findIndex(slide => slide.id === ticket.slide)
  requireReview(index >= 0 && deck.active === ticket.slide && deck.version === ticket.version)
  const target = slides[index]!
  switch (ticket.action) {
    case 'edit':
      requireReview(target.layout !== ticket.choice)
      slides[index] = { ...target, layout: ticket.choice }
      break
    case 'decision':
      requireReview(target.decision === null)
      slides[index] = { ...target, decision: ticket.choice }
      break
    case 'create':
      slides.splice(index + 1, 0, { id: slides.length + 1, layout: ticket.choice, decision: null })
      break
    default:
      throw new Error('denied')
  }
  return revision(deck.version + 1, deck.active, slides)
}

export class OfflineReviewStore {
  private readonly proposals = new Map<string, RecordState>()
  private readonly scope: ReviewScope
  private deck = revision(1, 1, [
    { id: 1, layout: 1, decision: null },
    { id: 2, layout: 1, decision: null },
  ])

  constructor(scope: ReviewScope) {
    const { origin, session, conversationId, presenter } = scope
    requireReview([origin, session, conversationId, presenter].every(value => typeof value === 'string' && value.trim()))
    this.scope = Object.freeze({ origin, session, conversationId, presenter })
  }

  private authorize(scope: ReviewScope) {
    requireReview(scope && scope.origin === this.scope.origin && scope.session === this.scope.session
      && scope.conversationId === this.scope.conversationId && scope.presenter === this.scope.presenter)
  }

  snapshot(scope: ReviewScope) {
    this.authorize(scope)
    return this.deck
  }

  /** Trusted local action card. The model cannot choose its ID, slide or change. */
  propose(scope: ReviewScope, proposal: ReviewTicket): ReviewTicket {
    this.authorize(scope)
    requireReview(proposal && Object.keys(proposal).length === 5)
    const { transaction, action, version, slide, choice } = proposal
    requireReview(typeof transaction === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(transaction)
      && ['edit', 'create', 'decision'].includes(action) && Number.isSafeInteger(choice) && choice > 0
      && version === this.deck.version && slide === this.deck.active && !this.proposals.has(transaction))
    const ticket = Object.freeze({ transaction, action, version, slide, choice })
    this.proposals.set(transaction, { ticket, confirmed: false })
    return ticket
  }

  private record(scope: ReviewScope, ticket: ReviewTicket) {
    this.authorize(scope)
    const record = ticket && this.proposals.get(ticket.transaction)
    requireReview(record && record.ticket === ticket)
    return record
  }

  /** Simulates an explicit approval by the authenticated reviewer. It does not
   * execute the action and never uses a tool result's approved field. */
  confirm(scope: ReviewScope, ticket: ReviewTicket) {
    const record = this.record(scope, ticket)
    if (record.receipt) return record.receipt
    requireReview(ticket.version === this.deck.version && ticket.slide === this.deck.active)
    record.confirmed = true
  }

  /** The pending card is retained for one in-memory review session. A fresh
   * grant may recover that exact card without creating a second transaction. */
  recover(scope: ReviewScope, transaction: string) {
    this.authorize(scope)
    const record = this.proposals.get(transaction)
    requireReview(record)
    return record.ticket
  }

  /** Internal Director boundary. Check scope and approval even on replay.
   * A previous result is valid only for its own operation and base version.
   * All checks, allocation and copying precede the synchronous commit.
   */
  commit(scope: ReviewScope, ticket: ReviewTicket, intent: string, result: DirectorResult) {
    const entry = this.record(scope, ticket)
    requireReview(entry.confirmed && ticket.action === intent && ticket.version === result.version
      && result.verified === true && result.approved === true && result.citation === true)
    if (entry.receipt) return entry.receipt
    const next = apply(this.deck, ticket)
    const receipt = Object.freeze({ ...result })
    this.deck = next
    entry.receipt = receipt
    return receipt
  }

  get applied() { return this.deck.version - 1 }
}
