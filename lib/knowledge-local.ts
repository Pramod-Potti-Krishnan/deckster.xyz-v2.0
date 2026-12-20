// "This computer" for Knowledge (WP-8, KN-21), behind NEXT_PUBLIC_STUDIO_KNOWLEDGE_SEARCH (lib/studio-knowledge-search.ts). One folder the person chose with showDirectoryPicker (Chrome and Edge);
// its handle is kept in this browser's IndexedDB. When a brief is sent, this reads the folder IN THE BROWSER, ranks the files on the brief's words (file names first, then their text) and returns the
// top three as `local_docs` (at most 40,000 characters each) for the build message. Nothing is uploaded to storage, nothing is written back, nothing is logged, and every failure reads as
// "no folder" so the message goes as it does today.
// File types read here: txt, md, csv, and docx (a small zip and XML reader below: the frontend has no docx parser). PDF is NOT read: pdf.js is not a dependency of this app.
import { MAX_LOCAL_CHARS, MAX_LOCAL_DOCS, noteKnowledgeLocalSent, type LocalDoc } from '@/lib/studio-knowledge-search'

const DB_NAME = 'deckster-knowledge-local'
const STORE = 'kv'
const KEY = 'folder'
export const LOCAL_EXTENSIONS = ['txt', 'md', 'csv', 'docx'] as const
const MAX_FILES = 400 // files looked at in the folder (names only)
const MAX_DEPTH = 4
const MAX_CANDIDATES = 20 // files whose text is read
const MAX_TEXT_BYTES = 2 * 1024 * 1024
const MAX_DOCX_BYTES = 8 * 1024 * 1024
const BUDGET_MS = 4000 // the whole look at the folder; past it the message goes without

// ---------------------------------------------------------------------------------------------------------------- the words

const STOP = new Set(('a an and are as at be but by for from has have how i in into is it its me my of on or our so than that the their then there these this to up us was we what when which who will with you your ' +
  'about after all also any can could deck decks do does each few get give how into just like make more most need needs new not now one only other out over per please show slide slides some such take them they too use used want would').split(' '))

/** The words of a brief worth ranking on: lower case, 3 or more characters, no filler, no repeats, at most 24. */
export function briefWords(text: string): string[] {
  const out: string[] = []
  for (const w of String(text || '').toLowerCase().split(/[^\p{L}\p{N}]+/u)) {
    if (w.length >= 3 && !STOP.has(w) && !out.includes(w)) out.push(w)
    if (out.length >= 24) break
  }
  return out
}

/** How well a file fits the words: names count most, then which words its text holds, then how often. 0 = not a match. */
export function scoreFile(words: string[], name: string, text: string): number {
  const n = name.toLowerCase(), t = text.toLowerCase()
  let nameHits = 0, textHits = 0, count = 0
  for (const w of words) {
    if (n.includes(w)) nameHits++
    let at = t.indexOf(w), c = 0
    while (at !== -1 && c < 10) { c++; at = t.indexOf(w, at + w.length) }
    if (c) { textHits++; count += c }
  }
  return nameHits * 3 + textHits * 2 + Math.min(count, 30) * 0.1
}

/** The best files for the words, best first (ties: newest first). Files with no match are left out. */
export function rankLocalDocs(words: string[], files: { name: string; modified_at: string; text: string }[]): LocalDoc[] {
  return files
    .map(f => ({ f, score: scoreFile(words, f.name, f.text) }))
    .filter(x => x.score > 0)
    .sort((a, b) => b.score - a.score || (a.f.modified_at < b.f.modified_at ? 1 : a.f.modified_at > b.f.modified_at ? -1 : 0))
    .slice(0, MAX_LOCAL_DOCS)
    .map(({ f }) => ({ name: f.name.slice(0, 300), modified_at: f.modified_at.slice(0, 64), text: f.text.slice(0, MAX_LOCAL_CHARS) }))
}

// ---------------------------------------------------------------------------------------------------------------- docx (zip + XML, no dependency)

