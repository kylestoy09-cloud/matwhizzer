'use client'
// The home page score ticker (Kyle 2026-12-04: Concept A's score bar "exactly how it is", with real data). The first
// box: a filter (Top 25 / North I / North II / Central / South; it opens on the signed-in fan's school's section, else
// Top 25), SCORES · N duals, and the day with ‹ › to the days before and after that have duals. The day it opens on
// follows the 3 PM rule (src/lib/scoreboard.ts). Each tile opens the dual's match card / result.
import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { createSupabaseBrowser } from '@/lib/supabase/client'
import type { Scoreboard, ScoreFilter } from '@/lib/scoreboard'

const OPTIONS: { v: ScoreFilter; label: string }[] = [
  { v: 'all', label: 'All' }, { v: 'top25', label: 'Top 25' }, { v: 'North I', label: 'North I' }, { v: 'North II', label: 'North II' }, { v: 'Central', label: 'Central' }, { v: 'South', label: 'South' },
]
const dayLabel = (d: string) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })

// showRanks (Kyle 2026-12-06): each ranked school's place in front of its name — State rank with All / Top 25, sectional rank
// with a section, a school from another section followed by its section (Kyle 2026-12-10)
// mine (Kyle 2026-12-06, mock first): the fan's schools — their school, followed schools, followed wrestlers' schools —
// first and lit up (boys light blue, girls light rose) so they stand out
// demoMine: the Aesthetic Tool's preview — these schools shown as if the fan follows them
// tournaments (Kyle 2026-12-13; live the same day, "looks good, ship it"): the day's tournaments, each a box the size of a dual's that opens its page,
// after the duals; "Tournaments" in the filter shows only them
export function ScoreTicker({ gender = 'M', showRanks = false, mine = false, demoMine, tournaments = false }: { gender?: 'M' | 'F'; showRanks?: boolean; mine?: boolean; demoMine?: number[]; tournaments?: boolean }) {
  const [fetchedMine, setMineIds] = useState<number[]>([])
  const mineIds = demoMine ?? fetchedMine
  // each of the fan's schools in its own colors (Kyle 2026-12-06): the lighter school color fills the box, the darker
  // one borders it; the text is dark or white, whichever reads on the fill
  const [palette, setPalette] = useState<Record<number, { fill: string; border: string; text: string; muted: string }>>({})
  useEffect(() => {
    if (!mineIds.length) return
    const hex = (c: unknown) => (typeof c === 'string' && /^#?[0-9a-f]{6}$/i.test(c.trim()) ? (c.trim().startsWith('#') ? c.trim() : `#${c.trim()}`) : null)
    const lum = (h: string) => { const [r, g, b] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
    createSupabaseBrowser().from('schools').select('id, color_primary, color_secondary, color_tertiary, primary_color, secondary_color').in('id', mineIds).then(({ data }) => {
      const out: Record<number, { fill: string; border: string; text: string; muted: string }> = {}
      for (const s of data ?? []) {
        // the school's colors without white / near-white (nearly every school lists white third)
        const cs = [...new Set([s.color_primary, s.color_secondary, s.color_tertiary, s.primary_color, s.secondary_color].map(hex).filter((x): x is string => !!x).map(x => x.toLowerCase()))].filter(x => lum(x) < 0.85).sort((a, b) => lum(b) - lum(a))
        if (!cs.length) continue
        const fill = cs[0], border = cs[cs.length - 1] === fill ? '#0c1729' : cs[cs.length - 1]
        const light = lum(fill) > 0.4
        out[s.id as number] = { fill, border, text: light ? '#0f172a' : '#ffffff', muted: light ? '#475569' : '#cbd5e1' }
      }
      setPalette(out)
    })
  }, [mineIds.join(',')])   // eslint-disable-line react-hooks/exhaustive-deps
  // the fan's follows change in Settings or with a Follow button: re-read them (Kyle 2026-12-06: the ticker sits in the
  // header, which stays loaded page to page, so it kept the list from before)
  const [followsV, setFollowsV] = useState(0)
  useEffect(() => { const f = () => setFollowsV(v => v + 1); window.addEventListener('mw-follows', f); return () => window.removeEventListener('mw-follows', f) }, [])
  useEffect(() => { if (mine && !demoMine) fetch(`/api/me/schools?gender=${gender}`, { cache: 'no-store' }).then(r => r.json()).then(d => setMineIds(d.ids ?? [])).catch(() => {}) }, [mine, gender, demoMine, followsV])
  const [filter, setFilter] = useState<ScoreFilter | null>(null)
  const [date, setDate] = useState<string | null>(null)
  const [sb, setSb] = useState<Scoreboard | null>(null)
  // the fan's favorite school, then the ones they follow: their duals always first (Kyle 2026-12-04)
  const [pin, setPin] = useState<number[]>([])
  // the fan's settings: their school's section, else Top 25 — re-read when follows change, unless they picked a filter
  const picked = useRef(false)
  useEffect(() => {
    const supabase = createSupabaseBrowser()
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return setFilter(f => (picked.current && f ? f : 'top25'))
      const { data: u } = await supabase.from('users').select('primary_school_id, followed_school_ids').eq('id', data.user.id).maybeSingle()
      setPin([...new Set([...(u?.primary_school_id ? [u.primary_school_id as number] : []), ...((u?.followed_school_ids ?? []) as number[])])])
      // the default section: their school's, else the school they followed last (Kyle 2026-12-06: "when you select a
      // school to follow, that school's section should be the default setting for the score board")
      const followed = (u?.followed_school_ids ?? []) as number[]
      const home = (u?.primary_school_id as number | null) ?? followed[followed.length - 1] ?? null
      if (!home) return setFilter(f => (picked.current && f ? f : 'top25'))
      const { data: s } = await supabase.from('schools').select('section').eq('id', home).maybeSingle()
      setFilter(f => (picked.current && f ? f : OPTIONS.some(o => o.v === s?.section) ? (s!.section as ScoreFilter) : 'top25'))
    }).catch(() => setFilter(f => (picked.current && f ? f : 'top25')))   // keep a picked filter (review 2026-12-06)
  }, [followsV])
  useEffect(() => {
    if (!filter) return
    let off = false
    const pins = mine && mineIds.length ? mineIds : pin
    const url = `/api/scoreboard?gender=${gender}&filter=${encodeURIComponent(filter)}${date ? `&date=${date}` : ''}${pins.length ? `&pin=${pins.join(',')}` : ''}${tournaments ? '&tournaments=1' : ''}`
    // live (Kyle 2026-12-06): refreshes itself — every 15 s while a dual on it is being scored, else every minute;
    // not while the tab is hidden
    let timer: ReturnType<typeof setTimeout> | null = null
    const load = () => fetch(url).then(r => r.json()).then((d: Scoreboard) => {
      if (off) return
      setSb(d)
      timer = setTimeout(tick, d.tiles?.some(t => t.live) ? 15_000 : 60_000)
    }).catch(() => { if (!off) timer = setTimeout(tick, 60_000) })
    const tick = () => { if (off) return; if (document.hidden) { timer = setTimeout(tick, 15_000); return } load() }
    load()
    return () => { off = true; if (timer) clearTimeout(timer) }
  }, [filter, date, gender, pin, mine, mineIds.join(','), tournaments])   // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="bg-[#0c1729] border-b border-[#1e2d48]">
      <div className="flex items-stretch gap-0 overflow-x-auto" style={{ scrollbarWidth: 'none' }}>
        <div className="shrink-0 flex flex-col justify-center gap-0.5 px-3 py-1.5 border-r border-[#1e2d48]">
          <select value={filter ?? 'top25'} onChange={e => { picked.current = true; setFilter(e.target.value as ScoreFilter) }}
            className="bg-[#111f36] text-[10px] font-semibold text-slate-200 border border-[#1e2d48] rounded px-1 py-0.5 focus:outline-none cursor-pointer">
            {OPTIONS.map(o => <option key={o.v} value={o.v}>{o.label}</option>)}
            {tournaments && <option value="tournaments">Tournaments</option>}
          </select>
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-black uppercase tracking-widest text-[#d4192a]">SCORES</span>
            <span className="text-[10px] text-slate-500 whitespace-nowrap">{!sb ? '…' : sb.filter === 'tournaments' ? `${sb.events?.length ?? 0} tournament${sb.events?.length === 1 ? '' : 's'}` : `${sb.tiles.length} dual${sb.tiles.length === 1 ? '' : 's'}${sb.events?.length ? ` · ${sb.events.length} tourn.` : ''}`}</span>
          </div>
          <div className="flex items-center justify-between gap-1 text-[10px] text-slate-400">
            <button disabled={!sb?.prev} onClick={() => sb?.prev && setDate(sb.prev)} className="px-1 hover:text-white disabled:opacity-25" aria-label="Day before">‹</button>
            <span className="whitespace-nowrap">{sb ? dayLabel(sb.date) : ''}</span>
            <button disabled={!sb?.next} onClick={() => sb?.next && setDate(sb.next)} className="px-1 hover:text-white disabled:opacity-25" aria-label="Day after">›</button>
          </div>
        </div>
        {sb && !sb.tiles.length && sb.filter !== 'tournaments' && !sb.events?.length && (
          <div className="flex items-center px-4 text-[11px] text-slate-500">{sb.total ? `No ${OPTIONS.find(o => o.v === sb.filter)?.label} duals this day (${sb.total} in all).` : 'No duals this day.'}</div>
        )}
        {sb?.tiles.map(m => {
          const awayWins = m.final && (m.away.score ?? 0) > (m.home.score ?? 0), homeWins = m.final && (m.home.score ?? 0) > (m.away.score ?? 0)
          // the fan's school in this dual: its colors (lighter fill, darker border); light blue / light rose until they load
          const mineId = mine ? [m.away.id, m.home.id].find(id => id != null && mineIds.includes(id)) ?? null : null
          const lit = mineId != null
          const pal = mineId != null ? palette[mineId] : undefined
          const tone = (win: boolean) => (lit ? (!m.final || win ? '' : 'opacity-60') : !m.final || win ? 'text-white' : 'text-slate-400')
          return (
            <Link key={m.id} href={m.href} prefetch={false} style={lit && pal ? { background: pal.fill, border: `2px solid ${pal.border}`, color: pal.text } : lit ? { color: '#0f172a' } : undefined}
              className={`shrink-0 flex flex-col justify-center px-3 py-1.5 transition-colors cursor-pointer min-w-[130px] ${lit ? (pal ? 'hover:brightness-95' : gender === 'F' ? 'bg-rose-200 border-r border-rose-300' : 'bg-sky-200 border-r border-sky-300') : 'border-r border-[#1a2540] hover:bg-[#111f36]'}`}>
              <div className="flex items-center justify-between gap-2">
                <span className={`text-[11px] font-semibold truncate ${tone(awayWins)}`}>{showRanks && sb?.ranks && m.away.id != null && sb.ranks[m.away.id] ? <span className="mr-1 text-[10px] font-bold text-slate-400">{sb.ranks[m.away.id]}</span> : null}{m.away.name}{m.away.id != null && sb?.tags?.[m.away.id] ? <span className="ml-1 text-[9px] font-normal opacity-70">({sb.tags[m.away.id]})</span> : null}</span>
                <span className={`text-[11px] font-black tabular-nums ${tone(awayWins)}`}>{m.away.score ?? ''}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className={`text-[11px] font-semibold truncate ${tone(homeWins)}`}>{showRanks && sb?.ranks && m.home.id != null && sb.ranks[m.home.id] ? <span className="mr-1 text-[10px] font-bold text-slate-400">{sb.ranks[m.home.id]}</span> : null}{m.home.name}{m.home.id != null && sb?.tags?.[m.home.id] ? <span className="ml-1 text-[9px] font-normal opacity-70">({sb.tags[m.home.id]})</span> : null}</span>
                <span className={`text-[11px] font-black tabular-nums ${tone(homeWins)}`}>{m.home.score ?? ''}</span>
              </div>
              <span className={`text-[9px] mt-0.5 ${m.live ? 'font-bold' : ''} ${lit ? '' : m.live ? 'text-emerald-400' : 'text-slate-500'}`} style={lit ? { color: pal?.muted ?? '#475569' } : undefined}>{m.live ? '● ' : ''}{m.status}{m.section ? ` · ${m.section}` : ''}</span>
            </Link>
          )
        })}
        {sb?.filter === 'tournaments' && !sb.events?.length && <div className="flex items-center px-4 text-[11px] text-slate-500">No tournaments this day.</div>}
        {sb?.events?.map(t => (
          <Link key={t.id} href={t.href} prefetch={false} title={t.name}
            className="shrink-0 flex flex-col justify-center px-3 py-1.5 w-[150px] border-r border-[#1a2540] hover:bg-[#111f36] transition-colors">
            <span className="text-[11px] font-semibold leading-[1.25] text-white line-clamp-2">{t.name}</span>
            <span className="text-[9px] mt-0.5 text-slate-500 truncate">Tournament{t.days ? ` · ${t.days}` : ''}</span>
          </Link>
        ))}
      </div>
    </div>
  )
}
