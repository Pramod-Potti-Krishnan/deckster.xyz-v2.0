import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const studio = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
const outputRoot = process.env.AV_OUTPUT_ROOT
assert.ok(outputRoot && isAbsolute(outputRoot), 'The required AV_OUTPUT_ROOT must be absolute.')
const output = join(outputRoot, 'F2')
await mkdir(output, { recursive: true })
const require = createRequire(join(studio, '../tools/package.json'))
const { build } = require('esbuild')
const { chromium } = require('playwright')
const bundle = await build({
  absWorkingDir: studio,
  entryPoints: ['scripts/avatar/F2/fixture.tsx'],
  entryNames: 'fixture',
  bundle: true,
  jsx: 'automatic',
  loader: { '.module.css': 'local-css' },
  define: { 'process.env': '{}', 'process.env.NODE_ENV': '"production"' },
  outdir: output,
  write: false,
})
const portrait = await readFile(join(studio, 'public/companions/felix/portrait-512.webp'))
const executablePath = process.env.AV_CHROMIUM_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const browser = await chromium.launch({ executablePath, args: ['--disable-background-networking', '--disable-sync', '--no-first-run', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] })
const origin = 'http://127.0.0.1:4612'
const metrics = []
const outbound = []
try {
  for (const viewport of [{ width: 1440, height: 900 }, { width: 1024, height: 768 }, { width: 390, height: 844 }]) {
    const context = await browser.newContext({ viewport, serviceWorkers: 'block', reducedMotion: 'no-preference' })
    try {
      let requests = 0
      await context.route('**/*', async route => {
        requests++
        const url = new URL(route.request().url())
        if (url.origin !== origin) {
          outbound.push(url.origin)
          await route.abort()
        } else if (url.pathname === '/') {
          await route.fulfill({
            contentType: 'text/html',
            body: '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script src="/fixture.js"></script>',
          })
        } else if (url.pathname === '/fixture.js' || url.pathname === '/fixture.css') {
          const body = bundle.outputFiles.find(file => file.path.endsWith(url.pathname))?.text
          assert.ok(body, 'Missing browser fixture bundle.')
          await route.fulfill({ contentType: url.pathname.endsWith('.js') ? 'text/javascript' : 'text/css', body })
        } else if (/^\/companions\/cast\/[a-f0-9]{64}\/[a-z]+\/portrait-256\.webp$/.test(url.pathname)) {
          await route.fulfill({ contentType: 'image/webp', body: portrait })
        } else if (url.pathname === '/favicon.ico') {
          await route.fulfill({ status: 204, body: '' })
        } else {
          outbound.push('unexpected local request')
          await route.abort()
        }
      })
      const page = await context.newPage()
      const pageError = new Promise((_, reject) => page.once('pageerror', reject))
      await page.goto(origin)
      await Promise.race([pageError, page.getByRole('button', { name: 'Open presenter picker' }).waitFor({ timeout: 5000 })])
      await page.keyboard.press('Tab')
      await page.keyboard.press('Enter')
      const dialog = page.getByRole('dialog', { name: 'Presenter' })
      await dialog.waitFor()
      const list = page.getByRole('listbox')
      const search = page.getByRole('searchbox', { name: 'Search presenters' })
      assert.equal(await search.evaluate(el => el === document.activeElement), true)
      assert.equal(await list.getByRole('option').count(), 20)
      const rect = await dialog.boundingBox()
      assert.ok(rect && rect.x >= 0 && rect.y >= 0)
      assert.ok(rect.x + rect.width <= viewport.width && rect.y + rect.height <= viewport.height)
      assert.equal(await list.evaluate(el => el.scrollWidth <= el.clientWidth), true)
      const columnCount = await list.getByRole('group', { name: 'Birds' }).evaluate(
        el => getComputedStyle(el.querySelector('[role=presentation]')).gridTemplateColumns.split(' ').length,
      )
      assert.equal(columnCount, viewport.width >= 1024 ? 4 : 2)
      assert.equal(await list.getByRole('option', { name: /Felix/ }).getByText('Primary', { exact: true }).count(), 1)
      assert.equal(await list.getByRole('option', { name: /Felix/ }).getByText('Current', { exact: true }).count(), 1)
      await page.waitForLoadState('networkidle')
      const beforePreview = requests
      await dialog.getByRole('button', { name: 'Preview', exact: true }).click()
      await dialog.getByRole('button', { name: 'Stop preview', exact: true }).waitFor()
      assert.equal(requests - beforePreview, 0)
      await dialog.getByRole('button', { name: 'Stop preview', exact: true }).click()
      await search.focus()
      await page.keyboard.press('ArrowDown')
      await page.keyboard.press('Home')
      await page.keyboard.press('Enter')
      await page.getByRole('status', { name: '' }).filter({ hasText: 'Loading presenters' }).waitFor()
      assert.equal(await page.locator('output').textContent(), 'felix')
      await page.keyboard.press('End')
      await page.keyboard.press('Space')
      await list.getByRole('option', { name: /Dottie/ }).getByText('Current', { exact: true }).waitFor()
      await page.waitForTimeout(425)
      assert.equal(await page.locator('output').textContent(), 'dottie')
      await page.keyboard.press('Home')
      await page.keyboard.press('Enter')
      await list.getByRole('option', { name: /Bob/ }).getByText('Current', { exact: true }).waitFor()
      await search.fill('TAO')
      assert.equal(await list.getByRole('option').count(), 1)
      assert.equal(await list.getByRole('option', { name: 'Tao' }).count(), 1)
      await search.fill('unmatched')
      await page.getByText('No presenters found.', { exact: true }).waitFor()
      assert.equal(await list.getByRole('group').count(), 0)
      await search.fill('')
      await dialog.screenshot({ path: join(output, 'picker-' + viewport.width + '.png') })
      await page.keyboard.press('Escape')
      await dialog.waitFor({ state: 'hidden' })
      assert.equal(await page.getByRole('button', { name: 'Open presenter picker' }).evaluate(el => el === document.activeElement), true)
      metrics.push({ ...viewport, columnCount, previewRequests: 0, options: 20 })
    } finally {
      await context.close()
    }
  }
} finally {
  await browser.close()
}
assert.equal(outbound.length, 0)
assert.equal(metrics.length, 3)
console.log(JSON.stringify({ outcome: 'PASS', viewports: metrics, outbound: 0 }))
