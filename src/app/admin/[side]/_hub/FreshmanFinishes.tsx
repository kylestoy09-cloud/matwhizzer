'use client'

// Middle School Hub · Freshman year · Finishes by weight (Kyle 2026-12-05): weights down the side; district top 3, region
// top 4, state qualifier and state podium across the top — how many freshmen got there, in one season or on average a
// season over every season on hand. Data: /api/admin/hub/freshman?view=finishes (src/lib/freshmanFinishes.ts).
import { useEffect, useState } from 'react'
import { useAdminGender } from '@/components/admin/AdminGenderContext'
import type { FinishCounts, FinishSeason } from '@/lib/freshmanFinishes'

const COLS: { key: keyof FinishCounts; label: string; level: string }[] = [
  { key: 'district3', label: 'District top 3', level: 'district' },
  { key: 'region4', label: 'Region top 4', level: 'region' },
  { key: 'stateQ', label: 'State qualifier', level: 'state' },
  { key: 'statePodium', label: 'State podium', level: 'state' },
]
const th = 'px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500 whitespace-nowrap'
const td = 'px-3 py-1 tabular-nums'
const input = 'border border-slate-300 px-2 py-1 text-sm focus:outline-none focus:ring-1 focus:ring-black'
const seasonLabel = (s: number) => `${s - 1}-${String(s).slice(2)}`

export function FreshmanFinishes() {
  const { gender } = useAdminGender()
  const g = gender === 'F' ? 'F' : 'M'
  const [data, setData] = useState<{ seasons: FinishSeason[]; skipped: number[]; side: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pick, setPick] = useState('avg')   // a season, or 'avg'

  useEffect(() => {
    fetch(`/api/admin/hub/freshman?gender=${g}&view=finishes`).then(r => r.json())
      .then(d => { setError(d.error ?? null); if (!d.error) setData({ ...d, side: g }) }).catch(() => setError('Could not load'))
  }, [g])

  if (error) return <p className="text-sm text-red-600">{error}</p>
  if (!data || data.side !== g) return <p className="text-sm text-slate-400">Loading…</p>
  if (!data.seasons.length) return <p className="text-sm text-slate-400">No season with freshmen known.</p>

  const shown = pick === 'avg' ? data.seasons : data.seasons.filter(s => String(s.season) === pick)
  const weights = [...new Set(shown.flatMap(s => Object.keys(s.byWeight)))].sort((a, b) => Number(a) - Number(b))
  // a column's number: the count in one season, or the average a season over the seasons that had that level
  const cell = (w: string | null, c: typeof COLS[number]) => {
    const had = shown.filter(s => s.levels.includes(c.level))
    if (!had.length) return null
    const total = had.reduce((n, s) => n + (w ? s.byWeight[w]?.[c.key] ?? 0 : Object.values(s.byWeight).reduce((m, x) => m + x[c.key], 0)), 0)
    return pick === 'avg' ? (total / had.length).toFixed(1) : String(total)
  }
  const freshmen = pick === 'avg' ? (shown.reduce((n, s) => n + s.freshmen, 0) / shown.length).toFixed(0) : String(shown[0]?.freshmen ?? 0)

  return (
    <div>
      <p className="text-sm text-slate-500 mb-3">
        How many {g === 'F' ? 'girls' : 'boys'} freshmen reached each finish, by weight. A freshman is a postseason entrant in 9th grade (or graduating three years after that season).
        {' '}Seasons on hand: {data.seasons.map(s => seasonLabel(s.season)).join(', ')}.
        {data.skipped.length > 0 && ` Earlier seasons are left out: most of their entrants have no grade or class year on file.`}
      </p>
      <div className="flex items-center gap-3 mb-3 text-sm">
        <select value={pick} onChange={e => setPick(e.target.value)} className={input}>
          <option value="avg">Average a season (all seasons on hand)</option>
          {data.seasons.map(s => <option key={s.season} value={s.season}>{seasonLabel(s.season)}</option>)}
        </select>
        <span className="text-xs text-slate-500">{pick === 'avg' ? 'About ' : ''}{freshmen} freshmen in the postseason{pick === 'avg' ? ' a season' : ''}</span>
      </div>
      <table className="text-sm border border-slate-200">
        <thead className="bg-slate-50 border-b border-slate-200">
          <tr><th className={`${th} text-left`}>Weight</th>{COLS.map(c => <th key={c.key} className={`${th} text-right`}>{c.label}</th>)}</tr>
        </thead>
        <tbody>
          {weights.map(w => (
            <tr key={w} className="border-b border-slate-100 hover:bg-slate-50">
              <td className={`${td} font-medium`}>{w}</td>
              {COLS.map(c => <td key={c.key} className={`${td} text-right`}>{cell(w, c) ?? <span className="text-slate-300">—</span>}</td>)}
            </tr>
          ))}
          <tr className="border-t-2 border-slate-300 bg-slate-50 font-semibold">
            <td className={td}>Total</td>
            {COLS.map(c => <td key={c.key} className={`${td} text-right`}>{cell(null, c) ?? <span className="text-slate-300">—</span>}</td>)}
          </tr>
        </tbody>
      </table>
      {shown.some(s => !s.levels.includes('district')) && <p className="mt-2 text-xs text-slate-500">— = that season had no districts on file.</p>}
    </div>
  )
}
