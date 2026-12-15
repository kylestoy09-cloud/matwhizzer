'use client'
// Approval Center → each tab's message center (Kyle 2026-12-14: "each tab should have a message center ... instead of
// auto sending - it populates the message box for that tab and you can edit or just send from there"). Approving (or
// turning off, declining) fills the box with that reply and who it goes to; nothing is sent until Send is pressed.
// People can also be added from the tab's lists, and any reply's words can be saved as the template.
import { useEffect, useRef, useState } from 'react'
import { fillTemplate, type ApprovalTab, type Recipient, type Template, type TemplateKey } from '@/lib/approvalTemplates'

export type Draft = { to: Recipient[]; key: Template['key'] | null; subject: string; body: string; why?: string }
export const EMPTY_DRAFT: Draft = { to: [], key: null, subject: '', body: '' }
/** the draft a reply starts as, for these people */
export const draftFrom = (templates: Template[], key: TemplateKey, to: Recipient[], why?: string): Draft => {
  const t = templates.find(x => x.key === key)
  return { to, key, subject: t?.subject ?? '', body: t?.body ?? '', why }
}
export const sameWho = (a: Recipient, b: Recipient) => (a.user_id && a.user_id === b.user_id) || (!!a.email && a.email === b.email)
const input = 'w-full border border-slate-300 bg-white px-2 py-1 text-sm'

