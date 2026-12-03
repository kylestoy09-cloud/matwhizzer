'use client'
// Seed Tournaments / Tournament Results (Kyle 2026-12-03): the day's tournaments, each opening its Tournament Hub page
// (Seed: the bracket PDF; Results: the results CSV, review, close out). Clear the task when every one is done.
import { useCallback, useEffect, useState } from 'react'
import { useAdminGender } from '@/components/admin/AdminGenderContext'
import type { Task } from '../GlobalTaskPanel'
import type { DayTournament } from '@/lib/tournamentDay'

type SortKey = 'date' | 'name' | 'kind' | 'seeds' | 'bouts' | 'placements' | 'teamScores' | 'status'
const dateOf = (k: string | null | undefined) => /(\d{4}-\d\d-\d\d)$/.exec(k ?? '')?.[1] ?? null

// also the Tournament Hub's In-season · Seed / Results tabs: a span of days (range), no task to clear
export function TournamentDayWorkspace({ task, mode, range }: { task?: Task | null; mode: 'seed' | 'results'; range?: { from: string; to: string } }) {
  const { gender, side } = useAdminGender()
  const date = range?.from ?? dateOf(task?.process_key)
  const to = range?.to
  const [rows, setRows] = useState<DayTournament[] | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  // sortable (Kyle 2026-12-03); the default stays the server's order: by date, then name
  const [sort, setSort] = useState<{ k: SortKey; dir: 1 | -1 } | null>(null)
  const load = useCallback(() => { if (date) fetch(`/api/admin/tournament-day?gender=${gender}&date=${date}&mode=${mode}${to ? `&to=${to}` : ''}`).then(r => r.json()).then(d => (d.error ? setMsg(d.error) : setRows(d.rows))) }, [date, to, gender, mode])
  useEffect(() => { load() }, [load])
  const clear = async () => {
    const d = await (await fetch('/api/admin/tournament-day', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ gender, date, mode, task_id: task?.id }) })).json()
    setMsg(d.error ?? 'Task cleared')
  }
  if (!date) return <p className="p-6 text-sm text-slate-500">This task has no date.</p>
  const done = (r: DayTournament) => (mode === 'seed' ? (r.kind === 'dual_tournament' ? r.ranked > 0 : r.seeds > 0) : r.bouts > 0)
  const open = (rows ?? []).filter(r => !done(r)).length
  const val = (r: DayTournament, k: SortKey): string | number => k === 'date' ? (mode === 'results' ? r.dateEnd ?? r.dateStart : r.dateStart) : k === 'name' ? r.name : k === 'kind' ? r.kind : k === 'status' ? (done(r) ? 1 : 0) : r[k]
  const shown = sort ? [...(rows ?? [])].sort((a, b) => { const x = val(a, sort.k), y = val(b, sort.k); return (x < y ? -1 : x > y ? 1 : 0) * sort.dir }) : rows ?? []
  const H = ({ k, right, children }: { k: SortKey; right?: boolean; children: React.ReactNode }) => (
    <th onClick={() => setSort(s => (s?.k === k ? (s.dir === 1 ? { k, dir: -1 } : null) : { k, dir: 1 }))} className={`cursor-pointer select-none px-3 py-1 ${right ? 'text-right' : 'text-left'} hover:text-slate-900`}>{children}{sort?.k === k ? (sort.dir === 1 ? ' ▲' : ' ▼') : ''}</th>
  )
  return (
    <div className="p-4 text-sm">
      <div className="mb-2 flex items-center gap-3">
        <span className="font-semibold text-slate-800">{mode === 'seed' ? 'Tournaments to seed' : 'Tournaments to load results'} · {to ? `${date} to ${to}` : date}</span>
        {rows && <span className="text-xs text-slate-500">{rows.length - open} of {rows.length} done</span>}
        <button onClick={load} className="text-xs text-sky-700 underline">refresh</button>
        {task && <button disabled={!rows || open > 0 || !!task?.completed_at} onClick={clear} className="ml-auto bg-slate-900 px-3 py-1 text-xs font-semibold text-white disabled:opacity-40">{task?.completed_at ? 'Cleared' : 'Clear task'}</button>}
      </div>
      {msg && <p className="mb-2 text-xs text-amber-700">{msg}</p>}
      <table className="w-full border border-slate-200 text-[13px]">
        <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr>
          {to && <H k="date">Date</H>}<H k="name">Tournament</H><H k="kind">Type</H>
          <H k="seeds" right>Seeds</H><H k="bouts" right>Bouts</H><H k="placements" right>Places</H><H k="teamScores" right>Team scores</H><H k="status" right>{mode === 'seed' ? 'Seeded' : 'Loaded'}</H>
        </tr></thead>
        <tbody>
          {shown.map(r => (
            <tr key={r.eventId} className={`border-t border-slate-100 ${done(r) ? '' : 'bg-amber-50'}`}>
              {to && <td className="px-3 py-1 text-xs text-slate-500 whitespace-nowrap">{mode === 'results' ? r.dateEnd ?? r.dateStart : r.dateStart}</td>}
              <td className="px-3 py-1 font-medium">{r.name}</td>
              <td className="px-3 py-1 text-xs text-slate-500">{r.kind === 'dual_tournament' ? 'Dual tournament · rank teams' : 'Tournament'}</td>
              <td className="px-3 py-1 text-right tabular-nums">{r.kind === 'dual_tournament' ? (r.ranked ? `${r.ranked} ranked` : '—') : r.seeds || '—'}</td>
              <td className="px-3 py-1 text-right tabular-nums">{r.bouts || '—'}</td>
              <td className="px-3 py-1 text-right tabular-nums">{r.placements || '—'}</td>
              <td className="px-3 py-1 text-right tabular-nums">{r.teamScores || '—'}</td>
              <td className="px-3 py-1 text-right text-xs">
                {r.registryId ? <a href={`/admin/${side}/tournament-hub/${r.registryId}?tab=${mode === 'seed' ? 'seeds' : 'results'}`} target="_blank" rel="noreferrer" className="font-semibold text-sky-700 underline">{mode === 'seed' ? 'Seed' : 'Load results'} ›</a>
                  : <span className="text-amber-700">not set up in the Hub</span>}
              </td>
            </tr>
          ))}
          {rows && !rows.length && <tr><td colSpan={to ? 8 : 7} className="px-3 py-3 text-slate-400">No tournaments on the schedule for this day.</td></tr>}
        </tbody>
      </table>
    </div>
  )
}
