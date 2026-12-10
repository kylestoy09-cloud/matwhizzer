'use client'

// A tournament's returning region qualifiers (src/lib/tournamentEntrants.ts). Kyle 2026-12-03: "15-20 guys is ok for one
// list, any more should get weight tabs" — up to 20 in one table; more, one tab per weight (only weights with someone).
import Link from 'next/link'
import { useState } from 'react'
import { SchoolLogoBadge } from '@/components/SchoolLogoBadge'
import type { RegionQualifier } from '@/lib/tournamentEntrants'

const ONE_LIST = 20
const ord = (n: number) => `${n}${n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th'}`

export function RegionQualifierTable({ rows, lastSeason, base }: { rows: RegionQualifier[]; lastSeason: string; base: string }) {
  const weights = [...new Set(rows.map(r => r.weight ?? 0))].sort((a, b) => a - b)
  const tabbed = rows.length > ONE_LIST
  const [wt, setWt] = useState(weights[0])
  const shown = tabbed ? rows.filter(r => (r.weight ?? 0) === wt) : rows
  return (
    <>
      {tabbed && (
        <div className="flex flex-wrap gap-1 mb-2">
          {weights.map(w => (
            <button key={w} onClick={() => setWt(w)}
              className={`px-2.5 py-0.5 text-xs font-medium border transition-colors ${wt === w ? 'bg-black text-white border-black' : 'bg-white text-slate-600 border-slate-300 hover:border-black'}`}>
              {w || '—'} <span className={wt === w ? 'text-slate-300' : 'text-slate-400'}>({rows.filter(r => (r.weight ?? 0) === w).length})</span>
            </button>
          ))}
        </div>
      )}
      <div className="border border-black overflow-x-auto">
        <table className="min-w-max w-full text-[13px]">
          <thead>
            <tr className="bg-slate-900 text-white">
              <th className="text-right px-3 py-1 text-xs font-bold uppercase tracking-wide">Wt</th>
              <th className="text-left px-3 py-1 text-xs font-bold uppercase tracking-wide">Wrestler</th>
              <th className="text-left px-3 py-1 text-xs font-bold uppercase tracking-wide">School</th>
              <th className="text-left px-3 py-1 text-xs font-bold uppercase tracking-wide">{lastSeason}</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((q, i) => (
              <tr key={q.wrestler_id} className={`border-t border-slate-100 ${i % 2 ? 'bg-slate-50' : 'bg-white'}`}>
                <td className="px-3 py-1 text-right tabular-nums text-slate-500">{q.weight ?? '—'}</td>
                <td className="px-3 py-1 font-medium"><Link prefetch={false} href={`${base}/wrestler/${q.wrestler_id}`} className="text-slate-800 hover:underline">{q.name}</Link></td>
                <td className="px-3 py-1">
                  <Link href={`${base}/schools/${q.school.id}`} className="inline-flex items-center gap-1.5 text-slate-600 hover:underline">
                    <SchoolLogoBadge logoUrl={q.school.logo_url} bgColor={q.school.header_background} placeholder />{q.school.display_name}
                  </Link>
                </td>
                <td className="px-3 py-1 text-xs text-slate-600 whitespace-nowrap">
                  {q.region}{q.regionPlace ? ` · ${ord(q.regionPlace)}` : ''}
                  {q.statePlace ? <span className="ml-1.5 font-semibold text-amber-700">State {ord(q.statePlace)}</span> : q.stateQualifier ? <span className="ml-1.5 text-slate-500">State qualifier</span> : null}
                  {q.lastWeight && q.weight && q.lastWeight !== q.weight ? <span className="ml-1.5 text-slate-400">(at {q.lastWeight})</span> : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}
