import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import ts from 'typescript'

const root = fileURLToPath(new URL('../../../../', import.meta.url))
const here = 'app/(app)/studio/companions'
const require = createRequire(import.meta.url)

const liveEnv = {
  NEXT_PUBLIC_STUDIO_V4_SHELL: 'true',
  NEXT_PUBLIC_STUDIO_MY_COMPANIONS: 'true',
  NEXT_PUBLIC_STUDIO_AVATAR_SPAWN: 'true',
  NEXT_PUBLIC_STUDIO_AVATAR_SPAWN_LIVE: 'true',
  STUDIO_AVATAR_SPAWN_LIVE_ENABLED: 'true',
  AVATAR_SPAWN_ALLOWED_USERS: '["fixture-owner"]',
}

function fixture(env, userId, client = { id: userId, loading: false }) {
  let sessionReads = 0
  const modules = new Map()
  const stubs = {
    'next-auth': {
      async getServerSession() {
        sessionReads++
        return userId === null ? null : { user: { id: userId } }
      },
    },
    'next/link': { default: ({ href, children }) => React.createElement('a', { href }, children) },
    'next/server': { connection: async () => {} },
    'next/navigation': { notFound() { throw new Error('NEXT_NOT_FOUND') } },
    '@/lib/auth-options': { authOptions: {} },
    '@/hooks/use-auth': { useAuth: () => ({ user: client.id === null ? null : { id: client.id }, isAuthenticated: client.id !== null, isLoading: client.loading }) },
  }

  function load(rel) {
    if (modules.has(rel)) return modules.get(rel).exports
    const file = path.join(root, rel)
    const readImport = spec => {
      if (Object.hasOwn(stubs, spec)) return stubs[spec]
      if (spec.endsWith('.css')) return {}
      if (!spec.startsWith('.') && !spec.startsWith('@/')) return require(spec)
      const imported = spec.startsWith('@/') ? spec.slice(2) : path.relative(root, path.resolve(path.dirname(file), spec))
      for (const ext of ['.ts', '.tsx']) {
        try {
          return load(imported + ext)
        } catch (error) {
          if (error.code !== 'ENOENT' || error.path !== path.join(root, imported + ext)) throw error
        }
      }
      throw new Error('Fixture import unavailable: ' + imported)
    }
    const source = readFileSync(file, 'utf8')
    const module = { exports: {} }
    modules.set(rel, module)
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
      fileName: file,
    })
    new Function('module', 'exports', 'require', 'process', outputText)(module, module.exports, readImport, { env })
    return module.exports
  }

  async function renderList() {
    const Page = load(here + '/page.tsx').default
    const Layout = load(here + '/layout.tsx').default
    return renderToStaticMarkup(await Layout({ children: React.createElement(Page) }))
  }

  async function renderCreate() {
    return renderToStaticMarkup(await load(here + '/create/page.tsx').default())
  }

  async function cachedViews() {
    const Page = load(here + '/page.tsx').default
    const Layout = load(here + '/layout.tsx').default
    const list = await Layout({ children: React.createElement(Page) })
    const form = await load(here + '/create/page.tsx').default()
    return () => [renderToStaticMarkup(list), renderToStaticMarkup(form)]
  }
  return { load, renderList, renderCreate, cachedViews, sessionReads: () => sessionReads }
}

test('creation only uses the server session after all four deployment gates and the one-user configuration pass', async () => {
  for (const flag of [
    'NEXT_PUBLIC_STUDIO_V4_SHELL',
    'NEXT_PUBLIC_STUDIO_AVATAR_SPAWN',
    'NEXT_PUBLIC_STUDIO_AVATAR_SPAWN_LIVE',
    'STUDIO_AVATAR_SPAWN_LIVE_ENABLED',
  ]) {
    for (const value of [undefined, '1', 'TRUE', 'false']) {
      const app = fixture({ ...liveEnv, [flag]: value }, 'fixture-owner')
      assert.equal(await app.load(here + '/creation-access.ts').avatarCreationOwner(), null)
      assert.equal(app.sessionReads(), 0)
    }
  }
  for (const value of [undefined, '[]', '["fixture-owner","other"]', '["fixture-owner"']) {
    const app = fixture({ ...liveEnv, AVATAR_SPAWN_ALLOWED_USERS: value }, 'fixture-owner')
    assert.equal(await app.load(here + '/creation-access.ts').avatarCreationOwner(), null)
    assert.equal(app.sessionReads(), 0)
  }
})

test('owner can reach creation while Step A still renders the companion list', async () => {
  const app = fixture(liveEnv, 'fixture-owner')
  const list = await app.renderList()
  assert.match(list, /data-testid="studio-my-companions-page"/)
  assert.match(list, /href="\/studio\/companions\/create"/)

  const create = await app.renderCreate()
  assert.match(create, /href="\/studio\/companions"/)
  assert.match(create, /data-sas-part="live"/)
  assert.match(create, /data-sas-step="consent"/)
})

test('signed-out and other users see the Step A list without any new creation affordance', async () => {
  for (const userId of [null, 'fixture-other']) {
    const app = fixture(liveEnv, userId)
    const list = await app.renderList()
    assert.match(list, /data-testid="studio-my-companions-page"/)
    assert.doesNotMatch(list, /\/studio\/companions\/create|Create my avatar/)
    await assert.rejects(app.renderCreate(), /NEXT_NOT_FOUND/)
  }
})

test('Step A list, mock-only Studio page, and dark routes retain their previous selections', async () => {
  const stepA = fixture({ ...liveEnv, NEXT_PUBLIC_STUDIO_AVATAR_SPAWN_LIVE: 'false' }, 'fixture-owner')
  const list = await stepA.renderList()
  assert.match(list, /data-testid="studio-my-companions-page"/)
  assert.doesNotMatch(list, /Create my avatar/)
  assert.equal(stepA.sessionReads(), 0)

  const mock = fixture({
    ...liveEnv,
    NEXT_PUBLIC_STUDIO_MY_COMPANIONS: 'false',
    NEXT_PUBLIC_STUDIO_AVATAR_SPAWN_LIVE: 'false',
  }, 'fixture-owner')
  assert.match(await mock.renderList(), /data-sas-part="mock"/)
  await assert.rejects(mock.renderCreate(), /NEXT_NOT_FOUND/)
  assert.equal(mock.sessionReads(), 0)

  await assert.rejects(fixture({}, 'fixture-owner').renderList(), /NEXT_NOT_FOUND/)
  await assert.rejects(fixture({ ...liveEnv, NEXT_PUBLIC_STUDIO_MY_COMPANIONS: 'false' }, 'fixture-other').renderList(), /NEXT_NOT_FOUND/)
})

for (const transition of ['switch', 'loading', 'sign-out']) {
  test('cached creation permission is hidden on ' + transition, async () => {
    const client = { id: 'fixture-owner', loading: false }
    const app = fixture(liveEnv, 'fixture-owner', client)
    const render = await app.cachedViews()
    const [initialList, initialForm] = render()
    assert.ok(initialList.includes('Create my avatar') && initialForm.includes('data-sas-step="consent"'))
    if (transition === 'switch') client.id = 'fixture-other'
    if (transition === 'loading') client.loading = true
    if (transition === 'sign-out') client.id = null
    const [list, form] = render()
    assert.ok(!list.includes('Create my avatar'))
    assert.ok(!form.includes('data-sas-part="live"') && !form.includes('data-sas-step="consent"'))
  })
}
