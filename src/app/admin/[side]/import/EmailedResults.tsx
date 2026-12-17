'use client'
// Results that arrived by email, on the Dual Result Import (Kyle 2026-12-12). Track's result emails to
// info@matwhizzer.com are forwarded to the site and listed here: Load puts one in the paste box to go through the
// import as usual; Done takes it off the list once it is saved. Boys (Kyle 2026-12-16): a result that matches exactly —
// both schools, every wrestler, the score — goes in on arrival (src/lib/autoImportEmail.ts); the list says which waiting
// ones are exact (Import now) and why the others are not, and shows what went in on its own.
import { useCallback, useEffect, useState } from 'react'

type Row = { id: string; received_at: string; from_addr: string | null; subject: string | null; body: string; meet_date: string | null; team1: string | null; team2: string | null; team1_score: number | null; team2_score: number | null; bouts: number | null; gender: 'M' | 'F' | null; track_dual_id: string | null; gate?: { ok: boolean; reasons: string[] } | null }
type Auto = { id: string; handled_at: string; handled_by: string | null; meet_date: string | null; team1: string | null; team2: string | null; team1_score: number | null; team2_score: number | null; bouts: number | null }

export default function EmailedResults({ gender, onLoad }: { gender: 'M' | 'F'; onLoad: (text: string) => void }) {
  const [d, setD] = useState<{ ready: boolean; hooked: boolean; duals: Row[]; other: Row[]; auto?: boolean; autoDone?: Auto[] } | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const load = useCallback(() => { fetch(`/api/admin/emailed-results?gender=${gender}`).then(r => r.json()).then(x => { if (!x.error) setD(x) }).catch(() => {}) }, [gender])
  useEffect(load, [load])
  const [busy, setBusy] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const patch = (body: unknown) => fetch('/api/admin/emailed-results', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(r => r.json())
  const importNow = async (r: Row) => {
    setBusy(r.id); setNote(null)
    try {
      const j = await patch({ id: r.id, action: 'import' })
      setNote(j.error ? `Not imported: ${j.error}` : j.imported ? `Imported ${r.team1} · ${r.team2}: ${j.bouts} bouts${j.errors?.length ? `. To check: ${j.errors.join('; ')}` : '.'}` : `Not imported: ${(j.reasons ?? []).join('; ')}`)
    } catch (e) { setNote(`Not imported: ${String(e)}`) }
    setBusy(null); load()
  }
  const mark = async (id: string, status: string) => { await fetch('/api/admin/emailed-results', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id, status }) }); load() }
  if (!d) return null
  if (!d.ready) return <p className="border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">Results by email: run docs/migrations/20261212_emailed_results.sql to switch this on.</p>
  const boys = gender === 'M' && d.auto !== undefined
  const autoSwitch = boys && (
    <label className="ml-auto flex items-center gap-1 font-normal" title="A boys result whose schools, wrestlers and score all match exactly is imported as it arrives. Anything else waits here.">
      <input type="checkbox" checked={!!d.auto} onChange={async e => { await patch({ auto: e.target.checked }); load() }} /> Import exact matches as they arrive
    </label>
  )
  const autoList = boys && (d.autoDone?.length ?? 0) > 0 && (
    <details className="border-t border-slate-200 px-3 py-1.5">
      <summary className="cursor-pointer text-slate-600">Imported on their own, last 7 days ({d.autoDone!.length})</summary>
      {d.autoDone!.map(a => (
        <div key={a.id} className="mt-1 flex flex-wrap gap-x-3 text-slate-700">
          <span className="w-10 tabular-nums text-slate-500">{a.meet_date ? `${Number(a.meet_date.slice(5, 7))}/${Number(a.meet_date.slice(8, 10))}` : ''}</span>
          <span className="font-semibold">{a.team1} {a.team1_score} · {a.team2} {a.team2_score}</span>
          <span className="text-slate-500">{a.bouts} bouts · went in {new Date(a.handled_at).toLocaleString('en-US', { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' })}{a.handled_by && /to check/.test(a.handled_by) ? ` · ${a.handled_by.replace(/^imported automatically\s*/, '')}` : ''}</span>
        </div>
      ))}
    </details>
  )
  if (!d.duals.length && !d.other.length) return d.hooked ? (boys
    ? <div className="border border-black text-xs"><div className="flex items-center border-b border-black bg-slate-50 px-3 py-1.5 font-semibold">Results by email: nothing waiting{autoSwitch}</div>{note && <p className="px-3 py-1.5 text-slate-700">{note}</p>}{autoList}</div>
    : <p className="text-xs text-slate-500">Results by email: nothing waiting.</p>) : null
  const day = (s: string | null) => (s ? `${Number(s.slice(5, 7))}/${Number(s.slice(8, 10))}` : '')
  const when = (s: string) => new Date(s).toLocaleString('en-US', { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' })
  const again = (r: Row) => !!r.track_dual_id && d.duals.some(x => x.id !== r.id && x.track_dual_id === r.track_dual_id && x.received_at < r.received_at)
  return (
    <div className="border border-black text-xs">
      <div className="flex items-center border-b border-black bg-slate-50 px-3 py-1.5 font-semibold">Results by email ({d.duals.length}){autoSwitch}</div>
      {note && <p className="border-b border-slate-200 px-3 py-1.5 text-slate-700">{note}</p>}
      {d.duals.map(r => (
        <div key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-slate-200 px-3 py-1.5 last:border-b-0">
          <span className="w-10 tabular-nums text-slate-500">{day(r.meet_date)}</span>
          <span className="font-semibold">{r.team1} {r.team1_score} · {r.team2} {r.team2_score}</span>
          <span className="text-slate-500">{r.bouts} bouts · received {when(r.received_at)}{r.gender == null ? ' · boys or girls not clear from the weights' : ''}{again(r) ? ' · sent again (a correction?)' : ''}</span>
          <span className="ml-auto flex gap-2">
            {r.gate?.ok && <button disabled={busy !== null} onClick={() => importNow(r)} className="bg-green-700 px-2 py-0.5 font-semibold text-white disabled:opacity-50">{busy === r.id ? 'Importing…' : 'Import now'}</button>}
            <button onClick={() => onLoad(r.body)} className="bg-black px-2 py-0.5 font-semibold text-white">Load</button>
            <button onClick={() => setOpen(o => (o === r.id ? null : r.id))} className="border border-slate-400 px-2 py-0.5">{open === r.id ? 'Hide' : 'Read'}</button>
            <button onClick={() => mark(r.id, 'done')} className="border border-slate-400 px-2 py-0.5">Done</button>
          </span>
          {r.gate && (r.gate.ok
            ? <span className="w-full font-semibold text-green-800">Exact match: both schools, every wrestler and the score.</span>
            : <span className="w-full text-slate-500">Not an exact match: {r.gate.reasons.slice(0, 4).join('; ')}{r.gate.reasons.length > 4 ? `; and ${r.gate.reasons.length - 4} more` : ''}</span>)}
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
      {autoList}
    </div>
  )
}