async function inflateRaw(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes as unknown as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

/** The text of a .docx: its word/document.xml, paragraphs on their own lines. Throws when the file is not a readable docx. */
export async function docxText(buffer: ArrayBuffer): Promise<string> {
  const bytes = new Uint8Array(buffer), view = new DataView(buffer)
  let eocd = -1
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 65535); i--) if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break }
  if (eocd < 0) throw new Error('not a zip')
  const entries = view.getUint16(eocd + 10, true)
  let p = view.getUint32(eocd + 16, true)
  for (let e = 0; e < entries && p + 46 <= bytes.length; e++) {
    if (view.getUint32(p, true) !== 0x02014b50) break
    const method = view.getUint16(p + 10, true), size = view.getUint32(p + 20, true)
    const nameLen = view.getUint16(p + 28, true), extraLen = view.getUint16(p + 30, true), commentLen = view.getUint16(p + 32, true), local = view.getUint32(p + 42, true)
    const name = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nameLen))
    if (name === 'word/document.xml') {
      if (view.getUint32(local, true) !== 0x04034b50) throw new Error('bad zip entry')
      const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true)
      const raw = bytes.subarray(start, start + size)
      const xml = new TextDecoder().decode(method === 0 ? raw : await inflateRaw(raw))
      return xml.replace(/<w:tab\s*\/>/g, '\t').replace(/<\/w:p>/g, '\n').replace(/<w:br\s*\/>/g, '\n').replace(/<[^>]+>/g, '')
        .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&').replace(/\n{3,}/g, '\n\n').trim()
    }
    p += 46 + nameLen + extraLen + commentLen
  }
  throw new Error('no document.xml')
}

// ---------------------------------------------------------------------------------------------------------------- the folder (IndexedDB)

/* eslint-disable @typescript-eslint/no-explicit-any */
interface Stored { handle: any; name: string; paused: boolean }

export const localFolderSupported = (): boolean => typeof window !== 'undefined' && typeof (window as any).showDirectoryPicker === 'function' && typeof indexedDB !== 'undefined'

function idb<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(DB_NAME, 1)
    open.onupgradeneeded = () => { open.result.createObjectStore(STORE) }
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      const tx = db.transaction(STORE, mode)
      const req = run(tx.objectStore(STORE))
      tx.oncomplete = () => { db.close(); resolve(req.result) }
      tx.onerror = tx.onabort = () => { db.close(); reject(tx.error) }
    }
  })
}
const read = (): Promise<Stored | null> => idb<Stored | undefined>('readonly', s => s.get(KEY)).then(v => v ?? null)

/** The folder the person chose, or null (none chosen, not supported, or the browser refused). Never throws. */
export async function getLocalFolder(): Promise<{ name: string; paused: boolean } | null> {
  if (!localFolderSupported()) return null
  try { const s = await read(); return s ? { name: s.name, paused: s.paused } : null } catch { return null }
}

/** Ask the browser for one folder (it shows its own picker) and keep the handle here. null when the person cancels or the browser cannot. */
export async function chooseLocalFolder(): Promise<{ name: string } | null> {
  if (!localFolderSupported()) return null
  try {
    const handle = await (window as any).showDirectoryPicker({ mode: 'read' })
    await idb('readwrite', s => s.put({ handle, name: String(handle.name || 'Folder'), paused: false } satisfies Stored, KEY))
    return { name: String(handle.name || 'Folder') }
  } catch { return null }
}

export async function setLocalFolderPaused(paused: boolean): Promise<void> {
  if (!localFolderSupported()) return
  try { const s = await read(); if (s) await idb('readwrite', st => st.put({ ...s, paused }, KEY)) } catch { /* nothing to change */ }
}

/** Forget the folder (the handle only; nothing in the folder is touched). */
export async function forgetLocalFolder(): Promise<void> {
  if (!localFolderSupported()) return
  try { await idb('readwrite', s => s.delete(KEY)) } catch { /* nothing to forget */ }
}

// ---------------------------------------------------------------------------------------------------------------- reading the folder

interface Candidate { name: string; handle: any; modified: number; size: number }

