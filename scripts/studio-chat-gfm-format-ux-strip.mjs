// Pure zero-I/O strip for OWNER-G Director Chat GFM + 320px Format Inspector Narrow UX (default-OFF).
// Restores every modified file byte-for-byte to origin/uat base 0240c515daef8b14fcfadd45b96c91ba798054f8.

export const STUDIO_CHAT_GFM_FORMAT_UX_BASE_COMMIT = '0240c515daef8b14fcfadd45b96c91ba798054f8'

export const STUDIO_CHAT_GFM_FORMAT_UX_FLAGS = [
  'NEXT_PUBLIC_STUDIO_CHAT_GFM_ENABLED',
  'NEXT_PUBLIC_STUDIO_FORMAT_NARROW_UX_ENABLED',
]

export const STUDIO_CHAT_GFM_FORMAT_UX_ENV_BLOCK = [
  '# STUDIO CHAT GFM & FORMAT INSPECTOR NARROW-PANE UX (OWNER-G, G-Q1..G-Q4 / G-S5). Both client flags take the exact string "true" and default OFF.',
  '# Off: Director chat ReactMarkdown props/components and Format inspector tab bar/controls remain 100% identical to baseline.',
  '# On: NEXT_PUBLIC_STUDIO_CHAT_GFM_ENABLED enables remark-gfm with accessible table/thead/th/td/ol/code/blockquote renderers on Director chat messages; NEXT_PUBLIC_STUDIO_FORMAT_NARROW_UX_ENABLED makes the 4-tab Format inspector bar and Typography/Box label widths cleanly responsive at 320px min width.',
  'NEXT_PUBLIC_STUDIO_CHAT_GFM_ENABLED="false"',
  'NEXT_PUBLIC_STUDIO_FORMAT_NARROW_UX_ENABLED="false"',
  '',
].join('\n')

export const STUDIO_CHAT_GFM_FORMAT_UX_REGISTRY_LINES = [
  "  ...(await import('./studio-chat-gfm-format-ux-strip.mjs')).STUDIO_CHAT_GFM_FORMAT_UX_SCOPE_FILES, // LATER-CHANGE: OWNER-G, Director chat GFM rendering and 320px Format inspector narrow-pane UX (NEXT_PUBLIC_STUDIO_CHAT_GFM_ENABLED / NEXT_PUBLIC_STUDIO_FORMAT_NARROW_UX_ENABLED)",
  "  (await import('./studio-chat-gfm-format-ux-strip.mjs')).STUDIO_CHAT_GFM_FORMAT_UX_ENV_BLOCK, // LATER-CHANGE: OWNER-G, Director chat GFM rendering and 320px Format inspector narrow-pane UX (NEXT_PUBLIC_STUDIO_CHAT_GFM_ENABLED / NEXT_PUBLIC_STUDIO_FORMAT_NARROW_UX_ENABLED)",
  "  (await import('./studio-chat-gfm-format-ux-strip.mjs')).stripStudioChatGfmFormatUx, // LATER-CHANGE: OWNER-G, Director chat GFM rendering and 320px Format inspector narrow-pane UX (NEXT_PUBLIC_STUDIO_CHAT_GFM_ENABLED / NEXT_PUBLIC_STUDIO_FORMAT_NARROW_UX_ENABLED)",
]

export const STUDIO_CHAT_GFM_FORMAT_UX_SCOPE_FILES = [
  '.env.example',
  'components/builder/message-list.tsx',
  'components/builder/studio-format-inspector.tsx',
  'lib/studio-chat-gfm.ts',
  'scripts/studio-chat-gfm-format-ux-strip.mjs',
  'scripts/studio-later-changes.mjs',
  'scripts/test-studio-arrange.mjs',
  'scripts/test-studio-chat-gfm-and-format-ux.mjs',
  'scripts/test-studio-row5-browser-ticket.mjs',
  'scripts/test-studio-uat-monthly-cap.mjs',
]

