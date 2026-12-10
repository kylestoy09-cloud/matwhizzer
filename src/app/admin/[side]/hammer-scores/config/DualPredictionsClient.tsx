'use client'
// Dual Predictions (Kyle 2026-12-07): how our dual predictions did, day by day — "our record based on our line ups, our
// record based on actual line ups", for the dual (team) winner and for each weight / bout. On the WRR Formula page
// (its own tab) and at the bottom of the Snap Shot's daily page (that day only). src/lib/dualPredictions.ts.
import { useEffect, useState } from 'react'
import type { DayTotals, DualRow, Rec } from '@/lib/dualPredictions'

const pct = (r: Rec) => (r.right + r.wrong ? `${Math.round((100 * r.right) / (r.right + r.wrong))}%` : '—')
const rec = (r: Rec) => `${r.right}-${r.wrong}${r.tossUps ? ` (${r.tossUps} even)` : ''}`
const add = (a: Rec, b: Rec): Rec => ({ right: a.right + b.right, wrong: a.wrong + b.wrong, tossUps: a.tossUps + b.tossUps })
const KIND: Record<string, string> = { pin: 'Pin', tech: 'TF', major: 'MD', dec: 'Dec', ot: 'OT', forfeit: 'FF' }
const fmtDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })
const th = 'px-3 py-1 text-left text-xs font-semibold uppercase tracking-wide text-slate-500 whitespace-nowrap'
const td = 'px-3 py-1 whitespace-nowrap'

function RecCells({ t }: { t: Pick<DayTotals, 'lineupDuals' | 'lineupBouts' | 'actualDuals' | 'actualBouts'> }) {
  return <>
    <td className={`${td} border-l border-slate-200 font-mono`}>{rec(t.lineupDuals)} <span className="text-slate-500">{pct(t.lineupDuals)}</span></td>
    <td className={`${td} font-mono`}>{rec(t.lineupBouts)} <span className="text-slate-500">{pct(t.lineupBouts)}</span></td>
    <td className={`${td} border-l border-slate-200 font-mono`}>{rec(t.actualDuals)} <span className="text-slate-500">{pct(t.actualDuals)}</span></td>
    <td className={`${td} font-mono`}>{rec(t.actualBouts)} <span className="text-slate-500">{pct(t.actualBouts)}</span></td>
  </>
}

function Head() {
  return (
    <thead className="bg-slate-50">
      <tr className="border-b border-slate-200">
        <th className={th} colSpan={2} />
        <th className={`${th} border-l border-slate-200 text-center`} colSpan={2}>Our lineups</th>
        <th className={`${th} border-l border-slate-200 text-center`} colSpan={2}>Actual lineups</th>
      </tr>
      <tr className="border-b border-slate-200">
        <th className={th}>Day</th><th className={th}>Duals</th>
        <th className={`${th} border-l border-slate-200`}>Duals</th><th className={th}>Weights</th>
        <th className={`${th} border-l border-slate-200`}>Duals</th><th className={th}>Bouts</th>
      </tr>
    </thead>
  )
}