async function walk(dir: any, depth: number, out: Candidate[], deadline: number): Promise<void> {
  for await (const entry of dir.values()) {
    if (out.length >= MAX_FILES || Date.now() > deadline) return
    if (entry.name.startsWith('.')) continue
    if (entry.kind === 'directory') { if (depth < MAX_DEPTH) { try { await walk(entry, depth + 1, out, deadline) } catch { /* a folder the browser will not list is skipped */ } } continue }
    const ext = entry.name.includes('.') ? entry.name.split('.').pop()!.toLowerCase() : ''
    if (!(LOCAL_EXTENSIONS as readonly string[]).includes(ext)) continue
    try {
      const file = await entry.getFile()
      if (file.size > (ext === 'docx' ? MAX_DOCX_BYTES : MAX_TEXT_BYTES)) continue
      out.push({ name: entry.name, handle: entry, modified: file.lastModified, size: file.size })
    } catch { /* a file the browser will not open is skipped */ }
  }
}

async function textOf(c: Candidate): Promise<string> {
  const file = await c.handle.getFile()
  return c.name.toLowerCase().endsWith('.docx') ? docxText(await file.arrayBuffer()) : String(await file.text())
}

/** The top files of a folder (a directory handle) for the brief: names first, then the text of the best twenty, ranked. [] = no match. Reads only; throws never past a file. */
export async function readFolder(handle: any, brief: string, budgetMs: number = BUDGET_MS): Promise<LocalDoc[]> {
  const words = briefWords(brief)
  if (!words.length) return [] // nothing to rank on: no file is sent
  const deadline = Date.now() + budgetMs
  const files: Candidate[] = []
  await walk(handle, 0, files, deadline)
  const byName = files.map(c => ({ c, s: scoreFile(words, c.name, '') })).sort((a, b) => b.s - a.s || b.c.modified - a.c.modified).slice(0, MAX_CANDIDATES)
  const texts: { name: string; modified_at: string; text: string }[] = []
  for (const { c } of byName) {
    if (Date.now() > deadline) break
    try { texts.push({ name: c.name, modified_at: new Date(c.modified).toISOString(), text: await textOf(c) }) } catch { /* an unreadable file is skipped */ }
  }
  return rankLocalDocs(words, texts)
}

/** The top files of the chosen folder for this brief, or null when there is no usable folder (none, paused, not allowed, not supported). [] = a folder with no match. */
export async function topLocalDocs(brief: string): Promise<LocalDoc[] | null> {
  if (!localFolderSupported()) return null
  const stored = await read()
  if (!stored || stored.paused || !stored.handle) return null
  const opts = { mode: 'read' }
  if ((await stored.handle.queryPermission?.(opts)) !== 'granted' && (await stored.handle.requestPermission?.(opts)) !== 'granted') return null
  return readFolder(stored.handle, brief)
}

// ---------------------------------------------------------------------------------------------------------------- the send

const briefs = new Map<string, string>()
function rememberBrief(sessionId: string, text: string): string {
  const next = `${briefs.get(sessionId) ?? ''} ${text}`.trim().slice(-2000)
  briefs.delete(sessionId); briefs.set(sessionId, next)
  while (briefs.size > 64) briefs.delete(briefs.keys().next().value as string)
  return next
}

/**
 * The hook's one await before a typed message goes out: adds `localDocs` (the folder's top files for the brief so far) to its options. An action's send (a button) and any failure,
 * a missing folder or a slow one return the options untouched, so the message goes exactly as it does today.
 */
export async function withKnowledgeLocalDocs<T extends { actionValue?: string; localDocs?: LocalDoc[] }>(text: string, options: T | undefined, sessionId: string | null | undefined): Promise<T | undefined> {
  if (options?.actionValue || !sessionId || !text.trim()) return options
  try {
    const brief = rememberBrief(sessionId, text)
    let timer: ReturnType<typeof setTimeout> | undefined
    const docs = await Promise.race([topLocalDocs(brief), new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), BUDGET_MS + 500) })])
    clearTimeout(timer)
    noteKnowledgeLocalSent(sessionId, docs !== null)
    return docs === null ? options : { ...(options ?? {}), localDocs: docs } as T
  } catch {
    noteKnowledgeLocalSent(sessionId, false)
    return options
  }
}
