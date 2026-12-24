import { execFileSync } from 'node:child_process'
import { guard } from './resources.mjs'

// The route doubles run in their own scopes and reset all module state. Never
// launch the three jobs together on the small proof host.
try {
  const report = { schema: 1, boundary: 'offline-synthetic', results: {} }
  for (const command of ['check', 'player', 'browser-player']) {
    guard()
    const stdout = execFileSync(process.execPath, ['--max-old-space-size=160','scripts/avatar/voice/'+command+'.mjs'],
      { encoding: 'utf8',timeout: 30_000,stdio:['ignore','pipe','pipe'] })
    report.results[command] = JSON.parse(stdout)
  }
  guard()
  process.stdout.write(JSON.stringify(report)+'\n')
} catch (error) {
  const where = String(error.stderr ?? '').match(/(check|player|browser-player)\.mjs:(\d+)/u)
  const label = where ? where[1]+':'+where[2] : 'guard or dependency'
  process.stderr.write('Offline voice suite failed at '+label+'\n')
  process.exitCode = 1
}
