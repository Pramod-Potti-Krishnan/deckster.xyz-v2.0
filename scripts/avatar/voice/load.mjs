import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const root = fileURLToPath(new URL('../../../', import.meta.url))
const cache = new Map()
export function local(file) {
  if (cache.has(file)) return cache.get(file)
  const exports = {}
  cache.set(file, exports)
  const { outputText, diagnostics } = ts.transpileModule(readFileSync(join(root, file), 'utf8'), {
    fileName: file,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    reportDiagnostics: true,
  })
  assert.deepEqual(diagnostics, [])
  function resolve(specifier) {
    assert(specifier.startsWith('@/') || specifier.startsWith('.'))
    const path = specifier.startsWith('@/') ? specifier.slice(2) : join(dirname(file), specifier)
    const target = [path, path + '.ts', join(path, 'index.ts')].find(name => name.endsWith('.ts') && existsSync(join(root, name)))
    assert.ok(target, 'local dependency is missing')
    return local(target)
  }
  const forbidden = () => { throw new Error('external effect') }
  const env = { NEXT_PUBLIC_STUDIO_VOICE_CALL_CC_ENABLED: 'true' }
  Function('exports', 'require', 'process', 'fetch', 'WebSocket', 'navigator', outputText.replaceAll('import.meta.url', '"https://localhost/voice/test.ts"'))(
    exports, resolve, { env }, forbidden, forbidden, undefined,
  )
  return exports
}