export const STUDIO_CHAT_GFM_FORMAT_UX_REVERSE_HUNKS = {
  'components/builder/message-list.tsx': [
    [
      "import remarkGfm from 'remark-gfm' // CHAT-GFM-FORMAT-UX\nimport { STUDIO_CHAT_GFM_CLASSES, STUDIO_CHAT_GFM_ENABLED } from '@/lib/studio-chat-gfm' // CHAT-GFM-FORMAT-UX\n",
      '',
    ],
    [
      "                          {...(STUDIO_CHAT_GFM_ENABLED ? { remarkPlugins: [remarkGfm] } : {})}\n",
      '',
    ],
    [
      [
        '                            li: ({ node, ...props }) => <li {...props} className="leading-relaxed" />,',
        '                            ...(STUDIO_CHAT_GFM_ENABLED ? {',
        '                              table: ({ node, ...props }) => (',
        '                                <div className={STUDIO_CHAT_GFM_CLASSES.tableWrapper}>',
        '                                  <table {...props} className={STUDIO_CHAT_GFM_CLASSES.table} />',
        '                                </div>',
        '                              ),',
        '                              thead: ({ node, ...props }) => <thead {...props} className={STUDIO_CHAT_GFM_CLASSES.thead} />,',
        '                              th: ({ node, ...props }) => <th {...props} className={STUDIO_CHAT_GFM_CLASSES.th} />,',
        '                              td: ({ node, ...props }) => <td {...props} className={STUDIO_CHAT_GFM_CLASSES.td} />,',
        '                              ol: ({ node, ...props }) => <ol {...props} className={STUDIO_CHAT_GFM_CLASSES.ol} />,',
        '                              code: ({ node, ...props }) => (',
        '                                <code',
        '                                  {...props}',
        '                                  className={props.className ? `${STUDIO_CHAT_GFM_CLASSES.codeBlock} ${props.className}` : STUDIO_CHAT_GFM_CLASSES.codeInline}',
        '                                />',
        '                              ),',
        '                              blockquote: ({ node, ...props }) => <blockquote {...props} className={STUDIO_CHAT_GFM_CLASSES.blockquote} />,',
        '                            } : {}),',
        '',
      ].join('\n'),
      '                            li: ({ node, ...props }) => <li {...props} className="leading-relaxed" />\n',
    ],
  ],
  'components/builder/studio-format-inspector.tsx': [
    [
      "export const STUDIO_FORMAT_NARROW_UX = process.env.NEXT_PUBLIC_STUDIO_FORMAT_NARROW_UX_ENABLED === 'true' // CHAT-GFM-FORMAT-UX\n",
      '',
    ],
    [
      [
        '    <div role="tablist" aria-label="Selected element properties" className={STUDIO_FORMAT_NARROW_UX ? "flex shrink-0 gap-1 overflow-x-auto border-b px-2 py-2" : "flex shrink-0 gap-1 border-b px-3 py-2"}>',
        '      {tabs.map(value=><button key={value} type="button" role="tab" aria-selected={tab === value} onClick={()=>setTab(value)}',
        '        className={STUDIO_FORMAT_NARROW_UX ? "min-w-0 flex-1 shrink-0 whitespace-nowrap rounded-md px-1.5 py-2 text-xs font-medium" : "min-w-0 flex-1 rounded-md px-2 py-2 text-xs font-medium"} style={tab === value ? { background: \'var(--sp-active)\', color: \'var(--sp-ink)\' } : { color: \'var(--sp-muted)\' }}>{value === \'content\' ? \'Content\' : value === \'appearance\' ? \'Appearance\' : value === \'box\' ? \'Box\' : \'Arrange\'}</button>)}',
        '    </div>',
        '',
      ].join('\n'),
      [
        '    <div role="tablist" aria-label="Selected element properties" className="flex shrink-0 gap-1 border-b px-3 py-2">',
        '      {tabs.map(value=><button key={value} type="button" role="tab" aria-selected={tab === value} onClick={()=>setTab(value)}',
        '        className="min-w-0 flex-1 rounded-md px-2 py-2 text-xs font-medium" style={tab === value ? { background: \'var(--sp-active)\', color: \'var(--sp-ink)\' } : { color: \'var(--sp-muted)\' }}>{value === \'content\' ? \'Content\' : value === \'appearance\' ? \'Appearance\' : value === \'box\' ? \'Box\' : \'Arrange\'}</button>)}',
        '    </div>',
        '',
      ].join('\n'),
    ],
    [
      '  return <div className={STUDIO_FORMAT_NARROW_UX ? "space-y-4 p-3" : "space-y-4 p-4"}>\n',
      '  return <div className="space-y-4 p-4">\n',
    ],
    [
      '    <div className="space-y-2">{[[\'color\',\'Text color\',\'setTextBoxColor\'],[\'backgroundColor\',\'Highlight\',\'setTextHighlightColor\'],[\'lineHeight\',\'Line height\',\'setTextBoxLineHeight\']].map(([field,label,command])=><label key={field} className={STUDIO_FORMAT_NARROW_UX ? "flex min-w-0 items-center gap-1.5 text-xs" : "flex min-w-0 items-center gap-2 text-xs"}><span className={STUDIO_FORMAT_NARROW_UX ? "w-20 shrink-0 leading-tight" : "w-24 shrink-0"}>{label}</span><input type="text" aria-label={label} className="min-w-0 flex-1 border px-2 py-1.5" value={draft[field as keyof typeof draft]} placeholder="Not read" disabled={!allowed(command as StudioFormatCommand)} onChange={event=>update(field as keyof typeof draft,event.target.value)} onBlur={()=>{const value=draft[field as keyof typeof draft];if(value.trim() && value !== (target.formatting?.[field as \'color\'|\'backgroundColor\'|\'lineHeight\'] ?? \'\'))void call(command as StudioFormatCommand,field===\'lineHeight\'?{lineHeight:value}:{color:value,themeBinding:null})}}/></label>)}</div>\n',
      '    <div className="space-y-2">{[[\'color\',\'Text color\',\'setTextBoxColor\'],[\'backgroundColor\',\'Highlight\',\'setTextHighlightColor\'],[\'lineHeight\',\'Line height\',\'setTextBoxLineHeight\']].map(([field,label,command])=><label key={field} className="flex min-w-0 items-center gap-2 text-xs"><span className="w-24 shrink-0">{label}</span><input type="text" aria-label={label} className="min-w-0 flex-1 border px-2 py-1.5" value={draft[field as keyof typeof draft]} placeholder="Not read" disabled={!allowed(command as StudioFormatCommand)} onChange={event=>update(field as keyof typeof draft,event.target.value)} onBlur={()=>{const value=draft[field as keyof typeof draft];if(value.trim() && value !== (target.formatting?.[field as \'color\'|\'backgroundColor\'|\'lineHeight\'] ?? \'\'))void call(command as StudioFormatCommand,field===\'lineHeight\'?{lineHeight:value}:{color:value,themeBinding:null})}}/></label>)}</div>\n',
    ],
    [
      [
        '  return <div className={STUDIO_FORMAT_NARROW_UX ? "space-y-3 p-3" : "space-y-3 p-4"}><h3 className="text-xs font-semibold">Box</h3>',
        '    {fields.map(([field,label,command])=><label key={field} className={STUDIO_FORMAT_NARROW_UX ? "flex min-w-0 items-center gap-2 text-xs" : "flex min-w-0 items-center gap-3 text-xs"}>',
        '      <span className={STUDIO_FORMAT_NARROW_UX ? "w-20 shrink-0 leading-tight" : "w-24 shrink-0"}>{label}</span><input type="text" aria-label={`Box ${label.toLowerCase()}`} value={draft[field] ?? \'\'} placeholder="Not read" disabled={disabled || !target.supportedCommands.includes(command)}',
        '',
      ].join('\n'),
      [
        '  return <div className="space-y-3 p-4"><h3 className="text-xs font-semibold">Box</h3>',
        '    {fields.map(([field,label,command])=><label key={field} className="flex min-w-0 items-center gap-3 text-xs">',
        '      <span className="w-24 shrink-0">{label}</span><input type="text" aria-label={`Box ${label.toLowerCase()}`} value={draft[field] ?? \'\'} placeholder="Not read" disabled={disabled || !target.supportedCommands.includes(command)}',
        '',
      ].join('\n'),
    ],
  ],
  'scripts/test-studio-arrange.mjs': [
    [
      "const chatGfmFormatUxStrip = await import('./studio-chat-gfm-format-ux-strip.mjs') // CHAT-GFM-FORMAT-UX\n",
      '',
    ],
    [
      "const read = rel => chatParityStrip.stripChatParity(rel, stripChatElementEdit(rel, stripPl62TicketReady(rel, chatGfmFormatUxStrip.stripStudioChatGfmFormatUx(rel, fs.readFileSync(path.join(root, rel), 'utf8'))))) // stacked after #475: LATER-CHANGES: registry read (CHAT-PARITY): chat parity's marked line in the viewer (the Master opener) comes out too, outside #522's strip // CHAT-GFM-FORMAT-UX\n",
      "const read = rel => chatParityStrip.stripChatParity(rel, stripChatElementEdit(rel, stripPl62TicketReady(rel, fs.readFileSync(path.join(root, rel), 'utf8')))) // stacked after #475: LATER-CHANGES: registry read (CHAT-PARITY): chat parity's marked line in the viewer (the Master opener) comes out too, outside #522's strip\n",
    ],
  ],
  'scripts/test-studio-row5-browser-ticket.mjs': [
    [
      "import { stripStudioChatGfmFormatUx } from './studio-chat-gfm-format-ux-strip.mjs' // CHAT-GFM-FORMAT-UX\n",
      '',
    ],
    [
      "const read = rel => stripStudioChatGfmFormatUx(rel, fs.readFileSync(path.join(root, rel), 'utf8')) // CHAT-GFM-FORMAT-UX\n",
      "const read = rel => fs.readFileSync(path.join(root, rel), 'utf8')\n",
    ],
  ],
  'scripts/test-studio-uat-monthly-cap.mjs': [
    [
      "import { stripStudioChatGfmFormatUx } from './studio-chat-gfm-format-ux-strip.mjs' // CHAT-GFM-FORMAT-UX\n",
      '',
    ],
    [
      "const curReg = stripStudioChatGfmFormatUx('scripts/studio-later-changes.mjs', readFileSync('scripts/studio-later-changes.mjs', 'utf8')) // CHAT-GFM-FORMAT-UX\n",
      "const curReg = readFileSync('scripts/studio-later-changes.mjs', 'utf8')\n",
    ],
  ],
}

