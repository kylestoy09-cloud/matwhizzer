'use client'
// Ask to live score for your primary school (Kyle 2026-12-11), under it in Settings; the same ask as at sign-up.
import { useEffect, useState } from 'react'
import Link from 'next/link'

type St = null | 'asked' | 'scoring'
export function ScoreRequest({ schoolId, schoolName, preference }: { schoolId: number; schoolName: string; preference: string }) {
  const [st, setSt] = useState<{ M: St; F: St } | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    fetch(`/api/score/request?school=${schoolId}`, { cache: 'no-store' }).then(r => r.json()).then(d => { if (!d.error) setSt({ M: d.M, F: d.F }) }).catch(() => {})
  }, [schoolId])
  const progs: ('M' | 'F')[] = preference === 'boys' ? ['M'] : preference === 'girls' ? ['F'] : ['M', 'F']
  if (!st) return null
  const ask = async (p: 'M' | 'F') => {
    setBusy(true); setErr(null)
    const r = await fetch('/api/score/request', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ school: schoolId, program: p }) })
    const d = await r.json().catch(() => ({}))
    setBusy(false)
    if (!r.ok) return setErr(d.error ?? 'Couldn’t send that')
    setSt(x => (x ? { ...x, [p]: 'asked' } : x))
  }
  const team = (p: 'M' | 'F') => (progs.length > 1 ? (p === 'F' ? 'Girls team' : 'Boys team') : 'Team')
  return (
    <div className="mt-2 border border-slate-200 bg-slate-50 px-3 py-2">
      <p className="text-xs font-medium text-slate-600">Live score for {schoolName}?</p>
      <p className="mb-1 text-[11px] text-slate-500">Parents can score matches live from their phone.</p>
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        {progs.map(p => (
          <span key={p} className="flex items-center gap-2 text-sm text-slate-700">
            {progs.length > 1 && <span>{team(p)}:</span>}
            {st[p] === 'scoring' ? <span className="text-green-700">You&apos;re scoring · <Link href="/score" className="underline">Live scoring</Link></span>
              : st[p] === 'asked' ? <span className="text-slate-500">Requested</span>
              : <button disabled={busy} onClick={() => ask(p)} className="border border-slate-300 bg-white px-2 py-0.5 text-xs hover:bg-slate-100 disabled:opacity-50">Request scoring access</button>}
          </span>
        ))}
      </div>
      {err && <p className="mt-1 text-xs text-red-600">{err}</p>}
    </div>
  )
}
