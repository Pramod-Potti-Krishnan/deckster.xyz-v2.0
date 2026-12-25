# Studio's Avatar SDK integration

The independent Avatar repository owns the browser engine. This tree consumes the 37 TypeScript sources and the duplex AudioWorklet from `pramodpotti/avatar-spawn`, commit `7e91c05a720dc1fe8a82ebd452aff11937317f15`, package `@avatar/presenter` 0.2.0. Read `sdk/README.md` there for the public interface, test app and server integration. This internal preview uses a checked-in source snapshot so that private package registry access and a second checkout are unnecessary for Studio builds. The standalone app consumes the ESM build. The source map of SHA-256 digests in `lib/avatar-sdk/source.json` must match `sdk/dist/build.json` in the independent build.

## Updating the snapshot

Do an explicit, reviewed update from the Studio root. Set AVATAR_SDK to the independent checkout's sdk directory. Ensure that checkout is clean at the reviewed revision. Avoid editing generated files in Studio.

```sh
python3 -B scripts/avatar/sync-sdk.py
python3 -B scripts/avatar/sync-sdk.py --from-sdk "$AVATAR_SDK" --write
python3 -B scripts/avatar/sync-sdk.py --from-sdk "$AVATAR_SDK"
git diff -- lib/avatar-sdk
git status --short -- lib/avatar-sdk
```

A source deletion stops the refresh for manual review. Compare the new public types, update this pin, inspect the changed host adapters, then commit the snapshot and adapters together. Reject unexplained digest differences. Restore the previous compatible snapshot, adapters and asset revision together on rollback.

## Ownership and checks

- Studio owns feature switches, authentication, Settings, locked companion choice, call UI, media devices, same-origin loading and conversation transport. Keep the Node service client and all app credentials out of this tree's client graph.
- The wrappers in `lib/avatar-*.ts`, `lib/avatar-stream/`, `lib/studio-avatar-behavior-cues.ts`, `lib/studio-voice-timing.ts` and `components/builder/voice-call/` use shared speech analysis, cues, clocks and renderers. Studio retains its own player integration. The second frontend demonstrates the higher-level presenter controller.
- Check the snapshot, run the Avatar voice suite and scene checks with the approved offline fixtures, type-check the app and build and boot the isolated Next shell. Exercise both tiers in Settings and a normal call using a local actor and replay transport. Require first-frame rest, motion gestures, stable face mode, closed rest on stop and no unexpected service requests. Compare the emitted pose track and observed display timing separately.
- The snapshot contains no stock media. Licensing, preseal review, connected testing, provider authorization, service ownership and deployment remain separate checks. An offline SDK update does not change any service gate.

## Staged full-duplex adapter

Read `sdk/server/LIVE.md` in the local Avatar SDK candidate. The snapshot check covers `public/avatar-stream/duplex.js`. The module worker uses the existing Studio compiler and permitted local dictionary. No provider code belongs in Studio.

`lib/avatar-stream/duplex.ts` accepts an already-open Router socket, authorized one-use grant, active media resources, user-confirmed stock profile capabilities, lock check and cancellation signal. The returned getters match the existing stage input functions. The caller must stop all tracks and close the context on exit. Bind abort to chat change, loss of lock, logout, call end and lease revocation. Do not run prepared TTS and duplex speech for the same answer.

The normal call remains unchanged. The current route has no connected grant issuer and rejects an attempted activation. Before a connected pilot, install the authorized Router gateway, metering and delegation boundary, confirm a stock voice, verify the locked conversation, and route the admitted call to this adapter with the normal stage controls. Re-run the full call in QA. No client switch on its own grants access.
