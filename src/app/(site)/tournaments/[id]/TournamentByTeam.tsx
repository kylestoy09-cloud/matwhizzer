'use client'
// A tournament with no bracket (its results were copied team by team): the teams, then each team's matches sorted by
// weight (Kyle 2026-12-13: "those tournaments will just get a team list and list out the matches by team and sort by
// weight"). No rounds to work out, no bracket. New Jersey teams only: an out-of-state team is only ever the opponent.
import Link from 'next/link'
import { SchoolLogoBadge } from '@/components/SchoolLogoBadge'

type School = { id: number; display_name: string; is_nj: boolean; logo_url?: string | null; header_background?: string | null }
export type TeamBout = {
  id: string; weight_class: number; round: string; winner: 1 | 2 | null; result_type: string | null; result_detail: string | null
  fall_time_seconds: number | null; winner_score: number | null; loser_score: number | null
  wrestler1_id: string | null; wrestler1_name: string; wrestler1_school: School | null
  wrestler2_id: string | null; wrestler2_name: string; wrestler2_school: School | null
}

const ORDER = ['PL', 'R1', 'R2', 'R3', 'R4', 'QF', 'SF', 'C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C7', 'C8', 'CQF', 'CSF', 'CF', '7th_Place', '5th_Place', '3rd_Place', 'F']
const rank = (r: string) => { const i = ORDER.indexOf(r); return i < 0 ? 50 : i }
const time = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
function how(b: TeamBout): string {
  const t = (b.result_type ?? '').toUpperCase()
  const score = b.winner_score != null && b.loser_score != null ? `${b.winner_score}-${b.loser_score}` : b.result_detail ?? ''
  if (t === 'FALL') return `Fall${b.fall_time_seconds != null ? ` ${time(b.fall_time_seconds)}` : ''}`
  if (t === 'FOR' || t === 'FORF' || t === 'FORFEIT') return 'Forfeit'
  if (t === 'BYE') return 'Bye'
  return `${b.result_type ?? ''} ${score}`.trim()
}

export function TournamentByTeam({ bouts, base }: { bouts: TeamBout[]; base: string }) {
  const teams = new Map<number, { school: School; rows: { b: TeamBout; side: 1 | 2 }[] }>()
  for (const b of bouts) for (const side of [1, 2] as const) {
    const s = side === 1 ? b.wrestler1_school : b.wrestler2_school
    if (!s || !s.is_nj) continue
    if (!teams.has(s.id)) teams.set(s.id, { school: s, rows: [] })
    teams.get(s.id)!.rows.push({ b, side })
  }
  const list = [...teams.values()].sort((a, b) => a.school.display_name.localeCompare(b.school.display_name))
  if (!list.length) return <div className="border border-black bg-white p-8 text-center"><p className="text-sm text-slate-500">No bouts recorded for this tournament.</p></div>
  return (
    <div className="space-y-6">
      <section>
        <h3 className="mb-2 text-sm font-semibold text-slate-800">Teams <span className="font-normal text-slate-400">({list.length})</span></h3>
        <div className="grid grid-cols-1 border border-black bg-white sm:grid-cols-2 md:grid-cols-3">
          {list.map(t => {
            const w = t.rows.filter(r => r.b.winner === r.side).length
            return (
              <a key={t.school.id} href={`#team-${t.school.id}`} className="flex items-center gap-2 border-b border-slate-100 px-3 py-1 text-[13px] text-slate-800 hover:bg-slate-50 hover:underline">
                <SchoolLogoBadge logoUrl={t.school.logo_url ?? null} bgColor={t.school.header_background ?? null} placeholder />
                <span className="truncate">{t.school.display_name}</span>
                <span className="ml-auto shrink-0 text-slate-500">{w}-{t.rows.length - w}</span>
              </a>
            )
          })}
        </div>
      </section>
      {list.map(t => {
        const rows = [...t.rows].sort((a, b) => a.b.weight_class - b.b.weight_class || (a.side === 1 ? a.b.wrestler1_name : a.b.wrestler2_name).localeCompare(b.side === 1 ? b.b.wrestler1_name : b.b.wrestler2_name) || rank(a.b.round) - rank(b.b.round))
        return (
          <section key={t.school.id} id={`team-${t.school.id}`} className="scroll-mt-24">
            <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-800">
              <SchoolLogoBadge logoUrl={t.school.logo_url ?? null} bgColor={t.school.header_background ?? null} placeholder />
              <Link href={`${base}/schools/${t.school.id}`} className="hover:underline">{t.school.display_name}</Link>
              <span className="font-normal text-slate-400">({rows.length} {rows.length === 1 ? 'match' : 'matches'})</span>
            </h3>
            <div className="overflow-x-auto border border-black bg-white">
              <table className="w-full text-[13px]">
                <thead className="bg-slate-50">
                  <tr>
                    <th className="px-3 py-1 text-left text-xs font-semibold uppercase text-slate-500">Wt</th>
                    <th className="px-3 py-1 text-left text-xs font-semibold uppercase text-slate-500">Wrestler</th>
                    <th className="px-3 py-1 text-left text-xs font-semibold uppercase text-slate-500" />
                    <th className="px-3 py-1 text-left text-xs font-semibold uppercase text-slate-500">Opponent</th>
                    <th className="px-3 py-1 text-left text-xs font-semibold uppercase text-slate-500">Result</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map(({ b, side }) => {
                    const mine = side === 1 ? { id: b.wrestler1_id, name: b.wrestler1_name } : { id: b.wrestler2_id, name: b.wrestler2_name }
                    const opp = side === 1 ? { id: b.wrestler2_id, name: b.wrestler2_name, school: b.wrestler2_school } : { id: b.wrestler1_id, name: b.wrestler1_name, school: b.wrestler1_school }
                    const won = b.winner === side
                    return (
                      <tr key={`${b.id}-${side}`}>
                        <td className="whitespace-nowrap px-3 py-1 text-slate-600">{b.weight_class}</td>
                        <td className="px-3 py-1 font-medium text-slate-900">{mine.id ? <Link href={`/wrestler/${mine.id}`} className="hover:underline">{mine.name}</Link> : mine.name}</td>
                        <td className={`px-3 py-1 font-bold ${won ? 'text-green-700' : 'text-red-700'}`}>{b.winner == null ? '' : won ? 'W' : 'L'}</td>
                        <td className="px-3 py-1 text-slate-700">{opp.id ? <Link href={`/wrestler/${opp.id}`} className="hover:underline">{opp.name}</Link> : opp.name}{opp.school ? <span className="text-slate-400"> · {opp.school.display_name}</span> : null}</td>
                        <td className="whitespace-nowrap px-3 py-1 text-slate-600">{how(b)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )
      })}
    </div>
  )
}
