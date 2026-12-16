// The Tournament Report as a reader sees it (Kyle 2026-12-16). No hooks and no database: the public page and the 7 Things
// Hub's preview both draw it from the same data. Sections and tournaments he turned off are left out.
// Phones: one place per line (never several names across a row).
import Link from 'next/link'
import { schoolCounts, shownTournaments, type TournamentReportData, type TRSettings, type TRSide } from '@/lib/tournamentReportShared'

const ord = (n: number) => `${n}${['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] ?? 'th'}`
const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })
const th = 'px-3 py-1 text-left text-xs font-semibold uppercase tracking-wide text-slate-500'
const td = 'px-3 py-1'

export function TournamentReportView({ g, data, settings }: { g: TRSide; data: TournamentReportData; settings: TRSettings }) {
  const side = g === 'F' ? 'girls' : 'boys'
  const on = (k: string) => !settings.offSections.includes(k)
  const list = shownTournaments(data, settings)
  const counts = schoolCounts(list).filter(c => c.champs > 0).slice(0, 15)
  const School = ({ id, name }: { id: number | null; name: string }) => (id && name !== 'TBD' ? <Link prefetch={false} href={`/${side}/schools/${id}`} className="hover:underline">{name}</Link> : <>{name}</>)
  if (!list.length) return <p className="px-4 py-8 text-center text-sm text-slate-400">No tournament results on file for this week.</p>
  return (
    <div className="space-y-6 p-4">
      {on('champs') && counts.length > 0 && (
        <section>
          <h3 className="mb-1 text-sm font-bold text-slate-800">Most champions</h3>
          <table className="w-full border border-slate-200 text-[13px]">
            <thead className="bg-slate-50"><tr><th className={th}>School</th><th className={`${th} text-right`}>Champs</th><th className={`${th} text-right`}>Finalists</th><th className={`${th} text-right`}>Top 3</th></tr></thead>
            <tbody>{counts.map(c => (
              <tr key={c.schoolId} className="border-t border-slate-100">
                <td className={`${td} font-medium text-slate-900`}><School id={c.schoolId} name={c.school} /></td>
                <td className={`${td} text-right tabular-nums font-semibold`}>{c.champs}</td><td className={`${td} text-right tabular-nums`}>{c.finals}</td><td className={`${td} text-right tabular-nums`}>{c.top3}</td>
              </tr>
            ))}</tbody>
          </table>
        </section>
      )}
      {on('teams') && list.some(t => t.teams.length) && (
        <section>
          <h3 className="mb-1 text-sm font-bold text-slate-800">Team champions</h3>
          <div className="border border-slate-200 text-[13px]">
            {list.filter(t => t.teams.length).map(t => {
              const first = t.teams.find(x => x.place === 1), second = t.teams.find(x => x.place === 2)
              return (
                <div key={t.id} className="border-t border-slate-100 px-3 py-1 first:border-t-0">
                  <div className="text-xs text-slate-500"><Link prefetch={false} href={`/tournaments/${t.id}`} className="hover:underline">{t.name}</Link></div>
                  {first && <div className="font-semibold text-slate-900"><School id={first.schoolId} name={first.school} />{first.score != null && <span className="ml-1 font-normal tabular-nums text-slate-600">{first.score}</span>}</div>}
                  {second && <div className="text-slate-600">2nd: <School id={second.schoolId} name={second.school} />{second.score != null && <span className="ml-1 tabular-nums">{second.score}</span>}</div>}
                </div>
              )
            })}
          </div>
        </section>
      )}
      {on('podiums') && (
        <section>
          <h3 className="mb-1 text-sm font-bold text-slate-800">Podiums</h3>
          <div className="space-y-2">
            {list.filter(t => t.weights.length).map(t => (
              <details key={t.id} className="border border-slate-200">
                <summary className="cursor-pointer bg-slate-50 px-3 py-1.5 text-sm font-semibold text-slate-900">{t.name} <span className="font-normal text-slate-500">· {day(t.date)}</span></summary>
                <div className="px-3 py-1 text-right text-xs"><Link prefetch={false} href={`/tournaments/${t.id}`} className="text-blue-700 hover:underline">Brackets and full results →</Link></div>
                <div className="grid gap-x-6 sm:grid-cols-2">
                  {t.weights.map(w => (
                    <div key={w.weight} className="border-t border-slate-100 px-3 py-1.5 text-[13px]">
                      <div className="text-xs font-bold text-slate-500">{w.weight}</div>
                      {w.places.map((p, i) => (
                        <div key={i} className={p.place === 1 ? 'font-semibold text-slate-900' : 'text-slate-700'}>
                          <span className="inline-block w-8 tabular-nums text-slate-500">{ord(p.place)}</span>
                          {p.wrestlerId && p.name !== 'TBD' ? <Link prefetch={false} href={`/${side}/wrestler/${p.wrestlerId}`} className="hover:underline">{p.name}</Link> : p.name}
                          <span className="font-normal text-slate-500">, <School id={p.schoolId} name={p.school} /></span>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              </details>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
