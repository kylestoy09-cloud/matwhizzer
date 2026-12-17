'use client'
// The two sponsor windows of a page (Kyle 2026-12-17; rules in src/lib/sponsorPages.ts, "Two banners"): the Mat Whizzer
// window and the school window, each changing its own banner every `seconds`, each put where Sponsor Banners → Page
// Layout says. A place is counted in blocks of the page from its top or its bottom, so the windows are slipped between
// the page's own blocks once it has drawn (the page's code is not touched). `placing` is the Page Layout tool looking at
// the real page in a frame: both windows always show, with buttons to move and hide them, and each change is told to
// the tool (window.parent), which saves it.
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { Ad, AdFeed, Placement, SchoolThanks } from '@/lib/sponsorPages'

const MINE = 'data-sponsor-window'

/** the page's blocks: the children of its content column. A wrapper that only holds one thing is looked inside; when
 *  that leaves three blocks or fewer, a plain stacked block is opened one level so there is room to choose. */
function pageBlocks(main: HTMLElement): { root: HTMLElement; kids: HTMLElement[] }[] {
  const shown = (e: Element): e is HTMLElement => {
    if (!(e instanceof HTMLElement) || e.hasAttribute(MINE) || e.hasAttribute('data-sponsor-banner')) return false
    if (/^(SCRIPT|STYLE|LINK|TEMPLATE|NOSCRIPT)$/.test(e.tagName)) return false
    const cs = getComputedStyle(e)
    return cs.display !== 'none' && cs.display !== 'contents' && cs.position !== 'fixed' && cs.position !== 'absolute' && e.offsetHeight > 0
  }
  const stacked = (e: HTMLElement) => { const cs = getComputedStyle(e); return /^(block|flow-root)$/.test(cs.display) || (cs.display === 'flex' && cs.flexDirection.startsWith('column')) }
  const kidsOf = (e: HTMLElement) => [...e.children].filter(shown)
  // a wrapper that draws nothing itself (display: contents, as the site's own page wrapper is) is stepped through
  const through = (e: HTMLElement): HTMLElement => {
    for (let i = 0; i < 4 && !kidsOf(e).length; i++) {
      const c = [...e.children].filter((x): x is HTMLElement => x instanceof HTMLElement && !x.hasAttribute(MINE) && getComputedStyle(x).display === 'contents')
      if (c.length !== 1) break
      e = c[0]
    }
    return e
  }
  let root = through(main), kids = kidsOf(root)
  for (let i = 0; i < 6 && kids.length === 1 && /^(DIV|SECTION|ARTICLE)$/.test(kids[0].tagName) && stacked(kids[0]) && kidsOf(through(kids[0])).length; i++) { root = through(kids[0]); kids = kidsOf(root) }
  const out: { root: HTMLElement; kids: HTMLElement[] }[] = []
  for (const k of kids) {
    const inner = kids.length <= 3 && /^(DIV|SECTION|ARTICLE)$/.test(k.tagName) && stacked(k) ? kidsOf(k) : []
    if (inner.length >= 2) out.push({ root: k, kids: inner }); else out.push({ root, kids: [k] })
  }
  return out.length ? out : [{ root, kids: [] }]
}
/** every gap a window can sit in, top to bottom: before `before` inside `root` (null = at the end of `root`) */
function gaps(main: HTMLElement): { root: HTMLElement; before: HTMLElement | null }[] {
  const g: { root: HTMLElement; before: HTMLElement | null }[] = []
  const groups = pageBlocks(main)
  groups.forEach((grp, gi) => {
    for (const k of grp.kids) g.push({ root: grp.root, before: k })
    const next = groups[gi + 1]
    // the end of an opened block is the same gap as the start of what follows it
    if (!next) { const last = grp.kids[grp.kids.length - 1]; g.push({ root: last ? (last.parentElement as HTMLElement) : grp.root, before: null }) }
  })
  return g
}
const gapOf = (p: Placement, n: number) => Math.max(0, Math.min(n - 1, p.from === 'top' ? p.n : n - 1 - p.n))
const placeOf = (gap: number, n: number): Placement => (gap <= (n - 1) / 2 ? { from: 'top', n: gap } : { from: 'bottom', n: n - 1 - gap })

