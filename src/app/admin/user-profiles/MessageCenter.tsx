'use client'
// Message center (User Profiles → Messages, Kyle 2026-12-11): "send messages to users that pop up automatically when
// they sign in". Write it (title, words, optional link, days), pick who gets it (everyone, a level, or picked people),
// see it as they will, send. Each person sees it once: it pops up until they close it. The list shows how many have
// closed each one; a message can be turned off or deleted.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { MessageCard } from '@/components/site/MessagePopup'
import { ANY_AUDIENCE_LABEL, AUDIENCE_LABEL, type Audience, type UserMessage } from '@/lib/userMessages'

type Row = UserMessage & { seen: number }
type Person = { id: string; email: string | null; display_name: string | null; role: string }
const input = 'w-full border border-slate-300 px-2 py-1 text-sm'
const blank = { title: '', body: '', link_text: '', link_href: '', audience: 'all' as Audience, starts_on: '', ends_on: '' }

export function MessageCenter() {
  const [list, setList] = useState<Row[]>([])
  const [live, setLive] = useState(true)
  const [needsMigration, setNeedsMigration] = useState(false)
  const [draft, setDraft] = useState(blank)
  const [picked, setPicked] = useState<Person[]>([])
  const [people, setPeople] = useState<Person[]>([])
  const [q, setQ] = useState('')
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => fetch('/api/admin/admin-profiles/messages', { cache: 'no-store' }).then(r => r.json()).then(d => {
    setList(d.messages ?? []); setLive(!!d.live); setNeedsMigration(!!d.needsMigration)
  }), [])
  useEffect(() => { load() }, [load])
  useEffect(() => {
    if (draft.audience !== 'picked' || people.length) return
    fetch('/api/admin/admin-profiles?view=everyone').then(r => r.json()).then(d => setPeople(d.profiles ?? [])).catch(() => {})
  }, [draft.audience, people.length])
  const hits = useMemo(() => {
    const t = q.trim().toLowerCase()
    return t ? people.filter(p => !picked.some(x => x.id === p.id) && `${p.email ?? ''} ${p.display_name ?? ''} ${(p as { username?: string | null }).username ?? ''}`.toLowerCase().includes(t)).slice(0, 8) : []
  }, [q, people, picked])

  const send = async () => {
    setBusy(true); setMsg(null)
    const r = await fetch('/api/admin/admin-profiles/messages', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...draft, user_ids: picked.map(p => p.id) }) })
    const d = await r.json().catch(() => ({}))
    setBusy(false)
    if (!r.ok) { setMsg(d.error ?? 'Couldn’t send'); return }
    setDraft(blank); setPicked([]); setMsg('Sent'); load()
  }
  const set = (k: keyof typeof blank, v: string) => setDraft(d => ({ ...d, [k]: v }))
  const level = (role: string) => role === 'admin' ? 'Admin' : role === 'school' ? 'School' : 'User'

  return (
    <div className="space-y-6">
      {!live && (
        <div className="border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Not live yet: for now only <b>admin accounts</b> get the pop-up, so you can send one to yourself and see it on the site. Say the word and it goes to everyone you pick.
        </div>
      )}
      {needsMigration && (
        <div className="border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Run <code>docs/migrations/20261211_user_levels_messages.sql</code> in the Supabase SQL editor to turn on messages and school accounts.
        </div>
      )}
      <div className="grid gap-6 md:grid-cols-2">
        <div className="space-y-2">
          <h2 className="font-semibold">New message</h2>
          <input value={draft.title} onChange={e => set('title', e.target.value)} placeholder="Title" className={input} />
          <textarea value={draft.body} onChange={e => set('body', e.target.value)} placeholder="What it says" rows={6} className={input} />
          <div className="flex gap-2">
            <input value={draft.link_text} onChange={e => set('link_text', e.target.value)} placeholder="Link words (optional)" className={input} />
            <input value={draft.link_href} onChange={e => set('link_href', e.target.value)} placeholder="/h2h or https://…" className={input} />
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-slate-600">Who gets it</span>
            <select value={draft.audience} onChange={e => set('audience', e.target.value)} className="border border-slate-300 px-2 py-1">
              {(Object.keys(AUDIENCE_LABEL) as Audience[]).map(a => <option key={a} value={a}>{AUDIENCE_LABEL[a]}</option>)}
            </select>
            <span className="text-slate-600">From</span><input type="date" value={draft.starts_on} onChange={e => set('starts_on', e.target.value)} className="border border-slate-300 px-1 py-0.5" />
            <span className="text-slate-600">to</span><input type="date" value={draft.ends_on} onChange={e => set('ends_on', e.target.value)} className="border border-slate-300 px-1 py-0.5" />
          </div>
          {draft.audience === 'picked' && (
            <div className="space-y-1">
              <div className="flex flex-wrap gap-1">
                {picked.map(p => (
                  <span key={p.id} className="rounded bg-slate-100 px-2 py-0.5 text-xs">{p.email ?? p.display_name}
                    <button onClick={() => setPicked(x => x.filter(y => y.id !== p.id))} className="ml-1 text-slate-500">×</button></span>
                ))}
              </div>
              <input value={q} onChange={e => setQ(e.target.value)} placeholder="Find people by email or name" className={input} />
              {hits.length > 0 && (
                <div className="border border-slate-200 bg-white text-sm">
                  {hits.map(p => <button key={p.id} onClick={() => { setPicked(x => [...x, p]); setQ('') }} className="block w-full px-2 py-1 text-left hover:bg-slate-50">{p.email ?? p.display_name} <span className="text-xs text-slate-400">{level(p.role)}</span></button>)}
                </div>
              )}
            </div>
          )}
          <div className="flex items-center gap-2">
            <button onClick={send} disabled={busy || needsMigration} className="bg-black px-4 py-1.5 text-sm font-semibold text-white disabled:opacity-40">{busy ? 'Sending…' : 'Send'}</button>
            {msg && <span className="text-sm text-slate-600">{msg}</span>}
          </div>
        </div>
        <div>
          <h2 className="mb-2 font-semibold">What they&apos;ll see</h2>
          <div className="flex justify-center bg-black/40 p-6">
            <MessageCard m={{ id: 0, title: draft.title || 'Title', body: draft.body || 'What it says', link_text: draft.link_text || null, link_href: draft.link_href || null }} onClose={() => {}} />
          </div>
        </div>
      </div>

      <div>
        <h2 className="mb-2 font-semibold">Sent</h2>
        {list.length === 0 ? <p className="text-sm text-slate-400">No messages yet.</p> : (
          <table className="w-full text-sm">
            <thead><tr className="border-b border-slate-200 text-left text-slate-600">
              <th className="px-3 py-1">Message</th><th className="px-3 py-1">Who</th><th className="px-3 py-1">Days</th><th className="px-3 py-1">Closed by</th><th className="px-3 py-1">On</th><th className="px-3 py-1"></th>
            </tr></thead>
            <tbody className="divide-y divide-slate-100">
              {list.map(m => (
                <tr key={m.id}>
                  <td className="px-3 py-1"><b>{m.title}</b><div className="max-w-md truncate text-xs text-slate-500">{m.body}</div></td>
                  <td className="px-3 py-1">{m.audience === 'picked' ? `${m.user_ids.length} picked` : ANY_AUDIENCE_LABEL[m.audience]}</td>
                  <td className="px-3 py-1 text-xs">{m.starts_on || m.ends_on ? `${m.starts_on ?? '…'} – ${m.ends_on ?? '…'}` : 'Any day'}</td>
                  <td className="px-3 py-1">{m.seen}</td>
                  <td className="px-3 py-1"><input type="checkbox" checked={m.active} onChange={async e => {
                    await fetch('/api/admin/admin-profiles/messages', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: m.id, active: e.target.checked }) }); load()
                  }} /></td>
                  <td className="px-3 py-1"><button onClick={async () => {
                    if (!confirm(`Delete "${m.title}"?`)) return
                    await fetch('/api/admin/admin-profiles/messages', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: m.id }) }); load()
                  }} className="text-slate-400 hover:text-red-600">✕</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
