'use client'
// Parent scoring at programs with no head coach account (Kyle 2026-12-11): Mat Whizzer turns parents on; when the school
// signs up, its head coach is asked whether each one keeps it.
import { useCallback, useEffect, useState } from 'react'

type Row = { user_id: string; school_id: number; school: string; program: 'M' | 'F'; name: string | null; email: string | null; status: string; can_score: boolean; requested_at: string | null; messaged_at: string | null }
type Reply = { subject: string; body: string; auto: boolean; saved: boolean; needsMigration?: boolean }
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '')

export function ParentScorers() {
  const [rows, setRows] = useState<Row[] | null>(null)
  const [needs, setNeeds] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  // the message a parent gets when scoring is turned on (Kyle 2026-12-14): its words, and whether it goes out by itself
  const [reply, setReply] = useState<Reply | null>(null)
  const [edit, setEdit] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const load = useCallback(() => { fetch('/api/admin/parent-scorers', { cache: 'no-store' }).then(r => r.json()).then(d => { setRows(d.rows ?? []); setNeeds(!!d.needsMigration); setReply(cur => (cur && edit ? cur : d.reply ?? null)) }) }, [edit])
  const post = (body: unknown, method = 'POST') => fetch('/api/admin/parent-scorers', { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(async r => ({ ok: r.ok, d: await r.json().catch(() => ({})) as { error?: string; emailed?: boolean } }))
  const saveReply = async (next: Reply) => {
    setNote(null)
    const { ok, d } = await post({ subject: next.subject, body: next.body, auto: next.auto }, 'PUT')
    if (!ok) return setNote(d.error ?? 'Couldn’t save it')
    setReply({ ...next, saved: true }); setEdit(false); setNote(next.auto ? 'Saved. It goes out by itself each time scoring is turned on.' : 'Saved. It goes out only when you press Send message.')
  }
  const send = async (list: Row[]) => {
    setMsg(null); setNote(null)
    let done = 0, noMail = 0
    for (const r of list) {
      setBusy(`m${r.user_id}${r.school_id}${r.program}`)
      const { ok, d } = await post({ action: 'message', user_id: r.user_id, school_id: r.school_id, program: r.program })
      if (!ok) { setBusy(null); setMsg(`${r.name ?? r.email ?? 'A parent'}: ${d.error ?? 'couldn’t send it'}`); load(); return }
      done++; if (!d.emailed) noMail++
    }
    setBusy(null); setNote(`Sent to ${done}${noMail ? ` (${noMail} got the site pop-up only: the email didn’t go)` : ' by email and as a pop-up on the site'}.`); load()
  }
  useEffect(() => { load() }, [load])
  const flip = async (r: Row) => {
    const k = `${r.user_id}${r.school_id}${r.program}`
    setBusy(k); setMsg(null)
    const res = await fetch('/api/admin/parent-scorers', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ user_id: r.user_id, school_id: r.school_id, program: r.program, can_score: !r.can_score }) })
    const d = await res.json().catch(() => ({}))
    setBusy(null)
    if (!res.ok) return setMsg(d.error ?? 'Couldn’t change it')
    load()
  }
  const waiting = (rows ?? []).filter(r => !r.can_score).length
  const unsent = (rows ?? []).filter(r => r.can_score && !r.messaged_at)
  const input = 'w-full border border-slate-300 px-2 py-1 text-sm'
  return (
    <section className="mt-8">
      <h2 className="text-lg font-bold text-slate-900">Parent scoring {rows ? `(${waiting} asking)` : ''}</h2>
      <p className="text-sm text-slate-500">Programs with no head coach account yet: you decide who scores. When the school signs up, its head coach is asked whether each parent keeps it.</p>
      {needs && <p className="mt-1 text-sm text-amber-700">Run docs/migrations/20261211_parent_scoring_no_coach.sql first.</p>}
      {msg && <p className="mt-1 text-sm text-red-700">{msg}</p>}
      {reply && (
        <div className="mt-3 border border-slate-200 bg-white p-3">
          <div className="flex flex-wrap items-center gap-3">
            <b className="text-sm text-slate-900">Message when scoring is turned on</b>
            <label className="flex items-center gap-1.5 text-sm text-slate-700">
              <input type="checkbox" checked={reply.auto} onChange={e => (edit ? setReply({ ...reply, auto: e.target.checked }) : saveReply({ ...reply, auto: e.target.checked }))} />
              Send it automatically
            </label>
            {!edit && <button onClick={() => setEdit(true)} className="text-xs underline text-slate-600">Edit the message</button>}
            {unsent.length > 0 && !edit && <button disabled={!!busy} onClick={() => send(unsent)} className="ml-auto border border-slate-900 bg-slate-900 px-3 py-1 text-xs font-semibold text-white disabled:opacity-50">Send to the {unsent.length} not messaged yet</button>}
          </div>
          {reply.needsMigration && <p className="mt-1 text-xs text-amber-700">To save your own words or turn on automatic sending, run docs/migrations/20261214_scoring_auto_reply.sql. Until then Send message uses the words below.</p>}
          {edit ? (
            <div className="mt-2 space-y-2">
              <input className={input} value={reply.subject} onChange={e => setReply({ ...reply, subject: e.target.value })} aria-label="Subject" />
              <textarea className={`${input} h-56`} value={reply.body} onChange={e => setReply({ ...reply, body: e.target.value })} aria-label="Message" />
              <p className="text-xs text-slate-500">{'{name}'} {'{school}'} {'{team}'} are filled in for each parent. It goes by email and pops up on the site when they are signed in, with an Open live scoring button.</p>
              <button onClick={() => saveReply(reply)} className="border border-slate-900 bg-slate-900 px-3 py-1 text-xs font-semibold text-white">Save</button>
              <button onClick={() => { setEdit(false); load() }} className="ml-2 text-xs underline text-slate-600">Cancel</button>
            </div>
          ) : (
            <div className="mt-2 border-l-2 border-slate-200 pl-3 text-sm text-slate-700">
              <p className="font-semibold">{reply.subject}</p>
              <p className="whitespace-pre-line text-slate-600">{reply.body}</p>
            </div>
          )}
          {note && <p className="mt-2 text-sm text-green-700">{note}</p>}
        </div>
      )}
      {rows && !rows.length && <p className="mt-2 text-sm text-slate-400">Nobody asking.</p>}
      {!!rows?.length && (
        <table className="mt-2 w-full border border-slate-200 bg-white text-sm">
          <tbody className="divide-y divide-slate-100">
            {rows.map(r => {
              const k = `${r.user_id}${r.school_id}${r.program}`
              return (
                <tr key={k}>
                  <td className="px-3 py-1"><b>{r.school}</b> <span className="text-slate-500">· {r.program === 'F' ? 'Girls' : 'Boys'}</span></td>
                  <td className="px-3 py-1">{r.name ?? '—'} <span className="text-xs text-slate-500 [overflow-wrap:anywhere]">{r.email ?? ''}</span></td>
                  <td className="px-3 py-1 text-xs text-slate-500">{r.requested_at ? `asked ${when(r.requested_at)}` : ''}</td>
                  <td className="px-3 py-1 text-right text-xs whitespace-nowrap">
                    {r.can_score && (<>
                      {r.messaged_at && <span className="mr-2 text-slate-500">messaged {when(r.messaged_at)}</span>}
                      <button disabled={!!busy} onClick={() => send([r])} className="border border-slate-300 px-2 py-0.5 text-slate-700 hover:bg-slate-50 disabled:opacity-50">{busy === `m${k}` ? 'Sending…' : r.messaged_at ? 'Send again' : 'Send message'}</button>
                    </>)}
                  </td>
                  <td className="px-3 py-1 text-right whitespace-nowrap">
                    <span className="mr-1.5 text-xs text-slate-500">Scoring</span>
                    <button disabled={busy === k} onClick={() => flip(r)} aria-label={`Scoring ${r.can_score ? 'on' : 'off'} for ${r.name ?? r.email ?? 'this parent'}`}
                      className={`relative inline-block h-5 w-10 rounded-full align-middle transition-colors disabled:opacity-50 ${r.can_score ? 'bg-green-600' : 'bg-slate-300'}`}>
                      <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all ${r.can_score ? 'left-5' : 'left-0.5'}`} />
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
    </section>
  )
}
