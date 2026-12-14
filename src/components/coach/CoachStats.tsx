'use client'
// Coach area → Stats (Kyle 2026-12-11: "a stat page so they can analyze the stats"). The season's record, each
// wrestler's numbers (records from every bout; takedowns, escapes ... from bouts scored with a log), team points by
// period, and a wrestler's bouts on a click. Data: /api/coach/stats (src/lib/coachStats.ts).
import { Fragment, useEffect, useState } from 'react'
import { averages, clock, type PeriodPts, type SeasonBout, type SeasonDual, type WrestlerStats } from '@/lib/coachStatsCore'

type Data = { season: string; duals: SeasonDual[]; bouts: SeasonBout[]; wrestlers: WrestlerStats[]; periods: PeriodPts[] }
const th = 'px-3 py-1 text-left font-semibold'
const td = 'px-3 py-1'
const day = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
// the columns, each sortable (Kyle 2026-12-11: "we need to be able to sort the row"); log = from bouts scored with a
// log, n/a when there are none; AFTT / AFTTGU need times (running clock or time estimates)
type Col = { key: string; label: string; title?: string; log?: boolean; v: (w: WrestlerStats) => number | string | null; show?: (w: WrestlerStats) => string }
const COLS: Col[] = [
  { key: 'name', label: 'Wrestler', v: w => w.name },
  { key: 'wt', label: 'Wt', v: w => w.weights[0] ?? null, show: w => w.weights.join(', ') },
  { key: 'wl', label: 'W-L', v: w => w.w - w.l / 1000, show: w => `${w.w}-${w.l}` },
  { key: 'falls', label: 'Pins', v: w => w.falls }, { key: 'tf', label: 'TF', v: w => w.tf }, { key: 'md', label: 'MD', v: w => w.md },
  { key: 'dec', label: 'Dec', v: w => w.dec }, { key: 'for', label: 'For', v: w => w.forfeits }, { key: 'pinned', label: 'Pinned', v: w => w.lost_by_fall },
  { key: 'logged', label: 'w/ stats', title: 'Bouts scored here with stats', v: w => w.logged },
  { key: 'td', label: 'TD', log: true, v: w => w.td }, { key: 'tda', label: 'TD allowed', log: true, v: w => w.td_against },
  { key: 'aftt', label: 'AFTT', title: 'Average first takedown time', v: w => averages(w).aftt, show: w => clock(averages(w).aftt) },
  { key: 'afttgu', label: 'AFTTGU', title: 'Average first takedown given up', v: w => averages(w).afttgu, show: w => clock(averages(w).afttgu) },
  { key: 'sf', label: 'SF', title: 'Bouts where this wrestler scored first (record in them)', log: true, v: w => w.sf, show: w => `${w.sf} (${w.sf_w}-${w.sf - w.sf_w})` },
  { key: 'sof', label: 'SOF', title: 'Bouts where the opponent scored first (record in them)', log: true, v: w => w.sof, show: w => `${w.sof} (${w.sof_w}-${w.sof - w.sof_w})` },
  { key: 'afs', label: 'AFS', title: 'Average time of this wrestler’s first points', v: w => averages(w).afs, show: w => clock(averages(w).afs) },
  { key: 'esc', label: 'Esc', log: true, v: w => w.esc }, { key: 'rev', label: 'Rev', log: true, v: w => w.rev },
  { key: 'back', label: 'Back pts', log: true, v: w => w.back_pts },
  { key: 'abp', label: 'ABP', title: 'Average back points a bout', v: w => averages(w).abp, show: w => (averages(w).abp == null ? 'n/a' : String(averages(w).abp)) },
  { key: 'pen', label: 'Pen pts', log: true, v: w => w.pen }, { key: 'pf', label: 'Pts for', log: true, v: w => w.pts_for }, { key: 'pa', label: 'Pts against', log: true, v: w => w.pts_against },
]
const valueOf = (c: Col, w: WrestlerStats) => (c.log && !w.logged ? null : c.v(w))
const shown = (c: Col, w: WrestlerStats) => (c.log && !w.logged ? 'n/a' : c.show ? c.show(w) : String(c.v(w) ?? ''))

// the glossary (Kyle 2026-12-11: "on the stats page make a list for the glossary of acronyms")
const GLOSSARY: [string, string][] = [
  ['SF', 'Scored first: bouts where this wrestler scored the first points, with the record in those bouts.'],
  ['SOF', 'Scored on first: bouts where the opponent scored the first points, with the record in those bouts.'],
  ['AFS', 'Average first score: how far into the bout this wrestler’s first points come (needs times).'],
  ['Wt', 'Weight class'], ['W-L', 'Wins and losses'], ['Pins', 'Wins by fall'], ['TF', 'Tech fall: won by 15 or more'],
  ['MD', 'Major decision: won by 8 to 14'], ['Dec', 'Decision: won by 1 to 7'], ['For', 'Forfeit wins'], ['Pinned', 'Losses by fall'],
  ['w/ stats', 'Bouts scored here with stats (running clock, time estimates or stats only)'], ['TD', 'Takedowns'],
  ['TD allowed', 'Takedowns given up'], ['AFTT', 'Average first takedown time: how far into the bout he gets his first takedown'],
  ['AFTTGU', 'Average first takedown given up: how far into the bout he gives up the first takedown'], ['Esc', 'Escapes'], ['Rev', 'Reversals'],
  ['Back pts', 'Back points (near fall) scored'], ['ABP', 'Average back points a bout'], ['Pen pts', 'Penalty points the other wrestler gave him'],
  ['Pts for / Pts against', 'Match points scored and given up'], ['n/a', 'Not scored with stats: only the result is on file'],
]

