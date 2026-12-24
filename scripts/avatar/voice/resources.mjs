import { execFileSync } from 'node:child_process'
import { statfsSync } from 'node:fs'

export function guard() {
  const disk = statfsSync('.')
  if (disk.bavail * disk.bsize < 8 * 2 ** 30) throw new Error('disk floor')
  if (process.platform !== 'darwin') return
  if (process.env.VOICE_MINI_SOURCE_ONLY === 'true' || process.env.VOICE_MINI_LICENSED_STDIN === 'true') {
    const pressure = execFileSync('/usr/bin/memory_pressure', ['-Q'], { encoding: 'utf8' })
    const current = pressure.match(/free percentage:\s*(\d+)%/i)
    if (!current || Number(current[1]) < 25) throw new Error('memory floor')
    return
  }
  const usage = execFileSync('/usr/sbin/sysctl', ['-n','vm.swapusage'], { encoding: 'utf8' })
  const free = usage.match(/free\s*=\s*([\d.]+)M/)
  if (!free || Number(free[1]) < 1024) throw new Error('swap floor')
}
