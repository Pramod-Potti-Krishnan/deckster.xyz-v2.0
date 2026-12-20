"use client"
// Templates, revised section: the only module the Templates page imports. NEXT_PUBLIC_STUDIO_SV2_TEMPLATES (exact "true", Studio shell only),
// default off. The literal checks below let the bundler drop the dynamic import when the flag is off at build time, so an off build carries
// none of the section's code or CSS; the page also guards with studioSv2On('templates').
import dynamic from 'next/dynamic'
import type { ComponentType } from 'react'

const Nothing = () => null

export const Sv2TemplatesEntry: ComponentType =
  process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' && process.env.NEXT_PUBLIC_STUDIO_SV2_TEMPLATES === 'true'
    ? dynamic(() => import('./sv2-templates').then(mod => mod.Sv2Templates), { ssr: false })
    : Nothing