const PERIOD: Record<string, string> = { '1': 'Period 1', '2': 'Period 2', '3': 'Period 3', OT: 'Sudden victory', TB1: 'Tiebreaker 1', TB2: 'Tiebreaker 2', UTB: 'Ultimate tiebreaker' }

export function CoachStats({ schoolId, program }: { schoolId: number; program: 'M' | 'F' }) {
  const [d, setD] = useState<Data | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 }>({ key: 'wt', dir: 1 })
  useEffect(() => {
    fetch(`/api/coach/stats?school=${schoolId}&program=${program}`, { cache: 'no-store' }).then(r => r.json())
      .then(x => (x.error ? setErr(x.error) : setD(x))).catch(e => setErr(String(e)))
  }, [schoolId, program])
  if (err) return <p className="text-sm text-red-700">{err}</p>
  if (!d) return <p className="text-sm text-slate-500">Loading…</p>
  const rec = { w: d.duals.filter(x => x.result === 'W').length, l: d.duals.filter(x => x.result === 'L').length, t: d.duals.filter(x => x.result === 'T').length }
  const won = d.bouts.filter(b => b.result === 'W').length, lost = d.bouts.filter(b => b.result === 'L').length
  const logged = d.wrestlers.reduce((n, w) => n + w.logged, 0)
  const col = COLS.find(c => c.key === sort.key) ?? COLS[1]
  // n/a always last, whichever way
  const rows = [...d.wrestlers].sort((a, b) => {
    const x = valueOf(col, a), y = valueOf(col, b)
    if (x == null || y == null) return x == null && y == null ? 0 : x == null ? 1 : -1
    return (typeof x === 'string' ? x.localeCompare(String(y)) : x - Number(y)) * sort.dir
  })
  const sortBy = (k: string) => setSort(cur => cur.key === k ? { key: k, dir: cur.dir === 1 ? -1 : 1 } : { key: k, dir: k === 'name' || k === 'wt' || k === 'aftt' ? 1 : -1 })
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
        <p className="text-xs text-slate-500">Records count every bout. Takedowns, escapes and the rest count only bouts scored here with a running clock, time estimates or stats only. Click a name for the bouts, or a column heading to sort. AFTT (average first takedown time) and AFTTGU (average first takedown given up) need bouts scored with the running clock or time estimates; ABP is average back points a bout. n/a: no bouts scored in that much depth.</p>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full whitespace-nowrap border border-slate-200 bg-white text-sm">
            <thead className="bg-slate-100 text-xs"><tr>
              {COLS.map(c => (
                <th key={c.key} title={c.title} className={`${th} cursor-pointer select-none hover:bg-slate-200 ${c.key === 'logged' ? 'border-l border-slate-300' : ''} ${c.key === 'name' ? 'sticky left-0 z-10 bg-slate-100' : ''}`} onClick={() => sortBy(c.key)}>
                  {c.label}{sort.key === c.key ? (sort.dir === 1 ? ' ▲' : ' ▼') : ''}</th>
              ))}
            </tr></thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map(w => (
                <Fragment key={w.id}>
                  <tr className="hover:bg-slate-50">
                    {COLS.map(c => c.key === 'name'
                      // the name stays put while the numbers scroll sideways (phones)
                      ? <td key={c.key} className={`${td} sticky left-0 bg-white`}><button onClick={() => setOpen(open === w.id ? null : w.id)} className="text-blue-700 underline">{w.name || '(no name)'}</button></td>
                      : <td key={c.key} className={`${td} ${c.key === 'wl' ? 'font-semibold' : ''} ${c.key === 'logged' ? 'border-l border-slate-200' : ''} ${shown(c, w) === 'n/a' ? 'text-xs text-slate-400' : ''}`}>{shown(c, w)}</td>)}
                  </tr>
                  {open === w.id && (
                    <tr><td colSpan={COLS.length} className="bg-slate-50 px-3 py-2">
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
              {d.wrestlers.length === 0 && <tr><td colSpan={COLS.length} className={`${td} text-slate-400`}>No bouts yet this season.</td></tr>}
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
      <section>
        <h2 className="font-semibold">Glossary</h2>
        <dl className="mt-2 max-w-2xl divide-y divide-slate-100 border border-slate-200 bg-white text-sm">
          {GLOSSARY.map(([k, v]) => <div key={k} className="flex gap-3 px-3 py-1"><dt className="w-28 shrink-0 font-semibold sm:w-40">{k}</dt><dd className="text-slate-700">{v}</dd></div>)}
        </dl>
      </section>
    </div>
  )
}
