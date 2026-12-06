'use client'
// The home page score ticker (Kyle 2026-12-04: Concept A's score bar "exactly how it is", with real data). The first
// box: a filter (Top 25 / North I / North II / Central / South; it opens on the signed-in fan's school's section, else
// Top 25), SCORES · N duals, and the day with ‹ › to the days before and after that have duals. The day it opens on
// follows the 3 PM rule (src/lib/scoreboard.ts). Each tile opens the dual's match card / result.
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { createSupabaseBrowser } from '@/lib/supabase/client'
import type { Scoreboard, ScoreFilter } from '@/lib/scoreboard'

const OPTIONS: { v: ScoreFilter; label: string }[] = [
  { v: 'top25', label: 'Top 25' }, { v: 'North I', label: 'North I' }, { v: 'North II', label: 'North II' }, { v: 'Central', label: 'Central' }, { v: 'South', label: 'South' },
]
const dayLabel = (d: string) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })

// showRanks (Kyle 2026-12-06, mock first): with Top 25 picked, each ranked school's place in front of its name
// mine (Kyle 2026-12-06, mock first): the fan's schools — their school, followed schools, followed wrestlers' schools —
// first and lit up (boys light blue, girls light rose) so they stand out
// demoMine: the Aesthetic Tool's preview — these schools shown as if the fan follows them
export function ScoreTicker({ gender = 'M', showRanks = false, mine = false, demoMine }: { gender?: 'M' | 'F'; showRanks?: boolean; mine?: boolean; demoMine?: number[] }) {
  const [fetchedMine, setMineIds] = useState<number[]>([])
  const mineIds = demoMine ?? fetchedMine
  useEffect(() => { if (mine && !demoMine) fetch(`/api/me/schools?gender=${gender}`).then(r => r.json()).then(d => setMineIds(d.ids ?? [])).catch(() => {}) }, [mine, gender, demoMine])
  const [filter, setFilter] = useState<ScoreFilter | null>(null)
  const [date, setDate] = useState<string | null>(null)
  const [sb, setSb] = useState<Scoreboard | null>(null)
  // the fan's favorite school, then the ones they follow: their duals always first (Kyle 2026-12-04)
  const [pin, setPin] = useState<number[]>([])
  // the fan's settings: their school's section, else Top 25
  useEffect(() => {
    const supabase = createSupabaseBrowser()
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return setFilter('top25')
      const { data: u } = await supabase.from('users').select('primary_school_id, followed_school_ids').eq('id', data.user.id).maybeSingle()
      setPin([...new Set([...(u?.primary_school_id ? [u.primary_school_id as number] : []), ...((u?.followed_school_ids ?? []) as number[])])])
      if (!u?.primary_school_id) return setFilter('top25')
      const { data: s } = await supabase.from('schools').select('section').eq('id', u.primary_school_id).maybeSingle()
      setFilter(OPTIONS.some(o => o.v === s?.section) ? (s!.section as ScoreFilter) : 'top25')
    }).catch(() => setFilter('top25'))
  }, [])
  useEffect(() => {
    if (!filter) return
    let off = false
    const pins = mine && mineIds.length ? mineIds : pin
    fetch(`/api/scoreboard?gender=${gender}&filter=${encodeURIComponent(filter)}${date ? `&date=${date}` : ''}${pins.length ? `&pin=${pins.join(',')}` : ''}`).then(r => r.json()).then(d => { if (!off) setSb(d) }).catch(() => {})
    return () => { off = true }
  }, [filter, date, gender, pin, mine, mineIds])

  return (
    <div className="bg-[#0c1729] border-b border-[#1e2d48]">
      <div className="flex items-stretch gap-0 overflow-x-auto" style={{ scrollbarWidth: 'none' }}>
        <div className="shrink-0 flex flex-col justify-center gap-0.5 px-3 py-1.5 border-r border-[#1e2d48]">
          <select value={filter ?? 'top25'} onChange={e => { setFilter(e.target.value as ScoreFilter) }}
            className="bg-[#111f36] text-[10px] font-semibold text-slate-200 border border-[#1e2d48] rounded px-1 py-0.5 focus:outline-none cursor-pointer">
            {OPTIONS.map(o => <option key={o.v} value={o.v}>{o.label}</option>)}
          </select>
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-black uppercase tracking-widest text-[#d4192a]">SCORES</span>
            <span className="text-[10px] text-slate-500">{sb ? `${sb.tiles.length} dual${sb.tiles.length === 1 ? '' : 's'}` : '…'}</span>
          </div>
          <div className="flex items-center justify-between gap-1 text-[10px] text-slate-400">
            <button disabled={!sb?.prev} onClick={() => sb?.prev && setDate(sb.prev)} className="px-1 hover:text-white disabled:opacity-25" aria-label="Day before">‹</button>
            <span className="whitespace-nowrap">{sb ? dayLabel(sb.date) : ''}</span>
            <button disabled={!sb?.next} onClick={() => sb?.next && setDate(sb.next)} className="px-1 hover:text-white disabled:opacity-25" aria-label="Day after">›</button>
          </div>
        </div>
        {sb && !sb.tiles.length && (
          <div className="flex items-center px-4 text-[11px] text-slate-500">{sb.total ? `No ${OPTIONS.find(o => o.v === sb.filter)?.label} duals this day (${sb.total} in all).` : 'No duals this day.'}</div>
        )}
        {sb?.tiles.map(m => {
          const awayWins = m.final && (m.away.score ?? 0) > (m.home.score ?? 0), homeWins = m.final && (m.home.score ?? 0) > (m.away.score ?? 0)
          // the fan's school in this dual: a light tile (dark text) instead of navy
          const lit = mine && [m.away.id, m.home.id].some(id => id != null && mineIds.includes(id))
          const tone = (win: boolean) => (lit ? (!m.final || win ? 'text-slate-900' : 'text-slate-500') : !m.final || win ? 'text-white' : 'text-slate-400')
          return (
            <Link key={m.id} href={m.href} className={`shrink-0 flex flex-col justify-center px-3 py-1.5 border-r transition-colors cursor-pointer min-w-[130px] ${lit ? (gender === 'F' ? 'bg-rose-200 hover:bg-rose-100 border-rose-300' : 'bg-sky-200 hover:bg-sky-100 border-sky-300') : 'border-[#1a2540] hover:bg-[#111f36]'}`}>
              <div className="flex items-center justify-between gap-2">
                <span className={`text-[11px] font-semibold truncate ${tone(awayWins)}`}>{showRanks && sb?.ranks && m.away.id != null && sb.ranks[m.away.id] ? <span className="mr-1 text-[10px] font-bold text-slate-400">{sb.ranks[m.away.id]}</span> : null}{m.away.name}</span>
                <span className={`text-[11px] font-black tabular-nums ${tone(awayWins)}`}>{m.away.score ?? ''}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className={`text-[11px] font-semibold truncate ${tone(homeWins)}`}>{showRanks && sb?.ranks && m.home.id != null && sb.ranks[m.home.id] ? <span className="mr-1 text-[10px] font-bold text-slate-400">{sb.ranks[m.home.id]}</span> : null}{m.home.name}</span>
                <span className={`text-[11px] font-black tabular-nums ${tone(homeWins)}`}>{m.home.score ?? ''}</span>
              </div>
              <span className={`text-[9px] mt-0.5 ${lit ? 'text-slate-600' : 'text-slate-500'}`}>{m.status}{m.section ? ` · ${m.section}` : ''}</span>
            </Link>
          )
        })}
      </div>
    </div>
  )
}