/** one banner after another in a window: every `seconds`, starting anywhere */
function useTurns<T>(items: T[], seconds: number, key: string): { item: T | null; tick: number } {
  const [i, setI] = useState(0)
  useEffect(() => {
    setI(Math.floor(Math.random() * 1000))
    if (items.length < 2) return
    const iv = setInterval(() => setI(x => x + 1), seconds * 1000)
    return () => clearInterval(iv)
  }, [key, seconds, items.length])
  return { item: items.length ? items[i % items.length] : null, tick: i }
}

export function SponsorWindows({ feed, placing, main, layoutKey, renderAd, renderThanks, onShown }: {
  feed: AdFeed; placing: boolean; main: HTMLElement; layoutKey: string
  renderAd: (ad: Ad) => ReactNode; renderThanks: (ad: Ad, school: SchoolThanks) => ReactNode; onShown: (ad: Ad) => void
}) {
  const lay = feed.layout!
  const [place, setPlace] = useState({ whizzer: lay.whizzer, school: lay.school })
  useEffect(() => { setPlace({ whizzer: lay.whizzer, school: lay.school }) }, [lay.whizzer, lay.school])
  // the school window: every sponsor of every school of the page, shuffled once, each with its school's thank-you bar
  const [schoolAds, setSchoolAds] = useState<{ ad: Ad; thanks?: SchoolThanks }[]>([])
  useEffect(() => { setSchoolAds(feed.schools.flatMap(s => s.ads.map(ad => ({ ad, thanks: s.thanks }))).sort(() => Math.random() - 0.5)) }, [feed])
  const w = useTurns(feed.whizzer, lay.seconds, `w${feed.whizzer.map(a => a.id).join()}`)
  const s = useTurns(schoolAds, lay.seconds, `s${schoolAds.map(a => a.ad.id).join()}`)
  useEffect(() => { if (w.item && !placing && !place.whizzer.off) onShown(w.item) }, [w.item, w.tick]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (s.item && !placing && !place.school.off) onShown(s.item.ad) }, [s.item, s.tick]) // eslint-disable-line react-hooks/exhaustive-deps

  // the two holders, made once and moved between the page's blocks
  const [box, setBox] = useState<{ w: HTMLElement; s: HTMLElement } | null>(null)
  const [count, setCount] = useState(2)
  useEffect(() => {
    const mk = (k: string) => { const d = document.createElement('div'); d.setAttribute(MINE, k); return d }
    const b = { w: mk('whizzer'), s: mk('school') }
    setBox(b)
    return () => { b.w.remove(); b.s.remove() }
  }, [])
  const showW = placing || (!place.whizzer.off && !!w.item), showS = placing || (!place.school.off && !!s.item)
  const settle = useCallback(() => {
    if (!box || !main.isConnected) return
    const g = gaps(main)
    setCount(g.length)
    const gw = gapOf(place.whizzer, g.length)
    const gs = Math.max(gw, gapOf(place.school, g.length))   // Whizzer is never under the school
    const put = (el: HTMLElement, root: HTMLElement, before: Element | null, on: boolean) => {
      if (!on) { if (el.isConnected) el.remove(); return }
      if (el.parentElement === root && el.nextElementSibling === before) return
      try { root.insertBefore(el, before) } catch { /* the page changed under us: the next look fixes it */ }
    }
    put(box.s, g[gs].root, g[gs].before, showS)
    // in the same gap the Whizzer window sits just above the school window
    if (gw === gs && showS) put(box.w, g[gs].root, box.s, showW); else put(box.w, g[gw].root, g[gw].before, showW)
  }, [box, main, place, showW, showS])
  useEffect(() => {
    settle()
    let t: ReturnType<typeof setTimeout> | null = null
    const mo = new MutationObserver(ms => {
      if (ms.every(m => (m.target as Element).closest?.(`[${MINE}]`) || [...m.addedNodes, ...m.removedNodes].every(n => n instanceof Element && n.hasAttribute(MINE)))) return
      if (t) clearTimeout(t)
      t = setTimeout(settle, 250)
    })
    mo.observe(main, { childList: true, subtree: true })
    return () => { mo.disconnect(); if (t) clearTimeout(t) }
  }, [settle, main])

  // the Page Layout tool: move a window a block up or down, hide it, and tell the tool
  const move = (who: 'whizzer' | 'school', by: number) => {
    const n = count
    let gw = gapOf(place.whizzer, n), gs = gapOf(place.school, n)
    if (who === 'whizzer') gw = Math.max(0, Math.min(n - 1, gw + by)); else gs = Math.max(0, Math.min(n - 1, gs + by))
    if (gs < gw) { if (who === 'whizzer') gs = gw; else gw = gs }
    tell({ whizzer: { ...placeOf(gw, n), ...(place.whizzer.off ? { off: true } : {}) }, school: { ...placeOf(gs, n), ...(place.school.off ? { off: true } : {}) } })
  }
  const tell = (next: { whizzer: Placement; school: Placement }) => {
    setPlace(next)
    try { window.parent.postMessage({ type: 'mw-sponsor-place', page: layoutKey, layout: next }, window.location.origin) } catch { /* not in the tool */ }
  }
  const bar = (who: 'whizzer' | 'school') => {
    const p = place[who], n = count, g = gapOf(p, n)
    const btn = 'border border-white/60 px-2 py-0.5 text-xs font-semibold hover:bg-white/20 disabled:opacity-30'
    return (
      <div className={`mx-auto flex w-full max-w-[728px] flex-wrap items-center gap-2 px-2 py-1 text-xs text-white ${who === 'whizzer' ? 'bg-slate-900' : 'bg-emerald-800'}`}>
        <b>{who === 'whizzer' ? 'Mat Whizzer window' : 'School window'}</b>
        <span className="opacity-80">spot {g + 1} of {n}</span>
        <button className={btn} disabled={g === 0} onClick={() => move(who, -1)}>▲ Up</button>
        <button className={btn} disabled={g === n - 1} onClick={() => move(who, 1)}>▼ Down</button>
        <button className={btn} onClick={() => move(who, who === 'whizzer' ? -n : n)}>{who === 'whizzer' ? 'Top' : 'Bottom'}</button>
        <button className={`${btn} ml-auto`} onClick={() => tell({ ...place, [who]: p.off ? { from: p.from, n: p.n } : { ...p, off: true } })}>{p.off ? 'Show on this page' : 'Hide on this page'}</button>
      </div>
    )
  }
  const sample = (name: string, bg: string): Ad => ({ id: `sample-${name}`, name, link: null, img_phone: null, img: `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="728" height="90"><rect width="100%" height="100%" fill="${bg}"/><text x="50%" y="54%" font-family="Arial, sans-serif" font-size="30" font-weight="700" fill="#fff" text-anchor="middle" dominant-baseline="middle">${name}</text></svg>`)}` })
  if (!box) return null
  const win = (who: 'whizzer' | 'school', ad: Ad | null, thanks?: SchoolThanks) => {
    const off = place[who].off
    return (
      <div className="px-3 py-2" data-sponsor-banner={layoutKey}>
        {placing && bar(who)}
        <div className={placing && off ? 'opacity-25' : undefined}>
          {ad ? renderAd(ad) : placing ? renderAd(sample(who === 'whizzer' ? 'Mat Whizzer sponsor' : 'School sponsor', who === 'whizzer' ? '#0f172a' : '#14532d')) : null}
          {ad && thanks && renderThanks(ad, thanks)}
        </div>
      </div>
    )
  }
  return (
    <>
      {showW && createPortal(win('whizzer', w.item), box.w)}
      {showS && createPortal(win('school', s.item?.ad ?? null, s.item?.thanks), box.s)}
    </>
  )
}
