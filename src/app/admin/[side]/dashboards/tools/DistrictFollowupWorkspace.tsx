'use client'
// District Schools: Every One Has a Roster and Schedule (Kyle 2026-12-04) — the district schools still missing their own
// roster or schedule on TrackWrestling, to search for during the week; the full scan (Schedule Import) runs again after.
import { useEffect, useState } from 'react'
import { useAdminGender } from '@/components/admin/AdminGenderContext'

type Row = { schoolId: number; name: string; district: string | null; trackNames: string[]; noSchedule: boolean; noRoster: boolean; schedule: { round: number; lines: number; at: string } | null; roster: { round: number; listed: number; at: string } | null; onOthers: number }
const day = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })

export function DistrictFollowupWorkspace() {
  const { gender, side } = useAdminGender()
  const [d, setD] = useState<{ season: string; districtSchools: number; rows: Row[] } | null>(null)
  const [show, setShow] = useState<'all' | 'schedule' | 'roster' | 'both'>('all')
  const [copied, setCopied] = useState(false)
  useEffect(() => { setD(null); fetch(`/api/admin/district-followup?gender=${gender}`).then(r => r.json()).then(setD).catch(() => {}) }, [gender])
  if (!d) return <p className="p-6 text-sm text-slate-400">Loading…</p>
  const rows = d.rows.filter(r => show === 'all' || (show === 'schedule' ? r.noSchedule : show === 'roster' ? r.noRoster : r.noSchedule && r.noRoster))
  const n = { schedule: d.rows.filter(r => r.noSchedule).length, roster: d.rows.filter(r => r.noRoster).length, both: d.rows.filter(r => r.noSchedule && r.noRoster).length }
  const copy = () => {
    const text = rows.map(r => `${r.district ?? ''}\t${r.name}\tmissing: ${[r.noRoster && 'roster', r.noSchedule && 'schedule'].filter(Boolean).join(' + ')}`).join('\n')
    navigator.clipboard.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500) })
  }
  return (
    <div className="space-y-3 p-5 text-sm">
      <p className="text-xs text-slate-600">
        {d.season}: <b>{d.rows.length}</b> of {d.districtSchools} district schools still need something from TrackWrestling: <b>{n.roster}</b> no roster · <b>{n.schedule}</b> no schedule of their own · <b>{n.both}</b> neither.
        Duals other teams list against them don&apos;t count as their schedule (shown for context). Search these during the week, then run the full scan with the Schedule Import task; this list updates as their pages load.
      </p>
      <div className="flex items-center gap-1 text-xs">
        {([['all', `All (${d.rows.length})`], ['roster', `No roster (${n.roster})`], ['schedule', `No schedule (${n.schedule})`], ['both', `Neither (${n.both})`]] as const).map(([k, l]) => (
          <button key={k} onClick={() => setShow(k)} className={`border px-2 py-0.5 ${show === k ? 'border-black bg-black text-white' : 'border-slate-300'}`}>{l}</button>
        ))}
        <button onClick={copy} className="ml-auto border border-slate-300 px-2 py-0.5">{copied ? 'Copied' : 'Copy list'}</button>
      </div>
      <table className="w-full border border-slate-200 text-[12px]">
        <thead className="bg-slate-50 text-[11px] uppercase text-slate-500"><tr>
          <th className="px-3 py-1 text-left">District</th><th className="px-3 py-1 text-left">School</th><th className="px-3 py-1 text-left">Track name</th>
          <th className="px-3 py-1 text-left">Roster</th><th className="px-3 py-1 text-left">Schedule</th><th className="px-3 py-1 text-right">On others&apos; schedules</th>
        </tr></thead>
        <tbody>
          {rows.map(r => (
            <tr key={r.schoolId} className="border-t border-slate-100">
              <td className="px-3 py-1 text-slate-500">{r.district?.replace('District ', 'D') ?? '—'}</td>
              <td className="px-3 py-1"><a href={`/${side}/schools/${r.schoolId}`} target="_blank" rel="noreferrer" className="hover:underline">{r.name}</a></td>
              <td className="px-3 py-1 text-slate-500">{r.trackNames.join(' · ') || '—'}</td>
              <td className={`px-3 py-1 ${r.noRoster ? 'font-semibold text-red-700' : 'text-slate-500'}`}>{r.noRoster ? (r.roster ? `empty (round ${r.roster.round}, ${day(r.roster.at)})` : 'missing') : `${r.roster!.listed} listed`}</td>
              <td className={`px-3 py-1 ${r.noSchedule ? 'font-semibold text-red-700' : 'text-slate-500'}`}>{r.noSchedule ? (r.schedule ? `empty (round ${r.schedule.round}, ${day(r.schedule.at)})` : 'missing') : `${r.schedule!.lines} lines`}</td>
              <td className="px-3 py-1 text-right tabular-nums text-slate-500">{r.onOthers || '—'}</td>
            </tr>
          ))}
          {!rows.length && <tr><td colSpan={6} className="px-3 py-3 text-emerald-700">Every district school has its roster and schedule.</td></tr>}
        </tbody>
      </table>
    </div>
  )
}
