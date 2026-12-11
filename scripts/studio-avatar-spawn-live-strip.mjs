// AV-B3 (Studio W5 Step B, LEAD-AVATAR-GM, 2 Dec 2026): real HttpSpawnClient, server spawn proxy
// (/api/avatar/spawn/**), placeholder-2 consent (PK P1 30-day OpenAI wording), and allow-list of one.
// Two default-off flags: STUDIO_AVATAR_SPAWN_LIVE_ENABLED="false" (server) and NEXT_PUBLIC_STUDIO_AVATAR_SPAWN_LIVE="false" (client).
// Plain node, no imports, nothing read from disk or git here.

export const AVATAR_SPAWN_LIVE_BASE_COMMIT = 'd078fcaa'
export const AVATAR_SPAWN_LIVE_MARK = 'AV-B3'

export const AVATAR_SPAWN_LIVE_BASE_SCOPE_FILES = new Set([
  'lib/server/avatar-spawn-proxy.ts',
  'app/api/avatar/spawn/route.ts',
  'app/api/avatar/spawn/[id]/route.ts',
  'app/api/avatar/spawn/[id]/pick/route.ts',
  'app/api/avatar/spawn/[id]/cancel/route.ts',
  'lib/studio-avatar-spawn-http.ts',
  'lib/studio-avatar-spawn.ts',
  'components/studio-avatar-spawn/studio-avatar-spawn-app.tsx',
  '.env.example',
  'scripts/studio-avatar-spawn-live-strip.mjs',
  'scripts/studio-later-changes.mjs',
  'scripts/test-studio-avatar-spawn-live.mjs',
])

export const AVATAR_SPAWN_LIVE_COEXIST_SCOPE_FILES = new Set([
  'app/(app)/studio/companions/page.tsx',
  'app/(app)/studio/companions/creation-access.ts',
  'app/(app)/studio/companions/layout.tsx',
  'app/(app)/studio/companions/create/page.tsx',
  'app/(app)/studio/companions/coexist.test.mjs',
  'components/studio-avatar-spawn/creation-access-context.tsx',
  'components/studio-avatar-spawn/my-companions-page.tsx',
  'components/studio-avatar-spawn/studio-avatar-spawn-app.tsx',
  'scripts/studio-avatar-spawn-live-strip.mjs',
  'scripts/test-studio-avatar-spawn-live.mjs',
])

export const AVATAR_SPAWN_LIVE_SCOPE_FILES = new Set([
  ...AVATAR_SPAWN_LIVE_BASE_SCOPE_FILES,
  ...AVATAR_SPAWN_LIVE_COEXIST_SCOPE_FILES,
])

export const AVATAR_SPAWN_LIVE_ENV_BLOCK =
  '# STUDIO AVATAR SPAWN LIVE (AV-B3, W5 Step B). Both flags take the exact string "true" and default off.\n' +
  '# Off: every /api/avatar/spawn/** route returns uniform 404 before reading session or config, and StudioAvatarSpawnApp stays on MockSpawnClient (placeholder-1).\n' +
  '# On: server routes proxy to W4 with server-derived session owner and AVATAR_SPAWN_ALLOWED_USERS (allow-list of one), using server env vars AVATAR_SPAWN_SERVICE_URL, AVATAR_SPAWN_APP, AVATAR_SPAWN_APP_KEY, AVATAR_SPAWN_TENANT (never sent to browser); client uses HttpSpawnClient with placeholder-2 consent.\n' +
  'STUDIO_AVATAR_SPAWN_LIVE_ENABLED="false"\n' +
  'NEXT_PUBLIC_STUDIO_AVATAR_SPAWN_LIVE="false"\n'

