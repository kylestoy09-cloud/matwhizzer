'use client'
// Schoolless Wrestlers (Kyle 2026-12-07): returning rated wrestlers on no Track roster this season, counted on their last
// school's team for now; check back in January — hold the rest silently (one at a time or in bulk). src/lib/schoolless.ts
import { useCallback, useEffect, useState } from 'react'

type Row = { wrestlerId: string; name: string; classOf: number | null; school: string; schoolId: number; weight: number | null; wrr: number; status: 'counted' | 'silent' | 'resolved'; note: string | null; matches: number }
type Filter = 'counted' | 'silent' | 'resolved'

export function SchoollessWrestlers({ gender, onBack, onCount }: { gender: 'M' | 'F'; onBack: () => void; onCount?: (n: number) => void }) {
  const [rows, setRows] = useState<Row[] | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [filter, setFilter] = useState<Filter>('counted')
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const take = useCallback((d: { error?: string; rows?: Row[]; migrationPending?: boolean }) => {
    if (d.error) { setMsg(d.error); return }
    if (d.migrationPending) setMsg('Run docs/migrations/20261207_schoolless_wrestlers.sql first')
    setRows(d.rows ?? []); setPicked(new Set())
    onCount?.((d.rows ?? []).filter(r => r.status === 'counted').length)
  }, [onCount])
  useEffect(() => { fetch(`/api/admin/schoolless?gender=${gender}`).then(r => r.json()).then(take) }, [gender, take])
  const post = async (body: Record<string, unknown>) => {
    setBusy(true); setMsg(null)
    try {
      const d = await (await fetch('/api/admin/schoolless', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ gender, ...body }) })).json()
      take(d)
      if (!d.error && body.action === 'refresh') setMsg(`${d.added} new · ${d.resolved} turned up (resolved)`)
    } finally { setBusy(false) }
  }
  const list = (rows ?? []).filter(r => r.status === filter)
  const n = (f: Filter) => (rows ?? []).filter(r => r.status === f).length
  const toggle = (id: string) => setPicked(p => { const s = new Set(p); if (s.has(id)) s.delete(id); else s.add(id); return s })
  const allPicked = list.length > 0 && list.every(r => picked.has(r.wrestlerId))

  return (
    <div className="text-sm">
      <div className="mb-3 flex items-center gap-3">
        <button onClick={onBack} className="text-xs text-sky-700 underline">← Back to schools</button>
        <h2 className="font-semibold text-slate-900">Schoolless Wrestlers</h2>
        <button disabled={busy} onClick={() => post({ action: 'refresh' })} className="ml-auto rounded border border-slate-300 px-3 py-1 text-xs font-medium disabled:opacity-40">{busy ? 'Working…' : 'Refresh list'}</button>
      </div>
      <p className="mb-3 text-xs text-slate-500">Returning rated wrestlers (not graduated) on no Track roster this season though their school loaded one, and not transferred. <b>Counted</b> = on their last school&apos;s team for now (lineups, team rankings, the school&apos;s roster). <b>Silent</b> = held this season, not counted, in case they come back. <b>Resolved</b> = turned up on a Track roster or as a transfer (Refresh list finds them).</p>
      {msg && <p className="mb-2 text-xs text-amber-700">{msg}</p>}
      <div className="mb-2 flex items-center gap-1">
        {(['counted', 'silent', 'resolved'] as Filter[]).map(f => (
          <button key={f} onClick={() => { setFilter(f); setPicked(new Set()) }} className={`rounded px-3 py-1 text-xs font-medium ${filter === f ? 'bg-slate-900 text-white' : 'border border-slate-300 text-slate-600'}`}>{f[0].toUpperCase() + f.slice(1)} ({n(f)})</button>
        ))}
        {filter !== 'resolved' && picked.size > 0 && (
          <button disabled={busy} onClick={() => post({ action: 'set', ids: [...picked], status: filter === 'counted' ? 'silent' : 'counted' })} className="ml-auto rounded bg-slate-900 px-3 py-1 text-xs font-semibold text-white disabled:opacity-40">
            {filter === 'counted' ? `Make silent (${picked.size})` : `Count again (${picked.size})`}
          </button>
        )}
      </div>
      {!rows ? <p className="text-slate-400">Loading…</p> : !list.length ? <p className="text-slate-400">None.</p> : (
        <table className="w-full text-[13px]">
          <thead><tr className="border-b border-slate-200 text-left text-xs text-slate-500">
            {filter !== 'resolved' && <th className="px-3 py-1"><input type="checkbox" checked={allPicked} onChange={() => setPicked(allPicked ? new Set() : new Set(list.map(r => r.wrestlerId)))} /></th>}
            <th className="px-3 py-1">Wrestler</th><th className="px-3 py-1">Class</th><th className="px-3 py-1">Last school</th><th className="px-3 py-1">Wt</th><th className="px-3 py-1">Last WRR</th><th className="px-3 py-1">Matches this season</th><th className="px-3 py-1">{filter === 'resolved' ? 'Where' : ''}</th>
          </tr></thead>
          <tbody className="divide-y divide-slate-100">
            {list.map(r => (
              <tr key={r.wrestlerId}>
                {filter !== 'resolved' && <td className="px-3 py-1"><input type="checkbox" checked={picked.has(r.wrestlerId)} onChange={() => toggle(r.wrestlerId)} /></td>}
                <td className="px-3 py-1"><a href={`/wrestlers/${r.wrestlerId}`} target="_blank" rel="noreferrer" className="hover:underline">{r.name}</a></td>
                <td className="px-3 py-1 text-slate-600">{r.classOf ?? '—'}</td>
                <td className="px-3 py-1 text-slate-700">{r.school}</td>
                <td className="px-3 py-1 text-slate-600">{r.weight ?? '—'}</td>
                <td className="px-3 py-1 tabular-nums text-slate-600">{r.wrr.toFixed(1)}</td>
                <td className={`px-3 py-1 tabular-nums ${r.matches ? 'font-semibold text-emerald-700' : 'text-slate-400'}`}>{r.matches}</td>
                <td className="px-3 py-1 text-right text-xs">
                  {filter === 'resolved' ? <span className="text-slate-500">{r.note}</span>
                    : <button disabled={busy} onClick={() => post({ action: 'set', ids: [r.wrestlerId], status: filter === 'counted' ? 'silent' : 'counted' })} className="underline text-slate-600">{filter === 'counted' ? 'make silent' : 'count again'}</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}
