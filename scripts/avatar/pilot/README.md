# Studio Avatar UAT pilot

The pilot entry is `/studio/avatar-pilot`. It uses the approved Bob, Tao, and Maya C1 bytes with the native Motion and Face tiers. The stock cast uses its existing picker and settings.

Set `STUDIO_AVATAR_UAT_PILOT_ENABLED=true` only on the `deckster-xyz-uat` Vercel project after deployment approval. The route requires the exact UAT request host and project host, a disabled full-cast switch, and an approved Studio session token. It decodes the existing session cookie without running account callbacks. Pack responses require the same guard and set `private, no-store`. The build includes the pack index and bytes in the asset handler without exposing them in the public directory.

The pilot page supplies no recording until an immutable audio asset, transcript and UAT distribution clearance have been verified. It currently presents silent gestures. The client accepts only the planned same-origin pilot audio route and verifies the recording digest before playback. No route calls narration synthesis, shared storage, or image providers.

From Studio with Node 22:

```sh
node scripts/avatar/pilot/check-pack.mjs
node --experimental-strip-types scripts/avatar/pilot/check-routes.mjs
```

Use `node scripts/avatar/pilot/pack.mjs <exact-approved-C1-root>` only to reproduce the pack from the three approved source subtrees. Both tools verify the pinned subtree and combined inventory hashes. The route test covers the approval cookie, wrong host, disabled flag, missing and invalid assets, and six native manifest paths. It uses disposable credentials and no network.

Before approving a deployment, verify all six views in the browser and confirm speech availability is shown accurately. Read back the deployed commit on UAT, open the pilot with an approved session, and verify the same controls. Reverse the pilot by setting its server flag to `false` and rebuilding UAT, or restoring the recorded pre-pilot UAT deployment. Check the pilot stops serving assets and the normal Studio picker still opens. Leave the full-cast and private-spawn switches off.
