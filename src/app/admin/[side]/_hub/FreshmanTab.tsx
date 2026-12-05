'use client'

// Middle School Hub · Freshman year (Kyle 2026-12-05): pick a past freshman class (2025-26, 2024-25…), see who performed
// well that year, and sort them by what they did in middle school and the off-season before it — then the other way:
// strong middle school / off-season resumes that didn't carry into freshman year. A learning tool for the freshman
// starting points (Rankings Hub); it sets nothing. Data: /api/admin/hub/freshman (src/lib/freshmanClass.ts).
import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useAdminGender } from '@/components/admin/AdminGenderContext'
import { ordinal } from '@/lib/hub'
import { FreshmanFinishes } from './FreshmanFinishes'

type Row = {
  wrestler_id: string; name: string; school: string | null; weight: string | null; wrr: number | null
  furthest: 'State' | 'Region' | 'District' | null; district: number | null; region: number | null; state: number | null
  ms_best: number | null; ms_results: string[]; off_best: number | null; off_results: string[]
}
type SortKey = 'name' | 'school' | 'weight' | 'wrr' | 'post' | 'ms' | 'off' | 'resume'
const th = 'px-3 py-1 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500 whitespace-nowrap cursor-pointer select-none hover:bg-slate-100'
const td = 'px-3 py-1 align-top'
const input = 'border border-slate-300 px-2 py-1 text-sm focus:outline-none focus:ring-1 focus:ring-black'
const seasonLabel = (s: number) => `${s - 1}-${String(s).slice(2)}`
const res = (n: number | null) => (n == null ? '' : n === 0 ? 'entered' : ordinal(n))
// the freshman postseason as one number to sort by: a state place, then state, region, district, none
const postKey = (r: Row) => r.furthest === 'State' ? (r.state ? 400 - r.state : 300) : r.furthest === 'Region' ? (r.region ? 250 - r.region : 200) : r.furthest === 'District' ? (r.district ? 150 - r.district : 100) : 0
const postText = (r: Row) => r.furthest === 'State' ? (r.state ? `State ${ordinal(r.state)}` : 'State qualifier') : r.furthest === 'Region' ? `Region${r.region ? ` ${ordinal(r.region)}` : ''}` : r.furthest === 'District' ? `District${r.district ? ` ${ordinal(r.district)}` : ''}` : 'No postseason'
const resume = (r: Row) => Math.max(r.ms_best ?? 0, r.off_best ?? 0)

