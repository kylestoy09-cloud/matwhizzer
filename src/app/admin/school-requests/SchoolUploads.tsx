'use client'
// School Requests → Uploads (Kyle 2026-12-11): old match history coaches sent from the coach area's Import page.
// Download, add it by hand, then mark it Imported (or Decline with a note the coach sees).
import { useCallback, useEffect, useState } from 'react'
import type { Recipient, TemplateKey } from '@/lib/approvalTemplates'

type U = { id: number; school: string; program: 'M' | 'F'; file_name: string; size_bytes: number | null; seasons: string | null; note: string | null; status: string; admin_note: string | null; created_by_email: string | null; created_at: string; url: string | null }
const when = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })

export function SchoolUploads({ onReply, onMessage }: { onReply: (key: TemplateKey, to: Recipient, why: string) => void; onMessage: (to: Recipient) => void }) {
  const [rows, setRows] = useState<U[]>([])
  const [needs, setNeeds] = useState(false)
  const [notes, setNotes] = useState<Record<number, string>>({})
  const load = useCallback(() => fetch('/api/admin/school-uploads', { cache: 'no-store' }).then(r => r.json()).then(d => { setRows(d.uploads ?? []); setNeeds(!!d.needsMigration) }), [])
  useEffect(() => { load() }, [load])
  const close = async (id: number, status: 'imported' | 'declined') => {
    const r = await fetch('/api/admin/school-uploads', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, status, admin_note: notes[id] }) })
    if (!r.ok) return
    const u = rows.find(x => x.id === id)
    if (u?.created_by_email) onReply(status === 'imported' ? 'upload_done' : 'request_declined', { email: u.created_by_email, name: 'Coach', school: u.school, team: u.program === 'F' ? 'girls' : 'boys' }, `Saved. A reply to ${u.created_by_email} is ready below: edit it or press Send.`)
    load()
  }
  const open = rows.filter(r => r.status === 'new'), done = rows.filter(r => r.status !== 'new')
  return (
    <section className="mt-8">
      <h2 className="text-lg font-bold text-slate-900">History uploads ({open.length})</h2>
      <p className="text-sm text-slate-600">Old match history coaches sent from Import. Download it, add it, then mark it Imported.</p>
      {needs && <p className="mt-2 text-sm text-amber-800">Run <code>docs/migrations/20261211_history_uploads.sql</code> to turn uploads on.</p>}
      {open.length === 0 && !needs && <p className="mt-2 text-sm text-slate-400">Nothing waiting.</p>}
      <div className="mt-2 space-y-2">
        {open.map(u => (
          <div key={u.id} className="border border-slate-200 bg-white p-3 text-sm">
            <div className="flex flex-wrap items-baseline gap-2">
              <b>{u.school} {u.program === 'F' ? 'girls' : 'boys'}</b>
              {u.url ? <a href={u.url} className="text-blue-700 underline">{u.file_name}</a> : <span>{u.file_name}</span>}
              {u.seasons && <span className="text-slate-600">{u.seasons}</span>}
              <span className="text-xs text-slate-500">{u.created_by_email} · {when(u.created_at)}</span>
              {u.created_by_email && <button onClick={() => onMessage({ email: u.created_by_email, name: 'Coach', school: u.school, team: u.program === 'F' ? 'girls' : 'boys' })} className="text-xs text-slate-600 underline">Message</button>}
            </div>
            {u.note && <p className="mt-1 whitespace-pre-wrap border-l-4 border-slate-200 pl-3">{u.note}</p>}
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <input value={notes[u.id] ?? ''} onChange={e => setNotes(n => ({ ...n, [u.id]: e.target.value }))} placeholder="Note to the coach (optional)" className="w-72 border border-slate-300 px-2 py-1" />
              <button onClick={() => close(u.id, 'imported')} className="bg-green-700 px-3 py-1 font-semibold text-white">Imported</button>
              <button onClick={() => close(u.id, 'declined')} className="border border-slate-300 px-3 py-1">Decline</button>
            </div>
          </div>
        ))}
      </div>
      {done.length > 0 && (
        <table className="mt-4 w-full text-sm">
          <tbody className="divide-y divide-slate-100">
            {done.map(u => <tr key={u.id}><td className="px-3 py-1">{u.school} {u.program === 'F' ? 'girls' : 'boys'}</td><td className="px-3 py-1">{u.url ? <a href={u.url} className="underline">{u.file_name}</a> : u.file_name}</td><td className="px-3 py-1">{u.status === 'imported' ? 'Imported' : 'Declined'}</td><td className="px-3 py-1 text-slate-500">{u.admin_note}</td></tr>)}
          </tbody>
        </table>
      )}
    </section>
  )
}
