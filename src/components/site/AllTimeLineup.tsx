'use client'
// The school page's All-time Lineup tab (Kyle 2026-12-10, mock first: "list out the schools best line up in history … basically
// the h2h all star line up but on the school page"): the H2H All Star starting lineup (src/lib/historicLineup.ts
// allStarPool): at each of today's weights the best finish the school has on file there — its postseason lineups since
// 2012-13 and its State placers and Region champions before that — each wrestler once. One line of name, one of year // season-literal-ok: where the data starts
// and finish (phones: nothing jammed).
import Link from 'next/link'
import { useEffect, useState } from 'react'
import type { AllStarPool } from '@/lib/historicLineup'

const seasonLbl = (s: number) => `${s - 1}-${String(s).slice(2)}`

export function AllTimeLineup({ schoolId, gender }: { schoolId: number; gender: 'M' | 'F' }) {
  const [pool, setPool] = useState<AllStarPool | null | 'error'>(null)
  useEffect(() => {
    let off = false
    fetch(`/api/h2h/lineup?gender=${gender}&school=${schoolId}&allstar=1`).then(r => r.json()).then(j => { if (!off) setPool(j.pool ?? 'error') }).catch(() => { if (!off) setPool('error') })
    return () => { off = true }
  }, [schoolId, gender])
  if (pool === 'error') return <p className="py-8 text-center text-sm text-slate-500">The all-time lineup couldn&apos;t be loaded.</p>
  if (!pool) return <p className="py-8 text-center text-sm text-slate-500">Building the all-time lineup…</p>
  const rows = pool.ladder.map((w, i) => ({ w, x: pool.byWeight[i]?.[pool.starting[i]] ?? null }))
  if (!rows.some(r => r.x)) return <p className="py-8 text-center text-sm text-slate-500">No postseason lineups on file for this school yet.</p>
  const side = gender === 'F' ? 'girls' : 'boys'
  return (
    <div>
      <div className="overflow-hidden border border-black">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-slate-900 text-xs font-bold uppercase tracking-wide text-white">
              <th className="w-16 px-3 py-1 text-center">Wt</th>
              <th className="px-3 py-1 text-left">All-time lineup</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ w, x }, i) => (
              <tr key={w} className={`border-t border-slate-100 ${i % 2 ? 'bg-slate-50' : 'bg-white'}`}>
                <td className="px-3 py-1 text-center font-mono text-xs font-semibold tabular-nums text-slate-500">{w}</td>
                <td className="px-3 py-1">
                  {x?.id ? <>
                    <Link prefetch={false} href={`/${side}/wrestler/${x.id}`} className="block font-semibold text-slate-900 hover:underline">{x.name}</Link>
                    <span className="block text-xs text-slate-500">{seasonLbl(x.season)}{x.finish ? ` · ${x.finish}` : ''}{x.weight !== w ? ` · wrestled ${x.weight}` : ''}</span>
                  </> : <span className="text-slate-300">Open</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-slate-500">The best finish the school has on file at each weight, each wrestler once: postseason lineups since 2012-13, and State placers and Region champions before that. Older weights sit at the closest weight today.</p> {/* season-literal-ok: where the data starts */}
    </div>
  )
}
