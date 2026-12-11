'use client'
// Message center pop-up (Kyle 2026-12-11): "send messages to users that pop up automatically when they sign in". A
// signed-in account sees its unclosed messages one at a time; "Got it" closes one for good. Read in the browser (public
// pages stay cached); signed out, it asks nothing. Not live yet: /api/messages gives messages to admin accounts only.
// preview: the admin composer's look-alike (nothing fetched or saved).
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import { createSupabaseBrowser } from '@/lib/supabase/client'

type Msg = { id: number; title: string; body: string; link_text: string | null; link_href: string | null }

export function MessageCard({ m, onClose, closing }: { m: Msg; onClose: () => void; closing?: boolean }) {
  const ext = !!m.link_href && /^https?:/i.test(m.link_href)
  return (
    <div className="w-full max-w-md border border-slate-300 bg-white shadow-xl">
      <div className="bg-slate-900 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-white">Message from Mat Whizzer</div>
      <div className="px-4 py-3">
        <h2 className="text-lg font-bold text-slate-900">{m.title}</h2>
        <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{m.body}</p>
        <div className="mt-4 flex items-center gap-3">
          {m.link_href && m.link_text && (ext
            ? <a href={m.link_href} target="_blank" rel="noreferrer" onClick={onClose} className="text-sm font-semibold text-blue-700 underline">{m.link_text} →</a>
            : <Link href={m.link_href} onClick={onClose} className="text-sm font-semibold text-blue-700 underline">{m.link_text} →</Link>)}
          <button onClick={onClose} disabled={closing} className="ml-auto bg-black px-4 py-1.5 text-sm font-semibold text-white disabled:opacity-50">Got it</button>
        </div>
      </div>
    </div>
  )
}

export function MessagePopup() {
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [closing, setClosing] = useState(false)
  const path = usePathname()
  useEffect(() => {
    let live = true
    // signed out: the session check is local, so nothing is fetched
    createSupabaseBrowser().auth.getSession().then(({ data }) => {
      if (!data.session || !live) return
      fetch('/api/messages', { cache: 'no-store' }).then(r => r.json()).then(d => { if (live) setMsgs(d.messages ?? []) }).catch(() => {})
    })
    return () => { live = false }
  }, [path])
  const m = msgs[0]
  if (!m) return null
  const close = async () => {
    setClosing(true)
    await fetch('/api/messages', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: m.id }) }).catch(() => {})
    setClosing(false)
    setMsgs(x => x.slice(1))
  }
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
      <MessageCard m={m} onClose={close} closing={closing} />
    </div>
  )
}
