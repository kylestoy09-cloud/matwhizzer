'use client'
// Formula Test (Kyle 2026-12-07: "give me a tab on the WRR Formula page where you adjust the settings this way and i can
// look at them - show everyone's current WRR and everyone's WRR with the updated formula"). A look only: nothing is saved
// and no rating changes. Each part is rescaled to its new top: postseason 50 → 30, tournaments 20 → 20, last 20 matches
// 30 → 50 (Kyle's 30 / 20 / 50). Every rule inside a part keeps its share (a state champ is still the full postseason
// part, 75% for missing state is still 75%, a district champ's 20 of 50 becomes 12 of 30).
import { useEffect, useMemo, useState } from 'react'

type Row = {
  wrestler_id: string; first_name: string; last_name: string
  postseason_adjusted: number; tournament_score: number; match_score: number; hammer_score: number
  match_count: number | null; weight_class: string | null
}
const NOW = { post: 50, tour: 20, match: 30 }   // today's tops (src/lib/hammerScore.ts)
const r2 = (n: number) => Math.round(n * 100) / 100
const f1 = (n: number) => n.toFixed(1)

export function FormulaTestClient({ gender }: { gender: 'M' | 'F' }) {
  const [rows, setRows] = useState<Row[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [post, setPost] = useState(30)
  const [tour, setTour] = useState(20)
  const [match, setMatch] = useState(50)
  const [weight, setWeight] = useState('')
  const [q, setQ] = useState('')
  const [sort, setSort] = useState<'new' | 'now' | 'up' | 'down'>('new')
  const [show, setShow] = useState(100)

  useEffect(() => {
    fetch(`/api/admin/hammer-scores?gender=${gender}`).then(r => r.json())
      .then(d => d.error ? setErr(d.error) : setRows(d.rows ?? []))
      .catch(e => setErr(String(e)))
  }, [gender])

  const weights = useMemo(() => [...new Set((rows ?? []).map(r => r.weight_class).filter(Boolean) as string[])].sort((a, b) => Number(a) - Number(b)), [rows])

  // both ranks are inside the shown group (a weight, or everyone), so the change column reads as spots moved
  const list = useMemo(() => {
    const base = (rows ?? []).filter(r => !weight || r.weight_class === weight).map(r => {
      const p = r.postseason_adjusted * post / NOW.post, t = r.tournament_score * tour / NOW.tour, m = r.match_score * match / NOW.match
      return { ...r, p, t, m, now: r.hammer_score, next: r2(p + t + m) }
    })
    const rankBy = (k: 'now' | 'next') => new Map([...base].sort((a, b) => b[k] - a[k] || a.last_name.localeCompare(b.last_name)).map((r, i) => [r.wrestler_id, i + 1]))
    const rn = rankBy('now'), rx = rankBy('next')
    let out = base.map(r => ({ ...r, rankNow: rn.get(r.wrestler_id)!, rankNew: rx.get(r.wrestler_id)!, move: rn.get(r.wrestler_id)! - rx.get(r.wrestler_id)! }))
    const s = q.trim().toLowerCase()
    if (s) out = out.filter(r => `${r.first_name} ${r.last_name}`.toLowerCase().includes(s))
    out.sort(sort === 'new' ? (a, b) => a.rankNew - b.rankNew : sort === 'now' ? (a, b) => a.rankNow - b.rankNow : sort === 'up' ? (a, b) => b.move - a.move || a.rankNew - b.rankNew : (a, b) => a.move - b.move || a.rankNew - b.rankNew)
    return out
  }, [rows, weight, q, sort, post, tour, match])

  const top25 = useMemo(() => {
    const inNow = new Set(list.filter(r => r.rankNow <= 25).map(r => r.wrestler_id))
    return list.filter(r => r.rankNew <= 25 && !inNow.has(r.wrestler_id)).length
  }, [list])

  if (err) return <p className="text-sm text-red-600">{err}</p>
  if (!rows) return <p className="text-sm text-slate-500">Loading every rating…</p>

  const num = (v: number, set: (n: number) => void) => (
    <input type="number" min={0} max={100} value={v} onChange={e => set(Math.max(0, Number(e.target.value) || 0))}
      className="w-16 border border-slate-300 rounded px-2 py-1 text-sm text-right" />
  )
  const th = 'px-3 py-1 text-left text-xs font-semibold text-slate-500 uppercase whitespace-nowrap'
  const td = 'px-3 py-1 whitespace-nowrap'

  return (
    <div>
      <p className="text-sm text-slate-500 mb-4">
        A look only: nothing here is saved and no rating changes. Each part keeps its own rules and is stretched or shrunk to its new top,
        so a state champ still has the whole postseason part and a district champ&apos;s 20 of 50 becomes 12 of 30.
        Today the parts top out at {NOW.post} postseason, {NOW.tour} tournament and {NOW.match} matches.
      </p>
      <div className="flex flex-wrap items-end gap-4 mb-4 p-4 bg-slate-50 border border-slate-200 rounded">
        <label className="text-xs font-semibold text-slate-600">Postseason<div>{num(post, setPost)}</div></label>
        <label className="text-xs font-semibold text-slate-600">Tournaments<div>{num(tour, setTour)}</div></label>
        <label className="text-xs font-semibold text-slate-600">Last 20 matches<div>{num(match, setMatch)}</div></label>
        <div className={`text-sm font-semibold pb-1 ${post + tour + match === 100 ? 'text-slate-700' : 'text-amber-600'}`}>Total {post + tour + match}</div>
        <button onClick={() => { setPost(30); setTour(20); setMatch(50) }} className="text-xs text-slate-500 underline pb-1.5">30 / 20 / 50</button>
        <button onClick={() => { setPost(50); setTour(20); setMatch(30) }} className="text-xs text-slate-500 underline pb-1.5">Today (50 / 20 / 30)</button>
      </div>
      <div className="flex flex-wrap items-center gap-3 mb-3">
        <select value={weight} onChange={e => { setWeight(e.target.value); setShow(100) }} className="border border-slate-300 rounded px-2 py-1 text-sm">
          <option value="">All weights</option>
          {weights.map(w => <option key={w} value={w}>{w}</option>)}
        </select>
        <select value={sort} onChange={e => setSort(e.target.value as typeof sort)} className="border border-slate-300 rounded px-2 py-1 text-sm">
          <option value="new">Order: new WRR</option>
          <option value="now">Order: current WRR</option>
          <option value="up">Biggest climbs</option>
          <option value="down">Biggest drops</option>
        </select>
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search a name" className="border border-slate-300 rounded px-2 py-1 text-sm w-48" />
        <span className="text-xs text-slate-500">{list.length.toLocaleString()} wrestlers · {top25} new to the top 25{weight ? ` at ${weight}` : ''}</span>
      </div>
      <div className="overflow-x-auto border border-slate-200 rounded">
        <table className="min-w-full text-sm">
          <thead className="bg-slate-50 border-b border-slate-200">
            <tr>
              <th className={th}>Now</th><th className={th}>New</th><th className={th}>Move</th>
              <th className={th}>Wrestler</th><th className={th}>Wt</th>
              <th className={th}>Postseason</th><th className={th}>Tourn.</th><th className={th}>Matches</th>
              <th className={th}>Current WRR</th><th className={th}>New WRR</th><th className={th}>Diff</th>
            </tr>
          </thead>
          <tbody>
            {list.slice(0, show).map(r => (
              <tr key={r.wrestler_id} className="border-b border-slate-100">
                <td className={`${td} text-slate-500`}>{r.rankNow}</td>
                <td className={`${td} font-semibold`}>{r.rankNew}</td>
                <td className={`${td} font-semibold ${r.move > 0 ? 'text-green-600' : r.move < 0 ? 'text-red-600' : 'text-slate-400'}`}>{r.move > 0 ? `▲${r.move}` : r.move < 0 ? `▼${-r.move}` : '–'}</td>
                <td className={td}>{r.first_name} {r.last_name}</td>
                <td className={`${td} text-slate-500`}>{r.weight_class ?? '—'}</td>
                <td className={`${td} text-slate-500`}>{f1(r.postseason_adjusted)} → <span className="text-slate-800">{f1(r.p)}</span></td>
                <td className={`${td} text-slate-500`}>{f1(r.tournament_score)} → <span className="text-slate-800">{f1(r.t)}</span></td>
                <td className={`${td} text-slate-500`}>{f1(r.match_score)} → <span className="text-slate-800">{f1(r.m)}</span></td>
                <td className={td}>{f1(r.now)}</td>
                <td className={`${td} font-semibold`}>{f1(r.next)}</td>
                <td className={`${td} ${r.next > r.now ? 'text-green-600' : r.next < r.now ? 'text-red-600' : 'text-slate-400'}`}>{r.next === r.now ? '–' : `${r.next > r.now ? '+' : ''}${f1(r.next - r.now)}`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {list.length > show && (
        <div className="text-center mt-3">
          <button onClick={() => setShow(s => s + 200)} className="text-sm text-slate-600 underline">Show 200 more ({(list.length - show).toLocaleString()} left)</button>
        </div>
      )}
    </div>
  )
}
