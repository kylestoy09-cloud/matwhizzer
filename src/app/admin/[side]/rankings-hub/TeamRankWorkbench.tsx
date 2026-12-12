'use client'
// Team Rankings (Kyle 2026-12-05): team wrestler quality, not power points. Pick the ranking week (week 1 = preseason)
// and the list (State, a section, a group); the order starts from team WRR (the average of the top 14 ratings on the
// roster); move schools up and down; Save keeps the top 25. Each row opens to its top 14. API: /api/admin/team-rank

import { Fragment, useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useAdminGender } from '@/components/admin/AdminGenderContext'
import { RATING_SHORT } from '@/lib/rating'

type Period = { week_id: number; label: string; saved: string[] }
type Row = { school_id: number; school: string; section: string | null; group: string | null; team_wrr: number; rated: number; top: { wrestler_id: string; name: string; wrr: number; weight: string | null; slot: number }[]; dual: { w: number; l: number; t: number; pct: number; margin: number }; dual_rank: number; prev_rank: number | null; wrr_rank: number }
// the week at a glance (Kyle 2026-12-07, as the Whiz Rank boards, for duals; src/lib/teamWeekReport.ts)
type TeamWeek = { grade: string | null; record: { wins: number; losses: number; ties: number }; duals: { date: string; dual_meet_id: string; opponent: string; won: boolean | null; score: string; opp_spot: number | null; state_spot: number | null; oos: boolean }[]; triangles: number[] }
type Predict = { pred: Record<string, number> | null; weeks: number; accuracy: { week: number; miss: number }[] }
type Board = { predict?: Predict; rows: Row[]; source: string; saved: boolean; depth?: number; report?: Record<number, TeamWeek> }
const GRADE_COLOR: Record<string, string> = { A: 'bg-emerald-600', B: 'bg-emerald-500', 'B-': 'bg-lime-500', 'C+': 'bg-amber-400', C: 'bg-amber-400', 'C-': 'bg-orange-400', D: 'bg-red-400', F: 'bg-red-600' }

const th = 'px-3 py-1 text-left text-[11px] font-semibold uppercase text-slate-500 whitespace-nowrap'
const td = 'px-3 py-1 text-sm whitespace-nowrap'

