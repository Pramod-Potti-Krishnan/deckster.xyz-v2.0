// Piece 118 · Accept readable files and include tables in summaries (E09-11).
// Exact-once reverse-hunk strip helper for Studio historical pin comparisons.
// Plain node, zero imports, zero disk I/O, zero Git.

export const PIECE_118_BASE_COMMIT = 'e4938f6b7091a06ad99a1bacec2de95a9f21d956'

const CHAT_V2_MARKER_RE = /(?<![\w-])CHAT-V2(?![\w-])/

export const PIECE_118_HUNKS = {
  'lib/studio-upload-formats.ts': [
    [
      "/** Legacy Office and rich-text formats refused with a save-as prompt when narrow uploads are enabled. */\n" +
      "export const UPLOAD_LEGACY_EXTENSIONS = ['.doc', '.ppt', '.xls', '.rtf'] as const\n" +
      "export const LEGACY_UPLOAD_FORMAT_ERROR = 'Save as DOCX, PPTX, XLSX or PDF first.'\n" +
      "export const UNSUPPORTED_UPLOAD_FORMAT_ERROR = 'Unsupported file type. Upload a supported document (PDF, DOCX, PPTX, XLSX, CSV, TXT, MD) or image (PNG, JPG, GIF, WEBP).'\n",
      '',
      "export const UPLOAD_LEGACY_EXTENSIONS = ['.doc', '.ppt', '.xls', '.rtf'] as const\n",
    ],
    [
      "/** Live literal env reads (exact \"true\", off when missing; Next inlines literal reads on the client). */\n" +
      "export const isUploadFormatsNarrow = (): boolean => typeof process !== 'undefined' && process.env.NEXT_PUBLIC_STUDIO_UPLOAD_FORMATS_NARROW === 'true'\n" +
      "export const isUploadTextFormats = (): boolean => typeof process !== 'undefined' && process.env.NEXT_PUBLIC_STUDIO_UPLOAD_TEXT_FORMATS === 'true'\n\n" +
      "export const STUDIO_UPLOAD_FORMATS_NARROW: boolean = isUploadFormatsNarrow()\n" +
      "export const STUDIO_UPLOAD_TEXT_FORMATS: boolean = isUploadTextFormats()\n",
      "export const STUDIO_UPLOAD_FORMATS_NARROW: boolean = process.env.NEXT_PUBLIC_STUDIO_UPLOAD_FORMATS_NARROW === 'true'\n" +
      "export const STUDIO_UPLOAD_TEXT_FORMATS: boolean = process.env.NEXT_PUBLIC_STUDIO_UPLOAD_TEXT_FORMATS === 'true'\n",
      "export const isUploadFormatsNarrow = (): boolean =>",
    ],
    [
      "\n/** Whether a file name ends in a legacy format (.doc, .ppt, .xls, .rtf) that requires saving in a modern format first. */\n" +
      "export const isLegacyUploadFormat = (name: string): boolean => {\n" +
      "  const trimmed = typeof name === 'string' ? name.trim().toLowerCase() : ''\n" +
      "  return UPLOAD_LEGACY_EXTENSIONS.some(ext => trimmed.endsWith(ext))\n" +
      "}\n\n" +
      "/** User-facing rejection message when a file name is not accepted on the narrowed list, or null when accepted. */\n" +
      "export const uploadFormatRejectionMessage = (name: string, textFormats: boolean = isUploadTextFormats()): string | null => {\n" +
      "  if (acceptsUploadFile(name, textFormats)) return null\n" +
      "  return isLegacyUploadFormat(name) ? LEGACY_UPLOAD_FORMAT_ERROR : UNSUPPORTED_UPLOAD_FORMAT_ERROR\n" +
      "}\n",
      '',
      "export const isLegacyUploadFormat = (name: string): boolean => {\n",
    ],
  ],
  'lib/file-validation.ts': [
    [
      "import {\n" +
      "  acceptsUploadFile,\n" +
      "  isUploadFormatsNarrow,\n" +
      "  isUploadTextFormats,\n" +
      "  LEGACY_UPLOAD_FORMAT_ERROR,\n" +
      "  uploadFormatRejectionMessage,\n" +
      "} from '@/lib/studio-upload-formats'\n\n",
      '',
      "  LEGACY_UPLOAD_FORMAT_ERROR,\n",
    ],
    [
      "  if (isUploadFormatsNarrow()) {\n" +
      "    const textFormats = isUploadTextFormats()\n" +
      "    if (!acceptsUploadFile(file.name, textFormats)) {\n" +
      "      return {\n" +
      "        code: 'INVALID_TYPE',\n" +
      "        message: uploadFormatRejectionMessage(file.name, textFormats) ?? LEGACY_UPLOAD_FORMAT_ERROR,\n" +
      "        fileName: file.name\n" +
      "      }\n" +
      "    }\n" +
      "  }\n\n",
      '',
      "  if (isUploadFormatsNarrow()) {\n",
    ],
  ],
  'components/builder/chat-input.tsx': [
    [
      "import { STUDIO_UPLOAD_ACCEPT, acceptsUploadFile, uploadFormatRejectionMessage, LEGACY_UPLOAD_FORMAT_ERROR } from '@/lib/studio-upload-formats' // STUDIO-UPLOAD-FORMATS\n",
      "import { STUDIO_UPLOAD_ACCEPT, acceptsUploadFile } from '@/lib/studio-upload-formats' // STUDIO-UPLOAD-FORMATS\n",
      "uploadFormatRejectionMessage, LEGACY_UPLOAD_FORMAT_ERROR } from '@/lib/studio-upload-formats'",
    ],
    [
      "  const [dropRefusals, setDropRefusals] = useState<string[]>([])\n" +
      "  const handleDroppedFiles = (files: File[]) => {\n" +
      "    if (files.length === 0) return\n" +
      "    if (studio && STUDIO_UPLOAD_ACCEPT) {\n" +
      "      const usable: File[] = []\n" +
      "      const refusals: string[] = []\n" +
      "      for (const file of files) {\n" +
      "        if (acceptsUploadFile(file.name)) {\n" +
      "          usable.push(file)\n" +
      "        } else {\n" +
      "          const reason = uploadFormatRejectionMessage?.(file.name) ?? LEGACY_UPLOAD_FORMAT_ERROR\n" +
      "          refusals.push(file.name ? `${file.name}: ${reason}` : reason)\n" +
      "        }\n" +
      "      }\n" +
      "      setDropRefusals(refusals)\n" +
      "      if (usable.length === 0) return\n" +
      "      onRequestSession().then(() => {\n" +
      "        onFilesSelected(usable)\n" +
      "      }).catch((error) => {\n" +
      "        console.error('[ChatInput] Session creation failed for drag-and-drop:', error)\n" +
      "      })\n" +
      "      return\n" +
      "    }\n" +
      "    onRequestSession().then(() => {\n" +
      "      onFilesSelected(files)\n" +
      "    }).catch((error) => {\n" +
      "      console.error('[ChatInput] Session creation failed for drag-and-drop:', error)\n" +
      "    })\n" +
      "  }\n" +
      "  const dropRefusalNotice = dropRefusals.length > 0 ? (\n" +
      "    <div data-studio-upload-drop-refusals=\"true\" className=\"mb-2 flex flex-col gap-1\">\n" +
      "      {dropRefusals.map((message, index) => (\n" +
      "        <div\n" +
      "          key={`${index}-${message}`}\n" +
      "          data-studio-v4-type-role=\"upload-status\"\n" +
      "          data-studio-upload-drop-refusal=\"true\"\n" +
      "          role=\"status\"\n" +
      "          aria-live=\"polite\"\n" +
      "          className=\"inline-flex items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-medium text-rose-700 dark:border-rose-800 dark:bg-rose-950/30 dark:text-rose-300\"\n" +
      "        >\n" +
      "          <AlertCircle className=\"h-3 w-3 shrink-0\" />\n" +
      "          <span className=\"min-w-0 flex-1\">{message}</span>\n" +
      "          <button\n" +
      "            type=\"button\"\n" +
      "            aria-label=\"Dismiss upload refusal\"\n" +
      "            onClick={() => setDropRefusals((prev) => prev.filter((_, i) => i !== index))}\n" +
      "            className=\"shrink-0 text-rose-500 hover:text-rose-700 dark:hover:text-rose-200\"\n" +
      "          >\n" +
      "            <X className=\"h-3 w-3\" />\n" +
      "          </button>\n" +
      "        </div>\n" +
      "      ))}\n" +
      "    </div>\n" +
      "  ) : null\n",
      '',
      "const [dropRefusals, setDropRefusals] = useState<string[]>([])",
    ],
    [
      "    const v2Drop = (files: File[]) => { handleDroppedFiles(files) } // CHAT-V2: a drop, as the base's drop handler takes it\n",
      "    const v2Drop = (files: File[]) => { const usable = studio && STUDIO_UPLOAD_ACCEPT ? files.filter(file => acceptsUploadFile(file.name)) : files; if (usable.length > 0) onRequestSession().then(() => onFilesSelected(usable)).catch((error) => console.error('[ChatInput] Session creation failed for drag-and-drop:', error)) } // CHAT-V2: a drop, as the base's drop handler takes it\n",
      "const v2Drop = (files: File[]) => { handleDroppedFiles(",
      { requiresChatV2: true },
    ],
    [
      '{uploadBlockReason ? <div data-studio-v4-type-role="upload-status" role="status" aria-live="polite" className="mb-2 inline-flex items-center gap-2 rounded-full border px-2.5 py-1 text-[11px] font-medium">{pendingUpload ? <Loader2 className="h-3 w-3 animate-spin" /> : <AlertCircle className="h-3 w-3" />}{uploadBlockReason}</div> : null}{dropRefusalNotice}{StudioKnowledgeSearch ? <StudioKnowledgeSearch /> : null}',
      '{uploadBlockReason ? <div data-studio-v4-type-role="upload-status" role="status" aria-live="polite" className="mb-2 inline-flex items-center gap-2 rounded-full border px-2.5 py-1 text-[11px] font-medium">{pendingUpload ? <Loader2 className="h-3 w-3 animate-spin" /> : <AlertCircle className="h-3 w-3" />}{uploadBlockReason}</div> : null}{StudioKnowledgeSearch ? <StudioKnowledgeSearch /> : null}',
      '}{dropRefusalNotice}{StudioKnowledgeSearch',
      { requiresChatV2: true },
    ],
    [
      "          handleDroppedFiles(files) // STUDIO-UPLOAD-FORMATS: with the narrow flag on, rejected dropped files show their refusal notice before requesting a session; usable files continue in order; if none remain, no session is requested; off, every dropped file goes on as before\n",
      "          if (studio && STUDIO_UPLOAD_ACCEPT) files.splice(0, files.length, ...files.filter(file => acceptsUploadFile(file.name))) // STUDIO-UPLOAD-FORMATS: with the narrow flag on, a dropped file that is not on the picker's list is left out (nothing is said; when none is left, nothing happens); off, every dropped file goes on as before\n" +
      "          if (files.length > 0) {\n" +
      "            onRequestSession().then(() => {\n" +
      "              onFilesSelected(files)\n" +
      "            }).catch((error) => {\n" +
      "              console.error('[ChatInput] Session creation failed for drag-and-drop:', error)\n" +
      "            })\n" +
      "          }\n",
      "handleDroppedFiles(files) // STUDIO-UPLOAD-FORMATS:",
    ],
    [
      "      {dropRefusalNotice}\n\n",
      '',
      "      {dropRefusalNotice}\n",
    ],
  ],
  'app/api/researcher/upload/[step]/route.ts': [
    [
      "import {\n" +
      "  isUploadFormatsNarrow,\n" +
      "  isUploadTextFormats,\n" +
      "  uploadFormatRejectionMessage,\n" +
      "} from '@/lib/studio-upload-formats'\n",
      '',
      "  uploadFormatRejectionMessage,\n",
    ],
    [
      "\nfunction uploadAdmissionFormatRejection(\n" +
      "  researcherPath: string,\n" +
      "  body: Record<string, unknown>,\n" +
      "): string | null {\n" +
      "  if (!isUploadFormatsNarrow()) return null\n" +
      "  const textFormats = isUploadTextFormats()\n" +
      "  if (researcherPath === 'files/storage-upload-url') {\n" +
      "    const filename = typeof body.filename === 'string' ? body.filename : ''\n" +
      "    return uploadFormatRejectionMessage(filename, textFormats)\n" +
      "  }\n" +
      "  if (researcherPath === 'files/process-uploaded') {\n" +
      "    const primary =\n" +
      "      typeof body.original_filename === 'string' && body.original_filename.trim() !== ''\n" +
      "        ? body.original_filename\n" +
      "        : typeof body.display_name === 'string' && body.display_name.trim() !== ''\n" +
      "          ? body.display_name\n" +
      "          : typeof body.storage_path === 'string'\n" +
      "            ? body.storage_path\n" +
      "            : ''\n" +
      "    const primaryRejection = uploadFormatRejectionMessage(primary, textFormats)\n" +
      "    if (primaryRejection) return primaryRejection\n" +
      "    if (typeof body.storage_path === 'string' && body.storage_path.trim() !== '') {\n" +
      "      const pathRejection = uploadFormatRejectionMessage(body.storage_path, textFormats)\n" +
      "      if (pathRejection) return pathRejection\n" +
      "    }\n" +
      "  }\n" +
      "  return null\n" +
      "}\n",
      '',
      "function uploadAdmissionFormatRejection(\n",
    ],
    [
      "\n  const formatRejection = uploadAdmissionFormatRejection(researcherPath, body)\n" +
      "  if (formatRejection) {\n" +
      "    console.warn('[researcher-upload-proxy] refused: unsupported_file_type')\n" +
      "    return NextResponse.json({ error: formatRejection, code: 'unsupported_file_type' }, { status: 400, headers: NO_STORE })\n" +
      "  }\n",
      '',
      "  const formatRejection = uploadAdmissionFormatRejection(researcherPath, body)\n",
    ],
  ],
  'scripts/test-studio-upload-formats.mjs': [
    [
      "import { undo118UploadFormats } from './studio-118-upload-formats-strip.mjs' // PIECE-118-UPLOAD-FORMATS\n" +
      "import { uploadFormatMatrix } from './test-order-upload-formats-118.mjs' // PIECE-118-UPLOAD-FORMATS\n",
      '',
      "import { undo118UploadFormats } from './studio-118-upload-formats-strip.mjs' // PIECE-118-UPLOAD-FORMATS\n",
    ],
    [
      "const rawReadFileSync = fs.readFileSync // PIECE-118-UPLOAD-FORMATS\n" +
      "const readRaw = rel => rawReadFileSync.call(fs, path.join(root, rel), 'utf8') // PIECE-118-UPLOAD-FORMATS\n",
      '',
      "const rawReadFileSync = fs.readFileSync // PIECE-118-UPLOAD-FORMATS\n",
    ],
    [
      "const tolerated = await tolerateLaterChanges({ registry, root, known: { files: 'studio-pl42-locked-copy-strip.mjs', env: 'studio-upload-formats-strip.mjs', strips: 'studio-pl42-locked-copy-strip.mjs' } }) // PL-54-TOLERANCE: reads everything registered after PL-42's lines out of this proof (the strips of those changes on every read, their env blocks and registry lines out, the registry arrays cut after PL-42's); the hooks below run on what is left // PIECE-118-UPLOAD-FORMATS\n" +
      "const readLive = rel => tolerated.laterStrips.filter(s => s !== undo118UploadFormats).reduce((out, strip) => { const next = strip(rel, out); return typeof next === 'string' ? next : out }, readRaw(rel)) // PIECE-118-UPLOAD-FORMATS\n" +
      "const undo118 = (rel, text) => { try { return undo118UploadFormats(rel, text) } catch (err) { assert.fail(err instanceof Error ? err.message : String(err)) } } // PIECE-118-UPLOAD-FORMATS\n",
      "await tolerateLaterChanges({ registry, root, known: { files: 'studio-pl42-locked-copy-strip.mjs', env: 'studio-upload-formats-strip.mjs', strips: 'studio-pl42-locked-copy-strip.mjs' } }) // PL-54-TOLERANCE: reads everything registered after PL-42's lines out of this proof (the strips of those changes on every read, their env blocks and registry lines out, the registry arrays cut after PL-42's); the hooks below run on what is left\n",
      "const readLive = rel => tolerated.laterStrips.filter(s => s !== undo118UploadFormats)",
    ],
    [
      "  const text = texts[LIB] ?? readLive(LIB), key = `${sha(text)}:${JSON.stringify(env)}` // PIECE-118-UPLOAD-FORMATS\n",
      "  const text = texts[LIB] ?? read(LIB), key = `${sha(text)}:${JSON.stringify(env)}`\n",
      "const text = texts[LIB] ?? readLive(LIB)",
    ],
    [
      "  const lib = texts[LIB] ?? readLive(LIB) // PIECE-118-UPLOAD-FORMATS\n",
      "  const lib = texts[LIB] ?? read(LIB)\n",
      "const lib = texts[LIB] ?? readLive(LIB)",
    ],
    [
      "  const helperDecl = source.includes('const handleDroppedFiles =') ? `const ${declOf(ast, 'handleDroppedFiles')}\\n` : '' // PIECE-118-UPLOAD-FORMATS\n" +
      "  const make = evaluate(`${importsOf(source).join('\\n')}\\nconst ${declOf(ast, 'studio')}\\nexport default (features, setIsDraggingFiles, onRequestSession, onFilesSelected, setDropRefusals) => {\\n${helperDecl}return (${attrOf(ast, 'onDrop')})\\n}`, env, texts) // PIECE-118-UPLOAD-FORMATS\n",
      "  const make = evaluate(`${importsOf(source).join('\\n')}\\nconst ${declOf(ast, 'studio')}\\nexport default (features, setIsDraggingFiles, onRequestSession, onFilesSelected) => (${attrOf(ast, 'onDrop')})`, env, texts)\n",
      "const helperDecl = source.includes('const handleDroppedFiles =')",
    ],
    [
      "  const handler = make({ enableFileUploads: enabled }, flag => trace.push(`dragging:${flag}`), () => { trace.push('session'); return Promise.resolve() }, files => trace.push(`files:${files.map(f => f.name).join('|')}`), refusals => trace.push(`refusals:${refusals.join('|')}`)) // PIECE-118-UPLOAD-FORMATS\n",
      "  const handler = make({ enableFileUploads: enabled }, flag => trace.push(`dragging:${flag}`), () => { trace.push('session'); return Promise.resolve() }, files => trace.push(`files:${files.map(f => f.name).join('|')}`))\n",
      "refusals => trace.push(`refusals:${refusals.join('|')}`)",
    ],
    [
      "const DROPS = { mixed: MIXED, 'one accepted': ['a.pdf'], 'none accepted': ['a.doc', 'b.xls', 'c'], 'one refused': ['a.doc'], 'doc + pdf + rtf': ['legacy.doc', 'report.pdf', 'memo.rtf'], 'text only': ['a.json', 'b.py'], 'none dropped': [] } // PIECE-118-UPLOAD-FORMATS\n" +
      "const LEGACY_DROP_EXTS = ['.doc', '.ppt', '.xls', '.rtf'] // PIECE-118-UPLOAD-FORMATS\n" +
      "const EXACT_LEGACY_DROP_MSG = 'Save as DOCX, PPTX, XLSX or PDF first.' // PIECE-118-UPLOAD-FORMATS\n" +
      "const UNSUPPORTED_DROP_MSG = 'Unsupported file type. Upload a supported document (PDF, DOCX, PPTX, XLSX, CSV, TXT, MD) or image (PNG, JPG, GIF, WEBP).' // PIECE-118-UPLOAD-FORMATS\n",
      "const DROPS = { mixed: MIXED, 'one accepted': ['a.pdf'], 'none accepted': ['a.doc', 'b.xls', 'c'], 'one refused': ['a.doc'], 'text only': ['a.json', 'b.py'], 'none dropped': [] }\n",
      "const EXACT_LEGACY_DROP_MSG = 'Save as DOCX, PPTX, XLSX or PDF first.'",
    ],
    [
      "const wantDropRefusals = (names, kind) => (kind === 'legacy' ? [] : names.filter(name => !specAccepts(name, kind === 'text')).map(name => { const reason = LEGACY_DROP_EXTS.some(ext => String(name).trim().toLowerCase().endsWith(ext)) ? EXACT_LEGACY_DROP_MSG : UNSUPPORTED_DROP_MSG; return name ? `${name}: ${reason}` : reason })) // PIECE-118-UPLOAD-FORMATS\n",
      '',
      "const wantDropRefusals = (names, kind) =>",
    ],
    [
      "  const head = texts[CHAT] ?? readLive(CHAT), base = baseText(CHAT) // PIECE-118-UPLOAD-FORMATS\n",
      "  const head = texts[CHAT] ?? read(CHAT), base = baseText(CHAT)\n",
      "const head = texts[CHAT] ?? readLive(CHAT), base = baseText(CHAT)",
    ],
    [
      "      const want = wantFiles(names, kind)\n" +
      "      const refusals = wantDropRefusals(names, kind) // PIECE-118-UPLOAD-FORMATS\n" +
      "      const expected = [`preventDefault`, 'dragging:false', ...(kind !== 'legacy' && names.length ? [`refusals:${refusals.join('|')}`] : []), ...(want.length ? ['session', `files:${want.join('|')}`] : [])] // PIECE-118-UPLOAD-FORMATS\n",
      "      const want = wantFiles(names, kind), expected = [`preventDefault`, 'dragging:false', ...(want.length ? ['session', `files:${want.join('|')}`] : [])]\n",
      "const refusals = wantDropRefusals(names, kind)",
    ],
    [
      "      assert.deepEqual(now, expected, `${label} / ${dropLabel}: the drop follows the ${kind} list with refusal messages${want.length ? '' : ' (none left: no session, nothing sent)'}`) // PIECE-118-UPLOAD-FORMATS\n",
      "      assert.deepEqual(now, expected, `${label} / ${dropLabel}: the drop follows the ${kind} list${want.length ? '' : ' (none left: no session, nothing sent)'}`)\n",
      "list with refusal messages${want.length",
    ],
    [
      "  // the order of the files that go on is the order they were dropped in, and left-out legacy files report the exact picker message (CA2-2439 §B)\n" +
      "  const ordered = await drop(head, envOf('true', 'true'), ['z.pdf', 'b.doc', 'a.png', 'y.json'], { texts }) // PIECE-118-UPLOAD-FORMATS\n" +
      "  assert.deepEqual(ordered, ['preventDefault', 'dragging:false', `refusals:b.doc: ${EXACT_LEGACY_DROP_MSG}`, 'session', 'files:z.pdf|a.png|y.json']) // PIECE-118-UPLOAD-FORMATS\n",
      "  // the order of the files that go on is the order they were dropped in\n" +
      "  assert.deepEqual((await drop(head, envOf('true', 'true'), ['z.pdf', 'b.doc', 'a.png', 'y.json'], { texts }))[3], 'files:z.pdf|a.png|y.json')\n",
      "const ordered = await drop(head, envOf('true', 'true')",
    ],
    [
      "  const head = texts[CHAT] ?? readLive(CHAT), ast = parse(head), lines = head.split('\\n') // PIECE-118-UPLOAD-FORMATS\n",
      "  const head = texts[CHAT] ?? read(CHAT), ast = parse(head), lines = head.split('\\n')\n",
      "const head = texts[CHAT] ?? readLive(CHAT), ast = parse(head)",
    ],
    [
      "  assert.deepEqual(imports[0].importClause.namedBindings.elements.map(e => e.name.text), ['STUDIO_UPLOAD_ACCEPT', 'acceptsUploadFile', 'uploadFormatRejectionMessage', 'LEGACY_UPLOAD_FORMAT_ERROR'], 'it takes the accept string, helper, and refusal message helpers') // PIECE-118-UPLOAD-FORMATS\n",
      "  assert.deepEqual(imports[0].importClause.namedBindings.elements.map(e => e.name.text), ['STUDIO_UPLOAD_ACCEPT', 'acceptsUploadFile'], 'it takes the accept string and the helper')\n",
      "it takes the accept string, helper, and refusal message helpers",
    ],
    [
      "  assert.ok(lines[imp].startsWith('import { STUDIO_UPLOAD_ACCEPT, acceptsUploadFile, uploadFormatRejectionMessage, LEGACY_UPLOAD_FORMAT_ERROR } from \\'@/lib/studio-upload-formats\\''), 'the import') // PIECE-118-UPLOAD-FORMATS\n",
      "  assert.ok(lines[imp].startsWith('import { STUDIO_UPLOAD_ACCEPT, acceptsUploadFile } from \\'@/lib/studio-upload-formats\\''), 'the import')\n",
      "lines[imp].startsWith('import { STUDIO_UPLOAD_ACCEPT, acceptsUploadFile, uploadFormatRejectionMessage, LEGACY_UPLOAD_FORMAT_ERROR }",
    ],
    [
      "  assert.ok(lines[dropLine].trim().startsWith('handleDroppedFiles(files)'), 'the drop line invokes the shared drop filter before requesting a session (CA2-2439 §B)') // PIECE-118-UPLOAD-FORMATS\n" +
      "  assert.ok(lines[dropLine - 1].trim() === 'const files = Array.from(e.dataTransfer.files)', 'the drop line sits right after collecting the dropped files') // PIECE-118-UPLOAD-FORMATS\n" +
      "  assert.ok(head.includes('if (studio && STUDIO_UPLOAD_ACCEPT) {') && head.includes('setDropRefusals(refusals)') && head.includes('if (usable.length === 0) return'), 'shared drop filter checks studio + STUDIO_UPLOAD_ACCEPT, surfaces refusal status lines, and stops before session creation when none remain') // PIECE-118-UPLOAD-FORMATS\n" +
      "  assert.ok(head.includes('data-studio-upload-drop-refusal=\"true\"') && head.includes('role=\"status\"'), 'drop refusal notice renders visible status lines') // PIECE-118-UPLOAD-FORMATS\n",
      "  assert.ok(lines[dropLine].trim().startsWith('if (studio && STUDIO_UPLOAD_ACCEPT) files.splice(0, files.length, ...files.filter(file => acceptsUploadFile(file.name)))'), 'the drop line: only with the Studio shell and the narrow flag, the dropped list is cut to what the picker offers')\n" +
      "  assert.ok(lines[dropLine - 1].trim() === 'const files = Array.from(e.dataTransfer.files)' && lines[dropLine + 1].trim() === 'if (files.length > 0) {', 'the drop line sits between the list and the base\\'s own length test (so a drop with nothing left asks for no session)')\n",
      "the drop line invokes the shared drop filter before requesting a session",
    ],
    [
      "  const now = undo118(CHAT, texts[CHAT] ?? read(CHAT)), base = baseText(CHAT) // PIECE-118-UPLOAD-FORMATS\n",
      "  const now = texts[CHAT] ?? read(CHAT), base = baseText(CHAT)\n",
      "const now = undo118(CHAT, texts[CHAT] ?? read(CHAT))",
    ],
    [
      "  for (const rel of READ_FILES) { const mine = laterOnly(rel, rel === CHAT ? undo118(rel, texts[rel] ?? read(rel)) : (texts[rel] ?? read(rel))); assert.equal(strip(rel, mine), baseText(rel), `${rel}: without this change's lines it is dev's, byte for byte`); assert.equal(strip(rel, strip(rel, mine)), baseText(rel), `${rel}: putting back twice changes nothing more`) } // PIECE-118-UPLOAD-FORMATS\n",
      "  for (const rel of READ_FILES) { const mine = laterOnly(rel, texts[rel] ?? read(rel)); assert.equal(strip(rel, mine), baseText(rel), `${rel}: without this change's lines it is dev's, byte for byte`); assert.equal(strip(rel, strip(rel, mine)), baseText(rel), `${rel}: putting back twice changes nothing more`) }\n",
      "rel === CHAT ? undo118(rel, texts[rel] ?? read(rel))",
    ],
    [
      "  for (const rel of ['app/builder/page.tsx', 'hooks/use-file-upload.ts', 'lib/file-validation.ts', 'components/file-upload-button.tsx']) assert.equal(laterOnly(rel, rel === 'lib/file-validation.ts' ? undo118(rel, texts[rel] ?? read(rel)) : (texts[rel] ?? read(rel))), baseText(rel), `${rel} is dev's file, byte for byte`) // PIECE-118-UPLOAD-FORMATS\n",
      "  for (const rel of ['app/builder/page.tsx', 'hooks/use-file-upload.ts', 'lib/file-validation.ts', 'components/file-upload-button.tsx']) assert.equal(laterOnly(rel, texts[rel] ?? read(rel)), baseText(rel), `${rel} is dev's file, byte for byte`)\n",
      "laterOnly(rel, rel === 'lib/file-validation.ts' ? undo118(",
    ],
    [
      "  assert.equal(registry.stripLaterChanges(CHAT, undo118(CHAT, read(CHAT))), registry.stripLaterChanges(CHAT, baseText(CHAT)), `${CHAT}: read through the registry it is dev's (older proofs read it like that)`) // PIECE-118-UPLOAD-FORMATS\n",
      "  assert.equal(registry.stripLaterChanges(CHAT, read(CHAT)), registry.stripLaterChanges(CHAT, baseText(CHAT)), `${CHAT}: read through the registry it is dev's (older proofs read it like that)`)\n",
      "registry.stripLaterChanges(CHAT, undo118(CHAT, read(CHAT)))",
    ],
    [
      "  const now = laterOnly(CHAT, undo118(CHAT, read(CHAT))) // PL-42's strip (registered after this one) puts the one replaced sentence of the composer back first // PIECE-118-UPLOAD-FORMATS\n",
      "  const now = laterOnly(CHAT, read(CHAT))   // PL-42's strip (registered after this one) puts the one replaced sentence of the composer back first\n",
      "const now = laterOnly(CHAT, undo118(CHAT, read(CHAT)))",
    ],
    [
      "  for (const rel of ['hooks/use-file-upload.ts', 'lib/file-validation.ts']) assert.equal((rel === 'lib/file-validation.ts' ? undo118(rel, texts[rel] ?? read(rel)) : (texts[rel] ?? read(rel))).includes('studio-upload-formats'), false, `${rel}: the upload hook and the validator do not know the lib`) // PIECE-118-UPLOAD-FORMATS\n",
      "  for (const rel of ['hooks/use-file-upload.ts', 'lib/file-validation.ts']) assert.equal((texts[rel] ?? read(rel)).includes('studio-upload-formats'), false, `${rel}: the upload hook and the validator do not know the lib`)\n",
      "rel === 'lib/file-validation.ts' ? undo118(rel, texts[rel] ?? read(rel))",
    ],
    [
      "await check('I. uploadFormatMatrix (Piece 118): legacy .doc/.ppt/.xls/.rtf rejected on picker, drop, and upload admission before storage; valid docs/images/size checks and switch-OFF parity preserved', () => uploadFormatMatrix()) // PIECE-118-UPLOAD-FORMATS\n",
      '',
      "await check('I. uploadFormatMatrix (Piece 118):",
    ],
    [
      "const TX = (rel, from, to) => ({ [rel]: swap(readLive(rel), from, to) }) // PIECE-118-UPLOAD-FORMATS\n" +
      "const lineOf = needle => { const hits = readLive(CHAT).split('\\n').filter(l => l.includes(needle)); if (hits.length !== 1) throw new SwapError(`exactly one composer line holds ${JSON.stringify(needle)} (found ${hits.length})`); return hits[0] } // PIECE-118-UPLOAD-FORMATS\n" +
      "const DROP_LINE = () => lineOf('handleDroppedFiles(files)'), SPREAD_LINE = () => lineOf('{...(studio && STUDIO_UPLOAD_ACCEPT'), IMPORT_LINE = () => lineOf(\"from '@/lib/studio-upload-formats'\") // PIECE-118-UPLOAD-FORMATS\n" +
      "const withoutLine = line => swap(readLive(CHAT), `${line}\\n`, '') // PIECE-118-UPLOAD-FORMATS\n",
      "const TX = (rel, from, to) => ({ [rel]: swap(read(rel), from, to) })\n" +
      "const lineOf = needle => { const hits = read(CHAT).split('\\n').filter(l => l.includes(needle)); if (hits.length !== 1) throw new SwapError(`exactly one composer line holds ${JSON.stringify(needle)} (found ${hits.length})`); return hits[0] }\n" +
      "const DROP_LINE = () => lineOf('files.splice(0, files.length'), SPREAD_LINE = () => lineOf('{...(studio && STUDIO_UPLOAD_ACCEPT'), IMPORT_LINE = () => lineOf(\"from '@/lib/studio-upload-formats'\")\n" +
      "const withoutLine = line => swap(read(CHAT), `${line}\\n`, '')\n",
      "const DROP_LINE = () => lineOf('handleDroppedFiles(files)')",
    ],
    [
      "await mutant('lib: the returned list is a shared one (a caller can change it)', () => allLib({ [LIB]: swap(swap(readLive(LIB), '=> [...UPLOAD_DOCUMENT_EXTENSIONS, ...UPLOAD_IMAGE_EXTENSIONS, ...(textFormats ? UPLOAD_TEXT_EXTENSIONS : [])]', '=> (textFormats ? [...SHARED, ...UPLOAD_TEXT_EXTENSIONS] : SHARED)'), 'export const uploadExtensions', 'const SHARED: string[] = [...UPLOAD_DOCUMENT_EXTENSIONS, ...UPLOAD_IMAGE_EXTENSIONS]\\nexport const uploadExtensions') })) // PIECE-118-UPLOAD-FORMATS\n",
      "await mutant('lib: the returned list is a shared one (a caller can change it)', () => allLib({ [LIB]: swap(swap(read(LIB), '=> [...UPLOAD_DOCUMENT_EXTENSIONS, ...UPLOAD_IMAGE_EXTENSIONS, ...(textFormats ? UPLOAD_TEXT_EXTENSIONS : [])]', '=> (textFormats ? [...SHARED, ...UPLOAD_TEXT_EXTENSIONS] : SHARED)'), 'export const uploadExtensions', 'const SHARED: string[] = [...UPLOAD_DOCUMENT_EXTENSIONS, ...UPLOAD_IMAGE_EXTENSIONS]\\nexport const uploadExtensions') }))\n",
      "swap(swap(readLive(LIB),",
    ],
    [
      "await mutant('lib: the lib imports something', () => allLib({ [LIB]: `import type { X } from '@/lib/x'\\n${readLive(LIB)}` })) // PIECE-118-UPLOAD-FORMATS\n",
      "await mutant('lib: the lib imports something', () => allLib({ [LIB]: `import type { X } from '@/lib/x'\\n${read(LIB)}` }))\n",
      "import type { X } from '@/lib/x'\\n${readLive(LIB)}",
    ],
    [
      "await mutant('composer: the drop filter ignores the Studio shell', () => allLib(chatMut('if (studio && STUDIO_UPLOAD_ACCEPT) {', 'if (STUDIO_UPLOAD_ACCEPT) {'))) // PIECE-118-UPLOAD-FORMATS\n" +
      "await mutant('composer: the drop filter does not look at the narrow flag (it cuts the list with the flag off)', () => allLib(chatMut('if (studio && STUDIO_UPLOAD_ACCEPT) {', 'if (studio) {'))) // PIECE-118-UPLOAD-FORMATS\n" +
      "await mutant('composer: the drop filter is inverted', () => allLib(chatMut('if (acceptsUploadFile(file.name)) {', 'if (!acceptsUploadFile(file.name)) {'))) // PIECE-118-UPLOAD-FORMATS\n",
      "await mutant('composer: the drop filter ignores the Studio shell', () => allLib(chatMut('if (studio && STUDIO_UPLOAD_ACCEPT) files.splice', 'if (STUDIO_UPLOAD_ACCEPT) files.splice')))\n" +
      "await mutant('composer: the drop filter does not look at the narrow flag (it cuts the list with the flag off)', () => allLib(chatMut('if (studio && STUDIO_UPLOAD_ACCEPT) files.splice', 'if (studio) files.splice')))\n" +
      "await mutant('composer: the drop filter is inverted', () => allLib(chatMut('files.filter(file => acceptsUploadFile(file.name))', 'files.filter(file => !acceptsUploadFile(file.name))')))\n",
      "chatMut('if (studio && STUDIO_UPLOAD_ACCEPT) {', 'if (STUDIO_UPLOAD_ACCEPT) {')",
    ],
    [
      "await mutant('composer: the drop filter reorders the files', () => allLib(chatMut('onFilesSelected(usable)', 'onFilesSelected([...usable].reverse())'))) // PIECE-118-UPLOAD-FORMATS\n",
      "await mutant('composer: the drop filter reorders the files', () => allLib(chatMut('files.splice(0, files.length, ...files.filter(file => acceptsUploadFile(file.name)))', 'files.splice(0, files.length, ...files.filter(file => acceptsUploadFile(file.name)).reverse())')))\n",
      "chatMut('onFilesSelected(usable)', 'onFilesSelected([...usable].reverse())')",
    ],
    [
      "await mutant('composer: the drop filter still requests a session when none remain', () => allLib(chatMut('if (usable.length === 0) return', 'if (false) return'))) // PIECE-118-UPLOAD-FORMATS\n" +
      "await mutant('composer: the drop filter silently skips refusals without telling the user', () => allLib(chatMut('setDropRefusals(refusals)', 'setDropRefusals([])'))) // PIECE-118-UPLOAD-FORMATS\n" +
      "await mutant('composer: the drop filter uses the wrong refusal message', () => allLib(chatMut('uploadFormatRejectionMessage?.(file.name) ?? LEGACY_UPLOAD_FORMAT_ERROR', \"'Unsupported file.'\"))) // PIECE-118-UPLOAD-FORMATS\n",
      "await mutant('composer: the drop line sits after the base\\'s length test (a drop with nothing left still asks for a session)', () => allLib({ [CHAT]: swap(withoutLine(DROP_LINE()), '          if (files.length > 0) {\\n            onRequestSession().then(() => {', `          if (files.length > 0) {\\n${DROP_LINE()}\\n            onRequestSession().then(() => {`) }))\n",
      "the drop filter silently skips refusals without telling the user",
    ],
    [
      "await mutant('composer: the lib is required inside the render', () => composerTextChecks(chatMut(\"import { STUDIO_UPLOAD_ACCEPT, acceptsUploadFile, uploadFormatRejectionMessage, LEGACY_UPLOAD_FORMAT_ERROR } from '@/lib/studio-upload-formats' // STUDIO-UPLOAD-FORMATS\\n\", \"const { STUDIO_UPLOAD_ACCEPT, acceptsUploadFile, uploadFormatRejectionMessage, LEGACY_UPLOAD_FORMAT_ERROR } = require('@/lib/studio-upload-formats') // STUDIO-UPLOAD-FORMATS\\n\"))) // PIECE-118-UPLOAD-FORMATS\n",
      "await mutant('composer: the lib is required inside the render', () => composerTextChecks(chatMut(\"import { STUDIO_UPLOAD_ACCEPT, acceptsUploadFile } from '@/lib/studio-upload-formats' // STUDIO-UPLOAD-FORMATS\\n\", \"const { STUDIO_UPLOAD_ACCEPT, acceptsUploadFile } = require('@/lib/studio-upload-formats') // STUDIO-UPLOAD-FORMATS\\n\")))\n",
      "const { STUDIO_UPLOAD_ACCEPT, acceptsUploadFile, uploadFormatRejectionMessage, LEGACY_UPLOAD_FORMAT_ERROR } = require(",
    ],
    [
      "await mutant('composer: the import is a type import of the whole module', () => composerTextChecks(chatMut(\"import { STUDIO_UPLOAD_ACCEPT, acceptsUploadFile, uploadFormatRejectionMessage, LEGACY_UPLOAD_FORMAT_ERROR } from\", \"import * as UPLOAD from\"))) // PIECE-118-UPLOAD-FORMATS\n",
      "await mutant('composer: the import is a type import of the whole module', () => composerTextChecks(chatMut(\"import { STUDIO_UPLOAD_ACCEPT, acceptsUploadFile } from\", \"import * as UPLOAD from\")))\n",
      "chatMut(\"import { STUDIO_UPLOAD_ACCEPT, acceptsUploadFile, uploadFormatRejectionMessage, LEGACY_UPLOAD_FORMAT_ERROR } from\", \"import * as UPLOAD from\")",
    ],
    [
      "await mutant('composer: a line is added without the marker', () => diffChecks(chatMut('          const files = Array.from(e.dataTransfer.files)\\n', '          void 0\\n          const files = Array.from(e.dataTransfer.files)\\n'))) // PIECE-118-UPLOAD-FORMATS\n" +
      "await mutant('composer: a fourth marked line', () => diffChecks(chatMut('          const files = Array.from(e.dataTransfer.files)\\n', '          void 0 // STUDIO-UPLOAD-FORMATS\\n          const files = Array.from(e.dataTransfer.files)\\n'))) // PIECE-118-UPLOAD-FORMATS\n",
      "await mutant('composer: a line is added without the marker', () => diffChecks(chatMut('          if (files.length > 0) {\\n            onRequestSession()', '          void 0\\n          if (files.length > 0) {\\n            onRequestSession()')))\n" +
      "await mutant('composer: a fourth marked line', () => diffChecks(chatMut('          if (files.length > 0) {\\n            onRequestSession()', '          void 0 // STUDIO-UPLOAD-FORMATS\\n          if (files.length > 0) {\\n            onRequestSession()')))\n",
      "diffChecks(chatMut('          const files = Array.from(e.dataTransfer.files)\\n', '          void 0 // STUDIO-UPLOAD-FORMATS",
    ],
  ],
  'scripts/test-studio-chat-v2.mjs': [
    [
      "import { undo118UploadFormats } from './studio-118-upload-formats-strip.mjs' // PIECE-118-UPLOAD-FORMATS\n",
      '',
      "import { undo118UploadFormats } from './studio-118-upload-formats-strip.mjs' // PIECE-118-UPLOAD-FORMATS\n",
    ],
    [
      "const read = rel => undo118UploadFormats(rel, stripAppText(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8'))) // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above // PIECE-118-UPLOAD-FORMATS\n",
      "const read = rel => stripAppText(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8')) // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above\n",
      "const read = rel => undo118UploadFormats(rel, stripAppText(rel,",
    ],
  ],
  'scripts/test-studio-upload-session-token.mjs': [
    [
      "import { undo118UploadFormats } from './studio-118-upload-formats-strip.mjs' // PIECE-118-UPLOAD-FORMATS\n",
      '',
      "import { undo118UploadFormats } from './studio-118-upload-formats-strip.mjs' // PIECE-118-UPLOAD-FORMATS\n",
    ],
    [
      "    '@/lib/file-validation': sub(read('lib/file-validation.ts'), { '@/lib/studio-upload-formats': sub(read('lib/studio-upload-formats.ts')) }),\n",
      "    '@/lib/file-validation': sub(read('lib/file-validation.ts')),\n",
      "'@/lib/file-validation': sub(read('lib/file-validation.ts'), { '@/lib/studio-upload-formats':",
    ],
    [
      "    const now = registry.stripLaterChanges(rel, undo118UploadFormats(rel, read(rel))) // PIECE-118-UPLOAD-FORMATS\n",
      "    const now = registry.stripLaterChanges(rel, read(rel))\n",
      "const now = registry.stripLaterChanges(rel, undo118UploadFormats(rel, read(rel)))",
    ],
  ],
  'scripts/test-studio-knowledge-wp7b.mjs': [
    [
      "import { undo118UploadFormats } from './studio-118-upload-formats-strip.mjs' // PIECE-118-UPLOAD-FORMATS\n",
      '',
      "import { undo118UploadFormats } from './studio-118-upload-formats-strip.mjs' // PIECE-118-UPLOAD-FORMATS\n",
    ],
    [
      "const undoKnowledgeTitle = (rel, text) => rel === 'app/(app)/knowledge/page.tsx' ? text.replace('{STUDIO_SHELL && !(process.env.NEXT_PUBLIC_STUDIO_HEADINGS_V2 === \"true\" && process.env.NEXT_PUBLIC_STUDIO_FINISH_V2 === \"true\") ? \"Second Brain\" : \"Knowledge\"}{/* PK-2012-E: the title reads Knowledge with the finish switch on (it counts with the headings switch, as lib/studio-finish-v2.ts says) */}', '{STUDIO_SHELL ? \"Second Brain\" : \"Knowledge\"}') : undo118UploadFormats(rel, text) // PIECE-118-UPLOAD-FORMATS\n",
      "const undoKnowledgeTitle = (rel, text) => rel === 'app/(app)/knowledge/page.tsx' ? text.replace('{STUDIO_SHELL && !(process.env.NEXT_PUBLIC_STUDIO_HEADINGS_V2 === \"true\" && process.env.NEXT_PUBLIC_STUDIO_FINISH_V2 === \"true\") ? \"Second Brain\" : \"Knowledge\"}{/* PK-2012-E: the title reads Knowledge with the finish switch on (it counts with the headings switch, as lib/studio-finish-v2.ts says) */}', '{STUDIO_SHELL ? \"Second Brain\" : \"Knowledge\"}') : text\n",
      ": undo118UploadFormats(rel, text) // PIECE-118-UPLOAD-FORMATS",
    ],
  ],
  'scripts/test-researcher-ingest-status-auth.mjs': [
    [
      "    '@/lib/file-validation': load('lib/file-validation.ts', { '@/lib/studio-upload-formats': load('lib/studio-upload-formats.ts') }),\n",
      "    '@/lib/file-validation': load('lib/file-validation.ts'),\n",
      "'@/lib/file-validation': load('lib/file-validation.ts', { '@/lib/studio-upload-formats':",
    ],
  ],
}

