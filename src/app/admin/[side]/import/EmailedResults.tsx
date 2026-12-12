'use client'
// Results that arrived by email, on the Dual Result Import (Kyle 2026-12-12). Track's result emails to
// info@matwhizzer.com are forwarded to the site and listed here: Load puts one in the paste box to go through the
// import as usual; Done takes it off the list once it is saved. Nothing is imported on its own.
import { useCallback, useEffect, useState } from 'react'

type Row = { id: string; received_at: string; from_addr: string | null; subject: string | null; body: string; meet_date: string | null; team1: string | null; team2: string | null; team1_score: number | null; team2_score: number | null; bouts: number | null; gender: 'M' | 'F' | null; track_dual_id: string | null }

export default function EmailedResults({ gender, onLoad }: { gender: 'M' | 'F'; onLoad: (text: string) => void }) {
  const [d, setD] = useState<{ ready: boolean; hooked: boolean; duals: Row[]; other: Row[] } | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const load = useCallback(() => { fetch(`/api/admin/emailed-results?gender=${gender}`).then(r => r.json()).then(x => { if (!x.error) setD(x) }).catch(() => {}) }, [gender])
  useEffect(load, [load])
  const mark = async (id: string, status: string) => { await fetch('/api/admin/emailed-results', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id, status }) }); load() }
  if (!d) return null
  if (!d.ready) return <p className="border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">Results by email: run docs/migrations/20261212_emailed_results.sql to switch this on.</p>
  if (!d.duals.length && !d.other.length) return d.hooked ? <p className="text-xs text-slate-500">Results by email: nothing waiting.</p> : null
  const day = (s: string | null) => (s ? `${Number(s.slice(5, 7))}/${Number(s.slice(8, 10))}` : '')
  const when = (s: string) => new Date(s).toLocaleString('en-US', { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' })
  const again = (r: Row) => !!r.track_dual_id && d.duals.some(x => x.id !== r.id && x.track_dual_id === r.track_dual_id && x.received_at < r.received_at)
  return (
    <div className="border border-black text-xs">
      <div className="border-b border-black bg-slate-50 px-3 py-1.5 font-semibold">Results by email ({d.duals.length})</div>
      {d.duals.map(r => (
        <div key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-slate-200 px-3 py-1.5 last:border-b-0">
          <span className="w-10 tabular-nums text-slate-500">{day(r.meet_date)}</span>
          <span className="font-semibold">{r.team1} {r.team1_score} · {r.team2} {r.team2_score}</span>
          <span className="text-slate-500">{r.bouts} bouts · received {when(r.received_at)}{r.gender == null ? ' · boys or girls not clear from the weights' : ''}{again(r) ? ' · sent again (a correction?)' : ''}</span>
          <span className="ml-auto flex gap-2">
            <button onClick={() => onLoad(r.body)} className="bg-black px-2 py-0.5 font-semibold text-white">Load</button>
            <button onClick={() => setOpen(o => (o === r.id ? null : r.id))} className="border border-slate-400 px-2 py-0.5">{open === r.id ? 'Hide' : 'Read'}</button>
            <button onClick={() => mark(r.id, 'done')} className="border border-slate-400 px-2 py-0.5">Done</button>
          </span>
          {open === r.id && <pre className="w-full whitespace-pre-wrap border border-slate-200 bg-white p-2 font-mono text-[11px]">{r.body}</pre>}
        </div>
      ))}
      {d.other.length > 0 && (
        <details className="px-3 py-1.5">
          <summary className="cursor-pointer text-slate-600">Other mail that came in, not read as a dual result ({d.other.length})</summary>
          {d.other.map(r => (
            <div key={r.id} className="mt-1 border border-slate-200 p-2">
              <div className="flex flex-wrap items-center gap-2"><b>{r.subject || '(no subject)'}</b><span className="text-slate-500">{r.from_addr} · {when(r.received_at)}</span>
                <button onClick={() => onLoad(r.body)} className="ml-auto border border-slate-400 px-2 py-0.5">Load anyway</button>
                <button onClick={() => mark(r.id, 'dismissed')} className="border border-slate-400 px-2 py-0.5">Dismiss</button></div>
              <pre className="mt-1 max-h-60 overflow-auto whitespace-pre-wrap font-mono text-[11px]">{r.body}</pre>
            </div>
          ))}
        </details>
      )}
    </div>
  )
}
