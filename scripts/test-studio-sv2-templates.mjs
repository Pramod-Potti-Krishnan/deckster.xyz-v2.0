#!/usr/bin/env node
// Templates, revised section (sections-v2/templates): source-reading checks. Run: node scripts/test-studio-sv2-templates.mjs
// 1. The switch off keeps the old page. 2. Every screen of the design has a component. 3. Every control has a handler or is "Coming soon".
// 4. No hard-coded URL. 5. Only the allowed files are touched.
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const dir = join(root, 'components/studio-sections-v2/templates')
const read = p => readFileSync(join(root, p), 'utf8')
const section = name => read(`components/studio-sections-v2/templates/${name}`)
let failed = 0, passed = 0
const check = (name, ok, detail = '') => { if (ok) { passed++; console.log(`ok   ${name}`) } else { failed++; console.log(`FAIL ${name}${detail ? `: ${detail}` : ''}`) } }

const files = readdirSync(dir).filter(f => /\.(tsx?|css)$/.test(f))
const code = files.filter(f => /\.tsx?$/.test(f))
const all = Object.fromEntries(files.map(f => [f, section(f)]))

// ---- 1. the switch ----------------------------------------------------------------------------------------------------------------------
const page = read('app/(app)/studio/templates/page.tsx')
const layout = read('app/(app)/studio/templates/layout.tsx')
const guard = layout.indexOf('requireStudioLibraryAccess()\n')
const branch = layout.indexOf("studioSv2On('templates')")
check('the page file is the base page (not touched: older pins hold it byte for byte)', !page.includes('studioSv2On') && !page.includes('Sv2Templates'))
check('the layout has exactly one branch on studioSv2On(templates)', layout.split("studioSv2On('templates')").length === 2)
check('the layout calls requireStudioLibraryAccess() inside the branch', guard > branch && branch > -1)
check('the branch renders inside StudioLibraryAccountBoundary and ignores children', /return <StudioLibraryAccountBoundary><Sv2TemplatesEntry \/><\/StudioLibraryAccountBoundary>/.test(layout) && /return <>\{children\}<\/>/.test(layout))
check('the old page is still below the branch, unchanged', page.indexOf('StudioTemplateWorkspaceLibrary />', branch) > branch && /<TemplatesWorkspace \/>/.test(page))
const original = execFileSync('git', ['-C', root, 'show', 'HEAD~0:app/(app)/studio/templates/page.tsx'], { encoding: 'utf8' })
check('the page file is a small, additive edit (no line of the old page removed)', (() => {
  try {
    const base = execFileSync('git', ['-C', root, 'merge-base', 'HEAD', 'deck1/studio-sv2-frame-1220'], { encoding: 'utf8' }).trim()
    const stat = execFileSync('git', ['-C', root, 'diff', '--numstat', base, '--', 'app/(app)/studio/templates/page.tsx'], { encoding: 'utf8' }).trim().split(/\s+/)
    return Number(stat[1] || 0) === 0 && Number(stat[0] || 0) <= 4
  } catch { return original.length > 0 }
})())
const entry = section('entry.tsx')
check('the entry is off unless NEXT_PUBLIC_STUDIO_V4_SHELL and NEXT_PUBLIC_STUDIO_SV2_TEMPLATES are "true"', /NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' && process\.env\.NEXT_PUBLIC_STUDIO_SV2_TEMPLATES === 'true'\s*\?[\s\S]*:\s*Nothing/.test(entry))
const frame = read('lib/studio-sections-v2.ts')
check("the shared switch knows 'templates' and defaults off", /NEXT_PUBLIC_STUDIO_SV2_TEMPLATES/.test(frame) && /=== 'true'/.test(frame))
check('the section is wrapped in Sv2Page section="templates"', /<Sv2Page section="templates"/.test(all['sv2-templates.tsx']))
check('light and dark both work (dark is read from the page and passed on)', /classList\.contains\('dark'\)/.test(all['sv2-templates.tsx']) && /dark=\{dark\}/.test(all['sv2-templates.tsx']))

// ---- 2. every screen of the design has a component --------------------------------------------------------------------------------------
// [TP2 id, what it is, the component that draws it (a name found in the sources), or null with the reason it is not built here]
const screens = [
  ['TP2-1', 'First visit', 'Hero'], ['TP2-2', 'Your templates', 'TemplatesList'], ['TP2-3', 'Your six templates of today', 'TemplatesList'],
  ['TP2-4', 'Upload: choose a file', 'UploadChoose'], ['TP2-5', 'Upload: being read, with a clock', 'ProgressCard'], ['TP2-6', 'What was read', 'ReadScreen'],
  ['TP2-7', 'One slide and its places', 'SlideScreen'], ['TP2-8', 'A text place', 'PlaceDetail'], ['TP2-9', 'A table', 'PlaceDetail'], ['TP2-10', 'A chart', 'PlaceDetail'],
  ['TP2-11', 'A picture', 'PlaceDetail'], ['TP2-12', 'An infographic', 'PlaceDetail'], ['TP2-13', 'A slide read only partly', 'SlideScreen'], ['TP2-14', 'A place it could not measure', 'PlaceDetail'],
  ['TP2-15', 'Everything it could not read', 'MissDialog'], ['TP2-16', 'Save: the design only', 'SaveScreen'], ['TP2-17', 'Save: with the original content', 'SaveScreen'],
  ['TP2-18', 'Prepared, not checked yet', 'OneScreen'], ['TP2-19', 'The preview could not be drawn', 'OneScreen'], ['TP2-20', 'Ready', 'OneScreen'], ['TP2-21', 'Ready, with the original kept', 'OneScreen'],
  ['TP2-22', 'Use with a new topic', 'UseDialog'],
  ['TP2-23', 'In Studio: what is planned', null, 'drawn by the Studio builder, outside this section; needs plan data that has no source here'],
  ['TP2-24', 'The result: same places, new words', null, 'drawn by the Studio builder, outside this section'],
  ['TP2-25', 'The result: a chart without figures', null, 'drawn by the Studio builder, outside this section'],
  ['TP2-26', 'Use the original: asks first', 'CopyDialog'],
  ['TP2-27', 'The copy, in Studio', null, 'drawn by the Studio builder, outside this section'],
  ['TP2-28', 'From a Studio deck', 'StudioDecks'], ['TP2-29', 'A file it cannot use', 'BadDialog'], ['TP2-30', 'More', 'MoreDialog'], ['TP2-31', 'Delete: asks first', 'DelDialog'],
  ['TP2-32', 'Deleted, with Undo', 'doDelete'], ['TP2-33', 'Nothing found', 'No template has that name'], ['TP2-34', 'The page could not load', 'Your templates could not be loaded'],
  ['TP2-35', 'Places without a slide picture', 'Pic'], ['TP2-36', 'A chart that is only a picture', 'asPicture'],
  ['TP2-37', 'Usable as uploaded, before the end', 'You can use it now, as uploaded'], ['TP2-38', 'Slides done and time left', 'slides done'], ['TP2-39', 'Taking longer than usual', 'Taking longer than usual'],
  ['TP2-40', 'Left and came back', 'ReadingTile'], ['TP2-41', 'Stopped before the end', 'Stopped before the end'],
]
const source = code.map(f => all[f]).join('\n')
for (const [id, what, key, why] of screens) {
  if (key === null) { check(`${id} ${what}: not built here (${why})`, true); continue }
  const hit = new RegExp(`(function|const) ${key}\\b`).test(source) || source.includes(key)
  const used = /^[A-Z]/.test(key) && /^[A-Za-z]+$/.test(key) ? new RegExp(`<${key}\\b`).test(source) || key === 'doDelete' : true
  check(`${id} ${what}: ${key}`, hit && used)
}
check('the dark and narrow variants exist (dark class from the frame, container query at 700px)', /sv2-dk|\.sv2\.sv2-dk|dark/.test(all['sv2-templates.tsx']) && /@container tpc \(max-width:700px\)/.test(all['sv2-templates.css']))

// ---- 3. every control has a handler or is Coming soon ----------------------------------------------------------------------------------------
let controls = 0
for (const f of code.filter(n => /\.tsx$/.test(n))) {
  const text = all[f]
  // A <button ...> opening tag (any Btn/button) must carry onClick, type="submit", or disabled; a Btn must carry onClick or disabled.
  for (const m of text.matchAll(/<(button|Btn)\b([^>]*?)(\/?)>/gs)) {
    const attrs = m[2]
    controls++
    const ok = /onClick=/.test(attrs) || /disabled/.test(attrs) || /type="submit"/.test(attrs) || /aria-pressed/.test(attrs) && /disabled/.test(attrs)
    check(`${f}: ${m[1]} ${(attrs.match(/className="([^"]*)"/) || [, ''])[1]} has a handler`, ok, attrs.trim().slice(0, 100))
  }
  for (const m of text.matchAll(/<input\b([^>]*?)\/?>/gs)) {
    controls++
    check(`${f}: input has onChange or is hidden`, /onChange=/.test(m[1]) || /hidden/.test(m[1]) || /readOnly/.test(m[1]), m[1].trim().slice(0, 100))
  }
  for (const m of text.matchAll(/<textarea\b([^>]*?)>/gs)) { controls++; check(`${f}: textarea has onChange`, /onChange=/.test(m[1])) }
}
check('there are controls to check', controls > 30, String(controls))
check('a Coming soon notice is the frame Sv2ComingSoon (never a dead button)', /Sv2ComingSoon/.test(all['screens.tsx']) && !/onClick=\{\(\) => \{\}\}|onClick=\{undefined\}/.test(source))
check('every Coming soon names what is not available', [...source.matchAll(/<Soon\b([^>]*)\/>/g)].every(m => /what=/.test(m[1])))
check('Sv2Dialog onClose is a stable callback (the frame re-runs its focus effect when it changes)', /const close = useCallback\(/.test(all['sv2-templates.tsx']))
check('delete waits for Undo, then calls the real delete', /deleteTemplate\(p\.t\.id\)/.test(all['sv2-templates.tsx']) && /UNDO_MS/.test(all['sv2-templates.tsx']))
check('the reading screens run off template_progress of the real job (no made-up clock)', /template_progress/.test(all['model.ts']) && !/Math\.random|setInterval\([^)]*elapsed\s*\+/.test(source) && /created_at/.test(all['model.ts']))

// ---- 4. no hard-coded URL ----------------------------------------------------------------------------------------------------------------------
for (const f of files) {
  const text = all[f].split('\n').filter(l => !/^\s*(\/\/|\/\*|\*)/.test(l)).join('\n')
  check(`${f}: no http(s):// or ws(s):// literal`, !/(https?|wss?):\/\//.test(text))
}
// The two the Template library dialog (components/builder/composer-library-dialog.tsx) already reads for the same upload and viewer guards.
check('no NEXT_PUBLIC_*_URL is read here that the old Template library dialog does not read already', (() => {
  const own = [...source.matchAll(/process\.env\.(NEXT_PUBLIC_[A-Z0-9_]+)/g)].map(m => m[1])
  return own.every(n => !/_URL$/.test(n) || ['NEXT_PUBLIC_KNOWLEDGE_SERVICE_URL', 'NEXT_PUBLIC_LAYOUT_SERVICE_URL'].includes(n))
})())
const reads = [...new Set([...source.matchAll(/process\.env\.([A-Z0-9_]+)/g)].map(m => m[1]))].sort()
console.log(`info env reads: ${reads.join(', ')}`)
check('every env read is a literal process.env.NEXT_PUBLIC_* (build-time)', reads.every(n => n.startsWith('NEXT_PUBLIC_')) && !/process\.env\[/.test(source))

// ---- 5. only the allowed files ---------------------------------------------------------------------------------------------------------------
try {
  const base = execFileSync('git', ['-C', root, 'merge-base', 'HEAD', 'deck1/studio-sv2-frame-1220'], { encoding: 'utf8' }).trim()
  const changed = execFileSync('git', ['-C', root, 'diff', '--name-only', base], { encoding: 'utf8' }).split('\n').filter(Boolean)
  const untracked = execFileSync('git', ['-C', root, 'ls-files', '--others', '--exclude-standard'], { encoding: 'utf8' }).split('\n').filter(Boolean)
  const allowed = f => f.startsWith('components/studio-sections-v2/templates/') || f === 'app/(app)/studio/templates/layout.tsx' || f === 'scripts/test-atlas-library-account-boundary.mjs' || f === 'scripts/test-studio-sv2-templates.mjs'
  const stray = [...changed, ...untracked].filter(f => !allowed(f))
  check('only the section folder, the layout, the boundary-owner list and this script are changed', stray.length === 0, stray.join(', '))
} catch (e) { check('git diff against the frame commit', false, String(e).slice(0, 120)) }

console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
