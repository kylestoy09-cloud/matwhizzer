// Tournament Hub → Jamborees (girls; Kyle 2026-12-13: "we work out of tasks and the tournament hub which hosts the
// jamborees so let's put the jamboree hub in there and when we open jamborees, we can import the jamboree"). The
// season's jamborees, each opening straight on its results import; a new one starts from its name and date.
import Link from 'next/link'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { getWorkingSeason } from '@/lib/season-context'

const mdy = (iso: string | null) => (iso ? `${iso.slice(5, 7)}/${iso.slice(8, 10)}/${iso.slice(0, 4)}` : '')

export async function JamboreesSection() {
  const db = createSupabaseAdmin()
  const season = await getWorkingSeason('F')
  const { data: jams } = await db.from('jamborees_girls').select('id, name, start_date').eq('season', season.label).order('start_date')
  const ids = (jams ?? []).map(j => j.id as string)
  const [{ data: regs }, { data: meets }, { data: evs }] = await Promise.all([
    ids.length ? db.from('tournament_registry').select('id, jamboree_id').in('jamboree_id', ids) : Promise.resolve({ data: [] as { id: string; jamboree_id: string }[] }),
    ids.length ? db.from('dual_meets_girls').select('jamboree_id').in('jamboree_id', ids).limit(20000) : Promise.resolve({ data: [] as { jamboree_id: string }[] }),
    ids.length ? db.from('girls_schedule_events').select('jamboree_id, teams').in('jamboree_id', ids) : Promise.resolve({ data: [] as { jamboree_id: string; teams: number[] | null }[] }),
  ])
  const reg = new Map((regs ?? []).map(r => [r.jamboree_id as string, r.id as string]))
  const pairings = new Map<string, number>()
  for (const m of meets ?? []) pairings.set(m.jamboree_id as string, (pairings.get(m.jamboree_id as string) ?? 0) + 1)
  const teams = new Map((evs ?? []).map(e => [e.jamboree_id as string, ((e.teams as number[] | null) ?? []).length]))
  const today = new Date().toISOString().slice(0, 10)
  const open = (j: { id: string; name: string; start_date: string | null }) =>
    reg.has(j.id) ? `/admin/girls/tournament-hub/${reg.get(j.id)}?tab=results` : `/admin/girls/import-jamboree?name=${encodeURIComponent(j.name)}&date=${encodeURIComponent(mdy(j.start_date))}`
  const rows = jams ?? []
  const waiting = rows.filter(j => !pairings.get(j.id) && (j.start_date ?? '9') <= today).length
  return (
    <div className="max-w-5xl space-y-4 p-4">
      <div>
        <h2 className="text-lg font-bold text-slate-900">Girls Jamborees, {season.label}</h2>
        <p className="text-sm text-slate-500">{rows.length} this season{waiting ? ` · ${waiting} wrestled with no results in yet` : ''}. Open one to import its results.</p>
      </div>
      <form action="/admin/girls/import-jamboree" method="get" className="flex flex-wrap items-end gap-2 border border-slate-200 bg-slate-50 px-3 py-2">
        <label className="text-xs font-semibold text-slate-600">New jamboree<input name="name" required placeholder="Howell Jamboree" className="mt-1 block w-64 border border-slate-300 bg-white px-2 py-1 text-sm font-normal" /></label>
        <label className="text-xs font-semibold text-slate-600">Date wrestled<input name="date" required placeholder="MM/DD/YYYY" pattern="\d{2}/\d{2}/\d{4}" className="mt-1 block w-32 border border-slate-300 bg-white px-2 py-1 text-sm font-normal" /></label>
        <button className="bg-black px-3 py-1.5 text-xs font-medium text-white">Import its results</button>
        <span className="text-xs text-slate-500">For one that isn&apos;t in the list below. It is added when its results are imported.</span>
      </form>
      <div className="overflow-x-auto border border-slate-200">
        <table className="w-full text-sm">
          <thead className="bg-slate-50">
            <tr>
              <th className="px-3 py-1 text-left text-xs font-semibold uppercase text-slate-500">Date</th>
              <th className="px-3 py-1 text-left text-xs font-semibold uppercase text-slate-500">Jamboree</th>
              <th className="px-3 py-1 text-left text-xs font-semibold uppercase text-slate-500">Teams</th>
              <th className="px-3 py-1 text-left text-xs font-semibold uppercase text-slate-500">Results</th>
              <th className="px-3 py-1" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map(j => {
              const n = pairings.get(j.id) ?? 0, past = (j.start_date ?? '9') <= today
              return (
                <tr key={j.id} className={!n && past ? 'bg-amber-50' : ''}>
                  <td className="whitespace-nowrap px-3 py-1 text-slate-600">{mdy(j.start_date)}</td>
                  <td className="px-3 py-1 font-medium text-slate-900"><Link href={open(j)} className="hover:underline">{j.name}</Link></td>
                  <td className="px-3 py-1 text-slate-600">{teams.get(j.id) || ''}</td>
                  <td className="px-3 py-1 text-slate-600">{n ? `${n} pairing${n === 1 ? '' : 's'} in` : past ? 'Not in yet' : 'Not wrestled yet'}</td>
                  <td className="whitespace-nowrap px-3 py-1 text-right"><Link href={open(j)} className="font-semibold text-blue-700 underline">{n ? 'Open' : 'Import results'} →</Link></td>
                </tr>
              )
            })}
            {!rows.length && <tr><td colSpan={5} className="px-3 py-4 text-slate-500">No jamborees set up for this season yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  )
}
