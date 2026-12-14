'use client'
// Dual Result Import (Kyle 2026-12-03): the day's scheduled duals (duals, tri / quad pairings, dual tournaments) and the
// TrackWrestling paste. Paste the day's results in the importer above; the list below shows each scheduled dual with its
// result or open, plus duals that came in but aren't on the schedule. Clear the task when nothing is open.
import { Fragment, useCallback, useEffect, useRef, useState } from 'react'
import { useAdminGender } from '@/components/admin/AdminGenderContext'
import { ImportClient } from '@/app/admin/[side]/import/ImportClient'
import { ParentDuals } from '@/app/admin/[side]/import/ParentDuals'
import { ParentDualMonitor } from '@/app/admin/[side]/import/ParentDualMonitor'
import type { Task } from '../GlobalTaskPanel'
import type { DayReport, DayItem, DayEmail } from '@/lib/dualDay'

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
  // results that came in by email: Load puts one (or all of the day's) into the paste box below
  const [feed, setFeed] = useState<{ text: string; n: number } | null>(null)
  const [read, setRead] = useState<string | null>(null)
  const [tab, setTab] = useState<'day' | 'all'>('day')
  const pasteRef = useRef<HTMLElement>(null)
  const loadMail = (es: DayEmail[]) => {
    if (!es.length) return
    setFeed(f => ({ text: es.map(e => e.body).join('\n\n'), n: (f?.n ?? 0) + 1 }))
    setMsg(`${es.length === 1 ? 'That result is' : `${es.length} results are`} in the paste box below: Parse and import as usual.`)
    pasteRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
  const markMail = async (id: string, status: string) => { await fetch('/api/admin/emailed-results', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id, status }) }); load() }
  if (!date) return <p className="p-6 text-sm text-slate-500">This task has no date.</p>
  const mail = r?.mail
  const mailOf = (id: string | undefined) => mail?.duals.find(e => e.id === id)
  const waiting = (mail?.duals ?? []).filter(e => e.status === 'new')
  const today = waiting.filter(e => e.here), elsewhere = waiting.filter(e => !e.here)
  const handled = (mail?.duals ?? []).filter(e => e.here && e.status !== 'new')
  const md = (x: string | null) => (x ? `${Number(x.slice(5, 7))}/${Number(x.slice(8, 10))}` : '')
  const at = (x: string) => new Date(x).toLocaleString('en-US', { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' })
  // why each one is still on the list, in words
  const WHY: Record<DayEmail['why'], { tag: string; cls: string; note: (e: DayEmail) => string }> = {
    waiting: { tag: 'Not imported yet', cls: 'bg-amber-200 text-amber-900', note: () => 'Load it and import.' },
    changed: { tag: 'Score differs from what is imported', cls: 'bg-red-200 text-red-900', note: e => `On the site: ${e.onFile ?? '—'}. This email came in after that import: check which is right, re-import if this one is.` },
    again: { tag: 'Sent again, same score', cls: 'bg-slate-200 text-slate-700', note: () => 'Already imported with this score and it came in again. A bout may have changed: Read it, or mark it Done.' },
    untied: { tag: 'Schools not recognized', cls: 'bg-violet-200 text-violet-900', note: () => 'Its two schools couldn\u2019t be told, so it isn\u2019t known whether this dual is in. Load it: the import asks which schools they are and remembers.' },
  }
  const mailRow = (e: DayEmail, full = false) => (
    <div key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-slate-200 px-3 py-1.5 text-[13px]">
      {(full || !e.here) && <span className="w-10 tabular-nums text-slate-500">{md(e.meet_date)}</span>}
      <span className="font-semibold">{e.team1} {e.team1_score} · {e.team2} {e.team2_score}</span>
      <span className={`whitespace-nowrap px-1.5 text-[11px] font-semibold ${WHY[e.why].cls}`}>{WHY[e.why].tag}</span>
      <span className="text-xs text-slate-500">{e.bouts} bouts · received {at(e.received_at)}{e.here && !e.itemKey && e.why !== 'untied' ? ' · not on this day\u2019s schedule' : ''}{e.gender == null ? ' · boys or girls not clear from the weights' : ''}</span>
      <span className="ml-auto flex gap-2 text-xs">
        {e.dualId && <a href={`/meets/${e.dualId}`} target="_blank" rel="noreferrer" className="border border-slate-400 px-2 py-0.5">On the site</a>}
        <button onClick={() => loadMail([e])} className="bg-black px-2 py-0.5 font-semibold text-white">Load</button>
        <button onClick={() => setRead(o => (o === e.id ? null : e.id))} className="border border-slate-400 px-2 py-0.5">{read === e.id ? 'Hide' : 'Read'}</button>
        <button onClick={() => markMail(e.id, 'done')} className="border border-slate-400 px-2 py-0.5">Done</button>
      </span>
      <p className="w-full text-xs text-slate-600">{WHY[e.why].note(e)}</p>
      {read === e.id && <pre className="w-full whitespace-pre-wrap border border-slate-200 bg-white p-2 font-mono text-[11px]">{e.body}</pre>}
    </div>
  )

  const done = (i: DayItem) => !!i.result || !!i.closed
  return (
    <div className="space-y-4 p-4 text-sm">
      {/* Kyle 2026-12-14: parent duals are a check on the dual import, so they are confirmed here: this day's, and any other day's still waiting */}
      <div className="space-y-4 border border-black p-3"><ParentDuals gender={gender} date={date} /><ParentDualMonitor gender={gender} date={date} /></div>
      {/* Kyle 2026-12-13: every emailed result still to be looked at, from any day, on every day's task */}
      <div className="flex border-b border-black text-xs font-bold">
        <button onClick={() => setTab('day')} className={`px-4 py-1.5 ${tab === 'day' ? 'bg-black text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`}>{date}</button>
        <button onClick={() => setTab('all')} className={`border-l border-black px-4 py-1.5 ${tab === 'all' ? 'bg-black text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`}>Outstanding emailed results{mail?.ready ? ` (${waiting.length})` : ''}</button>
      </div>
      {tab === 'all' && mail?.ready && (
        <section className="border border-black">
          <div className="border-b border-black bg-slate-50 px-3 py-2"><span className="font-semibold text-slate-800">Every emailed result still to be looked at, any day</span> <span className="text-xs text-slate-500">{waiting.length} · one leaves the list when its dual is imported, or when you mark it Done</span></div>
          {!waiting.length && <p className="px-3 py-2 text-xs text-slate-500">Nothing outstanding.</p>}
          {(['changed', 'untied', 'waiting', 'again'] as const).map(w => { const list = waiting.filter(e => e.why === w).sort((x, y) => (x.meet_date ?? '').localeCompare(y.meet_date ?? '')); return list.length ? (
            <Fragment key={w}>
              <div className={`border-t border-slate-300 px-3 py-1 text-xs font-bold uppercase tracking-wide ${WHY[w].cls}`}>{WHY[w].tag} · {list.length}{w === 'waiting' && list.length > 1 && <button onClick={() => loadMail(list)} className="ml-3 underline">load all {list.length}</button>}</div>
              {list.map(e => mailRow(e, true))}
            </Fragment>) : null })}
        </section>
      )}
      {mail && !mail.ready && <p className="border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">Results by email: run docs/migrations/20261212_emailed_results.sql to switch this on.</p>}
      {tab === 'day' && mail?.ready && (
        <section className="border border-black">
          <div className="flex flex-wrap items-center gap-3 border-b border-black bg-slate-50 px-3 py-2">
            <span className="font-semibold text-slate-800">Results by email · {date}</span>
            <span className="text-xs text-slate-500">{today.length} waiting{handled.length ? ` · ${handled.length} already in` : ''}{elsewhere.length ? ` · ${elsewhere.length} from other days` : ''}</span>
            {today.length > 1 && <button onClick={() => loadMail(today)} className="ml-auto bg-black px-3 py-1 text-xs font-semibold text-white">Load all {today.length}</button>}
          </div>
          {!waiting.length && <p className="px-3 py-2 text-xs text-slate-500">{handled.length ? 'Every emailed result for this day is in.' : 'Nothing has come in by email for this day yet.'}</p>}
          {today.map(e => mailRow(e))}
          {elsewhere.length > 0 && <button onClick={() => setTab('all')} className="block w-full border-t border-slate-300 bg-amber-50 px-3 py-1.5 text-left text-xs font-semibold text-amber-900 underline">{elsewhere.length} more from other days still to be looked at: see Outstanding emailed results</button>}
          {mail.other.length > 0 && (
            <details className="border-t border-slate-200 px-3 py-1.5 text-xs">
              <summary className="cursor-pointer text-slate-600">Other mail that came in, not read as a dual result ({mail.other.length})</summary>
              {mail.other.map(o => (
                <div key={o.id} className="mt-1 border border-slate-200 p-2">
                  <div className="flex flex-wrap items-center gap-2"><b>{o.subject || '(no subject)'}</b><span className="text-slate-500">{o.from_addr} · {at(o.received_at)}</span>
                    <button onClick={() => markMail(o.id, 'dismissed')} className="ml-auto border border-slate-400 px-2 py-0.5">Dismiss</button></div>
                  <pre className="mt-1 max-h-60 overflow-auto whitespace-pre-wrap font-mono text-[11px]">{o.body}</pre>
                </div>
              ))}
            </details>
          )}
        </section>
      )}
      <section className={`border border-slate-200 ${tab === 'day' ? '' : 'hidden'}`}>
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
                        {i.emailed && <span className={`ml-2 whitespace-nowrap px-1.5 text-[11px] font-semibold ${i.result ? 'bg-emerald-200 text-emerald-900' : 'bg-sky-200 text-sky-900'}`}>{i.result ? (i.emailed.after ? 'emailed again' : 'came by email') : 'result emailed'} · {at(i.emailed.received_at)}</span>}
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
                            {i.emailed && mailOf(i.emailed.id) && <button onClick={() => loadMail([mailOf(i.emailed!.id)!])} className="mr-2 bg-black px-2 py-0.5 font-semibold text-white">Load</button>}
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
      <section ref={pasteRef} className="border border-slate-200">
        <div className="border-b border-slate-200 bg-slate-50 px-3 py-2 font-semibold text-slate-800">Paste the day&apos;s results (TrackWrestling)</div>
        {/* the list above refreshes by itself once an import is saved (Kyle 2026-12-07: imported duals still showed no result) */}
        <ImportClient onImported={load} feed={feed} />
      </section>
    </div>
  )
}
