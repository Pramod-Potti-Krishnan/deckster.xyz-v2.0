#!/usr/bin/env python3
"""Studio finish (PK-2012-D): the measured table for the six Studio pages, a MANUAL check (a browser is needed; it is not part of the test suite).
For each page it records, in a real browser at the given window widths: the left x of the heading, the subtitle, the first tab and the first content (text left, via a Range), the content box (x and
width), the title and subtitle sizes, a type-scale probe (section, card, body, caption), the primary button, and the two duplicates (Knowledge's second "Back to Studio", Your details' extra line).
It also prints whether the left edge is the same on every page and every width. Every /api call is mocked in the page, so no back end is needed.

Usage:
  1. Start a local dev server of this repo with a throw-away session (a minted next-auth cookie, service URLs pointed at a dead local port) and the switches you want, e.g.
       NEXT_PUBLIC_STUDIO_V4_SHELL=true NEXT_PUBLIC_STUDIO_V4_TOKENS=true NEXT_PUBLIC_STUDIO_V4_LABELS=true NEXT_PUBLIC_STUDIO_HEADINGS_V2=true NEXT_PUBLIC_STUDIO_FINISH_V2=true
       (+ the four NEXT_PUBLIC_STUDIO_SV2_* switches for the revised sections)
  2. python3 scripts/studio-finish-measure.py --port 3000 --cookie cookie.json --variant old|sv2 --widths 1440,1920,390 --out ./out [--tag after] [--shots]
     cookie.json is {"name": "next-auth.session-token", "value": "<minted>", "domain": "127.0.0.1", "path": "/"}. --shots also saves <page>-<width>-<variant>-<tag>.png.
Needs: python3 and playwright (pip install playwright; playwright install chromium).
"""
import sys, os, json, argparse
from playwright.sync_api import sync_playwright
ap = argparse.ArgumentParser()
ap.add_argument('--port', default='3000'); ap.add_argument('--cookie', required=True); ap.add_argument('--variant', choices=['old', 'sv2'], required=True)
ap.add_argument('--widths', default='1440,1920,390'); ap.add_argument('--out', default='.'); ap.add_argument('--tag', default='after'); ap.add_argument('--shots', action='store_true'); ap.add_argument('--pages', default='')
args = ap.parse_args()
BASE = f'http://127.0.0.1:{args.port}'
COOKIE = json.load(open(args.cookie))
HEIGHTS = {'1440': 900, '1920': 1080, '390': 844, '2000': 1100}
PAGES = {'decks': '/dashboard', 'templates': '/studio/templates', 'themes': '/studio/themes', 'knowledge': '/knowledge', 'intelligence': '/studio/intelligence', 'details': '/studio/details'}
RAW = [('J1-rollout-40-stores.pptx — upload 2026-10-29 14:52 UTC [3f2a9c1e-7b44-4d0a-9f51-2b8e6a1c0d77]', 9, '2026-10-29'),
       ('Q3-board_update.pptx — upload 2026-10-15 09:05 UTC [a1b2c3d4-0000-4000-8000-000000000002]', 12, '2026-10-15'),
       ('Operating model review', 6, '2026-12-02'), ('Board update', 8, '2026-12-14')]
def rows():
    return [{'id': f't{i}', 'name': n, 'created_at': d + 'T10:00:00Z', 'updated_at': d + 'T10:00:00Z', 'slide_count': s, 'usage_count': 0, 'blueprint_generation_method': 'llm', 'blueprint_enrichment_status': 'complete', 'template_purity_status': 'clean'} for i, (n, s, d) in enumerate(RAW)]
