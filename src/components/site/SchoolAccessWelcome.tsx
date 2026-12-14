'use client'
// "Your account now has school access" (Kyle 2026-12-14: "the next time they log on, they should get a message letting
// them know their account now has school access and run a little demo showing them the School Access Panel menu they
// now have in their hamburger drop down"). The message, then Show me: the account menu opens by itself with School
// Access Panel lit up and a note pointing at it (HeaderNav listens for the event). Shown once. Signed out, nothing is
// fetched. Words: Approval Center → School Access.
import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import { createSupabaseBrowser } from '@/lib/supabase/client'

export const SCHOOL_MENU_DEMO = 'mw-school-menu-demo'

export function SchoolAccessWelcome() {
  const [m, setM] = useState<{ title: string; body: string } | null>(null)
  const path = usePathname()
  useEffect(() => {
    let live = true
    createSupabaseBrowser().auth.getSession().then(({ data }) => {
      if (!data.session || !live) return
      fetch('/api/school-access/welcome', { cache: 'no-store' }).then(r => r.json()).then(d => { if (live && d.show) setM({ title: d.title, body: d.body }) }).catch(() => {})
    })
    return () => { live = false }
  }, [path])
  if (!m) return null
  const seen = () => { fetch('/api/school-access/welcome', { method: 'POST' }).catch(() => {}); setM(null) }
  const show = () => { seen(); window.scrollTo({ top: 0, behavior: 'smooth' }); window.dispatchEvent(new Event(SCHOOL_MENU_DEMO)) }
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
      <div className="w-full max-w-md border border-slate-300 bg-white shadow-xl">
        <div className="bg-slate-900 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-white">Message from Mat Whizzer</div>
        <div className="px-4 py-3">
          <h2 className="text-lg font-bold text-slate-900">{m.title}</h2>
          <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{m.body}</p>
          <div className="mt-4 flex items-center gap-3">
            <button onClick={show} className="bg-emerald-700 px-4 py-1.5 text-sm font-semibold text-white">Show me where it is →</button>
            <button onClick={seen} className="ml-auto text-sm text-slate-500 underline">Got it</button>
          </div>
        </div>
      </div>
    </div>
  )
}
