'use client'
// School Contacts → Tournament contacts (Kyle 2026-12-13): every tournament of the season, boys and girls, with its
// director's name and email. They are entered on each tournament's Overview as its data is imported, or right here
// (click a cell; Enter or Tab saves, Esc cancels). ✉ Email opens the Gmail draft from the Tournament director template
// (asking to be added as the media contact, and for a memorial blurb) and marks that director emailed.
// Data: /api/admin/tournament-contacts.
import { useCallback, useEffect, useState } from 'react'
import { composeEmail, gmailDraft, type Template, type TemplateKey } from '@/lib/outreach'

type Row = { gender: 'M' | 'F'; tid: string; name: string; start_date: string | null; end_date: string | null; kind: string | null; venue: string | null; hub_id: string | null; director_name: string | null; director_email: string | null; emailed_at: string | null }
const day = (s: string | null) => (s ? `${Number(s.slice(5, 7))}/${Number(s.slice(8, 10))}` : '')
const when = (iso: string) => new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

export function TournamentContacts({ me, templates, onTemplates }: { me: string | null; templates: Record<TemplateKey, Template>; onTemplates: () => void }) {
  const [rows, setRows] = useState<Row[] | null>(null)
  const [season, setSeason] = useState<string | null>(null)
  const [needs, setNeeds] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [show, setShow] = useState<'all' | 'missing' | 'todo' | 'done'>('all')
  const [side, setSide] = useState<'' | 'M' | 'F'>('')
  const [edit, setEdit] = useState<{ key: string; field: 'director_name' | 'director_email'; v: string } | null>(null)
  const load = useCallback(() => fetch('/api/admin/tournament-contacts', { cache: 'no-store' }).then(r => r.json()).then(d => {
    if (d.error) { setErr(d.error); return }
    setRows(d.rows); setSeason(d.season); setNeeds(!!d.needsMigration)
  }).catch(e => setErr(String(e))), [])
  useEffect(() => { load() }, [load])
  const k = (r: Row) => `${r.gender}:${r.tid}`

  const save = async () => {
    if (!edit || !rows) return
    const r = rows.find(x => k(x) === edit.key)
    setEdit(null)
    if (!r || (r[edit.field] ?? '') === edit.v.trim()) return
    const next = { ...r, [edit.field]: edit.v.trim() || null }
    const res = await fetch('/api/admin/tournament-contacts', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ gender: r.gender, tid: r.tid, name: next.director_name, email: next.director_email }) })
    const d = await res.json().catch(() => ({}))
    if (!res.ok) { setErr(d.error ?? 'Couldn’t save'); return }
    setErr(null); load()
  }
  const email = (r: Row) => {
    if (!r.director_email) return
    // open first (a popup blocker allows it only straight from the click), then mark it
    window.open(gmailDraft({ from: me, to: r.director_email, ...composeEmail('tournament', templates.tournament, { name: r.director_name, school: r.venue ?? '', program: null, tournament: r.name }) }), '_blank', 'noopener')
    fetch('/api/admin/tournament-contacts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ gender: r.gender, tid: r.tid }) })
      .then(x => x.json()).then(d => { if (d.error) setErr(d.error); load() }).catch(() => load())
  }
  const undo = (r: Row) => fetch(`/api/admin/tournament-contacts?gender=${r.gender}&tid=${r.tid}`, { method: 'DELETE' }).then(() => load())

  if (!rows) return <p className="mt-4 text-sm text-slate-500">{err ?? 'Loading…'}</p>
  const mine = rows.filter(r => !side || r.gender === side)
  const missing = mine.filter(r => !r.director_email), todo = mine.filter(r => r.director_email && !r.emailed_at), done = mine.filter(r => r.emailed_at)
  const list = show === 'missing' ? missing : show === 'todo' ? todo : show === 'done' ? done : mine
  const cell = (r: Row, field: 'director_name' | 'director_email', width: string) => {
    const on = edit?.key === k(r) && edit.field === field
    return on
      ? <input autoFocus value={edit!.v} onChange={e => setEdit({ ...edit!, v: e.target.value })} onBlur={save}
          onKeyDown={e => { if (e.key === 'Enter') save(); if (e.key === 'Escape') setEdit(null) }} className={`${width} border border-black px-1 py-0.5 text-sm`} />
      : <button disabled={needs} onClick={() => setEdit({ key: k(r), field, v: r[field] ?? '' })} className={`${width} truncate px-1 py-0.5 text-left hover:bg-sky-50 disabled:opacity-50`} title="Click to edit">
          {r[field] ?? <i className="text-slate-400">{field === 'director_name' ? 'add name' : 'add email'}</i>}</button>
  }
  return (
    <div className="mt-4 max-w-6xl">
      {needs && <div className="mb-3 border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">Run <code>docs/migrations/20261213_tournament_contacts.sql</code> in the Supabase SQL editor to turn this on. Until then the tournaments are listed but a director can&apos;t be saved.</div>}
      {err && <p className="mb-2 text-sm text-red-700">{err}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex border border-slate-300 text-sm">
          {([['all', `All (${mine.length})`], ['missing', `No email yet (${missing.length})`], ['todo', `To email (${todo.length})`], ['done', `Emailed (${done.length})`]] as const).map(([v, l], i) => (
            <button key={v} onClick={() => setShow(v)} className={`px-4 py-1.5 ${i ? 'border-l border-slate-300' : ''} ${show === v ? 'bg-black text-white' : ''}`}>{l}</button>
          ))}
        </div>
        <div className="flex border border-slate-300 text-sm">
          {([['', 'Boys + Girls'], ['M', 'Boys'], ['F', 'Girls']] as const).map(([v, l], i) => (
            <button key={v} onClick={() => setSide(v)} className={`px-3 py-1.5 ${i ? 'border-l border-slate-300' : ''} ${side === v ? 'bg-black text-white' : ''}`}>{l}</button>
          ))}
        </div>
        <button onClick={onTemplates} className="border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50">Email templates</button>
        <button onClick={load} className="text-sm text-slate-500 underline">Refresh</button>
      </div>
      <p className="mt-2 text-xs text-slate-500">Every {season} tournament. Add the director on the tournament&apos;s Overview or click a cell here. ✉ Email opens the draft in Gmail from the Tournament director template and marks the director emailed: one email covers every tournament with that same address (a boys and a girls event run by one person).</p>
      <div className="mt-2 divide-y divide-slate-100 border border-slate-200 bg-white">
        {list.length === 0 && <p className="px-3 py-3 text-sm text-slate-400">Nothing here.</p>}
        {list.map(r => (
          <div key={k(r)} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-1.5 text-sm">
            <span className="w-12 tabular-nums text-xs text-slate-500">{day(r.start_date)}</span>
            <span className={`w-10 text-xs font-semibold ${r.gender === 'F' ? 'text-pink-700' : 'text-blue-700'}`}>{r.gender === 'F' ? 'Girls' : 'Boys'}</span>
            <span className="w-72 truncate font-semibold" title={r.name}>
              {r.hub_id ? <a href={`/admin/${r.gender === 'F' ? 'girls' : 'boys'}/tournament-hub/${r.hub_id}`} target="_blank" rel="noreferrer" className="hover:underline">{r.name}</a> : r.name}
              {r.kind === 'dual_tournament' && <span className="ml-1 text-[11px] font-normal text-slate-400">duals</span>}
            </span>
            {cell(r, 'director_name', 'w-44')}
            {cell(r, 'director_email', 'w-64')}
            <span className="ml-auto flex items-center gap-2 text-xs">
              {r.emailed_at ? <><span className="text-green-700">Emailed {when(r.emailed_at)}</span><button onClick={() => undo(r)} className="text-slate-400 underline hover:text-slate-700">undo</button></>
                : r.director_email ? <button onClick={() => email(r)} className="bg-sky-600 px-3 py-1 font-semibold text-white hover:bg-sky-700">✉ Email</button>
                : <span className="text-amber-700">no email</span>}
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}
