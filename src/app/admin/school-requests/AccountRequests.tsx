'use client'
// Admin → School Requests → Account requests (Kyle 2026-12-11): Create-login sign-ups from the /schoolaccess demo that
// didn't match School Contacts. Approve = the account is made with access to the school's program(s) (a new one gets
// the set-your-password email); Decline closes it. /api/admin/account-requests.
import { useCallback, useEffect, useState } from 'react'
import type { Recipient, TemplateKey } from '@/lib/approvalTemplates'

type Req = { id: number; name: string; email: string; role: string; program: 'M' | 'F' | 'MF' | null; school_id: number | null; school_name: string | null; org_name: string | null; phone: string | null; note: string | null; status: string; created_at: string; resolved_at: string | null; has_account?: boolean | null }
const ROLE: Record<string, string> = { head_coach: 'Head coach', ad: 'Athletic director', assistant: 'Assistant coach', youth: 'Youth / club program' }
const when = (iso: string) => new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
const asWho = (r: Req): Recipient => ({ email: r.email, name: r.name, school: r.school_name ?? r.org_name, team: r.program === 'MF' ? 'boys and girls' : r.program === 'F' ? 'girls' : r.program === 'M' ? 'boys' : '' })

function Approve({ r, schools, onDone }: { r: Req; schools: { id: number; name: string }[]; onDone: (to: Recipient) => void }) {
  const [school, setSchool] = useState(r.school_name ?? '')
  const [progs, setProgs] = useState<('M' | 'F')[]>(r.program === 'MF' ? ['M', 'F'] : r.program ? [r.program] : r.role === 'ad' ? ['M', 'F'] : ['M'])
  const [access, setAccess] = useState(r.role === 'assistant' ? 'scorer' : 'owner')
  const [err, setErr] = useState<string | null>(null)
  const id = schools.find(s => s.name.toLowerCase() === school.trim().toLowerCase())?.id ?? null
  const go = async () => {
    setErr(null)
    if (!window.confirm(`Approve a school account for ${r.name} at ${school}?\n\nWhat goes out by itself: a new account gets the set-your-password email; an account that already exists gets the “now has school access” email. Your approval reply waits in the message box for you to send.`)) return
    const res = await fetch('/api/admin/account-requests', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: r.id, action: 'approve', school_id: id, programs: progs, access }) })
    const d = await res.json(); if (!res.ok) setErr(d.error ?? 'Failed'); else onDone({ user_id: d.user_id ?? null, email: r.email, name: r.name, school: school.trim(), team: progs.length === 2 ? 'boys and girls' : progs[0] === 'F' ? 'girls' : 'boys' })
  }
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2 text-sm">
      <input list="acct-req-schools" value={school} onChange={e => setSchool(e.target.value)} placeholder="School" className="w-56 border border-slate-300 px-2 py-1" />
      {(['M', 'F'] as const).map(p => <label key={p} className="flex items-center gap-1"><input type="checkbox" checked={progs.includes(p)} onChange={e => setProgs(x => e.target.checked ? [...x, p] : x.filter(y => y !== p))} />{p === 'M' ? 'Boys' : 'Girls'}</label>)}
      <select value={access} onChange={e => setAccess(e.target.value)} className="border border-slate-300 px-1 py-1"><option value="owner">Head coach / AD</option><option value="scorer">Other user</option></select>
      <button disabled={!id || !progs.length} onClick={go} className="bg-green-700 px-3 py-1 font-semibold text-white disabled:opacity-40">Approve</button>
      {err && <span className="text-red-700">{err}</span>}
    </div>
  )
}

export function AccountRequests({ onReply, onMessage }: { onReply: (key: TemplateKey, to: Recipient, why: string) => void; onMessage: (to: Recipient) => void }) {
  const [reqs, setReqs] = useState<Req[] | null>(null)
  const [needs, setNeeds] = useState(false)
  const [schools, setSchools] = useState<{ id: number; name: string }[]>([])
  const [open, setOpen] = useState<number | null>(null)
  const load = useCallback(() => fetch('/api/admin/account-requests', { cache: 'no-store' }).then(r => r.json()).then(d => { setReqs(d.requests ?? []); setNeeds(!!d.needsMigration) }), [])
  useEffect(() => { load(); fetch('/api/school-access/signup').then(r => r.json()).then(d => setSchools(d.schools ?? [])) }, [load])
  const decline = async (r: Req) => {
    if (!confirm(`Decline ${r.name}’s request?`)) return
    await fetch('/api/admin/account-requests', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: r.id, action: 'decline' }) })
    onReply('access_declined', asWho(r), `Declined. A note to ${r.name} is ready below if you want to send one.`)
    load()
  }
  if (!reqs) return null
  const openReqs = reqs.filter(r => r.status === 'open'), settled = reqs.filter(r => r.status !== 'open')
  return (
    <section>
      <h2 className="mt-5 text-lg font-bold text-slate-900">Asking for school access ({openReqs.length})</h2>
      <p className="text-sm text-slate-600">Coaches and ADs who reached out for a login and didn’t match School Contacts. (Ones that match are set up automatically.) A green ✓ after the name means that email already has a Mat Whizzer account.</p>
      {needs && <p className="mt-2 border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">Run <code>docs/migrations/20261211_account_requests.sql</code>. Until then requests only come by email.</p>}
      <datalist id="acct-req-schools">{schools.map(s => <option key={s.id} value={s.name} />)}</datalist>
      <div className="mt-2 space-y-2">
        {openReqs.length === 0 && !needs && <p className="text-sm text-slate-400">None waiting.</p>}
        {openReqs.map(r => (
          <div key={r.id} className="border border-slate-200 bg-white px-3 py-2 text-sm">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <b>{r.name}</b>{r.has_account && <span title="This email already has a Mat Whizzer account" className="font-bold text-green-700">✓</span>}<span className="text-slate-600">{r.email}</span>{r.phone && <span className="text-slate-500">{r.phone}</span>}
              <span>{ROLE[r.role] ?? r.role}{r.program ? ` · ${r.program === 'MF' ? 'Boys and Girls' : r.program === 'F' ? 'Girls' : 'Boys'}` : ''}</span>
              <span className="font-semibold">{r.school_name ?? r.org_name}</span>
              <span className="text-xs text-slate-400">{when(r.created_at)}</span>
              <span className="ml-auto flex gap-2">
                <button onClick={() => onMessage(asWho(r))} className="text-xs text-slate-600 underline">Message</button>
                <button onClick={() => setOpen(open === r.id ? null : r.id)} className="bg-green-700 px-3 py-0.5 font-semibold text-white">Approve…</button>
                <button onClick={() => decline(r)} className="px-2 py-0.5 text-slate-500 underline">Decline</button>
              </span>
            </div>
            {r.note && <p className="mt-1 text-slate-600">“{r.note}”</p>}
            {open === r.id && <Approve r={r} schools={schools} onDone={to => { setOpen(null); onReply('access_on', to, `Approved. The reply for ${r.name} is ready below: edit it or press Send.`); load() }} />}
          </div>
        ))}
      </div>
      {settled.length > 0 && <details className="mt-3 text-sm"><summary className="cursor-pointer text-slate-500">Settled ({settled.length})</summary>
        <ul className="mt-1 space-y-0.5">{settled.map(r => <li key={r.id}>{r.status === 'approved' ? '✓' : '✗'} {r.name} · {r.email} · {r.school_name ?? r.org_name} <span className="text-slate-400">{r.resolved_at ? when(r.resolved_at) : ''}</span></li>)}</ul></details>}
    </section>
  )
}