def J(b, st=200): return dict(status=st, content_type='application/json', body=json.dumps(b))
def setup(browser, w=None, h=None, dark=None):
    dark = bool(dark)
    ctx = browser.new_context(viewport={'width': w, 'height': h}, color_scheme='dark' if dark else 'light')
    ctx.add_cookies([COOKIE])
    ctx.add_init_script("try{localStorage.setItem('theme','%s')}catch(e){}" % ('dark' if dark else 'light'))
    page = ctx.new_page()
    errs = []
    page.on('pageerror', lambda e: errs.append(str(e)[:200]))
    def api(r):
        u = r.request.url
        if '/api/auth/' in u: return r.fallback()
        if u.split('?')[0].endswith('/api/templates'): return r.fulfill(**J({'templates': rows(), 'count': 4}))
        if '/api/sessions' in u: return r.fulfill(**J({'sessions': [{'id': 's1', 'title': 'Summer plan for store teams', 'slideCount': 12, 'finalPresentationId': 'p1', 'updatedAt': '2026-12-10T10:00:00Z', 'status': 'active'}], 'total': 1}))
        if u.split('?')[0].endswith('/api/knowledge-graph/settings'): return r.fulfill(**J({'subscribed': True, 'cross_session_enabled': True, 'consent_version': 'v2', 'capability': {'source': 'knowledge_graph', 'configured': True, 'available': True}}))
        if u.split('?')[0].endswith('/api/subscription'): return r.fulfill(**J({'tier': 'premium', 'status': 'active', 'subscription': {'tier': 'premium', 'status': 'active'}}))
        if '/api/knowledge-graph/stats' in u: return r.fulfill(**J({'node_count': 42, 'edge_count': 77, 'evidence_count': 130, 'sessions_consolidated': 6, 'nodes_by_type': [{'entity_type': 'topic', 'count': 20}, {'entity_type': 'person', 'count': 9}], 'top_entities': [{'node_id': 'n1', 'name': 'Store rollout', 'entity_type': 'topic', 'salience': 0.9, 'mention_count': 7}], 'last_updated_at': '2026-12-18T10:00:00Z'}))
        if '/api/knowledge-graph/graph' in u: return r.fulfill(**J({'nodes': [{'node_id': 'n1', 'name': 'Store rollout', 'entity_type': 'topic', 'salience': 0.9}], 'edges': []}))
        r.fulfill(**J({}))
    page.route('**/api/**', api)
    page.route('http://127.0.0.1:9/**', lambda r: r.fulfill(**J({})))
    return ctx, page, errs
def skip_intro(page):
    try:
        page.get_by_role('button', name='Skip intro').click(timeout=3000)
        page.wait_for_timeout(1500)
    except Exception:
        pass


