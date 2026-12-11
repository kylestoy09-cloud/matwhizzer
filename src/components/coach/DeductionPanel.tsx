'use client'
// Team point deductions (Kyle 2026-12-11: "add team point deductions - they should be able to designate it for team or
// for a wrestler"). The list and the add form, used by live scoring and by Results. side a / b is whichever team the
// caller says (live: away / home; Results: the dual's team1 / team2).
import { useState } from 'react'
import { DEDUCTION_REASONS, type Deduction, type DeductionInput } from '@/lib/deductionTypes'

const input = 'border border-slate-300 bg-white px-2 py-1 text-sm'

export function DeductionPanel({ names, weights, wrestlerAt, deductions, onAdd, onRemove, busy }: {
  names: { a: string; b: string }
  weights: number[]
  wrestlerAt: (side: 'a' | 'b', weight: number) => { id: string | null; name: string | null }
  deductions: Deduction[]
  onAdd: (d: DeductionInput) => Promise<boolean>
  onRemove: (id: number) => void
  busy?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [side, setSide] = useState<'a' | 'b' | ''>('')
  const [forWho, setForWho] = useState<'team' | 'wrestler'>('team')
  const [weight, setWeight] = useState('')
  const [reason, setReason] = useState<string>(DEDUCTION_REASONS[0])
  const [other, setOther] = useState('')
  const [points, setPoints] = useState('1')
  const w = forWho === 'wrestler' && side && weight ? wrestlerAt(side, Number(weight)) : null
  const ready = !!side && (forWho === 'team' || !!weight) && (reason !== 'Other' || other.trim().length >= 3) && Number(points) > 0
  const add = async () => {
    if (!side) return
    const ok = await onAdd({ side, points: Number(points), reason: reason === 'Other' ? other.trim() : reason, weight: forWho === 'wrestler' ? Number(weight) : null, wrestler_id: forWho === 'wrestler' ? w?.id ?? null : null })
    if (ok) { setOpen(false); setSide(''); setForWho('team'); setWeight(''); setReason(DEDUCTION_REASONS[0]); setOther(''); setPoints('1') }
  }
  return (
    <div className="space-y-2 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">Team point deductions</span>
        {!open && <button disabled={busy} onClick={() => setOpen(true)} className="border border-red-500 bg-white px-2 py-0.5 text-xs font-semibold text-red-600 disabled:opacity-40">+ Add a deduction</button>}
      </div>
      {deductions.length === 0 && !open && <p className="text-xs text-slate-400">None.</p>}
      {deductions.map(d => (
        <div key={d.id} className="flex items-center gap-2 text-xs">
          <span className="w-10 font-semibold tabular-nums text-red-700">{d.points}</span>
          <span className="font-semibold">{d.side === 'a' ? names.a : names.b}</span>
          <span className="text-slate-600">{d.label ?? d.reason}</span>
          {d.removable !== false && <button disabled={busy} onClick={() => { if (confirm('Take this deduction off?')) onRemove(d.id) }} className="ml-auto text-slate-400 underline hover:text-red-600">remove</button>}
        </div>
      ))}
      {open && (
        <div className="space-y-2 border border-red-200 bg-red-50/40 p-3">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs text-slate-500">Against</span>
            {(['a', 'b'] as const).map(k => <label key={k} className="flex items-center gap-1"><input type="radio" checked={side === k} onChange={() => setSide(k)} />{names[k]}</label>)}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs text-slate-500">For</span>
            <label className="flex items-center gap-1"><input type="radio" checked={forWho === 'team'} onChange={() => setForWho('team')} />The team</label>
            <label className="flex items-center gap-1"><input type="radio" checked={forWho === 'wrestler'} onChange={() => setForWho('wrestler')} />A wrestler</label>
            {forWho === 'wrestler' && <>
              <select value={weight} onChange={e => setWeight(e.target.value)} className={input}>
                <option value="">Weight</option>
                {weights.map(x => <option key={x} value={x}>{x}</option>)}
              </select>
              {w && <span className="text-xs">{w.name ?? <i className="text-slate-400">nobody in the lineup at {weight}</i>}</span>}
            </>}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select value={reason} onChange={e => setReason(e.target.value)} className={input}>{DEDUCTION_REASONS.map(r => <option key={r}>{r}</option>)}</select>
            {reason === 'Other' && <input value={other} onChange={e => setOther(e.target.value)} placeholder="What for?" className={`${input} w-48`} />}
            <label className="flex items-center gap-1">Points −<input type="number" min={0.5} max={10} step={0.5} value={points} onChange={e => setPoints(e.target.value)} className={`${input} w-16`} /></label>
          </div>
          <div className="flex gap-2">
            <button disabled={!ready || busy} onClick={add} className="bg-red-600 px-3 py-1 font-semibold text-white disabled:opacity-40">Take off {points || 0} point{Number(points) === 1 ? '' : 's'}</button>
            <button onClick={() => setOpen(false)} className="px-2 text-slate-600 underline">Cancel</button>
          </div>
        </div>
      )}
    </div>
  )
}