export const PIECE_118_STRIP_FILES = Object.keys(PIECE_118_HUNKS)

export const PIECE_118_UPLOAD_FORMATS_SCOPE_FILES = new Set([
  ...PIECE_118_STRIP_FILES,
  'scripts/studio-118-upload-formats-strip.mjs',
  'scripts/test-order-upload-formats-118.mjs',
])

function countOccurrences(haystack, needle) {
  if (!needle) return 0
  let count = 0
  let pos = 0
  while (true) {
    const idx = haystack.indexOf(needle, pos)
    if (idx === -1) return count
    count += 1
    pos = idx + needle.length
  }
}

const UPLOAD_FORMATS_ALREADY_STRIPPED_CHAT_LINES = [
  "import { STUDIO_UPLOAD_ACCEPT, acceptsUploadFile } from '@/lib/studio-upload-formats' // STUDIO-UPLOAD-FORMATS\n",
  "          if (studio && STUDIO_UPLOAD_ACCEPT) files.splice(0, files.length, ...files.filter(file => acceptsUploadFile(file.name))) // STUDIO-UPLOAD-FORMATS: with the narrow flag on, a dropped file that is not on the picker's list is left out (nothing is said; when none is left, nothing happens); off, every dropped file goes on as before\n",
]

export function undo118UploadFormats(rel, text) {
  if (typeof text !== 'string' || !Object.hasOwn(PIECE_118_HUNKS, rel)) return text
  const hasChatV2 = CHAT_V2_MARKER_RE.test(text)
  const hunks = PIECE_118_HUNKS[rel].filter(hunk => !hunk[3]?.requiresChatV2 || hasChatV2)
  const uploadFormatsAlreadyStripped =
    rel === 'components/builder/chat-input.tsx'
    && !text.includes('accept: STUDIO_UPLOAD_ACCEPT')
    && text.includes('handleDroppedFiles(files)')
  let matched = 0
  for (let i = 0; i < hunks.length; i += 1) {
    const [after] = hunks[i]
    const n = countOccurrences(text, after)
    if (n > 1) {
      throw new Error(`undo118UploadFormats(${rel}): hunk #${i} appeared ${n} times (expected exact 1)`)
    }
    if (n === 1) matched += 1
  }
  if (matched === 0) {
    for (let i = 0; i < hunks.length; i += 1) {
      const [, , sig] = hunks[i]
      if (sig && text.includes(sig)) {
        throw new Error(`undo118UploadFormats(${rel}): hunk #${i} drifted (signature present but exact hunk missing)`)
      }
    }
    return text
  }
  // When an earlier strip (PL-54 / APP-TEXT) already removed a shared-marker line in test-studio-upload-formats.mjs or test-studio-chat-v2.mjs, peel remaining exact hunks cleanly.
  const earlierStrippedTest =
    (rel === 'scripts/test-studio-upload-formats.mjs' && !text.includes('// PL-54-TOLERANCE'))
    || (rel === 'scripts/test-studio-chat-v2.mjs' && !text.includes('// APP-TEXT-MARK'))
  if (matched !== hunks.length && !earlierStrippedTest) {
    throw new Error(`undo118UploadFormats(${rel}): partial match (${matched}/${hunks.length} hunks present)`)
  }
  let out = text
  for (let i = 0; i < hunks.length; i += 1) {
    const [after, before] = hunks[i]
    const n = countOccurrences(out, after)
    if (n === 0 && earlierStrippedTest) continue
    if (n !== 1) {
      throw new Error(`undo118UploadFormats(${rel}): hunk #${i} count=${n} during replacement (expected 1)`)
    }
    out = out.replace(after, () => before)
  }
  if (earlierStrippedTest && rel === 'scripts/test-studio-upload-formats.mjs') {
    out = out.split('\n').filter(line => !line.includes('// PIECE-118-UPLOAD-FORMATS')).join('\n')
  }
  if (uploadFormatsAlreadyStripped) {
    for (const line of UPLOAD_FORMATS_ALREADY_STRIPPED_CHAT_LINES) {
      out = out.replace(line, '')
    }
  }
  return out
}
undo118UploadFormats.stripFirst = true