export const AVATAR_SPAWN_LIVE_REGISTRY_LINES = [
  "  ...(await import('./studio-avatar-spawn-live-strip.mjs')).AVATAR_SPAWN_LIVE_SCOPE_FILES, // LATER-CHANGE: PLATFORM (LEAD-AVATAR-GM), AV-B3 Studio W5 Step B live spawn proxy & HttpSpawnClient (STUDIO_AVATAR_SPAWN_LIVE_ENABLED / NEXT_PUBLIC_STUDIO_AVATAR_SPAWN_LIVE)\n",
  "  (await import('./studio-avatar-spawn-live-strip.mjs')).AVATAR_SPAWN_LIVE_ENV_BLOCK, // LATER-CHANGE: PLATFORM (LEAD-AVATAR-GM), AV-B3 Studio W5 Step B live spawn proxy & HttpSpawnClient (STUDIO_AVATAR_SPAWN_LIVE_ENABLED / NEXT_PUBLIC_STUDIO_AVATAR_SPAWN_LIVE)\n",
  "  (await import('./studio-avatar-spawn-live-strip.mjs')).stripAvatarSpawnLive, // LATER-CHANGE: PLATFORM (LEAD-AVATAR-GM), AV-B3 Studio W5 Step B live spawn proxy & HttpSpawnClient (STUDIO_AVATAR_SPAWN_LIVE_ENABLED / NEXT_PUBLIC_STUDIO_AVATAR_SPAWN_LIVE)\n",
]