CFG = {
 'decks': dict(box='main[data-studio-decks]', content=['[data-studio-decks] > div.grid', '[data-studio-decks] > div:nth-child(2)'], tab='[data-studio-decks] [role=tab]',
    probes=[('section','Folders'),('card','Your library is unavailable'),('body','Retry the library above'),('caption','From your active sessions')]),
 'templates-old': dict(box='main.studio-library', content=['.sl-split'], tab=None,
    probes=[('section','Give every slide a purpose'),('card','A clear purpose connects'),('body','Sketch the narrative you want to reuse'),('caption','Template name')]),
 'themes-old': dict(box='main.studio-library', content=['.sl-split'], tab=None,
    probes=[('section','Your visual identity'),('card','Continue in Studio'),('body','Start with a base'),('caption','Explicit colors stay yours')]),
 'knowledge-old': dict(box='main[data-studio-knowledge]', content=['[data-studio-knowledge] > details','[data-studio-knowledge-role=layout]'], tab=None,
    probes=[('section','Knowledge map'),('card','Follow an idea to its sources'),('body','Select an entity on the map'),('caption','Showing 1 of')]),
 'intelligence-old': dict(box='main.sp-workspace', content=['.sp-intelligence-view'], tab=None,
    probes=[('section','Choose the work you want to do'),('card','Planning & Strategy'),('body','Model assignments and reusable'),('caption','Structure, storyline')]),
 'details': dict(box='main.sp-workspace', content=['.sp-details-layout'], tab='.sp-p2-tabs button',
    probes=[('section','A profile that travels with you.'),('card','Your current account profile'),('body','Your name and photo are saved'),('caption','JPEG, PNG, WebP')]),
 'templates-sv2': dict(box='.sv2-templates', content=['.tp .hd','.tp'], tab='.sv2-templates .tl .tabs button',
    probes=[('card','J1-rollout-40-stores'),('body','4 templates'),('caption','9 slides')]),
 'themes-sv2': dict(box='.sv2-themes', content=['.t2 .cap','.t2 .hd'], tab='.sv2-themes .tl .tabs button',
    probes=[('section','From Deckster'),('card','Corporate Light'),('body','You have not set a default'),('caption','Light slides with navy')]),
 'knowledge-sv2': dict(box='.sv2-knowledge', content=['.kn-body .hero h3'], tab='.sv2-knowledge .tl .tabs button',
    probes=[('section','Connect your sources.'),('card','Google Drive'),('body','When Deckster researches'),('caption','Your own drive and shared drives')]),
 'intelligence-sv2': dict(box='.iv2', content=['.side2 .ls','.side2'], tab=None,
    probes=[('section','Five tasks, five choices'),('card','Planning & Strategy'),('body','Deck planning, story structure'),('caption','Turns your brief into a clear story')]),
}
def cfgkey(page): return page if page in ('decks','details') else f'{page}-{variant}'
JS = '''(cfg) => {
  const vis = e => { if (!e) return false; const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden' }
  const ws = document.querySelector('[data-studio-v4-shell-workspace]')
  const tl = e => { const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT, { acceptNode: n => n.textContent.trim() ? 1 : 2 }); const n = w.nextNode(); if (!n) return null; const r = document.createRange(); r.selectNodeContents(n); const b = r.getBoundingClientRect(); return Math.round(b.left * 10) / 10 }
  const st = e => { const cs = getComputedStyle(e); return { fs: cs.fontSize, lh: cs.lineHeight, fw: cs.fontWeight, ff: cs.fontFamily.split(',')[0].replace(/"/g, ''), color: cs.color } }
  const T = ['[data-studio-deck-heading] h1', '[data-studio-page-title-v2] h1', '.sl-heading h1', '.sp-heading h1', 'h1[data-studio-knowledge-role=title]', '.sv2-intelligence .ih h2']
  const S = ['[data-studio-deck-welcome] > div > p', '[data-studio-page-title-v2] > p', '.sl-heading p:not(.sl-eyebrow)', '.sp-heading > div > p:not(.sp-eyebrow)', '.sk-page-subtitle', '.sv2-intelligence .ih p.mu']
  const res = {}
  for (const s of T) { const e = [...ws.querySelectorAll(s)].find(vis); if (e) { res.title = { sel: s, x: tl(e), y: Math.round(e.getBoundingClientRect().top), text: e.textContent.trim().slice(0, 30), ...st(e) }; break } }
  for (const s of S) { const e = [...ws.querySelectorAll(s)].find(vis); if (e) { res.sub = { sel: s, x: tl(e), y: Math.round(e.getBoundingClientRect().top), ...st(e) }; break } }
  if (cfg.tab) { const e = [...ws.querySelectorAll(cfg.tab)].find(vis); if (e) { res.tab = { x: tl(e), boxx: Math.round(e.getBoundingClientRect().left), n: ws.querySelectorAll(cfg.tab).length, ...st(e) } } }
  for (const s of cfg.content) { const e = [...ws.querySelectorAll(s)].find(vis); if (e) { res.content = { sel: s, x: Math.round(e.getBoundingClientRect().left * 10) / 10, w: Math.round(e.getBoundingClientRect().width) }; break } }
  const b = [...ws.querySelectorAll(cfg.box)].find(vis); if (b) { const cs = getComputedStyle(b), r = b.getBoundingClientRect(); const pl = parseFloat(cs.paddingLeft), pr = parseFloat(cs.paddingRight); res.box = { x: Math.round(r.left), w: Math.round(r.width), contentX: Math.round((r.left + pl) * 10) / 10, contentW: Math.round(r.width - pl - pr), pl, pr } }
  res.scale = {}
  for (const [k, txt] of cfg.probes) { const els = [...ws.querySelectorAll('*')].filter(e => vis(e) && e.children.length === 0 || (vis(e) && [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim().startsWith(txt)))); const e = els.filter(e => [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim().startsWith(txt)))[0]; if (e) res.scale[k] = { text: txt, ...st(e) }; else res.scale[k] = { text: txt, missing: true } }
  res.h1count = [...ws.querySelectorAll('h1')].filter(vis).length
  res.primary = [...ws.querySelectorAll('button, a')].filter(e => vis(e) && /Upload a deck|New Presentation|Make a theme|Review brief|Save reusable|Continue planning/.test(e.textContent)).slice(0, 4).map(e => { const cs = getComputedStyle(e), r = e.getBoundingClientRect(); return { text: e.textContent.trim().slice(0, 24), x: Math.round(r.left), y: Math.round(r.top), right: Math.round(r.right), bg: cs.backgroundColor, color: cs.color, h: Math.round(r.height) } })
  res.backToStudio = [...ws.querySelectorAll('a, button')].filter(e => vis(e) && /Back to Studio/.test(e.textContent)).length
  res.accountLine = [...ws.querySelectorAll('*')].filter(e => vis(e) && e.children.length === 0 && /Account name & photo/.test(e.textContent)).length
  res.scrollW = document.documentElement.scrollWidth; res.clientW = document.documentElement.clientWidth
  return res
}'''

