import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFile } from 'node:fs/promises'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { castEntries } from '../F3/stage.mjs'

const studio = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
const workspace = process.env.AV_WORKSPACE_ROOT
const output = process.env.AV_OUTPUT_ROOT
assert.ok(workspace && isAbsolute(workspace) && output && isAbsolute(output))
const proof = join(output, 'F2')
const requiresTool = createRequire(join(studio, '../tools/package.json'))
const requiresStudio = createRequire(join(studio, 'package.json'))
const { build } = requiresTool('esbuild')
const { chromium } = requiresTool('playwright')
const postcss = requiresStudio('postcss')
const tailwind = requiresStudio('tailwindcss')
const profileCSS = (await postcss(tailwind({
  content: [join(studio, 'scripts/avatar/F2/profile-fixture.tsx'), join(studio, 'components/settings/profile-companions-section.tsx')],
  theme: {
    extend: {
      colors: { background: '#f7f8fa', card: '#ffffff', border: '#d9dfe8', foreground: '#172033', muted: { DEFAULT: '#edf0f5', foreground: '#4c5870' } },
    },
  },
})).process('@tailwind base;\n@tailwind utilities;', { from: undefined })).css
const revision = '1'.repeat(64)
const bundle = await build({
  absWorkingDir: studio,
  entryPoints: ['scripts/avatar/F2/profile-fixture.tsx'],
  entryNames: 'profile',
  bundle: true,
  jsx: 'automatic',
  loader: { '.module.css': 'local-css' },
  define: {
    'process.env': '{}',
    'process.env.NODE_ENV': '"production"',
    'process.env.NEXT_PUBLIC_STUDIO_V4_SHELL': '"true"',
    'process.env.NEXT_PUBLIC_STUDIO_VOICE_CALL': '"true"',
    'process.env.NEXT_PUBLIC_STUDIO_PROFILE_COMPANIONS_ENABLED': '"true"',
    'process.env.NEXT_PUBLIC_STUDIO_AVATAR_CAST_ENABLED': '"true"',
    'process.env.NEXT_PUBLIC_STUDIO_AVATAR_CAST_REVISION': JSON.stringify(revision),
  },
  plugins: [{
    name: 'profile-session-fixture',
    setup(build) {
      build.onResolve({ filter: /^@\/hooks\/use-auth$/ }, () => ({ path: 'auth', namespace: 'fixture' }))
      build.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({
        contents: "export function useAuth() { return { isLoading: false, isAuthenticated: !location.search.includes('signed-out'), user: { id: 'fixture-a' } } }",
      }))
    },
  }],
  outdir: proof,
  write: false,
})

