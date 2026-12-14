'use client'
// Approval Center → Parent Requests (Kyle 2026-12-14). The process: a parent asks → it shows here (and in the
// notifications) → Approve (asks to confirm) → the message box below fills with the "Approved to score" reply, with the
// link to Whizzer Scoring 101 → Send. The parent takes the course, presses Accept scoring access, and Live Scoring
// opens for them. Until then the site shows them the "take the course" pop-up (its words are set here).
// Asking: programs with no head coach account (a head coach decides for their own). Scoring users: everyone.
import { useCallback, useEffect, useState } from 'react'
import { MessageCenter, draftFrom, sameWho, EMPTY_DRAFT, type Draft } from './MessageCenter'
import type { Recipient, Template } from '@/lib/approvalTemplates'

type Row = { user_id: string; school_id: number; school: string; program: 'M' | 'F'; name: string | null; email: string | null; status: string; can_score: boolean; requested_at: string | null; messaged_at: string | null; course_done: string | null; approved_at: string | null; coached: boolean }
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '')
const who = (r: Row): Recipient => ({ user_id: r.user_id, email: r.email, name: r.name, school: r.school, team: r.program === 'F' ? 'girls' : 'boys' })

export function ParentScorers({ templates, reloadTemplates }: { templates: Template[]; reloadTemplates: () => void }) {
  const [rows, setRows] = useState<Row[] | null>(null)
  const [needs, setNeeds] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT)
  const load = useCallback(() => { fetch('/api/admin/parent-scorers', { cache: 'no-store' }).then(r => r.json()).then(d => { setRows(d.rows ?? []); setNeeds(!!d.needsMigration) }) }, [])
  useEffect(() => { load() }, [load])
  const set = async (r: Row, on: boolean) => {
    const label = `${r.name ?? r.email ?? 'this parent'} · ${r.school} ${r.program === 'F' ? 'girls' : 'boys'}`
    if (!window.confirm(on ? `Approve scoring for ${label}?\n\nNothing is sent yet: the message box fills in with the approval reply for you to send.` : `Turn scoring OFF for ${label}?\n\nThey lose Live Scoring right away.`)) return
    const k = `${r.user_id}${r.school_id}${r.program}`
    setBusy(k); setMsg(null)
    const res = await fetch('/api/admin/parent-scorers', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ user_id: r.user_id, school_id: r.school_id, program: r.program, can_score: on }) })
    const d = await res.json().catch(() => ({}))
    setBusy(null)
    if (!res.ok) return setMsg(d.error ?? 'Couldn’t change it')
    setDraft(draftFrom(templates, on ? 'scoring_on' : 'scoring_off', [who(r)], on ? `Approved. The reply for ${r.name ?? r.email ?? 'them'} is ready below: edit it or press Send.` : `Scoring is off for ${r.name ?? r.email ?? 'them'}. A note is ready below if you want to send one.`))
    load()
  }
  const add = (r: Row) => setDraft(d => (d.to.some(x => sameWho(x, who(r))) ? d : { ...d, to: [...d.to, who(r)], why: undefined }))
  const asking = (rows ?? []).filter(r => !r.can_score), scoring = (rows ?? []).filter(r => r.can_score)
  const td = 'px-3 py-1.5'
  return (
    <div>
      <p className="text-sm text-slate-600">Parents asking to live score, and everyone who can. Approve, then send the reply from the message box. They can’t score until they finish Whizzer Scoring 101 and accept.</p>
      {needs && <p className="mt-1 text-sm text-amber-700">Run docs/migrations/20261211_parent_scoring_no_coach.sql first.</p>}
      {msg && <p className="mt-1 text-sm text-red-700">{msg}</p>}

      <h2 className="mt-5 text-lg font-bold text-slate-900">Asking to score {rows ? `(${asking.length})` : ''}</h2>
      <p className="text-xs text-slate-500">Programs with no head coach account. Where there is a head coach, they decide on their Users page.</p>
      {rows && !asking.length && <p className="mt-2 text-sm text-slate-400">Nobody waiting.</p>}
      {!!asking.length && (
        <table className="mt-2 w-full border border-slate-200 bg-white text-sm"><tbody className="divide-y divide-slate-100">
          {asking.map(r => { const k = `${r.user_id}${r.school_id}${r.program}`; return (
            <tr key={k}>
              <td className={td}><b>{r.school}</b> <span className="text-slate-500">· {r.program === 'F' ? 'Girls' : 'Boys'}</span></td>
              <td className={td}>{r.name ?? '—'} <span className="text-xs text-slate-500 [overflow-wrap:anywhere]">{r.email ?? ''}</span></td>
              <td className={`${td} text-xs text-slate-500`}>{r.requested_at ? `asked ${when(r.requested_at)}` : ''}</td>
              <td className={`${td} whitespace-nowrap text-right`}>
                <button onClick={() => add(r)} className="mr-2 text-xs text-slate-600 underline">Message</button>
                <button disabled={busy === k} onClick={() => set(r, true)} className="bg-green-700 px-3 py-1 text-xs font-semibold text-white disabled:opacity-50">Approve</button>
              </td>
            </tr>) })}
        </tbody></table>
      )}

      <h2 className="mt-6 text-lg font-bold text-slate-900">Scoring users {rows ? `(${scoring.length})` : ''}</h2>
      {rows && !scoring.length && <p className="mt-2 text-sm text-slate-400">Nobody is approved to score yet.</p>}
      {!!scoring.length && (
        <table className="mt-2 w-full border border-slate-200 bg-white text-sm">
          <thead><tr className="bg-slate-50 text-left text-xs text-slate-500"><th className={td}>Team</th><th className={td}>Who</th><th className={td}>Approved</th><th className={td}>Scoring 101</th><th className={td}>Last message</th><th className={td}></th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {scoring.map(r => { const k = `${r.user_id}${r.school_id}${r.program}`; return (
              <tr key={k}>
                <td className={td}><b>{r.school}</b> <span className="text-slate-500">· {r.program === 'F' ? 'Girls' : 'Boys'}</span></td>
                <td className={td}>{r.name ?? '—'} <span className="text-xs text-slate-500 [overflow-wrap:anywhere]">{r.email ?? ''}</span></td>
                <td className={`${td} text-xs text-slate-500`}>{when(r.approved_at)}{r.coached ? ' · by the head coach' : ''}</td>
                <td className={`${td} text-xs`}>{r.course_done ? <span className="text-green-700">done {when(r.course_done)} · can score</span> : <span className="text-amber-700">not taken yet · can’t score</span>}</td>
                <td className={`${td} text-xs text-slate-500`}>{r.messaged_at ? when(r.messaged_at) : 'none'}</td>
                <td className={`${td} whitespace-nowrap text-right`}>
                  <button onClick={() => add(r)} className="mr-2 text-xs text-slate-600 underline">Message</button>
                  {r.coached ? <span className="text-xs text-slate-400">the head coach decides</span>
                    : <button disabled={busy === k} onClick={() => set(r, false)} className="border border-red-400 px-3 py-1 text-xs font-semibold text-red-700 disabled:opacity-50">Turn off</button>}
                </td>
              </tr>) })}
          </tbody>
        </table>
      )}
      {scoring.length > 1 && <button onClick={() => setDraft(d => ({ ...d, to: scoring.map(who), why: undefined }))} className="mt-2 text-xs text-slate-600 underline">Message all {scoring.length} scoring users</button>}

      <MessageCenter tab="parents" templates={templates} draft={draft} setDraft={setDraft} reloadTemplates={reloadTemplates} />
      <PopupWords templates={templates} reloadTemplates={reloadTemplates} />
    </div>
  )
}