export function TeamRankWorkbench() {
  const { gender } = useAdminGender()
  const side = gender === 'F' ? 'girls' : 'boys'
  const [periods, setPeriods] = useState<Period[]>([])
  const [lists, setLists] = useState<string[]>([])
  const [top, setTop] = useState(25)
  const [lineup, setLineup] = useState(14)
  const [missing, setMissing] = useState(false)
  const [week, setWeek] = useState<number | null>(null)
  const [list, setList] = useState('State')
  const [board, setBoard] = useState<Board | null>(null)
  const cut = board?.depth ?? top   // how deep this list ranks: State 100 boys / 75 girls, others 25
  const [order, setOrder] = useState<Row[]>([])
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [open, setOpen] = useState<number | null>(null)
  const [showAll, setShowAll] = useState(false)

  const loadPeriods = useCallback(async () => {
    const d = await (await fetch(`/api/admin/team-rank?gender=${gender}`)).json()
    if (d.error) { setMsg({ ok: false, text: d.error }); return }
    setPeriods(d.periods); setLists(d.lists); setTop(d.top); setLineup(d.lineup); setMissing(d.tableMissing)
    setWeek(w => w ?? d.periods[0]?.week_id ?? null)
  }, [gender])
  useEffect(() => { loadPeriods() }, [loadPeriods])

  const loadBoard = useCallback(async () => {
    if (week == null) return
    setBusy(true); setOpen(null)
    try {
      const d = await (await fetch(`/api/admin/team-rank?gender=${gender}&week=${week}&list=${encodeURIComponent(list)}`)).json()
      if (d.error) { setMsg({ ok: false, text: d.error }); return }
      setBoard(d); setOrder(d.rows); setDirty(false); setShowAll(false)
    } finally { setBusy(false) }
  }, [gender, week, list])
  useEffect(() => { loadBoard() }, [loadBoard])

  const move = (i: number, to: number) => {
    if (to < 0 || to >= order.length) return
    setOrder(o => { const n = [...o]; const [r] = n.splice(i, 1); n.splice(to, 0, r); return n })
    setDirty(true)
  }

  async function save() {
    setBusy(true)
    try {
      const d = await (await fetch('/api/admin/team-rank', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gender, week, list, order: order.slice(0, cut).map(r => r.school_id) }) })).json()
      if (d.error) { setMsg({ ok: false, text: d.error }); return }
      setDirty(false); setMsg({ ok: true, text: `${list} saved (${d.saved}).` })
      await Promise.all([loadPeriods(), loadBoard()])
    } finally { setBusy(false) }
  }

  const period = periods.find(p => p.week_id === week)
  const shown = showAll ? order : order.slice(0, cut + 15)

  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-500">Team wrestler quality: team {RATING_SHORT} is the school&apos;s best lineup, one wrestler per weight (each at his rating&apos;s weight or one up), averaged over the {lineup} weights (an empty weight counts 0). Not power points. Move schools up and down, then Save; the top {cut} are kept{list === 'State' ? ` (the State list ranks ${cut} deep, so every list can judge a dual against one State order; the site shows the top ${top})` : ''}.</p>
      {missing && <p className="border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">Run docs/migrations/20261205_team_ranking_lists.sql to save lists.</p>}
      {msg && <div className={`border px-3 py-2 text-sm ${msg.ok ? 'border-green-200 bg-green-50 text-green-800' : 'border-red-200 bg-red-50 text-red-800'}`}>{msg.text} <button onClick={() => setMsg(null)} className="ml-2 text-xs underline">dismiss</button></div>}

      <div className="flex flex-wrap gap-1.5">
        {periods.map(p => (
          <button key={p.week_id} onClick={() => setWeek(p.week_id)}
            className={`border px-2.5 py-1 text-xs font-medium ${p.week_id === week ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 text-slate-600 hover:bg-slate-50'}`}>
            {p.label} <span className="opacity-60">{p.saved.length}/{lists.length}</span>
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-1">
        {lists.map(l => (
          <button key={l} onClick={() => setList(l)}
            className={`border px-2.5 py-0.5 text-xs font-medium ${l === list ? 'border-slate-900 bg-slate-900 text-white' : period?.saved.includes(l) ? 'border-emerald-400 bg-emerald-50 text-emerald-800' : 'border-slate-300 text-slate-600 hover:bg-slate-50'}`}>
            {l}{period?.saved.includes(l) ? ' ✓' : ''}
          </button>
        ))}
      </div>

      {board && (
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-sm font-semibold text-slate-800">{period?.label} · {list}</h2>
          <span className="text-xs text-slate-400">{order.length} schools · order from: {board.source}{dirty ? ' (unsaved changes)' : ''}</span>
          {(() => { const p = board.predict; if (!p) return null; const last = p.accuracy[p.accuracy.length - 1]
            return <span className="text-xs text-indigo-700">{p.pred ? `Pred: learned from ${p.weeks} week${p.weeks === 1 ? '' : 's'}${last ? ` · week ${last.week} missed by ${last.miss} spots on average` : ''}` : 'Pred: learning — predictions start once a week after week 1 is saved'}</span> })()}
          <button onClick={save} disabled={busy || (!dirty && board.saved)} className="ml-auto bg-slate-900 px-3 py-1 text-xs font-medium text-white hover:bg-slate-700 disabled:opacity-40">Save {list}</button>
        </div>
      )}

      {busy && !board ? <p className="text-sm text-slate-400">Loading…</p> : board && (
        <div className="overflow-x-auto border border-slate-200">
          <table className="min-w-full">
            <thead className="border-b border-slate-200 bg-slate-50"><tr>
              <th className={th}></th><th className={th}>Rank</th><th className={th} title="Predicted spot, from how past weeks moved after results like this week's">Pred</th><th className={th}>Before</th><th className={th}>School</th><th className={th}>Section</th><th className={th}>Group</th>
              <th className={th} title="Dual test (Kyle 2026-12-11): this lineup against every other ranked team's, each bout projected — record, average margin, and its place on that">Dual test</th><th className={th}>Dual #</th><th className={th}>Team {RATING_SHORT}</th><th className={th} title="The week's grade from its duals (since the last ranking)">Wk</th><th className={th}>{RATING_SHORT} #</th><th className={th}>Rated</th><th className={th}></th>
            </tr></thead>
            <tbody>
              {shown.map((r, i) => (
                <Fragment key={r.school_id}>
                  {i === cut && <tr><td colSpan={14} className="border-t-2 border-slate-900 bg-slate-50 px-3 py-0.5 text-[11px] font-semibold uppercase text-slate-500">Not ranked</td></tr>}
                  <tr className={`border-t border-slate-100 ${i < cut ? '' : 'text-slate-500'} ${i === top && cut > top ? 'border-t-2 border-t-slate-400' : ''}`}>
                    <td className={`${td} text-slate-400`}>
                      <button onClick={() => move(i, i - 1)} className="px-1 hover:text-slate-900" title="Up">▲</button>
                      <button onClick={() => move(i, i + 1)} className="px-1 hover:text-slate-900" title="Down">▼</button>
                      <input type="number" min={1} max={order.length} placeholder="#" title="Move to"
                        onKeyDown={e => { if (e.key === 'Enter') { const n = Number((e.target as HTMLInputElement).value); if (n >= 1) move(i, n - 1); (e.target as HTMLInputElement).value = '' } }}
                        className="ml-1 w-10 border border-slate-200 px-1 text-xs" />
                    </td>
                    <td className={`${td} font-bold tabular-nums`}>{i < cut ? i + 1 : ''}</td>
                    <td className={`${td} tabular-nums text-indigo-700`}>{(() => { const p = board?.predict?.pred?.[String(r.school_id)]; return p == null ? <span className="text-slate-300">—</span> : <>{p}{p !== i + 1 && <span className="ml-0.5 text-[10px]">{p < i + 1 ? '▲' : '▼'}</span>}</> })()}</td>
                    <td className={`${td} tabular-nums text-slate-400`}>{r.prev_rank ?? '—'}</td>
                    <td className={`${td} font-medium`}>{r.school}{(board?.report?.[r.school_id]?.triangles ?? []).map((t, _k, all) => <span key={t} title="three schools that beat each other in a circle this season" className="ml-1 inline-flex h-4 w-4 items-center justify-center text-[9px] font-bold text-amber-800" style={{ clipPath: 'polygon(50% 0, 100% 100%, 0 100%)', background: '#fcd34d', paddingTop: 4 }}>{all.length > 1 || t > 1 ? t : ''}</span>)}</td>
                    <td className={`${td} text-slate-600`}>{r.section ?? '—'}</td>
                    <td className={`${td} text-slate-600`}>{r.group ?? '—'}</td>
                    {/* the dual test (Kyle 2026-12-11): the dot = out of order on it against the schools around */}
                    <td className={`${td} tabular-nums font-semibold whitespace-nowrap`} title={`Average margin ${r.dual.margin > 0 ? '+' : ''}${r.dual.margin} a dual`}>
                      {(() => { const above = shown.slice(0, i).some(x => r.dual_rank < x.dual_rank), below = shown.slice(i + 1).some(x => r.dual_rank > x.dual_rank); return above || below ? <span title={above ? 'Better dual test than a school ranked ahead' : 'Worse dual test than a school ranked behind'} className={`mr-1 inline-block h-2.5 w-2.5 rounded-full ${above ? 'bg-emerald-500' : 'bg-red-500'}`} /> : null })()}
                      {r.dual.w}-{r.dual.l}{r.dual.t ? `-${r.dual.t}` : ''} <span className="text-xs font-normal text-slate-500">{r.dual.margin > 0 ? '+' : ''}{r.dual.margin}</span>
                    </td>
                    <td className={`${td} tabular-nums`}>{r.dual_rank}</td>
                    <td className={`${td} tabular-nums`}>{r.team_wrr.toFixed(2)}</td>
                    <td className={td}>{(() => { const w = board?.report?.[r.school_id]; return w?.grade ? <span title={`${w.record.wins}-${w.record.losses}${w.record.ties ? `-${w.record.ties}` : ''} in duals this week`} className={`inline-block min-w-[1.6rem] rounded px-1 text-center text-xs font-bold text-white ${GRADE_COLOR[w.grade] ?? 'bg-slate-400'}`}>{w.grade}</span> : <span className="text-slate-300">—</span> })()}</td>
                    <td className={`${td} tabular-nums`}>{r.wrr_rank}</td>
                    <td className={`${td} tabular-nums ${r.rated < lineup ? 'text-amber-700' : ''}`}>{r.rated}/{lineup}</td>
                    <td className={td}><button onClick={() => setOpen(open === r.school_id ? null : r.school_id)} className="text-xs text-slate-500 underline">{open === r.school_id ? 'hide' : 'week & lineup ▾'}</button></td>
                  </tr>
                  {open === r.school_id && (
                    <tr><td colSpan={14} className="bg-slate-50 px-4 py-2">
                      {(() => { const w = board?.report?.[r.school_id]; return w && (
                        <div className="mb-2 text-xs">
                          <p className="font-semibold text-slate-700">This week (since the last ranking): {w.record.wins}-{w.record.losses}{w.record.ties ? `-${w.record.ties}` : ''} in duals{w.grade ? ` · grade ${w.grade}` : ''}</p>
                          {w.duals.length === 0 ? <p className="text-slate-400">No duals this week.</p> : (
                            <ul className="mt-0.5 space-y-0.5">{w.duals.map(d => (
                              <li key={d.dual_meet_id}><span className={`font-bold ${d.won ? 'text-emerald-700' : d.won === false ? 'text-red-700' : 'text-slate-600'}`}>{d.won ? 'W' : d.won === false ? 'L' : 'T'}</span> {d.score} vs <Link href={`/meets/${d.dual_meet_id}`} target="_blank" className="hover:underline">{d.opponent}</Link>
                                <span className="text-slate-500"> · {d.oos ? 'out of state (not graded)' : `${d.opp_spot ? `#${d.opp_spot} on this list · ` : ''}${d.state_spot ? `#${d.state_spot} State` : 'not on the State list'}`} · {new Date(`${d.date}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span></li>
                            ))}</ul>
                          )}
                        </div>
                      ) })()}
                      {r.top.length === 0 ? <p className="text-xs text-slate-400">No rated wrestlers on the roster.</p> : (
                        <table className="text-xs"><tbody>
                          {r.top.map((w, j) => (
                            <tr key={w.wrestler_id}><td className="px-2 py-0.5 tabular-nums text-slate-400">{j + 1}</td>
                              <td className="px-2 py-0.5"><Link href={`/admin/${side}/wrestlers/${w.wrestler_id}`} className="hover:underline">{w.name}</Link></td>
                              <td className="px-2 py-0.5 tabular-nums text-slate-500">{w.slot}{w.weight !== String(w.slot) && <span className="text-amber-700"> (up from {w.weight})</span>}</td>
                              <td className="px-2 py-0.5 tabular-nums font-semibold">{w.wrr.toFixed(1)}</td></tr>
                          ))}
                        </tbody></table>
                      )}
                    </td></tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
          {order.length > shown.length && <button onClick={() => setShowAll(true)} className="w-full py-1.5 text-xs text-slate-500 hover:text-slate-800">Show all {order.length}</button>}
        </div>
      )}
    </div>
  )
}