export function DualPredictionsClient({ gender, date }: { gender: 'M' | 'F'; date?: string }) {
  const [days, setDays] = useState<DayTotals[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [day, setDay] = useState<string | null>(date ?? null)
  const [duals, setDuals] = useState<{ day: string; rows: DualRow[] } | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  // Re-run (Kyle 2026-12-08): predict a day's duals again from the current records — a dual scored live or corrected
  // since gets its prediction; then the tables reload
  const [reload, setReload] = useState(0)
  const [runDay, setRunDay] = useState<string>(date ?? '')
  const [running, setRunning] = useState(false)
  const [runMsg, setRunMsg] = useState<string | null>(null)
  const rerun = async () => {
    const d = runDay || day || days?.[0]?.date
    if (!d) return
    setRunning(true); setRunMsg(null)
    try {
      const j = await fetch('/api/admin/dual-predictions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ gender, date: d }) }).then(r => r.json())
      setRunMsg(j.error ? j.error : `Re-ran ${d}: ${j.run?.recorded ?? 0} dual${j.run?.recorded === 1 ? '' : 's'} predicted${j.run?.skipped ? ` (${j.run.skipped})` : ''}.`)
      if (!j.error) setReload(n => n + 1)
    } catch (e) { setRunMsg(String(e)) }
    setRunning(false)
  }

  useEffect(() => {
    fetch(`/api/admin/dual-predictions?gender=${gender}`).then(r => r.json()).then(j => (j.error ? setErr(j.error) : setDays(j.days))).catch(e => setErr(String(e)))
  }, [gender, reload])
  useEffect(() => { setDay(date ?? null) }, [date])
  useEffect(() => {
    if (!day) return
    fetch(`/api/admin/dual-predictions?gender=${gender}&date=${day}`).then(r => r.json()).then(j => (j.error ? setErr(j.error) : setDuals({ day, rows: j.duals }))).catch(e => setErr(String(e)))
  }, [gender, day, reload])

  if (err) return <p className="text-sm text-red-600">{err}</p>
  if (!days) return <p className="text-sm text-slate-500">Loading…</p>
  const shown = date ? days.filter(d => d.date === date) : days
  const total = days.reduce((a, d) => ({ lineupDuals: add(a.lineupDuals, d.lineupDuals), lineupBouts: add(a.lineupBouts, d.lineupBouts), actualDuals: add(a.actualDuals, d.actualDuals), actualBouts: add(a.actualBouts, d.actualBouts), duals: a.duals + d.duals }),
    { lineupDuals: { right: 0, wrong: 0, tossUps: 0 }, lineupBouts: { right: 0, wrong: 0, tossUps: 0 }, actualDuals: { right: 0, wrong: 0, tossUps: 0 }, actualBouts: { right: 0, wrong: 0, tossUps: 0 }, duals: 0 })

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {!date && <input type="date" value={runDay || day || days[0]?.date || ''} onChange={e => setRunDay(e.target.value)} className="border border-slate-300 px-2 py-1 font-mono text-sm" />}
        <button disabled={running} onClick={rerun} className="border border-slate-900 bg-slate-900 px-3 py-1 text-sm font-semibold text-white disabled:opacity-40">{running ? 'Re-running…' : date ? 'Re-run this day' : 'Re-run the day'}</button>
        <span className="text-xs text-slate-500">predicts that day&apos;s duals again from the current records (a dual scored live or fixed since gets its prediction)</span>
        {runMsg && <span className="text-xs font-semibold text-slate-700">{runMsg}</span>}
      </div>
      {!date && (
        <p className="text-sm text-slate-500">
          Each imported dual is predicted two ways, frozen at import from the ratings going into its day. <b>Our lineups</b>: the
          lineup game — from the lightest weight up, home sends first, then away, alternating; the other team answers with
          whoever of its men left scores best. <b>Actual lineups</b>: the matchups that happened. Scored pin 6, tech 5, major 4,
          decision 3, forfeit 6. Duals = the team winner; weights = who won each weight; bouts = each contested bout (forfeits
          left out). An even call isn&apos;t counted right or wrong.
        </p>
      )}
      {!shown.length ? <p className="text-sm text-slate-500">{date ? 'No dual predictions for this day.' : 'No dual predictions yet — they start with the first dual import.'}</p> : (
        <div className="overflow-x-auto border border-slate-200">
          <table className="min-w-full text-sm">
            <Head />
            <tbody>
              {!date && days.length > 1 && (
                <tr className="border-b border-slate-200 bg-slate-50 font-semibold"><td className={td}>Season</td><td className={`${td} font-mono`}>{total.duals}</td><RecCells t={total} /></tr>
              )}
              {shown.map(d => (
                <tr key={d.date} onClick={() => !date && setDay(d.date)} className={`border-b border-slate-100 ${!date ? 'cursor-pointer hover:bg-slate-50' : ''} ${day === d.date && !date ? 'bg-blue-50' : ''}`}>
                  <td className={td}>{fmtDay(d.date)}</td><td className={`${td} font-mono`}>{d.duals}</td><RecCells t={d} />
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {day && duals?.day === day && duals.rows.length > 0 && (
        <div>
          {!date && <h3 className="mb-2 text-sm font-bold text-slate-800">{fmtDay(day)} — each dual</h3>}
          <div className="overflow-x-auto border border-slate-200">
            <table className="min-w-full text-sm">
              <thead className="bg-slate-50"><tr className="border-b border-slate-200">
                {['Dual (away @ home)', 'Our lineups', 'Actual lineups', 'Final', ''].map((h, i) => <th key={i} className={th}>{h}</th>)}
              </tr></thead>
              <tbody>
                {duals.rows.map(r => {
                  const won = r.actual.home == null || r.actual.away == null ? null : r.actual.home > r.actual.away ? 'home' : r.actual.away > r.actual.home ? 'away' : 'tie'
                  const mark = (h: number, a: number) => { const p = h > a ? 'home' : a > h ? 'away' : 'tie'; return won == null || won === 'tie' || p === 'tie' ? <span className="text-slate-400">–</span> : p === won ? <span className="text-green-600">✓</span> : <span className="text-red-600">✗</span> }
                  const isOpen = open === r.id
                  return [
                    <tr key={r.id} onClick={() => setOpen(isOpen ? null : r.id)} className="cursor-pointer border-b border-slate-100 hover:bg-slate-50">
                      <td className={td}>{r.away} @ <b>{r.home}</b></td>
                      <td className={`${td} font-mono`}>{r.lineup ? <>{r.lineup.away}–{r.lineup.home} {mark(r.lineup.home, r.lineup.away)}</> : <span className="text-xs text-slate-400">{r.lineupNote ?? '—'}</span>}</td>
                      <td className={`${td} font-mono`}>{r.actualPred.away}–{r.actualPred.home} {mark(r.actualPred.home, r.actualPred.away)}</td>
                      <td className={`${td} font-mono font-semibold`}>{r.actual.away ?? '?'}–{r.actual.home ?? '?'}</td>
                      <td className={`${td} text-xs text-slate-400`}>{isOpen ? '▲' : '▼'}</td>
                    </tr>,
                    isOpen && (
                      <tr key={`${r.id}-w`} className="border-b border-slate-200 bg-slate-50/60">
                        <td colSpan={5} className="px-3 py-2">
                          <table className="min-w-full text-xs">
                            <thead><tr>{['Wt', 'Our lineup (away vs home)', 'Our pick', 'Actual matchup (away vs home)', 'Our pick', 'Result'].map((h, i) => <th key={i} className="px-2 py-1 text-left font-semibold uppercase text-slate-500">{h}</th>)}</tr></thead>
                            <tbody>
                              {r.weights.map(w => {
                                const who = (s: string | null | undefined) => (s === 'home' ? r.home : s === 'away' ? r.away : s === 'even' ? 'Even' : '—')
                                const ok = (p: string | null | undefined) => (!w.actual?.won || !p || p === 'even' ? '' : p === w.actual.won ? 'text-green-700' : 'text-red-600')
                                return (
                                  <tr key={w.weight} className="border-t border-slate-200">
                                    <td className="px-2 py-1 font-mono">{w.weight}</td>
                                    <td className="px-2 py-1">{w.lineup ? <>{w.lineup.away ?? <i className="text-slate-400">open</i>} vs {w.lineup.home ?? <i className="text-slate-400">open</i>} <span className="text-slate-400">({w.lineup.first} sends first)</span></> : '—'}</td>
                                    <td className={`px-2 py-1 font-semibold ${ok(w.lineup?.pick)}`}>{w.lineup ? `${who(w.lineup.pick)}${w.lineup.kind ? ` · ${KIND[w.lineup.kind] ?? w.lineup.kind}` : ''}` : '—'}</td>
                                    <td className="px-2 py-1">{w.actual ? <>{w.actual.away ?? <i className="text-slate-400">open</i>} vs {w.actual.home ?? <i className="text-slate-400">open</i>}</> : '—'}</td>
                                    <td className={`px-2 py-1 font-semibold ${w.actual?.kind === 'forfeit' ? '' : ok(w.actual?.pick)}`}>{w.actual ? `${who(w.actual.pick)}${w.actual.kind ? ` · ${KIND[w.actual.kind] ?? w.actual.kind}` : ''}` : '—'}</td>
                                    <td className="px-2 py-1">{w.actual?.won ? `${who(w.actual.won)}${w.actual.result ? ` · ${w.actual.result}` : ''}` : '—'}</td>
                                  </tr>
                                )
                              })}
                            </tbody>
                          </table>
                        </td>
                      </tr>
                    ),
                  ]
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
