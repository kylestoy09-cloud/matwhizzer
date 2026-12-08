'use client'
// Dual Result Import (Kyle 2026-12-03): the day's scheduled duals (duals, tri / quad pairings, dual tournaments) and the
// TrackWrestling paste. Paste the day's results in the importer above; the list below shows each scheduled dual with its
// result or open, plus duals that came in but aren't on the schedule. Clear the task when nothing is open.
import { Fragment, useCallback, useEffect, useState } from 'react'
import { useAdminGender } from '@/components/admin/AdminGenderContext'
import { ImportClient } from '@/app/admin/[side]/import/ImportClient'
import type { Task } from '../GlobalTaskPanel'
import type { DayReport, DayItem } from '@/lib/dualDay'

const dateOf = (k: string | null | undefined) => /(\d{4}-\d\d-\d\d)$/.exec(k ?? '')?.[1] ?? null

export function DualDayWorkspace({ task }: { task?: Task | null }) {
  const { gender } = useAdminGender()
  const date = dateOf(task?.process_key)
  const [r, setR] = useState<DayReport | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [moveTo, setMoveTo] = useState<Record<string, string>>({})
  const load = useCallback(() => { if (date) fetch(`/api/admin/dual-day?gender=${gender}&date=${date}`).then(x => x.json()).then(d => (d.error ? setMsg(d.error) : setR(d))) }, [date, gender])
  useEffect(() => { load() }, [load])
  // team playoff duals are marked as such by themselves (Kyle 2026-12-03: "that intelligence needs to exist")
  useEffect(() => {
    if (r?.extra.some(x => x.playoff && !x.marked)) fetch('/api/admin/dual-day', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ gender, date, action: 'mark_playoffs' }) }).then(x => x.json()).then(d => { if (!d.error) setR(d) })
  }, [r, gender, date])
  const act = async (body: Record<string, unknown>) => {
    setBusy(true); setMsg(null)
    try {
      const d = await (await fetch('/api/admin/dual-day', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ gender, date, ...body }) })).json()
      if (d.error) setMsg(d.error); else { setR(d); if (body.action === 'clear') setMsg('Task cleared') }
    } finally { setBusy(false) }
  }
  if (!date) return <p className="p-6 text-sm text-slate-500">This task has no date.</p>

  const done = (i: DayItem) => !!i.result || !!i.closed
  return (
    <div className="space-y-4 p-4 text-sm">
      <section className="border border-slate-200">
        <div className="flex items-center gap-3 border-b border-slate-200 bg-slate-50 px-3 py-2">
          <span className="font-semibold text-slate-800">Scheduled duals · {date}</span>{r?.playoffDay && <span className="bg-emerald-100 px-1.5 text-xs font-semibold text-emerald-800">team playoff day</span>}
          {r && <span className="text-xs text-slate-500">{r.items.length - r.open} of {r.items.length} done · {r.open} open{r.extra.length ? ` · ${r.extra.length} not on the schedule` : ''}</span>}
          <button onClick={load} className="text-xs text-sky-700 underline">refresh</button>
          <button disabled={busy || !r || r.open > 0 || !!task?.completed_at} onClick={() => act({ action: 'clear', task_id: task?.id })}
            className="ml-auto bg-slate-900 px-3 py-1 text-xs font-semibold text-white disabled:opacity-40">{task?.completed_at ? 'Cleared' : 'Clear task'}</button>
        </div>
        {msg && <p className="px-3 py-1 text-xs text-amber-700">{msg}</p>}
        {!r ? <p className="px-3 py-3 text-slate-400">Loading…</p> : (
          <table className="w-full text-[13px]">
            <tbody>
              {/* Kyle 2026-12-07: completed duals pulled apart from the unscored ones, each with its own color; a result
                  reads winner first — "Collingswood over Audubon" */}
              {([
                ['open', 'Awaiting results', r.items.filter(i => !done(i)), 'bg-amber-100 text-amber-900', 'bg-amber-50'],
                ['done', 'Completed', r.items.filter(i => !!i.result && !i.closed), 'bg-emerald-100 text-emerald-900', 'bg-emerald-50/40'],
                ['closed', "Didn't happen", r.items.filter(i => !!i.closed), 'bg-slate-100 text-slate-600', 'bg-slate-50 text-slate-500'],
              ] as const).filter(([, , list]) => list.length).map(([k, title, list, head, row]) => (
                <Fragment key={k}>
                  <tr className={head}><td colSpan={3} className="px-3 py-1.5 text-xs font-bold uppercase tracking-wide">{title} · {list.length}</td></tr>
                  {list.map(i => (
                    <tr key={i.key} className={`border-t border-white ${row}`}>
                      <td className="px-3 py-1.5">
                        {i.group && <span className="mr-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">{i.group}</span>}
                        {i.kind === 'dual_tournament' ? <span className="text-slate-600">{i.results?.length ? `${i.results.length} dual${i.results.length === 1 ? '' : 's'} among its teams` : 'every dual among its teams'}</span>
                          : i.result && !i.closed ? <a href={`/meets/${i.result.id}`} target="_blank" rel="noreferrer" className="font-semibold text-slate-900 hover:underline">{i.result.line}</a>
                          : <a href={`/meets/${i.key}`} target="_blank" rel="noreferrer" className="hover:underline">{i.label}</a>}
                      </td>
                      <td className="px-3 py-1.5">
                        {i.results?.length ? i.results.map(x => <a key={x.id} href={`/meets/${x.id}`} target="_blank" rel="noreferrer" className="block text-slate-800 hover:underline"><b>{x.line}</b> <span className="tabular-nums text-emerald-800">{x.pts}</span></a>)
                          : i.result && !i.closed ? <a href={`/meets/${i.result.id}`} target="_blank" rel="noreferrer" className="font-bold tabular-nums text-emerald-800 hover:underline">{i.result.pts}</a>
                          : i.closed && i.result ? <span className="text-sky-800">a result came in: {i.result.line} {i.result.pts}</span>
                          : i.closed ? <span>didn&apos;t happen</span>
                          : <span className="font-semibold text-amber-700">no result</span>}
                      </td>
                      <td className="px-3 py-1.5 text-right whitespace-nowrap text-xs">
                        {i.closed && i.result ? <button disabled={busy} onClick={() => act({ action: 'reopen', key: i.key })} className="font-semibold underline text-sky-800">put back on</button>
                          : i.closed ? <button disabled={busy} onClick={() => act({ action: 'reopen', key: i.key })} className="underline text-slate-500">undo</button>
                          : !i.result && <>
                            <button disabled={busy} onClick={() => act({ action: 'didnt_happen', key: i.key })} className="underline text-slate-600">didn&apos;t happen</button>
                            {i.kind === 'dual' && <span className="ml-2"><input type="date" value={moveTo[i.key] ?? ''} onChange={e => setMoveTo(m => ({ ...m, [i.key]: e.target.value }))} className="border border-slate-300 bg-white px-1 text-xs" />
                              <button disabled={busy || !moveTo[i.key]} onClick={() => act({ action: 'postpone', key: i.key, to: moveTo[i.key] })} className="ml-1 underline text-slate-600 disabled:opacity-40">move</button></span>}
                          </>}
                      </td>
                    </tr>
                  ))}
                </Fragment>
              ))}
              {r.disagreements?.length > 0 && <tr className="bg-red-50"><td colSpan={3} className="px-3 py-1 text-xs font-bold uppercase tracking-wide text-red-800">Live-scored, Track differs — the live result stands; review</td></tr>}
              {r.disagreements?.map(x => (
                <tr key={`d${x.id}`} className="border-t border-slate-100 bg-red-50/40">
                  <td className="px-3 py-1"><a href={`/meets/${x.dual_meet_id}`} target="_blank" rel="noreferrer" className="hover:underline">{x.label}</a></td>
                  <td className="px-3 py-1 text-slate-600">{x.what}: live {x.live} · Track {x.imported}</td>
                  <td className="px-3 py-1 text-right text-xs"><button disabled={busy} onClick={() => act({ action: 'resolve_disagreement', id: x.id })} className="underline text-red-800">reviewed</button></td>
                </tr>
              ))}
              {r.extra.some(x => x.playoff) && <tr className="bg-emerald-50"><td colSpan={3} className="px-3 py-1 text-xs font-bold uppercase tracking-wide text-emerald-800">Team playoffs</td></tr>}
              {r.extra.filter(x => x.playoff).map(x => (
                <tr key={x.id} className="border-t border-slate-100">
                  <td className="px-3 py-1"><a href={`/meets/${x.id}`} target="_blank" rel="noreferrer" className="font-semibold hover:underline">{x.line}</a></td>
                  <td className="px-3 py-1 font-bold tabular-nums text-slate-700">{x.pts}</td>
                  <td className="px-3 py-1 text-right text-xs text-emerald-800">{x.playoff}{x.marked ? ' ✓' : ' · marking…'}</td>
                </tr>
              ))}
              {r.extra.some(x => !x.playoff) && <tr className="bg-sky-50"><td colSpan={2} className="px-3 py-1 text-xs font-bold uppercase tracking-wide text-sky-800">Came in, not on the schedule — confirm each (check it isn&apos;t a JV result)</td>
                <td className="px-3 py-1 text-right text-xs">{r.extra.filter(x => !x.playoff).length > 1 && <button disabled={busy} onClick={() => act({ action: 'add_all_to_schedule' })} className="font-semibold underline text-sky-800">confirm all</button>}</td></tr>}
              {r.extra.filter(x => !x.playoff).map(x => (
                <tr key={x.id} className="border-t border-slate-100 bg-sky-50/40">
                  <td className="px-3 py-1"><a href={`/meets/${x.id}`} target="_blank" rel="noreferrer" className="font-semibold hover:underline">{x.line}</a></td>
                  <td className="px-3 py-1 font-bold tabular-nums text-slate-700">{x.pts}</td>
                  <td className="px-3 py-1 text-right text-xs"><button disabled={busy} onClick={() => act({ action: 'add_to_schedule', dual_meet_id: x.id })} className="underline text-sky-800">confirm — add to the schedule</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="border-t border-slate-100 px-3 py-1.5 text-[11px] text-slate-500">Open = on the schedule with no result yet. Each needs its result pasted below, or &ldquo;didn&apos;t happen&rdquo;, or a new date. The task clears when none are open.</p>
      </section>
      <section className="border border-slate-200">
        <div className="border-b border-slate-200 bg-slate-50 px-3 py-2 font-semibold text-slate-800">Paste the day&apos;s results (TrackWrestling)</div>
        {/* the list above refreshes by itself once an import is saved (Kyle 2026-12-07: imported duals still showed no result) */}
        <ImportClient onImported={load} />
      </section>
    </div>
  )
}
