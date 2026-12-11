'use client'
// Coach area → Stats (Kyle 2026-12-11: "a stat page so they can analyze the stats"). The season's record, each
// wrestler's numbers (records from every bout; takedowns, escapes ... from bouts scored with a log), team points by
// period, and a wrestler's bouts on a click. Data: /api/coach/stats (src/lib/coachStats.ts).
import { Fragment, useEffect, useState } from 'react'
import type { PeriodPts, SeasonBout, SeasonDual, WrestlerStats } from '@/lib/coachStats'

type Data = { season: string; duals: SeasonDual[]; bouts: SeasonBout[]; wrestlers: WrestlerStats[]; periods: PeriodPts[] }
const th = 'px-3 py-1 text-left font-semibold'
const td = 'px-3 py-1'
const day = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
const PERIOD: Record<string, string> = { '1': 'Period 1', '2': 'Period 2', '3': 'Period 3', OT: 'Sudden victory', TB1: 'Tiebreaker 1', TB2: 'Tiebreaker 2', UTB: 'Ultimate tiebreaker' }

export function CoachStats({ schoolId, program }: { schoolId: number; program: 'M' | 'F' }) {
  const [d, setD] = useState<Data | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  useEffect(() => {
    fetch(`/api/coach/stats?school=${schoolId}&program=${program}`, { cache: 'no-store' }).then(r => r.json())
      .then(x => (x.error ? setErr(x.error) : setD(x))).catch(e => setErr(String(e)))
  }, [schoolId, program])
  if (err) return <p className="text-sm text-red-700">{err}</p>
  if (!d) return <p className="text-sm text-slate-500">Loading…</p>
  const rec = { w: d.duals.filter(x => x.result === 'W').length, l: d.duals.filter(x => x.result === 'L').length, t: d.duals.filter(x => x.result === 'T').length }
  const won = d.bouts.filter(b => b.result === 'W').length, lost = d.bouts.filter(b => b.result === 'L').length
  const logged = d.wrestlers.reduce((n, w) => n + w.logged, 0)
  const sum = (k: keyof WrestlerStats) => d.wrestlers.reduce((n, w) => n + Number(w[k]), 0)
  return (
    <div className="max-w-5xl space-y-6">
      <div className="flex items-baseline gap-3"><h1 className="text-xl font-bold">Stats</h1><span className="text-sm text-slate-500">{d.season}</span></div>
      <div className="flex flex-wrap gap-3">
        {[['Duals', `${rec.w}-${rec.l}${rec.t ? `-${rec.t}` : ''}`], ['Bouts', `${won}-${lost}`], ['Pins', String(sum('falls'))], ['Tech falls', String(sum('tf'))], ['Majors', String(sum('md'))], ['Bouts with stats', String(logged)]].map(([l, v]) => (
          <div key={l} className="min-w-28 border border-slate-200 bg-white px-4 py-2"><div className="text-xs text-slate-500">{l}</div><div className="text-xl font-bold tabular-nums">{v}</div></div>
        ))}
      </div>

      <section>
        <h2 className="font-semibold">Wrestlers</h2>
        <p className="text-xs text-slate-500">Records count every bout. Takedowns, escapes and the rest count only bouts scored here with a running clock, time estimates or stats only. Click a name for the bouts.</p>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full whitespace-nowrap border border-slate-200 bg-white text-sm">
            <thead className="bg-slate-100 text-xs"><tr>
              <th className={th}>Wrestler</th><th className={th}>Wt</th><th className={th}>W-L</th><th className={th}>Pins</th><th className={th}>TF</th><th className={th}>MD</th><th className={th}>Dec</th><th className={th}>For</th><th className={th}>Pinned</th>
              <th className={`${th} border-l border-slate-300`}>w/ stats</th><th className={th}>TD</th><th className={th}>TD allowed</th><th className={th}>Esc</th><th className={th}>Rev</th><th className={th}>Back pts</th><th className={th}>Pen pts</th><th className={th}>Pts for</th><th className={th}>Pts against</th>
            </tr></thead>
            <tbody className="divide-y divide-slate-100">
              {d.wrestlers.map(w => (
                <Fragment key={w.id}>
                  <tr className="hover:bg-slate-50">
                    <td className={td}><button onClick={() => setOpen(open === w.id ? null : w.id)} className="text-blue-700 underline">{w.name || '(no name)'}</button></td>
                    <td className={td}>{w.weights.join(', ')}</td><td className={`${td} font-semibold`}>{w.w}-{w.l}</td><td className={td}>{w.falls}</td><td className={td}>{w.tf}</td><td className={td}>{w.md}</td><td className={td}>{w.dec}</td><td className={td}>{w.forfeits}</td><td className={td}>{w.lost_by_fall}</td>
                    <td className={`${td} border-l border-slate-200`}>{w.logged}</td>
                    {w.logged ? <><td className={td}>{w.td}</td><td className={td}>{w.td_against}</td><td className={td}>{w.esc}</td><td className={td}>{w.rev}</td><td className={td}>{w.back_pts}</td><td className={td}>{w.pen}</td><td className={td}>{w.pts_for}</td><td className={td}>{w.pts_against}</td></>
                      : <td colSpan={8} className={`${td} text-xs text-slate-400`}>—</td>}
                  </tr>
                  {open === w.id && (
                    <tr><td colSpan={18} className="bg-slate-50 px-3 py-2">
                      <table className="text-xs">
                        <tbody>{d.bouts.filter(b => b.wrestler_id === w.id).map((b, i) => (
                          <tr key={i}><td className="px-2 py-0.5">{day(b.date)}</td><td className="px-2 py-0.5">{b.weight}</td><td className="px-2 py-0.5">vs. {b.opp_wrestler ?? 'Open'} ({b.opp_school})</td>
                            <td className={`px-2 py-0.5 font-semibold ${b.result === 'W' ? 'text-green-700' : b.result === 'L' ? 'text-red-700' : ''}`}>{b.result}</td><td className="px-2 py-0.5">{b.how} {b.score}{b.edited ? ' *' : ''}</td></tr>
                        ))}</tbody>
                      </table>
                    </td></tr>
                  )}
                </Fragment>
              ))}
              {d.wrestlers.length === 0 && <tr><td colSpan={18} className={`${td} text-slate-400`}>No bouts yet this season.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <h2 className="font-semibold">Points by period</h2>
        {d.periods.length === 0 ? <p className="text-sm text-slate-400">Nothing yet: this fills in from bouts scored here with stats.</p> : (
          <table className="mt-2 border border-slate-200 bg-white text-sm">
            <thead className="bg-slate-100 text-xs"><tr><th className={th}>Period</th><th className={th}>Us</th><th className={th}>Them</th></tr></thead>
            <tbody className="divide-y divide-slate-100">{d.periods.map(p => <tr key={p.period}><td className={td}>{PERIOD[p.period] ?? p.period}</td><td className={td}>{p.us}</td><td className={td}>{p.them}</td></tr>)}</tbody>
          </table>
        )}
      </section>
    </div>
  )
}
