'use client'
// Freshman starting points, weight by weight (Kyle 2026-12-04: "let me go through each freshman by weight and then adjust
// their starting point totals"). Each weight's freshmen, best result first; the band suggests points, Kyle sets them.
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Freshman } from '@/lib/freshmanStart'

const BAND_KEY = [{ p: 32, l: 'state qualifier' }, { p: 20, l: 'district champ' }, { p: 16, l: 'district runner-up' }, { p: 10, l: 'district 3rd' }, { p: 4, l: 'district entry' }]

export function FreshmanStartClient({ gender }: { gender: 'M' | 'F' }) {
  const [d, setD] = useState<{ season: string; rows: Freshman[]; saved: boolean } | null>(null)
  const [wt, setWt] = useState<number | null>(null)
  const [edit, setEdit] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const load = useCallback(() => fetch(`/api/admin/freshman-start?gender=${gender}`).then(r => r.json()).then(x => { setD(x); setEdit({}) }), [gender])
  useEffect(() => { load() }, [load])
  const weights = useMemo(() => [...new Set((d?.rows ?? []).map(r => r.weight ?? 0))].sort((a, b) => a - b), [d])
  useEffect(() => { if (wt == null && weights.length) setWt(weights[0]) }, [weights, wt])
  if (!d) return <p className="text-sm text-slate-400">Loading…</p>
  const shown = d.rows.filter(r => (r.weight ?? 0) === wt)
  const val = (r: Freshman) => edit[r.roster_line_id] ?? String(r.points ?? r.band_points)
  // a changed number brings the row's save back (Kyle 2026-12-05); moving to another box without saving puts it back to
  // the last saved number
  const changed = (r: Freshman) => edit[r.roster_line_id] != null && edit[r.roster_line_id] !== String(r.points ?? r.band_points)
  const undo = (r: Freshman) => setEdit(x => { const y = { ...x }; delete y[r.roster_line_id]; return y })
  const save = async (list: Freshman[]) => {
    setBusy(true); setMsg(null)
    try {
      const res = await (await fetch('/api/admin/freshman-start', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ gender, items: list.map(r => ({ roster_line_id: r.roster_line_id, points: Number(val(r)) })) }) })).json()
      setMsg(res.error ?? `Saved ${res.saved}.`); if (!res.error) load()
    } finally { setBusy(false) }
  }
  const reviewed = (w: number) => d.rows.filter(r => (r.weight ?? 0) === w && r.points != null).length
  return (
    <div className="space-y-3 text-sm">
      {!d.saved && <p className="border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">Run docs/migrations/20261204_freshman_start_points.sql to save points.</p>}
      <p className="text-xs text-slate-500">{d.season} · {d.rows.length} freshmen · {d.rows.filter(r => r.points != null).length} reviewed. Bands: {BAND_KEY.map(b => `${b.p} ${b.l}`).join(' · ')}. Points run 0–50 (the postseason part of the rating).</p>
      <div className="flex flex-wrap gap-1">
        {weights.map(w => {
          const n = d.rows.filter(r => (r.weight ?? 0) === w).length, done = reviewed(w)
          return <button key={w} onClick={() => setWt(w)} className={`border px-2.5 py-0.5 text-xs font-medium ${wt === w ? 'border-black bg-black text-white' : done === n ? 'border-emerald-400 bg-emerald-50 text-emerald-800' : 'border-slate-300 bg-white text-slate-600'}`}>{w || '—'} <span className="opacity-60">{done}/{n}</span></button>
        })}
      </div>
      <table className="w-full border border-slate-200 text-[13px]">
        <thead className="bg-slate-50 text-[11px] uppercase text-slate-500"><tr>
          <th className="px-3 py-1 text-left">Freshman</th><th className="px-3 py-1 text-left">School</th><th className="px-3 py-1 text-left">Best result</th><th className="px-3 py-1 text-left">Most recent result</th>
          <th className="px-3 py-1 text-right">Score</th><th className="px-3 py-1 text-right">Band</th><th className="px-3 py-1 text-right">Start at</th><th className="px-3 py-1" />
        </tr></thead>
        <tbody>
          {shown.map(r => (
            <tr key={r.roster_line_id} className={`border-t border-slate-100 ${r.points == null ? 'bg-amber-50/40' : ''}`}>
              <td className="px-3 py-1 font-medium">{r.name}{r.wrestler_id ? '' : <span className="ml-1 text-[10px] text-slate-400">no profile yet</span>}</td>
              <td className="px-3 py-1 text-slate-600">{r.school}</td>
              <td className="px-3 py-1 text-slate-600">{r.best_result}</td>
              <td className="px-3 py-1 text-slate-600">{r.latest_result ?? ''}</td>
              <td className="px-3 py-1 text-right tabular-nums text-slate-500">{r.best_score}</td>
              <td className="px-3 py-1 text-right tabular-nums text-slate-500">{r.band_points}</td>
              <td className="px-3 py-1 text-right"><input type="number" min={0} max={50} data-start-at value={val(r)} onChange={e => setEdit(x => ({ ...x, [r.roster_line_id]: e.target.value }))}
                onBlur={e => { if ((e.relatedTarget as HTMLElement | null)?.dataset?.startAt != null) undo(r) }} className="w-16 border border-slate-300 px-1 text-right tabular-nums" /></td>
              <td className="px-3 py-1 text-right text-xs">{r.points != null && !changed(r) ? <span className="text-emerald-700" title={`${r.set_by ?? ''} ${r.set_at?.slice(0, 10) ?? ''}`}>✓</span> : <button disabled={busy} onClick={() => save([r])} className="underline text-sky-700">save</button>}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="flex items-center gap-3">
        <button disabled={busy || !shown.length} onClick={() => save(shown)} className="bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40">Save {wt || ''} ({shown.length})</button>
        {msg && <span className="text-xs text-slate-700">{msg}</span>}
      </div>
    </div>
  )
}
