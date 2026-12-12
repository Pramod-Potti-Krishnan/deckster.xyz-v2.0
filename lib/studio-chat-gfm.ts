// OWNER-G: Default-OFF flags and pure presentation helpers for Director Chat GFM rendering
// (NEXT_PUBLIC_STUDIO_CHAT_GFM_ENABLED) and 320px Format Inspector narrow-pane UX
// (NEXT_PUBLIC_STUDIO_FORMAT_NARROW_UX_ENABLED). Exact string 'true' enables each; default OFF.

export const STUDIO_CHAT_GFM_FLAG = 'NEXT_PUBLIC_STUDIO_CHAT_GFM_ENABLED'
export const STUDIO_FORMAT_NARROW_UX_FLAG = 'NEXT_PUBLIC_STUDIO_FORMAT_NARROW_UX_ENABLED'

export function isStudioChatGfmEnabled(
  env: Record<string, string | undefined> | null | undefined = process.env,
): boolean {
  return Boolean(env && env.NEXT_PUBLIC_STUDIO_CHAT_GFM_ENABLED === 'true')
}

export function isStudioFormatNarrowUxEnabled(
  env: Record<string, string | undefined> | null | undefined = process.env,
): boolean {
  return Boolean(env && env.NEXT_PUBLIC_STUDIO_FORMAT_NARROW_UX_ENABLED === 'true')
}

export const STUDIO_CHAT_GFM_ENABLED =
  process.env.NEXT_PUBLIC_STUDIO_CHAT_GFM_ENABLED === 'true'

export const STUDIO_FORMAT_NARROW_UX_ENABLED =
  process.env.NEXT_PUBLIC_STUDIO_FORMAT_NARROW_UX_ENABLED === 'true'

/** Accessible Tailwind class tokens for Director GFM markdown elements when NEXT_PUBLIC_STUDIO_CHAT_GFM_ENABLED === 'true'. */
export const STUDIO_CHAT_GFM_CLASSES = {
  tableWrapper: 'my-1.5 max-w-full overflow-x-auto rounded border border-gray-200 dark:border-slate-700',
  table: 'w-full border-collapse text-left text-[11px] leading-snug',
  thead: 'bg-gray-50 dark:bg-slate-800/80 border-b border-gray-200 dark:border-slate-700',
  th: 'px-2 py-1 font-semibold text-gray-900 dark:text-slate-100 whitespace-nowrap',
  td: 'px-2 py-1 border-t border-gray-100 dark:border-slate-800 align-top',
  ol: 'list-decimal pl-4 mb-1 space-y-0.5',
  codeInline: 'rounded bg-gray-100 dark:bg-slate-800 px-1 py-0.5 font-mono text-[11px] text-gray-800 dark:text-slate-100',
  codeBlock: 'font-mono text-[11px]',
  blockquote: 'border-l-2 border-gray-300 dark:border-slate-600 pl-2.5 my-1 text-gray-600 dark:text-slate-300 italic',
} as const

/** Exact baseline vs 320px narrow-pane classes for StudioFormatInspector. */
export const STUDIO_FORMAT_NARROW_UX_CLASSES = {
  off: {
    tablist: 'flex shrink-0 gap-1 border-b px-3 py-2',
    tabButton: 'min-w-0 flex-1 rounded-md px-2 py-2 text-xs font-medium',
    appearanceContainer: 'space-y-4 p-4',
    typographyRow: 'flex min-w-0 items-center gap-2 text-xs',
    typographyLabel: 'w-24 shrink-0',
    boxContainer: 'space-y-3 p-4',
    boxRow: 'flex min-w-0 items-center gap-3 text-xs',
    boxLabel: 'w-24 shrink-0',
  },
  on: {
    tablist: 'flex shrink-0 gap-1 overflow-x-auto border-b px-2 py-2',
    tabButton: 'min-w-0 flex-1 shrink-0 whitespace-nowrap rounded-md px-1.5 py-2 text-xs font-medium',
    appearanceContainer: 'space-y-4 p-3',
    typographyRow: 'flex min-w-0 items-center gap-1.5 text-xs',
    typographyLabel: 'w-20 shrink-0 leading-tight',
    boxContainer: 'space-y-3 p-3',
    boxRow: 'flex min-w-0 items-center gap-2 text-xs',
    boxLabel: 'w-20 shrink-0 leading-tight',
  },
} as const

export function studioFormatNarrowUxClasses(enabled: boolean) {
  return enabled ? STUDIO_FORMAT_NARROW_UX_CLASSES.on : STUDIO_FORMAT_NARROW_UX_CLASSES.off
}
