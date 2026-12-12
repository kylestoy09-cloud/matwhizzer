'use client'
// Name Matches (Kyle 2026-12-11): roster lines this season still without a profile, with the profiles sharing the name.
// Same girl / Same wrestler → link; New profile → make one from the line. src/lib/rosterNameMatches.ts
import { useCallback, useEffect, useState } from 'react'

type Cand = { id: string; name: string; grade: string | null; school: string | null; season: number | null; rosterNow: string | null }
type Row = { line: string; name: string; school: string; weight: string | null; grade: string | null; candidates: Cand[] }
const seasonLabel = (id: number) => `${id - 1}-${String(id).slice(2)}`

export function NameMatches({ gender, onBack, onCount }: { gender: 'M' | 'F'; onBack: () => void; onCount?: (n: number) => void }) {
  const [rows, setRows] = useState<Row[] | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const load = useCallback(() => {
    fetch(`/api/admin/roster-name-matches?gender=${gender}`).then(r => r.json()).then(d => {
      if (d.error) return setMsg(d.error)
      setRows(d.rows); onCount?.(d.rows.length)
    }).catch(() => setMsg('Couldn’t load'))
  }, [gender, onCount])
  useEffect(() => { load() }, [load])
  const act = async (line: string, body: Record<string, unknown>) => {
    setBusy(line); setMsg(null)
    const r = await fetch('/api/admin/roster-name-matches', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ gender, line, ...body }) })
    const d = await r.json().catch(() => ({}))
    setBusy(null)
    if (!r.ok) return setMsg(d.error ?? 'Couldn’t save')
    setRows(x => { const n = (x ?? []).filter(y => y.line !== line); onCount?.(n.length); return n })
  }
  const same = gender === 'F' ? 'Same girl' : 'Same wrestler'
  const th = 'px-3 py-1 text-left text-xs font-semibold uppercase text-slate-500', td = 'px-3 py-1 align-top'
  return (
    <div>
      <button onClick={onBack} className="mb-4 text-sm text-slate-500 hover:text-slate-900">← Back to schools</button>
      <h2 className="text-lg font-bold text-slate-900">Name Matches</h2>
      <p className="mb-3 text-sm text-slate-500">This season&apos;s roster {gender === 'F' ? 'girls' : 'wrestlers'} without a profile. When the name already has a profile somewhere else, pick <b>{same}</b> to link the roster line to it, or <b>New profile</b> if it&apos;s a different kid.</p>
      {msg && <p className="mb-2 text-sm text-red-600">{msg}</p>}
      {!rows ? <p className="text-sm text-slate-500">Loading…</p> : !rows.length ? <p className="text-sm text-green-700">Nothing left: every roster line has a profile.</p> : (
        <div className="overflow-x-auto"><table className="w-full border-collapse text-sm">
          <thead className="border-b border-slate-200 bg-slate-50"><tr><th className={th}>Roster line</th><th className={th}>Profiles with this name</th><th className={th}></th></tr></thead>
          <tbody>{rows.map(r => (
            <tr key={r.line} className="border-t border-slate-100">
              <td className={td}><b>{r.name}</b><div className="text-xs text-slate-500">{r.school}{r.weight ? ` · ${r.weight}` : ''}{r.grade ? ` · ${r.grade}` : ''}</div></td>
              <td className={td}>
                {!r.candidates.length && <span className="text-xs text-slate-400">none</span>}
                {r.candidates.map(c => (
                  <div key={c.id} className="mb-1 flex flex-wrap items-center gap-2">
                    <a href={`/wrestler/${c.id}`} target="_blank" className="text-blue-700 underline">{c.name}</a>
                    <span className="text-xs text-slate-500">{c.school ?? 'no school on file'}{c.season ? ` · ${seasonLabel(c.season)}` : ''}{c.grade ? ` · ${c.grade}` : ''}</span>
                    {c.rosterNow && <span className="text-xs text-amber-700">on {c.rosterNow}&apos;s roster this season</span>}
                    <button disabled={busy === r.line} onClick={() => act(r.line, { action: 'link', wrestler_id: c.id })} className="border border-slate-300 px-2 py-0.5 text-xs hover:bg-slate-50 disabled:opacity-40">{same}</button>
                  </div>
                ))}
              </td>
              <td className={td}><button disabled={busy === r.line} onClick={() => act(r.line, { action: 'new' })} className="whitespace-nowrap bg-slate-900 px-2 py-0.5 text-xs text-white disabled:opacity-40">New profile</button></td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
    </div>
  )
}
