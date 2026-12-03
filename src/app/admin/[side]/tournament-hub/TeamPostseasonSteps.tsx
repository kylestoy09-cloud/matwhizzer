// Team postseason · Seed / Results (Kyle 2026-12-03). Seed: each section / group's seeds (set in Set up). Results: the
// playoff duals so far, found by the Dual Result Import on the playoff dates (src/lib/teamPlayoffs.ts).
import Link from 'next/link'
import { getWorkingSeason } from '@/lib/season-context'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { teamResults } from '@/lib/teamPlayoffs'

export async function TeamPostseasonSteps({ side, step }: { side: string; step: string }) {
  const g = side === 'girls' ? 'F' : 'M'
  const season = await getWorkingSeason(g)
  const { data: s } = await createSupabaseAdmin().from('seasons').select('id').eq('year_label', season.label).maybeSingle()
  if (!s) return <p className="p-6 text-sm text-slate-500">No season.</p>
  const { dates, groups } = await teamResults(g, s.id)
  const setup = `/admin/${side}/tournament-hub?tab=team&step=setup`
  if (!groups.length) return <p className="p-6 text-sm text-slate-500">No brackets seeded yet for {season.label}. Seeds are set in <Link href={setup} className="underline">Set up</Link> once the groups are confirmed (seeding is {dates.length ? `before ${dates[0]}` : 'after the power points close'}).</p>
  if (step === 'seed') return (
    <div className="p-4 text-sm">
      <p className="mb-2 text-slate-600">Each bracket&apos;s seeds ({season.label}). Set or change them in <Link href={setup} className="underline">Set up</Link>.{dates.length ? ` Playoff dates: ${dates.join(', ')}.` : ''}</p>
      <table className="w-full border border-slate-200 text-[13px]">
        <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-3 py-1 text-left">Bracket</th><th className="px-3 py-1 text-right">Seeds set</th><th className="px-3 py-1 text-right">Confirmed</th><th className="px-3 py-1 text-left">Seeds</th></tr></thead>
        <tbody>{groups.map(x => {
          const need = x.label === 'NP-B' ? 9 : 8
          return (
            <tr key={x.key} className={`border-t border-slate-100 ${x.seeds.length < need || x.confirmed < x.seeds.length ? 'bg-amber-50' : ''}`}>
              <td className="px-3 py-1 font-medium">{x.label}</td>
              <td className="px-3 py-1 text-right tabular-nums">{x.seeds.length} / {need}</td>
              <td className="px-3 py-1 text-right tabular-nums">{x.confirmed}</td>
              <td className="px-3 py-1 text-xs text-slate-600">{x.seeds.map(z => `${z.seed}. ${z.school}`).join(' · ')}</td>
            </tr>
          )
        })}</tbody>
      </table>
    </div>
  )
  return (
    <div className="space-y-3 p-4 text-sm">
      <p className="text-slate-600">Playoff results come in through the Dual Result Import on the playoff dates{dates.length ? ` (${dates.join(', ')})` : ''}: a dual between two teams in the same bracket is recognized and marked as a playoff dual automatically.</p>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {groups.map(x => (
          <div key={x.key} className="border border-slate-200">
            <div className="flex items-center border-b border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold"><span>{x.label}</span>{x.champion && <span className="ml-auto text-emerald-700">Champion: {x.champion}</span>}</div>
            {x.games.length ? x.games.map(m => <p key={m.id} className="px-3 py-0.5 text-xs"><span className="text-slate-400">{m.date.slice(5)}</span> {m.round}: <a href={`/meets/${m.id}`} target="_blank" rel="noreferrer" className="hover:underline">{m.text}</a>{!m.marked && <span className="ml-1 text-amber-700">(not marked yet)</span>}</p>)
              : <p className="px-3 py-1 text-xs text-slate-400">No playoff duals yet.</p>}
          </div>
        ))}
      </div>
    </div>
  )
}
