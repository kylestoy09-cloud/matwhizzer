'use client'
// The coach invite email editor (Kyle 2026-12-11: "an email template that can be opened and saved and minimized once
// saved"). Closed by default; Save stores it and folds it away.
import { useEffect, useState } from 'react'

export default function InviteTemplate() {
  const [open, setOpen] = useState(false)
  const [t, setT] = useState<{ subject: string; body: string } | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!open || t) return
    fetch('/api/admin/invite-template').then(r => r.json()).then(j => setT(j.template)).catch(() => setMsg('Couldn’t load the template'))
  }, [open, t])
  const save = async () => {
    if (!t) return
    setBusy(true); setMsg(null)
    const r = await fetch('/api/admin/invite-template', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(t) })
    const j = await r.json().catch(() => ({}))
    setBusy(false)
    if (!r.ok) return setMsg(j.error ?? 'Couldn’t save')
    setOpen(false); setMsg('Invite email saved.')
  }
  if (!open) return (
    <div className="flex items-center gap-3">
      <button onClick={() => { setOpen(true); setMsg(null) }} className="border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50">Invite email ▸</button>
      {msg && <span className="text-sm text-green-700">{msg}</span>}
    </div>
  )
  return (
    <div className="space-y-2 border border-slate-200 p-3">
      <div className="flex items-center justify-between"><b className="text-sm">Invite email</b><button onClick={() => setOpen(false)} className="text-sm text-slate-500 hover:text-slate-900" title="Close without saving">✕</button></div>
      <p className="text-xs text-slate-500"><code>{'{school}'}</code> and <code>{'{team}'}</code> (boys / girls / boys and girls) are filled in. A blank line starts a new paragraph.</p>
      {!t ? <p className="text-sm text-slate-500">Loading…</p> : <>
        <input value={t.subject} onChange={e => setT({ ...t, subject: e.target.value })} className="w-full border border-slate-300 px-2 py-1 text-sm" placeholder="Subject" />
        <textarea value={t.body} onChange={e => setT({ ...t, body: e.target.value })} rows={10} className="w-full border border-slate-300 px-2 py-1 font-mono text-[13px]" />
        <div className="border border-dashed border-slate-300 bg-slate-50 px-2 py-1 text-[13px] text-slate-500">[ Set Your Password ] button, then: “The link works once and expires in 24 hours.” <span className="text-[11px]">(automatic)</span></div>
        <div className="flex items-center gap-3">
          <button onClick={save} disabled={busy} className="bg-blue-600 px-3 py-1.5 text-sm text-white hover:bg-blue-700 disabled:opacity-50">{busy ? 'Saving…' : 'Save'}</button>
          {msg && <span className="text-sm text-red-600">{msg}</span>}
        </div>
      </>}
    </div>
  )
}
