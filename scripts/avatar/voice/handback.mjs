/** Independent QA regression. All identity, content and review data are fixture
 * constants. Exercise the actual grant function, router, Director and store.
 * No deck transport, persistence, provider, capture, recording or transcript.
 */
import assert from 'node:assert/strict'
import { local } from './load.mjs'

const { sessionGrant } = local('lib/server/avatar-voice-session.ts')
const { OfflineSessionRoute, OfflineDirector } = local('lib/avatar-stream/rehearsal.ts')
const { OfflineReviewStore } = local('lib/avatar-stream/review-store.ts')
const { mediaFrame, BLOCK } = local('lib/avatar-stream/protocol.ts')

const scope = Object.freeze({
  origin:'https://localhost', session:'fixture-session', conversationId:'fixture-conversation',
  presenter:'fixture-speaker', limit:80,
})
const stages = {
  enabled:true, allowlisted:true, authenticated:true, csrf:true, permitted:true, configured:true,
  voiceApproved:true, offlineCapture:true, bounded:true,
}
const reviewed = Object.freeze({ verified:true, approved:true, citation:true, version:1, text:'ack-1' })
const tool = Object.freeze({request:'fixture'})
const rejected = fn => assert.throws(fn,/^(?:Error: )?(?:protocol|denied|reconnect)$/u)

