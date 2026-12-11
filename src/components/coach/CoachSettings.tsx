'use client'
// Coach area → Settings (Kyle 2026-12-11): how this account scores bouts by default, its password, and signing out.
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createSupabaseBrowser } from '@/lib/supabase/client'
import type { ScoreMode } from '@/lib/auth/coachAccess'
import { useIsDemo } from './CoachContext'

const MODES: [ScoreMode, string, string][] = [
  ['clock', 'Running clock', 'Run the match clock; every score takes the time on it.'],
  ['estimate', 'Time estimates', 'No clock; each score asks which 30 seconds it came in.'],
  ['stats', 'Stats only', 'Log takedowns, escapes and the rest with no times.'],
  ['final', 'Final score only', 'Just the result and score of each bout.'],
]
const input = 'border border-slate-300 bg-white px-2 py-1 text-sm'

export function CoachSettings({ schoolId, program, email, scoringMode }: { schoolId: number; program: 'M' | 'F'; email: string | null; scoringMode: ScoreMode }) {
  const router = useRouter()
  const demo = useIsDemo()
  const [mode, setMode] = useState(scoringMode)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [pw, setPw] = useState(''); const [pw2, setPw2] = useState('')
  const saveMode = async (m: ScoreMode) => {
    setMode(m); setMsg(null)
    const r = await fetch('/api/coach/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ school: schoolId, program, scoring_mode: m }) })
    const d = await r.json().catch(() => ({}))
    setMsg(r.ok ? { ok: true, text: 'Saved.' } : { ok: false, text: d.error ?? 'Could not save' })
    if (r.ok) router.refresh()
  }
  const changePw = async () => {
    setMsg(null)
    if (demo) { setPw(''); setPw2(''); setMsg({ ok: true, text: 'Password changed. (Demo: nothing is saved.)' }); return }
    const { error } = await createSupabaseBrowser().auth.updateUser({ password: pw })
    if (error) { setMsg({ ok: false, text: error.message }); return }
    setPw(''); setPw2(''); setMsg({ ok: true, text: 'Password changed.' })
  }
  const signOut = async () => { if (demo) { setMsg({ ok: true, text: 'Demo: you’d be signed out now.' }); return } await createSupabaseBrowser().auth.signOut(); router.push('/'); router.refresh() }
  return (
    <div className="max-w-xl space-y-6">
      <h1 className="text-xl font-bold">Settings</h1>
      {msg && <div className={`border px-3 py-2 text-sm ${msg.ok ? 'border-green-200 bg-green-50 text-green-800' : 'border-red-200 bg-red-50 text-red-700'}`}>{msg.text}</div>}
      <section className="space-y-2">
        <h2 className="font-semibold">How you score bouts</h2>
        <p className="text-xs text-slate-500">What the scorer starts with. You can switch at any time while scoring.</p>
        <div className="divide-y divide-slate-200 border border-slate-200 bg-white">
          {MODES.map(([m, l, hint]) => (
            <label key={m} className="flex cursor-pointer items-start gap-3 px-4 py-2.5">
              <input type="radio" checked={mode === m} onChange={() => saveMode(m)} className="mt-1" />
              <span><span className="font-semibold">{l}</span><span className="block text-xs text-slate-500">{hint}</span></span>
            </label>
          ))}
        </div>
      </section>
      <section className="space-y-2">
        <h2 className="font-semibold">Your account</h2>
        <p className="text-sm">Signed in as <b>{email}</b></p>
        <div className="flex flex-wrap items-center gap-2">
          <input type="password" value={pw} onChange={e => setPw(e.target.value)} placeholder="New password" className={input} autoComplete="new-password" />
          <input type="password" value={pw2} onChange={e => setPw2(e.target.value)} placeholder="Again" className={input} autoComplete="new-password" />
          <button disabled={pw.length < 8 || pw !== pw2} onClick={changePw} className="bg-black px-3 py-1 text-sm font-semibold text-white disabled:opacity-40">Change password</button>
        </div>
        {pw.length > 0 && pw.length < 8 && <p className="text-xs text-slate-500">At least 8 characters.</p>}
        <button onClick={signOut} className="border border-slate-400 px-3 py-1 text-sm">Sign out</button>
      </section>
    </div>
  )
}
