'use client'
// The email's Unsubscribe link (Kyle 2026-12-09: "make it crazy easy to unsubscribe"): opening it is the one click — the
// page takes the fan off that list right away (no sign-in; the token in the link is theirs) and says so. It posts from
// the browser, so a mail scanner that only opens links doesn't unsubscribe anyone.
import Link from 'next/link'
import { useEffect, useState } from 'react'

export default function Page() {
  const [state, setState] = useState<'working' | 'done' | 'gone' | 'error'>('working')
  const [side, setSide] = useState('')
  useEffect(() => {
    const q = new URLSearchParams(window.location.search)
    const g = q.get('g') === 'F' ? 'F' : 'M'
    fetch(`/api/seven-things-list/unsubscribe?g=${g}&t=${encodeURIComponent(q.get('t') ?? '')}`, { method: 'POST' })
      .then(r => r.json()).then(d => { setSide(g === 'F' ? 'Girls' : 'Boys'); setState(d.error ? 'error' : d.removed ? 'done' : 'gone') })
      .catch(() => setState('error'))
  }, [])
  return (
    <div className="mx-auto max-w-md px-4 py-16 text-center">
      {state === 'working' && <p className="text-slate-500">Taking you off the list…</p>}
      {state === 'done' && <><h1 className="text-2xl font-bold text-slate-900">You&apos;re off the {side} 7 Things List</h1><p className="mt-3 text-slate-600">No more emails. Changed your mind? Sign up again any time in <Link href="/settings#seven-things-list" className="underline">Settings</Link>.</p></>}
      {state === 'gone' && <><h1 className="text-2xl font-bold text-slate-900">You&apos;re not on the {side} 7 Things List</h1><p className="mt-3 text-slate-600">There&apos;s nothing to stop — no more emails will come. <Link href="/settings#seven-things-list" className="underline">Settings</Link></p></>}
      {state === 'error' && <><h1 className="text-2xl font-bold text-slate-900">That didn&apos;t go through</h1><p className="mt-3 text-slate-600">Try the link again, or turn the list off in <Link href="/settings#seven-things-list" className="underline">Settings</Link>.</p></>}
    </div>
  )
}
