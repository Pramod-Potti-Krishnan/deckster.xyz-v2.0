"use client"

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Lock, Play, Search, Square, Star, X } from 'lucide-react'
import { assetRoot, type Entry } from '@/lib/avatar-cast'
import { parseMyCompanions, type MyCompanion } from '@/lib/studio-my-companions'
import { initialsFor } from '@/lib/studio-voice-call-ui'
import styles from './avatar-picker.module.css'

type PickerGroup = Entry['group'] | 'mine'

const groups: readonly { key: PickerGroup; label: string }[] = [
  { key: 'mine', label: 'My companions' },
  { key: 'birds', label: 'Birds' },
  { key: 'animals', label: 'Animals' },
  { key: 'people', label: 'People' },
]

interface PickerRow {
  id: string
  name: string
  group: PickerGroup
  portrait: string
}

export interface AvatarPickerProps {
  entries: readonly Entry[]
  mine: readonly MyCompanion[]
  selected: string
  primary: string
  onSelect: (id: string) => void
  onPrimary?: (id: string) => void
  onClose: () => void
  revision?: string | null
  service?: boolean
  loading?: boolean
  status?: string
  embedded?: boolean
}

export type PresenterPicker = Pick<
  AvatarPickerProps, 'entries' | 'mine' | 'primary' | 'revision' | 'service' | 'loading' | 'status' | 'onSelect'
>

function PickerPortrait({ row }: { row: PickerRow }) {
  const [failed, setFailed] = useState<string | null>(null)
  return (
    <span className={styles.portrait} aria-hidden="true">
      {row.portrait && failed !== row.portrait
        ? <img src={row.portrait} alt="" loading="lazy" decoding="async" draggable={false} onError={() => setFailed(row.portrait)} />
        : initialsFor(row.name)}
    </span>
  )
}