export function MessageCenter({ tab, templates, draft, setDraft, reloadTemplates }: { tab: ApprovalTab; templates: Template[]; draft: Draft; setDraft: (d: Draft) => void; reloadTemplates: () => void }) {
  const mine = templates.filter(t => t.tab === tab && !t.popupOnly && !t.auto)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null)
  const box = useRef<HTMLDivElement>(null)
  // a reply just filled in (an approval): bring the box into view
  useEffect(() => { if (draft.why) { box.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }); setNote(null) } }, [draft.why, draft.to.length])
  const pick = (key: string) => { const t = mine.find(x => x.key === key); setDraft(t ? { ...draft, key: t.key, subject: t.subject, body: t.body } : { ...draft, key: null }) }
  const send = async () => {
    if (!draft.to.length || !draft.subject.trim() || !draft.body.trim()) return
    if (!window.confirm(`Send this message to ${draft.to.length === 1 ? (draft.to[0].name ?? draft.to[0].email ?? '1 person') : `${draft.to.length} people`}?`)) return
    setBusy(true); setNote(null)
    const r = await fetch('/api/admin/approval-center', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key: draft.key, subject: draft.subject, body: draft.body, recipients: draft.to }) }).then(x => x.json()).catch(() => ({ error: 'Couldn’t send it' }))
    setBusy(false)
    if (r.error) return setNote({ ok: false, text: r.error })
    setNote({ ok: !r.failed?.length, text: `Sent to ${r.sent}: ${r.emailed} by email${r.popups ? `, ${r.popups} as a pop-up on the site` : ''}.${r.failed?.length ? ` Not sent: ${r.failed.join('; ')}` : ''}` })
    if (!r.failed?.length) setDraft(EMPTY_DRAFT)
  }
  // templates of your own (Kyle 2026-12-15): the words in the box, saved under a name; they join the Reply list
  const picked = mine.find(t => t.key === draft.key)
  const [naming, setNaming] = useState<null | 'new' | 'rename'>(null)
  const [label, setLabel] = useState('')
  const saveNamed = async () => {
    if (!label.trim() || !draft.subject.trim() || !draft.body.trim()) return
    const r = await fetch('/api/admin/approval-center', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key: naming === 'rename' ? draft.key : undefined, tab, label, subject: draft.subject, body: draft.body }) }).then(x => x.json()).catch(() => ({ error: 'Couldn’t save it' }))
    if (r.error) return setNote({ ok: false, text: r.error })
    setNote({ ok: true, text: naming === 'rename' ? 'Template saved.' : `“${label.trim()}” is now in the Reply list.` })
    setDraft({ ...draft, key: r.key }); setNaming(null); setLabel(''); reloadTemplates()
  }
  const removeTemplate = async () => {
    if (!picked?.custom || !window.confirm(`Delete the template “${picked.label}”? Messages already sent are not touched.`)) return
    const r = await fetch(`/api/admin/approval-center?key=${encodeURIComponent(picked.key)}`, { method: 'DELETE' }).then(x => x.json()).catch(() => ({ error: 'Couldn’t delete it' }))
    if (r.error) return setNote({ ok: false, text: r.error })
    setNote({ ok: true, text: 'Template deleted.' }); setDraft({ ...draft, key: null }); reloadTemplates()
  }
  const saveWords = async () => {
    if (!draft.key) return
    if (!window.confirm('Save these words as the template for this reply? Every future one starts from them.')) return
    const r = await fetch('/api/admin/approval-center', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key: draft.key, label: picked?.custom ? picked.label : undefined, subject: draft.subject, body: draft.body }) }).then(x => x.json()).catch(() => ({ error: 'Couldn’t save it' }))
    setNote(r.error ? { ok: false, text: r.error } : { ok: true, text: 'Saved as the template.' })
    if (!r.error) reloadTemplates()
  }
  const first = draft.to[0]
  return (
    <section ref={box} className="mt-8 border-2 border-slate-300 bg-white p-4">
      <h2 className="text-lg font-bold text-slate-900">Message center</h2>
      <p className="text-sm text-slate-500">Approving someone fills this in for you. Edit it or just press Send. To write to anyone else, press Message next to their name above. It goes by email, and as a pop-up on the site for people with an account.</p>
      {draft.why && <p className="mt-2 border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-sm text-emerald-900">{draft.why}</p>}
      <div className="mt-3 space-y-2">
        <div className="flex flex-wrap items-center gap-1.5 text-sm">
          <b>To:</b>
          {!draft.to.length && <span className="text-slate-400">nobody yet</span>}
          {draft.to.map((r, i) => (
            <span key={i} className="inline-flex items-center gap-1 border border-slate-300 bg-slate-50 px-2 py-0.5 text-xs">
              {r.name ?? r.email ?? 'someone'}{r.school ? ` · ${r.school}` : ''}
              <button onClick={() => setDraft({ ...draft, to: draft.to.filter((_, j) => j !== i) })} aria-label="Remove" className="text-slate-400 hover:text-red-600">✕</button>
            </span>
          ))}
          {draft.to.length > 1 && <button onClick={() => setDraft({ ...draft, to: [] })} className="text-xs text-slate-500 underline">clear</button>}
        </div>
        <label className="flex flex-wrap items-center gap-2 text-sm"><b>Reply:</b>
          <select value={draft.key ?? ''} onChange={e => pick(e.target.value)} className="border border-slate-300 bg-white px-2 py-1 text-sm">
            <option value="">Blank message</option>
            {mine.map(t => <option key={t.key} value={t.key}>{t.custom ? '★ ' : ''}{t.label}{t.saved ? '' : ' (starting draft)'}</option>)}
          </select>
        </label>
        <input className={input} value={draft.subject} onChange={e => setDraft({ ...draft, subject: e.target.value })} placeholder="Subject" aria-label="Subject" />
        <textarea className={`${input} h-64`} value={draft.body} onChange={e => setDraft({ ...draft, body: e.target.value })} placeholder="Message" aria-label="Message" />
        <p className="text-xs text-slate-500">{'{name}'} {'{school}'} {'{team}'} are filled in for each person when it sends.{first && draft.body ? <> For {first.name ?? first.email}: “{fillTemplate(draft.subject, first)}”.</> : null}</p>
        <div className="flex flex-wrap items-center gap-2">
          <button disabled={busy || !draft.to.length || !draft.subject.trim() || !draft.body.trim()} onClick={send} className="bg-emerald-700 px-4 py-1.5 text-sm font-semibold text-white disabled:opacity-40">{busy ? 'Sending…' : `Send${draft.to.length > 1 ? ` to ${draft.to.length}` : ''}`}</button>
          {draft.key && <button onClick={saveWords} className="border border-slate-300 px-3 py-1.5 text-sm">Save these words as the template</button>}
          <button disabled={!draft.subject.trim() || !draft.body.trim()} onClick={() => { setNaming('new'); setLabel('') }} className="border border-slate-300 px-3 py-1.5 text-sm disabled:opacity-40" title="Write the subject and message first">＋ Save as a new template</button>
          {picked?.custom && <button onClick={() => { setNaming('rename'); setLabel(picked.label) }} className="text-sm text-slate-600 underline">Rename</button>}
          {picked?.custom && <button onClick={removeTemplate} className="text-sm text-red-700 underline">Delete this template</button>}
          {(draft.to.length > 0 || draft.body) && <button onClick={() => { setDraft(EMPTY_DRAFT); setNote(null) }} className="text-sm text-slate-500 underline">Clear</button>}
        </div>
        {naming && (
          <div className="flex flex-wrap items-center gap-2 border border-slate-300 bg-slate-50 px-3 py-2 text-sm">
            <b>{naming === 'new' ? 'Name the new template:' : 'New name:'}</b>
            <input autoFocus value={label} onChange={e => setLabel(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') void saveNamed() }} maxLength={60} placeholder="e.g. School approved" className="border border-slate-300 bg-white px-2 py-1 text-sm" aria-label="Template name" />
            <button disabled={!label.trim()} onClick={saveNamed} className="bg-slate-900 px-3 py-1 text-xs font-semibold text-white disabled:opacity-40">Save</button>
            <button onClick={() => setNaming(null)} className="text-xs text-slate-500 underline">Cancel</button>
            <span className="text-xs text-slate-500">It saves the subject and message now in the box, for this tab.</span>
          </div>
        )}
        {note && <p className={`text-sm ${note.ok ? 'text-green-700' : 'text-red-700'}`}>{note.text}</p>}
      </div>
    </section>
  )
}

/** words that are saved, not sent from the box: a pop-up's wording, or an email that goes out by itself */
export function SavedWords({ k, title, help, templates, reloadTemplates }: { k: TemplateKey; title: string; help: string; templates: Template[]; reloadTemplates: () => void }) {
  const t = templates.find(x => x.key === k)
  const [subject, setSubject] = useState(''); const [body, setBody] = useState('')
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null)
  useEffect(() => { if (t) { setSubject(t.subject); setBody(t.body) } }, [t?.subject, t?.body])   // eslint-disable-line react-hooks/exhaustive-deps
  if (!t) return null
  const save = async () => {
    const r = await fetch('/api/admin/approval-center', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key: k, subject, body }) }).then(x => x.json()).catch(() => ({ error: 'Couldn’t save it' }))
    setNote(r.error ? { ok: false, text: r.error } : { ok: true, text: 'Saved. These words are used from now on.' })
    if (!r.error) reloadTemplates()
  }
  return (
    <section className="mt-6 border border-slate-200 bg-white p-4">
      <h2 className="font-bold text-slate-900">{title}</h2>
      <p className="text-sm text-slate-500">{help}{t.saved ? '' : ' These are the starting words.'}</p>
      <div className="mt-2 space-y-2">
        <input className={input} value={subject} onChange={e => setSubject(e.target.value)} aria-label={t.popupOnly ? 'Title' : 'Subject'} />
        <textarea className={`${input} ${t.popupOnly ? 'h-28' : 'h-44'}`} value={body} onChange={e => setBody(e.target.value)} aria-label="Words" />
        {!t.popupOnly && <p className="text-xs text-slate-500">{'{name}'} {'{school}'} {'{team}'} are filled in for each person.{t.link ? ` The email ends with a “${t.link.text}” button.` : ''}</p>}
        <button onClick={save} disabled={!subject.trim() || !body.trim() || (subject === t.subject && body === t.body)} className="border border-slate-900 bg-slate-900 px-3 py-1 text-xs font-semibold text-white disabled:opacity-40">Save</button>
        {note && <p className={`text-sm ${note.ok ? 'text-green-700' : 'text-red-700'}`}>{note.text}</p>}
      </div>
    </section>
  )
}