function takeOut(text, snippet) {
  const at = text.indexOf(snippet)
  return at === -1 ? text : text.slice(0, at) + text.slice(at + snippet.length)
}

export function stripStudioChatGfmFormatUx(rel, text) {
  if (typeof text !== 'string') return text
  if (rel === '.env.example') {
    let out = takeOut(text, '\n' + STUDIO_CHAT_GFM_FORMAT_UX_ENV_BLOCK)
    out = takeOut(out, STUDIO_CHAT_GFM_FORMAT_UX_ENV_BLOCK + '\n')
    out = takeOut(out, STUDIO_CHAT_GFM_FORMAT_UX_ENV_BLOCK)
    return out
  }
  if (rel === 'scripts/studio-later-changes.mjs') {
    let out = text
    for (const line of STUDIO_CHAT_GFM_FORMAT_UX_REGISTRY_LINES) {
      out = takeOut(out, line + '\n')
      out = takeOut(out, line)
    }
    return out
  }
  const hunks = STUDIO_CHAT_GFM_FORMAT_UX_REVERSE_HUNKS[rel]
  if (!hunks) return text
  let out = text
  for (const [added, orig] of hunks) {
    const at = out.indexOf(added)
    if (at !== -1) out = out.slice(0, at) + orig + out.slice(at + added.length)
  }
  return out
}
