'use client'
// Coach area → Users (Kyle 2026-12-11: "give schools the ability to add other users to access that school - then give
// only the head coach the ability to turn those users on and off ... this is also where they can see parent requests and
// approve parents as well"). Who can open this coach area, and the parents and fans asking for Coaches Corner access.
import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useCoachNav } from './CoachContext'

type U = { id: string; email: string | null; name: string | null; head: boolean; active: boolean; added_by: string | null; added_at: string | null }
type Person = { id: string; name: string | null; email: string | null; requested_at: string | null; approved_at: string | null; can_score?: boolean; wants_score?: boolean; ask_keep?: boolean }
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '')

// a table on a computer, small stacked cards on a phone (Kyle 2026-12-11)
const mTable = 'block w-full sm:table', mBody = 'block divide-y divide-slate-100 sm:table-row-group'
const mRow = 'flex flex-wrap items-center gap-x-3 gap-y-0.5 px-3 py-2 sm:table-row sm:p-0', mCell = 'sm:table-cell sm:px-3 sm:py-1'

export function CoachUsers({ schoolId, program, side }: { schoolId: number; program: 'M' | 'F'; side: string }) {
  const q = `school=${schoolId}&program=${program}`
  const nav = useCoachNav(schoolId, side)
  const [users, setUsers] = useState<U[]>([])
  const [head, setHead] = useState(false)
  const [me, setMe] = useState<string | null>(null)
  const [needs, setNeeds] = useState(false)
  const [email, setEmail] = useState('')
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [corner, setCorner] = useState<{ private: boolean; requests: Person[]; approved: Person[] }>({ private: false, requests: [], approved: [] })
  const load = useCallback(() => {
    fetch(`/api/coach/users?${q}`, { cache: 'no-store' }).then(r => r.json()).then(d => { setUsers(d.users ?? []); setHead(!!d.head); setMe(d.me ?? null); setNeeds(!!d.needsMigration) })
    fetch(`/api/coach/team?${q}`, { cache: 'no-store' }).then(r => r.json()).then(d => setCorner({ private: !!d.private, requests: d.requests ?? [], approved: d.approved ?? [] }))
  }, [q])
  useEffect(() => { load() }, [load])
  const call = async (url: string, method: string, body: object) => {
    setBusy(true); setMsg(null)
    const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ school: schoolId, program, ...body }) })
    const d = await r.json().catch(() => ({}))
    setBusy(false)
    if (!r.ok) { setMsg({ ok: false, text: d.error ?? 'Something went wrong' }); return null }
    return d
  }
  const add = async () => {
    const d = await call('/api/coach/users', 'POST', { email })
    if (d) {
      setEmail('')
      setMsg({ ok: true, text: `${d.invited ? 'Invite sent' : 'Added'}. ${d.active ? 'They can sign in to the coach area now.' : 'The head coach turns them on before they can get in.'}` })
      load()
    }
  }
  const th = 'px-3 py-1 text-left text-xs font-semibold'
  return (
    <div className="max-w-3xl space-y-8">
      <h1 className="text-xl font-bold">Users</h1>
      {needs && <div className="border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">Adding users turns on shortly.</div>}
      {msg && <div className={`border px-3 py-2 text-sm ${msg.ok ? 'border-green-200 bg-green-50 text-green-800' : 'border-red-200 bg-red-50 text-red-700'}`}>{msg.text}</div>}

      <section className="space-y-3">
        <div>
          <h2 className="font-semibold">Who can use this coach area</h2>
          <p className="text-xs text-slate-500">Assistants, scorers, team managers. {head ? 'You’re the head coach: you turn users on and off.' : 'Anyone you add starts off until the head coach turns them on.'}</p>
        </div>
        {/* on a phone each row stacks (Kyle 2026-12-11: "some of the tables are wider than the phone") */}
        <table className={`${mTable} border border-slate-200 bg-white text-sm`}>
          <thead className="hidden bg-slate-100 sm:table-header-group"><tr><th className={th}>Email</th><th className={th}>Role</th><th className={th}>Added by</th><th className={th}>Access</th></tr></thead>
          <tbody className={mBody}>
            {users.map(u => (
              <tr key={u.id} className={`${mRow} ${u.active ? '' : 'text-slate-400'}`}>
                <td className={`${mCell} basis-full [overflow-wrap:anywhere]`}>{u.email ?? '—'}{u.name ? <span className="text-slate-500"> · {u.name}</span> : null}{u.id === me ? <span className="text-xs text-slate-400"> (you)</span> : null}</td>
                <td className={mCell}>{u.head ? <b>Head coach</b> : 'User'}</td>
                <td className={`${mCell} text-xs text-slate-500`}><span className="sm:hidden">added by </span>{u.head ? 'Mat Whizzer' : u.added_by ?? ''} {when(u.added_at)}</td>
                <td className={`${mCell} ml-auto`}>
                  {u.head ? <span className="text-xs text-green-700">On</span>
                    : head ? (
                      <button disabled={busy} onClick={async () => { if (await call('/api/coach/users', 'PATCH', { user_id: u.id, active: !u.active })) load() }}
                        className={`relative h-5 w-10 rounded-full transition-colors disabled:opacity-50 ${u.active ? 'bg-green-600' : 'bg-slate-300'}`} title={u.active ? 'On: click to turn off' : 'Off: click to turn on'}>
                        <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all ${u.active ? 'left-5' : 'left-0.5'}`} />
                      </button>
                    ) : <span className={`text-xs ${u.active ? 'text-green-700' : 'text-amber-700'}`}>{u.active ? 'On' : 'Off: waiting for the head coach'}</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="flex flex-wrap items-center gap-2">
          <input value={email} onChange={e => setEmail(e.target.value)} placeholder="Their email" className="w-full max-w-72 border border-slate-300 bg-white px-2 py-1.5 text-sm" />
          <button disabled={busy || !email.includes('@')} onClick={add} className="bg-black px-4 py-1.5 text-sm font-semibold text-white disabled:opacity-40">Add user</button>
          <span className="text-xs text-slate-500">They get an email to set a password.</span>
        </div>
      </section>

      <section className="space-y-4">
        <div>
          <h2 className="font-semibold">Parents and fans</h2>
          <p className="text-xs text-slate-500">{corner.private
            ? 'Your Coaches Corner is private: these people asked to see your team-only posts.'
            : <>Your Coaches Corner is public, so nobody needs to ask. Make it private in <Link href={`${nav.base}/corner`} className="underline">Coaches Corner</Link> to approve who sees team-only posts.</>}
            {' '}<b className="font-semibold text-slate-700">Live scoring:</b> turn <b className="font-semibold text-slate-700">Scoring</b> on for an approved parent and they can score your matches live from their phone and submit the results.</p>
        </div>
        {/* parents Mat Whizzer let score before the program had a head coach (Kyle 2026-12-11): keep or remove */}
        {head && corner.approved.some(p => p.ask_keep) && (
          <div className="border border-amber-300 bg-amber-50 p-3">
            <h3 className="text-sm font-semibold text-amber-900">Do you still want these parents scoring?</h3>
            <p className="text-xs text-slate-600">Before you joined, Mat Whizzer let them score your matches live. Keep them, or remove their scoring (they still see your team posts).</p>
            <div className="mt-2 divide-y divide-amber-200">
              {corner.approved.filter(p => p.ask_keep).map(p => (
                <div key={p.id} className="flex flex-wrap items-center gap-2 py-1.5 text-sm">
                  <span className="font-semibold">{p.name ?? '—'}</span><span className="text-xs text-slate-500 [overflow-wrap:anywhere]">{p.email ?? ''}</span>
                  <span className="ml-auto flex gap-2">
                    <button disabled={busy} onClick={async () => { if (await call('/api/coach/team', 'PUT', { user_id: p.id, keep: true })) load() }} className="bg-green-700 px-3 py-0.5 text-white disabled:opacity-40">Keep</button>
                    <button disabled={busy} onClick={async () => { if (await call('/api/coach/team', 'PUT', { user_id: p.id, keep: false })) load() }} className="border border-slate-300 bg-white px-3 py-0.5 disabled:opacity-40">Remove</button>
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
        <div>
          <h3 className="text-sm font-semibold">Asking for access ({corner.requests.length})</h3>
          {corner.requests.length === 0 ? <p className="text-sm text-slate-400">Nobody waiting.</p> : (
            <table className={`${mTable} mt-1 border border-slate-200 bg-white text-sm`}>
              <tbody className={mBody}>
                {corner.requests.map(p => (
                  <tr key={p.id} className={mRow}>
                    <td className={`${mCell} font-semibold sm:font-normal`}>{p.name ?? '—'}{p.wants_score && <span className="ml-2 rounded bg-blue-100 px-1.5 text-[11px] font-semibold text-blue-800">wants to score</span>}</td><td className={`${mCell} order-1 basis-full [overflow-wrap:anywhere] sm:order-none`}>{p.email ?? '—'}</td><td className={`${mCell} text-slate-500`}>{when(p.requested_at)}</td>
                    <td className={`${mCell} order-2 sm:order-none sm:text-right`}>
                      <button disabled={busy} onClick={async () => { if (await call('/api/coach/team', 'PUT', { user_id: p.id, approve: true })) load() }} className="mr-2 bg-green-700 px-3 py-0.5 text-white">Approve</button>
                      <button disabled={busy} onClick={async () => { if (await call('/api/coach/team', 'PUT', { user_id: p.id, approve: false })) load() }} className="border border-slate-300 px-3 py-0.5">Decline</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <div>
          <h3 className="text-sm font-semibold">Approved ({corner.approved.length})</h3>
          {corner.approved.length === 0 ? <p className="text-sm text-slate-400">Nobody yet.</p> : (
            <table className={`${mTable} mt-1 border border-slate-200 bg-white text-sm`}>
              <tbody className={mBody}>
                {corner.approved.map(p => (
                  <tr key={p.id} className={mRow}>
                    <td className={`${mCell} font-semibold sm:font-normal`}>{p.name ?? '—'}</td><td className={`${mCell} order-1 basis-full [overflow-wrap:anywhere] sm:order-none`}>{p.email ?? '—'}</td>
                    {/* live scoring for this parent (Kyle 2026-12-11): the head coach turns it on and off */}
                    <td className={`${mCell} ml-auto whitespace-nowrap sm:text-right`}>
                      <span className="mr-1.5 text-xs text-slate-500">Scoring</span>
                      {head ? (
                        <button disabled={busy} onClick={async () => { if (await call('/api/coach/team', 'PUT', { user_id: p.id, can_score: !p.can_score })) load() }}
                          className={`relative inline-block h-5 w-10 rounded-full align-middle transition-colors disabled:opacity-50 ${p.can_score ? 'bg-green-600' : 'bg-slate-300'}`} title={p.can_score ? 'Scoring on: click to turn off' : 'Scoring off: click to turn on'} aria-label={`Scoring ${p.can_score ? 'on' : 'off'} for ${p.name ?? p.email ?? 'this parent'}`}>
                          <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all ${p.can_score ? 'left-5' : 'left-0.5'}`} />
                        </button>
                      ) : <span className={`text-xs ${p.can_score ? 'text-green-700' : 'text-slate-400'}`}>{p.can_score ? 'On' : 'Off'}</span>}
                      {p.wants_score && !p.can_score && <span className="ml-2 rounded bg-blue-100 px-1.5 text-[11px] font-semibold text-blue-800">asked to score</span>}
                    </td>
                    <td className={`${mCell} sm:text-right`}><button disabled={busy} onClick={async () => { if (confirm(`Remove ${p.email ?? 'them'}?`) && await call('/api/coach/team', 'PUT', { user_id: p.id, approve: false })) load() }} className="text-xs text-slate-400 hover:text-red-600">Remove</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  )
}
