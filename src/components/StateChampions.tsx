'use client'

import { IconHint } from '@/components/site/IconHint'
import Link from 'next/link'
import { SchoolLogoBadge } from '@/components/SchoolLogoBadge'

type ChampionRow = {
  weight: number
  wrestler_id: string
  wrestler_name: string
  school: string | null
  school_id?: number | null
  seed: number | null
  logo_url?: string | null
  bg_color?: string | null
}

export function StateChampions({
  rows,
  seasonYear,
}: {
  rows: ChampionRow[]
  seasonYear: number
}) {
  if (!rows.length) return null

  return (
    <section>
      <h2 className="text-lg font-bold text-slate-900 mb-3">
        {seasonYear} State Champions
      </h2>
      <div className="bg-white rounded-none border border-black shadow-none overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-100 bg-slate-50 text-slate-500 text-xs uppercase tracking-wider">
              <th className="px-3 py-2 text-left w-14">Wt</th>
              <th className="px-3 py-2 text-left">Wrestler</th>
              <th className="px-3 py-2 text-left hidden sm:table-cell">School</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((r) => {
              const isGhost = r.seed != null && r.seed >= 5
              return (
                <tr key={r.weight} className="hover:bg-slate-50">
                  <td className="px-3 py-2 text-slate-500 font-medium">{r.weight}</td>
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-1.5">
                      <SchoolLogoBadge logoUrl={r.logo_url} bgColor={r.bg_color} />
                      <div>
                        <Link prefetch={false}
                          href={`/wrestler/${r.wrestler_id}`}
                          className="font-medium text-slate-800 hover:underline"
                        >
                          {r.wrestler_name}
                        </Link>
                        {isGhost && <IconHint className="ml-1" hint={`Ghost champion: won the state title as the #${r.seed} seed (seeded 5th or lower)`}>👻</IconHint>}
                        <span className="sm:hidden text-xs text-slate-400 block">
                          {r.school_id != null ? r.school : 'TBD'}
                        </span>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-2 text-slate-500 hidden sm:table-cell">{r.school_id != null ? r.school : 'TBD'}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </section>
  )
}
