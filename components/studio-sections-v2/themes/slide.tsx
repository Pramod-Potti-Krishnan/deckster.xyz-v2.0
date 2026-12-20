"use client"
// One slide in a theme, drawn from the theme's real colours and fonts (the design's sd()). Used for covers, the five-slide strip, the large view and the make-a-theme preview.
import { useState, type CSSProperties } from 'react'
import { at, con, far, fit, lab, on } from './colour'
import { isSerif, pal, type SlideForm, type SlideKind } from './model'
import type { Sv2Theme } from './ship-themes'

export type SlidePart = '' | 'cover' | 'stitle' | 'sub' | 'head' | 'body' | 'main' | 'chart' | 'ground' | 'foot'
const SITE: [string, number][] = [['Ridge', 74], ['Harbour', 61], ['Vale', 58], ['Kestrel', 49], ['Moor', 41], ['Dune', 33]]
const BOXES = [
  ['Grid connection', 'Ridge phase 2 connects three months later than planned.', 'Ask for an export cap', 'The connection moved from November to February.', 'Added capacity at Ridge, the largest site.'],
  ['Cell supply', 'The winter build depends on one supplier of battery cells.', 'Sign a second supplier', 'Construction at Kestrel starts in November.', 'The biggest project in the pipeline.'],
  ['Winter prices', 'Lower price gaps mean each cycle earns less this winter.', 'Move to fixed contracts', 'The price gap fell by a third since the summer.', 'Over half of the revenue each quarter.'],
]
const ROWS = [['Average price ($ per MWh)', '71', '58', '+22%'], ['Energy sold (MWh)', '412', '160', '+158%'], ['Revenue ($)', '26,198', '9,150', '+186%'], ['Sites running', '3', '1', '+2']]
const POINTS = [
  ['Paid for being ready', 'The income arrives every month, whatever the daily price does. That covers the fixed costs of all three sites.'],
  ['Known in advance', 'The 2027 price is already agreed, so next year can be planned now and not guessed from one week to the next.'],
  ['Two sites first', 'Harbour and Vale move in December. Ridge follows once its second connection is live in February.'],
]
const PICTURE_SRC = '/sv2/themes/photo.jpg'
const q = (n: string) => `'${n}',${isSerif(n) ? 'Georgia,serif' : 'Inter,sans-serif'}`

/** A logo image the person's brand details link to; it sits where Layout draws the logo. Hidden when it cannot load. */
function Logo({ src }: { src: string }) {
  const [bad, setBad] = useState<string | null>(null)
  if (bad === src) return null
  // eslint-disable-next-line @next/next/no-img-element
  return <span className="lo"><img className="lo-img" src={src} alt="" referrerPolicy="no-referrer" onError={() => setBad(src)} /></span>
}

export function Sv2Slide({ k, t, form = 'light', part = '' }: { k: SlideKind; t: Sv2Theme; form?: SlideForm; part?: SlidePart }) {
  const p = pal(t, form), tx = fit(p.pr, p.bg), txs = fit(p.pr, p.sf), mu = fit(p.mu, p.bg), mus = fit(p.mu, p.sf)
  const v = {
    '--sb': p.bg, '--ss': p.sf, '--sl': p.bd, '--si': p.ink, '--sm': mu, '--sms': mus, '--st': tx, '--sts': txs, '--sp': p.pr, '--spo': on(p.pr),
    '--sa': far(p.ac, p.hb) < 0.15 ? at(p.ac, 0.8) : p.ac,
    '--pn': far(p.pr, p.hb) < 0.14 || con(p.pr, p.hb) > 9 ? at(p.hb, Math.min(0.5, lab(p.hb)[0] + 0.13)) : p.pr,
    '--hb': p.hb, '--hi': fit(p.hi, p.hb), '--hs': fit(p.hs, p.hb), '--df': q(t.df), '--hf': q(t.hf), '--bf': q(t.bf), '--dw': isSerif(t.df) ? 700 : 800,
  } as CSSProperties
  const foot = <footer className="p-foot">{t.logo ? <Logo src={t.logo} /> : null}<span>{t.foot || 'Q3 2026 board update'}</span>{t.conf ? <span>{t.conf}</span> : null}<i>{({ text: 2, chart: 3, table: 4, picture: 5 } as Record<string, number>)[k] || ''}</i></footer>
  const hd = (a: string, b: string) => <><h5 className="p-stitle">{a}</h5><h6 className="p-sub">{b}</h6></>
  const body = {
    title: () => <><i className="cb p-main" />{t.logo ? <div className="lg p-foot"><Logo src={t.logo} /></div> : null}<div className="cv"><h4 className="p-cover">Q3 2026 board update: battery energy storage</h4><h6 className="p-cover">Revenue beat the plan by 12% across three sites</h6></div></>,
    text: () => <>{hd('Three things put the winter plan at risk', 'Each one has an owner and a next step')}<div className="c3">{BOXES.map((c, i) => <div className="bx" key={c[0]} style={{ borderTopColor: p.ch[i % p.ch.length] }}><b className="p-head">{c[0]}</b><p className="p-body">{c[1]}</p><p className="p-body"><em>What changed</em>{c[3]}</p><p className="p-body"><em>What it affects</em>{c[4]}</p><strong className="p-main">{c[2]}</strong></div>)}</div>{foot}</>,
    chart: () => <>{hd('Ridge earns the most from every unit of energy', 'Revenue per MWh by site, in dollars')}<div className="cht p-chart">{SITE.slice(0, Math.max(3, p.ch.length)).map((s, i) => <div key={s[0]}><b>${s[1]}</b><u style={{ height: `${s[1]}%`, background: fit(p.ch[i % p.ch.length], p.bg, 1.35) }} /><span>{s[0]}</span></div>)}</div>{foot}</>,
    table: () => <>{hd('Two new sites lifted revenue in the third quarter', 'Third quarter against second quarter')}<table><tbody><tr className="p-main"><th>Measure</th><th>Q3</th><th>Q2</th><th>Change</th></tr>{ROWS.map(r => <tr key={r[0]}>{r.map((c, i) => <td key={i} className={i === 3 ? 'p-main' : 'p-body'}>{c}</td>)}</tr>)}</tbody></table>{foot}</>,
    picture: () => <>{/* eslint-disable-next-line @next/next/no-img-element */}<img className="pho" src={PICTURE_SRC} alt="" /><div className="tx">{hd('Fixed contracts steady the winter income', 'What changes from December')}<ul>{POINTS.map(r => <li key={r[0]}><b className="p-head">{r[0]}</b><span className="p-body">{r[1]}</span></li>)}</ul></div>{foot}</>,
  }[k]
  return <span className={`sd k-${k}${part ? ` mk m-${part}` : ''}`} style={v}><span className="in2">{body()}</span></span>
}
