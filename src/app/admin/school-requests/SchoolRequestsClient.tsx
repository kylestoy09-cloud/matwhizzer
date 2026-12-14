'use client'
// School Requests (Kyle 2026-12-11): what coaches asked Mat Whizzer for. A logo / colors change shows now vs. asked
// for; Approve puts it live (the school's logo and colors everywhere it appears), Decline doesn't. A dispute of the
// trophy case, all-time lineup or postseason history says what's wrong; fix it, then Resolve with a note.
import { useCallback, useEffect, useState } from 'react'
import { KIND_LABEL, type ChangeRequest } from '@/lib/schoolRequests'
import type { Recipient, TemplateKey } from '@/lib/approvalTemplates'

type School = { id: number; display_name: string; logo_url: string | null; color_primary: string | null; color_secondary: string | null; color_tertiary: string | null; header_background: string | null }
const when = (iso: string) => new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

function Look({ v }: { v: Partial<Record<string, string | number | null>> }) {
  const c = (k: string) => (v[k] as string | null | undefined) ?? undefined
  return (
    <div className="flex items-center gap-2">
      <div className="flex h-14 w-14 items-center justify-center border border-slate-200" style={{ background: c('header_background') ?? '#fff' }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {c('logo_url') ? <img src={c('logo_url')} alt="" className="max-h-12 max-w-12 object-contain" /> : <span className="text-[10px] text-slate-400">no logo</span>}
      </div>
      {['color_primary', 'color_secondary', 'color_tertiary'].map(k => <span key={k} title={c(k) ?? ''} className="h-6 w-6 border border-slate-300" style={{ background: c(k) ?? 'transparent' }} />)}
    </div>
  )
}

export function SchoolRequestsClient({ onReply, onMessage }: { onReply: (key: TemplateKey, to: Recipient, why: string) => void; onMessage: (to: Recipient) => void }) {
  const [rows, setRows] = useState<ChangeRequest[]>([])
  const [schools, setSchools] = useState<Map<number, School>>(new Map())
  const [notes, setNotes] = useState<Record<number, string>>({})
  const [needsMigration, setNeedsMigration] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const load = useCallback(() => fetch('/api/admin/school-requests', { cache: 'no-store' }).then(r => r.json()).then(d => {
    setRows(d.requests ?? []); setSchools(new Map((d.schools ?? []).map((s: School) => [s.id, s]))); setNeedsMigration(!!d.needsMigration)
  }), [])
  useEffect(() => { load() }, [load])
  const close = async (id: number, status: string, take_off = false) => {
    const r = await fetch('/api/admin/school-requests', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, status, admin_note: notes[id], take_off }) })
    const d = await r.json().catch(() => ({}))
    if (!r.ok) return setErr(d.error ?? 'Couldn’t save')
    setErr(null)
    // the reply waits in the message box (never sent by itself)
    const q = rows.find(x => x.id === id)
    if (q?.created_by_email) onReply(status === 'declined' ? 'request_declined' : 'request_done', { email: q.created_by_email, name: 'Coach', school: schools.get(q.school_id)?.display_name ?? null, team: q.program === 'F' ? 'girls' : 'boys' }, `Saved. A reply to ${q.created_by_email} is ready below: edit it or press Send.`)
    load()
  }
  const open = rows.filter(r => r.status === 'open')
  const done = rows.filter(r => r.status !== 'open')
  const name = (r: ChangeRequest) => `${schools.get(r.school_id)?.display_name ?? `School ${r.school_id}`} · ${r.program === 'F' ? 'Girls' : 'Boys'}`
  return (
    <div>
      <p className="text-sm text-slate-600">What coaches asked for: new logos and colors to approve, history they say is wrong, schedule events another school added that they dispute, and tournaments to add. Each new one also emails you.</p>
      {needsMigration && <div className="mt-3 border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">Run <code>docs/migrations/20261211_coach_portal_2.sql</code> first.</div>}
      {err && <div className="mt-3 border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{err}</div>}
      <h2 className="mt-5 text-lg font-bold text-slate-900">Coach requests ({open.length})</h2>
      {open.length === 0 && <p className="text-sm text-slate-400">Nothing waiting.</p>}
      <div className="mt-2 space-y-3">
        {open.map(r => (
          <div key={r.id} className="border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-baseline gap-2">
              <b>{name(r)}</b>
              <span className={`rounded px-1.5 text-xs ${r.action === 'dispute' ? 'bg-red-100 text-red-800' : 'bg-sky-100 text-sky-800'}`}>{r.kind === 'schedule' && r.action === 'change' ? `Tournament to add: ${r.proposed?.tournament ?? ''}` : r.kind === 'schedule' ? `Disputes a schedule event: ${r.proposed?.event ?? ''} (${r.proposed?.date ?? ''})` : r.action === 'dispute' ? `Disputes ${KIND_LABEL[r.kind].toLowerCase()}` : 'New logo / colors'}</span>
              <span className="text-xs text-slate-500">{r.created_by_email} · {when(r.created_at)}</span>
              {r.created_by_email && <button onClick={() => onMessage({ email: r.created_by_email, name: 'Coach', school: schools.get(r.school_id)?.display_name ?? null, team: r.program === 'F' ? 'girls' : 'boys' })} className="text-xs text-slate-600 underline">Message</button>}
            </div>
            {r.kind === 'look' && (
              <div className="mt-3 flex flex-wrap items-center gap-6 text-xs text-slate-500">
                <div>Now<Look v={schools.get(r.school_id) ?? {}} /></div>
                <span className="text-lg">→</span>
                <div>Asked for<Look v={{ ...(schools.get(r.school_id) ?? {}), ...(r.proposed ?? {}) }} /></div>
              </div>
            )}
            {r.note && <p className="mt-2 whitespace-pre-wrap border-l-4 border-slate-200 pl-3 text-sm">{r.note}</p>}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <input value={notes[r.id] ?? ''} onChange={e => setNotes(n => ({ ...n, [r.id]: e.target.value }))} placeholder="Note (optional)" className="w-72 border border-slate-300 px-2 py-1 text-sm" />
              {r.kind === 'look' ? (<>
                <button onClick={() => close(r.id, 'approved')} className="bg-green-700 px-3 py-1 text-sm font-semibold text-white">Approve</button>
                <button onClick={() => close(r.id, 'declined')} className="border border-slate-300 px-3 py-1 text-sm">Decline</button>
              </>) : (
                <>
                  <button onClick={() => close(r.id, 'resolved')} className="bg-black px-3 py-1 text-sm font-semibold text-white">{r.kind === 'schedule' && r.action === 'change' ? 'Added' : 'Resolved'}</button>
                  {r.kind === 'schedule' && r.action === 'change' && <button onClick={() => close(r.id, 'declined')} className="border border-slate-300 px-3 py-1 text-sm">Decline</button>}
                  {r.kind === 'schedule' && r.action !== 'change' && <button onClick={() => { if (confirm('Take this event off the schedule?')) close(r.id, 'resolved', true) }} className="border border-red-400 px-3 py-1 text-sm text-red-700">Take it off the schedule</button>}
                </>
              )}
            </div>
          </div>
        ))}
      </div>
      <details className="mt-6"><summary className="cursor-pointer text-sm font-semibold text-slate-600">Closed ({done.length})</summary>
      <table className="mt-2 w-full text-sm">
        <tbody className="divide-y divide-slate-100">
          {done.map(r => (
            <tr key={r.id}>
              <td className="px-3 py-1">{name(r)}</td>
              <td className="px-3 py-1">{r.kind === 'schedule' && r.action === 'change' ? `Tournament to add: ${r.proposed?.tournament ?? ''}` : r.kind === 'schedule' ? `${r.action === 'confirm' ? 'Confirmed' : 'Disputed'} ${r.proposed?.event ?? 'an event'}` : r.action === 'confirm' ? `Confirmed ${KIND_LABEL[r.kind].toLowerCase()}` : r.action === 'dispute' ? `Disputed ${KIND_LABEL[r.kind].toLowerCase()}` : 'Logo / colors'}</td>
              <td className="px-3 py-1 text-slate-500">{r.action === 'confirm' ? '' : r.status}</td>
              <td className="px-3 py-1 text-slate-500">{when(r.resolved_at ?? r.created_at)}</td>
              <td className="px-3 py-1 text-slate-500">{r.admin_note}</td>
            </tr>
          ))}
        </tbody>
      </table></details>
    </div>
  )
}
