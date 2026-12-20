"use client"
// Icon paths copied from the design (sections-v2/knowledge/frame.js). Decorative: aria-hidden.
const P = {
  brain: "M12 5a3 3 0 0 0-6 .2A3.500 3.500 0 0 0 4 11a3.500 3.500 0 0 0 1 6 3.500 3.500 0 0 0 7 1zM12 5a3 3 0 0 1 6 .2A3.500 3.500 0 0 1 20 11a3.500 3.500 0 0 1-1 6 3.500 3.500 0 0 1-7 1z",
  drive: "M9 4h6l6 10-3 6H6l-3-6zM9 4l6 10h6M3 14h12",
  folder: "M3 6h6l2 2h10v11H3z",
  grid: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  layers: "M12 3l9 5-9 5-9-5zM3 13l9 5 9-5",
  deck: "M3 5h18v11H3zM12 16v4M8 20h8",
  web: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18",
  lock: "M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3",
  ok: "M5 12l5 5 9-10",
  x: "M6 6l12 12M18 6L6 18",
  plus: "M12 5v14M5 12h14",
  find: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l5 5",
  back: "M19 12H5M11 6l-6 6 6 6",
  ch: "M9 6l6 6-6 6",
  pause: "M9 5v14M15 5v14",
  play: "M8 5l11 7-11 7z",
  re: "M20 11a8 8 0 1 0-2 6M20 5v6h-6",
  warn: "M12 4l9 16H3zM12 10v4M12 17h.01",
  file: "M6 3h8l4 4v14H6zM14 3v4h4M9 13h6M9 17h6",
  star: "M12 4l2.500 5.200 5.700.7-4.200 3.900 1.100 5.600L12 16.600 6.900 19.400 8 13.800 3.800 9.900l5.700-.7z",
  eye: "M3 12c4-7 14-7 18 0-4 7-14 7-18 0zM12 9.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5z",
  up: "M12 16V5M7 10l5-5 5 5M4 19h16",
  copy: "M9 9h11v11H9zM5 15H4V4h11v1",
} as const
export type IconName = keyof typeof P
export function Ic({ n, z = 20 }: { n: IconName; z?: number }) {
  return <svg className="g" width={z} height={z} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={P[n]} /></svg>
}
