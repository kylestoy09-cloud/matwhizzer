'use client'
// Parent duals (Kyle 2026-12-11: "we will verify all parent input duals"): what parents scored and submitted. Approve =
// the official dual (a dual a parent added goes on the schedule); Reject = cleared. Coaches' results aren't checked here.
import { useCallback, useEffect, useState } from 'react'

type Bout = { weight: number; away: string | null; home: string | null; winner: 'a' | 'b' | null; result: string | null; score: string | null; fall: number | null }
type Dual = { card: string; gender: 'M' | 'F'; date: string; away: string; home: string; away_score: number; home_score: number; submitted_by: string | null; submitted_at: string; added: boolean; bouts: Bout[]; deductions: { side: 'a' | 'b'; points: number; label: string | null }[] }
const fmt = (s: number | null) => (s == null ? '' : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`)
const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })

// On the Dual Result Import since 2026-12-14 (Kyle: "parent duals is really a check on the dual import"): this side's
// only, the day's first, then any other day still waiting.
export function ParentDuals({ gender, date }: { gender: 'M' | 'F'; date: string | null }) {
  const [duals, setDuals] = useState<Dual[] | null>(null)
  const [needs, setNeeds] = useState(false)
  const [open, setOpen] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const load = useCallback(() => { fetch('/api/admin/parent-duals', { cache: 'no-store' }).then(r => r.json()).then(d => { setDuals(((d.duals ?? []) as Dual[]).filter(x => x.gender === gender).sort((a, b) => Number(b.date === date) - Number(a.date === date) || a.date.localeCompare(b.date))); setNeeds(!!d.needsMigration) }) }, [gender, date])
  useEffect(() => { load() }, [load])
  const act = async (card: string, action: 'approve' | 'reject') => {
    if (action === 'reject' && !confirm('Reject this dual? The parent’s scores are cleared.')) return
    setBusy(card); setMsg(null)
    const r = await fetch('/api/admin/parent-duals', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ card, action }) })
    const d = await r.json().catch(() => ({}))
    setBusy(null)
    if (!r.ok) return setMsg(d.error ?? 'Couldn’t do that')
    setMsg(action === 'approve' ? 'Approved: it’s the official dual now.' : 'Rejected.')
    load()
  }
  const td = 'px-3 py-1'
  return (
    <section>
      <h2 className="font-bold text-slate-900">Parent duals to confirm {duals ? `(${duals.filter(d => d.date === date).length} this day${duals.some(d => d.date !== date) ? `, ${duals.filter(d => d.date !== date).length} other days` : ''})` : ''}</h2>
      <p className="text-sm text-slate-500">Duals a parent scored and submitted. Approve makes it the official result (and puts a dual the parent added on the schedule). Coaches&apos; results aren&apos;t checked.</p>
      {needs && <p className="mt-1 text-sm text-amber-700">Run docs/migrations/20261211_parent_dual_review.sql first.</p>}
      {msg && <p className="mt-1 text-sm text-slate-700">{msg}</p>}
      {duals && !duals.length && <p className="mt-2 text-sm text-slate-400">Nothing waiting.</p>}
      <div className="mt-2 space-y-2">
        {(duals ?? []).map(d => (
          <div key={d.card} className="border border-slate-200 bg-white">
            <div className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm">
              <span className={d.date === date ? 'font-semibold text-slate-900' : 'text-amber-700'}>{d.date === date ? 'This day' : `Other day · ${day(d.date)}`}</span>
              <b>{d.away} {d.away_score} – {d.home_score} {d.home}</b>
              {d.added && <span className="rounded bg-amber-100 px-1.5 text-[11px] font-semibold text-amber-800">not on the schedule</span>}
              <span className="text-xs text-slate-500">by {d.submitted_by ?? 'a parent'}</span>
              <button onClick={() => setOpen(open === d.card ? null : d.card)} className="text-xs text-slate-500 underline">{open === d.card ? 'hide bouts' : 'bouts ▾'}</button>
              <span className="ml-auto flex gap-2">
                <button disabled={busy === d.card} onClick={() => act(d.card, 'approve')} className="bg-green-700 px-3 py-0.5 text-white disabled:opacity-40">Approve</button>
                <button disabled={busy === d.card} onClick={() => act(d.card, 'reject')} className="border border-slate-300 px-3 py-0.5 disabled:opacity-40">Reject</button>
              </span>
            </div>
            {open === d.card && (
              <table className="w-full border-t border-slate-100 text-sm">
                <tbody>
                  {d.bouts.map(b => (
                    <tr key={b.weight} className="border-t border-slate-50">
                      <td className={`${td} tabular-nums text-slate-500`}>{b.weight}</td>
                      <td className={`${td} ${b.winner === 'a' ? 'font-semibold' : ''}`}>{b.away ?? '—'}</td>
                      <td className={`${td} text-slate-500`}>{b.result ?? '—'} {b.result === 'Fall' ? fmt(b.fall) : b.score ?? ''}</td>
                      <td className={`${td} ${b.winner === 'b' ? 'font-semibold' : ''}`}>{b.home ?? '—'}</td>
                    </tr>
                  ))}
                  {d.deductions.map((x, i) => <tr key={`d${i}`} className="border-t border-slate-50 text-red-700"><td className={td} colSpan={4}>−{x.points} {x.side === 'a' ? d.away : d.home}: {x.label}</td></tr>)}
                </tbody>
              </table>
            )}
          </div>
        ))}
      </div>
    </section>
  )
}