const REVERSE_HUNKS = {
  'app/(app)/studio/companions/page.tsx': [
    [
      "  // MY-COMPANIONS: The owner list remains the landing view. Live creation has a separate entry from that list.\n",
      "  // MY-COMPANIONS (NEXT_PUBLIC_STUDIO_MY_COMPANIONS): the owner's own companions, list only. It wins over the upload mock even when that flag is on too: until Step B's real client there is nothing real to upload to.\n",
    ],
    [
      "import { useAvatarCreationAccess } from \"@/components/studio-avatar-spawn/creation-access-context\"\n",
      '',
    ],
    [
      "  const canCreate = useAvatarCreationAccess()\n" +
      "  if (process.env.NEXT_PUBLIC_STUDIO_AVATAR_SPAWN_LIVE === \"true\" && !canCreate) notFound()\n",
      '',
    ],
  ],
  'components/studio-avatar-spawn/my-companions-page.tsx': [
    [
      "// load: the mock's CompanionThumb, reused) and its name. Live creation is a separate page for the server-authorized owner. The look is the mock list's (studio-avatar-spawn.css, unchanged).\n",
      "// load: the mock's CompanionThumb, reused) and its name. No Pick, no Create, no Delete, no file input: there is nothing real to upload to until Step B. The look is the mock list's (studio-avatar-spawn.css, unchanged).\n",
    ],
    [
      "import Link from 'next/link'\n",
      '',
    ],
    [
      "import { useAvatarCreationAccess } from './creation-access-context'\n",
      '',
    ],
    [
      "export function MyCompanionsList({ view, canCreate = false }: { view: MyCompanionsView; canCreate?: boolean }) {\n",
      "export function MyCompanionsList({ view }: { view: MyCompanionsView }) {\n",
    ],
    [
      "        {canCreate ? (\n" +
      "          <div className=\"sas-actions mt-4\">\n" +
      "            <Link className=\"sas-primary\" href=\"/studio/companions/create\" prefetch={false}>Create my avatar</Link>\n" +
      "          </div>\n" +
      "        ) : null}\n",
      '',
    ],
    [
      "function MyCompanionsLoader({ fetchFn, canCreate }: { fetchFn?: MyCompanionsFetch; canCreate: boolean }) {\n",
      "function MyCompanionsLoader({ fetchFn }: { fetchFn?: MyCompanionsFetch }) {\n",
    ],
    [
      "  return <MyCompanionsList view={view} canCreate={canCreate} />\n",
      "  return <MyCompanionsList view={view} />\n",
    ],
    [
      "  const canCreate = useAvatarCreationAccess()\n",
      '',
    ],
    [
      "  return <MyCompanionsLoader fetchFn={fetchFn} canCreate={canCreate} />\n",
      "  return <MyCompanionsLoader fetchFn={fetchFn} />\n",
    ],
  ],
  'lib/studio-avatar-spawn.ts': [
    [
      "\nexport const STUDIO_AVATAR_SPAWN_LIVE_FLAG = 'NEXT_PUBLIC_STUDIO_AVATAR_SPAWN_LIVE' // AV-B3\n" +
      "export function studioAvatarSpawnLiveOn(env: Record<string, string | undefined>): boolean { return studioAvatarSpawnOn(env) && env[STUDIO_AVATAR_SPAWN_LIVE_FLAG] === 'true' } // AV-B3\n" +
      "export const STUDIO_AVATAR_SPAWN_LIVE_ENABLED = STUDIO_AVATAR_SPAWN_ENABLED && ((typeof process !== 'undefined' && process && (process as unknown as Record<string, Record<string, string | undefined> | undefined>)['env']?.[STUDIO_AVATAR_SPAWN_LIVE_FLAG]) === 'true') // AV-B3\n",
      '',
    ],
    [
      "export const CONSENT_VERSION_LIVE = 'placeholder-2' // AV-B3\n" +
      "export const CONSENT_ITEMS_LIVE: ReadonlyArray<{ id: string; text: string }> = [ // AV-B3\n" +
      "  { id: 'photo_use', text: 'I understand what happens to my photo: it is sent once to our image provider to draw my cartoon. Deckster deletes its copy when I pick my look. The image provider may keep the photo for up to 30 days to check for abuse, and then deletes it. It is not used to train models.' }, // AV-B3\n" +
      "  { id: 'cartoon_result', text: 'I understand that the result is a cartoon of me, not a photo.' }, // AV-B3\n" +
      "  { id: 'adult', text: 'I am 18 or older.' }, // AV-B3\n" +
      "  { id: 'own_face', text: 'This is my own face, or I have the permission of the adult in the photo.' }, // AV-B3\n" +
      "] // AV-B3\n",
      '',
    ],
    [
      'export function buildConsentRecord(ticked: readonly string[], now: number | Date, version: string = CONSENT_VERSION): ConsentRecord | null { // AV-B3\n',
      'export function buildConsentRecord(ticked: readonly string[], now: number | Date): ConsentRecord | null {\n',
    ],
    [
      '  return { version, acceptedAt: at.toISOString(), items: CONSENT_ITEMS.map(item => item.id) } // AV-B3\n',
      '  return { version: CONSENT_VERSION, acceptedAt: at.toISOString(), items: CONSENT_ITEMS.map(item => item.id) }\n',
    ],
  ],
  'components/studio-avatar-spawn/studio-avatar-spawn-app.tsx': [
    [
      "export function StudioAvatarSpawnApp({ userId, client, startAtConsent = false }: { userId: string | null | undefined; client?: SpawnClient; startAtConsent?: boolean }) {\n",
      "export function StudioAvatarSpawnApp({ userId, client }: { userId: string | null | undefined; client?: SpawnClient }) {\n",
    ],
    [
      "        {userId ? <AvatarSpawnFlow key={userId} userId={userId} client={client} startAtConsent={SPAWN_LIVE_ON && startAtConsent} /> : <p className=\"sas-note\" role=\"status\">Loading…</p>}\n",
      "        {userId ? <AvatarSpawnFlow key={userId} userId={userId} client={client} /> : <p className=\"sas-note\" role=\"status\">Loading…</p>}\n",
    ],
    [
      "function AvatarSpawnFlow({ userId, client: given, startAtConsent }: { userId: string; client?: SpawnClient; startAtConsent: boolean }) {\n",
      "function AvatarSpawnFlow({ userId, client: given }: { userId: string; client?: SpawnClient }) {\n",
    ],
    [
      "  const [mode, setMode] = useState<Mode>(startAtConsent ? 'consent' : 'list')\n",
      "  const [mode, setMode] = useState<Mode>('list')\n",
    ],
    [
      "  CONSENT_ITEMS_LIVE, // AV-B3\n  CONSENT_PLACEHOLDER_NOTE, // AV-B3\n  CONSENT_VERSION_LIVE, // AV-B3\n",
      '',
    ],
    [
      "  allConsentTicked, // AV-B3\n",
      '',
    ],
    [
      "const SPAWN_LIVE_ON = STUDIO_AVATAR_SPAWN_ENABLED && process.env.NEXT_PUBLIC_STUDIO_AVATAR_SPAWN_LIVE === 'true' // AV-B3\n",
      '',
    ],
    [
      "      {SPAWN_LIVE_ON ? <p className=\"mt-1 text-sm text-muted-foreground\" data-sas-part=\"live\">Create your own companion from a photo. Deckster deletes its copy when you pick your look, cancel, or are refused (and after 24 hours if abandoned); our image provider may keep the photo for up to 30 days for abuse checks.</p> : <p className=\"mt-1 text-sm text-muted-foreground\" data-sas-part=\"mock\">This is a preview. Nothing is sent anywhere and no picture is made yet.</p>}\n",
      "      <p className=\"mt-1 text-sm text-muted-foreground\" data-sas-part=\"mock\">This is a preview. Nothing is sent anywhere and no picture is made yet.</p>\n",
    ],
    [
      "    if (SPAWN_LIVE_ON) { // AV-B3\n" +
      "      let active = true // AV-B3\n" +
      "      import('@/lib/studio-avatar-spawn-http').then(({ HttpSpawnClient }) => { if (active) setClient(new HttpSpawnClient({ userId })) }).catch(() => { if (active) setError(TRY_AGAIN) }) // AV-B3\n" +
      "      return () => { active = false } // AV-B3\n" +
      "    } // AV-B3\n",
      '',
    ],
    [
      "      }).catch(() => { if (live) { if (SPAWN_LIVE_ON) { hold().discard(); setPreviewUrl(null); setHasFile(false); clearInterval(timer) } setError(TRY_AGAIN) } }) // AV-B3\n    }, SPAWN_LIVE_ON ? 3000 : 400) // AV-B3\n",
      "      }).catch(() => { if (live) setError(TRY_AGAIN) })\n    }, 400)\n",
    ],
    [
      "      if (SPAWN_LIVE_ON) { // AV-B3\n" +
      "        const all = allConsentTicked(ticked) // AV-B3\n" +
      "        return ( // AV-B3\n" +
      "          <section className=\"sas-card\" data-sas-step=\"consent\" aria-labelledby=\"sas-consent-title\"> {/* AV-B3 */}\n" +
      "            <h2 id=\"sas-consent-title\">Before we start</h2> {/* AV-B3 */}\n" +
      "            <p className=\"sas-placeholder\" data-sas-part=\"placeholder\">{CONSENT_PLACEHOLDER_NOTE}</p> {/* AV-B3 */}\n" +
      "            <ul className=\"sas-consent\"> {/* AV-B3 */}\n" +
      "              {CONSENT_ITEMS_LIVE.map(item => ( // AV-B3\n" +
      "                <li key={item.id}> {/* AV-B3 */}\n" +
      "                  <label> {/* AV-B3 */}\n" +
      "                    <input type=\"checkbox\" checked={ticked.includes(item.id)} onChange={() => setTicked(current => (current.includes(item.id) ? current.filter(entry => entry !== item.id) : [...current, item.id]))} data-sas-consent={item.id} /> {/* AV-B3 */}\n" +
      "                    <span>{item.text}</span> {/* AV-B3 */}\n" +
      "                  </label> {/* AV-B3 */}\n" +
      "                </li> // AV-B3\n" +
      "              ))} {/* AV-B3 */}\n" +
      "            </ul> {/* AV-B3 */}\n" +
      "            <div className=\"sas-actions\"> {/* AV-B3 */}\n" +
      "              <button type=\"button\" className=\"sas-primary\" disabled={!all || !!busy} onClick={() => { const consent = buildConsentRecord(ticked, Date.now(), CONSENT_VERSION_LIVE); if (!consent || !client) return; run(async () => { setJob(await client.createJob(consent)); setMode('flow') }) }}>Continue</button> {/* AV-B3 */}\n" +
      "              <button type=\"button\" className=\"sas-secondary\" onClick={reset}>Cancel</button> {/* AV-B3 */}\n" +
      "            </div> {/* AV-B3 */}\n" +
      "          </section> // AV-B3\n" +
      "        ) // AV-B3\n" +
      "      } // AV-B3\n",
      '',
    ],
  ],
}

export function stripAvatarSpawnLive(rel, text) {
  if (typeof text !== 'string') return text
  if (rel === 'scripts/studio-later-changes.mjs') {
    let reg = text
    for (const line of AVATAR_SPAWN_LIVE_REGISTRY_LINES) {
      const at = reg.indexOf(line)
      if (at >= 0) reg = reg.slice(0, at) + reg.slice(at + line.length)
    }
    return reg
  }
  if (rel === '.env.example') return text.replace('\n' + AVATAR_SPAWN_LIVE_ENV_BLOCK, '')
  const hunks = REVERSE_HUNKS[rel]
  if (!hunks) return text
  let out = text
  for (const [now, before] of hunks) {
    const at = out.indexOf(now)
    if (at >= 0) out = out.slice(0, at) + before + out.slice(at + now.length)
  }
  return out
}
