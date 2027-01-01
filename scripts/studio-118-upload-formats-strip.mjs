// Piece 118 · Accept readable files and include tables in summaries (E09-11).
// Exact-once reverse-hunk strip helper for Studio historical pin comparisons.
// Plain node, zero imports, zero disk I/O, zero Git.

export const PIECE_118_BASE_COMMIT = 'e4938f6b7091a06ad99a1bacec2de95a9f21d956'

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
      "  for (const rel of ['app/builder/page.tsx', 'hooks/use-file-upload.ts', 'lib/file-validation.ts', 'components/file-upload-button.tsx']) assert.equal(laterOnly(rel, rel === 'lib/file-validation.ts' ? undo118UploadFormats(rel, texts[rel] ?? read(rel)) : (texts[rel] ?? read(rel))), baseText(rel), `${rel} is dev's file, byte for byte`) // PIECE-118-UPLOAD-FORMATS\n",
      "  for (const rel of ['app/builder/page.tsx', 'hooks/use-file-upload.ts', 'lib/file-validation.ts', 'components/file-upload-button.tsx']) assert.equal(laterOnly(rel, texts[rel] ?? read(rel)), baseText(rel), `${rel} is dev's file, byte for byte`)\n",
      "laterOnly(rel, rel === 'lib/file-validation.ts' ? undo118UploadFormats(",
    ],
    [
      "  for (const rel of ['hooks/use-file-upload.ts', 'lib/file-validation.ts']) assert.equal((rel === 'lib/file-validation.ts' ? undo118UploadFormats(rel, texts[rel] ?? read(rel)) : (texts[rel] ?? read(rel))).includes('studio-upload-formats'), false, `${rel}: the upload hook and the validator do not know the lib`) // PIECE-118-UPLOAD-FORMATS\n",
      "  for (const rel of ['hooks/use-file-upload.ts', 'lib/file-validation.ts']) assert.equal((texts[rel] ?? read(rel)).includes('studio-upload-formats'), false, `${rel}: the upload hook and the validator do not know the lib`)\n",
      "rel === 'lib/file-validation.ts' ? undo118UploadFormats(rel, texts[rel] ?? read(rel)) : (texts[rel] ?? read(rel))).includes('studio-upload-formats')",
    ],
    [
      "await check('I. uploadFormatMatrix (Piece 118): legacy .doc/.ppt/.xls/.rtf rejected on picker, drop, and upload admission before storage; valid docs/images/size checks and switch-OFF parity preserved', () => uploadFormatMatrix()) // PIECE-118-UPLOAD-FORMATS\n",
      '',
      "await check('I. uploadFormatMatrix (Piece 118):",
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

export function undo118UploadFormats(rel, text) {
  if (typeof text !== 'string' || !Object.hasOwn(PIECE_118_HUNKS, rel)) return text
  const hunks = PIECE_118_HUNKS[rel]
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
  if (matched !== hunks.length) {
    throw new Error(`undo118UploadFormats(${rel}): partial match (${matched}/${hunks.length} hunks present)`)
  }
  let out = text
  for (let i = 0; i < hunks.length; i += 1) {
    const [after, before] = hunks[i]
    const n = countOccurrences(out, after)
    if (n !== 1) {
      throw new Error(`undo118UploadFormats(${rel}): hunk #${i} count=${n} during replacement (expected 1)`)
    }
    out = out.replace(after, () => before)
  }
  return out
}
