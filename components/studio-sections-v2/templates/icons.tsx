// The design's own icon set (sections-v2/templates/frame.js P), as a small component.
const P: Record<string, string> = {
  tpl: 'M4 4h16v6H4zM4 14h7v6H4zM15 14h5v6h-5z', up: 'M12 16V5M7 10l5-5 5 5M4 19h16', ch: 'M9 6l6 6-6 6', back: 'M19 12H5M11 6l-6 6 6 6',
  plus: 'M12 5v14M5 12h14', find: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l5 5', x: 'M6 6l12 12M18 6L6 18', lock: 'M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3',
  bin: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13', re: 'M20 11a8 8 0 1 0-2 6M20 5v6h-6', warn: 'M12 4l9 16H3zM12 10v4M12 17h.01', list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  map: 'M6 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM18 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM9 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM8 7l8 2.500M7 8l1.500 8M10.500 17l6-5.500',
  ok: 'M5 12l5 5 9-10', dots: 'M5 11a1 1 0 1 0 0 2 1 1 0 0 0 0-2zM12 11a1 1 0 1 0 0 2 1 1 0 0 0 0-2zM19 11a1 1 0 1 0 0 2 1 1 0 0 0 0-2z',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1', pen: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4', img: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 9h.01', left: 'M15 6l-6 6 6 6',
  plan: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM15.500 8.500l-2 5-5 2 2-5z', eye: 'M3 12c4-7 14-7 18 0-4 7-14 7-18 0zM12 9.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5z',
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z', clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2', deck: 'M3 5h18v11H3zM12 16v4M8 20h8',
}

export function Ic({ n, z = 20 }: { n: keyof typeof P | string; z?: number }) {
  return <svg className="g" width={z} height={z} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={P[n] ?? P.warn} /></svg>
}
