// A renderer may outlive both its prepared player and an authenticated channel.
// Wire epochs are scoped to a connection and cannot order poses on that renderer.
// Only a counter is shared. No owner references, media or call state are retained.
let serial = 0
export function nextRenderSequence() { return ++serial }
