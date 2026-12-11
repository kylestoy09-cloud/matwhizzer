'use client'
// Coach area → Coaches Corner (Kyle 2026-12-11): "coaches can post and pin messages to their fans or approved parents",
// and send a pop-up to the school's followers. Public (everyone sees every post, nobody needs approval) or private
// (team posts only for parents and fans who asked and the coach approved; the coach sees their email). Posts aren't
// on the public school page yet (that page change goes to the mock first).
import { useCallback, useEffect, useState } from 'react'
import type { CoachPost } from '@/lib/coachCorner'

const input = 'w-full border border-slate-300 bg-white px-2 py-1.5 text-sm'
type Person = { id: string; name: string | null; email: string | null; requested_at: string | null; approved_at: string | null }
type Sent = { id: number; title: string; audience: string; created_at: string; seen: number }
const when = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })

export function CoachCorner({ schoolId, program }: { schoolId: number; program: 'M' | 'F' }) {
  const q = `school=${schoolId}&program=${program}`
  const [posts, setPosts] = useState<CoachPost[]>([])
  const [requests, setRequests] = useState<Person[]>([])
  const [approvedList, setApproved] = useState<Person[]>([])
  const [isPrivate, setPrivate] = useState(false)
  const [followers, setFollowers] = useState(0)
  const [sent, setSent] = useState<Sent[]>([])
  const [needsMigration, setNeedsMigration] = useState(false)
  const [draft, setDraft] = useState({ title: '', body: '', audience: 'public' as 'public' | 'team', pinned: false })
  const [editing, setEditing] = useState<number | null>(null)
  const [pop, setPop] = useState({ title: '', body: '', audience: 'followers' as 'followers' | 'team' })
  const [msg, setMsg] = useState<string | null>(null)
  // the posts in two tabs (Kyle 2026-12-11: "two tabs one fore public and one for private so they can see the public
  // ones and private ones")
  const [tab, setTab] = useState<'public' | 'team'>('public')

  const call = async (url: string, method: string, body?: unknown) => {
    const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify({ school: schoolId, program, ...body }) : undefined })
    const d = await r.json().catch(() => ({}))
    if (!r.ok) { setMsg(d.error ?? 'Something went wrong'); return null }
    setMsg(null); return d
  }
  const load = useCallback(() => {
    fetch(`/api/coach/posts?${q}`, { cache: 'no-store' }).then(r => r.json()).then(d => { setPosts(d.posts ?? []); if (d.needsMigration) setNeedsMigration(true) })
    fetch(`/api/coach/team?${q}`, { cache: 'no-store' }).then(r => r.json()).then(d => {
      setRequests(d.requests ?? []); setApproved(d.approved ?? []); setPrivate(!!d.private); setFollowers(d.followers ?? 0)
      if (d.needsMigration) setNeedsMigration(true)
    })
    fetch(`/api/coach/message?${q}`, { cache: 'no-store' }).then(r => r.json()).then(d => setSent(d.messages ?? []))
  }, [q])
  useEffect(() => { load() }, [load])

  const savePost = async () => {
    const body = { ...draft, audience: isPrivate ? draft.audience : 'public' }
    const d = editing ? await call('/api/coach/posts', 'PATCH', { id: editing, ...body }) : await call('/api/coach/posts', 'POST', body)
    if (d) { setDraft({ title: '', body: '', audience: 'public', pinned: false }); setEditing(null); load() }
  }
  const approved = approvedList.length

  return (
    <div className="max-w-4xl space-y-8">
      <h1 className="text-xl font-bold">Coaches Corner</h1>
      {needsMigration && <div className="border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">Run <code>docs/migrations/20261211_coach_portal.sql</code> to turn on posts and approved fans.</div>}
      {msg && <div className="border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{msg}</div>}

      <section className="border border-slate-200 bg-white p-4 text-sm">
        <h2 className="mb-2 font-semibold">Who can see your Coaches Corner</h2>
        <label className="flex items-start gap-2"><input type="radio" className="mt-1" checked={!isPrivate} onChange={async () => { if (await call('/api/coach/team', 'PUT', { private: false })) load() }} />
          <span><b>Public</b>: everyone sees every post. Nobody needs your OK.</span></label>
        <label className="mt-1 flex items-start gap-2"><input type="radio" className="mt-1" checked={isPrivate} onChange={async () => { if (await call('/api/coach/team', 'PUT', { private: true })) load() }} />
          <span><b>Private</b>: you can also post team-only messages. Parents and fans ask for access, you see their email and approve them.</span></label>
      </section>

      <section className="space-y-2 border border-slate-200 bg-white p-4">
        <h2 className="font-semibold">{editing ? 'Edit post' : 'New post'}</h2>
        <input value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })} placeholder="Title" className={input} />
        <textarea value={draft.body} onChange={e => setDraft({ ...draft, body: e.target.value })} rows={5} placeholder="What you want your fans to know" className={input} />
        <div className="flex flex-wrap items-center gap-4 text-sm">
          {isPrivate && <>
            <label className="flex items-center gap-1"><input type="radio" checked={draft.audience === 'public'} onChange={() => setDraft({ ...draft, audience: 'public' })} /> Everyone</label>
            <label className="flex items-center gap-1"><input type="radio" checked={draft.audience === 'team'} onChange={() => setDraft({ ...draft, audience: 'team' })} /> Team only ({approved} approved)</label>
          </>}
          <label className="flex items-center gap-1"><input type="checkbox" checked={draft.pinned} onChange={e => setDraft({ ...draft, pinned: e.target.checked })} /> Pin to the top</label>
          <button onClick={savePost} className="ml-auto bg-black px-4 py-1.5 font-semibold text-white">{editing ? 'Save' : 'Post'}</button>
          {editing && <button onClick={() => { setEditing(null); setDraft({ title: '', body: '', audience: 'public', pinned: false }) }} className="text-slate-500 underline">Cancel</button>}
        </div>
      </section>

      <section>
        <h2 className="mb-2 font-semibold">Posts</h2>
        <div className="flex border-b border-slate-300 text-sm">
          {([['public', 'Public'], ['team', 'Private']] as const).map(([k, l]) => (
            <button key={k} onClick={() => { setTab(k); if (!editing && isPrivate) setDraft(d => ({ ...d, audience: k })) }}
              className={`-mb-px border-b-2 px-4 py-1.5 ${tab === k ? 'border-slate-900 font-semibold text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-800'}`}>
              {l} ({posts.filter(p => p.audience === k).length})</button>
          ))}
        </div>
        <p className="mb-2 mt-1 text-xs text-slate-500">{tab === 'public' ? 'Everyone sees these.' : isPrivate ? `Only your approved fans and parents see these (${approved} approved).` : 'Your Coaches Corner is public right now, so nobody sees these. Switch it to Private above to show them to the fans and parents you approve.'}</p>
        {posts.filter(p => p.audience === tab).length === 0 ? <p className="text-sm text-slate-400">{tab === 'public' ? 'No public posts yet.' : 'No private posts yet.'}</p> : (
          <div className="space-y-2">
            {posts.filter(p => p.audience === tab).map(p => (
              <div key={p.id} className="border border-slate-200 bg-white p-3">
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold">{p.pinned && <span title="Pinned">📌 </span>}{p.title}</div>
                    <div className="text-xs text-slate-500">{when(p.created_at)} · {p.audience === 'team' ? 'Team only' : 'Everyone'}{p.updated_at !== p.created_at ? ' · edited' : ''}</div>
                  </div>
                  <button onClick={async () => { if (await call('/api/coach/posts', 'PATCH', { id: p.id, pinned: !p.pinned })) load() }} className="text-xs text-slate-600 underline">{p.pinned ? 'Unpin' : 'Pin'}</button>
                  <button onClick={() => { setEditing(p.id); setDraft({ title: p.title, body: p.body, audience: p.audience, pinned: p.pinned }); window.scrollTo({ top: 0, behavior: 'smooth' }) }} className="text-xs text-slate-600 underline">Edit</button>
                  <button onClick={async () => { if (confirm(`Delete "${p.title}"?`) && await call('/api/coach/posts', 'DELETE', { id: p.id })) load() }} className="text-xs text-slate-400 hover:text-red-600">Delete</button>
                </div>
                <p className="mt-2 whitespace-pre-wrap text-sm">{p.body}</p>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-2 border border-slate-200 bg-white p-4">
        <h2 className="font-semibold">Send a pop-up</h2>
        <p className="text-xs text-slate-500">It pops up the next time they&apos;re on Mat Whizzer, until they close it.</p>
        <input value={pop.title} onChange={e => setPop({ ...pop, title: e.target.value })} placeholder="Title" className={input} />
        <textarea value={pop.body} onChange={e => setPop({ ...pop, body: e.target.value })} rows={3} placeholder="Message" className={input} />
        <div className="flex flex-wrap items-center gap-4 text-sm">
          <label className="flex items-center gap-1"><input type="radio" checked={pop.audience === 'followers'} onChange={() => setPop({ ...pop, audience: 'followers' })} /> All followers ({followers})</label>
          {isPrivate && <label className="flex items-center gap-1"><input type="radio" checked={pop.audience === 'team'} onChange={() => setPop({ ...pop, audience: 'team' })} /> Team only ({approved})</label>}
          <button onClick={async () => { if (await call('/api/coach/message', 'POST', pop)) { setPop({ title: '', body: '', audience: 'followers' }); load() } }} className="ml-auto bg-black px-4 py-1.5 font-semibold text-white">Send</button>
        </div>
        {sent.length > 0 && (
          <table className="mt-2 w-full text-sm">
            <tbody className="divide-y divide-slate-100">
              {sent.map(m => <tr key={m.id}><td className="px-3 py-1">{m.title}</td><td className="px-3 py-1 text-slate-500">{m.audience === 'team' ? 'Approved fans' : 'Followers'}</td><td className="px-3 py-1 text-slate-500">{when(m.created_at)}</td><td className="px-3 py-1 text-slate-500">seen by {m.seen}</td></tr>)}
            </tbody>
          </table>
        )}
      </section>

      {isPrivate && (
        <section className="space-y-4">
          <div>
            <h2 className="font-semibold">Asking for access ({requests.length})</h2>
            {requests.length === 0 ? <p className="text-sm text-slate-400">Nobody waiting.</p> : (
              <table className="mt-1 w-full border border-slate-200 bg-white text-sm">
                <tbody className="divide-y divide-slate-100">
                  {requests.map(p => (
                    <tr key={p.id}>
                      <td className="px-3 py-1">{p.name ?? '—'}</td><td className="px-3 py-1">{p.email ?? '—'}</td>
                      <td className="px-3 py-1 text-slate-500">{p.requested_at ? when(p.requested_at) : ''}</td>
                      <td className="px-3 py-1 text-right">
                        <button onClick={async () => { if (await call('/api/coach/team', 'PUT', { user_id: p.id, approve: true })) load() }} className="mr-2 bg-green-700 px-3 py-0.5 text-white">Approve</button>
                        <button onClick={async () => { if (await call('/api/coach/team', 'PUT', { user_id: p.id, approve: false })) load() }} className="border border-slate-300 px-3 py-0.5">Decline</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          <div>
            <h2 className="font-semibold">Approved ({approved})</h2>
            {approvedList.length === 0 ? <p className="text-sm text-slate-400">Nobody yet.</p> : (
              <table className="mt-1 w-full border border-slate-200 bg-white text-sm">
                <tbody className="divide-y divide-slate-100">
                  {approvedList.map(p => (
                    <tr key={p.id}>
                      <td className="px-3 py-1">{p.name ?? '—'}</td><td className="px-3 py-1">{p.email ?? '—'}</td>
                      <td className="px-3 py-1 text-right"><button onClick={async () => { if (confirm(`Remove ${p.email ?? 'them'}?`) && await call('/api/coach/team', 'PUT', { user_id: p.id, approve: false })) load() }} className="text-xs text-slate-400 hover:text-red-600">Remove</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>
      )}
    </div>
  )
}
