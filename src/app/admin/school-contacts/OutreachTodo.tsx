'use client'
// School Contacts → To do (Kyle 2026-12-11): every AD, boys coach and girls coach we have an email for, one per line to
// scroll down; new emails join at the bottom. "Email" opens the Gmail draft from the template (greeting: "Hey Coach
// [last name]," / "Hello [full name],") and moves the contact to Completed. Data: /api/admin/school-contacts/todo.
import { useCallback, useEffect, useState } from 'react'
import { composeEmail, gmailDraft, type Template, type TemplateKey } from '@/lib/outreach'

type Item = { key: string; school_id: number; school: string; team_school: string; role: 'ad' | 'coach'; program: 'M' | 'F' | null; name: string | null; email: string; first_seen_at: string; sent: { id: number; drafted_at: string } | null }
/** a program's coach nobody has reached yet: no email sent, no socials check (Kyle 2026-12-12) */
type Coach = { key: string; school_id: number; school: string; team_school: string; program: 'M' | 'F'; name: string | null; email: string | null }
const ROLE = (i: Item) => (i.role === 'ad' ? 'AD' : i.program === 'F' ? 'Girls coach' : 'Boys coach')
const when = (iso: string) => new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

export function OutreachTodo({ me, templates, onTemplates }: { me: string | null; templates: Record<TemplateKey, Template>; onTemplates: () => void }) {
  const [tab, setTab] = useState<'todo' | 'untouched' | 'done'>('todo')
  const [untouched, setUntouched] = useState<Coach[]>([])
  const [coachCount, setCoachCount] = useState(0)
  const [needsSocial, setNeedsSocial] = useState(false)
  const [todo, setTodo] = useState<Item[] | null>(null)
  const [done, setDone] = useState<Item[]>([])
  const [needs, setNeeds] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const load = useCallback(() => fetch('/api/admin/school-contacts/todo', { cache: 'no-store' }).then(r => r.json()).then(d => {
    if (d.error) { setErr(d.error); return }
    setTodo(d.todo); setDone(d.done); setNeeds(!!d.needsMigration)
    setUntouched(d.untouched ?? []); setCoachCount(d.coachCount ?? 0); setNeedsSocial(!!d.needsSocial)
  }).catch(e => setErr(String(e))), [])
  useEffect(() => { load() }, [load])

  const email = (i: Item) => {
    // open first (a popup blocker allows it only straight from the click), then mark it sent
    window.open(gmailDraft({ from: me, to: i.email, ...composeEmail(i.role, templates[i.role], { name: i.name, school: i.team_school, program: i.program }) }), '_blank', 'noopener')
    const now = new Date().toISOString()
    setTodo(t => (t ?? []).filter(x => x.key !== i.key))
    // an emailed coach is touched: off the Not touched list too
    if (i.role === 'coach') setUntouched(u => u.filter(x => x.key !== `${i.school_id}:${i.program}`))
    fetch('/api/admin/school-contacts/outreach', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ school_id: i.school_id, program: i.program, role: i.role, email: i.email }) })
      .then(r => r.json()).then(d => { if (d.row) setDone(x => [{ ...i, sent: { id: d.row.id, drafted_at: d.row.drafted_at ?? now } }, ...x]); else { setErr(d.error ?? 'Couldn’t mark it sent'); load() } })
      .catch(() => load())
  }
  const undo = (i: Item) => {
    if (!i.sent) return
    fetch(`/api/admin/school-contacts/outreach?id=${i.sent.id}`, { method: 'DELETE' }).then(r => { if (r.ok) load() })
  }

  // Not touched → ✉: the same draft and mark as the To do list
  const emailCoach = (c: Coach) => { if (c.email) email({ key: `${c.school_id}:coach:${c.program}:${c.email}`, school_id: c.school_id, school: c.school, team_school: c.team_school, role: 'coach', program: c.program, name: c.name, email: c.email, first_seen_at: '', sent: null }) }
  // Not touched → Socials: the same check as the Socials column on Contacts
  const social = (c: Coach) => {
    setUntouched(u => u.filter(x => x.key !== c.key))
    fetch('/api/admin/school-contacts', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ school_id: c.school_id, field: `social_${c.program}`, value: true }) })
      .then(r => r.json().then(d => { if (!r.ok) { setErr(d.error ?? 'Couldn’t save'); } })).catch(() => load())
  }

  if (err) return <p className="mt-4 text-sm text-red-700">{err}</p>
  if (!todo) return <p className="mt-4 text-sm text-slate-500">Loading…</p>
  // bad email (Kyle 2026-12-11): off the list, cleared off the contact, refused if anyone adds it again for this school
  const markBad = (i: Item) => {
    if (!window.confirm(`Mark ${i.email} as bad for ${i.school}? It comes off the list and off the contact, and nobody can add it for this school again.`)) return
    fetch('/api/admin/school-contacts/todo', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ school_id: i.school_id, role: i.role, program: i.program, email: i.email, name: i.name }) })
      .then(r => r.json()).then(d => { if (d.ok) setDone(x => x.filter(y => y.key !== i.key)); else setErr(d.error ?? 'Couldn’t mark it') })
  }
  const list = tab === 'todo' ? todo : done
  return (
    <div className="mt-4 max-w-4xl">
      {needs && <div className="mb-3 border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">Run <code>docs/migrations/20261211_school_users_outreach_todo.sql</code> so new emails line up at the bottom (until then the list is by school).</div>}
      <div className="flex items-center gap-2">
        <div className="flex border border-slate-300 text-sm">
          <button onClick={() => setTab('todo')} className={`px-4 py-1.5 ${tab === 'todo' ? 'bg-black text-white' : ''}`}>To do ({todo.length})</button>
          <button onClick={() => setTab('untouched')} className={`border-l border-slate-300 px-4 py-1.5 ${tab === 'untouched' ? 'bg-black text-white' : ''}`}>Not touched ({untouched.length})</button>
          <button onClick={() => setTab('done')} className={`px-4 py-1.5 ${tab === 'done' ? 'bg-black text-white' : ''}`}>Completed ({done.length})</button>
        </div>
        <button onClick={onTemplates} className="border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50">Email templates</button>
        <button onClick={load} className="text-sm text-slate-500 underline">Refresh</button>
      </div>
      <p className="mt-2 text-xs text-slate-500">{tab === 'untouched'
        ? `Coaches nobody has reached yet: no email sent and no socials check (${untouched.length} of ${coachCount} coaches). One falls off as soon as they are emailed, here or on the To do tab, or marked as reached on socials.`
        : tab === 'todo'
        ? 'Every AD and coach with an email, not emailed yet. New emails show up at the bottom. Email opens the draft in Gmail and moves them to Completed.'
        : 'Emailed, newest first. Undo puts one back on the To do list (if the draft wasn’t sent).'}</p>
      {tab === 'untouched' && (
        <div className="mt-2 divide-y divide-slate-100 border border-slate-200 bg-white">
          {untouched.length === 0 && <p className="px-3 py-3 text-sm text-slate-400">Every coach has been reached.</p>}
          {untouched.map(c => (
            <div key={c.key} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm">
              <span className="w-56 truncate font-semibold" title={c.team_school !== c.school ? c.team_school : undefined}>{c.team_school}</span>
              <span className={`w-24 text-xs ${c.program === 'F' ? 'text-pink-700' : 'text-blue-700'}`}>{c.program === 'F' ? 'Girls coach' : 'Boys coach'}</span>
              <span className="w-44 truncate">{c.name ?? <i className="text-slate-400">no coach on file</i>}</span>
              <span className="min-w-0 flex-1 truncate text-slate-600">{c.email ?? <i className="text-amber-700">no email</i>}</span>
              {c.email && <button onClick={() => emailCoach(c)} className="bg-sky-600 px-3 py-1 text-xs font-semibold text-white hover:bg-sky-700">✉ Email</button>}
              <button onClick={() => social(c)} disabled={needsSocial} title={needsSocial ? 'Run docs/migrations/20261212_school_contacts_social.sql first' : 'Mark this coach as reached on social media'} className="border border-slate-300 px-3 py-1 text-xs font-semibold hover:bg-slate-50 disabled:opacity-40">Reached on socials</button>
            </div>
          ))}
        </div>
      )}
      {tab !== 'untouched' && <div className="mt-2 divide-y divide-slate-100 border border-slate-200 bg-white">
        {list.length === 0 && <p className="px-3 py-3 text-sm text-slate-400">{tab === 'todo' ? 'All caught up.' : 'Nobody emailed yet.'}</p>}
        {list.map(i => (
          <div key={i.key} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm">
            <span className="w-56 truncate font-semibold" title={i.team_school !== i.school ? i.team_school : undefined}>{i.school}</span>
            <span className={`w-24 text-xs ${i.role === 'ad' ? 'text-slate-600' : i.program === 'F' ? 'text-pink-700' : 'text-blue-700'}`}>{ROLE(i)}</span>
            <span className="w-44 truncate">{i.name ?? <i className="text-slate-400">no name</i>}</span>
            <span className="min-w-0 flex-1 truncate text-slate-600">{i.email}</span>
            {tab === 'todo'
              ? <button onClick={() => email(i)} className="bg-sky-600 px-3 py-1 text-xs font-semibold text-white hover:bg-sky-700">✉ Email</button>
              : <span className="flex items-center gap-2 text-xs text-green-700">Sent {when(i.sent!.drafted_at)} <button onClick={() => undo(i)} className="text-slate-400 underline hover:text-slate-700">undo</button><button onClick={() => markBad(i)} className="text-red-600 underline hover:text-red-800">bad email</button></span>}
          </div>
        ))}
      </div>}
    </div>
  )
}