const origin = 'http://127.0.0.1:4612'
const portraits = new Map()
for (const id of ['bob', 'tao', 'maya']) {
  portraits.set(id, await readFile(join(output, 'C1/packs', id, 'portrait-256.webp')))
}
portraits.set('felix', await readFile(join(studio, 'public/companions/felix/portrait-512.webp')))
for (const { id } of castEntries()) {
  if (portraits.has(id)) continue
  portraits.set(id, await readFile(join(output, 'C3', 'packs', id, 'portrait-256.webp')))
}
const fallback = '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><circle cx="50" cy="49" r="31" fill="#bac3d4"/></svg>'
const stagedCast = { schema: 1, revision, entries: castEntries() }
const goldDir = join(workspace, 'streams/factory-v2/ux/avatar-gold')
const goldProfile = await readFile(join(goldDir, 'avatar-gold.html'), 'utf8')
const architecture = await readFile(join(workspace, 'streams/avatar-arch/REVIEW.html'), 'utf8')
const profileSection = goldProfile.match(/<section class="item" id="av-g5">[\s\S]*?<\/section>/)?.[0]
const profileSymbols = goldProfile.match(/<svg width="0" height="0"[\s\S]*?<\/defs>\s*<\/svg>/)?.[0]
const pickerSection = architecture.match(/<section id="G1">[\s\S]*?<\/section>/)?.[0]
assert.ok(profileSection && profileSymbols && pickerSection)
const firstStyle = html => html.match(/<style>[\s\S]*?<\/style>/)?.[0] ?? ''
const sources = {
  'profile': firstStyle(goldProfile) + profileSymbols + profileSection,
  'picker': firstStyle(architecture) + '<main>' + pickerSection + '</main>',
}
const executablePath = process.env.AV_CHROMIUM_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const browser = await chromium.launch({
  executablePath,
  args: ['--disable-background-networking', '--disable-sync', '--no-first-run', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
})
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' })
let primary = 'felix'
let reads = 0
let writes = 0
let egress = 0
const page = await context.newPage()
try {
  await context.route('**/*', async route => {
    const url = new URL(route.request().url())
    if (url.origin !== origin) {
      egress++
      await route.abort()
      return
    }
    if (url.pathname === '/') {
      await route.fulfill({ contentType: 'text/html', body: '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/profile.css"><div id="root"></div><script src="/profile.js"></script>' })
    } else if (url.pathname === '/profile.js' || url.pathname === '/profile.css') {
      const body = bundle.outputFiles.find(file => file.path.endsWith(url.pathname))?.text
      assert.ok(body)
      const css = url.pathname.endsWith('.css')
      await route.fulfill({ contentType: css ? 'text/css' : 'text/javascript', body: css ? profileCSS + body : body })
    } else if (url.pathname === '/api/avatar/cast/status') {
      await route.fulfill({ json: { service: false } })
    } else if (url.pathname.endsWith('/catalog.json')) {
      await route.fulfill({ json: stagedCast })
    } else if (url.pathname === '/api/avatar/companions') {
      if (route.request().method() === 'PATCH') {
        writes++
        primary = route.request().postDataJSON().primary_companion_id
      } else reads++
      await route.fulfill({ json: { companions: [], primary_companion_id: primary } })
    } else if (url.pathname.endsWith('.webp')) {
      const id = url.pathname.split('/').at(-2)
      const body = portraits.get(id)
      await route.fulfill({ contentType: body ? 'image/webp' : 'image/svg+xml', body: body ?? fallback })
    } else {
      await route.fulfill({ status: 404, body: '' })
    }
  })
  await page.goto(origin)
  await page.getByRole('heading', { name: 'Tao', exact: true }).waitFor({ timeout: 8000 })
  const primaryCard = page.locator('[data-companion-primary=true]')
  assert.equal(await primaryCard.count(), 1)
  await page.locator('[data-companion-card=tao]').getByRole('button', { name: 'Make primary' }).click()
  await primaryCard.getByRole('heading', { name: 'Tao', exact: true }).waitFor()
  assert.equal(writes, 1)
  await page.reload()
  await primaryCard.getByRole('heading', { name: 'Tao', exact: true }).waitFor()
  const displayed = page.locator('[data-profile-companions-grid] article')
  assert.equal(await displayed.first().getAttribute('data-companion-card'), 'tao')
  assert.equal(await displayed.count(), 20)
  assert.equal(await page.getByRole('button', { name: 'Make primary' }).count(), 24)
  await page.screenshot({ path: join(proof, 'profile-1440.png') })
  await page.getByRole('button', { name: 'Find a presenter' }).click()
  await page.getByRole('dialog', { name: 'Presenter' }).screenshot({ path: join(proof, 'picker-stock-fixture.png') })
  await page.keyboard.press('Escape')
  await page.goto(origin + '/?signed-out')
  await page.getByRole('heading', { name: 'Tao', exact: true }).waitFor()
  assert.equal(await page.locator('[data-companion-kind=private]').count(), 0)
  assert.equal(await primaryCard.getByRole('heading', { name: 'Felix' }).count(), 1)
  assert.equal(reads, 2)

  for (const surface of ['picker', 'profile']) {
    const reference = await context.newPage()
    const source = sources[surface].replace(/<img[^>]*>/gi, '')
    await reference.setContent('<!doctype html>' + source)
    const shot = await reference.locator(surface === 'profile' ? '#av-g5 .scaler' : '#G1').screenshot()
    await reference.close()
    const candidate = await readFile(join(proof, surface === 'picker' ? 'picker-stock-fixture.png' : 'profile-1440.png'))
    await page.setContent(
      '<!doctype html><style>body{margin:0;padding:24px;background:#f3f6f4;font:16px system-ui;color:#253a37}.pair{display:grid;grid-template-columns:1fr 1fr;gap:20px}figure{margin:0}figcaption{font-weight:650;margin-bottom:10px}img{width:100%;border:1px solid #cad4cf;background:white}</style>' +
      '<div class="pair"><figure><figcaption>Left · ' + (surface === 'profile' ? 'Avatar gold AV-G5' : 'Architecture A03 picker') +
      '</figcaption><img src="data:image/png;base64,' + shot.toString('base64') + '"></figure>' +
      '<figure><figcaption>Right · Studio offline ' + surface + ' fixture</figcaption><img src="data:image/png;base64,' +
      candidate.toString('base64') + '"><p>' + portraits.size +
      ' available stock portraits. Grey circles mark stock art pending in this fixture.</p></figure></div>',
    )
    await page.screenshot({ path: join(proof, surface + '-gold-pair.png'), fullPage: true })
  }
  assert.equal(egress, 0)
  console.log('F2 profile: 20 stock, exactly one primary, primary persists across reload, signed-out reads 0, egress 0. Gold pairs captured.')
} finally {
  await browser.close()
}
