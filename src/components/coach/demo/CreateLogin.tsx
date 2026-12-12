'use client'
// Create login, from the demo (Kyle 2026-12-11): name and email. The ones we have on file (School Contacts) get their
// account right away (a set-your-password email); anyone else's request comes to Mat Whizzer to confirm and approve.
// This one is real: it goes past the demo to /api/school-access/signup.
import { useEffect, useState } from 'react'

const input = 'w-full border border-slate-300 bg-white px-2 py-1.5 text-sm'
export function CreateLogin({ onClose }: { onClose: () => void }) {
  const [schools, setSchools] = useState<{ id: number; name: string }[]>([])
  const [f, setF] = useState({ name: '', email: '', role: 'head_coach', programs: ['M'] as string[], school: '', org: '', phone: '', note: '' })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [done, setDone] = useState<{ matched: boolean; invited?: boolean; what?: string } | null>(null)
  useEffect(() => { fetch('/api/school-access/signup').then(r => r.json()).then(d => setSchools(d.schools ?? [])).catch(() => {}) }, [])
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF(x => ({ ...x, [k]: e.target.value }))
  const youth = f.role === 'youth'
  const schoolId = schools.find(s => s.name.toLowerCase() === f.school.trim().toLowerCase())?.id ?? null
  const send = async () => {
    setBusy(true); setErr(null)
    try {
      const r = await fetch('/api/school-access/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
        name: f.name, email: f.email, role: f.role, // both programs (Kyle 2026-12-11: "you should be able to select both"): 'MF'
        program: f.role === 'head_coach' || f.role === 'assistant' ? (f.programs.length === 2 ? 'MF' : f.programs[0] ?? null) : null,
        school_id: youth ? null : schoolId, org_name: youth || !schoolId ? (youth ? f.org : f.school) : null, phone: f.phone, note: f.note,
      }) })
      const d = await r.json()
      if (!r.ok) setErr(d.error ?? 'Something went wrong'); else setDone(d)
    } catch { setErr('Something went wrong') } finally { setBusy(false) }
  }
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4" onClick={onClose}>
      <div className="mt-10 w-full max-w-md bg-white p-5 shadow-xl" onClick={e => e.stopPropagation()}>
        <div className="flex items-center"><h2 className="text-lg font-bold">Create your login</h2><button onClick={onClose} className="ml-auto text-xl leading-none text-slate-400">×</button></div>
        {done ? (
          <div className="mt-3 space-y-3 text-sm">
            {done.matched
              ? <p className="text-green-800"><b>You’re set up</b> for {done.what}. {done.invited ? 'Check your email for the link to set your password.' : 'Sign in with the account you already have on Mat Whizzer.'}</p>
              : <p>Thanks! We couldn’t match that name and email to our records, so <b>we sent your request to Mat Whizzer</b>. We’ll confirm it and email you when your login is ready.</p>}
            <button onClick={onClose} className="bg-black px-4 py-1.5 font-semibold text-white">Back to the demo</button>
          </div>
        ) : (
          <div className="mt-3 space-y-2 text-sm">
            <p className="text-slate-600">Use the name and email your school has on file with us and your login works right away. Otherwise we’ll check and set it up for you.</p>
            <label className="block">Your name<input value={f.name} onChange={set('name')} placeholder="First and last name" className={input} /></label>
            <label className="block">Email<input type="email" value={f.email} onChange={set('email')} placeholder="you@school.org" className={input} /></label>
            <label className="block">You are
              <select value={f.role} onChange={set('role')} className={input}>
                <option value="head_coach">Head coach</option><option value="ad">Athletic director</option><option value="assistant">Assistant coach</option><option value="youth">Youth or club program</option>
              </select></label>
            {(f.role === 'head_coach' || f.role === 'assistant') && (
              <div className="flex gap-4">{[['M', 'Boys'], ['F', 'Girls']].map(([v, l]) => <label key={v} className="flex items-center gap-1"><input type="checkbox" checked={f.programs.includes(v)} onChange={e => setF(x => ({ ...x, programs: e.target.checked ? [...x.programs, v].sort() : x.programs.filter(y => y !== v) }))} />{l}</label>)}<span className="text-xs text-slate-500">Coach both? Check both.</span></div>
            )}
            {youth
              ? <label className="block">Program name<input value={f.org} onChange={set('org')} placeholder="e.g. Collingswood Youth Wrestling" className={input} /></label>
              : <label className="block">School<input list="signup-schools" value={f.school} onChange={set('school')} placeholder="Start typing your school" className={input} />
                  <datalist id="signup-schools">{schools.map(s => <option key={s.id} value={s.name} />)}</datalist></label>}
            <label className="block">Phone <span className="text-slate-400">(optional)</span><input value={f.phone} onChange={set('phone')} className={input} /></label>
            <label className="block">Anything we should know? <span className="text-slate-400">(optional)</span><textarea value={f.note} onChange={set('note')} rows={2} className={input} /></label>
            {err && <p className="text-red-700">{err}</p>}
            <button disabled={busy || !f.name.trim() || !f.email.trim() || (youth ? !f.org.trim() : !f.school.trim()) || ((f.role === 'head_coach' || f.role === 'assistant') && !f.programs.length)} onClick={send} className="w-full bg-black py-2 font-bold text-white disabled:opacity-40">{busy ? 'Sending…' : 'Create login'}</button>
          </div>
        )}
      </div>
    </div>
  )
}