function FreshmanClass() {
  const { gender, side } = useAdminGender()
  const [season, setSeason] = useState('')
  const [data, setData] = useState<{ seasons: number[]; season: number | null; has_wrr: boolean; rows: Row[]; side: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [onlyResume, setOnlyResume] = useState(false)
  const [wt, setWt] = useState('')   // one weight at a time (Kyle 2026-12-05); '' = all
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean } | null>(null)

  useEffect(() => {
    fetch(`/api/admin/hub/freshman?gender=${gender === 'F' ? 'F' : 'M'}${season ? `&season=${season}` : ''}`).then(r => r.json())
      .then(d => { setError(d.error ?? null); if (!d.error) setData({ ...d, side: gender }) }).catch(() => setError('Could not load'))
  }, [gender, season])

  // "Top freshmen" = WRR where the year has it, else the postseason; "Top resumes" = best middle school / off-season score
  const perf: SortKey = data?.has_wrr ? 'wrr' : 'post'
  const s = sort ?? { key: perf, desc: true }
  const rows = useMemo(() => {
    const v = (r: Row): number | string => {
      switch (s.key) {
        case 'wrr': return r.wrr ?? -1
        case 'post': return postKey(r)
        case 'ms': return r.ms_best ?? -1
        case 'off': return r.off_best ?? -1
        case 'resume': return resume(r) || -1
        case 'weight': return Number.parseInt(r.weight ?? '') || 0
        default: return (r[s.key] ?? '') as string
      }
    }
    return (data?.rows ?? []).filter(r => (!onlyResume || r.ms_best != null || r.off_best != null) && (!wt || r.weight === wt))
      .sort((a, b) => { const x = v(a), y = v(b); const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y)); return (s.desc ? -c : c) || postKey(b) - postKey(a) })
  }, [data, onlyResume, wt, s.key, s.desc])

  if (error) return <p className="text-sm text-red-600">{error}</p>
  if (!data || data.side !== gender || (season && String(data.season) !== season)) return <p className="text-sm text-slate-400">Loading…</p>
  if (!data.season) return <p className="text-sm text-slate-400">No finished freshman year with middle school results before it.</p>

  const all = data.rows
  const withMs = all.filter(r => r.ms_best != null).length, withOff = all.filter(r => r.off_best != null).length
  const head = (key: SortKey, label: string) => (
    <th className={th} onClick={() => setSort({ key, desc: s.key === key ? !s.desc : !['name', 'school', 'weight'].includes(key) })}>{label}{s.key === key ? (s.desc ? ' ▾' : ' ▴') : ''}</th>
  )
  const btn = (key: SortKey, label: string) => (
    <button onClick={() => setSort({ key, desc: true })} className={`border px-2 py-1 text-xs ${s.key === key && s.desc ? 'border-black bg-black text-white' : 'border-slate-300 hover:bg-slate-50'}`}>{label}</button>
  )
  const results = (rs: string[]) => rs.length ? <div className="text-[11px] text-slate-500 font-normal">{rs.map((x, i) => <div key={i}>{x}</div>)}</div> : null

  return (
    <div>
      <p className="text-sm text-slate-500 mb-3">
        The {seasonLabel(data.season)} freshman class ({gender === 'F' ? 'girls' : 'boys'}): how each did as a freshman, next to their middle school results and off-season results before that year.
        Middle school kids are matched by name inside the class; a name two freshmen share isn&apos;t matched.
        {!data.has_wrr && ' This year has no WRR, so the freshman postseason is the measure.'}
      </p>
      <div className="flex items-center gap-3 mb-3 text-sm flex-wrap">
        <select value={String(data.season)} onChange={e => { setSeason(e.target.value); setSort(null) }} className={input}>
          {data.seasons.map(y => <option key={y} value={y}>{seasonLabel(y)} freshmen</option>)}
        </select>
        <select value={wt} onChange={e => setWt(e.target.value)} className={input}>
          <option value="">All weights</option>
          {[...new Set(all.map(r => r.weight).filter((x): x is string => !!x))].sort((a, b) => (Number.parseInt(a) || 0) - (Number.parseInt(b) || 0)).map(w => <option key={w} value={w}>{w}</option>)}
        </select>
        {btn(perf, 'Top freshmen')}
        {btn('resume', 'Top resumes')}
        <label className="flex items-center gap-1 text-slate-600"><input type="checkbox" checked={onlyResume} onChange={e => setOnlyResume(e.target.checked)} /> Only freshmen with a middle school or off-season result</label>
        <span className="text-xs text-slate-500">{all.length} freshmen · {withMs} with middle school results · {withOff} with off-season results</span>
      </div>

      <table className="w-full text-sm border border-slate-200">
        <thead className="bg-slate-50 border-b border-slate-200">
          <tr>
            {head('name', 'Wrestler')}{head('school', 'School')}{head('weight', 'Wt')}
            {data.has_wrr && head('wrr', 'WRR')}{head('post', 'Freshman postseason')}
            {head('ms', 'Middle school')}{head('off', 'Off-season')}
          </tr>
        </thead>
        <tbody>
          {rows.map(r => (
            <tr key={r.wrestler_id} className="border-b border-slate-100 hover:bg-slate-50">
              <td className={`${td} font-medium whitespace-nowrap`}><Link href={`/admin/${side}/wrestlers/${r.wrestler_id}`} className="hover:underline">{r.name}</Link></td>
              <td className={`${td} whitespace-nowrap`}>{r.school ?? ''}</td>
              <td className={td}>{r.weight ?? ''}</td>
              {data.has_wrr && <td className={`${td} tabular-nums font-semibold`}>{r.wrr?.toFixed(1) ?? ''}</td>}
              <td className={`${td} whitespace-nowrap`}>{postText(r)}{r.furthest && <div className="text-[11px] text-slate-400">{[r.district != null && `D ${res(r.district)}`, r.region != null && `R ${res(r.region)}`, r.state != null && `S ${res(r.state)}`].filter(Boolean).join(' · ')}</div>}</td>
              <td className={td}>{r.ms_best != null && <span className="tabular-nums font-semibold">{r.ms_best}</span>}{results(r.ms_results)}</td>
              <td className={td}>{r.off_best != null && <span className="tabular-nums font-semibold">{r.off_best}</span>}{results(r.off_results)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && <p className="text-sm text-slate-400 mt-2">No freshmen match.</p>}
    </div>
  )
}

// two views (Kyle 2026-12-05): the class list, and finishes by weight
export function FreshmanTab() {
  const [view, setView] = useState<'class' | 'finishes'>('class')
  return (
    <div>
      <div className="flex gap-1 mb-4 text-xs">
        {([['class', 'Freshman class'], ['finishes', 'Finishes by weight']] as const).map(([k, l]) => (
          <button key={k} onClick={() => setView(k)} className={`border px-2 py-1 ${view === k ? 'border-black bg-black text-white' : 'border-slate-300 hover:bg-slate-50'}`}>{l}</button>
        ))}
      </div>
      {view === 'class' ? <FreshmanClass /> : <FreshmanFinishes />}
    </div>
  )
}
