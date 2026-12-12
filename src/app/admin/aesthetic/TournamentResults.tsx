'use client'
// Youth tournament mock, step 8: results, from the same day as steps 5-7 (it fills in as matches finish): every pool's finish, a
// coach's view of their own kids, team scores when the director asked for them at creation, and what gets printed or
// exported. The director can fix any match and everything re-counts (Kyle 2026-12-12: "give the director more
// functionality than less"): the fix changes the shared day, so parents see it too. The CSV download is real; printing and emailing are described, not built. Nothing is saved.
import { useMemo, useState } from 'react'
import type { FieldKid } from './TournamentGroups'
import { canFlip, live, type Act, type Bout, type Sim } from './TournamentMats'
import { BracketView, bracketPlaces, rowsFromBouts } from './TournamentBracket'

const BONUS = /Pin|Tech|Forfeit|Injury|Disq/
export type Place = { id: number; wins: number; losses: number; pins: number; place: number; tied: boolean }
/** a pool's order: most wins; two kids level → whoever won their match; three or more level → most pins, then shared */
export function poolPlaces(bouts: Bout[]): Place[] {
  const ids = [...new Set(bouts.flatMap(b => [b.a, b.b]))]
  const row = ids.map(id => { const w = bouts.filter(b => b.winner === id); return { id, wins: w.length, losses: bouts.filter(b => (b.a === id || b.b === id) && b.winner != null && b.winner !== id).length, pins: w.filter(b => BONUS.test(b.how ?? '')).length, place: 0, tied: false } })
  const groups = [...new Set(row.map(r => r.wins))].sort((a, b) => b - a).map(w => row.filter(r => r.wins === w))
  const out: Place[] = []
  for (const g of groups) {
    if (g.length === 2) { const h = bouts.filter(b => [b.a, b.b].includes(g[0].id) && [b.a, b.b].includes(g[1].id)); const w0 = h.filter(b => b.winner === g[0].id).length, w1 = h.filter(b => b.winner === g[1].id).length; if (w1 > w0) g.reverse() }
    else g.sort((a, b) => b.pins - a.pins)
    g.forEach((r, i) => { const same = g.length > 2 && g.some((x, k) => k !== i && x.pins === r.pins); out.push({ ...r, tied: same, place: same ? out.length - g.slice(0, i).filter(x => x.pins === r.pins).length + 1 : out.length + 1 }) })
  }
  return out
}
const ord = (n: number) => !n ? '—' : `${n}${['th', 'st', 'nd', 'rd'][n % 10 > 3 || (n % 100 > 10 && n % 100 < 14) ? 0 : n % 10]}`
const PLACE_PTS = [0, 5, 3, 1]
const th = 'px-3 py-1 text-left text-xs font-bold uppercase tracking-wide whitespace-nowrap'
const td = 'px-3 py-1'
const sel = 'border border-slate-300 bg-white px-1.5 py-0.5 text-sm'