export function AvatarPicker({
  entries, mine, selected, primary, onSelect, onPrimary, onClose,
  revision, service = false, loading = false, status, embedded = false,
}: AvatarPickerProps) {
  const id = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const optionRefs = useRef(new Map<string, HTMLDivElement>())
  const [query, setQuery] = useState('')
  const [cursor, setCursor] = useState<string | null>(null)
  const [previewing, setPreviewing] = useState<string | null>(null)

  const rows = useMemo(() => {
    const owned = parseMyCompanions({ companions: mine })
    const result: PickerRow[] = owned.map(entry => ({
      id: entry.id,
      name: entry.displayName,
      group: 'mine',
      portrait: entry.packBaseUrl + '/portrait-512.webp',
    }))
    const seen = new Set(result.map(entry => entry.id))
    for (const entry of entries) {
      if (seen.has(entry.id)) continue
      const root = assetRoot(entry.id, revision, service)
      if (!root) continue
      seen.add(entry.id)
      result.push({
        id: entry.id,
        name: entry.displayName,
        group: entry.group,
        portrait: root + '/' + (revision ? entry.portrait : 'portrait-512.webp'),
      })
    }
    return result
  }, [entries, mine, revision, service])

  const selectedRow = rows.find(row => row.id === selected)
  const term = query.trim().toLowerCase()
  const matching = rows.filter(row => row.name.toLowerCase().includes(term))
  const sections = groups.map(group => ({ ...group, rows: matching.filter(row => row.group === group.key) }))
    .filter(group => group.rows.length > 0)
  const visible = sections.flatMap(group => group.rows)
  const active = visible.find(row => row.id === cursor) ?? visible.find(row => row.id === selected) ?? visible[0]
  const optionId = (row: PickerRow) => id + '-option-' + row.id

  useEffect(() => {
    const before = document.activeElement
    const panel = dialog.current
    if (panel && typeof panel.showModal === 'function' && !panel.open) panel.showModal()
    search.current?.focus()
    return () => {
      if (panel?.open) panel.close()
      if (before instanceof HTMLElement && before.isConnected) before.focus()
    }
  }, [])

  useEffect(() => {
    if (!previewing) return
    const timeout = window.setTimeout(() => setPreviewing(null), 2200)
    return () => window.clearTimeout(timeout)
  }, [previewing])

  const reveal = (row: PickerRow) => {
    setCursor(row.id)
    optionRefs.current.get(row.id)?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }

  const onListKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!active) return
    const position = visible.indexOf(active)
    switch (event.key) {
      case 'Home': reveal(visible[0]); break
      case 'End': reveal(visible[visible.length - 1]); break
      case 'ArrowLeft':
      case 'ArrowUp': reveal(visible[Math.max(0, position - 1)]); break
      case 'ArrowRight':
      case 'ArrowDown': reveal(visible[Math.min(visible.length - 1, position + 1)]); break
      case 'Enter':
      case ' ': onSelect(active.id); break
      default: return
    }
    event.preventDefault()
    event.stopPropagation()
  }

  const onPickerKey = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== 'Escape') return
    event.preventDefault()
    event.stopPropagation()
    onClose()
  }

  const body = (
    <>
      <header className={styles.header}>
        <div className={styles.headingGroup}>
          <h2 id={id + '-title'}>Presenter</h2>
          {selectedRow ? (
            <div className={styles.current} data-previewing={previewing === selected ? 'true' : undefined}>
              <PickerPortrait row={selectedRow} key={selectedRow.id} />
              <span>{selectedRow.name}<small>Current presenter</small></span>
            </div>
          ) : null}
        </div>
        <div className={styles.actions}>
          {selectedRow ? (
            <button
              type="button"
              className={styles.action}
              aria-pressed={previewing === selected}
              onClick={() => setPreviewing(previewing === selected ? null : selected)}
            >
              {previewing === selected ? <Square size={15} aria-hidden="true" /> : <Play size={15} aria-hidden="true" />}
              {previewing === selected ? 'Stop preview' : 'Preview'}
            </button>
          ) : null}
          {!embedded && (
            <button className={styles.close} type="button" aria-label="Close presenter picker" onClick={onClose}>
              <X size={19} aria-hidden="true" />
            </button>
          )}
        </div>
      </header>
      <label className={styles.search}>
        <Search size={17} aria-hidden="true" />
        <input
          ref={search}
          type="search"
          placeholder="Search presenters"
          aria-label="Search presenters"
          value={query}
          onChange={event => { setQuery(event.currentTarget.value); setCursor(null) }}
          onKeyDown={event => {
            if (event.key !== 'ArrowDown' || !active) return
            event.preventDefault()
            list.current?.focus()
            reveal(active)
          }}
        />
      </label>
      <div className={styles.status} role="status" aria-live="polite">
        {status || (loading ? 'Loading presenters…' : visible.length === 0 ? 'No presenters found.' : '')}
      </div>
      <div
        className={styles.list}
        ref={list}
        tabIndex={visible.length ? 0 : -1}
        role="listbox"
        aria-labelledby={id + '-title'}
        aria-activedescendant={active ? optionId(active) : undefined}
        aria-busy={loading}
        onKeyDown={onListKey}
      >
        {sections.map(group => (
          <div className={styles.group} key={group.key} role="group" aria-labelledby={id + '-' + group.key}>
            <div id={id + '-' + group.key} className={styles.label}>{group.label}</div>
            <div className={styles.grid} role="presentation">
              {group.rows.map(row => (
                <div
                  id={optionId(row)}
                  key={row.id}
                  className={styles.option}
                  ref={element => {
                    if (element) optionRefs.current.set(row.id, element)
                    else optionRefs.current.delete(row.id)
                  }}
                  role="option"
                  aria-selected={row.id === selected}
                  data-cursor={active?.id === row.id ? 'true' : undefined}
                  onClick={() => {
                    list.current?.focus({ preventScroll: true })
                    setCursor(row.id)
                    onSelect(row.id)
                  }}
                >
                  <PickerPortrait row={row} />
                  <span className={styles.optionCopy}>
                    <span className={styles.name}>{row.name}</span>
                    <span className={styles.tags}>
                      {row.group === 'mine' && <Lock size={12} aria-label="Private" />}
                      {row.id === selected && <span>Current</span>}
                      {row.id === primary && <span><Star size={12} fill="currentColor" aria-hidden="true" /> Primary</span>}
                    </span>
                  </span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      {onPrimary && selectedRow && primary !== selected && (
        <footer className={styles.footer}>
          <button type="button" className={styles.action} onClick={() => onPrimary(selected)}>Make primary</button>
        </footer>
      )}
    </>
  )

  if (embedded) return <section className={styles.picker} aria-labelledby={id + '-title'} onKeyDown={onPickerKey}>{body}</section>
  return (
    <dialog ref={dialog} className={styles.dialog} aria-labelledby={id + '-title'} onCancel={event => { event.preventDefault(); onClose() }} onKeyDown={onPickerKey}>
      <section className={styles.picker}>{body}</section>
    </dialog>
  )
}
