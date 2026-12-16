import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import { PrismaClient } from '@prisma/client'
import ts from 'typescript'

const root = fileURLToPath(new URL('../', import.meta.url))
const socket = fs.realpathSync(process.argv[2] ?? '/nonexistent')
assert.match(socket, /^\/(?:private\/)?tmp\/owf-comp4-pg-[A-Za-z0-9]+$/)
const stat = fs.statSync(socket)
assert.equal(stat.uid, process.getuid())
assert.equal(stat.mode & 0o077, 0)
assert.ok(fs.statSync(path.join(socket, '.s.PGSQL.54841')).isSocket())

const schema = 'owf_case_' + randomBytes(6).toString('hex')
const studioRole = schema + '_studio'
const browserRole = schema + '_browser'
const database = new URL('postgresql://owf_test@localhost:54841/owf_comp4_contract')
database.searchParams.set('host', socket)
database.searchParams.set('schema', schema)
database.searchParams.set('sslmode', 'disable')
const admin = new PrismaClient({ datasourceUrl: database.href })
const appDatabase = new URL(database)
appDatabase.username = studioRole
const prisma = new PrismaClient({ datasourceUrl: appDatabase.href })
const owner = 'fixture-owner'
const slug = 'AvQaTest42'
const tableSql = fs.readFileSync(path.join(root, 'prisma/sql/20261216_published_deck_companions.sql'), 'utf8')
const nativeRequire = createRequire(import.meta.url)

function psql(sql) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('PG')))
  execFileSync('psql', ['-X', '-w', '-h', socket, '-p', '54841', '-U', 'owf_test', '-d',
    'owf_comp4_contract', '-v', 'ON_ERROR_STOP=1', '-q'], { input: sql, env })
}

function loadFixture(enabled = true) {
  let viewer = owner
  let cookie
  const env = {
    NEXT_PUBLIC_STUDIO_V4_SHELL: 'true',
    NEXT_PUBLIC_STUDIO_COMP4_HELPER_QA_ENABLED: String(enabled),
    NEXT_PUBLIC_STUDIO_AVATAR_TILE_PLAYBACK_ENABLED: 'true',
    NEXTAUTH_URL: 'http://fixture.invalid',
    NEXTAUTH_SECRET: randomBytes(32).toString('hex'),
  }
  const stubs = {
    '@/lib/prisma': { prisma },
    '@/lib/publish/qa': { isQaBackendConfigured: () => true },
    'next/headers': { cookies: async () => ({ get: () => cookie ? { value: cookie } : undefined }) },
    '@/lib/publish/qa-owner': {
      async requireDeckOwner(deckSlug) {
        const [deck] = await prisma.$queryRaw`
          SELECT id, slug, "user_id" AS "userId", "revoked_at" AS "revokedAt"
          FROM "fe_published_decks" WHERE slug = ${deckSlug}
        `
        if (!deck || deck.userId !== viewer) return { error: new Response(null, { status: 404 }) }
        return { deck, userId: viewer }
      },
    },
  }
  const modules = new Map()
  const context = vm.createContext({ Buffer, Headers, Request, Response, URL, process: { env } })

  function load(rel) {
    if (modules.has(rel)) return modules.get(rel).exports
    const source = fs.readFileSync(path.join(root, rel), 'utf8')
    const result = ts.transpileModule(source, {
      fileName: rel,
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText
    const module = { exports: {} }
    modules.set(rel, module)
    const require = (name) => {
      if (Object.hasOwn(stubs, name)) return stubs[name]
      if (name.startsWith('node:')) return nativeRequire(name)
      const dep = name.startsWith('@/') ? name.slice(2) : path.join(path.dirname(rel), name)
      return load(dep + '.ts')
    }
    vm.runInContext('(function(module,exports,require){' + result + '\n})', context, { filename: rel })(module, module.exports, require)
    return module.exports
  }

  return {
    load,
    setViewer: (value) => { viewer = value },
    setCookie: (value) => { cookie = value },
  }
}

const apiContext = { params: Promise.resolve({ slug }) }
const baseUrl = 'http://fixture.invalid'
const ownerUrl = baseUrl + '/api/publish/' + slug + '/companion'
function put(api, input, etag, origin = baseUrl) {
  return api.PUT(new Request(ownerUrl, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Origin: origin, 'If-Match': etag },
    body: JSON.stringify(input),
  }), apiContext)
}