export function Results({ sim, act, field, name, teamScores }: { sim: Sim; act: (a: Act) => void; field: FieldKid[]; name: string; teamScores: boolean | null }) {
  const kid = useMemo(() => new Map(field.map(k => [k.id, k])), [field])
  const [fixing, setFixing] = useState<number | null>(null)
  const bouts = useMemo(() => sim.bouts.filter(b => b.status === 'done'), [sim.bouts])
  const pools = useMemo(() => { const m = new Map<string, Bout[]>(); for (const b of bouts) m.set(b.pool, [...(m.get(b.pool) ?? []), b]); return [...m].map(([pool, bs]) => { const all = sim.bouts.filter(b => b.pool === pool), bracket = bs[0].kind === 'bracket'; return { pool, division: bs[0].division, bouts: bs, all, bracket, places: bracket ? bracketPlaces(all) : poolPlaces(bs) } }) }, [bouts, sim.bouts])
  const divNames = [...new Set(pools.map(p => p.division))]
  const teams = [...new Set(field.map(k => k.team))].sort()
  const [view, setView] = useState<'pools' | 'team' | 'scores' | 'print'>('pools')
  const [div, setDiv] = useState(''); const [team, setTeam] = useState('')
  const [posted, setPosted] = useState(false); const [sent, setSent] = useState(false)
  const d = divNames.includes(div) ? div : divNames[0], t = teams.includes(team) ? team : teams[0]
  const placeOf = new Map(pools.flatMap(p => p.places.map(x => [x.id, { ...x, pool: p.pool }] as const)))
  const scores = teams.map(tm => {
    const mine = [...placeOf.values()].filter(x => kid.get(x.id)?.team === tm)
    const placePts = mine.reduce((n, x) => n + (PLACE_PTS[x.place] ?? 0), 0), bonus = mine.reduce((n, x) => n + x.pins, 0)
    return { tm, kids: mine.length, firsts: mine.filter(x => x.place === 1).length, placePts, bonus, total: placePts + bonus }
  }).sort((a, b) => b.total - a.total)
  const csv = () => {
    const q = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`
    const rows = [['Match', 'Division', 'Pool', 'Winner', 'Winner team', 'Loser', 'Loser team', 'Result'], ...bouts.map(b => { const w = kid.get(b.winner!), l = kid.get(b.winner === b.a ? b.b : b.a); return [b.id, b.division, b.pool, w?.name ?? '', w?.team ?? '', l?.name ?? '', l?.team ?? '', b.how ?? ''] })]
    const url = URL.createObjectURL(new Blob([rows.map(r => r.map(q).join(',')).join('\n')], { type: 'text/csv' }))
    const a = document.createElement('a'); a.href = url; a.download = `${(name || 'tournament').replace(/[^a-z0-9]+/gi, '_')}_results.csv`; a.click(); URL.revokeObjectURL(url)
  }
  const tab = (v: typeof view, label: string) => <button key={v} onClick={() => setView(v)} className={`border-l border-slate-300 px-3 py-1 first:border-l-0 ${view === v ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-50'}`}>{label}</button>
  const fixed = bouts.filter(b => b.fixed).length, going = live(sim)

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-bold text-slate-900">8. Results</h2>
      <p className="max-w-3xl text-sm text-slate-600">{going
        ? <>The day is still going: <b>{bouts.length}</b> matches in so far. Everything below fills in as tables save results. <button onClick={() => act({ t: 'finish' })} className="underline text-blue-700">Finish the day (mock)</button></>
        : <>The day is over: <b>{bouts.length}</b> matches, <b>{pools.length}</b> pools and brackets, finished {Math.floor(sim.now / 3600)}h {Math.floor((sim.now % 3600) / 60)}m after the first whistle.</>} Results are final when you say so, and you can fix any match before or after.</p>
      <div className="flex flex-wrap items-center gap-3">
        <div className="inline-flex border border-slate-300 text-xs font-semibold">{tab('pools', 'By pool / bracket')}{tab('team', 'A coach’s view')}{tab('scores', 'Team scores')}{tab('print', 'Print, send & export')}</div>
        {fixed > 0 && <span className="text-xs text-amber-700">{fixed} match{fixed === 1 ? '' : 'es'} corrected by you</span>}
      </div>

      {view === 'pools' && <>
        <label className="text-xs font-bold uppercase tracking-wide text-slate-500">Division <select value={d} onChange={e => setDiv(e.target.value)} className={sel}>{divNames.map(x => <option key={x}>{x}</option>)}</select></label>
        <div className="grid gap-4 lg:grid-cols-2">
          {pools.filter(p => p.division === d).map(p => (
            <div key={p.pool} className="border border-slate-300 bg-white">
              <p className="bg-slate-900 px-3 py-1 text-xs font-bold text-white">{p.pool}</p>
              {p.places.map(x => <p key={x.id} className="flex gap-2 border-b border-slate-100 px-3 py-1 text-[13px]"><span className={`w-9 font-bold ${x.place === 1 ? 'text-amber-600' : 'text-slate-500'}`}>{ord(x.place)}{x.tied ? '*' : ''}</span><span className="flex-1"><b>{kid.get(x.id)?.name}</b> <span className="text-slate-500">{kid.get(x.id)?.team}</span></span><span className="tabular-nums">{x.wins}-{x.losses}</span></p>)}
              {p.bracket && <div className="border-b border-slate-100 p-2"><BracketView rows={rowsFromBouts(p.all, id => kid.get(id)?.name)} /></div>}
              {p.places.some(x => x.tied) && <p className="px-3 py-1 text-[11px] text-amber-700">* Level on wins and pins: shared place. You can set the order by hand.</p>}
              <div className="bg-slate-50 px-3 py-1">
                {p.bouts.map(b => (
                  <div key={b.id} className="flex flex-wrap items-center gap-2 py-0.5 text-xs">
                    <span className="w-7 tabular-nums text-slate-400">{b.id}</span>
                    <span className="flex-1">{b.round ? <span className="text-slate-400">{b.round}: </span> : null}<b>{kid.get(b.winner!)?.name}</b> over {kid.get(b.winner === b.a ? b.b : b.a)?.name} · {b.how}{b.fixed && <span className="ml-1 text-amber-700">(corrected)</span>}</span>
                    {fixing === b.id ? (
                      <span className="flex items-center gap-1">
                        {canFlip(sim, b) ? <button onClick={() => { act({ t: 'fix', id: b.id, winner: b.winner === b.a ? b.b : b.a, how: b.how ?? 'Decision' }); setFixing(null) }} className="border border-slate-300 bg-white px-1.5 py-0.5">Other kid won</button> : <span className="text-slate-400">winner locked: their next match was called</span>}
                        <select value={b.how} onChange={e => { act({ t: 'fix', id: b.id, winner: b.winner!, how: e.target.value }); setFixing(null) }} className="border border-slate-300 bg-white px-1 py-0.5">{[...new Set([b.how ?? 'Decision', 'Decision', 'Major', 'Tech fall', 'Pin', 'Overtime', 'Forfeit', 'Injury default', 'Disqualification'])].map(h => <option key={h}>{h}</option>)}</select>
                        <button onClick={() => setFixing(null)} className="text-slate-500 underline">cancel</button>
                      </span>
                    ) : <button onClick={() => setFixing(b.id)} className="text-slate-500 underline">Fix</button>}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
        <p className="text-xs text-slate-500">A bracket: the final gives 1st and 2nd, the 3rd-place match 3rd and 4th. Order in a pool: most wins. Two kids level: whoever won their match. Three or more level: most pins and other bonus wins, then a shared place.</p>
      </>}

      {view === 'team' && <>
        <label className="text-xs font-bold uppercase tracking-wide text-slate-500">Team <select value={t} onChange={e => setTeam(e.target.value)} className={sel}>{teams.map(x => <option key={x}>{x}</option>)}</select></label>
        <div className="max-w-3xl overflow-x-auto border border-black">
          <table className="w-full text-[13px]">
            <thead><tr className="bg-slate-900 text-white"><th className={th}>Kid</th><th className={th}>Pool</th><th className={th}>Finish</th><th className={th}>Record</th><th className={th}>Pins</th></tr></thead>
            <tbody>{[...placeOf.values()].filter(x => kid.get(x.id)?.team === t).sort((a, b) => a.pool.localeCompare(b.pool, undefined, { numeric: true }) || (a.place || 99) - (b.place || 99)).map((x, i) => (
              <tr key={x.id} className={i % 2 ? 'bg-slate-50' : 'bg-white'}><td className={`${td} font-semibold`}>{kid.get(x.id)?.name}</td><td className={td}>{x.pool}</td><td className={`${td} ${x.place === 1 ? 'font-bold text-amber-600' : ''}`}>{ord(x.place)}</td><td className={`${td} tabular-nums`}>{x.wins}-{x.losses}</td><td className={`${td} tabular-nums`}>{x.pins || ''}</td></tr>
            ))}</tbody>
          </table>
        </div>
        <p className="text-xs text-slate-500">This is the page each coach gets by email after the tournament: their kids only, with a link to the full results.</p>
      </>}

      {view === 'scores' && (teamScores ? <>
        <div className="max-w-2xl overflow-x-auto border border-black">
          <table className="w-full text-[13px]">
            <thead><tr className="bg-slate-900 text-white"><th className={th} /><th className={th}>Team</th><th className={th}>Kids</th><th className={th}>Pool winners</th><th className={th}>Place pts</th><th className={th}>Bonus</th><th className={th}>Total</th></tr></thead>
            <tbody>{scores.map((x, i) => <tr key={x.tm} className={i % 2 ? 'bg-slate-50' : 'bg-white'}><td className={`${td} text-slate-500`}>{i + 1}</td><td className={`${td} font-semibold`}>{x.tm}</td><td className={`${td} tabular-nums`}>{x.kids}</td><td className={`${td} tabular-nums`}>{x.firsts}</td><td className={`${td} tabular-nums`}>{x.placePts}</td><td className={`${td} tabular-nums`}>{x.bonus}</td><td className={`${td} font-bold tabular-nums`}>{x.total}</td></tr>)}</tbody>
          </table>
        </div>
        <p className="max-w-2xl text-xs text-slate-500">A starting rule, to be settled: 5 points for winning a pool or bracket, 3 for second, 1 for third, plus 1 for every pin, tech fall or forfeit win. A bigger team has more kids scoring, so the &quot;Kids&quot; column is shown beside the total.</p>
      </> : <p className="max-w-2xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">{teamScores === false ? 'You answered "No, individual results only" when you created the tournament, so no team scores are kept or shown anywhere.' : 'The team scores question on step 1 hasn’t been answered yet.'} Change it in Settings to see the table.</p>)}

      {view === 'print' && (
        <div className="grid max-w-4xl gap-4 sm:grid-cols-2">
          <div className="border border-slate-200 bg-white p-3 text-sm">
            <p className="font-semibold">When the day ends</p>
            <label className="mt-2 flex items-center gap-2"><input type="checkbox" checked={posted} onChange={e => setPosted(e.target.checked)} />Results are final: show them on the tournament&apos;s public page</label>
            <button onClick={() => setSent(true)} disabled={sent} className="mt-2 bg-slate-900 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-40">{sent ? `Sent to ${teams.length} coaches` : `Email each coach their kids' results`}</button>
            <button onClick={csv} className="mt-2 block border border-slate-300 bg-white px-3 py-1.5 text-sm">Download every match (spreadsheet)</button>
            <p className="mt-2 text-xs text-slate-500">The spreadsheet download works in the mock. The public page shows names, teams and results only.</p>
          </div>
          <div className="border border-slate-200 bg-white p-3 text-sm">
            <p className="font-semibold">Printouts</p>
            {[['Before', 'Weigh-in sheet for each team'], ['Before', 'Mat code sheet for each table'], ['Before', 'Pool sheets for the wall (after Publish)'], ['During', 'Paper bout sheets, if a table has no phone'], ['After', 'Awards list: 1st, 2nd, 3rd in every pool, in the order to call them'], ['After', 'Each team’s results'], ['After', 'Full results by division']].map(([w, x]) => <p key={x} className="flex gap-2 border-b border-slate-100 py-1"><span className="w-14 text-xs text-slate-400">{w}</span><span className="flex-1">{x}</span><span className="text-xs text-slate-400">Print</span></p>)}
            <p className="mt-2 text-xs text-slate-500">Listed here so the set can be agreed: the print pages themselves aren&apos;t built in the mock.</p>
          </div>
        </div>
      )}
    </div>
  )
}
