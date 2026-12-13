'use client'
// The school matches confirmed in earlier dual imports, with a way back (Kyle 2026-12-13). Unmatch forgets the match
// so the next import asks again; Move sends the match and the duals already saved under that name to another school.
import { useCallback, useEffect, useState } from 'react'

type Match = { id: number; name: string; school_id: number | null; school: string | null; at: string | null; duals: { id: string; meet_date: string; other: string | null }[] }

export function SavedSchoolMatches({ gender }: { gender: 'M' | 'F' }) {
  const [open, setOpen] = useState(false)
  const [rows, setRows] = useState<Match[] | null>(null)
  const [to, setTo] = useState<Record<number, string>>({})
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const load = useCallback(() => { fetch(`/api/admin/dual-school-matches?gender=${gender}`, { cache: 'no-store' }).then(r => r.json()).then(d => setRows(d.matches ?? [])).catch(() => setRows([])) }, [gender])
  useEffect(() => { if (open) load() }, [open, load])
  const post = async (body: Record<string, unknown>, done: (d: { moved?: number; to?: string }) => string) => {
    setBusy(true); setMsg(null)
    try {
      const d = await (await fetch('/api/admin/dual-school-matches', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ gender, ...body }) })).json()
      setMsg(d.error ?? done(d)); if (!d.error) load()
    } finally { setBusy(false) }
  }
  return (
    <div className="mb-4 border border-slate-200 text-xs">
      <button onClick={() => setOpen(o => !o)} className="flex w-full items-center justify-between bg-slate-50 px-3 py-1.5 font-semibold text-slate-700">
        <span>Matched a school wrong? Fix a saved school match</span><span>{open ? '▲' : '▼'}</span>
      </button>
      {open && (
        <div className="space-y-2 p-3">
          <p className="text-slate-500">These are the names you matched to a school in a dual import. The import now reads each name as that school without asking.</p>
          {msg && <p className="border border-slate-300 bg-white px-2 py-1 text-slate-800">{msg}</p>}
          {!rows ? <p className="text-slate-400">Loading…</p> : !rows.length ? <p className="text-slate-400">No saved matches.</p> : rows.map(m => (
            <div key={m.id} className="border border-slate-200 px-2 py-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-slate-900">&ldquo;{m.name}&rdquo;</span><span className="text-slate-500">is read as</span><span className="font-semibold text-slate-900">{m.school ?? 'no school'}</span>
                {m.at && <span className="text-slate-400">matched {new Date(m.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span>}
                <button disabled={busy} onClick={() => { if (confirm(`Forget that "${m.name}" is ${m.school}? The next import will ask again.${m.duals.length ? ` The ${m.duals.length} dual${m.duals.length === 1 ? '' : 's'} already saved stay on ${m.school}.` : ''}`)) post({ action: 'unmatch', alias_id: m.id }, () => `Forgot the match for "${m.name}".`) }} className="ml-auto border border-slate-400 bg-white px-2 py-0.5 disabled:opacity-40">Unmatch</button>
              </div>
              <p className="mt-1 text-slate-500">{m.duals.length ? `${m.duals.length} dual${m.duals.length === 1 ? '' : 's'} saved under this name: ${m.duals.slice(0, 6).map(d => `${d.meet_date.slice(5)} vs ${d.other ?? '?'}`).join(', ')}${m.duals.length > 6 ? '…' : ''}` : 'No duals saved under this name.'}</p>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <span className="text-slate-500">Should be a different school:</span>
                <input value={to[m.id] ?? ''} onChange={e => setTo(t => ({ ...t, [m.id]: e.target.value }))} placeholder="exact school name" className="w-56 border border-slate-300 px-2 py-0.5" />
                <button disabled={busy || !(to[m.id] ?? '').trim()} onClick={() => { if (confirm(`Move "${m.name}" from ${m.school} to ${to[m.id]}?${m.duals.length ? ` Its ${m.duals.length} saved dual${m.duals.length === 1 ? '' : 's'} and their bouts move too.` : ''}`)) post({ action: 'move', alias_id: m.id, school: to[m.id] }, d => `"${m.name}" is now ${d.to}; ${d.moved} dual${d.moved === 1 ? '' : 's'} moved.`) }} className="bg-slate-900 px-2 py-0.5 font-semibold text-white disabled:opacity-40">Move</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
