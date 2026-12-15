'use client'
// Coach area → Help (Kyle 2026-12-15): a form that reaches Mat Whizzer. It emails info@matwhizzer.com (src/app/api/coach/help).
import { useState } from 'react'

const input = 'w-full border border-slate-300 bg-white px-2 py-1.5 text-sm'

export function CoachHelp({ schoolId, program, demo }: { schoolId: number; program: 'M' | 'F'; demo?: boolean }) {
  const [about, setAbout] = useState(''), [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null)
  const send = async () => {
    if (text.trim().length < 5) return
    // the demo area (/schoolaccess) sends nothing
    if (demo) { setAbout(''); setText(''); setNote({ ok: true, text: 'In your real School Profile this is sent to Mat Whizzer. Nothing was sent from the demo.' }); return }
    setBusy(true); setNote(null)
    const r = await fetch('/api/coach/help', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ school_id: schoolId, program, about, text }) }).then(x => x.json()).catch(() => ({ error: 'It couldn’t be sent. Email info@matwhizzer.com directly.' }))
    setBusy(false)
    if (r.error) return setNote({ ok: false, text: r.error })
    setAbout(''); setText(''); setNote({ ok: true, text: 'Sent. Mat Whizzer will answer by email.' })
  }
  return (
    <div className="max-w-xl">
      <h1 className="text-xl font-bold">Help</h1>
      <p className="mt-1 text-sm text-slate-600">Something not working, or a question? Send it here. It goes to info@matwhizzer.com with your name and school, and we answer by email.</p>
      <div className="mt-4 space-y-3">
        <label className="block text-sm font-semibold">What’s it about?
          <input className={`${input} mt-1 font-normal`} value={about} onChange={e => setAbout(e.target.value)} maxLength={120} placeholder="Roster, schedule, scoring, an import…" />
        </label>
        <label className="block text-sm font-semibold">Your message
          <textarea className={`${input} mt-1 h-40 font-normal`} value={text} onChange={e => setText(e.target.value)} maxLength={4000} placeholder="What happened, or what do you need?" />
        </label>
        <button disabled={busy || text.trim().length < 5} onClick={send} className="bg-emerald-700 px-5 py-1.5 text-sm font-semibold text-white disabled:opacity-40">{busy ? 'Sending…' : 'Send'}</button>
        {note && <p className={`text-sm ${note.ok ? 'text-green-700' : 'text-red-700'}`}>{note.text}</p>}
      </div>
    </div>
  )
}