try {
  const [connection] = await admin.$queryRaw`
    SELECT current_database() AS db, inet_server_addr() IS NULL AS "localSocket",
      current_user AS role, current_setting('port') AS port
  `
  assert.deepEqual(connection, { db: 'owf_comp4_contract', localSocket: true, role: 'owf_test', port: '54841' })

  psql(`CREATE ROLE ${studioRole} LOGIN NOSUPERUSER NOBYPASSRLS;
    CREATE ROLE ${browserRole} NOLOGIN NOSUPERUSER NOBYPASSRLS;
    CREATE SCHEMA ${schema} AUTHORIZATION ${studioRole};
    GRANT USAGE ON SCHEMA ${schema} TO ${browserRole};
    SET ROLE ${studioRole};
    SET search_path TO ${schema};
    CREATE TABLE "fe_published_decks" (
      id TEXT PRIMARY KEY, slug TEXT NOT NULL UNIQUE, user_id TEXT NOT NULL,
      version INTEGER NOT NULL DEFAULT 1, visibility TEXT NOT NULL DEFAULT 'unlisted',
      passcode_hash TEXT, revoked_at TIMESTAMP(3), qa_enabled BOOLEAN NOT NULL DEFAULT true
    );
    INSERT INTO "fe_published_decks" (id, slug, user_id)
      VALUES ('fixture-id', '${slug}', '${owner}'), ('browser-fixture-id', 'BrowserProbe', '${owner}');`)
  const [applicationRole] = await prisma.$queryRaw`
    SELECT current_user AS "name", rolsuper AS "superuser", rolbypassrls AS "bypass"
    FROM pg_roles WHERE rolname = current_user
  `
  assert.deepEqual(applicationRole, { name: studioRole, superuser: false, bypass: false })

  const fixture = loadFixture()
  const api = fixture.load('app/api/publish/[slug]/companion/route.ts')
  const playback = fixture.load('app/api/avatar/playback/[deckSlug]/[assetKind]/[...assetKey]/route.ts')
  const { generateSlug } = fixture.load('lib/publish/slug.ts')
  const { clearPublishedCompanion, resolvePublishedCompanion } = fixture.load('lib/server/published-companion.ts')
  const { unlockCookieValue } = fixture.load('lib/publish/passcode.ts')
  const readCookies = { get: () => undefined }
  const input = { answerEnabled: true, presentEnabled: false, companionId: 'bob' }
  const get = () => api.GET(new Request(ownerUrl), apiContext)
  function portrait(asset = 'answer-bob.webp', requestedSlug = slug, method = 'GET') {
    return playback[method](new Request(baseUrl + '/api/avatar/playback/' + requestedSlug + '/frame/' + asset, { method }), {
      params: Promise.resolve({ deckSlug: requestedSlug, assetKind: 'frame', assetKey: [asset] }),
    })
  }

  assert.equal((await get()).status, 503)
  await clearPublishedCompanion(prisma, 'fixture-id', true)
  assert.equal(await resolvePublishedCompanion(slug, readCookies, 'answer'), null)
  const missing = await portrait()
  assert.equal(missing.status, 404)
  assert.deepEqual(await missing.json(), { error: 'Not found' })

  psql(`SET ROLE ${studioRole}; SET search_path TO ${schema};\n${tableSql}
    GRANT SELECT, INSERT, UPDATE ON "fe_published_deck_companions" TO ${browserRole};`)
  assert.equal(await resolvePublishedCompanion(slug, readCookies, 'answer'), null)
  const defaults = await get()
  assert.deepEqual(await defaults.json(), { answerEnabled: false, presentEnabled: false, companionId: 'felix' })

  fixture.setViewer('another-fixture-user')
  assert.equal((await get()).status, 404)
  assert.equal((await put(api, input, defaults.headers.get('ETag'))).status, 404)
  fixture.setViewer(owner)
  assert.equal((await put(api, input, defaults.headers.get('ETag'), 'http://other.invalid')).status, 404)
  assert.equal((await put(api, { ...input, companionId: 'unknown' }, defaults.headers.get('ETag'))).status, 400)

  const racing = await Promise.all([
    put(api, input, defaults.headers.get('ETag')),
    put(api, input, defaults.headers.get('ETag')),
  ])
  assert.deepEqual(racing.map((res) => res.status).sort(), [200, 409])
  psql(`SET ROLE ${browserRole}; SET search_path TO ${schema};
    DO $$
    DECLARE changed INTEGER;
    BEGIN
      IF (SELECT count(*) FROM "fe_published_deck_companions") <> 0 THEN
        RAISE EXCEPTION 'browser role can read companion choices';
      END IF;
      BEGIN
        INSERT INTO "fe_published_deck_companions" ("published_deck_id") VALUES ('browser-fixture-id');
        RAISE EXCEPTION 'browser role can insert a companion choice';
      EXCEPTION WHEN insufficient_privilege THEN NULL;
      END;
      UPDATE "fe_published_deck_companions" SET "answer_enabled" = false;
      GET DIAGNOSTICS changed = ROW_COUNT;
      IF changed <> 0 THEN
        RAISE EXCEPTION 'browser role can update a companion choice';
      END IF;
    END; $$;`)
  const authorized = await resolvePublishedCompanion(slug, readCookies, 'answer')
  assert.deepEqual(JSON.parse(JSON.stringify(authorized)), {
    answer: true, present: false, name: 'Bob', voiceId: 'alloy', kind: 'stock',
  })
  const image = await portrait()
  assert.equal(image.status, 302)
  assert.equal(image.headers.get('Location'), '/companions/bob/icon-64.webp')
  assert.equal(image.headers.get('Cache-Control'), 'private, no-store')
  assert.equal((await portrait('answer-felix.webp')).status, 404)
  assert.equal((await portrait('answer-bob.webp', slug.toLowerCase())).status, 404)
  assert.equal((await portrait('answer-bob.webp', slug, 'HEAD')).status, 302)

  const saved = racing.find((res) => res.ok)
  assert.equal((await put(api, { ...input, answerEnabled: false }, saved.headers.get('ETag'))).status, 200)
  assert.equal((await portrait()).status, 404)
  let generatedSlug
  do {
    generatedSlug = generateSlug()
  } while (!/[A-Z]/.test(generatedSlug))
  await prisma.$executeRaw`UPDATE "fe_published_decks" SET slug = ${generatedSlug} WHERE slug = ${slug}`
  const nextContext = { params: Promise.resolve({ slug: generatedSlug }) }
  const nextUrl = baseUrl + '/api/publish/' + generatedSlug + '/companion'
  const nextGet = await api.GET(new Request(nextUrl), nextContext)
  const nextPut = await api.PUT(new Request(nextUrl, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Origin: baseUrl, 'If-Match': nextGet.headers.get('ETag') },
    body: JSON.stringify(input),
  }), nextContext)
  assert.equal(nextPut.status, 200)
  assert.equal((await portrait('answer-bob.webp', generatedSlug)).status, 302)
  assert.equal((await portrait()).status, 404)

  await prisma.$executeRaw`UPDATE "fe_published_decks" SET visibility = 'restricted',
    passcode_hash = 'synthetic-passcode-hash' WHERE slug = ${generatedSlug}`
  assert.equal((await portrait('answer-bob.webp', generatedSlug)).status, 404)
  fixture.setCookie(unlockCookieValue(generatedSlug, 'synthetic-passcode-hash'))
  assert.equal((await portrait('answer-bob.webp', generatedSlug)).status, 302)
  await prisma.$executeRaw`UPDATE "fe_published_decks" SET passcode_hash = 'rotated-fixture-hash' WHERE slug = ${generatedSlug}`
  assert.equal((await portrait('answer-bob.webp', generatedSlug)).status, 404)

  const disabled = loadFixture(false)
  const offApi = disabled.load('app/api/publish/[slug]/companion/route.ts')
  assert.equal((await offApi.GET(new Request(nextUrl), nextContext)).status, 404)
  assert.equal(await disabled.load('lib/server/published-companion.ts').resolvePublishedCompanion(
    generatedSlug, readCookies, 'answer',
  ), null)

  await clearPublishedCompanion(prisma, 'fixture-id', true)
  assert.equal((await prisma.$queryRaw`SELECT count(*) AS count FROM "fe_published_deck_companions"`)[0].count, 1n)
  fixture.setCookie(unlockCookieValue(generatedSlug, 'rotated-fixture-hash'))
  assert.equal((await portrait('answer-bob.webp', generatedSlug)).status, 302)
  await prisma.$executeRaw`UPDATE "fe_published_decks" SET revoked_at = CURRENT_TIMESTAMP WHERE slug = ${generatedSlug}`
  assert.equal((await portrait('answer-bob.webp', generatedSlug)).status, 404)
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`UPDATE "fe_published_decks" SET revoked_at = NULL WHERE slug = ${generatedSlug}`
    await clearPublishedCompanion(tx, 'fixture-id', false)
  })
  const revived = await api.GET(new Request(nextUrl), nextContext)
  assert.deepEqual(await revived.json(), { answerEnabled: false, presentEnabled: false, companionId: 'felix' })
  const chosenAgain = await api.PUT(new Request(nextUrl, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Origin: baseUrl, 'If-Match': revived.headers.get('ETag') },
    body: JSON.stringify(input),
  }), nextContext)
  assert.equal(chosenAgain.status, 200)
  assert.equal((await prisma.$queryRaw`SELECT count(*) AS count FROM "fe_published_deck_companions"`)[0].count, 1n)
  await prisma.$executeRaw`DELETE FROM "fe_published_decks" WHERE slug = ${generatedSlug}`
  assert.equal((await prisma.$queryRaw`SELECT count(*) AS count FROM "fe_published_deck_companions"`)[0].count, 0n)
  console.log('PASS isolated Postgres companion settings, mixed-case playback, denied access, races, opt-out and cascade')
} finally {
  await Promise.all([prisma.$disconnect(), admin.$disconnect()])
}
