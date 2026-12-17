import { companionName, DEFAULT_COMPANION } from '@/lib/studio-voice-call-ui'

import './companion-qa-helper.css'

const STOCK_HELPER_NAME = companionName(DEFAULT_COMPANION)
export const STOCK_HELPER_PROMPT = `Ask ${STOCK_HELPER_NAME}`

export function CompanionQaHelper() {
  return (
    <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
      <img
        src={`/companions/${DEFAULT_COMPANION}/icon-64.webp`}
        alt=""
        width={40}
        height={40}
        className="shrink-0 rounded-full"
      />
      <span>{STOCK_HELPER_NAME}</span>
    </div>
  )
}
