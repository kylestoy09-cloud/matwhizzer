'use client'
// Parent scoring at programs with no head coach account (Kyle 2026-12-11): Mat Whizzer turns parents on; when the school
// signs up, its head coach is asked whether each one keeps it.
import { useCallback, useEffect, useState } from 'react'

type Row = { user_id: string; school_id: number; school: string; program: 'M' | 'F'; name: string | null; email: string | null; status: string; can_score: boolean; requested_at: string | null }
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '')

export function ParentScorers() {
  const [rows, setRows] = useState<Row[] | null>(null)
  const [needs, setNeeds] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const load = useCallback(() => { fetch('/api/admin/parent-scorers', { cache: 'no-store' }).then(r => r.json()).then(d => { setRows(d.rows ?? []); setNeeds(!!d.needsMigration) }) }, [])
  useEffect(() => { load() }, [load])
  const flip = async (r: Row) => {
    const k = `${r.user_id}${r.school_id}${r.program}`
    setBusy(k); setMsg(null)
    const res = await fetch('/api/admin/parent-scorers', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ user_id: r.user_id, school_id: r.school_id, program: r.program, can_score: !r.can_score }) })
    const d = await res.json().catch(() => ({}))
    setBusy(null)
    if (!res.ok) return setMsg(d.error ?? 'Couldn’t change it')
    load()
  }
  const waiting = (rows ?? []).filter(r => !r.can_score).length
  return (
    <section className="mt-8">
      <h2 className="text-lg font-bold text-slate-900">Parent scoring {rows ? `(${waiting} asking)` : ''}</h2>
      <p className="text-sm text-slate-500">Programs with no head coach account yet: you decide who scores. When the school signs up, its head coach is asked whether each parent keeps it.</p>
      {needs && <p className="mt-1 text-sm text-amber-700">Run docs/migrations/20261211_parent_scoring_no_coach.sql first.</p>}
      {msg && <p className="mt-1 text-sm text-red-700">{msg}</p>}
      {rows && !rows.length && <p className="mt-2 text-sm text-slate-400">Nobody asking.</p>}
      {!!rows?.length && (
        <table className="mt-2 w-full border border-slate-200 bg-white text-sm">
          <tbody className="divide-y divide-slate-100">
            {rows.map(r => {
              const k = `${r.user_id}${r.school_id}${r.program}`
              return (
                <tr key={k}>
                  <td className="px-3 py-1"><b>{r.school}</b> <span className="text-slate-500">· {r.program === 'F' ? 'Girls' : 'Boys'}</span></td>
                  <td className="px-3 py-1">{r.name ?? '—'} <span className="text-xs text-slate-500 [overflow-wrap:anywhere]">{r.email ?? ''}</span></td>
                  <td className="px-3 py-1 text-xs text-slate-500">{r.requested_at ? `asked ${when(r.requested_at)}` : ''}</td>
                  <td className="px-3 py-1 text-right whitespace-nowrap">
                    <span className="mr-1.5 text-xs text-slate-500">Scoring</span>
                    <button disabled={busy === k} onClick={() => flip(r)} aria-label={`Scoring ${r.can_score ? 'on' : 'off'} for ${r.name ?? r.email ?? 'this parent'}`}
                      className={`relative inline-block h-5 w-10 rounded-full align-middle transition-colors disabled:opacity-50 ${r.can_score ? 'bg-green-600' : 'bg-slate-300'}`}>
                      <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all ${r.can_score ? 'left-5' : 'left-0.5'}`} />
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
    </section>
  )
}