/** the "take the course" pop-up an approved parent sees on the site until they finish Whizzer Scoring 101 */
function PopupWords({ templates, reloadTemplates }: { templates: Template[]; reloadTemplates: () => void }) {
  const t = templates.find(x => x.key === 'scoring_course')
  const [subject, setSubject] = useState(''); const [body, setBody] = useState('')
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null)
  useEffect(() => { if (t) { setSubject(t.subject); setBody(t.body) } }, [t?.subject, t?.body])   // eslint-disable-line react-hooks/exhaustive-deps
  if (!t) return null
  const save = async () => {
    const r = await fetch('/api/admin/approval-center', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key: 'scoring_course', subject, body }) }).then(x => x.json()).catch(() => ({ error: 'Couldn’t save it' }))
    setNote(r.error ? { ok: false, text: r.error } : { ok: true, text: 'Saved. Approved parents see these words from now on.' })
    if (!r.error) reloadTemplates()
  }
  const input = 'w-full border border-slate-300 bg-white px-2 py-1 text-sm'
  return (
    <section className="mt-6 border border-slate-200 bg-white p-4">
      <h2 className="font-bold text-slate-900">Pop-up: “take the course”</h2>
      <p className="text-sm text-slate-500">An approved parent who hasn’t finished Whizzer Scoring 101 sees this on the site each visit, with a button to the course. It stops once they accept scoring access.{t.saved ? '' : ' These are the starting words.'}</p>
      <div className="mt-2 space-y-2">
        <input className={input} value={subject} onChange={e => setSubject(e.target.value)} aria-label="Pop-up title" />
        <textarea className={`${input} h-24`} value={body} onChange={e => setBody(e.target.value)} aria-label="Pop-up words" />
        <button onClick={save} disabled={!subject.trim() || !body.trim() || (subject === t.subject && body === t.body)} className="border border-slate-900 bg-slate-900 px-3 py-1 text-xs font-semibold text-white disabled:opacity-40">Save the pop-up</button>
        {note && <p className={`text-sm ${note.ok ? 'text-green-700' : 'text-red-700'}`}>{note.text}</p>}
      </div>
    </section>
  )
}