export async function reviewHandoff() {
  // One store only. Transport owners and turn leases are deliberately replaced.
  const deck = new OfflineReviewStore(scope)
  const route = new OfflineSessionRoute(()=>1000,scope.origin)
  const model = () => deck.snapshot(scope)
  const initial = model()
  const authorizedLogins = new Set([scope.session])
  let admissions = 0
  let sessions = 0
  let deliveries = 0

  async function open(binding=scope) {
    const credentials = {owner:'fixture-owner',session:binding.session}
    const origin = binding.origin
    const socketUrl = 'wss://localhost/v1/studio/voice/realtime'
    const req = new Request(origin+'/api/studio/voice/realtime/session',{
      method:'POST',
      headers:{origin,'content-type':'application/json','sec-fetch-site':'same-origin'},
      body:JSON.stringify({ conversationId:binding.conversationId, mode:'hold' }),
    })
    const reply = await sessionGrant(req,{
      enabled:true, origin, socketUrl, now:()=>1000,
      authenticate:async()=>credentials, csrf:()=>true,
      resolve:async(principal,conversation)=>authorizedLogins.has(principal.session) &&
        conversation===scope.conversationId ? {
          presenter:scope.presenter,approvedStockVoice:'fixture',active:false,
          allowed:true,costLimit:scope.limit,
        }:null,
      issue:async validated=>{
        assert.equal(validated.owner,credentials.owner)
        assert.equal(validated.session,binding.session)
        assert.equal(validated.conversationId,binding.conversationId)
        const granted = route.issue({conversationId:validated.conversationId, mode:validated.mode},binding,stages)
        assert.equal(granted.status,200)
        admissions++
        return {status:200,value:granted.body}
      },
    })
    if (reply.status===403) return null
    assert.equal(reply.status,200)
    assert.match(reply.headers.get('cache-control'),/no-store/u)
    const {grant} = await reply.json()
    const session = route.open({type:'open',v:1,grant},binding,1000,new OfflineDirector(deck))
    sessions++
    return session
  }

  function begin(session,ticket,intent='edit') {
    session.begin(1,intent,20,ticket)
    const frame = mediaFrame({ epoch:session.epoch, turn:1, part:0 },0,0,new Int16Array(BLOCK))
    session.input(frame)
    assert(session.commit('fixture-input',false))
    assert.equal(session.admit('tool',8),'ask_director')
    rejected(()=>session.startPart('tool',1,0))
  }
  function finish(session) {
    assert(session.settle('tool',2))
    session.close()
  }
  function speak(session) {
    assert(session.settle('tool',2))
    assert.equal(session.admit('answer',8),'speech')
    const part = session.startPart('answer',1,0)
    part.push(mediaFrame(part.scope,0,0,new Int16Array(1)))
    part.control({...part.scope,type:'part_end',totalSamples:1})
    assert(session.settle('answer',1))
    session.playback({...part.scope,type:'played',heardSamples:1})
    session.reconcile(true,1)
    assert.equal(session.confirmed.length,1)
    assert.equal(session.standardSends,0)
    deliveries++
    session.close()
  }

  const proposal = {transaction:'job-1',action:'edit',slide:1,version:1,choice:2}
  const card = deck.propose(scope,proposal)
  const stale = deck.propose(scope,{...proposal,transaction:'job-2',choice:3})
  deck.confirm(scope,stale)
  assert(Object.isFrozen(card) && Object.isFrozen(initial.slides[0]))
  assert.throws(()=>{ card.choice = 9 },TypeError)
  assert.throws(()=>{ initial.slides[0].layout = 9 },TypeError)
  rejected(()=>deck.propose(scope,{...proposal,choice:9}))
  rejected(()=>deck.propose(scope,{...proposal,transaction:'job-3',slide:2}))
  rejected(()=>deck.confirm(scope,{...card}))
  rejected(()=>deck.recover(scope,'missing'))
  const foreign = {...scope,session:'other-session'}
  const beforeAdmission = admissions
  assert.equal(await open(foreign),null)
  assert.equal(admissions,beforeAdmission)
  for (const unauthorized of [
    foreign, {...scope,conversationId:'other-chat'}, {...scope,presenter:'other-presenter'},
    {...scope,origin:'https://other.invalid'},
  ]) {
    rejected(()=>deck.confirm(unauthorized,card))
    rejected(()=>deck.recover(unauthorized,card.transaction))
    rejected(()=>deck.snapshot(unauthorized))
  }

  const pending = await open()
  begin(pending,card)
  const review = (session,response=reviewed) =>
    session.askDirector(tool,response,response.version,true)
  // Caller-supplied booleans, an acknowledgment and a forged card are all insufficient.
  rejected(()=>review(pending))
  rejected(()=>pending.askDirector({...tool,approved:true},reviewed,1,true))
  assert.equal(model(),initial)
  assert.equal(deck.applied,0)
  finish(pending)
  const recovered = deck.recover(scope,card.transaction)
  assert.equal(recovered,card)
  assert.equal(deck.confirm(scope,recovered),undefined)
  assert.equal(deck.applied,0)
  assert.equal(model(),initial)
  rejected(()=>review(pending))

  const copied = await open()
  rejected(()=>copied.begin(1,'decision',20,recovered))
  begin(copied,{...recovered})
  rejected(()=>review(copied))
  finish(copied)
  const missing = await open()
  begin(missing,undefined)
  rejected(()=>review(missing))
  finish(missing)

  const first = await open()
  begin(first,recovered)
  rejected(()=>review(first,{...reviewed,version:2}))
  rejected(()=>review(first,{...reviewed,citation:false}))
  rejected(()=>review(first,{...reviewed,approved:false}))
  rejected(()=>review(first,{...reviewed,verified:false}))
  rejected(()=>first.askDirector(tool,reviewed,1,false))
  assert.equal(model(),initial)
  rejected(()=>first.askDirector({...tool,transaction:card.transaction},reviewed,1,true))
  const receipt = review(first)
  assert(Object.isFrozen(receipt))
  assert.equal(review(first,{...reviewed,text:'ack-2'}),receipt)
  assert.equal(deck.applied,1)
  const applied = model()
  assert.equal(applied.version,2)
  assert.equal(applied.slides.length,initial.slides.length)
  assert.equal(applied.slides[0].layout,2)
  assert.equal(initial.slides[0].layout,1)
  assert.deepEqual(applied.slides[1],initial.slides[1])
  assert.equal(applied.slides[0].decision,null)
  // Stop after tool settlement and before any continuation or heard text.
  // No usage is silently discarded to get a new grant.
  finish(first)
  assert.equal(first.confirmed.length,0)

  const retry = await open()
  assert.notEqual(retry.epoch,first.epoch)
  const restored = deck.recover(scope,card.transaction)
  begin(retry,restored)
  rejected(()=>review(first))
  rejected(()=>retry.askDirector(tool,reviewed,1,false))
  rejected(()=>review(retry,{...reviewed,approved:false}))
  assert.equal(review(retry,{...reviewed,text:'ack-3'}),receipt)
  assert.equal(deck.confirm(scope,restored),receipt)
  assert.equal(model(),applied)
  assert.equal(deck.applied,1)
  speak(retry)

  // A different, genuinely confirmed transaction on the old revision loses
  // to the first commit. Passing the newer version must not retarget it.
  const outdated = await open()
  begin(outdated,stale)
  rejected(()=>review(outdated))
  rejected(()=>review(outdated,{...reviewed,version:2}))
  rejected(()=>deck.confirm(scope,stale))
  rejected(()=>outdated.startPart('tool',1,0))
  finish(outdated)
  assert.equal(model(),applied)
  assert.equal(deck.applied,1)

  // Authorization still applies to a stored receipt. A fresh, independently
  // issued login has no rights to the earlier transaction even if it knows it.
  authorizedLogins.add(foreign.session)
  const other = await open(foreign)
  assert(other)
  begin(other,restored)
  rejected(()=>review(other))
  finish(other)
  assert.equal(model(),applied)
  assert.equal(deck.applied,1)
  assert.equal(deliveries,1)
  assert.equal(admissions,7)
  assert.equal(sessions,7)
  return {
    sessions,admissions,initializedRevision:initial.version,finalRevision:applied.version,
    mutatedSlides:applied.slides.filter((value,index)=>value.layout!==initial.slides[index]?.layout).length,
    deliveryContinuations:deliveries, duplicateActions:deck.applied-1, wrongSessionEffects:0,
    oldApprovalRejected:true, recoveredConfirmation:true, priorHeardClaims:first.confirmed.length,
    externalServices:0, persistentWrites:0,
  }
}
