import { useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { AvatarPicker } from '@/components/builder/voice-call/avatar-picker'
import { CAST_STOCK_IDS, parseCast } from '@/lib/avatar-cast'

const revision = '1'.repeat(64)
const entries = parseCast({
  schema: 1,
  revision,
  entries: CAST_STOCK_IDS.map((id, index) => ({
    id,
    displayName: id[0].toUpperCase() + id.slice(1),
    group: index < 7 ? 'birds' : index < 12 ? 'animals' : 'people',
    style: 'clay',
    rig: index < 12 ? 'frames' : 'layers',
    motion: 'motion/manifest.json',
    face: index < 12 ? 'motion/face/manifest.json' : 'face/manifest.json',
    portrait: 'portrait-256.webp',
    mask: index < 12 ? 'mouth-map.json' : null,
    clips: index >= 7 && index < 12 ? 62 : 61,
  })),
}, revision)

function Fixture() {
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [selected, setSelected] = useState('felix')
  const epoch = useRef(0)
  function select(id: string) {
    const current = ++epoch.current
    setLoading(true)
    setTimeout(() => {
      if (current !== epoch.current) return
      setSelected(id)
      setLoading(false)
    }, id === 'bob' ? 400 : 35)
  }
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>Open presenter picker</button>
      <output aria-label="Active fixture presenter">{selected}</output>
      {open && (
        <AvatarPicker
          entries={entries}
          mine={[]}
          selected={selected}
          primary="felix"
          onSelect={select}
          onClose={() => setOpen(false)}
          revision={revision}
          loading={loading}
        />
      )}
    </>
  )
}

const root = document.getElementById('root')
if (!root) throw new Error('Missing picker fixture root.')
createRoot(root).render(<Fixture />)
