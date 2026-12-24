# Sealed stock cast build inputs

When all three cast build flags are `true`, the normal Studio build stages the reviewed release in `scripts/avatar/F3/release/`. Commit the lock and every file it describes together, using the approved C5 bytes. A clean checkout must contain the complete handoff. The staging script reads local files only. The legacy build skips cast staging when any of `NEXT_PUBLIC_STUDIO_V4_SHELL`, `NEXT_PUBLIC_STUDIO_VOICE_CALL`, and `NEXT_PUBLIC_STUDIO_AVATAR_CAST_ENABLED` is off.

## Reviewed lock

`release/lock.json` has exactly three fields. Write compact UTF-8 with `JSON.stringify` and a final newline. This makes duplicate keys or changes to the serialized lock detectable.

| Field | Required value |
| --- | --- |
| `schema` | Integer `1` |
| `current` | A revision pin whose `revision` equals `NEXT_PUBLIC_STUDIO_AVATAR_CAST_REVISION` |
| `previous` | `null` for a first release or an explicitly reviewed revision pin for an eligible previous build |

Each pin has the following fields. All digests are lowercase SHA-256 hex strings.

| Field | Required value |
| --- | --- |
| `revision` | SHA-256 of the exact C5 `inventory.tsv` bytes |
| `catalogDigestFileSha256` | SHA-256 of the exact C5 `catalog.sha256` sidecar bytes, including the newline |
| `checksSha256` | Object with exactly the 20 retained presenter IDs as keys and the digest of each `checks/<id>.json` file as its value |
| `partsSha256` | Digest array for the archive parts in order, starting at `cast.000` |
| `retainedForCurrent` | Previous pin only. The current revision that was reviewed with this distinct previous revision |

Place `inventory.tsv`, `catalog.sha256`, `checks/<id>.json` and `cast.000` onward in `release/<revision>/`. Split the exact C5 tar into contiguous 24 MiB parts. The final part may be shorter. The combined archive cap is 800 MiB, shared with the service. Include only the listed files in each source directory. Review both pinned releases against their C5 seals and confirm the previous revision is eligible before committing the lock. Set `previous` to `null` once the previous Studio release has retired and the removal is approved.

F3 verifies the complete pair and any existing output for that pair before moving new directories into place. Stock files and `catalog.json` go under `public/companions/cast/<revision>/`. Each `installed/<revision>/` contains `inventory.tsv` and `catalog.sha256`. F3 publishes `installed/revisions.json` last with exactly `schema`, `current`, and `previous`. Use a clean build tree when changing the retained set so an older generated revision cannot accompany the release. Commit neither generated directory.

## Offline C5 staging and fixture check

Setting `AV_OUTPUT_ROOT` explicitly retains the local C5 path at `$AV_OUTPUT_ROOT/C5/release`. With cast flags enabled it stages the configured revision from that approved directory, which may contain the full `cast-<revision>.tar`. This lane does not publish the reviewed pair marker. Use a separate clean build tree for offline staging.

To exercise both paths with synthetic files, run `AV_OUTPUT_ROOT=/absolute/path/to/disposable-output node scripts/avatar/F3/check.mjs` from Studio. The check creates and removes its own scratch directory under `AV_OUTPUT_ROOT/F3`.