def f(d, *ks):
    for k in ks:
        d = d.get(k) if isinstance(d, dict) else None
    return d
variant = args.variant
keys = args.pages.split(',') if args.pages else list(PAGES)
os.makedirs(args.out, exist_ok=True)
result = {}
with sync_playwright() as p:
    b = p.chromium.launch()
    for w in [int(x) for x in args.widths.split(',')]:
        allm = {}
        for k in keys:
            ctx, page, errs = setup(b, w, HEIGHTS.get(str(w), 900))
            page.goto(BASE + PAGES[k], wait_until='domcontentloaded', timeout=180000)
            page.wait_for_selector('[data-studio-v4-shell-workspace] *', timeout=90000); page.wait_for_timeout(7000); skip_intro(page); page.wait_for_timeout(1500)
            allm[k] = page.evaluate(JS, CFG[cfgkey(k)])
            if args.shots: page.screenshot(path=f'{args.out}/{k}-{w}-{variant}-{args.tag}.png')
            ctx.close()
        result[w] = allm
        print(f'--- width {w} ({variant}, {args.tag})')
        print(f'{"page":14} {"title x":>8} {"sub x":>7} {"tab x":>7} {"content x":>9} {"box w":>6} {"contentW":>8} {"title fs/fw":>12} {"sub fs":>7} {"scrollW>clientW":>16}')
        for k, m in allm.items():
            t, s = m.get('title') or {}, m.get('sub') or {}
            print(f'{k:14} {str(t.get("x")):>8} {str(s.get("x")):>7} {str(f(m,"tab","x")):>7} {str(f(m,"content","x")):>9} {str(f(m,"box","w")):>6} {str(f(m,"box","contentW")):>8} {(t.get("fs","")+"/"+t.get("fw","")):>12} {s.get("fs",""):>7} {str(m.get("scrollW", 0) > m.get("clientW", 0)):>16}')
        xs = {k: [f(m, 'title', 'x'), f(m, 'sub', 'x'), f(m, 'tab', 'x'), f(m, 'content', 'x')] for k, m in allm.items()}
        flat = [round(v) for vs in xs.values() for v in vs if v is not None]
        print('left edge equal on every page:', len(set(flat)) == 1, sorted(set(flat)))
    b.close()
json.dump(result, open(f'{args.out}/measure-{variant}-{args.tag}.json', 'w'), indent=1)
