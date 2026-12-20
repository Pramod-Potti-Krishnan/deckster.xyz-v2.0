// The design's own line icons (sections-v2/frame.js), by name.
const P: Record<string, string> = {
  back: 'M19 12H5M11 6l-6 6 6 6', plus: 'M12 5v14M5 12h14', find: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l5 5', x: 'M6 6l12 12M18 6L6 18',
  warn: 'M12 4l9 16H3zM12 10v4M12 17h.01', re: 'M20 11a8 8 0 1 0-2 6M20 5v6h-6', ok: 'M5 12l5 5 9-10',
  star: 'M12 4l2.500 5.200 5.700.7-4.200 3.900 1.100 5.600L12 16.600 6.900 19.400 8 13.800 3.800 9.900l5.700-.7z', dots: 'M5 11a1 1 0 1 0 0 2 1 1 0 0 0 0-2zM12 11a1 1 0 1 0 0 2 1 1 0 0 0 0-2zM19 11a1 1 0 1 0 0 2 1 1 0 0 0 0-2z',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1', pen: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4', bin: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13', img: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 9h.01',
  left: 'M15 6l-6 6 6 6', ch: 'M9 6l6 6-6 6', deck: 'M3 5h18v11H3zM12 16v4M8 20h8',
}
export function Ic({ n, z = 20 }: { n: keyof typeof P; z?: number }) {
  return <svg className="g" width={z} height={z} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={P[n]} /></svg>
}
