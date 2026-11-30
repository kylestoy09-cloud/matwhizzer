'use client'

// Incoming Freshmen (preview, Kyle 2026-11-29): this season's freshmen linked to Middle School / Off-Season Hub
// records in the Roster Import, ranked by their best hub result (src/lib/incomingFreshmen.ts). Source for the freshman
// article. "Include suggested" adds the review's suggested matches, marked "to confirm".
import { Fragment, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useAdminGender } from '@/components/admin/AdminGenderContext'
import type { FreshData, FreshRow } from '@/lib/incomingFreshmen'

const th = 'px-3 py-1 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500 whitespace-nowrap cursor-pointer select-none hover:bg-slate-100'
const td = 'px-3 py-1 align-top'
const input = 'border border-slate-300 px-2 py-1 text-sm focus:outline-none focus:ring-1 focus:ring-black'
type SortKey = 'score' | 'name' | 'school' | 'weight' | 'ms' | 'off' | 'record'

export function IncomingFreshmenClient() {
  const { side, loaded } = useAdminGender()
  const [suggested, setSuggested] = useState(true)
  const [data, setData] = useState<FreshData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [weight, setWeight] = useState('')
  const [school, setSchool] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: 'score', desc: true })

  useEffect(() => {
    if (!loaded) return
    setData(null)
    fetch(`/api/admin/hub/incoming-freshmen?side=${side}${suggested ? '&suggested=1' : ''}`).then(r => r.json())
      .then(d => (d.error ? setError(d.error) : setData(d))).catch(() => setError('Could not load the freshmen'))
  }, [side, loaded, suggested])

  const weights = useMemo(() => [...new Set((data?.rows ?? []).map(r => r.weight).filter((w): w is number => w != null))].sort((a, b) => a - b), [data])
  const schools = useMemo(() => [...new Set((data?.rows ?? []).map(r => r.school).filter(Boolean))].sort(), [data])
  const rows = useMemo(() => {
    const v = (r: FreshRow): number | string => sort.key === 'score' ? r.score : sort.key === 'name' ? r.name : sort.key === 'school' ? r.school : sort.key === 'weight' ? r.weight ?? 999
      : sort.key === 'ms' ? r.ms?.score ?? -1 : sort.key === 'off' ? r.off?.score ?? -1 : r.wins - r.losses
    return (data?.rows ?? []).filter(r => (!weight || String(r.weight) === weight) && (!school || r.school === school))
      .sort((a, b) => { const x = v(a), y = v(b); const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y)); return (sort.desc ? -c : c) || b.score - a.score })
  }, [data, weight, school, sort])
  const head = (k: SortKey, label: string) => <th className={th} onClick={() => setSort(s => ({ key: k, desc: s.key === k ? !s.desc : k === 'score' || k === 'ms' || k === 'off' || k === 'record' }))}>{label}{sort.key === k ? (sort.desc ? ' ↓' : ' ↑') : ''}</th>

  return (
    <div className="max-w-7xl mx-auto px-6 py-8">
      <div className="mb-3 border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
        Preview — the Middle School Hub&apos;s new <b>Incoming Freshmen</b> tab. Not on the hub yet; it goes there once you approve it.
      </div>
      <div className="flex items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Incoming Freshmen</h1>
          <p className="text-sm text-slate-600 mt-1">This season&apos;s freshmen linked to a Middle School or Off-Season Hub record, ranked by their best hub result. Middle school results count only in 6th–8th grade divisions.</p>
        </div>
        <Link href={`/admin/${side}/roster-import`} className="text-sm underline text-slate-700 whitespace-nowrap">Roster Import →</Link>
      </div>
      {error && <p className="text-sm text-red-600 mt-4">{error}</p>}
      {!data && !error && <p className="text-sm text-slate-400 mt-4">Loading…</p>}
      {data && (
        <>
          <div className="flex flex-wrap items-center gap-3 mt-4 text-sm">
            <span className="text-slate-700"><b>{data.confirmed_fr}</b> confirmed · <b>{data.waiting}</b> waiting in the review</span>
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={suggested} onChange={e => setSuggested(e.target.checked)} /> Include suggested matches (to confirm)</label>
            <select className={input} value={weight} onChange={e => setWeight(e.target.value)}><option value="">All weights</option>{weights.map(w => <option key={w} value={w}>{w}</option>)}</select>
            <select className={input} value={school} onChange={e => setSchool(e.target.value)}><option value="">All schools</option>{schools.map(s => <option key={s} value={s}>{s}</option>)}</select>
            <span className="text-slate-500">{rows.length} shown</span>
          </div>
          <table className="w-full text-sm border border-slate-200 mt-3">
            <thead className="bg-slate-50 border-b border-slate-200"><tr>
              <th className={th.replace(' cursor-pointer select-none hover:bg-slate-100', '')}>#</th>
              {head('name', 'Freshman')}{head('school', 'School')}{head('weight', 'Wt')}{head('score', 'Hub score')}{head('ms', 'Best middle school')}{head('off', 'Best off-season')}{head('record', 'Hub record')}
              <th className={th.replace(' cursor-pointer select-none hover:bg-slate-100', '')}>Club</th>
            </tr></thead>
            <tbody>
              {rows.map((r, i) => (
                <Fragment key={r.line_id}>
                  <tr className={`border-b border-slate-100 hover:bg-slate-50 cursor-pointer ${r.confirmed ? '' : 'text-slate-600'}`} onClick={() => setOpen(open === r.line_id ? null : r.line_id)}>
                    <td className={`${td} text-slate-400`}>{i + 1}</td>
                    <td className={`${td} font-medium text-slate-900 whitespace-nowrap`}>{r.name}{!r.confirmed && <span className="ml-1.5 text-[10px] font-semibold uppercase tracking-wide bg-amber-100 text-amber-800 px-1 py-0.5">to confirm</span>}
                      {r.class_year ? <span className="ml-1.5 text-xs text-slate-400">&apos;{String(r.class_year).slice(2)}{r.class_estimated ? '?' : ''}</span> : null}</td>
                    <td className={`${td} whitespace-nowrap`}>{r.school}</td>
                    <td className={td}>{r.weight ?? ''}</td>
                    <td className={`${td} font-semibold tabular-nums`}>{r.score || ''}</td>
                    <td className={td}>{r.ms ? <><span className="tabular-nums text-slate-500 mr-1">{r.ms.score}</span>{r.ms.text}</> : <span className="text-slate-300">—</span>}</td>
                    <td className={td}>{r.off ? <><span className="tabular-nums text-slate-500 mr-1">{r.off.score}</span>{r.off.text}</> : <span className="text-slate-300">—</span>}</td>
                    <td className={`${td} tabular-nums whitespace-nowrap`}>{r.wins || r.losses ? `${r.wins}-${r.losses}` : ''}</td>
                    <td className={td}>{r.club ?? ''}</td>
                  </tr>
                  {open === r.line_id && (
                    <tr className="bg-slate-50 border-b border-slate-200"><td></td><td colSpan={8} className="px-3 py-2">
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1">Every hub result</div>
                      <ul className="space-y-0.5">{r.results.map((x, j) => (
                        <li key={j} className={x.score ? 'text-slate-800' : 'text-slate-400'}><span className="inline-block w-24 text-xs uppercase text-slate-500">{x.pool === 'ms' ? 'Middle school' : 'Off-season'}</span><span className="inline-block w-10 tabular-nums">{x.score || '0'}</span>{x.text}{!x.score && x.pool === 'ms' ? ' — youth division, not scored' : ''}</li>
                      ))}</ul>
                    </td></tr>
                  )}
                </Fragment>
              ))}
              {!rows.length && <tr><td colSpan={9} className="px-3 py-3 text-slate-500">No freshmen linked yet — confirm matches on the Roster Import.</td></tr>}
            </tbody>
          </table>
          <p className="text-xs text-slate-500 mt-2">Hub score = the kid&apos;s single best result, scored as on the hub leaderboards (national 90, regional 75, state 50, local 25 for a title). &apos;30? = class year estimated from divisions. Click a row for every result.</p>
        </>
      )}
    </div>
  )
}
