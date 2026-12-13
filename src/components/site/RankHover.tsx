'use client'
// The rankings hover (Kyle 2026-12-10: "any time you hover over a wrestler or school, show their ranks everywhere they have
// them" … "make it universal anytime a tagged name shows" … "also … in the match cards"). Wraps any part of a page: over a
// tagged name (a 7 Things link, a hub highlight) or anything marked data-rank-ref="wrestler:<id>" | "school:<id>", a small
// box lists every ranking that wrestler or school holds on the newest published week (GET /api/rankings/hover, cached).
// On a phone there is no hover: the first tap on a tagged name shows the box (with the profile link), a second tap opens it.
import { createContext, useContext, useRef, useState, type ReactNode } from 'react'
import { rankLabel, type TagRank } from '@/lib/sevenThingsShared'

type Rank = TagRank
type Hit = { name: string; ranks: Rank[] } | 'loading' | 'none'

const label = rankLabel   // "State 3rd @ 150", "North I · No. 1", "State 12th P4P" — as the hub writes them

/** the wrestler or school an element stands for, or null */
// everywhere: any link to a wrestler's profile counts (the site-wide wrapper, SiteRankHover)
const WRESTLER_LINK = /\/wrestler\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:[/?#]|$)/i
function refOf(el: Element | null, everywhere = false): { ref: string; el: HTMLElement } | null {
  let hit = el?.closest('[data-rank-ref], mark[data-tag], a.tag-link') as HTMLElement | null
  if (!hit && everywhere) {
    hit = el?.closest('a[href]') as HTMLElement | null
    const m = WRESTLER_LINK.exec(hit?.getAttribute('href') ?? '')
    return hit && m ? { ref: `wrestler:${m[1]}`, el: hit } : null
  }
  if (!hit) return null
  const own = hit.dataset.rankRef ?? hit.dataset.tag
  if (own) return /^(wrestler|school):[\w-]+$/i.test(own) ? { ref: own, el: hit } : null
  const m = /\/(?:boys|girls)\/(wrestler|schools)\/([\w-]+)/.exec(hit.getAttribute('href') ?? '')
  return m ? { ref: `${m[1] === 'schools' ? 'school' : 'wrestler'}:${m[2]}`, el: hit } : null
}

// asOf: a finished dual's day and season — the rankings that stood then (Kyle 2026-12-10: "lock in that days ranking")
// one box at a time: a hover inside another (a 7 Things card in the hub, on the mock) leaves it to the outer one
const Inside = createContext(false)
// everywhere (SiteRankHover, Kyle 2026-12-13: "this was supposed to be anywhere that wrestlers name was listed"): wraps the
// whole public site; a hover over any wrestler link shows the box. It has no gender of its own (the wrestler's is looked
// up), leaves a part of the page that has its own RankHover to that one (a finished dual's locked rankings), and never
// takes over a tap on a phone (a tap opens the profile, as always).
export function SiteRankHover({ children }: { children: ReactNode }) {
  return <RankHover everywhere>{children}</RankHover>
}
export function RankHover({ gender, children, on = true, asOf, everywhere = false }: { gender?: 'M' | 'F'; children: ReactNode; on?: boolean; asOf?: { date: string; season: number }; everywhere?: boolean }) {
  const cache = useRef(new Map<string, Hit>())
  const [tip, setTip] = useState<{ x: number; y: number; ref: string; href: string | null } | null>(null)
  const [, bump] = useState(0)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const touch = useRef(false)
  const nested = useContext(Inside)
  if (!on || (nested && !everywhere)) return <>{children}</>
  const g = gender === 'F' ? 'girls' : 'boys'
  // the site-wide wrapper leaves a part with its own hover alone
  const find = (t: Element) => (everywhere && t.closest('[data-rank-scope]') ? null : refOf(t, everywhere))
  const show = (r: { ref: string; el: HTMLElement }) => {
    const box = r.el.getBoundingClientRect()
    const [kind, id] = r.ref.split(':')
    setTip({ x: box.left, y: box.bottom + 4, ref: r.ref, href: gender ? `/${g}/${kind === 'school' ? 'schools' : 'wrestler'}/${id}` : null })
    if (cache.current.has(r.ref)) return
    cache.current.set(r.ref, 'loading')
    fetch(`/api/rankings/hover?${gender ? `g=${gender}&` : ''}ref=${encodeURIComponent(r.ref)}${asOf ? `&date=${asOf.date}&season=${asOf.season}` : ''}`).then(x => x.json())
      .then(j => cache.current.set(r.ref, j.error ? 'none' : j)).catch(() => cache.current.set(r.ref, 'none'))
      .finally(() => bump(n => n + 1))
  }
  const hit = tip ? cache.current.get(tip.ref) : undefined
  return (
    <Inside.Provider value={everywhere ? nested : true}><div {...(everywhere ? { className: 'contents' } : { 'data-rank-scope': '' })}
      onPointerDown={e => { touch.current = e.pointerType === 'touch' }}
      onMouseOver={e => {
        if (touch.current) return
        if (timer.current) clearTimeout(timer.current)
        const r = find(e.target as Element)
        if (!r) { setTip(null); return }
        timer.current = setTimeout(() => show(r), 250)
      }}
      onMouseLeave={() => { if (timer.current) clearTimeout(timer.current); setTip(null) }}
      onClickCapture={e => {
        if (!touch.current || everywhere) return
        const r = refOf(e.target as Element)
        if (!r) { setTip(null); return }
        if (tip?.ref === r.ref) return          // second tap: follow the link
        e.preventDefault(); e.stopPropagation(); show(r)
      }}
    >
      {children}
      {tip && hit && hit !== 'none' && (
        <div className={`${touch.current ? '' : 'pointer-events-none '}fixed z-50 max-w-xs border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 shadow-lg`}
          style={{ left: Math.max(4, Math.min(tip.x, (typeof window === 'undefined' ? 1000 : window.innerWidth) - 260)), top: tip.y }}>
          {hit === 'loading' ? <span className="text-slate-400">Rankings…</span> : <>
            <p className="font-bold">{hit.name}</p>
            {hit.ranks.length ? hit.ranks.map((r, i) => <p key={i}>{label(r)}</p>) : <p className="text-slate-400">Not ranked</p>}
            {touch.current && tip.href && <a href={tip.href} className="mt-1 block text-blue-700 underline">Open profile</a>}
          </>}
        </div>
      )}
    </div></Inside.Provider>
  )
}
