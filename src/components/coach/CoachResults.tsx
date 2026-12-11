'use client'
// Coach area → Results (Kyle 2026-12-11: "a results list that shows all submitted scores and gives them the ability to
// alter any past results - any edits would be astericks - and marked that it was edited later"). This season's duals;
// open one to see its bouts and change any of them. A changed bout and its dual carry an asterisk: "edited later".
import { useCallback, useEffect, useState } from 'react'
import { RESULT_TYPES } from '@/lib/resultTypes'
import type { Deduction } from '@/lib/deductionTypes'
import { DeductionPanel } from './DeductionPanel'

type DualRow = { id: string; date: string; opponent: string; us: number | null; them: number | null; how: string; edited: boolean }
type Bout = {
  id: string; weight: number; school_a_id: number; school_b_id: number; wrestler_a_id: string | null; wrestler_b_id: string | null; a_name: string | null; b_name: string | null
  winner: 'a' | 'b' | null; result_type: string | null; winner_score: number | null; loser_score: number | null; fall_time_seconds: number | null
  team1_points: number | null; team2_points: number | null; edited_at: string | null
}
type Detail = { id: string; team1_school_id: number; team2_school_id: number; team1_name: string; team2_name: string; team1_score: number | null; team2_score: number | null; edited_at?: string | null }
type Opt = { id: string; first_name: string; last_name: string; weight: number | null; new: boolean }
const input = 'border border-slate-300 bg-white px-2 py-1 text-sm'
const day = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
const mmss = (s: number | null) => (s == null ? '' : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`)
const secs = (t: string) => { const m = t.trim().match(/^(\d+):(\d{1,2})$/); return m ? Number(m[1]) * 60 + Number(m[2]) : t.trim() ? NaN : null }
const RT = new Map(RESULT_TYPES.map(r => [r.type, r]))
const typeOf = (t: string | null) => (t && RT.has(t) ? t : t?.startsWith('TB-1') ? 'TB-1' : t?.startsWith('Inj') ? 'Inj. [time]' : t === 'DEC' ? 'Dec' : t ?? 'Dec')

function BoutEditor({ bout, d, q, onSaved, onCancel }: { bout: Bout; d: Detail; q: string; onSaved: () => void; onCancel: () => void }) {
  const [a, setA] = useState(bout.wrestler_a_id ?? ''); const [b, setB] = useState(bout.wrestler_b_id ?? '')
  const [winner, setWinner] = useState<'a' | 'b' | ''>(bout.winner ?? '')
  const [type, setType] = useState(typeOf(bout.result_type))
  const [ws, setWs] = useState(bout.winner_score?.toString() ?? ''); const [ls, setLs] = useState(bout.loser_score?.toString() ?? '')
  const [time, setTime] = useState(mmss(bout.fall_time_seconds))
  const [opts, setOpts] = useState<{ a: Opt[]; b: Opt[] }>({ a: [], b: [] })
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    for (const [k, sid] of [['a', bout.school_a_id], ['b', bout.school_b_id]] as const)
      fetch(`/api/coach/results?${q}&dual=${d.id}&school_id=${sid}&weight=${bout.weight}`, { cache: 'no-store' }).then(r => r.json()).then(x => setOpts(o => ({ ...o, [k]: (x.wrestlers ?? []).filter((w: Opt) => !w.new) })))
  }, [bout, d.id, q])
  const rt = RT.get(type)
  const team = (sid: number) => (sid === d.team1_school_id ? d.team1_name : d.team2_name)
  const pick = (side: 'a' | 'b', v: string, set: (x: string) => void, cur: string | null) => (
    <select value={v} onChange={e => set(e.target.value)} className={`${input} w-full`}>
      <option value="">— nobody (open) —</option>
      {v && !opts[side].some(o => o.id === v) && <option value={v}>{cur ?? 'current'}</option>}
      {opts[side].map(o => <option key={o.id} value={o.id}>{o.first_name} {o.last_name}{o.weight ? ` (${o.weight})` : ''}</option>)}
    </select>
  )
  const save = async () => {
    const t = secs(time)
    if (Number.isNaN(t)) { setErr('Time looks like 1:45'); return }
    const r = await fetch('/api/coach/results', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
      ...Object.fromEntries(new URLSearchParams(q)), school: Number(new URLSearchParams(q).get('school')), dual: d.id, match: bout.id,
      wrestler_a_id: a || null, wrestler_b_id: b || null, winner: winner || null, result_type: type, winner_score: ws, loser_score: ls, fall_time_seconds: t,
    }) })
    const x = await r.json().catch(() => ({}))
    if (!r.ok) setErr(x.error ?? 'Couldn’t save'); else onSaved()
  }
  return (
    <div className="space-y-2 bg-slate-50 p-3 text-sm">
      <div className="grid gap-2 sm:grid-cols-2">
        <label><span className="text-xs text-slate-500">{team(bout.school_a_id)}</span>{pick('a', a, setA, bout.a_name)}</label>
        <label><span className="text-xs text-slate-500">{team(bout.school_b_id)}</span>{pick('b', b, setB, bout.b_name)}</label>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <select value={type} onChange={e => setType(e.target.value)} className={input}>{RESULT_TYPES.map(r => <option key={r.type} value={r.type}>{r.label}</option>)}</select>
        {type !== 'Double Forfeit' && <span className="flex gap-3">Winner
          <label className="flex items-center gap-1"><input type="radio" checked={winner === 'a'} onChange={() => setWinner('a')} />{team(bout.school_a_id)}</label>
          <label className="flex items-center gap-1"><input type="radio" checked={winner === 'b'} onChange={() => setWinner('b')} />{team(bout.school_b_id)}</label></span>}
        {rt?.score && <span className="flex items-center gap-1">Score <input value={ws} onChange={e => setWs(e.target.value)} className={`${input} w-14`} placeholder="W" />–<input value={ls} onChange={e => setLs(e.target.value)} className={`${input} w-14`} placeholder="L" /></span>}
        {rt?.time && <span className="flex items-center gap-1">Time <input value={time} onChange={e => setTime(e.target.value)} className={`${input} w-16`} placeholder="1:45" /></span>}
      </div>
      {err && <p className="text-red-700">{err}</p>}
      <div className="flex gap-2">
        <button onClick={save} className="bg-black px-4 py-1 font-semibold text-white">Save change</button>
        <button onClick={onCancel} className="border border-slate-300 bg-white px-3 py-1">Cancel</button>
        <span className="self-center text-xs text-slate-500">The bout and the dual will show an asterisk: edited later.</span>
      </div>
    </div>
  )
}

export function CoachResults({ schoolId, program }: { schoolId: number; program: 'M' | 'F' }) {
  const q = `school=${schoolId}&program=${program}`
  const [season, setSeason] = useState('')
  const [duals, setDuals] = useState<DualRow[] | null>(null)
  const [openId, setOpenId] = useState<string | null>(null)
  const [detail, setDetail] = useState<{ dual: Detail; bouts: Bout[]; deductions: Deduction[] } | null>(null)
  const [dedErr, setDedErr] = useState<string | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  const loadList = useCallback(() => fetch(`/api/coach/results?${q}`, { cache: 'no-store' }).then(r => r.json()).then(d => { setSeason(d.season ?? ''); setDuals(d.duals ?? []) }), [q])
  const loadDual = useCallback((id: string) => fetch(`/api/coach/results?${q}&dual=${id}`, { cache: 'no-store' }).then(r => r.json()).then(d => setDetail(d.dual ? d : null)), [q])
  useEffect(() => { loadList() }, [loadList])
  useEffect(() => { if (openId) loadDual(openId) }, [openId, loadDual])

  // a deduction on a saved dual (Kyle 2026-12-11): side a = team1, b = team2; the team score drops and the dual gets *
  const deduct = async (method: 'POST' | 'DELETE', body: object) => {
    if (!detail) return false
    setDedErr(null)
    const r = await fetch('/api/coach/results', { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ school: schoolId, program, dual: detail.dual.id, ...body }) })
    const x = await r.json().catch(() => ({}))
    if (!r.ok) { setDedErr(x.error ?? 'Couldn’t save'); return false }
    loadDual(detail.dual.id); loadList(); return true
  }
  const res = (b: Bout) => {
    if (b.result_type === 'Double Forfeit') return 'Double forfeit'
    const t = RT.get(typeOf(b.result_type))?.label ?? b.result_type
    return `${t}${b.winner_score != null ? ` ${b.winner_score}-${b.loser_score}` : ''}${b.fall_time_seconds != null ? ` ${mmss(b.fall_time_seconds)}` : ''}`
  }
  return (
    <div className="max-w-3xl space-y-4">
      <div className="flex items-baseline gap-3"><h1 className="text-xl font-bold">Results</h1><span className="text-sm text-slate-500">{season}</span></div>
      <p className="text-sm text-slate-600">Every dual this season, scored here or brought in. Open one to fix a bout; anything changed after the fact shows <b>*</b> edited later.</p>
      {!duals && <p className="text-sm text-slate-400">Loading…</p>}
      {duals?.length === 0 && <p className="text-sm text-slate-400">No results yet this season.</p>}
      <div className="divide-y divide-slate-100 border border-slate-200 bg-white">
        {duals?.map(d => (
          <div key={d.id}>
            <button onClick={() => { setOpenId(openId === d.id ? null : d.id); setDetail(null); setEditing(null) }} className="flex w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-slate-50">
              <span className="w-28 whitespace-nowrap">{day(d.date)}</span>
              <span className="flex-1">{d.opponent}</span>
              <span className={`w-20 font-semibold tabular-nums ${d.us != null && d.them != null ? (d.us > d.them ? 'text-green-700' : d.us < d.them ? 'text-red-700' : '') : ''}`}>
                {d.us != null && d.them != null ? `${d.us > d.them ? 'W' : d.us < d.them ? 'L' : 'T'} ${d.us}-${d.them}` : '—'}{d.edited && <span title="Edited later"> *</span>}
              </span>
              <span className="w-24 text-xs text-slate-400">{d.how}</span>
            </button>
            {openId === d.id && (
              <div className="border-t border-slate-100 px-3 pb-3">
                {!detail ? <p className="py-2 text-sm text-slate-400">Loading…</p> : (<>
                  <p className="py-2 text-sm font-semibold">{detail.dual.team1_name} {detail.dual.team1_score} – {detail.dual.team2_score} {detail.dual.team2_name}{detail.dual.edited_at && <span className="font-normal text-slate-500"> * edited later</span>}</p>
                  <table className="w-full text-sm">
                    <tbody className="divide-y divide-slate-100">
                      {detail.bouts.map(b => [
                        <tr key={b.id}>
                          <td className="w-12 px-2 py-1 font-semibold tabular-nums">{b.weight}</td>
                          <td className={`px-2 py-1 ${b.winner === 'a' ? 'font-semibold' : ''}`}>{b.a_name ?? <i className="text-slate-400">open</i>}</td>
                          <td className={`px-2 py-1 ${b.winner === 'b' ? 'font-semibold' : ''}`}>{b.b_name ?? <i className="text-slate-400">open</i>}</td>
                          <td className="px-2 py-1 text-slate-600">{res(b)}{b.edited_at && <span title={`Edited ${new Date(b.edited_at).toLocaleDateString()}`}> *</span>}</td>
                          <td className="px-2 py-1 text-right"><button onClick={() => setEditing(editing === b.id ? null : b.id)} className="text-xs text-blue-700 underline">{editing === b.id ? 'Close' : 'Change'}</button></td>
                        </tr>,
                        editing === b.id ? <tr key={`${b.id}-e`}><td colSpan={5}><BoutEditor bout={b} d={detail.dual} q={q} onCancel={() => setEditing(null)} onSaved={() => { setEditing(null); loadDual(d.id); loadList() }} /></td></tr> : null,
                      ])}
                    </tbody>
                  </table>
                  <div className="mt-3 border-t border-slate-100 pt-2">
                    <DeductionPanel names={{ a: detail.dual.team1_name, b: detail.dual.team2_name }} weights={detail.bouts.map(b => b.weight).sort((x, y) => x - y)} deductions={detail.deductions ?? []}
                      wrestlerAt={(side, w) => {
                        const b = detail.bouts.find(x => x.weight === w)
                        const sid = side === 'a' ? detail.dual.team1_school_id : detail.dual.team2_school_id
                        if (!b) return { id: null, name: null }
                        return b.school_a_id === sid ? { id: b.wrestler_a_id, name: b.a_name } : { id: b.wrestler_b_id, name: b.b_name }
                      }}
                      onAdd={d => deduct('POST', d)} onRemove={id => { deduct('DELETE', { id }) }} />
                    {dedErr && <p className="mt-1 text-sm text-red-700">{dedErr}</p>}
                    <p className="mt-1 text-xs text-slate-500">A deduction lowers that team&apos;s score and marks the dual * edited later.</p>
                  </div>
                </>)}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
